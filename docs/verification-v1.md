# Verification record — 22 October 2026

The complete local story is: React control → REST validation → authoritative C++ simulation/data structures → immutable state snapshot and SQLite queue → rendered 3D/management view. The browser never owns dispatch or routing.

## Environment actually used

- Windows x64; Visual Studio 2022 / MSVC 19.44.35217, Windows SDK 10.0.26100.
- CMake 3.31.6-msvc6, Node.js 25.8.0, npm 11.11.0.
- Playwright 1.51.1 with the existing Chromium executable under `chromium-1248` and `--enable-unsafe-swiftshader` for headless WebGL.
- C++ SQLite source linked statically; no external database service.

## Executed results

| Check | Actual result |
|---|---|
| `scripts/build.ps1` | Passed: CMake configuration, Release compilation, CTest, clean `npm ci` from lockfile, strict TypeScript, Vite production bundle |
| `nexus_tests.exe` | **98 checks passed** across graph, Dijkstra, heap, hash, simulation, and SQLite |
| CTest | **1/1 executable passed**; checks remain active in Release |
| `node --test backend/tests/api.test.mjs` | **7 integration subtests passed**; Node reports 8/8 including parent suite |
| `node --test ai/explain.test.mjs` | **5/5 passed** |
| `npm run test:e2e` | **2/2 browser scenarios passed** |
| `scripts/start.ps1` | Successfully started C++ on 8080, optional AI on 8081, Vite on 5173 |

Browser checks exposed an ambiguous form label, 3D HTML labels stacking above a dialog, and a map empty-space handler clearing HTML marker selection. These were fixed before the final passing run. An early movement assertion incorrectly assumed the first edge always changed X; it was corrected to test actual two-dimensional displacement because a valid shortest path can begin along Z.

## Boundary evidence

| Boundary | Verified behavior |
|---|---|
| UI → API | Manual form created the backend incident; start/pause/resume/speed/reset/configuration/road controls changed confirmed server state |
| C++ → DSA | Core tests verify actual heap ordering/rebuild, forced chained-hash collisions/resizing, and custom Dijkstra paths including zero cost, closed roads, invalid nodes, unreachable nodes, and identical endpoints |
| Worker → lifecycle | REST suite observed changing vehicle coordinates, replan after a closure, arrival, service completion, release, and matching event/metric counts with no browser attached |
| Pause → clock | REST and browser tests confirmed no simulation-time advancement while paused |
| Generator → incidents | Fixed-seed core simulations matched; REST and browser tests observed time-scheduled automatic incidents |
| Engine → SQLite | Final saved incident records/analytics matched after stopping and restarting a separate C++ server with the same temporary DB |
| API → UI | Incident details/status, fleet telemetry, route cost, activity filter, analytics chart, and empty state after reset reflected server data |
| Browser → 3D | A WebGL canvas rendered the actual graph city; no uncaught page errors in the manual lifecycle scenario |
| Responsive layout | A 390×844 viewport rendered the city, navigation and controls without document horizontal overflow |
| AI failure → application | Real C++ endpoint and trusted service returned a clear missing-key error; simulation endpoints stayed usable |
| AI → provider contract | Isolated tests verified authoritative snapshot payload, Responses text extraction, rate limit, timeout, malformed output, and provider errors |

Screenshots were captured during a real paused run with backend-generated incidents and a manually created medical assignment:

- [Desktop screenshot](screenshot-desktop.png)
- [Mobile screenshot](screenshot-mobile.png)

## Limits of this verification

- No paid live OpenAI request was made; no dedicated API key was configured. Success parsing/provider failure handling were tested with isolated provider responses. Missing-key behavior was tested through the live local services.
- Linux/macOS commands are provided but were not executed in this Windows environment.
- Vite reports a large Three.js-containing bundle (~1.14 MB before gzip, ~318 KB gzip). This is a build warning, not a failed build. No production performance or long-duration load benchmark was claimed.
- Persistence is asynchronous and can lose the latest unflushed second/command on forced termination. Active-run restoration is not implemented; historical snapshots remain available.
- Browser screenshots are evidence of tested states, not a promise that wall-time clicks reproduce the same exact simulation timestamp. Deterministic comparisons require the same command sequence at the same simulation steps.
