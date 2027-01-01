---
title: "Determinism contract"
description: ""
source: "README.md"
commit: "fa02c5b090cae02380ce1a8ebec4da5e1fc0cd7b"
updated: "2026-03-27T23:39:36Z"
---

# Determinism contract

- timestamps are stored as UTC epoch milliseconds
- prices and volumes use decimal arithmetic, not floating-point math
- strategies evaluate only closed bars
- backtests execute intent on the **next bar open**
- live trading polls closed bars and records run state into SQLite
