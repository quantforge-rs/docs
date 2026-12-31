import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { describe, it, mock } from "node:test";
import { buildBundle } from "../exporter/bundle.ts";
import { Commit } from "../exporter/git.ts";
import { isInput } from "../exporter/inputs.ts";
import { nav, repository, temporary, write } from "./repository.ts";

// a copy without packages, as in the workflow: an import of one would fail the report too
const root = temporary();
for (const path of ["package.json", "exporter", "scripts"])
  cpSync(join(import.meta.dirname, "..", path), join(root, path), { recursive: true });
const command = join(root, "scripts/detect.ts");
const [BUILT, MAIN] = ["a".repeat(40), "b".repeat(40)];
const DOCS = "repos/quantforge-rs/docs";
const PRODUCT = "repos/quantforge-rs/quantforge";

type Answers = Record<string, unknown>;

/**
 * What stands in for `gh`: it gives the answers of a file beside it, and notes what writes.
 * Of a list in pages it gives the first alone, unless it is asked for all.
 */
const GH = `#!${process.execPath}
const { readFileSync, writeFileSync } = require("node:fs");
const file = __dirname + "/github.json";
const github = JSON.parse(readFileSync(file, "utf8"));
const [api, option, method, path, ...options] = process.argv.slice(2);
if (api !== "api" || option !== "--method") throw new Error("not a call of the API");
const call = method + " " + path;
if (method !== "GET") {
  github.writes.push([call, JSON.parse(readFileSync(0, "utf8"))]);
  writeFileSync(file, JSON.stringify(github));
}
if (!(call in github.answers)) {
  console.error("no answer to " + call);
  process.exit(1);
}
const answer = github.answers[call];
const { pages = [answer] } = answer;
console.log(JSON.stringify(options.includes("--paginate") && answer.pages ? pages.flat() : pages[0]));
`;

function detect(task: string, answers: Answers, { files = {}, env = {} } = {}) {
  const [checkout, bin] = [temporary(), temporary()];
  write(checkout, files);
  write(bin, { gh: GH });
  chmodSync(join(bin, "gh"), 0o755);
  const state = join(bin, "github.json");
  writeFileSync(state, JSON.stringify({ answers, writes: [] }));
  const { status, stdout, stderr } = spawnSync(process.execPath, [command, task], {
    cwd: checkout,
    env: {
      ...process.env,
      PATH: `${bin}${delimiter}${process.env.PATH}`,
      GITHUB_REPOSITORY: "quantforge-rs/docs",
      GITHUB_REF_NAME: "main",
      GITHUB_RUN_ID: "7",
      ...env,
    },
    encoding: "utf8",
  });
  const { writes } = JSON.parse(readFileSync(state, "utf8"));
  return { status, stdout, stderr, writes };
}

/** The answers to the start of a workflow, and to how its run went. */
function started(workflow: string, conclusion = "success"): Answers {
  return {
    [`POST ${DOCS}/actions/workflows/${workflow}/dispatches`]: {
      workflow_run_id: 5,
      html_url: "https://github.test/runs/5",
    },
    [`GET ${DOCS}/actions/runs/5`]: { status: "completed", conclusion },
  };
}

function dispatch(workflow: string, inputs: object) {
  const body = { ref: "main", inputs, return_run_details: true };
  return [`POST ${DOCS}/actions/workflows/${workflow}/dispatches`, body];
}

