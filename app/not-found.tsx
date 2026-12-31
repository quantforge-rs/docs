import { HomeLayout } from "fumadocs-ui/layouts/home";
import { FullSearchTrigger } from "fumadocs-ui/layouts/shared/slots/search-trigger";
import type { Metadata } from "next";
import Link from "next/link";
import { layout } from "@/lib/layout";
import { versions } from "@/lib/source";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <HomeLayout {...layout}>
      <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-6 px-4 py-16">
        <div className="flex flex-col gap-3">
          <p className="font-mono text-sm text-fd-muted-foreground">404</p>
          <h1 className="text-3xl font-semibold tracking-tight">Page not found</h1>
          <p className="text-fd-muted-foreground">
            There is no page at this address. It may have another name, or be in another
            version.
          </p>
        </div>
        <FullSearchTrigger className="p-2.5" />
        <nav aria-label="Versions">
          <ul className="divide-y rounded-lg border bg-fd-card">
            {versions.map(({ name, description, url }) => (
              <li key={name}>
                <Link
                  href={url}
                  className="flex items-baseline justify-between gap-4 px-4 py-3 text-sm hover:bg-fd-accent"
                >
                  <span className="font-mono font-medium">{name}</span>
                  <span className="text-fd-muted-foreground">{description}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </HomeLayout>
  );
}
