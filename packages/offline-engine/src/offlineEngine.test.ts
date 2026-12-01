import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import {
  FileEncryptedStore,
  InMemoryEncryptedStore,
  OfflineSyncEngine,
  type SyncTransport,
} from './index.js';

describe('@jeevmesh/offline-engine', () => {
  it('creates incidents offline, prevents duplicates, and persists across restarts', async () => {
    const dir = await mkdtemp(join(tmpdir(), 'jeevmesh-offline-'));
    const file = join(dir, 'vault.json');
    const key = randomBytes(32);

    try {
      const store1 = new FileEncryptedStore(file, key);
      const engine1 = new OfflineSyncEngine(store1);

      const first = await engine1.createOfflineIncident({
        clientEventId: '11111111-1111-4111-8111-111111111111',
        tenantId: 'metro-sector-1',
        citizenId: 'citizen-1',
        title: 'Manual SOS Triggered',
        summary: 'User pressed offline SOS button',
        severity: 'CRITICAL',
        source: 'MANUAL_SOS',
        provenance: 'LOCAL_DEVICE',
      });

      assert.equal(first.deliveryState, 'QUEUED');

      // Duplicate clientEventId must not enqueue twice
      await engine1.createOfflineIncident({
        clientEventId: '11111111-1111-4111-8111-111111111111',
        tenantId: 'metro-sector-1',
        citizenId: 'citizen-1',
        title: 'Manual SOS Triggered',
        summary: 'User pressed offline SOS button',
        severity: 'CRITICAL',
        source: 'MANUAL_SOS',
        provenance: 'LOCAL_DEVICE',
      });

      assert.equal((await engine1.getQueue()).length, 1);

      // Simulate app restart with fresh store instance
      const store2 = new FileEncryptedStore(file, key);
      const engine2 = new OfflineSyncEngine(store2);
      const restored = await engine2.getAllIncidents();
      assert.equal(restored.length, 1);
      assert.equal(restored[0]?.deliveryState, 'QUEUED');
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it('tracks DELIVERY_UNKNOWN on in-flight drop and DELIVERED_CONFIRMED on network recovery', async () => {
    const key = randomBytes(32);
    const engine = new OfflineSyncEngine(new InMemoryEncryptedStore(key));
    const t0 = new Date('2026-12-01T10:00:00.000Z');

    const created = await engine.createOfflineIncident({
      tenantId: 'metro-sector-1',
      citizenId: 'citizen-2',
      title: 'Medical Assist Needed',
      summary: 'Offline alert',
      severity: 'HIGH',
      source: 'MANUAL_SOS',
      provenance: 'LOCAL_DEVICE',
      now: t0,
    });

    const droppingTransport: SyncTransport = {
      async sendIncident() {
        return { status: 'NETWORK_DROPPED_IN_FLIGHT', error: 'Socket reset before ACK' };
      },
    };

    const res1 = await engine.flushQueue(droppingTransport, new Date(t0.getTime() + 1000));
    assert.equal(res1.unknown, 1);
    assert.equal(
      (await engine.getIncident(created.clientEventId))?.deliveryState,
      'DELIVERY_UNKNOWN'
    );

    const healthyTransport: SyncTransport = {
      async sendIncident(inc) {
        return {
          status: 'CONFIRMED',
          serverIncidentId: 'srv-999',
          receipt: {
            ackId: 'ack-999',
            acknowledgedBy: 'dispatch-core',
            channel: 'HTTPS_API',
            confirmedAt: new Date(t0.getTime() + 5000).toISOString(),
            serverIncidentId: 'srv-999',
          },
        };
      },
    };

    // Wait past backoff window
    const res2 = await engine.flushQueue(healthyTransport, new Date(t0.getTime() + 10000));
    assert.equal(res2.confirmed, 1);
    const after = await engine.getIncident(created.clientEventId);
    assert.equal(after?.deliveryState, 'DELIVERED_CONFIRMED');
    assert.equal(after?.deliveryReceipt?.ackId, 'ack-999');
  });

  it('marks expired incidents as EXPIRED instead of sending stale alerts', async () => {
    const key = randomBytes(32);
    const engine = new OfflineSyncEngine(new InMemoryEncryptedStore(key));
    const t0 = new Date('2026-12-01T10:00:00.000Z');

    const inc = await engine.createOfflineIncident({
      tenantId: 'metro-sector-1',
      citizenId: 'citizen-3',
      title: 'Short TTL Alert',
      summary: 'Expired test',
      severity: 'MEDIUM',
      source: 'MANUAL_SOS',
      provenance: 'LOCAL_DEVICE',
      ttlSeconds: 30,
      now: t0,
    });

    const res = await engine.flushQueue(
      {
        async sendIncident() {
          throw new Error('Should not be called');
        },
      },
      new Date(t0.getTime() + 60_000)
    );
    assert.equal(res.expired, 1);
    assert.equal((await engine.getIncident(inc.clientEventId))?.deliveryState, 'EXPIRED');
  });
});
