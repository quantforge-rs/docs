import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Bundle } from "./bundle.ts";
import { ExportError } from "./problems.ts";

const PARTS = ["cli.json", "manifest.json", "nav.json", "pages"];

/** Writes a bundle to a directory that is new, empty or a bundle, which it replaces. */
export function writeBundle(out: string, { files }: Bundle): void {
  mkdirSync(out, { recursive: true });
  const there = readdirSync(out);
  if (there.length > 0 && !isBundle(out, there)) {
    throw new ExportError([
      `${out} holds something else than a bundle: name another --out`,
    ]);
  }
  for (const part of there) rmSync(join(out, part), { recursive: true });
  for (const [path, text] of files) {
    mkdirSync(dirname(join(out, path)), { recursive: true });
    writeFileSync(join(out, path), text);
  }
}

function isBundle(out: string, there: string[]): boolean {
  if (!there.includes("manifest.json") || there.some((name) => !PARTS.includes(name))) {
    return false;
  }
  try {
    const manifest = JSON.parse(readFileSync(join(out, "manifest.json"), "utf8"));
    return typeof manifest.format === "number" && typeof manifest.exporter === "number";
  } catch {
    return false;
  }
}
