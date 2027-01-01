import { memo } from 'react';
import type { EffectId, LedStrip, RainbowDirection } from '../types';
import { rgbCss } from '../utils/color';
import { localizeDefaultText, useLanguage } from '../i18n';

interface StripVisualizerProps {
  strips: LedStrip[];
}

function getStripGradient(strip: LedStrip): string {
  const { color, effect } = strip;
  if (!strip.power) {
    return 'linear-gradient(90deg, #1E2430 0%, #242B38 50%, #1E2430 100%)';
  }
  if (effect === 'rainbow' || effect === 'rainbow-wave' || effect === 'spectrum-flow') {
    return 'linear-gradient(90deg, #FF3B5C 0%, #FF9F1C 16%, #FFE600 32%, #2DD881 48%, #22B8CF 64%, #5C6BFF 80%, #E03CC4 92%, #FF3B5C 100%)';
  }
  if (effect === 'fade') {
    return `linear-gradient(90deg, ${rgbCss(color)} 0%, rgba(168,85,247,0.95) 35%, rgba(34,211,238,0.95) 68%, ${rgbCss(color)} 100%)`;
  }
  if (effect === 'chase') {
    return `linear-gradient(90deg, rgba(${color.r},${color.g},${color.b},0.16) 0%, ${rgbCss(color)} 22%, rgba(${color.r},${color.g},${color.b},0.16) 44%, ${rgbCss(color)} 72%, rgba(${color.r},${color.g},${color.b},0.16) 100%)`;
  }
  if (effect === 'jump') {
    return 'linear-gradient(90deg, #FF4D4F 0%, #FF4D4F 25%, #22C55E 25%, #22C55E 50%, #3B82F6 50%, #3B82F6 75%, #F59E0B 75%, #F59E0B 100%)';
  }
  return `linear-gradient(90deg, ${rgbCss(color)}, ${rgbCss(color)})`;
}

function isMarqueeEffect(effect: EffectId, power: boolean): boolean {
  if (!power) return false;
  return (
    effect === 'rainbow' ||
    effect === 'rainbow-wave' ||
    effect === 'spectrum-flow' ||
    effect === 'fade' ||
    effect === 'chase' ||
    effect === 'jump'
  );
}

function getAnimationStyle(
  effect: EffectId,
  speed: number,
  power: boolean,
  direction: RainbowDirection = 'ltr',
): React.CSSProperties {
  if (!power || effect === 'static') return {};
  const duration = Math.max(0.45, 5.2 - (speed / 100) * 4.5);

  if (isMarqueeEffect(effect, power)) {
    return {
      width: '200%',
      backgroundSize: '50% 100%',
      backgroundRepeat: 'repeat-x',
      willChange: 'transform',
      animation: `led-marquee ${duration.toFixed(2)}s linear infinite`,
      animationDirection: effect === 'rainbow-wave' && direction === 'ltr' ? 'reverse' : 'normal',
    };
  }
  if (effect === 'breathe') {
    return {
      width: '100%',
      animation: `led-breathe ${(duration * 1.15).toFixed(2)}s ease-in-out infinite`,
    };
  }
  if (effect === 'strobe') {
    return {
      width: '100%',
      animation: `led-strobe ${Math.max(0.18, duration * 0.35).toFixed(2)}s steps(1) infinite`,
    };
  }
  return { width: '100%' };
}

export const StripVisualizer = memo(function StripVisualizer({ strips }: StripVisualizerProps) {
  const { lang, t } = useLanguage();

  if (strips.length === 0) {
    return (
      <div className="rounded-xl border border-white/[0.08] bg-[#10131A] px-5 py-6 text-center text-sm text-slate-400">
        {t(
          'Выберите хотя бы одну ленту в списке слева, чтобы увидеть предварительный просмотр свечения.',
          'Select at least one strip to preview its live glow.',
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {strips.slice(0, 4).map((strip) => {
        const intensity = strip.power ? Math.max(0.15, strip.brightness / 100) : 0;
        const glowColor =
          strip.effect === 'rainbow' || strip.effect === 'rainbow-wave' || strip.effect === 'spectrum-flow'
            ? 'rgba(99, 102, 241, 0.55)'
            : rgbCss(strip.color, 0.65);
        const gradient = getStripGradient(strip);
        const animStyle = getAnimationStyle(strip.effect, strip.speed, strip.power, strip.rainbowDirection);
        const diodeColor = strip.power ? 'rgba(255,255,255,0.62)' : 'rgba(148,163,184,0.2)';

        return (
          <div key={strip.id} className="space-y-1.5">
            <div className="flex items-center justify-between gap-4 text-xs text-slate-400">
              <div className="flex items-center gap-2 min-w-0">
                <span className="font-medium text-slate-200 truncate">
                  {localizeDefaultText(strip.name, lang)}
                </span>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span className="truncate">{localizeDefaultText(strip.room, lang)}</span>
              </div>
              <span className="font-mono tabular-nums whitespace-nowrap shrink-0 text-slate-400">
                {strip.power ? `${strip.brightness}%` : t('Выкл', 'Off')}
              </span>
            </div>

            {/* Physical PCB-style LED strip bar */}
            <div className="relative h-7 rounded-lg bg-[#0D1017] border border-white/[0.08] px-3 flex items-center overflow-hidden">
              {/* Soft optical spill (GPU-composited translate3d) */}
              <div
                aria-hidden="true"
                className="absolute inset-x-2 top-1/2 -translate-y-1/2 h-3 rounded-full blur-md overflow-hidden transition-[opacity,box-shadow] duration-200"
                style={{
                  opacity: intensity * 0.85,
                  boxShadow: strip.power ? `0 0 18px ${glowColor}` : 'none',
                }}
              >
                <div
                  className="led-anim h-full"
                  style={{
                    backgroundImage: gradient,
                    ...animStyle,
                  }}
                />
              </div>

              {/* Diffused continuous bar (GPU-composited translate3d) */}
              <div
                aria-hidden="true"
                className="relative h-2 w-full rounded-full overflow-hidden transition-opacity duration-200"
                style={{
                  opacity: strip.power ? 0.25 + intensity * 0.75 : 0.45,
                }}
              >
                <div
                  className="led-anim h-full"
                  style={{
                    backgroundImage: gradient,
                    ...animStyle,
                  }}
                />
              </div>

              {/* SMD 5050 diode dividers rendered via repeating-linear-gradient (1 DOM node) */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-3 top-1/2 -translate-y-1/2 h-[5px]"
                style={{
                  backgroundImage: `repeating-linear-gradient(90deg, ${diodeColor} 0px, ${diodeColor} 3px, transparent 3px, transparent 4.16%)`,
                  opacity: strip.power ? 0.35 + intensity * 0.65 : 0.45,
                }}
              />
            </div>
          </div>
        );
      })}
      {strips.length > 4 && (
        <p className="text-xs text-slate-500">
          {lang === 'en'
            ? `+${strips.length - 4} more strip${strips.length - 4 === 1 ? '' : 's'} synced with the same signal.`
            : `И ещё ${strips.length - 4} ${strips.length - 4 === 1 ? 'лента' : 'ленты'} синхронизируются с тем же сигналом.`}
        </p>
      )}
    </div>
  );
});
