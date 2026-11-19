> Historical NEXUS Mini 2 report. Current NEXUS 3 verification: [nexus3-verification.md](nexus3-verification.md); current requirements/gaps: [nexus3-gaps.md](nexus3-gaps.md).

# NEXUS Mini 2 — verification record

## Later live AI connection check

An API key was configured in the ignored server-only `.env`. The trusted service reports `available:true, configured:true`. A live provider request returned HTTP 429 with `error.code:credit_balance_exhausted` and `error.type:insufficient_quota`; no successful model answer was obtained. Provider billing credits require account-owner action. The application now distinguishes `ai_credits_exhausted` and `ai_quota` from transient `ai_rate_limit`, with Arabic/English guidance and no raw provider text forwarded. The mapped exhausted-credit error was verified through the real C++ → Node → OpenAI path. The focused AI/configuration suite now has **9 passing tests** and the frontend production build validates **351 bilingual keys**. Earlier missing-key reports below describe the earlier configuration.

## Latest specification review and pre-departure comparison

Verified on 22 October 2026 after implementing the user's multi-route comparison request:

- CMake Release build: passed with the unused-variable warning removed.
- Core executable: **316 checks passed**, including parallel-edge reconstruction, loopless Yen alternatives against exhaustive small-graph route costs, finite effective costs, authoritative vehicle holding/departure and pause preservation.
- REST: **11 subtests passed** (12 including parent), including concurrent reset ordering and real alternative paths in route responses. Latest local snapshot latency sample: 3.1 ms average; not a production benchmark.
- AI/configuration: **7 tests passed**; live successful OpenAI responses remain untested without a key.
- Frontend models: **7 tests passed**, including exclusion of closed alternative routes and shortest-route emphasis ordering.
- Strict TypeScript and Vite production build: passed, **349 bilingual keys** validated. The Three.js bundle-size warning remains explicit.
- Browser: **all 9 scenarios passed**. The new comparison scenario proves no vehicle movement before departure, four actual backend paths/costs, pause/Arabic state preservation, closed-road exclusion, comparison restart after closure, and movement only on the confirmed replacement route. Older lifecycle assertions now allow 10 seconds to account for the new deliberate four-second comparison, while keeping their movement/state assertions.

The original and upgrade specs were audited in [completion-audit.md](completion-audit.md). See the [comparison screenshot](route-comparison-map.png) and [full Arabic view](route-comparison-ar.png). No full animated replay or live paid OpenAI success is claimed.

The focused comparison test also passed after capturing desktop/mobile map screenshots and asserting the comparison card stays below map controls. The card sits above Drei HTML labels so labels cannot cover its costs on small screens.

## Earlier vehicle route / AI configuration correction

The previous checks verified route metadata but missed that automatic dispatch did not populate the manual `lastRoute` field. Vehicle paths therefore required selection. Remaining backend vehicle routes now render automatically; the active route is cyan, other dispatched routes are muted, and clearing selection keeps the paths. The overlay disables fog and tone mapping, uses a wider line, and does not write depth or rely on frustum bounds during drawing.

Reverified: CMake Release build; CTest; 10 REST subtests (11 including parent); 7 AI/configuration tests; 6 frontend model tests; strict TypeScript/Vite build with 339 bilingual keys; **all 8 browser scenarios passed**. The new browser regression compares cyan pixels in actual WebGL screenshots before and after dispatch (over 100 additional pixels), verifies the backend road IDs without selection, then clears selection and checks the route remains. [Inspected screenshot](vehicle-route-fix.png).

The trusted AI service now reads the project `.env` on each request. A test saves and changes test-only credentials after service configuration is first read and verifies reload plus environment precedence. `/api/ai/status` exposes only availability/configuration booleans; the English/Arabic assistant UI explains the missing key and provides a recheck button. A blank ignored `.env` was prepared. **No real OpenAI key was obtained or paid live request tested.** Actual successful-provider behavior remains tested with isolated responses. OpenAI Developers was suggested for account connection; connection has not been confirmed.

Verified locally on 22 October 2026, Windows x64, MSVC 19.44, CMake 3.31.6, Node 25.8.0, npm 11.11.0. Browser tests used Playwright 1.51.1 and installed Chromium (`chromium-1248`) with headless WebGL/SwiftShader enabled. The original version's report is preserved in [verification-v1.md](verification-v1.md).

## Actual executed checks

| Command/check | Result |
|---|---|
| CMake Release build | Passed |
| `nexus_tests.exe` / CTest | **279 core checks**, one CTest executable passed |
| `node --test backend/tests/api.test.mjs` | **10 REST integration subtests passed**; Node reports 11 tests including parent |
| `node --test ai/explain.test.mjs` | **6 passed**, including Arabic authoritative evidence/history payload |
| `npm --prefix frontend run check:i18n` | **331 bilingual keys**, nonempty pairs, matching placeholders, known status keys, JSX/accessibility label scan passed |
| `npm --prefix frontend run test:models` | **5 passed**: graph-valid geometry, progressive prefixes, closure warning policy, stale graph prevention, translation/data preservation |
| TypeScript strict checks + Vite build | Passed; large Three.js bundle warning remains |
| `npm --prefix frontend run test:e2e` | **6 browser scenarios passed**, including both original lifecycle scenarios |

