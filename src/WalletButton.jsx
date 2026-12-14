import React, { useEffect, useRef, useState } from 'react';
import { useWallet } from '@solana/wallet-adapter-react';
import { WalletReadyState } from '@solana/wallet-adapter-base';
import { Wallet } from 'lucide-react';

export function shortAddress(address) {
  return address ? `${address.slice(0, 4)}…${address.slice(-4)}` : '';
}

export default function WalletButton() {
  const { wallets, wallet, publicKey, connected, connecting, select, connect, disconnect } = useWallet();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(null);
  const rootRef = useRef(null);
  const address = publicKey?.toBase58();

  useEffect(() => {
    if (!open) return;
    const onDown = event => { if (!rootRef.current?.contains(event.target)) setOpen(false); };
    const onKey = event => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  // select() is async state: connect once the chosen adapter is active.
  useEffect(() => {
    if (pending && wallet?.adapter.name === pending && !connected && !connecting) {
      setPending(null);
      connect().catch(() => {});
    }
  }, [pending, wallet, connected, connecting, connect]);

  const detected = wallets.filter(w => w.readyState === WalletReadyState.Installed || w.readyState === WalletReadyState.Loadable);

  function choose(name) {
    setOpen(false);
    if (wallet?.adapter.name === name) connect().catch(() => {});
    else { setPending(name); select(name); }
  }

  return <div className="wallet" ref={rootRef}>
    <button type="button" className="wallet-btn" aria-haspopup="menu" aria-expanded={open} disabled={connecting} onClick={() => setOpen(o => !o)}>
      <Wallet size={16} aria-hidden="true" />
      <span>{connecting ? 'Connecting…' : connected ? shortAddress(address) : 'Connect wallet'}</span>
    </button>
    {open && <div className="wallet-menu" role="menu">
      {connected ? <>
        <div className="wallet-note" title={address}>{wallet?.adapter.name} · {shortAddress(address)}</div>
        <button type="button" role="menuitem" onClick={() => { setOpen(false); disconnect().catch(() => {}); }}>Disconnect</button>
      </> : detected.length ? detected.map(w => <button type="button" role="menuitem" key={w.adapter.name} onClick={() => choose(w.adapter.name)}>
        {w.adapter.icon && <img src={w.adapter.icon} alt="" width="20" height="20" />}<span>{w.adapter.name}</span>
      </button>) : <div className="wallet-note">No Solana wallet detected. Install Phantom, Solflare or Backpack, then reload.</div>}
    </div>}
  </div>;
}
