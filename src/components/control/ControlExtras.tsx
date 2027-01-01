import { Lock, Moon } from 'lucide-react';
import type { AppTab, LedStrip, ProtocolSpec, SleepTimerState } from '../../types';
import { useLanguage } from '../../i18n';

export interface LiveTranslationItem {
  key: string;
  protocol: LedStrip['protocol'];
  label: string;
  spec: ProtocolSpec;
  hex: string;
  encrypted: boolean;
  isWifi?: boolean;
  endpointLabel?: string;
}

function formatTimerShort(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

interface QuickSleepTimerStripProps {
  sleepTimer: SleepTimerState | null;
  remainingSeconds: number;
  selectedStripIds: string[];
  onStartSleepTimer: (minutes: number, fadeOut: boolean, targetIds: string[]) => void;
  onCancelSleepTimer: () => void;
  onNavigateSchedules: () => void;
}

export function QuickSleepTimerStrip({
  sleepTimer,
  remainingSeconds,
  selectedStripIds,
  onStartSleepTimer,
  onCancelSleepTimer,
  onNavigateSchedules,
}: QuickSleepTimerStripProps) {
  const { t } = useLanguage();

  return (
    <div className="rounded-2xl sh-card px-5 py-4 flex flex-wrap items-center justify-between gap-3">
      <div className="inline-flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
        <Moon className="w-4 h-4 text-slate-500 dark:text-slate-400" />
        <span>
          {sleepTimer?.active
            ? t(`Выкл через ${formatTimerShort(remainingSeconds)}`, `Off in ${formatTimerShort(remainingSeconds)}`)
            : t('Таймер выключения', 'Sleep timer')}
        </span>
      </div>
      {sleepTimer?.active ? (
        <button
          type="button"
          onClick={onCancelSleepTimer}
          className="text-xs font-medium text-rose-600 dark:text-rose-300 hover:underline transition-colors"
        >
          {t('Отменить', 'Cancel')}
        </button>
      ) : (
        <div className="flex items-center gap-1.5">
          {[15, 30, 60].map((min) => (
            <button
              key={min}
              type="button"
              disabled={selectedStripIds.length === 0}
              onClick={() => onStartSleepTimer(min, true, selectedStripIds)}
              className="px-2.5 py-1.5 rounded-xl text-xs font-medium sh-inset text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white disabled:opacity-40 transition-colors tabular-nums"
            >
              {min === 60 ? t('1 ч', '1h') : t(`${min} мин`, `${min}m`)}
            </button>
          ))}
          <button
            type="button"
            onClick={onNavigateSchedules}
            className="ml-1 text-xs font-medium text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap"
          >
            {t('Ещё', 'More')}
          </button>
        </div>
      )}
    </div>
  );
}

interface ControlPacketPreviewProps {
  items: LiveTranslationItem[];
  onNavigate: (tab: AppTab) => void;
}

export function ControlPacketPreview({ items, onNavigate }: ControlPacketPreviewProps) {
  const { t } = useLanguage();

  return (
    <div className="rounded-2xl sh-card p-5 flex-1 flex flex-col justify-between gap-3">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-sm font-semibold text-slate-800 dark:text-slate-100">
          {t('Команда контроллеру', 'Controller packet')}
        </h3>
        <button
          type="button"
          onClick={() => onNavigate('protocols')}
          className="text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors whitespace-nowrap"
        >
          {t('Все байты →', 'All bytes →')}
        </button>
      </div>
      <div className="space-y-2">
        {items.map((item) => (
          <div
            key={item.key}
            className="rounded-xl sh-inset px-3.5 py-2.5 space-y-1"
          >
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-200">{item.label}</span>
              <span className="text-slate-500 inline-flex items-center gap-1">
                {item.encrypted && <Lock className="w-3 h-3 text-amber-500" />}
                {item.isWifi
                  ? (item.endpointLabel ?? 'HTTP JSON')
                  : item.encrypted
                    ? 'AES-128'
                    : item.spec.writeCharacteristicUuids[0].slice(4, 8).toUpperCase()}
              </span>
            </div>
            <div className="font-mono text-[11px] text-slate-600 dark:text-slate-400 break-all tabular-nums">
              {item.hex}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
