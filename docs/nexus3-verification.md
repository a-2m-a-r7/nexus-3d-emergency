# NEXUS 3.0 executed verification

Executed locally on Windows x64, MSVC19.44, CMake3.31.6, Node25.8.0, npm11.11.0, Playwright1.51.1 and installed Chromium1248 with headless WebGL/SwiftShader. This is a local educational build, not a production qualification. Phase0 was recorded before feature edits in [upgrade-plan.md](upgrade-plan.md).

## Final observed checks

| Command/check | Observed result |
|---|---|
| CMake Release build | Passed; C++17 core/server/test/performance executables built |
| `ctest --test-dir backend/build -C Release --output-on-failure` | Both test executables passed |
| `backend/build/Release/nexus_tests.exe` | 316 original checks passed |
| `backend/build/Release/nexus_v3_tests.exe` | 112 new checks passed |
| `node --test backend/tests/*.test.mjs` | 14 Node tests passed, including the REST parent and its11 children, replay and experiment integration tests |
| `node --test ai/*.test.mjs` | 15 passed; provider responses explicitly mocked, including structured fact validation, malformed output, quota/rate-limit/timeout and offline fallback |
| `npm --prefix frontend run test:models` | 9 passed, including return routes without an incident and confirmed station-availability revision reuse |
| `npm --prefix frontend run build` | Strict TypeScript/Vite passed;454 bilingual keys validated |
| `npm --prefix frontend run test:e2e` | **All14 browser scenarios passed in1.5min** after the station-control fix |
| `node scripts/export-research.mjs` | Five scenarios × three seeds × two policies =30 actual CSV rows; one60-sample station experiment; active snapshot unchanged |
| Exported CSV cell verification | All30 rows and21 columns matched JSON values; numeric comparison accounts for equivalent JSON double formatting |

The expected `SQLite snapshot write failed` line in the new C++ suite comes from an injected SQLite trigger failure. That test verifies rollback and sticky persistence error; it is not an unreported final-suite failure. A station checkbox initially reverted until the asynchronous backend response; pending input/disable/rollback behavior fixed it. The focused test then passed, followed by the full14-browser suite. Earlier failed attempts remain historical evidence, not current passing claims.

The new suite covers deterministic checkpoints and intermediate/end reconstruction, RNG continuation, corruption/missing command/version rejection, old-schema migration on a copy with source version0 unchanged, future version rejection before table mutation, complete event history beyond the2,000-event snapshot tail, queue drain,5,000 incident capacity and6,000 additional steps, return closures/station availability/new-incident policy, temporal edge-cost continuity, benchmark reproducibility, null/no-sample metrics, coverage graph isolation, concurrent experiment409 handling and absent Node service. Existing reset ordering, stale snapshots, lifecycle, persistent restart, WebGL route pixels, camera/language preservation and mobile flows remain covered.

## Actual research files

- [nexus3-benchmark.json](nexus3-benchmark.json): saved experiments17–21, full configurations/rows/pooled summaries/raw response samples/signatures.
- [nexus3-benchmark.csv](nexus3-benchmark.csv):30 actual scenario/seed/policy rows from stored results.
- [nexus3-coverage.json](nexus3-coverage.json): saved experiment22, frozen graph/source provenance,60 identical samples, baseline/greedy/simple proposals.
- [nexus3-performance.json](nexus3-performance.json): actual direct C++ timing sample; baseline is [phase1-baseline-performance.json](phase1-baseline-performance.json).

Export configuration: duration180sim s, seeds42/202/404, return enabled, route-comparison delay0, dynamic peaks enabled; interval6 except high_demand interval3. These explicit experiment overrides are stored, not silently inferred from preset names. Comparing different scenario loads is descriptive; policy comparisons within a scenario use identical workloads.

Examples from the exported measurements:

| Scenario | Nearest-cost arrival samples / mean(s) | First-ID samples / mean(s) | Completion fractions |
|---|---|---|---|
| normal |28 /49.82|29 /53.29|0.300 /0.300|
| simultaneous |37 /61.20|38 /62.18|0.307 /0.316|
| main_closure |28 /52.59|29 /56.07|0.300 /0.311|
| high_demand |35 /64.93|35 /65.30|0.167 /0.167|
| isolated |28 /43.24|28 /46.24|0.301 /0.290|

These outcomes do not establish a universally superior policy; sample counts differ because arrival/completion are outcomes. Pending/unreachable/backlog metrics and P95 are in the complete artifacts. For the exported frozen graph at threshold25sim s, baseline covers24/60, greedy57/60 (nodes54,15), and simple53/60 (nodes26,74). This is measured potential travel coverage under the stated assumptions, not an operational response forecast or global optimum.

## Performance sample and bundles

| Release microbenchmark | Phase1 baseline | NEXUS3 observed |
|---|---|---|
|5,000 Dijkstra queries, mean |0.003283ms|0.002470ms|
|200 snapshot+JSON serializations, mean |1.339138ms|1.153533ms|
|Initial snapshot bytes |31,883|44,003|
|6,000 fixed steps, mean |0.001332ms|0.001269ms|
|100 writer snapshots, total incl setup/drain |166.30ms|175.91ms|

These are single local samples with background desktop/test activity, no confidence intervals and changed return/config semantics; they are not strict like-for-like speedup claims. Routing checksum remains139050. The isolated HTTP suite observed1.9ms mean across20 snapshot requests on the100-node city, with a broad500ms regression guard. The final browser run sampled101 frames in~1011ms under SwiftShader; this is not a physical-device FPS guarantee.

Final production chunks: main309.11KB (93.88KB gzip), research12.49KB (4.01KB gzip), lazy City908.41KB (246.58KB gzip), CSS46.92KB. Main code was split from the heavy scene; the Three.js chunk still emits the >500KB warning. A smaller main chunk does not by itself prove faster initial 3D loading.

## Provider verification boundary

The existing ignored server credential was preserved and never printed. A prior real C++→Node→OpenAI request returned429 `credit_balance_exhausted` / `insufficient_quota`. **No real successful response is verified.** Current deterministic tests mock provider output; browser tests use mocked failure or explicit local-only analysis and make no paid provider requests. Structured-output shape was checked against the official [Structured Outputs guide](https://developers.openai.com/api/docs/guides/structured-outputs) and [GPT-4.1 mini model reference](https://developers.openai.com/api/docs/models/gpt-4.1-mini).

Remaining limits and unverified environments are explicit in [nexus3-gaps.md](nexus3-gaps.md). Methods/denominators/capacity/recovery details are in [nexus3-methodology.md](nexus3-methodology.md). Browser screenshots are actual captures: [replay Arabic](nexus3-replay-ar.png), [benchmark English](nexus3-benchmark-en.png), [coverage Arabic](nexus3-coverage-ar.png).
