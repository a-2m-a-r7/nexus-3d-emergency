# NEXUS 3.0 incremental upgrade plan

## Phase 0 audit — completed before source edits

Inspected README, architecture/API/verification documents, CMake/package files, simulation/structures/HTTP/SQLite/AI sources and the existing C++/REST/model/browser tests. No AGENTS.md was found in the workspace. Existing secrets were not read or printed. Existing architecture will be extended rather than replaced.

### Unmodified baseline actually executed

Windows x64, MSVC/CMake, Node 25.8.0; installed Chromium 1248 with SwiftShader, Playwright 1.51.1.

| Check | Observed result |
|---|---|
| CMake Release build and CTest | Passed; existing core executable has 316 checks |
| AI/config tests | 9 passed; deterministic mocked provider responses |
| REST integration | 10 of 11 child tests passed; missing-key assertion failed because configured service returns 429 credits exhausted rather than 503 |
| Frontend production build | Passed; 351 bilingual keys; 1,200.45 KB JS / 335.60 KB gzip; bundle warning remains |
| Frontend models | 7 passed |
| Browser baseline | 6 passed, 3 failed; all three failures assume an unconfigured AI account, while actual account is configured with exhausted credits |
| Baseline snapshot timing | REST test average 3.6 ms for 20 snapshots on the 100-node city; informal local sample |

Routing CPU, step CPU, and writer latency are not yet individually measured. Phase 1 must record them rather than infer them from HTTP latency. No successful live OpenAI answer is claimed; credits remain an external dependency. Baseline tests unintentionally made real provider requests: replace their account-dependent assumptions with explicitly labelled mocked AI boundaries before further regressions.

### Actual model and persistence

Simulation owns graph, canonical incident hash, ordered IDs, six vehicles, pending heap, mt19937 state, config, activity, clock, route/network/run revisions and counters. A 20 ms worker consumes wall time × speed in fixed 0.1 s steps. Each step advances time, generates events, dispatches, moves/compares routes, arrives and resolves. Pending priority is severity/creation/id; dispatch minimizes open-road Dijkstra cost. Reset creates a new run; seed/config/command timing determine repeatability. Network revision is distinct from run revision. Entered edges finish before replanning.

SQLite currently has unversioned `runs`, `incidents`, `activity`; snapshots/events are queued to a FIFO background writer and saved transactionally with a revision guard. Last snapshot only is retained, not checkpoints or commands. Old history is read-only and survives restart. RNG/internal counters are not serialized. Queue/history growth is currently unbounded. Therefore snapshots alone cannot honestly support deterministic replay.

### Feature classification and source map

