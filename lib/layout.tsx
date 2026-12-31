import type { BaseLayoutProps } from "fumadocs-ui/layouts/shared";
import { BrandMark } from "@/components/brand-mark";

/** What every layout of the site shares. */
export const layout: BaseLayoutProps = {
  nav: {
    title: (
      <>
        <BrandMark className="size-7" />
        QuantForge docs
      </>
    ),
  },
  links: [
    { text: "quantforge.rs", url: "https://quantforge.rs", external: true },
    // it says what this site collects too
    { text: "Privacy", url: "https://quantforge.rs/privacy", external: true },
  ],
  githubUrl: "https://github.com/quantforge-rs/quantforge",
};
