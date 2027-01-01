import { useState } from 'react';
import { AlertTriangle, CheckCircle2, Loader2, Wifi, X } from 'lucide-react';
import { useLanguage } from '../i18n';
import { useEscapeKey } from '../hooks/useEscapeKey';
import {
  isMixedContentUrl,
  normalizeWledUrl,
  probeWledDevice,
  type WledProbeResult,
} from '../drivers/wledClient';

interface WifiWledModalProps {
  open: boolean;
  onClose: () => void;
  onAdd: (payload: {
    name: string;
    room: string;
    baseUrl: string;
    version?: string;
    ledCount?: number;
    initialPower?: boolean;
    initialBrightness?: number;
    initialColor?: { r: number; g: number; b: number };
    verified?: boolean;
  }) => void;
}

export function WifiWledModal({ open, onClose, onAdd }: WifiWledModalProps) {
  const { lang, t } = useLanguage();
  const [address, setAddress] = useState('');
  const [name, setName] = useState('');
  const [room, setRoom] = useState('');
  const [probing, setProbing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verified, setVerified] = useState<Extract<WledProbeResult, { ok: true }> | null>(null);

  useEscapeKey(open, onClose);

  if (!open) return null;

  const normalizedPreview = normalizeWledUrl(address);
  const willHitMixedContent = normalizedPreview ? isMixedContentUrl(normalizedPreview) : false;

  const handleProbe = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setVerified(null);
    setProbing(true);
    try {
      const res = await probeWledDevice(address);
      if (!res.ok) {
        setError(lang === 'en' ? res.messageEn : res.messageRu);
        return;
      }
      setVerified(res);
      if (!name.trim() && res.info.name) {
        setName(res.info.name);
      }
    } finally {
      setProbing(false);
    }
  };

  const handleConfirmAdd = () => {
    if (!verified) return;
    const primary = verified.state?.seg?.[0]?.col?.[0];
    const initialColor =
      Array.isArray(primary) && primary.length >= 3
        ? {
            r: Math.min(255, Math.max(0, Math.round(Number(primary[0]) || 0))),
            g: Math.min(255, Math.max(0, Math.round(Number(primary[1]) || 0))),
            b: Math.min(255, Math.max(0, Math.round(Number(primary[2]) || 0))),
          }
        : undefined;
    const initialBrightness =
      typeof verified.state?.bri === 'number'
        ? Math.min(100, Math.max(1, Math.round((verified.state.bri / 255) * 100)))
        : undefined;

    onAdd({
      name: name.trim() || verified.info.name || 'WLED',
      room: room.trim() || t('Wi-Fi', 'Wi-Fi'),
      baseUrl: verified.baseUrl,
      version: verified.info.ver,
      ledCount: verified.info.leds?.count,
      initialPower: typeof verified.state?.on === 'boolean' ? verified.state.on : undefined,
      initialBrightness,
      initialColor,
      verified: true,
    });
    setVerified(null);
    setError(null);
    setName('');
    setRoom('');
    onClose();
  };

  const handleSaveWithoutProbe = () => {
    if (!normalizedPreview) {
      setError(
        t('Введите корректный IP или URL WLED-контроллера.', 'Enter a valid WLED IP or URL.'),
      );
      return;
    }
    onAdd({
      name: name.trim() || normalizedPreview.replace(/^https?:\/\//, ''),
      room: room.trim() || 'Wi-Fi',
      baseUrl: normalizedPreview,
      verified: false,
    });
    setVerified(null);
    setError(null);
    setName('');
    setRoom('');
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 dark:bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wifi-wled-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-3xl sh-card p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Wifi className="w-5 h-5 text-sky-500 dark:text-sky-400" />
            <div>
              <h2 id="wifi-wled-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                {t('Подключить Wi-Fi (WLED)', 'Add Wi-Fi (WLED)')}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {t(
                  'Поддержка контроллеров ESP32 / ESP8266 с прошивкой WLED через JSON API.',
                  'Supports ESP32 / ESP8266 controllers running WLED via JSON API.',
                )}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Закрыть', 'Close')}
            className="p-2 -mr-2 -mt-1 rounded-xl text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100 hover:bg-slate-900/[0.05] dark:hover:bg-white/[0.08] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {willHitMixedContent && (
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-900 dark:text-amber-100 leading-relaxed flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <div className="font-semibold">
                {t('Ограничение браузера: HTTPS → HTTP', 'Browser limit: HTTPS → HTTP')}
              </div>
              <p className="opacity-90">
                {t(
                  'Эта страница открыта по HTTPS, поэтому браузер может заблокировать прямой запрос к http://192.168.x.x (mixed content). Для стабильной работы используйте локальный HTTPS-прокси/шлюз, адрес вида https://... или локальный запуск по HTTP.',
                  'This page runs on HTTPS, so browsers may block direct requests to http://192.168.x.x (mixed content). For reliable access, use a local HTTPS proxy/gateway, an https:// URL, or run locally over HTTP.',
                )}
              </p>
            </div>
          </div>
        )}

        <form onSubmit={(e) => void handleProbe(e)} className="space-y-3.5">
          <div className="space-y-1.5">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              {t('IP-адрес или адрес WLED', 'WLED IP address or URL')}
            </label>
            <input
              type="text"
              required
              value={address}
              onChange={(e) => {
                setAddress(e.target.value);
                setVerified(null);
                setError(null);
              }}
              placeholder="192.168.1.50 / wled-desk.local / https://..."
              className="w-full rounded-xl sh-inset px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:border-sky-500/60 focus:outline-none"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('Название (необязательно)', 'Name (optional)')}
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={t('Например, Стол WLED', 'e.g. Desk WLED')}
                className="w-full rounded-xl sh-inset px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:border-slate-900/30 dark:focus:border-white/30 focus:outline-none"
              />
            </div>
            <div className="space-y-1.5">
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                {t('Комната (необязательно)', 'Room (optional)')}
              </label>
              <input
                type="text"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                placeholder={t('Гостиная', 'Living room')}
                className="w-full rounded-xl sh-inset px-3 py-2 text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:border-slate-900/30 dark:focus:border-white/30 focus:outline-none"
              />
            </div>
          </div>

          <div className="flex flex-col sm:flex-row gap-2.5">
            <button
              type="submit"
              disabled={probing || !address.trim()}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold sh-inset text-slate-800 dark:text-slate-100 hover:opacity-90 disabled:opacity-45 transition-opacity"
            >
              {probing ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Wifi className="w-4 h-4 text-sky-500 dark:text-sky-400" />
              )}
              <span>
                {probing
                  ? t('Проверяем...', 'Probing...')
                  : t('Проверить', 'Test')}
              </span>
            </button>
            <button
              type="button"
              disabled={!normalizedPreview}
              onClick={handleSaveWithoutProbe}
              className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-[var(--bg-canvas)] dark:hover:bg-white disabled:opacity-40 transition-colors"
            >
              <span>{t('Сохранить без проверки', 'Save without testing')}</span>
            </button>
          </div>
        </form>

        {error && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-100 leading-relaxed">
            {error}
          </div>
        )}

        {verified && (
          <div className="rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-4 space-y-3">
            <div className="flex items-start gap-2.5 text-xs text-emerald-900 dark:text-emerald-100">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <div className="font-semibold">
                  {t('WLED обнаружен:', 'WLED detected:')}{' '}
                  {verified.info.name || verified.baseUrl}
                </div>
                <div className="opacity-80 font-mono">
                  {verified.info.ver ? `v${verified.info.ver}` : 'WLED'}
                  {typeof verified.info.leds?.count === 'number'
                    ? ` · ${verified.info.leds.count} LED`
                    : ''}
                  {typeof verified.state?.on === 'boolean'
                    ? ` · ${verified.state.on ? t('Вкл', 'On') : t('Выкл', 'Off')}`
                    : ''}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleConfirmAdd}
              className="w-full py-2.5 rounded-xl text-sm font-semibold bg-emerald-500 text-white dark:bg-emerald-400 dark:text-[#07110D] hover:opacity-90 transition-opacity"
            >
              {t('Добавить контроллер', 'Add controller')}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
