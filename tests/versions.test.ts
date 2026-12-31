import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { latestRelease, versionOf } from "../lib/versions.ts";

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

describe("the version of a page", () => {
  it("is the first part of its path, where that is one", () => {
    for (const [path, version] of [
      ["/next", "next"],
      ["/next/cli/run", "next"],
      ["/v0.10/changelog", "v0.10"],
      ["/", undefined],
      ["/nextly", undefined],
      ["/v0.2.1", undefined],
      ["/no/such/page/v0.2", undefined],
    ] as const)
      assert.equal(versionOf(path), version, path);
  });
});
