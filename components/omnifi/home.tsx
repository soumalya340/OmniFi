"use client";

import Link from "next/link";
import { WalletMenu } from "./wallet-menu";

export function HomeView() {
  return (
    <section className="view on" id="v-home">

      <div className="o-top">
        <div className="o-waves" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
        <nav className="o-topbar" aria-label="OmniFi">
          <Link className="o-toplogo" href="/" aria-label="OmniFi home"><svg className="o-mark" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="12.5" fill="none" stroke="currentColor" strokeWidth="1.6"/><circle cx="16" cy="16" r="5" fill="none" stroke="currentColor" strokeWidth="1.6" opacity=".55"/><circle cx="24.84" cy="7.16" r="3.2" fill="currentColor"/></svg><span>OmniFi</span></Link>
          <WalletMenu variant="home" />
        </nav>
        <Link className="o-pill" href="/perp-planner">
          <span className="o-pill-dot" aria-hidden="true"></span>
          <span><b>Perp Planner now maps your liquidation.</b> <span className="o-pill-rest">See entry, liq and scenario on one rail.</span></span>
          <span className="o-pill-go">Try it <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="m12 5 7 7-7 7"/></svg></span>
        </Link>
        <div className="o-hero">
          <h1><span>Plan.</span> <span>Execute.</span><br />Onchain clarity.</h1>
          <p className="o-lede">Plan leveraged trades, practise them with paper money, and find the deepest liquidity, with every number laid out clearly. Built to work across chains.</p>
          <div className="o-cta">
            <Link className="o-launch" href="/perp-planner">Start now</Link>
            <Link className="o-ghost" href="/arena">Try the Arena</Link>
          </div>
        </div>
      </div>

      <div className="o-feats" id="o-features">
        <div className="o-feats-head"><span>Inside OmniFi</span><span>4 tools</span></div>
        <div className="o-feat-list">
          <Link className="o-feat" href="/perp-planner">
            <span className="o-feat-n">01 · Plan</span>
            <h3>Perp Planner</h3>
            <p>Margin, leverage and entry in; P&amp;L at any price, liquidation and the leverage that hits your target out.</p>
            <span className="o-open">Open →</span>
          </Link>
          <Link className="o-feat" href="/arena">
            <span className="o-feat-n">02 · Practise</span>
            <h3>Arena</h3>
            <p>Call an asset up or down for 5 or 15 minutes with a $10,000 paper balance, a stop loss and a take profit.</p>
            <span className="o-open">Open →</span>
          </Link>
          <Link className="o-feat" href="/lp-toolkit">
            <span className="o-feat-n">03 · Find</span>
            <h3>LP Toolkit</h3>
            <p>Pick a token pair and see which DEXes hold the deepest pools, ranked by liquidity and 24h volume.</p>
            <span className="o-open">Open →</span>
          </Link>
          <Link className="o-feat" href="/watchlist">
            <span className="o-feat-n">04 · Follow</span>
            <h3>Watchlist</h3>
            <p>Keep up to four pools side by side with TVL, volume, fees and a seven day volume chart.</p>
            <span className="o-open">Open →</span>
          </Link>
        </div>

        <div className="o-soon">
          <div className="o-feats-head"><span>Next up</span></div>
          <div className="o-soon-grid">
            <div className="o-soon-card"><h4>Advanced controls <span>Soon</span></h4><p>Fees, funding and maintenance margin per venue, folded into the planner&apos;s P&amp;L.</p></div>
            <div className="o-soon-card"><h4>Live perp marks <span>Soon</span></h4><p>Plan against the venue&apos;s mark price instead of the spot last trade.</p></div>
            <div className="o-soon-card"><h4>Strategy rules <span>Soon</span></h4><p>No-code entry and exit rules that run as paper sessions in the Arena.</p></div>
          </div>
        </div>
      </div>
        </section>
  );
}
