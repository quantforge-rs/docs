import { execFileSync } from "node:child_process";

/**
 * Asks the API of GitHub through `gh`, which every runner has, and reads its answer as JSON.
 * A list comes whole: `gh` joins its pages.
 */
export function gh(method: string, path: string, body?: object, accept?: string) {
  const options = [
    ...(method === "GET" ? ["--paginate"] : []),
    ...(body ? ["--input", "-"] : []),
    ...(accept ? ["--header", `Accept: ${accept}`] : []),
  ];
  const answer = execFileSync("gh", ["api", "--method", method, path, ...options], {
    input: body && JSON.stringify(body),
    encoding: "utf8",
    maxBuffer: 1 << 28,
    stdio: ["pipe", "pipe", "inherit"],
  });
  return JSON.parse(answer);
}
