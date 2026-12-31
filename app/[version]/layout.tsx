import { Banner } from "fumadocs-ui/components/banner";
import { DocsLayout } from "fumadocs-ui/layouts/docs";
import Link from "next/link";
import { layout } from "@/lib/layout";
import { latest, source } from "@/lib/source";

export default async function Layout({ children, params }: LayoutProps<"/[version]">) {
  const { version } = await params;
  return (
    <>
      {version === "next" && (
        <Banner
          role="region"
          aria-label="Unreleased version"
          className="border-b bg-[color-mix(in_oklab,var(--brand)_16%,var(--background))]"
        >
          <p>
            <strong>Unreleased:</strong> <code>main</code>, not the version that{" "}
            <code>cargo install</code> gives.{" "}
            <Link href={latest.url} className="underline underline-offset-4">
              Read {latest.name}
            </Link>
          </p>
        </Banner>
      )}
      <DocsLayout
        tree={source.getPageTree()}
        {...layout}
        nav={{ ...layout.nav, url: `/${version}` }}
      >
        {children}
      </DocsLayout>
    </>
  );
}
