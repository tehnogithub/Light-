import { useCallback, useEffect, useRef, useState } from 'react';
import { Mic, MicOff, Square, Radio } from 'lucide-react';
import type { MusicBandMode, MusicPaletteMode, RGB } from '../types';
import { clamp, hsvToRgb, rgbToHex, rgbToHsv } from '../utils/color';
import { useLanguage } from '../i18n';

interface MusicSyncCardProps {
  baseColor: RGB;
  selectedCount: number;
  onBeatFrame: (rgb: RGB, brightness: number) => void;
  onActiveChange?: (active: boolean) => void;
}

const BAND_OPTIONS: ReadonlyArray<{ id: MusicBandMode; ru: string; en: string }> = [
  { id: 'bass', ru: 'Бас', en: 'Bass' },
  { id: 'vocal', ru: 'Вокал', en: 'Vocals' },
  { id: 'full', ru: 'Весь спектр', en: 'Full range' },
];

const PALETTE_OPTIONS: ReadonlyArray<{ id: MusicPaletteMode; ru: string; en: string }> = [
  { id: 'single', ru: 'Текущий цвет', en: 'Current color' },
  { id: 'spectrum', ru: 'Спектр', en: 'Spectrum' },
  { id: 'pulse', ru: 'Пульс', en: 'Pulse' },
];

