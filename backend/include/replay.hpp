#pragma once
#include "simulation.hpp"
#include <stdexcept>
namespace nexus {
inline constexpr const char *ENGINE_VERSION = "nexus-3.0.0";
inline constexpr const char *NETWORK_VERSION = "grid-v2";
inline constexpr int REPLAY_VERSION = 1;
struct ReplayError : std::runtime_error {
    std::string code;
    ReplayError(std::string c) : std::runtime_error(c), code(std::move(c)) {}
};
std::string digest(const std::string &text);
class ReplayRecorder {
    int sequence_ = 0;
    long long lastCheckpoint_ = -100;
    bool initial_ = true;
    json origin_;

  public:
    void reset(const json &origin = json::object());
    void requireCapacity() const {
        if (sequence_ >= 10000)
            throw std::invalid_argument("command capacity reached; start a new run");
    }
    json capture(Simulation &sim, const json &command = json(), bool closed = false);
};
json reconstruct(const json &recording, double targetTime);
} // namespace nexus
