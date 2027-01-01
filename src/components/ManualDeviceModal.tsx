import { useState } from 'react';
import { Bluetooth, Layers, Plus, Wifi, X } from 'lucide-react';
import type { LedStrip, ProtocolId } from '../types';
import { PROTOCOL_SPECS } from '../protocols/encoders';
import { isMixedContentUrl, normalizeWledUrl } from '../drivers/wledClient';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { useLanguage } from '../i18n';

interface ManualDeviceModalProps {
  open: boolean;
  onClose: () => void;
  onAdd: (payload: {
    name: string;
    room: string;
    connectionType: LedStrip['connectionType'];
    protocol: ProtocolId;
    wifiUrl?: string;
  }) => void;
}

const PROTOCOL_OPTIONS: ProtocolId[] = ['lotus', 'magic', 'ideal-t1', 'ideal-t2', 'triones'];

export function ManualDeviceModal({ open, onClose, onAdd }: ManualDeviceModalProps) {
  const { t } = useLanguage();
  const [name, setName] = useState('');
  const [room, setRoom] = useState('');
  const [connectionType, setConnectionType] = useState<LedStrip['connectionType']>('ble');
  const [protocol, setProtocol] = useState<ProtocolId>('lotus');
  const [wifiAddress, setWifiAddress] = useState('');
  const [error, setError] = useState<string | null>(null);

  const resetAndClose = () => {
    setName('');
    setRoom('');
    setConnectionType('ble');
    setProtocol('lotus');
    setWifiAddress('');
    setError(null);
    onClose();
  };

  useEscapeKey(open, resetAndClose);

  if (!open) return null;

  const normalizedWifi = connectionType === 'wifi' ? normalizeWledUrl(wifiAddress) : null;
  const wifiMixedContent = normalizedWifi ? isMixedContentUrl(normalizedWifi) : false;

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) {
      setError(t('Введите название устройства.', 'Enter a device name.'));
      return;
    }
    if (connectionType === 'wifi' && !normalizedWifi) {
      setError(
        t('Введите корректный IP или URL WLED-контроллера.', 'Enter a valid WLED IP or URL.'),
      );
      return;
    }

    onAdd({
      name: cleanName,
      room:
        room.trim() ||
        (connectionType === 'wifi' ? 'Wi-Fi' : t('Комната', 'Room')),
      connectionType,
      protocol: connectionType === 'wifi' ? 'lotus' : protocol,
      wifiUrl: normalizedWifi ?? undefined,
    });
    resetAndClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 dark:bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manual-device-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) resetAndClose();
      }}
    >
      <div className="w-full max-w-md rounded-3xl sh-card p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Plus className="w-5 h-5 text-slate-900 dark:text-slate-100" />
            <div>
              <h2 id="manual-device-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {t('Добавить устройство', 'Add device')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t(
                  'Сохраните профиль ленты заранее — подключить её можно позже.',
                  'Save a strip profile now and pair or check it later.',
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={resetAndClose}
            aria-label={t('Закрыть', 'Close')}
            className="p-2 -mr-2 -mt-1 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.08] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'ble', label: 'Bluetooth', Icon: Bluetooth },
                { id: 'wifi', label: 'Wi-Fi WLED', Icon: Wifi },
                { id: 'virtual', label: t('Вирт.', 'Virtual'), Icon: Layers },
              ] as const
            ).map(({ id, label, Icon }) => {
              const active = connectionType === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setConnectionType(id);
                    setError(null);
                  }}
                  className={`flex flex-col items-center gap-1.5 rounded-xl border px-2 py-2.5 text-xs font-medium transition-colors ${
                    active
                      ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100/12 dark:text-slate-100'
                      : 'sh-inset text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label htmlFor="manual-device-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('Название', 'Name')}
              </label>
              <input
                id="manual-device-name"
                type="text"
                required
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setError(null);
                }}
                placeholder={t('Например, Стол LED', 'e.g. Desk LED')}
                className="w-full rounded-xl sh-inset px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:border-slate-900/30 dark:focus:border-white/30 focus:outline-none"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="manual-device-room" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('Комната', 'Room')}
              </label>
              <input
                id="manual-device-room"
                type="text"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                placeholder={t('Гостиная', 'Living room')}
                className="w-full rounded-xl sh-inset px-3 py-2 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:border-slate-900/30 dark:focus:border-white/30 focus:outline-none"
              />
            </div>
          </div>

          {connectionType === 'wifi' ? (
            <div className="space-y-1.5">
              <label htmlFor="manual-wifi-url" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('IP-адрес или URL WLED', 'WLED IP address or URL')}
              </label>
              <input
                id="manual-wifi-url"
                type="text"
                required
                value={wifiAddress}
                onChange={(e) => {
                  setWifiAddress(e.target.value);
                  setError(null);
                }}
                placeholder="192.168.1.50"
                className="w-full rounded-xl sh-inset px-3 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:border-sky-500/60 focus:outline-none"
              />
              {wifiMixedContent && (
                <p className="text-[11px] text-amber-700 dark:text-amber-200/90 leading-relaxed">
                  {t(
                    'Контроллер сохранится как «Не в сети»: браузер на HTTPS может блокировать локальные HTTP-адреса.',
                    'Saved as offline: HTTPS pages may block direct local HTTP requests.',
                  )}
                </p>
              )}
            </div>
          ) : (
            <div className="space-y-1.5">
              <label htmlFor="manual-device-protocol" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('Протокол контроллера', 'Controller protocol')}
              </label>
              <select
                id="manual-device-protocol"
                value={protocol}
                onChange={(e) => setProtocol(e.target.value as ProtocolId)}
                className="w-full rounded-xl sh-inset px-3 py-2 text-sm text-slate-900 dark:text-slate-100 focus:border-slate-900/30 dark:focus:border-white/30 focus:outline-none"
              >
                {PROTOCOL_OPTIONS.map((id) => (
                  <option key={id} value={id}>
                    {PROTOCOL_SPECS[id].name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {error && (
            <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-100">
              {error}
            </p>
          )}

          <div className="flex items-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={resetAndClose}
              className="flex-1 rounded-xl sh-inset py-2.5 text-sm font-medium text-slate-700 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white transition-colors"
            >
              {t('Отмена', 'Cancel')}
            </button>
            <button
              type="submit"
              className="flex-1 rounded-xl bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 py-2.5 text-sm font-semibold dark:text-[var(--bg-canvas)] dark:hover:bg-white transition-colors"
            >
              {t('Сохранить', 'Save device')}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
