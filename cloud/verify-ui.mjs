import { createRequire } from "node:module";
import { resolve } from "node:path";
import { mkdir, writeFile } from "node:fs/promises";
import assert from "node:assert/strict";
const root = resolve(import.meta.dirname, ".."),
  require = createRequire(resolve(root, "frontend/package.json"));
const { chromium } = require("playwright-core"),
  url = process.env.NEXUS_CLOUD_TEST_URL || "http://127.0.0.1:15176";
const browser = await chromium.launch({
  executablePath:
    process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ||
    "C:/Users/AMMAR/AppData/Local/ms-playwright/chromium-1248/chrome-win64/chrome.exe",
  headless: true,
  args: ["--enable-unsafe-swiftshader"],
});
const a = await browser.newContext({ viewport: { width: 1440, height: 1000 } }),
  b = await browser.newContext({ viewport: { width: 1440, height: 1000 } }),
  page = await a.newPage(),
  other = await b.newPage(),
  errors = [];
page.on("pageerror", (e) => errors.push(e.message));
other.on("pageerror", (e) => errors.push(e.message));
const api = (p, path, method = "GET", body) =>
  p.evaluate(
    async ({ path, method, body }) => {
      const socket = window.__nexusTestSocket;
      if (!socket || socket.readyState !== WebSocket.OPEN)
        throw Error("UI transport is not connected");
      const id = (window.__nexusTestSequence =
        (window.__nexusTestSequence || 1000000000) + 1);
      return new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          socket.removeEventListener("message", receive);
          reject(Error("UI request deadline"));
        }, 125000);
        function receive(event) {
          const reply = JSON.parse(event.data);
          if (reply.id !== id) return;
          clearTimeout(timer);
          socket.removeEventListener("message", receive);
          if (reply.status >= 400) reject(Error(JSON.stringify(reply.body)));
          else resolve(reply.body);
        }
        socket.addEventListener("message", receive);
        socket.send(JSON.stringify({ id, path, method, body }));
      });
    },
    { path, method, body },
  );
const wait = async (fn) => {
  for (let i = 0; i < 100; i++) {
    const r = await fn();
    if (r) return r;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw Error("Published UI deadline");
};
const nav = (name) =>
  page.locator("nav").getByRole("button", { name, exact: true }).click();
try {
  for (const context of [a, b])
    await context.addInitScript(() => {
      const NativeSocket = window.WebSocket;
      window.WebSocket = class extends NativeSocket {
        constructor(...args) {
          super(...args);
          if (String(args[0]).endsWith("/cloud/transport"))
            window.__nexusTestSocket = this;
        }
      };
    });
  await page.goto(url);
  await page.locator(".city-root").waitFor({ timeout: 60000 });
  await other.goto(url);
  await other.locator(".city-root").waitFor({ timeout: 60000 });
  console.log("UI: both visitor cities loaded");
  assert.equal(
    await page.locator(".city-root").getAttribute("data-node-count"),
    "100",
  );
  assert.ok(
    (await page.locator("main").innerText()).includes(
      "Cloud storage is temporary",
    ),
  );
  const beforeB = await api(other, "/simulation/state");
  await api(page, "/simulation/config", "PUT", {
    automatic: false,
    routePreviewSeconds: 0,
  });
  await api(page, "/incidents", "POST", {
    node: 1,
    type: "medical",
    severity: 1,
    service: 1,
  });
  await page
    .getByRole("button", { name: "Start simulation", exact: true })
    .click();
  await wait(async () => {
    const s = await api(page, "/simulation/state");
    return s.vehicles.some((v) => v.progress > 0) && s;
  });
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  const paused = await api(page, "/simulation/state");
  console.log("UI: native movement confirmed");
  assert.deepEqual(await api(other, "/simulation/state"), beforeB);
  const route = await api(page, "/routes/calculate", "POST", {
    from: 0,
    to: 98,
  });
  assert.ok(route.alternatives.length >= 2);
  await nav("Benchmark Lab");
  await page.getByLabel("Duration (sim s, 10–600)", { exact: true }).fill("20");
  await page
    .getByLabel("Seeds (1–10, comma separated)", { exact: true })
    .fill("42");
  await page
    .getByRole("button", { name: "Run experiment", exact: true })
    .click();
  await page.getByTestId("benchmark-results").waitFor();
  console.log("UI: benchmark finished");
  assert.equal(
    await page.getByTestId("benchmark-results").locator("tbody tr").count(),
    2,
  );
  await nav("Station coverage");
  await page.getByLabel("Incident samples", { exact: true }).fill("10");
  await page
    .getByRole("button", { name: "Run experiment", exact: true })
    .click();
  await page.getByTestId("coverage-results").waitFor();
  console.log("UI: coverage finished");
  assert.equal(
    await page.getByTestId("coverage-results").locator("tbody tr").count(),
    3,
  );
  assert.equal((await api(page, "/simulation/state")).time, paused.time);
  const saved = await api(page, "/simulation/state");
  await api(page, "/simulation/reset", "POST", {});
  await nav("Historical replay");
  await page
    .getByLabel("Historical run", { exact: true })
    .selectOption(String(saved.runId));
  await page.getByTestId("replay-scene").waitFor();
  console.log("UI: replay loaded");
  await page.getByLabel("Replay time", { exact: true }).press("End");
  await nav("AI assistant");
  await page
    .getByLabel("Local summary only (no provider request)", { exact: true })
    .check();
  await page
    .getByRole("textbox", { name: "Ask about this simulation…", exact: true })
    .fill("Summarize recorded facts");
  await page
    .getByRole("button", { name: "Send question", exact: true })
    .click();
  await page.locator(".message.assistant").waitFor();
  console.log("UI: offline summary displayed");
  assert.ok(
    (await page.locator(".message.assistant").innerText()).includes(
      "OpenAI was not used",
    ),
  );
  await nav("Live simulation");
  await page.evaluate(() => {
    window.__nexusOldSocket = window.__nexusTestSocket;
    window.__nexusTestSocket.close();
  });
  await wait(async () => {
    try {
      if (
        !(await page.evaluate(
          () => window.__nexusTestSocket !== window.__nexusOldSocket,
        ))
      )
        return false;
      const fresh = await api(page, "/simulation/state");
      return fresh.cloud.ephemeral && fresh.vehicles.length === 6;
    } catch {
      return false;
    }
  });
  await mkdir(resolve(root, "docs"), { recursive: true });
  await page.setViewportSize({ width: 1440, height: 1600 });
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.locator(".city-root canvas").waitFor();
  await page.waitForTimeout(1200);
  await page.screenshot({
    path: resolve(root, "docs/cloud-live.png"),
    fullPage: false,
  });
  await page.getByRole("button", { name: "العربية", exact: true }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(800);
  await page.evaluate(() => window.scrollTo(0, 0));
  assert.equal(await page.locator("html").getAttribute("dir"), "rtl");
  assert.equal(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await page.screenshot({
    path: resolve(root, "docs/cloud-mobile.png"),
    fullPage: true,
  });
  assert.equal(errors.length, 0, errors.join(";"));
  const result = {
    url,
    passed: true,
    cppMovement: true,
    visitorsIsolated: true,
    benchmarks: true,
    coverage: true,
    replay: true,
    offlineAnalysis: true,
    arabicMobile: true,
    browserErrors: 0,
    pinnedWebSocket: true,
    reconnectRecovery: true,
  };
  await writeFile(
    resolve(root, "docs/cloud-verification.json"),
    JSON.stringify(result, null, 2) + "\n",
  );
  console.log(JSON.stringify(result));
} finally {
  await browser.close();
}
