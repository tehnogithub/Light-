import { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import { useLanguage } from '../i18n';
import {
  SW_UPDATE_EVENT,
  applyPendingSwUpdate,
  dismissPendingSwUpdate,
  isSwUpdateAvailable,
} from '../utils/swUpdate';

interface SwUpdateBannerProps {
  hasActiveControl: boolean;
}

export function SwUpdateBanner({ hasActiveControl }: SwUpdateBannerProps) {
  const { t } = useLanguage();
  const [visible, setVisible] = useState(() => isSwUpdateAvailable());
  const [updating, setUpdating] = useState(false);

  useEffect(() => {
    const handleAvailable = () => setVisible(true);
    window.addEventListener(SW_UPDATE_EVENT, handleAvailable);
    return () => window.removeEventListener(SW_UPDATE_EVENT, handleAvailable);
  }, []);

  if (!visible) return null;

  const handleApply = async () => {
    setUpdating(true);
    try {
      await applyPendingSwUpdate();
    } catch {
      setUpdating(false);
    }
  };

  const handleDismiss = () => {
    dismissPendingSwUpdate();
    setVisible(false);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="mb-5 rounded-2xl sh-card border-amber-500/35 bg-amber-500/[0.08] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
    >
      <div className="min-w-0 space-y-0.5">
        <p className="text-sm font-semibold text-[var(--text-primary)]">
          {t('Доступно обновление СветоПульт', 'SvetoPult update available')}
        </p>
        <p className="text-xs text-[var(--text-secondary)]">
          {hasActiveControl
            ? t(
                'Идёт активное управление — обновите сейчас или позже, чтобы не прерывать сессию.',
                'Active control is running — update now or later to avoid interrupting your session.',
              )
            : t(
                'Перезагрузите приложение, чтобы применить новую версию.',
                'Reload the app to apply the latest version.',
              )}
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          disabled={updating}
          onClick={() => void handleApply()}
          className="inline-flex items-center gap-1.5 min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-50 transition-colors whitespace-nowrap"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${updating ? 'animate-spin' : ''}`} />
          <span>{updating ? t('Обновление...', 'Updating...') : t('Обновить', 'Update')}</span>
        </button>
        <button
          type="button"
          onClick={handleDismiss}
          aria-label={t('Позже', 'Later')}
          className="inline-flex items-center justify-center min-h-[40px] min-w-[40px] rounded-xl border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
