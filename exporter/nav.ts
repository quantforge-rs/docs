import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "smol-toml";
import type { Commit } from "./git.ts";
import type { Heading } from "./markdown.ts";
import { ExportError } from "./problems.ts";

const MANIFEST = "docs/nav.toml";
const FALLBACK = join(import.meta.dirname, "nav.toml");
const AUDIENCES = ["users", "operators", "contributors"];

export const CLI_DATA = "docs/cli.json";
export const README = "README.md";

/** A page by its source: a file, or a heading of the README. */
export interface Entry {
  file: string | null;
  heading: Heading | null;
  audience: string;
}

export interface Navigation {
  sections: { title: string; pages: Entry[] }[];
  exclude: { file: string; reason: string }[];
}

interface Manifest {
  sections: {
    title: string;
    pages: { file?: string; heading?: string; audience: string }[];
  }[];
  exclude: { file: string; reason: string }[];
}

/**
 * The navigation of a commit, from its own manifest or else from the fallback, which may
 * name what the commit does not have.
 */
export function navigation(
  commit: Commit,
  readme: Heading[],
  hasCli: boolean,
): Navigation {
  const own = commit.kind(MANIFEST) === "file";
  const name = own ? MANIFEST : "exporter/nav.toml";
  const problems: string[] = [];
  const manifest = readManifest(
    own ? commit.text(MANIFEST) : readFileSync(FALLBACK, "utf8"),
    name,
  );

  const named = new Set<string>();
  const once = (source: string) => {
    if (named.has(source)) problems.push(`${name}: names ${source} twice`);
    named.add(source);
  };
  const missing = (source: string) => {
    if (own) problems.push(`${name}: names ${source}, which is not there`);
    return [];
  };
  const find = (page: Manifest["sections"][number]["pages"][number]): Entry[] => {
    const { file = null, audience } = page;
    if (file !== null) {
      once(file);
      const there = commit.kind(file) === "file" || (file === CLI_DATA && !own && hasCli);
      if (!there) return missing(file);
      if (file === README || (file !== CLI_DATA && !file.endsWith(".md"))) {
        problems.push(`${name}: names ${file}, which is no page`);
        return [];
      }
      return [{ file, heading: null, audience }];
    }
    const source = `the heading "${page.heading}" of ${README}`;
    once(source);
    const found = readme.filter(({ top, line }) => top && line === page.heading);
    if (found.length === 0) return missing(source);
    if (found.length > 1) problems.push(`${name}: names ${source}, which is there twice`);
    return [{ file: null, heading: found[0], audience }];
  };

  const sections = manifest.sections
    .map(({ title, pages }) => ({ title, pages: pages.flatMap(find) }))
    .filter(({ pages }) => pages.length > 0);
  const exclude = manifest.exclude.filter(({ file }) => {
    once(file);
    if (commit.kind(file) === "file") return true;
    missing(file);
    return false;
  });

  const unnamed = commit.files("docs/", ".md").filter((file) => !named.has(file));
  if (own) {
    problems.push(
      ...unnamed.map((file) => `${name}: neither lists nor excludes ${file}`),
    );
  } else if (unnamed.length > 0) {
    const pages = unnamed.map((file) => ({ file, heading: null, audience: "users" }));
    sections.push({ title: "More", pages });
  }
  if (problems.length > 0) throw new ExportError(problems);
  return { sections, exclude };
}

function readManifest(text: string, name: string): Manifest {
  let manifest: Record<string, unknown>;
  try {
    manifest = parse(text);
  } catch (error) {
    throw new ExportError([`${name} does not parse: ${(error as Error).message}`]);
  }
  if (manifest.format !== 1) {
    throw new ExportError([
      `${name} is format ${manifest.format}, and this exporter reads format 1`,
    ]);
  }

  /** Refuses a list whose tables have other keys than one of `keys`, or no text in one. */
  const check = (list: unknown, what: string, ...keys: string[]) => {
    const tables: Record<string, unknown>[] = Array.isArray(list) ? list : [{}];
    for (const table of tables) {
      const texts = Object.entries(table).filter(([key]) => key !== "pages");
      const sound =
        keys.includes(Object.keys(table).sort().join(" ")) &&
        texts.every(([, value]) => typeof value === "string" && value.trim() !== "");
      if (!sound) {
        throw new ExportError([
          `${name}: ${what} has not the keys "${keys.join('" or "')}", each with a text`,
        ]);
      }
    }
  };
  const { format, ...lists } = manifest;
  const { sections, exclude } = lists as unknown as Manifest;
  check(sections, "an entry of `sections`", "pages title");
  check(exclude, "an entry of `exclude`", "file reason");
  for (const { title, pages } of sections) {
    check(pages, `a page of "${title}"`, "audience file", "audience heading");
    for (const { audience } of pages) {
      if (AUDIENCES.includes(audience)) continue;
      throw new ExportError([`${name}: "${title}" has a page for "${audience}"`]);
    }
  }
  const unknown = Object.keys(lists).filter((k) => k !== "sections" && k !== "exclude");
  if (unknown.length > 0) {
    throw new ExportError([`${name} has the unknown keys ${unknown.join(", ")}`]);
  }
  return { sections, exclude };
}
