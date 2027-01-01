import { memo, useState } from 'react';
import {
  AlertCircle,
  Bluetooth,
  BluetoothSearching,
  Copy,
  Check,
  Layers,
  Link2,
  Link2Off,
  Plus,
  Power,
  Search,
  Settings2,
  Wifi,
} from 'lucide-react';
import type { LedStrip } from '../types';
import { PROTOCOL_SPECS } from '../protocols/encoders';
import {
  getBluetoothUnavailableReason,
  isEmbeddedIframe,
  isWebBluetoothSupported,
} from '../protocols/webBluetooth';
import { isVirtualStrip } from '../drivers/registry';
import { rgbCss } from '../utils/color';
import { localizeDefaultText, useLanguage } from '../i18n';
import { IosBluefyBanner } from './IosBluefyBanner';

interface DevicesHomeProps {
  strips: LedStrip[];
  isScanning: boolean;
  scanError: string | null;
  reconnectingId: string | null;
  autoOpenLast: boolean;
  hapticsEnabled: boolean;
  keepAliveActive: boolean;
  onToggleAutoOpenLast: (enabled: boolean) => void;
  onToggleHapticsEnabled: (enabled: boolean) => void;
  onToggleKeepAliveActive: (enabled: boolean) => void;
  onScan: () => Promise<void>;
  onOpenAddWifi: () => void;
  onOpenAddManual: () => void;
  onOpenStrip: (id: string) => void;
  onOpenGroup: () => void;
  onOpenRoom: (room: string) => void;
  onTogglePower: (id: string) => void;
  onToggleRoomPower: (room: string, nextPower: boolean) => void;
  onRoomBrightnessChange: (room: string, brightness: number) => void;
  onTurnOffAll: () => void;
  onReconnect: (strip: LedStrip) => Promise<void>;
  onOpenSettings: (strip: LedStrip) => void;
  onDisconnectAll: () => void;
  onLoadDemo: () => void;
  onClearDemo: () => void;
}

