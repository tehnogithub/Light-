import { useEffect, useRef, useState } from 'react';
import type { RGB } from '../types';
import { clamp, hsvToRgb, rgbToHsv } from '../utils/color';
import { useLanguage } from '../i18n';

interface ColorWheelProps {
  color: RGB;
  brightness: number;
  power: boolean;
  onChange: (rgb: RGB) => void;
  size?: number;
}

export function ColorWheel({ color, brightness, power, onChange, size = 252 }: ColorWheelProps) {
  const { t } = useLanguage();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const draggingRef = useRef(false);
  const [knobPos, setKnobPos] = useState<{ x: number; y: number }>({ x: size / 2, y: size / 2 });

  // Draw the HSV wheel once per size
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const cx = size / 2;
    const cy = size / 2;
    const radius = size / 2 - 4;

    ctx.clearRect(0, 0, size, size);

    // Draw smooth radial hue spectrum
    const img = ctx.createImageData(size * dpr, size * dpr);
    const data = img.data;
    const pxCenter = (size * dpr) / 2;
    const pxRadius = radius * dpr;

    for (let y = 0; y < size * dpr; y++) {
      for (let x = 0; x < size * dpr; x++) {
        const dx = x - pxCenter;
        const dy = y - pxCenter;
        const dist = Math.sqrt(dx * dx + dy * dy);
        if (dist > pxRadius + 1) continue;

        const sat = clamp(dist / pxRadius, 0, 1);
        let hue = (Math.atan2(dy, dx) * 180) / Math.PI;
        if (hue < 0) hue += 360;

        const { r, g, b } = hsvToRgb({ h: hue, s: sat, v: 1 });
        const alpha = dist <= pxRadius - 0.5 ? 255 : Math.max(0, Math.round((pxRadius + 1 - dist) * 170));
        const idx = (y * size * dpr + x) * 4;
        data[idx] = r;
        data[idx + 1] = g;
        data[idx + 2] = b;
        data[idx + 3] = alpha;
      }
    }

    ctx.putImageData(img, 0, 0);

    // Subtle crisp outer bezel
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }, [size]);

  // Sync knob position with external color changes
  useEffect(() => {
    const hsv = rgbToHsv(color);
    const radius = size / 2 - 4;
    const angle = (hsv.h * Math.PI) / 180;
    const r = hsv.s * radius;
    setKnobPos({
      x: size / 2 + Math.cos(angle) * r,
      y: size / 2 + Math.sin(angle) * r,
    });
  }, [color, size]);

  const pickColor = (clientX: number, clientY: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const scaleX = size / rect.width;
    const scaleY = size / rect.height;
    const x = (clientX - rect.left) * scaleX;
    const y = (clientY - rect.top) * scaleY;
    const cx = size / 2;
    const cy = size / 2;
    const radius = size / 2 - 4;
    const dx = x - cx;
    const dy = y - cy;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const clampedDist = Math.min(dist, radius);
    const angle = Math.atan2(dy, dx);
    let hue = (angle * 180) / Math.PI;
    if (hue < 0) hue += 360;
    const sat = clampedDist / radius;

    setKnobPos({
      x: cx + Math.cos(angle) * clampedDist,
      y: cy + Math.sin(angle) * clampedDist,
    });
    onChange(hsvToRgb({ h: hue, s: sat, v: 1 }));
  };

  const brightnessOpacity = power ? 0.35 + (brightness / 100) * 0.65 : 0.25;

  return (
    <div
      className="relative select-none touch-none mx-auto"
      style={{ width: size, height: size, maxWidth: '100%' }}
    >
      {/* Ambient soft back-glow mirroring the active strip color */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-4 rounded-full blur-2xl transition-opacity duration-200"
        style={{
          backgroundColor: `rgb(${color.r}, ${color.g}, ${color.b})`,
          opacity: power ? 0.14 + (brightness / 100) * 0.22 : 0.02,
        }}
      />

      <canvas
        ref={canvasRef}
        role="slider"
        tabIndex={0}
        aria-label={t('Цветовой круг для выбора оттенка LED-ленты', 'Color wheel to pick LED strip hue')}
        aria-valuetext={`RGB ${color.r}, ${color.g}, ${color.b}`}
        style={{ width: size, height: size, opacity: brightnessOpacity }}
        className="relative block rounded-full cursor-crosshair transition-opacity duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60 focus-visible:ring-offset-4 focus-visible:ring-offset-[#12151D]"
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          pickColor(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => {
          if (!draggingRef.current) return;
          pickColor(e.clientX, e.clientY);
        }}
        onPointerUp={(e) => {
          draggingRef.current = false;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }}
        onKeyDown={(e) => {
          const hsv = rgbToHsv(color);
          let nextH = hsv.h;
          let nextS = hsv.s;
          if (e.key === 'ArrowRight') nextH = (hsv.h + 10) % 360;
          else if (e.key === 'ArrowLeft') nextH = (hsv.h + 350) % 360;
          else if (e.key === 'ArrowUp') nextS = clamp(hsv.s + 0.08, 0, 1);
          else if (e.key === 'ArrowDown') nextS = clamp(hsv.s - 0.08, 0, 1);
          else return;
          e.preventDefault();
          onChange(hsvToRgb({ h: nextH, s: nextS, v: 1 }));
        }}
      />

      {/* Pointer knob */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute w-7 h-7 rounded-full border-2 border-white shadow-[0_2px_12px_rgba(0,0,0,0.75)] transition-transform duration-75"
        style={{
          left: knobPos.x,
          top: knobPos.y,
          transform: 'translate(-50%, -50%)',
          backgroundColor: `rgb(${color.r}, ${color.g}, ${color.b})`,
        }}
      />
    </div>
  );
}
