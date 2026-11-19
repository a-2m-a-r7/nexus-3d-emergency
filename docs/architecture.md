# NEXUS 3.0 architecture and time model

```mermaid
flowchart LR
 UI[React + React Three Fiber] -->|validated REST commands| HTTP[C++ cpp-httplib server]
 HTTP -->|mutex| Engine[C++ simulation]
 Worker[20 ms wall-clock worker] -->|fixed 0.1 sim-second steps| Engine
 Engine --> Graph[Adjacency graph + custom Dijkstra]
 Engine --> Queue[Custom pending min-heap]
 Engine --> Index[Custom chained incident hash table]
 Engine -->|immutable snapshot queue| Writer[SQLite writer thread]
 Writer --> DB[(SQLite)]
 HTTP -->|snapshot + question| AI[Trusted Node service]
 AI --> OpenAI[OpenAI Responses API]
 HTTP -->|authoritative snapshot every 250 ms| UI
```

## Ownership and concurrency

`Simulation` contains all mutable active state. The HTTP handlers and time worker acquire one mutex before any read or mutation, giving commands a total order. A vehicle is reserved and its incident assigned in the same critical section. Each mutation records its command/tick/sequence/revision in that order. HTTP has an eight-thread pool; the loop never sleeps inside the simulation lock. AI network requests run after copying and unlocking the state.

`Persistence` owns a FIFO writer queue bounded at64 snapshots, applying backpressure instead of dropping writes. Enqueue copies/moves an immutable snapshot; SQLite transactions run on a separate thread with a separate connection mutex. A revision guard rejects an older same-run snapshot even if it is enqueued after a newer one. Reset enqueues the old final state and the new initial state. New run IDs come from SQLite `AUTOINCREMENT` outside the simulation lock. No writer path takes the simulation mutex, so the lock order cannot cycle.

GET state returns one consistent revision. React accepts a response only when its `(runId, revision)` is at least the latest observed pair. Commands update the display after backend confirmation. Polling stops scheduling another request until the previous request finishes; it never advances the engine. If disconnected, the last confirmed state remains visible with an offline message.

## Fixed-step cycle

The worker measures monotonic elapsed wall time approximately every 20 ms. While running it accumulates `wallSeconds × speed`, consuming it in `0.1` simulation-second steps. Pausing clears fractional accumulation. No browser connection is required. At `5×`, one real second advances approximately five simulation seconds, with quantization bounded by one step.

Each step:

1. Advance the simulation clock by 0.1.
2. Expire temporary traffic events and update deterministic district peaks; then process due spawns using only seeded backend RNG draws.
3. Rebuild the incident heap from canonical pending records when pending membership, priority, unit availability, or network conditions changed. Otherwise skip redundant dispatch searches; time cannot make a stationary available unit newly reachable.
4. Extract incidents by priority; calculate candidate Dijkstra routes; reserve the cheapest suitable available vehicle. Keep unreachable/unsupported assignments pending with a reason.
5. Consume each reserved vehicle's educational route-comparison delay (default 4 sim seconds, configurable 0–15). Keep its position fixed, then record departure and move using edge travel cost and the remaining step duration. Carry unused travel duration into the next edge.
6. At the destination record arrival, start service, and update the response-time sample.
7. On later steps, resolve incidents whose service deadline has passed, then begin a non-preemptive trip to the cheapest reachable open compatible station (or return_blocked). With returnToStation disabled, release at the incident destination.
8. Update busy-time counters and revision. Snapshot reads see the complete step, never its intermediate assignments.

Releasing a unit happens after dispatch in the cycle; a released unit is eligible again on the next step. `assigned`/`dispatched` now remain visible during the educational comparison, then advance to `en_route`. Setting `routePreviewSeconds:0` skips that delay. Comparison follows simulation time and pauses without browser acknowledgement. It contributes to measured response and busy time. Pending cancellation is the only user-driven lifecycle transition. Editing severity is allowed only while pending. Terminal records never reenter the heap.

