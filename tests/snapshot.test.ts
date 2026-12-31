import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
} from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { EXPORTER, sha256 } from "../exporter/bundle.ts";
import { git, nav, repository, temporary, write } from "./repository.ts";

const command = join(import.meta.dirname, "../exporter/snapshot.ts");

interface Options {
  cwd?: string;
  env?: Record<string, string>;
  node?: string[];
}

function snapshot(args: string[], { cwd, env, node = [] }: Options = {}) {
  return spawnSync(process.execPath, [...node, command, ...args], {
    cwd,
    env: { ...process.env, ...env },
    encoding: "utf8",
  });
}

function read(directory: string): Map<string, string> {
  const entries = readdirSync(directory, { recursive: true, withFileTypes: true });
  const paths = entries
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
  return new Map(
    paths
      .sort()
      .map((path) => [path.slice(directory.length + 1), readFileSync(path, "utf8")]),
  );
}

/** A release with something of everything a bundle is made from. */
function release(): string {
  return repository(
    [
      {
        "README.md":
          "# QuantForge\n\n## 🚀 Start\n\nSee [A](docs/a.md#two), or [below](#more).\n\n### More\n",
        "docs/a.md":
          "# A\n\nPass `<REMOTE>`, or <REMOTE>.\n\n<!-- a note -->\n\n## Two\n",
        "CHANGELOG.md":
          "# Changelog\n\n## [Unreleased]\n\n## [0.3.0]\n\n- [lib](src/lib.rs)\n",
        "RELEASE.md": "# Release\n",
        "src/lib.rs": "//! QuantForge\n",
        "docs/cli.json": '{ "format": 1, "commands": [{ "path": "quantforge" }] }\n',
        "docs/nav.toml": nav("🚀 Start", "docs/a.md", "CHANGELOG.md", "docs/cli.json"),
      },
      { "docs/a.md": "# A\n\nPass <REMOTE>, or {none}.\n\n## Two\n" },
    ],
    "v0.3.0",
  );
}

