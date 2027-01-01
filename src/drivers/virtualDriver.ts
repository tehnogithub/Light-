import type { EncodedPacket, LedStrip } from '../types';
import { getBleCapabilities } from './bleDriver';
import type { DeviceDriver, DriverCapabilities, DriverSendResult } from './types';

/**
 * Isolated driver for virtual/demo strips.
 * Always marks results as `simulated: true` so emulation is never confused
 * with real Bluetooth or Wi-Fi hardware delivery.
 */
export const virtualDriver: DeviceDriver = {
  id: 'virtual-demo',
  transport: 'virtual',

  getCapabilities(strip: LedStrip): DriverCapabilities {
    return {
      ...getBleCapabilities(strip.protocol),
      stateQuery: false,
    };
  },

  async sendPacket(_strip: LedStrip, packet: EncodedPacket): Promise<DriverSendResult> {
    return {
      delivered: true,
      simulated: true,
      packet,
    };
  },
};
