import type { EffectId, EffectSpec, EncodedPacket, IdealBrightnessMode, LedScene, ProtocolId, ProtocolSpec, RGB, RainbowDirection, RgbOrder } from '../types';
import { applyRgbOrder, clamp } from '../utils/color';
import { aes128EncryptBlock } from './aes128';
import { getCurrentLang } from '../i18n';

const isEn = () => getCurrentLang() === 'en';

export const EFFECT_LIST: EffectSpec[] = [
  { id: 'static', label: 'Статичный свет', shortLabel: 'Статика', isStatic: true },
  { id: 'rainbow-wave', label: 'Волна радуги (влево / вправо)', shortLabel: 'Волна радуги' },
  { id: 'spectrum-flow', label: 'Плавный спектр (все цвета)', shortLabel: 'Спектр' },
  { id: 'rainbow', label: 'Плавная радуга', shortLabel: 'Радуга' },
  { id: 'breathe', label: 'Дыхание', shortLabel: 'Дыхание' },
  { id: 'fade', label: 'Плавный перелив', shortLabel: 'Перелив' },
  { id: 'jump', label: 'Смена цветов', shortLabel: 'Смена' },
  { id: 'chase', label: 'Бегущий огонь', shortLabel: 'Бегущий' },
  { id: 'strobe', label: 'Стробоскоп', shortLabel: 'Стробо' },
];

