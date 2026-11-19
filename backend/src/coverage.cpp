#include "benchmark.hpp"
#include "replay.hpp"
#include <chrono>
#include <set>
namespace nexus {
json coverageExperiment(const json &input, const Graph &graph, const json &stations,
                        int networkRevision, double sourceTime, int sourceRun) {
    auto start = std::chrono::steady_clock::now();
    auto bounded = [&](const char *key, int fallback, int low, int high) {
        if (!input.contains(key))
            return fallback;
        if (!input[key].is_number_integer() || input[key].get<double>() < low ||
            input[key].get<double>() > high)
            throw std::invalid_argument(std::string("invalid ") + key);
        return input[key].get<int>();
    };
    int budget = bounded("budget", 2, 1, 4), count = bounded("samples", 60, 10, 200),
        seed = bounded("seed", 42, 0, 2147483647), threshold = bounded("threshold", 30, 1, 600);
    std::set<int> existing;
    for (const auto &s : stations)
        existing.insert(s["node"].get<int>());
    std::vector<int> candidates;
    if (input.contains("candidates")) {
        if (!input["candidates"].is_array())
            throw std::invalid_argument("invalid candidates");
        std::set<int> unique;
        for (const auto &n : input["candidates"]) {
            if (!n.is_number_integer() || n.get<double>() < 0 ||
                n.get<double>() >= graph.nodes().size() || existing.count(n.get<int>()) ||
                !unique.insert(n.get<int>()).second)
                throw std::invalid_argument("invalid candidate node");
            candidates.push_back(n.get<int>());
        }
    } else
        for (const auto &node : graph.nodes())
            if (!existing.count(node.id))
                candidates.push_back(node.id);
    std::sort(candidates.begin(), candidates.end());
    if (candidates.size() < size_t(budget))
        throw std::invalid_argument("not enough station candidates");
    Simulation generator(-1);
    generator.configure({{"automatic", true},
                         {"citySize", int(std::sqrt(graph.nodes().size()))},
                         {"interval", 1},
                         {"startDelay", 1},
                         {"seed", seed},
                         {"routePreviewSeconds", 0},
                         {"returnToStation", false},
                         {"dynamicTraffic", false}});
    generator.control("start");
    for (int n = 0; n < count * 10; ++n)
        generator.step(.1);
    auto incidentState = generator.snapshot();
    json samples = json::array();
    for (const auto &i : incidentState["incidents"])
        samples.push_back({{"id", i["id"]},
                           {"node", i["node"]},
                           {"type", i["type"]},
                           {"district", i["district"]}});
    if (samples.size() != size_t(count))
        throw std::runtime_error("unexpected coverage sample count");
    std::set<int> origins(existing);
    origins.insert(candidates.begin(), candidates.end());
    std::vector<std::vector<double>> costs(
        graph.nodes().size(), std::vector<double>(count, std::numeric_limits<double>::infinity()));
    for (int origin : origins)
        for (int n = 0; n < count; ++n) {
            auto route = dijkstra(graph, origin, samples[n]["node"]);
            if (route.reachable)
                costs[origin][n] = route.cost;
        }
    auto measure = [&](const std::vector<int> &added, const std::string &strategy) {
        int covered = 0, unreachable = 0;
        double sum = 0;
        json points = json::array(), districts = json::array();
        std::array<int, 4> districtTotal{}, districtCovered{};
        for (int n = 0; n < count; ++n) {
            int district = samples[n]["district"];
            double best = std::numeric_limits<double>::infinity();
            for (const auto &station : stations) {
                bool eligible = samples[n]["type"] == "medical" ? station["type"] == "ambulance"
                                                                : station["type"] == "fire_truck";
                if (eligible && station.value("available", true))
                    best = std::min(best, costs[station["node"].get<int>()][n]);
            }
            for (int node : added)
                best = std::min(best, costs[node][n]);
            bool hit = std::isfinite(best) && best <= threshold;
            covered += hit;
            ++districtTotal[district];
            districtCovered[district] += hit;
            if (std::isfinite(best))
                sum += best;
            else
                ++unreachable;
            auto point = samples[n];
            point["cost"] = std::isfinite(best) ? json(best) : json(nullptr);
            point["covered"] = hit;
            points.push_back(point);
        }
        for (int d = 0; d < 4; ++d)
            districts.push_back(
                {{"district", d},
                 {"samples", districtTotal[d]},
                 {"covered", districtCovered[d]},
                 {"coverage", districtTotal[d] ? json(double(districtCovered[d]) / districtTotal[d])
                                               : json(nullptr)}});
        return json{
            {"strategy", strategy},
            {"addedNodes", added},
            {"samples", count},
            {"covered", covered},
            {"coverage", double(covered) / count},
            {"unreachable", unreachable},
            {"meanTravel", count > unreachable ? json(sum / (count - unreachable)) : json(nullptr)},
            {"travelSum", sum},
            {"districts", districts},
            {"points", points}};
    };
    std::vector<int> greedy, simple;
    json current = measure(greedy, "greedy");
    for (int k = 0; k < budget; ++k) {
        int selected = -1;
        json best;
        for (int candidate : candidates)
            if (std::find(greedy.begin(), greedy.end(), candidate) == greedy.end()) {
                auto trial = greedy;
                trial.push_back(candidate);
                auto evaluated = measure(trial, "greedy");
                bool better =
                    selected < 0 || evaluated["covered"].get<int>() > best["covered"].get<int>() ||
                    (evaluated["covered"] == best["covered"] &&
                     (evaluated["unreachable"].get<int>() < best["unreachable"].get<int>() ||
                      (evaluated["unreachable"] == best["unreachable"] &&
                       evaluated["travelSum"].get<double>() < best["travelSum"].get<double>())));
                if (better) {
                    selected = candidate;
                    best = evaluated;
                }
            }
        greedy.push_back(selected);
        current = best;
    }
    for (int k = 0; k < budget; ++k)
        simple.push_back(candidates[size_t((k + .5) * candidates.size() / budget)]);
    json nodes = json::array(), roads = json::array();
    for (const auto &n : graph.nodes())
        nodes.push_back({{"id", n.id}, {"x", n.x}, {"z", n.z}, {"district", n.district}});
    for (const auto &r : graph.roads())
        roads.push_back(
            {{"id", r.id}, {"from", r.from}, {"to", r.to}, {"cost", r.cost}, {"closed", r.closed}});
    return {
        {"kind", "coverage"},
        {"engine", ENGINE_VERSION},
        {"networkVersion", NETWORK_VERSION},
        {"policyVersion", 1},
        {"outcome", "completed"},
        {"networkRevision", networkRevision},
        {"sourceRun", sourceRun},
        {"sourceTime", sourceTime},
        {"networkSignature", digest(roads.dump())},
        {"configuration",
         {{"budget", budget},
          {"samples", count},
          {"seed", seed},
          {"threshold", threshold},
          {"candidates", candidates}}},
        {"sampleSignature", digest(samples.dump())},
        {"rows", json::array({measure({}, "baseline"), current, measure(simple, "simple")})},
        {"network", {{"nodes", nodes}, {"roads", roads}, {"stations", stations}}},
        {"executionMs",
         std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start)
             .count()},
        {"methodology",
         "Potential travel-time coverage on a frozen authoritative road-cost snapshot. Existing "
         "open compatible stations form baseline; proposed stations serve both types. Same seeded "
         "generated incidents for all layouts. Greedy maximizes covered samples, then minimizes "
         "unreachable count, then total reachable travel time; node ID resolves ties. Simple "
         "chooses evenly spaced candidate IDs. Excludes fleet contention, queueing, comparison "
         "delay and service; not an operational deployment recommendation."}};
}
} // namespace nexus