export function MusicSyncCard({
  baseColor,
  selectedCount,
  onBeatFrame,
  onActiveChange,
}: MusicSyncCardProps) {
  const { t } = useLanguage();
  const [active, setActive] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [band, setBand] = useState<MusicBandMode>('bass');
  const [paletteMode, setPaletteMode] = useState<MusicPaletteMode>('spectrum');
  const [sensitivity, setSensitivity] = useState(1.6);
  const [minBrightness, setMinBrightness] = useState(12);
  const [maxBrightness, setMaxBrightness] = useState(95);

  const meterBarRef = useRef<HTMLDivElement | null>(null);
  const meterValRef = useRef<HTMLSpanElement | null>(null);
  const previewDotRef = useRef<HTMLSpanElement | null>(null);

  const audioCtxRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const loopFnRef = useRef<((now: number) => void) | null>(null);
  const startTokenRef = useRef<number>(0);
  const lastDispatchRef = useRef<number>(0);
  const hueRef = useRef<number>(rgbToHsv(baseColor).h);
  const smoothLevelRef = useRef<number>(0);

  const settingsRef = useRef({
    band,
    paletteMode,
    sensitivity,
    minBrightness,
    maxBrightness,
    baseColor,
  });
  settingsRef.current = {
    band,
    paletteMode,
    sensitivity,
    minBrightness,
    maxBrightness,
    baseColor,
  };

  const onBeatFrameRef = useRef(onBeatFrame);
  onBeatFrameRef.current = onBeatFrame;

  const stop = useCallback(() => {
    startTokenRef.current += 1;
    loopFnRef.current = null;
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    smoothLevelRef.current = 0;
    if (meterBarRef.current) meterBarRef.current.style.width = '0%';
    if (meterValRef.current) meterValRef.current.textContent = '0%';
    setActive(false);
    onActiveChange?.(false);
  }, [onActiveChange]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.hidden) {
        if (rafRef.current !== null) {
          cancelAnimationFrame(rafRef.current);
          rafRef.current = null;
        }
      } else if (loopFnRef.current && rafRef.current === null) {
        rafRef.current = requestAnimationFrame(loopFnRef.current);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      stop();
    };
  }, [stop]);

  const start = async () => {
    setError(null);
    if (selectedCount === 0) {
      setError(
        t(
          'Сначала выберите хотя бы одну ленту во вкладке «Устройства».',
          'Select at least one strip on the Devices tab first.',
        ),
      );
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        t(
          'Браузер не поддерживает захват микрофона (нужен HTTPS).',
          'Browser does not support microphone capture (HTTPS required).',
        ),
      );
      return;
    }

    const myToken = ++startTokenRef.current;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: false,
          noiseSuppression: false,
          autoGainControl: false,
        },
      });
      if (myToken !== startTokenRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        await ctx.resume();
      }
      if (myToken !== startTokenRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        void ctx.close().catch(() => {});
        return;
      }
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.6;
      source.connect(analyser);

      streamRef.current = stream;
      audioCtxRef.current = ctx;
      hueRef.current = rgbToHsv(settingsRef.current.baseColor).h;
      const bins = new Uint8Array(analyser.frequencyBinCount);

      setActive(true);
      onActiveChange?.(true);

      const loop = (now: number) => {
        if (document.hidden) {
          rafRef.current = null;
          return;
        }
        analyser.getByteFrequencyData(bins);
        const cfg = settingsRef.current;

        let startBin = 0;
        let endBin = bins.length;
        if (cfg.band === 'bass') {
          startBin = 1;
          endBin = Math.max(8, Math.floor(bins.length * 0.14));
        } else if (cfg.band === 'vocal') {
          startBin = Math.floor(bins.length * 0.14);
          endBin = Math.floor(bins.length * 0.55);
        }

        let sum = 0;
        let count = 0;
        for (let i = startBin; i < endBin; i += 1) {
          sum += bins[i];
          count += 1;
        }
        const rawNorm = count > 0 ? sum / (count * 255) : 0;
        const boosted = clamp(rawNorm * cfg.sensitivity, 0, 1);
        const smooth = smoothLevelRef.current * 0.45 + boosted * 0.55;
        smoothLevelRef.current = smooth;

        const pct = Math.round(smooth * 100);
        if (meterBarRef.current) {
          meterBarRef.current.style.width = `${pct}%`;
        }
        if (meterValRef.current) {
          meterValRef.current.textContent = `${pct}%`;
        }

        if (now - lastDispatchRef.current >= 115) {
          lastDispatchRef.current = now;
          const lo = Math.min(cfg.minBrightness, cfg.maxBrightness);
          const hi = Math.max(cfg.minBrightness, cfg.maxBrightness);
          const brightness = clamp(Math.round(lo + (hi - lo) * smooth), 1, 100);

          let rgb: RGB = cfg.baseColor;
          if (cfg.paletteMode === 'spectrum') {
            hueRef.current = (hueRef.current + 3 + smooth * 22) % 360;
            rgb = hsvToRgb({ h: hueRef.current, s: 1, v: 1 });
          } else if (cfg.paletteMode === 'pulse') {
            if (smooth > 0.55) {
              hueRef.current = (hueRef.current + 42) % 360;
            } else {
              hueRef.current = (hueRef.current + 1.5) % 360;
            }
            rgb = hsvToRgb({ h: hueRef.current, s: clamp(0.75 + smooth * 0.25, 0, 1), v: 1 });
          }

          if (previewDotRef.current) {
            previewDotRef.current.style.backgroundColor = rgbToHex(rgb);
            previewDotRef.current.style.opacity = String(0.35 + (brightness / 100) * 0.65);
          }

          onBeatFrameRef.current(rgb, brightness);
        }

        rafRef.current = requestAnimationFrame(loop);
      };

      loopFnRef.current = loop;
      if (!document.hidden) {
        rafRef.current = requestAnimationFrame(loop);
      }
    } catch (err) {
      stop();
      const message =
        err instanceof Error && err.name === 'NotAllowedError'
          ? t(
              'Доступ к микрофону запрещён. Разрешите доступ в настройках браузера.',
              'Microphone permission denied. Allow access in browser settings.',
            )
          : t(
              'Не удалось запустить микрофон. Проверьте устройство ввода.',
              'Could not start microphone. Check your audio input device.',
            );
      setError(message);
    }
  };

  return (
    <div className="sh-card rounded-3xl p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <Radio className={`w-4 h-4 ${active ? 'text-emerald-500 dark:text-emerald-400' : 'text-slate-500 dark:text-slate-400'}`} />
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              {t('Светомузыка (микрофон)', 'Music sync (microphone)')}
            </h3>
            {active && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 dark:border-emerald-400/30 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 dark:bg-emerald-400 animate-pulse" />
                {t('В эфире', 'Live')}
              </span>
            )}
          </div>
          <p className="text-xs text-slate-600 dark:text-slate-400">
            {t(
              'Звук обрабатывается локально в браузере и никуда не отправляется. Для экономии канала частота ограничена ~8–9 Гц.',
              'Audio is analyzed locally in your browser and never uploaded. Output is throttled to ~8–9 Hz for stable BLE/Wi-Fi control.',
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={() => (active ? stop() : void start())}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold transition-colors whitespace-nowrap ${
            active
              ? 'bg-rose-500/15 text-rose-700 border border-rose-500/30 hover:bg-rose-500/25 dark:bg-rose-500/20 dark:text-rose-100 dark:border-rose-400/35 dark:hover:bg-rose-500/30'
              : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-[#0B0D12] dark:hover:bg-white'
          }`}
        >
          {active ? (
            <>
              <Square className="w-4 h-4 fill-current" />
              {t('Остановить', 'Stop')}
            </>
          ) : (
            <>
              <Mic className="w-4 h-4" />
              {t('Включить микрофон', 'Start microphone')}
            </>
          )}
        </button>
      </div>

      {error && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-500/30 dark:border-rose-400/30 bg-rose-500/10 px-3 py-2.5 text-xs text-rose-700 dark:text-rose-200">
          <MicOff className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{error}</span>
        </div>
      )}

      {/* Live audio level meter */}
      <div className="sh-inset rounded-2xl p-3 space-y-2">
        <div className="flex items-center justify-between text-xs">
          <div className="flex items-center gap-2 text-slate-600 dark:text-slate-400">
            <span
              ref={previewDotRef}
              className="w-3 h-3 rounded-full border border-slate-900/15 dark:border-white/20 transition-opacity"
              style={{ backgroundColor: rgbToHex(baseColor) }}
            />
            <span>{t('Уровень сигнала', 'Signal level')}</span>
          </div>
          <span ref={meterValRef} className="font-mono text-slate-900 dark:text-slate-200 tabular-nums">
            0%
          </span>
        </div>
        <div className="h-2.5 w-full rounded-full bg-slate-900/[0.08] dark:bg-white/[0.06] overflow-hidden">
          <div
            ref={meterBarRef}
            className="h-full rounded-full bg-gradient-to-r from-sky-400 via-emerald-400 to-amber-300 transition-[width] duration-75"
            style={{ width: '0%' }}
          />
        </div>
      </div>

      {/* Mode selectors */}
      <div className="grid sm:grid-cols-2 gap-4">
        <div className="space-y-2">
          <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
            {t('Частотный диапазон', 'Frequency band')}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {BAND_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setBand(opt.id)}
                className={`px-2.5 py-2 rounded-xl text-xs font-medium border transition-colors ${
                  band === opt.id
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-white/30 dark:bg-white/[0.12] dark:text-white'
                    : 'border-slate-900/10 bg-slate-100/70 text-slate-600 hover:text-slate-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {t(opt.ru, opt.en)}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-medium text-slate-600 dark:text-slate-400">
            {t('Режим цвета', 'Color mode')}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {PALETTE_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setPaletteMode(opt.id)}
                className={`px-2.5 py-2 rounded-xl text-xs font-medium border transition-colors ${
                  paletteMode === opt.id
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-white/30 dark:bg-white/[0.12] dark:text-white'
                    : 'border-slate-900/10 bg-slate-100/70 text-slate-600 hover:text-slate-900 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                {t(opt.ru, opt.en)}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Sliders */}
      <div className="grid sm:grid-cols-3 gap-4 pt-1">
        <label className="space-y-1.5 block">
          <div className="flex justify-between text-xs">
            <span className="text-slate-600 dark:text-slate-400">{t('Чувствительность', 'Sensitivity')}</span>
            <span className="font-mono text-slate-900 dark:text-slate-200 tabular-nums">{sensitivity.toFixed(1)}×</span>
          </div>
          <input
            type="range"
            min={0.5}
            max={3}
            step={0.1}
            value={sensitivity}
            onChange={(e) => setSensitivity(Number(e.target.value))}
            className="studio-slider w-full"
          />
        </label>

        <label className="space-y-1.5 block">
          <div className="flex justify-between text-xs">
            <span className="text-slate-600 dark:text-slate-400">{t('Мин. яркость', 'Min brightness')}</span>
            <span className="font-mono text-slate-900 dark:text-slate-200 tabular-nums">{minBrightness}%</span>
          </div>
          <input
            type="range"
            min={1}
            max={60}
            step={1}
            value={minBrightness}
            onChange={(e) => setMinBrightness(Number(e.target.value))}
            className="studio-slider w-full"
          />
        </label>

        <label className="space-y-1.5 block">
          <div className="flex justify-between text-xs">
            <span className="text-slate-600 dark:text-slate-400">{t('Макс. яркость', 'Max brightness')}</span>
            <span className="font-mono text-slate-900 dark:text-slate-200 tabular-nums">{maxBrightness}%</span>
          </div>
          <input
            type="range"
            min={40}
            max={100}
            step={1}
            value={maxBrightness}
            onChange={(e) => setMaxBrightness(Number(e.target.value))}
            className="studio-slider w-full"
          />
        </label>
      </div>

      <p className="text-[11px] text-slate-500">
        {selectedCount > 0
          ? t(
              `Активные цели: ${selectedCount} шт. При уходе с вкладки «Сцены» микрофон автоматически выключается.`,
              `Active targets: ${selectedCount}. Leaving the Scenes tab automatically turns off the microphone.`,
            )
          : t(
              'Нет выбранных лент — выберите устройства на вкладке «Устройства».',
              'No strips selected — pick devices on the Devices tab.',
            )}
      </p>
    </div>
  );
}
