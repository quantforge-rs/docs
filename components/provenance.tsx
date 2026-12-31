import { layout } from "@/lib/layout";

interface Props {
  version: string;
  /** The file, or the directory, of quantforge that the page was made from. */
  source: string;
  /** The commit that last changed it, and when. */
  commit: string;
  updated: string;
}

const date = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });

/** What a page describes: its version, and its source as it was then. */
export function Provenance({ version, source, commit, updated }: Props) {
  const kind = /\.\w+$/.test(source) ? "blob" : "tree";
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-fd-muted-foreground">
      <span className="rounded-md border px-1.5 font-mono text-xs leading-5 text-fd-foreground">
        {version}
      </span>
      <a
        href={`${layout.githubUrl}/${kind}/${commit}/${source}`}
        className="underline underline-offset-4 hover:text-fd-foreground"
      >
        {source} at {commit.slice(0, 7)}
      </a>
      <span>
        Last changed <time dateTime={updated}>{date.format(new Date(updated))}</time>
      </span>
    </p>
  );
}
