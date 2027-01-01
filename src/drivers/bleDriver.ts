import type { EncodedPacket, LedStrip, ProtocolId } from '../types';
import {
  supportsHardwareClock,
  supportsHardwareSchedule,
} from '../protocols/encoders';
import {
  disconnectBleStrip,
  formatBluetoothError,
  writeBytesToStrip,
} from '../protocols/webBluetooth';
import { getCurrentLang } from '../i18n';
import type { DeviceDriver, DriverCapabilities, DriverSendResult, SendOptions } from './types';

export function getBleCapabilities(protocol: ProtocolId): DriverCapabilities {
  return {
    power: true,
    color: true,
    brightness: true,
    effects: true,
    speed: true,
    stateQuery: false,
    hardwareClock: supportsHardwareClock(protocol) || protocol === 'ideal-t1' || protocol === 'ideal-t2',
    hardwareSchedule: supportsHardwareSchedule(protocol),
    multEffect: protocol === 'ideal-t2',
    magicSubtypes: protocol === 'magic' || protocol === 'lotus',
    whiteBalance: true,
    rgbOrder: true,
  };
}

/**
 * Wraps the existing Web Bluetooth transport & protocol encoders
 * without modifying any byte frame, AES-128 block, or GATT retry logic.
 */
export const bleDriver: DeviceDriver = {
  id: 'ble-gatt',
  transport: 'ble',

  getCapabilities(strip: LedStrip): DriverCapabilities {
    return getBleCapabilities(strip.protocol);
  },

  async sendPacket(
    strip: LedStrip,
    packet: EncodedPacket,
    options?: SendOptions,
  ): Promise<DriverSendResult> {
    const isEn = getCurrentLang() === 'en';
    if (!strip.connected) {
      return {
        delivered: false,
        simulated: false,
        packet,
        errorMessage: isEn ? 'Strip is not connected.' : 'Лента не подключена.',
      };
    }

    try {
      const ok = await writeBytesToStrip(
        strip.id,
        packet.bytes,
        strip.protocol,
        options?.coalesceKey,
      );
      if (!ok) {
        return {
          delivered: false,
          simulated: false,
          packet,
          errorMessage: isEn ? 'No active GATT connection.' : 'Нет активного GATT-соединения.',
        };
      }
      return { delivered: true, simulated: false, packet };
    } catch (err) {
      return {
        delivered: false,
        simulated: false,
        packet,
        errorMessage:
          formatBluetoothError(err) || (isEn ? 'Bluetooth write error.' : 'Ошибка записи Bluetooth.'),
      };
    }
  },

  disconnect(strip: LedStrip): void {
    disconnectBleStrip(strip.id);
  },
};
