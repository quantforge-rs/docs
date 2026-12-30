import { createHash } from "node:crypto";
import { visit } from "unist-util-visit";
import { cliReference } from "./cli-reference.ts";
import { type Change, Commit } from "./git.ts";
import {
  address,
  type Edit,
  type Places,
  REPOSITORY,
  readdress,
  rewrite,
} from "./links.ts";
import {
  besideComments,
  compileProblems,
  countWords,
  lineAt,
  plainText,
  readSource,
  type Source,
  span,
} from "./markdown.ts";
import { CLI_DATA, navigation, README } from "./nav.ts";
import { fileRoute, type Page, planPage } from "./pages.ts";
import { ExportError } from "./problems.ts";

/** The version of the format that BUNDLE.md describes. */
export const FORMAT = 1;

/** Raise it with every change to the bytes that a ref is exported to. */
export const EXPORTER = 2;

export interface Bundle {
  ref: string;
  commit: string;
  version: string;
  /** The text of each file, by its path, in the order of the paths. */
  files: Map<string, string>;
  report: Report;
}

/** What `snapshot` says of a bundle. None of it is in the bundle but `excluded`. */
export interface Report {
  pages: number;
  words: number;
  links: Links;
  excluded: { file: string; heading: string | null; reason: string }[];
}

/** The addresses that the export changed, by where they lead now. */
interface Links {
  toPages: number;
  toGitHub: number;
}

/** Exports a ref of the clone at `repo`. BUNDLE.md describes what comes out. */
export async function buildBundle(repo: string, ref: string): Promise<Bundle> {
  const commit = new Commit(repo, ref);
  const version = commit.release
    ? `v${commit.release.split(".").slice(0, 2).join(".")}`
    : "next";

  const sources = new Map<string, Source>();
  const source = (path: string): Source => {
    const known = sources.get(path) ?? readSource(path, commit.text(path));
    sources.set(path, known);
    return known;
  };

  const cli = cliReference(commit);
  const readme = source(README);
  const nav = navigation(commit, readme.headings, cli.kind !== "none");
  const entries = nav.sections.flatMap(({ pages }) => pages);
  const listed = entries.flatMap(({ heading }) => heading ?? []);

  const places: Places = {
    commit,
    root: `/${version}`,
    files: new Map(),
    headings: new Map(),
    source,
  };
  const pages: Page[] = [];
  const sections = nav.sections.map(({ title, pages: entriesOfSection }) => ({
    title,
    pages: entriesOfSection.map((entry) => {
      const { file, audience } = entry;
      if (file === CLI_DATA) {
        const route = fileRoute(file);
        places.files.set(file, route);
        return navEntry("CLI reference", audience, route, "cli.json");
      }
      const page = planPage(entry, source(file ?? README), listed, commit);
      pages.push(page);
      if (file !== null) places.files.set(file, page.route);
      else if (page.route === "") places.files.set(README, "");
      for (const heading of page.anchors.keys()) places.headings.set(heading, page);
      return navEntry(page.title, audience, page.route, pageFile(page));
    }),
  }));
  function navEntry(title: string, audience: string, route: string, file: string) {
    return { title, audience, route: address(places.root, route), file };
  }

  const problems = routeProblems(sections.flatMap((section) => section.pages));
  const files = new Map<string, string>();
  const links: Links = { toPages: 0, toGitHub: 0 };
  let words = 0;
  for (const page of pages) {
    const rendered = await renderPage(page, places);
    files.set(pageFile(page), rendered.text);
    problems.push(...rendered.problems);
    links.toPages += rendered.links.toPages;
    links.toGitHub += rendered.links.toGitHub;
    words += rendered.words;
  }
  if (problems.length > 0) throw new ExportError(problems);

  const left = readme.headings.filter((heading) => !places.headings.has(heading));
  const named = new Set([
    README,
    ...[...entries, ...nav.exclude].map(({ file }) => file),
  ]);
  const unnamed = commit.files("", ".md").filter((file) => !named.has(file));
  const excluded = [
    ...nav.exclude.map(({ file, reason }) => ({ file, heading: null, reason })),
    ...unnamed.map((file) => ({
      file,
      heading: null,
      reason: "outside docs/, and the navigation does not list it",
    })),
    ...left.map(({ text }) => ({
      file: README,
      heading: text,
      reason: "the navigation does not list it",
    })),
  ];
  files.set("cli.json", json(cli));
  files.set("nav.json", json({ sections, excluded }));

  const paths = [...files.keys()].sort();
  const hashes = paths.map((path) => [path, sha256(files.get(path) ?? "")]);
  const manifest = {
    format: FORMAT,
    exporter: EXPORTER,
    repository: REPOSITORY,
    ref,
    commit: commit.sha,
    version,
    files: Object.fromEntries(hashes),
  };
  files.set("manifest.json", json(manifest));
  const ordered = [...files].sort(([a], [b]) => (a < b ? -1 : 1));
  const report = { pages: pages.length, words, links, excluded };
  return { ref, commit: commit.sha, version, files: new Map(ordered), report };
}

