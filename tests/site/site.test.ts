import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { get } from "node:http";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { parse } from "yaml";
import type { CliReference } from "../../exporter/cli-reference.ts";
import { readSource } from "../../exporter/markdown.ts";

const root = join(import.meta.dirname, "../..");
const next = join(root, "node_modules/next/dist/bin/next");

interface Page {
  title: string;
  route: string;
  /** The file, or the directory, of quantforge it was made from. */
  source: string;
  commit: string;
  updated: string;
  /** Its Markdown, front matter left out; `null` for a page of the CLI reference. */
  body: string | null;
}

interface Version {
  name: string;
  /** Its first page, where it has none at its own address. */
  first: string;
  sections: { title: string; pages: { title: string; route: string }[] }[];
  cli: CliReference & { commands: Record<string, unknown>[] };
  pages: Page[];
}

/** What a bundle has for the site, read without the code that makes the site of it. */
function readVersion(directory: string): Version {
  const read = (path: string) => readFileSync(join(directory, path), "utf8");
  const { version: name } = JSON.parse(read("manifest.json"));
  const { sections } = JSON.parse(read("nav.json"));
  const cli = JSON.parse(read("cli.json"));
  const listed: { title: string; route: string; file: string }[] = sections.flatMap(
    (section: { pages: unknown[] }) => section.pages,
  );
  const pages = listed.flatMap(({ title, route, file }): Page[] => {
    if (file === "cli.json") {
      const { source, commit, updated } = cli;
      const made = { source, commit, updated, body: null };
      const commands = cli.commands
        .map(({ path }: { path: string }) => path)
        .filter((path: string) => path.includes(" "))
        .map((path: string) => {
          return { title: path, route: commandRoute(route, path), ...made };
        });
      return [{ title, route, ...made }, ...commands];
    }
    const [, front, body] = /^---\n(.*?)\n---\n(.*)$/s.exec(read(file)) ?? [];
    return [{ ...parse(front), route, body }];
  });
  return { name, first: listed[0].route, sections, cli, pages };
}

function commandRoute(route: string, path: string): string {
  return [route, ...path.split(" ").slice(1)].join("/");
}

const versions = readdirSync(join(root, "bundles"))
  .map((name) => readVersion(join(root, "bundles", name)))
  .concat(readVersion(join(root, "fixtures/bundle")));
const pages = versions.flatMap((version) =>
  version.pages.map((page) => ({ ...page, version: version.name })),
);
const routes = pages.map(({ route }) => route);

const [latest] = versions
  .map(({ name }) => /^v(\d+)\.(\d+)$/.exec(name))
  .filter((release) => release !== null)
  .sort(([, a, b], [, c, d]) => Number(c) - Number(a) || Number(d) - Number(b))
  .map(([name]) => name);

/** Where production is, whatever address a build is read at. */
const site = "https://docs.quantforge.rs";

/** The text of a piece of HTML. */
function text(html: string): string {
  const entities: Record<string, string> = { lt: "<", gt: ">", quot: '"', amp: "&" };
  return html
    .replaceAll(/<svg.*?<\/svg>|<[^>]*>/gs, "")
    .replaceAll(/&#(x?)([\da-f]+);/gi, (_, hex, code) =>
      String.fromCodePoint(Number.parseInt(code, hex ? 16 : 10)),
    )
    .replaceAll(/&(lt|gt|quot|amp);/g, (_, name) => entities[name]);
}

let server: ChildProcess;
let address: string;

/** Starts what `pnpm build` made, on a free port. */
before(async () => {
  server = spawn(process.execPath, [next, "start", "--port", "0"], { cwd: root });
  address = await new Promise((resolve, reject) => {
    let said = "";
    const listen = (chunk: Buffer) => {
      said += chunk;
      const local = /http:\/\/localhost:\d+/.exec(said);
      if (local) resolve(local[0]);
    };
    server.stdout?.on("data", listen);
    server.stderr?.on("data", listen);
    server.on("exit", () => reject(new Error(`the site does not start: ${said}`)));
  });
});
after(() => server.kill());

const fetched = new Map<string, string>();

async function html(route: string): Promise<string> {
  const known = fetched.get(route);
  if (known !== undefined) return known;
  const response = await fetch(address + route);
  assert.equal(response.status, 200, route);
  const page = await response.text();
  fetched.set(route, page);
  return page;
}