describe("snapshot", () => {
  it("gives the same bytes for a ref, wherever and whenever it runs", () => {
    const repo = release();
    const [first, second] = [temporary(), temporary()];
    const one = snapshot(["--ref", "v0.3.0", "--out", first, "--repo", repo]);
    assert.equal(one.status, 0, one.stderr);

    // another clone, left dirty, in another place, time zone, language and year
    const clone = join(temporary(), "clone");
    git(repo, "clone", "--quiet", repo, clone);
    git(clone, "checkout", "--quiet", "--detach", "HEAD~1");
    write(clone, { "docs/a.md": "# Changed\n", "docs/new.md": "# New\n" });
    const clock =
      "data:text/javascript,const D=Date;globalThis.Date=class extends D{constructor(...a){super(...(a.length?a:[0]))}static now(){return 0}}";
    const two = snapshot(["--ref", "v0.3.0", "--out", ".", "--repo", clone], {
      cwd: second,
      env: { TZ: "Pacific/Auckland", LC_ALL: "tr_TR.UTF-8", GIT_DIR: "/nowhere" },
      node: ["--import", clock],
    });
    assert.equal(two.status, 0, two.stderr);

    assert.equal(two.stdout, one.stdout);
    assert.deepEqual(read(second), read(first));
    assert.ok(read(first).size > 5);
  });

  it("gives the bytes that belong to the exporter's version", () => {
    const out = temporary();
    snapshot(["--ref", "v0.3.0", "--out", out, "--repo", release()]);
    const manifest = read(out).get("manifest.json") ?? "";
    assert.deepEqual(
      { exporter: EXPORTER, manifest: sha256(manifest) },
      {
        exporter: 2,
        manifest: "214718e3eda834ab1d2f4dc0c20633f47252d89ef53449fc4b4a13c0ade677b0",
      },
      "a ref is exported to other bytes than before: raise EXPORTER, then write both here",
    );
  });

  it("reports the pages, the words, the links it changed and what it leaves out", () => {
    const repo = release();
    const out = temporary();
    const { stdout } = snapshot(["--ref", "v0.3.0", "--out", out, "--repo", repo]);
    assert.equal(
      stdout,
      `ref: v0.3.0
commit: ${git(repo, "rev-parse", "main").trim()}
version: v0.3
pages: 3
words: 15
links rewritten to pages: 1
links pinned to GitHub: 1
manifest: sha256 ${sha256(read(out).get("manifest.json") ?? "")}
excluded: 2
  RELEASE.md: outside docs/, and the navigation does not list it
  README.md, "QuantForge": the navigation does not list it
`,
    );
  });

  it("fetches nothing that the clone lacks", () => {
    const repo = release();
    git(repo, "config", "uploadpack.allowFilter", "true");
    const clone = join(temporary(), "clone");
    git(
      repo,
      "clone",
      "--quiet",
      "--no-checkout",
      "--filter=blob:none",
      `file://${repo}`,
      clone,
    );
    const out = temporary();
    const { status, stderr } = snapshot([
      "--ref",
      "v0.3.0",
      "--out",
      out,
      "--repo",
      clone,
    ]);
    assert.equal(status, 1);
    assert.match(stderr, /git cannot read/);
    assert.deepEqual(readdirSync(out), []);
  });

  it("refuses a shallow clone, which knows no page's last change", () => {
    const clone = join(temporary(), "clone");
    git(temporary(), "clone", "--quiet", "--depth=1", `file://${release()}`, clone);
    const { status, stderr } = snapshot([
      "--ref",
      "v0.3.0",
      "--out",
      temporary(),
      "--repo",
      clone,
    ]);
    assert.equal(status, 1);
    assert.match(stderr, /is a shallow clone/);
  });

  it("replaces a bundle, and nothing that is not one", () => {
    const repo = release();
    const out = join(temporary(), "new/v0.3");
    const run = () => snapshot(["--ref", "v0.3.0", "--out", out, "--repo", repo]);
    assert.equal(run().status, 0);
    const first = read(out);
    write(out, { "pages/gone.md": "# Of an earlier export\n" });
    assert.equal(run().status, 0);
    assert.deepEqual(read(out), first);

    write(out, { "notes.txt": "mine" });
    const refused = run();
    assert.equal(refused.status, 1);
    assert.match(refused.stderr, /holds something else than a bundle/);
    assert.equal(readFileSync(join(out, "notes.txt"), "utf8"), "mine");

    rmSync(out, { recursive: true });
    mkdirSync(join(out, "pages"), { recursive: true });
    assert.equal(run().status, 1);
  });

  it("writes nothing where the export fails, and names every place", () => {
    const repo = repository([
      { "README.md": "# QuantForge\n\n[x](a.md)\n\n[x](b.md)\n" },
    ]);
    const out = join(temporary(), "out");
    const { status, stderr } = snapshot(["--ref", "main", "--out", out, "--repo", repo]);
    assert.equal(status, 1);
    assert.equal(
      stderr,
      "README.md:3: the link a.md leads to a.md, which is not there\n" +
        "README.md:5: the link b.md leads to b.md, which is not there\n" +
        "\nmain was not exported: 2 to fix\n",
    );
    assert.ok(!existsSync(out));
  });

  it("says what is wrong with a ref, a clone or an option", () => {
    const repo = release();
    const run = (...args: string[]) => {
      const { status, stderr } = snapshot(["--out", join(repo, "out"), ...args]);
      return `${status} ${stderr}`;
    };
    assert.match(run("--ref", "v9", "--repo", repo), /^1 .* has no ref v9\n/);
    assert.match(run("--ref=--all", "--repo", repo), /^1 .* has no ref --all\n/);
    assert.match(run("--ref", "main", "--repo", temporary()), /^1 git cannot read /);
    assert.match(run(), /^2 Usage: /);
    assert.match(run("--ref", "main", "--check"), /^2 Unknown option '--check'/);
  });

  it("puts a release in its version's place under bundles/, and no other ref", () => {
    const [repo, cwd] = [release(), temporary()];
    assert.equal(snapshot(["--ref", "v0.3.0", "--repo", repo], { cwd }).status, 0);
    assert.deepEqual(readdirSync(join(cwd, "bundles")), ["v0.3"]);
    const manifest = read(join(cwd, "bundles/v0.3")).get("manifest.json") ?? "";
    assert.equal(JSON.parse(manifest).ref, "v0.3.0");

    const { status, stderr } = snapshot(["--ref", "main", "--repo", repo], { cwd });
    assert.equal(status, 1);
    assert.match(stderr, /^main is not the tag of a release/);
    assert.deepEqual(readdirSync(join(cwd, "bundles")), ["v0.3"]);
  });
});

