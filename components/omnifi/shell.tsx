"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Fragment, useEffect } from "react";
import { NAV } from "@/lib/omnifi/constants";
import { useOmni } from "@/lib/omnifi/store";
import { rememberAfterConnect, useSession } from "@/lib/omnifi/wallet";
import { WalletMenu } from "./wallet-menu";

function viewFromPath(path: string) {
  if (path.startsWith("/connect")) return "connect";
  if (path.startsWith("/perp-planner")) return "perp-planner";
  if (path.startsWith("/arena")) return "arena";
  if (path.startsWith("/lp-toolkit")) return "lp-toolkit";
  if (path.startsWith("/watchlist")) return "watchlist";
  return "home";
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { s, patch, persist, setHelp, toggleCollapsed } = useOmni();
  const { ready, session } = useSession();
  const view = viewFromPath(path);
  // The landing page and the connect screen share the full-bleed layout without the sidebar.
  const onHome = view === "home" || view === "connect";
  // Every tool needs a wallet (a demo wallet counts). Wait for the wallet plugin to finish
  // reconnecting before deciding, so a returning user is not sent to the connect screen.
  const gated = !onHome;
  const locked = gated && !session;

  useEffect(() => {
    document.documentElement.classList.toggle("on-home", onHome);
  }, [onHome]);

  useEffect(() => {
    if (!ready || !locked) return;
    rememberAfterConnect(path + window.location.search);
    router.replace("/connect");
  }, [ready, locked, path, router]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const typing = /INPUT|TEXTAREA|SELECT/.test(target.tagName);
      if (e.key === "Escape") {
        setHelp(false);
        if (typing) target.blur?.();
        return;
      }
      if (e.altKey || e.ctrlKey || e.metaKey || typing) return;
      const key = /^[a-z]$/i.test(e.key)
        ? e.shiftKey
          ? e.key.toUpperCase()
          : e.key.toLowerCase()
        : e.key;
      if (key === "?") {
        setHelp(!s.helpOpen);
        return;
      }
      const routes: Record<string, string> = {
        R: "/perp-planner",
        P: "/arena",
        L: "/lp-toolkit",
        W: "/watchlist",
      };
      if (routes[key]) {
        router.push(routes[key]);
        return;
      }
      if (view === "perp-planner") {
        if (key === "l") patch({ side: "long" });
        if (key === "s") patch({ side: "short" });
        if (key === "+" || key === "=") patch({ lev: Math.min(250, s.lev + 1) });
        if (key === "-") patch({ lev: Math.max(1, s.lev - 1) });
        if (key === "0") patch({ scen: s.mark });
        if (key === "c") document.getElementById("copy-link")?.click();
        if (key === "p") {
          const href = document.getElementById("to-paper")?.getAttribute("href");
          if (href) router.push(href);
        }
        if (key === "ArrowLeft" || key === "ArrowRight") {
          e.preventDefault();
          patch({ scen: Math.max(0.0001, s.scen * (key === "ArrowRight" ? 1.01 : 0.99)) });
        }
        if (/^[1-8]$/.test(key)) {
          document.getElementById("panel-" + key)?.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        persist();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [view, s, patch, persist, router, setHelp]);

  return (
    <div className={`t-app${onHome ? " on-home" : ""}`}>
      <header className="t-panel t-hdr">
        <button
          type="button"
          className="o-collapse"
          aria-label={s.collapsed ? "Expand sidebar" : "Collapse sidebar"}
          aria-expanded={!s.collapsed}
          title={s.collapsed ? "Expand sidebar" : "Collapse sidebar"}
          onClick={toggleCollapsed}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4" width="18" height="16" rx="3" />
            <path d="M9 4v16" />
            <path d="M15 10l-2 2 2 2" />
          </svg>
        </button>
        <nav className="t-nav" aria-label="Main menu">
          {NAV.map((item) => (
            <Fragment key={item.view}>
            {item.view === "lp-toolkit" ? <div className="o-navlabel">Liquidity</div> : null}
            <Link
              href={item.href}
              data-v={item.view}
              aria-current={view === item.view ? "page" : undefined}
              title={item.label}
            >
              <b>[{item.shortcut}]</b> {item.label}
              {item.view === "watchlist" ? (
                <span className="t-nav-count">{s.watch.length ? `[${s.watch.length}]` : ""}</span>
              ) : null}
            </Link>
            </Fragment>
          ))}
        </nav>
        <div className="t-wordmark">
          <Link className="o-brand" href="/" aria-label="OmniFi home">
            <svg className="o-mark" viewBox="0 0 32 32" aria-hidden="true"><circle cx="16" cy="16" r="12.5" fill="none" stroke="currentColor" strokeWidth="1.6" /><circle cx="16" cy="16" r="5" fill="none" stroke="currentColor" strokeWidth="1.6" opacity=".55" /><circle cx="24.84" cy="7.16" r="3.2" fill="currentColor" /></svg>OmniFi
          </Link>
          <span className="t-tag">Estimates only · no orders placed</span>
        </div>
        <div className="t-hdr-r">
          <div className="t-net">
            <div>
              <span className={`t-sq${s.netDown ? " is-down" : ""}`} />
              <span className="w">Price feed</span>
            </div>
            <div>
              <span className="w">
                {s.netDown ? (
                  <>
                    <span className="r">offline</span> · sample prices
                  </>
                ) : (
                  s.latency
                )}
              </span>
            </div>
          </div>
        </div>
      </header>
      <main className="t-main">
        {!onHome ? (
          <div className="o-topbar2">
            <WalletMenu />
          </div>
        ) : null}
        {/* Hidden, not unmounted, while signed out: Next can still prerender the page, and the redirect below is the gate. */}
        <div hidden={locked}>{children}</div>
      </main>
      {/* Mounted only while open: nothing for a browser extension to modify in the server HTML before hydration. */}
      {s.helpOpen ? (
      <div className="t-help on" onClick={(e) => e.target === e.currentTarget && setHelp(false)}>
        <div className="t-panel" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts">
          <div className="t-ttl">
            <h2>
              <b className="k">[?]</b> Keyboard
            </h2>
          </div>
          <button className="t-help-close" type="button" aria-label="Close help" onClick={() => setHelp(false)}>
            ×
          </button>
          <div className="t-help-grid">
            <div>
              <span className="k">R P L W</span> switch page <span className="d">(shift)</span>
            </div>
            <div>
              <span className="k">l / s</span> long / short
            </div>
            <div>
              <span className="k">+ / −</span> leverage
            </div>
            <div>
              <span className="k">← / →</span> scenario ±1% of entry
            </div>
            <div>
              <span className="k">0</span> follow current price
            </div>
            <div>
              <span className="k">c</span> copy trade link
            </div>
            <div>
              <span className="k">p</span> practise this plan
            </div>
            <div>
              <span className="k">1–8</span> jump to panel
            </div>
            <div>
              <span className="k">j / k</span> pick asset
            </div>
            <div>
              <span className="k">paper:</span> Enter arena · u/d call
            </div>
            <div>
              <span className="k">paper:</span> m market · x close
            </div>
            <div>
              <span className="k">?</span> this help
            </div>
            <div>
              <span className="k">Esc</span> close help
            </div>
          </div>
        </div>
      </div>
      ) : null}
      <div className={`toast${s.toast ? " on" : ""}`}>{s.toast}</div>
    </div>
  );
}