/** Where an address redirects to, for now and not for good. */
async function redirect(route: string): Promise<string | null> {
  const response = await fetch(address + route, { redirect: "manual" });
  assert.equal(response.status, 307, route);
  return response.headers.get("location");
}

describe("the built site", () => {
  for (const route of ["/", "/next", "/next/cli", "/v0.0", "/no/such/page"]) {
    it(`sends the security headers with ${route}`, async () => {
      const { headers } = await fetch(address + route, { redirect: "manual" });
      assert.equal(headers.get("x-content-type-options"), "nosniff");
      assert.equal(headers.get("referrer-policy"), "strict-origin");
      assert.equal(headers.get("x-frame-options"), "DENY");
      assert.equal(
        headers.get("permissions-policy"),
        "camera=(), microphone=(), geolocation=()",
      );
    });
  }

  it("has every page of every bundle, with its one title", async () => {
    assert.equal(new Set(versions.map(({ cli }) => cli.kind)).size, 3);
    for (const { route, title } of pages) {
      const page = await html(route);
      const titles = [...page.matchAll(/<h1[ >].*?<\/h1>/gs)].map(([h1]) => text(h1));
      assert.deepEqual(titles, [`${title}Copy Anchor Link`], route);
    }
  });

  it("says on every page its version, its source at a commit, and when that changed", async () => {
    for (const { route, version, source, commit, updated } of pages) {
      const page = await html(route);
      const [line = ""] = /<article.*?<\/p>/s.exec(page) ?? [];
      const day = new Date(updated).toLocaleDateString("en-GB", {
        dateStyle: "long",
        timeZone: "UTC",
      });
      assert.ok(
        text(line).endsWith(
          `${version}${source} at ${commit.slice(0, 7)}Last changed ${day}`,
        ),
        `${route}: ${text(line)}`,
      );
      const kind = source.includes(".") ? "blob" : "tree";
      const link = `https://github.com/quantforge-rs/quantforge/${kind}/${commit}/${source}`;
      assert.ok(line.includes(`href="${link}"`), route);
    }
  });

  it("opens the latest release at /, and a version without a page there at its first", async () => {
    assert.equal(await redirect("/"), `/${latest}`);
    for (const { name, first } of versions) {
      if (routes.includes(`/${name}`)) await html(`/${name}`);
      else assert.equal(await redirect(`/${name}`), first);
    }
  });

  it("says over every page of next, and over no other, that it is unreleased", async () => {
    for (const { route, version } of pages) {
      const before = (await html(route)).split("<article")[0];
      const said = text(before).includes(
        "Unreleased: main, not the version that cargo install gives.",
      );
      assert.equal(said, version === "next", route);
    }
  });

  it("lists in the sidebar the sections of a version and their pages, in their order", async () => {
    for (const { first, sections } of versions) {
      const page = await html(first);
      const [, tree] =
        /<aside id="nd-sidebar".*?(<p class="inline-flex.*)<\/aside>/s.exec(page) ?? [
          "",
          "",
        ];
      const entries = [...tree.matchAll(/<(p|a) [^>]*?(?:href="([^"]*)")?>(.*?)<\/\1>/gs)]
        .map(([, , href, name]) => [text(name), href])
        .filter(([name]) => name !== "");
      const expected = sections.flatMap(({ title, pages }) => [
        [title, undefined],
        ...pages.map(({ title, route }) => [title, route]),
      ]);
      assert.deepEqual(entries, expected, first);
    }
  });

  it("answers 404 to a page or a version that no bundle has", async () => {
    for (const route of ["/next/no-such-page", "/v0.2/cli", "/v9.9", "/no/such/page"]) {
      assert.equal((await fetch(address + route)).status, 404, route);
    }
  });

  it("has the page and the heading that each link within it leads to", async () => {
    let count = 0;
    for (const { route } of pages) {
      const [article = ""] = /<article.*<\/article>/s.exec(await html(route)) ?? [];
      for (const [, href] of article.matchAll(/<a [^>]*?href="([/#][^"]*)"/g)) {
        const [path, anchor] = text(href).split("#");
        const target = await html(path || route);
        const id = decodeURIComponent(anchor ?? "");
        assert.ok(!anchor || target.includes(` id="${id}"`), `${route}: ${href}`);
        count += 1;
      }
    }
    assert.ok(count > 1000, `${count} links`);
  });

  it("gives every heading of every page the anchor that GitHub gives it", async () => {
    let count = 0;
    for (const { route, body } of pages) {
      if (body === null) continue;
      const page = await html(route);
      const anchors = [...page.matchAll(/<h[1-6] id="([^"]+)" class="group/g)];
      const { headings } = readSource(route, body);
      assert.deepEqual(
        anchors.map(([, anchor]) => text(anchor)),
        headings.map(({ anchor }) => anchor),
        route,
      );
      count += headings.length;
    }
    assert.ok(count > 500, `${count} headings`);
  });

  it("shows of every command each argument, with its variable and its default", async () => {
    const { cli, name } = versions.find(({ cli }) => cli.kind === "commands") as Version;
    for (const command of cli.commands) {
      const route = commandRoute(`/${name}/cli`, String(command.path));
      const page = await html(route);
      const rows = [...page.matchAll(/<tr>.*?<\/tr>/gs)].map(([row]) =>
        [...row.matchAll(/<td>(.*?)<\/td>/gs)].map(([, cell]) => text(cell)),
      );
      for (const argument of command.arguments as Record<string, string | null>[]) {
        const flag = argument.long ?? `<${argument.value_name}>`;
        const row = rows.find(([first = ""]) => first.split(/[ ,]+/).includes(flag));
        assert.ok(row, `${route} has no ${flag}`);
        for (const value of [argument.env, argument.default]) {
          if (value !== null)
            assert.ok(row.includes(value), `${route} ${flag}: ${value}`);
        }
      }
    }
  });

  it("shows the text of --help where a bundle has nothing else", async () => {
    const { cli, name } = versions.find(({ cli }) => cli.kind === "help") as Version;
    for (const { path, help } of cli.commands) {
      const page = await html(commandRoute(`/${name}/cli`, String(path)));
      const blocks = [...page.matchAll(/<pre.*?<\/pre>/gs)].map(([pre]) => text(pre));
      assert.deepEqual(blocks, [String(help).trimEnd()]);
    }
  });
});

