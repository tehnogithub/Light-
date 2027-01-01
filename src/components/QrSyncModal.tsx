import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Camera, Check, Copy, QrCode, X } from 'lucide-react';
import type { CustomGradientPreset, EffectBookmark, LedScene, ScheduleItem } from '../types';
import { sanitizeQrPayload, type ValidatedQrSyncPayload } from '../utils/backup';
import { compressGzip, decompressGzip } from '../utils/gzip';
import { useEscapeKey } from '../hooks/useEscapeKey';
import { useLanguage } from '../i18n';

export type QrSyncPayload = ValidatedQrSyncPayload;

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

const PREFIX_PLAIN = 'SP1:';
const PREFIX_GZIP = 'SP1Z:';
const MAX_QR_CHARS = 1800;
const SCAN_MAX_DIM = 420;
const SCAN_INTERVAL_MS = 115; // ~8.7 FPS

interface NativeBarcodeDetector {
  detect(source: HTMLVideoElement | HTMLCanvasElement): Promise<Array<{ rawValue?: string }>>;
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

async function encodePayload(payload: QrSyncPayload): Promise<string> {
  const json = JSON.stringify(payload);
  const rawBytes = new TextEncoder().encode(json);
  const compressed = await compressGzip(rawBytes);
  if (compressed && compressed.length + 5 < rawBytes.length) {
    return `${PREFIX_GZIP}${bytesToBase64(compressed)}`;
  }
  return `${PREFIX_PLAIN}${bytesToBase64(rawBytes)}`;
}

async function decodePayload(raw: string): Promise<QrSyncPayload | null> {
  const trimmed = raw.trim();
  try {
    let bytes: Uint8Array;
    if (trimmed.startsWith(PREFIX_GZIP)) {
      const gz = await decompressGzip(base64ToBytes(trimmed.slice(PREFIX_GZIP.length)));
      if (!gz) return null;
      bytes = gz;
    } else if (trimmed.startsWith(PREFIX_PLAIN)) {
      bytes = base64ToBytes(trimmed.slice(PREFIX_PLAIN.length));
    } else {
      bytes = base64ToBytes(trimmed);
    }
    const json = new TextDecoder().decode(bytes);
    const parsed: unknown = JSON.parse(json);
    return sanitizeQrPayload(parsed);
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
  const startTimerRef = useRef<number | null>(null);
  const scanSessionRef = useRef<number>(0);

  const stopCamera = () => {
    scanSessionRef.current += 1;
    if (startTimerRef.current !== null) {
      window.clearTimeout(startTimerRef.current);
      startTimerRef.current = null;
    }
    if (rafRef.current !== null) {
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

    let cancelled = false;
    const payload: QrSyncPayload = {
      v: 1,
      s: customScenes.filter((s) => !s.isPreset),
      p: pinnedSceneIds,
      b: effectBookmarks,
      g: customGradients.filter((g) => !g.isPreset),
      ...(includeSchedules && schedules.length > 0 ? { sc: schedules } : {}),
    };

    void encodePayload(payload).then((code) => {
      if (cancelled) return;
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
          .then((url) => {
            if (!cancelled) setQrUrl(url);
          })
          .catch(() => {
            if (!cancelled) setQrUrl(null);
          });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [open, customScenes, pinnedSceneIds, effectBookmarks, customGradients, schedules, includeSchedules]);

  useEffect(() => {
    if (tab !== 'scan' || !open) stopCamera();
    return () => stopCamera();
  }, [tab, open]);

  useEscapeKey(open, onClose);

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

  const handleDecoded = async (text: string) => {
    const parsed = await decodePayload(text);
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
    const mySession = ++scanSessionRef.current;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 640 }, height: { ideal: 480 } },
      });
      if (mySession !== scanSessionRef.current) {
        stream.getTracks().forEach((tr) => tr.stop());
        return;
      }

      // Use native BarcodeDetector when available; otherwise dynamically load jsQR
      let detector: NativeBarcodeDetector | null = null;
      const DetectorCtor = (
        window as unknown as {
          BarcodeDetector?: new (opts: { formats: string[] }) => NativeBarcodeDetector;
        }
      ).BarcodeDetector;
      if (DetectorCtor) {
        try {
          detector = new DetectorCtor({ formats: ['qr_code'] });
        } catch {
          detector = null;
        }
      }
      let jsQrFn: typeof import('jsqr').default | null = null;
      if (!detector) {
        const mod = await import('jsqr');
        jsQrFn = mod.default;
      }
      if (mySession !== scanSessionRef.current) {
        stream.getTracks().forEach((tr) => tr.stop());
        return;
      }

      streamRef.current = stream;
      setScanning(true);

      let lastScanAt = 0;
      let busy = false;

      const tick = (now: number) => {
        if (mySession !== scanSessionRef.current) return;
        const video = videoRef.current;
        const canvas = canvasRef.current;

        if (!busy && now - lastScanAt >= SCAN_INTERVAL_MS && video && video.readyState === video.HAVE_ENOUGH_DATA) {
          lastScanAt = now;
          if (detector) {
            busy = true;
            void detector
              .detect(video)
              .then((codes) => {
                const rawValue = codes[0]?.rawValue;
                if (rawValue && mySession === scanSessionRef.current) {
                  void handleDecoded(rawValue);
                }
              })
              .catch(() => {})
              .finally(() => {
                busy = false;
              });
          } else if (jsQrFn && canvas) {
            const scale = Math.min(1, SCAN_MAX_DIM / Math.max(video.videoWidth, video.videoHeight, 1));
            const w = Math.max(1, Math.round(video.videoWidth * scale));
            const h = Math.max(1, Math.round(video.videoHeight * scale));
            if (canvas.width !== w || canvas.height !== h) {
              canvas.width = w;
              canvas.height = h;
            }
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, w, h);
              const img = ctx.getImageData(0, 0, w, h);
              const result = jsQrFn(img.data, img.width, img.height);
              if (result?.data) {
                void handleDecoded(result.data);
                return;
              }
            }
          }
        }
        rafRef.current = requestAnimationFrame(tick);
      };

