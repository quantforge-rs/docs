/**
 * Whether the bundle of `main` is made from a file of quantforge: a page or what lists the
 * pages. Of any other file an export asks no more than whether it is there: the help texts
 * under `tests/snapshots/` stand in for `docs/cli.json` in old releases alone, since `main`
 * lists that file and does not export without it. This imports nothing, since `detect.yml`
 * asks it where no package is installed.
 */
export function isInput(path: string): boolean {
  return path.endsWith(".md") || path === "docs/nav.toml" || path === "docs/cli.json";
}
