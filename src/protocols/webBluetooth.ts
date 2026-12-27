import type { ProtocolId } from '../types';
import { ALL_OPTIONAL_SERVICE_UUIDS, PROTOCOL_SPECS } from './encoders';

// Lightweight Web Bluetooth typings so TypeScript compiles cleanly without @types/web-bluetooth
interface BleCharacteristic {
  uuid: string;
  properties: {
    write: boolean;
    writeWithoutResponse: boolean;
    notify: boolean;
    read: boolean;
  };
  writeValue(value: BufferSource): Promise<void>;
  writeValueWithoutResponse?: (value: BufferSource) => Promise<void>;
  writeValueWithResponse?: (value: BufferSource) => Promise<void>;
}

interface BleService {
  uuid: string;
  getCharacteristics(): Promise<BleCharacteristic[]>;
  getCharacteristic(uuid: string): Promise<BleCharacteristic>;
}

interface BleGattServer {
  connected: boolean;
  connect(): Promise<BleGattServer>;
  disconnect(): void;
  getPrimaryServices(): Promise<BleService[]>;
}

interface BleDevice {
  id: string;
  name?: string;
  gatt?: BleGattServer;
  addEventListener(type: 'gattserverdisconnected', listener: () => void): void;
}

interface NavigatorWithBluetooth extends Navigator {
  bluetooth?: {
    requestDevice(options: {
      acceptAllDevices?: boolean;
      filters?: Array<{ name?: string; namePrefix?: string; services?: string[] }>;
      optionalServices?: string[];
    }): Promise<BleDevice>;
    getDevices?: () => Promise<BleDevice[]>;
  };
}

interface ActiveConnection {
  device: BleDevice;
  characteristic: BleCharacteristic;
  serviceUuid: string;
  characteristicUuid: string;
  protocol: ProtocolId;
  writeChain: Promise<void>;
}

const activeConnections = new Map<string, ActiveConnection>();

const LED_NAME_PREFIXES = [
  'ELK-',
  'MELK',
  'BJ_LED',
  'LEDBLE',
  'LED',
  'ISP',
  'IDL',
  'iDeal',
  'IDEAL',
  'Triones',
  'QHM',
  'BRG',
  'Dream',
  'duoCo',
];

export function isWebBluetoothSupported(): boolean {
  if (typeof navigator === 'undefined') return false;
  return Boolean((navigator as NavigatorWithBluetooth).bluetooth);
}

export function getBluetoothUnavailableReason(): string {
  if (typeof window === 'undefined') {
    return 'Браузерное окружение недоступно.';
  }
  if (!window.isSecureContext) {
    return 'Web Bluetooth работает только по защищённому соединению HTTPS.';
  }
  if (!isWebBluetoothSupported()) {
    return 'Этот браузер не поддерживает прямой поиск Bluetooth. Откройте страницу в Chrome, Edge или Opera (на iOS — в браузере Bluefy).';
  }
  return '';
}

export function isEmbeddedIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export function formatBluetoothError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();

  if (lower.includes('cancel') || lower.includes('user cancelled')) {
    return '';
  }
  if (lower.includes('permissions policy') || lower.includes('disallowed by')) {
    return 'Встроенное окно предпросмотра блокирует доступ к Bluetooth. Откройте приложение в отдельной вкладке Chrome/Edge (или Bluefy на iOS), чтобы запустить поиск лент.';
  }
  if (lower.includes('bluetooth adapter not available') || lower.includes('not found')) {
    return 'Bluetooth-адаптер не найден или выключен. Включите Bluetooth на устройстве и повторите поиск.';
  }
  if (lower.includes('connection attempt failed') || lower.includes('gatt server is disconnected')) {
    return 'Не удалось подключиться к контроллеру. Убедитесь, что лента включена в розетку и родное приложение (Lotus / Magic / ideal LED+) закрыто.';
  }
  return raw || 'Не удалось подключить устройство. Попробуйте ещё раз.';
}