No failing test remains in the completed run. Earlier regressions were test assumptions about lowercase status text, duplicate generic entity selectors after adding the route panel, and the renamed assistant input label; selectors were updated without removing the original behavioral assertions.

## Acceptance matrix

| # | Requested acceptance behavior | What actually verified it |
|---|---|---|
| 1 | Expanded city matches backend graph | Core checks: 100 nodes, 179 roads, four districts/stations, all 100 nodes reachable from 0; 144-node configuration also connected. Browser inspected graph metadata and rendered WebGL. |
| 2 | Arabic/English translations and RTL/LTR | 331-key validation plus browser navigation through every major Arabic screen, correct `html.lang/dir`, Arabic errors, help, activity, AI UI, and mobile layout. |
| 3 | Language does not reset/mutate state | Browser deep-compared the entire paused backend snapshot before/after switching; selected incident, camera focus target, and the exact Canvas DOM element were preserved. Running clock also advanced through a switch with unchanged run ID. Preference survived reload. |
| 4 | C++ route drawn on graph roads | HTTP returns ordered road/node IDs; pure geometry checks reject missing/mismatched/closed edges. Browser compared rendered route road IDs with backend data. |
| 5 | Progressive route drawing follows path | Pure tests checked quarter/three-quarter prefixes on a turn; browser observed animation progress >0, then 1, with final point count matching backend nodes. No frontend Dijkstra exists. |
| 6 | Vehicle follows authoritative route | Original REST/browser lifecycle checks observed edge progress and backend coordinates, then arrival/service/resolution. Rendering smoothing is restricted to one confirmed edge and never extrapolates. |
| 7 | Closures cause valid alternatives | Core/REST/browser checks close a used road, observe safe replan/new IDs and recorded reroute, and exclude the closed road from the replacement. |
| 8 | Unreachable destination is accurate | Isolated district scenario: C++ returns unreachable for 0→66, medical incident remains pending with unreachable reason, UI displays no path; reopening an entrance restores reachability. |
| 9 | Congestion changes cost/routing | Free-flow 0→1 uses R0; factor 8 raises its effective cost and C++ chooses a costlier alternative avoiding R0. Manual preview updates after backend network change. Invalid factor 0 is rejected atomically. |
| 10 | Automatic/manual incidents are real | Original form/generator browser tests and core/REST lifecycle tests pass. District rules forced ten generated fire incidents into the industrial district in core checks. |
| 11 | Presets are reproducible | Each of five presets was run twice with identical fixed steps; city, incidents, and analytics matched. Invalid preset leaves state unchanged. |
| 12 | Works without AI credentials | Real C++/Node boundary returned clear missing-key errors in both English and Arabic; simulation controls and endpoints continued working. |
| 13 | Responsive at intended city size | All interactive flows ran on the 100-node/179-road city. Twenty live snapshots under high demand averaged **1.9 ms** locally. One headless browser sample recorded **148 animation-frame callbacks in 1024 ms**. These are informal local observations, not a production SLA or universal FPS claim. |

Additional verified behavior: a focus-on-vehicle action opened the actual map target; navigation/side panels collapsed; full-city view kept the language switch accessible; mobile RTL had no document horizontal overflow; events exposed real dispatch candidates; reading a saved snapshot left the entire live state unchanged.

The browser outage test intercepted state polling, verified that displayed clock/metrics froze while the separate C++ backend continued advancing, switched the error message to Arabic, then reconnected to the real advancing state without a new run.

## Artifacts

- [Expanded city / full viewport](upgrade-city.png)
- [Arabic interface and focused incident](upgrade-arabic.png)
- [Arabic mobile layout](upgrade-mobile-ar.png)
- Original lifecycle screenshots are also regenerated by the regression suite.

## Honest scope limits

- **Full animated replay is not implemented.** The implemented timeline and saved scenario snapshots are explicitly read-only and labelled as snapshots, not replay.
- No live paid OpenAI call was made because no dedicated key was configured. Real missing-key behavior was checked; successful/provider-error payloads used isolated responses. AI explanation quality against a live model remains unverified.
- Linux/macOS instructions remain unexecuted in this Windows environment. A real hardware/laptop matrix and long-running load benchmark were not performed; the intended default 100-node city was exercised locally.
- A fresh server run is created after restart. Historical snapshots persist; active-run restoration is not claimed. Abrupt termination can lose unflushed asynchronous writes.
- Congestion is a deterministic road-delay model, not a calibrated traffic-flow model. No automatic station returns or multi-unit incidents. Long runs need pagination/retention. The production JS bundle remains about 1.19 MB before gzip (~333 KB gzip).

Final regression checks also reject oversized node IDs before numeric narrowing, reject non-finite internal severity weights, retain atomic configuration validation, mark blocked routes invalid, and clear the previous assignment's reroute reason when reusing a unit.
