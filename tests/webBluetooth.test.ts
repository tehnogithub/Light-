import assert from 'node:assert/strict';
import test from 'node:test';
import {
  connectBleStrip,
  disconnectBleStrip,
  isBleStripConnected,
  writeBytesToStrip,
} from '../src/protocols/webBluetooth.ts';

interface MockCharacteristicOptions {
  writeHandler: (buf: BufferSource) => Promise<void>;
}

function installMockBluetooth(
  deviceId: string,
  options: MockCharacteristicOptions,
  connState?: { connected: boolean },
) {
  const state = connState ?? { connected: true };
  const listeners = new Set<() => void>();
  const characteristic = {
    uuid: '0000fff3-0000-1000-8000-00805f9b34fb',
    properties: {
      write: true,
      writeWithoutResponse: false,
      notify: false,
      read: false,
    },
    writeValue: (buf: BufferSource) => options.writeHandler(buf),
    writeValueWithResponse: (buf: BufferSource) => options.writeHandler(buf),
    writeValueWithoutResponse: (buf: BufferSource) => options.writeHandler(buf),
  };

  const service = {
    uuid: '0000fff0-0000-1000-8000-00805f9b34fb',
    getCharacteristics: async () => [characteristic],
    getCharacteristic: async () => characteristic,
  };

  const gatt = {
    get connected() {
      return state.connected;
    },
    connect: async () => {
      state.connected = true;
      return gatt;
    },
    disconnect: () => {
      state.connected = false;
      for (const fn of Array.from(listeners)) fn();
    },
    getPrimaryServices: async () => [service],
  };

  const device = {
    id: deviceId,
    name: `ELK-TEST-${deviceId}`,
    gatt,
    addEventListener: (_type: 'gattserverdisconnected', listener: () => void) => {
      listeners.add(listener);
    },
    removeEventListener: (_type: 'gattserverdisconnected', listener: () => void) => {
      listeners.delete(listener);
    },
  };

  const originalDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: {
      bluetooth: {
        requestDevice: async () => device,
      },
    },
  });

  return {
    state,
    restore: () => {
      if (originalDescriptor) {
        Object.defineProperty(globalThis, 'navigator', originalDescriptor);
      }
    },
  };
}

test('writeBytesToStrip propagates real write error to ALL coalesced waiters', async () => {
  const sentFirstBytes: number[] = [];
  let releaseFirst!: () => void;
  const firstGate = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });

  let callCount = 0;
  const mock = installMockBluetooth('coalesce-err-1', {
    writeHandler: async (buf) => {
      callCount += 1;
      const view = new Uint8Array(buf instanceof ArrayBuffer ? buf : buf.buffer);
      sentFirstBytes.push(view[0] ?? -1);
      if (callCount === 1) {
        await firstGate;
        return;
      }
      throw new Error('Characteristic write rejected');
    },
  });

  try {
    const conn = await connectBleStrip({ preferredProtocol: 'lotus' }, () => {});
    assert.equal(isBleStripConnected(conn.id), true);

    const pHold = writeBytesToStrip(conn.id, new Uint8Array([1]), 'lotus');
    const pCoalesced1 = writeBytesToStrip(conn.id, new Uint8Array([2]), 'lotus', 'color');
    const pCoalesced2 = writeBytesToStrip(conn.id, new Uint8Array([3]), 'lotus', 'color');

    releaseFirst();
    const [rHold, rC1, rC2] = await Promise.allSettled([pHold, pCoalesced1, pCoalesced2]);

    assert.equal(rHold.status, 'fulfilled');
    if (rHold.status === 'fulfilled') assert.equal(rHold.value, true);

    assert.equal(rC1.status, 'rejected');
    assert.equal(rC2.status, 'rejected');
    if (rC1.status === 'rejected') {
      assert.match(String(rC1.reason), /Characteristic write rejected/);
    }
    if (rC2.status === 'rejected') {
      assert.match(String(rC2.reason), /Characteristic write rejected/);
    }
    assert.deepEqual(sentFirstBytes, [1, 3]);
    disconnectBleStrip(conn.id);
  } finally {
    mock.restore();
  }
});

