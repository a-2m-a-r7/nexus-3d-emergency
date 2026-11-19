#pragma once
#include <algorithm>
#include <cmath>
#include <cstdint>
#include <functional>
#include <limits>
#include <optional>
#include <stdexcept>
#include <utility>
#include <vector>

namespace nexus {
template <class T, class Less = std::less<T>> class MinHeap {
    std::vector<T> a;
    Less less;
    void down(size_t i) {
        for (;;) {
            size_t m = i, l = 2 * i + 1, r = l + 1;
            if (l < a.size() && less(a[l], a[m]))
                m = l;
            if (r < a.size() && less(a[r], a[m]))
                m = r;
            if (m == i)
                break;
            std::swap(a[i], a[m]);
            i = m;
        }
    }

  public:
    bool empty() const {
        return a.empty();
    }
    size_t size() const {
        return a.size();
    }
    const T &peek() const {
        if (empty())
            throw std::out_of_range("empty heap");
        return a[0];
    }
    void insert(T value) {
        a.push_back(std::move(value));
        size_t i = a.size() - 1;
        while (i && less(a[i], a[(i - 1) / 2])) {
            std::swap(a[i], a[(i - 1) / 2]);
            i = (i - 1) / 2;
        }
    }
    T extract() {
        T result = peek();
        a[0] = std::move(a.back());
        a.pop_back();
        if (!empty())
            down(0);
        return result;
    }
    void rebuild(std::vector<T> values) {
        a = std::move(values);
        for (size_t i = a.size() / 2; i > 0; --i)
            down(i - 1);
    }
};

// Separate chaining: each bucket owns an independent chain of key/value pairs.
template <class K, class V, class Hash = std::hash<K>> class HashTable {
    std::vector<std::vector<std::pair<K, V>>> buckets;
    size_t count = 0;
    Hash hash;
    void resize() {
        auto old = std::move(buckets);
        buckets.resize(old.size() * 2);
        for (auto &chain : old)
            for (auto &pair : chain)
                buckets[hash(pair.first) % buckets.size()].push_back(std::move(pair));
    }

  public:
    explicit HashTable(size_t capacity = 16) : buckets(std::max(size_t(1), capacity)) {}
    size_t size() const {
        return count;
    }
    size_t capacity() const {
        return buckets.size();
    }
    V *find(const K &key) {
        for (auto &p : buckets[hash(key) % buckets.size()])
            if (p.first == key)
                return &p.second;
        return nullptr;
    }
    const V *find(const K &key) const {
        for (const auto &p : buckets[hash(key) % buckets.size()])
            if (p.first == key)
                return &p.second;
        return nullptr;
    }
    void insert(const K &key, V value) {
        if (auto *p = find(key)) {
            *p = std::move(value);
            return;
        }
        if ((count + 1) * 4 > buckets.size() * 3)
            resize();
        buckets[hash(key) % buckets.size()].emplace_back(key, std::move(value));
        ++count;
    }
    bool update(const K &key, V value) {
        auto *p = find(key);
        if (!p)
            return false;
        *p = std::move(value);
        return true;
    }
    bool remove(const K &key) {
        auto &chain = buckets[hash(key) % buckets.size()];
        for (auto it = chain.begin(); it != chain.end(); ++it)
            if (it->first == key) {
                chain.erase(it);
                --count;
                return true;
            }
        return false;
    }
    template <class F> void each(F f) const {
        for (const auto &chain : buckets)
            for (const auto &p : chain)
                f(p.second);
    }
};

struct Node {
    int id;
    double x, z;
    int district = 0;
};
struct Road {
    int id, from, to;
    double cost, length;
    bool closed = false;
    double baseCost = 0, factor = 1;
    double dynamicFactor = 1;
    bool manualClosed = false, trafficClosed = false;
};
class Graph {
    std::vector<Node> vertices;
    std::vector<Road> edges;
    std::vector<std::vector<int>> adjacency;

