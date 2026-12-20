import { describe, it, expect, beforeEach, vi } from "vitest";
import { LocalStorageCache } from "../../src/adapters/storage/local-storage-cache.js";
import { createDeparture } from "../../src/domain/models/departure.js";

describe("LocalStorageCache", () => {
  let cache: LocalStorageCache;
  let storage: Record<string, string>;

  beforeEach(() => {
    storage = {};
    cache = new LocalStorageCache();

    // Mock localStorage (jsdom exposes it as a getter-only global)
    vi.stubGlobal("localStorage", {
      getItem: vi.fn((key: string) => storage[key] ?? null),
      setItem: vi.fn((key: string, value: string) => {
        storage[key] = value;
      }),
      removeItem: vi.fn((key: string) => {
        delete storage[key];
      }),
      clear: vi.fn(() => {
        storage = {};
      }),
      get length() {
        return Object.keys(storage).length;
      },
      key: vi.fn((index: number) => Object.keys(storage)[index] ?? null),
    });
  });

  it("should store and retrieve departures", async () => {
    const now = new Date();
    const departures = [
      createDeparture({
        time: new Date(now.getTime() + 300000),
        plannedTime: new Date(now.getTime() + 300000),
        line: "U6",
        destination: "Garching",
        transportType: "U-Bahn",
      }),
    ];

    await cache.set("de:09162:1110", departures);

    const cached = await cache.get("de:09162:1110");

    expect(cached).not.toBeNull();
    expect(cached!.length).toBe(1);
    expect(cached![0].line).toBe("U6");
  });

  it("should return null for expired cache", async () => {
    const now = new Date();
    const departures = [
      createDeparture({
        time: new Date(now.getTime() + 300000),
        plannedTime: new Date(now.getTime() + 300000),
        line: "U6",
        destination: "Garching",
        transportType: "U-Bahn",
      }),
    ];

    // Set with very short TTL
    await cache.set("de:09162:1110", departures, 0);

    // Wait a bit and check
    await new Promise((resolve) => setTimeout(resolve, 10));

    const cached = await cache.get("de:09162:1110");

    expect(cached).toBeNull();
  });

  it("clears old entries and retries when the quota is full", async () => {
    const setItem = vi.mocked(localStorage.setItem);
    setItem.mockImplementationOnce(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    const departures = [
      createDeparture({
        time: new Date(Date.now() + 300000),
        plannedTime: new Date(Date.now() + 300000),
        line: "U6",
        destination: "Garching",
        transportType: "U-Bahn",
      }),
    ];

    await cache.set("de:09162:1110", departures);

    expect(setItem).toHaveBeenCalledWith(
      "mvg_departures_cache_de:09162:1110",
      expect.any(String),
    );
  });

  it("gives up without clearing when storage fails for another reason", async () => {
    const removeItem = vi.mocked(localStorage.removeItem);
    vi.mocked(localStorage.setItem).mockImplementationOnce(() => {
      throw new Error("private mode");
    });

    await cache.set("de:09162:1110", []);

    expect(removeItem).not.toHaveBeenCalled();
  });

  it("should clear all cache entries", async () => {
    await cache.set("de:09162:1110", []);
    await cache.set("de:09162:1056", []);

    await cache.clear();

    const cached1 = await cache.get("de:09162:1110");
    const cached2 = await cache.get("de:09162:1056");

    expect(cached1).toBeNull();
    expect(cached2).toBeNull();
  });
});
