import type {
  EffectId,
  EncodedPacket,
  LedStrip,
  ProtocolId,
  RGB,
  RainbowDirection,
} from '../types';

export type TransportType = 'ble' | 'wifi' | 'virtual';

export interface DriverCapabilities {
  power: boolean;
  color: boolean;
  brightness: boolean;
  effects: boolean;
  speed: boolean;
  stateQuery: boolean;
  hardwareClock: boolean;
  hardwareSchedule: boolean;
  multEffect: boolean;
  magicSubtypes: boolean;
  whiteBalance: boolean;
  rgbOrder: boolean;
}

export type DeviceCommand =
  | { type: 'power'; on: boolean }
  | { type: 'color'; rgb: RGB; brightness?: number }
  | { type: 'brightness'; value: number }
  | {
      type: 'effect';
      effect: EffectId;
      speed?: number;
      direction?: RainbowDirection;
      idealRainbowMultCode?: number;
      idealMultMode?: 'short' | 'palette';
      magicModeSubtype?: 3 | 6;
      magicEffectCode?: number;
    }
  | { type: 'speed'; value: number; effect?: EffectId }
  | { type: 'syncClock'; date?: Date }
  | {
      type: 'schedule';
      hour: number;
      minute: number;
      days: number[];
      action: 'on' | 'off';
      enabled: boolean;
    };

export interface DriverSendResult {
  delivered: boolean;
  simulated: boolean;
  packet?: EncodedPacket;
  errorMessage?: string;
}

export interface SendOptions {
  coalesceKey?: string;
}

/**
 * Transport-agnostic controller driver interface.
 * Concrete drivers wrap BLE GATT, Wi-Fi HTTP/WebSocket (e.g. WLED),
 * or isolated virtual demo simulation without leaking transport details to UI.
 */
export interface DeviceDriver {
  readonly id: string;
  readonly transport: TransportType;
  readonly protocol?: ProtocolId;
  getCapabilities(strip: LedStrip): DriverCapabilities;
  sendPacket(strip: LedStrip, packet: EncodedPacket, options?: SendOptions): Promise<DriverSendResult>;
  disconnect?(strip: LedStrip): void;
  queryState?(strip: LedStrip): Promise<Partial<Pick<LedStrip, 'power' | 'color' | 'brightness'>> | null>;
}
