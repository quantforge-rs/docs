import { setTimeout } from "node:timers/promises";

/**
 * What an address outside the site says to a program. `unknown` is a site that turns
 * programs away, or has them prove that they are a browser: a reader may well get the page.
 */
export interface Answer {
  state: "alive" | "dead" | "unknown";
  /** Its status, or why there is none. */
  said: string;
}

/**
 * Asks each address, the ones of a host one after the other. One that seems dead is asked
 * three times, `wait` milliseconds after the first answer and twice that after the second.
 */
export async function askAddresses(
  addresses: string[],
  wait: number,
): Promise<Map<string, Answer>> {
  const answers = new Map<string, Answer>();
  const hosts = Map.groupBy(addresses, (address) => new URL(address).host);
  await Promise.all(
    [...hosts.values()].map(async (ofHost) => {
      for (const address of ofHost) {
        let answer = await ask(address);
        for (const times of [1, 2]) {
          if (answer.state !== "dead") break;
          await setTimeout(wait * times);
          answer = await ask(address);
        }
        answers.set(address, answer);
      }
    }),
  );
  return answers;
}

async function ask(address: string): Promise<Answer> {
  try {
    const { status, body } = await fetch(address, {
      headers: { accept: "text/html, */*", "user-agent": "Mozilla/5.0 (link check)" },
      signal: AbortSignal.timeout(20_000),
    });
    await body?.cancel();
    const said = String(status);
    if (status === 404 || status === 410 || status >= 500) return { state: "dead", said };
    // 202 is how a firewall answers that waits for a browser to solve its puzzle
    const alive = status >= 200 && status < 300 && status !== 202;
    return { state: alive ? "alive" : "unknown", said };
  } catch (error) {
    const { cause, name } = error as Error & { cause?: { code?: string } };
    return { state: "dead", said: cause?.code ?? name };
  }
}
