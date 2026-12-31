import type { Commit } from "./git.ts";
import { ExportError } from "./problems.ts";

const DATA = "docs/cli.json";
const SNAPSHOTS = "tests/snapshots";

/** What `cli.json` holds; BUNDLE.md describes it. */
export interface CliReference {
  kind: "commands" | "help" | "none";
  source: string | null;
  commit: string | null;
  updated: string | null;
  commands: unknown[];
}

/** The place of a command's page under the reference: `data/sync`, and empty for the program. */
export function commandSlug(path: string): string {
  return path.split(" ").slice(1).join("/");
}

export function cliReference(commit: Commit): CliReference {
  if (commit.kind(DATA) === "file") {
    const commands = readData(commit.text(DATA));
    return { kind: "commands", source: DATA, ...commit.lastChange(DATA), commands };
  }
  const files = commit
    .files(`${SNAPSHOTS}/`, ".txt")
    // the one snapshot that is not of a `--help`
    .filter((file) => file !== `${SNAPSHOTS}/version.txt`);
  if (files.length === 0) {
    return { kind: "none", source: null, commit: null, updated: null, commands: [] };
  }
  const commands = files
    .map((file) => readHelp(file, commit.text(file)))
    .sort((a, b) => (a.path < b.path ? -1 : 1));
  return {
    kind: "help",
    source: SNAPSHOTS,
    ...commit.lastChange(SNAPSHOTS),
    commands,
  };
}

function readData(text: string): unknown[] {
  let data: { format?: unknown; commands?: unknown };
  try {
    data = JSON.parse(text);
  } catch (error) {
    throw new ExportError([`${DATA} does not parse: ${(error as Error).message}`]);
  }
  if (data?.format !== 1) {
    throw new ExportError([
      `${DATA} is format ${data?.format}, and this exporter reads format 1`,
    ]);
  }
  if (!Array.isArray(data.commands) || data.commands.length === 0) {
    throw new ExportError([`${DATA} lists no commands`]);
  }
  return data.commands;
}

/** A command's path is what its usage line has before the first option or argument. */
function readHelp(file: string, help: string): { path: string; help: string } {
  const path = /^Usage: ((?:[a-z][\w-]*(?: |$))+)/m.exec(help)?.[1].trim();
  if (!path) throw new ExportError([`${file} has no usage line that names its command`]);
  return { path, help };
}
