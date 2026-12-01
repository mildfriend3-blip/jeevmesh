import type { DeliveryReceipt, DeliveryState, IncidentLifecycleState } from './types.js';

const ALLOWED_DELIVERY_TRANSITIONS: Record<DeliveryState, readonly DeliveryState[]> = {
  CREATED_LOCAL: ['QUEUED', 'SENDING', 'EXPIRED', 'FAILED'],
  QUEUED: ['SENDING', 'DELIVERY_UNKNOWN', 'FAILED', 'EXPIRED'],
  SENDING: ['SENT', 'DELIVERED_CONFIRMED', 'DELIVERY_UNKNOWN', 'FAILED', 'QUEUED', 'EXPIRED'],
  SENT: ['DELIVERED_CONFIRMED', 'DELIVERY_UNKNOWN', 'FAILED', 'EXPIRED'],
  DELIVERED_CONFIRMED: ['DELIVERED_CONFIRMED'],
  DELIVERY_UNKNOWN: ['QUEUED', 'SENDING', 'DELIVERED_CONFIRMED', 'FAILED', 'EXPIRED'],
  FAILED: ['QUEUED', 'EXPIRED'],
  EXPIRED: ['EXPIRED'],
};

const ALLOWED_LIFECYCLE_TRANSITIONS: Record<
  IncidentLifecycleState,
  readonly IncidentLifecycleState[]
> = {
  OPEN: ['OPEN', 'ACKNOWLEDGED', 'DISPATCHED', 'ON_SCENE', 'RESOLVED', 'CANCELLED'],
  ACKNOWLEDGED: ['ACKNOWLEDGED', 'DISPATCHED', 'ON_SCENE', 'RESOLVED', 'CANCELLED'],
  DISPATCHED: ['DISPATCHED', 'ON_SCENE', 'RESOLVED', 'CANCELLED'],
  ON_SCENE: ['ON_SCENE', 'DISPATCHED', 'RESOLVED', 'CANCELLED'],
  RESOLVED: ['RESOLVED'],
  CANCELLED: ['CANCELLED'],
};

export function canTransitionDeliveryState(
  from: DeliveryState,
  to: DeliveryState,
  receipt?: DeliveryReceipt
): boolean {
  if (!ALLOWED_DELIVERY_TRANSITIONS[from].includes(to)) {
    return false;
  }
  // Truthfulness invariant: DELIVERED_CONFIRMED requires an explicit receipt with ackId and confirmedAt.
  if (to === 'DELIVERED_CONFIRMED') {
    if (!receipt || !receipt.ackId || !receipt.confirmedAt || !receipt.acknowledgedBy) {
      return false;
    }
  }
  return true;
}

export function assertDeliveryTransition(
  from: DeliveryState,
  to: DeliveryState,
  receipt?: DeliveryReceipt
): DeliveryState {
  if (!canTransitionDeliveryState(from, to, receipt)) {
    throw new Error(
      `Invalid delivery state transition from ${from} to ${to}${
        to === 'DELIVERED_CONFIRMED' ? ' (verified receipt required)' : ''
      }`
    );
  }
  return to;
}

export function canTransitionLifecycleState(
  from: IncidentLifecycleState,
  to: IncidentLifecycleState
): boolean {
  return ALLOWED_LIFECYCLE_TRANSITIONS[from].includes(to);
}

const LIFECYCLE_RANK: Record<IncidentLifecycleState, number> = {
  OPEN: 1,
  ACKNOWLEDGED: 2,
  DISPATCHED: 3,
  ON_SCENE: 4,
  RESOLVED: 5,
  CANCELLED: 5,
};

/**
 * Deterministic conflict resolver for incident lifecycle states during offline sync.
 * Higher lifecycle progress wins; CANCELLED overrides OPEN/ACKNOWLEDGED if newer clock.
 */
export function resolveLifecycleConflict(
  localState: IncidentLifecycleState,
  localClock: number,
  remoteState: IncidentLifecycleState,
  remoteClock: number
): IncidentLifecycleState {
  if (localState === remoteState) return localState;
  const localRank = LIFECYCLE_RANK[localState];
  const remoteRank = LIFECYCLE_RANK[remoteState];
  if (remoteRank > localRank) return remoteState;
  if (localRank > remoteRank) return localState;
  return remoteClock >= localClock ? remoteState : localState;
}
