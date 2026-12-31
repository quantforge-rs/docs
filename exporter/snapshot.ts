import { join } from "node:path";
import { parseArgs } from "node:util";
import { type Bundle, buildBundle, sha256 } from "./bundle.ts";
import { ExportError } from "./problems.ts";
import { differences } from "./verify.ts";
import { writeBundle } from "./write.ts";

const USAGE = `Usage: pnpm snapshot --ref <ref> [--out <dir>] [--repo <dir>] [--verify]

Exports the documentation of quantforge at a ref to a docs bundle (BUNDLE.md), and
reports its pages, its words, the links it changed and what it leaves out.

  --ref <ref>    a tag, a branch or a commit of the clone
  --out <dir>    where the bundle goes: a new or empty directory, or a bundle to replace
                 [default: bundles/<version>, for the tag of a release]
  --repo <dir>   the clone of quantforge, with its whole history [default: ../quantforge]
  --verify       write nothing: compare the export with the bundle at --out, name every
                 file that differs, and exit with 1 where one does`;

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
    if (ref && out !== "") return { ref, out, repo, verify };
  } catch (error) {
    console.error(`${(error as Error).message}\n`);
  }
  console.error(USAGE);
  process.exit(2);
}

const { ref, out, repo, verify } = options();
try {
  const bundle = await buildBundle(repo, ref);
  const directory = out ?? releaseDirectory(bundle.version);
  if (verify) compare(directory, bundle);
  else {
    writeBundle(directory, bundle);
    report(bundle);
  }
} catch (error) {
  if (!(error instanceof ExportError)) throw error;
  for (const problem of error.problems) console.error(problem);
  console.error(`\n${ref} was not exported: ${error.problems.length} to fix`);
  process.exitCode = 1;
}

/** Where this repository keeps the version of a release. */
function releaseDirectory(version: string): string {
  if (version !== "next") return join("bundles", version);
  throw new ExportError([
    `${ref} is not the tag of a release, which alone has a place in bundles/: name an --out`,
  ]);
}

function compare(directory: string, bundle: Bundle): void {
  const different = differences(directory, bundle);
  if (different.length === 0) {
    console.log(`${directory} is what ${ref} exports: ${bundle.files.size} files`);
    return;
  }
  console.log(`${directory} is not what ${ref} exports:`);
  for (const difference of different) console.log(`  ${difference}`);
  process.exitCode = 1;
}

function report(bundle: Bundle): void {
  const { pages, words, links, excluded } = bundle.report;
  console.log(`ref: ${ref}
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