describe("the detection of a release", () => {
  const latest = (tag: string) => ({
    [`GET ${PRODUCT}/releases/latest`]: { tag_name: tag },
  });
  const pulls = (version: string, ...found: { state: string; ref: string }[]) => ({
    [`GET ${DOCS}/pulls?state=all&base=main&head=quantforge-rs%3Asnapshot%2F${version}`]:
      found.map(({ state }, i) => ({
        state,
        head: { sha: `head${i}` },
        html_url: `https://github.test/pull/${i}`,
      })),
    ...Object.fromEntries(
      found.map(({ ref }, i) => [
        `GET ${DOCS}/contents/bundles/${version}/manifest.json?ref=head${i}`,
        { content: Buffer.from(JSON.stringify({ ref })).toString("base64") },
      ]),
    ),
  });
  const published = {
    "bundles/v0.1/manifest.json": '{ "ref": "v0.1.0" }',
    "bundles/v0.2/manifest.json": '{ "ref": "v0.2.0" }',
  };

  it("starts nothing for one that is a version here", () => {
    const { status, stdout, writes } = detect("release", latest("v0.2.0"), {
      files: published,
    });
    assert.equal(status, 0);
    assert.match(stdout, /^v0\.2\.0 is the latest release.*: nothing to do$/m);
    assert.deepEqual(writes, []);
  });

  for (const [what, tag, version] of [
    ["a new minor version", "v0.3.0", "v0.3"],
    ["a patch of a version that is here", "v0.2.1", "v0.2"],
  ]) {
    it(`starts snapshot for ${what}`, () => {
      const answers = { ...latest(tag), ...pulls(version), ...started("snapshot.yml") };
      const { status, stdout, stderr, writes } = detect("release", answers, {
        files: published,
      });
      assert.equal(status, 0, stderr);
      assert.match(stdout, /^started snapshot\.yml: https:\/\/github\.test\/runs\/5$/m);
      assert.deepEqual(writes, [dispatch("snapshot.yml", { tag })]);
    });
  }

  for (const state of ["open", "closed"]) {
    it(`starts nothing for one whose pull request is ${state}`, () => {
      const answers = {
        ...latest("v0.3.1"),
        ...pulls("v0.3", { state: "closed", ref: "v0.3.0" }, { state, ref: "v0.3.1" }),
      };
      const { status, stdout, writes } = detect("release", answers, { files: published });
      assert.equal(status, 0);
      assert.ok(stdout.includes(`in https://github.test/pull/1, which is ${state}`));
      assert.deepEqual(writes, []);
    });
  }

  it("starts snapshot where the pull requests are those of earlier patches", () => {
    const answers = {
      ...latest("v0.3.1"),
      ...pulls("v0.3", { state: "open", ref: "v0.3.0" }),
      ...started("snapshot.yml"),
    };
    const { status, writes } = detect("release", answers, { files: published });
    assert.equal(status, 0);
    assert.deepEqual(writes, [dispatch("snapshot.yml", { tag: "v0.3.1" })]);
  });

  it("passes over a tag that no version is made from", () => {
    const { status, stdout, writes } = detect("release", latest("v0.3.0-rc.1"));
    assert.equal(status, 0);
    assert.match(stdout, /^v0\.3\.0-rc\.1 is a pre-release by its tag: nothing to do$/m);
    assert.deepEqual(writes, []);
  });

  for (const conclusion of ["failure", "cancelled", "timed_out"]) {
    it(`fails with a snapshot that ends with ${conclusion}`, () => {
      const answers = {
        ...latest("v0.3.0"),
        ...pulls("v0.3"),
        ...started("snapshot.yml", conclusion),
      };
      const { status, stdout } = detect("release", answers);
      assert.equal(status, 1);
      assert.ok(stdout.includes(`snapshot.yml ended with ${conclusion}`));
    });
  }

  it("fails where GitHub does not answer", () => {
    const { status, stderr, writes } = detect("release", {});
    assert.equal(status, 1);
    assert.match(stderr, /no answer to GET .*\/releases\/latest/);
    assert.deepEqual(writes, []);
  });
});

