import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import jsQR from 'jsqr';
import { Camera, Check, Copy, QrCode, X } from 'lucide-react';
import type { CustomGradientPreset, EffectBookmark, LedScene, ScheduleItem } from '../types';
import { useLanguage } from '../i18n';

export interface QrSyncPayload {
  v: 1;
  s?: LedScene[]; // custom scenes
  p?: string[]; // pinned scene ids
  b?: EffectBookmark[]; // effect bookmarks
  g?: CustomGradientPreset[]; // custom gradients
  sc?: ScheduleItem[]; // schedules (optional)
}

interface QrSyncModalProps {
  open: boolean;
  customScenes: LedScene[];
  pinnedSceneIds: string[];
  effectBookmarks: EffectBookmark[];
  customGradients: CustomGradientPreset[];
  schedules: ScheduleItem[];
  onClose: () => void;
  onImportPayload: (payload: QrSyncPayload) => void;
}

const PREFIX = 'SP1:';
const MAX_QR_CHARS = 1800;

function encodePayload(payload: QrSyncPayload): string {
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `${PREFIX}${btoa(binary)}`;
}

function decodePayload(raw: string): QrSyncPayload | null {
  const trimmed = raw.trim();
  const base64 = trimmed.startsWith(PREFIX) ? trimmed.slice(PREFIX.length) : trimmed;
  try {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed = JSON.parse(json) as QrSyncPayload;
    if (!parsed || typeof parsed !== 'object') return null;
    return parsed;
  } catch {
    return null;
  }
}

