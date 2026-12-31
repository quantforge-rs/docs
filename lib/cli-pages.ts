import type { PhrasingContent, Root, RootContent, Table, TableRow } from "mdast";
import remarkGfm from "remark-gfm";
import remarkStringify from "remark-stringify";
import { unified } from "unified";
import type { CliReference } from "../exporter/cli-reference.ts";

/** An entry of `docs/cli.json`, format 1, of which a page shows every key. */
interface Command {
  path: string;
  summary: string;
  usage: string[];
  arguments: Argument[];
}

interface Argument {
  long: string | null;
  short: string | null;
  value_name: string | null;
  env: string | null;
  default: string | null;
  possible_values: string[];
  required: boolean;
  repeatable: boolean;
  value_delimiter: string | null;
  global: boolean;
  help_heading: string | null;
  help: string;
}

/** A command that only its `--help` tells of. */
interface Help {
  path: string;
  help: string;
}

export interface CliPage {
  /** Its place under the CLI reference: `data/sync`, and empty for the reference itself. */
  slug: string;
  title: string;
  description: string;
  /** The page's Markdown, which starts with its title. */
  body: string;
}

const markdown = unified()
  .use(remarkGfm, { tablePipeAlign: false })
  .use(remarkStringify, { bullet: "-" });

/**
 * The pages of a CLI reference at `route`: the first for the program itself, with a list of
 * its commands, and one for each command, in the order of `cli.json`.
 */
export function cliPages(cli: CliReference, title: string, route: string): CliPage[] {
  const commands = (cli.commands as (Command | Help)[]).map((command) => {
    if (!/^[a-z][\w-]*(?: [a-z][\w-]*)*$/.test(command.path)) {
      throw new Error(`cli.json has a command "${command.path}", which is no plain path`);
    }
    const slug = command.path.split(" ").slice(1).join("/");
    return { ...command, slug, about: about(command) };
  });

  const root = commands.find(({ slug }) => slug === "");
  const hasGlobal =
    root && "arguments" in root && root.arguments.some((argument) => argument.global);
  const seeGlobal = paragraph([
    text("It takes the "),
    link(`${route}#global-options`, [text("global options")]),
    text(" too."),
  ]);

  const page = (slug: string, title: string, command?: (typeof commands)[number]) => {
    const below = commands.filter(
      (other) =>
        other.slug !== slug && (slug === "" || other.slug.startsWith(`${slug}/`)),
    );
    const list = table(
      ["Command", "What it does"],
      below.map(({ path, slug, about }) => [
        [link(`${route}/${slug}`, [code(path)])],
        prose(about),
      ]),
    );
    const subcommands = below.length > 0 ? [heading(2, "Commands"), list] : [];
    const content = !command
      ? subcommands
      : "help" in command
        ? [block(command.help.trimEnd()), ...subcommands]
        : [
            paragraph(prose(command.summary)),
            heading(2, "Usage"),
            block(command.usage.join("\n")),
            ...(command !== root && hasGlobal ? [seeGlobal] : []),
            ...subcommands,
            ...argumentSections(command.arguments),
          ];
    const tree: Root = { type: "root", children: [heading(1, title), ...content] };
    const description = (command?.about ?? "").replaceAll("`", "");
    return { slug, title, description, body: markdown.stringify(tree) };
  };

  const others = commands.filter((command) => command !== root);
  return [
    page("", title, root),
    ...others.map((command) => page(command.slug, command.path, command)),
  ];
}

/** What a command does, in the line that its `--help` begins with. */
function about(command: Command | Help): string {
  if ("summary" in command) return command.summary;
  const [first] = command.help.trim().split("\n");
  return first.startsWith("Usage:") ? "" : first;
}

/** The sections of `--help`, in its order: the positional ones, the options, the named ones. */
function argumentSections(all: Argument[]): RootContent[] {
  const own = all.filter((argument) => !argument.global);
  const everywhere = all.filter((argument) => argument.global);
  const section = ({ long, short, help_heading }: Argument) =>
    help_heading ?? (long === null && short === null ? "Arguments" : "Options");
  const names = new Set(["Arguments", "Options", ...own.map(section)]);
  const sections = [...names].flatMap((name) => {
    const listed = own.filter((argument) => section(argument) === name);
    return listed.length > 0 ? [heading(2, name), argumentTable(listed)] : [];
  });
  if (everywhere.length === 0) return sections;
  return [
    ...sections,
    heading(2, "Global options"),
    paragraph([text("Every command takes these, before its name or after it.")]),
    argumentTable(everywhere),
  ];
}

function argumentTable(listed: Argument[]): Table {
  return table(
    ["Argument", "Variable", "Default", "Description"],
    listed.map((argument) => {
      const { long, short, value_name, env, help } = argument;
      const flag = [short, long].filter((name) => name !== null).join(", ");
      const value = value_name === null ? "" : `<${value_name}>`;
      return [
        [code([flag, value].filter((part) => part !== "").join(" "))],
        env === null ? [] : [code(env)],
        argument.required
          ? [text("required")]
          : argument.default === null
            ? []
            : [code(argument.default)],
        [...prose(help), ...values(argument)],
      ];
    }),
  );
}

/** What `--help` adds to an argument's text: the values it takes, and how several are given. */
function values(argument: Argument): PhrasingContent[] {
  const { help, possible_values, repeatable, value_delimiter } = argument;
  const parts: PhrasingContent[] = [];
  const add = (...sentence: PhrasingContent[]) => {
    parts.push(text(parts.length > 0 || /[.!?]$/.test(help) ? " " : ". "), ...sentence);
  };
  if (possible_values.length > 0) {
    const listed = possible_values.flatMap((value, i) => [
      ...(i > 0 ? [text(", ")] : []),
      code(value),
    ]);
    add(text("One of "), ...listed, text("."));
  }
  if (repeatable) add(text("It may be given more than once."));
  if (value_delimiter !== null) {
    add(text("Several values at once are parted by "), code(value_delimiter), text("."));
  }
  return parts;
}

/** A text of `--help`, where backticks mark code, and an address is an example of one. */
function prose(help: string): PhrasingContent[] {
  return help
    .split(/(`[^`]+`|\b[a-z][a-z\d+.-]*:\/\/[^\s`]*[^\s`.,;:)])/)
    .map((part, i) => (i % 2 === 1 ? code(part.replaceAll("`", "")) : text(part)))
    .filter(({ value }) => value !== "");
}

const text = (value: string) => ({ type: "text" as const, value });
const code = (value: string) => ({ type: "inlineCode" as const, value });
const block = (value: string) => ({ type: "code" as const, lang: "text", value });
const link = (url: string, children: ReturnType<typeof text | typeof code>[]) => ({
  type: "link" as const,
  url,
  children,
});
const paragraph = (children: PhrasingContent[]) => ({
  type: "paragraph" as const,
  children,
});
const heading = (depth: 1 | 2, value: string) => ({
  type: "heading" as const,
  depth,
  children: [text(value)],
});

/** A table without the columns that no row has anything in. */
function table(head: string[], rows: PhrasingContent[][][]): Table {
  const used = head.map((_, column) => rows.some((cells) => cells[column].length > 0));
  const row = (cells: PhrasingContent[][]): TableRow => ({
    type: "tableRow",
    children: cells
      .filter((_, column) => used[column])
      .map((children) => ({ type: "tableCell", children })),
  });
  return {
    type: "table",
    children: [row(head.map((name) => [text(name)])), ...rows.map(row)],
  };
}