export const PROTOCOL_SPECS: Record<ProtocolId, ProtocolSpec> = {
  lotus: {
    id: 'lotus',
    name: 'Lotus Lantern (ELK-BLEDOM)',
    appName: 'Lotus Lantern',
    shortName: 'Lotus Lantern',
    family: 'ELK-BLEDOM / BJ_LED',
    serviceUuids: ['0000fff0-0000-1000-8000-00805f9b34fb'],
    writeCharacteristicUuids: ['0000fff3-0000-1000-8000-00805f9b34fb'],
    encrypted: false,
    encryptionLabel: 'Без шифрования',
    frameFormat: '7E 00 [CMD] [ARG...] EF (9 байт)',
    typicalNames: ['ELK-BLEDOM', 'ELK-BLEDOB', 'BJ_LED', 'LEDBLE'],
    writeWithoutResponsePreferred: true,
    summary: 'Стандартный открытый 9-байтовый протокол недорогих RGB-лент. Управляющие пакеты всегда начинаются с 7E и заканчиваются EF.',
    effectCodes: {
      static: null,
      'spectrum-flow': null,
      'rainbow-wave': 0x8a,
      rainbow: 0x8a,
      breathe: 0x8b,
      fade: 0x89,
      jump: 0x87,
      chase: 0x95,
      strobe: 0x96,
    },
  },
  magic: {
    id: 'magic',
    name: 'Magic Lantern (MELK / duoCo)',
    appName: 'Magic Lantern',
    shortName: 'Magic Lantern',
    family: 'MELK / ELK-BLEDOB',
    serviceUuids: [
      '0000fff0-0000-1000-8000-00805f9b34fb',
      '0000ffe0-0000-1000-8000-00805f9b34fb',
    ],
    writeCharacteristicUuids: [
      '0000fff3-0000-1000-8000-00805f9b34fb',
      '0000ffe1-0000-1000-8000-00805f9b34fb',
    ],
    encrypted: false,
    encryptionLabel: 'Без шифрования',
    frameFormat: '7E 04/07 [CMD] [ARG...] EF (9 байт)',
    typicalNames: ['MELK-OA', 'MELK-OC', 'ELK-BLEDOB', 'duoCo'],
    writeWithoutResponsePreferred: true,
    summary: 'Родственное семейство с Lotus Lantern, но использует изменённый заголовок длины (7E 04 / 7E 07) и флаг 0x10 в команде цвета.',
    effectCodes: {
      static: null,
      'spectrum-flow': null,
      'rainbow-wave': 0x8a,
      rainbow: 0x8a,
      breathe: 0x8b,
      fade: 0x89,
      jump: 0x87,
      chase: 0x95,
      strobe: 0x96,
    },
  },
  'ideal-t1': {
    id: 'ideal-t1',
    name: 'ideal LED+ (Type 1: LEDON)',
    appName: 'ideal LED+',
    shortName: 'ideal LED+ T1',
    family: 'iDeal LED / Занавесы и ёлки',
    serviceUuids: [
      '0000fff0-0000-1000-8000-00805f9b34fb',
      '0000fee9-0000-1000-8000-00805f9b34fb',
    ],
    writeCharacteristicUuids: ['d44bc439-abfd-45a2-b575-925416129600'],
    notifyCharacteristicUuid: 'd44bc439-abfd-45a2-b575-925416129601',
    encrypted: true,
    encryptionLabel: 'AES-128-ECB',
    frameFormat: 'ASCII-команда (16 байт) → AES-128',
    typicalNames: ['ISP-...', 'IDL-...', 'IDEAL-LED'],
    writeWithoutResponsePreferred: true,
    summary: 'Шифрует команды LEDON, COLO, LIGHT и SPEED ключом AES-128-ECB и отправляет на UUID d44bc439-...600. Часто применяется в гирляндах и шторах.',
    effectCodes: {
      static: null,
      'spectrum-flow': null,
      'rainbow-wave': 1,
      rainbow: 1,
      breathe: 4,
      fade: 2,
      jump: 3,
      chase: 5,
      strobe: 6,
    },
  },
  'ideal-t2': {
    id: 'ideal-t2',
    name: 'ideal LED+ (Type 2: TURN)',
    appName: 'ideal LED+',
    shortName: 'ideal LED+ T2',
    family: 'iDeal LED / Ленты ISP',
    serviceUuids: [
      '0000fff0-0000-1000-8000-00805f9b34fb',
      '0000fee9-0000-1000-8000-00805f9b34fb',
    ],
    writeCharacteristicUuids: ['d44bc439-abfd-45a2-b575-925416129600'],
    notifyCharacteristicUuid: 'd44bc439-abfd-45a2-b575-925416129601',
    encrypted: true,
    encryptionLabel: 'AES-128-ECB',
    frameFormat: 'TURN / SGLS / MULT → AES-128',
    typicalNames: ['ISP-Strip', 'iDeal-Strip', 'QPP-LED'],
    writeWithoutResponsePreferred: true,
    summary: 'Альтернативная прошивка ideal LED+ с командами TURN (питание), SGLS (один цвет) и MULT (эффекты) под тем же шифрованием AES-128-ECB.',
    effectCodes: {
      static: null,
      'spectrum-flow': null,
      'rainbow-wave': 9,
      rainbow: 9,
      breathe: 3,
      fade: 8,
      jump: 0,
      chase: 7,
      strobe: 1,
    },
  },
  triones: {
    id: 'triones',
    name: 'Triones (HappyLighting)',
    appName: 'HappyLighting',
    shortName: 'Triones',
    family: 'Triones / QHM',
    serviceUuids: ['0000ffd5-0000-1000-8000-00805f9b34fb'],
    writeCharacteristicUuids: ['0000ffd9-0000-1000-8000-00805f9b34fb'],
    notifyCharacteristicUuid: '0000ffd4-0000-1000-8000-00805f9b34fb',
    encrypted: false,
    encryptionLabel: 'Без шифрования',
    frameFormat: '56 [R] [G] [B] 00 F0 AA (7 байт)',
    typicalNames: ['Triones', 'QHM-...', 'BRGlight', 'Dream'],
    writeWithoutResponsePreferred: false,
    summary: 'Дополнительный открытый протокол для популярных клонов, которые иногда продаются в коробках с похожим QR-кодом.',
    effectCodes: {
      static: null,
      'spectrum-flow': null,
      'rainbow-wave': 0x25,
      rainbow: 0x25,
      breathe: 0x26,
      fade: 0x2a,
      jump: 0x38,
      chase: 0x37,
      strobe: 0x30,
    },
  },
};

export const ALL_PROTOCOL_IDS: ProtocolId[] = ['lotus', 'magic', 'ideal-t1', 'ideal-t2', 'triones'];

export const ALL_OPTIONAL_SERVICE_UUIDS: string[] = Array.from(
  new Set(
    ALL_PROTOCOL_IDS.flatMap((id) => PROTOCOL_SPECS[id].serviceUuids).concat([
      '0000ae30-0000-1000-8000-00805f9b34fb',
      '0000ae00-0000-1000-8000-00805f9b34fb',
      '0000ffb0-0000-1000-8000-00805f9b34fb',
      '0000ffa0-0000-1000-8000-00805f9b34fb',
    ]),
  ),
);

