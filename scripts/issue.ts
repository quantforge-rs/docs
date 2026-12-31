import { gh } from "../exporter/github.ts";

/**
 * Opens the issue of a workflow whose run failed, brings the open one up to date, or closes
 * it after a run that did not fail. `paragraphs` say what a failure means. It imports
 * nothing that has to be installed, since the token can write where it runs.
 */
export function reportRun(workflow: string, paragraphs: string[]): void {
  const { GITHUB_REPOSITORY, GITHUB_RUN_ID, RESULT } = process.env;
  const docs = `repos/${GITHUB_REPOSITORY}`;
  const title = `The workflow ${workflow} fails`;
  const query = "state=open&creator=github-actions%5Bbot%5D&per_page=100";
  const open = gh("GET", `${docs}/issues?${query}`).find(
    (issue: { title: string }) => issue.title === title,
  );
  const address = `https://github.com/${GITHUB_REPOSITORY}/actions/runs/${GITHUB_RUN_ID}`;
  if (RESULT === "success") {
    if (!open) return;
    gh("POST", `${docs}/issues/${open.number}/comments`, {
      body: `This run did not fail: ${address}`,
    });
    gh("PATCH", `${docs}/issues/${open.number}`, { state: "closed" });
    console.log(`closed ${open.html_url}`);
    return;
  }
  // a paragraph is one line, since GitHub shows a line's end in an issue as a break
  const body = [
    `The last run that failed: ${address}`,
    ...paragraphs,
    `\`${workflow}\` keeps this issue up to date, and closes it after a run that does not fail.`,
  ].join("\n\n");
  const issue = open
    ? gh("PATCH", `${docs}/issues/${open.number}`, { body })
    : gh("POST", `${docs}/issues`, { title, body });
  console.log(`${open ? "brought up to date" : "opened"} ${issue.html_url}`);
}