describe("the detection of a change on main", () => {
  const files = { "README.md": "1", "docs/a.md": "2", "docs/nav.toml": "3", "a.rs": "4" };
  const trees = (now: Record<string, string>, truncated = false) =>
    Object.fromEntries(
      Object.entries({ [BUILT]: files, [MAIN]: now }).map(([commit, blobs]) => [
        `GET ${PRODUCT}/git/trees/${commit}?recursive=1`,
        { tree: Object.entries(blobs).map(([path, sha]) => ({ path, sha })), truncated },
      ]),
    );
  const built = (commit: string) => ({
    [`GET ${DOCS}/releases?per_page=100`]: [
      { tag_name: "other", assets: [{ name: "manifest.json", id: 0 }] },
      {
        tag_name: "next",
        assets: [
          { name: "bundle.tar.gz", id: 1 },
          { name: "manifest.json", id: 2 },
        ],
      },
    ],
    [`GET ${DOCS}/releases/assets/2`]: { commit },
    [`GET ${PRODUCT}/commits/main`]: { sha: MAIN },
  });

  it("starts nothing where main is what the site was built with", () => {
    const { status, stdout, writes } = detect("next", built(MAIN));
    assert.equal(status, 0);
    assert.match(stdout, /: nothing to do$/m);
    assert.deepEqual(writes, []);
  });

  it("finds the published bundle on a later page of the releases", () => {
    const list = `GET ${DOCS}/releases?per_page=100`;
    const { [list]: releases, ...answers } = built(MAIN);
    const pages = [[{ tag_name: "other", assets: [] }], releases];
    const { status, stdout, writes } = detect("next", { ...answers, [list]: { pages } });
    assert.equal(status, 0);
    assert.match(stdout, /: nothing to do$/m);
    assert.deepEqual(writes, []);
  });

  it("starts nothing where main has other code and the same documentation", () => {
    const now = { ...files, "a.rs": "5", "docs/evidence.jsonl": "6" };
    const { status, stdout, writes } = detect("next", { ...built(BUILT), ...trees(now) });
    assert.equal(status, 0);
    assert.match(stdout, /: nothing to do$/m);
    assert.deepEqual(writes, []);
  });

  const { "docs/a.md": _, ...without } = files;
  for (const [what, now, path] of [
    ["changed", { ...files, "README.md": "9" }, "README.md"],
    ["new", { ...files, "docs/b.md": "9" }, "docs/b.md"],
    ["gone", without, "docs/a.md"],
    ["listed in another way", { ...files, "docs/nav.toml": "9" }, "docs/nav.toml"],
  ] as const) {
    it(`has the site built again where a page is ${what}`, () => {
      const answers = { ...built(BUILT), ...trees(now), ...started("bundles.yml") };
      const { status, stdout, stderr, writes } = detect("next", answers);
      assert.equal(status, 0, stderr);
      assert.deepEqual(stdout.match(/^- .*$/gm), [`- ${path}`]);
      assert.deepEqual(writes, [dispatch("bundles.yml", { deploy: "true" })]);
    });
  }

  for (const [what, releases] of [
    ["no bundle was ever published", []],
    ["the published bundle has no manifest", [{ tag_name: "next", assets: [] }]],
  ] as const) {
    it(`has it built where ${what}`, () => {
      const answers = {
        ...built(BUILT),
        [`GET ${DOCS}/releases?per_page=100`]: releases,
        ...started("bundles.yml"),
      };
      const { status, stderr, writes } = detect("next", answers);
      assert.equal(status, 0, stderr);
      assert.deepEqual(writes, [dispatch("bundles.yml", { deploy: "true" })]);
    });
  }

  it("fails where GitHub does not say what is published", () => {
    const { [`GET ${DOCS}/releases?per_page=100`]: _, ...answers } = built(BUILT);
    const { status, writes } = detect("next", answers);
    assert.equal(status, 1);
    assert.deepEqual(writes, []);
  });

  it("fails with the run it started", () => {
    const now = { ...files, "README.md": "9" };
    const answers = {
      ...built(BUILT),
      ...trees(now),
      ...started("bundles.yml", "failure"),
    };
    assert.equal(detect("next", answers).status, 1);
  });

  it("fails where GitHub does not list every file", () => {
    const { status, writes } = detect("next", { ...built(BUILT), ...trees(files, true) });
    assert.equal(status, 1);
    assert.deepEqual(writes, []);
  });

  it("looks at every file that an export reads", async () => {
    const read = mock.method(Commit.prototype, "text");
    const repo = repository([
      {
        "README.md": "# QuantForge\n\n## Start\n\nSee [A](docs/a.md).\n",
        "docs/a.md": "# A\n",
        "CHANGELOG.md": "# Changelog\n",
        "src/lib.rs": "//! QuantForge\n",
        "docs/cli.json": '{ "format": 1, "commands": [{ "path": "quantforge" }] }\n',
        "docs/nav.toml": nav("Start", "docs/a.md", "CHANGELOG.md", "docs/cli.json"),
      },
    ]);
    await buildBundle(repo, "main");
    const paths = [...new Set(read.mock.calls.map((call) => call.arguments[0]))].sort();
    read.mock.restore();
    assert.deepEqual(paths, [
      "CHANGELOG.md",
      "README.md",
      "docs/a.md",
      "docs/cli.json",
      "docs/nav.toml",
    ]);
    assert.deepEqual(paths.filter(isInput), paths);
    assert.ok(!isInput("src/lib.rs"));
  });

  it("leaves out the help texts, which do not stand in for a docs/cli.json that is listed", async () => {
    const repo = repository([
      {
        "README.md": "# QuantForge\n",
        "tests/snapshots/root.txt": "Usage: quantforge [OPTIONS]\n",
        "docs/nav.toml": nav("docs/cli.json"),
      },
    ]);
    await assert.rejects(buildBundle(repo, "main"), {
      message: "docs/nav.toml: names docs/cli.json, which is not there",
    });
    assert.ok(!isInput("tests/snapshots/root.txt"));
  });
});

