import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { parse } from "yaml";

const directory = join(import.meta.dirname, "../.github/workflows");

const workflows = readdirSync(directory)
  .filter((name) => /\.ya?ml$/.test(name))
  .map((name) => {
    const text = readFileSync(join(directory, name), "utf8");
    return { name, text, content: parse(text) };
  });

/** An action pinned to a full commit SHA, with the version it stands for in a comment. */
const pinned = /uses:\s+[\w.-]+\/[\w./-]+@[0-9a-f]{40} # v\d+(\.\d+)*$/;

describe("workflows", () => {
  it("are found", () => {
    assert.ok(workflows.length > 0);
  });

  for (const { name, text, content } of workflows) {
    it(`${name} pins every action to a commit SHA and names its version`, () => {
      const loose = text
        .split("\n")
        .filter((line) => /^\s*(- )?uses:/.test(line) && !pinned.test(line));
      assert.deepEqual(loose, []);
    });

    it(`${name} starts every job with a token that only reads`, () => {
      assert.deepEqual(content.permissions, { contents: "read" });
    });

    it(`${name} is not started by an event that hands a fork's code a write token`, () => {
      const events = typeof content.on === "string" ? [content.on] : content.on;
      const names = Array.isArray(events) ? events : Object.keys(events);
      assert.ok(!names.includes("pull_request_target"));
      assert.ok(!names.includes("workflow_run"));
    });
  }

  it("run the gate under the check name that branch protection requires", () => {
    const ci = workflows.find(({ name }) => name === "ci.yml");
    const job = ci?.content.jobs.gate;
    assert.ok(job, "ci.yml has no job named gate");
    assert.equal(job.name ?? "gate", "gate");
    assert.ok(job.steps.some((step: { run?: string }) => step.run === "pnpm gate"));
  });
});
