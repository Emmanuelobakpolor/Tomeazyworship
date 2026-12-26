import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './index.css';
import { requestPersistentStorage } from './lib/db';
import { engine, installSyncHooks } from './lib/sync';

registerSW({ immediate: true });
void requestPersistentStorage();
installSyncHooks();
if (!location.hash.startsWith('#/output')) engine.start();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
