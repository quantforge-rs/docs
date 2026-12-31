import { notFound } from "next/navigation";
import { card } from "@/lib/card";
import { siteUrl } from "@/lib/site";
import { source } from "@/lib/source";

export const dynamicParams = false;

/** The card of `/v0.2/changelog` is at `/og/v0.2/changelog.png`. */
export function generateStaticParams() {
  return source.getPages().map(({ url }) => ({ page: `${url}.png`.slice(1).split("/") }));
}

export async function GET(_: Request, { params }: RouteContext<"/og/[...page]">) {
  const { page: path } = await params;
  const page = source.getPage(
    path
      .join("/")
      .replace(/\.png$/, "")
      .split("/"),
  );
  if (!page) notFound();
  const [version] = page.slugs;
  return card({
    eyebrow: `Documentation · ${version === "next" ? "next, unreleased" : version}`,
    // the headings of quantforge's README start with an emoji, for which the fonts have no glyph
    title: page.data.title.replace(/^\p{Extended_Pictographic}\uFE0F?\s*/u, ""),
    subtitle: page.data.description ?? "",
    footer: siteUrl.host + page.url,
  });
}
