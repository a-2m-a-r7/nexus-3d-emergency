// Vercel container adapter. All simulation decisions remain in the native C++ server.
import { createServer, request } from "node:http";
import { spawn } from "node:child_process";
import { randomBytes, randomUUID } from "node:crypto";
import { stat, rm, readFile } from "node:fs/promises";
import { WebSocketServer } from "ws";
import { createReadStream, mkdirSync } from "node:fs";
import { resolve, extname, sep } from "node:path";
import { tmpdir } from "node:os";
const appRoot = resolve(import.meta.dirname, ".."),
  root = resolve(appRoot, "frontend/dist");
const executable =
  process.env.NEXUS_BINARY || resolve(appRoot, "runtime/nexus_server");
const port = Number(process.env.PORT || 80),
  limit = Number(process.env.NEXUS_MAX_SESSIONS || 8);
const sessionRoot = resolve(tmpdir(), "nexus-" + randomUUID()),
  sessions = new Map(),
  ports = new Set();
const mime = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".woff2": "font/woff2",
  ".ico": "image/x-icon",
};
let closing = false;
const sessionId = (req) =>
  (req.headers.cookie || "").match(
    /(?:^|;\s*)nexus_session=([a-f0-9]{48})(?:;|$)/,
  )?.[1];
function setSessionCookie(req, res, id) {
  res.setHeader(
    "Set-Cookie",
    `nexus_session=${id}; HttpOnly; SameSite=Lax; Path=/; Max-Age=1800${req.headers["x-forwarded-proto"] === "https" ? "; Secure" : ""}`,
  );
}
const ai =
  process.env.NEXUS_DISABLE_AI_SERVICE === "1"
    ? null
    : spawn(process.execPath, ["ai/server.mjs"], {
        cwd: appRoot,
        windowsHide: true,
        stdio: ["ignore", "ignore", "pipe"],
      });
