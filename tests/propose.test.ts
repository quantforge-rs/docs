import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { before, describe, it } from "node:test";
import { buildBundle } from "../exporter/bundle.ts";
import { previousVersion } from "../exporter/compare.ts";
import { git, nav, repository, temporary, write } from "./repository.ts";

const command = join(import.meta.dirname, "../exporter/propose.ts");
const MAIN = "a".repeat(40);

type Tree = Record<string, string>;

interface GitHub {
  branches: Record<string, string>;
  /** The files of each commit, by its SHA. */
  commits: Record<string, Tree>;
  messages: string[];
  pulls: {
    number: number;
    head: string;
    title: string;
    body: string;
    html_url: string;
  }[];
  /** Every request that writes. */
  writes: string[];
}

/** What stands in for `gh`: `gh api` on a repository that is a file beside it. */
const GH = `#!${process.execPath}
const { createHash } = require("node:crypto");
const { readFileSync, writeFileSync } = require("node:fs");
const file = __dirname + "/github.json";
const github = JSON.parse(readFileSync(file, "utf8"));
const [api, option, method, address, ...options] = process.argv.slice(2);
if (api !== "api" || option !== "--method") throw new Error("not a call of the API");
const body = options.includes("--input") && JSON.parse(readFileSync(0, "utf8"));
const path = address.replace(/^repos\\/quantforge-rs\\/docs\\//, "");
const call = method + " " + path;
if (method !== "GET") github.writes.push(call);

function answer() {
  if (call.startsWith("GET git/matching-refs/heads/")) {
    const prefix = path.slice("git/matching-refs/heads/".length);
    return Object.entries(github.branches)
      .filter(([name]) => name.startsWith(prefix))
      .map(([name, sha]) => ({ ref: "refs/heads/" + name, object: { sha } }));
  }
  if (call.startsWith("GET git/trees/")) {
    const files = github.commits[/trees\\/(\\w+)\\?recursive=1$/.exec(path)[1]];
    const tree = Object.entries(files).map(([path, text]) => {
      const blob = "blob " + Buffer.byteLength(text) + "\\0" + text;
      return { path, type: "blob", sha: createHash("sha1").update(blob).digest("hex") };
    });
    return { tree: [{ path: "bundles", type: "tree", sha: "" }, ...tree] };
  }
  if (call === "POST git/refs") {
    github.branches[body.ref.replace("refs/heads/", "")] = body.sha;
    return {};
  }
  if (call === "POST graphql") {
    const { branch, expectedHeadOid, message, fileChanges } = body.variables.input;
    if (branch.repositoryNameWithOwner !== "quantforge-rs/docs") throw new Error("elsewhere");
    if (github.branches[branch.branchName] !== expectedHeadOid) throw new Error("moved");
    const files = { ...github.commits[expectedHeadOid] };
    for (const { path } of fileChanges.deletions) delete files[path];
    for (const { path, contents } of fileChanges.additions)
      files[path] = Buffer.from(contents, "base64").toString("utf8");
    const sha = String(Object.keys(github.commits).length).repeat(40);
    github.commits[sha] = files;
    github.branches[branch.branchName] = sha;
    github.messages.push(message.headline);
    return {};
  }
  if (call.startsWith("GET pulls?")) {
    const query = new URLSearchParams(path.split("?")[1]);
    if (query.get("state") !== "open" || query.get("base") !== "main") throw new Error(call);
    return github.pulls.filter(({ head }) => "quantforge-rs:" + head === query.get("head"));
  }
  if (call === "POST pulls") {
    const number = github.pulls.length + 1;
    github.pulls.push({ number, ...body, html_url: "https://github.test/pull/" + number });
    return github.pulls.at(-1);
  }
  if (call.startsWith("PATCH pulls/")) {
    const pull = github.pulls.find(({ number }) => call === "PATCH pulls/" + number);
    return Object.assign(pull, body);
  }
  throw new Error("no answer to " + call);
}
const answered = JSON.stringify(answer());
writeFileSync(file, JSON.stringify(github));
console.log(answered);
`;

