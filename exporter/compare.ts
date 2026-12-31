/** The files of a bundle, by their paths. */
type Files = Map<string, Buffer>;

/** What became of the pages from one bundle to another: their routes, in the navigation's order. */
export interface Changes {
  added: string[];
  changed: string[];
  removed: string[];
}

/** Compares the pages of two bundles; every page is new where there is none before. */
export function comparePages(before: Files | null, after: Files): Changes {
  const old = before ? readPages(before) : new Map<string, Page>();
  const now = readPages(after);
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
  const before = published
    .filter((other) => /^v\d+\.\d+$/.test(other) && order(other, version) < 0)
    .sort(order);
  return before.at(-1) ?? null;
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
    pages.map(({ route, file }: { route: string; file: string }) => {
      const text = read(file)
        .replace(
          file === "cli.json"
            ? /^ {2}"commit": .*\n {2}"updated": .*\n/m
            : /^commit: .*\nupdated: .*\n(?=---\n)/m,
          "",
        )
        .replaceAll(commit, "")
        .replace(root, "$1");
      return [file, { route, text }];
    }),
  );
}
