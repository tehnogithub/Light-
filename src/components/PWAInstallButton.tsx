import { useState } from 'react';
import { Download, MoreVertical, Share, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { useLanguage } from '../i18n';

interface PWAInstallButtonProps {
  menuItem?: boolean;
  onAction?: () => void;
}

export function PWAInstallButton({ menuItem = false, onAction }: PWAInstallButtonProps) {
  const { t } = useLanguage();
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  useEscapeKey(showGuide, () => setShowGuide(false));

  if (isInstalled) {
    return null;
  }

  const handleClick = () => {
    if (isInstallable) {
      onAction?.();
      void install();
      return;
    }
    setShowGuide(true);
  };

  return (
    <>
      {menuItem ? (
        <button
          type="button"
          onClick={handleClick}
          className={`w-full min-h-[44px] flex items-center gap-2.5 px-3 py-2 rounded-xl text-sm font-medium transition-colors text-left ${
            isInstallable
              ? 'text-emerald-700 dark:text-emerald-300 hover:bg-emerald-500/10'
              : 'text-[var(--text-primary)] hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.06]'
          }`}
        >
          <Download className="w-4 h-4 shrink-0" />
          <span>{t('Установить приложение', 'Install app')}</span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          aria-label={t('Установить приложение', 'Install app')}
          title={t('Установить как приложение', 'Install as app')}
          className={`inline-flex items-center gap-1.5 h-10 rounded-xl border px-3 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
            isInstallable
              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-800 dark:text-emerald-100 hover:bg-emerald-500/25'
              : 'border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:border-[var(--border-strong)]'
          }`}
        >
          <Download className="w-3.5 h-3.5 shrink-0" />
          <span className="hidden sm:inline">{t('Установить', 'Install')}</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 dark:bg-black/75 backdrop-blur-sm p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="pwa-install-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGuide(false);
          }}
        >
          <div className="w-full max-w-sm rounded-3xl sh-card p-6 shadow-2xl space-y-4">
            <div className="flex items-start justify-between gap-3">
              <h2 id="pwa-install-title" className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {isIOS
                  ? t('Установка на iPhone / iPad', 'Install on iPhone / iPad')
                  : t('Установка как приложение', 'Install as app')}
              </h2>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label={t('Закрыть', 'Close')}
                className="p-1.5 -mr-1.5 -mt-1 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.08] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-sm text-slate-600 dark:text-slate-300 list-decimal list-inside">
                <li>
                  {t('Нажмите кнопку', 'Tap the')}{' '}
                  <Share className="inline w-4 h-4 mx-0.5 text-slate-900 dark:text-slate-100" />{' '}
                  <strong className="text-slate-900 dark:text-slate-100">{t('Поделиться', 'Share')}</strong>{' '}
                  {t('в нижней панели браузера.', 'button in your browser toolbar.')}
                </li>
                <li>
                  {t('Пролистайте меню и выберите', 'Scroll down and choose')}{' '}
                  <strong className="text-slate-900 dark:text-slate-100">
                    {t('На экран «Домой»', 'Add to Home Screen')}
                  </strong>
                  .
                </li>
              </ol>
            ) : (
              <div className="space-y-3 text-sm text-slate-600 dark:text-slate-300">
                {isInIframe && (
                  <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-900 dark:text-amber-100">
                    {t(
                      'В окне предпросмотра браузер скрывает системную кнопку установки. Откройте ссылку в отдельной вкладке Chrome или Edge.',
                      'The preview frame blocks the native install prompt. Open the app URL in a standalone Chrome or Edge tab.',
                    )}
                  </p>
                )}
                <ol className="space-y-2.5 list-decimal list-inside">
                  <li>
                    {t('Откройте меню браузера', 'Open the browser menu')}{' '}
                    <MoreVertical className="inline w-4 h-4 mx-0.5 text-slate-900 dark:text-slate-100" />{' '}
                    {t('(в углу Chrome или Edge).', '(in Chrome or Edge).')}
                  </li>
                  <li>
                    {t('Выберите', 'Choose')}{' '}
                    <strong className="text-slate-900 dark:text-slate-100">
                      {t('«Установить приложение»', '“Install app”')}
                    </strong>{' '}
                    {t('или', 'or')}{' '}
                    <strong className="text-slate-900 dark:text-slate-100">
                      {t('«Добавить на главный экран»', '“Add to Home screen”')}
                    </strong>
                    .
                  </li>
                </ol>
              </div>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full rounded-xl bg-slate-900 text-white dark:bg-white/[0.12] dark:text-slate-100 py-2.5 text-sm font-medium hover:opacity-90 transition-opacity"
            >
              {t('Понятно', 'Got it')}
            </button>
          </div>
        </div>
      )}
    </>
  );
}
