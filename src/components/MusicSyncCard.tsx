import { useEffect, useRef, useState } from 'react';
import { Mic, MicOff, AlertCircle } from 'lucide-react';
import type { MusicPaletteMode, RGB } from '../types';
import { hsvToRgb } from '../utils/color';

interface MusicSyncCardProps {
  disabled: boolean;
  baseColor: RGB;
  onBeatFrame: (rgb: RGB, brightness: number) => void;
}

export function MusicSyncCard({ disabled, baseColor, onBeatFrame }: MusicSyncCardProps) {
  const [active, setActive] = useState(false);
  const [palette, setPalette] = useState<MusicPaletteMode>('spectrum');
  const [sensitivity, setSensitivity] = useState(65);
  const [level, setLevel] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastDispatchRef = useRef<number>(0);
  const hueRef = useRef<number>(0);
  const sensitivityRef = useRef<number>(sensitivity);
  const paletteRef = useRef<MusicPaletteMode>(palette);
  const baseColorRef = useRef<RGB>(baseColor);
  const onBeatFrameRef = useRef(onBeatFrame);

  sensitivityRef.current = sensitivity;
  paletteRef.current = palette;
  baseColorRef.current = baseColor;
  onBeatFrameRef.current = onBeatFrame;

  const stop = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setActive(false);
    setLevel(0);
  };

  useEffect(() => {
    return () => stop();
  }, []);

  const start = async () => {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError('Микрофон недоступен в этом браузере.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const ctx = new AudioContext();
      const source = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.smoothingTimeConstant = 0.65;
      source.connect(analyser);

      streamRef.current = stream;
      audioCtxRef.current = ctx;
      setActive(true);

      const data = new Uint8Array(analyser.frequencyBinCount);

      const tick = (now: number) => {
        analyser.getByteFrequencyData(data);
        // Focus on bass / low-mid energy for punchy LED reaction
        let sum = 0;
        const bins = 14;
        for (let i = 0; i < bins; i++) sum += data[i];
        const avg = sum / (bins * 255);
        const boosted = Math.min(1, avg * (0.8 + (sensitivityRef.current / 100) * 2.2));
        setLevel(boosted);

        if (now - lastDispatchRef.current >= 120) {
          lastDispatchRef.current = now;
          const brightness = Math.max(8, Math.min(100, Math.round(12 + boosted * 88)));
          const mode = paletteRef.current;

          let nextColor = baseColorRef.current;
          if (mode === 'spectrum') {
            hueRef.current = (hueRef.current + 6 + boosted * 32) % 360;
            nextColor = hsvToRgb({ h: hueRef.current, s: 0.92, v: 1 });
          } else if (mode === 'pulse') {
            // Warm amber/blue low energy → punchy crimson/magenta on beats
            const h = boosted > 0.6 ? 345 : boosted > 0.35 ? 28 : 210;
            nextColor = hsvToRgb({ h, s: 0.95, v: 1 });
          }

          onBeatFrameRef.current(nextColor, brightness);
        }

        rafRef.current = requestAnimationFrame(tick);
      };

      rafRef.current = requestAnimationFrame(tick);
    } catch {
      setError('Не удалось получить доступ к микрофону. Разрешите доступ в браузере.');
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
          <span>Светомузыка (микрофон)</span>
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
          {active ? 'Остановить' : 'Включить'}
        </button>
      </div>

      {/* Live audio meter bar */}
      <div className="h-2 rounded-full bg-[#0B0D12] border border-white/[0.06] overflow-hidden">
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
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        {([
          ['single', 'Один цвет'],
          ['spectrum', 'Спектр'],
          ['pulse', 'Импульс'],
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
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span>Чувствительность</span>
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

      {error && (
        <div className="flex items-start gap-2 text-xs text-amber-200 bg-amber-500/10 border border-amber-400/20 rounded-lg p-2.5">
          <AlertCircle className="w-3.5 h-3.5 mt-0.5 shrink-0 text-amber-400" />
          <span>{error}</span>
        </div>
      )}
    </div>
  );
}
