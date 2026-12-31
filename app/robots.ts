import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";

/**
 * Every page may be read, those of `next` and of earlier releases too: a crawler that is kept
 * from one never sees that it asks not to be indexed (docs/adr/0005).
 */
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/" },
    sitemap: new URL("/sitemap.xml", siteUrl).href,
  };
}
