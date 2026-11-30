#pragma once
#include "json.hpp"
#include "structures.hpp"
#include <random>
#include <string>
#include <tuple>

namespace nexus {
using json = nlohmann::json;
struct Incident {
    int id, node, severity, vehicle = -1;
    std::string type, description, status = "pending", reason;
    std::string source = "manual", reasonCode;
    double created = 0, assigned = -1, arrival = -1, resolved = -1, service = 12;
    NLOHMANN_DEFINE_TYPE_INTRUSIVE(Incident, id, node, severity, vehicle, type, description, status,
                                   reason, source, reasonCode, created, assigned, arrival, resolved,
                                   service)
};
struct Vehicle {
    int id, node, destination = -1, incident = -1, station;
    std::string type, status = "available";
    std::vector<int> route, roads;
    size_t segment = 0;
    double progress = 0, busy = 0;
    bool reroute = false;
    int routeVersion = 0;
    double routeCost = 0;
    double planningRemaining = 0, planningDuration = 0;
    json alternatives = json::array();
    std::string rerouteReason;
    std::vector<int> history;
    bool returning = false;
    int returnStation = -1;
    double returnSeconds = 0;
    double edgeCost = 0;
    NLOHMANN_DEFINE_TYPE_INTRUSIVE(Vehicle, id, node, destination, incident, station, type, status,
                                   route, roads, segment, progress, busy, reroute, routeVersion,
                                   routeCost, planningRemaining, planningDuration, alternatives,
                                   rerouteReason, history, returning, returnStation, returnSeconds,
                                   edgeCost)
};
struct Priority {
    int severity, id;
    double created;
    bool operator<(const Priority &other) const {
        return std::tie(severity, created, id) < std::tie(other.severity, other.created, other.id);
    }
};
class Simulation {
    Graph graph_;
    HashTable<int, Incident> incidents_;
    std::vector<int> incidentIds_;
    std::vector<Vehicle> vehicles_;
    MinHeap<Priority> pending_;
    std::mt19937 rng_;
    json config_, activity_ = json::array(), stations_, districts_, blocks_;
    json lastRoute_ = nullptr;
    json eventOutbox_ = json::array();
    bool collectEvents_ = false, trafficApplied_ = false;
    std::string preset_ = "normal";
    int networkRevision_ = 0, routeSerial_ = 0;
    bool dispatchDirty_ = true;
    json trafficEvents_ = json::array();
    int nextTraffic_ = 1;
    int run_, nextIncident_ = 1, nextEvent_ = 1;
    uint64_t revision_ = 0;
    double time_ = 0, speed_ = 1, nextSpawn_ = 5, responseSum_ = 0;
    int arrivals_ = 0, success_ = 0, failed_ = 0, reroutes_ = 0;
    std::string status_ = "stopped";
    void log(const std::string &kind, const std::string &message, int entity = -1,
             json params = json::object(), const std::string &code = "");
    void buildCity();
    void networkChanged(const std::string &reason, int road);
    json routeRecord(int from, int to, const Route &r, const std::string &reason);
    Route route(int from, int to);
    void rebuild();
    void dispatch();
    void arrive(Vehicle &v);
    void replan(Vehicle &v);
    void move(Vehicle &v, double dt);
    void beginReturn(Vehicle &v);
    void finishReturn(Vehicle &v);
    void updateTraffic(const std::string &reason = "district_peak");

  public:
    static constexpr size_t MAX_INCIDENTS = 5000, MAX_ACTIVITY = 2000;
    void enableRecording() {
        if (!collectEvents_) {
            eventOutbox_ = activity_;
            collectEvents_ = true;
        }
    }
    json takeEvents() {
        auto events = std::move(eventOutbox_);
        eventOutbox_ = json::array();
        return events;
    }
    explicit Simulation(int run = 1);
    void reset(int run);
    void control(const std::string &action);
    void speed(double value);
    void configure(const json &input);
    int create(const json &input);
    void patch(int id, const json &input);
    void cancel(int id);
    void closeRoad(int id, bool closed);
    void congestRoad(int id, double factor);
    void stationAvailable(int id, bool available);
    int trafficEvent(const json &input);
    void endTraffic(int id);
    void scenario(const std::string &name, int run);
    Route calculate(int from, int to);
    // Caller converts wall time to simulation time, then invokes fixed 0.1 s steps.
    void step(double dt);
    void advanceWall(double seconds, double &accumulator);
    json snapshot() const;
    json checkpoint() const;
    void restoreCheckpoint(const json &data);
    void executeRecorded(const std::string &method, const std::string &path, const json &input);
    json incident(int id) const;
    json incidentsSorted(const std::string &sortBy = "id",
                         const std::string &algorithm = "merge") const;
    json analytics() const;
    const Graph &graph() const {
        return graph_;
    }
    double time() const {
        return time_;
    }
    double multiplier() const {
        return speed_;
    }
    const std::string &status() const {
        return status_;
    }
};
json routeJson(const Route &route);
} // namespace nexus