/** What the head of a page says under a name, where it says it once. */
function said(page: string, name: string): string | undefined {
  const tags = [...page.matchAll(/<(?:meta|link) [^>]*>/g)]
    .map(([tag]) => tag)
    .filter((tag) => new RegExp(` (?:name|property|rel)="${name}"`).test(tag));
  assert.ok(tags.length < 2, `${name}: ${tags.join(" ")}`);
  const [, value] = / (?:content|href)="([^"]*)"/.exec(tags[0] ?? "") ?? [];
  return value === undefined ? undefined : text(value);
}

describe("what a search engine and a social network are told", () => {
  it("lets the pages of the latest release be indexed, each at its own address, and no other", async () => {
    for (const { route, version } of pages) {
      const page = await html(route);
      const indexed = version === latest;
      assert.equal(said(page, "robots"), indexed ? undefined : "noindex", route);
      assert.equal(said(page, "canonical"), indexed ? site + route : undefined, route);
    }
  });

  it("names in robots.txt a sitemap with those pages alone, and closes nothing", async () => {
    const robots = await html("/robots.txt");
    assert.match(robots, /^User-Agent: \*\nAllow: \/\n/);
    assert.doesNotMatch(robots, /Disallow/);
    assert.ok(robots.includes(`Sitemap: ${site}/sitemap.xml`));

    const listed = [
      ...(await html("/sitemap.xml")).matchAll(
        /<loc>(.*?)<\/loc>\s*<lastmod>(.*?)<\/lastmod>/g,
      ),
    ].map(([, address, changed]) => `${address} ${changed}`);
    const expected = pages
      .filter(({ version }) => version === latest)
      .map(({ route, updated }) => `${site}${route} ${updated}`);
    assert.deepEqual(listed.sort(), expected.sort());
  });

  it("asks for no index at any host but its own", async () => {
    const asked = (host: string) =>
      new Promise((resolve, reject) => {
        get(`${address}/${latest}`, { headers: { host } }, (response) => {
          response.resume();
          resolve(response.headers["x-robots-tag"]);
        }).on("error", reject);
      });
    assert.equal(await asked("docs.quantforge.rs"), undefined);
    for (const host of [
      "docs-git-a-branch.vercel.app",
      "docs-quantforge.rs",
      "localhost",
    ])
      assert.equal(await asked(host), "noindex", host);
  });

  it("gives every page a title, a description and a card of its own", async () => {
    for (const { route, title } of pages) {
      const page = await html(route);
      const [, name = ""] = /<title>(.*?)<\/title>/.exec(page) ?? [];
      assert.equal(text(name), `${title} — QuantForge docs`);
      assert.equal(said(page, "og:title"), title);
      const description = said(page, "description");
      assert.ok(description, `${route} has no description`);
      assert.equal(said(page, "og:description"), description);
      assert.equal(said(page, "og:url"), site + route);
      assert.equal(said(page, "twitter:card"), "summary_large_image");

      const card = said(page, "og:image");
      assert.equal(card, `${site}/og${route}.png`);
      const response = await fetch(card.replace(site, address));
      assert.equal(response.status, 200, card);
      assert.equal(response.headers.get("content-type"), "image/png");
      const image = Buffer.from(await response.arrayBuffer());
      // the width and the height, where a PNG begins
      assert.deepEqual([image.readUInt32BE(16), image.readUInt32BE(20)], [1200, 630]);
    }
  });
});

