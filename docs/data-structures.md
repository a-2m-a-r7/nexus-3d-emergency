# Custom data structures and algorithms

The implementation is in `backend/include/structures.hpp`; the actual simulation uses every required structure. STL vectors own storage, strings hold text, and `std::mt19937` supplies randomness. No STL priority queue, unordered map, routing service, or graph library implements the required structures.

Let `V` be vertices, `E` undirected roads, `P` pending incidents, `I` incident records, and `U` vehicles.

| Operation | Implementation | Time | Extra storage |
|---|---|---|---|
| Add vertex/road | Dense stable IDs + adjacency vectors | amortized O(1) | graph total O(V+E) |
| Neighbor list lookup | `adjacency[node]` | O(1); iteration O(degree) | O(1) |
| Road close/open/cost update | Indexed edge vector, validated ID | O(1) | O(1) |
| Find road joining two nodes | Scan one adjacency list | O(degree) | O(1) |
| Heap insert/extract | Binary heap, sift up/down | O(log P) | heap total O(P) |
| Heap peek/empty/size | Vector front/size | O(1) | O(1) |
| Heap rebuild | Bottom-up heapify | O(P) | O(P) input |
| Hash insert/find/update/remove | Separate chaining, load ≤0.75 | expected amortized O(1); worst O(I) | table total O(I) |
| Hash resize | Double bucket count and rehash all records | O(I), amortized over insertions | O(I) |
| Dijkstra | Adjacency lists + **custom** pair min-heap; lazy outdated entries | O(V + (V+E) log(max(2,E))) | O(V+E) |
| One dispatch cycle | Heap rebuild + consideration of every pending incident and eligible unit | O(P log P + P×U×Dijkstra), conservative bound | pending heap + one candidate route |

For a simple graph, `log E = O(log V)`, yielding the familiar Dijkstra bound. The explicit `log E` bound describes this implementation's lazy duplicate queue. Each successful relaxation adds an entry; extracted entries whose distance differs from the best distance are discarded. Predecessors reconstruct an ordered route. Nonnegative finite weights are accepted, including zero. Invalid endpoints throw, identical endpoints return one node/cost zero, and unreachable nodes return `reachable:false` with an empty path and null JSON cost.

## Heap invariant and dispatch priority

Each parent compares no greater than its children. Lower numeric severity wins (`1` critical, `4` low); ties compare creation time (older first), then stable incident ID. A pending incident's numeric priority is not recalculated by the browser. The engine rebuilds from canonical pending records when pending membership, priority, availability, or network state changes, and after edits/cancellation, preventing stale duplicate entries. Extraction only considers an incident once per cycle. Unassignable records are deferred and rebuilt into the heap after the cycle so a blocked high-priority medical incident does not prevent a reachable fire incident from using a fire truck.

Strict severity ordering may starve lower-severity work under sustained overload; this is a deliberate documented policy. Arrival age is represented by creation time for ties, without an undocumented aging boost.

## Hash ownership

The hash table owns each `Incident` value and is the canonical ID lookup used for creation, editing, cancellation, dispatch, movement updates, metrics, and snapshots. A vector of incident IDs provides deterministic traversal order; it is not a second mutable collection of records. Resizing can invalidate pointers, so the engine never retains incident pointers across insertions. Collision tests force every key into one bucket. No deletion endpoint is exposed; cancellation keeps terminal history consistent. The table's remove operation is independently tested.

## Distinct decisions

1. The incident heap decides **which incident is considered first**.
2. Eligibility maps medical incidents to ambulances and fires to fire trucks.
3. Dijkstra computes **how each eligible available unit can reach it**.
4. The configured policy decides **which eligible reachable unit is reserved**: minimum travel cost with ID ties (nearest_cost), or lowest ID (first_available).

The reservation and incident/vehicle updates occur under the same mutex. Completed/cancelled incidents cannot be reassigned. A dispatched vehicle is unavailable to every subsequent incident considered in that cycle.

## Tests

### Loopless route alternatives

