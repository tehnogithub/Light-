export type ProtocolId = 'lotus' | 'magic' | 'ideal-t1' | 'ideal-t2' | 'triones';

export type EffectId =
  | 'static'
  | 'spectrum-flow'
  | 'rainbow-wave'
  | 'rainbow'
  | 'breathe'
  | 'fade'
  | 'strobe'
  | 'chase'
  | 'jump';

export type RainbowDirection = 'ltr' | 'rtl';

export type AppTab = 'devices' | 'control' | 'schedules' | 'scenes' | 'protocols';

export type ScheduleAction = 'on' | 'off';

export type MusicPaletteMode = 'single' | 'spectrum' | 'pulse';

export type MusicBandMode = 'bass' | 'vocal' | 'full';

export interface ScheduleItem {
  id: string;
  name: string;
  time: string; // "HH:MM"
  days: number[]; // 0=Sun .. 6=Sat (standard JS Date.getDay)
  action: ScheduleAction;
  targetIds: string[]; // empty array = all strips
  enabled: boolean;
  brightness?: number;
  color?: RGB;
  effect?: EffectId;
  sceneId?: string;
  smoothDurationMin?: number; // >0 = smooth sunrise (on) or smooth sunset (off)
  sunriseWarm?: boolean; // true = warm sunrise color shift, false = keep current color
  lastTriggeredKey?: string;
}

export interface SleepTimerState {
  active: boolean;
  endsAt: number; // timestamp ms
  totalSeconds: number;
  fadeOut: boolean;
  fadeDurationSeconds?: number; // defaults to 60s for sleep timer, or full duration for sunset
  isSunset?: boolean;
  targetIds: string[]; // empty = all strips
  initialBrightnessMap: Record<string, number>;
}

export interface SunriseState {
  active: boolean;
  endsAt: number; // timestamp ms
  totalSeconds: number;
  targetBrightness: number;
  targetColor: RGB;
  useWarmPreset: boolean;
  targetIds: string[]; // empty = all strips
}

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export interface WhiteBalance {
  r: number; // 0.4..1.0
  g: number; // 0.4..1.0
  b: number; // 0.4..1.0
}

export interface CustomGradientPreset {
  id: string;
  name: string;
  nameEn?: string;
  colors: RGB[]; // 2..6 stops
  isPreset?: boolean;
}

export interface ScenePlaylistState {
  active: boolean;
  sceneIds: string[];
  intervalSec: number;
  shuffle: boolean;
  currentIndex: number;
  nextSwitchAt: number; // timestamp ms
}

export type IdealBrightnessMode = 'byte7' | 'rgb' | 'light' | 'byte15';

export type IdealMultMode = 'short' | 'palette';

export type RgbOrder = 'RGB' | 'RBG' | 'GRB' | 'GBR' | 'BRG' | 'BGR';

export interface EffectBookmark {
  id: string;
  name: string;
  protocol: ProtocolId;
  direction: RainbowDirection;
  speed?: number;
  idealMultCode?: number;
  idealMultMode?: IdealMultMode;
  magicModeSubtype?: 3 | 6;
  magicEffectCode?: number;
}

export interface LedStrip {
  id: string;
  name: string;
  room: string;
  protocol: ProtocolId;
  connectionType: 'ble' | 'wifi' | 'virtual';
  connected: boolean;
  selected: boolean;
  power: boolean;
  color: RGB;
  brightness: number; // 1..100
  effect: EffectId;
  speed: number; // 1..100
  rgbOrder?: RgbOrder;
  whiteBalance?: WhiteBalance;
  idealBrightnessMode?: IdealBrightnessMode;
  idealMultMode?: IdealMultMode;
  rainbowDirection?: RainbowDirection;
  idealRainbowMultCode?: number; // documented hardware MULT slot 0..9 (9 = running gradient)
  magicModeSubtype?: 3 | 6; // 0x03 = classic RGB modes (0x87..0x96), 0x06 = addressable IC modes (0x00..0xD4)
  magicEffectCode?: number; // 0..255 (default 0x8A = Gradient RGBYCMW)
  bleDeviceId?: string;
  bleDeviceName?: string;
  serviceUuid?: string;
  characteristicUuid?: string;
  wifiProtocol?: 'wled';
  wifiUrl?: string;
  wifiVersion?: string;
  wifiLedCount?: number;
  autoRestoreOnConnect?: boolean;
  lastError?: string;
  isBusy?: boolean;
}

export interface LedScene {
  id: string;
  name: string;
  description: string;
  color: RGB;
  brightness: number;
  effect: EffectId;
  speed: number;
  rainbowDirection?: RainbowDirection;
  idealRainbowMultCode?: number;
  magicModeSubtype?: 3 | 6;
  magicEffectCode?: number;
  pinned?: boolean;
  isPreset?: boolean;
}

export interface EncodedPacket {
  commandLabel: string;
  bytes: Uint8Array;
  plaintextBytes?: Uint8Array;
  encrypted: boolean;
  note?: string;
  wifiPayload?: Record<string, unknown>;
}

export interface PacketLogEntry {
  id: string;
  timestamp: string;
  stripId: string;
  stripName: string;
  protocol: ProtocolId;
  commandLabel: string;
  hex: string;
  plaintextHex?: string;
  encrypted: boolean;
  delivery: 'sent' | 'simulated' | 'error';
  errorMessage?: string;
}

export interface ProtocolSpec {
  id: ProtocolId;
  name: string;
  appName: string;
  shortName: string;
  family: string;
  serviceUuids: string[];
  writeCharacteristicUuids: string[];
  notifyCharacteristicUuid?: string;
  encrypted: boolean;
  encryptionLabel: string;
  frameFormat: string;
  typicalNames: string[];
  writeWithoutResponsePreferred: boolean;
  summary: string;
  effectCodes: Record<EffectId, number | null>;
}

export interface EffectSpec {
  id: EffectId;
  label: string;
  shortLabel: string;
  isStatic?: boolean;
}
