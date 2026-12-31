import { notFound } from "next/navigation";
import { pageText, textResponse } from "@/lib/llms";
import { source, versions } from "@/lib/source";

export const dynamicParams = false;

/** `/md/v0.2/changelog` is what `/v0.2/changelog.md` answers (next.config.ts, proxy.ts). */
export function generateStaticParams() {
  const urls = [
    ...source.getPages().map(({ url }) => url),
    // the address of a version is there without a page of its own too
    ...versions.map(({ name }) => `/${name}`),
  ];
  return [...new Set(urls)].map((url) => ({ page: url.slice(1).split("/") }));
}

export async function GET(_: Request, { params }: RouteContext<"/md/[...page]">) {
  const { page: slugs } = await params;
  const page = source.getPage(slugs);
  if (page) return textResponse(await pageText(page), "markdown");
  const first = versions.find(({ name }) => name === slugs.join("/"));
  if (!first) notFound();
  return new Response(null, { status: 307, headers: { Location: `${first.url}.md` } });
}
