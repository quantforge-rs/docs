import posthog from "posthog-js";
import { canCount, withoutTypedText } from "@/lib/analytics";

const key = process.env.NEXT_PUBLIC_POSTHOG_KEY;

// Vercel says in the variable which deployment it builds, so a preview, the gate and a local
// build send nothing, with the key too. Next.js runs this file before hydration, so PostHog
// has started, or was skipped, before a component sends an event.
if (key && canCount(process.env.NEXT_PUBLIC_VERCEL_ENV, navigator)) {
  try {
    // https://quantforge.rs/privacy says what these settings do, so a change to what is
    // collected changes that page first (docs/adr/0009)
    posthog.init(key, {
      // the site's own address, which next.config.ts leads on to PostHog in the EU
      api_host: "/ingest",
      ui_host: "https://eu.posthog.com",
      defaults: "2026-06-25",
      // nothing is stored in the browser: a visit is one tab until it is reloaded
      persistence: "memory",
      person_profiles: "identified_only",
      // the defaults would give a visitor at localhost a profile
      internal_or_test_user_hostname: null,
      // components/analytics.tsx sends them
      capture_pageview: false,
      capture_pageleave: true,
      // it sends the text of what is clicked, and the search shows the words of its reader
      autocapture: false,
      // no setting of the PostHog project is read, and no script of PostHog loaded, so
      // nothing but what is written here can be switched on
      advanced_disable_flags: true,
      disable_external_dependency_loading: true,
      mask_personal_data_properties: true,
      before_send: withoutTypedText,
    });
  } catch (error) {
    // a page works without being counted
    console.error("PostHog failed to start", error);
  }
}
