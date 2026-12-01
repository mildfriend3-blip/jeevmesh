import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  INDIA_STATES_AND_UTS,
  assertDeliveryTransition,
  calculateArrivalEstimate,
  canAccessRecordJurisdiction,
  canTransitionDeliveryState,
  getAllDistrictEntries,
  hasCapability,
  resolveLifecycleConflict,
} from './index.js';

describe('@jeevmesh/shared state machine & RBAC', () => {
  it('covers all 28 States + 8 UTs (36 total) and ~785+ districts', () => {
    const states = INDIA_STATES_AND_UTS.filter((s) => s.kind === 'STATE');
    const uts = INDIA_STATES_AND_UTS.filter((s) => s.kind === 'UNION_TERRITORY');
    const districts = getAllDistrictEntries();
    assert.equal(states.length, 28);
    assert.equal(uts.length, 8);
    assert.ok(districts.length >= 780, `Expected >= 780 districts, got ${districts.length}`);
  });

  it('enforces strict District, State, and Central Ministry jurisdiction isolation', () => {
    const ranchiHospital = {
      role: 'DISTRICT_HOSPITAL' as const,
      userId: 'hosp-1',
      stateCode: 'JH',
      districtCode: 'JH-RANCHI',
    };
    const jhMinistry = {
      role: 'STATE_MINISTRY' as const,
      userId: 'state-jh',
      stateCode: 'JH',
      districtCode: null,
    };
    const centralMinistry = {
      role: 'CENTRAL_MINISTRY' as const,
      userId: 'central-mohfw',
      stateCode: null,
      districtCode: null,
    };

    assert.equal(
      canAccessRecordJurisdiction(ranchiHospital, { stateCode: 'JH', districtCode: 'JH-RANCHI' }),
      true
    );
    assert.equal(
      canAccessRecordJurisdiction(ranchiHospital, { stateCode: 'JH', districtCode: 'JH-DHANBAD' }),
      false
    );
    assert.equal(
      canAccessRecordJurisdiction(jhMinistry, { stateCode: 'JH', districtCode: 'JH-DHANBAD' }),
      true
    );
    assert.equal(
      canAccessRecordJurisdiction(jhMinistry, { stateCode: 'MH', districtCode: 'MH-PUNE' }),
      false
    );
    assert.equal(
      canAccessRecordJurisdiction(centralMinistry, { stateCode: 'MH', districtCode: 'MH-PUNE' }),
      true
    );
  });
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

  it('enforces least-privilege RBAC and full dispatch/triage permissions across District, State, and Central logins', () => {
    assert.equal(hasCapability('CITIZEN', 'citizen:sos:create'), true);
    assert.equal(hasCapability('CITIZEN', 'command:incidents:allocate'), false);
    assert.equal(hasCapability('HEALTH_ANALYST', 'analytics:aggregated:read'), true);
    assert.equal(hasCapability('HEALTH_ANALYST', 'governance:devices:manage'), false);

    for (const opRole of ['DISTRICT_HOSPITAL', 'STATE_MINISTRY', 'CENTRAL_MINISTRY', 'HEALTH_CENTRE'] as const) {
      assert.equal(hasCapability(opRole, 'responder:incidents:acknowledge'), true);
      assert.equal(hasCapability(opRole, 'responder:incidents:update_status'), true);
      assert.equal(hasCapability(opRole, 'responder:availability:update'), true);
      assert.equal(hasCapability(opRole, 'command:incidents:allocate'), true);
    }
  });

  it('calculates realistic team arrival ETA in minutes from live GPS and refuses missing coords', () => {
    assert.equal(
      calculateArrivalEstimate({ teamLat: null, teamLon: 73.85, alertLat: 18.52, alertLon: 73.85 }),
      null
    );
    const est = calculateArrivalEstimate({
      teamLat: 18.5284,
      teamLon: 73.8478,
      alertLat: 18.5204,
      alertLon: 73.8567,
    });
    assert.ok(est);
    assert.ok(est.estimatedTotalMinutes >= 2, `Expected >= 2 min, got ${est.estimatedTotalMinutes}`);
    assert.ok(est.roadKm > 0);
  });
});