export const COLOR_SWATCHES: { name: string; rgb: RGB }[] = [
  { name: 'Тёплый янтарь', rgb: { r: 255, g: 148, b: 56 } },
  { name: 'Коралл', rgb: { r: 255, g: 82, b: 68 } },
  { name: 'Рубин', rgb: { r: 230, g: 32, b: 78 } },
  { name: 'Фуксия', rgb: { r: 224, g: 56, b: 196 } },
  { name: 'Ультрамарин', rgb: { r: 78, g: 92, b: 255 } },
  { name: 'Небесный', rgb: { r: 36, g: 178, b: 255 } },
  { name: 'Бирюза', rgb: { r: 24, g: 214, b: 192 } },
  { name: 'Изумруд', rgb: { r: 44, g: 214, b: 112 } },
];

export const WHITE_PRESETS: { kelvin: string; label: string; rgb: RGB }[] = [
  { kelvin: '2700K', label: 'Свеча', rgb: { r: 255, g: 180, b: 107 } },
  { kelvin: '3200K', label: 'Тёплый', rgb: { r: 255, g: 204, b: 150 } },
  { kelvin: '4200K', label: 'Нейтральный', rgb: { r: 255, g: 232, b: 208 } },
  { kelvin: '6500K', label: 'Холодный', rgb: { r: 224, g: 240, b: 255 } },
];

export const DEFAULT_SCENES: LedScene[] = [
  {
    id: 'cinema',
    name: 'Вечернее кино',
    description: 'Приглушённый янтарный фон без бликов на экране.',
    color: { r: 255, g: 116, b: 42 },
    brightness: 32,
    effect: 'static',
    speed: 25,
    isPreset: true,
  },
  {
    id: 'focus',
    name: 'Фокус и работа',
    description: 'Чистый нейтральный белый свет для стола и монитора.',
    color: { r: 238, g: 244, b: 255 },
    brightness: 90,
    effect: 'static',
    speed: 40,
    isPreset: true,
  },
  {
    id: 'sunset',
    name: 'Закат',
    description: 'Мягкий кораллово-оранжевый свет с лёгким дыханием.',
    color: { r: 255, g: 88, b: 58 },
    brightness: 65,
    effect: 'breathe',
    speed: 28,
    isPreset: true,
  },
  {
    id: 'deep-sea',
    name: 'Ночной океан',
    description: 'Спокойный глубокий бирюзовый оттенок для отдыха.',
    color: { r: 18, g: 178, b: 214 },
    brightness: 45,
    effect: 'fade',
    speed: 22,
    isPreset: true,
  },
  {
    id: 'nightlight',
    name: 'Ночник',
    description: 'Еле заметное тёплое свечение перед сном.',
    color: { r: 255, g: 146, b: 64 },
    brightness: 12,
    effect: 'static',
    speed: 15,
    isPreset: true,
  },
  {
    id: 'rainbow-wave-preset',
    name: 'Волна радуги',
    description: 'Плавный переход цвет за цветом по кругу с выбором направления (Magic Lantern, Lotus, ideal LED+).',
    color: { r: 232, g: 52, b: 196 },
    brightness: 75,
    effect: 'rainbow-wave',
    speed: 25,
    rainbowDirection: 'ltr',
    idealRainbowMultCode: 9,
    magicModeSubtype: 3,
    magicEffectCode: 0x8a,
    isPreset: true,
  },
  {
    id: 'slow-rainbow',
    name: 'Плавная радуга',
    description: 'Медленный переход всех цветов силами самой ленты (работает и при закрытом приложении).',
    color: { r: 232, g: 52, b: 196 },
    brightness: 75,
    effect: 'rainbow',
    speed: 15,
    isPreset: true,
  },
  {
    id: 'smooth-spectrum',
    name: 'Плавный спектр',
    description: 'Шёлковый перелив цвет за цветом с точным сохранением яркости.',
    color: { r: 255, g: 82, b: 68 },
    brightness: 75,
    effect: 'spectrum-flow',
    speed: 22,
    isPreset: true,
  },
  {
    id: 'party',
    name: 'Вечеринка',
    description: 'Динамичная смена спектра на высокой скорости.',
    color: { r: 232, g: 52, b: 196 },
    brightness: 100,
    effect: 'rainbow',
    speed: 78,
    isPreset: true,
  },
];

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0').toUpperCase())
    .join(' ');
}

