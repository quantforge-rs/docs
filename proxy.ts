import { isMarkdownPreferred } from "fumadocs-core/negotiation";
import { type NextRequest, NextResponse } from "next/server";

/** Gives a page as Markdown to a client that prefers it, as many coding agents do. */
export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const asked = isMarkdownPreferred(request, { markdownMediaTypes: ["text/markdown"] });
  if (!asked || /\.(md|txt)$/.test(pathname)) return NextResponse.next();
  return NextResponse.rewrite(new URL(`/md${pathname}`, request.url));
}

export const config = {
  // the pages of a version, and only for a request that names the type: a browser's does not
  matcher: [
    {
      source: "/:version(next|v\\d+\\.\\d+)/:page*",
      has: [{ type: "header", key: "accept", value: ".*text/markdown.*" }],
    },
  ],
};
