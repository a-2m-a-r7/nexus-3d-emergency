#include "benchmark.hpp"
#include "persistence.hpp"
#include "replay.hpp"
#include <filesystem>
#include <iostream>
#include <map>
using namespace nexus;
int checks = 0;
void check(bool value) {
    ++checks;
    if (!value)
        throw std::runtime_error("v3 check failed #" + std::to_string(checks));
}
template <class F> void fails(F fn) {
    bool failed = false;
    try {
        fn();
    } catch (const std::exception &) {
        failed = true;
    }
    check(failed);
}
void ticks(Simulation &s, int n) {
    while (n--)
        s.step(.1);
}
std::string temporary(const std::string &name) {
    return (std::filesystem::temp_directory_path() /
            ("nexus3-" + name +
             std::to_string(std::chrono::steady_clock::now().time_since_epoch().count()) + ".db"))
        .string();
}
void removeDB(const std::string &file) {
    std::filesystem::remove(file);
    std::filesystem::remove(file + "-wal");
    std::filesystem::remove(file + "-shm");
}
int main() {
    try {
        Simulation source;
        source.configure({{"automatic", true}, {"interval", 2}, {"startDelay", 1}, {"seed", 77}});
        source.control("start");
        ticks(source, 85);
        Simulation restored;
        restored.restoreCheckpoint(source.checkpoint());
        check(restored.snapshot() == source.snapshot());
        ticks(source, 120);
        ticks(restored, 120);
        check(restored.snapshot() == source.snapshot());
        auto file = temporary("replay");
        int run;
        json final;
        std::map<int, json> expected;
        {
            Persistence db(file);
            run = db.newRun();
            Simulation s(run);
            ReplayRecorder r;
            r.reset({{"source", "test"}});
            db.enqueue(r.capture(s));
            auto command = [&](std::string method, std::string path, json input = json::object()) {
                s.executeRecorded(method, path, input);
                db.enqueue(r.capture(s, {{"method", method}, {"path", path}, {"input", input}}));
            };
            command("PUT", "/api/simulation/config",
                    {{"automatic", true},
                     {"interval", 2},
                     {"startDelay", 1},
                     {"seed", 123},
                     {"routePreviewSeconds", .5}});
            command("POST", "/api/incidents", {{"node", 98}, {"severity", 1}, {"type", "medical"}});
            command("POST", "/api/simulation/start");
            for (int n = 0; n < 350; ++n) {
                if (n == 31)
                    command("POST", "/api/roads/0/close");
                if (n == 55)
                    command("POST", "/api/roads/1/traffic", {{"factor", 3}});
                if (n == 77) {
                    command("POST", "/api/simulation/pause");
                    command("POST", "/api/simulation/resume");
                }
                if (n == 130)
                    command("POST", "/api/roads/0/open");
                s.step(.1);
                if ((n + 1) % 100 == 0)
                    db.enqueue(r.capture(s));
                if (n + 1 == 60 || n + 1 == 90 || n + 1 == 111 || n + 1 == 140 || n + 1 == 201)
                    expected[n + 1] = s.snapshot();
            }
            command("POST", "/api/simulation/pause");
            final = s.snapshot();
            db.enqueue(r.capture(s, json(), true));
        }
        {
            Persistence db(file);
            check(db.schemaVersion() == 1);
            auto tape = db.recording(run, 35);
            auto result = reconstruct(tape, 35);
            result.erase("replay");
            check(result == final);
            for (const auto &p : expected) {
                auto replay = reconstruct(db.recording(run, p.first / 10.0), p.first / 10.0);
                replay.erase("replay");
                check(replay == p.second);
            }
            auto broken = tape;
            broken["commands"].erase(broken["commands"].begin());
            fails([&] { reconstruct(broken, 35); });
            broken = tape;
            broken["checkpoint"]["checksum"] = "corrupt";
            fails([&] { reconstruct(broken, 35); });
            broken = tape;
            broken["meta"]["engine"] = "unknown";
            fails([&] { reconstruct(broken, 35); });
            fails([&] { db.recording(run, 10000); });
            check(db.historical(run) == final);
            auto page = db.events(run, 0, 3);
            check(page["items"].size() == 3);
            auto next = db.events(run, page["nextCursor"], 3);
            check(page["items"].back()["id"].get<int>() > next["items"][0]["id"].get<int>());
        }
        removeDB(file);
        auto legacy = temporary("legacy");
        {
            sqlite3 *raw = nullptr;
            check(sqlite3_open(legacy.c_str(), &raw) == SQLITE_OK);
            check(sqlite3_exec(
                      raw,
                      "CREATE TABLE runs(id INTEGER PRIMARY KEY AUTOINCREMENT,created TEXT DEFAULT "
                      "CURRENT_TIMESTAMP,revision INTEGER DEFAULT -1,state TEXT DEFAULT "
                      "'{}');CREATE TABLE incidents(run_id INTEGER,id INTEGER,record TEXT,PRIMARY "
                      "KEY(run_id,id));CREATE TABLE activity(run_id INTEGER,id INTEGER,record "
                      "TEXT,PRIMARY KEY(run_id,id));",
                      nullptr, nullptr, nullptr) == SQLITE_OK);
            sqlite3_stmt *stmt = nullptr;
            sqlite3_prepare_v2(raw, "INSERT INTO runs(id,revision,state) VALUES(1,0,?)", -1, &stmt,
                               nullptr);
            auto state = Simulation(1).snapshot().dump();
            sqlite3_bind_text(stmt, 1, state.c_str(), -1, SQLITE_TRANSIENT);
            check(sqlite3_step(stmt) == SQLITE_DONE);
            sqlite3_finalize(stmt);
            sqlite3_close(raw);
        }
        {
            std::filesystem::copy_file(legacy, legacy + ".copy");
            Persistence db(legacy + ".copy");
            check(db.schemaVersion() == 1);
            check(db.history().size() == 1);
            check(db.historical(1)["runId"] == 1);
            fails([&] { db.recording(1, 0); });
        }
        {
            sqlite3 *raw = nullptr;
            sqlite3_open(legacy.c_str(), &raw);
            sqlite3_stmt *version = nullptr;
            sqlite3_prepare_v2(raw, "PRAGMA user_version", -1, &version, nullptr);
            sqlite3_step(version);
            check(sqlite3_column_int(version, 0) == 0);
            sqlite3_finalize(version);
            sqlite3_close(raw);
        }
        removeDB(legacy);
        removeDB(legacy + ".copy");
        Simulation returning;
        returning.configure({{"automatic", false},
                             {"citySize", 6},
                             {"routePreviewSeconds", 0},
                             {"returnToStation", true}});
        int caseId =
            returning.create({{"node", 1}, {"severity", 1}, {"type", "medical"}, {"service", .1}});
        returning.control("start");
        for (int n = 0; n < 1000 && returning.incident(caseId)["status"] != "resolved"; ++n)
            returning.step(.1);
        auto unit = returning.snapshot()["vehicles"][0];
        check(unit["status"] == "returning");
        check(unit["incident"] == -1);
        auto startX = unit["x"], startZ = unit["z"];
        int edge = unit["roads"][0];
        returning.closeRoad(edge, true);
        unit = returning.snapshot()["vehicles"][0];
        check(unit["x"] == startX && unit["z"] == startZ);
        check(std::find(unit["roads"].begin(), unit["roads"].end(), json(edge)) ==
              unit["roads"].end());
        int next =
            returning.create({{"node", 2}, {"severity", 1}, {"type", "medical"}, {"service", .1}});
        returning.step(.1);
        check(returning.incident(next)["vehicle"] != 1);
        check(returning.snapshot()["vehicles"][0]["incident"] == -1);
        returning.stationAvailable(0, false);
        ticks(returning, 100);
        unit = returning.snapshot()["vehicles"][0];
        check(unit["status"] == "return_blocked");
        check(unit["returnSeconds"].get<double>() > 0);
        Simulation copy;
        copy.restoreCheckpoint(returning.checkpoint());
        check(copy.snapshot() == returning.snapshot());
        returning.stationAvailable(0, true);
        ticks(returning, 1000);
        unit = returning.snapshot()["vehicles"][0];
        check(unit["status"] == "available");
        check(unit["node"] == 0);
        check(unit["station"] == 0);
        check(unit["history"].size() == 1);
        Simulation entered;
        entered.configure({{"automatic", false}, {"citySize", 6}, {"routePreviewSeconds", 0}});
        int task =
            entered.create({{"node", 1}, {"severity", 1}, {"type", "medical"}, {"service", .1}});
        entered.control("start");
        while (entered.incident(task)["status"] != "resolved")
            entered.step(.1);
        entered.step(.1);
        unit = entered.snapshot()["vehicles"][0];
        check(unit["progress"].get<double>() > 0);
        entered.closeRoad(unit["roads"][0], true);
        check(entered.snapshot()["vehicles"][0]["x"] == unit["x"]);
        check(entered.snapshot()["vehicles"][0]["reroutePending"] == true);
        ticks(entered, 100);
        check(entered.snapshot()["vehicles"][0]["node"] == 0);
        check(entered.snapshot()["vehicles"][0]["status"] == "available");
        json peaks = json::array();
        for (int d = 0; d < 4; ++d)
            peaks.push_back({{"district", d}, {"start", 1}, {"end", 3}, {"factor", 2}});
        Simulation dynamic;
        dynamic.configure({{"automatic", false},
                           {"citySize", 6},
                           {"routePreviewSeconds", 0},
                           {"returnToStation", false},
                           {"dynamicTraffic", true},
                           {"trafficPeriod", 10},
                           {"districtPeaks", peaks}});
        int urgent =
            dynamic.create({{"node", 1}, {"severity", 1}, {"type", "medical"}, {"service", .1}});
        dynamic.control("start");
        ticks(dynamic, 10);
        auto road = dynamic.snapshot()["city"]["roads"][0];
        check(road["dynamicFactor"] == 2);
        check(road["cost"].get<double>() == road["baseCost"].get<double>() * 2);
        check(std::abs(dynamic.snapshot()["vehicles"][0]["progress"].get<double>() - .25) < 1e-8);
        ticks(dynamic, 30);
        check(std::abs(dynamic.incident(urgent)["arrival"].get<double>() - 4) < 1e-8);
        check(dynamic.snapshot()["city"]["roads"][0]["dynamicFactor"] == 1);
        Simulation temporaryTraffic;
        temporaryTraffic.configure({{"automatic", false}});
        temporaryTraffic.closeRoad(0, true);
        int event = temporaryTraffic.trafficEvent(
            {{"road", 0}, {"duration", 2}, {"factor", 4}, {"closed", true}});
        check(event == 1);
        check(temporaryTraffic.snapshot()["city"]["roads"][0]["trafficClosed"] == true);
        Simulation trafficCopy;
        trafficCopy.restoreCheckpoint(temporaryTraffic.checkpoint());
        check(trafficCopy.snapshot() == temporaryTraffic.snapshot());
        temporaryTraffic.control("start");
        ticks(temporaryTraffic, 20);
        road = temporaryTraffic.snapshot()["city"]["roads"][0];
        check(road["closed"] == true);
        check(road["trafficClosed"] == false);
        check(road["dynamicFactor"] == 1);
        temporaryTraffic.closeRoad(0, false);
        check(temporaryTraffic.snapshot()["city"]["roads"][0]["closed"] == false);
        auto stable = temporaryTraffic.snapshot();
        fails([&] { temporaryTraffic.trafficEvent({{"road", .5}, {"duration", 2}}); });
        check(temporaryTraffic.snapshot() == stable);
        Simulation da, db;
        json config = {{"automatic", true},   {"interval", 2},
                       {"startDelay", 1},     {"dynamicTraffic", true},
                       {"trafficPeriod", 10}, {"districtPeaks", peaks},
                       {"seed", 42}};
        da.configure(config);
        db.configure(config);
        da.control("start");
        db.control("start");
        ticks(da, 350);
        ticks(db, 350);
        check(da.snapshot() == db.snapshot());
        Simulation resumed;
        resumed.restoreCheckpoint(da.checkpoint());
        ticks(da, 100);
        ticks(resumed, 100);
        check(da.snapshot() == resumed.snapshot());
        auto study = benchmark(
            {{"scenario", "normal"}, {"duration", 60}, {"interval", 4}, {"seeds", {42, 77}}});
        auto repeated = benchmark(
            {{"scenario", "normal"}, {"duration", 60}, {"interval", 4}, {"seeds", {42, 77}}});
        check(study["rows"].size() == 4);
        for (size_t n = 0; n < 4; ++n) {
            auto a = study["rows"][n], b = repeated["rows"][n];
            check(a["executionMs"].get<double>() >= 0);
            a.erase("executionMs");
            b.erase("executionMs");
            check(a == b);
            check(study["rows"][n]["responseSamples"] == study["rows"][n]["responseTimes"].size());
        }
        check(study["rows"][0]["incidentSignature"] == study["rows"][2]["incidentSignature"]);
        check(study["rows"][1]["incidentSignature"] == study["rows"][3]["incidentSignature"]);
        auto csv = benchmarkCSV(study);
        check(std::count(csv.begin(), csv.end(), '\n') == 5);
        check(csv.find("p95Response") != std::string::npos);
        auto empty = benchmark({{"duration", 10}, {"startDelay", 600}, {"seeds", {1}}});
        check(empty["rows"][0]["meanResponse"].is_null());
        check(empty["rows"][0]["completionRate"].is_null());
        check(empty["rows"][0]["districtCoverage"][0]["coverage"].is_null());
        fails([&] { benchmark({{"seeds", {1, 1}}}); });
        fails([&] { benchmark({{"duration", 99999}}); });
        Simulation city;
        city.closeRoad(0, true);
        auto originalCity = city.snapshot();
        auto placement =
            coverageExperiment({{"budget", 2}, {"samples", 20}, {"seed", 7}, {"threshold", 25}},
                               city.graph(), originalCity["city"]["stations"], 1, 0, 1);
        auto again =
            coverageExperiment({{"budget", 2}, {"samples", 20}, {"seed", 7}, {"threshold", 25}},
                               city.graph(), originalCity["city"]["stations"], 1, 0, 1);
        auto ca = placement, cb = again;
        ca.erase("executionMs");
        cb.erase("executionMs");
        check(ca == cb);
        check(city.snapshot() == originalCity);
        check(placement["rows"].size() == 3);
        check(placement["rows"][1]["covered"].get<int>() >=
              placement["rows"][0]["covered"].get<int>());
        check(placement["network"]["roads"][0]["closed"] == true);
        for (const auto &row : placement["rows"]) {
            check(row["points"].size() == 20);
            for (const auto &node : row["addedNodes"])
                check(city.graph().valid(node));
        }
        fails([&] {
            coverageExperiment({{"candidates", {999}}}, city.graph(),
                               originalCity["city"]["stations"], 0, 0, 1);
        });
        auto experimentsFile = temporary("experiments");
        {
            Persistence db(experimentsFile);
            int id = db.saveExperiment("benchmark", study);
            auto stored = db.experiment(id);
            check(stored["rows"] == study["rows"]);
            check(benchmarkCSV(stored) == csv);
            int coverageId = db.saveExperiment("coverage", placement);
            check(db.experiment(coverageId)["sampleSignature"] == placement["sampleSignature"]);
            check(db.experiments().size() == 2);
        }
        removeDB(experimentsFile);
        auto boundedFile = temporary("bounded");
        int boundedRun;
        int lastEvent;
        {
            Persistence store(boundedFile);
            boundedRun = store.newRun();
            Simulation bounded(boundedRun);
            ReplayRecorder recorder;
            store.enqueue(recorder.capture(bounded));
            for (int n = 0; n < 2300; ++n)
                bounded.speed(n % 2 ? 1 : 2);
            auto state = bounded.snapshot();
            check(state["activity"].size() == Simulation::MAX_ACTIVITY);
            lastEvent = state["activity"].back()["id"];
            store.enqueue(recorder.capture(bounded));
            for (int n = 0; n < 100; ++n) {
                bounded.speed(1);
                store.enqueue(recorder.capture(bounded));
            }
        }
        {
            Persistence store(boundedFile);
            int before = 0, count = 0;
            do {
                auto page = store.events(boundedRun, before, 200);
                count += int(page["items"].size());
                before = page["nextCursor"];
            } while (before);
            check(count == lastEvent + 100);
            check(store.historical(boundedRun)["activity"].size() == Simulation::MAX_ACTIVITY);
        }
        removeDB(boundedFile);
        Simulation capacity;
        capacity.configure({{"automatic", false}, {"citySize", 6}});
        for (size_t n = 0; n < Simulation::MAX_INCIDENTS; ++n)
            capacity.create({{"node", 0}, {"severity", 1}, {"type", "medical"}});
        auto atLimit = capacity.snapshot();
        fails([&] { capacity.create({{"node", 0}, {"severity", 1}, {"type", "medical"}}); });
        check(capacity.snapshot() == atLimit);
        capacity.configure({{"automatic", true}, {"startDelay", 0}});
        capacity.control("start");
        capacity.step(.1);
        check(capacity.snapshot()["config"]["automatic"] == false);
        check(capacity.snapshot()["incidents"].size() == Simulation::MAX_INCIDENTS);
        ticks(capacity, 6000);
        check(capacity.time() > 600);
        check(capacity.snapshot()["vehicles"].size() == 6);
        auto future = temporary("future");
        {
            sqlite3 *raw = nullptr;
            check(sqlite3_open(future.c_str(), &raw) == SQLITE_OK);
            sqlite3_exec(raw, "PRAGMA user_version=99", nullptr, nullptr, nullptr);
            sqlite3_close(raw);
        }
        fails([&] { Persistence unsupported(future); });
        {
            sqlite3 *raw = nullptr;
            sqlite3_open(future.c_str(), &raw);
            sqlite3_stmt *tables = nullptr;
            sqlite3_prepare_v2(raw, "SELECT COUNT(*) FROM sqlite_master WHERE type='table'", -1,
                               &tables, nullptr);
            sqlite3_step(tables);
            check(sqlite3_column_int(tables, 0) == 0);
            sqlite3_finalize(tables);
            sqlite3_close(raw);
        }
        removeDB(future);
        auto failedWrite = temporary("failure");
        {
            Persistence store(failedWrite);
            int id = store.newRun();
            sqlite3 *raw = nullptr;
            sqlite3_open(failedWrite.c_str(), &raw);
            check(sqlite3_exec(raw,
                               "CREATE TRIGGER fail_snapshot BEFORE UPDATE ON runs BEGIN SELECT "
                               "RAISE(ABORT,'injected failure'); END;",
                               nullptr, nullptr, nullptr) == SQLITE_OK);
            sqlite3_close(raw);
            Simulation s(id);
            store.enqueue(s.snapshot());
            for (int n = 0; n < 100 && store.error().empty(); ++n)
                std::this_thread::sleep_for(std::chrono::milliseconds(10));
            check(!store.error().empty());
            check(store.history().empty());
        }
        removeDB(failedWrite);
        Simulation sortSim;
        sortSim.configure({{"automatic", false}, {"citySize", 6}});
        sortSim.create({{"node", 12}, {"severity", 3}, {"type", "medical"}});
        sortSim.create({{"node", 4}, {"severity", 1}, {"type", "fire"}});
        sortSim.create({{"node", 20}, {"severity", 1}, {"type", "medical"}});
        sortSim.create({{"node", 8}, {"severity", 2}, {"type", "fire"}});
        auto bySeverity = sortSim.incidentsSorted("severity", "merge");
        check(bySeverity.size() == 4);
        check(bySeverity[0]["id"] == 2 && bySeverity[1]["id"] == 3 && bySeverity[2]["id"] == 4 &&
              bySeverity[3]["id"] == 1);
        for (const char *algo : {"quick", "heap", "insertion", "selection", "bubble"})
            check(sortSim.incidentsSorted("severity", algo) == bySeverity);
        auto byNode = sortSim.incidentsSorted("node", "quick");
        check(byNode[0]["node"] == 4 && byNode[1]["node"] == 8 && byNode[2]["node"] == 12 &&
              byNode[3]["node"] == 20);
        fails([&] { sortSim.incidentsSorted("invalid", "merge"); });
        fails([&] { sortSim.incidentsSorted("id", "unknown"); });
        for (const char *order : {"random", "sorted", "reversed"}) {
            auto report = algorithmBenchmark({{"size", 64}, {"seed", 7}, {"order", order}});
            check(report["kind"] == "algorithm_benchmark");
            check(report["sorting"].size() == 6);
            check(report["searching"].size() == 3);
            for (const auto &entry : report["sorting"])
                check(entry["verified"] == true);
            check(report["searching"][0]["found"] == true);
            check(report["searching"][2]["found"] == true);
        }
        auto missed = algorithmBenchmark({{"size", 40}, {"order", "sorted"}, {"target", 999}});
        check(missed["searching"][0]["found"] == false);
        check(missed["searching"][2]["found"] == false);
        fails([&] { algorithmBenchmark({{"size", 5}}); });
        fails([&] { algorithmBenchmark({{"order", "shuffled"}}); });
        std::cout << checks << " NEXUS 3 checks passed\n";
        return 0;
    } catch (const std::exception &e) {
        std::cerr << e.what() << '\n';
        return 1;
    }
}
