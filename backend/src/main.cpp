#include "benchmark.hpp"
#include "httplib.h"
#include "persistence.hpp"
#include "replay.hpp"
#include "simulation.hpp"
#include <atomic>
#include <chrono>
#include <csignal>
#include <cstdlib>
#include <filesystem>
#include <iostream>
#include <mutex>
#include <thread>

using namespace nexus;
namespace {
std::atomic<bool> exiting{false};
void signalHandler(int) {
    exiting = true;
}
} // namespace
int main(int argc, char **argv) {
    try {
        int port = argc > 1 ? std::stoi(argv[1]) : 8080;
        std::string path = argc > 2 ? argv[2] : "backend/data/nexus.db";
        if (auto parent = std::filesystem::path(path).parent_path(); !parent.empty())
            std::filesystem::create_directories(parent);
        Persistence db(path);
        Simulation sim(db.newRun());
        ReplayRecorder recorder;
        recorder.reset({{"source", "startup"}});
        const int aiPort =
            std::getenv("NEXUS_AI_PORT") ? std::stoi(std::getenv("NEXUS_AI_PORT")) : 8081;
        if (aiPort < 1 || aiPort > 65535)
            throw std::invalid_argument("invalid AI port");
        std::mutex mutex, runMutex, labMutex;
        httplib::Server server;
        double accumulator = 0;
        server.set_payload_max_length(16384);
        server.new_task_queue = [] { return new httplib::ThreadPool(8); };
        auto snapshot = [&] {
            std::lock_guard<std::mutex> lock(mutex);
            return sim.snapshot();
        };
        auto reply = [](httplib::Response &res, const json &data, int code = 200) {
            res.status = code;
            res.set_content(data.dump(), "application/json");
            res.set_header("Cache-Control", "no-store");
        };
        auto body = [](const httplib::Request &req) {
            auto j = json::parse(req.body);
            if (!j.is_object())
                throw std::invalid_argument("JSON object required");
            return j;
        };
        auto guarded = [&](auto fn) {
            return [&, fn](const httplib::Request &req, httplib::Response &res) {
                try {
                    fn(req, res);
                } catch (const ReplayError &e) {
                    reply(res, {{"error", {{"code", e.code}, {"message", e.code}}}}, 422);
                } catch (const json::exception &) {
                    reply(res,
                          {{"error",
                            {{"code", "invalid_json"}, {"message", "Invalid JSON or field type"}}}},
                          400);
                } catch (const std::out_of_range &) {
                    reply(res,
                          {{"error", {{"code", "not_found"}, {"message", "Entity not found"}}}},
                          404);
                } catch (const std::invalid_argument &e) {
                    reply(res, {{"error", {{"code", "invalid_request"}, {"message", e.what()}}}},
                          400);
                } catch (const std::exception &) {
                    reply(res,
                          {{"error",
                            {{"code", "internal_error"},
                             {"message", "The operation could not be completed"}}}},
                          500);
                }
            };
        };
        auto mutation = [&](auto fn) {
            return guarded([&, fn](const httplib::Request &req, httplib::Response &res) {
                json state, result;
                {
                    std::lock_guard<std::mutex> lock(mutex);
                    auto input = req.body.empty() ? json::object() : body(req);
                    recorder.requireCapacity();
                    result = fn(req);
                    state = recorder.capture(
                        sim, {{"method", req.method}, {"path", req.path}, {"input", input}});
                    db.enqueue(state);
                }
                reply(res, result);
            });
        };
        server.Get(
            "/api/health", guarded([&](const auto &, auto &res) {
                auto error = db.error();
                reply(res,
                      {{"ok", error.empty()}, {"engine", "C++17"}, {"persistenceError", error}},
                      error.empty() ? 200 : 503);
            }));
        server.Get("/api/simulation/state",
                   guarded([&](const auto &, auto &res) { reply(res, snapshot()); }));
        for (std::string action : {"start", "pause", "resume"})
            server.Post("/api/simulation/" + action, mutation([&, action](const auto &) {
                            sim.control(action);
                            return json{{"status", sim.status()}};
                        }));
        server.Post("/api/simulation/reset", guarded([&](const auto &req, auto &res) {
                        std::lock_guard<std::mutex> runLock(runMutex);
                        int run = db.newRun();
                        json state;
                        {
                            std::lock_guard<std::mutex> lock(mutex);
                            db.enqueue(recorder.capture(sim, json(), true));
                            sim.reset(run);
                            recorder.reset({{"method", req.method}, {"path", req.path}});
                            accumulator = 0;
                            state = recorder.capture(sim);
                            db.enqueue(state);
                            state.erase("_recording");
                            state.erase("_eventDelta");
                        }
                        reply(res, state);
                    }));
        server.Post("/api/simulation/speed", mutation([&](const auto &req) {
                        auto j = body(req);
                        sim.speed(j.at("speed").template get<double>());
                        return json{{"speed", sim.multiplier()}};
                    }));
        server.Get("/api/scenarios", guarded([&](const auto &, auto &res) {
                       reply(res, json::array({"normal", "simultaneous", "main_closure",
                                               "high_demand", "isolated"}));
                   }));
        server.Post("/api/simulation/scenario", guarded([&](const auto &req, auto &res) {
                        std::lock_guard<std::mutex> runLock(runMutex);
                        auto input = body(req);
                        std::string name = input.at("name").template get<std::string>();
                        if (name != "normal" && name != "simultaneous" && name != "main_closure" &&
                            name != "high_demand" && name != "isolated")
                            throw std::invalid_argument("invalid scenario");
                        int run = db.newRun();
                        json state;
                        {
                            std::lock_guard<std::mutex> lock(mutex);
                            db.enqueue(recorder.capture(sim, json(), true));
                            sim.scenario(name, run);
                            recorder.reset(
                                {{"method", req.method}, {"path", req.path}, {"input", input}});
                            accumulator = 0;
                            state = recorder.capture(sim);
                            db.enqueue(state);
                            state.erase("_recording");
                            state.erase("_eventDelta");
                        }
                        reply(res, state);
                    }));
        server.Get("/api/simulation/config",
                   guarded([&](const auto &, auto &res) { reply(res, snapshot()["config"]); }));
        server.Put("/api/simulation/config", mutation([&](const auto &req) {
                       sim.configure(body(req));
                       return sim.snapshot()["config"];
                   }));
        server.Get("/api/incidents", guarded([&](const auto &req, auto &res) {
                       if (req.has_param("sortBy") || req.has_param("algorithm")) {
                           std::string sortBy =
                               req.has_param("sortBy") ? req.get_param_value("sortBy") : "id";
                           std::string algorithm =
                               req.has_param("algorithm") ? req.get_param_value("algorithm")
                                                          : "merge";
                           std::lock_guard<std::mutex> lock(mutex);
                           reply(res, sim.incidentsSorted(sortBy, algorithm));
                           return;
                       }
                       reply(res, snapshot()["incidents"]);
                   }));
        server.Get(R"(/api/incidents/(\d+))", guarded([&](const auto &req, auto &res) {
                       std::lock_guard<std::mutex> lock(mutex);
                       reply(res, sim.incident(std::stoi(req.matches[1])));
                   }));
        server.Post("/api/incidents", mutation([&](const auto &req) {
                        int id = sim.create(body(req));
                        return sim.incident(id);
                    }));
        server.Patch(R"(/api/incidents/(\d+))", mutation([&](const auto &req) {
                         int id = std::stoi(req.matches[1]);
                         sim.patch(id, body(req));
                         return sim.incident(id);
                     }));
        server.Post(R"(/api/incidents/(\d+)/cancel)", mutation([&](const auto &req) {
                        int id = std::stoi(req.matches[1]);
                        sim.cancel(id);
                        return sim.incident(id);
                    }));
        server.Get("/api/vehicles",
                   guarded([&](const auto &, auto &res) { reply(res, snapshot()["vehicles"]); }));
        server.Post(R"(/api/stations/(\d+)/availability)", mutation([&](const auto &req) {
                        auto input = body(req);
                        if (!input.at("available").is_boolean())
                            throw std::invalid_argument("available must be boolean");
                        sim.stationAvailable(std::stoi(req.matches[1]),
                                             input["available"].template get<bool>());
                        return json{{"ok", true}};
                    }));
        server.Get(R"(/api/vehicles/(\d+))", guarded([&](const auto &req, auto &res) {
                       auto state = snapshot();
                       for (auto &v : state["vehicles"])
                           if (v["id"] == std::stoi(req.matches[1])) {
                               reply(res, v);
                               return;
                           }
                       throw std::out_of_range("vehicle");
                   }));
        server.Get("/api/city",
                   guarded([&](const auto &, auto &res) { reply(res, snapshot()["city"]); }));
        server.Get("/api/roads", guarded([&](const auto &, auto &res) {
                       reply(res, snapshot()["city"]["roads"]);
                   }));
        for (std::string action : {"close", "open"})
            server.Post("/api/roads/(\\d+)/" + action, mutation([&, action](const auto &req) {
                            int id = std::stoi(req.matches[1]);
                            sim.closeRoad(id, action == "close");
                            return json{{"id", id}, {"closed", sim.graph().road(id).closed}};
                        }));
        server.Post("/api/routes/calculate", mutation([&](const auto &req) {
                        auto j = body(req);
                        if (!j.at("from").is_number_integer() || !j.at("to").is_number_integer())
                            throw std::invalid_argument("integer endpoints required");
                        // Range-check before narrowing; oversized JSON integers must never wrap to
                        // a valid ID.
                        double from = j["from"].template get<double>(),
                               to = j["to"].template get<double>();
                        double count = double(sim.graph().nodes().size());
                        if (from < 0 || to < 0 || from >= count || to >= count)
                            throw std::invalid_argument("invalid route endpoint");
                        sim.calculate(int(from), int(to));
                        return sim.snapshot()["lastRoute"];
                    }));
        server.Post(R"(/api/roads/(\d+)/traffic)", mutation([&](const auto &req) {
                        auto input = body(req);
                        sim.congestRoad(std::stoi(req.matches[1]),
                                        input.at("factor").template get<double>());
                        return json{{"ok", true}};
                    }));
        server.Get("/api/activity",
                   guarded([&](const auto &, auto &res) { reply(res, snapshot()["activity"]); }));
        server.Post("/api/traffic/events", mutation([&](const auto &req) {
                        return json{{"id", sim.trafficEvent(body(req))}};
                    }));
        server.Delete(R"(/api/traffic/events/(\d+))", mutation([&](const auto &req) {
                          sim.endTraffic(std::stoi(req.matches[1]));
                          return json{{"ok", true}};
                      }));
        server.Get("/api/traffic/events", guarded([&](const auto &, auto &res) {
                       reply(res, snapshot()["trafficEvents"]);
                   }));
        server.Get("/api/analytics",
                   guarded([&](const auto &, auto &res) { reply(res, snapshot()["analytics"]); }));
        server.Get("/api/history",
                   guarded([&](const auto &, auto &res) { reply(res, db.history()); }));
        server.Post("/api/benchmarks", guarded([&](const auto &req, auto &res) {
                        std::unique_lock<std::mutex> lab(labMutex, std::try_to_lock);
                        if (!lab.owns_lock()) {
                            reply(res,
                                  {{"error",
                                    {{"code", "experiment_busy"},
                                     {"message", "An experiment is already running"}}}},
                                  409);
                            return;
                        }
                        auto result = benchmark(body(req));
                        int id = db.saveExperiment("benchmark", result);
                        reply(res, db.experiment(id));
                    }));
        server.Get("/api/experiments",
                   guarded([&](const auto &, auto &res) { reply(res, db.experiments()); }));
        server.Post("/api/algorithms/benchmark", guarded([&](const auto &req, auto &res) {
                        std::unique_lock<std::mutex> lab(labMutex, std::try_to_lock);
                        if (!lab.owns_lock()) {
                            reply(res,
                                  {{"error",
                                    {{"code", "experiment_busy"},
                                     {"message", "An experiment is already running"}}}},
                                  409);
                            return;
                        }
                        reply(res, algorithmBenchmark(body(req)));
                    }));
        server.Post("/api/coverage", guarded([&](const auto &req, auto &res) {
                        std::unique_lock<std::mutex> lab(labMutex, std::try_to_lock);
                        if (!lab.owns_lock()) {
                            reply(res,
                                  {{"error",
                                    {{"code", "experiment_busy"},
                                     {"message", "An experiment is already running"}}}},
                                  409);
                            return;
                        }
                        auto input = body(req);
                        Graph graph;
                        json stations;
                        int networkRevision, run;
                        double time;
                        {
                            std::lock_guard<std::mutex> lock(mutex);
                            graph = sim.graph();
                            auto state = sim.snapshot();
                            stations = state["city"]["stations"];
                            networkRevision = state["city"]["networkRevision"];
                            run = state["runId"];
                            time = sim.time();
                        }
                        auto result =
                            coverageExperiment(input, graph, stations, networkRevision, time, run);
                        int id = db.saveExperiment("coverage", result);
                        reply(res, db.experiment(id));
                    }));
        server.Get(R"(/api/experiments/(\d+))", guarded([&](const auto &req, auto &res) {
                       reply(res, db.experiment(std::stoi(req.matches[1])));
                   }));
        server.Get(R"(/api/experiments/(\d+)/csv)", guarded([&](const auto &req, auto &res) {
                       auto result = db.experiment(std::stoi(req.matches[1]));
                       res.set_content(benchmarkCSV(result), "text/csv; charset=utf-8");
                       res.set_header("Content-Disposition",
                                      "attachment; filename=nexus-benchmark.csv");
                   }));
        server.Get(R"(/api/history/(\d+))", guarded([&](const auto &req, auto &res) {
                       reply(res, db.historical(std::stoi(req.matches[1])));
                   }));
        server.Get(R"(/api/replay/(\d+))", guarded([&](const auto &req, auto &res) {
                       auto value = req.has_param("time") ? req.get_param_value("time") : "0";
                       size_t used = 0;
                       double target = std::stod(value, &used);
                       if (used != value.size())
                           throw std::invalid_argument("invalid replay time");
                       auto tape = db.recording(std::stoi(req.matches[1]), target);
                       reply(res, reconstruct(tape, target));
                   }));
        server.Get(R"(/api/replay/(\d+)/meta)", guarded([&](const auto &req, auto &res) {
                       reply(res, db.recording(std::stoi(req.matches[1]), 0)["meta"]);
                   }));
        server.Get(
            "/api/events", guarded([&](const auto &req, auto &res) {
                int run = req.has_param("run") ? std::stoi(req.get_param_value("run"))
                                               : snapshot()["runId"].template get<int>();
                int before = req.has_param("before") ? std::stoi(req.get_param_value("before")) : 0,
                    limit = req.has_param("limit") ? std::stoi(req.get_param_value("limit")) : 50;
                reply(res, db.events(run, before, limit, req.get_param_value("kind")));
            }));
        server.Get("/api/ai/status", guarded([&](const auto &, auto &res) {
                       httplib::Client client("127.0.0.1", aiPort);
                       client.set_connection_timeout(2);
                       client.set_read_timeout(2);
                       auto response = client.Get("/health");
                       if (!response || response->status != 200) {
                           reply(res, {{"available", false}, {"configured", false}});
                           return;
                       }
                       auto health = json::parse(response->body);
                       reply(res, {{"available", true},
                                   {"configured", health.value("configured", false)}});
                   }));
        auto ai = guarded([&](const auto &req, auto &res) {
            auto j = body(req);
            std::string question = j.value(
                "question", std::string("Summarize this simulation and suggest one experiment."));
            if (question.empty() || question.size() > 2000)
                throw std::invalid_argument("question must contain 1 to 2000 characters");
            auto state = snapshot();
            bool allowOffline = j.value("allowOffline", false),
                 offlineOnly = j.value("offlineOnly", false);
            if (j.contains("experimentIds")) {
                if (!j["experimentIds"].is_array() || j["experimentIds"].size() > 2)
                    throw std::invalid_argument("choose at most two experiments");
                state["benchmarkComparisons"] = json::array();
                for (const auto &id : j["experimentIds"]) {
                    if (!id.is_number_integer() || id.template get<double>() < 1 ||
                        id.template get<double>() > std::numeric_limits<int>::max())
                        throw std::invalid_argument("invalid experiment ID");
                    auto experiment = db.experiment(id.template get<int>());
                    if (experiment["kind"] != "benchmark")
                        throw std::invalid_argument("benchmark required");
                    state["benchmarkComparisons"].push_back(
                        {{"id", id},
                         {"configuration", experiment["configuration"]},
                         {"summary", experiment["summary"]}});
                }
            }
            std::string language = j.value("language", std::string("en"));
            if (language != "en" && language != "ar")
                throw std::invalid_argument("invalid language");
            if (state["activity"].size() > 100)
                state["activity"].erase(state["activity"].begin(), state["activity"].end() - 100);
            state["incidentSample"] = {{"total", state["incidents"].size()}, {"limit", 200}};
            if (state["incidents"].size() > 200)
                state["incidents"].erase(state["incidents"].begin(),
                                         state["incidents"].end() - 200);
            if (state["analytics"]["timeline"].size() > 100)
                state["analytics"]["timeline"].erase(state["analytics"]["timeline"].begin(),
                                                     state["analytics"]["timeline"].end() - 100);
            state["city"].erase("blocks"); // Decorative geometry is irrelevant to AI evidence.
            json historical = json::array();
            if (j.contains("runIds")) {
                if (!j["runIds"].is_array() || j["runIds"].size() > 2)
                    throw std::invalid_argument("choose at most two historical runs");
                for (auto id : j["runIds"]) {
                    if (!id.is_number_integer() || id.template get<double>() < 1 ||
                        id.template get<double>() > std::numeric_limits<int>::max())
                        throw std::invalid_argument("invalid run ID");
                    auto past = db.historical(id.template get<int>());
                    historical.push_back({{"runId", past["runId"]},
                                          {"analytics", past["analytics"]},
                                          {"time", past["time"]},
                                          {"config", past["config"]}});
                }
            }
            httplib::Client client("127.0.0.1", aiPort);
            client.set_connection_timeout(2);
            client.set_read_timeout(35);
            auto response = client.Post("/explain",
                                        json{{"question", question},
                                             {"state", state},
                                             {"history", historical},
                                             {"allowOffline", allowOffline},
                                             {"offlineOnly", offlineOnly},
                                             {"language", language}}
                                            .dump(),
                                        "application/json");
            if (!response) {
                if (allowOffline || offlineOnly) {
                    std::string answer =
                        language == "ar" ? "ملخص محلي من السجل؛ خدمة التحليل غير متاحة. لم يُستخدم "
                                           "OpenAI.\nحقائق مسجلة:\n"
                                         : "Local recorded summary; analysis service unavailable. "
                                           "OpenAI was not used.\nRecorded facts:\n";
                    answer += "runId = " + state["runId"].dump() +
                              "\nrevision = " + state["revision"].dump() +
                              "\nanalytics.pending = " + state["analytics"]["pending"].dump() +
                              "\nanalytics.total = " + state["analytics"]["total"].dump() +
                              "\nanalytics.active = " + state["analytics"]["active"].dump() +
                              "\nanalytics.resolved = " + state["analytics"]["resolved"].dump() +
                              "\nanalytics.arrivals = " + state["analytics"]["arrivals"].dump() +
                              "\nanalytics.averageResponse = " +
                              state["analytics"]["averageResponse"].dump() +
                              "\nanalytics.utilization = " +
                              state["analytics"]["utilization"].dump() +
                              "\nanalytics = " + state["analytics"].dump();
                    reply(res, {{"answer", answer},
                                {"provider", "offline"},
                                {"providerError", "ai_unavailable"},
                                {"runId", state["runId"]},
                                {"revision", state["revision"]}});
                    return;
                }
                reply(res,
                      {{"error",
                        {{"code", "ai_unavailable"},
                         {"message", "Optional AI service is offline. Start node ai/server.mjs; "
                                     "simulation remains available."}}}},
                      503);
                return;
            }
            reply(res, json::parse(response->body), response->status);
        });
        server.Post("/api/ai/chat", ai);
        server.Post("/api/ai/summarize", ai);
        server.set_error_handler([&](const auto &, auto &res) {
            if (res.body.empty())
                reply(res,
                      {{"error",
                        {{"code", "http_error"},
                         {"message", "Unknown endpoint or unsupported request"}}}},
                      res.status);
        });
        std::signal(SIGINT, signalHandler);
        std::signal(SIGTERM, signalHandler);
        db.enqueue(recorder.capture(sim));
        std::thread worker([&] {
            auto previous = std::chrono::steady_clock::now();
            double persisted = 0;
            while (!exiting) {
                std::this_thread::sleep_for(std::chrono::milliseconds(20));
                auto now = std::chrono::steady_clock::now();
                double dt = std::chrono::duration<double>(now - previous).count();
                previous = now;
                persisted += dt;
                json state;
                {
                    std::lock_guard<std::mutex> lock(mutex);
                    sim.advanceWall(dt, accumulator);
                    if (persisted >= 1) {
                        state = recorder.capture(sim);
                        persisted = 0;
                    }
                }
                if (!state.is_null())
                    db.enqueue(std::move(state));
            }
            {
                std::lock_guard<std::mutex> lock(mutex);
                db.enqueue(recorder.capture(sim, json(), true));
            }
            server.stop();
        });
        std::cout << "NEXUS C++17 backend: http://127.0.0.1:" << port << "\nSQLite: " << path
                  << std::endl;
        bool ok = server.listen("127.0.0.1", port);
        exiting = true;
        worker.join();
        return ok ? 0 : 1;
    } catch (const std::exception &e) {
        std::cerr << "Startup failed: " << e.what() << '\n';
        return 1;
    }
}
