import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";
import { buildBundle } from "../exporter/bundle.ts";
import { askAddresses } from "../lib/external.ts";
import { runScript } from "./github.ts";
import { nav, repository, temporary, write } from "./repository.ts";

let server: Server;
let site: string;
/** How often each path was asked for. */
const asked = new Map<string, number>();

/** Another site: `/status/404` answers so, and `/later` is there from the third time on. */
before(async () => {
  server = createServer(({ url = "" }, response) => {
    const times = (asked.get(url) ?? 0) + 1;
    asked.set(url, times);
    const [, status] = /^\/status\/(\d+)/.exec(url) ?? [];
    if (url === "/moved") response.writeHead(301, { location: "/status/200" });
    else if (url === "/away") response.writeHead(301, { location: "/status/404" });
    else response.writeHead(url === "/later" && times < 3 ? 503 : Number(status ?? 200));
    response.end("a page");
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  site = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());

describe("what an address outside the site says", () => {
  for (const [path, state, said, times] of [
    ["/status/200", "alive", "200", 1],
    ["/moved", "alive", "200", 1],
    ["/later", "alive", "200", 3],
    ["/status/404", "dead", "404", 3],
    ["/status/410", "dead", "410", 3],
    ["/status/500", "dead", "500", 3],
    ["/away", "dead", "404", 3],
    // a site that turns programs away
    ["/status/202", "unknown", "202", 1],
    ["/status/403", "unknown", "403", 1],
    ["/status/429", "unknown", "429", 1],
  ] as const) {
    it(`is that it is ${state} by ${path}, asked ${times} times`, async () => {
      asked.clear();
      const answers = await askAddresses([site + path], 1);
      assert.deepEqual([...answers], [[site + path, { state, said }]]);
      assert.equal(asked.get(path), times);
    });
  }

  it("is that it is dead where nothing answers at all", async () => {
    // a name that is no host's, and never will be
    const answers = await askAddresses(["http://no-such-host.invalid/"], 1);
    const [{ state, said }] = answers.values();
    assert.equal(state, "dead");
    assert.match(said, /^E[A-Z_]+$/);
  });
});

describe("pnpm check:links", () => {
  async function bundle(page: string, tag?: string) {
    const files = { "README.md": "# Q\n", "docs/a.md": page, "docs/nav.toml": "" };
    files["docs/nav.toml"] = nav("docs/a.md");
    return Object.fromEntries(
      (await buildBundle(repository([files], tag), tag ?? "main")).files,
    );
  }

  async function check(pages: Record<string, string>) {
    const checkout = temporary();
    for (const [version, page] of Object.entries(pages)) {
      const tag = version === "next" ? undefined : `${version}.0`;
      write(join(checkout, "bundles", version), await bundle(page, tag));
    }
    const output = join(checkout, "output");
    writeFileSync(output, "");
    // not a `spawnSync`, which would hold up the server that this process has
    const run = spawn(
      process.execPath,
      [join(import.meta.dirname, "../scripts/check-links.ts")],
      { cwd: checkout, env: { ...process.env, GITHUB_OUTPUT: output, LINK_WAIT: "1" } },
    );
    let stdout = "";
    run.stdout.on("data", (chunk) => {
      stdout += chunk;
    });
    const status = await new Promise((resolve) => run.on("close", resolve));
    const [, dead] =
      /^dead<<(?:.*)\n(.*)\n.*\n$/s.exec(readFileSync(output, "utf8")) ?? [];
    return { status, stdout, dead };
  }

  it("passes where none is dead, and says which do not tell", async () => {
    const { status, stdout, dead } = await check({
      next: `# A\n\n[x](${site}/status/200#part) and [y](${site}/status/403).\n`,
      "v0.2": "# A\n",
    });
    assert.equal(status, 0);
    assert.match(stdout, /^Addresses outside the site in next and v0\.2: 2$/m);
    assert.ok(
      stdout.includes(`- <${site}/status/403> answers 403, in \`next/pages/a.md`),
    );
    assert.equal(dead, "");
  });

  it("fails on a dead one of next or of the latest release, with every place it is at", async () => {
    asked.clear();
    const page = `# A\n\n[x](${site}/status/404) and [y](${site}/status/200).\n`;
    const { status, dead } = await check({
      next: page,
      "v0.10": page,
      "v0.9": `# A\n\n[z](${site}/status/410)\n`,
    });
    assert.equal(status, 1);
    assert.equal(
      dead,
      `- <${site}/status/404> answers 404, in \`next/pages/a.md:11\`, \`v0.10/pages/a.md:11\``,
    );
    // an earlier release is not asked about, and one address in two versions is asked once
    assert.equal(asked.get("/status/410"), undefined);
    assert.equal(asked.get("/status/200"), 1);
  });
});

describe("the report of a check of the links", () => {
  const DOCS = "repos/quantforge-rs/docs";
  const list = `GET ${DOCS}/issues?state=open&creator=github-actions%5Bbot%5D&per_page=100`;
  const title = "The workflow links fails";
  const issue = { number: 3, title, html_url: "https://github.test/issues/3" };
  const other = { ...issue, number: 2, title: "The workflow detect fails" };
  const report = (answers: object, env: Record<string, string>) =>
    runScript(["report-links.ts"], { ...answers }, { env });

  it("opens an issue with the dead links, apart from that of detect", () => {
    const answers = { [list]: [other], [`POST ${DOCS}/issues`]: issue };
    const DEAD = "- <https://example.com/a> answers 404, in `next/pages/a.md:11`";
    const { status, stderr, writes } = report(answers, { RESULT: "failure", DEAD });
    assert.equal(status, 0, stderr);
    const [[call, sent], ...more] = writes;
    assert.deepEqual([call, sent.title, more], [`POST ${DOCS}/issues`, title, []]);
    assert.ok(sent.body.includes(`\n\n${DEAD}\n\n`));
    assert.ok(sent.body.includes("/quantforge-rs/docs/actions/runs/7"));
  });

  it("says of a run without a list that it did not come to an end", () => {
    const answers = { [list]: [issue], [`PATCH ${DOCS}/issues/3`]: issue };
    const { writes } = report(answers, { RESULT: "cancelled", DEAD: "" });
    assert.equal(writes.length, 1);
    assert.match(writes[0][1].body, /ended before it had asked every address/);
  });

  it("closes its own after a run that did not fail", () => {
    const answers = {
      [list]: [other, issue],
      [`PATCH ${DOCS}/issues/3`]: issue,
      [`POST ${DOCS}/issues/3/comments`]: {},
    };
    const { writes } = report(answers, { RESULT: "success", DEAD: "" });
    assert.deepEqual(
      writes.map(([call]: [string]) => call),
      [`POST ${DOCS}/issues/3/comments`, `PATCH ${DOCS}/issues/3`],
    );
  });
});
