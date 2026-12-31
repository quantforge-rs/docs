/**
 * Holds every bundle under `bundles/` to what a reader needs of it (lib/checks.ts), and
 * `redirects.json` to the pages they have (docs/adr/0008). `next` is one of them after
 * `pnpm content`. Or it checks the bundles at the directories it is given.
 */
import { readdirSync } from "node:fs";
import { join } from "node:path";
import {
  bundleProblems,
  manifestOf,
  readPages,
  redirectProblems,
} from "../lib/checks.ts";
import { readFiles } from "../lib/content.ts";
import redirects from "../redirects.json" with { type: "json" };

const given = process.argv.slice(2);
const directories =
  given.length > 0 ? given : readdirSync("bundles").map((name) => join("bundles", name));

const problems: string[] = [];
const routes = new Map<string, Set<string>>();
for (const directory of directories) {
  const start = performance.now();
  try {
    const bundle = readFiles(directory);
    const pages = readPages(bundle);
    routes.set(manifestOf(bundle).version, new Set(pages.keys()));
    const found = bundleProblems(bundle, pages);
    problems.push(...found.map((problem) => `${directory}/${problem}`));
    const seconds = ((performance.now() - start) / 1000).toFixed(1);
    console.log(
      `${directory}: ${pages.size} pages, ${found.length} to fix, in ${seconds} s`,
    );
  } catch (error) {
    problems.push(`${directory}: ${(error as Error).message}`);
  }
}
if (given.length === 0) problems.push(...redirectProblems(redirects, routes));

for (const problem of problems) console.error(problem);
if (problems.length > 0) process.exitCode = 1;
