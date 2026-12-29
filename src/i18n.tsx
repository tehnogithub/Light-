import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { EffectId, ProtocolId } from './types';

export type Language = 'ru' | 'en';

export const STORAGE_LANG_KEY = 'svetopult_lang_v1';

export function getCurrentLang(): Language {
  if (typeof document !== 'undefined') {
    const docLang = document.documentElement.lang?.toLowerCase();
    if (docLang === 'en' || docLang.startsWith('en-')) return 'en';
    if (docLang === 'ru' || docLang.startsWith('ru-')) return 'ru';
  }
  try {
    const saved = localStorage.getItem(STORAGE_LANG_KEY);
    if (saved === 'ru' || saved === 'en') return saved;
  } catch {
    // ignore storage errors
  }
  if (typeof navigator !== 'undefined' && /^en\b/i.test(navigator.language)) {
    return 'en';
  }
  return 'ru';
}

function detectInitialLanguage(): Language {
  try {
    const saved = localStorage.getItem(STORAGE_LANG_KEY);
    if (saved === 'ru' || saved === 'en') return saved;
  } catch {
    // ignore storage errors
  }
  if (typeof navigator !== 'undefined' && /^ru\b/i.test(navigator.language)) {
    return 'ru';
  }
  if (typeof navigator !== 'undefined' && /^en\b/i.test(navigator.language)) {
    return 'en';
  }
  return 'ru';
}

interface LanguageContextValue {
  lang: Language;
  setLang: (lang: Language) => void;
  toggleLang: () => void;
  t: (ru: string, en: string) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Language>(detectInitialLanguage);

