# NEXUS 3.0 methods and limits

This extends the existing C++17 engine, custom graph/heap/hash/Dijkstra/Yen, REST, SQLite, Node service and bilingual R3F application. It is a fictional educational model. Versioned results identify `engine:nexus-3.0.0`, `networkVersion:grid-v2` and experiment `policyVersion:1`.

## Deterministic replay

The live mutex totally orders commands and fixed 0.1-second steps. Accepted external mutations record method/path/input, simulation tick, sequence, resulting revision and run ID. Reset/scenario closes the old run and creates an origin for the new run. Automatic incidents are generated once from serialized mt19937 state and generator version 1; their creation commands are not duplicated in the journal.

Full checkpoints include public state, internal vehicle/incident records, RNG stream, spawn/event/route counters, traffic-event state and aggregate counters. Capture produces a checkpoint initially, at the next capture after 10 simulation seconds, and when closing. Thus the usual interval is 10 sim seconds but may be longer between wall-clock persistence captures at high speed. Replay loads the latest checkpoint at or before `floor(time*10)/10`, restores a separate `Simulation`, then applies commands in sequence at each tick and invokes the same `step(.1)` engine. Commands at a requested tick are included in sequence order. Replay play/speed only control read-only requests; live time is untouched.

Metadata, command and checkpoint FNV-1a checksums detect accidental corruption, not malicious modification. Missing sequences, watermark disagreement, incompatible engine/network/generator, invalid JSON and checksum failures reject replay. Older snapshots remain readable but cannot acquire a missing command history retroactively. Intermediate development recordings with older engine IDs are incompatible. A recording left open by interruption is readable only through its last committed watermark. A clean server restart starts a new live run; replay is not active-run recovery.

## Return trips and traffic

`returnToStation:true` is the default. At service completion the unit selects the reachable, open, compatible station with minimum current Dijkstra cost; station ID breaks ties. Returns are non-preemptive: `returning` and `return_blocked` units cannot receive another incident. New incidents use other available units or wait. No reachable station produces `return_blocked`, retries on network/station changes, and never teleports. Stations control reception; available units may still depart from a station closed to returning units. Return and blocked-return time count as busy time. `returnToStation:false` preserves the previous release-at-incident behavior.

For each road:

```
dynamicFactor = max(1, active peaks for either endpoint district, active road-event factors)
effectiveCost = baseCost * manualFactor * dynamicFactor
closed = manualClosed OR any active temporary closure
```

All costs are simulated seconds. District peaks repeat every configured `trafficPeriod`, with inclusive start and exclusive end; temporary events expire at simulation time `end`. Manual closure survives expiry of temporary closure. A vehicle latches effective cost when entering an edge; subsequent changes cannot change its speed/position midway. It finishes that edge, then replans at a safe node. Future routes use current costs. Disabling dynamic peaks and having no road events retains manual traffic semantics. Peak changes are deterministic, not measured real traffic or congestion prediction.

## Benchmark Lab

Each request runs one of five scenarios, 1–10 unique seeds, both policies, and 10–600 simulated seconds using independent `Simulation` instances without rendering. Scenario, seed, interval, start delay, return setting and dynamic setting match between policies. `nearest_cost` chooses the eligible available unit with lowest reachable travel cost (ID tie); `first_available` chooses the lowest ID among eligible reachable units. Both retain the same incident-priority heap. Route comparison delay is zero for these experiments. Incident signatures verify identical generated workloads; policy-induced traffic/network revisions may differ because manual route operations are not part of benchmark generation.

| Metric | Definition |
|---|---|
| responseSamples | Number of incidents with a recorded arrival |
| mean/median/P95 | Arrival minus creation for those samples; median midpoint for even counts; P95 nearest rank `ceil(.95*n)-1` |
| completionRate | Resolved / all incidents at horizon; null if no incidents |
| unserved | Pending at horizon; active assignments are separate |
| unreachable | Pending with current reason `unreachable`; subset of pending |
| utilization | Sum busy seconds / (fleet size × simulated duration), including travel/service/return/blocked time |
| districtCoverage | Arrivals / incidents in each district; null without incidents |
| executionMs | Measured initialization and fixed-step execution wall time, excluding HTTP/storage/rendering |

