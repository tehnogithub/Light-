import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, AlertCircle } from 'lucide-react';
import type { MusicBandMode, MusicPaletteMode, RGB } from '../types';
import { hsvToRgb } from '../utils/color';
import { useLanguage } from '../i18n';

interface MusicSyncCardProps {
  disabled: boolean;
  baseColor: RGB;
  onBeatFrame: (rgb: RGB, brightness: number) => void;
}

export function MusicSyncCard({ disabled, baseColor, onBeatFrame }: MusicSyncCardProps) {
  const { t } = useLanguage();
  const [active, setActive] = useState(false);
  const [palette, setPalette] = useState<MusicPaletteMode>('spectrum');
  const [band, setBand] = useState<MusicBandMode>('bass');
  const [sensitivity, setSensitivity] = useState(65);
  const [smoothing, setSmoothing] = useState(55);
  const [level, setLevel] = useState(0);
  const [peak, setPeak] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastDispatchRef = useRef<number>(0);
  const hueRef = useRef<number>(0);
  const smoothLevelRef = useRef<number>(0);
  const peakRef = useRef<number>(0);
  const sensitivityRef = useRef<number>(sensitivity);
  const smoothingRef = useRef<number>(smoothing);
  const paletteRef = useRef<MusicPaletteMode>(palette);
  const bandRef = useRef<MusicBandMode>(band);
  const baseColorRef = useRef<RGB>(baseColor);
  const onBeatFrameRef = useRef(onBeatFrame);

  sensitivityRef.current = sensitivity;
  smoothingRef.current = smoothing;
  paletteRef.current = palette;
  bandRef.current = band;
  baseColorRef.current = baseColor;
  onBeatFrameRef.current = onBeatFrame;

  useEffect(() => {
    if (analyserRef.current) {
      analyserRef.current.smoothingTimeConstant = 0.25 + (smoothing / 100) * 0.65;
    }
  }, [smoothing]);

  const stop = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((tr) => tr.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    analyserRef.current = null;
    smoothLevelRef.current = 0;
    peakRef.current = 0;
    setActive(false);
    setLevel(0);
    setPeak(0);
  };

  useEffect(() => {
    return () => stop();
  }, []);

  const start = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(t('Микрофон недоступен в этом браузере.', 'Microphone is unavailable in this browser.'));
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.25 + (smoothingRef.current / 100) * 0.65;
      source.connect(analyser);

      streamRef.current = stream;
      audioCtxRef.current = ctx;
      analyserRef.current = analyser;
      setActive(true);

      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = (now: number) => {
        analyser.getByteFrequencyData(data);
        const currentBand = bandRef.current;
        const startBin = currentBand === 'vocal' ? 5 : 0;
        const endBin =
          currentBand === 'bass'
            ? Math.min(data.length, 6)
            : currentBand === 'vocal'
              ? Math.min(data.length, 20)
              : Math.min(data.length, 32);
        const count = Math.max(1, endBin - startBin);
        let sum = 0;
        for (let i = startBin; i < endBin; i++) sum += data[i];
        const avg = sum / (count * 255);
        const rawBoosted = Math.min(1, avg * (0.85 + (sensitivityRef.current / 100) * 2.4));

        // Exponential smoothing keeps transitions fluid and suppresses ambient noise spikes
        const alpha = Math.max(0.08, 1 - (smoothingRef.current / 100) * 0.88);
        smoothLevelRef.current = smoothLevelRef.current + (rawBoosted - smoothLevelRef.current) * alpha;
        const boosted = smoothLevelRef.current;

        peakRef.current = Math.max(boosted, peakRef.current - 0.008);
        setLevel(boosted);
        setPeak(peakRef.current);

        if (now - lastDispatchRef.current >= 120) {
          lastDispatchRef.current = now;
          const brightness = Math.max(8, Math.min(100, Math.round(12 + boosted * 88)));
          const mode = paletteRef.current;

          let nextColor = baseColorRef.current;
          if (mode === 'spectrum') {
            hueRef.current = (hueRef.current + 5 + boosted * 30) % 360;
            nextColor = hsvToRgb({ h: hueRef.current, s: 0.92, v: 1 });
          } else if (mode === 'pulse') {
            const h = boosted > 0.6 ? 345 : boosted > 0.35 ? 28 : 210;
            nextColor = hsvToRgb({ h, s: 0.95, v: 1 });
          }

          onBeatFrameRef.current(nextColor, brightness);
        }

        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    } catch {
      setError(
        t(
          'Не удалось получить доступ к микрофону. Разрешите доступ в браузере.',
          'Could not access the microphone. Allow permission in your browser.',
        ),
      );
      stop();
    }
  };

  return (
    <div className="rounded-2xl border border-white/[0.08] bg-[#12151D] p-5 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-200">
          {active ? (
            <Mic className="w-4 h-4 text-emerald-400" />
          ) : (
            <MicOff className="w-4 h-4 text-slate-400" />
          )}
          <span>{t('Светомузыка (микрофон)', 'Music sync (mic)')}</span>
        </div>

        <button
          type="button"
          disabled={disabled && !active}
          onClick={() => (active ? stop() : void start())}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap disabled:opacity-40 ${
            active
              ? 'bg-rose-500/20 text-rose-200 hover:bg-rose-500/30'
              : 'bg-white/[0.1] text-slate-100 hover:bg-white/[0.16]'
          }`}
        >
          {active ? t('Остановить', 'Stop') : t('Включить', 'Start')}
        </button>
      </div>

      {/* Live audio meter bar with peak marker */}
      <div className="relative h-2 rounded-full bg-[#0B0D12] border border-white/[0.06] overflow-hidden">
        <div
          className="h-full rounded-full transition-transform duration-75 origin-left"
          style={{
            transform: `scaleX(${active ? Math.max(0.02, level) : 0})`,
            background:
              palette === 'single'
                ? `rgb(${baseColor.r}, ${baseColor.g}, ${baseColor.b})`
                : 'linear-gradient(90deg, #38BDF8 0%, #34D399 45%, #F59E0B 75%, #F43F5E 100%)',
          }}
        />
        {active && peak > 0.04 && (
          <div
            aria-hidden="true"
            className="absolute top-0 bottom-0 w-0.5 bg-white/80"
            style={{ left: `${Math.min(99, peak * 100)}%` }}
          />
        )}
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        {([
          ['single', t('Один цвет', 'Single')],
          ['spectrum', t('Спектр', 'Spectrum')],
          ['pulse', t('Импульс', 'Pulse')],
        ] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setPalette(id)}
            className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border transition-colors whitespace-nowrap ${
              palette === id
                ? 'bg-slate-100 border-slate-100 text-[#0B0D12]'
                : 'bg-[#0B0D12] border-white/[0.08] text-slate-400 hover:text-slate-200'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="space-y-1.5">
        <div className="text-[11px] text-slate-500">{t('Диапазон частот', 'Frequency band')}</div>
        <div className="grid grid-cols-3 gap-1.5">
          {([
            ['bass', t('Бас', 'Bass')],
            ['vocal', t('Вокал', 'Vocal')],
            ['full', t('Весь звук', 'Full')],
          ] as const).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setBand(id)}
              className={`px-2 py-1.5 rounded-lg text-[11px] font-medium border transition-colors whitespace-nowrap ${
                band === id
                  ? 'bg-sky-500/20 border-sky-400/50 text-sky-100'
                  : 'bg-[#0B0D12] border-white/[0.08] text-slate-400 hover:text-slate-200'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>{t('Чувствительность', 'Sensitivity')}</span>
            <span className="font-mono tabular-nums text-slate-300">{sensitivity}%</span>
          </div>
          <input
            type="range"
            min={10}
            max={100}
            value={sensitivity}
            onChange={(e) => setSensitivity(Number(e.target.value))}
            className="studio-slider w-full"
            style={{
              background: `linear-gradient(90deg, #1E2430 0%, #94A3B8 ${sensitivity}%, #1E2430 ${sensitivity}%)`,
            }}
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>{t('Плавность', 'Smoothing')}</span>
            <span className="font-mono tabular-nums text-slate-300">{smoothing}%</span>
          </div>
          <input
            type="range"
            min={0}
            max={90}
            value={smoothing}
            onChange={(e) => setSmoothing(Number(e.target.value))}
            className="studio-slider w-full"
            style={{
              background: `linear-gradient(90deg, #1E2430 0%, #38BDF8 ${smoothing}%, #1E2430 ${smoothing}%)`,
            }}
          />
        </div>
      </div>

      {error && (
        <div className="flex items-start gap-2 text-xs text-amber-200 bg-amber-500/10 border border-amber-400/20 rounded-lg p-2.5">
          <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-400" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
