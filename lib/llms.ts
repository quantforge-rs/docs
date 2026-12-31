import type { Node } from "fumadocs-core/page-tree";
import { siteUrl } from "@/lib/site";
import { latest, source, sourceUrl, versions } from "@/lib/source";

type Page = ReturnType<typeof source.getPages>[number];

const absolute = (path: string) => new URL(path, siteUrl).href;

/**
 * A text for a tool to read. A search engine keeps none: of what the site says it is given
 * the pages alone (docs/adr/0005).
 */
export function textResponse(text: string, type: "markdown" | "plain"): Response {
  return new Response(text, {
    headers: {
      "Content-Type": `text/${type}; charset=utf-8`,
      "X-Robots-Tag": "noindex",
    },
  });
}

/** What the site shows over a page: what it describes, and its source as it was then. */
export function provenance({ url, slugs: [version], data }: Page): string {
  const about = {
    url: absolute(url),
    version: version === "next" ? "next, unreleased" : version,
    source: sourceUrl(data),
    updated: data.updated,
  };
  const lines = Object.entries(about).map(
    ([key, value]) => `${key}: ${JSON.stringify(value)}`,
  );
  return `---\n${lines.join("\n")}\n---\n\n`;
}

/** A page as Markdown: as its bundle has it, under its provenance. */
export async function pageText(page: Page): Promise<string> {
  return provenance(page) + (await page.data.getText("processed"));
}

/** The sections of a version's navigation with their pages, in the order they are read. */
function sections(version: string): { title: string; pages: Page[] }[] {
  const listed: { title: string; pages: Page[] }[] = [];
  const add = (node: Node) => {
    if (node.type === "separator") listed.push({ title: String(node.name), pages: [] });
    if (node.type === "page") {
      const page = source.getNodePage(node);
      if (page) listed.at(-1)?.pages.push(page);
    }
    if (node.type === "folder") {
      if (node.index) add(node.index);
      node.children.forEach(add);
    }
  };
  const root = source
    .getPageTree()
    .children.find((node) => node.type === "folder" && node.name === version);
  if (root?.type === "folder") root.children.forEach(add);
  return listed;
}

/** The `llms.txt` of a version: its pages in their sections, as llmstxt.org has the form. */
export function llmsIndex(version: string): string {
  const item = (title: string, path: string, about = "") =>
    `- [${title.replaceAll(/[[\]]/g, "\\$&")}](${absolute(path)})${about && `: ${about}`}`;
  const list = (title: string, items: string[]) => `## ${title}\n\n${items.join("\n")}`;

  const described =
    version === "next"
      ? `what is on \`main\` and unreleased, not the version that \`cargo install\` gives. That one is ${latest.name}`
      : version === latest.name
        ? `${version}, the latest release`
        : `${version}, an earlier release. The latest is ${latest.name}`;
  return `${[
    `# QuantForge ${version}`,
    `> The documentation of QuantForge, a deterministic, CLI-first trading systems framework in Rust: ${described}.`,
    `Each page is linked as Markdown. [llms-full.txt](${absolute(`/${version}/llms-full.txt`)}) has all of them in one file, and an MCP server at ${absolute("/api/mcp")} searches and reads them.`,
    ...sections(version).map(({ title, pages }) =>
      list(
        title,
        pages.map(({ url, data }) => item(data.title, `${url}.md`, data.description)),
      ),
    ),
    list(
      "Other versions",
      versions
        .filter(({ name }) => name !== version)
        .map(({ name, description }) =>
          item(name, `/${name}/llms.txt`, String(description)),
        ),
    ),
  ].join("\n\n")}\n`;
}

/** The `llms-full.txt` of a version: every page of it, in the order they are read. */
export async function llmsFull(version: string): Promise<string> {
  const pages = sections(version).flatMap(({ pages }) => pages);
  return (await Promise.all(pages.map(pageText))).join("\n");
}
