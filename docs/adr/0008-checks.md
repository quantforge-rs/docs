# ADR 0008: What a version is held to before it is published

- Status: Accepted
- Date: 2026-12-31

## Context

The maintainer merges the pull request of a snapshot by hand
([ADR 0003](0003-snapshot-pull-request.md)), and it has every page of a version. Its
checks should say what a reading of all of them would.

The exporter fails on a link or an anchor that the ref does not have. That holds one
export, at the moment it is made. It does not hold the files that are committed, or say
what a version lost against the one before. A patch release replaces the pages of its
minor version, so a page that it renames takes a published address away.

`main` accepts a pull request once two checks pass, by their names: `gate` and
`CodeRabbit`.

## Decision

1. **The bundles are checked, not the HTML.** `pnpm check:bundles` reads each bundle
   under `bundles/`, `next` included. Every link within the site has to lead to a page
   and an anchor of its own version, and the navigation to every page. The pages of the
   CLI reference count as pages. It is a part of `pnpm gate`.
2. **`redirects.json` maps the old route of a page to its new one**, both of one
   version. The site answers at the old one with a permanent redirect, for the page's
   Markdown too, and `get_page` follows it. The target has to be a page, so a second
   rename changes the first entry too, and no redirect leads to another.
3. **A page that a release loses is accounted for.** On a pull request the job `gate`
   compares each release with what `main` has of it, and a new one with the release
   before. A page that is gone needs a redirect, or a line of the description that names
   it. So does a redirect that is taken out.
4. **A person writes that line.** The list of removed pages that `snapshot` writes, and
   the summary of CodeRabbit, do not count.
5. **Addresses outside the site are asked once a week**, by the workflow `links`: those
   of `next` and of the latest release. One is dead that answers 404, 410 or an error of
   the server, or nothing, three times. A dead one opens an issue. One that turns
   programs away is named in the run's log and fails nothing.

## Options considered

| Where the redirects are         | Why not                                                                                                                       |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| **A file of this repository**   | Chosen. The addresses are the site's, and a redirect can be added to a release whose tag does not change.                     |
| `docs/nav.toml` in `quantforge` | A release would carry its own, but one that lacks an entry could never get it, and that file's format refuses a key it lacks. |
| Found by comparing the texts    | A page that is renamed and rewritten at once is not found, and a wrong guess sends readers to a page they did not ask for.    |

| Whether the list of `snapshot` counts | Why not                                                                                                     |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| **It does not**                       | Chosen. Somebody decides about each page.                                                                   |
| It does                               | The workflow lists every page that is gone, so the check could never fail on a pull request that it opened. |

| Where the description is read | Why not                                                                                                                                |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **In `gate`, by the API**     | Chosen. The check is required already, and one that is run again reads the description as it is then.                                  |
| A workflow of its own         | It could start with each edit of a description, but branch protection would have to require it by name, a setting that no review sees. |
| The event that starts the run | It has the description of that moment, and a run that is repeated has the same.                                                        |

| Which versions the weekly check reads | Why not                                                                                                         |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| **`next` and the latest release**     | Chosen. A dead link there can be mended, by a change in `quantforge` and the release that follows.              |
| Every version                         | The pages of an earlier release do not change any more. One dead link there would keep the issue open for good. |

## Consequences

- An edit of the description starts no run. After a line is added, **Re-run failed
  jobs** has the check read it.
- A new minor version is compared with the one before, so its pull request asks about
  each page that was renamed or dropped since. A redirect there is for a reader who
  changes the version in an address: the pages of the version before stay where they are.
- An entry for `next` can break when `quantforge`'s `main` renames its target, and then
  `gate` fails on every pull request until the entry is changed.
- A site that answers every program with a puzzle, as Binance's does, is never found
  dead.
- A browser keeps a permanent redirect. A page that comes back at an old route is not
  seen by a reader who followed the redirect before, until their browser forgets it.
