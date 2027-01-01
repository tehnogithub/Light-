import type { EffectId, EncodedPacket, LedStrip, RGB } from '../types';
import { clamp } from '../utils/color';

export type WledStatePayload = Record<string, unknown>;

export interface WledInfo {
  ver?: string;
  name?: string;
  leds?: { count?: number };
  mac?: string;
}

export interface WledState {
  on?: boolean;
  bri?: number; // 0..255
  seg?: Array<{
    col?: number[][];
    fx?: number;
    sx?: number;
  }>;
}

export type WledProbeErrorCode =
  | 'invalid-url'
  | 'mixed-content'
  | 'timeout'
  | 'not-wled'
  | 'network-or-cors';

export type WledProbeResult =
  | {
      ok: true;
      baseUrl: string;
      info: WledInfo;
      state: WledState | null;
    }
  | {
      ok: false;
      baseUrl?: string;
      code: WledProbeErrorCode;
      messageRu: string;
      messageEn: string;
    };

/**
 * Normalizes user-entered WLED address (IP, hostname, or full URL).
 * Returns null if the input cannot be parsed as http/https.
 */
export function normalizeWledUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(trimmed) && !/^https?:\/\//i.test(trimmed)) {
    return null;
  }
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;

  // Reject incomplete IPv4 / trailing-dot hosts BEFORE `new URL(...)`, because WHATWG
  // silently coerces "http://192.168.1." into "http://192.168.0.1/".
  const authorityMatch = withScheme.match(/^https?:\/\/([^/?#]+)/i);
  if (!authorityMatch) return null;
  const authority = authorityMatch[1];
  const hostPart = authority.startsWith('[')
    ? authority
    : authority.split(':')[0];
  if (!hostPart) return null;
  if (!hostPart.startsWith('[')) {
    if (hostPart.endsWith('.') || hostPart.startsWith('.') || hostPart.includes('..')) {
      return null;
    }
    if (/^[0-9.]+$/.test(hostPart)) {
      const octets = hostPart.split('.');
      if (octets.length !== 4) return null;
      for (const octet of octets) {
        if (!/^\d{1,3}$/.test(octet)) return null;
        const n = Number(octet);
        if (!Number.isInteger(n) || n < 0 || n > 255) return null;
      }
    }
  }

  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (!parsed.hostname) return null;
    const path = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.protocol}//${parsed.host}${path}`;
  } catch {
    return null;
  }
}

export function isAppOnHttps(): boolean {
  return typeof window !== 'undefined' && window.location?.protocol === 'https:';
}

export function isMixedContentUrl(baseUrl: string, appIsHttps = isAppOnHttps()): boolean {
  return appIsHttps && /^http:\/\//i.test(baseUrl.trim());
}

/**
 * Maps app EffectId values to documented WLED firmware effect IDs.
 * 0=Solid, 2=Breathe, 9=Rainbow, 12=Fade, 23=Strobe, 28=Chase.
 */
export function effectToWledFx(effect: EffectId): number {
  switch (effect) {
    case 'breathe':
      return 2;
    case 'rainbow':
    case 'rainbow-wave':
    case 'spectrum-flow':
      return 9;
    case 'fade':
      return 12;
    case 'strobe':
      return 23;
    case 'chase':
      return 28;
    case 'jump':
    case 'static':
    default:
      return 0;
  }
}

function toWledBri(percent: number): number {
  return clamp(Math.round((clamp(percent, 1, 100) / 100) * 255), 1, 255);
}

function toWledSpeed(percent: number): number {
  return clamp(Math.round((clamp(percent, 0, 100) / 100) * 255), 0, 255);
}

export function buildWledPowerPayload(on: boolean): WledStatePayload {
  return { on: Boolean(on) };
}

export function buildWledColorPayload(rgb: RGB, brightness: number): WledStatePayload {
  const r = clamp(Math.round(rgb.r), 0, 255);
  const g = clamp(Math.round(rgb.g), 0, 255);
  const b = clamp(Math.round(rgb.b), 0, 255);
  return {
    on: true,
    bri: toWledBri(brightness),
    seg: [{ id: 0, fx: 0, col: [[r, g, b]] }],
  };
}

export function buildWledBrightnessPayload(brightness: number): WledStatePayload {
  return { on: true, bri: toWledBri(brightness) };
}

export function buildWledEffectPayload(
  effect: EffectId,
  speed: number,
  brightness?: number,
  color?: RGB,
): WledStatePayload {
  const seg: Record<string, unknown> = {
    id: 0,
    fx: effectToWledFx(effect),
    sx: toWledSpeed(speed),
  };
  if (color) {
    seg.col = [[clamp(Math.round(color.r), 0, 255), clamp(Math.round(color.g), 0, 255), clamp(Math.round(color.b), 0, 255)]];
  }
  const payload: WledStatePayload = { on: true, seg: [seg] };
  if (typeof brightness === 'number') payload.bri = toWledBri(brightness);
  return payload;
}

