import type { EncodedPacket, LedStrip } from '../types';
import { getCurrentLang } from '../i18n';
import type { DeviceDriver, DriverCapabilities, DriverSendResult, SendOptions } from './types';
import {
  extractStripStateFromWled,
  isMixedContentUrl,
  type WledState,
  type WledStatePayload,
} from './wledClient';

export const WLED_CAPABILITIES: DriverCapabilities = {
  power: true,
  color: true,
  brightness: true,
  effects: true,
  speed: true,
  stateQuery: true,
  hardwareClock: false,
  hardwareSchedule: false,
  multEffect: false,
  magicSubtypes: false,
  whiteBalance: true,
  rgbOrder: false, // Configured inside WLED firmware
};

interface ActiveRequest {
  controller: AbortController;
  abortedByPowerOff: boolean;
  isPowerOff: boolean;
}

const pendingByDevice = new Map<
  string,
  { payload: WledStatePayload; packet: EncodedPacket; waiters: Array<(r: DriverSendResult) => void> }
>();
const inFlightDevices = new Set<string>();
const activeRequestsByStrip = new Map<string, Set<ActiveRequest>>();
const powerOffEpochByStrip = new Map<string, number>();

export function getWledPowerOffEpoch(stripId: string): number {
  return powerOffEpochByStrip.get(stripId) ?? 0;
}

function trackActiveRequest(stripId: string, req: ActiveRequest): void {
  let set = activeRequestsByStrip.get(stripId);
  if (!set) {
    set = new Set();
    activeRequestsByStrip.set(stripId, set);
  }
  set.add(req);
}

function untrackActiveRequest(stripId: string, req: ActiveRequest): void {
  const set = activeRequestsByStrip.get(stripId);
  if (!set) return;
  set.delete(req);
  if (set.size === 0) activeRequestsByStrip.delete(stripId);
}

