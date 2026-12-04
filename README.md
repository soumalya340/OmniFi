# OmniFi Perp Calculator

A Vite + React calculator for linear USD-margined perpetual futures. It estimates position size, net P&L, isolated liquidation price, break-even, risk/reward, fees, funding, and outcomes at different leverage levels.

## Run locally

```bash
npm install
npm run dev
```

Open the URL printed by Vite. Both `/` and `/Perp%20Calculator.html` serve the calculator.

## Verify and build

```bash
npm test
npm run build
npm run preview
```

The production output is in `dist/`. Trade inputs are saved locally and can be shared with **Copy trade link**.

## Calculation scope

This calculator models a linear, isolated-margin position. Fees and projected funding are included in net P&L. Funding assumes a constant rate and entry notional for the chosen number of intervals. Liquidation uses maintenance margin on mark notional and a closing fee reserve. Exchange-specific risk tiers, partial liquidation, other margin modes, and actual fill prices can change the result. Enter the rates and prices shown by your exchange before relying on an estimate.
