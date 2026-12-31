import { createMcpHandler } from "@modelcontextprotocol/server";
import { createServer } from "@/lib/mcp";
import { createRateLimiter } from "@/lib/rate-limit";

// Stateless, as an instance of the site is: a new server for each request, and no stream of
// changes, of which a deployment has none.
const handler = createMcpHandler(createServer, { maxSubscriptions: 0 });

const allow = createRateLimiter({ limit: 120, windowMs: 60_000 });

// Vercel sets both headers to the client's address.
function clientIp(request: Request) {
  return (
    request.headers.get("x-real-ip") ??
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
    "unknown"
  );
}

/** The MCP endpoint: search and page reads, for a coding agent (docs/adr/0007). */
export async function POST(request: Request) {
  // a batch counts as the messages in it; what is no JSON is the handler's to refuse
  const sent = await request
    .clone()
    .json()
    .catch(() => null);
  const verdict = allow(clientIp(request), Array.isArray(sent) ? sent.length || 1 : 1);
  if (verdict.ok) return handler.fetch(request);

  const seconds = verdict.retryAfterSeconds;
  const error = {
    code: -32000,
    message: `Too many requests. Try again in ${seconds} seconds.`,
  };
  return Response.json(
    { jsonrpc: "2.0", id: null, error },
    { status: 429, headers: { "Retry-After": String(seconds) } },
  );
}
