import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { type Bundle, buildBundle, sha256 } from "./bundle.ts";
import { ExportError } from "./problems.ts";
import { differences } from "./verify.ts";
import { writeBundle } from "./write.ts";

const USAGE = `Usage: pnpm snapshot --ref <ref> [--out <dir>] [--repo <dir>] [--verify]
       pnpm snapshot --verify [--repo <dir>]

Exports the documentation of quantforge at a ref to a docs bundle (BUNDLE.md), and
reports its pages, its words, the links it changed and what it leaves out.

  --ref <ref>    a tag, a branch or a commit of the clone
  --out <dir>    where the bundle goes: a new or empty directory, or a bundle to replace
                 [default: bundles/<version>, for the tag of a release]
  --repo <dir>   the clone of quantforge, with its whole history [default: ../quantforge]
  --verify       write nothing: compare the export with the bundle at --out, name every
                 file that differs, and exit with 1 where one does. Without --ref, do so
                 for every version under bundles/, with the tag that its manifest names`;

function options() {
  try {
    const { values } = parseArgs({
      options: {
        ref: { type: "string" },
        out: { type: "string" },
        repo: { type: "string", default: "../quantforge" },
        verify: { type: "boolean", default: false },
        help: { type: "boolean", short: "h" },
      },
    });
    if (values.help) {
      console.log(USAGE);
      process.exit(0);
    }
    const { ref, out, repo, verify } = values;
    const all = verify && ref === undefined && out === undefined;
    if (all || (ref && out !== "")) return { ref, out, repo, verify };
  } catch (error) {
    console.error(`${(error as Error).message}\n`);
  }
  console.error(USAGE);
  process.exit(2);
}

const { ref, out, repo, verify } = options();
if (ref === undefined) await verifyVersions();
else {
  await exportRef(ref, (bundle) => {
    const directory = out ?? releaseDirectory(bundle);
    if (verify) compare(directory, bundle);
    else {
      writeBundle(directory, bundle);
      report(bundle);
    }
  });
}

/** Exports a ref and hands on its bundle, or says everything that stops the export. */
async function exportRef(ref: string, use: (bundle: Bundle) => void): Promise<void> {
  try {
    use(await buildBundle(repo, ref));
  } catch (error) {
    if (!(error instanceof ExportError)) throw error;
    for (const problem of error.problems) console.error(problem);
    console.error(`\n${ref} was not exported: ${error.problems.length} to fix`);
    process.exitCode = 1;
  }
}

/** Where this repository keeps the version of a release. */
function releaseDirectory({ ref, version }: Bundle): string {
  if (version !== "next") return join("bundles", version);
  throw new ExportError([
    `${ref} is not the tag of a release, which alone has a place in bundles/: name an --out`,
  ]);
}

function compare(directory: string, bundle: Bundle): void {
  const different = differences(directory, bundle);
  if (different.length === 0) {
    console.log(`${directory} is what ${bundle.ref} exports: ${bundle.files.size} files`);
    return;
  }
  fail(`${directory} is not what ${bundle.ref} exports:`);
  for (const difference of different) console.log(`  ${difference}`);
}

/** Compares every version under `bundles/` but `next`, which is no release. */
async function verifyVersions(): Promise<void> {
  const there = existsSync("bundles")
    ? readdirSync("bundles", { withFileTypes: true })
    : [];
  const versions = there
    .filter((entry) => !entry.isFile() && entry.name !== "next")
    .map(({ name }) => name)
    .sort();
  console.log(`versions: ${versions.length}`);
  for (const version of versions) {
    const directory = join("bundles", version);
    const tag = committedRef(directory);
    if (tag === null) {
      fail(`${directory} has no manifest.json that names its ref`);
      continue;
    }
    await exportRef(tag, (bundle) => {
      if (bundle.version === version) compare(directory, bundle);
      else fail(`${directory} is made from ${tag}, which is no release of ${version}`);
    });
  }
}

function committedRef(directory: string): string | null {
  try {
    const { ref } = JSON.parse(readFileSync(join(directory, "manifest.json"), "utf8"));
    return typeof ref === "string" ? ref : null;
  } catch {
    return null;
  }
}

function fail(what: string): void {
  console.log(what);
  process.exitCode = 1;
}

function report(bundle: Bundle): void {
  const { pages, words, links, excluded } = bundle.report;
  console.log(`ref: ${bundle.ref}
commit: ${bundle.commit}
version: ${bundle.version}
pages: ${pages}
words: ${words}
links rewritten to pages: ${links.toPages}
links pinned to GitHub: ${links.toGitHub}
manifest: sha256 ${sha256(bundle.files.get("manifest.json") ?? "")}
excluded: ${excluded.length}`);
  for (const { file, heading, reason } of excluded) {
    console.log(`  ${file}${heading === null ? "" : `, "${heading}"`}: ${reason}`);
  }
}
