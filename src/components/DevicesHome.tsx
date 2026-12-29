import { useState } from 'react';
import {
  AlertCircle,
  Bluetooth,
  BluetoothSearching,
  Copy,
  Check,
  Layers,
  Link2,
  Link2Off,
  Power,
  Search,
  Settings2,
} from 'lucide-react';
import type { LedStrip } from '../types';
import { PROTOCOL_SPECS } from '../protocols/encoders';
import {
  getBluetoothUnavailableReason,
  isEmbeddedIframe,
  isWebBluetoothSupported,
} from '../protocols/webBluetooth';
import { rgbCss } from '../utils/color';

interface DevicesHomeProps {
  strips: LedStrip[];
  isScanning: boolean;
  scanError: string | null;
  reconnectingId: string | null;
  onScan: () => Promise<void>;
  onOpenStrip: (id: string) => void;
  onOpenGroup: () => void;
  onTogglePower: (id: string) => void;
  onReconnect: (strip: LedStrip) => Promise<void>;
  onOpenSettings: (strip: LedStrip) => void;
  onDisconnectAll: () => void;
  onLoadDemo: () => void;
  onClearDemo: () => void;
}

export function DevicesHome({
  strips,
  isScanning,
  scanError,
  reconnectingId,
  onScan,
  onOpenStrip,
  onOpenGroup,
  onTogglePower,
  onReconnect,
  onOpenSettings,
  onDisconnectAll,
  onLoadDemo,
  onClearDemo,
}: DevicesHomeProps) {
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);

  const bleSupported = isWebBluetoothSupported();
  const bleReason = getBluetoothUnavailableReason();
  const embedded = isEmbeddedIframe();
  const hasDemo = strips.some((s) => s.connectionType === 'virtual');

  const filtered = query.trim()
    ? strips.filter((s) => {
        const q = query.trim().toLowerCase();
        return (
          s.name.toLowerCase().includes(q) ||
          s.room.toLowerCase().includes(q) ||
          PROTOCOL_SPECS[s.protocol].shortName.toLowerCase().includes(q)
        );
      })
    : strips;

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  // Empty state: ultra-clear app-style Bluetooth scan screen
  if (strips.length === 0) {
    return (
      <div className="max-w-xl mx-auto py-8 sm:py-16 flex flex-col items-center text-center space-y-8">
        <div className="relative flex items-center justify-center">
          {isScanning && (
            <>
              <span
                aria-hidden="true"
                className="absolute w-40 h-40 rounded-full border border-sky-400/35 animate-ping"
              />
              <span
                aria-hidden="true"
                className="absolute w-32 h-32 rounded-full border border-sky-400/25"
              />
            </>
          )}

          <button
            type="button"
            disabled={isScanning || !bleSupported}
            onClick={() => void onScan()}
            className="relative w-28 h-28 rounded-full border border-white/[0.16] bg-[#141923] hover:bg-[#1B2231] hover:border-white/[0.3] active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed transition-all flex flex-col items-center justify-center gap-2 shadow-[0_12px_40px_rgba(0,0,0,0.45)]"
            aria-label="Найти Bluetooth-ленты рядом"
          >
            {isScanning ? (
              <BluetoothSearching className="w-10 h-10 text-sky-400" />
            ) : (
              <Bluetooth className="w-10 h-10 text-slate-100" />
            )}
          </button>
        </div>

        <div className="space-y-2.5">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-slate-100 text-balance">
            {isScanning ? 'Ищем ленты рядом...' : 'Найдите ваши LED-ленты'}
          </h1>
          <p className="text-sm sm:text-base text-slate-400 leading-relaxed max-w-md mx-auto">
            Включите ленту, полностью закройте родные приложения и другие вкладки с пультом (пока лента подключена к ним, она невидима для поиска), включите Bluetooth и «Устройства поблизости».
          </p>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto">
          <button
            type="button"
            disabled={isScanning || !bleSupported}
            onClick={() => void onScan()}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-7 py-3 rounded-xl text-sm font-semibold bg-slate-100 text-[#0B0D12] hover:bg-white disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
          >
            <BluetoothSearching className="w-4 h-4" />
            <span>{isScanning ? 'Открыт список Bluetooth...' : 'Найти ленту'}</span>
          </button>

          <button
            type="button"
            onClick={onLoadDemo}
            className="w-full sm:w-auto px-6 py-3 rounded-xl text-sm font-medium text-slate-300 border border-white/[0.1] bg-[#12151D] hover:bg-[#191E2A] hover:text-white transition-colors whitespace-nowrap"
          >
            Попробовать демо
          </button>
        </div>

        {(scanError || !bleSupported) && (
          <div className="w-full rounded-2xl border border-amber-400/25 bg-amber-500/10 p-4 text-left space-y-3">
            <div className="flex items-start gap-3 text-sm text-amber-100">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-amber-400" />
              <p className="leading-relaxed">{scanError || bleReason}</p>
            </div>
            <div className="flex items-center gap-3 pl-7">
              <button
                type="button"
                onClick={() => void handleCopyUrl()}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-200 hover:text-white transition-colors"
              >
                {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copied ? 'Ссылка скопирована' : 'Скопировать ссылку'}</span>
              </button>
            </div>
          </div>
        )}

        {embedded && bleSupported && !scanError && (
          <div className="w-full rounded-2xl border border-white/[0.08] bg-[#12151D] p-4 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-400 leading-relaxed">
              Если браузер не покажет окно Bluetooth внутри предпросмотра — откройте ссылку в отдельной вкладке Chrome/Edge (или Bluefy на iOS).
            </p>
            <button
              type="button"
              onClick={() => void handleCopyUrl()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-200 bg-white/[0.06] hover:bg-white/[0.1] transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Готово' : 'Копировать ссылку'}</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  // Populated Devices Screen (like Lotus Lantern / ideal LED+ home grid)
  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
            Мои устройства
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Нажмите на ленту, чтобы настроить её отдельно, или откройте управление группой.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {strips.some((s) => s.connectionType === 'ble' && s.connected) && (
            <button
              type="button"
              onClick={onDisconnectAll}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium border border-white/[0.12] bg-[#12151D] text-slate-300 hover:bg-[#191E2A] hover:text-white transition-colors whitespace-nowrap"
            >
              <Link2Off className="w-4 h-4" />
              <span>Отключить все</span>
            </button>
          )}
          {strips.length >= 2 && (
            <button
              type="button"
              onClick={onOpenGroup}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border border-white/[0.12] bg-[#12151D] text-slate-200 hover:bg-[#191E2A] hover:text-white transition-colors whitespace-nowrap"
            >
              <Layers className="w-4 h-4" />
              <span>Группой ({strips.length})</span>
            </button>
          )}
          <button
            type="button"
            disabled={isScanning}
            onClick={() => void onScan()}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-slate-100 text-[#0B0D12] hover:bg-white disabled:opacity-50 transition-colors whitespace-nowrap"
          >
            {isScanning ? (
              <BluetoothSearching className="w-4 h-4" />
            ) : (
              <Bluetooth className="w-4 h-4" />
            )}
            <span>{isScanning ? 'Поиск...' : 'Найти ещё'}</span>
          </button>
        </div>
      </div>

      {scanError && (
        <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm text-amber-100">
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-amber-400" />
            <p>{scanError}</p>
          </div>
          <button
            type="button"
            onClick={() => void handleCopyUrl()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-amber-100 bg-white/[0.08] hover:bg-white/[0.14] transition-colors whitespace-nowrap shrink-0"
          >
            {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
            <span>{copied ? 'Скопировано' : 'Копировать ссылку'}</span>
          </button>
        </div>
      )}

      {strips.length >= 5 && (
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Поиск по названию или комнате"
            className="w-full rounded-xl border border-white/[0.08] bg-[#12151D] pl-9 pr-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-white/25 focus:outline-none"
          />
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {filtered.map((strip) => {
          const spec = PROTOCOL_SPECS[strip.protocol];
          const isBleOffline = strip.connectionType === 'ble' && !strip.connected;
          const isBusy = reconnectingId === strip.id;

          return (
            <div
              key={strip.id}
              className="rounded-2xl border border-white/[0.08] bg-[#12151D] hover:border-white/[0.18] transition-colors p-5 flex flex-col justify-between gap-4"
            >
              <div className="flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onOpenStrip(strip.id)}
                  className="flex items-center gap-3.5 text-left min-w-0 flex-1 focus-visible:outline-none"
                >
                  {/* Color lamp circle reflecting real strip state */}
                  <span
                    className="w-11 h-11 rounded-full shrink-0 border border-white/15 transition-all"
                    style={{
                      background: strip.power
                        ? strip.effect === 'rainbow' || strip.effect === 'rainbow-wave' || strip.effect === 'spectrum-flow'
                          ? 'conic-gradient(#FF3B5C, #FF9F1C, #2DD881, #22B8CF, #5C6BFF, #E03CC4, #FF3B5C)'
                          : rgbCss(strip.color)
                        : '#1A1F2B',
                      opacity: strip.power ? 0.35 + (strip.brightness / 100) * 0.65 : 0.7,
                      boxShadow: strip.power
                        ? `0 0 22px ${rgbCss(strip.color, 0.32)}`
                        : 'none',
                    }}
                  />
                  <div className="min-w-0">
                    <div className="text-base font-semibold text-slate-100 truncate">
                      {strip.name}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-400 flex flex-wrap items-center gap-x-1.5">
                      <span>{spec.shortName}</span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span className={isBleOffline ? 'text-amber-400' : undefined}>
                        {strip.connectionType === 'virtual'
                          ? 'Демо'
                          : strip.connected
                            ? 'Подключено'
                            : 'Не в сети'}
                      </span>
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onTogglePower(strip.id)}
                  aria-label={strip.power ? `Выключить ${strip.name}` : `Включить ${strip.name}`}
                  className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                    strip.power
                      ? 'bg-white/[0.12] border-white/[0.2] text-white'
                      : 'bg-[#0B0D12] border-white/[0.08] text-slate-500 hover:text-slate-200'
                  }`}
                >
                  <Power
                    className="w-4 h-4"
                    style={strip.power ? { color: rgbCss(strip.color) } : undefined}
                  />
                </button>
              </div>

              <div className="pt-3 border-t border-white/[0.06] flex items-center justify-between gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => onOpenStrip(strip.id)}
                  className="text-slate-300 hover:text-white font-medium transition-colors"
                >
                  Настроить →
                </button>

                <div className="flex items-center gap-2">
                  {isBleOffline && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void onReconnect(strip)}
                      className="inline-flex items-center gap-1 text-amber-300 hover:text-amber-200 disabled:opacity-50 font-medium transition-colors"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>{isBusy ? 'Связь...' : 'Подключить'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenSettings(strip)}
                    aria-label={`Настройки ${strip.name}`}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-slate-200 hover:bg-white/[0.06] transition-colors"
                  >
                    <Settings2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}

        {/* Add-another card, just like real LED apps */}
        <button
          type="button"
          disabled={isScanning}
          onClick={() => void onScan()}
          className="rounded-2xl border border-dashed border-white/[0.14] hover:border-white/[0.3] bg-transparent hover:bg-white/[0.02] p-5 min-h-[132px] flex flex-col items-center justify-center gap-2 text-slate-400 hover:text-slate-100 disabled:opacity-50 transition-colors"
        >
          {isScanning ? (
            <BluetoothSearching className="w-6 h-6 text-sky-400" />
          ) : (
            <Bluetooth className="w-6 h-6" />
          )}
          <span className="text-sm font-medium">
            {isScanning ? 'Открыт поиск...' : 'Добавить ещё ленту'}
          </span>
        </button>
      </div>

      {hasDemo && (
        <div className="pt-2 flex items-center justify-between gap-4 text-xs text-slate-500">
          <span>В списке есть демо-ленты для проверки интерфейса.</span>
          <button
            type="button"
            onClick={onClearDemo}
            className="text-slate-300 hover:text-white underline-offset-4 hover:underline whitespace-nowrap"
          >
            Убрать демо-ленты
          </button>
        </div>
      )}
    </div>
  );
}