  public:
    int addNode(double x, double z, int district = 0) {
        int id = int(vertices.size());
        vertices.push_back({id, x, z, district});
        adjacency.emplace_back();
        return id;
    }
    bool valid(int id) const {
        return id >= 0 && size_t(id) < vertices.size();
    }
    int addRoad(int from, int to, double cost) {
        if (!valid(from) || !valid(to) || from == to || !std::isfinite(cost) || cost < 0)
            throw std::invalid_argument("invalid road");
        int id = int(edges.size());
        auto a = vertices[from], b = vertices[to];
        edges.push_back({id, from, to, cost, std::hypot(a.x - b.x, a.z - b.z), false, cost, 1});
        adjacency[from].push_back(id);
        adjacency[to].push_back(id);
        return id;
    }
    const std::vector<Node> &nodes() const {
        return vertices;
    }
    const std::vector<Road> &roads() const {
        return edges;
    }
    const std::vector<int> &neighbors(int id) const {
        if (!valid(id))
            throw std::invalid_argument("invalid node");
        return adjacency[id];
    }
    const Road &road(int id) const {
        if (id < 0 || size_t(id) >= edges.size())
            throw std::invalid_argument("invalid road");
        return edges[id];
    }
    void close(int id, bool closed) {
        road(id);
        edges[id].manualClosed = closed;
        edges[id].closed = closed || edges[id].trafficClosed;
    }
    void cost(int id, double value) {
        road(id);
        if (!std::isfinite(value) || value < 0 ||
            !std::isfinite(value * edges[id].factor * edges[id].dynamicFactor))
            throw std::invalid_argument("cost must be nonnegative");
        edges[id].baseCost = value;
        edges[id].cost = value * edges[id].factor * edges[id].dynamicFactor;
    }
    void traffic(int id, double factor) {
        road(id);
        if (!std::isfinite(factor) || factor < 1 || factor > 8 ||
            !std::isfinite(edges[id].baseCost * factor * edges[id].dynamicFactor))
            throw std::invalid_argument("factor out of range");
        edges[id].factor = factor;
        edges[id].cost = edges[id].baseCost * factor * edges[id].dynamicFactor;
    }
    void dynamic(int id, double factor, bool closed) {
        road(id);
        if (!std::isfinite(factor) || factor < 1 || factor > 8 ||
            !std::isfinite(edges[id].baseCost * edges[id].factor * factor))
            throw std::invalid_argument("invalid dynamic factor");
        edges[id].dynamicFactor = factor;
        edges[id].trafficClosed = closed;
        edges[id].closed = closed || edges[id].manualClosed;
        edges[id].cost = edges[id].baseCost * edges[id].factor * factor;
    }
    int edge(int from, int to) const {
        for (int id : neighbors(from)) {
            auto r = edges[id];
            if ((r.from == from && r.to == to) || (r.from == to && r.to == from))
                return id;
        }
        throw std::invalid_argument("nodes not connected");
    }
};
struct Route {
    bool reachable = false;
    std::vector<int> nodes;
    double cost = 0;
    std::vector<int> roads;
};
inline Route dijkstra(const Graph &g, int from, int to) {
    if (!g.valid(from) || !g.valid(to))
        throw std::invalid_argument("invalid route endpoint");
    const auto n = g.nodes().size();
    std::vector<double> dist(n, std::numeric_limits<double>::infinity());
    std::vector<int> previous(n, -1), previousRoad(n, -1);
    MinHeap<std::pair<double, int>> queue;
    dist[from] = 0;
    queue.insert({0, from});
    while (!queue.empty()) {
        auto [d, u] = queue.extract();
        if (d != dist[u])
            continue;
        if (u == to)
            break;
        for (int id : g.neighbors(u)) {
            const auto &r = g.road(id);
            if (r.closed)
                continue;
            int v = r.from == u ? r.to : r.from;
            if (d + r.cost < dist[v]) {
                dist[v] = d + r.cost;
                previous[v] = u;
                previousRoad[v] = id;
                queue.insert({dist[v], v});
            }
        }
    }
    if (!std::isfinite(dist[to]))
        return {};
    Route r{true, {}, dist[to]};
    for (int v = to; v != -1; v = previous[v]) {
        r.nodes.push_back(v);
        if (previousRoad[v] >= 0)
            r.roads.push_back(previousRoad[v]);
    }
    std::reverse(r.nodes.begin(), r.nodes.end());
    std::reverse(r.roads.begin(), r.roads.end());
    return r;
}
// Yen's bounded loopless alternatives. Every spur uses our own Dijkstra/heap.
// The first path remains the authoritative shortest path; no frontend routing.
inline std::vector<Route> kShortestRoutes(const Graph &g, int from, int to, size_t limit = 4) {
    if (!limit || limit > 4)
        throw std::invalid_argument("route option limit must be 1 to 4");
    auto first = dijkstra(g, from, to);
    if (!first.reachable)
        return {};
    std::vector<Route> accepted{first}, candidates;
    while (accepted.size() < limit) {
        const auto previous = accepted.back();
        for (size_t spur = 0; spur + 1 < previous.nodes.size(); ++spur) {
            auto trial = g;
            for (const auto &path : accepted)
                if (path.nodes.size() > spur + 1 &&
                    std::equal(previous.nodes.begin(), previous.nodes.begin() + spur + 1,
                               path.nodes.begin()) &&
                    std::equal(previous.roads.begin(), previous.roads.begin() + spur,
                               path.roads.begin()))
                    trial.close(path.roads[spur], true);
            for (size_t root = 0; root < spur; ++root)
                for (int road : g.neighbors(previous.nodes[root]))
                    trial.close(road, true);
            auto tail = dijkstra(trial, previous.nodes[spur], to);
            if (!tail.reachable)
                continue;
            Route candidate{true};
            candidate.nodes.assign(previous.nodes.begin(), previous.nodes.begin() + spur);
            candidate.nodes.insert(candidate.nodes.end(), tail.nodes.begin(), tail.nodes.end());
            candidate.roads.assign(previous.roads.begin(), previous.roads.begin() + spur);
            candidate.roads.insert(candidate.roads.end(), tail.roads.begin(), tail.roads.end());
            for (int road : candidate.roads)
                candidate.cost += g.road(road).cost;
            auto same = [&](const Route &path) { return path.roads == candidate.roads; };
            if (std::none_of(accepted.begin(), accepted.end(), same) &&
                std::none_of(candidates.begin(), candidates.end(), same))
                candidates.push_back(std::move(candidate));
        }
        if (candidates.empty())
            break;
        auto best = std::min_element(
            candidates.begin(), candidates.end(), [](const auto &a, const auto &b) {
                return a.cost != b.cost ? a.cost < b.cost : a.roads < b.roads;
            });
        accepted.push_back(*best);
        candidates.erase(best);
    }
    return accepted;
}
} // namespace nexus