describe("the search", () => {
  interface Result {
    type: string;
    url: string;
  }

  async function search(query: string, version: string): Promise<Result[]> {
    const asked = new URLSearchParams({ query, tag: version });
    const response = await fetch(`${address}/api/search?${asked}`);
    assert.equal(response.status, 200);
    return response.json();
  }

  it("finds every page by its title, in its version and in no other", async () => {
    for (const { route, title, version } of pages) {
      const results = await search(title, version);
      assert.ok(
        results.some(({ type, url }) => type === "page" && url === route),
        `${route} is not found by "${title}"`,
      );
      for (const { url } of results) assert.equal(url.split(/[/#]/)[1], version, title);
    }
  });

  it("finds a flag in the version that has it, and nothing where no page does", async () => {
    const found = await search("--postgres-url", "next");
    assert.ok(found.some(({ url }) => url === "/next/configuration"));
    assert.deepEqual(await search("--postgres-url", "v0.2"), []);
  });

  it("leads to headings that are there", async () => {
    for (const { name } of versions) {
      const results = await search("quantforge", name);
      assert.ok(results.length > 0, name);
      for (const { url } of results) {
        const [path, anchor] = url.split("#");
        const page = await html(path);
        assert.ok(!anchor || page.includes(` id="${anchor}"`), url);
      }
    }
  });
});

describe("the page of an address that has none", () => {
  for (const route of ["/no/such/page", "/next/no-such-page"]) {
    it(`offers the search and every version at ${route}`, async () => {
      const response = await fetch(address + route);
      assert.equal(response.status, 404);
      const page = await response.text();
      assert.equal(said(page, "robots"), "noindex");
      const [content = ""] = /<h1.*<\/main>/s.exec(page) ?? [];
      assert.match(content, /<button[^>]* data-search-full=""/);
      const [list = ""] = /<nav aria-label="Versions">.*?<\/nav>/s.exec(content) ?? [];
      const links = [...list.matchAll(/<a [^>]*?href="([^"]*)"/g)].map(
        ([, href]) => href,
      );
      assert.deepEqual(links.sort(), versions.map(({ first }) => first).sort());
    });
  }
});

describe("a page of the fixture", () => {
  it("shows braces and placeholders as the text they are", async () => {
    const page = await html("/v0.0");
    assert.match(page, /Braces such as \{this\} are text/);
    assert.match(page, /or &lt;REMOTE&gt;\./);
  });

  it("shows an image from its own address", async () => {
    const page = await html("/v0.0");
    assert.deepEqual(page.match(/<img [^>]*>/g), [
      '<img src="https://quantforge.rs/apple-icon.png" alt="The mark of QuantForge"/>',
    ]);
  });

  it("names the language of every block of code, and colors it with the brand", async () => {
    const page = await html("/v0.0/code-blocks");
    const languages = [...page.matchAll(/<figcaption[^>]*>([^<]*)</g)];
    assert.deepEqual(
      languages.map(([, language]) => language),
      ["bash", "rust", "python", "toml", "json", "sql", "text", "text"],
    );
    assert.match(page, /<span style="color:var\(--code-accent\)">cargo<\/span>/);
    assert.match(page, /<span style="color:var\(--code-muted\)">\s+--symbol<\/span>/);
    assert.match(page, /<span style="color:var\(--code-accent\)">fn<\/span>/);
  });

  it("puts every table in a frame that scrolls and takes the focus", async () => {
    const page = await html("/v0.0/tables");
    assert.equal(page.match(/<table>/g)?.length, 3);
    assert.equal(page.match(/<div class="table-wrap" tabindex="0"><table>/g)?.length, 3);
  });
});
