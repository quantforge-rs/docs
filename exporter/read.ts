import { existsSync, readdirSync, readFileSync, readlinkSync } from "node:fs";
import { join } from "node:path";

/**
 * The bytes of every file under a directory, by its path there; none where it is missing.
 * A symbolic link is not followed: its bytes are the path it names, as they are for Git.
 */
export function readFiles(directory: string): Map<string, Buffer> {
  const files: [string, Buffer][] = [];
  // not the recursive `readdirSync`, which goes into a directory that a link names
  const walk = (below: string) => {
    for (const entry of readdirSync(join(directory, below), { withFileTypes: true })) {
      const path = join(below, entry.name);
      const at = join(directory, path);
      if (entry.isDirectory()) walk(path);
      else if (entry.isSymbolicLink())
        files.push([path, readlinkSync(at, { encoding: "buffer" })]);
      else files.push([path, readFileSync(at)]);
    }
  };
  if (existsSync(directory)) walk("");
  return new Map(files.sort(([a], [b]) => (a < b ? -1 : 1)));
}
