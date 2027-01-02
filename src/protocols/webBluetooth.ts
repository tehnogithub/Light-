import type { ProtocolId } from '../types';
import { aes128DecryptBlock } from './aes128';
import { ALL_OPTIONAL_SERVICE_UUIDS, PROTOCOL_SPECS, bytesToHex } from './encoders';
import { getCurrentLang, type Language } from '../i18n';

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
  startNotifications?: () => Promise<BleCharacteristic>;
  addEventListener?: (type: 'characteristicvaluechanged', listener: (ev: Event) => void) => void;
  removeEventListener?: (type: 'characteristicvaluechanged', listener: (ev: Event) => void) => void;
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
  removeEventListener?: (type: 'gattserverdisconnected', listener: () => void) => void;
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

type CoalescedWriteResult = { ok: boolean; error?: unknown };

interface ActiveConnection {
  device: BleDevice;
  characteristic: BleCharacteristic;
  dataCharacteristic?: BleCharacteristic;
  notifyCharacteristic?: BleCharacteristic;
  notifyStarted?: boolean;
  serviceUuid: string;
  characteristicUuid: string;
  protocol: ProtocolId;
  writeChain: Promise<void>;
  pendingCoalesced?: Map<
    string,
    { bytes: Uint8Array; protocolHint?: ProtocolId; waiters: Array<(result: CoalescedWriteResult) => void> }
  >;
  disconnectListener: () => void;
}

const activeConnections = new Map<string, ActiveConnection>();

function flushPendingCoalesced(conn: ActiveConnection, result: CoalescedWriteResult): void {
  const pendingMap = conn.pendingCoalesced;
  if (!pendingMap || pendingMap.size === 0) return;
  const entries = Array.from(pendingMap.values());
  pendingMap.clear();
  for (const entry of entries) {
    for (const notify of entry.waiters) {
      notify(result);
    }
  }
}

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

