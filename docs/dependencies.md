# Pinned dependencies and source notices

C++ dependencies are vendored so CMake does not depend on a package manager or network access:

| Dependency | Version | Source | License |
|---|---|---|---|
| cpp-httplib | 0.20.1 | [upstream header](https://github.com/yhirose/cpp-httplib/blob/v0.20.1/httplib.h) | MIT; notice included in header |
| nlohmann/json | 3.12.0 | [upstream single header](https://github.com/nlohmann/json/blob/v3.12.0/single_include/nlohmann/json.hpp) | MIT; notice included in header |
| SQLite amalgamation | 3.50.4 (`3500400`) | [official archive](https://www.sqlite.org/2025/sqlite-amalgamation-3500400.zip) | Public domain; source notice included |

Frontend packages and transitives are locked by `frontend/package-lock.json`. Direct runtime packages are React/React DOM 19.1.0, Vite 6.3.5, TypeScript 5.8.3, Three.js 0.176.0, React Three Fiber 9.1.2, Drei 10.0.8, Tailwind CSS/Vite plugin 4.1.5, and Lucide React 0.468.0. Development dependencies include Playwright 1.51.1 and Prettier 3.5.3. Their npm package directories retain upstream license files. Use `npm ci` to reproduce the tested dependency tree.

The optional AI service uses only Node built-ins and HTTPS `fetch`; it introduces no SDK or third-party service beyond the explicitly configured OpenAI API. AI implementation reference: [official Responses API](https://developers.openai.com/api/reference/resources/responses/methods/create).

No external image assets, fonts, route service, or city datasets are required. Buildings and vehicles use local custom geometry. Required DSA implementations are project code, not third-party libraries.