`kShortestRoutes` implements bounded Yen enumeration with `K <= 4`. Start with the custom Dijkstra result; for each accepted path, retain each possible root prefix, ban the next road from previously accepted matching prefixes, exclude earlier root nodes to avoid cycles, and run Dijkstra for the spur. De-duplicate by road IDs, then accept the lowest-cost candidate from the pool. Original graph costs determine every returned cost. Closed roads stay excluded. This also supports parallel roads: predecessor **road IDs**, rather than an arbitrary edge between predecessor nodes, reconstruct the actual chosen path.

Let `D = O(V + (V+E) log(max(2,E)))`. This deliberately simple implementation copies graphs and linearly scans/de-duplicates its small candidate pool. A conservative bound is `O(K V (D+V+E) + K² V³)` time and `O(K V²+V+E)` space, including candidate path storage. `K` is fixed at at most four and the supported city has at most 144 nodes. Primary routing counters exclude explanatory alternative searches. A zero-weight graph, parallel roads, closed roads, looplessness and costs against exhaustive small-graph enumeration are covered in the core checks.

`core_tests.cpp` uses failure-throwing checks that remain active in Release builds, unlike `assert` with `NDEBUG`. It covers graph validation, disconnected vertices, alternative/closed/zero-cost routes, invalid endpoints, heap order/ties/rebuild, forced hash collisions/resizing/removal, lifecycle, time/speed/pause, cancellation, movement, blocked/rerouted units, deterministic schedules, metrics, and SQLite persistence. HTTP and browser tests validate the real integration boundaries separately.


## NEXUS 3 additions

Let C be candidate station nodes, N incident samples, S existing stations, B added stations, T replay ticks, and D the Dijkstra bound above. Return station selection is O(S D) per decision. Traffic update is O(E (4 + A)) in this direct implementation for A active road events, plus any triggered route searches; with peaks disabled, no events, and no outstanding factor reset it returns in O(1).

Benchmark work is the sum of actual fixed steps/dispatches for 2 policies × seed count; no constant-time simulation claim is made. Rows and raw arrival samples are bounded by duration/interval/seed limits. Coverage precomputes O((C+S) N D) routes, stores O(V N) costs, and scans trials in O(B C N (S+B)) time, including actual scoring and bounded result JSON construction. Greedy is explainable, not globally optimal.

Replay restores canonical internal records, then uses the existing step/command machinery for T ticks. SQLite chooses a checkpoint by indexed (run,tick,sequence), but command validation currently reads all bounded journal entries (up to10,000) before replaying the suffix. Incident metrics/snapshot serialization are O(I) plus completion timeline sorting O(I log I). The bounded 2,000-entry activity tail uses vector erasure O(2,000) on overflow; the durable event outbox prevents dropped history. This is appropriate to the stated small educational bounds, not a claim of an unbounded high-throughput event store.

## Sorting and searching algorithms

All custom sorting and searching templates live in `backend/include/structures.hpp` and are exercised across the engine and tests:

| Algorithm | Function | Time (best / average / worst) | Extra space | Stable | Engine usage |
|---|---|---|---|---|---|
| Merge Sort | `mergeSort` | O(n log n) / O(n log n) / O(n log n) | O(n) | Yes | Analytics completion `timeline` & incident sorting |
| Quick Sort | `quickSort` | O(n log n) / O(n log n) / O(n²) | O(log n) stack | No | Benchmark `sampleMetrics` & incident sorting |
| Heap Sort | `heapSort` | O(n log n) / O(n log n) / O(n log n) | O(n) (`MinHeap`) | No | Coverage station `candidates` & incident sorting |
| Insertion Sort | `insertionSort` | O(n) / O(n²) / O(n²) | O(1) | Yes | Sorting `locations` filter before binary search |
| Selection Sort | `selectionSort` | O(n²) / O(n²) / O(n²) | O(1) | No | Selectable via `sortWith` / `/api/incidents` & `/api/algorithms/benchmark` |
| Bubble Sort | `bubbleSort` | O(n) / O(n²) / O(n²) | O(1) | Yes | Selectable via `sortWith` / `/api/incidents` & `/api/algorithms/benchmark` |
| Linear Search | `linearSearch` | O(1) / O(n) / O(n) | O(1) | — | Coverage greedy duplicate check & search benchmark |
| Binary Search | `binarySearch` | O(1) / O(log n) / O(log n) | O(1) | — | District spawn location filter & search benchmark |
