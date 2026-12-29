import { useState } from 'react';
import { Download, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useLanguage } from '../i18n';

export function PWAInstallButton() {
  const { t } = useLanguage();
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  if (isInstallable) {
    return (
      <button
        type="button"
        onClick={() => void install()}
        aria-label={t('Установить приложение', 'Install app')}
        className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.08] px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-white/[0.14] transition-colors whitespace-nowrap shrink-0"
      >
        <Download className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">{t('Установить', 'Install')}</span>
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          aria-label={t('Установить на iPhone или iPad', 'Install on iPhone or iPad')}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/[0.12] bg-white/[0.08] px-3 py-1.5 text-xs font-medium text-slate-100 hover:bg-white/[0.14] transition-colors whitespace-nowrap shrink-0"
        >
          <Download className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">{t('Установить', 'Install')}</span>
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
            role="dialog"
            aria-modal="true"
            aria-labelledby="ios-install-title"
            onClick={(e) => {
              if (e.target === e.currentTarget) setShowIOSGuide(false);
            }}
          >
            <div className="w-full max-w-sm rounded-2xl border border-white/[0.1] bg-[#12151D] p-6 shadow-2xl space-y-4">
              <div className="flex items-start justify-between gap-3">
                <h2 id="ios-install-title" className="text-base font-semibold text-slate-100">
                  {t('Установка на iPhone / iPad', 'Install on iPhone / iPad')}
                </h2>
                <button
                  type="button"
                  onClick={() => setShowIOSGuide(false)}
                  aria-label={t('Закрыть', 'Close')}
                  className="p-1.5 -mr-1.5 -mt-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <ol className="space-y-2.5 text-sm text-slate-300 list-decimal list-inside">
                <li>
                  {t('Нажмите кнопку', 'Tap the')}{' '}
                  <Share className="inline w-4 h-4 mx-0.5 text-slate-100" />{' '}
                  <strong className="text-slate-100">{t('Поделиться', 'Share')}</strong>{' '}
                  {t('в нижней панели браузера.', 'button in your browser toolbar.')}
                </li>
                <li>
                  {t('Пролистайте меню и выберите', 'Scroll down and choose')}{' '}
                  <strong className="text-slate-100">
                    {t('На экран «Домой»', 'Add to Home Screen')}
                  </strong>
                  .
                </li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="w-full rounded-xl bg-white/[0.1] py-2.5 text-sm font-medium text-slate-100 hover:bg-white/[0.16] transition-colors"
              >
                {t('Понятно', 'Got it')}
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
}
