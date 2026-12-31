# QuantForge docs

The source of [docs.quantforge.rs](https://docs.quantforge.rs), the versioned
documentation site of [QuantForge](https://github.com/quantforge-rs/quantforge), a
deterministic, CLI-first trading systems framework in Rust.

| Address                                                            | Opens                                                         |
| ------------------------------------------------------------------ | ------------------------------------------------------------- |
| [`/`](https://docs.quantforge.rs/)                                 | the latest release, with what each version is                 |
| [`/v0.2`](https://docs.quantforge.rs/v0.2)                         | one release, by its minor version                             |
| [`/next`](https://docs.quantforge.rs/next)                         | what is on `main` and not released                            |
| [`/latest/changelog`](https://docs.quantforge.rs/latest/changelog) | that page in the latest release, for a link without a version |

`/latest` is a redirect to the release's own address, and moves to a new release with
the site. It leads to a 404 page where the latest release does not have the page.

## How it works

The documentation is written in `quantforge`, beside the code it describes. This
repository turns it into a site with one version per minor release, and `/next`
for what is on `main` and not released. The pages are generated, so a mistake in
one is fixed in `quantforge`, and not here.

Between the two stands the docs bundle: the documentation at one ref of
`quantforge`, as files that are the same for everyone who exports it.
[BUNDLE.md](BUNDLE.md) describes them and has the address where the bundle of
`main` is published. `pnpm snapshot` makes one:

```bash
git clone https://github.com/quantforge-rs/quantforge ../quantforge
pnpm snapshot --ref v0.2.0 --out /tmp/v0.2
```

The bundle of each release is in `bundles/`, one for a minor version. The workflow
`snapshot` opens the pull request that adds or replaces one, from the release's
tag. The workflow `detect` looks for a new release twice an hour and starts it, so
**a release has its pull request at most one hour later**, unless GitHub holds up
its schedule. Drafts and pre-releases are passed over. The faster path, for any
release, is to start `snapshot` by hand:

```bash
gh workflow run snapshot.yml --repo quantforge-rs/docs --field tag=v0.2.0
```

Where `detect` or what it started fails, an issue in this repository says so.

**A published address keeps working.** Where a release has no page any more that its
version had, or the version before a new one, the check `gate` fails until the pull
request says what became of it:

- **It has another name:** `redirects.json` gets its old route and its new one, both in
  the version that the pull request adds or replaces, such as
  `"/v0.3/guide/credentials": "/v0.3/credentials"`.
- **It is gone for good:** a line of the pull request's description names it, as the
  check writes it, and says why. Run the check again after that. The list that
  `snapshot` writes there does not count.

`pnpm check:bundles` looks at the versions themselves: every link within the site leads
to a page and a heading of its version, and the navigation leads to every page. The
workflow `links` asks the addresses outside the site each Monday, and opens an issue for
those that are dead. [ADR 0008](docs/adr/0008-checks.md) has the reasons.

[docs/adr/](docs/adr/) records the decisions behind this.

## With a coding agent

The site answers tools as well as readers. An agent gets the documentation of the
latest release, unless it asks for another version.

**The MCP server** at `https://docs.quantforge.rs/api/mcp` searches the pages and
reads them. It needs no key and changes nothing. One IP address can send at least 120
messages a minute, and may be told to wait beyond that. To add it to Claude Code, or to
Codex:

```bash
claude mcp add --transport http quantforge-docs https://docs.quantforge.rs/api/mcp
codex mcp add quantforge-docs --url https://docs.quantforge.rs/api/mcp
```

Claude Code and GitHub Copilot also read it from a project's `.mcp.json`. Any other
agent that takes an MCP server over streamable HTTP needs the address alone.

```json
{
  "mcpServers": {
    "quantforge-docs": {
      "type": "http",
      "url": "https://docs.quantforge.rs/api/mcp"
    }
  }
}
```

| Tool         | Gives                                                               |
| ------------ | ------------------------------------------------------------------- |
| `search`     | the pages that have every word of a query, and the parts that match |
| `get_page`   | a page as Markdown, or the part of it under one heading             |
| `list_pages` | the pages of a version, in their sections                           |

Each takes a `version`, such as `v0.1`, or `next` for what is not released.

**Without MCP**, the same is there as plain text:

- [`/llms.txt`](https://docs.quantforge.rs/llms.txt) lists the pages, and
  [`/llms-full.txt`](https://docs.quantforge.rs/llms-full.txt) has all of them in
  one file. Another version has its own, such as `/next/llms.txt`.
- A page's address with `.md` is its Markdown, such as `/v0.2/changelog.md`. So is
  the address itself, for a request with `Accept: text/markdown`.

[ADR 0007](docs/adr/0007-tools.md) has the reasons.

## Working on it

You need Node.js 24. Its `corepack` runs the pnpm version that `package.json`
names.

```bash
corepack enable
pnpm install
pnpm dev     # http://localhost:3000
pnpm gate    # formatting, lint, types, tests, build, bundles, and tests of what was built
```

The site is built from `content/`, which `pnpm content` writes and both `pnpm dev`
and `pnpm build` run first. It has a folder for each version:

- **The releases** are the bundles in `bundles/`, as the exporter wrote them.
- **`next`** is exported from `quantforge`'s `main` each time, so this step needs
  the network. [ADR 0004](docs/adr/0004-site-content.md) has the reasons. `detect`
  has the site built again when the documentation there changed
  ([ADR 0006](docs/adr/0006-detection.md)).

The gate adds a version `v0.0`, whose pages hold one of everything that a page can
hold. `WITH_FIXTURE=1 pnpm dev` shows it. It is the bundle in `fixtures/bundle`,
exported from `fixtures/quantforge`: change the files there, run `pnpm fixture`, and
commit both.

`pnpm gate` is what CI runs, and a pull request has to pass it.
Vercel builds a preview of each one, and production from `main`. Production alone counts
visits, without cookies and without anything that a reader typed
([ADR 0009](docs/adr/0009-analytics.md)).
[AGENTS.md](AGENTS.md) has the rules for commits, workflows and decisions, for
coding agents and people alike.

## Rolling back

A merge to `main` is in production a few minutes later. Where it broke the site, put the
deployment before it back first, and look for the reason after. It takes seconds, since
nothing is built. It needs access to the project `docs` of the Vercel team
`quantforge-rs`.

1. On the project's overview, select **Instant Rollback** on the tile of the production
   deployment, then the deployment to go back to, and **Confirm Rollback**. Or in a
   terminal:

   ```bash
   vercel ls docs --environment production --scope quantforge-rs
   vercel rollback https://docs-<id>-quantforge-rs.vercel.app --scope quantforge-rs
   ```

2. Check that the domain is at that deployment, whose `url` this shows, and that the
   page which broke is well again:

   ```bash
   vercel inspect https://docs.quantforge.rs --scope quantforge-rs
   ```

3. Revert the change on `main` by a pull request.
4. **Take the rollback back.** Until then Vercel gives the domain to no new deployment,
   so no merge goes live, and `/next` stays as old as the deployment that was put back.
   Once the build of the revert is ready, promote it, with **Manage** on the same tile
   or in a terminal:

   ```bash
   vercel promote https://docs-<id>-quantforge-rs.vercel.app --scope quantforge-rs
   ```

A rollback changes what is served and nothing else: `main`, `bundles/` and the
published bundle of `main` stay as they are, and so do the project's environment
variables. [Vercel's page](https://vercel.com/docs/instant-rollback) has the rest.

## License

[MIT](LICENSE). The fonts in `brand/` are under the
[SIL Open Font License](brand/OFL.txt).
