import { DocsBody, DocsPage } from "fumadocs-ui/layouts/docs/page";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { components } from "@/components/markdown";
import { Provenance } from "@/components/provenance";
import { Versions } from "@/components/versions";
import { cardSize } from "@/lib/site";
import { latest, source, versions } from "@/lib/source";

type Props = PageProps<"/[version]/[[...slug]]">;

export const dynamicParams = false;

export function generateStaticParams() {
  return [
    ...source.getPages().map(({ slugs: [version, ...slug] }) => ({ version, slug })),
    // the address of a version is there without a page of its own too
    ...versions
      .filter(({ name }) => !source.getPage([name]))
      .map(({ name }) => ({ version: name, slug: [] })),
  ];
}

async function find({ params }: Props) {
  const { version, slug = [] } = await params;
  const page = source.getPage([version, ...slug]);
  if (page) return page;
  const first = slug.length === 0 && versions.find(({ name }) => name === version);
  return first ? redirect(first.url) : notFound();
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { slugs, url, data } = await find(props);
  const [version] = slugs;
  const { title } = data;
  // a page without a paragraph has none of its own
  const description =
    data.description || `${title}, in the documentation of QuantForge ${version}.`;
  return {
    title,
    description,
    // of the same page in several versions, a search engine is given one (docs/adr/0005)
    ...(version === latest.name
      ? { alternates: { canonical: url } }
      : { robots: { index: false } }),
    openGraph: {
      type: "article",
      siteName: "QuantForge docs",
      title,
      description,
      url,
      images: { url: `/og${url}.png`, ...cardSize, alt: title },
    },
    twitter: { card: "summary_large_image" },
  };
}

export default async function Page(props: Props) {
  const { slugs, url, data } = await find(props);
  const { body: Body, toc } = await data.load();
  return (
    // the page's title is the first heading of its body, and no entry of its contents
    <DocsPage toc={toc.filter(({ depth }) => depth > 1)}>
      <Provenance version={slugs[0]} {...data} />
      {/* where the address of the site leads */}
      {url === latest.url && (
        <div className="mb-4">
          <Versions />
        </div>
      )}
      <DocsBody>
        <Body components={components} />
      </DocsBody>
    </DocsPage>
  );
}
