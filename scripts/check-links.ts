/**
 * Asks every address outside the site that the pages of `next` and of the latest release
 * lead to, and fails where one is dead (docs/adr/0008). `links.yml` runs it each week, after
 * `pnpm content`, and hands the list of the dead ones to scripts/report-links.ts.
 */
import { randomUUID } from "node:crypto";
import { appendFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { releases } from "../exporter/compare.ts";
import { externalLinks } from "../lib/checks.ts";
import { readFiles } from "../lib/content.ts";
import { askAddresses } from "../lib/external.ts";

const { GITHUB_OUTPUT: output, LINK_WAIT: wait = "10000" } = process.env;

// the pages of an earlier release do not change any more, so nobody could mend a link there
const versions = ["next", ...releases(readdirSync("bundles")).slice(-1)];
const places = new Map<string, string[]>();
for (const version of versions) {
  for (const [address, found] of externalLinks(readFiles(join("bundles", version)))) {
    const here = found.map((place) => `${version}/${place}`);
    places.set(address, [...(places.get(address) ?? []), ...here]);
  }
}

const answers = await askAddresses([...places.keys()].sort(), Number(wait));
const list = (state: string) =>
  [...answers]
    .filter(([, answer]) => answer.state === state)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([address, { said }]) => {
      const at = (places.get(address) ?? []).map((place) => `\`${place}\``).join(", ");
      return `- <${address}> answers ${said}, in ${at}`;
    });
const [dead, unknown] = [list("dead"), list("unknown")];

console.log(`Addresses outside the site in ${versions.join(" and ")}: ${answers.size}`);
if (unknown.length > 0) {
  console.log(
    `\n${unknown.length} do not say to a program whether they are there:\n\n${unknown.join("\n")}`,
  );
}
if (dead.length > 0) {
  console.log(`\n${dead.length} are dead:\n\n${dead.join("\n")}`);
  process.exitCode = 1;
}
if (output) {
  const end = randomUUID();
  appendFileSync(output, `dead<<${end}\n${dead.join("\n")}\n${end}\n`);
}
