import { isMarkdownPreferred } from "fumadocs-core/negotiation";
import { type NextRequest, NextResponse } from "next/server";

/**
 * Gives a page as Markdown to a client that prefers it, as many coding agents do, and keeps
 * a browser's cookies from PostHog.
 */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/ingest")) {
    const headers = new Headers(request.headers);
    headers.delete("cookie");
    return NextResponse.next({ request: { headers } });
  }
  const asked = isMarkdownPreferred(request, { markdownMediaTypes: ["text/markdown"] });
  if (!asked || /\.(md|txt)$/.test(pathname)) return NextResponse.next();
  return NextResponse.rewrite(new URL(`/md${pathname}`, request.url));
}

export const config = {
  matcher: [
    // the pages of a version, and only for a request that names the type: a browser's does not
    {
      source: "/:version(next|v\\d+\\.\\d+)/:page*",
      has: [{ type: "header", key: "accept", value: ".*text/markdown.*" }],
    },
    // what goes on to PostHog, and only with a cookie, which the site itself never sets:
    // without one a request stays at Vercel's edge, close to the reader
    { source: "/ingest/:path*", has: [{ type: "header", key: "cookie" }] },
  ],
};
