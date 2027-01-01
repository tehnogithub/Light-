import type { EffectId, LedStrip, RGB } from '../types';
import {
  PROTOCOL_SPECS,
  bytesToHex,
  encodeColor,
  encodeEffect,
  encodePower,
} from '../protocols/encoders';
import {
  buildWledColorPayload,
  buildWledEffectPayload,
  buildWledPowerPayload,
} from '../drivers/wledClient';
import type { LiveTranslationItem } from '../components/ControlView';

export function buildLiveTranslationPreview(params: {
  selectedStrips: LedStrip[];
  anySelectedOn: boolean;
  activeEffect: EffectId;
  activeColor: RGB;
  activeBrightness: number;
  activeSpeed: number;
}): LiveTranslationItem[] {
  const {
    selectedStrips,
    anySelectedOn,
    activeEffect,
    activeColor,
    activeBrightness,
    activeSpeed,
  } = params;

  const items: LiveTranslationItem[] = [];
  const bleStrips = selectedStrips.filter((s) => s.connectionType !== 'wifi');
  const wifiStrips = selectedStrips.filter((s) => s.connectionType === 'wifi');

  const uniqueProtocols = Array.from(new Set(bleStrips.map((s) => s.protocol)));
  for (const protocol of uniqueProtocols) {
    const sample = bleStrips.find((s) => s.protocol === protocol);
    const mode = sample?.idealBrightnessMode;
    const pkt = !anySelectedOn
      ? encodePower(protocol, false)
      : activeEffect !== 'static'
        ? encodeEffect(protocol, activeEffect, activeColor, activeBrightness, activeSpeed, mode, {
            rainbowDirection: sample?.rainbowDirection,
            idealRainbowMultCode: sample?.idealRainbowMultCode,
            magicModeSubtype: sample?.magicModeSubtype,
            magicEffectCode: sample?.magicEffectCode,
            rgbOrder: sample?.rgbOrder,
          })
        : encodeColor(protocol, activeColor, activeBrightness, mode, sample?.rgbOrder);
    items.push({
      key: `ble-${protocol}`,
      protocol,
      label: PROTOCOL_SPECS[protocol].shortName,
      spec: PROTOCOL_SPECS[protocol],
      hex: bytesToHex(pkt.bytes),
      encrypted: pkt.encrypted,
    });
  }

  if (wifiStrips.length > 0) {
    const sampleWifi = wifiStrips[0];
    const payload = !anySelectedOn
      ? buildWledPowerPayload(false)
      : activeEffect !== 'static'
        ? buildWledEffectPayload(activeEffect, activeSpeed, activeBrightness)
        : buildWledColorPayload(activeColor, activeBrightness);
    items.push({
      key: 'wifi-wled',
      protocol: sampleWifi.protocol,
      label: 'WLED (Wi-Fi)',
      spec: PROTOCOL_SPECS[sampleWifi.protocol],
      hex: JSON.stringify(payload),
      encrypted: false,
      isWifi: true,
      endpointLabel: 'POST /json/state',
    });
  }

  return items;
}