  const setLang = useCallback((next: Language) => {
    setLangState(next);
    try {
      localStorage.setItem(STORAGE_LANG_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  const toggleLang = useCallback(() => {
    setLangState((prev) => {
      const next: Language = prev === 'ru' ? 'en' : 'ru';
      try {
        localStorage.setItem(STORAGE_LANG_KEY, next);
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  useEffect(() => {
    document.documentElement.lang = lang;
    const title =
      lang === 'en'
        ? 'SvetoPult — Unified Bluetooth LED Controller'
        : 'СветоПульт — Единая панель Bluetooth LED';
    const desc =
      lang === 'en'
        ? 'Unified web controller for Bluetooth LED strips (Lotus Lantern, Magic Lantern, ideal LED+, Triones) via Web Bluetooth.'
        : 'Веб-приложение для одновременного управления Bluetooth LED-лентами разных производителей (Lotus Lantern, Magic Lantern, ideal LED+) из одной панели через Web Bluetooth.';
    document.title = title;

    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) metaDesc.setAttribute('content', desc);
    const ogTitle = document.querySelector('meta[property="og:title"]');
    if (ogTitle) ogTitle.setAttribute('content', title);
    const ogDesc = document.querySelector('meta[property="og:description"]');
    if (ogDesc) ogDesc.setAttribute('content', desc);
    const appleTitle = document.querySelector('meta[name="apple-mobile-web-app-title"]');
    if (appleTitle) appleTitle.setAttribute('content', lang === 'en' ? 'SvetoPult' : 'СветоПульт');
  }, [lang]);

  const value = useMemo<LanguageContextValue>(
    () => ({
      lang,
      setLang,
      toggleLang,
      t: (ru: string, en: string) => (lang === 'en' ? en : ru),
    }),
    [lang, setLang, toggleLang],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within LanguageProvider');
  }
  return ctx;
}

export const EFFECT_LABELS: Record<EffectId, { ru: string; en: string }> = {
  static: { ru: 'Статика', en: 'Static' },
  'rainbow-wave': { ru: 'Волна радуги', en: 'Rainbow Wave' },
  'spectrum-flow': { ru: 'Спектр', en: 'Spectrum' },
  rainbow: { ru: 'Радуга', en: 'Rainbow' },
  breathe: { ru: 'Дыхание', en: 'Breathe' },
  fade: { ru: 'Перелив', en: 'Fade' },
  jump: { ru: 'Смена', en: 'Jump' },
  chase: { ru: 'Бегущий', en: 'Chase' },
  strobe: { ru: 'Стробо', en: 'Strobe' },
};

export const MAGIC_CLASSIC_LABELS: Record<number, { ru: string; en: string }> = {
  0x8a: { ru: 'Градиент 7 цв.', en: '7-color Gradient' },
  0x89: { ru: 'Градиент RGB', en: 'RGB Gradient' },
  0x88: { ru: 'Смена 7 цв.', en: '7-color Jump' },
  0x87: { ru: 'Смена RGB', en: 'RGB Jump' },
  0x92: { ru: 'Перелив', en: 'Crossfade' },
  0x95: { ru: 'Бегущий', en: 'Chase' },
};

export const IDEAL_MULT_LABELS: Record<number, { ru: string; en: string; shortRu: string; shortEn: string }> = {
  9: { ru: 'Плавный градиент', en: 'Smooth gradient', shortRu: 'Градиент', shortEn: 'Gradient' },
  0: { ru: 'Бегущие сегменты', en: 'Running segments', shortRu: 'Сегменты', shortEn: 'Segments' },
  8: { ru: 'Мягкие сегменты', en: 'Soft segments', shortRu: 'Мягкие', shortEn: 'Soft' },
  7: { ru: 'Со шлейфом', en: 'Trailing wave', shortRu: 'Шлейф', shortEn: 'Trail' },
  5: { ru: 'Длинная полоса', en: 'Long bar', shortRu: 'Полоса', shortEn: 'Bar' },
  4: { ru: 'Точки', en: 'Dots', shortRu: 'Точки', shortEn: 'Dots' },
  6: { ru: 'Накопление', en: 'Accumulate', shortRu: 'Накопл.', shortEn: 'Stack' },
  3: { ru: 'Из середины', en: 'From center', shortRu: 'Середина', shortEn: 'Center' },
  2: { ru: 'С начала (по 1 диоду)', en: 'From start (1 LED)', shortRu: 'По 1', shortEn: '1 LED' },
  1: { ru: 'Искры', en: 'Sparkles', shortRu: 'Искры', shortEn: 'Sparkles' },
};

export const PRESET_SCENE_TEXT: Record<
  string,
  { nameRu: string; nameEn: string; descRu: string; descEn: string }
> = {
  cinema: {
    nameRu: 'Вечернее кино',
    nameEn: 'Movie Night',
    descRu: 'Приглушённый янтарный фон без бликов на экране.',
    descEn: 'Dim amber backdrop without screen glare.',
  },
  focus: {
    nameRu: 'Фокус и работа',
    nameEn: 'Focus & Work',
    descRu: 'Чистый нейтральный белый свет для стола и монитора.',
    descEn: 'Crisp neutral white light for desk and monitor.',
  },
  sunset: {
    nameRu: 'Закат',
    nameEn: 'Sunset',
    descRu: 'Мягкий кораллово-оранжевый свет с лёгким дыханием.',
    descEn: 'Soft coral-orange light with a gentle breathing pulse.',
  },
  'deep-sea': {
    nameRu: 'Ночной океан',
    nameEn: 'Night Ocean',
    descRu: 'Спокойный глубокий бирюзовый оттенок для отдыха.',
    descEn: 'Calm deep teal hue for unwinding.',
  },
  nightlight: {
    nameRu: 'Ночник',
    nameEn: 'Nightlight',
    descRu: 'Еле заметное тёплое свечение перед сном.',
    descEn: 'Soft minimal warm glow before sleep.',
  },
  'rainbow-wave-preset': {
    nameRu: 'Волна радуги',
    nameEn: 'Rainbow Wave',
    descRu: 'Плавный переход цвет за цветом по кругу с выбором направления (Magic Lantern, Lotus, ideal LED+).',
    descEn: 'Smooth continuous rainbow cycle with direction control (Magic Lantern, Lotus, ideal LED+).',
  },
  'slow-rainbow': {
    nameRu: 'Плавная радуга',
    nameEn: 'Slow Rainbow',
    descRu: 'Медленный переход всех цветов силами самой ленты (работает и при закрытом приложении).',
    descEn: 'Slow hardware rainbow transition (keeps running when app is closed).',
  },
  'smooth-spectrum': {
    nameRu: 'Плавный спектр',
    nameEn: 'Smooth Spectrum',
    descRu: 'Шёлковый перелив цвет за цветом с точным сохранением яркости.',
    descEn: 'Silky smooth color-by-color sweep preserving exact brightness.',
  },
  party: {
    nameRu: 'Вечеринка',
    nameEn: 'Party',
    descRu: 'Динамичная смена спектра на высокой скорости.',
    descEn: 'High-speed dynamic spectrum shift.',
  },
};

export const SWATCH_LABELS: Record<string, { ru: string; en: string }> = {
  'Тёплый янтарь': { ru: 'Тёплый янтарь', en: 'Warm Amber' },
  Коралл: { ru: 'Коралл', en: 'Coral' },
  Рубин: { ru: 'Рубин', en: 'Ruby' },
  Фуксия: { ru: 'Фуксия', en: 'Fuchsia' },
  Ультрамарин: { ru: 'Ультрамарин', en: 'Ultramarine' },
  Небесный: { ru: 'Небесный', en: 'Sky Blue' },
  Бирюза: { ru: 'Бирюза', en: 'Teal' },
  Изумруд: { ru: 'Изумруд', en: 'Emerald' },
};

export const WHITE_LABELS: Record<string, { ru: string; en: string }> = {
  '2700K': { ru: 'Свеча', en: 'Candle' },
  '3200K': { ru: 'Тёплый', en: 'Warm' },
  '4200K': { ru: 'Нейтральный', en: 'Neutral' },
  '6500K': { ru: 'Холодный', en: 'Cool' },
};

export const PROTOCOL_SUMMARY: Record<
  ProtocolId,
  { ru: string; en: string; encRu: string; encEn: string; frameRu: string; frameEn: string }
> = {
  lotus: {
    ru: 'Стандартный открытый 9-байтовый протокол недорогих RGB-лент. Управляющие пакеты всегда начинаются с 7E и заканчиваются EF.',
    en: 'Standard unencrypted 9-byte protocol for affordable RGB strips. Control frames always start with 7E and end with EF.',
    encRu: 'Без шифрования',
    encEn: 'Unencrypted',
    frameRu: '7E 00 [CMD] [ARG...] EF (9 байт)',
    frameEn: '7E 00 [CMD] [ARG...] EF (9 bytes)',
  },
  magic: {
    ru: 'Родственное семейство с Lotus Lantern, но использует изменённый заголовок длины (7E 04 / 7E 07) и флаг 0x10 в команде цвета.',
    en: 'Related to Lotus Lantern, using updated length headers (7E 04 / 7E 07) and a 0x10 flag in color frames.',
    encRu: 'Без шифрования',
    encEn: 'Unencrypted',
    frameRu: '7E 04/07 [CMD] [ARG...] EF (9 байт)',
    frameEn: '7E 04/07 [CMD] [ARG...] EF (9 bytes)',
  },
  'ideal-t1': {
    ru: 'Шифрует команды LEDON, COLO, LIGHT и SPEED ключом AES-128-ECB и отправляет на UUID d44bc439-...600.',
    en: 'Encrypts LEDON, COLO, LIGHT, and SPEED commands via AES-128-ECB and writes to UUID d44bc439-...600.',
    encRu: 'AES-128-ECB',
    encEn: 'AES-128-ECB',
    frameRu: 'ASCII-команда (16 байт) → AES-128',
    frameEn: 'ASCII command (16 bytes) → AES-128',
  },
  'ideal-t2': {
    ru: 'Второй вариант прошивки ideal LED+ (TURN / SGLS / MULT) с шифрованием AES-128-ECB на UUID d44bc439-...600.',
    en: 'Second ideal LED+ firmware variant (TURN / SGLS / MULT) using AES-128-ECB on UUID d44bc439-...600.',
    encRu: 'AES-128-ECB',
    encEn: 'AES-128-ECB',
    frameRu: 'TURN / SGLS / MULT → AES-128',
    frameEn: 'TURN / SGLS / MULT → AES-128',
  },
  triones: {
    ru: 'Дополнительный открытый протокол для популярных клонов с похожим QR-кодом.',
    en: 'Additional unencrypted protocol for popular clones shipped with similar QR codes.',
    encRu: 'Без шифрования',
    encEn: 'Unencrypted',
    frameRu: '56 [R] [G] [B] 00 F0 AA (7 байт)',
    frameEn: '56 [R] [G] [B] 00 F0 AA (7 bytes)',
  },
};

export const WEEKDAY_LABELS: ReadonlyArray<{ day: number; ru: string; en: string }> = [
  { day: 1, ru: 'Пн', en: 'Mo' },
  { day: 2, ru: 'Вт', en: 'Tu' },
  { day: 3, ru: 'Ср', en: 'We' },
  { day: 4, ru: 'Чт', en: 'Th' },
  { day: 5, ru: 'Пт', en: 'Fr' },
  { day: 6, ru: 'Сб', en: 'Sa' },
  { day: 0, ru: 'Вс', en: 'Su' },
];

const DEFAULT_TEXT_RU_TO_EN: Record<string, string> = {
  'Стол и монитор': 'Desk & Monitor',
  'Потолочная ниша': 'Ceiling Cove',
  'Гирлянда-штора': 'Curtain Lights',
  Кабинет: 'Office',
  Гостиная: 'Living room',
  Спальня: 'Bedroom',
  Комната: 'Room',
  'LED-контроллер': 'LED Controller',
  'Включение света': 'Turn on lights',
  'Выключение света': 'Turn off lights',
  'Пользовательская сцена': 'Custom scene',
};

const DEFAULT_TEXT_EN_TO_RU: Record<string, string> = Object.fromEntries(
  Object.entries(DEFAULT_TEXT_RU_TO_EN).map(([ru, en]) => [en, ru]),
);

/**
 * Translates known built-in demo/default strip names, room names, and schedule labels
 * that may already be persisted in localStorage from another language session.
 */
export function localizeDefaultText(text: string, lang: Language): string {
  const map = lang === 'en' ? DEFAULT_TEXT_RU_TO_EN : DEFAULT_TEXT_EN_TO_RU;
  return map[text] ?? text;
}
