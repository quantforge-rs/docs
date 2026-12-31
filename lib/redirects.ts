import type { NextConfig } from "next";
import published from "../redirects.json" with { type: "json" };

type Rules = Awaited<ReturnType<NonNullable<NextConfig["redirects"]>>>;

/** The old route of each page that was renamed within a version, with its new one. */
export const redirects: Record<string, string> = {
  ...published,
  // a page that the gate's own version would have renamed, for the tests of the site
  ...(process.env.WITH_FIXTURE && { "/v0.0/blocks": "/v0.0/code-blocks" }),
};

/** What answers at the old routes, for good: the page's address, and that of its Markdown. */
export function redirectRules(): Rules {
  return Object.entries(redirects).flatMap(([from, to]) =>
    ["", ".md"].map((ending) => ({
      source: from + ending,
      destination: to + ending,
      permanent: true,
    })),
  );
}
