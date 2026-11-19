#include "simulation.hpp"
namespace nexus {
void Simulation::finishReturn(Vehicle &v) {
    v.node = v.destination;
    v.station = v.returnStation;
    v.returning = false;
    v.status = "available";
    v.destination = -1;
    v.returnStation = -1;
    v.route.clear();
    v.roads.clear();
    v.progress = 0;
    v.segment = 0;
    v.reroute = false;
    v.rerouteReason.clear();
    dispatchDirty_ = true;
    log("return_completed", "Unit returned to station", v.id,
        {{"unit", v.id}, {"station", v.station}});
}
void Simulation::beginReturn(Vehicle &v) {
    v.returning = true;
    v.incident = -1;
    v.progress = 0;
    v.edgeCost = 0;
    v.segment = 0;
    v.reroute = false;
    v.planningDuration = v.planningRemaining = 0;
    v.alternatives = json::array();
    ++v.routeVersion;
    int selected = -1;
    Route best;
    for (const auto &station : stations_)
        if (station["type"] == v.type && station.value("available", true)) {
            auto candidate = route(v.node, station["node"]);
            if (candidate.reachable && (selected < 0 || candidate.cost < best.cost)) {
                selected = station["id"];
                best = std::move(candidate);
            }
        }
    v.route = best.nodes;
    v.roads = best.roads;
    v.routeCost = best.cost;
    v.returnStation = selected;
    v.destination = selected < 0 ? -1 : stations_[selected]["node"].get<int>();
    if (selected < 0) {
        v.status = "return_blocked";
        log("return_interrupted", "No reachable open compatible station", v.id,
            {{"unit", v.id}, {"reason", "no_station"}});
        return;
    }
    v.status = "returning";
    log("return_started", "Unit returning to nearest open compatible station", v.id,
        {{"unit", v.id},
         {"station", selected},
         {"cost", best.cost},
         {"route", best.nodes},
         {"roads", best.roads}});
    if (v.route.size() == 1)
        finishReturn(v);
}
void Simulation::stationAvailable(int id, bool available) {
    if (id < 0 || size_t(id) >= stations_.size())
        throw std::invalid_argument("invalid station");
    stations_[id]["available"] = available;
    ++networkRevision_;
    log("station", "Station return availability changed", id,
        {{"station", id}, {"available", available}}, "station_availability");
    for (auto &v : vehicles_)
        if (v.returning &&
            (v.status == "return_blocked" || (!available && v.returnStation == id))) {
            v.rerouteReason = "station_unavailable";
            if (v.progress > 0)
                v.reroute = true;
            else
                replan(v);
        }
}
} // namespace nexus
