import { readdirSync } from "node:fs";
import { createMDX } from "fumadocs-mdx/next";
import type { NextConfig } from "next";
import { redirectRules } from "./lib/redirects.ts";
import { siteUrl } from "./lib/site.ts";
import { latestRelease } from "./lib/versions.ts";

const config: NextConfig = {
  // a page's address with `.md` is its Markdown (app/md)
  async rewrites() {
    return [{ source: "/:path*.md", destination: "/md/:path*" }];
  },
  async redirects() {
    // from bundles/, since the types are made before there is a content/
    const latest = latestRelease(readdirSync("bundles"));
    return [
      // a link that names no version: to the same address in the latest release, for now
      // and not for good
      { source: "/latest/:path*", destination: `/${latest}/:path*`, permanent: false },
      // the old address of a page that was renamed within its version (docs/adr/0008)
      ...redirectRules(),
    ];
  },
  async headers() {
    return [
      // the addresses that Vercel gives a deployment are not for a search engine
      {
        source: "/:path*",
        missing: [{ type: "host", value: siteUrl.host.replaceAll(".", "\\.") }],
        headers: [{ key: "X-Robots-Tag", value: "noindex" }],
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
