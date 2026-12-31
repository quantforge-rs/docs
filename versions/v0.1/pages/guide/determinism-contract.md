---
title: "Determinism contract"
description: "Backtests in QuantForge follow these rules:"
source: "README.md"
commit: "98fd96d66b2adc54a3e0514fab2c173e35619757"
updated: "2026-03-18T21:43:50Z"
---

# Determinism contract

Backtests in QuantForge follow these rules:

- timestamps are stored as UTC epoch milliseconds
- prices and volumes use decimal arithmetic, not floating-point math
- strategies observe a bar at close and submit intent
- the engine executes that intent at the **next bar open**
- data validation is explicit, not best-effort
