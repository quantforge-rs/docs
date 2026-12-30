import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { evaluate } from "@mdx-js/mdx";
import { createElement } from "react";
import * as runtime from "react/jsx-runtime";
import { renderToStaticMarkup } from "react-dom/server";
import remarkGfm from "remark-gfm";
import { parse } from "yaml";
import { type Bundle, buildBundle, sha256 } from "../exporter/bundle.ts";
import { ExportError } from "../exporter/problems.ts";
import { git, nav, repository } from "./repository.ts";

const REPOSITORY = "https://github.com/quantforge-rs/quantforge";

type Files = Record<string, string>;

/** The bundle of a repository of one commit, whose README is a title unless it is given. */
function bundle(files: Files, tag?: string): Promise<Bundle> {
  return buildBundle(
    repository([{ "README.md": "# QuantForge\n", ...files }], tag),
    tag ?? "main",
  );
}

function read(bundle: Bundle, path: string): string {
  const text = bundle.files.get(path);
  assert.ok(text !== undefined, `${path} is not in ${[...bundle.files.keys()]}`);
  return text;
}

/** A page without its front matter. */
function body(bundle: Bundle, path: string): string {
  return read(bundle, path).replace(/^---\n[\s\S]*?\n---\n\n/, "");
}

function front(bundle: Bundle, path: string) {
  return parse(read(bundle, path).split("---\n")[1]);
}

/** What has to be fixed before the files can be exported. */
async function problems(files: Files, tag?: string): Promise<string[]> {
  try {
    await bundle(files, tag);
  } catch (error) {
    assert.ok(error instanceof ExportError, String(error));
    return error.problems;
  }
  return [];
}

describe("the manifest", () => {
  it("names the ref, its commit and every other file by its hash", async () => {
    const directory = repository([{ "README.md": "# QuantForge\n" }], "v0.2.0");
    const made = await buildBundle(directory, "v0.2.0");
    const manifest = JSON.parse(read(made, "manifest.json"));
    assert.equal(manifest.format, 1);
    assert.equal(manifest.ref, "v0.2.0");
    // the commit, and not the object of the annotated tag
    assert.equal(manifest.commit, git(directory, "rev-parse", "main").trim());
    const others = [...made.files].filter(([path]) => path !== "manifest.json");
    assert.deepEqual(
      Object.entries(manifest.files),
      others.map(([path, text]) => [path, sha256(text)]),
    );
  });

  it("gives a release its minor version, and every other ref next", async () => {
    const directory = repository([{ "README.md": "# QuantForge\n" }]);
    for (const tag of ["v0.3.0", "v0.3.12", "v0.3.0-rc.1", "nightly"]) {
      git(directory, "tag", tag);
    }
    git(directory, "branch", "v9.9.9");
    const versions = async (ref: string) => (await buildBundle(directory, ref)).version;
    assert.equal(await versions("v0.3.0"), "v0.3");
    assert.equal(await versions("v0.3.12"), "v0.3");
    for (const ref of ["v0.3.0-rc.1", "nightly", "main", "v9.9.9"]) {
      assert.equal(await versions(ref), "next", ref);
    }
  });
});

