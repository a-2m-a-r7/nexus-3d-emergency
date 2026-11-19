#pragma once
#include "simulation.hpp"
#include "sqlite3.h"
#include <condition_variable>
#include <deque>
#include <mutex>
#include <thread>

namespace nexus {
class Persistence {
    sqlite3 *db_ = nullptr;
    std::mutex dbMutex_, queueMutex_;
    std::condition_variable wake_;
    std::deque<json> queue_;
    std::thread writer_;
    bool stopping_ = false;
    std::string error_;
    void sql(const char *statement);
    void save(const json &state);
    void work();

  public:
    explicit Persistence(const std::string &path);
    ~Persistence();
    int newRun();
    void enqueue(json state);
    json history();
    json historical(int run);
    json recording(int run, double target);
    json events(int run, int before, int limit, const std::string &filter = "");
    int schemaVersion();
    int saveExperiment(const std::string &kind, const json &result);
    json experiments();
    json experiment(int id);
    std::string error();
};
} // namespace nexus
