/** What `snapshot` writes into the description of its pull request stands between these. */
export const [FROM, TO] = [
  "<!-- snapshot.yml writes from here -->",
  "<!-- to here -->",
] as const;

/**
 * What people wrote in the description of a pull request, as a reader sees it: neither what
 * `snapshot` or CodeRabbit put there, nor a comment.
 */
export function writtenByPeople(description: string): string {
  const [start, end] = [description.indexOf(FROM), description.indexOf(TO)];
  const others =
    start < 0 || end < start
      ? description
      : description.slice(0, start) + description.slice(end + TO.length);
  return (
    others
      .replaceAll(
        /<!-- This is an auto-generated comment.*?<!-- end of auto-generated comment.*?-->/gs,
        "",
      )
      .replaceAll(/<!--.*?-->/gs, "")
      // one that starts a line and is never closed hides all that follows
      .replace(/^ {0,3}<!--.*/ms, "")
  );
}

/** Whether a text names a route, and not only a longer one that starts with it. */
export function names(text: string, route: string): boolean {
  return text.split(route).some((after, i) => i > 0 && !/^(?:[\w/-]|\.\w)/.test(after));
}