describe("the navigation", () => {
  const files: Files = {
    "README.md":
      "# QuantForge\n\nThe start.\n\n## 📚 Book ##\n\nThe book.\n\n### 🛰️ Far away\n\nFar.\n\n" +
      "#### Farther\n\n### Near\n\nNear.\n\n## Rest\n\n### Below\n",
    "docs/a.md": "# A\n",
    "docs/adr/README.md": "# Records\n",
    "docs/plan.md": "# Plan\n",
    "CHANGELOG.md": "# Changelog\n",
    "docs/nav.toml": `format = 1

[[sections]]
title = "Second first"
pages = [
  { file = "docs/adr/README.md", audience = "contributors" },
  { heading = "🛰️ Far away", audience = "operators" },
]

[[sections]]
title = "Rest"
pages = [
  { heading = "📚 Book ##", audience = "users" },
  { file = "docs/a.md", audience = "users" },
  { file = "CHANGELOG.md", audience = "users" },
]

[[exclude]]
file = "docs/plan.md"
reason = "a plan"
`,
  };

  it("is that of docs/nav.toml at the ref, with a route for each source", async () => {
    const { sections } = JSON.parse(read(await bundle(files), "nav.json"));
    const page = (title: string, audience: string, route: string) => ({
      title,
      audience,
      route: `/next/${route}`,
      file: `pages/${route}.md`,
    });
    assert.deepEqual(sections, [
      {
        title: "Second first",
        pages: [
          page("Records", "contributors", "adr"),
          page("🛰️ Far away", "operators", "guide/far-away"),
        ],
      },
      {
        title: "Rest",
        pages: [
          page("📚 Book", "users", "guide/book"),
          page("A", "users", "a"),
          page("Changelog", "users", "changelog"),
        ],
      },
    ]);
  });

  it("says what it leaves out, wherever in the repository it is", async () => {
    const more = {
      "RELEASE.md": "# Release\n",
      "spikes/a/README.md": "# A spike\n",
      "spikes/a/notes.txt": "no page\n",
    };
    const made = await bundle({ ...files, ...more });
    const { excluded } = JSON.parse(read(made, "nav.json"));
    const reason = "the navigation does not list it";
    const outside = `outside docs/, and ${reason}`;
    assert.deepEqual(excluded, [
      { file: "docs/plan.md", heading: null, reason: "a plan" },
      { file: "RELEASE.md", heading: null, reason: outside },
      { file: "spikes/a/README.md", heading: null, reason: outside },
      { file: "README.md", heading: "QuantForge", reason },
      { file: "README.md", heading: "Rest", reason },
      { file: "README.md", heading: "Below", reason },
    ]);
    assert.deepEqual(made.report.excluded, excluded);
  });

  it("splits the README along its headings, which move up with their page", async () => {
    const made = await bundle(files);
    assert.equal(
      body(made, "pages/guide/book.md"),
      "# 📚 Book ##\n\nThe book.\n\n## Near\n\nNear.\n",
    );
    assert.equal(
      body(made, "pages/guide/far-away.md"),
      "# 🛰️ Far away\n\nFar.\n\n## Farther\n",
    );
  });

  it("is refused where it does not fit the ref", async () => {
    const broken = nav(
      "docs/a.md",
      "docs/a.md",
      "docs/gone.md",
      "Gone",
      "README.md",
      "Two",
    );
    assert.deepEqual(
      await problems({
        "README.md": "# QuantForge\n\n## Two\n\n## Two\n",
        "docs/a.md": "# A\n",
        "docs/b.md": "# B\n",
        "docs/nav.toml": broken,
      }),
      [
        "docs/nav.toml: names docs/a.md twice",
        "docs/nav.toml: names docs/gone.md, which is not there",
        'docs/nav.toml: names the heading "Gone" of README.md, which is not there',
        "docs/nav.toml: names README.md, which is no page",
        'docs/nav.toml: names the heading "Two" of README.md, which is there twice',
        "docs/nav.toml: neither lists nor excludes docs/b.md",
      ],
    );
  });

  it("is refused in a format, or with a key, that this exporter does not know", async () => {
    const wrong = async (text: string) =>
      (await problems({ "docs/nav.toml": text })).join();
    const sound = nav("QuantForge");
    assert.equal(await wrong(sound), "");
    assert.match(await wrong(sound.replace("format = 1", "format = 2")), /is format 2/);
    assert.match(
      await wrong(sound.replace("title =", "name =")),
      /`sections` has not the/,
    );
    assert.match(
      await wrong(sound.replace("audience =", "for =")),
      /a page of "All" has/,
    );
    assert.match(await wrong(sound.replace('"users"', '"all"')), /has a page for "all"/);
    assert.match(await wrong(`icon = "book"\n${sound}`), /the unknown keys icon/);
    assert.match(await wrong("format ="), /does not parse/);
  });

  it("refuses two sources with one route", async () => {
    assert.deepEqual(
      await problems({
        "SECURITY.md": "# Policy\n",
        "docs/security.md": "# Threats\n",
        "docs/nav.toml": nav("SECURITY.md", "docs/security.md"),
      }),
      ['"Policy" and "Threats" are both at /next/security'],
    );
  });

  it("falls back to this repository's where the ref has none", async () => {
    const made = await bundle(
      {
        "README.md":
          "# QuantForge\n\nThe start.\n\n## Quickstart\n\nRun.\n\n## License\n\nMIT.\n",
        "CHANGELOG.md": "# Changelog\n\n## [0.2.0]\n",
        "docs/z.md": "# Z\n",
        "docs/b.md": "# B\n",
        "docs/shared-model.md": "# A record\n",
      },
      "v0.2.0",
    );
    const { sections, excluded } = JSON.parse(read(made, "nav.json"));
    assert.deepEqual(
      sections.map((section: { title: string; pages: { route: string }[] }) => [
        section.title,
        ...section.pages.map(({ route }) => route),
      ]),
      [
        ["Get started", "/v0.2", "/v0.2/guide/quickstart"],
        ["Changelog", "/v0.2/changelog"],
        ["More", "/v0.2/b", "/v0.2/z"],
      ],
    );
    assert.deepEqual(
      excluded.map(({ file }: { file: string }) => file),
      ["docs/shared-model.md"],
    );
    // what no page of its own holds stays on the README's
    assert.equal(
      body(made, "pages/index.md"),
      "# QuantForge\n\nThe start.\n\n## License\n\nMIT.\n",
    );
  });
});