export function buildWledSpeedPayload(speed: number): WledStatePayload {
  return { seg: [{ id: 0, sx: toWledSpeed(speed) }] };
}

export function wledPayloadToPacket(payload: WledStatePayload, label: string): EncodedPacket {
  const json = JSON.stringify(payload);
  return {
    commandLabel: label,
    bytes: new TextEncoder().encode(json),
    encrypted: false,
    wifiPayload: payload,
  };
}

/**
 * Verifies that the target address responds with a real WLED JSON API (`/json/info`).
 * Never fakes success; reports mixed-content, CORS/network, timeout, and non-WLED honestly.
 */
export async function probeWledDevice(
  rawAddress: string,
  timeoutMs = 3500,
): Promise<WledProbeResult> {
  const baseUrl = normalizeWledUrl(rawAddress);
  if (!baseUrl) {
    return {
      ok: false,
      code: 'invalid-url',
      messageRu: 'Введите корректный IP-адрес или URL (например, 192.168.1.50).',
      messageEn: 'Enter a valid IP address or URL (e.g. 192.168.1.50).',
    };
  }

  if (isMixedContentUrl(baseUrl)) {
    return {
      ok: false,
      baseUrl,
      code: 'mixed-content',
      messageRu:
        'Браузер блокирует HTTP-запросы к локальным IP с HTTPS-страницы (mixed content). Используйте HTTPS-шлюз/прокси в локальной сети, локальный запуск по HTTP или разрешите небезопасный контент для этого сайта.',
      messageEn:
        'Browsers block HTTP requests to local IPs from HTTPS pages (mixed content). Use a local HTTPS proxy/gateway, open the app locally over HTTP, or allow insecure content for this site.',
    };
  }

  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const infoRes = await fetch(`${baseUrl}/json/info`, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' },
    });
    if (!infoRes.ok) {
      return {
        ok: false,
        baseUrl,
        code: 'not-wled',
        messageRu: `Устройство ответило кодом ${infoRes.status} — не похоже на WLED API.`,
        messageEn: `Device responded with status ${infoRes.status} — does not look like WLED API.`,
      };
    }

    const info = (await infoRes.json()) as WledInfo;
    if (!info || typeof info !== 'object' || (!info.ver && !info.leds && !info.name)) {
      return {
        ok: false,
        baseUrl,
        code: 'not-wled',
        messageRu: 'Ответ не соответствует формату WLED (/json/info).',
        messageEn: 'Response does not match WLED /json/info format.',
      };
    }

    let state: WledState | null = null;
    try {
      const stateRes = await fetch(`${baseUrl}/json/state`, {
        method: 'GET',
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (stateRes.ok) state = (await stateRes.json()) as WledState;
    } catch {
      // Optional state read failure does not invalidate a verified WLED /json/info probe
    }

    return { ok: true, baseUrl, info, state };
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      return {
        ok: false,
        baseUrl,
        code: 'timeout',
        messageRu: 'Контроллер не ответил вовремя. Проверьте IP и что телефон в той же Wi-Fi сети.',
        messageEn: 'Controller timed out. Check the IP and ensure you are on the same Wi-Fi network.',
      };
    }
    return {
      ok: false,
      baseUrl,
      code: 'network-or-cors',
      messageRu:
        'Не удалось подключиться (сеть, CORS или ограничение браузера для локальной сети). Проверьте доступность адреса.',
      messageEn:
        'Connection failed (network, CORS, or browser local-network policy). Check that the address is reachable.',
    };
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export function extractStripStateFromWled(
  state: WledState | null | undefined,
): Partial<Pick<LedStrip, 'power' | 'color' | 'brightness'>> | null {
  if (!state || typeof state !== 'object') return null;
  const result: Partial<Pick<LedStrip, 'power' | 'color' | 'brightness'>> = {};
  if (typeof state.on === 'boolean') result.power = state.on;
  if (typeof state.bri === 'number' && Number.isFinite(state.bri)) {
    result.brightness = clamp(Math.round((state.bri / 255) * 100), 1, 100);
  }
  const primary = state.seg?.[0]?.col?.[0];
  if (Array.isArray(primary) && primary.length >= 3) {
    result.color = {
      r: clamp(Math.round(Number(primary[0]) || 0), 0, 255),
      g: clamp(Math.round(Number(primary[1]) || 0), 0, 255),
      b: clamp(Math.round(Number(primary[2]) || 0), 0, 255),
    };
  }
  return Object.keys(result).length > 0 ? result : null;
}
