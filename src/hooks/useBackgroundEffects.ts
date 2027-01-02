import { useCallback, useEffect, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import type {
  CustomGradientPreset,
  EncodedPacket,
  LedScene,
  LedStrip,
  RGB,
  ScenePlaylistState,
  SleepTimerState,
  SunriseState,
} from '../types';
import { encodeBrightness, encodeColor, encodePower } from '../protocols/encoders';
import {
  buildWledBrightnessPayload,
  buildWledColorPayload,
  buildWledPowerPayload,
} from '../drivers/wledClient';
import { applyWhiteBalance, hsvToRgb, lerpRgb, rgbToHsv } from '../utils/color';
import {
  advanceGradientPhase,
  advanceHue,
  computeSunriseFrame,
  getEffectMinIntervalMs,
  hasMeaningfulRgbDelta,
  isSameRgb,
} from '../utils/effectMath';

type DispatchFn = (
  targets: LedStrip[],
  encoder: (strip: LedStrip) => EncodedPacket,
  options?: { silentLog?: boolean; coalesceKey?: string },
) => Promise<void>;

/**
 * Software-driven full-spectrum continuous color cycle.
 * Uses delta-time progression, meaningful RGB thresholds, white-balance calibration,
 * and batched coalesced writes so slow BLE/Wi-Fi controllers never accumulate backlogs.
 */
export function useSpectrumFlow({
  active,
  stripsRef,
  setStrips,
  dispatchToStrips,
}: {
  active: boolean;
  stripsRef: MutableRefObject<LedStrip[]>;
  setStrips: Dispatch<SetStateAction<LedStrip[]>>;
  dispatchToStrips: DispatchFn;
}) {
  const hueRef = useRef<Map<string, number>>(new Map());
  const lastRgbRef = useRef<Map<string, RGB>>(new Map());
  const lastSentAtRef = useRef<Map<string, number>>(new Map());

  const reset = useCallback(() => {
    hueRef.current.clear();
    lastRgbRef.current.clear();
    lastSentAtRef.current.clear();
  }, []);

  useEffect(() => {
    if (!active) {
      hueRef.current.clear();
      lastRgbRef.current.clear();
      lastSentAtRef.current.clear();
      return;
    }

    const TICK_MS = 90;
    let lastTickAt = performance.now();

    const intervalId = window.setInterval(() => {
      const now = performance.now();
      const elapsedMs = now - lastTickAt;
      lastTickAt = now;
      if (document.hidden) return;

      const current = stripsRef.current;
      const activeIds = new Set<string>();
      const updates = new Map<string, RGB>();
      const toSendStrips: LedStrip[] = [];
      const toSendColors = new Map<string, RGB>();

      for (const s of current) {
        if (!s.power || s.effect !== 'spectrum-flow') continue;
        activeIds.add(s.id);

        let hue = hueRef.current.get(s.id);
        if (hue === undefined) hue = rgbToHsv(s.color).h;
        const nextHue = advanceHue(hue, s.speed, elapsedMs);
        hueRef.current.set(s.id, nextHue);

        const lastAt = lastSentAtRef.current.get(s.id) ?? 0;
        const minInterval = getEffectMinIntervalMs(s.connectionType, s.speed);
        if (now - lastAt < minInterval) continue;

        const nextRgb = hsvToRgb({ h: nextHue, s: 1, v: 1 });
        const prevRgb = lastRgbRef.current.get(s.id);

        if (hasMeaningfulRgbDelta(prevRgb, nextRgb)) {
          lastSentAtRef.current.set(s.id, now);
          lastRgbRef.current.set(s.id, nextRgb);
          updates.set(s.id, nextRgb);
          if ((s.connectionType === 'ble' || s.connectionType === 'wifi') && s.connected) {
            toSendStrips.push(s);
            toSendColors.set(s.id, nextRgb);
          }
        }
      }

      for (const id of hueRef.current.keys()) {
        if (!activeIds.has(id)) {
          hueRef.current.delete(id);
          lastRgbRef.current.delete(id);
          lastSentAtRef.current.delete(id);
        }
      }

      if (updates.size > 0) {
        setStrips((prev) => {
          let changedAny = false;
          const next = prev.map((s) => {
            const nextRgb = updates.get(s.id);
            if (!nextRgb || isSameRgb(s.color, nextRgb)) return s;
            changedAny = true;
            return { ...s, color: nextRgb };
          });
          return changedAny ? next : prev;
        });
      }

      if (toSendStrips.length > 0) {
        void dispatchToStrips(
          toSendStrips,
          (st) => {
            const raw = toSendColors.get(st.id) ?? st.color;
            const calibrated = applyWhiteBalance(raw, st.whiteBalance);
            const pkt = encodeColor(
              st.protocol,
              calibrated,
              st.brightness,
              st.idealBrightnessMode,
              st.rgbOrder,
            );
            return st.connectionType === 'wifi'
              ? { ...pkt, wifiPayload: buildWledColorPayload(calibrated, st.brightness) }
              : pkt;
          },
          { silentLog: true, coalesceKey: 'spectrum' },
        );
      }
    }, TICK_MS);

    return () => window.clearInterval(intervalId);
  }, [active, stripsRef, setStrips, dispatchToStrips]);

  return { reset };
}

/**
 * Custom multi-stop gradient palette flow runner with delta-time progression,
 * duplicate-frame skipping, and coalesced multi-strip writes.
 */
export function useGradientFlow({
  activeGradientId,
  customGradients,
  stripsRef,
  setStrips,
  setActiveGradientId,
  dispatchToStrips,
}: {
  activeGradientId: string | null;
  customGradients: CustomGradientPreset[];
  stripsRef: MutableRefObject<LedStrip[]>;
  setStrips: Dispatch<SetStateAction<LedStrip[]>>;
  setActiveGradientId: Dispatch<SetStateAction<string | null>>;
  dispatchToStrips: DispatchFn;
}) {
  const customGradientsRef = useRef<CustomGradientPreset[]>(customGradients);
  customGradientsRef.current = customGradients;

  useEffect(() => {
    if (!activeGradientId) return;
    const initialPreset = customGradientsRef.current.find((g) => g.id === activeGradientId);
    if (!initialPreset || initialPreset.colors.length < 2) {
      setActiveGradientId(null);
      return;
    }

    let phase = 0;
    let lastUiColor: RGB | undefined;
    const lastSentAtByStrip = new Map<string, number>();
    let lastTickAt = performance.now();
    const TICK_MS = 100;

    const id = window.setInterval(() => {
      const now = performance.now();
      const elapsedMs = now - lastTickAt;
      lastTickAt = now;
      if (document.hidden) return;

      const preset = customGradientsRef.current.find((g) => g.id === activeGradientId);
      if (!preset || preset.colors.length < 2) {
        setActiveGradientId(null);
        return;
      }

      const targets = stripsRef.current.filter((s) => s.selected && s.power);
      if (targets.length === 0) return;

      const spd = targets[0]?.speed ?? 45;
      phase = advanceGradientPhase(phase, preset.colors.length, spd, elapsedMs);
      const i0 = Math.floor(phase) % preset.colors.length;
      const i1 = (i0 + 1) % preset.colors.length;
      const frac = phase - Math.floor(phase);
      const nextColor = lerpRgb(preset.colors[i0], preset.colors[i1], frac);

      if (!hasMeaningfulRgbDelta(lastUiColor, nextColor)) return;
      lastUiColor = nextColor;

      setStrips((prev) => {
        let changedAny = false;
        const next = prev.map((s) => {
          if (!s.selected || !s.power) return s;
          if (isSameRgb(s.color, nextColor) && s.effect === 'static') return s;
          changedAny = true;
          return { ...s, color: nextColor, effect: 'static' as const };
        });
        return changedAny ? next : prev;
      });

      const realTargets = targets.filter((s) => {
        if ((s.connectionType !== 'ble' && s.connectionType !== 'wifi') || !s.connected) {
          return false;
        }
        const prevAt = lastSentAtByStrip.get(s.id) ?? 0;
        if (now - prevAt < getEffectMinIntervalMs(s.connectionType, spd)) return false;
        lastSentAtByStrip.set(s.id, now);
        return true;
      });
      if (realTargets.length === 0) return;

      void dispatchToStrips(
        realTargets,
        (s) => {
          const calibrated = applyWhiteBalance(nextColor, s.whiteBalance);
          const pkt = encodeColor(
            s.protocol,
            calibrated,
            s.brightness,
            s.idealBrightnessMode,
            s.rgbOrder,
          );
          return s.connectionType === 'wifi'
            ? { ...pkt, wifiPayload: buildWledColorPayload(calibrated, s.brightness) }
            : pkt;
        },
        { silentLog: true, coalesceKey: 'gradient' },
      );
    }, TICK_MS);

    return () => window.clearInterval(id);
  }, [activeGradientId, stripsRef, setStrips, setActiveGradientId, dispatchToStrips]);
}

/**
 * Auto-cycles through a playlist of scenes on a configurable interval.
 */
export function usePlaylistRunner({
  playlist,
  scenesRef,
  applySceneQuietRef,
  setPlaylist,
  setPlaylistRemainingSec,
}: {
  playlist: ScenePlaylistState | null;
  scenesRef: MutableRefObject<LedScene[]>;
  applySceneQuietRef: MutableRefObject<(sc: LedScene) => void>;
  setPlaylist: Dispatch<SetStateAction<ScenePlaylistState | null>>;
  setPlaylistRemainingSec: Dispatch<SetStateAction<number>>;
}) {
  useEffect(() => {
    if (!playlist?.active) return;
    const id = window.setInterval(() => {
      const rem = Math.max(0, Math.ceil((playlist.nextSwitchAt - Date.now()) / 1000));
      setPlaylistRemainingSec((prev) => (prev === rem ? prev : rem));
      if (rem > 0 || document.hidden) return;

      const available = playlist.sceneIds
        .map((sid) => scenesRef.current.find((s) => s.id === sid))
        .filter((s): s is LedScene => Boolean(s));
      if (available.length < 2) {
        setPlaylist(null);
        return;
      }
      let nextIdx = (playlist.currentIndex + 1) % available.length;
      if (playlist.shuffle && available.length > 2) {
        do {
          nextIdx = Math.floor(Math.random() * available.length);
        } while (nextIdx === playlist.currentIndex);
      }
      const nextScene = available[nextIdx];
      applySceneQuietRef.current(nextScene);
      setPlaylist({
        ...playlist,
        currentIndex: nextIdx,
        nextSwitchAt: Date.now() + playlist.intervalSec * 1000,
      });
      setPlaylistRemainingSec(playlist.intervalSec);
    }, 1000);
    return () => window.clearInterval(id);
  }, [playlist, scenesRef, applySceneQuietRef, setPlaylist, setPlaylistRemainingSec]);
}

/**
 * Sleep timer & smooth sunset fade-out runner.
 * Sends dedicated brightness commands so the user's chosen color/mode stays untouched.
 */
export function useSleepTimerRunner({
  sleepTimer,
  stripsRef,
  langRef,
  setSleepTimer,
  setRemainingSeconds,
  setStrips,
  dispatchToStrips,
  showNotice,
}: {
  sleepTimer: SleepTimerState | null;
  stripsRef: MutableRefObject<LedStrip[]>;
  langRef: MutableRefObject<string>;
  setSleepTimer: Dispatch<SetStateAction<SleepTimerState | null>>;
  setRemainingSeconds: Dispatch<SetStateAction<number>>;
  setStrips: Dispatch<SetStateAction<LedStrip[]>>;
  dispatchToStrips: DispatchFn;
  showNotice: (msg: string) => void;
}) {
  useEffect(() => {
    if (!sleepTimer?.active) return;

    const fadeWindowSec = Math.max(
      10,
      Math.min(sleepTimer.totalSeconds, sleepTimer.fadeDurationSeconds ?? 60),
    );
    const fadeIntervalSec = Math.max(2, Math.min(10, Math.round(fadeWindowSec / 30)));
    let lastFadeStep = -1;

    const id = window.setInterval(() => {
      const rem = Math.max(0, Math.ceil((sleepTimer.endsAt - Date.now()) / 1000));
      setRemainingSeconds((prev) => (prev === rem ? prev : rem));

      if (document.hidden) return;
      const all = stripsRef.current;
      const targets = (
        sleepTimer.targetIds.length === 0
          ? all
          : all.filter((s) => sleepTimer.targetIds.includes(s.id))
      ).filter((s) => s.connectionType === 'virtual' || s.connected);
      const targetIdSet = new Set(targets.map((t) => t.id));

      if (
        sleepTimer.fadeOut &&
        rem > 0 &&
        rem <= fadeWindowSec &&
        rem % fadeIntervalSec === 0 &&
        lastFadeStep !== rem
      ) {
        lastFadeStep = rem;
        const progress = Math.min(1, Math.max(0, 1 - rem / fadeWindowSec));
        setStrips((prev) => {
          let changedAny = false;
          const next = prev.map((s) => {
            if (!targetIdSet.has(s.id)) return s;
            const base = sleepTimer.initialBrightnessMap[s.id] ?? s.brightness;
            const nextBrt = Math.max(1, Math.round(base - (base - 1) * progress));
            if (s.brightness === nextBrt) return s;
            changedAny = true;
            return { ...s, brightness: nextBrt };
          });
          return changedAny ? next : prev;
        });
        void dispatchToStrips(
          targets,
          (s) => {
            const base = sleepTimer.initialBrightnessMap[s.id] ?? s.brightness;
            const nextBrt = Math.max(1, Math.round(base - (base - 1) * progress));
            const pkt = encodeBrightness(
              s.protocol,
              nextBrt,
              s.color,
              s.idealBrightnessMode,
              s.rgbOrder,
            );
            return s.connectionType === 'wifi'
              ? { ...pkt, wifiPayload: buildWledBrightnessPayload(nextBrt) }
              : pkt;
          },
          { coalesceKey: 'sleep-fade' },
        );
      }

      if (rem <= 0) {
        setSleepTimer(null);
        setStrips((prev) => {
          let changedAny = false;
          const next = prev.map((s) => {
            if (!targetIdSet.has(s.id) || !s.power) return s;
            changedAny = true;
            return { ...s, power: false };
          });
          return changedAny ? next : prev;
        });
        void dispatchToStrips(targets, (s) => {
          const pkt = encodePower(s.protocol, false);
          return s.connectionType === 'wifi'
            ? { ...pkt, wifiPayload: buildWledPowerPayload(false) }
            : pkt;
        });
        showNotice(
          sleepTimer.isSunset
            ? langRef.current === 'en'
              ? 'Smooth sunset finished: strips turned off'
              : 'Плавный закат завершён: ленты выключены'
            : langRef.current === 'en'
              ? 'Sleep timer: strips turned off'
              : 'Таймер сна: ленты выключены',
        );
      }
    }, 1000);

    return () => window.clearInterval(id);
  }, [sleepTimer, stripsRef, langRef, setSleepTimer, setRemainingSeconds, setStrips, dispatchToStrips, showNotice]);
}

/**
 * Gentle sunrise wake-up ramp.
 * Explicitly sends BOTH brightness commands (fixing Lotus/Magic/ideal-t1/ideal-t2)
 * and optional warm color shift when useWarmPreset is enabled.
 */
export function useSunriseRunner({
  sunrise,
  stripsRef,
  langRef,
  setSunrise,
  setSunriseRemainingSeconds,
  setStrips,
  dispatchToStrips,
  showNotice,
}: {
  sunrise: SunriseState | null;
  stripsRef: MutableRefObject<LedStrip[]>;
  langRef: MutableRefObject<string>;
  setSunrise: Dispatch<SetStateAction<SunriseState | null>>;
  setSunriseRemainingSeconds: Dispatch<SetStateAction<number>>;
  setStrips: Dispatch<SetStateAction<LedStrip[]>>;
  dispatchToStrips: DispatchFn;
  showNotice: (msg: string) => void;
}) {
  useEffect(() => {
    if (!sunrise?.active) return;

    const startWarm: RGB = { r: 255, g: 68, b: 12 };
    const stepIntervalSec = Math.max(2, Math.min(10, Math.round(sunrise.totalSeconds / 40)));
    let lastBucket = -1;
    let lastSentBrt = -1;
    let lastSentColor: RGB | undefined;
    let followUpTimer: number | null = null;

    const id = window.setInterval(() => {
      const rem = Math.max(0, Math.ceil((sunrise.endsAt - Date.now()) / 1000));
      setSunriseRemainingSeconds((prev) => (prev === rem ? prev : rem));

      if (document.hidden) return;
      const all = stripsRef.current;
      const targets = (
        sunrise.targetIds.length === 0
          ? all
          : all.filter((s) => sunrise.targetIds.includes(s.id))
      ).filter((s) => s.connectionType === 'virtual' || s.connected);
      const targetIdSet = new Set(targets.map((t) => t.id));

      const progress = Math.min(1, Math.max(0, 1 - rem / Math.max(1, sunrise.totalSeconds)));
      const bucket = Math.floor(progress * 100);
      const shouldTick = rem <= 0 || (rem % stepIntervalSec === 0 && lastBucket !== bucket);

      if (shouldTick && targets.length > 0) {
        lastBucket = bucket;
        const { color: nextColor, brightness: nextBrt } = computeSunriseFrame(
          progress,
          startWarm,
          sunrise.targetColor,
          sunrise.targetBrightness,
          sunrise.useWarmPreset,
        );
        const brtChanged = nextBrt !== lastSentBrt;
        const colorChanged =
          sunrise.useWarmPreset && hasMeaningfulRgbDelta(lastSentColor, nextColor);

        if (brtChanged || colorChanged || rem <= 0) {
          lastSentBrt = nextBrt;
          if (sunrise.useWarmPreset) lastSentColor = nextColor;

          setStrips((prev) => {
            let changedAny = false;
            const next = prev.map((s) => {
              if (!targetIdSet.has(s.id)) return s;
              const targetCol = sunrise.useWarmPreset ? nextColor : s.color;
              if (
                s.power &&
                s.brightness === nextBrt &&
                (!sunrise.useWarmPreset || (s.effect === 'static' && isSameRgb(s.color, targetCol)))
              ) {
                return s;
              }
              changedAny = true;
              return sunrise.useWarmPreset
                ? { ...s, power: true, color: nextColor, brightness: nextBrt, effect: 'static' as const }
                : { ...s, power: true, brightness: nextBrt };
            });
            return changedAny ? next : prev;
          });

          const bleTargets = targets.filter((s) => s.connectionType !== 'wifi');
          const wifiTargets = targets.filter((s) => s.connectionType === 'wifi');

          // Wi-Fi WLED supports atomic power + brightness (+ optional color) in a single POST.
          if (wifiTargets.length > 0) {
            void dispatchToStrips(
              wifiTargets,
              (s) => {
                const calibrated = applyWhiteBalance(nextColor, s.whiteBalance);
                const pkt = sunrise.useWarmPreset
                  ? encodeColor(s.protocol, calibrated, nextBrt, s.idealBrightnessMode, s.rgbOrder)
                  : encodeBrightness(s.protocol, nextBrt, s.color, s.idealBrightnessMode, s.rgbOrder);
                const wifiPayload = sunrise.useWarmPreset
                  ? buildWledColorPayload(calibrated, nextBrt)
                  : buildWledBrightnessPayload(nextBrt);
                return { ...pkt, wifiPayload };
              },
              { coalesceKey: 'sunrise' },
            );
          }

          // BLE controllers (Lotus, Magic, ideal-t1, ideal-t2) ignore brightness inside color packets,
          // so always send the dedicated brightness frame (staggered 60ms after color when warm preset is on).
          if (bleTargets.length > 0) {
            if (sunrise.useWarmPreset) {
              void dispatchToStrips(
                bleTargets,
                (s) => {
                  const calibrated = applyWhiteBalance(nextColor, s.whiteBalance);
                  return encodeColor(s.protocol, calibrated, nextBrt, s.idealBrightnessMode, s.rgbOrder);
                },
                { coalesceKey: 'sunrise-color' },
              );
              if (followUpTimer) window.clearTimeout(followUpTimer);
              followUpTimer = window.setTimeout(() => {
                followUpTimer = null;
                void dispatchToStrips(
                  bleTargets,
                  (s) => {
                    const calibrated = applyWhiteBalance(nextColor, s.whiteBalance);
                    return encodeBrightness(s.protocol, nextBrt, calibrated, s.idealBrightnessMode, s.rgbOrder);
                  },
                  { coalesceKey: 'sunrise-brt' },
                );
              }, 60);
            } else {
              void dispatchToStrips(
                bleTargets,
                (s) => encodeBrightness(s.protocol, nextBrt, s.color, s.idealBrightnessMode, s.rgbOrder),
                { coalesceKey: 'sunrise-brt' },
              );
            }
          }
        }
      }

      if (rem <= 0) {
        setSunrise(null);
        showNotice(
          langRef.current === 'en' ? 'Sunrise completed' : 'Плавный рассвет завершён',
        );
      }
    }, 1000);

    return () => {
      window.clearInterval(id);
      if (followUpTimer) window.clearTimeout(followUpTimer);
    };
  }, [sunrise, stripsRef, langRef, setSunrise, setSunriseRemainingSeconds, setStrips, dispatchToStrips, showNotice]);
}
