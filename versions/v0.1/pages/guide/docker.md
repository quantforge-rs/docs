---
title: "Docker"
description: "Build the CLI image:"
source: "README.md"
commit: "98fd96d66b2adc54a3e0514fab2c173e35619757"
updated: "2026-03-18T21:43:50Z"
---

# Docker

Build the CLI image:

```bash
docker build -t quantforge:0.1.0 .
```

Run the CLI inside Docker:

```bash
docker run --rm -v "$PWD/data:/data" quantforge:0.1.0 \
  --db /data/market.sqlite \
  validate --symbol BTCUSDT --interval 1m
```
