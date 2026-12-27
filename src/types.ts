export type ProtocolId = 'lotus' | 'magic' | 'ideal-t1' | 'ideal-t2' | 'triones';

export type EffectId =
  | 'static'
  | 'spectrum-flow'
  | 'rainbow'
  | 'breathe'
  | 'fade'
  | 'strobe'
  | 'chase'
  | 'jump';

export type AppTab = 'devices' | 'control' | 'schedules' | 'scenes' | 'protocols';

export type ScheduleAction = 'on' | 'off';

export type MusicPaletteMode = 'single' | 'spectrum' | 'pulse';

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
  lastTriggeredKey?: string;
}

export interface SleepTimerState {
  active: boolean;
  endsAt: number; // timestamp ms
  totalSeconds: number;
  fadeOut: boolean;
  targetIds: string[]; // empty = all strips
  initialBrightnessMap: Record<string, number>;
}

export interface RGB {
  r: number;
  g: number;
  b: number;
}

export type IdealBrightnessMode = 'byte7' | 'rgb' | 'light' | 'byte15';

export interface LedStrip {
  id: string;
  name: string;
  room: string;
  protocol: ProtocolId;
  connectionType: 'ble' | 'virtual';
  connected: boolean;
  selected: boolean;
  power: boolean;
  color: RGB;
  brightness: number; // 1..100
  effect: EffectId;
  speed: number; // 1..100
  idealBrightnessMode?: IdealBrightnessMode;
  bleDeviceId?: string;
  bleDeviceName?: string;
  serviceUuid?: string;
  characteristicUuid?: string;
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
  isPreset?: boolean;
}

export interface EncodedPacket {
  commandLabel: string;
  bytes: Uint8Array;
  plaintextBytes?: Uint8Array;
  encrypted: boolean;
  note?: string;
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
