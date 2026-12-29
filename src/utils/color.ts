import type { RGB, RgbOrder } from '../types';

export const RGB_ORDERS: ReadonlyArray<RgbOrder> = ['RGB', 'RBG', 'GRB', 'GBR', 'BRG', 'BGR'];

export function applyRgbOrder(rgb: RGB, order: RgbOrder = 'RGB'): RGB {
  switch (order) {
    case 'RBG':
      return { r: rgb.r, g: rgb.b, b: rgb.g };
    case 'GRB':
      return { r: rgb.g, g: rgb.r, b: rgb.b };
    case 'GBR':
      return { r: rgb.g, g: rgb.b, b: rgb.r };
    case 'BRG':
      return { r: rgb.b, g: rgb.r, b: rgb.g };
    case 'BGR':
      return { r: rgb.b, g: rgb.g, b: rgb.r };
    case 'RGB':
    default:
      return rgb;
  }
}

export interface HSV {
  h: number; // 0..360
  s: number; // 0..1
  v: number; // 0..1
}

export function clamp(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function rgbToHex({ r, g, b }: RGB): string {
  const toHex = (n: number) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0').toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

export function hexToRgb(hex: string): RGB | null {
  const clean = hex.trim().replace(/^#/, '');
  if (!/^[0-9a-fA-F]{6}$/.test(clean)) return null;
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

export function rgbToHsv({ r, g, b }: RGB): HSV {
  const rn = clamp(r, 0, 255) / 255;
  const gn = clamp(g, 0, 255) / 255;
  const bn = clamp(b, 0, 255) / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;

  let h = 0;
  if (d !== 0) {
    if (max === rn) h = ((gn - bn) / d) % 6;
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }

  const s = max === 0 ? 0 : d / max;
  return { h, s, v: max };
}

export function hsvToRgb({ h, s, v }: HSV): RGB {
  const hh = ((h % 360) + 360) % 360;
  const c = v * s;
  const x = c * (1 - Math.abs(((hh / 60) % 2) - 1));
  const m = v - c;

  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hh < 60) { r1 = c; g1 = x; }
  else if (hh < 120) { r1 = x; g1 = c; }
  else if (hh < 180) { g1 = c; b1 = x; }
  else if (hh < 240) { g1 = x; b1 = c; }
  else if (hh < 300) { r1 = x; b1 = c; }
  else { r1 = c; b1 = x; }

  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
  };
}

export function rgbCss(rgb: RGB, alpha = 1): string {
  return alpha >= 1
    ? `rgb(${rgb.r}, ${rgb.g}, ${rgb.b})`
    : `rgba(${rgb.r}, ${rgb.g}, ${rgb.b}, ${alpha})`;
}

export const DEFAULT_WHITE_BALANCE = { r: 1, g: 1, b: 1 } as const;

export function sanitizeWhiteBalance(wb?: { r: number; g: number; b: number } | null): {
  r: number;
  g: number;
  b: number;
} {
  if (!wb) return { ...DEFAULT_WHITE_BALANCE };
  const safe = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) ? clamp(Math.round(v * 100) / 100, 0.4, 1) : 1;
  return { r: safe(wb.r), g: safe(wb.g), b: safe(wb.b) };
}

export function applyWhiteBalance(
  rgb: RGB,
  wb?: { r: number; g: number; b: number } | null,
): RGB {
  if (!wb) return rgb;
  const safe = sanitizeWhiteBalance(wb);
  if (safe.r === 1 && safe.g === 1 && safe.b === 1) return rgb;
  return {
    r: clamp(Math.round(rgb.r * safe.r), 0, 255),
    g: clamp(Math.round(rgb.g * safe.g), 0, 255),
    b: clamp(Math.round(rgb.b * safe.b), 0, 255),
  };
}

export function lerpRgb(a: RGB, b: RGB, t: number): RGB {
  const k = clamp(t, 0, 1);
  return {
    r: Math.round(a.r + (b.r - a.r) * k),
    g: Math.round(a.g + (b.g - a.g) * k),
    b: Math.round(a.b + (b.b - a.b) * k),
  };
}

