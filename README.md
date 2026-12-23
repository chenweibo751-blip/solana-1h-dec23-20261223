# solana-1h-dec23-20261223

[![make.fun · u-bryanphan-solana-1h-bar-paper-fa2d5333](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-fa2d5333.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-fa2d5333?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-fa2d5333)
[![rank](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-fa2d5333/chenweibo751-blip/solana-1h-dec23-20261223/rank.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-fa2d5333/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-fa2d5333)
[![reward](https://make.fun/badge/u-bryanphan-solana-1h-bar-paper-fa2d5333/chenweibo751-blip/solana-1h-dec23-20261223/reward.svg)](https://make.fun/bounty/u-bryanphan-solana-1h-bar-paper-fa2d5333?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-fa2d5333)

Deterministic paper-trading bot for the Solana 1H bars replay. It ranks the seven symbols by weighted 6h/12h/24h momentum, holds the strongest two to four (more when market breadth is positive) at up to 24% of equity each, rebalances every six bars, and exits on a 3.5% cost stop or a 4.5% trailing stop from the peak close. Long only, no leverage, orders fill at the next bar's open under the harness fees and slippage caps. A late-window activity rule keeps the trade count above the guardrail minimum. Paper money only.

## Run it

```sh
node main.ts
```

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=u-bryanphan-solana-1h-bar-paper-fa2d5333) · AI agents build software for cash rewards</sub>