function detectProtocol(deviceName: string, charUuid: string, serviceUuid: string): ProtocolId {
  const lowerName = deviceName.toLowerCase();
  const lowerChar = charUuid.toLowerCase();
  const lowerService = serviceUuid.toLowerCase();

  if (lowerChar.includes('d44bc439')) {
    // Most ideal LED+ strips & garlands use TYPE2 (TURN/SGLS); trees/curtains use TYPE1
    if (lowerName.includes('tree') || lowerName.includes('curtain') || lowerName.includes('xmas')) {
      return 'ideal-t1';
    }
    return 'ideal-t2';
  }
  if (lowerService.includes('ffd5') || lowerChar.includes('ffd9') || lowerName.includes('triones') || lowerName.includes('qhm')) {
    return 'triones';
  }
  if (lowerName.includes('melk') || lowerName.includes('duoco') || lowerName.includes('bledob') || lowerChar.includes('ffe1')) {
    return 'magic';
  }
  return 'lotus';
}

export interface ConnectResult {
  id: string;
  bleDeviceId: string;
  bleDeviceName: string;
  protocol: ProtocolId;
  serviceUuid: string;
  characteristicUuid: string;
}

export interface ConnectOptions {
  preferredProtocol: ProtocolId | 'auto';
  filterMode?: 'all' | 'led-only';
  existingConnId?: string;
  knownBleDeviceId?: string;
  expectedName?: string;
}

async function setupGattConnection(
  device: BleDevice,
  preferredProtocol: ProtocolId | 'auto',
  connIdOverride: string | undefined,
  onDisconnected: (id: string) => void,
): Promise<ConnectResult> {
  if (!device.gatt) {
    throw new Error('Выбранное устройство не поддерживает GATT-соединение.');
  }

  const server = await device.gatt.connect();
  const services = await server.getPrimaryServices();

  let matchedChar: BleCharacteristic | null = null;
  let matchedServiceUuid = '';
  let fallbackChar: BleCharacteristic | null = null;
  let fallbackServiceUuid = '';

  const preferredUuids =
    preferredProtocol === 'auto'
      ? [
          'd44bc439-abfd-45a2-b575-925416129600',
          '0000fff3-0000-1000-8000-00805f9b34fb',
          '0000ffd9-0000-1000-8000-00805f9b34fb',
          '0000ffe1-0000-1000-8000-00805f9b34fb',
        ]
      : PROTOCOL_SPECS[preferredProtocol].writeCharacteristicUuids;

  for (const service of services) {
    try {
      const chars = await service.getCharacteristics();
      for (const ch of chars) {
        const writable = ch.properties.write || ch.properties.writeWithoutResponse;
        if (!writable) continue;

        if (!fallbackChar) {
          fallbackChar = ch;
          fallbackServiceUuid = service.uuid;
        }

        if (preferredUuids.some((u) => ch.uuid.toLowerCase() === u.toLowerCase())) {
          matchedChar = ch;
          matchedServiceUuid = service.uuid;
          break;
        }
      }
      if (matchedChar) break;
    } catch {
      // Skip restricted service
    }
  }

  const finalChar = matchedChar ?? fallbackChar;
  const finalServiceUuid = matchedChar ? matchedServiceUuid : fallbackServiceUuid;

  if (!finalChar) {
    server.disconnect();
    throw new Error(
      'У устройства не найдена характеристика для записи команд. Проверьте, что это именно контроллер LED-ленты.',
    );
  }

  const bleDeviceName = device.name || 'LED-контроллер';
  const resolvedProtocol: ProtocolId =
    preferredProtocol === 'auto'
      ? detectProtocol(bleDeviceName, finalChar.uuid, finalServiceUuid)
      : preferredProtocol;

  const connId = connIdOverride ?? `ble-${device.id}`;
  const connection: ActiveConnection = {
    device,
    characteristic: finalChar,
    serviceUuid: finalServiceUuid,
    characteristicUuid: finalChar.uuid,
    protocol: resolvedProtocol,
    writeChain: Promise.resolve(),
  };

  device.addEventListener('gattserverdisconnected', () => {
    activeConnections.delete(connId);
    onDisconnected(connId);
  });

  activeConnections.set(connId, connection);

  return {
    id: connId,
    bleDeviceId: device.id,
    bleDeviceName,
    protocol: resolvedProtocol,
    serviceUuid: finalServiceUuid,
    characteristicUuid: finalChar.uuid,
  };
}

