# ADR 0003: The pull request of a snapshot

- Status: Accepted
- Date: 2026-12-31

## Context

[ADR 0001](0001-docs-platform.md) has every release become a version through a
pull request that the maintainer merges by hand. A workflow makes that pull
request, so it needs a token that can write here, a commit that is signed, since
`main` takes no other, and a place for the files.

What GitHub does with a workflow's own token shapes the rest. It may open a pull
request only where a setting of the repository and its organization allows it.
The workflows of that pull request wait until somebody with write access
approves their run.

## Decision

1. **Place.** A version is the bundle in `bundles/<version>/`, such as
   `bundles/v0.2/`. A patch release replaces the bundle of its minor version,
   and the manifest names the exact tag.
2. **Token.** The workflow `snapshot` uses its own, `GITHUB_TOKEN`, which reaches
   this repository alone and ends with the run. One job exports with a token
   that reads. A second one writes, and installs no package.
3. **Commit.** GitHub makes it, through `createCommitOnBranch` of its API, and
   signs it. No key is kept here.
4. **Branch.** `snapshot/<version>`. A later run for that version adds a commit to
   the branch and brings its open pull request up to date. No branch is
   forced.

## Options considered

| Whose token             | Why not                                                                                                       |
| ----------------------- | ------------------------------------------------------------------------------------------------------------- |
| **The workflow's own**  | Chosen. Nothing to keep, renew or lose, and it cannot reach another repository.                               |
| A GitHub App's          | Its pull requests run their checks at once, but its private key is a secret to keep, for one click saved.     |
| A personal access token | It acts as the maintainer, who then cannot approve the pull request, and it ends on a day somebody must know. |

## Consequences

- **Allow GitHub Actions to create and approve pull requests** has to be on, for
  the organization and for this repository. The setting has no half: it lets a
  workflow with `pull-requests: write` approve one too. Only `snapshot` has that
  permission, and it approves nothing.
- The maintainer approves the run of the checks on each of these pull requests.
  The author is `github-actions`, so the maintainer can approve the pull request
  too.
- A commit that somebody adds to the branch stays, unless it is in the version's
  directory, which the next run makes equal to the export.
