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
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*");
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
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*");
  assert.deepEqual(await response.json(), [{ name: "S+U Alexanderplatz" }]);
});

test("refuses routes that are not configured", async () => {
  const response = await worker.fetch(
    new Request("https://proxy.example/open/api"),
    {},
  );

  assert.equal(response.status, 404);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*");
});

test("restricts the origin when ALLOWED_ORIGIN names one", async () => {
  const env = { ALLOWED_ORIGIN: "https://d-led.github.io" };

  const allowed = await worker.fetch(
    new Request(
      "https://proxy.example/bvg/api/search/v1/locations/byCoordinates/de",
      {
        method: "OPTIONS",
        headers: { Origin: "https://d-led.github.io" },
      },
    ),
    env,
  );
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

  assert.equal(
    allowed.headers.get("Access-Control-Allow-Origin"),
    "https://d-led.github.io",
  );
  assert.equal(other.headers.get("Access-Control-Allow-Origin"), null);
});
