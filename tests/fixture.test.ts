import assert from "node:assert/strict";
import { readdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { buildBundle } from "../exporter/bundle.ts";
import { repository, write } from "./repository.ts";

const fixtures = join(import.meta.dirname, "../fixtures");

function read(directory: string): Record<string, string> {
  const files = readdirSync(directory, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name))
    .sort();
  return Object.fromEntries(
    files.map((file) => [file.slice(directory.length + 1), readFileSync(file, "utf8")]),
  );
}

describe("the fixture that the gate adds to the site", () => {
  it("is the bundle of fixtures/quantforge, which `pnpm fixture` writes", async () => {
    const repo = repository([read(join(fixtures, "quantforge"))], "v0.0.1");
    const { files } = await buildBundle(repo, "v0.0.1");
    const bundle = join(fixtures, "bundle");
    if (process.env.WRITE_FIXTURE) {
      rmSync(bundle, { recursive: true, force: true });
      write(bundle, Object.fromEntries(files));
    }
    assert.deepEqual(read(bundle), Object.fromEntries(files));
  });
});
