import { compile } from "@mdx-js/mdx";
import GithubSlugger from "github-slugger";
import { htmlTagNames } from "html-tag-names";
import type { Nodes, Root } from "mdast";
import { toString as textOf } from "mdast-util-to-string";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import { unified } from "unified";
import { visit } from "unist-util-visit";

export interface Heading {
  start: number;
  depth: number;
  /** Its text, as a reader sees it. */
  text: string;
  /** What its line has after the `#`s; `null` for one that is underlined. */
  line: string | null;
  /** Whether it is a heading of the page itself, not of a quote or a list in it. */
  top: boolean;
  /** The anchor GitHub gives it in its file. */
  anchor: string;
}

/** A Markdown file of the ref. Every offset is one into `text`. */
export interface Source {
  path: string;
  text: string;
  tree: Root;
  headings: Heading[];
}

const markdown = unified().use(remarkParse).use(remarkGfm).freeze();
const htmlTags = new Set(htmlTagNames);

export function readSource(path: string, raw: string): Source {
  const { text, tree } = parse(raw);
  const headings: Omit<Heading, "anchor">[] = [];
  visit(tree, "heading", (node, _, parent) => {
    const [start, end] = span(node);
    const line = /^#+(?:[ \t]+(.*))?$/.exec(text.slice(start, end));
    headings.push({
      start,
      depth: node.depth,
      text: plainText(node),
      line: line ? (line[1] ?? "").trim() : null,
      top: parent?.type === "root",
    });
  });
  const given = anchors(headings);
  return {
    path,
    text,
    tree,
    headings: headings.map((heading, i) => Object.assign(heading, { anchor: given[i] })),
  };
}

/** The anchors GitHub gives to the headings of one page, in their order. */
export function anchors(headings: { text: string }[]): string[] {
  const slugger = new GithubSlugger();
  return headings.map(({ text }) => slugger.slug(text));
}

/** The text of a node, on one line. */
export function plainText(node: Nodes): string {
  return textOf(node, { includeImageAlt: false, includeHtml: false })
    .replaceAll(/\s+/g, " ")
    .trim();
}

/** The words of a page as it is written, code included, without marks that stand alone. */
export function countWords(page: string): number {
  return page.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
}

export function span(node: Nodes): [start: number, end: number] {
  const start = node.position?.start.offset;
  const end = node.position?.end.offset;
  if (start === undefined || end === undefined) throw new Error(`a ${node.type} nowhere`);
  return [start, end];
}

export function lineAt(text: string, offset: number): number {
  return text.slice(0, offset).split("\n").length;
}

/** The text of a piece of HTML that is not a comment. */
export function besideComments(html: string): string {
  return html.replaceAll(/<!--[\s\S]*?-->/g, "").trim();
}

/** `<DIR>` is a placeholder too, though HTML once had a `dir`: nobody writes tags so. */
function isPlaceholder(name: string): boolean {
  return name === name.toUpperCase() || !htmlTags.has(name.toLowerCase());
}

/**
 * The tree of a page whose placeholders, such as `<REMOTE>`, are text. Unescaped, Markdown
 * takes one for a tag. An escape can show the next, so it parses until there is none.
 */
function parse(raw: string): { text: string; tree: Root } {
  let text = raw;
  for (;;) {
    const tree = markdown.parse(text);
    const placeholders: number[] = [];
    visit(tree, "html", (node) => {
      const name = /^<\/?([a-z][a-z0-9-]*)/i.exec(node.value)?.[1];
      if (name && isPlaceholder(name)) placeholders.push(span(node)[0]);
    });
    if (placeholders.length === 0) return { text, tree };
    for (const start of placeholders.reverse()) {
      text = `${text.slice(0, start)}\\${text.slice(start)}`;
    }
  }
}

/**
 * Compiles a page the way the site compiles a `.md` file, and gives what stops it, by its
 * offset. The compiler drops HTML without a word, so any that is left stops it too.
 */
export async function compileProblems(
  page: string,
): Promise<{ offset: number; reason: string }[]> {
  const problems: { offset: number; reason: string }[] = [];
  const refuseHtml = () => (tree: Root) => {
    visit(tree, "html", (node) => {
      const html = besideComments(node.value);
      if (!html) return;
      const [start] = span(node);
      const [first] = html.split("\n");
      problems.push({
        offset: start,
        reason: `${first} is HTML, which a page of plain Markdown loses`,
      });
    });
  };
  try {
    await compile(page, { format: "md", remarkPlugins: [remarkGfm, refuseHtml] });
  } catch (error) {
    const { message, place } = error as Error & { place?: { offset?: number } };
    problems.push({ offset: place?.offset ?? 0, reason: `does not compile: ${message}` });
  }
  return problems;
}
