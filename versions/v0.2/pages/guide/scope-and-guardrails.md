---
title: "Scope and guardrails"
description: ""
source: "README.md"
commit: "fa02c5b090cae02380ce1a8ebec4da5e1fc0cd7b"
updated: "2026-03-27T23:39:36Z"
---

# Scope and guardrails

- exchange in 0.2.0: **Binance Spot**
- storage in 0.2.0: **SQLite**
- strategy execution model: closed-bar, event-driven
- built-in strategy in 0.2.0: SMA crossover example
- default execution mode: **dry-run**
- live order placement requires explicit `--mode live` and Binance credentials from
  environment variables