test('writeBytesToStrip isolates non-coalesced concurrent writes so errors are not swallowed', async () => {
  let callCount = 0;
  let releaseFirst!: () => void;
  const firstGate = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });

  const mock = installMockBluetooth('discrete-iso-1', {
    writeHandler: async () => {
      callCount += 1;
      if (callCount === 1) {
        await firstGate;
        throw new Error('First write failed');
      }
    },
  });

  try {
    const conn = await connectBleStrip({ preferredProtocol: 'lotus' }, () => {});

    const pA = writeBytesToStrip(conn.id, new Uint8Array([0xaa]), 'lotus');
    const pB = writeBytesToStrip(conn.id, new Uint8Array([0xbb]), 'lotus');

    releaseFirst();
    const [rA, rB] = await Promise.allSettled([pA, pB]);

    assert.equal(rA.status, 'rejected');
    if (rA.status === 'rejected') {
      assert.match(String(rA.reason), /First write failed/);
    }
    assert.equal(rB.status, 'fulfilled');
    if (rB.status === 'fulfilled') assert.equal(rB.value, true);

    disconnectBleStrip(conn.id);
  } finally {
    mock.restore();
  }
});

test('disconnectBleStrip flushes queued coalesced waiters with false', async () => {
  let releaseFirst!: () => void;
  const firstGate = new Promise<void>((resolve) => {
    releaseFirst = resolve;
  });
  let started!: () => void;
  const firstStarted = new Promise<void>((resolve) => {
    started = resolve;
  });

  const mock = installMockBluetooth('disconnect-flush-1', {
    writeHandler: async () => {
      started();
      await firstGate;
    },
  });

  try {
    const conn = await connectBleStrip({ preferredProtocol: 'lotus' }, () => {});
    const pHold = writeBytesToStrip(conn.id, new Uint8Array([1]), 'lotus');
    await firstStarted;
    const pQueued = writeBytesToStrip(conn.id, new Uint8Array([2]), 'lotus', 'brightness');

    disconnectBleStrip(conn.id);
    releaseFirst();

    const [rHold, rQueued] = await Promise.all([pHold, pQueued]);
    assert.equal(rHold, false);
    assert.equal(rQueued, false);
    assert.equal(isBleStripConnected(conn.id), false);
  } finally {
    mock.restore();
  }
});

test('reconnecting with the same connId flushes old waiters instead of returning new connection state', async () => {
  let releaseOld!: () => void;
  const oldGate = new Promise<void>((resolve) => {
    releaseOld = resolve;
  });
  let oldStarted!: () => void;
  const oldStartedPromise = new Promise<void>((resolve) => {
    oldStarted = resolve;
  });

  const mock1 = installMockBluetooth('reconnect-old-1', {
    writeHandler: async () => {
      oldStarted();
      await oldGate;
    },
  });

  try {
    const conn1 = await connectBleStrip(
      { preferredProtocol: 'lotus', existingConnId: 'shared-strip-id' },
      () => {},
    );
    const pOldHold = writeBytesToStrip(conn1.id, new Uint8Array([1]), 'lotus');
    await oldStartedPromise;
    const pOldQueued = writeBytesToStrip(conn1.id, new Uint8Array([2]), 'lotus', 'color');

    mock1.restore();
    const mock2 = installMockBluetooth('reconnect-new-2', {
      writeHandler: async () => {},
    });
    try {
      await connectBleStrip(
        { preferredProtocol: 'lotus', existingConnId: 'shared-strip-id' },
        () => {},
      );
      releaseOld();

      const [rOldHold, rOldQueued] = await Promise.all([pOldHold, pOldQueued]);
      assert.equal(rOldHold, false);
      assert.equal(rOldQueued, false);
      assert.equal(isBleStripConnected('shared-strip-id'), true);
      disconnectBleStrip('shared-strip-id');
    } finally {
      mock2.restore();
    }
  } finally {
    mock1.restore();
  }
});
