/** Orders versions as the switcher lists them: `next`, then the releases, newest first. */
export function newestFirst(a: string, b: string): number {
  return age(a) - age(b);
}

/** The latest release of these versions: the one that an address without a version means. */
export function latestRelease(versions: string[]): string {
  const [latest] = versions.filter((version) => version !== "next").sort(newestFirst);
  if (!latest) throw new Error("there is no release among the versions");
  return latest;
}

/** The version that the page at a path is of, where the path names one. */
export function versionOf(path: string): string | undefined {
  return /^\/(next|v\d+\.\d+)(?=\/|$)/.exec(path)?.[1];
}

function age(version: string): number {
  if (version === "next") return Number.NEGATIVE_INFINITY;
  const [, major, minor] = /^v(\d+)\.(\d+)$/.exec(version) ?? [];
  if (!minor) throw new Error(`a bundle is of the version ${version}, which is none`);
  return -(Number(major) * 1e6 + Number(minor));
}
