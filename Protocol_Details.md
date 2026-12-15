# Protocol pool APIs

Checked on 15 December 2026. Field names are relative to one pool record. Uniswap uses Connect over HTTP with a JSON POST. The other links accept GET.

| Protocol | Public REST API | Pool TVL | Trading fee rate | Actual reported fees (24h) |
|---|---|---|---|---|
| Uniswap V3 · Ethereum | [Public POST · GetPool](https://liquidity.backend-prod.api.uniswap.org/uniswap.liquidity.v2.LiquidityService/GetPool) | ✅ `tvlUsd` | ✅ `feeTier` (pips) | ✅ `feesUsd1d` |
| Orca Whirlpools · Solana | [✅ Pool](https://api.orca.so/v2/solana/pools/Czfq3xZZDmsdGdUyrNLtRhGc47cXcZtLG4crryfu44zE) | ✅ `tvlUsdc` | ✅ `feeRate` | ✅ `stats["24h"].fees` |
| Raydium CLMM · Solana | [✅ Pool](https://api-v3.raydium.io/pools/info/ids?ids=3ucNos4NbumPLZNWztqGHNFFgkHeRMBQAVemeeomsUxv) | ✅ `tvl` | ✅ `feeRate` | ✅ `day.volumeFee` |
| Meteora DLMM · Solana | [✅ Pool](https://dlmm.datapi.meteora.ag/pools/EWhJZaM3t89x8d8wUJ5WrP1TMW8CBFJuySF837EBD5Wo) | ✅ `tvl` | ✅ `pool_config.base_fee_pct` + `dynamic_fee_pct` | ✅ `fees["24h"]` |
| Meteora DAMM v2 · Solana | [✅ Pools](https://damm-v2.datapi.meteora.ag/pools?limit=1) | ✅ `tvl` | ✅ `pool_config.base_fee_pct` (base only) | ✅ `fees["24h"]` |
| Bluefin · Sui | [✅ Pools](https://swap.api.sui-prod.bluefin.io/api/v1/pools/info) | ✅ `tvl` | ✅ `feeRate` | ✅ `day.fee` |
| Cetus · Sui | [✅ Pools](https://api-sui.cetus.zone/v2/sui/stats_pools?limit=1) | ✅ `pure_tvl_in_usd` | ✅ `fee` | ✅ `fee_24_h` |
| Turbos · Sui | [✅ Pools](https://api.turbos.finance/pools?limit=1) | ✅ `liquidity_usd` | ✅ `fee` | ✅ `fee_24h_usd` |

Uniswap V3 example for USDC/WETH on Ethereum

```sh
curl -isS --max-time 15 'https://liquidity.backend-prod.api.uniswap.org/uniswap.liquidity.v2.LiquidityService/GetPool' \
  -H 'Content-Type: application/json' -H 'Connect-Protocol-Version: 1' \
  --data '{"pool":{"chainId":1,"protocol":"PROTOCOL_V3","addressOrId":"0x88e6a0c2ddd26feeb64f039a2c41296fcb3f5640"}}'
```
