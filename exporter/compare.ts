import { commandSlug } from "./cli-reference.ts";

/** The files of a bundle, by their paths. */
type Files = Map<string, Buffer>;

/** What became of the pages from one bundle to another: their routes, in the navigation's order. */
export interface Changes {
  added: string[];
  changed: string[];
  removed: string[];
}

/**
 * Compares the pages of two bundles, those of the CLI reference too. Every page is new where
 * there is no bundle before, and gone where there is none after.
 */
export function comparePages(before: Files | null, after: Files | null): Changes {
  const [old, now] = [before, after].map((files) =>
    files ? readPages(files) : new Map<string, Page>(),
  );
  const changes: Changes = { added: [], changed: [], removed: [] };
  for (const [file, { route, text }] of now) {
    const was = old.get(file);
    if (!was) changes.added.push(route);
    else if (was.text !== text) changes.changed.push(route);
  }
  for (const [file, { route }] of old) if (!now.has(file)) changes.removed.push(route);
  return changes;
}

/**
 * The version that one is compared with, of those published: itself where it is there, and
 * is replaced, or else the last one before it.
 */
export function previousVersion(version: string, published: string[]): string | null {
  if (published.includes(version)) return version;
  return releases(published).findLast((other) => order(other, version) < 0) ?? null;
}

/** The versions of releases among the names in `bundles/`, oldest first. `next` is none. */
export function releases(names: string[]): string[] {
  return names.filter((name) => /^v\d+\.\d+$/.test(name)).sort(order);
}

function order(a: string, b: string): number {
  const [[major, minor], [otherMajor, otherMinor]] = [a, b].map((version) =>
    version.slice(1).split(".").map(Number),
  );
  return major - otherMajor || minor - otherMinor;
}

interface Page {
  route: string;
  /** Without what every export changes: its commits, their dates and its version's address. */
  text: string;
}

function readPages(files: Files): Map<string, Page> {
  const read = (path: string) => files.get(path)?.toString("utf8") ?? "";
  const { commit, version } = JSON.parse(read("manifest.json"));
  const { sections } = JSON.parse(read("nav.json"));
  // a link to a page, as the export writes it: `](/v0.2/changelog)` or `]: /v0.2/changelog`
  const root = new RegExp(
    String.raw`(\](?:\(|:)\s*<?)/${version.replaceAll(".", "\\.")}(?=[/#)>\s]|$)`,
    "g",
  );
  const pages = sections.flatMap((section: { pages: unknown[] }) => section.pages);
  return new Map(
    pages.flatMap(({ route, file }: { route: string; file: string }) => {
      const text = read(file)
        .replace(
          file === "cli.json"
            ? /^ {2}"commit": .*\n {2}"updated": .*\n/m
            : /^commit: .*\nupdated: .*\n(?=---\n)/m,
          "",
        )
        .replaceAll(commit, "")
        .replace(root, "$1");
      const commands = file === "cli.json" ? commandPages(route, read(file)) : [];
      return [[file, { route, text }], ...commands];
    }),
  );
}

/** The pages that the site makes of the commands, below that of the reference itself. */
function commandPages(route: string, cli: string): [string, Page][] {
  return JSON.parse(cli)
    .commands.map((command: { path: string }) => [commandSlug(command.path), command])
    .filter(([slug]: [string]) => slug !== "")
    .map(([slug, command]: [string, object]) => [
      `cli/${slug}`,
      { route: `${route}/${slug}`, text: JSON.stringify(command) },
    ]);
}
