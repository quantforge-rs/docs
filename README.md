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
tag. The workflow `detect` looks for a new release and starts it. Drafts and
pre-releases are passed over. Its schedule says twice an hour, and GitHub leaves most
of those runs out: on its first two days they came five to nine hours apart. So
**on a release day, start `snapshot` by hand**, as the [runbook](#runbook) says.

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

## Runbook

A release was rehearsed on 1 January 2027 on GitHub, on a branch without `v0.2`
([the pull request](https://github.com/quantforge-rs/docs/pull/14)). The times are from
there, and those of production from the merges before. Every version was rebuilt, one was
withdrawn and the exporter was changed in copies of this repository. A patch release is
held by the tests alone. The examples are for `v0.3.0`.

### A release

| Step                                                     | Who              | Took        |
| -------------------------------------------------------- | ---------------- | ----------- |
| `detect` finds the release and starts `snapshot`         | the schedule     | 12 s        |
| `snapshot` exports the tag and opens the pull request    | `detect`, or you | 36 s        |
| The preview is built                                     | Vercel           | 55 s        |
| Say what became of each page that is gone                | **you**          |             |
| Select **Approve workflows to run**, which starts `gate` | **you**, then CI | about 2 min |
| Read the preview, approve and merge                      | **you**          |             |
| Production is built                                      | Vercel           | about 1 min |

1. Publish the release in `quantforge`, and start its snapshot:

   ```bash
   gh workflow run snapshot.yml --repo quantforge-rs/docs --field tag=v0.3.0
   gh pr list --repo quantforge-rs/docs --head snapshot/v0.3
   ```

2. The description lists the pages that are gone. Say what became of each, as
   [above](#how-it-works), before the checks run, or `gate` fails and has to run again.
3. Select **Approve workflows to run**. GitHub holds the checks back until then, since a
   workflow opened the pull request.
4. Open the preview, whose address is in the description. No required check waits for
   it.
5. Approve the pull request. CodeRabbit does not review one that a bot opened, so its
   check is skipped and the approval has to be yours. A commit after it takes it back.
6. Merge, and look at production a few minutes later:

   ```bash
   # location: /v0.3, or the first page of v0.3 where it has none at that address
   curl -sI https://docs.quantforge.rs/ | grep -i '^location:'
   # ## [0.3.0] - ...
   curl -sL https://docs.quantforge.rs/v0.3/changelog.md | grep -m 1 '^## '
   ```

### A patch release

The same steps, with its own tag. `v0.3.1` replaces the pages of `v0.3`, by the same
branch `snapshot/v0.3`, and `gate` compares it with the version that it replaces. Where
the pull request of `v0.3.0` is still open, the run brings that one up to date.

`detect` sees only the release that GitHub marks as the latest. A patch of an older minor
version is always started by hand.

### Recreating a version

Any version can be made again from its tag in under a second, with a clone of `quantforge`
at `../quantforge` that has the tag. The first command compares every version with its tag
and writes nothing. The others make one from nothing, and `git status` names no file where
it came out as it was:

```bash
pnpm snapshot --verify
rm -r bundles/v0.2
pnpm snapshot --ref v0.2.0
git status --short bundles
```

Where a file differs, run the workflow `snapshot` for the tag. It proposes the
difference.

### Withdrawing a version

1. Where it cannot wait, [roll back](#rolling-back) to the deployment before the version.
2. Open a pull request that deletes `bundles/v0.3`, and the lines of `redirects.json`
   that are in `v0.3`.
3. `gate` fails and lists every page of the version. Name each one in the description, as
   the log writes it, and say why the version goes. A redirect cannot stand in for that:
   it stays within a version.
4. After the merge `/` and `/latest` lead to the release before, and the addresses of the
   version answer 404. After a rollback, promote that deployment.

`detect` does not propose the version again where a pull request of `snapshot/v0.3` had its
tag, merged or closed. `v0.1` and `v0.2` never had one. So where `v0.2` is withdrawn while
`v0.2.0` is the latest release, `detect` proposes it once more: close that pull request.
To bring a version back, run `snapshot` for its tag.

### An exporter change that alters old versions

1. Merge the change, with `EXPORTER` raised. The versions stay as they are and the gate
   passes, but `verify` fails for each of them from now on.
2. Run `snapshot` for the tag of every version, which opens a pull request for each:

   ```bash
   for manifest in bundles/v*/manifest.json; do
     gh workflow run snapshot.yml --repo quantforge-rs/docs \
       --field tag="$(jq -r .ref "$manifest")"
   done
   ```

3. Merge them in any order, each as a release. Their descriptions list the pages that
   read differently.
4. See that every version is what its tag exports:

   ```bash
   gh workflow run verify.yml --repo quantforge-rs/docs
   ```

### A build that fails on release day

Production stays at the deployment before for as long as nothing new is built.

| What fails                                 | What to do                                                                                                                                                                                                                                        |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `snapshot`, in the job `export`            | The log names the file and the line of each mistake in the documentation of the tag, or says that the changelog has no section for the release. A tag is not moved, so mend it in a patch release, or in the exporter where the mistake is there. |
| `snapshot`, in the job `propose`           | Start it again. It goes on from the branch that it left. In the rehearsal GitHub refused the first pull request, and the second run opened it.                                                                                                    |
| `gate`, where it asks about pages          | Answer for the pages it lists, then select **Re-run failed jobs**.                                                                                                                                                                                |
| `gate`, in `pnpm gate`                     | Where the site is at fault, mend it on `main` by a pull request of its own, then select **Update branch** on this one. A run that is repeated does not see the new `main`.                                                                        |
| The preview, or production after the merge | Read the log of the build on Vercel. Each build exports `/next` from `quantforge`'s `main`, so a mistake there stops a release too: mend it there, and build production again as below.                                                           |

```bash
# exports `main`, and has Vercel build production again only where that succeeds
gh workflow run bundles.yml --repo quantforge-rs/docs --field deploy=true
```

Where the site was built and is wrong, roll back.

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
