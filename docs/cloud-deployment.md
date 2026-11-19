# Vercel online demonstration

`Dockerfile.vercel` compiles the unchanged C++17 engine and runs its CTest suites on Linux, then builds the React production frontend. The Node gateway in `cloud/server.mjs` serves static files and proxies each visitor's requests to a separate native C++ process and SQLite database in the container's temporary directory. It does not implement routing, dispatch, movement or experiment algorithms in JavaScript.

A random HttpOnly, SameSite cookie identifies a visitor. At most eight live demonstration sessions run per container; idle sessions expire after30 minutes. Cloud snapshots include an epoch identifier so a replacement container's fresh state is accepted even when its local run/revision counters are lower. Desktop execution does not add this metadata and retains the original behavior.

**Cloud state is temporary.** Vercel may stop idle containers or route traffic to another instance; a session can restart and its temporary history can disappear. The bilingual UI states this explicitly. This deployment is an educational online demonstration, not a durable multi-user service. Use the desktop submission for durable local SQLite history. Permanent cloud storage and globally coordinated sessions require a separate persistence architecture.

The Docker/Vercel build contexts exclude `.env`, local databases, logs, generated submission archives and node_modules. No personal OpenAI key is deployed. The optional Node analysis service can provide the labelled offline summary without provider credentials. A project-scoped server environment variable can enable a provider later, if its account has quota.

References: [Container Runtime](https://vercel.com/docs/functions/runtimes/container), [Services](https://vercel.com/docs/services). Container Functions autoscale and are not equivalent to an always-on machine with a durable local disk.