async function postWledStateOnce(
  stripId: string,
  baseUrl: string,
  payload: WledStatePayload,
  isPowerOff: boolean,
  timeoutMs = 3000,
): Promise<{ ok: boolean; status?: number; error?: string; abortedByPowerOff?: boolean }> {
  const controller = new AbortController();
  const activeReq: ActiveRequest = { controller, abortedByPowerOff: false, isPowerOff };
  trackActiveRequest(stripId, activeReq);
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${baseUrl}/json/state`, {
      method: 'POST',
      signal: controller.signal,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    if (activeReq.abortedByPowerOff) {
      return { ok: false, abortedByPowerOff: true };
    }
    if (!res.ok) {
      return { ok: false, status: res.status, error: `HTTP ${res.status}` };
    }
    return { ok: true, status: res.status };
  } catch (err) {
    if (activeReq.abortedByPowerOff) {
      return { ok: false, abortedByPowerOff: true };
    }
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err ?? 'Network error'),
    };
  } finally {
    globalThis.clearTimeout(timer);
    untrackActiveRequest(stripId, activeReq);
  }
}

async function sendWithRetry(
  stripId: string,
  baseUrl: string,
  payload: WledStatePayload,
  packet?: EncodedPacket,
  requestEpoch = 0,
): Promise<DriverSendResult> {
  const isEn = getCurrentLang() === 'en';
  const isPowerOff = payload.on === false;
  const cancelledResult = (): DriverSendResult => ({
    delivered: false,
    simulated: false,
    packet,
    errorMessage: isEn ? 'Cancelled by power off.' : 'Отменено выключением.',
  });

  if (isMixedContentUrl(baseUrl)) {
    return {
      delivered: false,
      simulated: false,
      packet,
      errorMessage: isEn
        ? 'Blocked by browser mixed-content policy (HTTP from HTTPS).'
        : 'Заблокировано браузером: HTTP-запрос с HTTPS-страницы.',
    };
  }

  if (!isPowerOff && (powerOffEpochByStrip.get(stripId) ?? 0) !== requestEpoch) {
    return cancelledResult();
  }

  let res = await postWledStateOnce(stripId, baseUrl, payload, isPowerOff);
  if (res.abortedByPowerOff || (!isPowerOff && (powerOffEpochByStrip.get(stripId) ?? 0) !== requestEpoch)) {
    return cancelledResult();
  }

  if (!res.ok && !res.status) {
    // 1 silent retry for transient Wi-Fi packet drops
    await new Promise((r) => globalThis.setTimeout(r, 80));
    if (!isPowerOff && (powerOffEpochByStrip.get(stripId) ?? 0) !== requestEpoch) {
      return cancelledResult();
    }
    res = await postWledStateOnce(stripId, baseUrl, payload, isPowerOff);
    if (res.abortedByPowerOff) {
      return cancelledResult();
    }
  }

  if (res.ok) {
    return { delivered: true, simulated: false, packet };
  }
  return {
    delivered: false,
    simulated: false,
    packet,
    errorMessage: res.error || (isEn ? 'WLED request failed.' : 'Ошибка запроса WLED.'),
  };
}

/**
 * Real Wi-Fi driver for WLED / ESP32 controllers via JSON API.
 * Uses per-device coalescing so rapid slider/wheel drags never flood ESP32.
 */
export const wledDriver: DeviceDriver = {
  id: 'wifi-wled',
  transport: 'wifi',

  getCapabilities(): DriverCapabilities {
    return WLED_CAPABILITIES;
  },

  async sendPacket(
    strip: LedStrip,
    packet: EncodedPacket,
    options?: SendOptions,
  ): Promise<DriverSendResult> {
    const isEn = getCurrentLang() === 'en';
    const baseUrl = strip.wifiUrl?.trim();
    if (!baseUrl) {
      return {
        delivered: false,
        simulated: false,
        packet,
        errorMessage: isEn ? 'Wi-Fi address is not configured.' : 'Не указан Wi-Fi адрес контроллера.',
      };
    }

    const payload = packet.wifiPayload;
    if (!payload) {
      return {
        delivered: false,
        simulated: false,
        packet,
        errorMessage: isEn
          ? 'Command is not supported by WLED Wi-Fi.'
          : 'Команда не поддерживается WLED Wi-Fi.',
      };
    }

    if (payload.on === false) {
      const nextEpoch = (powerOffEpochByStrip.get(strip.id) ?? 0) + 1;
      powerOffEpochByStrip.set(strip.id, nextEpoch);

      // Cancel queued non-power-off updates for this strip.
      const stripPrefix = `${strip.id}:`;
      for (const [key, entry] of Array.from(pendingByDevice.entries())) {
        if (key.startsWith(stripPrefix) && entry.payload.on !== false) {
          pendingByDevice.delete(key);
          for (const waiter of entry.waiters) {
            waiter({
              delivered: false,
              simulated: false,
              packet: entry.packet,
              errorMessage: isEn ? 'Cancelled by power off.' : 'Отменено выключением.',
            });
          }
        }
      }

      // Abort any in-flight non-power-off HTTP requests so slow Wi-Fi responses cannot overwrite off.
      const activeSet = activeRequestsByStrip.get(strip.id);
      if (activeSet) {
        for (const req of Array.from(activeSet)) {
          if (!req.isPowerOff) {
            req.abortedByPowerOff = true;
            req.controller.abort();
          }
        }
      }
    }

    const requestEpoch = powerOffEpochByStrip.get(strip.id) ?? 0;

    if (options?.coalesceKey) {
      const queueKey = `${strip.id}:${options.coalesceKey}`;
      if (inFlightDevices.has(queueKey)) {
        return new Promise<DriverSendResult>((resolve) => {
          const existing = pendingByDevice.get(queueKey);
          if (existing) {
            existing.payload = payload;
            existing.packet = packet;
            existing.waiters.push(resolve);
          } else {
            pendingByDevice.set(queueKey, { payload, packet, waiters: [resolve] });
          }
        });
      }

      inFlightDevices.add(queueKey);
      try {
        const firstResult = await sendWithRetry(strip.id, baseUrl, payload, packet, requestEpoch);
        while (pendingByDevice.has(queueKey)) {
          const next = pendingByDevice.get(queueKey)!;
          pendingByDevice.delete(queueKey);
          const nextEpoch = powerOffEpochByStrip.get(strip.id) ?? 0;
          const nextResult = await sendWithRetry(strip.id, baseUrl, next.payload, next.packet, nextEpoch);
          for (const w of next.waiters) w(nextResult);
        }
        return firstResult;
      } finally {
        inFlightDevices.delete(queueKey);
      }
    }

    return sendWithRetry(strip.id, baseUrl, payload, packet, requestEpoch);
  },

  async queryState(
    strip: LedStrip,
  ): Promise<Partial<Pick<LedStrip, 'power' | 'color' | 'brightness'>> | null> {
    const baseUrl = strip.wifiUrl?.trim();
    if (!baseUrl || isMixedContentUrl(baseUrl)) return null;
    const epochBefore = getWledPowerOffEpoch(strip.id);
    const controller = new AbortController();
    const timer = globalThis.setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch(`${baseUrl}/json/state`, {
        method: 'GET',
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) return null;
      if (getWledPowerOffEpoch(strip.id) !== epochBefore) return null;
      const state = (await res.json()) as WledState;
      if (getWledPowerOffEpoch(strip.id) !== epochBefore) return null;
      return extractStripStateFromWled(state);
    } catch {
      return null;
    } finally {
      globalThis.clearTimeout(timer);
    }
  },
};
