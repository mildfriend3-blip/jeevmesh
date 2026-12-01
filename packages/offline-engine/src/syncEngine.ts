import { randomUUID } from 'node:crypto';
import {
  assertDeliveryTransition,
  resolveLifecycleConflict,
  type DeliveryReceipt,
  type DeliveryState,
  type IncidentRecord,
  type OfflineEmergencyProfile,
} from '@jeevmesh/shared';
import type { EncryptedKVStore } from './store.js';

export interface SyncQueueItem {
  queueId: string;
  clientEventId: string;
  idempotencyKey: string;
  attempts: number;
  nextAttemptAtMs: number;
  lastError?: string;
  enqueuedAt: string;
}

export type SyncTransportResult =
  | {
      status: 'CONFIRMED';
      serverIncidentId: string;
      receipt: DeliveryReceipt;
    }
  | {
      status: 'ACCEPTED_UNCONFIRMED';
      serverIncidentId?: string;
    }
  | {
      status: 'NETWORK_DROPPED_IN_FLIGHT';
      error: string;
    }
  | {
      status: 'TRANSIENT_FAILURE';
      error: string;
    }
  | {
      status: 'PERMANENT_FAILURE';
      error: string;
    };

export interface SyncTransport {
  sendIncident(incident: IncidentRecord, idempotencyKey: string): Promise<SyncTransportResult>;
}

const INCIDENTS_KEY = 'incidents:v1';
const QUEUE_KEY = 'sync_queue:v1';
const PROFILE_KEY = 'emergency_profile:v1';

export class OfflineSyncEngine {
  private lamportClock = 0;

  constructor(private readonly store: EncryptedKVStore) {}

  async getAllIncidents(): Promise<IncidentRecord[]> {
    const map = (await this.store.get<Record<string, IncidentRecord>>(INCIDENTS_KEY)) ?? {};
    return Object.values(map).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }

  async getIncident(clientEventId: string): Promise<IncidentRecord | null> {
    const map = (await this.store.get<Record<string, IncidentRecord>>(INCIDENTS_KEY)) ?? {};
    return map[clientEventId] ?? null;
  }

  async getQueue(): Promise<SyncQueueItem[]> {
    return (await this.store.get<SyncQueueItem[]>(QUEUE_KEY)) ?? [];
  }

  async saveEmergencyProfile(profile: OfflineEmergencyProfile): Promise<void> {
    await this.store.set(PROFILE_KEY, profile);
  }

  async getEmergencyProfile(): Promise<OfflineEmergencyProfile | null> {
    return this.store.get<OfflineEmergencyProfile>(PROFILE_KEY);
  }

  /**
   * Creates an emergency incident locally first, transitioning CREATED_LOCAL -> QUEUED.
   * Rejects duplicate clientEventId creation to prevent duplicate SOS entries on double-taps.
   */
  async createOfflineIncident(
    input: Omit<
      IncidentRecord,
      | 'clientEventId'
      | 'deliveryState'
      | 'lifecycleState'
      | 'lamportClock'
      | 'createdAt'
      | 'updatedAt'
      | 'expiresAt'
    > & {
      clientEventId?: string;
      ttlSeconds?: number;
      now?: Date;
    }
  ): Promise<IncidentRecord> {
    const now = input.now ?? new Date();
    const clientEventId = input.clientEventId ?? randomUUID();
    const map = (await this.store.get<Record<string, IncidentRecord>>(INCIDENTS_KEY)) ?? {};

    if (map[clientEventId]) {
      // Duplicate prevention: return existing record rather than queueing a duplicate.
      return map[clientEventId];
    }

    this.lamportClock += 1;
    const ttlMs = (input.ttlSeconds ?? 3600) * 1000;
    const createdAt = now.toISOString();
    const expiresAt = new Date(now.getTime() + ttlMs).toISOString();

    const base: IncidentRecord = {
      ...input,
      clientEventId,
      lifecycleState: 'OPEN',
      deliveryState: 'CREATED_LOCAL',
      lamportClock: this.lamportClock,
      createdAt,
      updatedAt: createdAt,
      expiresAt,
    };

    const queuedState = assertDeliveryTransition(base.deliveryState, 'QUEUED');
    const record: IncidentRecord = { ...base, deliveryState: queuedState };

    map[clientEventId] = record;
    await this.store.set(INCIDENTS_KEY, map);

    const queue = await this.getQueue();
    queue.push({
      queueId: randomUUID(),
      clientEventId,
      idempotencyKey: `jm-idem-${clientEventId}`,
      attempts: 0,
      nextAttemptAtMs: now.getTime(),
      enqueuedAt: createdAt,
    });
    await this.store.set(QUEUE_KEY, queue);

    return record;
  }

