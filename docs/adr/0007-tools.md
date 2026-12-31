# ADR 0007: What coding agents and other tools read

- Status: Accepted
- Date: 2026-12-31

## Context

A reader who works with a coding agent asks it about QuantForge, and the agent
reads the site. From HTML it takes the navigation with the text, and it cannot
tell which version it is reading unless it looks for that.

Fumadocs has each part that a tool needs: an index at `llms.txt`, the Markdown of
a page, a check of the `Accept` header, and tools for an MCP server. They know no
versions, though. Its index lists all of them, and its search tool finds the pages
of all of them, `next` included. Nobody can install what `next` describes.

## Decision

1. **The text is the one of the bundle**, byte for byte, under the address, the
   version, the source at its commit and the date, which the page shows a reader
   too. For `next` the version is `next, unreleased`.
2. **Addresses.** A page is Markdown at its address with `.md`, and at the address
   itself for a request that prefers `text/markdown` to HTML. Each version has an
   `llms.txt` and an `llms-full.txt` under its path, and those at the root are the
   ones of the latest release.
3. **An MCP server at `/api/mcp`**, over streamable HTTP, with three tools that
   only read: `search`, `get_page` and `list_pages`. It needs no key and keeps
   nothing between two requests.
4. **The latest release answers**, unless a path or the parameter `version` names
   another version. An `llms.txt` links to those of the other versions, with what
   each is, and holds nothing of them.
5. **An answer has at most 40,000 characters of a page.** That is about 10,000
   tokens, from where Claude Code warns of an answer's size; it takes 25,000. Of a
   longer page `get_page` gives the start and the paths of its parts, and an anchor
   reads one part.
6. **A server instance takes 120 messages a minute from one IP address.** A batch
   counts as the messages in it. The count is in the instance's memory, as on
   `quantforge.rs`.
7. **None of this is for a search engine.** Every one of these texts is `noindex`,
   those of the latest release too, since its pages are what
   [ADR 0005](0005-search.md) has indexed.

## Options considered

| The tools of the MCP server | Why not                                                                                                                                |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **Our own**                 | Chosen. Every one has the version as a parameter, with the latest release as its default.                                              |
| Those of Fumadocs           | `search` takes no version, so an answer for a release would hold flags of `next`. `get_page` gives a page of 280,000 characters whole. |

| How the `Accept` header is read | Why not                                                                                                        |
| ------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| **A proxy**                     | Chosen. It weighs the types as the header ranks them, and runs only for a request that names `text/markdown`.  |
| A rewrite in `next.config.ts`   | It matches the header as a text, so a client that takes Markdown only where there is no HTML would get it too. |

| Where the messages are counted | Why not                                                                                                                         |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------- |
| **In the instance's memory**   | Chosen. Nothing to keep or to pay for, and a test holds it.                                                                     |
| A rule of Vercel's firewall    | A setting of the project, which no review sees, and it counts in each region. It can be added in front of this one at any time. |
| A shared store                 | Another service with an account and a key, to protect pages that are public.                                                    |

## Consequences

- The limit holds back a client that does not stop, and not an attack from many
  addresses. Vercel runs as many instances as it needs, each with its own count: a
  preview refused the last 27 of 140 messages sent one at a time, and answered all of
  160 sent ten at a time.
- Vercel replaces the header `Vary` of an answer, so none says that a page's address
  has two forms. It also has each answer checked again before it is reused
  (`max-age=0, must-revalidate`), so no cache gives one form for the other.
- People behind one address share its limit, and so do the users of a service that
  calls from its own servers.
- A search has to match every word, as on the site, so an agent is told to use few.
  Where nothing matches, the answer names the other versions.
- `next` holds most of the documentation until 0.3 is released, so until then an
  agent finds little unless it is asked about `next`.
- The page that explains this to a reader is written in `quantforge`, as every page
  is, so it is in `next` first and in a release from 0.3 on.