      startTimerRef.current = window.setTimeout(() => {
        startTimerRef.current = null;
        if (mySession !== scanSessionRef.current) return;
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
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 dark:bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="qr-sync-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="sh-card w-full max-w-md rounded-3xl p-6 shadow-2xl space-y-5 max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-2">
            <QrCode className="w-5 h-5 text-sky-600 dark:text-sky-400" />
            <h2 id="qr-sync-title" className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              {t('Перенос настроек по QR', 'QR settings transfer')}
            </h2>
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

        <div className="sh-inset grid grid-cols-2 gap-1.5 rounded-2xl p-1">
          <button
            type="button"
            onClick={() => setTab('share')}
            className={`py-2 rounded-xl text-xs font-semibold transition-colors ${
              tab === 'share'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-[#0B0D12]'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            {t('Показать QR', 'Show QR')}
          </button>
          <button
            type="button"
            onClick={() => setTab('scan')}
            className={`py-2 rounded-xl text-xs font-semibold transition-colors ${
              tab === 'scan'
                ? 'bg-slate-900 text-white dark:bg-slate-100 dark:text-[#0B0D12]'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
            }`}
          >
            {t('Принять со второго', 'Receive / Scan')}
          </button>
        </div>

        {tab === 'share' ? (
          <div className="space-y-4">
            <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              {t(
                `Работает полностью оффлайн. Переносит: сцен (${countScenes}), закладок (${effectBookmarks.length}), градиентов (${countGradients})${includeSchedules ? `, расписаний (${schedules.length})` : ''} и закреплённых.`,
                `Works completely offline. Includes: scenes (${countScenes}), bookmarks (${effectBookmarks.length}), gradients (${countGradients})${includeSchedules ? `, schedules (${schedules.length})` : ''}, and pins.`,
              )}
            </p>

            {schedules.length > 0 && (
              <label className="inline-flex items-center gap-2 text-xs text-slate-700 dark:text-slate-300 select-none cursor-pointer hover:text-slate-900 dark:hover:text-white transition-colors">
                <input
                  type="checkbox"
                  checked={includeSchedules}
                  onChange={(e) => setIncludeSchedules(e.target.checked)}
                  className="rounded border-slate-400 dark:border-white/25 bg-white dark:bg-[#0B0D12] accent-amber-500 dark:accent-slate-100 w-3.5 h-3.5"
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
              <div className="flex justify-center p-4 rounded-2xl bg-white border border-slate-900/10 dark:border-transparent shadow-sm">
                <img
                  src={qrUrl}
                  alt={t('QR-код настроек СветоПульт', 'SvetoPult settings QR code')}
                  className="w-56 h-56"
                />
              </div>
            ) : (
              <div className="rounded-xl border border-amber-500/30 dark:border-amber-400/25 bg-amber-500/10 p-4 text-xs text-amber-800 dark:text-amber-100 leading-relaxed">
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
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold bg-slate-900/[0.07] text-slate-900 hover:bg-slate-900/[0.12] dark:bg-white/[0.08] dark:text-slate-100 dark:hover:bg-white/[0.14] transition-colors"
            >
              {copied ? <Check className="w-4 h-4 text-emerald-500 dark:text-emerald-400" /> : <Copy className="w-4 h-4" />}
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
                <div className="relative overflow-hidden rounded-2xl border border-slate-900/12 dark:border-white/[0.12] bg-black aspect-square max-h-64 mx-auto">
                  <video ref={videoRef} playsInline muted className="w-full h-full object-cover" />
                  <canvas ref={canvasRef} className="hidden" />
                </div>
                <button
                  type="button"
                  onClick={stopCamera}
                  className="w-full py-2 rounded-xl text-xs font-medium text-slate-700 bg-slate-900/[0.06] hover:bg-slate-900/[0.12] dark:text-slate-300 dark:bg-white/[0.06] dark:hover:bg-white/[0.12]"
                >
                  {t('Остановить камеру', 'Stop camera')}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => void startCamera()}
                className="w-full inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl text-xs font-semibold bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-[#0B0D12] dark:hover:bg-white transition-colors"
              >
                <Camera className="w-4 h-4" />
                <span>{t('Открыть камеру и сканировать QR', 'Open camera to scan QR')}</span>
              </button>
            )}

            <div className="space-y-2 pt-2 border-t border-slate-900/[0.08] dark:border-white/[0.06]">
              <label className="block text-[11px] text-slate-600 dark:text-slate-400">
                {t('Или вставьте текстовый код переноса', 'Or paste text sync code')}
              </label>
              <textarea
                rows={3}
                value={pasteCode}
                onChange={(e) => setPasteCode(e.target.value)}
                placeholder="SP1:... / SP1Z:..."
                className="w-full rounded-xl border border-slate-900/12 bg-slate-100/80 dark:border-white/[0.1] dark:bg-[#0B0D12] px-3 py-2 font-mono text-[11px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-600 focus:border-amber-500/50 dark:focus:border-white/30 focus:outline-none"
              />
              <button
                type="button"
                disabled={!pasteCode.trim()}
                onClick={() => void handleDecoded(pasteCode)}
                className="w-full py-2 rounded-xl text-xs font-semibold bg-sky-500/15 text-sky-800 border border-sky-500/30 hover:bg-sky-500/25 dark:bg-sky-500/20 dark:text-sky-100 dark:border-sky-400/30 dark:hover:bg-sky-500/30 disabled:opacity-40 transition-colors"
              >
                {t('Применить код', 'Import code')}
              </button>
            </div>

            {scanError && (
              <p className="text-xs text-amber-800 dark:text-amber-200 bg-amber-500/10 border border-amber-500/25 dark:border-amber-400/20 rounded-xl p-2.5">
                {scanError}
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
