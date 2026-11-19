#include "persistence.hpp"
#include <chrono>
#include <filesystem>
#include <iostream>
using namespace nexus;
int main() {
    using Clock = std::chrono::steady_clock;
    auto ms = [](auto start) {
        return std::chrono::duration<double, std::milli>(Clock::now() - start).count();
    };
    Simulation s;
    auto start = Clock::now();
    double total = 0;
    for (int n = 0; n < 5000; ++n)
        total += dijkstra(s.graph(), n % 100, (n * 17 + 43) % 100).cost;
    double routing = ms(start);
    start = Clock::now();
    size_t bytes = 0;
    for (int n = 0; n < 200; ++n)
        bytes += s.snapshot().dump().size();
    double snapshots = ms(start);
    s.control("start");
    start = Clock::now();
    for (int n = 0; n < 6000; ++n)
        s.step(.1);
    double steps = ms(start);
    auto file = std::filesystem::temp_directory_path() /
                ("nexus-perf-" + std::to_string(Clock::now().time_since_epoch().count()) + ".db");
    start = Clock::now();
    {
        Persistence db(file.string());
        Simulation saved(db.newRun());
        for (int n = 0; n < 100; ++n) {
            saved.speed(n % 2 ? 1 : 2);
            db.enqueue(saved.snapshot());
        }
    }
    double writes = ms(start);
    std::filesystem::remove(file);
    std::filesystem::remove(file.string() + "-wal");
    std::filesystem::remove(file.string() + "-shm");
    std::cout << json{{"networkNodes", 100},
                      {"routingQueries", 5000},
                      {"routingTotalMs", routing},
                      {"routingMeanMs", routing / 5000},
                      {"snapshotSerializations", 200},
                      {"snapshotMeanMs", snapshots / 200},
                      {"snapshotMeanBytes", bytes / 200},
                      {"fixedSteps", 6000},
                      {"stepMeanMs", steps / 6000},
                      {"persistenceSnapshots", 100},
                      {"writerFlushTotalMs", writes},
                      {"writerMeanMs", writes / 100},
                      {"routingChecksum", total}}
                     .dump(2)
              << '\n';
}