/** Three releases: 0.2.0 adds, changes and removes pages of 0.1.0, and 0.2.1 removes one. */
function releases(): string {
  const directory = repository([
    {
      "README.md": "# QuantForge\n",
      "docs/a.md":
        "# A\n\n[B](b.md), [B]( b.md), [B][b], [the code](../src/lib.rs) and `commit: x`.\n\n[b]: b.md#b\n",
      "docs/b.md": "# B\n",
      "OLD.md": "# Old\n",
      "src/lib.rs": "//! QuantForge\n",
      "docs/cli.json": '{"format":1,"commands":[{"path":"quantforge"}]}\n',
      "docs/nav.toml": nav("docs/a.md", "docs/b.md", "OLD.md", "docs/cli.json"),
    },
    {
      "docs/b.md": "# B\n\nMore.\n",
      "NEW.md": "# New\n",
      "docs/cli.json":
        '{ "format": 1, "commands": [{ "path": "quantforge" }, { "path": "quantforge run" }] }\n',
      "docs/nav.toml": nav("docs/a.md", "docs/b.md", "NEW.md", "docs/cli.json"),
    },
    {
      "docs/cli.json":
        '{"format":1,"commands":[{"path":"quantforge"},{"path":"quantforge run"}]}\n',
      "docs/nav.toml": nav("docs/a.md", "docs/b.md", "docs/cli.json"),
    },
  ]);
  git(directory, "tag", "v0.1.0", "main~2");
  git(directory, "tag", "v0.2.0", "main~1");
  git(directory, "tag", "v0.2.1", "main");
  return directory;
}

