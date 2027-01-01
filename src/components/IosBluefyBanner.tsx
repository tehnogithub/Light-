import { useState } from 'react';
import { Check, Copy, Smartphone, X } from 'lucide-react';
import { isWebBluetoothSupported } from '../protocols/webBluetooth';
import { useLanguage } from '../i18n';

function isIosDevice(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  // iPadOS reports MacIntel with touch support
  return /Macintosh/i.test(ua) && navigator.maxTouchPoints > 1;
}

export function IosBluefyBanner() {
  const { t } = useLanguage();
  const [dismissed, setDismissed] = useState(false);
  const [copied, setCopied] = useState(false);

  if (dismissed || isWebBluetoothSupported() || !isIosDevice()) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div className="rounded-2xl border border-sky-500/30 bg-sky-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start gap-3 text-xs text-sky-900 dark:text-sky-100 leading-relaxed">
        <Smartphone className="w-4 h-4 mt-0.5 shrink-0 text-sky-600 dark:text-sky-300" />
        <p>
          {t(
            'На iPhone обычный Safari не поддерживает Bluetooth-управление. Скопируйте ссылку и откройте её в бесплатном браузере Bluefy (App Store) — там всё заработает и сохранится оффлайн.',
            'Standard iOS Safari does not support Web Bluetooth. Copy this link and open it in the free Bluefy browser (App Store) to control your strips offline.',
          )}
        </p>
      </div>
      <div className="flex items-center gap-2 shrink-0 pl-7 sm:pl-0">
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-sky-500 text-white dark:bg-sky-400 dark:text-[var(--bg-canvas)] hover:opacity-90 transition-opacity whitespace-nowrap"
        >
          {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? t('Скопировано', 'Copied') : t('Для Bluefy', 'Copy link')}</span>
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label={t('Скрыть подсказку', 'Dismiss hint')}
          className="p-1.5 rounded-lg text-sky-700/70 dark:text-sky-200/70 hover:text-sky-950 dark:hover:text-white hover:bg-sky-500/15 transition-colors"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
}
