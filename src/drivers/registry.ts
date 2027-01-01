import type { EncodedPacket, LedStrip } from '../types';
import { bleDriver } from './bleDriver';
import { virtualDriver } from './virtualDriver';
import { wledDriver } from './wledDriver';
import type { DeviceDriver, DriverCapabilities, DriverSendResult, SendOptions, TransportType } from './types';

const driversByTransport = new Map<TransportType, DeviceDriver>([
  ['ble', bleDriver],
  ['wifi', wledDriver],
  ['virtual', virtualDriver],
]);

/**
 * Registers or overrides a transport driver (used to plug in future Wi-Fi/WLED drivers
 * without rewriting UI or group logic).
 */
export function registerDriver(driver: DeviceDriver): void {
  driversByTransport.set(driver.transport, driver);
}

export function getDriverByTransport(transport: TransportType): DeviceDriver | undefined {
  return driversByTransport.get(transport);
}

export function getDriverForStrip(strip: Pick<LedStrip, 'connectionType'>): DeviceDriver {
  const transport: TransportType =
    strip.connectionType === 'virtual'
      ? 'virtual'
      : strip.connectionType === 'wifi'
        ? 'wifi'
        : 'ble';
  return driversByTransport.get(transport) ?? virtualDriver;
}

export function getStripCapabilities(strip: LedStrip): DriverCapabilities {
  return getDriverForStrip(strip).getCapabilities(strip);
}

/**
 * Intersects capabilities across a mixed group of controllers so the UI
 * accurately knows which commands every strip in the group supports.
 */
export function getCommonGroupCapabilities(strips: LedStrip[]): DriverCapabilities {
  if (strips.length === 0) {
    return {
      power: false,
      color: false,
      brightness: false,
      effects: false,
      speed: false,
      stateQuery: false,
      hardwareClock: false,
      hardwareSchedule: false,
      multEffect: false,
      magicSubtypes: false,
      whiteBalance: false,
      rgbOrder: false,
    };
  }

  const caps = strips.map(getStripCapabilities);
  return {
    power: caps.every((c) => c.power),
    color: caps.every((c) => c.color),
    brightness: caps.every((c) => c.brightness),
    effects: caps.every((c) => c.effects),
    speed: caps.every((c) => c.speed),
    stateQuery: caps.every((c) => c.stateQuery),
    hardwareClock: caps.every((c) => c.hardwareClock),
    hardwareSchedule: caps.every((c) => c.hardwareSchedule),
    multEffect: caps.every((c) => c.multEffect),
    magicSubtypes: caps.every((c) => c.magicSubtypes),
    whiteBalance: caps.every((c) => c.whiteBalance),
    rgbOrder: caps.every((c) => c.rgbOrder),
  };
}

/**
 * Unions capabilities across a group of controllers so the UI knows whether
 * a protocol-specific control applies to at least one selected strip.
 */
export function getAnyGroupCapabilities(strips: LedStrip[]): DriverCapabilities {
  const empty: DriverCapabilities = {
    power: false,
    color: false,
    brightness: false,
    effects: false,
    speed: false,
    stateQuery: false,
    hardwareClock: false,
    hardwareSchedule: false,
    multEffect: false,
    magicSubtypes: false,
    whiteBalance: false,
    rgbOrder: false,
  };
  if (strips.length === 0) return empty;

  const caps = strips.map(getStripCapabilities);
  return {
    power: caps.some((c) => c.power),
    color: caps.some((c) => c.color),
    brightness: caps.some((c) => c.brightness),
    effects: caps.some((c) => c.effects),
    speed: caps.some((c) => c.speed),
    stateQuery: caps.some((c) => c.stateQuery),
    hardwareClock: caps.some((c) => c.hardwareClock),
    hardwareSchedule: caps.some((c) => c.hardwareSchedule),
    multEffect: caps.some((c) => c.multEffect),
    magicSubtypes: caps.some((c) => c.magicSubtypes),
    whiteBalance: caps.some((c) => c.whiteBalance),
    rgbOrder: caps.some((c) => c.rgbOrder),
  };
}

export interface GroupCapabilitySummary {
  common: DriverCapabilities;
  any: DriverCapabilities;
  transports: TransportType[];
  hasMixedTransports: boolean;
  bleOfflineCount: number;
  wifiOfflineCount: number;
  offlineCount: number;
}

export function summarizeGroupCapabilities(strips: LedStrip[]): GroupCapabilitySummary {
  const transports = Array.from(
    new Set(strips.map((s) => getDriverForStrip(s).transport)),
  );
  const bleOfflineCount = strips.filter((s) => s.connectionType === 'ble' && !s.connected).length;
  const wifiOfflineCount = strips.filter((s) => s.connectionType === 'wifi' && !s.connected).length;
  return {
    common: getCommonGroupCapabilities(strips),
    any: getAnyGroupCapabilities(strips),
    transports,
    hasMixedTransports: transports.length > 1,
    bleOfflineCount,
    wifiOfflineCount,
    offlineCount: bleOfflineCount + wifiOfflineCount,
  };
}

export function isVirtualStrip(strip: Pick<LedStrip, 'connectionType'>): boolean {
  return strip.connectionType === 'virtual';
}

export async function sendPacketViaDriver(
  strip: LedStrip,
  packet: EncodedPacket,
  options?: SendOptions,
): Promise<DriverSendResult> {
  return getDriverForStrip(strip).sendPacket(strip, packet, options);
}
