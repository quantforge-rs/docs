import { createFromSource } from "fumadocs-core/search/server";
import { source } from "@/lib/source";

/** How much more a match counts in a page's title, or in a heading, than in its text. */
const weights: Record<string, number> = { page: 4, heading: 2 };
const weight = (type: string) => weights[type] ?? 1;

/** The search of the site's pages, each under its version as its tag (docs/adr/0005). */
export const { GET } = createFromSource(source, {
  buildIndex: async ({ url, slugs: [version], data }) => {
    const { structuredData } = await data.load();
    const { title, description } = data;
    return { id: url, url, title, description, structuredData, tag: version };
  },
  search: {
    // every word has to match: `--postgres-url` is not found where only `url` is
    threshold: 0,
    sortBy: ([, a, { type: typeA }], [, b, { type: typeB }]) =>
      b * weight(typeB) - a * weight(typeA),
  },
});
