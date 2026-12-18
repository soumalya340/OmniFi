"use client";

import Link from "next/link";
import { tradeAt } from "@/lib/omnifi/calc";
import { amt, fmt } from "@/lib/omnifi/format";

const EXAMPLE = { margin: 500, leverage: 5, entry: 142.3, close: 151.8 };

const TOOLS = [
  {
    href: "/perp-planner",
    name: "Trade Planner",
    body: "Enter margin, leverage, entry and closing price to see estimated P&L and the liquidation price.",
  },
  {
    href: "/arena",
    name: "Arena",
    body: "Call an asset up or down with virtual money, then review the result in your history.",
  },
  {
    href: "/lp-toolkit",
    name: "Toolkit",
    body: "Find the deepest liquidity pools across DEXes and keep them on a watchlist to compare.",
  },
];

const NEXT = [
  {
    name: "Vault Multisig",
    body: "A shared Squads vault. Members propose and approve, and the vault itself signs, so funds never leave it.",
  },
  {
    name: "Privacy Rails",
    body: "Shield any Solana wallet through Privacy Cash and receive ETH on Robinhood from a fresh, temporary Base address.",
  },
  {
    name: "Hooks",
    body: "Automated actions and conditional rules that run on the vault.",
  },
];

function Est() {
  return <span className="o-est">est.</span>;
}

function PlannerPreview() {
  const t = tradeAt(EXAMPLE.leverage, EXAMPLE.entry, EXAMPLE.entry, EXAMPLE.margin, "long");
  const out = t.atPrice(EXAMPLE.close)!;
  const lo = t.liquidation * 0.96;
  const hi = EXAMPLE.close * 1.03;
  const at = (p: number) => `${((p - lo) / (hi - lo)) * 100}%`;

  return (
    <figure className="o-plan" aria-label="Example Trade Planner estimate">
      <header className="o-plan-head">
        <span className="o-plan-pair">SOL-PERP</span>
        <span className="o-plan-side">Long {EXAMPLE.leverage}×</span>
      </header>

      <dl className="o-plan-rows">
        <div>
          <dt>Margin</dt>
          <dd>{amt(t.margin)}</dd>
        </div>
        <div>
          <dt>Position size</dt>
          <dd>{amt(t.notional)}</dd>
        </div>
        <div>
          <dt>Entry</dt>
          <dd>{amt(EXAMPLE.entry)}</dd>
        </div>
        <div>
          <dt>Closing price</dt>
          <dd>{amt(EXAMPLE.close)}</dd>
        </div>
      </dl>

      <div className="o-plan-result">
        <p className="o-plan-label">P&amp;L at closing price</p>
        <p className="o-plan-pnl">
          +{amt(out.gross)} <Est />
        </p>
        <p className="o-plan-roe">+{fmt(out.roe, 1)}% on margin</p>
      </div>

      <div className="o-plan-range">
        <div className="o-plan-track" aria-hidden="true">
          <span className="o-plan-room" style={{ left: at(t.liquidation), right: `calc(100% - ${at(EXAMPLE.entry)})` }} />
          <span className="o-plan-tick is-liq" style={{ left: at(t.liquidation) }} />
          <span className="o-plan-tick" style={{ left: at(EXAMPLE.entry) }} />
          <span className="o-plan-tick is-close" style={{ left: at(EXAMPLE.close) }} />
        </div>
        <div className="o-plan-scale">
          <span>
            Liquidation {amt(t.liquidation)} <Est />
          </span>
          <span>{fmt(t.distancePercent, 1)}% below entry</span>
        </div>
      </div>

      <figcaption className="o-plan-note">Example inputs. Nothing is sent to an exchange.</figcaption>
    </figure>
  );
}

export function HomeView() {
  return (
    <section className="view on" id="v-home">
      <div className="o-hero">
        <div className="o-hero-copy">
          <h1>Plan a Solana trade before you place it</h1>
          <p className="o-lede">
            See the P&amp;L and liquidation price of a leveraged perp, practise price calls with virtual money, and
            find the deepest liquidity pools across DEXes.
          </p>
          <div className="o-cta">
            <Link className="o-launch" href="/perp-planner">
              Open Trade Planner
            </Link>
            <a className="o-more" href="#o-features">
              See all tools
            </a>
          </div>
        </div>
        <PlannerPreview />
      </div>

      <div className="o-feats" id="o-features">
        <h2 className="o-sec">Tools</h2>
        <ul className="o-tools">
          {TOOLS.map((tool) => (
            <li key={tool.href}>
              <Link className="o-tool" href={tool.href}>
                <h3>{tool.name}</h3>
                <p>{tool.body}</p>
                <span className="o-tool-go">
                  Open
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M5 12h14" />
                    <path d="m12 5 7 7-7 7" />
                  </svg>
                </span>
              </Link>
            </li>
          ))}
        </ul>

        <div className="o-soon">
          <h2 className="o-sec">In progress</h2>
          <div className="o-soon-grid">
            {NEXT.map((item) => (
              <div className="o-soon-item" key={item.name}>
                <h4>{item.name}</h4>
                <p>{item.body}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}
