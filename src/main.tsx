import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import {LanguageProvider} from './i18n.tsx';
import App from './App.tsx';
import './index.css';

registerSW({immediate: true});

createRoot(document.getElementById('root')!).render(
  <LanguageProvider>
    <App />
  </LanguageProvider>,
);
