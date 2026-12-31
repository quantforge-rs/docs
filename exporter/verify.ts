import type { Bundle } from "./bundle.ts";
import { readFiles } from "./read.ts";

/** The files in which a directory is not the bundle, each with how, in the order of the paths. */
export function differences(directory: string, { files }: Bundle): string[] {
  const there = readFiles(directory);
  const paths = [...new Set([...files.keys(), ...there.keys()])].sort();
  return paths.flatMap((path) => {
    const exported = files.get(path);
    const found = there.get(path);
    if (exported === undefined) return `not exported: ${path}`;
    if (found === undefined) return `missing: ${path}`;
    return found.equals(Buffer.from(exported)) ? [] : `differs: ${path}`;
  });
}
