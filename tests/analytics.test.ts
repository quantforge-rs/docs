import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { canCount, EVENTS, withoutTypedText } from "../lib/analytics.ts";

/** What is left of the properties of an event before it is sent. */
function sent(properties: Record<string, unknown>) {
  const event = { uuid: "0", event: "$pageview", properties };
  return withoutTypedText(event)?.properties;
}

describe("an event", () => {
  it("has a name in the form that quantforge.rs gives its own", () => {
    for (const name of Object.values(EVENTS)) assert.match(name, /^docs(_[a-z]+)+$/);
  });

  it("carries no address beyond its path", () => {
    assert.deepEqual(
      sent({
        $current_url: "https://docs.quantforge.rs/v0.2/changelog?q=my+words&gclid=1#part",
        $session_entry_url: "https://docs.quantforge.rs/v0.2#:~:text=my%20words",
        $referrer: "https://www.example.com/search?q=my+words",
        $pathname: "/v0.2/changelog",
        to_href: "https://github.com/quantforge-rs/quantforge?tab=readme#install",
      }),
      {
        $current_url: "https://docs.quantforge.rs/v0.2/changelog",
        $session_entry_url: "https://docs.quantforge.rs/v0.2",
        $referrer: "https://www.example.com/search",
        $pathname: "/v0.2/changelog",
        to_href: "https://github.com/quantforge-rs/quantforge",
      },
    );
  });

  it("carries no email address of a path, however it is written", () => {
    for (const written of ["me@example.com", "me%40example.com", "me%2540example.com"]) {
      assert.deepEqual(
        sent({
          $current_url: `https://docs.quantforge.rs/next/${written}/a`,
          $pathname: `/next/${written}/a`,
        }),
        {
          $current_url: "https://docs.quantforge.rs/next/<masked>/a",
          $pathname: "/next/<masked>/a",
        },
      );
    }
  });

  it("carries no words of a search engine, and keeps where the reader came from", () => {
    const words = {
      ph_keyword: "my words",
      $session_entry_ph_keyword: "my words",
      utm_term: "my words",
      $session_entry_utm_term: "my words",
    };
    const rest = {
      $search_engine: "bing",
      utm_source: "newsletter",
      $session_entry_utm_campaign: "week 1",
    };
    assert.deepEqual(sent({ ...words, ...rest }), rest);
  });

  it("carries no email address of a campaign's tag", () => {
    for (const written of ["me@example.com", "me%40example.com", "me%2540example.com"])
      assert.deepEqual(
        sent({ utm_content: written, $session_entry_utm_source: `to ${written} again` }),
        { utm_content: "<masked>", $session_entry_utm_source: "to <masked> again" },
      );
  });

  it("keeps everything else as it is", () => {
    const properties = {
      title: "What is a run? — QuantForge docs",
      $referrer: "$direct",
      $screen_width: 1440,
      utm_source: "newsletter",
      from_version: "v0.2",
    };
    assert.deepEqual(sent(properties), properties);
  });
});

describe("a visit", () => {
  const browser = {
    doNotTrack: null,
    userAgent:
      "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/157.0.0.0 Safari/537.36",
    webdriver: false,
  };

  it("is counted, also where Do Not Track is set to off", () => {
    assert.equal(canCount("production", browser), true);
    assert.equal(canCount("production", { ...browser, doNotTrack: "0" }), true);
    assert.equal(
      canCount("production", { ...browser, globalPrivacyControl: false }),
      true,
    );
  });

  it("is not counted in a preview, or in a build that Vercel did not make", () => {
    for (const deployment of ["preview", "development", "", undefined])
      assert.equal(canCount(deployment, browser), false, deployment);
  });

  it("is not counted with Do Not Track or Global Privacy Control", () => {
    assert.equal(canCount("production", { ...browser, doNotTrack: "1" }), false);
    assert.equal(
      canCount("production", { ...browser, globalPrivacyControl: true }),
      false,
    );
  });

  it("is not counted where it is likely a bot's", () => {
    assert.equal(canCount("production", { ...browser, webdriver: true }), false);
    for (const userAgent of [
      "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)",
      "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 HeadlessChrome/157.0.0.0",
      "curl/8.7.1",
    ])
      assert.equal(canCount("production", { ...browser, userAgent }), false, userAgent);
  });
});
