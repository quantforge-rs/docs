import assert from "node:assert/strict";
import { type ChildProcess, spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

const root = join(import.meta.dirname, "../..");
const next = join(root, "node_modules/next/dist/bin/next");
const nav = JSON.parse(readFileSync(join(root, "fixtures/bundle/nav.json"), "utf8"));
const routes: string[] = nav.sections.flatMap(
  ({ pages }: { pages: { route: string }[] }) => pages.map(({ route }) => route),
);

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

async function html(route: string): Promise<string> {
  const response = await fetch(address + route);
  assert.equal(response.status, 200, route);
  return response.text();
}

describe("the built site", () => {
  for (const route of ["/", ...routes, "/no/such/page"]) {
    it(`sends the security headers with ${route}`, async () => {
      const { headers } = await fetch(address + route);
      assert.equal(headers.get("x-content-type-options"), "nosniff");
      assert.equal(headers.get("referrer-policy"), "strict-origin");
      assert.equal(headers.get("x-frame-options"), "DENY");
      assert.equal(
        headers.get("permissions-policy"),
        "camera=(), microphone=(), geolocation=()",
      );
    });
  }

  it("has every page of the bundle, with one title each and kept from search engines", async () => {
    assert.equal(routes.length, 3);
    for (const route of routes) {
      const page = await html(route);
      assert.equal(page.match(/<h1[ >]/g)?.length, 1, route);
      assert.match(page, /<meta name="robots" content="noindex"/);
    }
  });

  it("answers 404 to a page that the bundle does not have", async () => {
    for (const route of ["/next/no-such-page", "/no/such/page"]) {
      assert.equal((await fetch(address + route)).status, 404, route);
    }
  });

  it("gives a heading the anchor that GitHub gives it", async () => {
    const page = await html("/next");
    const anchors = [...page.matchAll(/<h[1-4] id="([^"]+)" class="group/g)];
    assert.deepEqual(
      anchors.map(([, anchor]) => anchor),
      [
        "sample-pages",
        "text",
        "lists",
        "a-heading-with-code-in-it",
        "a-fourth-level",
        "text-1",
      ],
    );
  });

  it("shows braces and placeholders as the text they are", async () => {
    const page = await html("/next");
    assert.match(page, /Braces such as \{this\} are text/);
    assert.match(page, /or &lt;REMOTE&gt;\./);
  });

  it("shows an image from its own address", async () => {
    const page = await html("/next");
    assert.deepEqual(page.match(/<img [^>]*>/g), [
      '<img src="https://quantforge.rs/apple-icon.png" alt="The mark of QuantForge"/>',
    ]);
  });

  it("names the language of every block of code, and colors it with the brand", async () => {
    const page = await html("/next/code-blocks");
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
    const page = await html("/next/tables");
    assert.equal(page.match(/<table>/g)?.length, 3);
    assert.equal(page.match(/<div class="table-wrap" tabindex="0"><table>/g)?.length, 3);
  });
});
