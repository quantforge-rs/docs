import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { type Folder, findProjection, type Item } from "fumadocs-core/page-tree";
import { loader, type VirtualFile } from "fumadocs-core/source";
import { buildBundle } from "../exporter/bundle.ts";
import { type Files, readFiles, siteContent } from "../lib/content.ts";
import { nav, repository } from "./repository.ts";

/** The bundle of a repository with one commit, as `main` or as the release of a tag. */
async function bundle(files: Record<string, string>, tag?: string): Promise<Files> {
  return (await buildBundle(repository([files], tag), tag ?? "main")).files;
}

const command = { path: "quantforge data", summary: "", usage: [], arguments: [] };
const main = await bundle({
  "README.md": "# QuantForge\n",
  "docs/adr/README.md": "# Decisions\n",
  "docs/adr/0001.md": "# The first\n",
  "docs/start.md": "# Start\n",
  "docs/cli.json": JSON.stringify({ format: 1, commands: [command] }),
  "docs/nav.toml": nav(
    "docs/start.md",
    "docs/adr/README.md",
    "docs/adr/0001.md",
    "docs/cli.json",
  ),
});
const release = (tag: string) =>
  bundle({ "README.md": "# QuantForge\n\n## Install\n", "docs/start.md": "# A\n" }, tag);
const [ten, two] = [await release("v0.10.0"), await release("v0.2.1")];

describe("the content of the site", () => {
  const content = siteContent([two, main, ten]);
  const meta = (path: string) => JSON.parse(content.get(path) ?? "null");

  it("has a root folder for each version: next, then the releases, newest first", () => {
    const { pages } = meta("meta.json");
    assert.deepEqual(pages, ["next", "v0.10", "v0.2"]);
    assert.deepEqual(
      pages.map((version: string) => {
        const { title, description, root } = meta(`${version}/meta.json`);
        return [title, description, root];
      }),
      [
        ["next", "Unreleased", true],
        ["v0.10", "Latest release", true],
        ["v0.2", "Earlier release", true],
      ],
    );
  });

  it("has the pages of a bundle as they are, in the order of its navigation", () => {
    assert.deepEqual(meta("next/meta.json").pages, [
      "---All---",
      "start.md",
      "adr.md",
      "adr/0001.md",
      "cli",
    ]);
    assert.equal(content.get("next/adr/0001.md"), main.get("pages/adr/0001.md"));
    assert.deepEqual(meta("next/cli/meta.json"), {
      title: "CLI reference",
      pages: ["data.md"],
    });
  });

  it("gives the page of a command the source of its data", () => {
    const cli = JSON.parse(main.get("cli.json") ?? "");
    const page = content.get("next/cli/data.md") ?? "";
    assert.ok(
      page.startsWith(
        `---\ntitle: "quantforge data"\ndescription: ""\nsource: "docs/cli.json"\ncommit: "${cli.commit}"\nupdated: "${cli.updated}"\n---\n\n# quantforge data\n`,
      ),
      page,
    );
  });

  it("lets the switcher find a page in another version, and only where it is", () => {
    const files = [...content].map(
      ([path, text]): VirtualFile =>
        path.endsWith(".json")
          ? { type: "meta", path, data: JSON.parse(text) }
          : { type: "page", path, data: { title: path } },
    );
    const source = loader({ source: { files }, baseUrl: "/" });
    const roots = source.getPageTree().children as Folder[];
    const [next, latest, first] = roots;
    assert.deepEqual(
      roots.map(({ root, name }) => [root, name]),
      [
        [true, "next"],
        [true, "v0.10"],
        [true, "v0.2"],
      ],
    );
    const pages = (folder: Folder) =>
      folder.children.flatMap((node): Item[] => {
        if (node.type === "folder") return node.index ? [node.index, ...pages(node)] : [];
        return node.type === "page" ? [node] : [];
      });
    const inOther = (from: Folder, to: Folder) =>
      pages(from).map((page) => [page.url, findProjection(from, to, page)?.url]);
    assert.deepEqual(inOther(next, latest), [
      ["/next/start", "/v0.10/start"],
      ["/next/adr", undefined],
      ["/next/adr/0001", undefined],
      ["/next/cli", undefined],
      ["/next/cli/data", undefined],
    ]);
    assert.deepEqual(inOther(latest, first), [
      ["/v0.10", "/v0.2"],
      ["/v0.10/guide/install", "/v0.2/guide/install"],
      ["/v0.10/start", "/v0.2/start"],
    ]);
  });

  it("refuses a bundle of a format it does not know", () => {
    const manifest = (main.get("manifest.json") ?? "").replace(
      '"format": 1',
      '"format": 2',
    );
    const newer = new Map(main).set("manifest.json", manifest);
    assert.throws(() => siteContent([newer]), /a bundle is of format 2, not of 1/);
  });

  it("refuses a bundle with a file changed, added or taken away", () => {
    const changed = new Map(two).set("pages/start.md", "# Changed\n");
    const added = new Map(two).set("pages/new.md", "# New\n");
    const less = new Map(two);
    less.delete("pages/start.md");
    for (const [files, path] of [
      [changed, "start"],
      [added, "new"],
      [less, "start"],
    ] as const) {
      const reason = new RegExp(`^Error: pages/${path}.md of v0.2 is not the one`);
      assert.throws(() => siteContent([files]), reason);
    }
  });

  it("refuses two bundles of one version", () => {
    assert.throws(() => siteContent([two, two]), /two bundles or pages are at v0.2/);
  });
});

describe("the releases in versions/", () => {
  const versions = join(import.meta.dirname, "../versions");
  const names = readdirSync(versions).filter((name) => name !== "next");

  it("are found", () => {
    assert.ok(names.length > 0);
  });

  for (const name of names) {
    it(`${name} is a whole bundle of its own version`, () => {
      const content = siteContent([readFiles(join(versions, name))]);
      assert.ok(content.has(`${name}/meta.json`));
    });
  }
});
