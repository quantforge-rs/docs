import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { buildBundle } from "../exporter/bundle.ts";
import { withoutGitVariables } from "../exporter/git.ts";
import { REPOSITORY } from "../exporter/links.ts";
import { writeBundle } from "../exporter/write.ts";
import { readFiles, siteContent } from "../lib/content.ts";

// Writes content/, which the site is built from: the releases in bundles/, and `next`,
// which is exported here from what is on quantforge's `main` now (docs/adr/0004).
const root = realpathSync(join(import.meta.dirname, ".."));
const published = join(root, "bundles");
const content = join(root, "content");
// what Vercel keeps from one build to the next
const clone = join(root, ".next/cache/quantforge.git");

function git(...args: string[]): void {
  const env = { ...withoutGitVariables(), GIT_TERMINAL_PROMPT: "0" };
  execFileSync("git", args, { env, stdio: ["ignore", "ignore", "inherit"] });
}

git("init", "--quiet", "--bare", clone);
git("-C", clone, "fetch", "--quiet", "--no-tags", REPOSITORY, "+main:main");
const next = await buildBundle(clone, "main");
writeBundle(join(published, "next"), next);

const bundles = readdirSync(published).map((version) =>
  readFiles(join(published, version)),
);
// the sample pages, as a release before every other: the gate tests the site with them
if (process.env.WITH_FIXTURE) bundles.push(readFiles(join(root, "fixtures/bundle")));

rmSync(content, { recursive: true, force: true });
for (const [path, text] of siteContent(bundles)) {
  mkdirSync(dirname(join(content, path)), { recursive: true });
  writeFileSync(join(content, path), text);
}
console.log(`content/ has ${bundles.length} versions, with next at ${next.commit}`);
