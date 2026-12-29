import { execFileSync } from "node:child_process";
import { ExportError } from "./problems.ts";

type Kind = "file" | "directory" | "other";

/**
 * This process's environment without Git's variables. A `GIT_DIR` that a hook or a caller
 * set would name another repository than the one Git is pointed to.
 */
export function withoutGitVariables(): NodeJS.ProcessEnv {
  const env = { ...process.env };
  for (const name of Object.keys(env)) if (name.startsWith("GIT_")) delete env[name];
  return env;
}

/** The commit that last changed a file, and when it was made, in UTC. */
export interface Change {
  commit: string;
  updated: string;
}

/**
 * One commit of a clone. It is read from the Git objects, never from the working tree, and
 * with plumbing commands alone, which no setting of the reader's changes. Nothing of the
 * repository is run.
 */
export class Commit {
  readonly ref: string;
  readonly sha: string;
  /** The release whose tag the ref is, such as `0.2.0`. */
  readonly release: string | null;
  readonly #repo: string;
  readonly #entries = new Map<string, { kind: Kind; id: string }>();

  constructor(repo: string, ref: string) {
    this.#repo = repo;
    this.ref = ref;
    if (this.#git("rev-parse", "--is-shallow-repository").trim() !== "false") {
      throw new ExportError([
        `${repo} is a shallow clone, which does not know the commit that last changed a page: fetch the whole history`,
      ]);
    }
    const tag = this.#resolve(`refs/tags/${ref}`);
    const sha = tag ?? this.#resolve(ref);
    if (sha === null) throw new ExportError([`${repo} has no ref ${ref}`]);
    this.sha = sha;
    this.release = (tag && /^v(\d+\.\d+\.\d+)$/.exec(ref)?.[1]) || null;

    for (const line of this.#git("ls-tree", "-r", "-z", "--full-tree", sha).split("\0")) {
      const entry = /^(\d+) \w+ (\w+)\t(.+)$/s.exec(line);
      if (!entry) continue;
      const [, mode, id, path] = entry;
      this.#entries.set(path, { kind: mode.startsWith("100") ? "file" : "other", id });
      for (
        let end = path.lastIndexOf("/");
        end > 0;
        end = path.lastIndexOf("/", end - 1)
      ) {
        this.#entries.set(path.slice(0, end), { kind: "directory", id: "" });
      }
    }
  }

  /** What is at a path, by its one spelling; the root is the empty path. */
  kind(path: string): Kind | null {
    return path === "" ? "directory" : (this.#entries.get(path)?.kind ?? null);
  }

  /** Every file whose path starts with `prefix` and ends with `suffix`, in order. */
  files(prefix: string, suffix: string): string[] {
    return [...this.#entries]
      .filter(([path, { kind }]) => kind === "file" && path.startsWith(prefix))
      .map(([path]) => path)
      .filter((path) => path.endsWith(suffix))
      .sort();
  }

  /** A file's text, with `\n` line ends. */
  text(path: string): string {
    const entry = this.#entries.get(path);
    if (entry?.kind !== "file")
      throw new ExportError([`${this.ref} has no file ${path}`]);
    const bytes = this.#run("cat-file", "blob", entry.id);
    try {
      return new TextDecoder("utf-8", { fatal: true })
        .decode(bytes)
        .replaceAll(/\r\n?/g, "\n");
    } catch {
      throw new ExportError([`${path} is not UTF-8`]);
    }
  }

  lastChange(path: string): Change {
    const line = this.#git("rev-list", "-1", "--timestamp", this.sha, "--", path);
    const [seconds, commit] = line.trim().split(" ");
    const updated = new Date(Number(seconds) * 1000).toISOString().replace(".000", "");
    return { commit, updated };
  }

  #resolve(name: string): string | null {
    try {
      const commit = `${name}^{commit}`;
      return this.#git("rev-parse", "--verify", "--end-of-options", commit).trim();
    } catch {
      return null;
    }
  }

  #git(...args: string[]): string {
    return this.#run(...args).toString("utf8");
  }

  #run(...args: string[]): Buffer {
    // a partial clone fetches what it lacks unless it is told not to. By the option, and
    // not by its variable, which a Git too old to know it passes over
    const options = ["-C", this.#repo, "--no-lazy-fetch", "--literal-pathspecs"];
    try {
      return execFileSync("git", [...options, ...args], {
        env: { ...withoutGitVariables(), GIT_NO_REPLACE_OBJECTS: "1" },
        maxBuffer: 1 << 28,
        stdio: ["ignore", "pipe", "pipe"],
      });
    } catch (error) {
      const { stderr } = error as { stderr?: Buffer };
      const reason = stderr?.toString("utf8").trim() || String(error);
      throw new ExportError([`git cannot read ${this.#repo}: ${reason}`]);
    }
  }
}
