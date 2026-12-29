import { Link2, Link2Off, Trash2, X } from 'lucide-react';
import type { IdealBrightnessMode, LedStrip, ProtocolId } from '../types';
import { ALL_PROTOCOL_IDS, IDEAL_MULT_EFFECTS, PROTOCOL_SPECS } from '../protocols/encoders';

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
  onUpdateIdealBrightnessMode: (id: string, mode: IdealBrightnessMode) => void;
  onReconnect: (strip: LedStrip) => Promise<void>;
  onDisconnect: (id: string) => void;
  onRemove: (id: string) => void;
  onTestIdealCommand: (strip: LedStrip, variant: IdealTestVariant) => Promise<void>;
}

export function DeviceSettingsModal({
  strip,
  isReconnecting,
  onClose,
  onRename,
  onUpdateRoom,
  onUpdateProtocol,
  onUpdateIdealBrightnessMode,
  onReconnect,
  onDisconnect,
  onRemove,
  onTestIdealCommand,
}: DeviceSettingsModalProps) {
  if (!strip) return null;

  const isIdeal = strip.protocol === 'ideal-t1' || strip.protocol === 'ideal-t2';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="device-settings-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-white/[0.1] bg-[#12151D] p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 id="device-settings-title" className="text-lg font-semibold text-slate-100">
              Настройки ленты
            </h2>
            {strip.bleDeviceName && (
              <p className="mt-0.5 text-xs font-mono text-slate-500">
                Bluetooth: {strip.bleDeviceName}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="p-2 -mr-2 -mt-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="space-y-4">
          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-400">Название</span>
            <input
              type="text"
              value={strip.name}
              onChange={(e) => onRename(strip.id, e.target.value)}
              placeholder="Например, Потолок"
              className="w-full rounded-xl border border-white/[0.1] bg-[#0B0D12] px-3.5 py-2.5 text-sm text-slate-100 focus:border-white/30 focus:outline-none"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-400">Комната или зона</span>
            <input
              type="text"
              value={strip.room}
              onChange={(e) => onUpdateRoom(strip.id, e.target.value)}
              placeholder="Например, Спальня"
              className="w-full rounded-xl border border-white/[0.1] bg-[#0B0D12] px-3.5 py-2.5 text-sm text-slate-100 focus:border-white/30 focus:outline-none"
            />
          </label>

          <label className="block space-y-1.5">
            <span className="text-xs font-medium text-slate-400">
              Тип контроллера (если лента не реагирует — попробуйте другой)
            </span>
            <select
              value={strip.protocol}
              onChange={(e) => onUpdateProtocol(strip.id, e.target.value as ProtocolId)}
              className="w-full rounded-xl border border-white/[0.1] bg-[#0B0D12] px-3.5 py-2.5 text-sm text-slate-100 focus:border-white/30 focus:outline-none"
            >
              {ALL_PROTOCOL_IDS.map((pid) => (
                <option key={pid} value={pid}>
                  {PROTOCOL_SPECS[pid].name}
                </option>
              ))}
            </select>
          </label>

          {strip.protocol === 'ideal-t2' && (
            <label className="block space-y-1.5">
              <span className="text-xs font-medium text-slate-400">
                Способ регулировки яркости (ideal LED+ T2)
              </span>
              <select
                value={strip.idealBrightnessMode ?? 'light'}
                onChange={(e) =>
                  onUpdateIdealBrightnessMode(strip.id, e.target.value as IdealBrightnessMode)
                }
                className="w-full rounded-xl border border-white/[0.1] bg-[#0B0D12] px-3.5 py-2.5 text-sm text-slate-100 focus:border-white/30 focus:outline-none"
              >
                <option value="light">Отдельная команда LIGHT (рекомендуется)</option>
                <option value="byte7">SGLS: байт 7</option>
                <option value="rgb">SGLS: масштабировать RGB</option>
                <option value="byte15">SGLS: байт 15 (вместо насыщенности)</option>
              </select>
            </label>
          )}

          {(strip.serviceUuid || strip.characteristicUuid) && (
            <div className="rounded-xl border border-white/[0.06] bg-[#0B0D12] p-3 space-y-1 text-[11px] font-mono text-slate-400 break-all">
              {strip.serviceUuid && <div>Service: {strip.serviceUuid}</div>}
              {strip.characteristicUuid && <div>Write: {strip.characteristicUuid}</div>}
            </div>
          )}

          {isIdeal && (
            <div className="rounded-xl border border-white/[0.08] bg-[#0E1118] p-3.5 space-y-3">
              <div className="space-y-1">
                <div className="text-xs font-medium text-slate-300">
                  Быстрая проверка прошивки ideal LED+
                </div>
                <p className="text-[11px] leading-relaxed text-slate-500">
                  Если лента не откликается — нажмите кнопки ниже и выберите тип (T1 или T2), на который она сработала.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void onTestIdealCommand(strip, 't2-on')}
                  className="px-2.5 py-2 rounded-lg text-xs font-medium bg-white/[0.07] text-slate-200 hover:bg-white/[0.14] transition-colors"
                >
                  T2: Вкл (TURN)
                </button>
                <button
                  type="button"
                  onClick={() => void onTestIdealCommand(strip, 't2-red')}
                  className="px-2.5 py-2 rounded-lg text-xs font-medium bg-white/[0.07] text-slate-200 hover:bg-white/[0.14] transition-colors"
                >
                  T2: Красный (SGLS)
                </button>
                <button
                  type="button"
                  onClick={() => void onTestIdealCommand(strip, 't1-on')}
                  className="px-2.5 py-2 rounded-lg text-xs font-medium bg-white/[0.07] text-slate-200 hover:bg-white/[0.14] transition-colors"
                >
                  T1: Вкл (LEDON)
                </button>
                <button
                  type="button"
                  onClick={() => void onTestIdealCommand(strip, 't1-red')}
                  className="px-2.5 py-2 rounded-lg text-xs font-medium bg-white/[0.07] text-slate-200 hover:bg-white/[0.14] transition-colors"
                >
                  T1: Красный (COLO)
                </button>
              </div>
              <div className="pt-2 border-t border-white/[0.06] space-y-2">
                <p className="text-[11px] leading-relaxed text-slate-500">
                  Проверка яркости 25%: нажмите по очереди и выберите выше тот способ, на котором лента реально притухнет.
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void onTestIdealCommand(strip, 't2-brt-byte7')}
                    className="px-2.5 py-2 rounded-lg text-xs font-medium bg-white/[0.07] text-slate-200 hover:bg-white/[0.14] transition-colors"
                  >
                    25%: SGLS байт 7
                  </button>
                  <button
                    type="button"
                    onClick={() => void onTestIdealCommand(strip, 't2-brt-rgb')}
                    className="px-2.5 py-2 rounded-lg text-xs font-medium bg-white/[0.07] text-slate-200 hover:bg-white/[0.14] transition-colors"
                  >
                    25%: RGB-масштаб
                  </button>
                  <button
                    type="button"
                    onClick={() => void onTestIdealCommand(strip, 't2-brt-light')}
                    className="px-2.5 py-2 rounded-lg text-xs font-medium bg-white/[0.07] text-slate-200 hover:bg-white/[0.14] transition-colors"
                  >
                    25%: Команда LIGHT
                  </button>
                  <button
                    type="button"
                    onClick={() => void onTestIdealCommand(strip, 't2-brt-byte15')}
                    className="px-2.5 py-2 rounded-lg text-xs font-medium bg-white/[0.07] text-slate-200 hover:bg-white/[0.14] transition-colors"
                  >
                    25%: SGLS байт 15
                  </button>
                </div>
              </div>
              {strip.protocol === 'ideal-t2' && (
                <div className="pt-2 border-t border-white/[0.06] space-y-2">
                  <p className="text-[11px] leading-relaxed text-slate-500">
                    Встроенные эффекты ideal LED+ T2 (MULT #0–#9). Для плавного кругового перехода цвет за цветом — #9 Градиент.
                  </p>
                  <div className="grid grid-cols-2 gap-1.5">
                    {IDEAL_MULT_EFFECTS.map((eff) => (
                      <button
                        key={eff.code}
                        type="button"
                        onClick={() =>
                          void onTestIdealCommand(strip, `t2-mult-${eff.code}` as IdealTestVariant)
                        }
                        className={`px-2.5 py-2 rounded-lg text-xs font-medium text-left transition-colors tabular-nums ${
                          eff.code === 9
                            ? 'bg-sky-500/20 text-sky-100 border border-sky-400/40 hover:bg-sky-500/30'
                            : 'bg-white/[0.07] text-slate-200 hover:bg-white/[0.14]'
                        }`}
                      >
                        #{eff.code} {eff.shortLabel}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
          {strip.connectionType === 'ble' ? (
            strip.connected ? (
              <button
                type="button"
                onClick={() => onDisconnect(strip.id)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-slate-300 bg-white/[0.06] hover:bg-white/[0.1] transition-colors"
              >
                <Link2Off className="w-3.5 h-3.5" />
                <span>Отключить</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={isReconnecting}
                onClick={() => void onReconnect(strip)}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-amber-200 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-50 transition-colors"
              >
                <Link2 className="w-3.5 h-3.5" />
                <span>{isReconnecting ? 'Подключение...' : 'Подключить'}</span>
              </button>
            )
          ) : (
            <span className="text-xs text-slate-500">Демо-лента</span>
          )}

          <button
            type="button"
            onClick={() => {
              onRemove(strip.id);
              onClose();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-rose-400 hover:bg-rose-500/10 transition-colors"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Удалить</span>
          </button>
        </div>
      </div>
    </div>
  );
}
