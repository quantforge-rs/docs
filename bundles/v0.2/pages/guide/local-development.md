---
title: "Local development"
description: "Run the full quality gate before opening a PR:"
source: "README.md"
commit: "fa02c5b090cae02380ce1a8ebec4da5e1fc0cd7b"
updated: "2026-03-27T23:39:36Z"
---

# Local development

Run the full quality gate before opening a PR:

```bash
cargo generate-lockfile
cargo fmt --all -- --check
cargo clippy --all-targets --all-features -- -D warnings
cargo test --all-features
./scripts/release-check.sh
```
