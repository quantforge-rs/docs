---
title: "Code blocks"
description: "Every block names its language, has a button that copies it, and scrolls sideways where a line is too long."
source: "docs/code-blocks.md"
commit: "bff69d8c84448926b0573af46a0dcd1837b52d9e"
updated: "2026-01-01T00:00:00Z"
---

# Code blocks

Every block names its language, has a button that copies it, and scrolls sideways where a line is too long.

## Shell

```bash
# sync candles into SQLite
export QF_BINANCE_BASE_URL="https://testnet.binance.vision/"

cargo run -- \
  --db data/market.sqlite \
  data sync \
  --symbol BTCUSDT \
  --interval 1m
```

## Rust

A fence for rustdoc, such as `rust,no_run`, is Rust like any other.

```rust,no_run
/// The mean of the last `n` closes, or `None` before there are as many.
fn sma(closes: &[f64], n: usize) -> Option<f64> {
    let window = closes.len().checked_sub(n).map(|start| &closes[start..])?;
    (n > 0).then(|| window.iter().sum::<f64>() / n as f64)
}
```

## Python

```python
def crossed_up(fast: list[float], slow: list[float]) -> bool:
    """Whether the fast average has just risen above the slow one."""
    return fast[-2] <= slow[-2] and fast[-1] > slow[-1]
```

## Data

```toml
[strategy]
name = "sma-crossover" # a comment
fast = 20
slow = 50
```

```json
{ "symbol": "BTCUSDT", "interval": "1m", "dry_run": true, "limit": null }
```

```sql
SELECT open_time, close FROM candles WHERE symbol = 'BTCUSDT' ORDER BY open_time;
```

## A long line

```text
2026-01-01T00:00:00Z a line of output that is far longer than the column it stands in, so the block scrolls sideways and the page around it does not
```

## A fence without a language

```
nothing says what this is
```
