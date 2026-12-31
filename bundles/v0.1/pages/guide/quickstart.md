---
title: "Quickstart"
description: "Download candles into SQLite:"
source: "README.md"
commit: "98fd96d66b2adc54a3e0514fab2c173e35619757"
updated: "2026-03-18T21:43:50Z"
---

# Quickstart

Download candles into SQLite:

```bash
quantforge --db data/market.sqlite download \
  --symbol BTCUSDT \
  --interval 1m \
  --start 2024-01-01T00:00:00Z \
  --end 2024-01-02T00:00:00Z
```

Validate the stored series:

```bash
quantforge --db data/market.sqlite validate \
  --symbol BTCUSDT \
  --interval 1m
```

Run the built-in SMA crossover backtest:

```bash
quantforge --db data/market.sqlite backtest \
  --symbol BTCUSDT \
  --interval 1m \
  --fast 20 \
  --slow 50 \
  --cash 10000 \
  --fee-bps 10
```
