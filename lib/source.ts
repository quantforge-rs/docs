import { loader } from "fumadocs-core/source";
import { pageSchema } from "fumadocs-core/source/schema";
import { defineDocs } from "fumadocs-mdx/macro";
import { getLayoutTabs } from "fumadocs-ui/layouts/shared";
import { z } from "zod";

// The macro reads the directory from the source, so it is written out as a literal.
// `pnpm content` writes it: a root folder for each version (lib/content.ts).
const docs = defineDocs({
  dir: "content",
  docs: {
    schema: pageSchema.extend({
      source: z.string(),
      commit: z.string(),
      updated: z.string(),
    }),
  },
});

export const source = loader(docs.toFumadocsSource(), { baseUrl: "/" });

/** The versions as the switcher lists them, `next` first, each with its first page. */
export const versions = getLayoutTabs(source.getPageTree()).map(
  ({ url, description }) => ({ name: url.split("/")[1], description, url }),
);

const release = versions.find(({ name }) => name !== "next");
if (!release) throw new Error("content/ holds no release: `pnpm content` writes it");
export const latest = release;