```mermaid
stateDiagram-v2
 [*] --> pending: create
 pending --> assigned: atomic eligible unit reservation
 assigned --> en_route: comparison complete, departure
 en_route --> on_scene: destination reached
 on_scene --> resolved: service deadline
 pending --> cancelled: validated cancellation
 resolved --> [*]
 cancelled --> [*]
```

A blocked vehicle keeps its assigned incident `en_route`; the vehicle state is `blocked`, its ETA is null, and the event explains the blockage. A road change retries blocked units.

## Routing and movement

Road cost is an undirected edge's effective traversal time in simulated seconds: `baseCost × factor × dynamicFactor`. Free-flow city edges cost 4–6 sim seconds; congestion factors range from 1 to 8. Road length is geometric distance, used for rendering. Movement progress is `elapsed / latched entered-edge cost`; it does not use an unrelated frontend speed. C++ returns the route, segment, edge progress, and interpolated `x,z`. React renders those coordinates and only smooths toward confirmed positions; it does not extrapolate or choose a path.

Closing a road immediately excludes it from new Dijkstra searches. For a vehicle at a node, affected routes are recalculated immediately. A vehicle already partway through an edge finishes that edge, then recalculates from the next node. This policy also applies when the closure is farther ahead: the next safe node is the replan point. No route means `blocked`; no teleportation or invalid node is introduced. Opening a road retries blocked units. Reopening and congestion changes also reconsider active assignments at the next safe node. Explicit route previews are recalculated in C++ after each network change.

## Determinism

Route alternatives are up to four loopless paths from bounded Yen searches over the same graph, using the custom Dijkstra and min-heap for each spur. Backend arrays put the authoritative shortest path first; the renderer presents alternatives from higher cost to lower cost and highlights that chosen path last. This is an educational presentation of computed results, not a CPU search-time measurement. Only real valid open-road paths are shown; fewer than four paths is valid. Alternatives disappear after departure, leaving the active cyan route. Closing a road during comparison recalculates candidates immediately and restarts the delay at the same node. A moving unit still finishes its entered edge before replanning; a new comparison can occur at that next safe node. These alternatives do not decide which unit is dispatched.

Concurrent reset/scenario commands serialize allocation and publication of new run IDs using a separate run mutex. This keeps run IDs monotonic without holding the simulation mutex while allocating a database row.

The same seed, configuration, and command sequence at the same simulation-step boundaries produces the same incidents, routes, and outcomes. `std::mt19937` raw integer draws and explicit modulo/threshold mapping avoid implementation-dependent distribution algorithms. There is negligible modulo bias; this is an educational workload generator rather than a statistical sampling package. Severity 1 is highest. Creation time and then incident ID break queue ties; unit ID breaks equal-cost unit ties through ascending iteration; Dijkstra's `(distance,node)` heap and stable adjacency insertion resolve route ties.

Configuration supports automatic mode, interval, seed, delay, medical/fire distribution, four severity weights, an allowed node list, city size (6–12), and four district frequency/type rules. The default is a 100-node/179-road, four-district city with four stations; the UI offers 81–144 nodes plus a 36-node compatibility fixture. Editing configuration reschedules the next spawn. Changing seed reseeds the generator. Reset uses the current configuration; server restart uses defaults. Real-time manual clicks are reproducible only if replayed at matching simulation times. Snapshots expose scheduled spawn/service events and the configured seed; checkpoints serialize RNG and internal state for read-only historical reconstruction. Restart still begins a new live run.

## SQLite and restart policy

The schema contains:

| Table | Key | Contents |
|---|---|---|
| `runs` | auto-increment `id` | UTC creation timestamp, latest revision, full JSON snapshot including city/configuration/metrics |
| `incidents` | `(run_id,id)` | JSON incident record, FK to run |
| `activity` | `(run_id,id)` | Immutable JSON activity record, FK to run |

Each snapshot is saved in one transaction: update the run conditionally on revision, upsert incident records, insert new events, commit. WAL mode permits safe local operation. The writer flushes on normal shutdown. State is queued every real second and after validated commands; abrupt process termination can lose unflushed snapshots. A restart allocates a fresh run, while `/api/history` exposes previously saved state. The latest 50 run summaries are listed; any saved run is retrievable by ID. Current and historical identifiers are scoped by `(runId,entityId)`.

