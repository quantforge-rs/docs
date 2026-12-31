import { posix } from "node:path";
import type { Definition, Image, Link } from "mdast";
import type { Commit } from "./git.ts";
import { type Heading, type Source, span } from "./markdown.ts";
import type { Page } from "./pages.ts";

export const REPOSITORY = "https://github.com/quantforge-rs/quantforge";
const RAW = "https://raw.githubusercontent.com/quantforge-rs/quantforge";
const ON_MAIN = new RegExp(`^${REPOSITORY}/(?:blob|tree)/main(?=[/?#]|$)`);

/** Whether an address is one outside the bundle, by its scheme or its host. */
export function isExternal(url: string): boolean {
  return /^(?:[a-z][a-z\d+.-]*:|\/\/)/i.test(url);
}

/** Whether an address is one of `quantforge` at a commit, as the export writes it. */
export function isPinned(url: string, commit: string): boolean {
  const pinned = [`${REPOSITORY}/blob`, `${REPOSITORY}/tree`, RAW];
  return pinned
    .map((start) => `${start}/${commit}`)
    .some(
      (start) => url.startsWith(start) && /^(?:[/?#]|$)/.test(url.slice(start.length)),
    );
}

/** Where the pages of a bundle are, for the links that lead to them. */
export interface Places {
  commit: Commit;
  /** The route a page's address starts with, such as `/v0.2`. */
  root: string;
  /** The pages that are whole files, and the CLI reference: the route of each file. */
  files: Map<string, string>;
  /** The page that holds a heading, for every heading that a page holds. */
  headings: Map<Heading, Page>;
  source(path: string): Source;
}

export function address(root: string, route: string): string {
  return route === "" ? root : `${root}/${route}`;
}

/** What an address in `page` becomes. It throws, with the reason, where it leads nowhere. */
export function rewrite(places: Places, page: Page, url: string, image: boolean): string {
  const { commit, root } = places;
  const onMain = ON_MAIN.test(url);
  if (!onMain && isExternal(url)) return url;

  const local = onMain ? `/${url.replace(ON_MAIN, "").replace(/^\//, "")}` : url;
  const [beforeAnchor, ...rest] = local.split("#");
  const target = decode(beforeAnchor.replace(/\?.*$/, ""));
  const anchor = decode(rest.join("#"));
  const from = page.source.path;
  const path = (
    target === ""
      ? from
      : target.startsWith("/")
        ? posix.normalize(target).slice(1)
        : posix.join(posix.dirname(from), target)
  ).replace(/^\.?\/*$|\/+$/, "");
  const kind = commit.kind(path);
  if (kind === null) throw new Error(`leads to ${path}, which is not there`);

  let suffix = "";
  if (anchor !== "") {
    const heading = path.endsWith(".md")
      ? places.source(path).headings.find((h) => h.anchor === anchor)
      : undefined;
    const holder = heading && places.headings.get(heading);
    if (holder) {
      const own = `#${holder.anchors.get(heading)}`;
      return holder === page ? own : address(root, holder.route) + own;
    }
    if (!heading && !(kind === "file" && hasLine(commit.text(path), anchor))) {
      throw new Error(`leads to #${anchor}, which ${path} does not have`);
    }
    // GitHub numbers the lines of a Markdown file in its plain view alone
    suffix = `${!heading && path.endsWith(".md") ? "?plain=1" : ""}#${anchor}`;
  } else {
    const route = places.files.get(path);
    if (route !== undefined) return address(root, route);
  }

  const encoded = path
    .split("/")
    .map((name) =>
      encodeURIComponent(name).replaceAll("(", "%28").replaceAll(")", "%29"),
    );
  const pinned = [commit.sha, ...encoded].join("/").replace(/\/$/, "");
  if (image) return `${RAW}/${pinned}`;
  return `${REPOSITORY}/${kind === "directory" ? "tree" : "blob"}/${pinned}${suffix}`;
}

/** Whether an anchor such as `L10` or `L10-L20` names lines that a file has. */
function hasLine(text: string, anchor: string): boolean {
  const lines = /^L([1-9]\d*)(?:-L([1-9]\d*))?$/.exec(anchor);
  if (!lines) return false;
  const last = text.replace(/\n$/, "").split("\n").length;
  return Number(lines[1]) <= last && Number(lines[2] ?? 1) <= last;
}

function decode(part: string): string {
  try {
    return decodeURIComponent(part);
  } catch {
    throw new Error("is no valid address");
  }
}

/** A replacement of a piece of a source. */
export interface Edit {
  start: number;
  end: number;
  text: string;
}

const DESTINATION = String.raw`\s*(?:<([^<>\n]*)>|((?:[^\s()\\]|\([^\s()]*\))+))`;
const LABEL = String.raw`\[(?:\\.|[^\\\]])*\]`;
const AFTER_TEXT = new RegExp(`^\\]\\(${DESTINATION}`);
const AFTER_IMAGE = new RegExp(`^!${LABEL}\\(${DESTINATION}`);
const AFTER_LABEL = new RegExp(`^${LABEL}:${DESTINATION}`);

/** The edit that gives a link, an image or a definition another address. */
export function readdress(
  source: Source,
  node: Link | Image | Definition,
  to: string,
): Edit {
  const [start, end] = span(node);
  const text = source.text.slice(start, end);
  if (node.type === "link" && !text.startsWith("[")) {
    // a bare address is its own text, and only an absolute one is a link
    const shown = text.replace(/^<|>$/g, "").replaceAll(/[\\`*_~[\]<>]/g, "\\$&");
    return { start, end, text: `[${shown}](${to})` };
  }
  const last = node.type === "link" ? node.children.at(-1) : undefined;
  const from = last ? span(last)[1] : node.type === "link" ? start + 1 : start;
  const pattern =
    node.type === "link" ? AFTER_TEXT : node.type === "image" ? AFTER_IMAGE : AFTER_LABEL;
  const found = pattern.exec(source.text.slice(from, end));
  const written = found?.[1] ?? found?.[2];
  // the address as Markdown reads it: where the two differ, the place was not found
  if (!found || written !== node.url) {
    throw new Error("is written in a way the exporter cannot rewrite: write it plainly");
  }
  const at = from + found[0].length - written.length - (found[1] === undefined ? 0 : 1);
  return { start: at, end: at + written.length, text: to };
}
