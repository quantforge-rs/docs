import { createMDX } from "fumadocs-mdx/next";
import type { NextConfig } from "next";
import { siteUrl } from "./lib/site.ts";

const config: NextConfig = {
  // a page's address with `.md` is its Markdown (app/md)
  async rewrites() {
    return [{ source: "/:path*.md", destination: "/md/:path*" }];
  },
  async headers() {
    return [
      // the addresses that Vercel gives a deployment are not for a search engine
      {
        source: "/:path*",
        missing: [{ type: "host", value: siteUrl.host.replaceAll(".", "\\.") }],
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
      },
      // a page is HTML or Markdown, by what the request accepts (proxy.ts)
      {
        source: "/:version(next|v\\d+\\.\\d+)/:page*",
        headers: [{ key: "Vary", value: "Accept" }],
      },
      // the headers of quantforge.rs, on every path
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

export default createMDX()(config);
