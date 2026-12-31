# ADR 0009: What the site counts

- Status: Accepted
- Date: 2026-12-31

## Context

`quantforge.rs` counts its visits with PostHog, without cookies and without a banner. It
sends nothing for a browser that asks not to be tracked. The page
[quantforge.rs/privacy](https://quantforge.rs/privacy) says what is collected.

The documentation raises questions of its own: which pages are read, which version, what
readers search for in vain, and where they go from here. A search is also where a reader
types, and people paste keys and addresses into a search.

## Decision

1. **The same PostHog project as `quantforge.rs`**, in the EU, under the same rules.
   Nothing is stored in the browser, nobody is identified, and with Do Not Track or Global
   Privacy Control PostHog never starts. `$host` tells the two sites apart.
2. **Pageviews and three events**, and nothing else:

   | Event                        | When                                                                | Properties                   |
   | ---------------------------- | ------------------------------------------------------------------- | ---------------------------- |
   | `docs_version_switched`      | a reader goes from a page of one version to one of another          | `from_version`, `to_version` |
   | `docs_search_no_results`     | the words of a search have stood for a second, and no page has them | none                         |
   | `docs_outbound_link_clicked` | a click on a link to another host, `quantforge.rs` included         | `to_domain`, `to_href`       |

   With a pageview goes `$pageleave`, which has how long the page was open and how far it
   was scrolled.

3. **No event carries what a reader typed.** The words of a search are never handed to
   PostHog. Every address is cut to its path, that of the page before included, and an email
   address is masked wherever it is. The words that led here from a search engine are left
   out, and so is the tag `utm_term`, in which an advertisement can have them. The other
   `utm_` tags of a link stay.
4. **PostHog's project settings switch nothing on here.** The site reads none of them and
   loads no script of PostHog's, so what is in `instrumentation-client.ts` is all there is.
5. **In production alone.** It needs `NEXT_PUBLIC_POSTHOG_KEY`, which the Vercel project
   `docs` has among its Production variables, and Vercel's own mark of a production build.
   A preview, the gate and a local build send nothing.
6. **By the site's own address.** The browser sends to `/ingest`, which leads on to PostHog.
   `proxy.ts` takes the cookies out of a request that has any.
7. **The privacy page comes first.** What is collected changes there before it changes here,
   and `docs/analytics.md` of `website` lists the events of both sites.

## Options considered

| Clicks and typing beyond the three events    | Why not                                                                                                                                      |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| **Not collected**                            | Chosen. No event can carry a text that nobody thought of.                                                                                    |
| PostHog's autocapture, as on `quantforge.rs` | It sends the text of what is clicked. When a search fails, the dialog shows the reader's words in its own text, so a click there sends them. |

| How a switch of versions is seen | Why not                                                                                                            |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------------ |
| **By the address that changes**  | Chosen. It holds the switcher, the lists of versions, the banner, the search and the back button in one place.     |
| By a click on the switcher       | The switcher is a component of Fumadocs, and the other ways from one version to another would need their own code. |

| Where a search without a result is counted | Why not                                                                                                |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| **In the dialog**                          | Chosen. It knows when a reader has stopped typing, and that the browser may be counted.                |
| In the route `/api/search`                 | It sees every few letters as a search of its own, and would need the browser's wish not to be tracked. |

## Consequences

- What readers search for in vain is not known, only how often, and on which page.
- A visit is one tab until it is reloaded, so the count of visitors is too high, by the same
  measure on both sites.
- A reader who goes back to the version they came from has switched twice.
- The address of a page that is not there is sent like any other, which shows the links that
  lead nowhere.
- The build compiles the key in. Analytics starts with the first production deployment after
  the key is added, and stops with the first after it is removed.
- An insight about `quantforge.rs` alone has to ask for its `$host`.
- `Referrer-Policy: strict-origin` keeps the page's address out of what `/ingest` leads on.
