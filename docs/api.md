# REST API — NEXUS 3.0

Vehicle snapshots include `alternatives` (up to four loopless routes with ordered `nodes`, `roads`, `cost`), `planningRemaining`, and `planningDuration`. Vehicle status `dispatched` means reserved and comparing routes at a fixed position; `en_route` begins after the backend countdown finishes. Configuration accepts `routePreviewSeconds` from 0 to 15 (default 4); zero disables the educational delay. Scheduled events expose departure deadlines. Manual route calculations return the full route record with alternatives; `lastRoute` keeps the same record. Alternative costs are ascending in the API, with the authoritative selected route first. Closure/congestion recalculates alternatives in C++.

All original endpoints remain available. New operations:

| Method | Path | Body / behavior |
|---|---|---|
| GET | `/scenarios` | IDs: normal, simultaneous, main_closure, high_demand, isolated |
| POST | `/simulation/scenario` | `{"name":"simultaneous"}`; allocate a fresh stopped run with a complete fixed configuration; persist old history |
| POST | `/roads/{id}/traffic` | `{"factor":3}`; range 1–8; effective cost = baseCost × factor × dynamicFactor; update movement, active route plans, and saved manual preview |

`citySize` is an integer 6–12; changing it is allowed only at time zero, stopped, without incidents. The default is 10×10 nodes and 179 roads with four district IDs (0 residential, 1 commercial, 2 industrial, 3 downtown). The four `districtRules` must be ordered by district ID, with nonnegative frequency weights, positive eligible total weight, and medical probability 0–1. `districtGeneration:false` selects the original city-wide distribution. See [the upgrade guide](upgrade.md) for complete preset definitions.

`city` now includes `layoutKey`, `size`, `networkRevision`, `districts`, and decorative `blocks`. Nodes include `district`; roads include `baseCost` and `factor`. Graph-derived road IDs and node topology remain authoritative. `lastRoute` includes the latest C++ path, ordered `roads`, origin/destination, unique per-run preview `id`, effective `cost`, `eta`, `status`, and `reason`; it is recalculated after network changes.

Vehicle telemetry adds `roads`, `routeVersion`, `routeCost`, `routeValid`, `currentEdge`, and `rerouteReason`. ETA is null while blocked or awaiting a safe replan. Previously entered closed edges may be completed; future closed edges are not drawn as a valid continuation. Incidents include `district`, `source` (manual/automatic/scenario), and machine-readable `reasonCode`.

Activity records add language-independent `code` and structured `params`, including full dispatch candidate costs, selected unit, route/road IDs, and reroute reason. `message` is retained as diagnostic/legacy text. Analytics adds district totals, arrival counts, and average response (null with no samples). History summaries include preset, seed, and node count; `/history/{id}` remains read-only.

Base: `http://127.0.0.1:8080/api`. The Vite app proxies `/api` to this address. Requests with bodies use `Content-Type: application/json`. All successful operations currently return **200**, including incident creation. The backend binds to loopback and is intended for a local university demonstration.

Errors have a stable shape:

```json
{"error":{"code":"invalid_request","message":"severity out of range"}}
```

Malformed JSON/invalid types/ranges return `400`, absent incident/vehicle/history IDs return `404`, unexpected internal failures return a generic `500`. Invalid graph node/road IDs return `400`. Request bodies are limited to 16 KiB. Unreachable routes are a successful calculation (`200`, `reachable:false`), not an HTTP failure. All responses set `Cache-Control:no-store`.

## Simulation

| Method | Path | Body / response |
|---|---|---|
| GET | `/health` | `{ok,engine,persistenceError}`; 503 if a writer failure was recorded |
| GET | `/simulation/state` | Full consistent snapshot: runId, revision, time, status, speed, preset, config, scheduledEvents, lastRoute, city, vehicles, incidents, analytics, activity |
| POST | `/simulation/start` | `{}` → running; idempotent in running state |
| POST | `/simulation/pause` | `{}` → paused; freezes simulation time |
| POST | `/simulation/resume` | `{}` → running; also starts a clean stopped run |
| POST | `/simulation/reset` | `{}` → new stopped run and full initial snapshot; preserves history and generator configuration, resets speed to 1 |
| POST | `/simulation/speed` | `{"speed":5}`; numeric 0.25–20, any value in range (UI offers preset values) |
| GET | `/simulation/config` | Current generator config, no secrets |
| PUT | `/simulation/config` | Partial merge of validated fields below |

Default config:

