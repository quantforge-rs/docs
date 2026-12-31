import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { LIMIT, part } from "../lib/part.ts";

const page = `# Storage

What it is.

## Backends

Two of them.

### SQLite

\`\`\`bash
# Backends
\`\`\`

> ## Quoted

### SQLite

Again.

## Limits

None.
`;

describe("a part of a page", () => {
  it("is the whole page without an anchor", () => {
    assert.equal(part(page, "/v0.2/storage"), page);
  });

  it("is a heading with what is below it, up to the next of its level or above", () => {
    const from = (start: string, end?: string) =>
      page.slice(page.indexOf(start), end ? page.indexOf(end) : undefined);
    assert.equal(part(page, "/", "storage"), page);
    assert.equal(part(page, "/", "backends"), from("## Backends", "## Limits"));
    assert.equal(part(page, "/", "sqlite"), from("### SQLite", "### SQLite\n\nAgain"));
    assert.equal(part(page, "/", "sqlite-1"), from("### SQLite\n\nAgain", "## Limits"));
    assert.equal(part(page, "/", "limits"), from("## Limits"));
  });

  it("is none for an anchor that no heading of the page itself has", () => {
    assert.equal(part(page, "/", "no-such"), undefined);
    assert.equal(part(page, "/", "quoted"), undefined);
  });

  const long = "A line of it.\n".repeat(LIMIT / 14 + 1);

  it("is the start of a text that is too long, and the path of each part of it", () => {
    const text = `# Log\n\nAll of it.\n\n## New\n\n### Added\n\n${long}\n## Old\n\nLittle.\n`;
    assert.equal(
      part(text, "/next/log"),
      `# Log

All of it.

[${text.length - "# Log\n\nAll of it.\n\n".length} more characters are in these parts, each read by its path.]

- New: \`/next/log#new\`
  - Added: \`/next/log#added\`
- Old: \`/next/log#old\`
`,
    );
    assert.equal(part(text, "/next/log", "old"), "## Old\n\nLittle.\n");
  });

  it("is cut at the end of a line where a text that is too long has no parts", () => {
    const cut = part(`# Log\n\n${long}`, "/next/log", "log") ?? "";
    const [text, note] = cut.split("\n[");
    assert.ok(cut.length <= LIMIT && cut.length > LIMIT - 1000);
    assert.ok(text.endsWith("A line of it.\n"));
    assert.match(
      note,
      /^Cut after \d+ of \d+ characters\. .*`\.md` has all of it\.\]\n$/,
    );
  });

  it("holds no more than an answer may, however long its start and its list are", () => {
    const parts = (count: number) =>
      Array.from({ length: count }, (_, at) => `## Part ${at}\n\nText.\n`).join("\n");
    const answer = (text: string) => {
      const given = part(text, "/next/log") ?? "";
      assert.ok(given.length <= LIMIT, String(given.length));
      return given;
    };
    const start = answer(`# Log\n\n${long}\n${parts(20)}`);
    assert.match(start, /A line of it\.\n\n\[Cut after \d+ of \d+ characters\. /);
    assert.match(start, /- Part 0: `\/next\/log#part-0`\n(- .*\n){18}- Part 19: .*\n$/);

    const list = answer(`# Log\n\nAll of it.\n\n${parts(3000)}`);
    assert.match(list, /^# Log\n\nAll of it\.\n\n\[\d+ more characters /);
    assert.match(list, /- Part \d+: `.*`\n\n\[More parts follow\. .*all of it\.\]\n$/);

    answer(`# Log\n\n${long}\n${parts(3000)}`);
    answer(`# Log\n\n${"a".repeat(LIMIT - 7)}\nend`);
  });
});
