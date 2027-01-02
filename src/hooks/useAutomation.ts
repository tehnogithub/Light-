import { useCallback, useEffect, useRef, useState } from 'react';
import type { Dispatch, MutableRefObject, SetStateAction } from 'react';
import type {
  EncodedPacket,
  LedScene,
  LedStrip,
  RGB,
  ScheduleItem,
  SleepTimerState,
  SunriseState,
} from '../types';
import {
  encodeBrightness,
  encodeColor,
  encodeHardwareSchedule,
  encodePower,
  encodeSyncClock,
} from '../protocols/encoders';
import { getStripCapabilities } from '../drivers/registry';
import {
  buildWledBrightnessPayload,
  buildWledColorPayload,
  buildWledPowerPayload,
} from '../drivers/wledClient';
import { applyWhiteBalance } from '../utils/color';
import { attachWifi } from '../utils/backup';
import { PRESET_SCENE_TEXT } from '../i18n';
import { evaluateDueSchedules } from '../utils/scheduleRunner';
import { useSleepTimerRunner, useSunriseRunner } from './useBackgroundEffects';

interface UseAutomationParams {
  schedules: ScheduleItem[];
  stripsRef: MutableRefObject<LedStrip[]>;
  scenesRef: MutableRefObject<LedScene[]>;
  langRef: MutableRefObject<'ru' | 'en'>;
  sunriseStartTimersRef: MutableRefObject<number[]>;
  setStrips: Dispatch<SetStateAction<LedStrip[]>>;
  setSchedules: Dispatch<SetStateAction<ScheduleItem[]>>;
  dispatchToStrips: (
    targets: LedStrip[],
    encoder: (strip: LedStrip) => EncodedPacket,
    options?: { silentLog?: boolean; coalesceKey?: string },
  ) => Promise<void>;
  scheduleRestoreState: (
    targets: LedStrip[],
    overrideColor?: RGB,
    overrideBrightness?: number,
    skipColor?: boolean,
  ) => void;
  showNotice: (text: string) => void;
}

