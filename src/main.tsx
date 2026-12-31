import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './index.css';
import { requestPersistentStorage } from './lib/db';
import { engine, installSyncHooks } from './lib/sync';

// Old links used "#/page" addresses; move them to the plain "/page" form.
if (location.hash.startsWith('#/')) history.replaceState(null, '', location.hash.slice(1) || '/');

registerSW({ immediate: true });
void requestPersistentStorage();
installSyncHooks();
if (!location.pathname.startsWith('/output')) engine.start();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
