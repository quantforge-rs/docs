# ADR 0003: What the site is built from

- Status: Accepted
- Date: 2026-12-31

## Context

The site shows a version for each minor release and `/next` for `main`.
[ADR 0001](0001-docs-platform.md) has the pages of a release committed here.
[ADR 0002](0002-bundle-of-main.md) leaves `/next` to the site, which is to export
it when it is built.

Fumadocs reads a version as a folder whose `meta.json` marks it as a root. A
bundle has no such file, since [its format](../../BUNDLE.md) is not made for one
reader: it has `nav.json`, and `cli.json` where the site shows a page for each
command.

## Decision

1. **Releases.** `versions/v0.2` is the bundle of the latest patch of 0.2, as the
   exporter wrote it. The build checks each file against the bundle's manifest.
2. **`next`.** Every build fetches `main` of `quantforge` and exports it with the
   exporter of the commit that is built. If either fails, so does the build.
3. **Content.** A step before the build turns the bundles into `content/`, with a
   folder and a `meta.json` for each version. Git ignores it.
4. **CLI reference.** The same step writes a page of Markdown for each command. It
   is compiled as every other page is, so it has the same tables, anchors and
   contents, and what reads pages, such as a search, reads it too.

## Options considered

| Where `next` comes from        | Why not                                                                                                                               |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| **An export in the build**     | Chosen. `/next` is as new as the build, and a pull request that changes the exporter shows its own pages in its preview.              |
| The published bundle of `main` | The push to `main` that deploys the site also starts the workflow that publishes the bundle, so production would show the one before. |
| A bundle that is committed     | `main` changes several times a day, and each change would need a pull request.                                                        |

| How the CLI reference is made     | Why not                                                                                        |
| --------------------------------- | ---------------------------------------------------------------------------------------------- |
| **Markdown pages from the data**  | Chosen. One way to render a page, and a function of the data that a test reads without a site. |
| Components that render `cli.json` | Contents, anchors, search and the Markdown of a page would each need a second way.             |
| Pages in the bundle               | The bundle would hold the command line twice, and its other readers want the data.             |

## Consequences

- A build needs the network and Git 2.45 or newer. It keeps its clone in Next.js's
  cache, so the next build fetches only what is new.
- A `main` of `quantforge` that does not export stops every build here, and with
  it the gate. The workflow `bundles` fails then too, and says what has to be fixed.
- `/next` is as old as the last deployment. A push to `quantforge` starts none.
- The gate runs on the `main` of that moment, so the same commit can pass on one day
  and fail on the next.
