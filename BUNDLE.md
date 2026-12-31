# The docs bundle

A docs bundle is the documentation of [`quantforge`](https://github.com/quantforge-rs/quantforge)
at one ref, as files that need nothing else: no checkout, no network and no
knowledge of how the repository is laid out. The site renders it, the checks
read it, and the assistant's corpus is built from it.

**The same ref at the same commit gives the same bytes**, whoever exports it,
wherever and whenever. So a version can be recreated from its tag and compared
with what is published.

This page describes format `1`. A reader refuses a format it does not know.

```bash
pnpm snapshot --ref v0.2.0 --out /tmp/v0.2 --repo ../quantforge
```

## The bundles of the releases

A release's bundle is a version of the site, in `bundles/<version>/` of this
repository: `bundles/v0.2/` for `v0.2.0`. A patch release replaces the bundle of
its minor version, and `ref` in the manifest names the exact tag.

The workflow `snapshot` takes a release's tag and opens the pull request that
adds or replaces its version, and `detect` starts it for a new release.
`--verify` compares a version with a new export of its tag. It writes nothing,
names every file that differs, and exits with 1 where one does:

```bash
pnpm snapshot --ref v0.2.0 --verify
```

Without `--ref` it does so for every version here, with the tag that each one's
manifest names. The workflow `verify` runs that every Monday. An export has
other bytes than before when the exporter is changed, and when a tag was moved.
After a change of the exporter, a new run of `snapshot` for the tag brings the
version up to date.

`pnpm check:bundles` holds each version to what this page promises of its links and its
navigation, whatever made its files: a link within the site leads to a page and an
anchor of the bundle, and `nav.json` leads to every page. It reads the bundle at a
directory that it is given, or all of those here. `pnpm gate` runs it, on `next` too
([ADR 0008](docs/adr/0008-checks.md)).

## The bundle of `main`

The bundle of `quantforge`'s `main` is published at an address that stays:

- <https://github.com/quantforge-rs/docs/releases/download/next/bundle.tar.gz>
- <https://github.com/quantforge-rs/docs/releases/download/next/manifest.json>

The archive has the bundle at its top, with its `manifest.json`. The second file
is a copy of that one, small enough to ask whether there is something new. The
two are replaced one after the other, so take the manifest of the archive for
what the archive holds. Its `commit` says how recent the bundle is: it is made
on every push to `main` of this repository, and within an hour of a change to the
documentation on `quantforge`'s. [ADR 0002](docs/adr/0002-bundle-of-main.md) and
[ADR 0006](docs/adr/0006-detection.md) have the reasons.

## Layout

```text
manifest.json     what this bundle is, and the hash of every other file
nav.json          the sections and their pages, in the order they are read
cli.json          the command line as data
pages/**/*.md     the pages
```

Every file is UTF-8 with `\n` line ends and one at its end. The JSON is
indented by two spaces. Every key described here is always there, with `null`
or an empty list where there is nothing to say.

## `manifest.json`

| Key          | Holds                                                                                                                                           |
| ------------ | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `format`     | the version of this format: `1`                                                                                                                 |
| `exporter`   | the version of the exporter, a number that is raised with every change to the bytes it gives for a ref                                          |
| `repository` | `https://github.com/quantforge-rs/quantforge`                                                                                                   |
| `ref`        | the ref as it was asked for, such as `v0.2.0` or `main`                                                                                         |
| `commit`     | the full SHA of the commit the ref named                                                                                                        |
| `version`    | the version of the site this is: `v0.2` for the tag `v0.2.0` and every other patch of 0.2, and `next` for every ref that is not a release's tag |
| `files`      | the SHA-256 of every other file of the bundle, in hex, by its path, in the order of the paths                                                   |

A release's tag is `v<major>.<minor>.<patch>` and nothing after it. The hash of
`manifest.json` stands for the whole bundle, since it covers every file.

## `nav.json`

`sections` lists the sections in order. Each has a `title` and its `pages`, in
order:

| Key of a page | Holds                                                                           |
| ------------- | ------------------------------------------------------------------------------- |
| `title`       | the page's title                                                                |
| `audience`    | whom it is for: `users`, `operators` or `contributors`                          |
| `route`       | its address on the site, such as `/v0.2/changelog`                              |
| `file`        | its file in the bundle: one under `pages/`, or `cli.json` for the CLI reference |

`excluded` lists every Markdown file and every heading of `README.md` that the
ref has and the bundle leaves out, so that none is missing without a word:

| Key of an exclusion | Holds                                                                        |
| ------------------- | ---------------------------------------------------------------------------- |
| `file`              | the file in `quantforge`                                                     |
| `heading`           | the heading of `README.md` whose text no page holds; `null` for a whole file |
| `reason`            | why it is left out                                                           |

### Where the navigation comes from

From `docs/nav.toml` at the ref, whose own comment states its format. A ref
without one gets the fallback, [`exporter/nav.toml`](exporter/nav.toml), which
has the same format and two rules of its own:

- What it lists and the ref does not have is passed over, and so is a section
  left without a page.
- A Markdown page under `docs/` that it does not name goes into a last section,
  `More`, for `users`, in the order of the paths.

## Pages

A page is a file of `quantforge`, or the part of its `README.md` under one
heading, up to the next heading of that level or above, without the parts that
are pages themselves.

```text
---
title: "Security Policy"
description: "The latest published 0.x release receives security fixes."
source: "SECURITY.md"
commit: "98fd96d66b2adc54a3e0514fab2c173e35619757"
updated: "2026-03-18T21:43:50Z"
---

# Security Policy
```

| Key           | Holds                                                                                                                                                  |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `title`       | the text of the page's first heading                                                                                                                   |
| `description` | the text of its first paragraph; of one longer than 200 characters, the sentences that fit, or the words that do; empty for a page without a paragraph |
| `source`      | the file in `quantforge` it was made from                                                                                                              |
| `commit`      | the commit that last changed that file, as of the ref                                                                                                  |
| `updated`     | when that commit was made, in UTC                                                                                                                      |

Each value is a JSON string, which YAML reads as it is.

The body starts with the title as a level 1 heading. The headings of a part of
the README move up with it, so a `###` that becomes a page is its `#`, and the
`####` below it is a `##`. A site that shows `title` from the front matter
leaves out the body's first heading.

### Routes

A page's route depends on its source alone. Moving a page to another section
does not change its address.

| Source                                     | Route in `v0.2`          | File                        |
| ------------------------------------------ | ------------------------ | --------------------------- |
| `docs/configuration.md`                    | `/v0.2/configuration`    | `pages/configuration.md`    |
| `docs/adr/README.md`                       | `/v0.2/adr`              | `pages/adr.md`              |
| `CHANGELOG.md`                             | `/v0.2/changelog`        | `pages/changelog.md`        |
| the heading `🚀 Quickstart` of `README.md` | `/v0.2/guide/quickstart` | `pages/guide/quickstart.md` |
| the title of `README.md`                   | `/v0.2`                  | `pages/index.md`            |
| `docs/cli.json`                            | `/v0.2/cli`              | `cli.json`                  |

A route is in lower case. Two sources with one route fail the export.

### Anchors

A heading's anchor is the one GitHub gives it in the page's body, the title
included: `github-slugger` over the headings in order. A repeated heading takes
`-1`, `-2` and so on, counted within the page.

### Links

| A link to                                                                                  | Becomes                                                                                                                                                   |
| ------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| a page, by a relative path or by `https://github.com/quantforge-rs/quantforge/blob/main/…` | the page's route, with the anchor the heading has there                                                                                                   |
| a heading of the same page                                                                 | `#` and its anchor                                                                                                                                        |
| anything else in `quantforge`, by either                                                   | a link to GitHub at the bundle's commit: `…/blob/<commit>/…`, `…/tree/<commit>/…` for a directory, and `https://raw.githubusercontent.com/…` for an image |
| any other address                                                                          | itself                                                                                                                                                    |

An excluded page, and a heading of `README.md` that no page holds, are files of
`quantforge` like any other, and a link to one leads to GitHub.

A link to a line, such as `#L10` or `#L10-L20`, leads to GitHub too, whether or
not the file is a page. In a Markdown file it is `…?plain=1#L10`, since GitHub
numbers the lines there in the plain view alone.

A link to a file, a directory, a heading or a line that the ref does not have
fails the export. The message names the file and the line of the link.

### Markdown

A page is plain Markdown: CommonMark with GitHub's tables, task lists,
strikethrough, footnotes and bare links. It is not MDX, so braces are text.

- A placeholder outside of code, such as `<REMOTE>`, is written `\<REMOTE>`, so
  that a reader sees it. Unescaped it would be a tag, and vanish. A tag is a
  placeholder where its name is in capitals or is no element of HTML.
- An HTML comment is left out.
- Any other HTML fails the export. A page of plain Markdown would lose it.

Before the bundle is written, every page goes through the compiler the site
uses, MDX's in its mode for `.md` files, and one that does not compile fails the
export.

### The changelog of a release

In the bundle of a release's tag, `CHANGELOG.md` opens with that release's
section. The others follow in their order, without an `Unreleased` section that
is empty. A tag whose release has no section fails the export.

## `cli.json`

| Key                 | Holds                                                               |
| ------------------- | ------------------------------------------------------------------- |
| `kind`              | `commands`, `help` or `none`                                        |
| `source`            | what it was made from: `docs/cli.json`, `tests/snapshots` or `null` |
| `commit`, `updated` | as in a page's front matter; `null` for `none`                      |
| `commands`          | the commands                                                        |

- `commands`: the entries of `docs/cli.json` at the ref, format 1, unchanged and
  in their order. `docs/configuration.md` in `quantforge` describes them, under
  "The command line as data".
- `help`: the ref has no `docs/cli.json`, but the texts its tests hold `--help`
  to. An entry has the command's `path`, such as `quantforge data sync`, and its
  `help`, the text as it is printed. The order is that of the paths.
- `none`: the ref has neither, and `commands` is empty. The navigation has no
  CLI reference then.

## How it is exported

`snapshot` reads the commit from the Git objects of the clone that `--repo`
names. It does not read the working tree, so a changed file there changes
nothing in the bundle. It runs nothing from the repository and fetches nothing.

It needs Git 2.45 or newer, for the option that keeps a partial clone from
fetching what it lacks. An older Git refuses the option, and nothing is
exported.

It needs the whole history, since a page names the commit that last changed it.
A shallow clone is refused: it would name the wrong one.

`--out` names a directory that is new, empty or a bundle, which is replaced.
Without it the tag of a release goes to its version's place under `bundles/`,
and any other ref is refused. An export that fails writes nothing, and lists
everything that has to be fixed.

One that succeeds prints a report:

| Line                       | Says                                                                           |
| -------------------------- | ------------------------------------------------------------------------------ |
| `pages`                    | the files under `pages/`                                                       |
| `words`                    | the words in them, code included and front matter not                          |
| `links rewritten to pages` | the links whose address the export changed to a page's route or to an anchor   |
| `links pinned to GitHub`   | the links, and images, whose address it changed to one on GitHub at the commit |
| `excluded`                 | what `nav.json` lists under `excluded`, each with its reason                   |

An address that several links share by a reference counts once.

## Changing the format

A change that a reader has to know of raises `format`: a key or file removed,
renamed or given another meaning. A new key does not, so a reader passes over a
key it does not know. A change to the bytes of any bundle raises `exporter`, and
a test holds that number to them.
