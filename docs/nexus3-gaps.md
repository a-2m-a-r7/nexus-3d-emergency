# NEXUS 3.0 final requirement status

Current evidence is recorded in [nexus3-verification.md](nexus3-verification.md). Original phase-0 evidence/classification remains in [upgrade-plan.md](upgrade-plan.md); it describes the pre-upgrade state, not current gaps.

| Requirement | Final status | Evidence / limit |
|---|---|---|
| Audit before edits and reproducible baseline | Completed | Phase0 audit and phase1 performance JSON were recorded before dependent feature edits |
| Existing C++/REST/bilingual/3D features preserved | Completed, tested | Original316 checks and original browser scenarios retained; account-dependent tests now explicitly mocked |
| Deterministic historical replay | Completed, tested | Full internal checkpoints/RNG, ordered commands, same Simulation engine, seek/play/speed UI, intermediate/end equality and live isolation |
| Legacy/corrupt/incomplete recordings | Completed, tested | Original snapshots queryable; migration on copy; checksums/sequences/version/watermark validation; old recordings cannot be retroactively reconstructed |
| Return to compatible station | Completed, tested | Non-preemptive return, station reception control, safe edge completion/rerouting/blocked policy, actual utilization and route rendering |
| Deterministic temporal traffic | Completed, tested | District peaks and temporary events, distinct manual/dynamic/closure factors, latched entered-edge cost, repeatability/checkpoint tests |
| Benchmark Lab | Completed, tested | Two policies, fixed seeds, actual sample denominators/metrics, saved results/charts, HTTP/CSV isolation and concurrency tests |
| Station coverage | Completed, tested | Frozen live graph, identical generated samples, baseline/greedy/simple, district coverage, valid candidate IDs; proposals never applied |
| Grounded AI facts and offline analysis | Completed, tested | Structured fact-ID validation/local value rendering; clearly labelled hypotheses/recommendations/local summaries; mocked provider errors and service disconnection |
| Real successful OpenAI answer | **Blocked externally** | Prior real call returned credit_balance_exhausted / insufficient_quota. Credential presence is not a successful request. No new paid retry or successful answer claimed |
| Arabic/English/mobile/accessibility | Completed, tested | New research controls/translations, replay RTL, responsive research pages, keyboard-labelled forms, accessible station controls and event paging |
| Schema migration/writer lifecycle | Completed, tested | Additive schema1, legacy copy unchanged, future version rejection, bounded FIFO/drain, stale-write guards and injected transaction failure |
| Long runs / capacity / pagination | Completed within declared bounds | 5,000 incidents, 2,000 live events, 10,000 journal entries, 64 queued snapshots, event pages≤200; complete event deltas remain durable |
| Performance measurements and code splitting | Completed, bounded local evidence | Actual JSON timing samples and lazy research/City bundles; heavy Three.js chunk warning remains |
| Automatic disk retention / multi-user production scale | Outside current scope | SQLite history grows deliberately; no automatic deletion. Full snapshots are still polled. No production-grade capacity claim |
| Linux/macOS build and low-end physical mobile hardware | **Unverified here** | Windows MSVC and headless Chromium/SwiftShader were executed; portability instructions are not proof of another environment |
| Live automatic resume after restart | Deliberate policy | Restart starts a new run. Recorded previous runs remain inspectable/replayable through their committed watermark |
| Globally optimal station layout / operational response forecast | Not claimed | Greedy and simple alternatives are measured educational experiments; coverage excludes queue/fleet/service effects |

There is no fabricated benchmark, placeholder sample metric, claimed provider success, or station-application action in this delivery. Remaining Three.js bundle weight, full-snapshot polling and deliberate disk growth are documented engineering limits rather than hidden completion claims.