describe("a page", () => {
  it("says what it was made from and when that last changed", async () => {
    const directory = repository([
      { "README.md": "# QuantForge\n", "docs/a.md": '# The "A": `a`\n\nIt\nis *a*.\n' },
      { "docs/b.md": "# B\n", "docs/nav.toml": nav("docs/a.md", "docs/b.md") },
    ]);
    const made = await buildBundle(directory, "main");
    assert.deepEqual(front(made, "pages/a.md"), {
      title: 'The "A": a',
      description: "It is a.",
      source: "docs/a.md",
      commit: git(directory, "rev-parse", "main~1").trim(),
      updated: "2026-01-01T00:00:00Z",
    });
    assert.equal(front(made, "pages/b.md").updated, "2026-01-01T01:00:00Z");
    assert.equal(front(made, "pages/b.md").description, "");
  });

  it("has the sentences or the words of its first paragraph that fit", async () => {
    const describe = async (paragraph: string) => {
      const page = `# A\n\n- a list\n\n${paragraph}\n`;
      const made = await bundle({ "docs/a.md": page, "docs/nav.toml": nav("docs/a.md") });
      return front(made, "pages/a.md").description;
    };
    const sentence = `${"word ".repeat(20)}ends in 0.3 here.`;
    assert.equal(await describe(`${sentence} ${sentence}`), sentence);
    assert.equal(await describe("word ".repeat(60)), `${"word ".repeat(39)}word…`);
    // without a space, and with a character of two halves at the cut
    assert.equal(await describe("x".repeat(300)), `${"x".repeat(199)}…`);
    assert.equal(
      await describe(`${"x".repeat(198)}${"🚀".repeat(9)}`),
      `${"x".repeat(198)}…`,
    );
  });

  it("starts with its title", async () => {
    const files = { "docs/nav.toml": nav("docs/a.md") };
    assert.deepEqual(await problems({ ...files, "docs/a.md": "Text.\n" }), [
      "docs/a.md: has no heading for its title",
    ]);
    assert.deepEqual(await problems({ ...files, "docs/a.md": "\nText.\n\n# A\n" }), [
      "docs/a.md:2: stands before the page's title",
    ]);
    // what is above the README's title stops the title's page, once, and no other
    const readme = "<p>A logo</p>\n\n# QuantForge\n\n## One\n\n## Two\n";
    const split = (...pages: string[]) =>
      problems({ "README.md": readme, "docs/nav.toml": nav(...pages) });
    assert.deepEqual(await split("One", "Two"), []);
    assert.deepEqual(await split("QuantForge", "One", "Two"), [
      "README.md:1: stands before the page's title",
    ]);
  });
});

