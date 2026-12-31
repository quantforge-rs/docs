import { McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { llmsIndex, provenance } from "@/lib/llms";
import { part } from "@/lib/part";
import { redirects } from "@/lib/redirects";
import { search } from "@/lib/search";
import { latest, source, versions } from "@/lib/source";

const names = versions.map(({ name }) => name);
const version = z
  .enum(names)
  .describe(
    `The version of QuantForge: ${versions.map(({ name, description }) => `${name} (${description})`).join(", ")}. Without it, ${latest.name}.`,
  );

const annotations = { readOnlyHint: true, idempotentHint: true, openWorldHint: false };
const answer = (text: string) => ({ content: [{ type: "text" as const, text }] });
const refusal = (text: string) => ({ ...answer(text), isError: true });

/** A text on one line; of a long one, such as a table, what is around the first word found. */
function excerpt(content: string, query: string): string {
  const line = content.replaceAll(/\s+/g, " ").trim();
  if (line.length <= 240) return line;
  const [word] = query.toLowerCase().split(/\s+/);
  const start = Math.max(0, line.toLowerCase().indexOf(word) - 80);
  const end = start + 240;
  return `${start > 0 ? "…" : ""}${line.slice(start, end)}${end < line.length ? "…" : ""}`;
}

/** The server of one request: the tools that search and read these pages, and change nothing. */
export function createServer(): McpServer {
  const server = new McpServer(
    { name: "quantforge-docs", title: "QuantForge docs", version: "1.0.0" },
    {
      capabilities: { tools: { listChanged: false } },
      instructions: `The documentation of QuantForge, a deterministic, CLI-first trading systems framework in Rust. Every tool answers for ${latest.name}, the latest release, unless it is given another version. "next" is what is on main and unreleased: a command or a flag that only it has is refused by an installed release, so say so where an answer comes from it.`,
    },
  );

  server.registerTool(
    "search",
    {
      title: "Search the docs",
      description:
        "Finds the pages of one version of the documentation that have every word of the query, best first, each with the parts that match and the path that get_page reads. Use one to three words, such as a flag, a command or a topic: a word that no page has leaves nothing.",
      annotations,
      inputSchema: z.object({
        query: z.string().trim().min(1).max(200),
        version: version.default(latest.name),
      }),
    },
    async ({ query, version }) => {
      const results = await search.search(query, { tag: version, limit: 30 });
      if (results.length === 0) {
        const others = names.filter((name) => name !== version).join(", ");
        return answer(
          `No page of ${version} has every word of "${query}". Try fewer words, or another version: ${others}.`,
        );
      }
      const lines = results.map(
        ({ type, url, content }) =>
          `${type === "page" ? "" : "  "}- \`${url}\`: ${excerpt(content, query)}`,
      );
      return answer(lines.join("\n"));
    },
  );

  server.registerTool(
    "get_page",
    {
      title: "Read a page",
      description:
        "Gives a page of the documentation as Markdown, or with an anchor the part of it under that heading. Of a page that is too long for one answer it gives the start and a list of its parts.",
      annotations,
      inputSchema: z.object({
        path: z
          .string()
          .min(1)
          .max(500)
          .describe(
            `The page's path, as search, list_pages and the links in a page have it, such as "/${latest.name}/changelog" or, with an anchor, "/next/configuration#storage-backends". A path without a version is one of the parameter's.`,
          ),
        version: version
          .optional()
          .describe(
            `Reads the page in this version, whatever version the path names. Without it, the path's or else ${latest.name}.`,
          ),
      }),
    },
    async ({ path, version: asked }) => {
      const [address, anchor] = path.split("#");
      const slugs = address
        .replace(/^https?:\/\/[^/]*|(\.md)?(\?.*)?$/g, "")
        .split("/")
        .filter((slug) => slug !== "");
      // `/latest/changelog` is an address of the site too (next.config.ts)
      if (slugs[0] === "latest") slugs[0] = latest.name;
      const named = names.includes(slugs[0]) ? slugs.shift() : undefined;
      const version = asked ?? named ?? latest.name;
      const route = `/${[version, ...slugs].join("/")}`;
      const page = source.getPage((redirects[route] ?? route).slice(1).split("/"));
      if (!page) {
        return refusal(
          `There is no page at "${route}". list_pages has the paths of the pages of ${version}.`,
        );
      }
      const text = part(await page.data.getText("processed"), page.url, anchor);
      if (text === undefined) {
        return refusal(
          `${page.url} has no heading "#${anchor}". Read it without the anchor.`,
        );
      }
      return answer(provenance(page) + text);
    },
  );

  server.registerTool(
    "list_pages",
    {
      title: "List the pages",
      description:
        "Lists every page of one version of the documentation, in its sections, with what each is about.",
      annotations,
      inputSchema: z.object({ version: version.default(latest.name) }),
    },
    async ({ version }) => answer(llmsIndex(version)),
  );

  return server;
}
