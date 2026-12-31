/**
 * Looks for what quantforge has and the site does not (docs/adr/0006). `detect.yml` runs it:
 *
 *   node scripts/detect.ts release   starts `snapshot` for the latest release, where that is
 *                                    neither a version here nor proposed as one
 *   node scripts/detect.ts next      starts `bundles`, which has the site built again, where
 *                                    the documentation on `main` is not what was built last
 *   node scripts/detect.ts report    opens the issue of a run that failed, brings the open
 *                                    one up to date, or closes it after a run that did not
 *
 * The first two wait for the run they start and fail with it. The token can write, so this
 * imports nothing that has to be installed.
 */
import { existsSync, readFileSync } from "node:fs";
import { setTimeout } from "node:timers/promises";
import { gh } from "../exporter/github.ts";
import { isInput } from "../exporter/inputs.ts";

const PRODUCT = "repos/quantforge-rs/quantforge";
const {
  GITHUB_REPOSITORY: repository = "",
  GITHUB_REF_NAME: ref = "",
  GITHUB_RUN_ID: run = "",
  RESULT: result = "",
} = process.env;
const DOCS = `repos/${repository}`;

const tasks: Record<string, () => void | Promise<void>> = { release, next, report };
const task = tasks[process.argv[2]];
if (!task) throw new Error(`name one of ${Object.keys(tasks).join(", ")}`);
await task();

async function release(): Promise<void> {
  // the latest is neither a draft nor marked as a pre-release
  const { tag_name: tag } = gh("GET", `${PRODUCT}/releases/latest`);
  const [, version] = /^(v\d+\.\d+)\.\d+$/.exec(tag) ?? [];
  if (!version) {
    console.log(`${tag} is a pre-release by its tag: nothing to do`);
    return;
  }
  const path = `bundles/${version}/manifest.json`;
  if (existsSync(path) && JSON.parse(readFileSync(path, "utf8")).ref === tag) {
    console.log(
      `${tag} is the latest release, and bundles/${version} has it: nothing to do`,
    );
    return;
  }

  // a closed one counts too: the maintainer said no, and is not asked again
  const [owner] = repository.split("/");
  const query = new URLSearchParams({
    state: "all",
    base: "main",
    head: `${owner}:snapshot/${version}`,
  });
  for (const { head, html_url, state } of gh("GET", `${DOCS}/pulls?${query}`)) {
    const { content } = gh("GET", `${DOCS}/contents/${path}?ref=${head.sha}`);
    if (JSON.parse(Buffer.from(content, "base64").toString("utf8")).ref !== tag) continue;
    console.log(`${tag} is in ${html_url}, which is ${state}: nothing to do`);
    return;
  }
  console.log(`${tag} is the latest release, and no version here is made from it`);
  await runWorkflow("snapshot.yml", { tag });
}

async function next(): Promise<void> {
  const built = builtCommit();
  const { sha: main } = gh("GET", `${PRODUCT}/commits/main`);
  if (built === null) console.log("no bundle of main is published");
  else {
    const changed = built === main ? [] : changedInputs(built, main);
    if (changed.length === 0) {
      console.log(
        `main is at ${main}, with the documentation that was built last, at ${built}: nothing to do`,
      );
      return;
    }
    console.log(`main is at ${main}, and since the last build at ${built} it changed:`);
    for (const path of changed) console.log(`- ${path}`);
  }
  await runWorkflow("bundles.yml", { deploy: "true" });
}

/** The commit of quantforge that the last build of the site is known to have, if any is. */
function builtCommit(): string | null {
  // by the list, since a release that is not there would be an error by its tag
  const published = gh("GET", `${DOCS}/releases?per_page=100`).find(
    ({ tag_name }: { tag_name: string }) => tag_name === "next",
  );
  const manifest = published?.assets.find(
    ({ name }: { name: string }) => name === "manifest.json",
  );
  if (!manifest) return null;
  const path = `${DOCS}/releases/assets/${manifest.id}`;
  return gh("GET", path, undefined, "application/octet-stream").commit;
}

/** The files a bundle is made from that two commits of quantforge do not have alike. */
function changedInputs(before: string, after: string): string[] {
  const [old, now] = [before, after].map((commit) => {
    const { tree, truncated } = gh("GET", `${PRODUCT}/git/trees/${commit}?recursive=1`);
    if (truncated) throw new Error(`GitHub lists only a part of the files of ${commit}`);
    const files = tree.filter(({ path }: { path: string }) => isInput(path));
    return new Map<string, string>(
      files.map(({ path, sha }: { path: string; sha: string }) => [path, sha]),
    );
  });
  const paths = [...new Set([...old.keys(), ...now.keys()])].sort();
  return paths.filter((path) => old.get(path) !== now.get(path));
}

/** Starts a workflow on the branch this one runs on, and fails where it does not succeed. */
async function runWorkflow(name: string, inputs: Record<string, string>): Promise<void> {
  const { workflow_run_id: id, html_url } = gh(
    "POST",
    `${DOCS}/actions/workflows/${name}/dispatches`,
    { ref, inputs, return_run_details: true },
  );
  console.log(`started ${name}: ${html_url}`);
  for (;;) {
    const { status, conclusion } = gh("GET", `${DOCS}/actions/runs/${id}`);
    if (status === "completed") {
      console.log(`${name} ended with ${conclusion}`);
      if (conclusion !== "success") process.exitCode = 1;
      return;
    }
    await setTimeout(10_000);
  }
}

function report(): void {
  const title = "The workflow detect fails";
  const query = "state=open&creator=github-actions%5Bbot%5D&per_page=100";
  const open = gh("GET", `${DOCS}/issues?${query}`).find(
    (issue: { title: string }) => issue.title === title,
  );
  const address = `https://github.com/${repository}/actions/runs/${run}`;
  if (result === "success") {
    if (!open) return;
    gh("POST", `${DOCS}/issues/${open.number}/comments`, {
      body: `This run did not fail: ${address}`,
    });
    gh("PATCH", `${DOCS}/issues/${open.number}`, { state: "closed" });
    console.log(`closed ${open.html_url}`);
    return;
  }
  // a paragraph is one line, since GitHub shows a line's end in an issue as a break
  const body = [
    `The last run that failed: ${address}`,
    "",
    "Until one succeeds, a new release of `quantforge` can be without its pull request, and `/next` can be behind `main`. The log of the run names the run of `snapshot` or `bundles` it started, where that is what failed.",
    "",
    "`detect` keeps this issue up to date, and closes it after a run that does not fail.",
  ].join("\n");
  const issue = open
    ? gh("PATCH", `${DOCS}/issues/${open.number}`, { body })
    : gh("POST", `${DOCS}/issues`, { title, body });
  console.log(`${open ? "brought up to date" : "opened"} ${issue.html_url}`);
}