```json
{
  "automatic":true,
  "interval":18,
  "seed":42,
  "startDelay":5,
  "medicalProbability":0.6,
  "severityWeights":[4,3,2,1],
  "locations":[],
  "citySize":10,
  "districtGeneration":true,
  "districtRules":[
    {"district":0,"weight":3,"medicalProbability":0.85},
    {"district":1,"weight":2,"medicalProbability":0.65},
    {"district":2,"weight":2,"medicalProbability":0.25},
    {"district":3,"weight":3,"medicalProbability":0.6}
  ]
}
```

`interval` is 1–3600 sim seconds, `startDelay` is 0–3600, `seed` an integer 0–2147483647, `medicalProbability` 0–1, four nonnegative severity weights at most 1000 each with a positive total, and `locations` a list of valid node IDs (empty means all nodes). Unknown configuration keys are rejected. Saving schedules the next spawn at `time + interval`, except at time zero where `startDelay` is used. A changed seed resets the RNG. Configuration validation completes before any state change.

## Incidents

| Method | Path | Body / response |
|---|---|---|
| GET | `/incidents` | Current run's incident array |
| GET | `/incidents/{id}` | Incident record via custom hash lookup |
| POST | `/incidents` | Validated creation; returns record including assigned stable `id` |
| PATCH | `/incidents/{id}` | Pending only; optional `severity` and `description`; other fields rejected |
| POST | `/incidents/{id}/cancel` | Pending only; terminal cancellation, no dispatch |

Creation example:

```json
{"type":"medical","severity":1,"node":5,"description":"Instructor demo","service":3}
```

`type` is `medical` or `fire`; severity is an integer 1–4, where 1 is highest; node is a valid integer intersection ID; description is optional text of at most 2000 UTF-8 bytes; service is optional numeric 0.1–3600 sim seconds (default 12). The UI limits description input to 500 characters, and the backend enforces the byte limit. Invalid requests do not partially mutate the engine.

Records expose `status`, `vehicle` (`-1` if absent), creation/assignment/arrival/resolution timestamps (`-1` before an event), `wait`, and pending dispatch `reason`. Wait is creation-to-assignment time; while pending it grows with simulation time and freezes at cancellation if never assigned. States are `pending → assigned → en_route → on_scene → resolved` or `pending → cancelled`. The intermediate reservation is normally not visible between atomic snapshots.

## Vehicles and city

| Method | Path | Response |
|---|---|---|
| GET | `/vehicles` | Array of six active units |
| GET | `/vehicles/{id}` | One unit |
| GET | `/city` | `{nodes,roads,stations}` |
| GET | `/roads` | Graph's road array |
| POST | `/roads/{id}/close` | Close edge, replan affected assignments |
| POST | `/roads/{id}/open` | Open edge, retry blocked units |
| POST | `/routes/calculate` | `{"from":0,"to":35}` → route below |

```json
{"reachable":true,"nodes":[0,1],"roads":[0],"cost":4,"eta":4,"status":"ready","units":"sim_seconds"}
```

The above is a shape example; use the actual returned nodes/cost for the current road configuration. An unreachable result is `{"reachable":false,"nodes":[],"cost":null}`. Same-node routes return `[node]` and cost 0. Returned paths are the authoritative custom C++ Dijkstra results.

Vehicle state includes `node` (last reached intersection), `destination`, `incident`, `station`, `route`, zero-based `segment`, edge `progress` in `[0,1)`, interpolated `x,z`, remaining `eta` in sim seconds (`null` if blocked), `history` (incident IDs), and `reroutePending`. Available vehicles remain at their last incident location. Road cost is travel time, and road length is city geometry distance. IDs are stable within a run; pairs `(runId,id)` are globally unambiguous.

## Metrics, history, and AI

| Method | Path | Response / body |
|---|---|---|
| GET | `/activity` | Current run's ordered timestamped events |
| GET | `/analytics` | Counts, averageResponse, routeSuccess/routeFailed, reroutes, utilization, per-unit totals, completion timeline |
| GET | `/history` | Up to 50 most recently saved run summaries, including current run if saved |
| GET | `/history/{runId}` | Latest persisted full snapshot of that run |
| GET | `/ai/status` | `{available,configured}`; server availability and presence of a key, never credentials. Does not make a paid provider call. |
| POST | `/ai/chat` | `{"question":"Why was incident 1 dispatched first?","runIds":[1,2],"language":"en"}` |
| POST | `/ai/summarize` | Same schema; question may be omitted for a default summary |

AI questions contain 1–2000 characters; `runIds` is optional and contains at most two integer historical IDs. C++ fetches authoritative data; the browser cannot substitute the supplied snapshot. `language` is `en` (default) or `ar`; it never changes engine state. Response: `{answer,runId,revision}`. Error codes include `ai_not_configured` / `ai_unavailable` (503), `ai_rate_limit` (429), `ai_timeout` (504 from trusted service), and provider/unavailable failures (502). A disconnected trusted service becomes 503 at the C++ boundary. These errors do not pause or alter the simulation.

