import { useRef, useState } from 'react';
import { Download, RefreshCw, Send, Trash2, Lock, Unlock, Upload } from 'lucide-react';
import type { LedStrip, PacketLogEntry } from '../types';
import { ALL_PROTOCOL_IDS, PROTOCOL_SPECS, hexToBytes } from '../protocols/encoders';
import { PROTOCOL_SUMMARY, localizeDefaultText, useLanguage } from '../i18n';
import {
  applyPendingSwUpdate,
  hasPendingSwUpdater,
  reopenPendingSwUpdate,
} from '../utils/swUpdate';

declare const __APP_VERSION__: string;

interface ProtocolsViewProps {
  strips: LedStrip[];
  logs: PacketLogEntry[];
  onClearLogs: () => void;
  onSendRawHex: (stripId: string, bytes: Uint8Array, rawHexLabel: string) => Promise<void>;
  onExportBackup: () => void;
  onImportBackup: (file: File) => void;
}

export function ProtocolsView({
  strips,
  logs,
  onClearLogs,
  onSendRawHex,
  onExportBackup,
  onImportBackup,
}: ProtocolsViewProps) {
  const { lang, t } = useLanguage();
  const [targetStripId, setTargetStripId] = useState<string>(strips[0]?.id ?? '');
  const [rawHex, setRawHex] = useState('7E 00 05 03 FF 40 00 00 EF');
  const [hexError, setHexError] = useState<string | null>(null);
  const [updateStatus, setUpdateStatus] = useState<string | null>(null);
  const [updateReady, setUpdateReady] = useState<boolean>(() => hasPendingSwUpdater());
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [applyingUpdate, setApplyingUpdate] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : 'dev';

  const handleCheckUpdate = async () => {
    setCheckingUpdate(true);
    setUpdateStatus(null);
    try {
      if (hasPendingSwUpdater()) {
        reopenPendingSwUpdate();
        setUpdateReady(true);
        setUpdateStatus(
          t('Доступно новое обновление — нажмите «Обновить сейчас».', 'Update ready — tap "Update now" to apply.'),
        );
        return;
      }
      if (!('serviceWorker' in navigator)) {
        setUpdateStatus(
          t('Сервис-воркер недоступен — обновите страницу вручную.', 'Service worker unavailable — reload manually.'),
        );
        return;
      }
      const regs = await navigator.serviceWorker.getRegistrations();
      if (regs.length === 0) {
        setUpdateStatus(t('Установлена актуальная версия.', 'You are on the latest version.'));
        return;
      }
      await Promise.all(regs.map((r) => r.update()));
      const hasWaiting = regs.some((r) => Boolean(r.waiting)) || hasPendingSwUpdater();
      const isInstalling = regs.some((r) => Boolean(r.installing));
      if (hasWaiting) {
        reopenPendingSwUpdate();
        setUpdateReady(true);
        setUpdateStatus(
          t('Найдено обновление — нажмите «Обновить сейчас».', 'Update found — tap "Update now" to apply.'),
        );
      } else if (isInstalling) {
        setUpdateReady(false);
        setUpdateStatus(
          t('Обновление загружается в фоне — скоро появится кнопка установки.', 'Update is downloading in the background.'),
        );
      } else {
        setUpdateReady(false);
        setUpdateStatus(t('Обновлений нет. Версия актуальна.', 'No updates available. You are up to date.'));
      }
    } catch {
      setUpdateStatus(t('Не удалось проверить обновление оффлайн.', 'Could not check for updates offline.'));
    } finally {
      setCheckingUpdate(false);
    }
  };

  const handleApplyUpdate = async () => {
    setApplyingUpdate(true);
    setUpdateStatus(null);
    try {
      const applied = await applyPendingSwUpdate();
      if (!applied) {
        window.location.reload();
      }
    } catch {
      setUpdateReady(true);
      setUpdateStatus(
        t('Не удалось применить обновление. Попробуйте ещё раз.', 'Could not apply update. Please try again.'),
      );
    } finally {
      setApplyingUpdate(false);
    }
  };

  const handleResetCacheAndReload = async () => {
    setCheckingUpdate(true);
    try {
      if ('caches' in window) {
        const keys = await caches.keys();
        await Promise.all(keys.map((k) => caches.delete(k)));
      }
      if ('serviceWorker' in navigator) {
        const regs = await navigator.serviceWorker.getRegistrations();
        await Promise.all(regs.map((r) => r.unregister()));
      }
    } catch {
      // ignore cache cleanup errors
    } finally {
      // Note: localStorage is intentionally preserved so strips, scenes, and schedules stay intact
      window.location.reload();
    }
  };

  const resolvedTargetId = strips.some((s) => s.id === targetStripId) ? targetStripId : (strips[0]?.id ?? '');
  const selectedStrip = strips.find((s) => s.id === resolvedTargetId);
  const isWifiTarget = selectedStrip?.connectionType === 'wifi';

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const bytes = hexToBytes(rawHex);
    if (!bytes) {
      setHexError(
        t(
          'Введите корректную HEX-последовательность (чётное количество шестнадцатеричных символов).',
          'Enter a valid HEX sequence (an even number of hexadecimal digits).',
        ),
      );
      return;
    }
    if (!resolvedTargetId) {
      setHexError(t('Нет доступной ленты для отправки команды.', 'No strip available to send the command.'));
      return;
    }
    if (isWifiTarget) {
      setHexError(
        t(
          'WLED использует Wi-Fi JSON API — ручные HEX-команды доступны только для Bluetooth-контроллеров.',
          'WLED uses Wi-Fi JSON API — raw HEX commands are available for Bluetooth controllers only.',
        ),
      );
      return;
    }
    setHexError(null);
    await onSendRawHex(resolvedTargetId, bytes, rawHex.trim().toUpperCase());
  };

  return (
    <div className="space-y-10">
      {/* Header + backup card */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-3">
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
            {t('Протоколы и HEX-инспектор', 'Protocols & HEX Inspector')}
          </h1>
          <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-400 max-w-2xl">
            {lang === 'en' ? (
              <>
                Supported controller families:{' '}
                <span className="text-slate-900 dark:text-slate-200 font-medium">Lotus Lantern</span>,{' '}
                <span className="text-slate-900 dark:text-slate-200 font-medium">Magic Lantern</span>,{' '}
                <span className="text-slate-900 dark:text-slate-200 font-medium">ideal LED+</span>, and{' '}
                <span className="text-slate-900 dark:text-slate-200 font-medium">Triones</span>. Lotus and Magic use
                unencrypted 9-byte frames, while ideal LED+ encrypts payloads with AES-128-ECB. Exact
                UUIDs and packet formats built into SvetoPult are listed below.
              </>
            ) : (
              <>
                Поддерживаются семейства контроллеров:{' '}
                <span className="text-slate-900 dark:text-slate-200 font-medium">Lotus Lantern</span>,{' '}
                <span className="text-slate-900 dark:text-slate-200 font-medium">Magic Lantern</span>,{' '}
                <span className="text-slate-900 dark:text-slate-200 font-medium">ideal LED+</span> и{' '}
                <span className="text-slate-900 dark:text-slate-200 font-medium">Triones</span>. Первые два используют
                открытые 9-байтовые команды, а ideal LED+ шифрует пакеты через AES-128-ECB — ниже
                указаны точные UUID и форматы, встроенные в СветоПульт.
              </>
            )}
          </p>
        </div>

        <div className="lg:col-span-4 rounded-3xl sh-card p-5 space-y-4">
          <div className="space-y-1.5">
            <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
              {t('Файл настроек (.json)', 'Settings backup (.json)')}
            </h2>
            <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-400">
              {t(
                'Сохраните ленты, пресет «Волна радуги» (направление и коды), закладки, расписания, сцены и цвета в файл, чтобы загружать и применять их в любой момент.',
                'Export your strips, Rainbow Wave preset (direction & codes), bookmarks, schedules, scenes, and colors to restore them anytime.',
              )}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onExportBackup}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 text-white dark:bg-slate-100 dark:text-[var(--bg-canvas)] hover:opacity-90 transition-opacity whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t('Скачать JSON', 'Export JSON')}</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl text-xs font-medium sh-inset text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{t('Загрузить', 'Import')}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onImportBackup(file);
                e.target.value = '';
              }}
            />
          </div>
        </div>
      </div>

      {/* Protocol comparison table */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
          {t('Поддерживаемые контроллеры', 'Supported controllers')}
        </h2>
        <div className="overflow-x-auto rounded-3xl sh-card">
          <table className="w-full text-left border-collapse min-w-[740px]">
            <thead>
              <tr className="border-b border-slate-900/[0.08] dark:border-white/[0.08] text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="px-5 py-3.5">{t('Приложение / профиль', 'App / profile')}</th>
                <th className="px-5 py-3.5">Write UUID</th>
                <th className="px-5 py-3.5">{t('Формат пакета', 'Packet format')}</th>
                <th className="px-5 py-3.5">{t('Шифрование', 'Encryption')}</th>
                <th className="px-5 py-3.5">{t('Типичные имена BLE', 'Typical BLE names')}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-900/[0.06] dark:divide-white/[0.06] text-sm">
              {ALL_PROTOCOL_IDS.map((id) => {
                const spec = PROTOCOL_SPECS[id];
                const loc = PROTOCOL_SUMMARY[id];
                return (
                  <tr key={id} className="hover:bg-slate-900/[0.02] dark:hover:bg-white/[0.02] transition-colors">
                    <td className="px-5 py-4 align-top">
                      <div className="font-medium text-slate-900 dark:text-slate-100">{spec.name}</div>
                      <p className="mt-1 text-xs text-slate-500 max-w-xs leading-relaxed">
                        {lang === 'en' ? loc.en : loc.ru}
                      </p>
                    </td>
                    <td className="px-5 py-4 align-top font-mono text-xs text-slate-700 dark:text-slate-300 tabular-nums whitespace-nowrap">
                      {spec.writeCharacteristicUuids[0].slice(0, 13)}…{spec.writeCharacteristicUuids[0].slice(-4)}
                    </td>
                    <td className="px-5 py-4 align-top font-mono text-xs text-slate-700 dark:text-slate-300">
                      {lang === 'en' ? loc.frameEn : loc.frameRu}
                    </td>
                    <td className="px-5 py-4 align-top text-xs whitespace-nowrap">
                      <span
                        className={`inline-flex items-center gap-1.5 ${spec.encrypted ? 'text-amber-600 dark:text-amber-300' : 'text-emerald-600 dark:text-emerald-300'}`}
                      >
                        {spec.encrypted ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                        {lang === 'en' ? loc.encEn : loc.encRu}
                      </span>
                    </td>
                    <td className="px-5 py-4 align-top text-xs text-slate-500 dark:text-slate-400">
                      {spec.typicalNames.join(', ')}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Raw HEX sender + live packet log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <form
          onSubmit={handleSend}
          className="lg:col-span-5 rounded-3xl sh-card p-5 space-y-4"
        >
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t('Тестовая HEX-команда', 'Raw HEX command')}
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 leading-relaxed">
              {t(
                'Если контроллер использует нестандартную прошивку, отправьте байты напрямую и проверьте реакцию ленты.',
                'If your controller uses non-standard firmware, send raw bytes directly and observe the strip.',
              )}
            </p>
          </div>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">{t('Целевая лента', 'Target strip')}</span>
            <select
              value={resolvedTargetId}
              onChange={(e) => {
                setTargetStripId(e.target.value);
                if (hexError) setHexError(null);
              }}
              className="w-full min-h-[42px] rounded-xl sh-inset px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60"
            >
              {strips.length === 0 ? (
                <option value="">{t('Нет лент', 'No strips')}</option>
              ) : (
                strips.map((s) => (
                  <option key={s.id} value={s.id}>
                    {localizeDefaultText(s.name, lang)} ({PROTOCOL_SPECS[s.protocol].shortName})
                  </option>
                ))
              )}
            </select>
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">{t('Байты команды (HEX)', 'Command bytes (HEX)')}</span>
            <input
              type="text"
              value={rawHex}
              onChange={(e) => {
                setRawHex(e.target.value);
                if (hexError) setHexError(null);
              }}
              className="w-full min-h-[42px] rounded-xl sh-inset px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60"
            />
          </label>

          <div className="flex flex-wrap gap-2 text-xs">
            <button
              type="button"
              onClick={() => setRawHex('7E 00 04 F0 00 01 FF 00 EF')}
              className="min-h-[36px] px-3 py-1.5 rounded-xl sh-inset text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60"
            >
              Lotus ON
            </button>
            <button
              type="button"
              onClick={() => setRawHex('7E 07 05 03 00 B8 FF 10 EF')}
              className="min-h-[36px] px-3 py-1.5 rounded-xl sh-inset text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60"
            >
              {t('Magic Голубой', 'Magic Cyan')}
            </button>
            <button
              type="button"
              onClick={() => setRawHex('56 FF 55 00 00 F0 AA')}
              className="min-h-[36px] px-3 py-1.5 rounded-xl sh-inset text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors font-mono focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/60"
            >
              {t('Triones Янтарь', 'Triones Amber')}
            </button>
          </div>

          {isWifiTarget && (
            <p className="text-xs leading-relaxed text-amber-700 dark:text-amber-300 rounded-xl bg-amber-500/10 border border-amber-500/25 px-3 py-2">
              {t(
                'WLED использует Wi-Fi JSON API, ручной HEX доступен только для Bluetooth-контроллеров.',
                'WLED uses the Wi-Fi JSON API; raw HEX is available for Bluetooth controllers only.',
              )}
            </p>
          )}
          {hexError && <p className="text-xs text-rose-600 dark:text-rose-400">{hexError}</p>}

          <button
            type="submit"
            disabled={!resolvedTargetId || isWifiTarget}
            className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-[var(--bg-canvas)] dark:hover:bg-white disabled:opacity-40 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
          >
            <Send className="w-4 h-4" />
            <span>{t('Отправить байты', 'Send bytes')}</span>
          </button>
        </form>

        <div className="lg:col-span-7 rounded-3xl sh-card p-5 space-y-4">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                {t('Журнал исходящих пакетов', 'Outgoing packet log')}
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                {t(
                  'Показывает реальные байты (для ideal LED+ — вместе с AES-128 шифротекстом).',
                  'Shows actual bytes sent (including AES-128 ciphertext for ideal LED+).',
                )}
              </p>
            </div>
            <button
              type="button"
              onClick={onClearLogs}
              disabled={logs.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.06] disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{t('Очистить', 'Clear')}</span>
            </button>
          </div>

          {logs.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-900/[0.12] dark:border-white/[0.1] py-10 px-4 text-center text-sm text-slate-500">
              {t(
                'Измените цвет, яркость или режим на пульте — здесь появятся сформированные HEX-команды для каждой ленты.',
                'Adjust color, brightness, or mode on the control panel to see generated HEX frames here.',
              )}
            </div>
          ) : (
            <div className="max-h-[420px] overflow-y-auto divide-y divide-slate-900/[0.06] dark:divide-white/[0.06]">
              {logs.map((entry) => (
                <div key={entry.id} className="py-3 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                      <span className="font-mono tabular-nums text-slate-500">{entry.timestamp}</span>
                      <span aria-hidden="true" className="opacity-40">·</span>
                      <span className="font-medium text-slate-900 dark:text-slate-200">
                        {localizeDefaultText(entry.stripName, lang)}
                      </span>
                      <span aria-hidden="true" className="opacity-40">·</span>
                      <span className="text-slate-500 dark:text-slate-400">{entry.commandLabel}</span>
                    </div>
                    <span
                      className={`text-xs ${
                        entry.delivery === 'sent'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : entry.delivery === 'error'
                            ? 'text-rose-600 dark:text-rose-400'
                            : 'text-slate-500'
                      }`}
                    >
                      {entry.delivery === 'sent'
                        ? t('Отправлено', 'Sent')
                        : entry.delivery === 'error'
                          ? t('Ошибка', 'Error')
                          : t('Симуляция', 'Simulated')}
                    </span>
                  </div>

                  <div className="font-mono text-xs text-slate-800 dark:text-slate-200 break-all sh-inset rounded-xl px-3 py-2">
                    {entry.encrypted && (
                      <span className="text-amber-600 dark:text-amber-400 mr-2">AES-128:</span>
                    )}
                    {entry.hex}
                    {entry.plaintextHex && (
                      <div className="mt-1 text-[11px] text-slate-500">
                        {t('Открытый блок:', 'Plaintext block:')} {entry.plaintextHex}
                      </div>
                    )}
                    {entry.errorMessage && (
                      <div className="mt-1 text-[11px] text-rose-600 dark:text-rose-400">
                        {entry.errorMessage}
                      </div>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* App version & offline cache controls */}
      <div className="rounded-3xl sh-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-sm font-semibold text-slate-900 dark:text-slate-100">
            {t('Версия приложения и кэш', 'App version & cache')}
          </div>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {t('Сборка:', 'Build:')}{' '}
            <span className="font-mono text-slate-900 dark:text-slate-200">{appVersion}</span>
            {' · '}
            {t(
              'Сброс кэша не удаляет ленты, сцены и расписания.',
              'Clearing cache never deletes your strips, scenes, or schedules.',
            )}
          </p>
          {updateStatus && (
            <p className="text-xs text-sky-700 dark:text-sky-300 pt-1">{updateStatus}</p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {updateReady && (
            <button
              type="button"
              disabled={applyingUpdate || checkingUpdate}
              onClick={() => void handleApplyUpdate()}
              className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold bg-amber-500 text-slate-950 hover:bg-amber-400 disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${applyingUpdate ? 'animate-spin' : ''}`} />
              <span>{t('Обновить сейчас', 'Update now')}</span>
            </button>
          )}
          <button
            type="button"
            disabled={checkingUpdate || applyingUpdate}
            onClick={() => void handleCheckUpdate()}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl text-xs font-medium sh-inset text-slate-800 dark:text-slate-200 hover:text-slate-900 dark:hover:text-white disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
            <span>{t('Проверить обновление', 'Check update')}</span>
          </button>
          <button
            type="button"
            disabled={checkingUpdate || applyingUpdate}
            onClick={() => void handleResetCacheAndReload()}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 text-white dark:bg-slate-100 dark:text-[var(--bg-canvas)] hover:opacity-90 disabled:opacity-50 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/70"
          >
            <span>{t('Сбросить кэш и обновить', 'Reset cache & reload')}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
