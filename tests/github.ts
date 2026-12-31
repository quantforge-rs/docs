import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, readFileSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { temporary, write } from "./repository.ts";

export type Answers = Record<string, unknown>;

/**
 * What stands in for `gh`: it gives the answers of a file beside it, and notes what writes.
 * Of a list in pages it gives the first alone, unless it is asked for all.
 */
const GH = `#!${process.execPath}
const { readFileSync, writeFileSync } = require("node:fs");
const file = __dirname + "/github.json";
const github = JSON.parse(readFileSync(file, "utf8"));
const [api, option, method, path, ...options] = process.argv.slice(2);
if (api !== "api" || option !== "--method") throw new Error("not a call of the API");
const call = method + " " + path;
if (method !== "GET") {
  github.writes.push([call, JSON.parse(readFileSync(0, "utf8"))]);
  writeFileSync(file, JSON.stringify(github));
}
if (!(call in github.answers)) {
  console.error("no answer to " + call);
  process.exit(1);
}
const answer = github.answers[call];
const { pages = [answer] } = answer;
console.log(JSON.stringify(options.includes("--paginate") && answer.pages ? pages.flat() : pages[0]));
`;

let copy: string | undefined;

/** A copy without packages, as in a job that installs none: an import of one fails there. */
function withoutPackages(): string {
  if (copy) return copy;
  copy = temporary();
  for (const path of ["package.json", "exporter", "scripts"])
    cpSync(join(import.meta.dirname, "..", path), join(copy, path), { recursive: true });
  return copy;
}

/** Runs one of `scripts/` in a checkout, with `answers` for what it asks GitHub. */
export function runScript(
  [name, ...args]: string[],
  answers: Answers,
  { checkout = temporary(), env = {} as Record<string, string> } = {},
) {
  const bin = temporary();
  write(bin, { gh: GH });
  chmodSync(join(bin, "gh"), 0o755);
  const state = join(bin, "github.json");
  writeFileSync(state, JSON.stringify({ answers, writes: [] }));
  const command = join(withoutPackages(), "scripts", name);
  const { status, stdout, stderr } = spawnSync(process.execPath, [command, ...args], {
    cwd: checkout,
    env: {
      ...process.env,
      PATH: `${bin}${delimiter}${process.env.PATH}`,
      GITHUB_REPOSITORY: "quantforge-rs/docs",
      GITHUB_REF_NAME: "main",
      GITHUB_RUN_ID: "7",
      ...env,
    },
    encoding: "utf8",
  });
  const { writes } = JSON.parse(readFileSync(state, "utf8"));
  return { status, stdout, stderr, writes };
}
