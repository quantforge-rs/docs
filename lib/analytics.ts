import posthog, { type BeforeSendFn } from "posthog-js";

/**
 * What the site counts beside pageviews (docs/adr/0009). Dashboards go by these names, so
 * one is added and never renamed, and `docs/analytics.md` of quantforge-rs/website lists
 * them.
 */
export const EVENTS = {
  VERSION_SWITCHED: "docs_version_switched",
  SEARCH_NO_RESULTS: "docs_search_no_results",
  OUTBOUND_LINK_CLICKED: "docs_outbound_link_clicked",
} as const;

type Event = (typeof EVENTS)[keyof typeof EVENTS];

/** Sends an event where PostHog has started (instrumentation-client.ts), and nothing elsewhere. */
export function capture(
  event: Event | "$pageview",
  properties?: Record<string, string>,
): void {
  if (posthog.__loaded) posthog.capture(event, properties);
}

/** A text without the email addresses in it, also where they are written for an address. */
function masked(text: string): string {
  return text
    .split(/([\s/]+)/)
    .map((part) => (/@|%(25)*40/.test(part) ? "<masked>" : part))
    .join("");
}

/**
 * Takes out of an event what somebody typed: what follows the path of every address, every
 * email address, and the words of a search engine, which PostHog reads from the page before
 * and from the tag that an advertisement has for them.
 */
export const withoutTypedText: BeforeSendFn = (event) => {
  const properties = Object.entries(event.properties)
    .filter(([name]) => !/(ph_keyword|utm_term)$/.test(name))
    .map(([name, value]) => {
      if (typeof value !== "string") return [name, value];
      const isAddress = /^(https?:\/)?\//.test(value);
      return [name, masked(isAddress ? value.split(/[?#]/)[0] : value)];
    });
  return { ...event, properties: Object.fromEntries(properties) };
};

const BOT =
  /bot|crawler|spider|crawling|Googlebot|Bingbot|Slurp|DuckDuckBot|Baiduspider|YandexBot|Applebot|facebookexternalhit|Twitterbot|LinkedInBot|WhatsApp|Discordbot|TelegramBot|Viber|Slack|GPTBot|Claude-Web|anthropic-ai|PerplexityBot|CCBot|Bytespider|Amazonbot|cohere-ai|AhrefsBot|SemrushBot|MJ12bot|DotBot|SiteAuditBot|rogerbot|ScreamingFrog|Lighthouse|HeadlessChrome|PhantomJS|Puppeteer|Playwright|Cypress|JSDOM|Selenium|wget|curl|python-requests|python-urllib|Go-http-client|libwww-perl|UptimeRobot|Pingdom|StatusCake|Site24x7|BetterUptime/i;

/** What `canCount` asks of a browser. */
type Browser = Pick<Navigator, "doNotTrack" | "userAgent" | "webdriver"> & {
  globalPrivacyControl?: boolean;
};

/**
 * Whether a visit may be counted: in a production deployment alone, not where the browser
 * sends Do Not Track or Global Privacy Control, and not where it is likely a bot. These are
 * the rules of quantforge.rs, `lib/posthog.ts` of quantforge-rs/website as of its commit
 * c05d01270aee17edb5d98d660a8239770d226c4b.
 */
export function canCount(deployment: string | undefined, browser: Browser): boolean {
  if (deployment !== "production") return false;
  const refuses = browser.doNotTrack === "1" || browser.globalPrivacyControl === true;
  return !refuses && !BOT.test(browser.userAgent) && browser.webdriver !== true;
}