Metrics:

- `total`: all created records this run, including cancellations.
- `pending`: not assigned; `active`: assigned, en route, or on scene (including incidents whose unit is blocked).
- `resolved` and `cancelled`: separate terminal counts. `total = pending + active + resolved + cancelled`.
- `averageResponse`: sum of `(arrival-created)` divided by recorded arrivals, including on-scene incidents; null before the first arrival.
- `routeSuccess` / `routeFailed`: every valid Dijkstra attempt, including all candidate vehicles, explicit route requests, and reroutes. Pending work is retried after relevant membership, priority, availability, or network changes.
- `reroutes`: replan attempts, including failed attempts; distinct from `routeFailed`.
- Unit utilization: busy simulated update time (comparison + travel + blocked + service + station return) divided by elapsed simulated time; fleet utilization divides total busy time by `elapsed × vehicleCount`. Returns 0 at time zero.
- `timeline`: actual resolved event times and IDs, sorted by time; UI plots cumulative completions.


## NEXUS 3 research and lifecycle endpoints

All paths below use the same /api base. The existing endpoints above remain supported.

| Method | Path | Request / result |
|---|---|---|
| GET | /replay/{runId}/meta | Durable version/seed/config/run/revision/lastTick/lastSequence/closed/checksum |
| GET | /replay/{runId}?time=12.3 | Read-only reconstructed snapshot, floors to 0.1s; replay metadata identifies source |
| GET | /events?run=1&before=100&limit=50&kind=traffic | Descending IDs, items and nextCursor; limit 1–200; before=0 starts newest |
| POST | /stations/{id}/availability | {"available":false}; reception policy, does not delete station |
| GET | /traffic/events | Active temporary road events |
| POST | /traffic/events | {"road":0,"duration":10,"factor":2,"closed":false}; 1–3600 sim seconds, factor 1–8 |
| DELETE | /traffic/events/{id} | End a temporary event; manual closure/factor remains |
| POST | /benchmarks | {"scenario":"normal","duration":180,"interval":6,"startDelay":1,"seeds":[42,202,404],"dynamicTraffic":true} |
| POST | /coverage | {"budget":2,"samples":60,"seed":42,"threshold":25,"candidates":[1,2,3,4]}; candidates optional |
| GET | /experiments | Latest 50 saved experiment summaries, including experimentId/kind/configuration/engine |
| GET | /experiments/{id} | Complete saved result, rows/configuration/versions/sample data |
| GET | /experiments/{id}/csv | Benchmark-only CSV attachment; null sample metrics exported blank |

Experiment requests return stored result plus experimentId and created timestamp. Both execute independent engines/frozen graphs outside the live mutex. A concurrent research request returns 409 experiment_busy. Inputs are bounded; invalid candidates/seeds/duration fail with 400. Missing saved records return 404. Replay errors return 422 with replay_legacy, replay_invalid, replay_incomplete, replay_incompatible or replay_range. A legacy snapshot stays readable via /history/{id} even without replay.

New configuration: returnToStation:boolean (default true), dispatchPolicy:nearest_cost|first_available (default nearest_cost), dynamicTraffic:boolean (default false), trafficPeriod:integer 10–3600 (default120), districtPeaks:four ordered objects {district,start,end,factor}; 0 <= start < end <= period, factor1–8. Vehicle telemetry adds returning/returnStation/returnSeconds/edgeCost; status returning or return_blocked is unavailable. Road telemetry distinguishes baseCost, factor (manual), dynamicFactor, manualClosed, trafficClosed, closed and cost. Snapshot trafficEvents contains active events.

POST /ai/chat additionally accepts allowOffline:boolean, offlineOnly:boolean and experimentIds:at most two saved benchmark IDs. Existing runIds still supports two historical summaries. Structured success returns answer, provider:"openai"|"offline", runId/revision and cited evidence/analysis when Node is available. Offline fallback may include sanitized providerError. Entire-service fallback returns a smaller C++ analytics summary. OfflineOnly never requests OpenAI. No analysis executes actions. Defaults keep provider-only error behavior for API callers; the UI explicitly enables fallback. ai_invalid_output is a 502 error; quotas remain429 and timeouts504. NEXUS_AI_PORT configures the C++ trusted-service destination (default8081); tests use an isolated mocked port.

See [methodology and capacity/recovery policies](nexus3-methodology.md) for metric denominators, replay ordering, safety limits and interrupted-write behavior.
