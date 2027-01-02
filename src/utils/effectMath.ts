import type { RGB } from '../types';
import { clamp } from './color';

/**
 * Prevents timer-resume jumps on throttled mobile browsers by capping elapsed ms.
 */
export function clampElapsedMs(elapsedMs: number, maxMs = 1000): number {
  if (!Number.isFinite(elapsedMs) || elapsedMs <= 0) return 0;
  return Math.min(elapsedMs, maxMs);
}

export function isSameRgb(a: RGB | undefined, b: RGB): boolean {
  return Boolean(a && a.r === b.r && a.g === b.g && a.b === b.b);
}

/**
 * Returns true when an RGB color changed enough to warrant a BLE/Wi-Fi write
 * and React state update, preventing flicker and packet spam on slow gradients.
 */
export function hasMeaningfulRgbDelta(
  prev: RGB | undefined,
  next: RGB,
  minChannelDelta = 2,
  minTotalDelta = 3,
): boolean {
  if (!prev) return true;
  const dr = Math.abs(prev.r - next.r);
  const dg = Math.abs(prev.g - next.g);
  const db = Math.abs(prev.b - next.b);
  return dr >= minChannelDelta || dg >= minChannelDelta || db >= minChannelDelta || dr + dg + db >= minTotalDelta;
}

/**
 * Advances HSV hue in degrees/second using actual elapsed time.
 */
export function advanceHue(hue: number, speed: number, elapsedMs: number): number {
  const safeSpeed = clamp(speed, 1, 100);
  const degPerSec = 4 + (safeSpeed / 100) * 68;
  const next = (hue + degPerSec * (clampElapsedMs(elapsedMs) / 1000)) % 360;
  return next < 0 ? next + 360 : next;
}

/**
 * Advances a multi-stop gradient phase in stops/second using actual elapsed time.
 */
export function advanceGradientPhase(
  phase: number,
  stopCount: number,
  speed: number,
  elapsedMs: number,
): number {
  if (stopCount < 2) return 0;
  const safeSpeed = clamp(speed, 1, 100);
  const stopsPerSec = 0.08 + (safeSpeed / 100) * 0.65;
  const next = (phase + stopsPerSec * (clampElapsedMs(elapsedMs) / 1000)) % stopCount;
  return next < 0 ? next + stopCount : next;
}

export function computeSunriseFrame(
  progress: number,
  startWarm: RGB,
  targetColor: RGB,
  targetBrightness: number,
  useWarmPreset: boolean,
): { color: RGB; brightness: number } {
  const p = clamp(progress, 0, 1);
  const safeTarget = clamp(Math.round(targetBrightness), 1, 100);
  const brightness = clamp(Math.round(1 + (safeTarget - 1) * p), 1, safeTarget);
  const color: RGB = useWarmPreset
    ? {
        r: Math.round(startWarm.r + (targetColor.r - startWarm.r) * p),
        g: Math.round(startWarm.g + (targetColor.g - startWarm.g) * p),
        b: Math.round(startWarm.b + (targetColor.b - startWarm.b) * p),
      }
    : targetColor;
  return { color, brightness };
}

/**
 * Smoothly dims brightness from a strip's starting brightness down to 1%.
 * Independent of the strip's selected color or mode.
 */
export function computeSunsetBrightness(progress: number, startBrightness: number): number {
  const p = clamp(progress, 0, 1);
  const safeStart = clamp(Math.round(startBrightness), 1, 100);
  return clamp(Math.round(safeStart - (safeStart - 1) * p), 1, safeStart);
}

/**
 * Computes a safe minimum send interval per transport and effect speed so slow effects
 * stay quiet on radio links while fast effects remain silky smooth without flooding hardware.
 */
export function getEffectMinIntervalMs(
  connectionType: 'ble' | 'wifi' | 'virtual',
  speed: number,
): number {
  const safeSpeed = clamp(speed, 1, 100);
  const factor = (100 - safeSpeed) / 99; // 1.0 at speed 1, 0.0 at speed 100
  if (connectionType === 'virtual') {
    return Math.round(55 + factor * 95); // 55ms..150ms UI preview
  }
  if (connectionType === 'wifi') {
    return Math.round(140 + factor * 120); // 140ms..260ms for ESP32 WLED
  }
  return Math.round(115 + factor * 125); // 115ms..240ms for BLE GATT
}