describe("a link", () => {
  const files: Files = {
    "README.md":
      "# QuantForge\n\n## Start\n\n[a](#other) [b](#rest) [c](#-far)\n\n### Again\n\n" +
      "## Other\n\n### Again\n\n[d](#again) [e](#again-1)\n\n## 🛰 Far\n\n## Rest\n",
    "docs/a.md": "# A\n\n## Again\n\n## Again\n\nText.\n",
    "docs/dir/b.md": "# B\n",
    "docs/plan.md": "# Plan\n\n## Step\n",
    "docs/cli.json": '{ "format": 1, "commands": [{ "path": "quantforge" }] }\n',
    "src/a (b).rs": "one\ntwo\n",
    "docs/nav.toml": nav(
      "Start",
      "Other",
      "🛰 Far",
      "docs/a.md",
      "docs/dir/b.md",
      "docs/cli.json",
    ).replace("exclude = []", 'exclude = [{ file = "docs/plan.md", reason = "a plan" }]'),
  };
  /** What stands in `docs/dir/b.md` for a piece of Markdown. */
  const link = async (markdown: string) => {
    const directory = repository([{ ...files, "docs/dir/b.md": `# B\n\n${markdown}\n` }]);
    const made = await buildBundle(directory, "main");
    const sha = JSON.parse(read(made, "manifest.json")).commit;
    return body(made, "pages/dir/b.md").slice(5, -1).replaceAll(sha, "SHA");
  };

  it("to a page leads to its route, however it is written", async () => {
    for (const [markdown, expected] of [
      ["[x](../a.md)", "[x](/next/a)"],
      ["[`x`\ny](../a.md#again-1 'T')", "[`x`\ny](/next/a#again-1 'T')"],
      ["[x](<../a.md>)", "[x](</next/a>)"],
      ["[x](/docs/a.md)", "[x](/next/a)"],
      [`[x](${REPOSITORY}/blob/main/docs/a.md#again)`, "[x](/next/a#again)"],
      ["[x]\n\n[x]: ../a.md", "[x]\n\n[x]: /next/a"],
      ["[x](../cli.json)", "[x](/next/cli)"],
      ["[x](b.md)", "[x](/next/dir/b)"],
      ["[x](#b)", "[x](#b)"],
      ["[x](b.md#b)", "[x](#b)"],
    ]) {
      assert.equal(await link(markdown), expected, markdown);
    }
  });

  it("that is its own text keeps the text", async () => {
    const address = `${REPOSITORY}/blob/main/docs/a.md`;
    assert.equal(await link(`<${address}>`), `[${address}](/next/a)`);
    assert.equal(await link(`See ${address}.`), `See [${address}](/next/a).`);
  });

  it("to anything else in quantforge leads to GitHub at the commit", async () => {
    const pinned = `${REPOSITORY}/blob/SHA`;
    for (const [markdown, expected] of [
      ["[x](<../../src/a (b).rs>)", `[x](<${pinned}/src/a%20%28b%29.rs>)`],
      ["[x](../../src/a%20(b).rs#L1-L2)", `[x](${pinned}/src/a%20%28b%29.rs#L1-L2)`],
      ["[x](../../src/)", `[x](${REPOSITORY}/tree/SHA/src)`],
      [`[x](${REPOSITORY}/tree/main)`, `[x](${REPOSITORY}/tree/SHA)`],
      ["[x](../plan.md#step)", `[x](${pinned}/docs/plan.md#step)`],
      ["[x](../a.md?plain=1#L3)", `[x](${pinned}/docs/a.md?plain=1#L3)`],
      ["[x](../../README.md)", `[x](${pinned}/README.md)`],
      ["[x](../../README.md#rest)", `[x](${pinned}/README.md#rest)`],
      ["[x](../cli.json#L1)", `[x](${pinned}/docs/cli.json#L1)`],
      [
        "![x](../../src/a%20(b).rs)",
        "![x](https://raw.githubusercontent.com/quantforge-rs/quantforge/SHA/src/a%20%28b%29.rs)",
      ],
    ]) {
      assert.equal(await link(markdown), expected, markdown);
    }
  });

  it("to anywhere else, and a path in code, stay as they are", async () => {
    for (const markdown of [
      "[x](https://example.com/a.md#b)",
      "[x](mailto:a@example.com)",
      `[x](${REPOSITORY}/actions)`,
      `[x](${REPOSITORY}/blob/v0.1.0/README.md)`,
      `[x](${REPOSITORY}/blob/maintenance/README.md)`,
      "`[x](../a.md)`",
      "```md\n[x](../gone.md)\n```",
    ]) {
      assert.equal(await link(markdown), markdown);
    }
  });

  it("within the README follows its heading to the page that has it", async () => {
    const directory = repository([files]);
    const made = await buildBundle(directory, "main");
    const sha = git(directory, "rev-parse", "main").trim();
    assert.equal(
      body(made, "pages/guide/start.md"),
      `# Start\n\n[a](/next/guide/other#other) [b](${REPOSITORY}/blob/${sha}/README.md#rest) ` +
        "[c](/next/guide/far#-far)\n\n## Again\n",
    );
    // the second `Again` of the README is the first of its page
    assert.equal(
      body(made, "pages/guide/other.md"),
      "# Other\n\n## Again\n\n[d](/next/guide/start#again) [e](#again)\n",
    );
  });

  it("is counted by where it leads now, if the export changed it", async () => {
    const count = async (markdown: string) => {
      const page = { "docs/dir/b.md": `# B\n\n${markdown}\n` };
      return (await bundle({ ...files, ...page })).report.links;
    };
    // the README's own: a, c, d and e lead to pages, and b to GitHub
    const unchanged = "[x](#b) <https://example.com> `[x](../a.md)`";
    assert.deepEqual(await count(unchanged), { toPages: 4, toGitHub: 1 });
    const changed =
      "[x](../a.md) [y] [y]\n\n[y]: ../plan.md\n\n![z](../../src/a%20(b).rs)";
    assert.deepEqual(await count(changed), { toPages: 5, toGitHub: 3 });
  });

  it("that leads nowhere fails the export, with every file and line", async () => {
    const found = await problems({
      ...files,
      "README.md": files["README.md"].replace("(#other)", "(#gone)"),
      "docs/a.md": `# A

[x](gone.md) and
[x](#gone) and [x](dir/b.md#gone)

- [x](${REPOSITORY}/blob/main/docs/A.md)
- ![x](../gone.png)
- [x](../src/a%20(b).rs#L3)
- [x](../../elsewhere)
- [x](%zz)

[y]

[y]: plan.md#gone
`,
    });
    assert.deepEqual(found, [
      "README.md:5: the link #gone leads to #gone, which README.md does not have",
      "docs/a.md:3: the link gone.md leads to docs/gone.md, which is not there",
      "docs/a.md:4: the link #gone leads to #gone, which docs/a.md does not have",
      "docs/a.md:4: the link dir/b.md#gone leads to #gone, which docs/dir/b.md does not have",
      `docs/a.md:6: the link ${REPOSITORY}/blob/main/docs/A.md leads to docs/A.md, which is not there`,
      "docs/a.md:7: the link ../gone.png leads to gone.png, which is not there",
      "docs/a.md:8: the link ../src/a%20(b).rs#L3 leads to #L3, which src/a (b).rs does not have",
      "docs/a.md:9: the link ../../elsewhere leads to ../elsewhere, which is not there",
      "docs/a.md:10: the link %zz is no valid address",
      "docs/a.md:14: the link plan.md#gone leads to #gone, which docs/plan.md does not have",
    ]);
  });

  it("whose address is defined on another page fails the export", async () => {
    const readme =
      "# QuantForge\n\n## One\n\n[x][y] and a note[^1]\n\n## Two\n\n[y]: #two\n\n[^1]: N\n";
    assert.deepEqual(
      await problems({ "README.md": readme, "docs/nav.toml": nav("One", "Two") }),
      [
        "README.md:5: [y] is defined on another page",
        "README.md:5: [^1] is defined on another page",
      ],
    );
  });
});

