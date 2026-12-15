import { Component, createContext, useContext, useEffect, useMemo, useState } from 'react';

// One identity for the whole app: Privy sign-in (email, Google or a Solana wallet) and the user's Solana wallet.
// Privy loads lazily, so the app paints without waiting for it and still works as a guest when sign-in is off or fails.
const GUEST = { ready: true, configured: false, problem: '', authenticated: false, id: '', address: '', label: '', login() {}, logout() {}, getToken: async () => null };
const IdentityContext = createContext(GUEST);

export const useIdentity = () => useContext(IdentityContext);
export const shortAddress = address => address ? `${address.slice(0, 4)}…${address.slice(-4)}` : '';

// A Privy app id is a short public id of about 25 characters. Anything else, such as the long app secret, is refused
// so it is never handed to the Privy SDK.
const raw = import.meta.env?.VITE_PRIVY_APP_ID;
const valid = typeof raw === 'string' && /^[a-z0-9]{20,32}$/i.test(raw.trim());
const appId = valid ? raw.trim() : '';
const badAppId = !!raw && !valid;
if (badAppId) console.warn('VITE_PRIVY_APP_ID is not a Privy app id (they are about 25 characters). Sign-in is off. Never put the app secret in a VITE_ variable.');

// A failure inside Privy must never take the app down with it.
class Boundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error) { console.error('Privy sign-in could not start:', error?.message); this.props.onFail(); }
  render() { return this.state.failed ? null : this.props.children; }
}

export function IdentityHost({ children }) {
  const [Bridge, setBridge] = useState(null);
  const [live, setLive] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (!appId) return;
    let active = true;
    import('./PrivyIdentity.jsx').then(module => { if (active) setBridge(() => module.default); }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, []);
  // Until Privy has loaded, a configured app reports "not ready" so the sign-in button waits instead of doing nothing.
  const waiting = useMemo(() => ({ ...GUEST, configured: !!appId, ready: !appId, problem: badAppId ? 'app-id' : '' }), []);
  const value = failed ? { ...GUEST, problem: 'failed' } : live || waiting;
  return <IdentityContext.Provider value={value}>
    {children}
    <Boundary onFail={() => { setLive(null); setFailed(true); }}>{Bridge && <Bridge appId={appId} onChange={setLive} />}</Boundary>
  </IdentityContext.Provider>;
}
