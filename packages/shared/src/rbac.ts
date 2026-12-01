import type { UserRole } from './types.js';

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
  | 'command:incidents:read_all'
  | 'command:incidents:allocate'
  | 'command:incidents:prioritize'
  | 'governance:devices:manage'
  | 'governance:permissions:monitor'
  | 'governance:retention:manage'
  | 'governance:audit:read'
  | 'analytics:aggregated:read';

const ROLE_CAPABILITIES: Record<UserRole, readonly Capability[]> = {
  CITIZEN: [
    'citizen:sos:create',
    'citizen:profile:manage',
    'citizen:contacts:manage',
    'citizen:permissions:manage',
    'citizen:account:export',
    'citizen:account:delete',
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
    'citizen:account:export',
    'citizen:account:delete',
    'governance:devices:manage',
    'governance:permissions:monitor',
    'governance:retention:manage',
    'governance:audit:read',
  ],
  HEALTH_ANALYST: [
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