export function QrSyncModal({
  open,
  customScenes,
  pinnedSceneIds,
  effectBookmarks,
  customGradients,
  schedules,
  onClose,
  onImportPayload,
}: QrSyncModalProps) {
  const { t } = useLanguage();
  const [tab, setTab] = useState<'share' | 'scan'>('share');
  const [includeSchedules, setIncludeSchedules] = useState(false);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const [encoded, setEncoded] = useState('');
  const [tooLarge, setTooLarge] = useState(false);
  const [copied, setCopied] = useState(false);

  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState<string | null>(null);
  const [pasteCode, setPasteCode] = useState('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);

  const stopCamera = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    setScanning(false);
  };

  useEffect(() => {
    if (!open) {
      stopCamera();
      setScanError(null);
      setCopied(false);
      return;
    }

    const payload: QrSyncPayload = {
      v: 1,
      s: customScenes.filter((s) => !s.isPreset),
      p: pinnedSceneIds,
      b: effectBookmarks,
      g: customGradients.filter((g) => !g.isPreset),
      ...(includeSchedules && schedules.length > 0 ? { sc: schedules } : {}),
    };
    const code = encodePayload(payload);
    setEncoded(code);

    if (code.length > MAX_QR_CHARS) {
      setTooLarge(true);
      setQrUrl(null);
    } else {
      setTooLarge(false);
      void QRCode.toDataURL(code, {
        width: 260,
        margin: 2,
        color: { dark: '#0B0D12', light: '#FFFFFF' },
      })
        .then((url) => setQrUrl(url))
        .catch(() => setQrUrl(null));
    }
  }, [open, customScenes, pinnedSceneIds, effectBookmarks, customGradients, schedules, includeSchedules]);

  useEffect(() => {
    if (tab !== 'scan' || !open) stopCamera();
    return () => stopCamera();
  }, [tab, open]);

  if (!open) return null;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(encoded);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleDecoded = (text: string) => {
    const parsed = decodePayload(text);
    if (!parsed) {
      setScanError(
        t('Неверный QR-код или текст переноса.', 'Invalid QR code or sync text.'),
      );
      return;
    }
    stopCamera();
    onImportPayload(parsed);
    setPasteCode('');
    onClose();
  };

  const startCamera = async () => {
    setScanError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setScanError(
        t(
          'Камера недоступна в этом браузере. Вставьте текстовый код ниже.',
          'Camera is unavailable in this browser. Paste the sync code below.',
        ),
      );
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setScanning(true);

      const tick = () => {
        const video = videoRef.current;
        const canvas = canvasRef.current;
        if (video && canvas && video.readyState === video.HAVE_ENOUGH_DATA) {
          canvas.width = video.videoWidth;
          canvas.height = video.videoHeight;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const result = jsQR(img.data, img.width, img.height);
            if (result?.data) {
              handleDecoded(result.data);
              return;
            }
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };

      window.setTimeout(() => {
        if (videoRef.current && streamRef.current) {
          videoRef.current.srcObject = streamRef.current;
          void videoRef.current.play().catch(() => {});
          rafRef.current = requestAnimationFrame(tick);
        }
      }, 60);
    } catch {
      setScanError(
        t(
          'Нет доступа к камере. Вставьте текстовый код переноса ниже.',
          'Camera permission denied. Paste the sync code below.',
        ),
      );
      stopCamera();
    }
  };

  const countScenes = customScenes.filter((s) => !s.isPreset).length;
  const countGradients = customGradients.filter((g) => !g.isPreset).length;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-sync-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="w-full max-w-md rounded-2xl border border-white/[0.1] bg-[#12151D] p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2">
            <QrCode className="w-5 h-5 text-sky-400" />
            <h2 id="qr-sync-title" className="text-lg font-semibold text-slate-100">
              {t('Перенос настроек по QR', 'QR settings transfer')}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t('Закрыть', 'Close')}
            className="p-2 -mr-2 -mt-1 rounded-lg text-slate-400 hover:text-slate-100 hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-2 gap-1.5 rounded-xl bg-[#0B0D12] p-1 border border-white/[0.08]">
          <button
            type="button"
            onClick={() => setTab('share')}
            className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'share' ? 'bg-slate-100 text-[#0B0D12]' : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            {t('Показать QR', 'Show QR')}
          </button>
          <button
            type="button"
            onClick={() => setTab('scan')}
            className={`py-2 rounded-lg text-xs font-semibold transition-colors ${
              tab === 'scan' ? 'bg-slate-100 text-[#0B0D12]' : 'text-slate-400 hover:text-slate-100'
            }`}
          >
            {t('Принять со второго', 'Receive / Scan')}
          </button>
        </div>

        {tab === 'share' ? (
          <div className="space-y-4">
            <p className="text-xs leading-relaxed text-slate-400">
              {t(
                `Работает полностью оффлайн. Переносит: сцен (${countScenes}), закладок (${effectBookmarks.length}), градиентов (${countGradients})${includeSchedules ? `, расписаний (${schedules.length})` : ''} и закреплённых.`,
                `Works completely offline. Includes: scenes (${countScenes}), bookmarks (${effectBookmarks.length}), gradients (${countGradients})${includeSchedules ? `, schedules (${schedules.length})` : ''}, and pins.`,
              )}
            </p>

            {schedules.length > 0 && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-300 select-none cursor-pointer hover:text-white transition-colors">
                <input
                  type="checkbox"
                  checked={includeSchedules}
                  onChange={(e) => setIncludeSchedules(e.target.checked)}
                  className="rounded border-white/25 bg-[#0B0D12] accent-slate-100 w-3.5 h-3.5"
                />
                <span>
                  {t(
                    `Включать расписания (${schedules.length})`,
                    `Include schedules (${schedules.length})`,
                  )}
                </span>
              </label>
            )}

            {qrUrl && !tooLarge ? (
              <div className="flex justify-center p-4 rounded-2xl bg-white">
                <img
                  src={qrUrl}
                  alt={t('QR-код настроек СветоПульт', 'SvetoPult settings QR code')}
                  className="w-56 h-56"
                />
              </div>
            ) : (
              <div className="rounded-xl border border-amber-400/25 bg-amber-500/10 p-4 text-xs text-amber-100 leading-relaxed">
                {tooLarge
                  ? t(
                      'Настроек слишком много для одного QR-кода. Скопируйте текстовый код ниже или используйте «Пресеты JSON».',
                      'Too many items for a single QR code. Copy the sync text below or export Presets JSON.',
                    )
                  : t('Не удалось сгенерировать QR-код.', 'Could not generate QR code.')}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleCopy()}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-white/[0.08] text-slate-100 hover:bg-white/[0.14] transition-colors"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
              <span>
                {copied
                  ? t('Код переноса скопирован', 'Sync code copied')
                  : t('Скопировать текстовый код', 'Copy text sync code')}
              </span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {scanning ? (
              <div className="space-y-3">
                <div className="relative overflow-hidden rounded-xl border border-white/[0.12] bg-black aspect-square max-h-64 mx-auto">
                  <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
                  <canvas ref={canvasRef} className="hidden" />
                </div>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="w-full py-2 rounded-lg text-xs font-medium text-slate-300 bg-white/[0.06] hover:bg-white/[0.12]"
                >
                  {t('Остановить камеру', 'Stop camera')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void startCamera()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs font-semibold bg-slate-100 text-[#0B0D12] hover:bg-white transition-colors"
              >
                <Camera className="w-4 h-4" />
                <span>{t('Открыть камеру и сканировать QR', 'Open camera to scan QR')}</span>
              </button>
            )}

            <div className="space-y-2 pt-2 border-t border-white/[0.06]">
              <label className="block text-[11px] text-slate-400">
                {t('Или вставьте текстовый код переноса', 'Or paste text sync code')}
              </label>
              <textarea
                rows={3}
                value={pasteCode}
                onChange={(e) => setPasteCode(e.target.value)}
                placeholder="SP1:..."
                className="w-full rounded-xl border border-white/[0.1] bg-[#0B0D12] px-3 py-2 font-mono text-[11px] text-slate-100 placeholder:text-slate-600 focus:border-white/30 focus:outline-none"
              />
              <button
                type="button"
                disabled={!pasteCode.trim()}
                onClick={() => handleDecoded(pasteCode)}
                className="w-full py-2 rounded-xl text-xs font-semibold bg-sky-500/20 text-sky-100 border border-sky-400/30 hover:bg-sky-500/30 disabled:opacity-40 transition-colors"
              >
                {t('Применить код', 'Import code')}
              </button>
            </div>

            {scanError && (
              <p className="text-xs text-amber-200 bg-amber-500/10 border border-amber-400/20 rounded-lg p-2.5">
                {scanError}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
