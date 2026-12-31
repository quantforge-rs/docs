import assert from "node:assert/strict";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { buildBundle } from "../exporter/bundle.ts";
import { FROM, names, TO, writtenByPeople } from "../exporter/description.ts";
import { runScript } from "./github.ts";
import { git, nav, repository, write } from "./repository.ts";

type Tree = Record<string, string>;

const cli = (...paths: string[]) =>
  JSON.stringify({ format: 1, commands: paths.map((path) => ({ path })) });

/** What a release has: its pages, and the commands of its reference. */
function release(pages: string[], commands: string[]): Tree {
  const unlisted = pages.includes("docs/b.md")
    ? "exclude = []\n"
    : 'exclude = [{ file = "docs/b.md", reason = "a plan" }]\n';
  return {
    "README.md": "# QuantForge\n",
    "docs/a.md": "# A\n",
    "docs/b.md": "# B\n",
    "docs/cli.json": cli("quantforge", ...commands),
    "docs/nav.toml": nav(...pages, "docs/cli.json").replace("exclude = []\n", unlisted),
  };
}

/** 0.2.1 and 0.4.0 take `b` and a command away, and 0.3.0 the page of the version itself. */
const [all, less] = [["quantforge data", "quantforge data sync"], ["quantforge data"]];
const quantforge = repository([
  release(["QuantForge", "docs/a.md", "docs/b.md"], all),
  release(["QuantForge", "docs/a.md"], less),
  release(["docs/a.md", "docs/b.md"], all),
  release(["docs/a.md"], less),
]);
["v0.2.0", "v0.2.1", "v0.3.0", "v0.4.0"].forEach((tag, i) => {
  git(quantforge, "tag", tag, `main~${3 - i}`);
});

async function version(tag: string): Promise<Tree> {
  const { files, version } = await buildBundle(quantforge, tag);
  return Object.fromEntries(
    [...files].map(([path, text]) => [`bundles/${version}/${path}`, text]),
  );
}
const [two, patch, three, four] = await Promise.all(
  ["v0.2.0", "v0.2.1", "v0.3.0", "v0.4.0"].map(version),
);

const redirects = (entries: Tree) => ({ "redirects.json": JSON.stringify(entries) });
const PULL = "GET repos/quantforge-rs/docs/pulls/7";

/** Checks a commit that has `after` in place of `before`, under a description if it is read. */
function check(before: Tree, after: Tree, description?: string | null) {
  const checkout = repository([before]);
  for (const path of ["bundles", "redirects.json"])
    rmSync(join(checkout, path), { recursive: true, force: true });
  write(checkout, after);
  git(checkout, "add", "--all");
  git(checkout, "commit", "--quiet", "--allow-empty", "--message", "a change");
  const answers = description === undefined ? {} : { [PULL]: { body: description } };
  const env = { PULL_REQUEST: "7" };
  return runScript(["removed-pages.ts", "HEAD^1"], answers, { checkout, env });
}

const gone = (stderr: string) =>
  [...stderr.matchAll(/^(\S+) is gone, and redirects\.json has no (\S+)$/gm)].map(
    ([, route, now]) => [route, now],
  );

