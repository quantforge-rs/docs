import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, it } from "node:test";
import { buildBundle, sha256 } from "../exporter/bundle.ts";
import {
  bundleProblems,
  externalLinks,
  readPages,
  redirectProblems,
} from "../lib/checks.ts";
import { type Files, readFiles } from "../lib/content.ts";
import { nav, repository, temporary, write } from "./repository.ts";

const root = join(import.meta.dirname, "..");
const command = {
  path: "quantforge data",
  summary: "Reads `data`.",
  usage: [],
  arguments: [{ long: "--all", help: "All.", possible_values: [], global: true }],
};
const { commit, files: sound } = await buildBundle(
  repository(
    [
      {
        "README.md": "# QuantForge\n",
        "src/lib.rs": "//! QuantForge\n",
        "docs/a.md":
          "# A\n\nSee [B](b.md#two), [below](#part), [the code](../src/lib.rs),\n[the reference](cli.json) and <https://example.com/a#b>.\n\n## Part\n",
        "docs/b.md":
          "# B\n\n## Two\n\n![A picture](https://example.com/b.png) and [a page][a].\n\n[a]: https://example.com/a\n",
        "docs/cli.json": JSON.stringify({
          format: 1,
          commands: [{ ...command, path: "quantforge" }, command],
        }),
        "docs/nav.toml": nav("docs/a.md", "docs/b.md", "docs/cli.json"),
      },
    ],
    "v0.3.0",
  ),
  "v0.3.0",
);

/** The bundle with other files, and a manifest that is right about them. */
function changed(changes: Record<string, (text: string) => string | null>): Files {
  const files = new Map(sound);
  for (const [path, change] of Object.entries(changes)) {
    const text = change(files.get(path) ?? "");
    if (text === null) files.delete(path);
    else files.set(path, text);
  }
  const manifest = JSON.parse(files.get("manifest.json") ?? "");
  files.delete("manifest.json");
  manifest.files = Object.fromEntries(
    [...files].map(([path, text]) => [path, sha256(text)]),
  );
  return files.set("manifest.json", JSON.stringify(manifest));
}

const added = (text: string) => (page: string) => `${page}\n${text}\n`;

describe("the checks of a bundle", () => {
  it("find nothing in one that the exporter made", () => {
    assert.deepEqual(bundleProblems(sound), []);
    assert.deepEqual(
      [...readPages(sound).keys()].sort(),
      ["/v0.3/a", "/v0.3/b", "/v0.3/cli", "/v0.3/cli/data"].sort(),
    );
  });

  for (const [what, link, reason] of [
    ["an anchor of another page", "/v0.3/b#tow", "leads to #tow, which /v0.3/b does not"],
    ["an anchor with a second #", "#part#x", "leads to #part#x, which /v0.3/a does not"],
    ["an anchor of its own page", "#tow", "leads to #tow, which /v0.3/a does not have"],
    ["an anchor of a command", "/v0.3/cli/data#x", "leads to #x, which /v0.3/cli/data"],
    ["a page", "/v0.3/c", "leads to /v0.3/c, which is no page of v0.3"],
    ["a command", "/v0.3/cli/no", "leads to /v0.3/cli/no, which is no page of v0.3"],
    ["a page of another version", "/v0.2/a", "leads to /v0.2/a, which is no page of"],
    ["a page by a relative path", "b.md", "is relative"],
  ]) {
    it(`find a link to ${what} that is not there, with its line`, () => {
      for (const written of [`[x](${link})`, `[x][y]\n\n[y]: ${link}`]) {
        const files = changed({ "pages/a.md": added(written) });
        const lines = files.get("pages/a.md")?.split("\n") ?? [];
        const line = lines.findLastIndex((text) => text.includes(link)) + 1;
        const [problem, ...more] = bundleProblems(files);
        assert.deepEqual(more, []);
        assert.ok(
          problem.startsWith(`pages/a.md:${line}: the link ${link} ${reason}`),
          problem,
        );
      }
    });
  }

  it("take an anchor and a command that are there, and an address in its encoded form", () => {
    const links = "[x](/v0.3/cli/data) [y](/v0.3/cli#global-options) [z](#%70art)";
    const files = changed({ "pages/a.md": added(links) });
    assert.deepEqual(bundleProblems(files), []);
  });

  it("find a page that the navigation does not lead to", () => {
    const files = changed({ "pages/c.md": () => "---\ntitle: C\n---\n\n# C\n" });
    assert.deepEqual(bundleProblems(files), [
      "pages/c.md: the navigation does not lead to it",
    ]);
  });

  it("find a page that the navigation has and the bundle does not", () => {
    const [problem] = bundleProblems(changed({ "pages/b.md": () => null }));
    assert.equal(problem, "nav.json: lists pages/b.md, which is not there");
  });

  it("find a page that the navigation has at another address than the site", () => {
    const files = changed({
      "nav.json": (text) => text.replace('"/v0.3/b"', '"/v0.3/bb"'),
    });
    assert.deepEqual(bundleProblems(files), [
      "nav.json: lists pages/b.md at /v0.3/bb, and the site has it at /v0.3/b",
    ]);
  });

  it("find outside an address without a scheme, and a ref that only starts as the commit", () => {
    const [pinned, other] = ["", "-typo"].map(
      (ending) =>
        `https://github.com/quantforge-rs/quantforge/blob/${commit}${ending}/README.md`,
    );
    const links = `[x](//example.com/x#y) [y](${pinned}) [z](${other})`;
    const found = externalLinks(changed({ "pages/a.md": added(links) }));
    assert.ok(found.has("https://example.com/x"));
    assert.ok(found.has(other));
    assert.ok(!found.has(pinned));
  });

  it("find what lies outside, each address once, and not the code at the commit", () => {
    assert.ok(sound.get("pages/a.md")?.includes(`/blob/${commit}/src/lib.rs`));
    const found = [...externalLinks(sound)].map(([address, places]) => [
      address,
      places.map((place) => place.replace(/:\d+$/, "")),
    ]);
    assert.deepEqual(found.sort(), [
      ["https://example.com/a", ["pages/a.md", "pages/b.md"]],
      ["https://example.com/b.png", ["pages/b.md"]],
    ]);
  });
});