describe("the Markdown of a page", () => {
  const page = (markdown: string) => ({
    "docs/a.md": `# A\n\n${markdown}\n`,
    "docs/nav.toml": nav("docs/a.md"),
  });
  /** What a reader sees of a page, through the compiler the site has for a `.md` file. */
  const seen = async (markdown: string) => {
    const text = body(await bundle(page(markdown)), "pages/a.md");
    const options = { ...runtime, format: "md" as const, remarkPlugins: [remarkGfm] };
    const { default: Page } = await evaluate(text, options);
    return renderToStaticMarkup(createElement(Page))
      .replaceAll(/<[^>]*>/g, "")
      .replaceAll("&lt;", "<")
      .replaceAll("&gt;", ">")
      .replaceAll("&#x27;", "'")
      .trim();
  };

  it("keeps placeholders and braces, in prose and in code", async () => {
    for (const text of [
      "Pass --remote <REMOTE> and {braces}, or {1 + 1}.",
      "<REMOTE>",
      "<JOB-ID> and </JOB-ID>\nand <path>",
      "import x from 'y'\n\nexport const z = {}",
    ]) {
      const shown = text.replace("\n\n", "\n");
      assert.equal(await seen(text), `A\n${shown}`);
    }
    assert.equal(await seen("`<REMOTE>` {`{}`}"), "A\n<REMOTE> {{}}");
    assert.equal(await seen("| a |\n| - |\n| <DIR> |"), "A\na<DIR>");
  });

  it("leaves out comments, and no text beside them", async () => {
    const text =
      "One.\n<!-- begin\n: x -->\n| a |\n| - |\n| b |\n<!-- end -->\n\nTwo<!-- x -->.";
    const made = await bundle(page(text));
    assert.equal(
      body(made, "pages/a.md"),
      "# A\n\nOne.\n\n| a |\n| - |\n| b |\n\n\nTwo.\n",
    );
  });

  it("fails the export where the page would lose HTML, naming file and line", async () => {
    const text =
      "One<!-- a\ncomment -->.\n\nTwo<br>lines and <REMOTE>.\n\n<details>\n<summary>S</summary>\n</details>";
    assert.deepEqual(await problems(page(text)), [
      "docs/a.md:6: <br> is HTML, which a page of plain Markdown loses",
      "docs/a.md:8: <details> is HTML, which a page of plain Markdown loses",
    ]);
  });

  it("has one kind of line end and no byte order mark", async () => {
    const files = { ...page(""), "docs/a.md": "\uFEFF# A\r\n\r\nOne\r\ntwo.\r\n" };
    assert.equal(body(await bundle(files), "pages/a.md"), "# A\n\nOne\ntwo.\n");
  });
});

