# QuantForge docs

The source of `docs.quantforge.rs`, the versioned documentation site of
[QuantForge](https://github.com/quantforge-rs/quantforge), a deterministic,
CLI-first trading systems framework in Rust.

**The site isn't open yet.** Until it is, read the documentation in the
[`quantforge` repository](https://github.com/quantforge-rs/quantforge#readme).

## How it will work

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

[docs/adr/](docs/adr/) records the decisions behind this.

## Working on it

You need Node.js 24. Its `corepack` runs the pnpm version that `package.json`
names.

```bash
corepack enable
pnpm install
pnpm dev     # http://localhost:3000
pnpm gate    # formatting, lint, types, tests, build, and tests of what was built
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
Vercel builds a preview of each one, and production from `main`.
[AGENTS.md](AGENTS.md) has the rules for commits, workflows and decisions, for
coding agents and people alike.

## License

[MIT](LICENSE). The fonts in `brand/` are under the
[SIL Open Font License](brand/OFL.txt).
