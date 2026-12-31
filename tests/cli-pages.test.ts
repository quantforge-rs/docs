import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { CliReference } from "../exporter/cli-reference.ts";
import { cliPages } from "../lib/cli-pages.ts";

const reference = (kind: "commands" | "help", commands: unknown[]): CliReference => ({
  kind,
  source: "docs/cli.json",
  commit: "0123456789abcdef0123456789abcdef01234567",
  updated: "2026-01-01T00:00:00Z",
  commands,
});

/** An argument of `docs/cli.json`, whose every key is always there. */
const argument = (keys: object) => ({
  long: null,
  short: null,
  value_name: null,
  env: null,
  default: null,
  possible_values: [],
  required: false,
  repeatable: false,
  value_delimiter: null,
  global: false,
  help_heading: null,
  help: "",
  ...keys,
});

const db = argument({
  long: "--db",
  value_name: "DB",
  env: "QF_DB",
  default: "data/market.sqlite",
  global: true,
  help: "SQLite database path",
});

describe("the pages of a CLI reference", () => {
  it("are one for each command, with a table of its arguments", () => {
    const pages = cliPages(
      reference("commands", [
        {
          path: "quantforge",
          summary: "A framework.",
          usage: ["quantforge [OPTIONS] <COMMAND>"],
          arguments: [db, argument({ long: "--help", short: "-h", help: "Print help" })],
        },
        {
          path: "quantforge jobs",
          summary: "The jobs, as `serve run` holds them",
          usage: ["quantforge jobs [OPTIONS]", "quantforge jobs <COMMAND>"],
          arguments: [],
        },
        {
          path: "quantforge jobs follow",
          summary: "Follow a job",
          usage: ["quantforge jobs follow [OPTIONS] <JOB_ID>"],
          arguments: [
            argument({
              long: "--market",
              value_name: "A|B",
              env: "QF_MARKET",
              help_heading: "Remote",
              repeatable: true,
              value_delimiter: ",",
              help: "Markets of <server>, such as http://127.0.0.1:9600; see *all*",
            }),
            argument({
              long: "--mode",
              value_name: "MODE",
              default: "dry",
              possible_values: ["dry", "live"],
              help: "How it runs.",
            }),
            argument({ value_name: "JOB_ID", required: true, help: "The job's ID" }),
          ],
        },
      ]),
      "CLI reference",
      "/v0.3/cli",
    );

    assert.deepEqual(
      pages.map(({ slug, title, description }) => [slug, title, description]),
      [
        ["", "CLI reference", "A framework."],
        ["jobs", "quantforge jobs", "The jobs, as serve run holds them"],
        ["jobs/follow", "quantforge jobs follow", "Follow a job"],
      ],
    );
    assert.equal(
      pages[0].body,
      `# CLI reference

A framework.

## Usage

\`\`\`text
quantforge [OPTIONS] <COMMAND>
\`\`\`

## Commands

| Command | What it does |
| - | - |
| [\`quantforge jobs\`](/v0.3/cli/jobs) | The jobs, as \`serve run\` holds them |
| [\`quantforge jobs follow\`](/v0.3/cli/jobs/follow) | Follow a job |

## Options

| Argument | Description |
| - | - |
| \`-h, --help\` | Print help |

## Global options

Every command takes these, before its name or after it.

| Argument | Variable | Default | Description |
| - | - | - | - |
| \`--db <DB>\` | \`QF_DB\` | \`data/market.sqlite\` | SQLite database path |
`,
    );
    assert.equal(
      pages[2].body,
      `# quantforge jobs follow

Follow a job

## Usage

\`\`\`text
quantforge jobs follow [OPTIONS] <JOB_ID>
\`\`\`

It takes the [global options](/v0.3/cli#global-options) too.

## Arguments

| Argument | Default | Description |
| - | - | - |
| \`<JOB_ID>\` | required | The job's ID |

## Options

| Argument | Default | Description |
| - | - | - |
| \`--mode <MODE>\` | \`dry\` | How it runs. One of \`dry\`, \`live\`. |

## Remote

| Argument | Variable | Description |
| - | - | - |
| \`--market <A\\|B>\` | \`QF_MARKET\` | Markets of \\<server>, such as \`http://127.0.0.1:9600\`; see \\*all\\*. It may be given more than once. Several values at once are parted by \`,\`. |
`,
    );
  });

  it("show the text of `--help` where a bundle has nothing else", () => {
    const help =
      "Sync `candles`\n\nUsage: quantforge data sync\n\nOptions:\n  -h  Help\n";
    const pages = cliPages(
      reference("help", [{ path: "quantforge data sync", help }]),
      "CLI reference",
      "/v0.1/cli",
    );
    assert.deepEqual(pages, [
      {
        slug: "",
        title: "CLI reference",
        description: "",
        body: `# CLI reference

## Commands

| Command | What it does |
| - | - |
| [\`quantforge data sync\`](/v0.1/cli/data/sync) | Sync \`candles\` |
`,
      },
      {
        slug: "data/sync",
        title: "quantforge data sync",
        description: "Sync candles",
        body: `# quantforge data sync\n\n\`\`\`text\n${help}\`\`\`\n`,
      },
    ]);
  });

  it("are refused for a command whose path is no address", () => {
    const commands = [{ path: "quantforge ../data", help: "Usage: quantforge" }];
    assert.throws(
      () => cliPages(reference("help", commands), "CLI reference", "/v0.1/cli"),
      /no plain path/,
    );
  });
});
