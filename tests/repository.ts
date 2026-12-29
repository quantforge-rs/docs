import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { after } from "node:test";
import { withoutGitVariables } from "../exporter/git.ts";

const made: string[] = [];
after(() => {
  for (const directory of made) rmSync(directory, { recursive: true, force: true });
});

export function temporary(): string {
  const directory = mkdtempSync(join(tmpdir(), "docs-bundle-"));
  made.push(directory);
  return directory;
}

/** Git without the settings of whoever runs the tests, so a commit's SHA is always the same. */
export function git(directory: string, ...args: string[]): string {
  return run(directory, args, "2026-01-01T00:00:00Z");
}

function run(directory: string, args: string[], date: string): string {
  const env = {
    ...withoutGitVariables(),
    GIT_AUTHOR_DATE: date,
    GIT_COMMITTER_DATE: date,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_AUTHOR_NAME: "A",
    GIT_AUTHOR_EMAIL: "a@example.com",
    GIT_COMMITTER_NAME: "A",
    GIT_COMMITTER_EMAIL: "a@example.com",
  };
  return execFileSync("git", ["-C", directory, ...args], { env, encoding: "utf8" });
}

export function write(directory: string, files: Record<string, string>): void {
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(directory, path)), { recursive: true });
    writeFileSync(join(directory, path), text);
  }
}

/**
 * A repository on the branch `main` with one commit for each set of files, an hour apart
 * from 2026-01-01T01:00:00+01:00 on, and a tag on the last.
 */
export function repository(commits: Record<string, string>[], tag?: string): string {
  const directory = temporary();
  git(directory, "init", "--quiet", "--initial-branch=main", "--object-format=sha1");
  commits.forEach((files, i) => {
    write(directory, files);
    git(directory, "add", ".");
    const date = `2026-01-01T0${i + 1}:00:00+01:00`;
    run(directory, ["commit", "--quiet", "--message", `change ${i + 1}`], date);
  });
  if (tag) git(directory, "tag", "--annotate", "--message", tag, tag);
  return directory;
}

/** A navigation of the format of `docs/nav.toml`, with one section. */
export function nav(...pages: string[]): string {
  const listed = pages.map((page) =>
    /\.(md|json)$/.test(page)
      ? `{ file = "${page}", audience = "users" }`
      : `{ heading = "${page}", audience = "users" }`,
  );
  return `format = 1\nexclude = []\n\n[[sections]]\ntitle = "All"\npages = [${listed.join(", ")}]\n`;
}
