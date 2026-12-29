import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import {LanguageProvider} from './i18n.tsx';
import App from './App.tsx';
import './index.css';

let reloading = false;
const hadController = typeof navigator !== 'undefined' && Boolean(navigator.serviceWorker?.controller);

if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    // Only auto-reload when replacing an already-active older service worker
    if (!hadController || reloading) return;
    reloading = true;
    window.location.reload();
  });
}

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    void updateSW(true);
  },
  onRegisteredSW(_swUrl, registration) {
    if (!registration) return;
    void registration.update().catch(() => {});
  },
});

createRoot(document.getElementById('root')!).render(
  <LanguageProvider>
    <App />
  </LanguageProvider>,
);