describe("the report of a run", () => {
  const list = `GET ${DOCS}/issues?state=open&creator=github-actions%5Bbot%5D&per_page=100`;
  const title = "The workflow detect fails";
  const run = "https://github.com/quantforge-rs/docs/actions/runs/7";
  const issue = { number: 3, title, html_url: "https://github.test/issues/3" };
  const other = { ...issue, number: 2, title: "feat: add v0.3 of the documentation" };
  const change = {
    [`PATCH ${DOCS}/issues/3`]: issue,
    [`POST ${DOCS}/issues/3/comments`]: {},
  };

  for (const result of ["failure", "cancelled"]) {
    it(`opens an issue for a run that ends with ${result}`, () => {
      const answers = { [list]: [other], [`POST ${DOCS}/issues`]: issue };
      const { status, writes } = detect("report", answers, { env: { RESULT: result } });
      assert.equal(status, 0);
      const [[call, sent], ...more] = writes;
      assert.deepEqual([call, sent.title, more], [`POST ${DOCS}/issues`, title, []]);
      assert.ok(sent.body.includes(run));
    });
  }

  it("brings the open one up to date, and opens no second", () => {
    const answers = { [list]: [other, issue], ...change };
    const { writes } = detect("report", answers, { env: { RESULT: "failure" } });
    assert.equal(writes.length, 1);
    const [[call, sent]] = writes;
    assert.deepEqual([call, Object.keys(sent)], [`PATCH ${DOCS}/issues/3`, ["body"]]);
    assert.ok(sent.body.includes(run));
  });

  it("closes the open one after a run that did not fail", () => {
    const answers = { [list]: [other, issue], ...change };
    const { writes } = detect("report", answers, { env: { RESULT: "success" } });
    assert.deepEqual(writes, [
      [`POST ${DOCS}/issues/3/comments`, { body: `This run did not fail: ${run}` }],
      [`PATCH ${DOCS}/issues/3`, { state: "closed" }],
    ]);
  });

  it("writes nothing where nothing failed and none is open", () => {
    const { status, writes } = detect(
      "report",
      { [list]: [other] },
      {
        env: { RESULT: "success" },
      },
    );
    assert.equal(status, 0);
    assert.deepEqual(writes, []);
  });

  it("is of a run that has no result a failure", () => {
    const answers = { [list]: [], [`POST ${DOCS}/issues`]: issue };
    assert.equal(detect("report", answers).writes.length, 1);
  });
});
