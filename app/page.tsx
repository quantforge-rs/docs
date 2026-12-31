import { HomeLayout } from "fumadocs-ui/layouts/home";
import Link from "next/link";
import { layout } from "@/lib/layout";

export default function Home() {
  return (
    <HomeLayout {...layout}>
      <div className="prose mx-auto w-full max-w-3xl px-4 py-16 md:py-24">
        <h1>QuantForge documentation</h1>
        <p>
          This site is being built. Until it opens, the documentation is in the{" "}
          <a href="https://github.com/quantforge-rs/quantforge#readme">
            quantforge repository
          </a>
          . What is here so far are the <Link href="/next">sample pages</Link> the site is
          tested with.
        </p>
      </div>
    </HomeLayout>
  );
}
