---
title: "Tables"
description: "A table that fits is as wide as the text. One that does not scrolls inside its frame."
source: "docs/tables.md"
commit: "bff69d8c84448926b0573af46a0dcd1837b52d9e"
updated: "2026-01-01T00:00:00Z"
---

# Tables

A table that fits is as wide as the text. One that does not scrolls inside its frame.

## Narrow

| Mode      | Sends orders |
| --------- | ------------ |
| `dry-run` | no           |
| `live`    | yes          |

## Aligned

| Left | Center | Right |
| :--- | :----: | ----: |
| a    |   b    |     1 |
| aa   |   bb   |    10 |
| aaa  |  bbb   |   100 |

## Wide

What a candle's interval comes to. A year has 365 days here, and a request returns 1,000 candles.

| Interval | Seconds | Milliseconds | Candles an hour | Candles a day | Candles a week | Candles a year | Requests for a day | Requests for a year |
| -------- | ------: | -----------: | --------------: | ------------: | -------------: | -------------: | -----------------: | ------------------: |
| `1m`     |      60 |       60,000 |              60 |         1,440 |         10,080 |        525,600 |                  2 |                 526 |
| `5m`     |     300 |      300,000 |              12 |           288 |          2,016 |        105,120 |                  1 |                 106 |
| `15m`    |     900 |      900,000 |               4 |            96 |            672 |         35,040 |                  1 |                  36 |
| `30m`    |   1,800 |    1,800,000 |               2 |            48 |            336 |         17,520 |                  1 |                  18 |
| `1h`     |   3,600 |    3,600,000 |               1 |            24 |            168 |          8,760 |                  1 |                   9 |
| `4h`     |  14,400 |   14,400,000 |               – |             6 |             42 |          2,190 |                  1 |                   3 |
| `12h`    |  43,200 |   43,200,000 |               – |             2 |             14 |            730 |                  1 |                   1 |
| `1d`     |  86,400 |   86,400,000 |               – |             1 |              7 |            365 |                  1 |                   1 |
