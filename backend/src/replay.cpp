#include "replay.hpp"
#include <cmath>
#include <iomanip>
#include <sstream>
namespace nexus {
std::string digest(const std::string &text) {
    uint64_t hash = 14695981039346656037ULL;
    for (unsigned char c : text) {
        hash ^= c;
        hash *= 1099511628211ULL;
    }
    std::ostringstream s;
    s << std::hex << hash;
    return s.str();
}
void ReplayRecorder::reset(const json &origin) {
    sequence_ = 0;
    lastCheckpoint_ = -100;
    initial_ = true;
    origin_ = origin;
}
json ReplayRecorder::capture(Simulation &sim, const json &command, bool closed) {
    sim.enableRecording();
    auto state = sim.snapshot();
    long long tick = std::llround(sim.time() * 10);
    json commands = json::array();
    if (initial_) {
        commands.push_back({{"sequence", ++sequence_},
                            {"tick", tick},
                            {"method", "ORIGIN"},
                            {"path", "initialize"},
                            {"input", origin_},
                            {"revision", state["revision"]}});
    }
    if (!command.is_null()) {
        auto c = command;
        c["sequence"] = ++sequence_;
        c["tick"] = tick;
        c["revision"] = state["revision"];
        commands.push_back(c);
    }
    json meta = {{"version", REPLAY_VERSION},
                 {"engine", ENGINE_VERSION},
                 {"network", NETWORK_VERSION},
                 {"generatorVersion", 1},
                 {"lastTick", tick},
                 {"lastSequence", sequence_},
                 {"closed", closed},
                 {"runId", state["runId"]},
                 {"revision", state["revision"]},
                 {"seed", state["config"]["seed"]},
                 {"config", state["config"]}};
    meta["checksum"] = digest(meta.dump());
    json cp = nullptr;
    if (initial_ || closed || tick - lastCheckpoint_ >= 100) {
        cp = {{"tick", tick}, {"sequence", sequence_}, {"data", sim.checkpoint()}};
        lastCheckpoint_ = tick;
    }
    initial_ = false;
    state["_recording"] = {{"meta", meta}, {"commands", commands}, {"checkpoint", cp}};
    state["_eventDelta"] = sim.takeEvents();
    return state;
}
json reconstruct(const json &tape, double targetTime) {
    try {
        const auto &meta = tape.at("meta");
        auto verified = meta;
        verified.erase("checksum");
        if (digest(verified.dump()) != meta.at("checksum"))
            throw ReplayError("replay_invalid");
        if (meta.at("version") != REPLAY_VERSION || meta.at("engine") != ENGINE_VERSION ||
            meta.at("network") != NETWORK_VERSION || meta.at("generatorVersion") != 1)
            throw ReplayError("replay_incompatible");
        if (!std::isfinite(targetTime) || targetTime < 0 ||
            targetTime > meta.at("lastTick").get<double>() / 10 + 1e-7)
            throw ReplayError("replay_range");
        long long target = std::llround(std::floor(targetTime * 10 + 1e-7));
        const auto &cp = tape.at("checkpoint");
        if (digest(cp.at("data").dump()) != cp.at("checksum"))
            throw ReplayError("replay_invalid");
        int expected = 1;
        long long previousTick = 0;
        for (const auto &c : tape.at("commands")) {
            if (c.at("sequence") != expected++ || c.at("tick").get<long long>() < previousTick ||
                digest(c.at("data").dump()) != c.at("checksum"))
                throw ReplayError("replay_invalid");
            previousTick = c.at("tick");
        }
        if (expected - 1 != meta.at("lastSequence").get<int>() ||
            previousTick > meta.at("lastTick").get<long long>())
            throw ReplayError("replay_incomplete");
        Simulation replay;
        replay.restoreCheckpoint(cp.at("data"));
        long long current = std::llround(replay.time() * 10);
        if (current > target)
            throw ReplayError("replay_invalid");
        size_t index = 0;
        const auto &commands = tape.at("commands");
        while (index < commands.size() &&
               commands[index]["sequence"].get<int>() <= cp.at("sequence").get<int>())
            ++index;
        for (;;) {
            while (index < commands.size() && commands[index]["tick"].get<long long>() <= current) {
                const auto &c = commands[index]["data"];
                replay.executeRecorded(c["method"], c["path"], c["input"]);
                if (replay.snapshot()["revision"] != c["revision"])
                    throw ReplayError("replay_invalid");
                ++index;
            }
            if (current >= target)
                break;
            if (replay.status() != "running")
                throw ReplayError("replay_incomplete");
            replay.step(.1);
            ++current;
        }
        auto result = replay.snapshot();
        result["replay"] = {{"readOnly", true},
                            {"sourceRun", meta["runId"]},
                            {"endTime", meta["lastTick"].get<double>() / 10},
                            {"closed", meta["closed"]},
                            {"engine", ENGINE_VERSION}};
        return result;
    } catch (const json::exception &) {
        throw ReplayError("replay_invalid");
    }
}
} // namespace nexus
