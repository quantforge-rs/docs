/**
 * Reports a run of `links.yml` in an issue: `RESULT` is how its check ended, and `DEAD` the
 * list that scripts/check-links.ts made.
 */
import { reportRun } from "./issue.ts";

const { DEAD: dead } = process.env;

reportRun("links", [
  dead
    ? "Pages of `next` or of the latest release lead to addresses that are dead, asked three times:"
    : "The run ended before it had asked every address outside the site. Its log says why.",
  ...(dead ? [dead] : []),
  "A link is mended in `quantforge`, whose documentation has it: in `next` it is right within an hour, and in a release with the next one.",
]);
