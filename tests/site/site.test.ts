import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { get } from "node:http";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import { parse } from "yaml";
import type { CliReference } from "../../exporter/cli-reference.ts";
import { readSource } from "../../exporter/markdown.ts";
import { LIMIT } from "../../lib/part.ts";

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
  server = spawn(process.execPath, [next, "start", "--port", "0"], {
    cwd: root,
    // as it was built, with the redirect of the gate's version (lib/redirects.ts)
    env: { ...process.env, WITH_FIXTURE: "1" },
  });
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
    const release = versions.find(({ name }) => name === latest) as Version;
    assert.equal(await redirect("/"), release.first);
    for (const { name, first } of versions) {
      if (routes.includes(`/${name}`)) await html(`/${name}`);
      else assert.equal(await redirect(`/${name}`), first);
    }
  });

  it("leads from /latest to the same address in the latest release", async () => {
    for (const path of [
      "",
      "/changelog",
      "/changelog?from=a-link",
      "/changelog.md",
      "/llms.txt",
      "/guide/quickstart",
    ])
      assert.equal(await redirect(`/latest${path}`), `/${latest}${path}`);
    assert.equal((await fetch(`${address}/latest/no-such-page`)).status, 404);
  });

  it("says where / leads, and on no other page, what each version is", async () => {
    const { first } = versions.find(({ name }) => name === latest) as Version;
    for (const { route } of pages) {
      const [list] =
        /<nav aria-label="Versions">.*?<\/nav>/s.exec(await html(route)) ?? [];
      if (route !== first) {
        assert.equal(list, undefined, route);
        continue;
      }
      const said = [...(list ?? "").matchAll(/<a [^>]*?href="([^"]*)".*?<\/a>/gs)].map(
        ([line, href]) => [href, text(line)],
      );
      const expected = versions.map(({ name, first }) => {
        if (name === "next")
          return [first, "nextUnreleasedWhat is on main, newer than any release."];
        if (name === latest)
          return [first, `${name}Latest releaseWhat cargo install quantforge gives.`];
        return [
          first,
          `${name}Earlier releaseFor an installation that has not been updated.`,
        ];
      });
      assert.deepEqual(said.sort(), expected.sort());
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

  it("leads on for good from the address a page had before, as Markdown too", async () => {
    for (const [from, to] of [
      ["/v0.0/blocks", "/v0.0/code-blocks"],
      ["/v0.0/blocks?a=b", "/v0.0/code-blocks?a=b"],
      ["/v0.0/blocks.md", "/v0.0/code-blocks.md"],
    ]) {
      const response = await fetch(address + from, { redirect: "manual" });
      assert.equal(response.status, 308, from);
      assert.equal(response.headers.get("location"), to);
    }
    const asked = { headers: { accept: "text/markdown" } };
    const page = await fetch(`${address}/v0.0/blocks`, asked);
    assert.equal(page.headers.get("content-type"), "text/markdown; charset=utf-8");
    assert.equal((await fetch(`${address}/v0.2/blocks`)).status, 404);
  });

  it("leads for good from an address with a slash at its end to the one without", async () => {
    for (const [from, to] of [
      ["/v0.2/", "/v0.2"],
      ["/next/cli/?from=a-link", "/next/cli?from=a-link"],
      ["/api/mcp/", "/api/mcp"],
    ]) {
      const response = await fetch(address + from, { redirect: "manual" });
      assert.equal(response.status, 308, from);
      assert.equal(response.headers.get("location"), to);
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

describe("what the site counts", () => {
  // read from the build, and not asked, since an answer would come from PostHog
  it("goes to PostHog in the EU, by an address that is led nowhere else", () => {
    const { redirects, rewrites } = JSON.parse(
      readFileSync(join(root, ".next/routes-manifest.json"), "utf8"),
    );
    const elsewhere = Object.values<{ source: string; destination: string }[]>(rewrites)
      .flat()
      .filter(({ destination }) => destination.startsWith("http"))
      .map(({ source, destination }) => [source, destination]);
    assert.deepEqual(elsewhere, [["/ingest/:path*", "https://eu.i.posthog.com/:path*"]]);
    for (const { regex, source } of redirects)
      assert.doesNotMatch("/ingest/e/", new RegExp(regex), source);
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
    const rules = await html("/robots.txt");
    assert.match(rules, /^User-Agent: \*\nAllow: \/\n/);
    assert.doesNotMatch(rules, /Disallow/);
    assert.ok(rules.includes(`Sitemap: ${site}/sitemap.xml`));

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

  /** The `X-Robots-Tag` of an address, asked for at a host. */
  const robots = (host: string, route: string) =>
    new Promise((resolve, reject) => {
      get(address + route, { headers: { host } }, (response) => {
        response.resume();
        resolve(response.headers["x-robots-tag"]);
      }).on("error", reject);
    });

  it("asks for no index at any host but its own", async () => {
    assert.equal(await robots("docs.quantforge.rs", `/${latest}`), undefined);
    for (const host of [
      "docs-git-a-branch.vercel.app",
      "docs-quantforge.rs",
      "localhost",
    ])
      assert.equal(await robots(host, `/${latest}`), "noindex", host);
  });

  it("asks for none of what a tool reads, at its own host too", async () => {
    for (const { name, first } of versions) {
      for (const route of [`${first}.md`, `/${name}/llms.txt`, `/${name}/llms-full.txt`])
        assert.equal(await robots("docs.quantforge.rs", route), "noindex", route);
    }
    for (const route of ["/llms.txt", "/llms-full.txt"])
      assert.equal(await robots("docs.quantforge.rs", route), "noindex", route);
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

describe("what a tool reads", () => {
  /** What an address answers to a request that accepts `accept`. */
  async function read(route: string, accept = "*/*") {
    const response = await fetch(address + route, { headers: { accept } });
    assert.equal(response.status, 200, route);
    return { type: response.headers.get("content-type"), response };
  }

  async function markdown(route: string, accept?: string): Promise<string> {
    const { type, response } = await read(route, accept);
    assert.equal(type, "text/markdown; charset=utf-8", route);
    return response.text();
  }

  async function plain(route: string): Promise<string> {
    const { type, response } = await read(route);
    assert.equal(type, "text/plain; charset=utf-8", route);
    return response.text();
  }

  it("gives every page as the Markdown of its bundle, under what it describes", async () => {
    for (const { route, title, version, body, source, commit, updated } of pages) {
      const [, front, text] =
        /^---\n(.*?)\n---\n(.*)$/s.exec(await markdown(`${route}.md`)) ?? [];
      const kind = source.includes(".") ? "blob" : "tree";
      assert.deepEqual(parse(front), {
        url: site + route,
        version: version === "next" ? "next, unreleased" : version,
        source: `https://github.com/quantforge-rs/quantforge/${kind}/${commit}/${source}`,
        updated,
      });
      if (body === null) assert.ok(text.startsWith(`\n# ${title}\n`), route);
      else assert.equal(text, body, route);
    }
  });

  it("gives the same at the page's own address to a client that prefers Markdown", async () => {
    for (const { route } of pages) {
      const asked = await markdown(route, "text/markdown, text/html, */*");
      assert.equal(asked, await markdown(`${route}.md`), route);
    }
    for (const accept of [
      "*/*",
      "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
      "text/html, text/markdown;q=0.5",
    ]) {
      const { type } = await read(`/${latest}`, accept);
      assert.equal(type, "text/html; charset=utf-8", accept);
    }
  });

  it("leads from a version without a page of its own to its first, as Markdown", async () => {
    for (const { name, first } of versions) {
      if (routes.includes(`/${name}`)) continue;
      assert.equal(await redirect(`/${name}.md`), `${first}.md`);
      assert.equal(
        await markdown(`/${name}`, "text/markdown"),
        await markdown(`${first}.md`),
      );
    }
  });

  it("answers 404 where there is no page", async () => {
    const accept = { headers: { accept: "text/markdown" } };
    for (const route of ["/next/no-such-page", "/v9.9", "/v0.2/cli"]) {
      assert.equal((await fetch(`${address}${route}.md`)).status, 404, route);
      assert.equal((await fetch(address + route, accept)).status, 404, route);
    }
    for (const route of ["/v9.9/llms.txt", "/v9.9/llms-full.txt"])
      assert.equal((await fetch(address + route)).status, 404, route);
  });

  it("lists in the llms.txt of a version its sections and pages, and the other versions", async () => {
    for (const { name, sections, pages } of versions) {
      const index = await plain(`/${name}/llms.txt`);
      assert.ok(index.startsWith(`# QuantForge ${name}\n\n> `), name);
      assert.equal(/\bunreleased\b/.test(index.split("\n## ")[0]), name === "next", name);
      const titles = [...index.matchAll(/^## (.*)$/gm)].map(([, title]) => title);
      assert.deepEqual(titles, [...sections.map(({ title }) => title), "Other versions"]);

      const links = [...index.matchAll(/^- \[(.*?)\]\((.*?)\)/gm)];
      const others = versions.filter((version) => version.name !== name);
      assert.deepEqual(
        links.slice(0, pages.length).map(([, title, url]) => [title, url]),
        pages.map(({ title, route }) => [title, `${site}${route}.md`]),
      );
      assert.deepEqual(
        links
          .slice(pages.length)
          .map(([, , url]) => url)
          .sort(),
        others.map((version) => `${site}/${version.name}/llms.txt`).sort(),
      );
    }
  });

  it("has in the llms-full.txt of a version all of its pages, in their order", async () => {
    for (const { name, pages } of versions) {
      const texts = await Promise.all(pages.map(({ route }) => markdown(`${route}.md`)));
      assert.equal(await plain(`/${name}/llms-full.txt`), texts.join("\n"), name);
    }
  });

  it("has at the root those of the latest release", async () => {
    for (const file of ["llms.txt", "llms-full.txt"])
      assert.equal(await plain(`/${file}`), await plain(`/${latest}/${file}`));
  });
});

describe("the MCP endpoint", () => {
  let clients = 0;

  /** A client at an address of its own, since the endpoint counts what each one asks. */
  async function connect(mode: "auto" | "legacy" = "auto"): Promise<Client> {
    clients += 1;
    const client = new Client(
      { name: "test", version: "1.0.0" },
      { versionNegotiation: { mode } },
    );
    await client.connect(
      new StreamableHTTPClientTransport(new URL("/api/mcp", address), {
        requestInit: { headers: { "x-forwarded-for": `192.0.2.${clients}` } },
      }),
    );
    return client;
  }

  async function call(client: Client, name: string, given: Record<string, unknown>) {
    const { content, isError = false } = await client.callTool({
      name,
      arguments: given,
    });
    const [first] = content as { type: string; text: string }[];
    assert.equal(first.type, "text");
    return { text: first.text, isError };
  }

  /** The versions of the pages that a search lists by their paths. */
  const named = (text: string) =>
    new Set([...text.matchAll(/^ *- `\/([^/`#]+)/gm)].map(([, version]) => version));

  it("offers three tools that only read, to clients of either protocol", async () => {
    for (const mode of ["auto", "legacy"] as const) {
      const client = await connect(mode);
      const { tools } = await client.listTools();
      assert.deepEqual(tools.map(({ name }) => name).sort(), [
        "get_page",
        "list_pages",
        "search",
      ]);
      for (const { name, annotations, inputSchema } of tools) {
        assert.equal(annotations?.readOnlyHint, true, name);
        const { version } = inputSchema.properties as Record<string, { enum: string[] }>;
        assert.deepEqual(
          version.enum.toSorted(),
          versions.map(({ name }) => name).sort(),
        );
        assert.ok(!inputSchema.required?.includes("version"), name);
      }
      await client.close();
    }
  });

  it("searches the latest release, and another version where it is asked to", async () => {
    const client = await connect();
    const { text } = await call(client, "search", { query: "quantforge" });
    assert.deepEqual([...named(text)], [latest]);

    const none = await call(client, "search", { query: "xyzzy" });
    assert.match(none.text, new RegExp(`^No page of ${latest} has every word`));
    const flag = { query: "--postgres-url", version: "next" };
    const found = await call(client, "search", flag);
    assert.deepEqual([...named(found.text)], ["next"]);
    assert.match(found.text, /^- `\/next\/configuration`: Configuration$/m);
    for (const line of found.text.split("\n")) assert.ok(line.length < 400, line);
    await client.close();
  });

  it("reads a page of the latest release, and of another version by its path or the parameter", async () => {
    const client = await connect();
    // the front matter, which names the page and its version: a changelog can be too long
    // for one answer
    const front = (text: string) => {
      const [found] = /^---\n.*?\n---\n/s.exec(text) ?? [];
      assert.ok(found, text.slice(0, 200));
      return found;
    };
    for (const [given, version] of [
      [{ path: "changelog" }, latest],
      [{ path: "/next/changelog" }, "next"],
      [{ path: "changelog", version: "next" }, "next"],
      [{ path: `/${latest}/changelog`, version: "next" }, "next"],
      [{ path: `${site}/next/changelog.md` }, "next"],
      [{ path: `${site}/next/changelog.md?raw=1` }, "next"],
      [{ path: `${site}/latest/changelog` }, latest],
      [{ path: "/latest/changelog", version: "next" }, "next"],
    ] as const) {
      const { text, isError } = await call(client, "get_page", given);
      assert.equal(isError, false);
      const page = await (await fetch(`${address}/${version}/changelog.md`)).text();
      assert.equal(front(text), front(page), JSON.stringify(given));
    }
    await client.close();
  });

  it("reads a page by the address it had before", async () => {
    const client = await connect();
    const page = await (await fetch(`${address}/v0.0/code-blocks.md`)).text();
    for (const path of ["/v0.0/blocks", `${site}/v0.0/blocks.md`]) {
      const { text, isError } = await call(client, "get_page", { path });
      assert.equal(isError, false, path);
      assert.equal(text, page);
    }
    await client.close();
  });

  it("reads the part of a page that a search leads to", async () => {
    const client = await connect();
    const path = "/next/configuration#storage-backends";
    const { text } = await call(client, "get_page", { path });
    assert.match(
      text,
      /^---\nurl: ".*\/next\/configuration"\nversion: "next, unreleased"\n/,
    );
    assert.match(text, /\n---\n\n## Storage backends\n/);
    assert.equal(text.match(/^## /gm)?.length, 1);
    await client.close();
  });

  it("keeps every answer to what a client takes, and says where the rest is", async () => {
    const long = pages.filter(({ body }) => body && body.length > LIMIT);
    assert.ok(long.length > 0);
    const client = await connect();
    for (const { route } of long) {
      const { text } = await call(client, "get_page", { path: route });
      assert.ok(text.length < LIMIT + 1000, `${route}: ${text.length}`);
      const [part] = /(?<=`)\/[^`]*#[^`]+(?=`\n)/.exec(text) ?? [];
      assert.ok(part?.startsWith(`${route}#`), route);
      assert.equal((await call(client, "get_page", { path: part })).isError, false, part);
    }
    await client.close();
  });

  it("lists the pages of a version as its llms.txt does", async () => {
    const client = await connect();
    for (const given of [{}, { version: "next" }]) {
      const { text } = await call(client, "list_pages", given);
      const { version = latest } = given as { version?: string };
      assert.equal(text, await (await fetch(`${address}/${version}/llms.txt`)).text());
    }
    await client.close();
  });

  it("says what is wrong with a page or a version that is not there", async () => {
    const client = await connect();
    for (const [given, reason] of [
      [{ path: "/next/no-such-page" }, /no page at "\/next\/no-such-page"/],
      [{ path: `/${latest}/changelog#no-such-part` }, /has no heading "#no-such-part"/],
      [{ path: "changelog", version: "v9.9" }, /version/],
    ] as const) {
      const { text, isError } = await call(client, "get_page", given);
      assert.equal(isError, true);
      assert.match(text, reason);
    }
    await client.close();
  });

  it("refuses an address that asks too much, by the messages it sends, and no other", async () => {
    const list = { jsonrpc: "2.0", id: 1, method: "tools/list" };
    const post = (from: string, body: unknown) =>
      fetch(`${address}/api/mcp`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "x-forwarded-for": from,
        },
        body: JSON.stringify(body),
      });
    const batch = Array.from({ length: 100 }, (_, id) => ({ ...list, id }));
    assert.equal((await post("198.51.100.1", batch)).status, 200);
    for (let sent = batch.length; sent < 120; sent += 1)
      assert.equal((await post("198.51.100.1", list)).status, 200);

    const refused = await post("198.51.100.1", list);
    assert.equal(refused.status, 429);
    const wait = Number(refused.headers.get("retry-after"));
    assert.ok(wait > 0 && wait <= 60, `${wait} seconds`);
    assert.match((await refused.json()).error.message, /^Too many requests\./);
    assert.equal((await post("198.51.100.2", list)).status, 200);
  });

  it("takes messages alone: no stream is opened, and nothing deleted", async () => {
    for (const method of ["GET", "DELETE", "PUT"])
      assert.equal((await fetch(`${address}/api/mcp`, { method })).status, 405, method);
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
