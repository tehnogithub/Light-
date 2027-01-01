import { memo, useEffect, useMemo, useRef } from 'react';
import { Power } from 'lucide-react';
import type { RGB } from '../types';
import { clamp, hsvToRgb, rgbCss, rgbToHex, rgbToHsv } from '../utils/color';
import { useLanguage } from '../i18n';

interface ColorWheelProps {
  color: RGB;
  brightness: number;
  power: boolean;
  disabled?: boolean;
  onChange: (rgb: RGB) => void;
  onTogglePower?: () => void;
  size?: number;
}

const RING_INNER_RATIO = 0.68;
const RING_MID_RATIO = 0.84;

function srgbChannelToLinear(value: number): number {
  const c = value / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

function getRelativeLuminance(rgb: RGB): number {
  return (
    0.2126 * srgbChannelToLinear(rgb.r) +
    0.7152 * srgbChannelToLinear(rgb.g) +
    0.0722 * srgbChannelToLinear(rgb.b)
  );
}

/**
 * Returns theme-aware icon colors for the Power icon sitting on
 * `bg-[var(--text-primary)]` (#0F172A in light mode, #F1F5F9 in dark mode).
 */
function getPowerIconColors(rgb: RGB): { lightTheme: string; darkTheme: string } {
  const lum = getRelativeLuminance(rgb);
  const hsv = rgbToHsv(rgb);
  const isNeutral = hsv.s < 0.16;

  // Light theme button is dark (#0F172A, lum ~0.009) → icon needs lum >= 0.22
  const lightTheme =
    lum < 0.22
      ? isNeutral
        ? '#F8FAFC'
        : rgbCss(hsvToRgb({ h: hsv.h, s: Math.min(hsv.s, 0.72), v: 0.94 }))
      : rgbCss(rgb);

  // Dark theme button is light (#F1F5F9, lum ~0.91) → icon needs lum <= 0.16
  let darkTheme = rgbCss(rgb);
  if (lum > 0.16) {
    if (isNeutral) {
      darkTheme = '#0F172A';
    } else {
      let scale = Math.pow(0.14 / Math.max(lum, 0.01), 1 / 2.2);
      scale = clamp(scale, 0.18, 0.9);
      darkTheme = rgbCss({
        r: Math.round(rgb.r * scale),
        g: Math.round(rgb.g * scale),
        b: Math.round(rgb.b * scale),
      });
    }
  }

  return { lightTheme, darkTheme };
}

export const ColorWheel = memo(function ColorWheel({
  color,
  brightness,
  power,
  disabled = false,
  onChange,
  onTogglePower,
  size = 268,
}: ColorWheelProps) {
  const { t } = useLanguage();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const pendingPointRef = useRef<{ x: number; y: number } | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const { r: colorR, g: colorG, b: colorB } = color;
  const currentHsv = useMemo(
    () => rgbToHsv({ r: colorR, g: colorG, b: colorB }),
    [colorR, colorG, colorB],
  );
  const currentSatRef = useRef(currentHsv.s);
  currentSatRef.current = currentHsv.s > 0.04 ? currentHsv.s : 1;

  // Draw anti-aliased glowing hue ring once per size
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pxSize = Math.round(size * dpr);
    canvas.width = pxSize;
    canvas.height = pxSize;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const outerRadius = size / 2 - 4;
    const innerRadius = outerRadius * RING_INNER_RATIO;
    const pxCenter = pxSize / 2;
    const pxOuter = outerRadius * dpr;
    const pxInner = innerRadius * dpr;

    const img = ctx.createImageData(pxSize, pxSize);
    const data = img.data;

    for (let y = 0; y < pxSize; y++) {
      for (let x = 0; x < pxSize; x++) {
        const dx = x - pxCenter;
        const dy = y - pxCenter;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > pxOuter + 1.2 || dist < pxInner - 1.2) continue;

        let hue = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (hue < 0) hue += 360;

        // Slight inner-to-outer vibrance curve for rich smart-home ring glow
        const ringT = clamp((dist - pxInner) / Math.max(1, pxOuter - pxInner), 0, 1);
        const sat = 0.88 + 0.12 * ringT;
        const val = 0.96 + 0.04 * (1 - Math.abs(ringT - 0.5) * 2);
        const { r, g, b } = hsvToRgb({ h: hue, s: sat, v: val });

        const outerAlpha = dist <= pxOuter - 0.5 ? 1 : clamp((pxOuter + 1 - dist) / 1.5, 0, 1);
        const innerAlpha = dist >= pxInner + 0.5 ? 1 : clamp((dist - (pxInner - 1)) / 1.5, 0, 1);
        const alpha = Math.round(outerAlpha * innerAlpha * 255);

        const idx = (y * pxSize + x) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = alpha;
      }
    }

    ctx.putImageData(img, 0, 0);
  }, [size]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, []);

  const outerRadius = size / 2 - 4;
  const knobRadius = outerRadius * RING_MID_RATIO;
  const hubSize = Math.round(outerRadius * RING_INNER_RATIO * 2 - 12);

  const knobPos = useMemo(() => {
    const angle = (currentHsv.h * Math.PI) / 180;
    return {
      x: size / 2 + Math.cos(angle) * knobRadius,
      y: size / 2 + Math.sin(angle) * knobRadius,
    };
  }, [currentHsv.h, size, knobRadius]);

  const pickColor = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = size / rect.width;
    const scaleY = size / rect.height;
    const x = (clientX - rect.left) * scaleX;
    const y = (clientY - rect.top) * scaleY;
    const dx = x - size / 2;
    const dy = y - size / 2;
    const dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 4) return;
    let hue = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (hue < 0) hue += 360;

    onChangeRef.current(hsvToRgb({ h: hue, s: currentSatRef.current, v: 1 }));
  };

  const schedulePick = (clientX: number, clientY: number) => {
    pendingPointRef.current = { x: clientX, y: clientY };
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const pt = pendingPointRef.current;
      pendingPointRef.current = null;
      if (pt) pickColor(pt.x, pt.y);
    });
  };

  const ticks = useMemo(() => Array.from({ length: 36 }, (_, i) => i * 10), []);
  const hexValue = rgbToHex(color);
  const ringOpacity = power ? 0.55 + (brightness / 100) * 0.45 : 0.35;
  const powerIconColors = useMemo(
    () => getPowerIconColors({ r: colorR, g: colorG, b: colorB }),
    [colorR, colorG, colorB],
  );

  return (
    <div
      className="relative select-none touch-none mx-auto flex items-center justify-center"
      style={{ width: size, height: size, maxWidth: '100%' }}
    >
      {/* Lightweight radial ambient halo (no CSS filter blur) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -inset-3 rounded-full transition-opacity duration-200 will-change-[opacity]"
        style={{
          background: `radial-gradient(circle, ${rgbCss(color, 0.32)} 0%, ${rgbCss(color, 0.1)} 48%, transparent 72%)`,
          opacity: power ? 0.5 + (brightness / 100) * 0.5 : 0.12,
        }}
      />

      <canvas
        ref={canvasRef}
        role="slider"
        tabIndex={0}
        aria-label={t('Цветовое кольцо для выбора оттенка LED-ленты', 'Color ring to pick LED strip hue')}
        aria-valuetext={`${hexValue}, RGB ${color.r}, ${color.g}, ${color.b}`}
        style={{ width: size, height: size, opacity: ringOpacity }}
        className="relative block rounded-full cursor-crosshair transition-opacity duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/80 focus-visible:ring-offset-4 focus-visible:ring-offset-[var(--bg-surface)]"
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          pickColor(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          schedulePick(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          draggingRef.current = false;
          if (rafRef.current !== null) {
            cancelAnimationFrame(rafRef.current);
            rafRef.current = null;
          }
          const pt = pendingPointRef.current;
          pendingPointRef.current = null;
          if (pt) pickColor(pt.x, pt.y);
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onKeyDown={(e) => {
          const hsv = rgbToHsv(color);
          let nextH = hsv.h;
          let nextS = hsv.s;
          if (e.key === 'ArrowRight') nextH = (hsv.h + 8) % 360;
          else if (e.key === 'ArrowLeft') nextH = (hsv.h + 352) % 360;
          else if (e.key === 'ArrowUp') nextS = clamp(hsv.s + 0.08, 0, 1);
          else if (e.key === 'ArrowDown') nextS = clamp(hsv.s - 0.08, 0, 1);
          else return;
          e.preventDefault();
          onChangeRef.current(hsvToRgb({ h: nextH, s: nextS, v: 1 }));
        }}
      />

      {/* Matte center hub with subtle dial ticks + tactile power toggle & brightness % */}
      <div
        className="absolute rounded-full bg-[var(--bg-surface-inset)] border border-[var(--border-hairline)] shadow-[inset_0_2px_12px_rgba(15,23,42,0.06)] dark:shadow-[inset_0_4px_18px_rgba(0,0,0,0.55)] flex flex-col items-center justify-center gap-1.5"
        style={{ width: hubSize, height: hubSize }}
      >
        <svg
          viewBox="0 0 120 120"
          className="pointer-events-none absolute inset-0 w-full h-full text-slate-900/15 dark:text-white/20"
          aria-hidden="true"
        >
          {ticks.map((deg) => (
            <line
              key={deg}
              x1="60"
              y1="6"
              x2="60"
              y2={deg % 30 === 0 ? '11' : '9'}
              stroke="currentColor"
              strokeWidth={deg % 30 === 0 ? '1.3' : '0.9'}
              strokeLinecap="round"
              transform={`rotate(${deg} 60 60)`}
            />
          ))}
        </svg>

        {onTogglePower ? (
          <button
            type="button"
            disabled={disabled}
            onClick={onTogglePower}
            aria-label={power ? t('Выключить свет', 'Turn off light') : t('Включить свет', 'Turn on light')}
            className={`relative w-12 h-12 rounded-full flex items-center justify-center border transition-all active:scale-95 disabled:opacity-40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/80 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--bg-surface-inset)] ${
              power
                ? 'bg-[var(--text-primary)] border-transparent text-[var(--bg-canvas)]'
                : 'bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
            }`}
            style={
              power
                ? ({
                    boxShadow: `0 0 22px ${rgbCss(color, 0.5)}`,
                    '--pw-light': powerIconColors.lightTheme,
                    '--pw-dark': powerIconColors.darkTheme,
                  } as React.CSSProperties)
                : undefined
            }
          >
            <Power
              className={`w-5 h-5 ${
                power ? 'text-[var(--pw-light)] dark:text-[var(--pw-dark)]' : ''
              }`}
            />
          </button>
        ) : (
          <span
            className="relative w-8 h-8 rounded-full border border-black/10 dark:border-white/20 transition-colors"
            style={{
              backgroundColor: rgbCss(color),
              boxShadow: power ? `0 0 18px ${rgbCss(color, 0.65)}` : 'none',
            }}
          />
        )}

        <span className="relative text-sm font-bold tabular-nums text-[var(--text-primary)] leading-none mt-0.5">
          {power ? `${brightness}%` : t('Выкл', 'Off')}
        </span>
        <span className="relative font-mono text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
          {hexValue}
        </span>
      </div>

      {/* Ring pointer knob */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-8 h-8 rounded-full border-[3px] border-white shadow-[0_2px_14px_rgba(0,0,0,0.6)] will-change-transform"
        style={{
          left: knobPos.x,
          top: knobPos.y,
          transform: 'translate(-50%, -50%)',
          backgroundColor: rgbCss(color),
        }}
      />
    </div>
  );
});
