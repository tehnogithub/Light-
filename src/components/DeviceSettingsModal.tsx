import { useEffect, useState } from 'react';
import { ChevronDown, ChevronUp, Link2, Link2Off, Trash2, X } from 'lucide-react';
import type {
  IdealBrightnessMode,
  LedStrip,
  ProtocolId,
  RGB,
  RgbOrder,
  WhiteBalance,
} from '../types';
import { ALL_PROTOCOL_IDS, IDEAL_MULT_EFFECTS, PROTOCOL_SPECS } from '../protocols/encoders';
import { getStripCapabilities, isVirtualStrip } from '../drivers/registry';
import { DEFAULT_WHITE_BALANCE, RGB_ORDERS, sanitizeWhiteBalance } from '../utils/color';
import { IDEAL_MULT_LABELS, useLanguage } from '../i18n';
import { useEscapeKey } from '../hooks/useEscapeKey';

export type IdealTestVariant =
  | 't1-on'
  | 't2-on'
  | 't1-red'
  | 't2-red'
  | 't2-brt-byte7'
  | 't2-brt-rgb'
  | 't2-brt-light'
  | 't2-brt-byte15'
  | 't2-mult-0'
  | 't2-mult-1'
  | 't2-mult-2'
  | 't2-mult-3'
  | 't2-mult-4'
  | 't2-mult-5'
  | 't2-mult-6'
  | 't2-mult-7'
  | 't2-mult-8'
  | 't2-mult-9';

interface DeviceSettingsModalProps {
  strip: LedStrip | null;
  isReconnecting: boolean;
  onClose: () => void;
  onRename: (id: string, name: string) => void;
  onUpdateRoom: (id: string, room: string) => void;
  onUpdateProtocol: (id: string, protocol: ProtocolId) => void;
  onUpdateRgbOrder: (id: string, rgbOrder: RgbOrder) => void;
  onUpdateWhiteBalance: (id: string, wb: WhiteBalance) => void;
  onTestChannelColor: (strip: LedStrip, color: RGB, label: string) => Promise<void>;
  onUpdateIdealBrightnessMode: (id: string, mode: IdealBrightnessMode) => void;
  onUpdateAutoRestore: (id: string, enabled: boolean) => void;
  onReconnect: (strip: LedStrip) => Promise<void>;
  onDisconnect: (id: string) => void;
  onRemove: (id: string) => void;
  onTestIdealCommand: (strip: LedStrip, variant: IdealTestVariant) => Promise<void>;
}

const CHANNEL_TEST_COLORS: ReadonlyArray<{ ru: string; en: string; rgb: RGB; dotClass: string }> = [
  { ru: 'Красный', en: 'Red', rgb: { r: 255, g: 0, b: 0 }, dotClass: 'bg-rose-500' },
  { ru: 'Зелёный', en: 'Green', rgb: { r: 0, g: 255, b: 0 }, dotClass: 'bg-emerald-500' },
  { ru: 'Синий', en: 'Blue', rgb: { r: 0, g: 0, b: 255 }, dotClass: 'bg-blue-500' },
];

