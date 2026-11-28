import { jest, describe, it, expect, afterEach } from "@jest/globals";
import { LRUCache } from "lru-cache";

describe("retrospectiveCache", () => {
  afterEach(() => {
    jest.resetModules();
  });

  it("should be configured with 48h TTL, max 500 and ttlAutopurge", async () => {
    const { retrospectiveCache } = await import("../../src/utils/memory-cache.js");

    expect(retrospectiveCache).toBeInstanceOf(LRUCache);
    expect(retrospectiveCache.max).toBe(500);
    expect(retrospectiveCache.ttl).toBe(48 * 60 * 60 * 1000);
    expect(retrospectiveCache.ttlAutopurge).toBe(true);
    expect(retrospectiveCache.allowStale).toBe(false);
  });
});