describe("the pull request of a snapshot", () => {
  let quantforge: string;
  before(() => {
    quantforge = releases();
  });

  /** The files of a release's version, as `main` has them. */
  async function version(tag: string): Promise<Tree> {
    const { files, version } = await buildBundle(quantforge, tag);
    return Object.fromEntries(
      [...files].map(([path, text]) => [`bundles/${version}/${path}`, text]),
    );
  }

  /** A checkout of `main` with a repository on GitHub, for one snapshot after another. */
  function docs(files: Tree) {
    const [checkout, bin] = [temporary(), temporary()];
    write(checkout, files);
    write(bin, { gh: GH });
    chmodSync(join(bin, "gh"), 0o755);
    const state = join(bin, "github.json");
    const save = (github: GitHub) => writeFileSync(state, JSON.stringify(github));
    const github = (): GitHub => JSON.parse(readFileSync(state, "utf8"));
    save({
      branches: {},
      commits: { [MAIN]: files },
      messages: [],
      pulls: [],
      writes: [],
    });
    async function propose(ref: string) {
      const exported = temporary();
      write(exported, Object.fromEntries((await buildBundle(quantforge, ref)).files));
      return spawnSync(process.execPath, [command, exported], {
        cwd: checkout,
        env: {
          ...process.env,
          PATH: `${bin}${delimiter}${process.env.PATH}`,
          GITHUB_REPOSITORY: "quantforge-rs/docs",
          GITHUB_SHA: MAIN,
        },
        encoding: "utf8",
      });
    }
    return { propose, github, save };
  }

  it("adds a version, with every page new where none is before it", async () => {
    const readme = { "README.md": "# Docs\n" };
    const { propose, github } = docs(readme);
    const { status, stdout, stderr } = await propose("v0.1.0");
    assert.equal(status, 0, stderr);
    assert.equal(stdout, "https://github.test/pull/1\n");

    const { branches, commits, messages, pulls, writes } = github();
    assert.deepEqual(commits[branches["snapshot/v0.1"]], {
      ...readme,
      ...(await version("v0.1.0")),
    });
    assert.deepEqual(writes, ["POST git/refs", "POST graphql", "POST pulls"]);
    const [{ title, body, head }] = pulls;
    assert.equal(head, "snapshot/v0.1");
    assert.equal(title, "feat: add v0.1 of the documentation, from v0.1.0");
    assert.deepEqual(messages, [title]);
    assert.match(body, /^\| Ref \| `v0\.1\.0` \|$/m);
    const sha = git(quantforge, "rev-parse", "v0.1.0").trim();
    assert.ok(
      body.includes(
        `| Commit | [\`${sha}\`](https://github.com/quantforge-rs/quantforge/commit/${sha}) |`,
      ),
    );
    assert.match(body, /^\| Compared with \| nothing: no earlier version is here \|$/m);
    assert.match(
      body,
      /^\| Preview \| https:\/\/docs-git-snapshot-v01-quantforge-rs\.vercel\.app \|$/m,
    );
    assert.deepEqual(lists(body), {
      added: ["/v0.1/a", "/v0.1/b", "/v0.1/old", "/v0.1/cli"],
      changed: [],
      removed: [],
    });
    assert.doesNotMatch(body, /asks what became/);
  });

  it("compares a new version with the last one before it", async () => {
    const { propose, github } = docs(await version("v0.1.0"));
    assert.equal((await propose("v0.2.0")).status, 0);
    const [{ body }] = github().pulls;
    assert.match(body, /^\| Compared with \| `v0\.1`, made from `v0\.1\.0` \|$/m);
    // not `a`, whose links alone changed
    assert.deepEqual(lists(body), {
      added: ["/v0.2/new", "/v0.2/cli/run"],
      changed: ["/v0.2/b", "/v0.2/cli"],
      removed: ["/v0.1/old"],
    });
    assert.match(body, /^- The check `gate` asks what became of each page below\. /m);
    // named as it was, and redirected from where it would be in the new version
    assert.match(body, /^ {2}- `\/v0\.1\/old`, or in `redirects\.json` `\/v0\.2\/old`$/m);
  });

  it("replaces a version with a patch release, whose tag the manifest keeps", async () => {
    const { propose, github } = docs({
      ...(await version("v0.1.0")),
      ...(await version("v0.2.0")),
    });
    assert.equal((await propose("v0.2.1")).status, 0);
    const { branches, commits, pulls } = github();
    const files = commits[branches["snapshot/v0.2"]];
    assert.deepEqual(files, {
      ...(await version("v0.1.0")),
      ...(await version("v0.2.1")),
    });
    assert.equal(JSON.parse(files["bundles/v0.2/manifest.json"]).ref, "v0.2.1");
    const [{ title, body }] = pulls;
    assert.equal(title, "feat: replace v0.2 of the documentation with that of v0.2.1");
    assert.match(body, /^\| Compared with \| `v0\.2`, made from `v0\.2\.0` \|$/m);
    // not the CLI reference, whose commit alone changed
    assert.deepEqual(lists(body), { added: [], changed: [], removed: ["/v0.2/new"] });
  });

  it("brings the open one up to date, and keeps what others wrote in it", async () => {
    const { propose, github, save } = docs(await version("v0.1.0"));
    await propose("v0.2.0");
    const first = github();
    first.pulls[0].body = `Above.\n\n${first.pulls[0].body}\n\nBelow.`;
    save({ ...first, writes: [] });

    // the same bytes make no commit
    assert.equal((await propose("v0.2.0")).stdout, "https://github.test/pull/1\n");
    const second = github();
    assert.deepEqual(second.writes, ["PATCH pulls/1"]);
    assert.deepEqual(second.pulls, first.pulls);

    // others make one on top of the branch
    await propose("v0.2.1");
    const third = github();
    assert.deepEqual(third.writes, ["PATCH pulls/1", "POST graphql", "PATCH pulls/1"]);
    assert.deepEqual(third.commits[third.branches["snapshot/v0.2"]], {
      ...(await version("v0.1.0")),
      ...(await version("v0.2.1")),
    });
    const [{ title, body }] = third.pulls;
    assert.equal(title, "feat: add v0.2 of the documentation, from v0.2.1");
    assert.match(body, /^Above\.\n\n<!--.*`v0\.2\.1`.*-->\n\nBelow\.$/s);
    assert.equal(body.match(/\| Ref \|/g)?.length, 1);
  });

  it("is not opened for a version that is published as it is", async () => {
    const { propose, github } = docs(await version("v0.2.0"));
    const { status, stdout } = await propose("v0.2.0");
    assert.equal(status, 0);
    assert.match(stdout, /^bundles\/v0\.2 is what v0\.2\.0 exports already/);
    assert.deepEqual(github().writes, []);
  });

  it("is not opened for a ref that is no release", async () => {
    const { propose, github } = docs({});
    const { status, stderr } = await propose("main");
    assert.equal(status, 1);
    assert.match(stderr, /main is not the tag of a release/);
    assert.deepEqual(github().writes, []);
  });
});

/** The routes that a description lists, by what became of the pages. */
function lists(body: string): Record<string, string[]> {
  const found = body.matchAll(/^### Pages (\w+): (\d+)\n\n((?:- .*\n)*)/gm);
  return Object.fromEntries(
    [...found].map(([, what, count, list]) => {
      const routes = [...list.matchAll(/^- `(.*)`$/gm)].map(([, route]) => route);
      assert.equal(routes.length, Number(count));
      return [what, routes];
    }),
  );
}

describe("the version before one", () => {
  it("is itself where it is published, or the last below it, by number", () => {
    const published = ["v0.10", "v0.9", "v1.0", "v0.2", "next", "README.md"];
    assert.equal(previousVersion("v0.9", published), "v0.9");
    assert.equal(previousVersion("v0.11", published), "v0.10");
    assert.equal(previousVersion("v0.10", ["v0.9", "v0.2"]), "v0.9");
    assert.equal(previousVersion("v2.0", published), "v1.0");
    assert.equal(previousVersion("v0.1", published), null);
  });
});