ai?.on("error", () => console.error("Optional analysis service unavailable"));
ai?.stderr.on("data", () =>
  console.error("Optional analysis service reported an error"),
);
function fail(res, status, code) {
  if (res.headersSent) {
    res.destroy();
    return;
  }
  res.writeHead(status, {
    "Content-Type": "application/json",
    "Cache-Control": "no-store",
  });
  res.end(JSON.stringify({ error: { code, message: code } }));
}
async function stopSession(session) {
  session.child.kill("SIGTERM");
  await Promise.race([
    new Promise((r) => session.child.once("exit", r)),
    new Promise((r) => setTimeout(r, 3000)),
  ]);
  if (session.child.exitCode === null) session.child.kill("SIGKILL");
  ports.delete(session.port);
  await rm(session.directory, { recursive: true, force: true });
}
async function getSession(req, res) {
  let id = sessionId(req),
    session = id && sessions.get(id);
  if (session) {
    session.used = Date.now();
    res.setHeader(
      "Set-Cookie",
      `nexus_session=${id}; HttpOnly; SameSite=Lax; Path=/; Max-Age=1800${req.headers["x-forwarded-proto"] === "https" ? "; Secure" : ""}`,
    );
    await session.ready;
    return session;
  }
  if (sessions.size >= limit)
    throw Object.assign(Error("capacity"), {
      status: 429,
      code: "cloud_capacity",
    });
  id ||= randomBytes(24).toString("hex");
  let childPort = 12000;
  while (ports.has(childPort)) childPort++;
  ports.add(childPort);
  const directory = resolve(sessionRoot, randomUUID());
  // Reserve synchronously before yielding, so simultaneous first API requests
  // carrying the HTML cookie share one process and respect the capacity limit.
  mkdirSync(directory, { recursive: true });
  const child = spawn(
    executable,
    [String(childPort), resolve(directory, "nexus.db")],
    { cwd: appRoot, windowsHide: true, stdio: ["ignore", "ignore", "pipe"] },
  );
  session = {
    port: childPort,
    child,
    directory,
    used: Date.now(),
    epoch: randomUUID(),
    ready: null,
  };
  sessions.set(id, session);
  session.ready = new Promise((resolveReady, reject) => {
    let done = false;
    const until = Date.now() + 15000;
    const abort = () => {
      if (!done) {
        done = true;
        reject(
          Object.assign(Error("engine failed"), {
            status: 503,
            code: "cloud_engine_unavailable",
          }),
        );
      }
    };
    child.once("error", abort);
    child.once("exit", () => {
      if (sessions.get(id) === session) sessions.delete(id);
      abort();
    });
    child.stderr.on("data", () =>
      console.error("C++ engine reported a diagnostic"),
    );
    const check = async () => {
      if (done) return;
      try {
        const r = await fetch(`http://127.0.0.1:${childPort}/api/health`, {
          signal: AbortSignal.timeout(500),
        });
        if (r.ok) {
          done = true;
          resolveReady();
          return;
        }
      } catch {}
      if (Date.now() > until) {
        abort();
        child.kill();
        return;
      }
      setTimeout(check, 100);
    };
    void check();
  });
  res.setHeader(
    "Set-Cookie",
    `nexus_session=${id}; HttpOnly; SameSite=Lax; Path=/; Max-Age=1800${req.headers["x-forwarded-proto"] === "https" ? "; Secure" : ""}`,
  );
  await session.ready;
  return session;
}
const server = createServer(async (req, res) => {
  if (closing) {
    fail(res, 503, "cloud_engine_unavailable");
    return;
  }
  if (req.url === "/api/cloud/session" && req.method === "DELETE") {
    const id = sessionId(req),
      session = sessions.get(id);
    if (session) {
      sessions.delete(id);
      await stopSession(session);
    }
    res.writeHead(204, {
      "Cache-Control": "no-store",
      "Set-Cookie": "nexus_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0",
    });
    res.end();
    return;
  }
  if (req.url === "/api" || req.url?.startsWith("/api/")) {
    try {
      const session = await getSession(req, res);
      const upstream = request(
        {
          host: "127.0.0.1",
          port: session.port,
          path: req.url,
          method: req.method,
          headers: { ...req.headers, host: `127.0.0.1:${session.port}` },
          timeout: 120000,
        },
        (reply) => {
          const chunks = [];
          reply.on("data", (chunk) => chunks.push(chunk));
          reply.on("end", () => {
            let body = Buffer.concat(chunks);
            const headers = {
              ...reply.headers,
              "cache-control": "no-store",
              "x-nexus-engine": "cpp17-container",
            };
            if (String(headers["content-type"]).includes("application/json")) {
              try {
                const value = JSON.parse(body);
                if (
                  value.city &&
                  value.vehicles &&
                  Number.isInteger(value.runId)
                ) {
                  value.cloud = { ephemeral: true, session: session.epoch };
                  body = Buffer.from(JSON.stringify(value));
                }
              } catch {}
            }
            delete headers["transfer-encoding"];
            headers["content-length"] = body.length;
            res.writeHead(reply.statusCode, headers);
            res.end(body);
          });
          reply.on("error", () => fail(res, 502, "cloud_engine_unavailable"));
        },
      );
      upstream.on("timeout", () => upstream.destroy());
      upstream.on("error", () => fail(res, 503, "cloud_engine_unavailable"));
      req.on("aborted", () => upstream.destroy());
      req.pipe(upstream);
    } catch (error) {
      fail(res, error.status || 503, error.code || "cloud_engine_unavailable");
    }
    return;
  }
  if (!["GET", "HEAD"].includes(req.method)) {
    fail(res, 405, "method_not_allowed");
    return;
  }
  try {
    const pathname = decodeURIComponent(
      new URL(req.url, "http://localhost").pathname,
    );
    let file = resolve(root, "." + pathname);
    if (file !== root && !file.startsWith(root + sep)) {
      fail(res, 403, "forbidden");
      return;
    }
    try {
      if ((await stat(file)).isDirectory()) file = resolve(file, "index.html");
      await stat(file);
    } catch {
      if (extname(pathname)) {
        fail(res, 404, "not_found");
        return;
      }
      file = resolve(root, "index.html");
    }
    const info = await stat(file);
    const html =
      extname(file) === ".html"
        ? (await readFile(file, "utf8")).replace(
            "<head>",
            '<head><meta name="nexus-cloud" content="websocket">',
          )
        : null;
    if (extname(file) === ".html")
      setSessionCookie(
        req,
        res,
        sessionId(req) || randomBytes(24).toString("hex"),
      );
    res.writeHead(200, {
      "Content-Type": mime[extname(file)] || "application/octet-stream",
      "Content-Length": html === null ? info.size : Buffer.byteLength(html),
      "Cache-Control":
        extname(file) === ".html" ? "no-store" : "public, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    });
    if (req.method === "HEAD") res.end();
    else if (html !== null) res.end(html);
    else
      createReadStream(file)
        .on("error", () => res.destroy())
        .pipe(res);
  } catch {
    fail(res, 400, "invalid_request");
  }
});
// A WebSocket stays on one Vercel container for its lifetime. All commands and
// polling on that connection reach the same native engine, even while HTTP
// requests from other visitors scale out to additional containers.
const sockets = new WebSocketServer({ noServer: true, maxPayload: 256 * 1024 });
server.on("upgrade", async (req, connection, head) => {
  try {
    if (
      closing ||
      req.url !== "/cloud/transport" ||
      (req.headers.origin &&
        new URL(req.headers.origin).host !== req.headers.host)
    ) {
      connection.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n");
      return;
    }
    const session = await getSession(req, { setHeader() {} });
    session.connections = (session.connections || 0) + 1;
    const id =
      sessionId(req) ||
      [...sessions].find(([, value]) => value === session)?.[0];
    sockets.handleUpgrade(req, connection, head, (socket) => {
      let active = 0;
      socket.on("error", () => {});
      socket.on("message", async (raw) => {
        let message;
        try {
          message = JSON.parse(raw.toString());
          if (
            !Number.isSafeInteger(message.id) ||
            typeof message.path !== "string" ||
            !/^\/[a-zA-Z0-9/?=&_.,%:-]+$/.test(message.path) ||
            !["GET", "POST", "PUT", "DELETE"].includes(message.method) ||
            active >= 16
          ) {
            socket.close(1008, "Invalid request");
            return;
          }
          active++;
          session.used = Date.now();
          const response = await fetch(
            `http://127.0.0.1:${port}/api${message.path}`,
            {
              method: message.method,
              headers: {
                "Content-Type": "application/json",
                cookie: `nexus_session=${id}`,
              },
              body:
                message.body === undefined
                  ? undefined
                  : JSON.stringify(message.body),
              signal: AbortSignal.timeout(125000),
            },
          );
          const body = response.status === 204 ? null : await response.json();
          if (socket.readyState === 1)
            socket.send(
              JSON.stringify({ id: message.id, status: response.status, body }),
            );
        } catch {
          if (socket.readyState === 1)
            socket.send(
              JSON.stringify({
                id: message?.id,
                status: 503,
                body: { error: { code: "cloud_engine_unavailable" } },
              }),
            );
        } finally {
          active = Math.max(0, active - 1);
        }
      });
      socket.once("close", () => {
        session.connections--;
        if (session.connections === 0 && sessions.get(id) === session) {
          sessions.delete(id);
          void stopSession(session);
        }
      });
    });
  } catch (error) {
    connection.end(
      `HTTP/1.1 ${error.status || 503} Unavailable\r\nConnection: close\r\n\r\n`,
    );
  }
});
const reaper = setInterval(() => {
  for (const [id, session] of sessions)
    if (Date.now() - session.used > 30 * 60 * 1000) {
      sessions.delete(id);
      void stopSession(session);
    }
}, 60000);
reaper.unref();
server.listen(port, "0.0.0.0", () =>
  console.log(`NEXUS C++ cloud adapter listening on ${port}`),
);
async function stop() {
  if (closing) return;
  closing = true;
  clearInterval(reaper);
  for (const socket of sockets.clients) socket.terminate();
  server.close();
  await Promise.allSettled([...sessions.values()].map(stopSession));
  ai?.kill("SIGTERM");
  process.exit(0);
}
for (const signal of ["SIGTERM", "SIGINT"])
  process.on(signal, () => void stop());
