"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { capture, EVENTS } from "@/lib/analytics";
import { versionOf } from "@/lib/versions";

/** Whether the reader has done something since the site was opened. */
let engaged = false;

/**
 * Sends the pageviews, the switches from one version to another and the clicks that leave
 * the site. The first pageview waits until the reader does something, or for 8 seconds, so a
 * bot that opens one page and leaves is not counted. That is how quantforge.rs counts:
 * `components/pageview-tracker.tsx` of quantforge-rs/website as of its commit
 * 26dd539bb46c9df2e0e3c5312c8a91ff123831b9.
 */
export function Analytics() {
  const pathname = usePathname();
  const previous = useRef(pathname);

  // biome-ignore lint/correctness/useExhaustiveDependencies: every new path is a pageview
  useEffect(() => {
    if (engaged) return capture("$pageview");

    const waiting = new AbortController();
    const start = () => {
      engaged = true;
      stop();
      capture("$pageview");
    };
    const timer = setTimeout(start, 8000);
    const stop = () => {
      clearTimeout(timer);
      waiting.abort();
    };
    for (const sign of ["scroll", "mousemove", "click", "keydown"])
      window.addEventListener(sign, start, {
        capture: true,
        passive: true,
        signal: waiting.signal,
      });
    return stop;
  }, [pathname]);

  // however the reader got there: by the switcher, a link, the search or the back button
  useEffect(() => {
    const from = versionOf(previous.current);
    const to = versionOf(pathname);
    previous.current = pathname;
    if (from && to && from !== to)
      capture(EVENTS.VERSION_SWITCHED, { from_version: from, to_version: to });
  }, [pathname]);

  useEffect(() => {
    const onClick = ({ target }: MouseEvent) => {
      const link =
        target instanceof Element && target.closest<HTMLAnchorElement>("a[href]");
      if (!link || !/^https?:$/.test(link.protocol)) return;
      if (link.hostname === window.location.hostname) return;
      capture(EVENTS.OUTBOUND_LINK_CLICKED, {
        to_domain: link.hostname,
        to_href: link.href,
      });
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  return null;
}