No-arrival response metrics are null, displayed as `—`. Summaries pool actual response samples across seeds rather than averaging per-seed means. Horizon backlogs are reported as failure cases; they do not mean the experiment process failed. Execution timings vary between runs and are excluded from determinism comparisons. CSV contains one row per scenario/seed/policy and actual district fractions. Saved JSON additionally contains raw response samples, configuration, signatures and definitions. No policy is advertised as universally better.

## Station coverage

Freeze the live graph's current effective costs, closures, station types/availability, source run/time/network revision under the mutex; compute outside it. Candidate nodes are valid intersections excluding existing station nodes. Default candidates are all eligible graph nodes; explicit candidates are unique validated IDs. Existing open compatible stations are the baseline. Each hypothetical added station can serve both medical and fire samples; the budget is 1–4.

An isolated seeded engine generates 10–200 incident samples on the same topology. All three layouts use the same sample signature. Custom Dijkstra computes routes from existing/candidate stations to sample nodes. Covered means a finite minimum compatible travel cost no larger than the threshold. Greedy maximizes covered count, then minimizes unreachable count, then total finite travel cost; ascending node ID resolves ties. The deterministic simple alternative chooses evenly spaced candidate IDs. It is deliberately simple, not a geometric optimum. The UI displays actual proposal IDs, frozen roads, coverage counts/fractions, mean finite travel cost and district denominators.

This measures potential travel-time coverage. It excludes queueing, fleet contention, service, comparison delay and future traffic changes. It does not add stations to live state and does not claim a global optimum or operational deployment suitability.

## Grounded analysis

C++ supplies authoritative state plus at most two historical summaries and two saved benchmark summaries. The trusted Node service alone reads credentials. Structured OpenAI output chooses fact IDs from the supplied evidence enum; the server validates those IDs and renders their values locally. Facts therefore cite actual metric paths/values; model hypotheses and recommendations are separately labelled and remain unverified text. No tools or text execute simulator commands. Large contexts are sampled (recent 200 incidents, 100 activity/timeline records); aggregate analytics retain their actual denominators.

`offlineOnly:true` skips the provider. `allowOffline:true` returns a clearly labelled deterministic recorded-data summary after provider failure. If the entire Node service is absent, C++ can return a smaller locally labelled analytics summary. `provider` and sanitized `providerError` distinguish these paths. Explicit provider-only requests still receive missing-key/quota/rate-limit/timeout/invalid-output errors. Automated provider tests are mocked. A prior real request returned exhausted credits; a successful real answer remains blocked by account credits, and no success is inferred from key presence.

## Memory, persistence and recovery

- 5,000 incident records per run. Further manual creates fail atomically; automatic generation stops with a capacity event while movement/service/time can continue. Start a new run to generate further incidents.
- 2,000 recent activity records in live snapshots. A separate event outbox preserves every event since the previous recorder capture; the writer inserts these even if a stale public snapshot loses the revision comparison. Replay and benchmarks do not accumulate a transport outbox.
- 10,000 journal entries per run, including origin. Mutations check capacity before application; reset/scenario remains available. At most 1,000 active temporary traffic events.
- FIFO writer queue bounded at 64 snapshots, with producer backpressure. Shutdown joins the writer and drains queued transactions. A write failure rolls back, sets sticky `/health` error, and is not falsely reported as durable. Failed queued writes are not automatically retried; restart after fixing storage. Previously committed history remains available.
- SQLite schema 0→1 is additive and transactional for new tables/index/version. Newer schema versions are rejected before modifying tables. WAL and a 3-second busy timeout are used. Metadata/commands/checkpoints commit in the same transaction. Abrupt termination may lose uncommitted work; accepted HTTP commands are not a synchronous fsync guarantee.
- Event requests return at most 200 rows with an ID cursor. The activity page initially renders 100 events and incrementally loads older pages; loaded pages live until filter/run/navigation changes. Run and experiment lists return the latest 50 summaries; older records can be addressed by ID. No automatic on-disk deletion is performed: SQLite history/journals/checkpoints grow deliberately and should be backed up/archived by the operator for long use.

The live state response is bounded but remains a full snapshot, including up to 5,000 incidents; it is not a scalable multi-user streaming design. Research requests serialize through a separate mutex (`409 experiment_busy`) and never hold the live-state mutex while computing. Local timings and headless frame samples are not production capacity guarantees.
