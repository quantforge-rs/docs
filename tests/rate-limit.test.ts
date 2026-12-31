import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createRateLimiter } from "../lib/rate-limit.ts";

describe("the rate limiter", () => {
  it("allows the limit, then refuses until the window ends", () => {
    const check = createRateLimiter({ limit: 3, windowMs: 60_000 });
    for (let i = 0; i < 3; i++)
      assert.deepEqual(check("192.0.2.1", 1, 1_000), { ok: true });
    assert.deepEqual(check("192.0.2.1", 1, 31_000), { ok: false, retryAfterSeconds: 30 });
    assert.deepEqual(check("192.0.2.1", 1, 61_000), { ok: true });
  });

  it("counts each address on its own", () => {
    const check = createRateLimiter({ limit: 1, windowMs: 60_000 });
    assert.equal(check("192.0.2.1", 1, 0).ok, true);
    assert.equal(check("192.0.2.1", 1, 0).ok, false);
    assert.equal(check("192.0.2.2", 1, 0).ok, true);
  });

  it("counts a request that asks for several things as that many, and none of one it refuses", () => {
    const check = createRateLimiter({ limit: 3, windowMs: 60_000 });
    assert.equal(check("192.0.2.1", 4, 0).ok, false);
    assert.equal(check("192.0.2.1", 2, 0).ok, true);
    assert.equal(check("192.0.2.1", 2, 0).ok, false);
    assert.equal(check("192.0.2.1", 1, 0).ok, true);
  });

  it("stays within its size, dropping the oldest windows", () => {
    const check = createRateLimiter({ limit: 1, windowMs: 60_000, maxKeys: 2 });
    for (const last of [1, 2, 3]) check(`192.0.2.${last}`, 1, 0);
    // the first window was dropped to make room, so that address starts over
    assert.equal(check("192.0.2.1", 1, 0).ok, true);
    assert.equal(check("192.0.2.3", 1, 0).ok, false);
  });
});