export function getBluetoothUnavailableReason(lang: Language = getCurrentLang()): string {
  const isEn = lang === 'en';
  if (typeof window === 'undefined') {
    return isEn ? 'Browser environment is unavailable.' : 'Браузерное окружение недоступно.';
  }
  if (!window.isSecureContext) {
    return isEn
      ? 'Web Bluetooth requires a secure HTTPS connection.'
      : 'Web Bluetooth работает только по защищённому соединению HTTPS.';
  }
  if (!isWebBluetoothSupported()) {
    return isEn
      ? 'This browser does not support direct Bluetooth scanning. Open this page in Chrome, Edge, or Opera (or Bluefy on iOS).'
      : 'Этот браузер не поддерживает прямой поиск Bluetooth. Откройте страницу в Chrome, Edge или Opera (на iOS — в браузере Bluefy).';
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

export function formatBluetoothError(err: unknown, lang: Language = getCurrentLang()): string {
  const isEn = lang === 'en';
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();

  if (lower.includes('cancel') || lower.includes('user cancelled')) {
    return '';
  }
  if (lower.includes('permissions policy') || lower.includes('disallowed by')) {
    return isEn
      ? 'The embedded preview frame blocks Bluetooth access. Open this app in a standalone Chrome/Edge tab (or Bluefy on iOS) to scan for strips.'
      : 'Встроенное окно предпросмотра блокирует доступ к Bluetooth. Откройте приложение в отдельной вкладке Chrome/Edge (или Bluefy на iOS), чтобы запустить поиск лент.';
  }
  if (lower.includes('bluetooth adapter not available') || lower.includes('not found')) {
    return isEn
      ? 'Bluetooth adapter is unavailable or turned off. Enable Bluetooth on your device and try again.'
      : 'Bluetooth-адаптер не найден или выключен. Включите Bluetooth на устройстве и повторите поиск.';
  }
  if (lower.includes('connection attempt failed') || lower.includes('gatt server is disconnected')) {
    return isEn
      ? 'Could not connect to the controller. Make sure the strip is powered on and the native app (Lotus / Magic / ideal LED+) is closed.'
      : 'Не удалось подключиться к контроллеру. Убедитесь, что лента включена в розетку и родное приложение (Lotus / Magic / ideal LED+) закрыто.';
  }
  return raw || (isEn ? 'Failed to connect the device. Please try again.' : 'Не удалось подключить устройство. Попробуйте ещё раз.');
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
    throw new Error(
      getCurrentLang() === 'en'
        ? 'The selected device does not support GATT connections.'
        : 'Выбранное устройство не поддерживает GATT-соединение.',
    );
  }

  const server = await device.gatt.connect();
  const services = await server.getPrimaryServices();

  let matchedChar: BleCharacteristic | null = null;
  let matchedServiceUuid = '';
  let fallbackChar: BleCharacteristic | null = null;
  let fallbackServiceUuid = '';
  let dataChar: BleCharacteristic | undefined;
  let notifyChar: BleCharacteristic | undefined;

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
        const lowerUuid = ch.uuid.toLowerCase();
        if (lowerUuid === 'd44bc439-abfd-45a2-b575-92541612960a') {
          dataChar = ch;
        }
        if (lowerUuid === 'd44bc439-abfd-45a2-b575-925416129601' && ch.properties.notify) {
          notifyChar = ch;
        }

        const writable = ch.properties.write || ch.properties.writeWithoutResponse;
        if (!writable) continue;

        if (!fallbackChar) {
          fallbackChar = ch;
          fallbackServiceUuid = service.uuid;
        }

        if (preferredUuids.some((u) => lowerUuid === u.toLowerCase())) {
          matchedChar = ch;
          matchedServiceUuid = service.uuid;
        }
      }
    } catch {
      // Skip restricted service
    }
  }

  const finalChar = matchedChar ?? fallbackChar;
  const finalServiceUuid = matchedChar ? matchedServiceUuid : fallbackServiceUuid;

  if (!finalChar) {
    server.disconnect();
    throw new Error(
      getCurrentLang() === 'en'
        ? 'No writable command characteristic found. Make sure this is an LED strip controller.'
        : 'У устройства не найдена характеристика для записи команд. Проверьте, что это именно контроллер LED-ленты.',
    );
  }

  const bleDeviceName =
    device.name || (getCurrentLang() === 'en' ? 'LED Controller' : 'LED-контроллер');
  const resolvedProtocol: ProtocolId =
    preferredProtocol === 'auto'
      ? detectProtocol(bleDeviceName, finalChar.uuid, finalServiceUuid)
      : preferredProtocol;

  const connId = connIdOverride ?? `ble-${device.id}`;
  const prevConn = activeConnections.get(connId);
  if (prevConn) {
    flushPendingCoalesced(prevConn, { ok: false });
    if (prevConn.device.removeEventListener) {
      try {
        prevConn.device.removeEventListener('gattserverdisconnected', prevConn.disconnectListener);
      } catch {
        // ignore cleanup error
      }
    }
  }

  const connection: ActiveConnection = {
    device,
    characteristic: finalChar,
    dataCharacteristic: dataChar,
    notifyCharacteristic: notifyChar,
    notifyStarted: false,
    serviceUuid: finalServiceUuid,
    characteristicUuid: finalChar.uuid,
    protocol: resolvedProtocol,
    writeChain: Promise.resolve(),
    disconnectListener: () => {},
  };

  connection.disconnectListener = () => {
    if (activeConnections.get(connId) === connection) {
      activeConnections.delete(connId);
      flushPendingCoalesced(connection, { ok: false });
      onDisconnected(connId);
    }
  };

  device.addEventListener('gattserverdisconnected', connection.disconnectListener);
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
        let timeoutId: ReturnType<typeof globalThis.setTimeout> | undefined;
        try {
          const timeoutPromise = new Promise<never>((_, reject) => {
            timeoutId = globalThis.setTimeout(() => reject(new Error('timeout')), 5000);
          });
          return await Promise.race([
            setupGattConnection(found, preferredProtocol, existingConnId, onDisconnected),
            timeoutPromise,
          ]);
        } finally {
          if (timeoutId !== undefined) globalThis.clearTimeout(timeoutId);
        }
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

function isTransientGattError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /gatt|in progress|busy|networkerror|temporar|failed to execute 'writevalue/i.test(msg);
}

async function performSingleGattWrite(
  conn: ActiveConnection,
  bytes: Uint8Array,
  protocolHint?: ProtocolId,
): Promise<void> {
  const resolvedProtocol = protocolHint ?? conn.protocol;
  const spec = PROTOCOL_SPECS[resolvedProtocol];
  const ch = conn.characteristic;
  const buffer = bytes.slice().buffer as ArrayBuffer;
  const isIdeal = resolvedProtocol.startsWith('ideal-');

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

  const executeOnce = async () => {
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
          throw new Error(
            getCurrentLang() === 'en'
              ? 'The ideal LED+ controller rejected the command write.'
              : 'Контроллер ideal LED+ отклонил запись команды.',
          );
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
        else {
          throw new Error(
            getCurrentLang() === 'en'
              ? 'Failed to write command without response.'
              : 'Не удалось записать команду без ответа.',
          );
        }
      }
    } else if (ch.properties.write) {
      await tryWithResp();
    } else {
      await ch.writeValue(buffer);
    }
  };

  try {
    await executeOnce();
  } catch (firstErr) {
    // 1 silent retry after a short backoff on transient GATT busy / hiccup errors
    if (isTransientGattError(firstErr) && conn.device.gatt?.connected) {
      await new Promise((r) => globalThis.setTimeout(r, 45));
      if (!conn.device.gatt?.connected) throw firstErr;
      await executeOnce();
      return;
    }
    throw firstErr;
  }
}

