// Regenerate the README mobile screenshots.
//
// Requires the SPA dev server on http://localhost:8000:
//   cd spa && npm run dev
// Then, from the repository root:
//   npm run screenshots
//
// Pass screenshot names to regenerate only those:
//   npm run screenshots -- giesing wuppertal-hbf

import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO_ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUTPUT_DIR = join(REPO_ROOT, "docs", "img");
const APP_URL = (process.env.APP_URL ?? "http://localhost:8000").replace(/\/$/, "");
const VIEWPORT = { width: 430, height: 844 };
const OUTPUT_SCALE = 0.5;

const SCREENSHOTS = [
  {
    name: "giesing",
    file: "giesing-mobile.png",
    config: "config.example.toml",
    ready: (state) => state.headers.length >= 2,
  },
  {
    name: "wuppertal-hbf",
    file: "wuppertal-hbf-mobile.png",
    config: "configs/wuppertal-hauptbahnhof.toml",
    daytimeSchedule: true,
    ready: (state) => state.headers.some((header) => header.includes("Vohwinkel")) && state.headers.some((header) => header.includes("Bus stand 5")),
  },
  {
    name: "berliner-strasse",
    file: "berliner-strasse-mobile.png",
    config: "configs/berlin-berliner-strasse.toml",
    ready: (state) => state.headers.some((header) => header.includes("Platform 1")) && state.headers.some((header) => header.includes("Platform 2")),
  },
];

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

function findChrome() {
  if (process.env.CHROME_BIN) {
    return process.env.CHROME_BIN;
  }
  const candidates = [
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Chromium.app/Contents/MacOS/Chromium",
    "/usr/bin/google-chrome",
    "/usr/bin/google-chrome-stable",
    "/usr/bin/chromium",
    "/usr/bin/chromium-browser",
  ];
  const chrome = candidates.find((candidate) => existsSync(candidate));
  if (!chrome) {
    throw new Error("Chrome not found; set CHROME_BIN to a Chrome or Chromium executable");
  }
  return chrome;
}

async function launchChrome() {
  const port = await getFreePort();
  const userDataDir = mkdtempSync(join(tmpdir(), "mvg-screenshots-"));
  const chrome = spawn(
    findChrome(),
    ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--no-first-run", "--no-default-browser-check", `--remote-debugging-port=${port}`, `--user-data-dir=${userDataDir}`, "about:blank"],
    { stdio: "ignore" },
  );

  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      const response = await fetch(`http://127.0.0.1:${port}/json/version`);
      if (response.ok) {
        return { port, chrome, userDataDir };
      }
    } catch {
      // Chrome is still starting.
    }
    await sleep(100);
  }

  chrome.kill();
  rmSync(userDataDir, { recursive: true, force: true });
  throw new Error("Chrome DevTools endpoint did not start");
}

async function openPage(port) {
  const response = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, {
    method: "PUT",
  });
  if (!response.ok) {
    throw new Error(`Could not create a browser page: ${response.status}`);
  }
  const target = await response.json();
  const socket = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener("open", resolve, { once: true });
    socket.addEventListener("error", reject, { once: true });
  });

  let nextId = 1;
  const pending = new Map();
  const listeners = new Map();

  socket.addEventListener("message", (event) => {
    const message = JSON.parse(event.data);
    if (message.id && pending.has(message.id)) {
      const { resolve, reject } = pending.get(message.id);
      pending.delete(message.id);
      if (message.error) {
        reject(new Error(JSON.stringify(message.error)));
      } else {
        resolve(message.result);
      }
      return;
    }
    for (const listener of listeners.get(message.method) ?? []) {
      listener(message.params);
    }
  });

  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = nextId;
      nextId += 1;
      pending.set(id, { resolve, reject });
      socket.send(JSON.stringify({ id, method, params }));
    });

  const on = (method, listener) => {
    const current = listeners.get(method) ?? [];
    current.push(listener);
    listeners.set(method, current);
  };

  return { send, on, close: () => socket.close(), targetId: target.id };
}

function nextDaytimeSchedule(now = new Date()) {
  const target = new Date(now);
  target.setHours(12, 0, 0, 0);
  if (target <= now) {
    target.setDate(target.getDate() + 1);
  }
  const pad = (value) => String(value).padStart(2, "0");
  return {
    timestamp: target.getTime(),
    date: `${target.getFullYear()}${pad(target.getMonth() + 1)}${pad(target.getDate())}`,
    time: "1200",
  };
}

