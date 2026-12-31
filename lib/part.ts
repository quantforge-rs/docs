import { readSource } from "../exporter/markdown.ts";

/** The most characters of a page that one answer holds, which are some 10,000 tokens. */
export const LIMIT = 40_000;

/**
 * The part of a page's Markdown under the heading with `anchor`, or without one the whole
 * page. Of a text longer than an answer may be, it is what comes before the first heading in
 * it, and a list of those headings with the path that reads each. There is none where no
 * heading has the anchor.
 */
export function part(markdown: string, route: string, anchor = ""): string | undefined {
  const { text: page, headings: all } = readSource(route, markdown);
  const headings = all.filter(({ top }) => top);
  const at = anchor ? headings.findIndex((heading) => heading.anchor === anchor) : 0;
  if (at === -1) return undefined;

  // no heading ends the whole page
  const { start, depth } = anchor ? headings[at] : { start: 0, depth: 0 };
  const after = headings.slice(at + 1);
  const next = after.findIndex((heading) => heading.depth <= depth);
  const within = next === -1 ? after : after.slice(0, next);
  const end = next === -1 ? page.length : after[next].start;
  if (end - start <= LIMIT) return page.slice(start, end);

  const first = page.slice(start, within[0]?.start ?? end);
  if (first.length > LIMIT) {
    const cut =
      first.slice(0, first.lastIndexOf("\n", LIMIT) + 1) || first.slice(0, LIMIT);
    return `${cut}\n[Cut after ${cut.length} of ${end - start} characters. The page's address with \`.md\` has all of it.]\n`;
  }
  const list = within.map(
    ({ depth, text, anchor }) =>
      `${"  ".repeat(Math.max(0, depth - 2))}- ${text}: \`${route}#${anchor}\``,
  );
  return `${first}[${end - start - first.length} more characters are in these parts, each read by its path.]\n\n${list.join("\n")}\n`;
}