describe("the changelog", () => {
  const changelog = `# Changelog

All changes.

## [Unreleased]

## [0.3.0] - 2026-02-01

### Added

- new

## [0.2.0] - 2026-01-01

### Added

- old ([0.3.0](#added), [0.2.0](#added-1))
`;

  it("of a release opens with that release's section", async () => {
    const made = await bundle({ "CHANGELOG.md": changelog }, "v0.2.0");
    assert.equal(
      body(made, "pages/changelog.md"),
      `# Changelog

All changes.

## [0.2.0] - 2026-01-01

### Added

- old ([0.3.0](#added-1), [0.2.0](#added))

## [0.3.0] - 2026-02-01

### Added

- new
`,
    );
  });

  it("keeps an Unreleased section that says something, below the release's", async () => {
    const text = changelog.replace("[Unreleased]\n", "[Unreleased]\n\n- later\n");
    const made = await bundle({ "CHANGELOG.md": text }, "v0.3.0");
    const headings = body(made, "pages/changelog.md").match(/^## .*/gm);
    assert.deepEqual(headings, [
      "## [0.3.0] - 2026-02-01",
      "## [Unreleased]",
      "## [0.2.0] - 2026-01-01",
    ]);
  });

  it("of a ref that is no release is as it was written", async () => {
    const made = await bundle({ "CHANGELOG.md": changelog });
    assert.equal(body(made, "pages/changelog.md"), changelog);
  });

  it("without the release's section fails the export", async () => {
    assert.deepEqual(await problems({ "CHANGELOG.md": changelog }, "v0.3.1"), [
      "CHANGELOG.md: has no section for 0.3.1",
    ]);
  });
});

describe("the CLI reference", () => {
  const snapshots: Files = {
    "tests/snapshots/version.txt": "quantforge 0.3.0\n",
    "tests/snapshots/root.txt": "QuantForge.\n\nUsage: quantforge [OPTIONS] <COMMAND>\n",
    "tests/snapshots/data-sync.txt": "Sync.\n\nUsage: quantforge data sync [OPTIONS]\n",
    "tests/snapshots/data.txt": "Data.\n\nUsage: quantforge data <COMMAND>\n",
    "tests/snapshots/version-check.txt": "V.\n\nUsage: quantforge version-check\n",
  };
  const data = '{ "format": 1, "commands": [{ "path": "quantforge", "summary": "Q" }] }';
  const reference = async (files: Files) => {
    const made = await bundle(files);
    const { sections } = JSON.parse(read(made, "nav.json"));
    const listed = JSON.stringify(sections).includes('"/next/cli"');
    return { listed, ...JSON.parse(read(made, "cli.json")) };
  };

  it("is docs/cli.json where the ref has it", async () => {
    const made = await reference({ ...snapshots, "docs/cli.json": data });
    assert.equal(made.kind, "commands");
    assert.equal(made.source, "docs/cli.json");
    assert.equal(made.updated, "2026-01-01T00:00:00Z");
    assert.deepEqual(made.commands, JSON.parse(data).commands);
    assert.ok(made.listed);
  });

  it("is the text of the help snapshots where it does not", async () => {
    const made = await reference(snapshots);
    assert.equal(made.kind, "help");
    assert.equal(made.source, "tests/snapshots");
    assert.deepEqual(made.commands, [
      { path: "quantforge", help: snapshots["tests/snapshots/root.txt"] },
      { path: "quantforge data", help: snapshots["tests/snapshots/data.txt"] },
      { path: "quantforge data sync", help: snapshots["tests/snapshots/data-sync.txt"] },
      {
        path: "quantforge version-check",
        help: snapshots["tests/snapshots/version-check.txt"],
      },
    ]);
    assert.ok(made.listed);
  });

  it("says it has none where the ref has neither", async () => {
    const none = {
      kind: "none",
      source: null,
      commit: null,
      updated: null,
      commands: [],
    };
    assert.deepEqual(await reference({}), { listed: false, ...none });
    const version = { "tests/snapshots/version.txt": "quantforge 0.3.0\n" };
    assert.deepEqual(await reference(version), { listed: false, ...none });
  });

  it("is refused in a format this exporter does not know", async () => {
    const wrong = async (text: string) =>
      (await problems({ "docs/cli.json": text })).join();
    assert.match(await wrong(data.replace("1", "2")), /is format 2/);
    assert.match(await wrong('{ "format": 1, "commands": [] }'), /lists no commands/);
    assert.match(await wrong("{"), /does not parse/);
    const file = "tests/snapshots/odd.txt";
    assert.deepEqual(await problems({ [file]: "Usage: [OPTIONS]\n" }), [
      `${file} has no usage line that names its command`,
    ]);
  });
});
