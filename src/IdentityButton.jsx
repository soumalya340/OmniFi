import React, { useEffect, useRef, useState } from 'react';
import { User } from 'lucide-react';
import { shortAddress, useIdentity } from './identity.jsx';

// The header's one identity control: sign in, or a small menu with the account, its Solana address and sign out.
export default function IdentityButton() {
  const { ready, configured, problem, authenticated, label, address, login, logout } = useIdentity();
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    const onDown = event => { if (!rootRef.current?.contains(event.target)) setOpen(false); };
    const onKey = event => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onDown); document.removeEventListener('keydown', onKey); };
  }, [open]);

  const copy = async () => {
    try { await navigator.clipboard.writeText(address); setCopied(true); window.setTimeout(() => setCopied(false), 1800); } catch { /* clipboard may be blocked */ }
  };
  const name = label || shortAddress(address) || 'Account';
  const onClick = () => { if (authenticated || !configured || problem) setOpen(value => !value); else if (ready) login(); };

  return <div className="wallet" ref={rootRef}>
    <button type="button" className="wallet-btn" aria-haspopup={authenticated || !configured ? 'menu' : undefined} aria-expanded={open} disabled={configured && !ready && !authenticated}
      aria-label={authenticated ? `Account ${name}` : 'Sign in'} title={authenticated ? name : 'Sign in'} data-connected={authenticated || undefined} onClick={onClick}>
      <User size={22} strokeWidth={1.4} aria-hidden="true" />
    </button>
    {open && <div className="wallet-menu" role="menu">
      {authenticated ? <>
        <div className="wallet-note" title={address}>{label || 'Signed in'}{address && ` · ${shortAddress(address)}`}</div>
        {address && <button type="button" role="menuitem" onClick={copy}>{copied ? 'Address copied' : 'Copy Solana address'}</button>}
        <button type="button" role="menuitem" onClick={() => { setOpen(false); logout(); }}>Sign out</button>
      </> : <div className="wallet-note">{problem === 'app-id' ? 'Sign in is off: VITE_PRIVY_APP_ID is not a Privy app id.' : problem === 'failed' ? 'Sign in could not start. Check the Privy app id and allowed origins.' : 'Sign in is not set up on this deployment.'}</div>}
    </div>}
  </div>;
}
