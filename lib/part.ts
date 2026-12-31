import { readSource } from "../exporter/markdown.ts";

/** The most characters that an answer has of a page, which are some 10,000 tokens. */
export const LIMIT = 40_000;

/** The lines of a text that have room, or of a first line that has none, its start. */
function cut(text: string, room: number): string {
  if (text.length <= room) return text;
  return text.slice(0, text.lastIndexOf("\n", room - 1) + 1) || text.slice(0, room);
}

/**
 * The part of a page's Markdown under the heading with `anchor`, or without one the whole
 * page. Of a text longer than an answer may be, it is what comes before the first heading in
 * it, and a list of those headings with the path that reads each, both cut to what an answer
 * may have. There is none where no heading has the anchor.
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

  // of an answer, the list has half at most, and the start what that and the notes leave
  const parts = within
    .map(
      ({ depth, text, anchor }) =>
        `${"  ".repeat(Math.max(0, depth - 2))}- ${text}: \`${route}#${anchor}\`\n`,
    )
    .join("");
  const list = cut(parts, LIMIT / 2);
  const before = page.slice(start, within[0]?.start ?? end);
  const first = cut(before, LIMIT - list.length - 500);

  const whole = "The page's address with `.md` has all of it.";
  let answer = first;
  if (first !== before) {
    answer += `\n[Cut after ${first.length} of ${before.length} characters. ${whole}]\n`;
    if (list) answer += "\n";
  }
  if (list) {
    const more = end - start - before.length;
    answer += `[${more} more characters are in these parts, each read by its path.]\n\n${list}`;
  }
  if (list !== parts) answer += `\n[More parts follow. ${whole}]\n`;
  return answer;
}
