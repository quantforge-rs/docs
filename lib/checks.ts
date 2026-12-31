import { visit } from "unist-util-visit";
import { isExternal, isPinned } from "../exporter/links.ts";
import { lineAt, readSource, type Source, span } from "../exporter/markdown.ts";
import { type Files, siteContent } from "./content.ts";

/** A page as a reader of the site has it: one of the bundle, or of its CLI reference. */
export interface Page {
  /** Where it is in the bundle: `pages/changelog.md`, or `cli.json` for a command's. */
  file: string;
  source: Source;
}

interface Link {
  url: string;
  /** Where it is written, such as `pages/changelog.md:12`. */
  place: string;
}

export function manifestOf(bundle: Files): { version: string; commit: string } {
  return JSON.parse(bundle.get("manifest.json") ?? "{}");
}

/** The pages of a bundle by their routes, each at the one that the site gives it. */
export function readPages(bundle: Files): Map<string, Page> {
  const pages = [...siteContent([bundle])]
    .filter(([path]) => path.endsWith(".md"))
    .map(([path, text]): [string, Page] => {
      const file = path.replace(/^[^/]+/, "pages");
      // left out by its lines, so that a place in the page is the one in its file
      const body = text.replace(/^---\n.*?\n---\n/s, (front) =>
        front.replaceAll(/[^\n]/g, ""),
      );
      return [
        `/${path.replace(/(\/index)?\.md$/, "")}`,
        { file: bundle.has(file) ? file : "cli.json", source: readSource(path, body) },
      ];
    });
  return new Map(pages);
}

function links(route: string, { file, source }: Page): Link[] {
  const found: Link[] = [];
  visit(source.tree, (node) => {
    if (node.type !== "link" && node.type !== "image" && node.type !== "definition")
      return;
    const line = lineAt(source.text, span(node)[0]);
    // a line of a command's page is no line of the data it is made from
    const place = file === "cli.json" ? `${file}, at ${route}` : `${file}:${line}`;
    found.push({ url: node.url, place });
  });
  return found;
}

/**
 * What a reader of a bundle would run into: a page that the navigation does not lead to, or
 * a link within the site to a page or a heading that its version does not have.
 */
export function bundleProblems(bundle: Files, pages = readPages(bundle)): string[] {
  const { version } = manifestOf(bundle);
  const problems = navigationProblems(bundle);
  for (const [route, page] of pages) {
    for (const { url, place } of links(route, page)) {
      if (isExternal(url)) continue;
      const problem = (what: string) =>
        problems.push(`${place}: the link ${url} ${what}`);
      const [, path, anchor] = (/^([^#]*)#?(.*)$/s.exec(url) ?? []).map(decode);
      if (path !== "" && !path.startsWith("/")) {
        problem("is relative, and a page's address is no directory");
        continue;
      }
      const target = path === "" ? page : pages.get(path);
      if (!target) problem(`leads to ${path}, which is no page of ${version}`);
      else if (anchor && !target.source.headings.some((h) => h.anchor === anchor))
        problem(`leads to #${anchor}, which ${path || route} does not have`);
    }
  }
  return problems;
}

function decode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
}

/** Where the navigation of a bundle and its pages are not the same. */
function navigationProblems(bundle: Files): string[] {
  const { version } = manifestOf(bundle);
  const { sections } = JSON.parse(bundle.get("nav.json") ?? '{ "sections": [] }');
  const listed: { route: string; file: string }[] = sections.flatMap(
    (section: { pages: unknown[] }) => section.pages,
  );
  const named = new Set(listed.map(({ file }) => file));
  const unnamed = [...bundle.keys()].filter(
    (file) => file.startsWith("pages/") && !named.has(file),
  );
  return [
    ...unnamed.map((file) => `${file}: the navigation does not lead to it`),
    ...listed.flatMap(({ route, file }) => {
      if (!bundle.has(file)) return `nav.json: lists ${file}, which is not there`;
      const place = file
        .replace(/^pages|\.\w+$/g, "")
        .replace(/^(?!\/)/, "/")
        .replace(/\/index$/, "");
      const at = `/${version}${place}`;
      return route === at
        ? []
        : `nav.json: lists ${file} at ${route}, and the site has it at ${at}`;
    }),
  ];
}

/**
 * The redirects that would not lead a reader on: `routes` are those of the pages of each
 * version. Next.js reads a route in any case, so one in lower case is the only plain one.
 * With an ending it would be a text for tools, such as a page's Markdown, which follows the
 * page's own redirect.
 */
export function redirectProblems(
  redirects: Record<string, unknown>,
  routes: Map<string, Set<string>>,
): string[] {
  return Object.entries(redirects).flatMap(([from, to]) => {
    const problem = (what: string) => `redirects.json: ${from} ${what}`;
    const version = from.split("/")[1];
    const pages = routes.get(version);
    if (!/^\/[^/]+(?:\/[\p{Ll}\p{Lo}\p{N}._-]+)+(?<!\.(?:md|txt))$/u.test(from))
      return problem(
        "is no route of a page: write it as /v0.2/a/page, in lower case and without an ending",
      );
    if (!pages) return problem(`is in ${version}, which is no version here`);
    if (pages.has(from)) return problem("is a page, which the redirect would hide");
    if (typeof to !== "string" || !pages.has(to))
      return problem(`leads to ${to}, which is no page of ${version}`);
    return [];
  });
}

/**
 * The addresses outside the site that the pages of a bundle lead to, each with the places
 * it is written at. Not those of quantforge at the bundle's commit: the export looked there.
 */
export function externalLinks(bundle: Files): Map<string, string[]> {
  const { commit } = manifestOf(bundle);
  const found = new Map<string, string[]>();
  for (const [route, page] of readPages(bundle)) {
    for (const { url, place } of links(route, page)) {
      const [address] = url.replace(/^\/\//, "https://").split("#");
      if (!/^https?:/i.test(address) || isPinned(address, commit)) continue;
      found.set(address, [...(found.get(address) ?? []), place]);
    }
  }
  return found;
}