export function sha256(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

function json(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function pageFile({ route }: Page): string {
  return `pages/${route || "index"}.md`;
}

function routeProblems(
  pages: { route: string; title: string; file: string }[],
): string[] {
  const problems: string[] = [];
  const seen = new Map<string, string>();
  for (const { route, title, file } of pages) {
    const other = seen.get(route) ?? seen.get(file);
    if (other) problems.push(`"${other}" and "${title}" are both at ${route}`);
    seen.set(route, title).set(file, title);
    if (!/^(?:\/[\p{L}\p{N}._-]+)+$/u.test(route)) {
      problems.push(`"${title}" is at ${route}, which is no plain address`);
    }
  }
  return problems;
}

/** A page's file, and what in its source stops the export. */
async function renderPage(page: Page, places: Places) {
  const { source, parts } = page;
  const problems: string[] = [];
  const problem = (offset: number, what: string) =>
    problems.push(`${source.path}:${lineAt(source.text, offset)}: ${what}`);

  const { edits, description, links } = readPage(page, places, problem);
  const { body, origin } = assemble(source, parts, edits);
  for (const { offset, reason } of await compileProblems(body)) {
    problem(origin(offset), reason);
  }

  const front = {
    title: page.title,
    description,
    source: source.path,
    ...(places.commit.lastChange(source.path) satisfies Change),
  };
  const lines = Object.entries(front).map(
    ([key, value]) => `${key}: ${JSON.stringify(value)}`,
  );
  const text = `---\n${lines.join("\n")}\n---\n\n${body}`;
  return { text, problems, links, words: countWords(body) };
}

/** The edits that make a page of its parts of the source, and the page's description. */
function readPage(
  page: Page,
  places: Places,
  problem: (offset: number, what: string) => void,
): { edits: Edit[]; description: string; links: Links } {
  const { source, parts, anchors } = page;
  const [title] = anchors.keys();
  const raise = title.depth - 1;
  const edits: Edit[] = [];
  const links: Links = { toPages: 0, toGitHub: 0 };
  let description = "";
  const defined = new Set<string>();
  const used: { id: string; start: number }[] = [];
  const pictures = new Set<string>();
  visit(source.tree, "imageReference", ({ identifier }) => {
    pictures.add(identifier);
  });

  if (title === source.headings[0]) {
    const beforeTitle = source.tree.children.find(
      (node) =>
        span(node)[0] < title.start &&
        !(node.type === "html" && besideComments(node.value) === ""),
    );
    if (beforeTitle) problem(span(beforeTitle)[0], "stands before the page's title");
  }

  visit(source.tree, (node, _, parent) => {
    const [start, end] = span(node);
    if (node.type === "root" || !parts.some(([a, b]) => start >= a && start < b)) return;
    switch (node.type) {
      case "heading": {
        if (raise === 0) break;
        const marks = /^#*/.exec(source.text.slice(start, end))?.[0].length ?? 0;
        if (marks > raise) edits.push({ start, end: start + raise, text: "" });
        else problem(start, "is a heading above the page's title");
        break;
      }
      case "paragraph":
        if (parent?.type === "root") description ||= summary(plainText(node));
        break;
      case "html":
        if (besideComments(node.value) === "") {
          // its line goes with it where a blank one is left to part its neighbours
          const alone = start === 0 || source.text.startsWith("\n\n", start - 2);
          const line = alone && source.text[end] === "\n" ? 1 : 0;
          edits.push({ start, end: end + line, text: "" });
        }
        break;
      case "link":
      case "image":
      case "definition": {
        if (node.type === "definition") defined.add(node.identifier);
        const image =
          node.type === "image" ||
          (node.type === "definition" && pictures.has(node.identifier));
        try {
          const to = rewrite(places, page, node.url, image);
          if (to === node.url) break;
          edits.push(readdress(source, node, to));
          links[/^[/#]/.test(to) ? "toPages" : "toGitHub"] += 1;
        } catch (error) {
          problem(start, `the link ${node.url} ${(error as Error).message}`);
        }
        break;
      }
      case "footnoteDefinition":
        defined.add(`^${node.identifier}`);
        break;
      case "linkReference":
      case "imageReference":
        used.push({ id: node.identifier, start });
        break;
      case "footnoteReference":
        used.push({ id: `^${node.identifier}`, start });
        break;
    }
  });
  for (const { id, start } of used) {
    if (!defined.has(id)) problem(start, `[${id}] is defined on another page`);
  }
  return { edits, description, links };
}

/** The first sentences of a paragraph, or its first words, within 200 characters. */
function summary(paragraph: string): string {
  const limit = 200;
  if (paragraph.length <= limit) return paragraph;
  const sentences = /^.*[.!?](?=\s)/.exec(paragraph.slice(0, limit + 1))?.[0];
  if (sentences) return sentences;
  const space = paragraph.lastIndexOf(" ", limit - 1);
  const words = paragraph.slice(0, space > 0 ? space : limit - 1);
  // a cut without a space can part the two halves of one character
  return `${words.replace(/[\ud800-\udbff]$/, "")}…`;
}

/** The parts of a source with their edits, and where each piece of the result is from. */
function assemble(source: Source, parts: Page["parts"], edits: Edit[]) {
  const pieces: { at: number; from: number }[] = [];
  let body = "";
  const add = (text: string, from: number) => {
    pieces.push({ at: body.length, from });
    body += text;
  };
  const inOrder = edits.toSorted((a, b) => a.start - b.start);
  for (const [start, end] of parts) {
    if (body !== "") add("\n\n", start);
    let from = start;
    for (const edit of inOrder) {
      if (edit.start < start || edit.start >= end) continue;
      add(source.text.slice(from, edit.start), from);
      add(edit.text, edit.start);
      from = edit.end;
    }
    add(source.text.slice(from, end).trimEnd(), from);
  }
  const origin = (offset: number) => {
    const piece = pieces.findLast(({ at }) => at <= offset);
    return piece ? piece.from + offset - piece.at : 0;
  };
  return { body: `${body.trimEnd()}\n`, origin };
}
