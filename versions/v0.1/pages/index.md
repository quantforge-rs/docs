---
title: "QuantForge"
description: "QuantForge is a CLI-first, deterministic trading research toolkit written in Rust."
source: "README.md"
commit: "98fd96d66b2adc54a3e0514fab2c173e35619757"
updated: "2026-03-18T21:43:50Z"
---

# QuantForge

QuantForge is a CLI-first, deterministic trading research toolkit written in Rust.
It focuses on market data ingestion, strict normalization, reproducible backtesting,
and a strategy SDK for building TradingView/PineScript-like workflows in pure Rust.

This initial release is intentionally small and opinionated:

- Binance Spot OHLCV download over public REST endpoints
- SQLite candle storage with idempotent upserts
- validation for gaps, duplicates, ordering, and OHLC sanity
- deterministic event-driven backtesting
- built-in SMA crossover example strategy

There is **no UI**. The CLI is the product.

## Why a single crate?

This repository is intentionally structured as a single Cargo package for the first
public release so versioning, publishing, installation, and contributor onboarding
stay simple.

Internal boundaries still exist as Rust modules:

- `model` - normalized market types and validation
- `exchange` - exchange client trait and Binance implementation
- `storage` - candle store trait and SQLite implementation
- `sdk` - strategy trait, context, indicators, example strategies
- `backtest` - deterministic bar-by-bar engine

## Roadmap

- incremental download and resume support
- additional exchanges such as Bybit
- more indicators and a richer strategy SDK
- alternative storage backends such as Parquet or Postgres
- research-oriented parameter sweeps and snapshot reports

## License

Licensed under MIT license.