export async function writeBytesToStrip(
  id: string,
  bytes: Uint8Array,
  protocolHint?: ProtocolId,
  coalesceKey?: string,
): Promise<boolean> {
  const conn = activeConnections.get(id);
  if (!conn || !conn.device.gatt?.connected) {
    return false;
  }

  const isSameLiveConn = () =>
    activeConnections.get(id) === conn && Boolean(conn.device.gatt?.connected);

  // Coalesce high-frequency updates (color wheel, brightness, music) so only the newest value hits GATT
  if (coalesceKey) {
    if (!conn.pendingCoalesced) {
      conn.pendingCoalesced = new Map();
    }
    const existing = conn.pendingCoalesced.get(coalesceKey);
    if (existing) {
      existing.bytes = bytes;
      existing.protocolHint = protocolHint;
      const result = await new Promise<CoalescedWriteResult>((resolve) => {
        existing.waiters.push(resolve);
      });
      if (result.error !== undefined) throw result.error;
      return result.ok && isSameLiveConn();
    }

    let resolveFirst!: (result: CoalescedWriteResult) => void;
    const firstDone = new Promise<CoalescedWriteResult>((resolve) => {
      resolveFirst = resolve;
    });
    conn.pendingCoalesced.set(coalesceKey, {
      bytes,
      protocolHint,
      waiters: [resolveFirst],
    });

    conn.writeChain = conn.writeChain.then(async () => {
      const pending = conn.pendingCoalesced?.get(coalesceKey);
      conn.pendingCoalesced?.delete(coalesceKey);
      if (!pending) return;
      let outcome: CoalescedWriteResult;
      try {
        if (!isSameLiveConn()) {
          outcome = { ok: false };
        } else {
          await performSingleGattWrite(conn, pending.bytes, pending.protocolHint);
          outcome = { ok: isSameLiveConn() };
        }
      } catch (err) {
        outcome = { ok: false, error: err };
      }
      for (const notify of pending.waiters) {
        notify(outcome);
      }
    });

    const result = await firstDone;
    if (result.error !== undefined) throw result.error;
    return result.ok && isSameLiveConn();
  }

  // Standard serialized GATT write for discrete commands (power, mode, clock, schedules).
  // Capture each call's own promise so later queued writes never swallow or overwrite this caller's outcome.
  const opPromise = conn.writeChain.then(async (): Promise<boolean> => {
    if (!isSameLiveConn()) return false;
    await performSingleGattWrite(conn, bytes, protocolHint);
    return isSameLiveConn();
  });
  conn.writeChain = opPromise.then(
    () => undefined,
    () => undefined,
  );

  return await opPromise;
}

export interface MultPaletteResult {
  ok: boolean;
  usedDataChar: boolean;
  hasNotifyChar: boolean;
  gotAck: boolean;
  replyText?: string;
  replyHex?: string;
  errorMessage?: string;
}

/**
 * Sends documented TYPE2 "10 MULT" header on ...9600, optionally awaits notification on ...9601
 * (decrypting 16-byte AES-128-ECB replies like "MULTOK"), then streams the RGB rainbow palette
 * (<=20 bytes) to ...960a if the controller exposes it.
 */