describe("snapshot --verify", () => {
  const verify = (repo: string, cwd: string, ref = "v0.3.0") => {
    const { status, stdout } = snapshot(["--ref", ref, "--verify", "--repo", repo], {
      cwd,
    });
    return { status, stdout };
  };

  it("passes where the committed files are what the tag exports", () => {
    const [repo, cwd] = [release(), temporary()];
    snapshot(["--ref", "v0.3.0", "--repo", repo], { cwd });
    assert.deepEqual(verify(repo, cwd), {
      status: 0,
      stdout: "bundles/v0.3 is what v0.3.0 exports: 6 files\n",
    });
  });

  it("fails where they are not, names every file that differs and changes none", () => {
    const [repo, cwd] = [release(), temporary()];
    const bundle = join(cwd, "bundles/v0.3");
    snapshot(["--ref", "v0.3.0", "--repo", repo], { cwd });
    write(bundle, { "pages/a.md": "# A\n", "pages/z/mine.md": "# Mine\n" });
    rmSync(join(bundle, "nav.json"));
    const before = read(bundle);
    assert.deepEqual(verify(repo, cwd), {
      status: 1,
      stdout: `bundles/v0.3 is not what v0.3.0 exports:
  missing: nav.json
  differs: pages/a.md
  not exported: pages/z/mine.md
`,
    });
    assert.deepEqual(read(bundle), before);
  });

  it("fails where another patch of the version is committed, or none is", () => {
    const [repo, cwd] = [release(), temporary()];
    assert.equal(verify(repo, cwd).status, 1);
    assert.ok(!existsSync(join(cwd, "bundles")));

    snapshot(["--ref", "v0.3.0", "--repo", repo], { cwd });
    const changelog = "# Changelog\n\n## [0.3.1]\n\n- A fix.\n\n## [0.3.0]\n";
    write(repo, { "CHANGELOG.md": changelog });
    git(repo, "commit", "--quiet", "--all", "--message", "0.3.1");
    git(repo, "tag", "v0.3.1");
    const { status, stdout } = verify(repo, cwd, "v0.3.1");
    assert.equal(status, 1);
    assert.match(
      stdout,
      /^ {2}differs: manifest\.json\n {2}differs: pages\/changelog\.md$/m,
    );
  });

  it("fails where a symbolic link is added, or stands for a file", () => {
    const [repo, cwd] = [release(), temporary()];
    const bundle = join(cwd, "bundles/v0.3");
    snapshot(["--ref", "v0.3.0", "--repo", repo], { cwd });
    symlinkSync("pages", join(bundle, "more"));
    write(cwd, { "a.md": readFileSync(join(bundle, "pages/a.md"), "utf8") });
    rmSync(join(bundle, "pages/a.md"));
    symlinkSync("../../../a.md", join(bundle, "pages/a.md"));
    const { status, stdout } = verify(repo, cwd);
    assert.equal(status, 1);
    assert.match(stdout, /:\n {2}not exported: more\n {2}differs: pages\/a\.md\n$/);
  });
});

describe("snapshot --verify without a ref", () => {
  const verify = (repo: string, cwd: string) => {
    const { status, stdout } = snapshot(["--verify", "--repo", repo], { cwd });
    return { status, stdout };
  };

  it("passes where there is no version, and where every one is what its tag exports", () => {
    const [repo, cwd] = [release(), temporary()];
    assert.deepEqual(verify(repo, cwd), { status: 0, stdout: "versions: 0\n" });

    snapshot(["--ref", "v0.3.0", "--repo", repo], { cwd });
    snapshot(["--ref", "main", "--out", "bundles/next", "--repo", repo], { cwd });
    assert.deepEqual(verify(repo, cwd), {
      status: 0,
      stdout: "versions: 1\nbundles/v0.3 is what v0.3.0 exports: 6 files\n",
    });
  });

  it("fails for a version without its manifest or with another's, and compares the rest", () => {
    const [repo, cwd] = [release(), temporary()];
    snapshot(["--ref", "v0.3.0", "--repo", repo], { cwd });
    const bundles = join(cwd, "bundles");
    // a whole bundle in the place of another version, one without its manifest, and one
    // whose tag is gone
    cpSync(join(bundles, "v0.3"), join(bundles, "v0.1"), { recursive: true });
    cpSync(join(bundles, "v0.3"), join(bundles, "v0.2"), { recursive: true });
    rmSync(join(bundles, "v0.2/manifest.json"));
    write(join(bundles, "v0.0"), { "manifest.json": '{ "ref": "v0.0.1" }\n' });
    assert.deepEqual(verify(repo, cwd), {
      status: 1,
      stdout: `versions: 4
bundles/v0.1 is made from v0.3.0, which is no release of v0.1
bundles/v0.2 has no manifest.json that names its ref
bundles/v0.3 is what v0.3.0 exports: 6 files
`,
    });
  });
});
