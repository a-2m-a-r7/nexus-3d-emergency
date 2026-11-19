#include "simulation.hpp"
namespace nexus {
int Simulation::trafficEvent(const json &input) {
    if (!input.is_object() || !input.contains("road") || !input["road"].is_number_integer() ||
        input["road"].get<double>() < 0 || input["road"].get<double>() >= graph_.roads().size())
        throw std::invalid_argument("invalid traffic road");
    int road = input["road"];
    double duration = input.at("duration").get<double>(), factor = input.value("factor", 1.0);
    if (!std::isfinite(duration) || duration < 1 || duration > 3600 || !std::isfinite(factor) ||
        factor < 1 || factor > 8)
        throw std::invalid_argument("invalid traffic event");
    bool closed = input.value("closed", false);
    if (trafficEvents_.size() >= 1000)
        throw std::invalid_argument("traffic event capacity reached");
    int id = nextTraffic_++;
    trafficEvents_.push_back({{"id", id},
                              {"road", road},
                              {"start", time_},
                              {"end", time_ + duration},
                              {"factor", factor},
                              {"closed", closed}});
    log("traffic", "Temporary traffic event started", road,
        {{"traffic", id}, {"road", road}, {"factor", factor}, {"duration", duration}},
        "traffic_started");
    updateTraffic("traffic_event");
    return id;
}
void Simulation::endTraffic(int id) {
    for (auto it = trafficEvents_.begin(); it != trafficEvents_.end(); ++it)
        if ((*it)["id"] == id) {
            int road = (*it)["road"];
            trafficEvents_.erase(it);
            log("traffic", "Temporary traffic event ended", road, {{"traffic", id}, {"road", road}},
                "traffic_expired");
            updateTraffic("traffic_expired");
            return;
        }
    throw std::out_of_range("traffic event not found");
}
void Simulation::updateTraffic(const std::string &source) {
    if (!config_["dynamicTraffic"].get<bool>() && trafficEvents_.empty() && !trafficApplied_)
        return;
    std::string reason = source;
    for (auto it = trafficEvents_.begin(); it != trafficEvents_.end();)
        if ((*it)["end"].get<double>() <= time_ + 1e-8) {
            log("traffic", "Temporary traffic event expired", (*it)["road"],
                {{"traffic", (*it)["id"]}, {"road", (*it)["road"]}}, "traffic_expired");
            it = trafficEvents_.erase(it);
            reason = "traffic_expired";
        } else
            ++it;
    double phase = std::fmod(std::round(time_ * 10) / 10, config_["trafficPeriod"].get<double>());
    json changed = json::array();
    trafficApplied_ = false;
    for (const auto &road : graph_.roads()) {
        double factor = 1;
        bool closed = false;
        if (config_["dynamicTraffic"].get<bool>())
            for (int node : {road.from, road.to}) {
                const auto &peak = config_["districtPeaks"][graph_.nodes()[node].district];
                if (phase + 1e-8 >= peak["start"].get<double>() &&
                    phase < peak["end"].get<double>() - 1e-8)
                    factor = std::max(factor, peak["factor"].get<double>());
            }
        for (const auto &event : trafficEvents_)
            if (event["road"] == road.id) {
                factor = std::max(factor, event["factor"].get<double>());
                closed = closed || event["closed"].get<bool>();
            }
        trafficApplied_ = trafficApplied_ || factor != 1 || closed;
        if (factor != road.dynamicFactor || closed != road.trafficClosed) {
            graph_.dynamic(road.id, factor, closed);
            changed.push_back(road.id);
        }
    }
    if (!changed.empty()) {
        log("traffic", "Time-dependent road costs updated", -1,
            {{"roads", changed}, {"reason", reason}, {"phase", phase}}, "dynamic_traffic");
        networkChanged(reason, -1);
    }
}
} // namespace nexus
