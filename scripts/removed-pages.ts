/**
 * Holds a pull request to the pages it would take from the readers of a release. Each one
 * that the version had, or the version before a new one, needs a redirect in
 * `redirects.json`, or a line of the description that names it (docs/adr/0008). So does an
 * address that a redirect answered at.
 *
 * `ci.yml` runs it as `node scripts/removed-pages.ts HEAD^1`, on the merge of the pull
 * request into that commit. It reads the description as it is now, and not as it was when
 * the run was started, so a run that is repeated sees a line that was added.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { comparePages, previousVersion, releases } from "../exporter/compare.ts";
import { names, writtenByPeople } from "../exporter/description.ts";
import { withoutGitVariables } from "../exporter/git.ts";
import { gh } from "../exporter/github.ts";
import { readFiles } from "../exporter/read.ts";

const { GITHUB_REPOSITORY: repository = "", PULL_REQUEST: number = "" } = process.env;

const removed = removedPages(process.argv[2]);
const redirects = readRedirects(".");
const open = removed.filter(({ now }) => !Object.hasOwn(redirects, now));
const text =
  open.length > 0
    ? writtenByPeople(gh("GET", `repos/${repository}/pulls/${number}`).body ?? "")
    : "";
const unexplained = open.filter(({ route }) => !names(text, route));

console.log(
  `pages removed: ${removed.length}, with a redirect: ${removed.length - open.length}, named in the description: ${open.length - unexplained.length}`,
);
if (unexplained.length > 0) {
  for (const { route, now } of unexplained)
    console.error(`${route} is gone, and redirects.json has no ${now}`);
  console.error(`
Of each page, do one of the two, and run this job again:
- it has another name: add its old route and its new one to redirects.json
- it is gone for good: name it in the description, as it is written here, and say why.
  A line that a workflow or CodeRabbit wrote there does not count`);
  process.exitCode = 1;
}

function readRedirects(directory: string): Record<string, string> {
  const file = join(directory, "redirects.json");
  return existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
}

/** The pages that a release had at `base`, each with the route where it would be now. */
function removedPages(base: string): { route: string; now: string }[] {
  const before = mkdtempSync(join(tmpdir(), "bundles-"));
  try {
    const env = withoutGitVariables();
    const archive = execFileSync("git", ["archive", base], {
      env,
      maxBuffer: 1 << 28,
    });
    execFileSync("tar", ["-x", "-C", before], { input: archive });
    const published = releases(readdirSync(join(before, "bundles")));
    const led = Object.keys(readRedirects(before));
    const there = releases(existsSync("bundles") ? readdirSync("bundles") : []);
    return [...new Set([...published, ...there])].flatMap((version) => {
      const previous = previousVersion(version, published);
      if (previous === null) return [];
      const now = there.includes(version) ? readFiles(join("bundles", version)) : null;
      const changes = comparePages(readFiles(join(before, "bundles", previous)), now);
      const answered = led.filter(
        (route) =>
          previous === version &&
          route.startsWith(`/${version}/`) &&
          !changes.added.includes(route),
      );
      return (
        [...changes.removed, ...answered]
          .map((route) => ({ route, now: route.replace(`/${previous}`, `/${version}`) }))
          // the address of a version is there without a page of its own too
          .filter((page) => now === null || page.now !== `/${version}`)
      );
    });
  } finally {
    rmSync(before, { recursive: true, force: true });
  }
}
