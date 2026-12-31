import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { FORMAT, sha256 } from "../exporter/bundle.ts";
import type { CliReference } from "../exporter/cli-reference.ts";
import { cliPages } from "./cli-pages.ts";

/** The text of each file of a directory, by its path in it. */
export type Files = Map<string, string>;

export function readFiles(directory: string): Files {
  const files = readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name));
  return new Map(
    files.map((file) => [file.slice(directory.length + 1), readFileSync(file, "utf8")]),
  );
}

interface Bundle {
  version: string;
  sections: { title: string; pages: { title: string; route: string; file: string }[] }[];
  cli: CliReference;
  files: Files;
}

/**
 * What Fumadocs makes the site of: a folder for each bundle, whose `meta.json` makes it a
 * root and holds its navigation, and the pages of its CLI reference beside its own.
 */
export function siteContent(bundles: Files[]): Files {
  const content: Files = new Map();
  const add = (path: string, text: string) => {
    if (content.has(path)) throw new Error(`two bundles or pages are at ${path}`);
    content.set(path, text);
  };

  const versions = bundles.map(readBundle).sort((a, b) => age(a) - age(b));
  add("meta.json", json({ pages: versions.map(({ version }) => version) }));
  const latest = versions.find(({ version }) => version !== "next");
  for (const bundle of versions) {
    const { version, sections, cli, files } = bundle;
    const pages = sections.flatMap(({ title, pages }) => [
      `---${title}---`,
      // with its ending, since a folder can have the page's name: `adr.md` and `adr/`
      ...pages.map(({ file }) => (file === "cli.json" ? "cli" : inFolder(file))),
    ]);
    const description =
      version === "next"
        ? "Unreleased"
        : bundle === latest
          ? "Latest release"
          : "Earlier release";
    add(`${version}/meta.json`, json({ title: version, description, root: true, pages }));

    for (const { title, route, file } of sections.flatMap(({ pages }) => pages)) {
      if (file !== "cli.json") {
        add(`${version}/${inFolder(file)}`, files.get(file) ?? "");
        continue;
      }
      const reference = cliPages(cli, title, route);
      const listed = reference.slice(1).map(({ slug }) => `${slug}.md`);
      add(`${version}/cli/meta.json`, json({ title, pages: listed }));
      for (const { slug, title, description, body } of reference) {
        const { source, commit, updated } = cli;
        const front = { title, description, source, commit, updated };
        const lines = Object.entries(front).map(
          ([key, value]) => `${key}: ${JSON.stringify(value)}`,
        );
        const text = `---\n${lines.join("\n")}\n---\n\n${body}`;
        add(`${version}/cli/${slug || "index"}.md`, text);
      }
    }
  }
  return content;
}

/** Reads a bundle of the format this site knows, whose files are those of its manifest. */
function readBundle(files: Files): Bundle {
  const read = (path: string) => JSON.parse(files.get(path) ?? "null");
  const manifest = read("manifest.json");
  if (manifest?.format !== FORMAT) {
    throw new Error(`a bundle is of format ${manifest?.format}, not of ${FORMAT}`);
  }
  const { version, files: hashes } = manifest;
  for (const path of new Set([...Object.keys(hashes), ...files.keys()])) {
    if (path === "manifest.json" || sha256(files.get(path) ?? "") === hashes[path])
      continue;
    throw new Error(
      `${path} of ${version} is not the one of its manifest: a bundle is exported, and never edited`,
    );
  }
  return { version, sections: read("nav.json").sections, cli: read("cli.json"), files };
}

/** Orders the versions as the switcher lists them: `next`, then the releases, newest first. */
function age({ version }: Bundle): number {
  if (version === "next") return Number.NEGATIVE_INFINITY;
  const [, major, minor] = /^v(\d+)\.(\d+)$/.exec(version) ?? [];
  if (!minor) throw new Error(`a bundle is of the version ${version}, which is none`);
  return -(Number(major) * 1e6 + Number(minor));
}

const inFolder = (file: string) => file.replace(/^pages\//, "");
const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
