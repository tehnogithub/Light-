import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import {LanguageProvider} from './i18n.tsx';
import App from './App.tsx';
import {registerPendingSwUpdate} from './utils/swUpdate';
import './index.css';

const updateSW = registerSW({
  immediate: true,
  onNeedRefresh() {
    registerPendingSwUpdate(updateSW);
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
