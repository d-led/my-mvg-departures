import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.mjs";

const realFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = realFetch;
});

test("answers a CORS preflight at the edge without calling upstream", async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls += 1;
    throw new Error("the upstream must not be called for a preflight");
  };

  const response = await worker.fetch(
    new Request(
      "https://proxy.example/bvg/api/search/v1/locations/byCoordinates/de",
      {
        method: "OPTIONS",
        headers: {
          Origin: "http://localhost:8000",
          "Access-Control-Request-Headers": "accept",
        },
      },
    ),
    {},
  );

  assert.equal(response.status, 204);
  assert.equal(
    response.headers.get("Access-Control-Allow-Origin"),
    "http://localhost:8000",
  );
  assert.equal(response.headers.get("Access-Control-Allow-Headers"), "accept");
  assert.equal(calls, 0);
});

test("forwards /bvg to www.bvg.de and adds CORS to the response", async () => {
  let forwarded;
  globalThis.fetch = async (request) => {
    forwarded = request;
    return new Response(JSON.stringify([{ name: "S+U Alexanderplatz" }]), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  };

  const response = await worker.fetch(
    new Request(
      "https://proxy.example/bvg/api/search/v1/locations/byCoordinates/de?latitude=52.5&longitude=13.4",
      { headers: { Origin: "http://localhost:8000" } },
    ),
    {},
  );

  assert.equal(
    forwarded.url,
    "https://www.bvg.de/api/search/v1/locations/byCoordinates/de?latitude=52.5&longitude=13.4",
  );
  assert.equal(forwarded.headers.get("origin"), null);
  assert.equal(response.status, 200);
  assert.equal(
    response.headers.get("Access-Control-Allow-Origin"),
    "http://localhost:8000",
  );
  assert.deepEqual(await response.json(), [{ name: "S+U Alexanderplatz" }]);
});

test("every no-CORS API has its own route on the same Worker", async () => {
  const forwardedUrls = [];
  globalThis.fetch = async (request) => {
    forwardedUrls.push(request.url);
    return new Response("{}", { status: 200 });
  };

  for (const [path, expected] of [
    [
      "/bvg/api/search/v1/locations/byName/de?input=Berlin",
      "https://www.bvg.de/api/search/v1/locations/byName/de?input=Berlin",
    ],
    [
      "/vrr/XML_DM_REQUEST?outputFormat=JSON",
      "https://efa.vrr.de/vrr/XML_DM_REQUEST?outputFormat=JSON",
    ],
  ]) {
    await worker.fetch(new Request(`https://proxy.example${path}`), {});
    assert.equal(forwardedUrls.at(-1), expected);
  }
});

test("does not proxy APIs that already send CORS (MVG, VBB, ...)", async () => {
  for (const path of [
    "/mvg/api/bgw-pt/v3/locations?query=Giesing",
    "/vbb/stops/900100003/departures?duration=60",
  ]) {
    const response = await worker.fetch(
      new Request(`https://proxy.example${path}`),
      {},
    );

    assert.equal(response.status, 404);
  }
});

test("refuses routes that are not configured", async () => {
  const response = await worker.fetch(
    new Request("https://proxy.example/open/api"),
    {},
  );

  assert.equal(response.status, 404);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), null);
});

test("allows the GitHub Pages origin and localhost by default, not '*'", async () => {
  for (const origin of [
    "https://d-led.github.io",
    "http://localhost:5173",
    "http://127.0.0.1:4173",
  ]) {
    const response = await worker.fetch(
      new Request("https://proxy.example/bvg/api/search/v1/locations/byName/de", {
        method: "OPTIONS",
        headers: { Origin: origin },
      }),
      {},
    );

    assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
  }

  const other = await worker.fetch(
    new Request("https://proxy.example/bvg/api/search/v1/locations/byName/de", {
      method: "OPTIONS",
      headers: { Origin: "https://evil.example" },
    }),
    {},
  );

  assert.equal(other.headers.get("Access-Control-Allow-Origin"), null);
});

test("restricts the origin when ALLOWED_ORIGINS lists patterns", async () => {
  const env = {
    ALLOWED_ORIGINS:
      "https://d-led.github.io,http://localhost:*,http://127.0.0.1:*",
  };

  for (const origin of [
    "https://d-led.github.io",
    "http://localhost:8000",
    "http://localhost:5173",
    "http://127.0.0.1:4173",
  ]) {
    const response = await worker.fetch(
      new Request(
        "https://proxy.example/bvg/api/search/v1/locations/byCoordinates/de",
        { method: "OPTIONS", headers: { Origin: origin } },
      ),
      env,
    );
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), origin);
    assert.equal(response.headers.get("Vary"), "Origin");
  }

  const other = await worker.fetch(
    new Request(
      "https://proxy.example/bvg/api/search/v1/locations/byCoordinates/de",
      {
        method: "OPTIONS",
        headers: { Origin: "https://evil.example" },
      },
    ),
    env,
  );
  assert.equal(other.headers.get("Access-Control-Allow-Origin"), null);
});

test("lets a deployment add routes through the ROUTES environment value", async () => {
  let forwardedUrl;
  globalThis.fetch = async (request) => {
    forwardedUrl = request.url;
    return new Response("{}", { status: 200 });
  };

  await worker.fetch(new Request("https://proxy.example/myapi/v1/status?x=1"), {
    ROUTES: JSON.stringify({
      "/myapi": { target: "https://api.example.com", stripPrefix: true },
    }),
  });

  assert.equal(forwardedUrl, "https://api.example.com/v1/status?x=1");
});