export const DevicesHome = memo(function DevicesHome({
  strips,
  isScanning,
  scanError,
  reconnectingId,
  autoOpenLast,
  hapticsEnabled,
  keepAliveActive,
  onToggleAutoOpenLast,
  onToggleHapticsEnabled,
  onToggleKeepAliveActive,
  onScan,
  onOpenAddWifi,
  onOpenAddManual,
  onOpenStrip,
  onOpenGroup,
  onOpenRoom,
  onTogglePower,
  onToggleRoomPower,
  onRoomBrightnessChange,
  onTurnOffAll,
  onReconnect,
  onOpenSettings,
  onDisconnectAll,
  onLoadDemo,
  onClearDemo,
}: DevicesHomeProps) {
  const { lang, t } = useLanguage();
  const [query, setQuery] = useState('');
  const [selectedRoom, setSelectedRoom] = useState<string>('all');
  const [copied, setCopied] = useState(false);

  const bleSupported = isWebBluetoothSupported();
  const bleReason = getBluetoothUnavailableReason(lang);
  const embedded = isEmbeddedIframe();
  const hasDemo = strips.some(isVirtualStrip);
  const realCount = strips.filter((s) => !isVirtualStrip(s)).length;
  const anyOn = strips.some((s) => s.power);

  const rooms = Array.from(
    new Set(strips.map((s) => s.room.trim()).filter((r) => r.length > 0)),
  );
  const effectiveRoom = selectedRoom !== 'all' && !rooms.includes(selectedRoom) ? 'all' : selectedRoom;

  const filtered = strips.filter((s) => {
    if (effectiveRoom !== 'all' && s.room.trim() !== effectiveRoom) return false;
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return (
      s.name.toLowerCase().includes(q) ||
      s.room.toLowerCase().includes(q) ||
      PROTOCOL_SPECS[s.protocol].shortName.toLowerCase().includes(q)
    );
  });

  const realStrips = filtered.filter((s) => !isVirtualStrip(s));
  const virtualStrips = filtered.filter(isVirtualStrip);

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  // Empty state: clean Bluetooth scan screen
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
            aria-label={t('Найти Bluetooth-ленты рядом', 'Scan for nearby Bluetooth strips')}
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
            {isScanning ? t('Ищем ленты рядом...', 'Scanning for strips...') : t('Найдите ваши LED-ленты', 'Find your LED strips')}
          </h1>
          <p className="text-sm sm:text-base text-slate-400 leading-relaxed max-w-md mx-auto">
            {t(
              'Включите ленту, полностью закройте родные приложения и другие вкладки с пультом (пока лента подключена к ним, она невидима для поиска), включите Bluetooth и «Устройства поблизости».',
              'Power on your strip, close native apps and other controller tabs (a connected strip is hidden from scan), and enable Bluetooth & Nearby Devices.',
            )}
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
            <span>{isScanning ? t('Открыт список Bluetooth...', 'Bluetooth picker open...') : t('Найти ленту', 'Scan for strip')}</span>
          </button>

          <button
            type="button"
            onClick={onOpenAddWifi}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-medium text-sky-200 border border-sky-400/25 bg-sky-500/10 hover:bg-sky-500/20 hover:text-white transition-colors whitespace-nowrap"
          >
            <Wifi className="w-4 h-4" />
            <span>{t('Wi-Fi (WLED)', 'Wi-Fi (WLED)')}</span>
          </button>

          <button
            type="button"
            onClick={onOpenAddManual}
            className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl text-sm font-medium text-slate-200 border border-white/[0.14] bg-[#12151D] hover:bg-[#191E2A] hover:text-white transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{t('Добавить вручную', 'Add manually')}</span>
          </button>

          <button
            type="button"
            onClick={onLoadDemo}
            className="w-full sm:w-auto px-6 py-3 rounded-xl text-sm font-medium text-slate-300 border border-white/[0.1] bg-[#12151D] hover:bg-[#191E2A] hover:text-white transition-colors whitespace-nowrap"
          >
            {t('Попробовать демо', 'Try demo')}
          </button>
        </div>

        <IosBluefyBanner />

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
                <span>{copied ? t('Ссылка скопирована', 'Link copied') : t('Скопировать ссылку', 'Copy link')}</span>
              </button>
            </div>
          </div>
        )}

        {embedded && bleSupported && !scanError && (
          <div className="w-full rounded-2xl border border-white/[0.08] bg-[#12151D] p-4 text-left flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <p className="text-xs text-slate-400 leading-relaxed">
              {t(
                'Если браузер не покажет окно Bluetooth внутри предпросмотра — откройте ссылку в отдельной вкладке Chrome/Edge (или Bluefy на iOS).',
                'If the Bluetooth picker does not appear inside the preview frame, open this link in a standalone Chrome/Edge tab (or Bluefy on iOS).',
              )}
            </p>
            <button
              type="button"
              onClick={() => void handleCopyUrl()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-slate-200 bg-white/[0.06] hover:bg-white/[0.1] transition-colors whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? t('Готово', 'Done') : t('Копировать ссылку', 'Copy link')}</span>
            </button>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
            {t('Мои устройства', 'My devices')}
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            {t(
              'Нажмите на ленту, чтобы настроить её отдельно, или откройте управление группой.',
              'Tap a strip to control it individually, or open group mode.',
            )}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {anyOn && (
            <button
              type="button"
              onClick={onTurnOffAll}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium border border-white/[0.12] bg-[#12151D] text-slate-300 hover:bg-[#191E2A] hover:text-white transition-colors whitespace-nowrap"
            >
              <Power className="w-4 h-4 text-rose-400" />
              <span>{t('Выключить всё', 'All off')}</span>
            </button>
          )}
          {strips.some((s) => s.connectionType === 'ble' && s.connected) && (
            <button
              type="button"
              onClick={onDisconnectAll}
              className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-sm font-medium border border-white/[0.12] bg-[#12151D] text-slate-300 hover:bg-[#191E2A] hover:text-white transition-colors whitespace-nowrap"
            >
              <Link2Off className="w-4 h-4" />
              <span>{t('Отключить все', 'Disconnect all')}</span>
            </button>
          )}
          {strips.length >= 2 && (
            <button
              type="button"
              onClick={onOpenGroup}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border border-white/[0.12] bg-[#12151D] text-slate-200 hover:bg-[#191E2A] hover:text-white transition-colors whitespace-nowrap"
            >
              <Layers className="w-4 h-4" />
              <span>{t(`Группой (${strips.length})`, `Group (${strips.length})`)}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onOpenAddManual}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium border border-white/[0.14] bg-[#12151D] text-slate-200 hover:bg-[#191E2A] hover:text-white transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>{t('Вручную', 'Add manually')}</span>
          </button>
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
            <span>{isScanning ? t('Поиск...', 'Scanning...') : t('Найти ещё', 'Add strip')}</span>
          </button>
        </div>
      </div>

      <IosBluefyBanner />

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
            <span>{copied ? t('Скопировано', 'Copied') : t('Копировать ссылку', 'Copy link')}</span>
          </button>
        </div>
      )}

      {(rooms.length >= 1 && strips.length >= 2 || strips.length >= 5) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          {rooms.length >= 1 && strips.length >= 2 && (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setSelectedRoom('all')}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                  effectiveRoom === 'all'
                    ? 'bg-slate-100 border-slate-100 text-[#0B0D12]'
                    : 'bg-[#12151D] border-white/[0.08] text-slate-300 hover:border-white/[0.22]'
                }`}
              >
                {t('Все комнаты', 'All rooms')}
              </button>
              {rooms.map((room) => (
                <button
                  key={room}
                  type="button"
                  onClick={() => setSelectedRoom(room)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors whitespace-nowrap ${
                    effectiveRoom === room
                      ? 'bg-slate-100 border-slate-100 text-[#0B0D12]'
                      : 'bg-[#12151D] border-white/[0.08] text-slate-300 hover:border-white/[0.22]'
                  }`}
                >
                  {localizeDefaultText(room, lang)}
                </button>
              ))}
            </div>
          )}

          {strips.length >= 5 && (
            <div className="relative w-full sm:max-w-xs">
              <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-500" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('Поиск по названию или комнате', 'Search by name or room')}
                className="w-full rounded-xl border border-white/[0.08] bg-[#12151D] pl-9 pr-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-white/25 focus:outline-none"
              />
            </div>
          )}
        </div>
      )}

      {effectiveRoom !== 'all' && (() => {
        const roomStrips = strips.filter((s) => s.room.trim() === effectiveRoom);
        if (roomStrips.length === 0) return null;
        const roomAnyOn = roomStrips.some((s) => s.power);
        const avgBrightness = Math.round(
          roomStrips.reduce((sum, s) => sum + s.brightness, 0) / roomStrips.length,
        );
        const roomTransports = Array.from(
          new Set(
            roomStrips.map((s) =>
              s.connectionType === 'wifi'
                ? 'Wi-Fi'
                : s.connectionType === 'virtual'
                  ? t('Демо', 'Demo')
                  : 'BLE',
            ),
          ),
        );
        return (
          <div className="rounded-2xl border border-white/[0.08] bg-[#12151D] px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => onToggleRoomPower(effectiveRoom, !roomAnyOn)}
                className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-xs font-semibold border transition-colors whitespace-nowrap ${
                  roomAnyOn
                    ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-200 hover:bg-emerald-500/25'
                    : 'bg-[#0B0D12] border-white/[0.12] text-slate-300 hover:text-white'
                }`}
              >
                <Power className="w-3.5 h-3.5" />
                <span>
                  {localizeDefaultText(effectiveRoom, lang)}:{' '}
                  {roomAnyOn ? t('Выкл все', 'Turn off') : t('Вкл все', 'Turn on')}
                </span>
              </button>
              <button
                type="button"
                onClick={() => onOpenRoom(effectiveRoom)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-white/[0.1] bg-[#0B0D12] text-slate-200 hover:border-white/[0.25] hover:text-white transition-colors whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{t('Пульт комнаты', 'Room remote')}</span>
              </button>
              <span className="text-xs text-slate-500 tabular-nums whitespace-nowrap">
                {t(`${roomStrips.length} шт.`, `${roomStrips.length} strips`)}
                {roomTransports.length > 0 ? ` · ${roomTransports.join(' + ')}` : ''}
              </span>
            </div>

            <div className="flex items-center gap-3 sm:w-64">
              <span className="text-xs text-slate-400 whitespace-nowrap">
                {t('Яркость', 'Brightness')}
              </span>
              <input
                type="range"
                min={1}
                max={100}
                value={avgBrightness}
                onChange={(e) => onRoomBrightnessChange(effectiveRoom, Number(e.target.value))}
                aria-label={t(
                  `Яркость комнаты ${localizeDefaultText(effectiveRoom, 'ru')}`,
                  `Room brightness for ${localizeDefaultText(effectiveRoom, 'en')}`,
                )}
                className="studio-slider flex-1"
                style={{
                  background: `linear-gradient(90deg, #1E2430 0%, #94A3B8 ${avgBrightness}%, #1E2430 ${avgBrightness}%)`,
                }}
              />
              <span className="w-9 text-right font-mono text-xs text-slate-200 tabular-nums">
                {avgBrightness}%
              </span>
            </div>
          </div>
        );
      })()}

      {effectiveRoom === 'all' && rooms.length >= 2 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {rooms.map((room) => {
            const roomStrips = strips.filter((s) => s.room.trim() === room);
            const roomAnyOn = roomStrips.some((s) => s.power);
            const avgBrightness = Math.round(
              roomStrips.reduce((sum, s) => sum + s.brightness, 0) / Math.max(1, roomStrips.length),
            );
            const roomTransports = Array.from(
              new Set(
                roomStrips.map((s) =>
                  s.connectionType === 'wifi'
                    ? 'Wi-Fi'
                    : s.connectionType === 'virtual'
                      ? t('Демо', 'Demo')
                      : 'BLE',
                ),
              ),
            );
            return (
              <div
                key={`room-ctrl-${room}`}
                className="rounded-xl border border-white/[0.07] bg-[#10131A] px-4 py-3 flex items-center justify-between gap-3"
              >
                <button
                  type="button"
                  onClick={() => onOpenRoom(room)}
                  className="min-w-0 text-left flex-1 focus-visible:outline-none group"
                >
                  <div className="text-xs font-semibold text-slate-200 group-hover:text-white truncate">
                    {localizeDefaultText(room, lang)}
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums truncate">
                    {roomAnyOn
                      ? t(`Вкл · ${avgBrightness}%`, `On · ${avgBrightness}%`)
                      : t('Выключено', 'Off')}
                    {roomTransports.length > 0 ? ` · ${roomTransports.join(' + ')}` : ''}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => onToggleRoomPower(room, !roomAnyOn)}
                  aria-label={t(
                    `${roomAnyOn ? 'Выключить' : 'Включить'} комнату ${localizeDefaultText(room, 'ru')}`,
                    `${roomAnyOn ? 'Turn off' : 'Turn on'} room ${localizeDefaultText(room, 'en')}`,
                  )}
                  className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border transition-colors ${
                    roomAnyOn
                      ? 'bg-emerald-500/15 border-emerald-400/35 text-emerald-300'
                      : 'bg-[#0B0D12] border-white/[0.1] text-slate-500 hover:text-slate-200'
                  }`}
                >
                  <Power className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}
        </div>
      )}

      {(() => {
        const renderStripCard = (strip: LedStrip) => {
          const spec = PROTOCOL_SPECS[strip.protocol];
          const isDemo = isVirtualStrip(strip);
          const isWifi = strip.connectionType === 'wifi';
          const isOfflineReal = !isDemo && !strip.connected;
          const isBusy = reconnectingId === strip.id;

          return (
            <div
              key={strip.id}
              className={`rounded-2xl border transition-colors p-5 flex flex-col justify-between gap-4 ${
                isDemo
                  ? 'border-dashed border-sky-400/25 bg-[#10141D] hover:border-sky-400/45'
                  : 'border-white/[0.08] bg-[#12151D] hover:border-white/[0.18]'
              }`}
            >
              <div className="flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => onOpenStrip(strip.id)}
                  className="flex items-center gap-3.5 text-left min-w-0 flex-1 focus-visible:outline-none"
                >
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
                      {localizeDefaultText(strip.name, lang)}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-400 flex flex-wrap items-center gap-x-1.5">
                      {strip.room.trim() && (
                        <>
                          <span>{localizeDefaultText(strip.room.trim(), lang)}</span>
                          <span aria-hidden="true" className="text-slate-600">·</span>
                        </>
                      )}
                      <span>
                        {isWifi
                          ? `WLED${strip.wifiLedCount ? ` ${strip.wifiLedCount} LED` : ''}`
                          : spec.shortName}
                      </span>
                      <span aria-hidden="true" className="text-slate-600">·</span>
                      <span
                        className={
                          isDemo
                            ? 'text-sky-300'
                            : isOfflineReal
                              ? 'text-amber-400'
                              : 'text-emerald-300'
                        }
                      >
                        {isDemo
                          ? t('Виртуальное устройство', 'Virtual device')
                          : isWifi
                            ? strip.connected
                              ? t('Wi-Fi · В сети', 'Wi-Fi · Online')
                              : t('Wi-Fi · Не в сети', 'Wi-Fi · Offline')
                            : strip.connected
                              ? t('Bluetooth · В сети', 'Bluetooth · Online')
                              : t('Bluetooth · Не в сети', 'Bluetooth · Offline')}
                      </span>
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onTogglePower(strip.id)}
                  aria-label={
                    strip.power
                      ? t(`Выключить ${localizeDefaultText(strip.name, 'ru')}`, `Turn off ${localizeDefaultText(strip.name, 'en')}`)
                      : t(`Включить ${localizeDefaultText(strip.name, 'ru')}`, `Turn on ${localizeDefaultText(strip.name, 'en')}`)
                  }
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
                  {t('Настроить →', 'Control →')}
                </button>

                <div className="flex items-center gap-2">
                  {isOfflineReal && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void onReconnect(strip)}
                      className="inline-flex items-center gap-1 text-amber-300 hover:text-amber-200 disabled:opacity-50 font-medium transition-colors"
                    >
                      <Link2 className="w-3.5 h-3.5" />
                      <span>
                        {isBusy
                          ? t('Связь...', 'Linking...')
                          : isWifi
                            ? t('Проверить', 'Check')
                            : t('Подключить', 'Connect')}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onOpenSettings(strip)}
                    aria-label={t(`Настройки ${strip.name}`, `Settings for ${strip.name}`)}
                    className="p-1.5 rounded-lg text-slate-500 hover:text-slate-200 hover:bg-white/[0.06] transition-colors"
                  >
                    <Settings2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        };

        return (
          <div className="space-y-7">
            <section className="space-y-3" aria-label={t('Реальные устройства', 'Real devices')}>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                {t(`Реальные подключения (${realCount})`, `Real connections (${realCount})`)}
              </h2>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {realStrips.map(renderStripCard)}

                <div className="grid grid-cols-3 gap-2.5 min-h-[132px]">
                  <button
                    type="button"
                    disabled={isScanning}
                    onClick={() => void onScan()}
                    className="rounded-2xl border border-dashed border-white/[0.14] hover:border-white/[0.3] bg-transparent hover:bg-white/[0.02] p-3 flex flex-col items-center justify-center gap-2 text-slate-400 hover:text-slate-100 disabled:opacity-50 transition-colors text-center"
                  >
                    {isScanning ? (
                      <BluetoothSearching className="w-5 h-5 text-sky-400" />
                    ) : (
                      <Bluetooth className="w-5 h-5" />
                    )}
                    <span className="text-xs font-medium leading-tight">
                      {isScanning
                        ? t('Поиск...', 'Scanning...')
                        : t('Bluetooth', 'Bluetooth')}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenAddWifi}
                    className="rounded-2xl border border-dashed border-sky-400/25 hover:border-sky-400/50 bg-sky-500/[0.04] hover:bg-sky-500/[0.08] p-3 flex flex-col items-center justify-center gap-2 text-sky-300 hover:text-sky-100 transition-colors text-center"
                  >
                    <Wifi className="w-5 h-5" />
                    <span className="text-xs font-medium leading-tight">
                      {t('Wi-Fi WLED', 'Wi-Fi WLED')}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={onOpenAddManual}
                    className="rounded-2xl border border-dashed border-white/[0.14] hover:border-white/[0.3] bg-transparent hover:bg-white/[0.02] p-3 flex flex-col items-center justify-center gap-2 text-slate-300 hover:text-slate-100 transition-colors text-center"
                  >
                    <Plus className="w-5 h-5" />
                    <span className="text-xs font-medium leading-tight">
                      {t('Вручную', 'Manual')}
                    </span>
                  </button>
                </div>
              </div>
            </section>

            {virtualStrips.length > 0 && (
              <section
                className="space-y-3 pt-4 border-t border-white/[0.06]"
                aria-label={t('Демо-режим', 'Demo mode')}
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <h2 className="text-xs font-semibold uppercase tracking-wider text-sky-300">
                      {t(
                        `Демо-режим · Виртуальные устройства (${virtualStrips.length})`,
                        `Demo mode · Virtual devices (${virtualStrips.length})`,
                      )}
                    </h2>
                    <p className="text-xs text-slate-500">
                      {t(
                        'Используются для проверки эффектов и групп без физического контроллера.',
                        'Used to preview effects and groups without physical hardware.',
                      )}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={onClearDemo}
                    className="text-xs font-medium text-slate-300 hover:text-white underline-offset-4 hover:underline whitespace-nowrap"
                  >
                    {t('Выключить демо-режим', 'Turn off demo mode')}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  {virtualStrips.map(renderStripCard)}
                </div>
              </section>
            )}
          </div>
        );
      })()}

      <div className="pt-2 flex flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          <label className="inline-flex items-center gap-2 select-none cursor-pointer hover:text-slate-300 transition-colors">
            <input
              type="checkbox"
              checked={autoOpenLast}
              onChange={(e) => onToggleAutoOpenLast(e.target.checked)}
              className="rounded border-white/25 bg-[#0B0D12] accent-slate-100 w-3.5 h-3.5"
            />
            <span>
              {t(
                'Сразу открывать пульт последней ленты при входе',
                'Open last used strip automatically on launch',
              )}
            </span>
          </label>

          <label className="inline-flex items-center gap-2 select-none cursor-pointer hover:text-slate-300 transition-colors">
            <input
              type="checkbox"
              checked={hapticsEnabled}
              onChange={(e) => onToggleHapticsEnabled(e.target.checked)}
              className="rounded border-white/25 bg-[#0B0D12] accent-slate-100 w-3.5 h-3.5"
            />
            <span>{t('Вибрация при нажатиях', 'Haptic feedback')}</span>
          </label>

          <label className="inline-flex items-center gap-2 select-none cursor-pointer hover:text-slate-300 transition-colors">
            <input
              type="checkbox"
              checked={keepAliveActive}
              onChange={(e) => onToggleKeepAliveActive(e.target.checked)}
              className="rounded border-white/25 bg-[#0B0D12] accent-slate-100 w-3.5 h-3.5"
            />
            <span>
              {t(
                'Не отключать Bluetooth во время таймера, рассвета и перелива',
                'Keep Bluetooth alive during active timer, sunrise & flows',
              )}
            </span>
          </label>
        </div>

        {!hasDemo && realCount > 0 && (
          <button
            type="button"
            onClick={onLoadDemo}
            className="text-slate-400 hover:text-slate-200 underline-offset-4 hover:underline whitespace-nowrap"
          >
            {t('Включить демо-устройства', 'Add demo devices')}
          </button>
        )}
      </div>
    </div>
  );
});