export function hexToBytes(hex: string): Uint8Array | null {
  const cleaned = hex.replace(/[^0-9a-fA-F]/g, '');
  if (!cleaned.length || cleaned.length % 2 !== 0) return null;
  const out = new Uint8Array(cleaned.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

function makeIdealBlock(payload: number[]): EncodedPacket & { build: (label: string) => EncodedPacket } {
  const plain = new Uint8Array(16);
  for (let i = 0; i < Math.min(payload.length, 16); i++) {
    plain[i] = payload[i] & 0xff;
  }
  const encrypted = aes128EncryptBlock(plain);
  return {
    commandLabel: '',
    bytes: encrypted,
    plaintextBytes: plain,
    encrypted: true,
    build(commandLabel: string): EncodedPacket {
      return {
        commandLabel,
        bytes: encrypted,
        plaintextBytes: plain,
        encrypted: true,
      };
    },
  };
}

function asciiBytes(str: string): number[] {
  return Array.from(str).map((ch) => ch.charCodeAt(0));
}

export function encodePower(protocol: ProtocolId, on: boolean): EncodedPacket {
  const en = isEn();
  const powerLabel = en
    ? on
      ? 'Power: ON'
      : 'Power: OFF'
    : on
      ? 'Питание: ВКЛ'
      : 'Питание: ВЫКЛ';
  if (protocol === 'lotus') {
    return {
      commandLabel: powerLabel,
      bytes: new Uint8Array([0x7e, 0x00, 0x04, on ? 0xf0 : 0x00, 0x00, on ? 0x01 : 0x00, 0xff, 0x00, 0xef]),
      encrypted: false,
    };
  }
  if (protocol === 'magic') {
    return {
      commandLabel: powerLabel,
      bytes: new Uint8Array([0x7e, 0x04, 0x04, on ? 0xf0 : 0x00, 0x00, on ? 0x01 : 0x00, 0xff, 0x00, 0xef]),
      encrypted: false,
    };
  }
  if (protocol === 'ideal-t1') {
    // [len=0x06, 'L','E','D','O','N', state]
    const payload = [0x06, ...asciiBytes('LEDON'), on ? 0x01 : 0x00];
    return makeIdealBlock(payload).build(
      en ? (on ? 'LEDON 1 (ON)' : 'LEDON 0 (OFF)') : on ? 'LEDON 1 (ВКЛ)' : 'LEDON 0 (ВЫКЛ)',
    );
  }
  if (protocol === 'ideal-t2') {
    // [len=0x05, 'T','U','R','N', state]
    const payload = [0x05, ...asciiBytes('TURN'), on ? 0x01 : 0x00];
    return makeIdealBlock(payload).build(
      en ? (on ? 'TURN 1 (ON)' : 'TURN 0 (OFF)') : on ? 'TURN 1 (ВКЛ)' : 'TURN 0 (ВЫКЛ)',
    );
  }
  // triones
  return {
    commandLabel: powerLabel,
    bytes: new Uint8Array([0xcc, on ? 0x23 : 0x24, 0x33]),
    encrypted: false,
  };
}

export function encodeIdealLightCommand(brightness: number): EncodedPacket {
  const b = clamp(Math.round(brightness), 1, 100);
  const payload = [0x06, ...asciiBytes('LIGHT'), b];
  return makeIdealBlock(payload).build(`LIGHT ${b}%`);
}

/**
 * Documented TYPE2 MULT effect indices from 8none1/idealLED app_protocol.md (0..9).
 * 9 = "A running gradient" (smooth continuous color-by-color rainbow wave).
 * 2 = "Fill from the start" (fills LED-by-LED).
 */
export const IDEAL_MULT_EFFECTS: ReadonlyArray<{ code: number; label: string; shortLabel: string }> = [
  { code: 9, label: 'Плавный градиент', shortLabel: 'Градиент' },
  { code: 0, label: 'Бегущие сегменты', shortLabel: 'Сегменты' },
  { code: 8, label: 'Мягкие сегменты', shortLabel: 'Мягкие' },
  { code: 7, label: 'Со шлейфом', shortLabel: 'Шлейф' },
  { code: 5, label: 'Длинная полоса', shortLabel: 'Полоса' },
  { code: 4, label: 'Точки', shortLabel: 'Точки' },
  { code: 6, label: 'Накопление', shortLabel: 'Накопл.' },
  { code: 3, label: 'Из середины', shortLabel: 'Середина' },
  { code: 2, label: 'С начала (по 1 диоду)', shortLabel: 'По 1' },
  { code: 1, label: 'Искры', shortLabel: 'Искры' },
];

// 6 pure full-spectrum rainbow colors (18 bytes: R,G,B x 6) — fits in a single 20-byte BLE packet
export const RAINBOW_PALETTE_BYTES = new Uint8Array([
  255, 0, 0,     // Красный
  255, 128, 0,   // Оранжевый
  255, 255, 0,   // Жёлтый
  0, 255, 0,     // Зелёный
  0, 96, 255,    // Синий
  190, 0, 255,   // Фиолетовый
]);

export function encodeIdealMultEffect(
  code: number,
  speed: number,
  direction: RainbowDirection = 'ltr',
): EncodedPacket {
  const safeCode = clamp(Math.round(code), 0, 9);
  const spd = clamp(Math.round(speed), 1, 100);
  const dirByte = direction === 'rtl' ? 0x00 : 0x01;
  const payload = [0x07, ...asciiBytes('MULT'), safeCode, dirByte, spd];
  const dirLabel = direction === 'rtl' ? '←' : '→';
  return makeIdealBlock(payload).build(`MULT #${safeCode} ${dirLabel} (${spd}%)`);
}

export function encodeIdealMultHeader(
  code: number,
  speed: number,
  direction: RainbowDirection = 'ltr',
  brightness = 100,
  colorCount = 6,
): EncodedPacket {
  const safeCode = clamp(Math.round(code), 0, 9);
  const spd = clamp(Math.round(speed), 1, 100);
  const brt = clamp(Math.round(brightness), 1, 100);
  const dirByte = direction === 'rtl' ? 0x00 : 0x01;
  const count = clamp(Math.round(colorCount), 1, 16);
  // [len=0x0A, 'M','U','L','T', modelIndex, rev, 100, speed, colorCount, brightness/saturation]
  const payload = [0x0a, ...asciiBytes('MULT'), safeCode, dirByte, 100, spd, count, brt];
  const dirLabel = direction === 'rtl' ? '←' : '→';
  const unit = isEn() ? 'colors' : 'цв.';
  return makeIdealBlock(payload).build(`10 MULT #${safeCode} ${dirLabel} (${count} ${unit}, ${spd}%)`);
}

function buildIdealSglsPacket(
  r: number,
  g: number,
  b: number,
  brightness: number,
  mode: IdealBrightnessMode = 'byte7',
  labelOverride?: string,
): EncodedPacket {
  const brt = clamp(Math.round(brightness), 1, 100);
  const brtScale = brt / 100;
  const cr = mode === 'rgb' ? Math.round(r * brtScale) : r;
  const cg = mode === 'rgb' ? Math.round(g * brtScale) : g;
  const cb = mode === 'rgb' ? Math.round(b * brtScale) : b;
  const byte7 = mode === 'byte7' ? brt : 100;
  const byte15 = mode === 'byte15' ? brt : 0x32;
  const payload = [
    0x0f,
    ...asciiBytes('SGLS'),
    0x01,
    0x01,
    byte7,
    0x32,
    cr,
    cg,
    cb,
    cr,
    cg,
    cb,
    byte15,
  ];
  const suffix =
    mode === 'rgb' ? `RGB ${brt}%` : mode === 'byte15' ? `SGLS[15] ${brt}%` : `${brt}%`;
  return makeIdealBlock(payload).build(labelOverride ?? `SGLS RGB(${cr}, ${cg}, ${cb}) ${suffix}`);
}

export function encodeColor(
  protocol: ProtocolId,
  rgb: RGB,
  brightness = 100,
  idealBrightnessMode: IdealBrightnessMode = 'light',
  rgbOrder: RgbOrder = 'RGB',
): EncodedPacket {
  const mapped = applyRgbOrder(rgb, rgbOrder);
  const r = clamp(Math.round(mapped.r), 0, 255);
  const g = clamp(Math.round(mapped.g), 0, 255);
  const b = clamp(Math.round(mapped.b), 0, 255);
  const brtScale = clamp(Math.round(brightness), 1, 100) / 100;
  const orderSuffix = rgbOrder !== 'RGB' ? ` [${rgbOrder}]` : '';

  const colorWord = isEn() ? 'Color' : 'Цвет';
  if (protocol === 'lotus') {
    return {
      commandLabel: `${colorWord} RGB(${r}, ${g}, ${b})${orderSuffix}`,
      bytes: new Uint8Array([0x7e, 0x00, 0x05, 0x03, r, g, b, 0x00, 0xef]),
      encrypted: false,
    };
  }
  if (protocol === 'magic') {
    return {
      commandLabel: `${colorWord} RGB(${r}, ${g}, ${b})${orderSuffix}`,
      bytes: new Uint8Array([0x7e, 0x07, 0x05, 0x03, r, g, b, 0x10, 0xef]),
      encrypted: false,
    };
  }
  if (protocol === 'ideal-t1') {
    // [len=0x08, 'C','O','L','O', mode=0x00, R, G, B]
    const payload = [0x08, ...asciiBytes('COLO'), 0x00, r, g, b];
    return makeIdealBlock(payload).build(`COLO RGB(${r}, ${g}, ${b})${orderSuffix}`);
  }
  if (protocol === 'ideal-t2') {
    return buildIdealSglsPacket(r, g, b, brightness, idealBrightnessMode);
  }
  // Triones adjusts brightness by scaling RGB bytes directly
  const sr = Math.round(r * brtScale);
  const sg = Math.round(g * brtScale);
  const sb = Math.round(b * brtScale);
  return {
    commandLabel: `${colorWord} RGB(${sr}, ${sg}, ${sb})${orderSuffix}`,
    bytes: new Uint8Array([0x56, sr, sg, sb, 0x00, 0xf0, 0xaa]),
    encrypted: false,
  };
}

export function encodeBrightness(
  protocol: ProtocolId,
  brightness: number,
  currentColor: RGB,
  idealBrightnessMode: IdealBrightnessMode = 'light',
  rgbOrder: RgbOrder = 'RGB',
): EncodedPacket {
  const b = clamp(Math.round(brightness), 1, 100);
  const brtWord = isEn() ? 'Brightness' : 'Яркость';

  if (protocol === 'lotus') {
    return {
      commandLabel: `${brtWord} ${b}%`,
      bytes: new Uint8Array([0x7e, 0x00, 0x01, b, 0x00, 0x00, 0x00, 0x00, 0xef]),
      encrypted: false,
    };
  }
  if (protocol === 'magic') {
    return {
      commandLabel: `${brtWord} ${b}%`,
      bytes: new Uint8Array([0x7e, 0x04, 0x01, b, 0x01, 0xff, 0xff, 0x00, 0xef]),
      encrypted: false,
    };
  }
  if (protocol === 'ideal-t1') {
    return encodeIdealLightCommand(b);
  }
  if (protocol === 'ideal-t2') {
    if (idealBrightnessMode === 'light') {
      return encodeIdealLightCommand(b);
    }
    const mapped = applyRgbOrder(currentColor, rgbOrder);
    const r = clamp(Math.round(mapped.r), 0, 255);
    const g = clamp(Math.round(mapped.g), 0, 255);
    const bl = clamp(Math.round(mapped.b), 0, 255);
    return buildIdealSglsPacket(r, g, bl, b, idealBrightnessMode, `SGLS ${brtWord} ${b}%`);
  }
  return encodeColor('triones', currentColor, b, idealBrightnessMode, rgbOrder);
}

export const MAGIC_CLASSIC_EFFECTS: ReadonlyArray<{ code: number; label: string }> = [
  { code: 0x8a, label: 'Градиент 7 цв.' },
  { code: 0x89, label: 'Градиент RGB' },
  { code: 0x88, label: 'Смена 7 цв.' },
  { code: 0x87, label: 'Смена RGB' },
  { code: 0x92, label: 'Перелив' },
  { code: 0x95, label: 'Бегущий' },
];

export interface EffectEncodeOptions {
  rainbowDirection?: RainbowDirection;
  idealRainbowMultCode?: number;
  magicModeSubtype?: 3 | 6;
  magicEffectCode?: number;
  rgbOrder?: RgbOrder;
}

export function encodeEffect(
  protocol: ProtocolId,
  effect: EffectId,
  currentColor: RGB,
  brightness: number,
  speed: number,
  idealBrightnessMode: IdealBrightnessMode = 'light',
  options?: EffectEncodeOptions,
): EncodedPacket {
  if (effect === 'static' || effect === 'spectrum-flow') {
    return encodeColor(protocol, currentColor, brightness, idealBrightnessMode, options?.rgbOrder);
  }

  const baseCode = PROTOCOL_SPECS[protocol].effectCodes[effect] ?? 0x8a;
  const spd = clamp(Math.round(speed), 1, 100);

  const modeWord = isEn() ? 'Mode' : 'Режим';
  const typeWord = isEn() ? 'type' : 'тип';
  if (protocol === 'lotus') {
    const code =
      effect === 'rainbow-wave' && typeof options?.magicEffectCode === 'number'
        ? clamp(Math.round(options.magicEffectCode), 0, 255)
        : baseCode;
    const subType = effect === 'rainbow-wave' ? (options?.magicModeSubtype ?? 0x03) : 0x03;
    return {
      commandLabel: `${modeWord} 0x${code.toString(16).toUpperCase().padStart(2, '0')} (${typeWord} 0x0${subType})`,
      bytes: new Uint8Array([0x7e, 0x00, 0x03, code, subType, 0x00, 0x00, 0x00, 0xef]),
      encrypted: false,
    };
  }
  if (protocol === 'magic') {
    const code =
      effect === 'rainbow-wave' && typeof options?.magicEffectCode === 'number'
        ? clamp(Math.round(options.magicEffectCode), 0, 255)
        : baseCode;
    const subType = effect === 'rainbow-wave' ? (options?.magicModeSubtype ?? 0x03) : 0x03;
    return {
      commandLabel: `${modeWord} 0x${code.toString(16).toUpperCase().padStart(2, '0')} (${typeWord} 0x0${subType})`,
      bytes: new Uint8Array([0x7e, 0x05, 0x03, code, subType, 0xff, 0xff, 0x00, 0xef]),
      encrypted: false,
    };
  }
  if (protocol === 'ideal-t1') {
    const payload = [0x06, ...asciiBytes('EFF'), 0x00, baseCode, spd];
    return makeIdealBlock(payload).build(`EFF #${baseCode} (${spd}%)`);
  }
  if (protocol === 'ideal-t2') {
    if (effect === 'rainbow-wave') {
      const slot = options?.idealRainbowMultCode ?? baseCode;
      const dir = options?.rainbowDirection ?? 'ltr';
      return encodeIdealMultEffect(slot, spd, dir);
    }
    const safeCode = clamp(baseCode, 0, 9);
    const payload = [0x07, ...asciiBytes('MULT'), safeCode, 0x01, spd];
    return makeIdealBlock(payload).build(`MULT #${safeCode} (${spd}%)`);
  }
  // Triones uses inverted speed byte (0x01 fastest .. 0x1F slowest)
  const trionesSpd = clamp(Math.round(31 - (spd / 100) * 30), 1, 31);
  return {
    commandLabel: `${modeWord} 0x${baseCode.toString(16).toUpperCase()} (${spd}%)`,
    bytes: new Uint8Array([0xbb, baseCode, trionesSpd, 0x44]),
    encrypted: false,
  };
}

export function encodeSpeed(
  protocol: ProtocolId,
  speed: number,
  effect: EffectId,
  options?: EffectEncodeOptions,
): EncodedPacket {
  const spd = clamp(Math.round(speed), 1, 100);
  const spdWord = isEn() ? 'Speed' : 'Скорость';

  if (protocol === 'lotus') {
    return {
      commandLabel: `${spdWord} ${spd}%`,
      bytes: new Uint8Array([0x7e, 0x00, 0x02, spd, 0x00, 0x00, 0x00, 0x00, 0xef]),
      encrypted: false,
    };
  }
  if (protocol === 'magic') {
    return {
      commandLabel: `${spdWord} ${spd}%`,
      bytes: new Uint8Array([0x7e, 0x04, 0x02, spd, 0x00, 0xff, 0xff, 0x00, 0xef]),
      encrypted: false,
    };
  }
  if (protocol === 'ideal-t1') {
    const payload = [0x06, ...asciiBytes('SPEED'), spd];
    return makeIdealBlock(payload).build(`SPEED ${spd}%`);
  }
  if (protocol === 'ideal-t2') {
    if (effect === 'rainbow-wave') {
      const slot = options?.idealRainbowMultCode ?? PROTOCOL_SPECS[protocol].effectCodes[effect] ?? 9;
      const dir = options?.rainbowDirection ?? 'ltr';
      return encodeIdealMultEffect(slot, spd, dir);
    }
    const code = clamp(PROTOCOL_SPECS[protocol].effectCodes[effect] ?? 9, 0, 9);
    const payload = [0x07, ...asciiBytes('MULT'), code, 0x01, spd];
    return makeIdealBlock(payload).build(`MULT #${code} (${spd}%)`);
  }
  const code = PROTOCOL_SPECS.triones.effectCodes[effect] ?? 0x25;
  const trionesSpd = clamp(Math.round(31 - (spd / 100) * 30), 1, 31);
  return {
    commandLabel: `${spdWord} ${spd}%`,
    bytes: new Uint8Array([0xbb, code, trionesSpd, 0x44]),
    encrypted: false,
  };
}

/**
 * Converts JS weekday (0=Sun..6=Sat) to controller weekday (1=Mon..7=Sun).
 */
function toControllerWeekday(jsDay: number): number {
  return jsDay === 0 ? 7 : jsDay;
}

/**
 * Builds weekday bitmask for ELK-BLEDOM 0x82 schedule packet:
 * bit 0 (0x01) = Mon .. bit 6 (0x40) = Sun, bit 7 (0x80) = enabled.
 */
export function buildWeekdayMask(days: number[], enabled: boolean): number {
  let mask = enabled ? 0x80 : 0x00;
  for (const d of days) {
    const bit = d === 0 ? 6 : d - 1; // Mon=0 .. Sun=6
    if (bit >= 0 && bit <= 6) mask |= 1 << bit;
  }
  return mask & 0xff;
}

export function supportsHardwareClock(protocol: ProtocolId): boolean {
  return protocol === 'lotus' || protocol === 'magic';
}

export function supportsHardwareSchedule(protocol: ProtocolId): boolean {
  return protocol === 'lotus' || protocol === 'magic';
}

export function encodeSyncClock(protocol: ProtocolId, date: Date = new Date()): EncodedPacket | null {
  const hh = date.getHours() & 0xff;
  const mm = date.getMinutes() & 0xff;
  const ss = date.getSeconds() & 0xff;
  const ww = toControllerWeekday(date.getDay());
  const clockWord = isEn() ? 'Clock' : 'Часы';
  const label = `${clockWord} ${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;

  if (protocol === 'lotus') {
    return {
      commandLabel: label,
      bytes: new Uint8Array([0x7e, 0x00, 0x83, hh, mm, ss, ww, 0x00, 0xef]),
      encrypted: false,
    };
  }
  if (protocol === 'magic') {
    return {
      commandLabel: label,
      bytes: new Uint8Array([0x7e, 0x06, 0x83, hh, mm, ss, ww, 0x00, 0xef]),
      encrypted: false,
    };
  }
  if (protocol === 'ideal-t1' || protocol === 'ideal-t2') {
    // [len=0x09, 'T','I','M','E', weekday, HH, MM, SS]
    const payload = [0x09, ...asciiBytes('TIME'), ww, hh, mm, ss];
    return makeIdealBlock(payload).build(`TIME ${label}`);
  }
  return null;
}

export function encodeHardwareSchedule(
  protocol: ProtocolId,
  params: { hour: number; minute: number; days: number[]; action: 'on' | 'off'; enabled: boolean },
): EncodedPacket | null {
  if (!supportsHardwareSchedule(protocol)) return null;

  const hh = clamp(Math.round(params.hour), 0, 23);
  const mm = clamp(Math.round(params.minute), 0, 59);
  const actionByte = params.action === 'on' ? 0x00 : 0x01;
  const mask = buildWeekdayMask(params.days, params.enabled);
  const timeStr = `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  const en = isEn();
  const cmdLabel = en
    ? `Memory: ${params.action === 'on' ? 'ON' : 'OFF'} ${timeStr}${params.enabled ? '' : ' (disabled)'}`
    : `Память: ${params.action === 'on' ? 'ВКЛ' : 'ВЫКЛ'} ${timeStr}${params.enabled ? '' : ' (выкл)'}`;

  return {
    commandLabel: cmdLabel,
    bytes: new Uint8Array([0x7e, 0x00, 0x82, hh, mm, 0x00, actionByte, mask, 0xef]),
    encrypted: false,
  };
}