function fakeDateScript(schedule) {
  return `(() => {
    const fixed = ${schedule.timestamp};
    const RealDate = Date;
    class FakeDate extends RealDate {
      constructor(...args) {
        if (args.length === 0) {
          super(fixed);
        } else {
          super(...args);
        }
      }
      static now() {
        return fixed;
      }
    }
    window.Date = FakeDate;
  })();`;
}

async function waitForBoard(page, screenshot) {
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    const result = await page.send("Runtime.evaluate", {
      expression: `JSON.stringify({
        rows: document.querySelectorAll('.departure-row').length,
        headers: [...document.querySelectorAll('.direction-header')].map((header) =>
          header.textContent.replace(/\\s+/g, ' ').trim()
        ),
        status: [...document.querySelectorAll('.status-message')].map((message) =>
          message.textContent.trim()
        )
      })`,
      returnByValue: true,
    });
    const state = JSON.parse(result.result.value);
    if (state.rows > 0 && state.status.length === 0 && screenshot.ready(state)) {
      return state;
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${screenshot.file}`);
}

async function captureScreenshot(port, screenshot, schedule) {
  const page = await openPage(port);
  try {
    await page.send("Page.enable");
    await page.send("Runtime.enable");
    await page.send("Emulation.setDeviceMetricsOverride", {
      ...VIEWPORT,
      deviceScaleFactor: 1,
      mobile: false,
    });
    await page.send("Emulation.setEmulatedMedia", {
      features: [{ name: "prefers-color-scheme", value: "dark" }],
    });

    if (schedule) {
      await page.send("Fetch.enable", {
        patterns: [{ urlPattern: "*XML_DM_REQUEST*" }],
      });
      page.on("Fetch.requestPaused", (event) => {
        const url = new URL(event.request.url);
        url.searchParams.set("itdDate", schedule.date);
        url.searchParams.set("itdTime", schedule.time);
        void page
          .send("Fetch.continueRequest", {
            requestId: event.requestId,
            url: url.toString(),
          })
          .catch(() => {});
      });
      await page.send("Page.addScriptToEvaluateOnNewDocument", {
        source: fakeDateScript(schedule),
      });
    }

    const configUrl = `${APP_URL}/${screenshot.config}`;
    const url = `${APP_URL}/?config=${configUrl}`;
    await page.send("Page.navigate", { url });
    await waitForBoard(page, screenshot);
    await sleep(1500);

    const shot = await page.send("Page.captureScreenshot", {
      format: "png",
      fromSurface: true,
      clip: {
        x: 0,
        y: 0,
        width: VIEWPORT.width,
        height: VIEWPORT.height,
        scale: OUTPUT_SCALE,
      },
    });
    const outputPath = join(OUTPUT_DIR, screenshot.file);
    writeFileSync(outputPath, Buffer.from(shot.data, "base64"));
    console.log(`wrote docs/img/${screenshot.file}`);
  } finally {
    page.close();
    await fetch(`http://127.0.0.1:${port}/json/close/${page.targetId}`).catch(() => {});
  }
}

async function checkDevServer() {
  try {
    const response = await fetch(`${APP_URL}/`, {
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) {
      throw new Error(String(response.status));
    }
  } catch {
    throw new Error(`App dev server not reachable at ${APP_URL}; start it with "cd spa && npm run dev"`);
  }
}

async function main() {
  const requested = new Set(process.argv.slice(2));
  const screenshots = requested.size === 0 ? SCREENSHOTS : SCREENSHOTS.filter((screenshot) => requested.has(screenshot.name));
  if (screenshots.length === 0) {
    throw new Error(`Unknown screenshot name; choose from ${SCREENSHOTS.map((screenshot) => screenshot.name).join(", ")}`);
  }

  await checkDevServer();
  mkdirSync(OUTPUT_DIR, { recursive: true });
  const { port, chrome, userDataDir } = await launchChrome();
  try {
    const schedule = screenshots.some((screenshot) => screenshot.daytimeSchedule) ? nextDaytimeSchedule() : null;
    for (const screenshot of screenshots) {
      await captureScreenshot(port, screenshot, screenshot.daytimeSchedule ? schedule : null);
    }
  } finally {
    const exited = new Promise((resolve) => chrome.once("exit", resolve));
    chrome.kill();
    await exited;
    rmSync(userDataDir, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