export function useAutomation({
  schedules,
  stripsRef,
  scenesRef,
  langRef,
  sunriseStartTimersRef,
  setStrips,
  setSchedules,
  dispatchToStrips,
  scheduleRestoreState,
  showNotice,
}: UseAutomationParams) {
  const schedulesRef = useRef<ScheduleItem[]>(schedules);
  schedulesRef.current = schedules;
  const triggeredKeysRef = useRef<Set<string>>(new Set());
  const [sleepTimer, setSleepTimer] = useState<SleepTimerState | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [sunrise, setSunrise] = useState<SunriseState | null>(null);
  const [sunriseRemainingSeconds, setSunriseRemainingSeconds] = useState(0);

  const handleStartSleepTimer = useCallback(
    (
      minutes: number,
      fadeOut: boolean,
      targetIds: string[],
      fadeDurationSeconds?: number,
      isSunset?: boolean,
    ) => {
      const totalSeconds = Math.max(60, Math.round(minutes * 60));
      const initialBrightnessMap: Record<string, number> = {};
      stripsRef.current.forEach((s) => {
        initialBrightnessMap[s.id] = s.brightness;
      });
      setSleepTimer({
        active: true,
        endsAt: Date.now() + totalSeconds * 1000,
        totalSeconds,
        fadeOut,
        fadeDurationSeconds,
        isSunset,
        targetIds,
        initialBrightnessMap,
      });
      setRemainingSeconds(totalSeconds);
      showNotice(
        isSunset
          ? langRef.current === 'en'
            ? `Smooth sunset started for ${minutes} min`
            : `Плавный закат запущен на ${minutes} мин`
          : langRef.current === 'en'
            ? `Sleep timer set for ${minutes} min`
            : `Таймер сна запущен на ${minutes} мин`,
      );
    },
    [langRef, showNotice, stripsRef],
  );

  const handleCancelSleepTimer = useCallback(() => {
    setSleepTimer(null);
    setRemainingSeconds(0);
    const isEn = langRef.current === 'en';
    showNotice(
      sleepTimer?.isSunset
        ? isEn
          ? 'Smooth sunset cancelled'
          : 'Плавный закат отменён'
        : isEn
          ? 'Sleep timer cancelled'
          : 'Таймер сна отменён',
    );
  }, [langRef, showNotice, sleepTimer?.isSunset]);

  useSleepTimerRunner({
    sleepTimer,
    stripsRef,
    langRef,
    setSleepTimer,
    setRemainingSeconds,
    setStrips,
    dispatchToStrips,
    showNotice,
  });

  const handleStartSunrise = useCallback(
    (
      minutes: number,
      targetBrightness: number,
      useWarmPreset: boolean,
      targetIds: string[],
    ) => {
      if (sunriseStartTimersRef.current.length > 0) {
        sunriseStartTimersRef.current.forEach((tid) => window.clearTimeout(tid));
        sunriseStartTimersRef.current = [];
      }

      const totalSeconds = Math.max(60, Math.round(minutes * 60));
      const safeTargetBrt = Math.max(10, Math.min(100, Math.round(targetBrightness)));
      const all = stripsRef.current;
      const targets = (
        targetIds.length === 0 ? all : all.filter((s) => targetIds.includes(s.id))
      ).filter((s) => s.connectionType === 'virtual' || s.connected);
      const primaryColor =
        targets[0]?.color ?? all.find((s) => s.selected)?.color ?? { r: 255, g: 132, b: 48 };
      const startColor: RGB = useWarmPreset ? { r: 255, g: 68, b: 12 } : primaryColor;
      const targetColor: RGB = useWarmPreset ? { r: 255, g: 224, b: 178 } : primaryColor;

      if (targets.length > 0) {
        const targetIdSet = new Set(targets.map((t) => t.id));
        setStrips((prev) =>
          prev.map((s) =>
            targetIdSet.has(s.id)
              ? useWarmPreset
                ? { ...s, power: true, color: startColor, brightness: 1, effect: 'static' as const }
                : { ...s, power: true, brightness: 1 }
              : s,
          ),
        );

        const wifiTargets = targets.filter((s) => s.connectionType === 'wifi');
        const bleTargets = targets.filter((s) => s.connectionType !== 'wifi');

        if (wifiTargets.length > 0) {
          void dispatchToStrips(wifiTargets, (s) => {
            const calibrated = applyWhiteBalance(startColor, s.whiteBalance);
            const pkt = useWarmPreset
              ? encodeColor(s.protocol, calibrated, 1, s.idealBrightnessMode, s.rgbOrder)
              : encodeBrightness(s.protocol, 1, s.color, s.idealBrightnessMode, s.rgbOrder);
            const wifiPayload = useWarmPreset
              ? buildWledColorPayload(calibrated, 1)
              : buildWledBrightnessPayload(1);
            return { ...pkt, wifiPayload };
          });
        }

        if (bleTargets.length > 0) {
          void dispatchToStrips(bleTargets, (s) => encodePower(s.protocol, true));
          if (useWarmPreset) {
            const tColor = window.setTimeout(() => {
              void dispatchToStrips(bleTargets, (s) => {
                const calibrated = applyWhiteBalance(startColor, s.whiteBalance);
                return encodeColor(s.protocol, calibrated, 1, s.idealBrightnessMode, s.rgbOrder);
              });
            }, 55);
            const tBrt = window.setTimeout(() => {
              void dispatchToStrips(bleTargets, (s) => {
                const calibrated = applyWhiteBalance(startColor, s.whiteBalance);
                return encodeBrightness(
                  s.protocol,
                  1,
                  calibrated,
                  s.idealBrightnessMode,
                  s.rgbOrder,
                );
              });
            }, 115);
            sunriseStartTimersRef.current.push(tColor, tBrt);
          } else {
            const tBrt = window.setTimeout(() => {
              void dispatchToStrips(bleTargets, (s) =>
                encodeBrightness(s.protocol, 1, s.color, s.idealBrightnessMode, s.rgbOrder),
              );
            }, 55);
            sunriseStartTimersRef.current.push(tBrt);
          }
        }
      }

      setSunrise({
        active: true,
        endsAt: Date.now() + totalSeconds * 1000,
        totalSeconds,
        targetBrightness: safeTargetBrt,
        targetColor,
        useWarmPreset,
        targetIds,
      });
      setSunriseRemainingSeconds(totalSeconds);
      showNotice(
        langRef.current === 'en'
          ? `Sunrise started for ${minutes} min`
          : `Плавный рассвет запущен на ${minutes} мин`,
      );
    },
    [dispatchToStrips, langRef, setStrips, showNotice, stripsRef, sunriseStartTimersRef],
  );

  const handleCancelSunrise = useCallback(() => {
    if (sunriseStartTimersRef.current.length > 0) {
      sunriseStartTimersRef.current.forEach((tid) => window.clearTimeout(tid));
      sunriseStartTimersRef.current = [];
    }
    setSunrise(null);
    setSunriseRemainingSeconds(0);
    showNotice(langRef.current === 'en' ? 'Sunrise stopped' : 'Рассвет остановлен');
  }, [langRef, showNotice, sunriseStartTimersRef]);

  useSunriseRunner({
    sunrise,
    stripsRef,
    langRef,
    setSunrise,
    setSunriseRemainingSeconds,
    setStrips,
    dispatchToStrips,
    showNotice,
  });

  const executeSchedule = useCallback(
    (item: ScheduleItem): boolean => {
      if (document.hidden) return false;
      const all = stripsRef.current;
      const targets = (
        item.targetIds.length === 0 ? all : all.filter((s) => item.targetIds.includes(s.id))
      ).filter((s) => s.connectionType === 'virtual' || s.connected);
      if (targets.length === 0) return false;

      const smoothMin = Math.max(0, Math.round(item.smoothDurationMin ?? 0));

      if (item.action === 'off') {
        if (smoothMin > 0) {
          handleStartSleepTimer(smoothMin, true, item.targetIds, smoothMin * 60, true);
          return true;
        }
        setStrips((prev) =>
          prev.map((s) => (targets.some((t) => t.id === s.id) ? { ...s, power: false } : s)),
        );
        void dispatchToStrips(targets, (s) =>
          attachWifi(s, encodePower(s.protocol, false), buildWledPowerPayload(false)),
        );
        showNotice(
          langRef.current === 'en'
            ? `Schedule "${item.name}": turned off (${targets.length})`
            : `Расписание «${item.name}»: выключено (${targets.length})`,
        );
      } else {
        if (smoothMin > 0) {
          handleStartSunrise(
            smoothMin,
            item.brightness ?? 100,
            Boolean(item.sunriseWarm),
            item.targetIds,
          );
          return true;
        }

        const linkedScene = item.sceneId
          ? scenesRef.current.find((sc) => sc.id === item.sceneId)
          : undefined;

        if (linkedScene) {
          const updatedTargets = targets.map((s) => ({
            ...s,
            power: true,
            color: linkedScene.color,
            brightness: linkedScene.brightness,
            effect: linkedScene.effect,
            speed: linkedScene.speed,
            rainbowDirection: linkedScene.rainbowDirection ?? s.rainbowDirection,
            idealRainbowMultCode: linkedScene.idealRainbowMultCode ?? s.idealRainbowMultCode,
            magicModeSubtype: linkedScene.magicModeSubtype ?? s.magicModeSubtype,
            magicEffectCode: linkedScene.magicEffectCode ?? s.magicEffectCode,
          }));
          setStrips((prev) => prev.map((s) => updatedTargets.find((t) => t.id === s.id) ?? s));
          void dispatchToStrips(updatedTargets, (s) =>
            attachWifi(s, encodePower(s.protocol, true), buildWledPowerPayload(true)),
          );
          scheduleRestoreState(updatedTargets, linkedScene.color, linkedScene.brightness, false);
          const locSc = linkedScene.isPreset ? PRESET_SCENE_TEXT[linkedScene.id] : undefined;
          const scName = locSc
            ? langRef.current === 'en'
              ? locSc.nameEn
              : locSc.nameRu
            : linkedScene.name;
          showNotice(
            langRef.current === 'en'
              ? `Schedule "${item.name}": scene "${scName}" (${targets.length})`
              : `Расписание «${item.name}»: сцена «${scName}» (${targets.length})`,
          );
          return true;
        }

        const nextBrt = item.brightness;
        const nextColor = item.color;
        const updatedTargets = targets.map((s) => ({
          ...s,
          power: true,
          brightness: nextBrt ?? s.brightness,
          color: nextColor ?? s.color,
          effect: item.effect ?? s.effect,
        }));
        setStrips((prev) => prev.map((s) => updatedTargets.find((t) => t.id === s.id) ?? s));
        void dispatchToStrips(updatedTargets, (s) =>
          attachWifi(s, encodePower(s.protocol, true), buildWledPowerPayload(true)),
        );
        scheduleRestoreState(updatedTargets, nextColor, nextBrt, false);
        showNotice(
          langRef.current === 'en'
            ? `Schedule "${item.name}": turned on (${targets.length})`
            : `Расписание «${item.name}»: включено (${targets.length})`,
        );
      }
      return true;
    },
    [
      dispatchToStrips,
      handleStartSleepTimer,
      handleStartSunrise,
      langRef,
      scenesRef,
      scheduleRestoreState,
      setStrips,
      showNotice,
      stripsRef,
    ],
  );

  useEffect(() => {
    const check = () => {
      // Do not consume/mark schedules while backgrounded; visibilitychange will re-check on resume
      if (document.hidden) return;
      const due = evaluateDueSchedules(schedulesRef.current, new Date(), triggeredKeysRef.current, {
        graceMinutes: 5,
      });
      if (due.length === 0) return;

      const executedById = new Map<string, string>();
      for (const match of due) {
        triggeredKeysRef.current.add(match.triggerKey);
        const didRun = executeSchedule(match.item);
        if (didRun) {
          executedById.set(match.item.id, match.dateKey);
        } else {
          // Keep eligible for retry when the strip reconnects or tab stays open during the window
          triggeredKeysRef.current.delete(match.triggerKey);
        }
      }

      if (executedById.size > 0) {
        setSchedules((prev) =>
          prev.map((item) => {
            const nextKey = executedById.get(item.id);
            return nextKey ? { ...item, lastTriggeredKey: nextKey } : item;
          }),
        );
      }
    };

    const handleVisibility = () => {
      if (!document.hidden) check();
    };

    check();
    const id = window.setInterval(check, 10000);
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [executeSchedule, setSchedules]);

  const handleSyncAllClocks = useCallback(async () => {
    const all = stripsRef.current.filter((s) => getStripCapabilities(s).hardwareClock);
    if (all.length === 0) {
      showNotice(
        langRef.current === 'en'
          ? 'No strips support hardware clock sync'
          : 'Нет лент с поддержкой синхронизации встроенных часов',
      );
      return;
    }
    const now = new Date();
    await dispatchToStrips(all, (s) => encodeSyncClock(s.protocol, now)!);
    const timeStr = now.toLocaleTimeString(langRef.current === 'en' ? 'en-GB' : 'ru-RU', {
      hour12: false,
    });
    showNotice(
      langRef.current === 'en'
        ? `Clock synced (${all.length}): ${timeStr}`
        : `Время синхронизировано (${all.length}): ${timeStr}`,
    );
  }, [dispatchToStrips, langRef, showNotice, stripsRef]);

  const handlePushScheduleToHardware = useCallback(
    async (item: ScheduleItem) => {
      const all = stripsRef.current;
      const targets = (
        item.targetIds.length === 0 ? all : all.filter((s) => item.targetIds.includes(s.id))
      ).filter((s) => getStripCapabilities(s).hardwareSchedule);

      const smoothMin = Math.max(0, Math.round(item.smoothDurationMin ?? 0));
      if (smoothMin > 0) {
        if (targets.length > 0) {
          const [hhStr, mmStr] = item.time.split(':');
          await dispatchToStrips(targets, (s) =>
            encodeHardwareSchedule(s.protocol, {
              hour: Number(hhStr) || 0,
              minute: Number(mmStr) || 0,
              days: item.days,
              action: item.action,
              enabled: false,
            })!,
          );
        }
        showNotice(
          langRef.current === 'en'
            ? 'Smooth sunrise/sunset runs while SvetoPult is open (hardware alarm disabled)'
            : 'Плавный рассвет/закат работает, пока открыт СветоПульт (жёсткий будильник отключён)',
        );
        return;
      }

      if (targets.length === 0) {
        showNotice(
          langRef.current === 'en'
            ? 'For this protocol, schedules run while SvetoPult is open'
            : 'Для этого протокола расписание работает, пока открыт СветоПульт',
        );
        return;
      }

      const [hhStr, mmStr] = item.time.split(':');
      const hour = Number(hhStr) || 0;
      const minute = Number(mmStr) || 0;

      const now = new Date();
      await dispatchToStrips(targets, (s) => encodeSyncClock(s.protocol, now)!);
      await dispatchToStrips(targets, (s) =>
        encodeHardwareSchedule(s.protocol, {
          hour,
          minute,
          days: item.days,
          action: item.action,
          enabled: item.enabled,
        })!,
      );
      showNotice(
        langRef.current === 'en'
          ? `Schedule "${item.name}" saved to hardware (${targets.length})`
          : `Расписание «${item.name}» записано в память (${targets.length})`,
      );
    },
    [dispatchToStrips, langRef, showNotice, stripsRef],
  );

  const handleUpsertSchedule = useCallback(
    (item: ScheduleItem) => {
      const prevExisting = schedulesRef.current.find((s) => s.id === item.id);
      const timingChanged =
        !prevExisting ||
        prevExisting.time !== item.time ||
        prevExisting.days.join(',') !== item.days.join(',');

      const prevSmooth = Math.max(0, Math.round(prevExisting?.smoothDurationMin ?? 0)) > 0;
      const nextSmooth = Math.max(0, Math.round(item.smoothDurationMin ?? 0)) > 0;
      const hwChanged =
        !prevExisting ||
        prevExisting.time !== item.time ||
        prevExisting.days.join(',') !== item.days.join(',') ||
        prevExisting.action !== item.action ||
        prevExisting.enabled !== item.enabled ||
        prevExisting.targetIds.join(',') !== item.targetIds.join(',') ||
        prevSmooth !== nextSmooth;

      if (timingChanged) {
        const prefix = `${item.id}@`;
        for (const key of Array.from(triggeredKeysRef.current)) {
          if (key.startsWith(prefix)) triggeredKeysRef.current.delete(key);
        }
      }

      setSchedules((prev) => {
        const idx = prev.findIndex((s) => s.id === item.id);
        if (idx === -1) return [...prev, item];
        const next = [...prev];
        next[idx] = timingChanged ? { ...item, lastTriggeredKey: undefined } : item;
        return next;
      });
      // Avoid flooding BLE controllers with RTC clock + alarm writes while dragging brightness sliders
      if (hwChanged) {
        void handlePushScheduleToHardware(item);
      }
    },
    [handlePushScheduleToHardware, setSchedules],
  );

  return {
    sleepTimer,
    remainingSeconds,
    sunrise,
    sunriseRemainingSeconds,
    handleStartSleepTimer,
    handleCancelSleepTimer,
    handleStartSunrise,
    handleCancelSunrise,
    handleSyncAllClocks,
    handleUpsertSchedule,
  };
}
