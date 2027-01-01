/**
 * Proposes an exported release as a version of this repository: a commit on the branch
 * `snapshot/<version>`, and its pull request, which is opened or brought up to date.
 *
 * `snapshot.yml` runs it on `main`, as `node exporter/propose.ts <directory of the bundle>`,
 * where the token can write. So it imports nothing that has to be installed. GitHub makes
 * the commit, and signs it.
 */
import { createHash } from "node:crypto";
import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { type Changes, comparePages, previousVersion } from "./compare.ts";
import { FROM, TO } from "./description.ts";
import { gh } from "./github.ts";
import { readFiles } from "./read.ts";

const {
  GITHUB_REPOSITORY: repository = "",
  GITHUB_SHA: main = "",
  BASE: base = "main",
} = process.env;

const bundle = readFiles(process.argv[2]);
const { ref, commit, version } = manifestOf(bundle);
if (!/^v\d+\.\d+$/.test(version) || !ref.startsWith(`${version}.`)) {
  throw new Error(`${ref} is not the tag of a release, and no version is made from it`);
}
const directory = `bundles/${version}`;
const branch = `snapshot/${version}`;

const published = existsSync("bundles") ? readdirSync("bundles") : [];
const previous = previousVersion(version, published);
const before = previous === null ? null : readFiles(join("bundles", previous));
const title =
  previous === version
    ? `feat: replace ${version} of the documentation with that of ${ref}`
    : `feat: add ${version} of the documentation, from ${ref}`;

if (commitBundle()) console.log(proposeBranch());
else console.log(`${directory} is what ${ref} exports already: nothing to propose`);

/** Puts the bundle on the branch, and says whether there is a branch to propose. */
function commitBundle(): boolean {
  const refs = github("GET", `git/matching-refs/heads/${branch}`);
  const head = refs.find((found: { ref: string }) => found.ref === `refs/heads/${branch}`)
    ?.object.sha;
  const { tree } = github("GET", `git/trees/${head ?? main}?recursive=1`);
  const there = new Map<string, string>(
    tree
      .filter(({ path }: { path: string }) => path.startsWith(`${directory}/`))
      .filter(({ type }: { type: string }) => type === "blob")
      .map(({ path, sha }: { path: string; sha: string }) => [path, sha]),
  );
  const files = new Map(
    [...bundle].map(([path, bytes]) => [`${directory}/${path}`, bytes]),
  );
  const additions = [...files]
    .filter(([path, bytes]) => there.get(path) !== blobSha(bytes))
    .map(([path, bytes]) => ({ path, contents: bytes.toString("base64") }));
  const deletions = [...there.keys()]
    .filter((path) => !files.has(path))
    .map((path) => ({ path }));
  if (additions.length + deletions.length === 0) return head !== undefined;

  if (!head) github("POST", "git/refs", { ref: `refs/heads/${branch}`, sha: main });
  gh("POST", "graphql", {
    query:
      "mutation ($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { oid } } }",
    variables: {
      input: {
        branch: { repositoryNameWithOwner: repository, branchName: branch },
        expectedHeadOid: head ?? main,
        message: { headline: title },
        fileChanges: { additions, deletions },
      },
    },
  });
  return true;
}

/** Opens the branch's pull request, or brings the open one up to date. Returns its address. */
function proposeBranch(): string {
  const [owner] = repository.split("/");
  const query = new URLSearchParams({
    state: "open",
    base,
    head: `${owner}:${branch}`,
  });
  const [open] = github("GET", `pulls?${query}`);
  const body = describe(open?.body ?? "");
  const request = open
    ? github("PATCH", `pulls/${open.number}`, { title, body })
    : github("POST", "pulls", { title, body, head: branch, base });
  return request.html_url;
}

/** The description with this export in it. What others wrote around it stays. */
function describe(description: string): string {
  const changes = comparePages(before, bundle);
  // the address of a version is there without a page of its own too
  const gone = changes.removed.filter((route) => route !== `/${previous}`);
  const from = before ? `\`${previous}\`, made from \`${manifestOf(before).ref}\`` : "";
  // a paragraph is one line, since GitHub shows a line's end in a description as a break
  const written = [
    FROM,
    `The documentation of \`quantforge\` at its release \`${ref}\`, as ${version} of the site. The files are generated, so a mistake in one is fixed in \`quantforge\`, and not here.`,
    "",
    "| | |",
    "| --- | --- |",
    `| Ref | \`${ref}\` |`,
    `| Commit | [\`${commit}\`](https://github.com/quantforge-rs/quantforge/commit/${commit}) |`,
    `| Compared with | ${from || "nothing: no earlier version is here"} |`,
    `| Preview | ${previewUrl(branch)} |`,
    "",
    pageLists(changes),
    "",
    "A page is changed where it reads differently, and not where only a commit, a date or the version in a link does.",
    "",
    "### Before the merge",
    "",
    "- GitHub holds back the workflows of a pull request that a workflow opened, until somebody selects **Approve workflows to run**.",
    ...(gone.length > 0
      ? [
          "- The check `gate` asks what became of each page below. One that has another name needs an entry in `redirects.json`, by a commit on this branch, from its address in this version to its new one. One that is gone for good needs a line in this description that names it as it was and says why, above this part or below it.",
          ...gone.map(
            (route) =>
              `  - \`${route}\`, or in \`redirects.json\` \`${route.replace(`/${previous}/`, `/${version}/`)}\``,
          ),
        ]
      : []),
    `- \`pnpm snapshot --ref ${ref} --verify\` compares these files with a new export of the tag.`,
    TO,
  ].join("\n");
  const [start, end] = [description.indexOf(FROM), description.indexOf(TO)];
  if (start < 0 || end < start) return `${written}\n\n${description}`.trim();
  return description.slice(0, start) + written + description.slice(end + TO.length);
}

function pageLists(changes: Changes): string {
  return Object.entries(changes)
    .map(([what, routes]: [string, string[]]) => {
      const list = routes.map((route) => `- \`${route}\``).join("\n") || "None.";
      return `### Pages ${what}: ${routes.length}\n\n${list}`;
    })
    .join("\n\n");
}

/** Vercel's address for a branch: a slash becomes a hyphen, and a dot is left out. */
function previewUrl(name: string): string {
  const slug = name.replaceAll("/", "-").replaceAll(".", "");
  return `https://docs-git-${slug}-quantforge-rs.vercel.app`;
}

function manifestOf(files: Map<string, Buffer>) {
  const text = files.get("manifest.json")?.toString("utf8");
  if (text === undefined)
    throw new Error("a bundle has a manifest.json, and this has none");
  return JSON.parse(text) as { ref: string; commit: string; version: string };
}

/** The name Git gives a file's bytes. */
function blobSha(bytes: Buffer): string {
  return createHash("sha1").update(`blob ${bytes.length}\0`).update(bytes).digest("hex");
}

function github(method: string, path: string, body?: object) {
  return gh(method, `repos/${repository}/${path}`, body);
}
