import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { latestRelease } from "../lib/versions.ts";

describe("the latest release", () => {
  it("is the newest by its numbers, and never next", () => {
    assert.equal(latestRelease(["v0.10", "next", "v0.2", "v0.9"]), "v0.10");
    assert.equal(latestRelease(["v0.10", "v1.0"]), "v1.0");
  });

  it("is refused where there is none, or a name that is no version", () => {
    assert.throws(() => latestRelease(["next"]), /no release/);
    assert.throws(() => latestRelease(["v0.2", "v0.2.1"]), /v0\.2\.1, which is none/);
  });
});
