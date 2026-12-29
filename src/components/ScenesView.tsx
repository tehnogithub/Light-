import { useState } from 'react';
import { Plus, Trash2, Play } from 'lucide-react';
import type { EffectId, LedScene, RGB } from '../types';
import { EFFECT_LIST } from '../protocols/encoders';
import { rgbCss } from '../utils/color';

interface ScenesViewProps {
  scenes: LedScene[];
  selectedCount: number;
  currentColor: RGB;
  currentBrightness: number;
  currentEffect: EffectId;
  currentSpeed: number;
  onApplyScene: (scene: LedScene) => void;
  onSaveScene: (name: string, description: string) => void;
  onDeleteScene: (id: string) => void;
}

export function ScenesView({
  scenes,
  selectedCount,
  currentColor,
  currentBrightness,
  currentEffect,
  currentSpeed,
  onApplyScene,
  onSaveScene,
  onDeleteScene,
}: ScenesViewProps) {
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [showCreator, setShowCreator] = useState(false);

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    onSaveScene(name.trim(), description.trim() || 'Пользовательская сцена');
    setName('');
    setDescription('');
    setShowCreator(false);
  };

  const currentEffectLabel = EFFECT_LIST.find((e) => e.id === currentEffect)?.shortLabel ?? 'Статика';

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-100">
            Сцены освещения
          </h1>
          <p className="mt-1.5 text-sm text-slate-400">
            Один клик переводит выбранные ленты ({selectedCount}) в нужный режим — команды автоматически конвертируются под протокол каждой ленты.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreator((v) => !v)}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold border border-white/[0.12] bg-[#161A24] text-slate-100 hover:bg-[#1E2331] transition-colors whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Сохранить текущий свет</span>
        </button>
      </div>

      {showCreator && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-white/[0.1] bg-[#12151D] p-5 space-y-4"
        >
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
            <span
              className="w-4 h-4 rounded-full border border-white/20 shrink-0"
              style={{ backgroundColor: rgbCss(currentColor) }}
            />
            <span className="font-mono tabular-nums">
              RGB({currentColor.r}, {currentColor.g}, {currentColor.b})
            </span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span className="tabular-nums">Яркость {currentBrightness}%</span>
            <span aria-hidden="true" className="text-slate-600">·</span>
            <span>{currentEffectLabel}</span>
            {currentEffect !== 'static' && (
              <>
                <span aria-hidden="true" className="text-slate-600">·</span>
                <span className="tabular-nums">Скорость {currentSpeed}%</span>
              </>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Название сцены (например, Игровой вечер)"
              className="w-full rounded-lg border border-white/[0.1] bg-[#0B0D12] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-white/30 focus:outline-none"
            />
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Короткое описание (необязательно)"
              className="w-full rounded-lg border border-white/[0.1] bg-[#0B0D12] px-3 py-2 text-sm text-slate-100 placeholder:text-slate-600 focus:border-white/30 focus:outline-none"
            />
          </div>

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowCreator(false)}
              className="px-4 py-2 rounded-lg text-sm font-medium text-slate-400 hover:text-slate-200 transition-colors"
            >
              Отмена
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg text-sm font-semibold bg-slate-100 text-[#0B0D12] hover:bg-white transition-colors"
            >
              Добавить сцену
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
        {scenes.map((scene) => {
          const effectLabel = EFFECT_LIST.find((e) => e.id === scene.effect)?.shortLabel ?? 'Статика';
          const barBg =
            scene.effect === 'rainbow' || scene.effect === 'rainbow-wave' || scene.effect === 'spectrum-flow'
              ? 'linear-gradient(90deg, #FF3B5C, #FF9F1C, #FFE600, #2DD881, #22B8CF, #5C6BFF, #E03CC4)'
              : scene.effect === 'fade'
                ? `linear-gradient(90deg, ${rgbCss(scene.color)}, rgba(34,211,238,0.9), ${rgbCss(scene.color)})`
                : rgbCss(scene.color);

          return (
            <div
              key={scene.id}
              className="group rounded-2xl border border-white/[0.08] bg-[#12151D] p-5 flex flex-col justify-between gap-5 transition-colors hover:border-white/[0.16]"
            >
              <div className="space-y-4">
                <div
                  aria-hidden="true"
                  className="h-2.5 w-full rounded-full"
                  style={{
                    background: barBg,
                    opacity: Math.max(0.35, scene.brightness / 100),
                    boxShadow: `0 0 24px ${rgbCss(scene.color, 0.25)}`,
                  }}
                />
                <div>
                  <h3 className="text-base font-semibold text-slate-100">{scene.name}</h3>
                  <p className="mt-1 text-sm text-slate-400 leading-relaxed">{scene.description}</p>
                </div>
              </div>

              <div className="space-y-4">
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="tabular-nums">Яркость {scene.brightness}%</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {effectLabel}
                    {scene.effect === 'rainbow-wave'
                      ? scene.rainbowDirection === 'rtl'
                        ? ' ←'
                        : ' →'
                      : ''}
                  </span>
                  {scene.effect !== 'static' && (
                    <>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{scene.speed}%</span>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={selectedCount === 0}
                    onClick={() => onApplyScene(scene)}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-white/[0.08] text-slate-100 hover:bg-white/[0.14] disabled:opacity-40 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Применить</span>
                  </button>
                  {!scene.isPreset && (
                    <button
                      type="button"
                      onClick={() => onDeleteScene(scene.id)}
                      aria-label={`Удалить сцену ${scene.name}`}
                      className="p-2 rounded-lg text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
