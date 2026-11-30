#pragma once
#include "simulation.hpp"
namespace nexus {
json benchmark(const json &input);
json algorithmBenchmark(const json &input);
json coverageExperiment(const json &input, const Graph &graph, const json &stations,
                        int networkRevision, double sourceTime, int sourceRun);
std::string benchmarkCSV(const json &result);
} // namespace nexus
