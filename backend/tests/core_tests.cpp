#include "persistence.hpp"
#include "simulation.hpp"
#include <chrono>
#include <filesystem>
#include <iostream>
#include <thread>

using namespace nexus;
int checks = 0;
#define CHECK(condition)                                                                           \
    do {                                                                                           \
        ++checks;                                                                                  \
        if (!(condition))                                                                          \
            throw std::runtime_error(std::string("Failed: ") + #condition + " at line " +          \
                                     std::to_string(__LINE__));                                    \
    } while (false)
template <class F> void rejects(F fn) {
    bool threw = false;
    try {
        fn();
    } catch (const std::exception &) {
        threw = true;
    }
    CHECK(threw);
}
void ticks(Simulation &s, int count) {
    for (int i = 0; i < count; ++i)
        s.step(0.1);
}
Simulation manual() {
    Simulation s;
    s.configure({{"automatic", false},
                 {"citySize", 6},
                 {"districtGeneration", false},
                 {"routePreviewSeconds", 0}, {"returnToStation",false}});
    return s;
}
json input(int node = 5, int severity = 1, double service = 1) {
    return {{"node", node}, {"severity", severity}, {"type", "medical"}, {"service", service}};
}
struct Collision {
    size_t operator()(int) const {
        return 0;
    }
};
int main() {
    try {
        Graph g;
        for (int i = 0; i < 5; ++i)
            CHECK(g.addNode(i, 0) == i);
        g.addRoad(0, 1, 2);
        g.addRoad(1, 2, 2);
        g.addRoad(0, 2, 9);
        g.addRoad(2, 3, 1);
        CHECK(g.nodes().size() == 5);
        CHECK(g.neighbors(0).size() == 2);
        auto r = dijkstra(g, 0, 3);
        CHECK(r.nodes == std::vector<int>({0, 1, 2, 3}));
        CHECK(r.cost == 5);
        g.close(1, true);
        CHECK(g.road(1).closed);
        CHECK(dijkstra(g, 0, 3).cost == 10);
        g.close(1, false);
        CHECK(dijkstra(g, 0, 3).cost == 5);
        CHECK(!dijkstra(g, 0, 4).reachable);
        CHECK(dijkstra(g, 2, 2).nodes == std::vector<int>{2});
        CHECK(dijkstra(g, 2, 2).cost == 0);
        rejects([&] { dijkstra(g, -1, 0); });
        rejects([&] { g.addRoad(0, 8, 1); });
        rejects([&] { g.cost(0, -1); });
        g.cost(0, 0);
        CHECK(dijkstra(g, 0, 1).cost == 0);
        rejects([&] { g.close(99, true); });
        Graph overflow;
        overflow.addNode(0, 0);
        overflow.addNode(1, 0);
        overflow.addRoad(0, 1, std::numeric_limits<double>::max());
        rejects([&] { overflow.traffic(0, 8); });
        CHECK(overflow.road(0).factor == 1);
        overflow.cost(0, 1);
        overflow.traffic(0, 8);
        rejects([&] { overflow.cost(0, std::numeric_limits<double>::max()); });
        CHECK(overflow.road(0).cost == 8);
        Graph parallel;
        parallel.addNode(0, 0);
        parallel.addNode(1, 0);
        parallel.addRoad(0, 1, 9);
        parallel.addRoad(0, 1, 2);
        CHECK(dijkstra(parallel, 0, 1).roads == std::vector<int>{1});
        auto parallelOptions = kShortestRoutes(parallel, 0, 1);
        CHECK(parallelOptions.size() == 2);
        CHECK(parallelOptions[0].cost == 2 && parallelOptions[1].cost == 9);
        Graph options;
        for (int n = 0; n < 5; ++n)
            options.addNode(n, 0);
        options.addRoad(0, 1, 1);
        options.addRoad(1, 4, 2);
        options.addRoad(0, 2, 2);
        options.addRoad(2, 4, 2);
        options.addRoad(0, 3, 3);
        options.addRoad(3, 4, 2);
        options.addRoad(1, 2, 0);
        options.addRoad(2, 3, 1);
        std::vector<double> exhaustive;
        std::function<void(int, std::vector<int>, double)> enumerate =
            [&](int n, std::vector<int> seen, double cost) {
                if (n == 4) {
                    exhaustive.push_back(cost);
                    return;
                }
                seen.push_back(n);
                for (int id : options.neighbors(n)) {
                    const auto &road = options.road(id);
                    int next = road.from == n ? road.to : road.from;
                    if (!road.closed && std::find(seen.begin(), seen.end(), next) == seen.end())
                        enumerate(next, seen, cost + road.cost);
                }
            };
        enumerate(0, {}, 0);
        std::sort(exhaustive.begin(), exhaustive.end());
        auto paths = kShortestRoutes(options, 0, 4);
        CHECK(paths.size() == 4);
        for (size_t n = 0; n < paths.size(); ++n) {
            CHECK(paths[n].cost == exhaustive[n]);
            auto unique = paths[n].nodes;
            std::sort(unique.begin(), unique.end());
            CHECK(std::adjacent_find(unique.begin(), unique.end()) == unique.end());
            CHECK(paths[n].roads.size() + 1 == paths[n].nodes.size());
        }
        options.close(1, true);
        for (const auto &path : kShortestRoutes(options, 0, 4))
            CHECK(std::find(path.roads.begin(), path.roads.end(), 1) == path.roads.end());
        CHECK(kShortestRoutes(options, 2, 2).size() == 1);
        rejects([&] { kShortestRoutes(options, -1, 2); });
        auto planning = manual();
        planning.configure({{"routePreviewSeconds", 4}});
        planning.create(input());
        planning.control("start");
        ticks(planning, 1);
        auto held = planning.snapshot()["vehicles"][0];
        CHECK(held["status"] == "dispatched");
        CHECK(held["alternatives"].size() > 1);
        CHECK(held["progress"] == 0);
        ticks(planning, 20);
        CHECK(planning.snapshot()["vehicles"][0]["x"] == held["x"]);
        CHECK(planning.snapshot()["vehicles"][0]["z"] == held["z"]);
        planning.control("pause");
        auto frozen = planning.snapshot();
        ticks(planning, 10);
        CHECK(planning.snapshot() == frozen);
        planning.control("resume");
        ticks(planning, 19);
        CHECK(planning.snapshot()["vehicles"][0]["progress"] == 0);
        ticks(planning, 1);
        CHECK(planning.snapshot()["vehicles"][0]["status"] == "en_route");
        CHECK(planning.snapshot()["vehicles"][0]["progress"].get<double>() > 0);
        auto beforeInvalid = planning.snapshot();
        rejects([&] { planning.configure({{"routePreviewSeconds", -1}}); });
        CHECK(planning.snapshot() == beforeInvalid);
        MinHeap<int> heap;
        CHECK(heap.empty());
        rejects([&] { heap.extract(); });
        for (int v : {5, 1, 8, 2, 0})
            heap.insert(v);
        for (int v : {0, 1, 2, 5, 8})
            CHECK(heap.extract() == v);
        heap.rebuild({9, 2, 4});
        CHECK(heap.peek() == 2);
        CHECK(heap.size() == 3);
        MinHeap<Priority> priority;
        priority.insert({2, 1, 0});
        priority.insert({1, 3, 2});
        priority.insert({1, 2, 2});
        CHECK(priority.extract().id == 2);
        CHECK(priority.extract().id == 3);
        CHECK(priority.extract().id == 1);
        HashTable<int, std::string, Collision> table(1);
        for (int i = 0; i < 100; ++i)
            table.insert(i, std::to_string(i));
        CHECK(table.size() == 100);
        CHECK(table.capacity() > 1);
        CHECK(*table.find(85) == "85");
        CHECK(table.update(85, "new"));
        CHECK(*table.find(85) == "new");
        table.insert(85, "overwrite");
        CHECK(table.size() == 100);
        CHECK(*table.find(85) == "overwrite");
        CHECK(table.remove(85));
        CHECK(!table.find(85));
        CHECK(!table.remove(1000));
        CHECK(!table.update(1000, "missing"));
        CHECK(*table.find(99) == "99");
        const std::vector<std::vector<int>> cases = {
            {},
            {42},
            {1, 2, 3, 4, 5},
            {9, 7, 5, 3, 1},
            {4, -1, 4, 0, -5, 2, 2, 9, -1},
            {5, 5, 5, 5},
        };
        for (const char *name : {"merge", "quick", "heap", "insertion", "selection", "bubble"}) {
            auto algo = parseSortAlgorithm(name);
            for (const auto &sample : cases) {
                auto asc = sample;
                sortWith(algo, asc);
                auto expectedAsc = sample;
                std::sort(expectedAsc.begin(), expectedAsc.end());
                CHECK(asc == expectedAsc);
                auto desc = sample;
                sortWith(algo, desc, std::greater<int>{});
                auto expectedDesc = sample;
                std::sort(expectedDesc.begin(), expectedDesc.end(), std::greater<int>{});
                CHECK(desc == expectedDesc);
            }
        }
        rejects([&] { parseSortAlgorithm("radix"); });
        using Tagged = std::pair<int, int>;
        const std::vector<Tagged> tagged = {{2, 0}, {1, 1}, {2, 2}, {1, 3}, {2, 4}, {0, 5}};
        auto keyLess = [](const Tagged &lhs, const Tagged &rhs) { return lhs.first < rhs.first; };
        for (auto algo : {SortAlgorithm::Merge, SortAlgorithm::Insertion, SortAlgorithm::Bubble}) {
            auto copy = tagged;
            sortWith(algo, copy, keyLess);
            CHECK((copy == std::vector<Tagged>{{0, 5}, {1, 1}, {1, 3}, {2, 0}, {2, 2}, {2, 4}}));
        }
        std::vector<int> emptyVec;
        CHECK(!linearSearch(emptyVec, 5).has_value());
        CHECK(!binarySearch(emptyVec, 5).has_value());
        std::vector<int> singleVec{10};
        CHECK(linearSearch(singleVec, 10) == std::optional<size_t>(0));
        CHECK(!linearSearch(singleVec, 9).has_value());
        CHECK(binarySearch(singleVec, 10) == std::optional<size_t>(0));
        CHECK(!binarySearch(singleVec, 5).has_value());
        CHECK(!binarySearch(singleVec, 15).has_value());
        std::vector<int> unsorted{7, 2, 9, 2, 5, 11};
        CHECK(linearSearch(unsorted, 9) == std::optional<size_t>(2));
        CHECK(linearSearch(unsorted, 2) == std::optional<size_t>(1));
        CHECK(!linearSearch(unsorted, 4).has_value());
        auto sortedCopy = unsorted;
        quickSort(sortedCopy);
        for (int target : sortedCopy) {
            auto idx = binarySearch(sortedCopy, target);
            CHECK(idx.has_value() && sortedCopy[*idx] == target);
        }
        CHECK(!binarySearch(sortedCopy, 1).has_value());
        CHECK(!binarySearch(sortedCopy, 8).has_value());
        CHECK(!binarySearch(sortedCopy, 99).has_value());
        auto descCopy = unsorted;
        selectionSort(descCopy, std::greater<int>{});
        CHECK(binarySearch(descCopy, 9, std::greater<int>{}) == std::optional<size_t>(1));
        CHECK(!binarySearch(descCopy, 8, std::greater<int>{}).has_value());
        auto s = manual();
        double accumulator = 0;
        s.advanceWall(1, accumulator);
        CHECK(s.time() == 0);
        s.control("start");
        s.advanceWall(1, accumulator);
        CHECK(std::abs(s.time() - 1) < 1e-8);
        s.control("pause");
        s.advanceWall(10, accumulator);
        CHECK(std::abs(s.time() - 1) < 1e-8);
        s.control("resume");
        s.speed(5);
        s.advanceWall(1, accumulator);
        CHECK(std::abs(s.time() - 6) < 1e-8);
        rejects([&] { s.speed(0); });
        auto before = s.snapshot();
        rejects([&] { s.create(input(999)); });
        rejects([&] { s.create(input(1, 0)); });
        rejects(
            [&] { s.create({{"node", 1}, {"type", "fire"}, {"severity", 1}, {"service", -1}}); });
        CHECK(s.snapshot()["incidents"] == before["incidents"]);
        s = manual();
        int id = s.create(input());
        CHECK(s.incident(id)["status"] == "pending");
        s.control("start");
        ticks(s, 1);
        CHECK(s.incident(id)["status"] == "en_route");
        auto unit = s.snapshot()["vehicles"][0];
        CHECK(unit["progress"].get<double>() > 0);
        CHECK(unit["x"].get<double>() > -20);
        rejects([&] { s.cancel(id); });
        ticks(s, 400);
        CHECK(s.incident(id)["status"] == "resolved");
        CHECK(s.snapshot()["vehicles"][0]["status"] == "available");
        CHECK(s.analytics()["resolved"] == 1);
        CHECK(s.analytics()["arrivals"] == 1);
        CHECK(s.analytics()["averageResponse"].get<double>() > 0);
        CHECK(s.snapshot()["vehicles"][0]["history"].size() == 1);
        ticks(s, 100);
        CHECK(s.snapshot()["vehicles"][0]["history"].size() == 1);
        s = manual();
        id = s.create(input(0, 1, 1));
        s.control("start");
        ticks(s, 1);
        CHECK(s.incident(id)["status"] == "on_scene");
        ticks(s, 11);
        CHECK(s.incident(id)["status"] == "resolved");
        s = manual();
        int low = s.create(input(5, 4)), high = s.create(input(5, 2));
        s.patch(low, {{"severity", 1}});
        s.control("start");
        ticks(s, 1);
        CHECK(s.snapshot()["vehicles"][0]["incident"] == low);
        CHECK(s.snapshot()["vehicles"][1]["incident"] == high);
        s = manual();
        id = s.create(input());
        s.cancel(id);
        s.control("start");
        ticks(s, 10);
        CHECK(s.incident(id)["status"] == "cancelled");
        CHECK(s.incident(id)["wait"] == 0);
        CHECK(s.analytics()["active"] == 0);
        CHECK(s.analytics()["cancelled"] == 1);
        s = manual();
        id = s.create(input(5, 1, 1));
        s.control("start");
        ticks(s, 1);
        unit = s.snapshot()["vehicles"][0];
        auto path = unit["route"].get<std::vector<int>>();
        int edge = s.graph().edge(path[0], path[1]);
        s.closeRoad(edge, true);
        CHECK(s.snapshot()["vehicles"][0]["reroutePending"] == true);
        ticks(s, 70);
        CHECK(s.analytics()["reroutes"].get<int>() >= 1);
        ticks(s, 600);
        CHECK(s.incident(id)["status"] == "resolved");
        s = manual();
        for (int e : s.graph().neighbors(0))
            s.closeRoad(e, true);
        id = s.create(input());
        s.control("start");
        ticks(s, 10);
        CHECK(s.incident(id)["status"] == "pending");
        CHECK(s.incident(id)["reason"] == "No reachable eligible unit");
        CHECK(s.analytics()["routeFailed"].get<int>() > 0);
        s.closeRoad(0, false);
        ticks(s, 1);
        CHECK(s.incident(id)["status"] == "en_route");
        s = manual();
        id = s.create(input(5, 1, 1));
        s.control("start");
        ticks(s, 1);
        for (int e : s.graph().neighbors(1))
            s.closeRoad(e, true);
        ticks(s, 50);
        CHECK(s.snapshot()["vehicles"][0]["status"] == "blocked");
        CHECK(s.snapshot()["vehicles"][0]["routeValid"] == false);
        CHECK(s.snapshot()["vehicles"][0]["eta"].is_null());
        s.closeRoad(2, false);
        ticks(s, 800);
        CHECK(s.incident(id)["status"] == "resolved");
        Simulation a, b;
        a.configure({{"seed", 123}, {"interval", 2}, {"startDelay", 1}});
        b.configure({{"seed", 123}, {"interval", 2}, {"startDelay", 1}});
        a.control("start");
        b.control("start");
        ticks(a, 100);
        ticks(b, 100);
        CHECK(a.snapshot()["incidents"] == b.snapshot()["incidents"]);
        CHECK(a.analytics() == b.analytics());
        CHECK(a.analytics()["total"] == 5);
        a.control("pause");
        ticks(a, 100);
        CHECK(a.analytics()["total"] == 5);
        a.reset(2);
        CHECK(a.time() == 0);
        CHECK(a.analytics()["total"] == 0);
        CHECK(a.status() == "stopped");
        rejects([&] { a.configure({{"interval", 0}}); });
        rejects([&] { a.configure({{"severityWeights", {0, 0, 0, 0}}}); });
        CHECK(a.snapshot()["config"]["interval"] == 2);
        rejects([&] { a.configure({{"locations", {4294967296LL}}}); });
        rejects([&] { a.configure({{"locations", {std::numeric_limits<uint64_t>::max()}}}); });
        CHECK(a.snapshot()["config"]["locations"].empty());
        rejects([&] {
            a.configure({{"severityWeights", {std::numeric_limits<double>::quiet_NaN(), 0, 0, 1}}});
        });
        // A later assignment must not inherit the previous incident's reroute explanation.
        s = manual();
        s.create(input(5, 1, 0.1));
        s.control("start");
        ticks(s, 1);
        s.congestRoad(0, 2);
        ticks(s, 600);
        CHECK(s.snapshot()["vehicles"][0]["status"] == "available");
        CHECK(s.snapshot()["vehicles"][0]["rerouteReason"] == "congestion");
        s.create(input(5, 1, 1));
        ticks(s, 1);
        CHECK(s.snapshot()["vehicles"][0]["rerouteReason"] == "");
        // Expanded-city, district generation, effective traffic costs, and scenario acceptance.
        Simulation expanded;
        CHECK(expanded.graph().nodes().size() == 100);
        CHECK(expanded.graph().roads().size() == 179);
        CHECK(expanded.snapshot()["city"]["districts"].size() == 4);
        CHECK(expanded.snapshot()["city"]["stations"].size() == 4);
        for (int node = 0; node < 100; ++node)
            CHECK(dijkstra(expanded.graph(), 0, node).reachable);
        expanded.configure({{"citySize", 12}, {"automatic", false}});
        CHECK(expanded.graph().nodes().size() == 144);
        CHECK(dijkstra(expanded.graph(), 0, 143).reachable);
        expanded.create(input());
        rejects([&] { expanded.configure({{"citySize", 9}}); });
        CHECK(expanded.graph().nodes().size() == 144);
        expanded = Simulation{};
        auto freeRoute = expanded.calculate(0, 1);
        CHECK(freeRoute.roads == std::vector<int>{0});
        expanded.congestRoad(0, 8);
        CHECK(expanded.graph().road(0).cost == expanded.graph().road(0).baseCost * 8);
        auto trafficRoute = dijkstra(expanded.graph(), 0, 1);
        CHECK(trafficRoute.cost > freeRoute.cost);
        CHECK(trafficRoute.roads != freeRoute.roads);
        CHECK(expanded.snapshot()["lastRoute"]["cost"] == trafficRoute.cost);
        rejects([&] { expanded.congestRoad(0, 0); });
        CHECK(expanded.graph().road(0).factor == 8);
        expanded.congestRoad(0, 1);
        CHECK(expanded.snapshot()["lastRoute"]["cost"] == freeRoute.cost);
        auto districtRules = expanded.snapshot()["config"]["districtRules"];
        for (int d = 0; d < 4; ++d) {
            districtRules[d]["weight"] = d == 2 ? 1 : 0;
            districtRules[d]["medicalProbability"] = 0;
        }
        expanded.configure({{"districtRules", districtRules}, {"interval", 1}, {"startDelay", 1}});
        expanded.control("start");
        ticks(expanded, 100);
        CHECK(expanded.analytics()["total"] == 10);
        auto districtIncidents = expanded.snapshot()["incidents"];
        for (const auto &i : districtIncidents) {
            CHECK(i["district"] == 2);
            CHECK(i["type"] == "fire");
            CHECK(i["source"] == "automatic");
        }
        for (std::string name :
             {"normal", "simultaneous", "main_closure", "high_demand", "isolated"}) {
            Simulation left, right;
            left.scenario(name, 100);
            right.scenario(name, 101);
            CHECK(left.snapshot()["city"] == right.snapshot()["city"]);
            left.control("start");
            right.control("start");
            ticks(left, 100);
            ticks(right, 100);
            CHECK(left.snapshot()["incidents"] == right.snapshot()["incidents"]);
            CHECK(left.analytics() == right.analytics());
        }
        expanded.scenario("isolated", 200);
        CHECK(!dijkstra(expanded.graph(), 0, 66).reachable);
        expanded.control("start");
        ticks(expanded, 1);
        CHECK(expanded.incident(1)["status"] == "pending");
        CHECK(expanded.incident(1)["reasonCode"] == "unreachable");
        for (const auto &r : expanded.graph().roads())
            if (r.closed) {
                expanded.closeRoad(r.id, false);
                break;
            }
        CHECK(dijkstra(expanded.graph(), 0, 66).reachable);
        ticks(expanded, 42);
        CHECK(expanded.incident(1)["status"] == "en_route");
        expanded.scenario("main_closure", 201);
        auto detour = dijkstra(expanded.graph(), 44, 45);
        CHECK(detour.reachable);
        CHECK(detour.nodes.size() > 2);
        expanded.scenario("simultaneous", 202);
        CHECK(expanded.analytics()["total"] == 8);
        CHECK(expanded.status() == "stopped");
        auto oldState = expanded.snapshot();
        rejects([&] { expanded.scenario("not_a_scenario", 203); });
        CHECK(expanded.snapshot() == oldState);
        auto dbPath =
            (std::filesystem::temp_directory_path() /
             ("nexus-test-" +
              std::to_string(std::chrono::steady_clock::now().time_since_epoch().count()) + ".db"))
                .string();
        int run;
        {
            Persistence db(dbPath);
            run = db.newRun();
            Simulation p(run);
            p.create(input());
            db.enqueue(p.snapshot());
        }
        {
            Persistence db(dbPath);
            auto history = db.history();
            CHECK(history.size() == 1);
            CHECK(db.historical(run)["incidents"].size() == 1);
            CHECK(db.historical(run)["activity"].size() == 2);
            CHECK(db.newRun() > run);
            rejects([&] { db.historical(999999); });
        }
        std::filesystem::remove(dbPath);
        std::filesystem::remove(dbPath + "-wal");
        std::filesystem::remove(dbPath + "-shm");
        std::cout << checks << " checks passed: graph, Dijkstra, heap, hash, simulation, SQLite\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
