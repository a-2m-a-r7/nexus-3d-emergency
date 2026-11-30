#include "simulation.hpp"
#include <array>

namespace nexus {
namespace {
int integer(const json &j, const char *key, int low, int high) {
    if (!j.contains(key) || !j[key].is_number_integer())
        throw std::invalid_argument(std::string(key) + " must be an integer");
    if (j[key].is_number_unsigned() && j[key].get<uint64_t>() > uint64_t(high))
        throw std::invalid_argument(std::string(key) + " out of range");
    auto n = j[key].get<int64_t>();
    if (n < low || n > high)
        throw std::invalid_argument(std::string(key) + " out of range");
    return int(n);
}
double number(const json &j, const char *key, double low, double high) {
    if (!j.contains(key) || !j[key].is_number())
        throw std::invalid_argument(std::string(key) + " must be numeric");
    double n = j[key].get<double>();
    if (!std::isfinite(n) || n < low || n > high)
        throw std::invalid_argument(std::string(key) + " out of range");
    return n;
}
json defaults() {
    return {{"automatic", true},
            {"interval", 18.0},
            {"seed", 42},
            {"startDelay", 5.0},
            {"routePreviewSeconds", 4.0},
            {"returnToStation", true},
            {"dispatchPolicy", "nearest_cost"},
            {"dynamicTraffic", false},
            {"trafficPeriod", 120},
            {"districtPeaks",
             json::array({{{"district", 0}, {"start", 20.0}, {"end", 50.0}, {"factor", 1.5}},
                          {{"district", 1}, {"start", 40.0}, {"end", 80.0}, {"factor", 2.0}},
                          {{"district", 2}, {"start", 60.0}, {"end", 90.0}, {"factor", 2.5}},
                          {{"district", 3}, {"start", 10.0}, {"end", 40.0}, {"factor", 2.0}}})},
            {"medicalProbability", 0.6},
            {"severityWeights", {4, 3, 2, 1}},
            {"locations", json::array()},
            {"citySize", 10},
            {"districtGeneration", true},
            {"districtRules",
             json::array({{{"district", 0}, {"weight", 3.0}, {"medicalProbability", 0.85}},
                          {{"district", 1}, {"weight", 2.0}, {"medicalProbability", 0.65}},
                          {{"district", 2}, {"weight", 2.0}, {"medicalProbability", 0.25}},
                          {{"district", 3}, {"weight", 3.0}, {"medicalProbability", 0.6}}})}};
}
json incidentJson(const Incident &i, double now, int district) {
    return {{"id", i.id},
            {"node", i.node},
            {"district", district},
            {"severity", i.severity},
            {"type", i.type},
            {"description", i.description},
            {"source", i.source},
            {"status", i.status},
            {"vehicle", i.vehicle},
            {"created", i.created},
            {"assigned", i.assigned},
            {"arrival", i.arrival},
            {"resolved", i.resolved},
            {"service", i.service},
            {"wait", (i.assigned >= 0           ? i.assigned
                      : i.status == "cancelled" ? i.resolved
                                                : now) -
                         i.created},
            {"reason", i.reason},
            {"reasonCode", i.reasonCode}};
}
} // namespace
json routeJson(const Route &r) {
    return {{"reachable", r.reachable},
            {"nodes", r.nodes},
            {"roads", r.roads},
            {"cost", r.reachable ? json(r.cost) : json(nullptr)},
            {"eta", r.reachable ? json(r.cost) : json(nullptr)},
            {"status", r.reachable ? "ready" : "unreachable"},
            {"units", "sim_seconds"}};
}
Simulation::Simulation(int run) : config_(defaults()) {
    reset(run);
}
void Simulation::buildCity() {
    int size = config_["citySize"], half = size / 2;
    double center = (size - 1) * 4.0;
    districts_ = json::array();
    blocks_ = json::array();
    stations_ = json::array();
    const std::array<std::string, 4> names = {"residential", "commercial", "industrial",
                                              "downtown"};
    const std::array<std::string, 4> colors = {"#43877b", "#577fa5", "#9e8055", "#716fa3"};
    for (int d = 0; d < 4; ++d)
        districts_.push_back({{"id", d}, {"name", names[d]}, {"color", colors[d]}});
    for (int z = 0; z < size; ++z)
        for (int x = 0; x < size; ++x) {
            int d = z < half ? (x < half ? 0 : 1) : (x < half ? 3 : 2);
            graph_.addNode(x * 8.0 - center + (size > 6 && x >= half ? 4 : 0),
                           z * 8.0 - center + (size > 6 && z >= half ? 4 : 0), d);
        }
    for (int z = 0; z < size; ++z)
        for (int x = 0; x < size; ++x) {
            int u = z * size + x;
            if (x < size - 1 &&
                !(size > 6 && x >= half && z > half && z < size - 1 && x % 3 == 1 && z % 2 == 1))
                graph_.addRoad(u, u + 1, 4 + ((x + z) % 3));
            if (z < size - 1)
                graph_.addRoad(u, u + size, 4 + ((x * 2 + z) % 3));
        }
    for (int z = 0; z < size - 1; ++z)
        for (int x = 0; x < size - 1; ++x) {
            auto a = graph_.nodes()[z * size + x], b = graph_.nodes()[(z + 1) * size + x + 1];
            blocks_.push_back({{"id", z * (size - 1) + x},
                               {"x", (a.x + b.x) / 2},
                               {"z", (a.z + b.z) / 2},
                               {"width", b.x - a.x - 2.8},
                               {"depth", b.z - a.z - 2.8},
                               {"district", a.district},
                               {"park", (x + z * 3) % 13 == 4}});
        }
    stations_.push_back({{"id", 0},
                         {"node", 0},
                         {"district", 0},
                         {"type", "ambulance"},
                         {"name", "North Medical"},
                         {"available", true}});
    stations_.push_back({{"id", 1},
                         {"node", size * size - 1},
                         {"district", 2},
                         {"type", "fire_truck"},
                         {"name", "South Fire & Rescue"},
                         {"available", true}});
    if (size > 6) {
        stations_.push_back({{"id", 2},
                             {"node", size * (size - 1)},
                             {"district", 3},
                             {"type", "ambulance"},
                             {"name", "Central Medical"},
                             {"available", true}});
        stations_.push_back({{"id", 3},
                             {"node", size - 1},
                             {"district", 1},
                             {"type", "fire_truck"},
                             {"name", "East Fire & Rescue"},
                             {"available", true}});
    }
    for (int i = 0; i < 6; ++i) {
        int station = i < 3 ? 0 : 1;
        if (size > 6 && i == 2)
            station = 2;
        if (size > 6 && i == 5)
            station = 3;
        Vehicle v{};
        v.id = i + 1;
        v.station = station;
        v.node = stations_[station]["node"];
        v.type = i < 3 ? "ambulance" : "fire_truck";
        vehicles_.push_back(v);
    }
}
void Simulation::reset(int run) {
    run_ = run;
    graph_ = Graph{};
    incidents_ = HashTable<int, Incident>{};
    incidentIds_.clear();
    vehicles_.clear();
    pending_.rebuild({});
    activity_ = json::array();
    eventOutbox_ = json::array();
    collectEvents_ = false;
    trafficApplied_ = false;
    nextIncident_ = nextEvent_ = 1;
    time_ = responseSum_ = 0;
    arrivals_ = success_ = failed_ = reroutes_ = 0;
    status_ = "stopped";
    speed_ = 1;
    networkRevision_ = 0;
    lastRoute_ = nullptr;
    dispatchDirty_ = true;
    routeSerial_ = 0;
    trafficEvents_ = json::array();
    nextTraffic_ = 1;
    preset_ = "custom";
    rng_.seed(config_["seed"].get<uint32_t>());
    nextSpawn_ = config_["startDelay"].get<double>();
    buildCity();
    log("system", "Fresh simulation initialized; historical runs retained", -1, {}, "initialized");
    updateTraffic();
}
void Simulation::log(const std::string &kind, const std::string &message, int entity, json params,
                     const std::string &code) {
    activity_.push_back({{"id", nextEvent_++},
                         {"time", time_},
                         {"kind", kind},
                         {"code", code.empty() ? kind : code},
                         {"params", std::move(params)},
                         {"message", message},
                         {"entity", entity}});
    if (collectEvents_)
        eventOutbox_.push_back(activity_.back());
    if (activity_.size() > MAX_ACTIVITY)
        activity_.erase(activity_.begin());
    ++revision_;
}
void Simulation::control(const std::string &action) {
    if (action == "start" || action == "resume")
        status_ = "running";
    else if (action == "pause")
        status_ = "paused";
    else
        throw std::invalid_argument("unknown simulation action");
    log("system", "Simulation " + status_, -1, {{"status", status_}}, "control");
}
void Simulation::speed(double value) {
    if (!std::isfinite(value) || value < 0.25 || value > 20)
        throw std::invalid_argument("speed out of range");
    speed_ = value;
    log("system", "Speed changed", -1, {{"value", value}}, "speed");
}
void Simulation::configure(const json &input) {
    if (!input.is_object())
        throw std::invalid_argument("configuration must be an object");
    auto c = config_;
    for (auto it = input.begin(); it != input.end(); ++it) {
        if (!c.contains(it.key()))
            throw std::invalid_argument("unknown configuration field");
        c[it.key()] = it.value();
    }
    if (!c["automatic"].is_boolean() || !c["districtGeneration"].is_boolean() ||
        !c["returnToStation"].is_boolean() || !c["dynamicTraffic"].is_boolean())
        throw std::invalid_argument("automatic must be boolean");
    number(c, "interval", 1, 3600);
    number(c, "startDelay", 0, 3600);
    number(c, "routePreviewSeconds", 0, 15);
    int period = integer(c, "trafficPeriod", 10, 3600);
    if (!c["dispatchPolicy"].is_string() ||
        (c["dispatchPolicy"] != "nearest_cost" && c["dispatchPolicy"] != "first_available"))
        throw std::invalid_argument("invalid dispatch policy");
    if (!c["districtPeaks"].is_array() || c["districtPeaks"].size() != 4)
        throw std::invalid_argument("invalid district peaks");
    for (int d = 0; d < 4; ++d) {
        const auto &peak = c["districtPeaks"][d];
        if (integer(peak, "district", 0, 3) != d)
            throw std::invalid_argument("invalid district peaks");
        double start = number(peak, "start", 0, period - .1);
        number(peak, "end", start + .1, period);
        number(peak, "factor", 1, 8);
    }
    integer(c, "seed", 0, 2147483647);
    number(c, "medicalProbability", 0, 1);
    int size = integer(c, "citySize", 6, 12);
    bool cityChange = c["citySize"] != config_["citySize"];
    if (cityChange && (time_ != 0 || incidents_.size() != 0 || status_ != "stopped"))
        throw std::invalid_argument("city_requires_clean_run");
    if (!c["severityWeights"].is_array() || c["severityWeights"].size() != 4)
        throw std::invalid_argument("invalid severity weights");
    double total = 0;
    for (auto w : c["severityWeights"]) {
        if (!w.is_number() || !std::isfinite(w.get<double>()) || w.get<double>() < 0 ||
            w.get<double>() > 1000)
            throw std::invalid_argument("invalid severity weights");
        total += w.get<double>();
    }
    if (total <= 0)
        throw std::invalid_argument("invalid severity weights");
    if (!c["locations"].is_array())
        throw std::invalid_argument("invalid location");
    for (auto n : c["locations"])
        integer(json{{"node", n}}, "node", 0, size * size - 1);
    if (!c["districtRules"].is_array() || c["districtRules"].size() != 4)
        throw std::invalid_argument("invalid district rules");
    double weights = 0;
    for (int d = 0; d < 4; ++d) {
        auto rule = c["districtRules"][d];
        if (integer(rule, "district", 0, 3) != d)
            throw std::invalid_argument("invalid district rules");
        weights += number(rule, "weight", 0, 1000);
        number(rule, "medicalProbability", 0, 1);
    }
    if (weights <= 0)
        throw std::invalid_argument("invalid district rules");
    if (c["districtGeneration"].get<bool>() && !c["locations"].empty()) {
        double eligible = 0;
        for (auto n : c["locations"]) {
            int x = n.get<int>() % size, z = n.get<int>() / size, h = size / 2,
                d = z < h ? (x < h ? 0 : 1) : (x < h ? 3 : 2);
            eligible += c["districtRules"][d]["weight"].get<double>();
        }
        if (eligible <= 0)
            throw std::invalid_argument("invalid district rules");
    }
    bool reseed = c["seed"] != config_["seed"];
    config_ = c;
    if (cityChange)
        reset(run_);
    else if (reseed)
        rng_.seed(config_["seed"].get<uint32_t>());
    nextSpawn_ = time_ + (time_ == 0 ? c["startDelay"].get<double>() : c["interval"].get<double>());
    log("config", "Incident generator configuration updated");
    updateTraffic("configuration");
}
int Simulation::create(const json &input) {
    if (incidents_.size() >= MAX_INCIDENTS)
        throw std::invalid_argument("incident capacity reached; start a new run");
    if (!input.is_object())
        throw std::invalid_argument("incident must be an object");
    int node = integer(input, "node", 0, int(graph_.nodes().size()) - 1),
        severity = integer(input, "severity", 1, 4);
    if (!input.contains("type") || !input["type"].is_string())
        throw std::invalid_argument("type required");
    std::string type = input["type"];
    if (type != "medical" && type != "fire")
        throw std::invalid_argument("type must be medical or fire");
    if (input.contains("description") && !input["description"].is_string())
        throw std::invalid_argument("description must be text");
    std::string description = input.value("description", std::string{});
    if (description.size() > 2000)
        throw std::invalid_argument("description too long");
    double service = input.contains("service") ? number(input, "service", 0.1, 3600) : 12;
    Incident i{};
    i.id = nextIncident_++;
    i.node = node;
    i.severity = severity;
    i.type = type;
    i.description = description;
    i.created = time_;
    i.service = service;
    incidents_.insert(i.id, i);
    incidentIds_.push_back(i.id);
    pending_.insert({i.severity, i.id, i.created});
    dispatchDirty_ = true;
    log("incident", "Incident created and queued", i.id,
        {{"incident", i.id},
         {"node", node},
         {"type", type},
         {"district", graph_.nodes()[node].district}},
        "incident_created");
    return i.id;
}
void Simulation::patch(int id, const json &input) {
    auto *i = incidents_.find(id);
    if (!i)
        throw std::out_of_range("incident not found");
    if (i->status != "pending")
        throw std::invalid_argument("only pending incidents can be edited");
    if (!input.is_object())
        throw std::invalid_argument("patch must be an object");
    for (auto it = input.begin(); it != input.end(); ++it)
        if (it.key() != "severity" && it.key() != "description")
            throw std::invalid_argument("invalid patch fields");
    int s = input.contains("severity") ? integer(input, "severity", 1, 4) : i->severity;
    if (input.contains("description") && !input["description"].is_string())
        throw std::invalid_argument("description must be text");
    auto description = input.value("description", i->description);
    if (description.size() > 2000)
        throw std::invalid_argument("description too long");
    i->severity = s;
    i->description = description;
    rebuild();
    dispatchDirty_ = true;
    log("incident", "Pending incident updated", id, {{"incident", id}}, "incident_updated");
}
void Simulation::cancel(int id) {
    auto *i = incidents_.find(id);
    if (!i)
        throw std::out_of_range("incident not found");
    if (i->status != "pending")
        throw std::invalid_argument("only pending incidents can be cancelled");
    i->status = "cancelled";
    i->resolved = time_;
    rebuild();
    dispatchDirty_ = true;
    log("cancel", "Incident cancelled", id, {{"incident", id}});
}
void Simulation::rebuild() {
    std::vector<Priority> q;
    for (int id : incidentIds_) {
        auto &i = *incidents_.find(id);
        if (i.status == "pending")
            q.push_back({i.severity, id, i.created});
    }
    pending_.rebuild(std::move(q));
}
Route Simulation::route(int from, int to) {
    auto r = dijkstra(graph_, from, to);
    if (r.reachable)
        ++success_;
    else
        ++failed_;
    return r;
}
json Simulation::routeRecord(int from, int to, const Route &r, const std::string &reason) {
    auto result = routeJson(r);
    result["from"] = from;
    result["to"] = to;
    result["id"] = ++routeSerial_;
    result["networkRevision"] = networkRevision_;
    result["reason"] = reason;
    result["alternatives"] = json::array();
    if (r.reachable)
        for (const auto &option : kShortestRoutes(graph_, from, to))
            result["alternatives"].push_back(routeJson(option));
    log(reason == "manual" ? "route" : "reroute",
        r.reachable ? "Dijkstra route calculated" : "Destination unreachable", to, result,
        "route_calculated");
    return result;
}
Route Simulation::calculate(int from, int to) {
    auto r = route(from, to);
    lastRoute_ = routeRecord(from, to, r, "manual");
    return r;
}
void Simulation::dispatch() {
    if (!dispatchDirty_)
        return;
    dispatchDirty_ = false;
    rebuild();
    std::vector<Priority> deferred;
    while (!pending_.empty()) {
        auto p = pending_.extract();
        auto &i = *incidents_.find(p.id);
        Vehicle *best = nullptr;
        Route bestRoute;
        std::string eligible = i.type == "fire" ? "fire_truck" : "ambulance";
        bool any = false;
        json candidates = json::array();
        for (auto &v : vehicles_)
            if (v.status == "available" && v.type == eligible) {
                any = true;
                auto r = route(v.node, i.node);
                candidates.push_back({{"unit", v.id},
                                      {"from", v.node},
                                      {"reachable", r.reachable},
                                      {"cost", r.reachable ? json(r.cost) : json(nullptr)}});
                if (r.reachable && (!best || (config_["dispatchPolicy"] == "nearest_cost" &&
                                              r.cost < bestRoute.cost))) {
                    best = &v;
                    bestRoute = std::move(r);
                }
            }
        if (!best) {
            std::string reason = any ? "No reachable eligible unit" : "No available eligible unit";
            if (i.reason != reason) {
                i.reason = reason;
                i.reasonCode = any ? "unreachable" : "no_unit";
                log("pending", reason, i.id, {{"incident", i.id}, {"reason", i.reasonCode}});
            }
            deferred.push_back(p);
            continue;
        }
        i.reason.clear();
        i.reasonCode.clear();
        i.vehicle = best->id;
        i.assigned = time_;
        i.status = "assigned";
        best->incident = i.id;
        best->destination = i.node;
        best->route = bestRoute.nodes;
        best->roads = bestRoute.roads;
        best->routeCost = bestRoute.cost;
        best->alternatives = json::array();
        for (const auto &option : kShortestRoutes(graph_, best->node, i.node))
            best->alternatives.push_back(routeJson(option));
        best->planningDuration =
            bestRoute.nodes.size() > 1 ? config_["routePreviewSeconds"].get<double>() : 0;
        best->planningRemaining = best->planningDuration;
        ++best->routeVersion;
        best->segment = 0;
        best->progress = 0;
        best->edgeCost = 0;
        best->reroute = false;
        best->rerouteReason.clear();
        best->status = "dispatched";
        best->history.push_back(i.id);
        log("dispatch", "Unit reserved for incident", i.id,
            {{"unit", best->id},
             {"incident", i.id},
             {"severity", i.severity},
             {"created", i.created},
             {"cost", bestRoute.cost},
             {"route", bestRoute.nodes},
             {"roads", bestRoute.roads},
             {"candidates", candidates}});
    }
    pending_.rebuild(std::move(deferred));
}
void Simulation::arrive(Vehicle &v) {
    if (v.returning) {
        finishReturn(v);
        return;
    }
    auto &i = *incidents_.find(v.incident);
    v.node = v.destination;
    v.status = "on_scene";
    i.status = "on_scene";
    i.arrival = time_;
    responseSum_ += i.arrival - i.created;
    ++arrivals_;
    log("arrival", "Unit arrived", i.id,
        {{"unit", v.id}, {"incident", i.id}, {"response", i.arrival - i.created}});
}
void Simulation::replan(Vehicle &v) {
    if (v.returning) {
        ++reroutes_;
        log("return_interrupted", "Return route reconsidered", v.id,
            {{"unit", v.id}, {"reason", v.rerouteReason}});
        beginReturn(v);
        return;
    }
    auto r = route(v.node, v.destination);
    ++reroutes_;
    ++v.routeVersion;
    v.routeCost = r.cost;
    v.reroute = false;
    v.progress = 0;
    v.edgeCost = 0;
    v.segment = 0;
    v.route = r.nodes;
    v.roads = r.roads;
    v.alternatives = json::array();
    if (r.reachable)
        for (const auto &option : kShortestRoutes(graph_, v.node, v.destination))
            v.alternatives.push_back(routeJson(option));
    v.planningDuration = r.nodes.size() > 1 ? config_["routePreviewSeconds"].get<double>() : 0;
    v.planningRemaining = v.planningDuration;
    json params = {{"unit", v.id},
                   {"incident", v.incident},
                   {"from", v.node},
                   {"to", v.destination},
                   {"route", r.nodes},
                   {"roads", r.roads},
                   {"cost", r.reachable ? json(r.cost) : json(nullptr)},
                   {"reason", v.rerouteReason}};
    if (!r.reachable) {
        v.status = "blocked";
        log("blocked", "Unit awaiting an open route", v.incident, params);
    } else {
        v.status = v.planningRemaining > 0 ? "dispatched" : "en_route";
        log("reroute", "Unit rerouted", v.incident, params);
    }
}
void Simulation::move(Vehicle &v, double dt) {
    if (v.status == "available")
        return;
    v.busy += dt;
    if (v.returning)
        v.returnSeconds += dt;
    if (v.status == "on_scene") {
        auto &i = *incidents_.find(v.incident);
        if (time_ + 1e-8 >= i.arrival + i.service) {
            i.status = "resolved";
            i.resolved = time_;
            v.status = "available";
            v.incident = -1;
            v.destination = -1;
            v.route.clear();
            v.roads.clear();
            v.progress = 0;
            v.edgeCost = 0;
            v.segment = 0;
            v.alternatives = json::array();
            v.planningRemaining = v.planningDuration = 0;
            dispatchDirty_ = true;
            log("resolved", "Incident resolved; unit released", i.id,
                {{"unit", v.id}, {"incident", i.id}});
            if (config_["returnToStation"].get<bool>())
                beginReturn(v);
        }
        return;
    }
    if (v.status == "blocked" || v.status == "return_blocked")
        return;
    if (v.status == "dispatched") {
        if (v.planningRemaining > 1e-8) {
            const double consumed = std::min(dt, v.planningRemaining);
            v.planningRemaining = std::max(0.0, v.planningRemaining - consumed);
            dt -= consumed;
            if (dt < 1e-8)
                return;
        }
        v.status = "en_route";
        incidents_.find(v.incident)->status = "en_route";
        log("departure", "Route comparison complete; unit departed", v.incident,
            {{"unit", v.id}, {"incident", v.incident}, {"cost", v.routeCost}});
    }
    double remaining = dt;
    while (v.status == "en_route" || v.status == "returning") {
        if (v.segment + 1 >= v.route.size()) {
            arrive(v);
            break;
        }
        int b = v.route[v.segment + 1];
        const auto &edge = graph_.road(v.roads[v.segment]);
        if (edge.closed && v.progress == 0) {
            replan(v);
            if (v.status != "en_route" && v.status != "returning")
                break;
            continue;
        }
        if (v.progress == 0)
            v.edgeCost = edge.cost;
        double needed = v.edgeCost * (1 - v.progress);
        if (remaining + 1e-9 < needed) {
            v.progress += remaining / v.edgeCost;
            break;
        }
        remaining = std::max(0.0, remaining - needed);
        v.node = b;
        ++v.segment;
        v.progress = 0;
        v.edgeCost = 0;
        if (v.reroute)
            replan(v);
        if (v.status != "en_route" && v.status != "returning")
            break;
        if (remaining <= 1e-9) {
            if (v.segment + 1 >= v.route.size())
                arrive(v);
            break;
        }
    }
}
void Simulation::networkChanged(const std::string &reason, int road) {
    ++networkRevision_;
    dispatchDirty_ = true;
    for (auto &v : vehicles_) {
        if (v.status == "blocked" || v.status == "return_blocked") {
            v.rerouteReason = reason;
            replan(v);
            continue;
        }
        if (v.status != "en_route" && v.status != "dispatched" && v.status != "returning")
            continue;
        bool affected = reason != "road_closed";
        for (size_t s = v.segment; s + 1 < v.route.size(); ++s)
            if (v.roads[s] == road)
                affected = true;
        if (affected) {
            v.rerouteReason = reason;
            if (v.progress > 0)
                v.reroute = true;
            else
                replan(v);
        }
    }
    if (!lastRoute_.is_null()) {
        int from = lastRoute_["from"], to = lastRoute_["to"];
        lastRoute_ = routeRecord(from, to, route(from, to), reason);
    }
}
void Simulation::closeRoad(int id, bool closed) {
    graph_.close(id, closed);
    log("road", closed ? "Road closed" : "Road reopened", id, {{"road", id}},
        closed ? "road_closed" : "road_opened");
    networkChanged(closed ? "road_closed" : "road_opened", id);
}
void Simulation::congestRoad(int id, double factor) {
    graph_.traffic(id, factor);
    log("traffic", "Road delay factor updated", id,
        {{"road", id}, {"factor", factor}, {"cost", graph_.road(id).cost}}, "congestion");
    networkChanged("congestion", id);
}
void Simulation::scenario(const std::string &name, int run) {
    if (name != "normal" && name != "simultaneous" && name != "main_closure" &&
        name != "high_demand" && name != "isolated")
        throw std::invalid_argument("invalid scenario");
    config_ = defaults();
    if (name == "simultaneous")
        config_["seed"] = 202;
    if (name == "main_closure")
        config_["seed"] = 303;
    if (name == "high_demand") {
        config_["seed"] = 404;
        config_["interval"] = 3;
        config_["startDelay"] = 1;
    }
    if (name == "isolated")
        config_["seed"] = 505;
    reset(run);
    preset_ = name;
    if (name == "simultaneous")
        for (int n = 0; n < 8; ++n) {
            int id = create({{"node", (n * 13 + 12) % 100},
                             {"severity", 1 + n % 3},
                             {"type", n % 2 ? "fire" : "medical"},
                             {"service", 12}});
            incidents_.find(id)->source = "scenario";
        }
    if (name == "main_closure") {
        for (const auto &r : graph_.roads())
            if (r.from % 10 == 4 && r.from / 10 >= 3 && r.from / 10 <= 6 && r.to == r.from + 1)
                closeRoad(r.id, true);
        congestRoad(graph_.edge(0, 10), 3);
    }
    if (name == "isolated") {
        for (const auto &r : graph_.roads())
            if ((graph_.nodes()[r.from].district == 2) != (graph_.nodes()[r.to].district == 2))
                closeRoad(r.id, true);
        int id = create({{"node", 66}, {"severity", 1}, {"type", "medical"}});
        incidents_.find(id)->source = "scenario";
    }
    log("scenario", "Reproducible scenario loaded", -1,
        {{"scenario", name}, {"seed", config_["seed"]}});
}
void Simulation::step(double dt) {
    if (status_ != "running")
        return;
    if (!std::isfinite(dt) || dt <= 0 || dt > 0.100001)
        throw std::invalid_argument("invalid fixed step");
    time_ += dt;
    ++revision_;
    updateTraffic();
    if (config_["automatic"].get<bool>())
        while (time_ + 1e-8 >= nextSpawn_) {
            if (incidents_.size() >= MAX_INCIDENTS) {
                config_["automatic"] = false;
                log("system", "Incident capacity reached; automatic generation stopped", -1,
                    {{"limit", MAX_INCIDENTS}}, "capacity");
                break;
            }
            int node = 0;
            double medical = config_["medicalProbability"];
            std::array<std::vector<int>, 4> options;
            std::vector<int> allowedLocations;
            if (!config_["locations"].empty()) {
                allowedLocations.reserve(config_["locations"].size());
                for (const auto &loc : config_["locations"])
                    allowedLocations.push_back(loc.get<int>());
                insertionSort(allowedLocations);
            }
            for (const auto &n : graph_.nodes())
                if (allowedLocations.empty() || binarySearch(allowedLocations, n.id).has_value())
                    options[n.district].push_back(n.id);
            if (config_["districtGeneration"].get<bool>()) {
                double total = 0;
                for (int d = 0; d < 4; ++d)
                    if (!options[d].empty())
                        total += config_["districtRules"][d]["weight"].get<double>();
                double pick = (rng_() % 1000000) / 1000000.0 * total;
                int district = 0;
                for (int d = 0; d < 4; ++d)
                    if (!options[d].empty()) {
                        district = d;
                        pick -= config_["districtRules"][d]["weight"].get<double>();
                        if (pick < 0)
                            break;
                    }
                node = options[district][rng_() % options[district].size()];
                medical = config_["districtRules"][district]["medicalProbability"];
            } else {
                auto locations = config_["locations"];
                node = locations.empty() ? int(rng_() % graph_.nodes().size())
                                         : locations[rng_() % locations.size()].get<int>();
            }
            std::string type = int(rng_() % 10000) < int(medical * 10000) ? "medical" : "fire";
            double total = 0;
            for (auto w : config_["severityWeights"])
                total += w.get<double>();
            double pick = (rng_() % 1000000) / 1000000.0 * total;
            int severity = 4;
            for (int n = 0; n < 4; ++n) {
                pick -= config_["severityWeights"][n].get<double>();
                if (pick < 0) {
                    severity = n + 1;
                    break;
                }
            }
            int id = create({{"type", type}, {"node", node}, {"severity", severity}});
            incidents_.find(id)->source = "automatic";
            nextSpawn_ += config_["interval"].get<double>();
        }
    dispatch();
    for (auto &v : vehicles_)
        move(v, dt);
}
void Simulation::advanceWall(double seconds, double &accumulator) {
    if (status_ != "running") {
        accumulator = 0;
        return;
    }
    accumulator += seconds * speed_;
    while (accumulator + 1e-9 >= 0.1) {
        step(0.1);
        accumulator -= 0.1;
    }
}
json Simulation::incident(int id) const {
    auto *i = incidents_.find(id);
    if (!i)
        throw std::out_of_range("incident not found");
    return incidentJson(*i, time_, graph_.nodes()[i->node].district);
}
json Simulation::incidentsSorted(const std::string &sortBy, const std::string &algorithm) const {
    if (sortBy != "id" && sortBy != "severity" && sortBy != "created" && sortBy != "node")
        throw std::invalid_argument("invalid sortBy field");
    auto algo = parseSortAlgorithm(algorithm);
    std::vector<json> list;
    list.reserve(incidentIds_.size());
    for (int id : incidentIds_)
        list.push_back(incident(id));
    auto cmp = [&](const json &a, const json &b) {
        if (sortBy == "created") {
            double ta = a["created"].get<double>(), tb = b["created"].get<double>();
            if (ta != tb)
                return ta < tb;
        } else if (sortBy != "id") {
            int va = a[sortBy].get<int>(), vb = b[sortBy].get<int>();
            if (va != vb)
                return va < vb;
        }
        return a["id"].get<int>() < b["id"].get<int>();
    };
    sortWith(algo, list, cmp);
    return json(list);
}
json Simulation::analytics() const {
    int pending = 0, active = 0, resolved = 0, cancelled = 0;
    json timeline = json::array(), districts = json::array();
    std::array<int, 4> totals{}, arrivals{};
    std::array<double, 4> sums{};
    for (int id : incidentIds_) {
        const auto &i = *incidents_.find(id);
        int d = graph_.nodes()[i.node].district;
        ++totals[d];
        if (i.arrival >= 0) {
            ++arrivals[d];
            sums[d] += i.arrival - i.created;
        }
        if (i.status == "pending")
            ++pending;
        else if (i.status == "resolved") {
            ++resolved;
            timeline.push_back({{"time", i.resolved}, {"id", i.id}});
        } else if (i.status == "cancelled")
            ++cancelled;
        else
            ++active;
    }
    for (int d = 0; d < 4; ++d)
        districts.push_back(
            {{"district", d},
             {"total", totals[d]},
             {"arrivals", arrivals[d]},
             {"averageResponse", arrivals[d] ? json(sums[d] / arrivals[d]) : json(nullptr)}});
    double busy = 0;
    json units = json::array();
    for (const auto &v : vehicles_) {
        busy += v.busy;
        units.push_back({{"id", v.id},
                         {"busySeconds", v.busy},
                         {"utilization", time_ > 0 ? v.busy / time_ : 0}});
    }
    mergeSort(timeline.get_ref<json::array_t &>(), [](const json &a, const json &b) {
        return a["time"].get<double>() < b["time"].get<double>();
    });
    return {{"total", incidentIds_.size()},
            {"pending", pending},
            {"active", active},
            {"resolved", resolved},
            {"cancelled", cancelled},
            {"arrivals", arrivals_},
            {"averageResponse", arrivals_ ? json(responseSum_ / arrivals_) : json(nullptr)},
            {"routeSuccess", success_},
            {"routeFailed", failed_},
            {"reroutes", reroutes_},
            {"utilization", time_ > 0 ? busy / (time_ * vehicles_.size()) : 0},
            {"units", units},
            {"timeline", timeline},
            {"districts", districts}};
}
json Simulation::snapshot() const {
    json nodes = json::array(), roads = json::array(), units = json::array(),
         incidents = json::array(), scheduled = json::array();
    if (config_["automatic"].get<bool>())
        scheduled.push_back({{"kind", "spawn"}, {"due", nextSpawn_}});
    for (const auto &n : graph_.nodes())
        nodes.push_back({{"id", n.id}, {"x", n.x}, {"z", n.z}, {"district", n.district}});
    for (const auto &r : graph_.roads())
        roads.push_back({{"id", r.id},
                         {"from", r.from},
                         {"to", r.to},
                         {"cost", r.cost},
                         {"baseCost", r.baseCost},
                         {"factor", r.factor},
                         {"dynamicFactor", r.dynamicFactor},
                         {"manualClosed", r.manualClosed},
                         {"trafficClosed", r.trafficClosed},
                         {"length", r.length},
                         {"closed", r.closed}});
    for (const auto &v : vehicles_) {
        auto a = graph_.nodes()[v.node], b = a;
        double eta = 0;
        json roadIds = json::array();
        int edgeId = -1;
        bool valid = true;
        for (int road : v.roads)
            roadIds.push_back(road);
        if ((v.status == "en_route" || v.status == "dispatched" || v.status == "returning") &&
            v.segment + 1 < v.route.size()) {
            a = graph_.nodes()[v.route[v.segment]];
            b = graph_.nodes()[v.route[v.segment + 1]];
            edgeId = v.roads[v.segment];
            for (size_t s = v.segment; s + 1 < v.route.size(); ++s) {
                const auto &r = graph_.road(v.roads[s]);
                eta += (s == v.segment && v.progress > 0 ? v.edgeCost : r.cost) *
                       (s == v.segment ? 1 - v.progress : 1);
                if (r.closed)
                    valid = false;
            }
        }
        if (v.status == "on_scene") {
            const auto &i = *incidents_.find(v.incident);
            scheduled.push_back({{"kind", "service_completion"},
                                 {"incident", i.id},
                                 {"due", i.arrival + i.service}});
        }
        if (v.status == "dispatched")
            scheduled.push_back({{"kind", "departure"},
                                 {"incident", v.incident},
                                 {"unit", v.id},
                                 {"due", time_ + v.planningRemaining}});
        units.push_back(
            {{"id", v.id},
             {"type", v.type},
             {"status", v.status},
             {"node", v.node},
             {"destination", v.destination},
             {"incident", v.incident},
             {"station", v.station},
             {"route", v.route},
             {"roads", roadIds},
             {"routeVersion", v.routeVersion},
             {"routeCost", v.routeCost},
             {"alternatives", v.alternatives},
             {"planningRemaining", v.planningRemaining},
             {"planningDuration", v.planningDuration},
             {"returning", v.returning},
             {"returnStation", v.returnStation},
             {"returnSeconds", v.returnSeconds},
             {"routeValid",
              valid && !v.reroute && v.status != "blocked" && v.status != "return_blocked"},
             {"currentEdge", edgeId},
             {"segment", v.segment},
             {"progress", v.progress},
             {"edgeCost", v.edgeCost},
             {"x", a.x + (b.x - a.x) * v.progress},
             {"z", a.z + (b.z - a.z) * v.progress},
             {"eta", v.status == "blocked" || v.status == "return_blocked" || v.reroute || !valid
                         ? json(nullptr)
                         : json(eta)},
             {"history", v.history},
             {"reroutePending", v.reroute},
             {"rerouteReason", v.rerouteReason}});
    }
    for (int id : incidentIds_)
        incidents.push_back(incident(id));
    return {{"runId", run_},
            {"revision", revision_},
            {"time", time_},
            {"status", status_},
            {"speed", speed_},
            {"preset", preset_},
            {"config", config_},
            {"scheduledEvents", scheduled},
            {"lastRoute", lastRoute_},
            {"trafficEvents", trafficEvents_},
            {"city",
             {{"layoutKey", "city-" + std::to_string(config_["citySize"].get<int>()) + "-v2"},
              {"size", config_["citySize"]},
              {"networkRevision", networkRevision_},
              {"nodes", nodes},
              {"roads", roads},
              {"stations", stations_},
              {"districts", districts_},
              {"blocks", blocks_}}},
            {"vehicles", units},
            {"incidents", incidents},
            {"analytics", analytics()},
            {"activity", activity_}};
}
} // namespace nexus
