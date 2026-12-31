import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { isPair, isScalar, parse, parseDocument, visit } from "yaml";

const directory = join(import.meta.dirname, "../.github/workflows");

const workflows = readdirSync(directory)
  .filter((name) => /\.ya?ml$/.test(name))
  .map((name) => {
    const text = readFileSync(join(directory, name), "utf8");
    return { name, text, content: parse(text) };
  });

/**
 * The actions and reusable workflows that are not pinned to a full commit SHA with the
 * version it stands for in a comment. It reads the parsed file, so no spelling of an entry
 * escapes it, and only a job's and a step's own `uses`, so a variable of that name is none.
 */
function looseActions(text: string): string[] {
  const loose: string[] = [];
  visit(parseDocument(text), {
    Pair(_, { key, value }, ancestors) {
      if (!isScalar(key) || key.value !== "uses") return;
      const place = ancestors.filter(isPair).map((pair) => String(pair.key));
      if (!/^jobs\/[^/]+(\/steps)?$/.test(place.join("/"))) return;
      const pinned =
        isScalar(value) &&
        /^[\w.-]+\/[\w./-]+@[0-9a-f]{40}$/.test(String(value.value)) &&
        /^ v\d+(\.\d+)*$/.test(value.comment ?? "");
      if (!pinned) loose.push(String(value));
    },
  });
  return loose;
}

describe("workflows", () => {
  it("are found", () => {
    assert.ok(workflows.length > 0);
  });

  for (const { name, text, content } of workflows) {
    it(`${name} pins every action to a commit SHA and names its version`, () => {
      assert.deepEqual(looseActions(text), []);
    });

    it(`${name} starts every job with a token that only reads`, () => {
      assert.deepEqual(content.permissions, { contents: "read" });
    });

    it(`${name} installs no package where the token can write`, () => {
      const jobs = Object.values(content.jobs) as {
        permissions?: string | Record<string, string>;
        steps?: { run?: string }[];
      }[];
      for (const { permissions = {}, steps = [] } of jobs) {
        if (!JSON.stringify(permissions).includes("write")) continue;
        assert.ok(!steps.some(({ run = "" }) => /\b(npm|pnpm|npx|corepack)\b/.test(run)));
      }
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

  it("ask in the gate what became of each page that a release would lose", () => {
    const ci = workflows.find(({ name }) => name === "ci.yml");
    const permissions = ci?.content.jobs.gate.permissions;
    const steps: { run?: string; if?: string; with?: Record<string, unknown> }[] =
      ci?.content.jobs.gate.steps;
    const check = steps.find(({ run }) => run?.includes("removed-pages.ts"));
    assert.equal(check?.run, "node scripts/removed-pages.ts HEAD^1");
    assert.match(check?.if ?? "", /github\.event_name == 'pull_request'/);
    // the commit before the merge has to be there, and the description readable
    assert.equal(steps[0].with?.["fetch-depth"], 2);
    assert.deepEqual(permissions, { contents: "read", "pull-requests": "read" });
  });

  it("have the site built before they publish the commit it was built with", () => {
    const bundles = workflows.find(({ name }) => name === "bundles.yml");
    const steps: { if?: string; run?: string }[] = bundles?.content.jobs.publish.steps;
    const hook = steps.findIndex(({ run }) => run?.includes("DEPLOY_HOOK"));
    const upload = steps.findIndex(({ run }) => run?.includes("gh release upload"));
    assert.ok(hook >= 0 && hook < upload);
    assert.equal(steps[hook].if, "inputs.deploy");
    assert.equal(bundles?.content.on.workflow_dispatch.inputs.deploy.default, false);
  });
});

describe("the check of pinned actions", () => {
  const sha = "0123456789abcdef0123456789abcdef01234567";
  const job = (step: string) => `jobs:\n  a:\n    steps:\n${step}\n      - run: "true"\n`;

  it("takes a full commit SHA with its version, whatever follows the step", () => {
    const step = `      - uses: a/b/c@${sha} # v1.2.3`;
    assert.deepEqual(looseActions(job(step)), []);
    assert.deepEqual(looseActions(job(`${step}\n        with:\n          d: e`)), []);
    assert.deepEqual(looseActions(job(`${step}\n      # a note on the next step`)), []);
  });

  it("leaves alone a variable, an input or a job that is named uses", () => {
    const step = `      - uses: a/b@${sha} # v1\n        with:\n          uses: c`;
    assert.deepEqual(looseActions(job(step)), []);
    assert.deepEqual(looseActions(job("      - env:\n          uses: production")), []);
    assert.deepEqual(looseActions("env:\n  uses: production\n"), []);
    assert.deepEqual(looseActions("jobs:\n  a:\n    env:\n      uses: production\n"), []);
    assert.deepEqual(looseActions("jobs:\n  uses:\n    runs-on: ubuntu-latest\n"), []);
  });

  for (const [form, step] of [
    ["a tag", "      - uses: a/b@v7"],
    ["a short SHA", "      - uses: a/b@0123456 # v7.0.0"],
    ["a SHA without its version", `      - uses: a/b@${sha}`],
    ["a tag after extra spaces", "      -  uses: a/b@v7"],
    ["a tag under a quoted key", '      - "uses": a/b@v7'],
    ["a tag in a flow mapping", "      - { uses: a/b@v7 }"],
    ["a tag on a later line of its step", "      - name: c\n        uses: a/b@v7"],
  ]) {
    it(`refuses ${form}`, () => {
      assert.equal(looseActions(job(step)).length, 1);
    });
  }

  it("refuses a reusable workflow named by a branch", () => {
    const text = "jobs:\n  a:\n    uses: a/b/.github/workflows/c.yml@main\n";
    assert.equal(looseActions(text).length, 1);
  });
});
