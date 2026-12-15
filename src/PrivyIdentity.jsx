import { useEffect, useRef } from 'react';
import { PrivyProvider, usePrivy } from '@privy-io/react-auth';
import { toSolanaWalletConnectors, useWallets } from '@privy-io/react-auth/solana';

// Reads the Privy session and reports it to the app. It sits beside the app, not around it, so loading Privy never remounts the page.
function Bridge({ onChange }) {
  const { ready, authenticated, user, login, logout, getAccessToken } = usePrivy();
  const { wallets } = useWallets();
  const address = wallets[0]?.address || (user?.wallet?.chainType === 'solana' ? user.wallet.address : '') || '';
  const label = user?.email?.address || user?.google?.email || user?.google?.name || '';
  const api = useRef({});
  api.current = { login, logout, getAccessToken };
  useEffect(() => {
    onChange({
      ready, configured: true, authenticated, id: user?.id || '', address, label,
      login: () => api.current.login(), logout: () => api.current.logout(), getToken: () => api.current.getAccessToken(),
    });
  }, [ready, authenticated, user?.id, address, label, onChange]);
  return null;
}

const CONFIG = {
  loginMethods: ['email', 'google', 'wallet'],
  appearance: { theme: 'dark', accentColor: '#ab9dff', walletChainType: 'solana-only', showWalletLoginFirst: false },
  // Every user gets a Solana embedded wallet on first sign-in. OmniFi never asks it to sign or send anything.
  embeddedWallets: { solana: { createOnLogin: 'users-without-wallets' } },
  externalWallets: { solana: { connectors: toSolanaWalletConnectors() } },
};

export default function PrivyIdentity({ appId, onChange }) {
  return <PrivyProvider appId={appId} config={CONFIG}><Bridge onChange={onChange} /></PrivyProvider>;
}
