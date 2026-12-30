import { parseArgs } from "node:util";
import { buildBundle, sha256 } from "./bundle.ts";
import { ExportError } from "./problems.ts";
import { writeBundle } from "./write.ts";

const USAGE = `Usage: pnpm snapshot --ref <ref> --out <dir> [--repo <dir>]

Exports the documentation of quantforge at a ref to a docs bundle (BUNDLE.md), and
reports its pages, its words, the links it changed and what it leaves out.

  --ref <ref>    a tag, a branch or a commit of the clone
  --out <dir>    where the bundle goes: a new or empty directory, or a bundle to replace
  --repo <dir>   the clone of quantforge, with its whole history [default: ../quantforge]`;

function options() {
  try {
    const { values } = parseArgs({
      options: {
        ref: { type: "string" },
        out: { type: "string" },
        repo: { type: "string", default: "../quantforge" },
        help: { type: "boolean", short: "h" },
      },
    });
    if (values.help) {
      console.log(USAGE);
      process.exit(0);
    }
    const { ref, out, repo } = values;
    if (ref && out) return { ref, out, repo };
  } catch (error) {
    console.error(`${(error as Error).message}\n`);
  }
  console.error(USAGE);
  process.exit(2);
}

const { ref, out, repo } = options();
try {
  const bundle = await buildBundle(repo, ref);
  writeBundle(out, bundle);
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
} catch (error) {
  if (!(error instanceof ExportError)) throw error;
  for (const problem of error.problems) console.error(problem);
  console.error(`\n${ref} was not exported: ${error.problems.length} to fix`);
  process.exitCode = 1;
}