export async function sendIdealRainbowPalette(
  id: string,
  headerBytes: Uint8Array,
  rgbBytes: Uint8Array,
  waitMs = 550,
): Promise<MultPaletteResult> {
  const conn = activeConnections.get(id);
  if (!conn || !conn.device.gatt?.connected) {
    return {
      ok: false,
      usedDataChar: false,
      hasNotifyChar: false,
      gotAck: false,
      errorMessage: getCurrentLang() === 'en' ? 'Strip is not connected.' : 'Лента не подключена.',
    };
  }

  let gotAck = false;
  let usedDataChar = false;
  let hasNotifyChar = Boolean(conn.notifyCharacteristic);
  let replyText: string | undefined;
  let replyHex: string | undefined;

  const isSameLiveConn = () =>
    activeConnections.get(id) === conn && Boolean(conn.device.gatt?.connected);

  const opPromise = conn.writeChain.then(async (): Promise<MultPaletteResult> => {
    if (!isSameLiveConn()) {
      return {
        ok: false,
        usedDataChar: false,
        hasNotifyChar,
        gotAck: false,
        errorMessage: getCurrentLang() === 'en' ? 'Strip is not connected.' : 'Лента не подключена.',
      };
    }
    const ch = conn.characteristic;
    const notifyCh = conn.notifyCharacteristic;
    const dataCh = conn.dataCharacteristic;

    let ackResolve: (() => void) | null = null;
    let ackListener: ((ev: Event) => void) | null = null;

    if (notifyCh && notifyCh.startNotifications && notifyCh.addEventListener) {
      hasNotifyChar = true;
      if (!conn.notifyStarted) {
        try {
          await notifyCh.startNotifications();
          conn.notifyStarted = true;
        } catch {
          // ignore if notifications unavailable
        }
      }
      if (conn.notifyStarted) {
        ackListener = (ev: Event) => {
          gotAck = true;
          try {
            const target = ev.target as { value?: DataView } | null;
            if (target?.value) {
              const raw = new Uint8Array(
                target.value.buffer,
                target.value.byteOffset,
                target.value.byteLength,
              );
              const decoded = raw.length === 16 ? aes128DecryptBlock(raw) : raw;
              replyHex = bytesToHex(decoded);
              const text = Array.from(decoded)
                .filter((b) => b >= 32 && b <= 126)
                .map((b) => String.fromCharCode(b))
                .join('')
                .trim();
              if (text) replyText = text;
            }
          } catch {
            // ignore decode errors
          }
          ackResolve?.();
        };
        notifyCh.addEventListener('characteristicvaluechanged', ackListener);
      }
    }

    const headerBuf = headerBytes.slice().buffer as ArrayBuffer;
    try {
      if (ch.properties.write && ch.writeValueWithResponse) {
        try {
          await ch.writeValueWithResponse(headerBuf);
        } catch {
          if (ch.writeValueWithoutResponse) await ch.writeValueWithoutResponse(headerBuf);
          else await ch.writeValue(headerBuf);
        }
      } else if (ch.writeValueWithoutResponse) {
        await ch.writeValueWithoutResponse(headerBuf);
      } else {
        await ch.writeValue(headerBuf);
      }

      if (ackListener) {
        await new Promise<void>((resolve) => {
          const t = globalThis.setTimeout(resolve, waitMs);
          ackResolve = () => {
            globalThis.clearTimeout(t);
            resolve();
          };
        });
      }

      if (dataCh && isSameLiveConn()) {
        usedDataChar = true;
        const rgbBuf = rgbBytes.slice().buffer as ArrayBuffer;
        if (dataCh.properties.writeWithoutResponse && dataCh.writeValueWithoutResponse) {
          try {
            await dataCh.writeValueWithoutResponse(rgbBuf);
          } catch {
            if (dataCh.writeValueWithResponse) await dataCh.writeValueWithResponse(rgbBuf);
            else await dataCh.writeValue(rgbBuf);
          }
        } else if (dataCh.writeValueWithResponse) {
          await dataCh.writeValueWithResponse(rgbBuf);
        } else {
          await dataCh.writeValue(rgbBuf);
        }
      }
      return { ok: isSameLiveConn(), usedDataChar, hasNotifyChar, gotAck, replyText, replyHex };
    } finally {
      if (notifyCh && ackListener && notifyCh.removeEventListener) {
        try {
          notifyCh.removeEventListener('characteristicvaluechanged', ackListener);
        } catch {
          // ignore cleanup error
        }
      }
    }
  });
  conn.writeChain = opPromise.then(
    () => undefined,
    () => undefined,
  );

  try {
    return await opPromise;
  } catch (err) {
    return {
      ok: false,
      usedDataChar,
      hasNotifyChar,
      gotAck,
      replyText,
      replyHex,
      errorMessage:
        formatBluetoothError(err) ||
        (getCurrentLang() === 'en' ? 'Failed to send palette.' : 'Ошибка отправки палитры.'),
    };
  }
}

export function disconnectBleStrip(id: string): void {
  const conn = activeConnections.get(id);
  if (conn) {
    activeConnections.delete(id);
    flushPendingCoalesced(conn, { ok: false });
    if (conn.device.removeEventListener) {
      try {
        conn.device.removeEventListener('gattserverdisconnected', conn.disconnectListener);
      } catch {
        // ignore listener cleanup errors
      }
    }
    try {
      conn.device.gatt?.disconnect();
    } catch {
      // ignore disconnect errors
    }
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