export function DeviceSettingsModal({
  strip,
  isReconnecting,
  onClose,
  onRename,
  onUpdateRoom,
  onUpdateProtocol,
  onUpdateRgbOrder,
  onUpdateWhiteBalance,
  onTestChannelColor,
  onUpdateIdealBrightnessMode,
  onUpdateAutoRestore,
  onReconnect,
  onDisconnect,
  onRemove,
  onTestIdealCommand,
}: DeviceSettingsModalProps) {
  const { lang, t } = useLanguage();
  const [showIdealDiag, setShowIdealDiag] = useState(false);
  const [showWhiteBalance, setShowWhiteBalance] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEscapeKey(Boolean(strip), onClose);

  useEffect(() => {
    setConfirmDelete(false);
  }, [strip?.id]);

  if (!strip) return null;

  const isWifi = strip.connectionType === 'wifi';
  const isVirtual = isVirtualStrip(strip);
  const caps = getStripCapabilities(strip);
  const isIdeal = !isWifi && (strip.protocol === 'ideal-t1' || strip.protocol === 'ideal-t2');
  const currentOrder: RgbOrder = strip.rgbOrder ?? 'RGB';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 dark:bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="device-settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sh-card w-full max-w-md rounded-3xl p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="device-settings-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {t('Настройки ленты', 'Strip settings')}
            </h2>
            {isWifi ? (
              <p className="mt-0.5 text-xs font-mono text-sky-600 dark:text-sky-300/90 break-all">
                WLED{strip.wifiVersion ? ` v${strip.wifiVersion}` : ''}
                {strip.wifiLedCount ? ` · ${strip.wifiLedCount} LED` : ''}
                {strip.wifiUrl ? ` · ${strip.wifiUrl}` : ''}
              </p>
            ) : (
              strip.bleDeviceName && (
                <p className="mt-0.5 text-xs font-mono text-slate-500">
                  Bluetooth: {strip.bleDeviceName}
                </p>
              )
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Закрыть', 'Close')}
            className="p-2 -mr-2 -mt-1 rounded-xl text-slate-500 hover:text-slate-900 hover:bg-slate-900/[0.06] dark:text-slate-400 dark:hover:text-slate-100 dark:hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">{t('Название', 'Name')}</span>
            <input
              type="text"
              value={strip.name}
              onChange={(e) => onRename(strip.id, e.target.value)}
              placeholder={t('Например, Потолок', 'e.g. Ceiling')}
              className="w-full rounded-xl border border-slate-900/12 dark:border-white/[0.1] bg-slate-100/80 dark:bg-[#0B0D12] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:border-amber-500/50 dark:focus:border-white/30 focus:outline-none"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
              {t('Комната или зона', 'Room or zone')}
            </span>
            <input
              type="text"
              value={strip.room}
              onChange={(e) => onUpdateRoom(strip.id, e.target.value)}
              placeholder={t('Например, Спальня', 'e.g. Bedroom')}
              className="w-full rounded-xl border border-slate-900/12 dark:border-white/[0.1] bg-slate-100/80 dark:bg-[#0B0D12] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:border-amber-500/50 dark:focus:border-white/30 focus:outline-none"
            />
          </label>

          {!isWifi && (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t(
                  'Тип контроллера (если лента не реагирует — попробуйте другой)',
                  'Controller protocol (try another if strip does not respond)',
                )}
              </span>
              <select
                value={strip.protocol}
                onChange={(e) => onUpdateProtocol(strip.id, e.target.value as ProtocolId)}
                className="w-full rounded-xl border border-slate-900/12 dark:border-white/[0.1] bg-slate-100/80 dark:bg-[#0B0D12] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-amber-500/50 dark:focus:border-white/30 focus:outline-none"
              >
                {ALL_PROTOCOL_IDS.map((pid) => (
                  <option key={pid} value={pid}>
                    {PROTOCOL_SPECS[pid].name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {/* RGB Channel Order selector + quick visual check (only where driver supports it) */}
          {caps.rgbOrder ? (
            <div className="sh-inset space-y-2 rounded-2xl p-3.5">
              <label className="block space-y-1.5">
                <span className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t('Порядок каналов RGB', 'RGB channel order')}
                </span>
                <select
                  value={currentOrder}
                  onChange={(e) => onUpdateRgbOrder(strip.id, e.target.value as RgbOrder)}
                  className="w-full rounded-xl border border-slate-900/12 dark:border-white/[0.1] bg-white dark:bg-[#0B0D12] px-3 py-2 font-mono text-xs text-slate-900 dark:text-slate-100 focus:border-amber-500/50 dark:focus:border-white/30 focus:outline-none"
                >
                  {RGB_ORDERS.map((order) => (
                    <option key={order} value={order}>
                      {order === 'RGB' ? t('RGB (стандарт)', 'RGB (default)') : order}
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-[11px] leading-relaxed text-slate-500">
                {t(
                  'Если красный, зелёный и синий перепутаны на самой ленте — проверьте кнопками ниже и подберите порядок.',
                  'If red, green, and blue are swapped on the strip, test below and choose the matching order.',
                )}
              </p>
              <div className="grid grid-cols-3 gap-1.5">
                {CHANNEL_TEST_COLORS.map((tc) => {
                  const label = lang === 'en' ? tc.en : tc.ru;
                  return (
                    <button
                      key={tc.ru}
                      type="button"
                      onClick={() => void onTestChannelColor(strip, tc.rgb, label)}
                      className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium bg-slate-900/[0.06] text-slate-800 hover:bg-slate-900/[0.12] dark:bg-white/[0.06] dark:text-slate-200 dark:hover:bg-white/[0.12] transition-colors"
                    >
                      <span className={`w-2 h-2 rounded-full ${tc.dotClass}`} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            isWifi && (
              <div className="sh-inset rounded-2xl px-3.5 py-2.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
                {t(
                  'Порядок каналов RGB/RGBW и число светодиодов настраиваются в самой прошивке WLED (LED Preferences).',
                  'RGB/RGBW channel order and LED count are configured directly inside WLED firmware (LED Preferences).',
                )}
              </div>
            )
          )}

          {/* White Balance Calibration */}
          {(() => {
            const wb = sanitizeWhiteBalance(strip.whiteBalance);
            const isCustomWb = wb.r !== 1 || wb.g !== 1 || wb.b !== 1;
            const channels: ReadonlyArray<{ key: 'r' | 'g' | 'b'; label: string; color: string }> = [
              { key: 'r', label: t('Красный (R)', 'Red (R)'), color: '#FB7185' },
              { key: 'g', label: t('Зелёный (G)', 'Green (G)'), color: '#34D399' },
              { key: 'b', label: t('Синий (B)', 'Blue (B)'), color: '#60A5FA' },
            ];
            return (
              <div className="sh-inset rounded-2xl overflow-hidden">
                <button
                  type="button"
                  aria-expanded={showWhiteBalance}
                  onClick={() => setShowWhiteBalance((v) => !v)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-900/[0.04] dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/[0.03] transition-colors"
                >
                  <span>
                    {t('Калибровка баланса белого', 'White balance calibration')}
                    {isCustomWb && (
                      <span className="ml-2 font-mono text-[10px] text-sky-600 dark:text-sky-300">
                        {Math.round(wb.r * 100)}/{Math.round(wb.g * 100)}/{Math.round(wb.b * 100)}%
                      </span>
                    )}
                  </span>
                  {showWhiteBalance ? (
                    <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                  ) : (
                    <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                  )}
                </button>
                {showWhiteBalance && (
                  <div className="px-3.5 pb-3.5 pt-2 space-y-3 border-t border-slate-900/[0.08] dark:border-white/[0.06]">
                    <p className="text-[11px] leading-relaxed text-slate-500">
                      {t(
                        'Если белый цвет отдаёт синим или зелёным — приглушите лишний канал отдельно для этой ленты.',
                        'If white looks too blue or green, tone down the dominant channel for this strip.',
                      )}
                    </p>
                    <div className="space-y-2.5">
                      {channels.map((ch) => {
                        const pct = Math.round(wb[ch.key] * 100);
                        return (
                          <div key={ch.key} className="space-y-1">
                            <div className="flex items-center justify-between text-[11px]">
                              <span className="text-slate-700 dark:text-slate-300">{ch.label}</span>
                              <span className="font-mono text-slate-600 dark:text-slate-400 tabular-nums">{pct}%</span>
                            </div>
                            <input
                              type="range"
                              min={40}
                              max={100}
                              value={pct}
                              onChange={(e) => {
                                const next = { ...wb, [ch.key]: Number(e.target.value) / 100 };
                                onUpdateWhiteBalance(strip.id, next);
                              }}
                              className="studio-slider w-full"
                              style={{
                                background: `linear-gradient(90deg, var(--slider-track) 0%, ${ch.color} ${pct}%, var(--slider-track) ${pct}%)`,
                              }}
                            />
                          </div>
                        );
                      })}
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() =>
                          void onTestChannelColor(
                            strip,
                            { r: 255, g: 255, b: 255 },
                            t('Белый (калибровка)', 'White (calibrated)'),
                          )
                        }
                        className="px-3 py-1.5 rounded-xl text-[11px] font-medium bg-slate-900/[0.08] text-slate-900 hover:bg-slate-900/[0.14] dark:bg-white/[0.08] dark:text-slate-100 dark:hover:bg-white/[0.14] transition-colors"
                      >
                        {t('Проверить белый', 'Test white')}
                      </button>
                      <button
                        type="button"
                        disabled={!isCustomWb}
                        onClick={() => onUpdateWhiteBalance(strip.id, { ...DEFAULT_WHITE_BALANCE })}
                        className="px-2.5 py-1.5 rounded-xl text-[11px] font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 disabled:opacity-40 transition-colors"
                      >
                        {t('Сбросить (100%)', 'Reset (100%)')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {!isWifi && strip.protocol === 'ideal-t2' && (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                {t('Способ регулировки яркости (ideal LED+ T2)', 'Brightness mode (ideal LED+ T2)')}
              </span>
              <select
                value={strip.idealBrightnessMode ?? 'light'}
                onChange={(e) =>
                  onUpdateIdealBrightnessMode(strip.id, e.target.value as IdealBrightnessMode)
                }
                className="w-full rounded-xl border border-slate-900/12 dark:border-white/[0.1] bg-slate-100/80 dark:bg-[#0B0D12] px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:border-amber-500/50 dark:focus:border-white/30 focus:outline-none"
              >
                <option value="light">{t('Отдельная команда LIGHT (рекомендуется)', 'Separate LIGHT command (recommended)')}</option>
                <option value="byte7">{t('SGLS: байт 7', 'SGLS: byte 7')}</option>
                <option value="rgb">{t('SGLS: масштабировать RGB', 'SGLS: scale RGB')}</option>
                <option value="byte15">{t('SGLS: байт 15 (вместо насыщенности)', 'SGLS: byte 15')}</option>
              </select>
            </label>
          )}

          <label className="sh-inset flex items-start gap-3 rounded-2xl p-3.5 cursor-pointer hover:border-slate-900/20 dark:hover:border-white/[0.16] transition-colors select-none">
            <input
              type="checkbox"
              checked={strip.autoRestoreOnConnect !== false}
              onChange={(e) => onUpdateAutoRestore(strip.id, e.target.checked)}
              className="mt-0.5 rounded border-slate-400 dark:border-white/25 bg-white dark:bg-[#0B0D12] accent-amber-500 dark:accent-slate-100 w-4 h-4 shrink-0"
            />
            <span className="space-y-0.5">
              <span className="block text-xs font-medium text-slate-800 dark:text-slate-200">
                {t('Автовосстановление режима при подключении', 'Auto-restore mode on reconnect')}
              </span>
              <span className="block text-[11px] leading-relaxed text-slate-500">
                {t(
                  'При повторном подключении сразу отправлять сохранённый цвет, яркость, эффект и скорость.',
                  'Automatically re-send saved power, color, brightness, effect, and speed when reconnecting.',
                )}
              </span>
            </span>
          </label>

          {!isWifi && (strip.serviceUuid || strip.characteristicUuid) && (
            <div className="sh-inset rounded-xl p-3 space-y-1 text-[11px] font-mono text-slate-600 dark:text-slate-400 break-all">
              {strip.serviceUuid && <div>Service: {strip.serviceUuid}</div>}
              {strip.characteristicUuid && <div>Write: {strip.characteristicUuid}</div>}
            </div>
          )}

          {/* Collapsible ideal LED+ diagnostic section */}
          {isIdeal && (
            <div className="sh-inset rounded-2xl overflow-hidden">
              <button
                type="button"
                aria-expanded={showIdealDiag}
                onClick={() => setShowIdealDiag((v) => !v)}
                className="w-full px-3.5 py-2.5 flex items-center justify-between gap-2 text-xs font-medium text-slate-700 hover:text-slate-900 hover:bg-slate-900/[0.04] dark:text-slate-300 dark:hover:text-white dark:hover:bg-white/[0.03] transition-colors"
              >
                <span>{t('Диагностика прошивки ideal LED+', 'ideal LED+ firmware diagnostics')}</span>
                {showIdealDiag ? (
                  <ChevronUp className="w-4 h-4 text-slate-500 shrink-0" />
                ) : (
                  <ChevronDown className="w-4 h-4 text-slate-500 shrink-0" />
                )}
              </button>

              {showIdealDiag && (
                <div className="px-3.5 pb-3.5 pt-1 space-y-3 border-t border-slate-900/[0.08] dark:border-white/[0.06]">
                  <p className="text-[11px] leading-relaxed text-slate-500">
                    {t(
                      'Если лента не откликается — нажмите кнопки ниже и выберите тип (T1 или T2), на который она сработала.',
                      'If the strip does not respond, try the buttons below and pick the variant (T1 or T2) that reacts.',
                    )}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void onTestIdealCommand(strip, 't2-on')}
                      className="px-2.5 py-2 rounded-xl text-xs font-medium bg-slate-900/[0.06] text-slate-800 hover:bg-slate-900/[0.12] dark:bg-white/[0.07] dark:text-slate-200 dark:hover:bg-white/[0.14] transition-colors"
                    >
                      {t('T2: Вкл (TURN)', 'T2: On (TURN)')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void onTestIdealCommand(strip, 't2-red')}
                      className="px-2.5 py-2 rounded-xl text-xs font-medium bg-slate-900/[0.06] text-slate-800 hover:bg-slate-900/[0.12] dark:bg-white/[0.07] dark:text-slate-200 dark:hover:bg-white/[0.14] transition-colors"
                    >
                      {t('T2: Красный (SGLS)', 'T2: Red (SGLS)')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void onTestIdealCommand(strip, 't1-on')}
                      className="px-2.5 py-2 rounded-xl text-xs font-medium bg-slate-900/[0.06] text-slate-800 hover:bg-slate-900/[0.12] dark:bg-white/[0.07] dark:text-slate-200 dark:hover:bg-white/[0.14] transition-colors"
                    >
                      {t('T1: Вкл (LEDON)', 'T1: On (LEDON)')}
                    </button>
                    <button
                      type="button"
                      onClick={() => void onTestIdealCommand(strip, 't1-red')}
                      className="px-2.5 py-2 rounded-xl text-xs font-medium bg-slate-900/[0.06] text-slate-800 hover:bg-slate-900/[0.12] dark:bg-white/[0.07] dark:text-slate-200 dark:hover:bg-white/[0.14] transition-colors"
                    >
                      {t('T1: Красный (COLO)', 'T1: Red (COLO)')}
                    </button>
                  </div>
                  <div className="pt-2 border-t border-slate-900/[0.08] dark:border-white/[0.06] space-y-2">
                    <p className="text-[11px] leading-relaxed text-slate-500">
                      {t(
                        'Проверка яркости 25%: выберите выше тот способ, на котором лента реально притухнет.',
                        'Brightness 25% test: pick the method above that visibly dims the strip.',
                      )}
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => void onTestIdealCommand(strip, 't2-brt-byte7')}
                        className="px-2.5 py-2 rounded-xl text-xs font-medium bg-slate-900/[0.06] text-slate-800 hover:bg-slate-900/[0.12] dark:bg-white/[0.07] dark:text-slate-200 dark:hover:bg-white/[0.14] transition-colors"
                      >
                        {t('25%: SGLS байт 7', '25%: SGLS byte 7')}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onTestIdealCommand(strip, 't2-brt-rgb')}
                        className="px-2.5 py-2 rounded-xl text-xs font-medium bg-slate-900/[0.06] text-slate-800 hover:bg-slate-900/[0.12] dark:bg-white/[0.07] dark:text-slate-200 dark:hover:bg-white/[0.14] transition-colors"
                      >
                        {t('25%: RGB-масштаб', '25%: RGB scale')}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onTestIdealCommand(strip, 't2-brt-light')}
                        className="px-2.5 py-2 rounded-xl text-xs font-medium bg-slate-900/[0.06] text-slate-800 hover:bg-slate-900/[0.12] dark:bg-white/[0.07] dark:text-slate-200 dark:hover:bg-white/[0.14] transition-colors"
                      >
                        {t('25%: Команда LIGHT', '25%: LIGHT cmd')}
                      </button>
                      <button
                        type="button"
                        onClick={() => void onTestIdealCommand(strip, 't2-brt-byte15')}
                        className="px-2.5 py-2 rounded-xl text-xs font-medium bg-slate-900/[0.06] text-slate-800 hover:bg-slate-900/[0.12] dark:bg-white/[0.07] dark:text-slate-200 dark:hover:bg-white/[0.14] transition-colors"
                      >
                        {t('25%: SGLS байт 15', '25%: SGLS byte 15')}
                      </button>
                    </div>
                  </div>
                  {strip.protocol === 'ideal-t2' && (
                    <div className="pt-2 border-t border-slate-900/[0.08] dark:border-white/[0.06] space-y-2">
                      <p className="text-[11px] leading-relaxed text-slate-500">
                        {t(
                          'Встроенные эффекты ideal LED+ T2 (MULT #0–#9). Для плавного кругового перехода — #9 Градиент.',
                          'Built-in ideal LED+ T2 modes (MULT #0–#9). Use #9 Gradient for smooth circular flow.',
                        )}
                      </p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {IDEAL_MULT_EFFECTS.map((eff) => {
                          const label =
                            lang === 'en'
                              ? (IDEAL_MULT_LABELS[eff.code]?.shortEn ?? eff.shortLabel)
                              : (IDEAL_MULT_LABELS[eff.code]?.shortRu ?? eff.shortLabel);
                          return (
                            <button
                              key={eff.code}
                              type="button"
                              onClick={() =>
                                void onTestIdealCommand(strip, `t2-mult-${eff.code}` as IdealTestVariant)
                              }
                              className={`px-2.5 py-2 rounded-xl text-xs font-medium text-left transition-colors tabular-nums ${
                                eff.code === 9
                                  ? 'bg-sky-500/15 text-sky-700 border border-sky-500/35 hover:bg-sky-500/25 dark:bg-sky-500/20 dark:text-sky-100 dark:border-sky-400/40 dark:hover:bg-sky-500/30'
                                  : 'bg-slate-900/[0.06] text-slate-800 hover:bg-slate-900/[0.12] dark:bg-white/[0.07] dark:text-slate-200 dark:hover:bg-white/[0.14]'
                              }`}
                            >
                              #{eff.code} {label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-slate-900/[0.08] dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          {!confirmDelete ? (
            <>
              {!isVirtual ? (
                strip.connected ? (
                  <button
                    type="button"
                    onClick={() => onDisconnect(strip.id)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-slate-700 bg-slate-900/[0.06] hover:bg-slate-900/[0.12] dark:text-slate-300 dark:bg-white/[0.06] dark:hover:bg-white/[0.1] transition-colors"
                  >
                    <Link2Off className="w-3.5 h-3.5" />
                    <span>{t('Отключить', 'Disconnect')}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={isReconnecting}
                    onClick={() => void onReconnect(strip)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-amber-800 bg-amber-500/15 hover:bg-amber-500/25 dark:text-amber-200 disabled:opacity-50 transition-colors"
                  >
                    <Link2 className="w-3.5 h-3.5" />
                    <span>
                      {isReconnecting
                        ? t('Проверка...', 'Linking...')
                        : isWifi
                          ? t('Проверить', 'Check')
                          : t('Подключить', 'Connect')}
                    </span>
                  </button>
                )
              ) : (
                <span className="text-xs text-sky-600 dark:text-sky-300/80">
                  {t('Виртуальное устройство', 'Virtual device')}
                </span>
              )}

              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium text-rose-600 hover:bg-rose-500/10 dark:text-rose-400 transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{t('Удалить', 'Remove')}</span>
              </button>
            </>
          ) : (
            <div className="w-full flex flex-wrap items-center justify-between gap-2 rounded-xl bg-rose-500/10 border border-rose-500/25 px-3 py-2">
              <span className="text-xs font-medium text-rose-700 dark:text-rose-200">
                {t('Точно удалить ленту?', 'Remove this strip?')}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="px-2.5 py-1.5 rounded-lg text-xs font-medium text-slate-700 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white transition-colors"
                >
                  {t('Отмена', 'Cancel')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onRemove(strip.id);
                    onClose();
                  }}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold bg-rose-500 text-white hover:bg-rose-400 transition-colors"
                >
                  {t('Удалить', 'Delete')}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