describe("the checks of the redirects", () => {
  const routes = new Map([
    ["v0.2", new Set(["/v0.2", "/v0.2/old"])],
    ["v0.3", new Set(["/v0.3/a", "/v0.3/b"])],
  ]);
  const problems = (from: string, to: unknown) =>
    redirectProblems({ [from]: to }, routes);

  it("take one from a page that is gone to a page of its version", () => {
    assert.deepEqual(problems("/v0.3/guide/old", "/v0.3/a"), []);
  });

  for (const [what, from, to, reason] of [
    ["to a page that is not there", "/v0.3/old", "/v0.3/c", "leads to /v0.3/c, which is"],
    ["to another version", "/v0.3/old", "/v0.2/old", "leads to /v0.2/old, which is no"],
    ["to a second redirect", "/v0.3/old", "/v0.3/older", "leads to /v0.3/older, which"],
    ["to no text", "/v0.3/old", null, "leads to null, which is no page of v0.3"],
    ["over a page", "/v0.3/b", "/v0.3/a", "is a page, which the redirect would hide"],
    ["of no version here", "/v0.4/old", "/v0.4/a", "is in v0.4, which is no version"],
    ["of a version itself", "/v0.3", "/v0.3/a", "is no route of a page"],
    // the Markdown of a page, and what lists the pages, are at such addresses
    ["of the Markdown of a page", "/v0.3/a.md", "/v0.3/b", "is no route of a page"],
    ["of a text for tools", "/v0.3/llms.txt", "/v0.3/b", "is no route of a page"],
    ["with a pattern", "/v0.3/:path*", "/v0.3/a", "is no route of a page"],
    // Next.js would match the page it leads to with it, and send a reader round in circles
    ["that differs in its case alone", "/v0.3/A", "/v0.3/a", "is no route of a page"],
  ] as const) {
    it(`refuse one ${what}`, () => {
      const [problem, ...more] = problems(from, to);
      assert.deepEqual(more, []);
      assert.ok(problem.startsWith(`redirects.json: ${from} ${reason}`), problem);
    });
  }
});

describe("pnpm check:bundles", () => {
  function check(bundles: Record<string, Files>) {
    const checkout = temporary();
    for (const [name, files] of Object.entries(bundles))
      write(join(checkout, "bundles", name), Object.fromEntries(files));
    const script = join(root, "scripts/check-bundles.ts");
    return spawnSync(process.execPath, [script], { cwd: checkout, encoding: "utf8" });
  }

  it("passes where every version is sound", () => {
    const { status, stdout, stderr } = check({ "v0.3": sound });
    assert.equal(status, 0, stderr);
    assert.match(stdout, /^bundles\/v0\.3: 4 pages, 0 to fix, in \d+\.\d s\n$/);
  });

  it("fails on an anchor that is broken, and names its file and line", () => {
    const broken = changed({ "pages/a.md": (page) => page.replace("b#two", "b#tow") });
    const { status, stderr } = check({ "v0.3": broken });
    assert.equal(status, 1);
    assert.equal(
      stderr,
      "bundles/v0.3/pages/a.md:11: the link /v0.3/b#tow leads to #tow, which /v0.3/b does not have\n",
    );
  });

  it("fails on a bundle that was edited, and checks the others all the same", () => {
    const edited = new Map(sound).set("pages/a.md", "# A\n");
    const broken = changed({ "pages/b.md": added("[x](#no)") });
    const { status, stderr } = check({ next: edited, "v0.3": broken });
    assert.equal(status, 1);
    assert.match(stderr, /^bundles\/next: pages\/a\.md of v0\.3 is not the one of its/m);
    assert.match(stderr, /^bundles\/v0\.3\/pages\/b\.md:\d+: the link #no leads to #no/m);
  });
});

describe("the sample pages of the gate", () => {
  it("pass the checks too", () => {
    assert.deepEqual(bundleProblems(readFiles(join(root, "fixtures/bundle"))), []);
  });
});
