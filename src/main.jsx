import React from 'react';
import { createRoot } from 'react-dom/client';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import App from './App.jsx';
import './index.css';

// Wallet Standard wallets (Phantom, Solflare, Backpack, ...) are auto-detected, so no adapters are listed.
const ENDPOINT = import.meta.env.VITE_SOLANA_RPC_URL || 'https://api.devnet.solana.com';

createRoot(document.getElementById('root')).render(
  <ConnectionProvider endpoint={ENDPOINT}>
    <WalletProvider wallets={[]} autoConnect>
      <App />
    </WalletProvider>
  </ConnectionProvider>,
);
