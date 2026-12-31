import { readdirSync } from "node:fs";
import { createMDX } from "fumadocs-mdx/next";
import type { NextConfig } from "next";
import { redirectRules } from "./lib/redirects.ts";
import { siteUrl } from "./lib/site.ts";
import { latestRelease } from "./lib/versions.ts";

const config: NextConfig = {
  // PostHog's addresses end in a slash, which Next.js would lead on to the one without
  skipTrailingSlashRedirect: true,
  async rewrites() {
    return [
      // a page's address with `.md` is its Markdown (app/md)
      { source: "/:path*.md", destination: "/md/:path*" },
      // what is counted goes to PostHog in the EU by the site's own address, as on
      // quantforge.rs (docs/adr/0009); proxy.ts takes the cookies out first
      { source: "/ingest/:path*", destination: "https://eu.i.posthog.com/:path*" },
    ];
  },
  async redirects() {
    // from bundles/, since the types are made before there is a content/
    const latest = latestRelease(readdirSync("bundles"));
    return [
      // the address without the slash at its end, for every other path
      {
        source: "/:path((?!ingest(?:/|$))(?:[^/]+/)*[^/]+)/",
        destination: "/:path",
        permanent: true,
      },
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
