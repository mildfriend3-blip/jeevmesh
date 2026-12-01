import type { JurisdictionLevel, UserRole } from './types.js';

export type Capability =
  | 'citizen:sos:create'
  | 'citizen:profile:manage'
  | 'citizen:contacts:manage'
  | 'citizen:permissions:manage'
  | 'citizen:account:export'
  | 'citizen:account:delete'
  | 'responder:incidents:read'
  | 'responder:incidents:acknowledge'
  | 'responder:incidents:update_status'
  | 'responder:availability:update'
  | 'clinical:triage:write'
  | 'ambulance:dispatch:accept'
  | 'command:incidents:read_all'
  | 'command:incidents:allocate'
  | 'command:incidents:prioritize'
  | 'governance:devices:manage'
  | 'governance:permissions:monitor'
  | 'governance:retention:manage'
  | 'governance:audit:read'
  | 'analytics:aggregated:read'
  | 'ministry:jurisdictions:manage';

const ROLE_CAPABILITIES: Record<UserRole, readonly Capability[]> = {
  CITIZEN: [
    'citizen:sos:create',
    'citizen:profile:manage',
    'citizen:contacts:manage',
    'citizen:permissions:manage',
    'citizen:account:export',
    'citizen:account:delete',
  ],
  HEALTH_WORKER: [
    'citizen:sos:create',
    'citizen:profile:manage',
    'citizen:contacts:manage',
    'citizen:permissions:manage',
    'citizen:account:export',
    'citizen:account:delete',
    'responder:incidents:read',
    'responder:incidents:acknowledge',
    'responder:incidents:update_status',
    'responder:availability:update',
    'ambulance:dispatch:accept',
    'clinical:triage:write',
  ],
  DOCTOR: [
    'citizen:sos:create',
    'citizen:profile:manage',
    'citizen:contacts:manage',
    'citizen:permissions:manage',
    'citizen:account:export',
    'citizen:account:delete',
    'responder:incidents:read',
    'responder:incidents:acknowledge',
    'responder:incidents:update_status',
    'responder:availability:update',
    'ambulance:dispatch:accept',
    'clinical:triage:write',
  ],
  AMBULANCE_OPERATOR: [
    'citizen:sos:create',
    'citizen:profile:manage',
    'citizen:contacts:manage',
    'citizen:permissions:manage',
    'citizen:account:export',
    'citizen:account:delete',
    'responder:incidents:read',
    'responder:incidents:acknowledge',
    'responder:incidents:update_status',
    'responder:availability:update',
    'ambulance:dispatch:accept',
  ],
  HEALTH_CENTRE: [
    'citizen:sos:create',
    'citizen:profile:manage',
    'citizen:contacts:manage',
    'citizen:permissions:manage',
    'citizen:account:export',
    'citizen:account:delete',
    'responder:incidents:read',
    'responder:incidents:acknowledge',
    'responder:incidents:update_status',
    'responder:availability:update',
    'ambulance:dispatch:accept',
    'command:incidents:read_all',
    'command:incidents:allocate',
    'command:incidents:prioritize',
    'clinical:triage:write',
    'analytics:aggregated:read',
  ],
  DISTRICT_HOSPITAL: [
    'citizen:sos:create',
    'citizen:profile:manage',
    'citizen:contacts:manage',
    'citizen:permissions:manage',
    'citizen:account:export',
    'citizen:account:delete',
    'responder:incidents:read',
    'responder:incidents:acknowledge',
    'responder:incidents:update_status',
    'responder:availability:update',
    'ambulance:dispatch:accept',
    'command:incidents:read_all',
    'command:incidents:allocate',
    'command:incidents:prioritize',
    'clinical:triage:write',
    'analytics:aggregated:read',
  ],
  STATE_MINISTRY: [
    'citizen:sos:create',
    'citizen:profile:manage',
    'citizen:contacts:manage',
    'citizen:permissions:manage',
    'citizen:account:export',
    'citizen:account:delete',
    'responder:incidents:read',
    'responder:incidents:acknowledge',
    'responder:incidents:update_status',
    'responder:availability:update',
    'ambulance:dispatch:accept',
    'command:incidents:read_all',
    'command:incidents:allocate',
    'command:incidents:prioritize',
    'clinical:triage:write',
    'governance:audit:read',
    'analytics:aggregated:read',
  ],
  CENTRAL_MINISTRY: [
    'citizen:sos:create',
    'citizen:profile:manage',
    'citizen:contacts:manage',
    'citizen:permissions:manage',
    'citizen:account:export',
    'citizen:account:delete',
    'responder:incidents:read',
    'responder:incidents:acknowledge',
    'responder:incidents:update_status',
    'responder:availability:update',
    'ambulance:dispatch:accept',
    'command:incidents:read_all',
    'command:incidents:allocate',
    'command:incidents:prioritize',
    'clinical:triage:write',
    'governance:devices:manage',
    'governance:permissions:monitor',
    'governance:retention:manage',
    'governance:audit:read',
    'analytics:aggregated:read',
    'ministry:jurisdictions:manage',
  ],
  RESPONDER: [
    'citizen:sos:create',
    'citizen:profile:manage',
    'citizen:contacts:manage',
    'citizen:permissions:manage',
    'citizen:account:export',
    'citizen:account:delete',
    'responder:incidents:read',
    'responder:incidents:acknowledge',
    'responder:incidents:update_status',
    'responder:availability:update',
  ],
  COMMANDER: [
    'citizen:sos:create',
    'citizen:profile:manage',
    'citizen:contacts:manage',
    'citizen:permissions:manage',
    'citizen:account:export',
    'citizen:account:delete',
    'responder:incidents:read',
    'responder:incidents:acknowledge',
    'responder:incidents:update_status',
    'command:incidents:read_all',
    'command:incidents:allocate',
    'command:incidents:prioritize',
    'analytics:aggregated:read',
  ],
  GOVERNANCE_ADMIN: [
    'citizen:sos:create',
    'citizen:account:export',
    'citizen:account:delete',
    'governance:devices:manage',
    'governance:permissions:monitor',
    'governance:retention:manage',
    'governance:audit:read',
  ],
  HEALTH_ANALYST: [
    'citizen:sos:create',
    'citizen:account:export',
    'citizen:account:delete',
    'analytics:aggregated:read',
  ],
};

