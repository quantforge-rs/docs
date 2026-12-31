import { createShikiHighlighter } from "fumadocs-core/highlight/shiki";
import { rehypeCodeFromHighlighter } from "fumadocs-core/mdx-plugins/rehype-code.core";
import { defineConfig } from "fumadocs-mdx/config";
import type { Root } from "mdast";
import { createHighlighter, type ThemeRegistration } from "shiki";
import { visit } from "unist-util-visit";

// The theme of quantforge.rs: `source.config.ts` of quantforge-rs/website, as of its commit
// 5a32e062b5ba505456c86d32db0dc397c01b64d9. Its colors are the brand's variables, so the
// one theme serves light and dark.
const theme: ThemeRegistration = {
  name: "quantforge",
  type: "dark",
  colors: {
    "editor.foreground": "var(--code-foreground)",
    "editor.background": "var(--code)",
  },
  tokenColors: [
    {
      scope: [
        "keyword",
        "storage",
        "entity.name.function",
        "entity.name.command",
        "support.function.builtin",
      ],
      settings: { foreground: "var(--code-accent)" },
    },
    {
      scope: [
        "comment",
        "punctuation",
        "keyword.operator",
        "constant.other.option",
        "constant.character.escape.line-continuation",
      ],
      settings: { foreground: "var(--code-muted)" },
    },
  ],
};

// Fumadocs' own highlighter does not read a theme of TextMate scopes. This one is handed
// over ready, and so without the transformers that take `[!code …]` out of a page's code.
const highlighter = createShikiHighlighter(
  () => createHighlighter({ themes: [], langs: [] }),
  { theme },
);

/** Takes `rust,no_run`, a fence for rustdoc, as `rust`, and titles a block by its language. */
function fences() {
  return (tree: Root) => {
    visit(tree, "code", (node) => {
      const [language] = (node.lang ?? "text").split(",");
      node.lang = language;
      node.meta = `title="${language}"`;
    });
  };
}

// A page is plain Markdown (BUNDLE.md), so what Fumadocs reads into one beyond that is off:
// a heading's `[#id]`, the tabs of a fence, and the package managers of an `npm` one. So is
// the measuring of images: each is at an address elsewhere, and a build does not wait on it.
export default defineConfig({
  mdxOptions: {
    remarkHeadingOptions: { customId: false },
    remarkImageOptions: false,
    remarkCodeTabOptions: false,
    remarkNpmOptions: false,
    remarkPlugins: [fences],
    rehypeCodeOptions: false,
    rehypePlugins: (plugins) => [
      [rehypeCodeFromHighlighter, highlighter, { tokens: "html" }],
      ...plugins,
    ],
  },
});
