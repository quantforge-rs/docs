import { DocsBody, DocsPage } from "fumadocs-ui/layouts/docs/page";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { components } from "@/components/markdown";
import { source } from "@/lib/source";

type Props = PageProps<"/next/[[...slug]]">;

export const dynamicParams = false;

export function generateStaticParams() {
  return source.generateParams();
}

async function find({ params }: Props) {
  const { slug } = await params;
  return source.getPage(slug) ?? notFound();
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { title, description } = (await find(props)).data;
  return { title, description };
}

export default async function Page(props: Props) {
  const { body: Body, toc } = await (await find(props)).data.load();
  return (
    // the page's title is the first heading of its body, and no entry of its contents
    <DocsPage toc={toc.filter(({ depth }) => depth > 1)}>
      <DocsBody>
        <Body components={components} />
      </DocsBody>
    </DocsPage>
  );
}