describe("the check of the pages that a release would lose", () => {
  it("passes, and does not ask for the description, where none is gone", () => {
    for (const [before, after] of [
      [two, two],
      [two, { ...two, "README.md": "# Docs\n" }],
      [{ "bundles/README.md": "" }, two],
    ]) {
      const { status, stderr } = check(before, after);
      assert.equal(status, 0, stderr);
    }
  });

  it("fails for each page that a patch takes from its version, a command's too", () => {
    const { status, stderr } = check(two, patch, null);
    assert.equal(status, 1);
    assert.deepEqual(gone(stderr), [
      ["/v0.2/b", "/v0.2/b"],
      ["/v0.2/cli/data/sync", "/v0.2/cli/data/sync"],
    ]);
  });

  it("compares a new version with the last one before it", () => {
    // the address of a version is there without a page of its own too
    assert.equal(check(two, { ...two, ...three }).status, 0);

    const published = { ...patch, ...three };
    const { status, stderr } = check(published, { ...published, ...four }, "");
    assert.equal(status, 1);
    assert.deepEqual(gone(stderr), [
      ["/v0.3/b", "/v0.4/b"],
      ["/v0.3/cli/data/sync", "/v0.4/cli/data/sync"],
    ]);
  });

  it("takes a redirect within the version for each page", () => {
    const both = { "/v0.2/b": "/v0.2/a", "/v0.2/cli/data/sync": "/v0.2/cli/data" };
    const { status, stdout, stderr } = check(two, { ...patch, ...redirects(both) });
    assert.equal(status, 0, stderr);
    assert.match(
      stdout,
      /^pages removed: 2, with a redirect: 2, named in the desc.*: 0$/m,
    );
  });

  it("takes a line of the description that names a page, beside a redirect of another", () => {
    const after = { ...patch, ...redirects({ "/v0.2/b": "/v0.2/a" }) };
    const line = "The command is gone: `/v0.2/cli/data/sync`.";
    const { status, stdout, stderr } = check(two, after, `Above.\n\n${line}\n`);
    assert.equal(status, 0, stderr);
    assert.match(
      stdout,
      /^pages removed: 2, with a redirect: 1, named in the desc.*: 1$/m,
    );
  });

  it("does not take the list that snapshot writes, or what CodeRabbit does", () => {
    const list = "- `/v0.2/b`\n- `/v0.2/cli/data/sync`";
    const rabbit = `<!-- This is an auto-generated comment: release notes by coderabbit.ai -->\n${list}\n<!-- end of auto-generated comment: release notes by coderabbit.ai -->`;
    const written = `${FROM}\n${list}\n${TO}\n\n${rabbit}\n\n<!-- ${list} -->`;
    assert.equal(gone(check(two, patch, written).stderr).length, 2);
    assert.equal(check(two, patch, `${written}\n\n${list}`).status, 0);
    // a comment that is never closed hides the rest, and one within a line is text
    assert.equal(gone(check(two, patch, `${written}\n\n<!--\n${list}`).stderr).length, 2);
    assert.equal(check(two, patch, `Gone <!-- so:\n\n${list}`).status, 0);
  });

  it("fails where an address that a redirect answered at has none any more", () => {
    const before = {
      ...patch,
      ...redirects({ "/v0.2/b": "/v0.2/a", "/next/b": "/next/a" }),
    };
    assert.deepEqual(gone(check(before, { ...patch, ...redirects({}) }, "").stderr), [
      ["/v0.2/b", "/v0.2/b"],
    ]);
    // a later patch has the page again
    assert.equal(check(before, { ...two, ...redirects({}) }).status, 0);
  });

  it("fails for every page of a version that is taken away", () => {
    const { status, stderr } = check({ ...two, ...three }, three, "");
    assert.equal(status, 1);
    assert.deepEqual(
      gone(stderr)
        .map(([route]) => route)
        .sort(),
      [
        "/v0.2",
        "/v0.2/a",
        "/v0.2/b",
        "/v0.2/cli",
        "/v0.2/cli/data",
        "/v0.2/cli/data/sync",
      ],
    );
  });

  it("fails where GitHub does not give the description", () => {
    const { status, stderr } = check(two, patch);
    assert.equal(status, 1);
    assert.match(stderr, /no answer to GET .*\/pulls\/7/);
  });
});

describe("a route in a text", () => {
  it("is not found in a longer one that starts with it", () => {
    for (const text of ["`/v0.2/a`", "/v0.2/a.", "See /v0.2/a, or", "docs.rs/v0.2/a\n"])
      assert.ok(names(text, "/v0.2/a"), text);
    for (const text of ["`/v0.2/a-b`", "/v0.2/a/b", "/v0.2/ab", "/v0.2/a.b", "/v0.2"])
      assert.ok(!names(text, "/v0.2/a"), text);
    assert.ok(names("/v0.2/a/b and /v0.2/a", "/v0.2/a"));
  });

  it("is what people wrote, where the marks of snapshot are not whole", () => {
    assert.equal(writtenByPeople(`${TO} a ${FROM} b`).replaceAll(" ", ""), "ab");
  });
});
