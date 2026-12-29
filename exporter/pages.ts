import type { Commit } from "./git.ts";
import { anchors, type Heading, type Source } from "./markdown.ts";
import type { Entry } from "./nav.ts";
import { ExportError } from "./problems.ts";

type Range = [start: number, end: number];

/** A page of the bundle: what of its source it holds, and where it goes. */
export interface Page {
  /** Below the version's root, which is the empty route. */
  route: string;
  title: string;
  source: Source;
  parts: Range[];
  /** The anchor of each heading it has, in the page's own count. */
  anchors: Map<Heading, string>;
}

/** The page of a navigation entry. `listed` are the README's headings with a page. */
export function planPage(
  entry: Entry,
  source: Source,
  listed: Heading[],
  commit: Commit,
): Page {
  const { file, heading } = entry;
  const title = heading ?? source.headings[0];
  if (!title?.text)
    throw new ExportError([`${source.path}: has no heading for its title`]);
  const parts = heading
    ? withoutPages(source, heading, listed)
    : file === "CHANGELOG.md" && commit.release
      ? releaseFirst(source, commit.release)
      : [[title.start, source.text.length] satisfies Range];
  const held = parts.flatMap(([start, end]) =>
    source.headings.filter((h) => h.start >= start && h.start < end),
  );
  const given = anchors(held);
  return {
    route: heading ? headingRoute(source, heading) : fileRoute(source.path),
    title: title.text,
    source,
    parts,
    anchors: new Map(held.map((h, i) => [h, given[i]])),
  };
}

/** `docs/adr/README.md` is `adr`, and `CHANGELOG.md` is `changelog`. */
export function fileRoute(path: string): string {
  return path
    .replace(/^docs\//, "")
    .replace(/\.\w+$/, "")
    .replace(/(^|\/)README$/, "")
    .toLowerCase();
}

function headingRoute(source: Source, heading: Heading): string {
  if (heading === source.headings[0]) return "";
  // an emoji before the words leaves a hyphen, and a selector no one sees
  const slug = heading.anchor.replaceAll(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
  return `guide/${slug}`;
}

/** What a heading stands over: all up to the next of its level or above. */
function reach(source: Source, heading: Heading): Range {
  const next = source.headings.find(
    ({ top, start, depth }) => top && start > heading.start && depth <= heading.depth,
  );
  return [heading.start, next?.start ?? source.text.length];
}

function withoutPages(source: Source, heading: Heading, listed: Heading[]): Range[] {
  const [start, end] = reach(source, heading);
  const parts: Range[] = [];
  let from = start;
  for (const inner of source.headings) {
    if (inner.start <= start || inner.start < from || inner.start >= end) continue;
    if (!listed.includes(inner)) continue;
    parts.push([from, inner.start]);
    from = reach(source, inner)[1];
  }
  return [...parts, [from, end] satisfies Range].filter(([a, b]) => a < b);
}

/** The changelog of a release opens with its section, not with an empty `Unreleased`. */
function releaseFirst(source: Source, release: string): Range[] {
  const sections = source.headings.filter(({ top, depth }) => top && depth === 2);
  const own = sections.find(
    ({ text }) => text.replace(/^\[/, "").split(/[\] ]/)[0] === release,
  );
  if (!own) throw new ExportError([`${source.path}: has no section for ${release}`]);
  const others = sections.filter((section) => {
    if (section === own) return false;
    const [start, end] = reach(source, section);
    const [, ...body] = source.text.slice(start, end).trim().split("\n");
    return body.length > 0 || !/^\[?unreleased\]?$/i.test(section.text);
  });
  return [
    [source.headings[0].start, sections[0].start],
    ...[own, ...others].map((section) => reach(source, section)),
  ];
}
