"use client";

import Link from "next/link";

export function HomeView() {
  return (
    <section className="view on" id="v-home">
      <div className="o-hero">
        <p className="o-eyebrow">Three Solana trading tools, one place</p>
        <h1>
          Plan and Execute
          <br />
          <em>onchain with clarity.</em>
        </h1>
        <p className="o-lede">
          Plan leveraged trades, practise them risk-free, and find the deepest liquidity pools — all in one place.
          Estimates only, no real orders.
        </p>
        <div className="o-cta">
          <Link className="o-launch" href="/perp-planner">
            Launch app{" "}
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M5 12h14" />
              <path d="m12 5 7 7-7 7" />
            </svg>
          </Link>
        </div>
      </div>

      <div className="o-feats" id="o-features">
        <div className="o-feats-head">
          <span>Current features</span>
          <span>3 products</span>
        </div>
        <div className="o-feat-list">
          <article className="o-feat is-here">
            <span className="o-feat-n">01</span>
            <h3>Trade Planner</h3>
            <p>
              Plan a leveraged perp. Enter margin, leverage, entry and closing price to see estimated P&amp;L and
              liquidation. No real orders.
            </p>
          </article>
          <article className="o-feat is-here">
            <span className="o-feat-n">02</span>
            <h3>Arena</h3>
            <p>Practise a price call with virtual money. Pick an asset, call it up or down, and review the result in your history.</p>
          </article>
          <article className="o-feat is-here">
            <span className="o-feat-n">03</span>
            <h3>Toolkit</h3>
            <p>Find the deepest liquidity pools across DEXes and keep them on a watchlist for comparison.</p>
          </article>
        </div>
        <p className="o-split">Estimates only — no real orders placed.</p>

        <div className="o-soon">
          <div className="o-feats-head">
            <span>Coming soon</span>
          </div>
          <div className="o-soon-grid">
            <div className="o-soon-card">
              <h4>
                Vault Multisig <span>Soon</span>
              </h4>
              <p>
                Your shared treasury. A Squads vault where members propose and approve, and the PDA itself signs. Funds
                never leave it.
              </p>
            </div>
            <div className="o-soon-card">
              <h4>
                Privacy Rails <span>Soon</span>
              </h4>
              <p>
                Personal, single-signer. Connect any Solana wallet, shield it through Privacy Cash, and land as ETH on
                Robinhood from a fresh temporary Base burner.
              </p>
            </div>
            <div className="o-soon-card">
              <h4>
                Hooks <span>Soon</span>
              </h4>
              <p>Custom hooks for automated actions and conditional logic on the vault.</p>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
