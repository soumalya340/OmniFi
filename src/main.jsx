import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.jsx';
import { IdentityHost } from './identity.jsx';
import './index.css';

createRoot(document.getElementById('root')).render(
  <IdentityHost>
    <App />
  </IdentityHost>,
);
