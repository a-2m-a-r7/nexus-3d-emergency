#include "replay.hpp"
#include "simulation.hpp"
#include <regex>
#include <sstream>
namespace nexus {
json Simulation::checkpoint() const {
    std::ostringstream generator;
    generator << rng_;
    json records = json::array();
    for (int id : incidentIds_)
        records.push_back(*incidents_.find(id));
    return {{"trafficInternal", trafficEvents_},
            {"nextTraffic", nextTraffic_},
            {"version", REPLAY_VERSION},
            {"engine", ENGINE_VERSION},
            {"network", NETWORK_VERSION},
            {"generatorVersion", 1},
            {"rng", generator.str()},
            {"state", snapshot()},
            {"vehiclesInternal", vehicles_},
            {"incidentsInternal", records},
            {"internal",
             {{"nextIncident", nextIncident_},
              {"nextEvent", nextEvent_},
              {"routeSerial", routeSerial_},
              {"nextSpawn", nextSpawn_},
              {"responseSum", responseSum_},
              {"arrivals", arrivals_},
              {"success", success_},
              {"failed", failed_},
              {"reroutes", reroutes_},
              {"dispatchDirty", dispatchDirty_}}}};
}
void Simulation::restoreCheckpoint(const json &c) {
    if (c.at("version") != REPLAY_VERSION || c.at("engine") != ENGINE_VERSION ||
        c.at("network") != NETWORK_VERSION || c.at("generatorVersion") != 1)
        throw ReplayError("replay_incompatible");
    const auto &s = c.at("state"), &i = c.at("internal");
    Simulation restored(s.at("runId"));
    restored.configure(s.at("config"));
    restored.reset(s.at("runId"));
    if (restored.snapshot()["city"]["layoutKey"] != s.at("city").at("layoutKey") ||
        restored.graph_.roads().size() != s["city"]["roads"].size())
        throw ReplayError("replay_incompatible");
    for (const auto &r : s.at("city").at("roads")) {
        int id = r.at("id");
        const auto &edge = restored.graph_.road(id);
        if (edge.from != r.at("from") || edge.to != r.at("to"))
            throw ReplayError("replay_incompatible");
        restored.graph_.cost(id, r.at("baseCost"));
        restored.graph_.traffic(id, r.at("factor"));
        restored.graph_.close(id, r.at("manualClosed"));
        restored.graph_.dynamic(id, r.at("dynamicFactor"), r.at("trafficClosed"));
        restored.trafficApplied_ = restored.trafficApplied_ || r.at("dynamicFactor") != 1 ||
                                   r.at("trafficClosed").get<bool>();
    }
    restored.vehicles_ = c.at("vehiclesInternal").get<std::vector<Vehicle>>();
    restored.stations_ = s.at("city").at("stations");
    restored.trafficEvents_ = c.at("trafficInternal");
    restored.nextTraffic_ = c.at("nextTraffic");
    restored.incidents_ = HashTable<int, Incident>{};
    restored.incidentIds_.clear();
    for (const auto &record : c.at("incidentsInternal")) {
        auto item = record.get<Incident>();
        if (restored.incidents_.find(item.id))
            throw ReplayError("replay_invalid");
        restored.incidentIds_.push_back(item.id);
        restored.incidents_.insert(item.id, item);
    }
    std::istringstream generator(c.at("rng").get<std::string>());
    if (!(generator >> restored.rng_))
        throw ReplayError("replay_invalid");
    restored.time_ = s.at("time");
    restored.speed_ = s.at("speed");
    restored.status_ = s.at("status");
    restored.preset_ = s.at("preset");
    restored.revision_ = s.at("revision");
    restored.networkRevision_ = s.at("city").at("networkRevision");
    restored.lastRoute_ = s.at("lastRoute");
    restored.activity_ = s.at("activity");
    restored.nextIncident_ = i.at("nextIncident");
    restored.nextEvent_ = i.at("nextEvent");
    restored.routeSerial_ = i.at("routeSerial");
    restored.nextSpawn_ = i.at("nextSpawn");
    restored.responseSum_ = i.at("responseSum");
    restored.arrivals_ = i.at("arrivals");
    restored.success_ = i.at("success");
    restored.failed_ = i.at("failed");
    restored.reroutes_ = i.at("reroutes");
    restored.dispatchDirty_ = i.at("dispatchDirty");
    restored.rebuild();
    if (restored.snapshot() != s)
        throw ReplayError("replay_invalid");
    *this = std::move(restored);
}
void Simulation::executeRecorded(const std::string &method, const std::string &path,
                                 const json &j) {
    std::smatch m;
    if (path == "initialize")
        return;
    if (method == "POST" && path.rfind("/api/simulation/", 0) == 0) {
        auto action = path.substr(16);
        if (action == "speed")
            speed(j.at("speed"));
        else if (action == "start" || action == "pause" || action == "resume")
            control(action);
        else
            throw ReplayError("replay_incompatible");
    } else if (method == "PUT" && path == "/api/simulation/config")
        configure(j);
    else if (method == "POST" && path == "/api/incidents")
        create(j);
    else if (method == "PATCH" && std::regex_match(path, m, std::regex("/api/incidents/([0-9]+)")))
        patch(std::stoi(m[1]), j);
    else if (method == "POST" &&
             std::regex_match(path, m, std::regex("/api/incidents/([0-9]+)/cancel")))
        cancel(std::stoi(m[1]));
    else if (method == "POST" &&
             std::regex_match(path, m, std::regex("/api/roads/([0-9]+)/(close|open|traffic)"))) {
        int road = std::stoi(m[1]);
        if (m[2] == "traffic")
            congestRoad(road, j.at("factor"));
        else
            closeRoad(road, m[2] == "close");
    } else if (method == "POST" && path == "/api/traffic/events")
        trafficEvent(j);
    else if (method == "DELETE" &&
             std::regex_match(path, m, std::regex("/api/traffic/events/([0-9]+)")))
        endTraffic(std::stoi(m[1]));
    else if (method == "POST" &&
             std::regex_match(path, m, std::regex("/api/stations/([0-9]+)/availability")))
        stationAvailable(std::stoi(m[1]), j.at("available").get<bool>());
    else if (method == "POST" && path == "/api/routes/calculate")
        calculate(j.at("from"), j.at("to"));
    else
        throw ReplayError("replay_incompatible");
}
} // namespace nexus