export function hasCapability(role: UserRole, capability: Capability): boolean {
  return ROLE_CAPABILITIES[role].includes(capability);
}

export function getCapabilitiesForRole(role: UserRole): readonly Capability[] {
  return ROLE_CAPABILITIES[role];
}

export function getJurisdictionLevel(role: UserRole): JurisdictionLevel {
  switch (role) {
    case 'CENTRAL_MINISTRY':
      return 'NATIONAL';
    case 'STATE_MINISTRY':
      return 'STATE';
    case 'CITIZEN':
      return 'SELF';
    default:
      return 'DISTRICT';
  }
}

export interface UserJurisdictionScope {
  role: UserRole;
  userId: string;
  stateCode?: string | null;
  districtCode?: string | null;
}

/**
 * Enforces strict geographic visibility boundaries:
 * - CENTRAL_MINISTRY: can inspect all states, UTs, and districts.
 * - STATE_MINISTRY: can inspect only records within its stateCode.
 * - DISTRICT_HOSPITAL / HEALTH_CENTRE / DOCTOR / HEALTH_WORKER / AMBULANCE_OPERATOR:
 *   can inspect only records within its exact stateCode + districtCode.
 * - CITIZEN: only own records (citizenId === userId).
 */
export function canAccessRecordJurisdiction(
  actor: UserJurisdictionScope,
  record: { citizenId?: string; stateCode?: string | null; districtCode?: string | null }
): boolean {
  const level = getJurisdictionLevel(actor.role);
  if (level === 'NATIONAL') return true;
  if (level === 'SELF') {
    return Boolean(record.citizenId && record.citizenId === actor.userId);
  }
  if (level === 'STATE') {
    return Boolean(actor.stateCode && record.stateCode && actor.stateCode === record.stateCode);
  }
  // DISTRICT scope
  return Boolean(
    actor.stateCode &&
      actor.districtCode &&
      record.stateCode === actor.stateCode &&
      record.districtCode === actor.districtCode
  );
}