| Area | Classification | Existing sources / planned extension |
|---|---|---|
| Graph/heap/hash/Dijkstra/Yen | Implemented and verified | structures.hpp, core_tests.cpp; preserve |
| Dispatch/movement/service/manual traffic | Implemented and verified | simulation.hpp/.cpp, REST/browser tests |
| Bilingual 3D/UI | Implemented and verified | City, App, Entities, Management, translations/i18n; add new pages incrementally |
| AI error UI tests | Implemented but requiring corrected isolation | ai/*.test.mjs, API/browser tests; first fix baseline failures |
| Replay | Not implemented | add full internal checkpoint/restore and replay recorder using Simulation; replay.hpp/.cpp; historical API/UI |
| Station return | Not implemented | extend Vehicle, move/replan/arrival, station availability, telemetry/UI |
| Time-dependent traffic | Partially implemented (manual multipliers only) | extend Graph road state and Simulation deterministic peaks/timed events |
| Benchmark Lab | Not implemented | benchmark.hpp/.cpp reusing Simulation, isolated REST/CSV/UI |
| Station optimization | Not implemented | same experiment module, graph coverage/greedy/baseline/simple comparison |
| Offline analysis | Partially implemented (errors only) | authoritative deterministic fallback, clearly labelled, optional provider integration |
| Live AI success | Blocked by external dependency | API credits exhausted; preserve key and do not retry automatically |
| Migration/checkpoints/experiments | Not implemented | versioned additive SQLite migration; preserve old runs |
| Pagination/long-run bounds/code splitting | Partially implemented | bounded history retrieval, queue backpressure, explicit capacity limits and lazy research pages |

## Implementation order and decisions

Phase 2 implementation uses full internal Simulation checkpoints including mt19937/counters, an ordered external-command journal, 10-simulation-second checkpoints and FNV integrity hashes (not security signatures). SQLite migration 0→1 is additive. Every archived run has a durable watermark; old runs without journals remain snapshot-only. The queue now applies backpressure at 64 snapshots instead of growing indefinitely. HTTP replay creates a separate Simulation and never acquires/mutates the live instance. Frontend playback requests confirmed historical states and hides live command controls.

1. Phase 1: fix account-dependent test assumptions using mocked AI boundaries, preserve all lifecycle assertions, and record actual microbenchmarks.
2. Phase 2: serialize the *same* Simulation internal state (including RNG), ordered external command journal and periodic checkpoints; add additive migration now because replay depends on it. Validate versions/checksums/sequence and expose isolated seek/playback. Old runs remain snapshots with replay explicitly unavailable.
3. Phase 3: explicit non-preemptive return journey to the nearest reachable available compatible station, deterministic tie by station ID. Never dispatch a returning/blocked-return unit. Safe reroute and return events.
4. Phase 4: configurable deterministic district peaks and timed road events, separate manual/dynamic/closure fields, entered-edge traversal cost latched until safe node. Dynamic traffic off preserves manual behavior.
5. Phase 5: bounded isolated experiment runner, nearest-cost vs first-eligible policy on identical seeded scenarios; recorded metrics/sample counts/timings and CSV.
6. Phase 6: baseline vs greedy vs deterministic simple station placement on identical graph/incident samples; proposals do not mutate live state.
7. Phase 7: structured AI facts including experiment metrics, explicit fact/hypothesis/recommendation instructions, labelled deterministic offline fallback; live success remains credit-dependent.
8. Phase 8: bilingual replay/lab/coverage controls, real server data, return/dynamic traffic states and event pagination, responsive loading/error states.
9. Phase 9: migration-copy tests, incomplete-data recovery rules, bounded queue/history/capacities, concurrency/long-run tests, measured performance and code splitting; final docs/gap report.

Each coherent phase must build and pass focused tests before dependent work. Test counts/results will be appended only after observation. New features do not permit rebuilding the app or replacing existing algorithms.

## Risks and validation gates

Phase 6 core gate passed: 96 NEXUS 3 checks. Coverage compares baseline/greedy/evenly-spaced candidate IDs on identical seeded incidents and a frozen authoritative graph snapshot. New stations hypothetically serve both types; existing station eligibility/availability remains respected. Costs come from the custom Dijkstra. The objective is covered count, then fewer unreachable samples, then smaller total reachable travel cost. It is potential travel-time coverage, excludes fleet queues/service and never applies stations to live state. Persisted experiment metrics and CSV match the calculated results.

Phase 5 core gate passed: 79 NEXUS 3 checks plus 316 original checks. Benchmark tests compare complete deterministic row data excluding measured execution time, check identical generated-incident signatures across policies, real sample denominators, CSV row counts and null metrics when no incidents/arrivals exist. API/UI integration and exported live CSV artifacts will be checked after the research pages are wired. This is a bounded synchronous HTTP experiment outside the live-state mutex, with a separate lab mutex and explicit busy response.

Phase 4 core gate passed: 57 NEXUS 3 checks plus 316 original checks; frontend build validated 402 bilingual keys. Tests prove deterministic peak cycles, effective cost formula, cost latched on entered edges, temporary closure expiry preserving manual closure, checkpoint continuation and atomic rejection. Formula: baseCost × manualFactor × max(1, applicable endpoint district peaks, active road-event factors); closed = manualClosed OR any active temporary closure. Traffic disabled without timed events preserves manual v2 behavior.

Phase 3 core gate passed: 41 NEXUS 3 checks plus original 316 checks; frontend build and 7 geometry/model checks passed. Return policy is non-preemptive, closest reachable open compatible station with station-ID ties. Returning/return-blocked units remain unavailable. New tests cover detours, entered-edge closure, no eligible station, reopening, return-time utilization, no double assignment and checkpoint round-trip. `returnToStation:false` explicitly retains v2 release-at-incident behavior for comparison/regression profiles.

Phase 2 gate passed: 23 new C++ checks, original 316 core checks, all 11 REST children, isolated replay HTTP test and the replay browser flow passed. Explicit accessible selector names were corrected and reverified. Subsequent engine-model revisions reject incompatible development recordings while preserving snapshots.

### Phase 1 observed results

All 9 original browser scenarios subsequently passed (1.6 minutes), using explicit mocked AI boundaries; Phase 1 regression gate passed before replay source edits.

The C++ build and 316 checks passed. All 11 REST child tests passed (12 including parent) after isolating the trusted AI service on a test port. The user's .env was unchanged. AI test fixtures are explicitly mocked rather than dependent on real quota.

Actual direct baseline measurement is stored in `phase1-baseline-performance.json`: 5,000 Dijkstra queries averaged 0.003283 ms; 200 complete snapshot/JSON serializations averaged 1.339138 ms (31,883 bytes); 6,000 fixed steps averaged 0.001332 ms; 100 asynchronous snapshot writes including database creation and shutdown flush took 166.30 ms total. These are local microbenchmarks, not production guarantees. REST under concurrent browser activity averaged 7.4 ms in that run.

- Replay must restore RNG, counters, route versions, pending/replan state and command order, not just public telemetry. Equal-time commands use sequence order; automatic incidents are reproduced once by RNG.
- Command/checkpoint/end metadata must commit atomically. Incomplete runs replay only through their durable watermark. Checksums detect corruption, not malicious tampering.
- Return travel cannot dereference incident -1; tests must cover closures/station unavailability/new incidents.
- Traffic changes cannot change position discontinuously; entered-edge cost is pinned until the next node.
- Replay/experiments cannot touch the live Simulation, allocate duplicate live units or alter its revision.
- New experiment policies and coverage metrics must state denominators and null/no-sample behavior. CPU timings are not deterministic outcome metrics.
- Existing database and .env must be preserved. Migration tests use copies/temporary databases; no secrets enter logs, frontend or reports.
- Active memory/backlog limits and on-disk retention must be documented explicitly, never silently drop durable commands/events.

## Final implementation gates

Phase7: 15 actual AI/config tests passed, including mocked structured facts, unknown metric rejection, malformed JSON, quota, timeout and deterministic offline summaries. Live successful OpenAI remains externally blocked by the prior exhausted-credit response. No credentials were printed or changed.

Phase8: integrated lazy replay/benchmark/coverage pages, actual charts/CSV, return statuses, station reception, traffic events and event paging. Focused browser checks passed. The extended station control test exposed asynchronous checkbox reversion; a pending local input state with backend confirmation/rollback fixed it, and the focused regression passed. See final verification for the subsequent full browser result.

Phase9: Release build and both CTest executables passed; the original316 plus112 NEXUS3 checks passed. New tests include a previous-schema copy with unchanged source, unsupported schema rejection before table changes, forced SQLite rollback/health error,5,000 incidents and6,000 additional steps, complete event paging beyond the2,000-event live tail, bounded-queue drain, isolated concurrent experiments and provider-service disconnection. All14 REST Node tests passed. Frontend geometry/model suite now has9 passing tests. Actual timings are saved in nexus3-performance.json. Disk history deliberately grows without automatic deletion; public snapshots, active incidents, commands and writer queue have explicit limits.

Current methods, data-flow diagrams, API, oral-defense demo, final gaps and verification supersede older NEXUS Mini2 reports. Actual five-scenario/three-seed/two-policy exports are generated with scripts/export-research.mjs and checked against stored JSON values; no production performance or successful paid AI response is inferred.
