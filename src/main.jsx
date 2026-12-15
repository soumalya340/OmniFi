import React from 'react';
import { createRoot } from 'react-dom/client';
import { ConnectionProvider, WalletProvider } from '@solana/wallet-adapter-react';
import App from './App.jsx';
import './index.css';

// Wallet Standard wallets (Phantom, Solflare, Backpack, ...) are auto-detected, so no adapters are listed.
// OmniFi runs on Solana mainnet only. A custom RPC is used if set, unless it points at devnet or testnet.
const MAINNET = 'https://api.mainnet-beta.solana.com';
const custom = import.meta.env.VITE_SOLANA_RPC_URL;
const ENDPOINT = custom && !/devnet|testnet/i.test(custom) ? custom : MAINNET;

createRoot(document.getElementById('root')).render(
  <ConnectionProvider endpoint={ENDPOINT}>
    <WalletProvider wallets={[]} autoConnect>
      <App />
    </WalletProvider>
  </ConnectionProvider>,
);
