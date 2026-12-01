import { NativeVault } from '../native/JeevMeshBridge';
import type { MobileEmergencyContact, MobileEmergencyProfile, MobileIncident } from '../types';

const INCIDENTS_KEY = 'jm_incidents_v1';
const PROFILE_KEY = 'jm_profile_v1';
const CONTACTS_KEY = 'jm_contacts_v1';

// In-memory mirror used when running JS outside full Android native binary
const fallbackMem = new Map<string, string>();

async function saveEncrypted(key: string, value: unknown): Promise<void> {
  const json = JSON.stringify(value);
  fallbackMem.set(key, json);
  await NativeVault.encryptAndSave(key, json);
}

async function readEncrypted<T>(key: string): Promise<T | null> {
  const nativeRaw = await NativeVault.readAndDecrypt(key);
  const raw = nativeRaw ?? fallbackMem.get(key) ?? null;
  if (!raw) return null;
  return JSON.parse(raw) as T;
}

export async function getOfflineIncidents(): Promise<MobileIncident[]> {
  return (await readEncrypted<MobileIncident[]>(INCIDENTS_KEY)) ?? [];
}

export async function createOfflineIncident(
  input: Omit<MobileIncident, 'clientEventId' | 'deliveryState' | 'createdAt'>
): Promise<MobileIncident> {
  const existing = await getOfflineIncidents();
  const id = `jm-${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  const record: MobileIncident = {
    ...input,
    clientEventId: id,
    deliveryState: 'QUEUED',
    createdAt: new Date().toISOString(),
  };
  await saveEncrypted(INCIDENTS_KEY, [record, ...existing]);
  return record;
}

export async function markIncidentDeliveryState(
  clientEventId: string,
  deliveryState: MobileIncident['deliveryState'],
  ackId?: string
): Promise<MobileIncident[]> {
  const existing = await getOfflineIncidents();
  const next = existing.map((item) => {
    if (item.clientEventId !== clientEventId) return item;
    if (deliveryState === 'DELIVERED_CONFIRMED' && !ackId) {
      return { ...item, deliveryState: 'DELIVERY_UNKNOWN' as const };
    }
    return { ...item, deliveryState, ackId: ackId ?? item.ackId };
  });
  await saveEncrypted(INCIDENTS_KEY, next);
  return next;
}

export async function getOfflineProfile(): Promise<MobileEmergencyProfile | null> {
  return readEncrypted<MobileEmergencyProfile>(PROFILE_KEY);
}

export async function saveOfflineProfile(profile: MobileEmergencyProfile): Promise<void> {
  await saveEncrypted(PROFILE_KEY, profile);
}

export async function getEmergencyContacts(): Promise<MobileEmergencyContact[]> {
  return (await readEncrypted<MobileEmergencyContact[]>(CONTACTS_KEY)) ?? [];
}

export async function saveEmergencyContacts(contacts: MobileEmergencyContact[]): Promise<void> {
  await saveEncrypted(CONTACTS_KEY, contacts);
}
