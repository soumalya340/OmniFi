import { createContext, useContext, useEffect, useMemo, useState } from 'react';

// One identity for the whole app: Privy sign-in (email, Google or a Solana wallet) and the user's Solana wallet.
// Privy loads lazily, so the app paints without waiting for it and still works as a guest when no app id is set.
const GUEST = { ready: true, configured: false, authenticated: false, id: '', address: '', label: '', login() {}, logout() {}, getToken: async () => null };
const IdentityContext = createContext(GUEST);

export const useIdentity = () => useContext(IdentityContext);
export const shortAddress = address => address ? `${address.slice(0, 4)}…${address.slice(-4)}` : '';

const appId = import.meta.env?.VITE_PRIVY_APP_ID;

export function IdentityHost({ children }) {
  const [Bridge, setBridge] = useState(null);
  const [live, setLive] = useState(null);
  useEffect(() => {
    if (!appId) return;
    let active = true;
    import('./PrivyIdentity.jsx').then(module => { if (active) setBridge(() => module.default); });
    return () => { active = false; };
  }, []);
  // Until Privy has loaded, a configured app reports "not ready" so the sign-in button waits instead of doing nothing.
  const waiting = useMemo(() => ({ ...GUEST, configured: !!appId, ready: !appId }), []);
  return <IdentityContext.Provider value={live || waiting}>
    {children}
    {Bridge && <Bridge appId={appId} onChange={setLive} />}
  </IdentityContext.Provider>;
}
