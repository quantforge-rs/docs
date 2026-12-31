import type { MetadataRoute } from "next";
import { siteUrl } from "@/lib/site";
import { latest, source } from "@/lib/source";

/** The pages of the latest release, which are the ones for a search engine (docs/adr/0005). */
export default function sitemap(): MetadataRoute.Sitemap {
  return source
    .getPages()
    .filter(({ slugs: [version] }) => version === latest.name)
    .map(({ url, data }) => ({
      url: new URL(url, siteUrl).href,
      lastModified: data.updated,
    }));
}
