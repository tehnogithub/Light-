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

interface ThrottleSlot {
  timer: number | null;
  lastAt: number;
  finalLogTimer: number | null;
  seq: number;
  lastLoggedSeq: number;
  lastOutcome: { seq: number; entry: Omit<PacketLogEntry, 'id' | 'timestamp'> } | null;
  pendingLogSeq: number | null;
  forceLogNext: boolean;
}

export interface ScheduleDispatchOptions {
  channel?: string;
  silentLog?: boolean;
}

export function useStripTransport(langRef: MutableRefObject<'ru' | 'en'>) {
  const [logs, setLogs] = useState<PacketLogEntry[]>([]);

  const throttleSlotsRef = useRef<Map<string, ThrottleSlot>>(new Map());
  const restoreConnectTimersRef = useRef<Map<string, number>>(new Map());
  const fadeTimerRef = useRef<number | null>(null);
  const restoreBrightnessTimersRef = useRef<Map<string, number>>(new Map());
  const restoreLightTimersRef = useRef<Map<string, number>>(new Map());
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

  // Per-strip, per-channel leading + trailing throttle (55ms) so simultaneous sliders
  // never overwrite each other. Continuous drags stay silentLog and log only the real
  // delivery outcome of the settled request (no fabricated "sent" entries).
  const scheduleDispatch = useCallback(
    (
      targets: LedStrip[],
      encoder: (strip: LedStrip) => EncodedPacket,
      options?: ScheduleDispatchOptions,
    ) => {
      const INTERVAL_MS = 55;
      const FINAL_LOG_DEBOUNCE_MS = 240;
      const channel = options?.channel ?? 'live';
      const silentDuringDrag = options?.silentLog ?? false;

      for (const strip of targets) {
        const slotKey = `${strip.id}:${channel}`;
        let slot = throttleSlotsRef.current.get(slotKey);
        if (!slot) {
          slot = {
            timer: null,
            lastAt: 0,
            finalLogTimer: null,
            seq: 0,
            lastLoggedSeq: 0,
            lastOutcome: null,
            pendingLogSeq: null,
            forceLogNext: false,
          };
          throttleSlotsRef.current.set(slotKey, slot);
        }

        const currentSlot = slot;
        const sendOne = (silent: boolean) => {
          const shouldLogNow = !silent || currentSlot.forceLogNext;
          if (currentSlot.forceLogNext) {
            currentSlot.forceLogNext = false;
          }
          currentSlot.seq += 1;
          const mySeq = currentSlot.seq;
          const packet = encoder(strip);

          void sendPacketViaDriver(strip, packet, { coalesceKey: channel }).then((result) => {
            const entry: Omit<PacketLogEntry, 'id' | 'timestamp'> = {
              stripId: strip.id,
              stripName: strip.name,
              protocol: strip.protocol,
              commandLabel: packet.commandLabel,
              hex: bytesToHex(packet.bytes),
              plaintextHex: packet.plaintextBytes ? bytesToHex(packet.plaintextBytes) : undefined,
              encrypted: packet.encrypted,
              delivery: result.simulated ? 'simulated' : result.delivered ? 'sent' : 'error',
              errorMessage: result.errorMessage,
            };
            if (mySeq >= (currentSlot.lastOutcome?.seq ?? 0)) {
              currentSlot.lastOutcome = { seq: mySeq, entry };
            }
            if (
              shouldLogNow ||
              (currentSlot.pendingLogSeq === mySeq && currentSlot.lastLoggedSeq < mySeq)
            ) {
              if (currentSlot.pendingLogSeq === mySeq) {
                currentSlot.pendingLogSeq = null;
              }
              currentSlot.lastLoggedSeq = Math.max(currentSlot.lastLoggedSeq, mySeq);
              appendLog(entry);
            }
          });
        };

        if (silentDuringDrag) {
          currentSlot.pendingLogSeq = null;
          if (currentSlot.finalLogTimer !== null) {
            window.clearTimeout(currentSlot.finalLogTimer);
          }
          currentSlot.finalLogTimer = window.setTimeout(() => {
            currentSlot.finalLogTimer = null;
            if (currentSlot.timer !== null) {
              currentSlot.forceLogNext = true;
              return;
            }
            if (
              currentSlot.lastOutcome &&
              currentSlot.lastOutcome.seq === currentSlot.seq &&
              currentSlot.lastLoggedSeq < currentSlot.seq
            ) {
              currentSlot.lastLoggedSeq = currentSlot.seq;
              appendLog(currentSlot.lastOutcome.entry);
            } else if (currentSlot.lastLoggedSeq < currentSlot.seq) {
              currentSlot.pendingLogSeq = currentSlot.seq;
            }
          }, FINAL_LOG_DEBOUNCE_MS);
        }

        const now = performance.now();
        const elapsed = now - currentSlot.lastAt;

        if (currentSlot.timer !== null) {
          window.clearTimeout(currentSlot.timer);
          currentSlot.timer = null;
        }

        if (elapsed >= INTERVAL_MS) {
          currentSlot.lastAt = now;
          sendOne(silentDuringDrag);
          continue;
        }

        currentSlot.timer = window.setTimeout(() => {
          currentSlot.timer = null;
          currentSlot.lastAt = performance.now();
          sendOne(silentDuringDrag);
        }, Math.max(8, INTERVAL_MS - elapsed));
      }
    },
    [appendLog],
  );

  const cancelPendingDispatches = useCallback(() => {
    throttleSlotsRef.current.forEach((slot) => {
      if (slot.timer !== null) window.clearTimeout(slot.timer);
      if (slot.finalLogTimer !== null) window.clearTimeout(slot.finalLogTimer);
    });
    throttleSlotsRef.current.clear();

    restoreConnectTimersRef.current.forEach((tid) => window.clearTimeout(tid));
    restoreConnectTimersRef.current.clear();

    restoreBrightnessTimersRef.current.forEach((tid) => window.clearTimeout(tid));
    restoreBrightnessTimersRef.current.clear();

    restoreLightTimersRef.current.forEach((tid) => window.clearTimeout(tid));
    restoreLightTimersRef.current.clear();

    if (fadeTimerRef.current) {
      window.clearInterval(fadeTimerRef.current);
      fadeTimerRef.current = null;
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

  const clearStripDispatchSlots = useCallback((stripId: string) => {
    const prefix = `${stripId}:`;
    for (const [key, slot] of Array.from(throttleSlotsRef.current.entries())) {
      if (key.startsWith(prefix)) {
        if (slot.timer !== null) window.clearTimeout(slot.timer);
        if (slot.finalLogTimer !== null) window.clearTimeout(slot.finalLogTimer);
        throttleSlotsRef.current.delete(key);
      }
    }
    const reconnectTimer = restoreConnectTimersRef.current.get(stripId);
    if (reconnectTimer !== undefined) {
      window.clearTimeout(reconnectTimer);
      restoreConnectTimersRef.current.delete(stripId);
    }
    const restoreBrtTimer = restoreBrightnessTimersRef.current.get(stripId);
    if (restoreBrtTimer !== undefined) {
      window.clearTimeout(restoreBrtTimer);
      restoreBrightnessTimersRef.current.delete(stripId);
    }
    const restoreLightTimer = restoreLightTimersRef.current.get(stripId);
    if (restoreLightTimer !== undefined) {
      window.clearTimeout(restoreLightTimer);
      restoreLightTimersRef.current.delete(stripId);
    }
  }, []);

  useEffect(() => {
    return () => {
      cancelPendingDispatches();
    };
  }, [cancelPendingDispatches]);

  const scheduleRestoreState = useCallback(
    (targets: LedStrip[], overrideColor?: RGB, overrideBrightness?: number, skipColor = false) => {
      for (const target of targets) {
        const prevBrt = restoreBrightnessTimersRef.current.get(target.id);
        if (prevBrt !== undefined) window.clearTimeout(prevBrt);
        const prevLight = restoreLightTimersRef.current.get(target.id);
        if (prevLight !== undefined) window.clearTimeout(prevLight);

        const needSeparateBrightness =
          target.connectionType !== 'wifi' &&
          (target.protocol === 'ideal-t1' ||
            target.protocol === 'lotus' ||
            target.protocol === 'magic' ||
            (target.protocol === 'ideal-t2' && (target.idealBrightnessMode ?? 'light') === 'light'));

        const timerId = window.setTimeout(() => {
          restoreBrightnessTimersRef.current.delete(target.id);
          if (!skipColor) {
            void dispatchToStrips([target], (s) => {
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
          if (needSeparateBrightness) {
            const lightTimerId = window.setTimeout(() => {
              restoreLightTimersRef.current.delete(target.id);
              void dispatchToStrips([target], (s) =>
                encodeBrightness(
                  s.protocol,
                  overrideBrightness ?? s.brightness,
                  overrideColor ?? s.color,
                  s.idealBrightnessMode,
                  s.rgbOrder,
                ),
              );
            }, skipColor ? 0 : 120);
            restoreLightTimersRef.current.set(target.id, lightTimerId);
          }
        }, skipColor ? 130 : 260);
        restoreBrightnessTimersRef.current.set(target.id, timerId);
      }
    },
    [dispatchToStrips],
  );

  const restoreStripAfterConnect = useCallback(
    (strip: LedStrip) => {
      if (strip.autoRestoreOnConnect === false) return;
      const existing = restoreConnectTimersRef.current.get(strip.id);
      if (existing !== undefined) {
        window.clearTimeout(existing);
      }
      const connectedStrip: LedStrip = { ...strip, connected: true };
      const timerId = window.setTimeout(() => {
        restoreConnectTimersRef.current.delete(strip.id);
        if (!connectedStrip.power) {
          void dispatchToStrips([connectedStrip], (s) => encodePower(s.protocol, false));
          return;
        }
        void dispatchToStrips([connectedStrip], (s) => encodePower(s.protocol, true));
        scheduleRestoreState([connectedStrip]);
      }, 280);
      restoreConnectTimersRef.current.set(strip.id, timerId);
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
    clearStripDispatchSlots,
    scheduleRestoreState,
    restoreStripAfterConnect,
    fadeTimerRef,
    restoreLightTimersRef,
    sceneSpeedTimerRef,
    sunriseStartTimersRef,
  };
}
