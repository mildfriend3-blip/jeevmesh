import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  assertDeliveryTransition,
  canTransitionDeliveryState,
  hasCapability,
  resolveLifecycleConflict,
} from './index.js';

describe('@jeevmesh/shared state machine & RBAC', () => {
  it('blocks DELIVERED_CONFIRMED without a verified receipt', () => {
    assert.equal(canTransitionDeliveryState('SENDING', 'DELIVERED_CONFIRMED'), false);
    assert.throws(() => assertDeliveryTransition('SENDING', 'DELIVERED_CONFIRMED'));
  });

  it('allows DELIVERED_CONFIRMED only with a complete verified receipt', () => {
    const receipt = {
      ackId: 'ack-001',
      acknowledgedBy: 'api-gateway-1',
      channel: 'HTTPS_API' as const,
      confirmedAt: new Date().toISOString(),
    };
    assert.equal(canTransitionDeliveryState('SENDING', 'DELIVERED_CONFIRMED', receipt), true);
    assert.equal(
      assertDeliveryTransition('SENT', 'DELIVERED_CONFIRMED', receipt),
      'DELIVERED_CONFIRMED'
    );
  });

  it('resolves lifecycle conflicts deterministically', () => {
    assert.equal(resolveLifecycleConflict('OPEN', 1, 'DISPATCHED', 1), 'DISPATCHED');
    assert.equal(resolveLifecycleConflict('ON_SCENE', 2, 'ACKNOWLEDGED', 5), 'ON_SCENE');
  });

  it('enforces least-privilege RBAC', () => {
    assert.equal(hasCapability('CITIZEN', 'citizen:sos:create'), true);
    assert.equal(hasCapability('CITIZEN', 'command:incidents:allocate'), false);
    assert.equal(hasCapability('HEALTH_ANALYST', 'analytics:aggregated:read'), true);
    assert.equal(hasCapability('HEALTH_ANALYST', 'governance:devices:manage'), false);
  });
});