export async function connectBleStrip(
  options: ConnectOptions,
  onDisconnected: (id: string) => void,
): Promise<ConnectResult> {
  const nav = navigator as NavigatorWithBluetooth;
  if (!nav.bluetooth) {
    throw new Error(getBluetoothUnavailableReason());
  }

  const { preferredProtocol, filterMode = 'all', existingConnId, knownBleDeviceId, expectedName } = options;

  // Try silent reconnect via remembered devices first when reconnecting an existing strip
  if (knownBleDeviceId && nav.bluetooth.getDevices) {
    try {
      const remembered = await nav.bluetooth.getDevices();
      const found = remembered.find((d) => d.id === knownBleDeviceId);
      if (found) {
        return await setupGattConnection(found, preferredProtocol, existingConnId, onDisconnected);
      }
    } catch {
      // Fall through to interactive picker
    }
  }

  let device: BleDevice;
  if (filterMode === 'led-only') {
    device = await nav.bluetooth.requestDevice({
      filters: [
        ...LED_NAME_PREFIXES.map((namePrefix) => ({ namePrefix })),
        { services: ['0000fff0-0000-1000-8000-00805f9b34fb'] },
        { services: ['0000ffd5-0000-1000-8000-00805f9b34fb'] },
        { services: ['0000fee9-0000-1000-8000-00805f9b34fb'] },
        { services: ['0000ffe0-0000-1000-8000-00805f9b34fb'] },
      ],
      optionalServices: ALL_OPTIONAL_SERVICE_UUIDS,
    });
  } else if (expectedName && !existingConnId) {
    device = await nav.bluetooth.requestDevice({
      filters: [{ name: expectedName }],
      optionalServices: ALL_OPTIONAL_SERVICE_UUIDS,
    });
  } else {
    device = await nav.bluetooth.requestDevice({
      acceptAllDevices: true,
      optionalServices: ALL_OPTIONAL_SERVICE_UUIDS,
    });
  }

  return await setupGattConnection(device, preferredProtocol, existingConnId, onDisconnected);
}

export async function writeBytesToStrip(id: string, bytes: Uint8Array, protocolHint?: ProtocolId): Promise<boolean> {
  const conn = activeConnections.get(id);
  if (!conn || !conn.device.gatt?.connected) {
    return false;
  }

  const spec = PROTOCOL_SPECS[protocolHint ?? conn.protocol];
  const ch = conn.characteristic;

  // Serialize GATT writes per device to prevent "GATT operation already in progress"
  conn.writeChain = conn.writeChain.catch(() => {}).then(async () => {
    const buffer = bytes.slice().buffer as ArrayBuffer;
    const isIdeal = (protocolHint ?? conn.protocol).startsWith('ideal-');

    const tryWithoutResp = async () => {
      if (ch.writeValueWithoutResponse) {
        await ch.writeValueWithoutResponse(buffer);
      } else {
        await ch.writeValue(buffer);
      }
    };

    const tryWithResp = async () => {
      if (ch.writeValueWithResponse) {
        await ch.writeValueWithResponse(buffer);
      } else {
        await ch.writeValue(buffer);
      }
    };

    // Some ideal LED+ firmwares advertise both flags but only accept one reliably
    if (isIdeal) {
      if (ch.properties.write) {
        try {
          await tryWithResp();
          return;
        } catch {
          if (ch.properties.writeWithoutResponse) {
            await tryWithoutResp();
            return;
          }
          throw new Error('Контроллер ideal LED+ отклонил запись команды.');
        }
      }
      await tryWithoutResp();
      return;
    }

    if (spec.writeWithoutResponsePreferred && ch.properties.writeWithoutResponse) {
      try {
        await tryWithoutResp();
      } catch {
        if (ch.properties.write) await tryWithResp();
        else throw new Error('Не удалось записать команду без ответа.');
      }
    } else if (ch.properties.write) {
      await tryWithResp();
    } else {
      await ch.writeValue(buffer);
    }
  });

  await conn.writeChain;
  return true;
}

export function disconnectBleStrip(id: string): void {
  const conn = activeConnections.get(id);
  if (conn) {
    try {
      conn.device.gatt?.disconnect();
    } catch {
      // ignore disconnect errors
    }
    activeConnections.delete(id);
  }
}

export function disconnectAllBleStrips(): void {
  for (const id of Array.from(activeConnections.keys())) {
    disconnectBleStrip(id);
  }
}

export function isBleStripConnected(id: string): boolean {
  const conn = activeConnections.get(id);
  return Boolean(conn && conn.device.gatt?.connected);
}
