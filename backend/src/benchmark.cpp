#include "benchmark.hpp"
#include "replay.hpp"
#include <algorithm>
#include <chrono>
#include <numeric>
#include <set>
#include <sstream>
namespace nexus {
namespace {
int bounded(const json &j, const char *key, int fallback, int low, int high) {
    if (!j.contains(key))
        return fallback;
    if (!j[key].is_number_integer() || j[key].get<double>() < low || j[key].get<double>() > high)
        throw std::invalid_argument(std::string("invalid ") + key);
    return j[key].get<int>();
}
json sampleMetrics(std::vector<double> samples) {
    if (samples.empty())
        return {{"responseSamples", 0},
                {"meanResponse", nullptr},
                {"medianResponse", nullptr},
                {"p95Response", nullptr}};
    std::sort(samples.begin(), samples.end());
    size_t n = samples.size();
    return {{"responseSamples", n},
            {"meanResponse", std::accumulate(samples.begin(), samples.end(), 0.0) / n},
            {"medianResponse", n % 2 ? samples[n / 2] : (samples[n / 2 - 1] + samples[n / 2]) / 2},
            {"p95Response", samples[size_t(std::ceil(.95 * n)) - 1]}};
}
json districtMetrics(const json &state) {
    json rows = json::array();
    for (const auto &d : state["analytics"]["districts"]) {
        int total = d["total"], arrivals = d["arrivals"];
        rows.push_back({{"district", d["district"]},
                        {"total", total},
                        {"arrivals", arrivals},
                        {"coverage", total ? json(double(arrivals) / total) : json(nullptr)},
                        {"averageResponse", d["averageResponse"]}});
    }
    return rows;
}
} // namespace
json benchmark(const json &input) {
    if (!input.is_object())
        throw std::invalid_argument("experiment object required");
    int duration = bounded(input, "duration", 180, 10, 600),
        interval = bounded(input, "interval", 6, 1, 60),
        delay = bounded(input, "startDelay", 1, 0, 600);
    auto seeds = input.value("seeds", json::array({42, 202, 404}));
    if (!seeds.is_array() || seeds.empty() || seeds.size() > 10)
        throw std::invalid_argument("choose 1 to 10 seeds");
    std::set<int> unique;
    for (const auto &seed : seeds) {
        if (!seed.is_number_integer() || seed.get<double>() < 0 ||
            seed.get<double>() > 2147483647 || !unique.insert(seed.get<int>()).second)
            throw std::invalid_argument("invalid unique seed");
    }
    std::string scenario = input.value("scenario", std::string("normal"));
    if (scenario != "normal" && scenario != "simultaneous" && scenario != "main_closure" &&
        scenario != "high_demand" && scenario != "isolated")
        throw std::invalid_argument("invalid experiment scenario");
    json rows = json::array(), summaries = json::array(), failures = json::array();
    for (const std::string policy : {"nearest_cost", "first_available"}) {
        std::vector<double> pooled;
        int total = 0, resolved = 0, pending = 0, unreachable = 0;
        double busy = 0, denominator = 0;
        for (const auto &seed : seeds) {
            auto start = std::chrono::steady_clock::now();
            Simulation s(-1);
            s.scenario(scenario, -1);
            s.configure({{"automatic", true},
                         {"interval", interval},
                         {"startDelay", delay},
                         {"seed", seed},
                         {"dispatchPolicy", policy},
                         {"routePreviewSeconds", 0},
                         {"returnToStation", true},
                         {"dynamicTraffic", input.value("dynamicTraffic", false)}});
            s.control("start");
            for (int tick = 0; tick < duration * 10; ++tick)
                s.step(.1);
            double elapsed =
                std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - start)
                    .count();
            auto state = s.snapshot();
            std::vector<double> samples;
            json incidents = json::array();
            int missing = 0;
            for (const auto &i : state["incidents"]) {
                if (i["arrival"].get<double>() >= 0)
                    samples.push_back(i["arrival"].get<double>() - i["created"].get<double>());
                if (i["status"] == "pending" && i["reasonCode"] == "unreachable")
                    ++missing;
                incidents.push_back({{"id", i["id"]},
                                     {"node", i["node"]},
                                     {"type", i["type"]},
                                     {"severity", i["severity"]},
                                     {"created", i["created"]},
                                     {"service", i["service"]}});
            }
            auto metrics = sampleMetrics(samples);
            const auto &a = state["analytics"];
            int count = a["total"], done = a["resolved"];
            metrics.update({{"policy", policy},
                            {"seed", seed},
                            {"scenario", scenario},
                            {"policyVersion", 1},
                            {"networkRevision", state["city"]["networkRevision"]},
                            {"duration", duration},
                            {"executionMs", elapsed},
                            {"total", count},
                            {"resolved", done},
                            {"active", a["active"]},
                            {"completionRate", count ? json(double(done) / count) : json(nullptr)},
                            {"unserved", a["pending"]},
                            {"unreachable", missing},
                            {"utilization", a["utilization"]},
                            {"districtCoverage", districtMetrics(state)},
                            {"configuration", state["config"]},
                            {"incidentSignature", digest(incidents.dump())},
                            {"responseTimes", samples}});
            rows.push_back(metrics);
            pooled.insert(pooled.end(), samples.begin(), samples.end());
            total += count;
            resolved += done;
            pending += a["pending"].get<int>();
            unreachable += missing;
            for (const auto &u : a["units"])
                busy += u["busySeconds"].get<double>();
            denominator += duration * state["vehicles"].size();
            if (missing || a["pending"].get<int>())
                failures.push_back({{"policy", policy},
                                    {"seed", seed},
                                    {"unserved", a["pending"]},
                                    {"unreachable", missing}});
        }
        auto summary = sampleMetrics(pooled);
        summary.update({{"policy", policy},
                        {"total", total},
                        {"resolved", resolved},
                        {"completionRate", total ? json(double(resolved) / total) : json(nullptr)},
                        {"unserved", pending},
                        {"unreachable", unreachable},
                        {"utilization", denominator ? busy / denominator : 0}});
        summaries.push_back(summary);
    }
    return {
        {"kind", "benchmark"},
        {"engine", ENGINE_VERSION},
        {"networkVersion", NETWORK_VERSION},
        {"policyVersion", 1},
        {"outcome", "completed"},
        {"configuration",
         {{"duration", duration},
          {"interval", interval},
          {"startDelay", delay},
          {"seeds", seeds},
          {"scenario", scenario},
          {"dynamicTraffic", input.value("dynamicTraffic", false)}}},
        {"rows", rows},
        {"summary", summaries},
        {"failureCases", failures},
        {"definitions",
         {{"response", "arrival minus creation, among arrivals; median midpoint, P95 nearest rank"},
          {"completionRate", "resolved divided by all generated incidents; null with no incidents"},
          {"unserved", "pending incidents at horizon; active assignments reported separately"},
          {"unreachable", "pending incidents whose current reason is unreachable"},
          {"districtCoverage", "arrivals divided by incidents in district; null without incidents"},
          {"utilization", "busy comparison/travel/service/return/blocked seconds divided by fleet "
                          "simulated seconds"},
          {"executionMs", "measured initialization plus fixed-step execution elapsed time; not "
                          "reproducible outcome data"}}}};
}
std::string benchmarkCSV(const json &result) {
    if (result.at("kind") != "benchmark")
        throw std::invalid_argument("not a benchmark");
    std::vector<std::string> keys = {
        "scenario",    "seed",       "policy",          "policyVersion", "networkRevision",
        "duration",    "total",      "responseSamples", "meanResponse",  "medianResponse",
        "p95Response", "resolved",   "completionRate",  "unserved",      "unreachable",
        "utilization", "executionMs"};
    std::ostringstream out;
    for (size_t n = 0; n < keys.size(); ++n)
        out << (n ? "," : "") << keys[n];
    for (int d = 0; d < 4; ++d)
        out << ",district" << d << "Coverage";
    out << "\n";
    auto cell = [&](const json &v) {
        if (v.is_null())
            return std::string();
        std::string text = v.is_string() ? v.get<std::string>() : v.dump();
        if (text.find_first_of(",\"\r\n") != std::string::npos) {
            std::string escaped = "\"";
            for (char c : text) {
                if (c == '\"')
                    escaped += '\"';
                escaped += c;
            }
            return escaped + '\"';
        }
        return text;
    };
    for (const auto &r : result.at("rows")) {
        for (size_t n = 0; n < keys.size(); ++n)
            out << (n ? "," : "") << cell(r.at(keys[n]));
        for (const auto &d : r.at("districtCoverage"))
            out << "," << cell(d.at("coverage"));
        out << "\n";
    }
    return out.str();
}
} // namespace nexus