  /**
   * Attempts delivery for eligible queued items and updates states truthfully.
   */
  async flushQueue(
    transport: SyncTransport,
    now: Date = new Date()
  ): Promise<{ processed: number; confirmed: number; unknown: number; expired: number }> {
    const map = (await this.store.get<Record<string, IncidentRecord>>(INCIDENTS_KEY)) ?? {};
    const queue = await this.getQueue();
    const remainingQueue: SyncQueueItem[] = [];

    let processed = 0;
    let confirmed = 0;
    let unknown = 0;
    let expired = 0;

    for (const item of queue) {
      const incident = map[item.clientEventId];
      if (!incident) continue;

      if (now.getTime() > new Date(incident.expiresAt).getTime()) {
        incident.deliveryState = assertDeliveryTransition(incident.deliveryState, 'EXPIRED');
        incident.updatedAt = now.toISOString();
        map[item.clientEventId] = incident;
        expired += 1;
        continue;
      }

      if (item.nextAttemptAtMs > now.getTime()) {
        remainingQueue.push(item);
        continue;
      }

      processed += 1;
      incident.deliveryState = assertDeliveryTransition(incident.deliveryState, 'SENDING');
      incident.updatedAt = now.toISOString();
      map[item.clientEventId] = incident;
      await this.store.set(INCIDENTS_KEY, map);

      try {
        const result = await transport.sendIncident(incident, item.idempotencyKey);
        if (result.status === 'CONFIRMED') {
          incident.serverIncidentId = result.serverIncidentId;
          incident.deliveryReceipt = result.receipt;
          incident.deliveryState = assertDeliveryTransition(
            incident.deliveryState,
            'DELIVERED_CONFIRMED',
            result.receipt
          );
          confirmed += 1;
        } else if (result.status === 'ACCEPTED_UNCONFIRMED') {
          if (result.serverIncidentId) {
            incident.serverIncidentId = result.serverIncidentId;
          }
          incident.deliveryState = assertDeliveryTransition(incident.deliveryState, 'SENT');
          remainingQueue.push({
            ...item,
            attempts: item.attempts + 1,
            nextAttemptAtMs: now.getTime() + 10_000,
          });
        } else if (result.status === 'NETWORK_DROPPED_IN_FLIGHT') {
          incident.deliveryState = assertDeliveryTransition(
            incident.deliveryState,
            'DELIVERY_UNKNOWN'
          );
          unknown += 1;
          remainingQueue.push({
            ...item,
            attempts: item.attempts + 1,
            nextAttemptAtMs: now.getTime() + computeBackoffMs(item.attempts + 1),
            lastError: result.error,
          });
        } else if (result.status === 'TRANSIENT_FAILURE') {
          incident.deliveryState = assertDeliveryTransition(incident.deliveryState, 'QUEUED');
          remainingQueue.push({
            ...item,
            attempts: item.attempts + 1,
            nextAttemptAtMs: now.getTime() + computeBackoffMs(item.attempts + 1),
            lastError: result.error,
          });
        } else {
          incident.deliveryState = assertDeliveryTransition(incident.deliveryState, 'FAILED');
        }
      } catch (err) {
        incident.deliveryState = assertDeliveryTransition(
          incident.deliveryState,
          'DELIVERY_UNKNOWN'
        );
        unknown += 1;
        remainingQueue.push({
          ...item,
          attempts: item.attempts + 1,
          nextAttemptAtMs: now.getTime() + computeBackoffMs(item.attempts + 1),
          lastError: err instanceof Error ? err.message : String(err),
        });
      }

      incident.updatedAt = now.toISOString();
      map[item.clientEventId] = incident;
    }

    await this.store.set(INCIDENTS_KEY, map);
    await this.store.set(QUEUE_KEY, remainingQueue);

    return { processed, confirmed, unknown, expired };
  }

  /**
   * Reconciles remote state snapshots with local offline edits without regressing lifecycle state.
   */
  async mergeRemoteIncidents(remoteList: IncidentRecord[]): Promise<IncidentRecord[]> {
    const map = (await this.store.get<Record<string, IncidentRecord>>(INCIDENTS_KEY)) ?? {};

    for (const remote of remoteList) {
      const local = map[remote.clientEventId];
      if (!local) {
        map[remote.clientEventId] = remote;
        continue;
      }

      const resolvedLifecycle = resolveLifecycleConflict(
        local.lifecycleState,
        local.lamportClock,
        remote.lifecycleState,
        remote.lamportClock
      );

      let deliveryState: DeliveryState = local.deliveryState;
      let deliveryReceipt = local.deliveryReceipt;
      if (remote.deliveryState === 'DELIVERED_CONFIRMED' && remote.deliveryReceipt) {
        deliveryState = 'DELIVERED_CONFIRMED';
        deliveryReceipt = remote.deliveryReceipt;
      }

      map[remote.clientEventId] = {
        ...local,
        serverIncidentId: remote.serverIncidentId ?? local.serverIncidentId,
        lifecycleState: resolvedLifecycle,
        assignedResponderId: remote.assignedResponderId ?? local.assignedResponderId,
        deliveryState,
        deliveryReceipt,
        lamportClock: Math.max(local.lamportClock, remote.lamportClock),
        updatedAt:
          remote.updatedAt > local.updatedAt ? remote.updatedAt : local.updatedAt,
      };
    }

    await this.store.set(INCIDENTS_KEY, map);
    return this.getAllIncidents();
  }
}

export function computeBackoffMs(attempt: number): number {
  const capped = Math.min(attempt, 6);
  return 1000 * Math.pow(2, capped);
}
