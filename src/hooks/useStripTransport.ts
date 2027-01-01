import { useCallback, useEffect, useRef, useState } from 'react';
import type { MutableRefObject } from 'react';
import type { EncodedPacket, LedStrip, PacketLogEntry, RGB } from '../types';
import {
  bytesToHex,
  encodeBrightness,
  encodeColor,
  encodeEffect,
  encodePower,
} from '../protocols/encoders';
import { sendPacketViaDriver } from '../drivers/registry';
import { buildWledColorPayload, buildWledEffectPayload } from '../drivers/wledClient';
import { applyWhiteBalance } from '../utils/color';
import { attachWifi } from '../utils/backup';

function formatTime(locale: string): string {
  return new Date().toLocaleTimeString(locale, { hour12: false });
}

export function useStripTransport(langRef: MutableRefObject<'ru' | 'en'>) {
  const [logs, setLogs] = useState<PacketLogEntry[]>([]);

  const throttleTimerRef = useRef<number | null>(null);
  const lastLiveDispatchAtRef = useRef<number>(0);
  const fadeTimerRef = useRef<number | null>(null);
  const restoreBrightnessTimerRef = useRef<number | null>(null);
  const restoreLightTimerRef = useRef<number | null>(null);
  const sceneSpeedTimerRef = useRef<number | null>(null);
  const sunriseStartTimersRef = useRef<number[]>([]);

  const appendLog = useCallback(
    (entry: Omit<PacketLogEntry, 'id' | 'timestamp'>) => {
      const newEntry: PacketLogEntry = {
        ...entry,
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        timestamp: formatTime(langRef.current === 'en' ? 'en-GB' : 'ru-RU'),
      };
      setLogs((prev) => [newEntry, ...prev].slice(0, 60));
    },
    [langRef],
  );

  const dispatchToStrips = useCallback(
    async (
      targets: LedStrip[],
      encoder: (strip: LedStrip) => EncodedPacket,
      options?: { silentLog?: boolean; coalesceKey?: string },
    ) => {
      const silent = Boolean(options?.silentLog);
      await Promise.allSettled(
        targets.map(async (strip) => {
          const packet = encoder(strip);
          const result = await sendPacketViaDriver(strip, packet, {
            coalesceKey: options?.coalesceKey,
          });
          if (!silent) {
            const hex = bytesToHex(packet.bytes);
            const plaintextHex = packet.plaintextBytes
              ? bytesToHex(packet.plaintextBytes)
              : undefined;
            appendLog({
              stripId: strip.id,
              stripName: strip.name,
              protocol: strip.protocol,
              commandLabel: packet.commandLabel,
              hex,
              plaintextHex,
              encrypted: packet.encrypted,
              delivery: result.simulated ? 'simulated' : result.delivered ? 'sent' : 'error',
              errorMessage: result.errorMessage,
            });
          }
        }),
      );
    },
    [appendLog],
  );

  // Leading + trailing throttle (55ms) for smooth real-time wheel/slider dragging
  // without flooding BLE GATT or ESP32 Wi-Fi queues.
  const scheduleDispatch = useCallback(
    (targets: LedStrip[], encoder: (strip: LedStrip) => EncodedPacket) => {
      const INTERVAL_MS = 55;
      const now = performance.now();
      const elapsed = now - lastLiveDispatchAtRef.current;

      if (throttleTimerRef.current) {
        window.clearTimeout(throttleTimerRef.current);
        throttleTimerRef.current = null;
      }

      if (elapsed >= INTERVAL_MS) {
        lastLiveDispatchAtRef.current = now;
        void dispatchToStrips(targets, encoder, { coalesceKey: 'live' });
        return;
      }

      throttleTimerRef.current = window.setTimeout(() => {
        throttleTimerRef.current = null;
        lastLiveDispatchAtRef.current = performance.now();
        void dispatchToStrips(targets, encoder, { coalesceKey: 'live' });
      }, Math.max(8, INTERVAL_MS - elapsed));
    },
    [dispatchToStrips],
  );

  const cancelPendingDispatches = useCallback(() => {
    if (throttleTimerRef.current) {
      window.clearTimeout(throttleTimerRef.current);
      throttleTimerRef.current = null;
    }
    lastLiveDispatchAtRef.current = 0;
    if (fadeTimerRef.current) {
      window.clearInterval(fadeTimerRef.current);
      fadeTimerRef.current = null;
    }
    if (restoreBrightnessTimerRef.current) {
      window.clearTimeout(restoreBrightnessTimerRef.current);
      restoreBrightnessTimerRef.current = null;
    }
    if (restoreLightTimerRef.current) {
      window.clearTimeout(restoreLightTimerRef.current);
      restoreLightTimerRef.current = null;
    }
    if (sceneSpeedTimerRef.current) {
      window.clearTimeout(sceneSpeedTimerRef.current);
      sceneSpeedTimerRef.current = null;
    }
    if (sunriseStartTimersRef.current.length > 0) {
      sunriseStartTimersRef.current.forEach((tid) => window.clearTimeout(tid));
      sunriseStartTimersRef.current = [];
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelPendingDispatches();
    };
  }, [cancelPendingDispatches]);

  const scheduleRestoreState = useCallback(
    (targets: LedStrip[], overrideColor?: RGB, overrideBrightness?: number, skipColor = false) => {
      if (restoreBrightnessTimerRef.current) {
        window.clearTimeout(restoreBrightnessTimerRef.current);
      }
      if (restoreLightTimerRef.current) {
        window.clearTimeout(restoreLightTimerRef.current);
      }
      restoreBrightnessTimerRef.current = window.setTimeout(() => {
        if (!skipColor) {
          void dispatchToStrips(targets, (s) => {
            const brt = overrideBrightness ?? s.brightness;
            const col = applyWhiteBalance(overrideColor ?? s.color, s.whiteBalance);
            if (!overrideColor && s.effect !== 'static') {
              return attachWifi(
                s,
                encodeEffect(s.protocol, s.effect, col, brt, s.speed, s.idealBrightnessMode, {
                  rainbowDirection: s.rainbowDirection,
                  idealRainbowMultCode: s.idealRainbowMultCode,
                  magicModeSubtype: s.magicModeSubtype,
                  magicEffectCode: s.magicEffectCode,
                  rgbOrder: s.rgbOrder,
                }),
                buildWledEffectPayload(s.effect, s.speed, brt, col),
              );
            }
            return attachWifi(
              s,
              encodeColor(s.protocol, col, brt, s.idealBrightnessMode, s.rgbOrder),
              buildWledColorPayload(col, brt),
            );
          });
        }
        const needSeparateBrightness = targets.filter(
          (s) =>
            s.connectionType !== 'wifi' &&
            (s.protocol === 'ideal-t1' ||
              s.protocol === 'lotus' ||
              s.protocol === 'magic' ||
              (s.protocol === 'ideal-t2' && (s.idealBrightnessMode ?? 'light') === 'light')),
        );
        if (needSeparateBrightness.length > 0) {
          restoreLightTimerRef.current = window.setTimeout(() => {
            void dispatchToStrips(needSeparateBrightness, (s) =>
              encodeBrightness(
                s.protocol,
                overrideBrightness ?? s.brightness,
                overrideColor ?? s.color,
                s.idealBrightnessMode,
                s.rgbOrder,
              ),
            );
          }, skipColor ? 0 : 120);
        }
      }, skipColor ? 130 : 260);
    },
    [dispatchToStrips],
  );

  const restoreStripAfterConnect = useCallback(
    (strip: LedStrip) => {
      if (strip.autoRestoreOnConnect === false) return;
      const connectedStrip: LedStrip = { ...strip, connected: true };
      window.setTimeout(() => {
        if (!connectedStrip.power) {
          void dispatchToStrips([connectedStrip], (s) => encodePower(s.protocol, false));
          return;
        }
        void dispatchToStrips([connectedStrip], (s) => encodePower(s.protocol, true));
        scheduleRestoreState([connectedStrip]);
      }, 280);
    },
    [dispatchToStrips, scheduleRestoreState],
  );

  return {
    logs,
    setLogs,
    appendLog,
    dispatchToStrips,
    scheduleDispatch,
    cancelPendingDispatches,
    scheduleRestoreState,
    restoreStripAfterConnect,
    fadeTimerRef,
    restoreLightTimerRef,
    sceneSpeedTimerRef,
    sunriseStartTimersRef,
  };
}