## AI boundary

C++ takes a consistent snapshot and optionally fetches up to two historical summaries. It sends those to a loopback-only trusted Node service. Only this service reads `OPENAI_API_KEY` and calls the provider. The browser receives explanatory text, run ID, source revision and provider identity. Structured provider fact IDs are validated and their values rendered from authoritative evidence locally; hypotheses/recommendations are separately labelled. Explicit offline modes return a deterministic recorded summary without claiming provider success. No AI action/tool result is executed. Descriptions in state are explicitly treated as untrusted data. Recent activity is limited to 100 events for the AI context. The service has a 25-second provider timeout; C++ allows 35 seconds. Missing keys/offline services, rate limits, malformed responses, and provider errors produce structured errors or an explicitly requested labelled offline fallback. No successful live provider answer has been obtained because the last live request exhausted credits.

The request/response implementation follows the [official Responses API reference](https://developers.openai.com/api/reference/resources/responses/methods/create): `POST /v1/responses`, `store:false`, `instructions`, `input`, `max_output_tokens`, and text extracted from `output[].content[]` items of type `output_text`.

## Deliberate scope

No physical traffic-flow model, real geographic data, authentication/multi-user isolation, multi-unit incidents, route preemption or live active-run restoration. Station return, deterministic replay, temporal traffic, benchmarks and coverage experiments are implemented. Bindings are local only. Active incidents/events/commands/writer queue have explicit limits; durable SQLite history grows deliberately without automatic deletion. See the methodology for limits and recovery.


## NEXUS 3 research data flow

```mermaid
flowchart LR
 UI[React bilingual screens] --> HTTP[C++ REST]
 HTTP --> Live[Mutex: authoritative Simulation]
 Live --> Journal[Commands + RNG checkpoints + event outbox]
 Journal --> Queue[Bounded FIFO64]
 Queue --> DB[(SQLite schema1)]
 DB --> Replay[Separate restored Simulation]
 Replay --> UI
 HTTP --> Lab[Separate experiment mutex]
 Lab --> Bench[Independent Simulation per policy/seed]
 Live --> Frozen[Frozen graph/station snapshot]
 Frozen --> Coverage[Dijkstra coverage + greedy/simple]
 Bench --> DB
 Coverage --> DB
 Live --> Evidence[Authoritative summaries]
 DB --> Evidence
 Evidence --> Node[Trusted Node analysis]
 Node --> OpenAI[Optional structured Responses API]
 Node --> Local[Labelled local summary]
 Node --> UI
```

New SQLite tables are recordings (run metadata), commands (run/sequence), checkpoints (run/tick/sequence), and experiments (kind/config/rows/metrics in JSON); activity gains an index for cursor pages. Schema0→1 migration preserves original runs/incidents/activity. Future schema versions reject before adding tables. Test migration is performed on a copy of the previous-schema fixture and checks the source stays schema0.

Each writer transaction updates the latest public snapshot with a revision guard, inserts all event deltas even for stale snapshots, and saves command/checkpoint/metadata together. Public snapshots exclude transport fields. Snapshot activity is a bounded recent tail; full durable events are paginated separately. A failed write rolls back and makes health unhealthy; no automatic retry/durability claim is made. Normal destructor shutdown drains the queue; interrupted recording replay stops at the durable watermark.

Research computation runs outside the live-state lock. Replay never calls live mutators. Benchmark creates fresh engines for each policy/seed; coverage copies graph/stations/provenance once. A separate lab mutex rejects simultaneous experiment execution with409. Experiment results include versioned configuration and actual sample counts, and never apply proposed station changes.

The main application and research pages are split from the heavy City/Three.js lazy chunk. Polling still sends complete confirmed snapshots; even bounded snapshots can be large near incident capacity. This remains a single-user local educational application. Full methods, denominators and memory/disk policy: [nexus3-methodology.md](nexus3-methodology.md).
