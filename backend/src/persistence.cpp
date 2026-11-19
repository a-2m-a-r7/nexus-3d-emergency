#include "persistence.hpp"
#include "replay.hpp"
#include <iostream>

namespace nexus {
namespace {
class Statement {
    sqlite3_stmt *p_ = nullptr;

  public:
    Statement(sqlite3 *db, const char *sql) {
        if (sqlite3_prepare_v2(db, sql, -1, &p_, nullptr) != SQLITE_OK)
            throw std::runtime_error("database statement failed");
    }
    ~Statement() {
        sqlite3_finalize(p_);
    }
    void text(int n, const std::string &v) {
        sqlite3_bind_text(p_, n, v.c_str(), int(v.size()), SQLITE_TRANSIENT);
    }
    void integer(int n, int64_t v) {
        sqlite3_bind_int64(p_, n, v);
    }
    bool row() {
        int rc = sqlite3_step(p_);
        if (rc == SQLITE_ROW)
            return true;
        if (rc != SQLITE_DONE)
            throw std::runtime_error("database write failed");
        return false;
    }
    int64_t integer(int n) {
        return sqlite3_column_int64(p_, n);
    }
    std::string text(int n) {
        const auto *s = sqlite3_column_text(p_, n);
        return s ? reinterpret_cast<const char *>(s) : "";
    }
};
} // namespace
void Persistence::sql(const char *text) {
    if (sqlite3_exec(db_, text, nullptr, nullptr, nullptr) != SQLITE_OK)
        throw std::runtime_error("database operation failed");
}
Persistence::Persistence(const std::string &path) {
    if (sqlite3_open(path.c_str(), &db_) != SQLITE_OK) {
        if (db_)
            sqlite3_close(db_);
        throw std::runtime_error("Cannot open SQLite database");
    }
    sqlite3_busy_timeout(db_, 3000);
    try {
        Statement version(db_, "PRAGMA user_version");
        version.row();
        if (version.integer(0) > 1)
            throw std::runtime_error("Unsupported database schema version");
    } catch (...) {
        sqlite3_close(db_);
        db_ = nullptr;
        throw;
    }
    sql("PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; CREATE TABLE IF NOT EXISTS runs(id "
        "INTEGER PRIMARY KEY AUTOINCREMENT, created TEXT DEFAULT CURRENT_TIMESTAMP, revision "
        "INTEGER DEFAULT -1, state TEXT DEFAULT '{}'); CREATE TABLE IF NOT EXISTS incidents(run_id "
        "INTEGER REFERENCES runs(id), id INTEGER, record TEXT NOT NULL, PRIMARY KEY(run_id,id)); "
        "CREATE TABLE IF NOT EXISTS activity(run_id INTEGER REFERENCES runs(id), id INTEGER, "
        "record TEXT NOT NULL, PRIMARY KEY(run_id,id));");
    try {
        Statement version(db_, "PRAGMA user_version");
        version.row();
        if (version.integer(0) > 1)
            throw std::runtime_error("Unsupported database schema version");
        sql("BEGIN IMMEDIATE; CREATE TABLE IF NOT EXISTS recordings(run_id INTEGER PRIMARY KEY "
            "REFERENCES runs(id),meta TEXT NOT NULL); CREATE TABLE IF NOT EXISTS commands(run_id "
            "INTEGER REFERENCES runs(id),seq INTEGER,tick INTEGER,body TEXT NOT NULL,checksum TEXT "
            "NOT NULL,PRIMARY KEY(run_id,seq)); CREATE TABLE IF NOT EXISTS checkpoints(run_id "
            "INTEGER REFERENCES runs(id),tick INTEGER,seq INTEGER,body TEXT NOT NULL,checksum TEXT "
            "NOT NULL,PRIMARY KEY(run_id,tick,seq)); CREATE TABLE IF NOT EXISTS experiments(id "
            "INTEGER PRIMARY KEY AUTOINCREMENT,kind TEXT NOT NULL,created TEXT DEFAULT "
            "CURRENT_TIMESTAMP,body TEXT NOT NULL); CREATE INDEX IF NOT EXISTS event_page ON "
            "activity(run_id,id DESC); PRAGMA user_version=1; COMMIT;");
    } catch (...) {
        sqlite3_exec(db_, "ROLLBACK", nullptr, nullptr, nullptr);
        sqlite3_close(db_);
        db_ = nullptr;
        throw;
    }
    writer_ = std::thread([this] { work(); });
}
Persistence::~Persistence() {
    {
        std::lock_guard<std::mutex> lock(queueMutex_);
        stopping_ = true;
    }
    wake_.notify_all();
    if (writer_.joinable())
        writer_.join();
    sqlite3_close(db_);
}
int Persistence::newRun() {
    std::lock_guard<std::mutex> lock(dbMutex_);
    sql("INSERT INTO runs DEFAULT VALUES");
    return int(sqlite3_last_insert_rowid(db_));
}
void Persistence::enqueue(json state) {
    {
        std::unique_lock<std::mutex> lock(queueMutex_);
        wake_.wait(lock, [&] { return stopping_ || queue_.size() < 64; });
        if (stopping_)
            throw std::runtime_error("writer is stopping");
        queue_.push_back(std::move(state));
    }
    wake_.notify_one();
}
void Persistence::save(const json &state) {
    std::lock_guard<std::mutex> lock(dbMutex_);
    sql("BEGIN IMMEDIATE");
    try {
        Statement update(db_, "UPDATE runs SET revision=?,state=? WHERE id=? AND revision<?");
        update.integer(1, state["revision"].get<int64_t>());
        auto publicState = state;
        publicState.erase("_recording");
        publicState.erase("_eventDelta");
        update.text(2, publicState.dump());
        update.integer(3, state["runId"].get<int>());
        update.integer(4, state["revision"].get<int64_t>());
        update.row();
        if (sqlite3_changes(db_)) {
            for (const auto &i : state["incidents"]) {
                Statement s(db_, "INSERT INTO incidents(run_id,id,record) VALUES(?,?,?) ON "
                                 "CONFLICT(run_id,id) DO UPDATE SET record=excluded.record");
                s.integer(1, state["runId"].get<int>());
                s.integer(2, i["id"].get<int>());
                s.text(3, i.dump());
                s.row();
            }
            for (const auto &e : state["activity"]) {
                Statement s(db_, "INSERT OR IGNORE INTO activity(run_id,id,record) VALUES(?,?,?)");
                s.integer(1, state["runId"].get<int>());
                s.integer(2, e["id"].get<int>());
                s.text(3, e.dump());
                s.row();
            }
        }
        if (state.contains("_eventDelta"))
            for (const auto &e : state["_eventDelta"]) {
                Statement event(db_,
                                "INSERT OR IGNORE INTO activity(run_id,id,record) VALUES(?,?,?)");
                event.integer(1, state["runId"]);
                event.integer(2, e["id"]);
                event.text(3, e.dump());
                event.row();
            }
        if (state.contains("_recording")) {
            const auto &r = state["_recording"];
            int run = state["runId"];
            Statement meta(db_, "INSERT INTO recordings(run_id,meta) VALUES(?,?) ON "
                                "CONFLICT(run_id) DO UPDATE SET meta=excluded.meta WHERE "
                                "json_extract(excluded.meta,'$.revision')>=json_extract(recordings."
                                "meta,'$.revision')");
            meta.integer(1, run);
            meta.text(2, r["meta"].dump());
            meta.row();
            for (const auto &c : r["commands"]) {
                auto text = c.dump();
                Statement command(db_, "INSERT OR IGNORE INTO "
                                       "commands(run_id,seq,tick,body,checksum) VALUES(?,?,?,?,?)");
                command.integer(1, run);
                command.integer(2, c["sequence"]);
                command.integer(3, c["tick"]);
                command.text(4, text);
                command.text(5, digest(text));
                command.row();
            }
            if (!r["checkpoint"].is_null()) {
                const auto &c = r["checkpoint"];
                auto text = c["data"].dump();
                Statement checkpoint(
                    db_, "INSERT OR IGNORE INTO checkpoints(run_id,tick,seq,body,checksum) "
                         "VALUES(?,?,?,?,?)");
                checkpoint.integer(1, run);
                checkpoint.integer(2, c["tick"]);
                checkpoint.integer(3, c["sequence"]);
                checkpoint.text(4, text);
                checkpoint.text(5, digest(text));
                checkpoint.row();
            }
        }
        sql("COMMIT");
    } catch (...) {
        sql("ROLLBACK");
        throw;
    }
}
void Persistence::work() {
    for (;;) {
        json next;
        {
            std::unique_lock<std::mutex> lock(queueMutex_);
            wake_.wait(lock, [this] { return stopping_ || !queue_.empty(); });
            if (queue_.empty() && stopping_)
                break;
            next = std::move(queue_.front());
            queue_.pop_front();
            wake_.notify_all();
        }
        try {
            save(next);
        } catch (const std::exception &) {
            std::lock_guard<std::mutex> lock(queueMutex_);
            error_ = "SQLite snapshot write failed";
            std::cerr << error_ << '\n';
        }
    }
}
std::string Persistence::error() {
    std::lock_guard<std::mutex> lock(queueMutex_);
    return error_;
}
json Persistence::history() {
    std::lock_guard<std::mutex> lock(dbMutex_);
    json rows = json::array();
    Statement s(db_,
                "SELECT id,created,state FROM runs WHERE revision>=0 ORDER BY id DESC LIMIT 50");
    while (s.row()) {
        auto state = json::parse(s.text(2));
        rows.push_back({{"runId", s.integer(0)},
                        {"created", s.text(1)},
                        {"time", state["time"]},
                        {"preset", state.value("preset", std::string("custom"))},
                        {"seed", state["config"]["seed"]},
                        {"nodes", state["city"]["nodes"].size()},
                        {"analytics", state["analytics"]}});
        Statement recording(db_, "SELECT meta FROM recordings WHERE run_id=?");
        recording.integer(1, s.integer(0));
        bool found = recording.row();
        rows.back()["replayAvailable"] =
            found &&
            json::parse(recording.text(0)).value("engine", std::string()) == ENGINE_VERSION;
    }
    return rows;
}
json Persistence::historical(int run) {
    std::lock_guard<std::mutex> lock(dbMutex_);
    Statement s(db_, "SELECT state FROM runs WHERE id=? AND revision>=0");
    s.integer(1, run);
    if (!s.row())
        throw std::out_of_range("historical run not found");
    return json::parse(s.text(0));
}
int Persistence::saveExperiment(const std::string &kind, const json &result) {
    if ((kind != "benchmark" && kind != "coverage") || result.at("kind") != kind)
        throw std::invalid_argument("invalid experiment kind");
    std::lock_guard<std::mutex> lock(dbMutex_);
    Statement s(db_, "INSERT INTO experiments(kind,body) VALUES(?,?)");
    s.text(1, kind);
    s.text(2, result.dump());
    s.row();
    return int(sqlite3_last_insert_rowid(db_));
}
json Persistence::experiments() {
    std::lock_guard<std::mutex> lock(dbMutex_);
    Statement s(db_, "SELECT id,kind,created,body FROM experiments ORDER BY id DESC LIMIT 50");
    json rows = json::array();
    while (s.row()) {
        auto body = json::parse(s.text(3));
        rows.push_back({{"experimentId", s.integer(0)},
                        {"kind", s.text(1)},
                        {"created", s.text(2)},
                        {"configuration", body["configuration"]},
                        {"engine", body["engine"]}});
    }
    return rows;
}
json Persistence::experiment(int id) {
    std::lock_guard<std::mutex> lock(dbMutex_);
    Statement s(db_, "SELECT created,body FROM experiments WHERE id=?");
    s.integer(1, id);
    if (!s.row())
        throw std::out_of_range("experiment not found");
    auto result = json::parse(s.text(1));
    result["experimentId"] = id;
    result["created"] = s.text(0);
    return result;
}
int Persistence::schemaVersion() {
    std::lock_guard<std::mutex> lock(dbMutex_);
    Statement s(db_, "PRAGMA user_version");
    s.row();
    return int(s.integer(0));
}
json Persistence::recording(int run, double target) {
    try {
        std::lock_guard<std::mutex> lock(dbMutex_);
        Statement meta(db_, "SELECT meta FROM recordings WHERE run_id=?");
        meta.integer(1, run);
        if (!meta.row())
            throw ReplayError("replay_legacy");
        auto m = json::parse(meta.text(0));
        auto verified = m;
        verified.erase("checksum");
        if (digest(verified.dump()) != m.at("checksum"))
            throw ReplayError("replay_invalid");
        if (!std::isfinite(target) || target < 0 ||
            target > m["lastTick"].get<double>() / 10 + 1e-7)
            throw ReplayError("replay_range");
        Statement cp(db_,
                     "SELECT tick,seq,body,checksum FROM checkpoints WHERE run_id=? AND tick<=? "
                     "ORDER BY tick DESC,seq DESC LIMIT 1");
        cp.integer(1, run);
        cp.integer(2, std::llround(std::floor(target * 10 + 1e-7)));
        if (!cp.row())
            throw ReplayError("replay_incomplete");
        json checkpoint = {{"tick", cp.integer(0)},
                           {"sequence", cp.integer(1)},
                           {"data", json::parse(cp.text(2))},
                           {"checksum", cp.text(3)}};
        Statement commands(
            db_, "SELECT seq,tick,body,checksum FROM commands WHERE run_id=? ORDER BY seq");
        commands.integer(1, run);
        json rows = json::array();
        while (commands.row())
            rows.push_back({{"sequence", commands.integer(0)},
                            {"tick", commands.integer(1)},
                            {"data", json::parse(commands.text(2))},
                            {"checksum", commands.text(3)}});
        return {{"meta", m}, {"checkpoint", checkpoint}, {"commands", rows}};
    } catch (const json::exception &) {
        throw ReplayError("replay_invalid");
    }
}
json Persistence::events(int run, int before, int limit, const std::string &filter) {
    if (limit < 1 || limit > 200 || before < 0)
        throw std::invalid_argument("invalid event page");
    std::lock_guard<std::mutex> lock(dbMutex_);
    Statement s(db_, "SELECT id,record FROM activity WHERE run_id=? AND (?=0 OR id<?) AND (?='' OR "
                     "json_extract(record,'$.kind')=?) ORDER BY id DESC LIMIT ?");
    s.integer(1, run);
    s.integer(2, before);
    s.integer(3, before);
    s.text(4, filter);
    s.text(5, filter);
    s.integer(6, limit);
    json items = json::array();
    int cursor = 0;
    while (s.row()) {
        cursor = int(s.integer(0));
        items.push_back(json::parse(s.text(1)));
    }
    return {{"items", items}, {"nextCursor", items.size() == size_t(limit) ? cursor : 0}};
}
} // namespace nexus
