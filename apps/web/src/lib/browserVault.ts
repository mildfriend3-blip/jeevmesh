import type {
  DeliveryReceipt,
  DeliveryState,
  Erss112Status,
  IncidentRecord,
  OfflineEmergencyProfile,
} from '@jeevmesh/shared';

const DB_NAME = 'jeevmesh_offline_vault';
const DB_VERSION = 1;
const STORE_RECORDS = 'encrypted_records';
const KEY_STORAGE = 'jm_vault_device_key_v1';

interface EncryptedBlob {
  iv: number[];
  ciphertext: number[];
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_RECORDS)) {
        db.createObjectStore(STORE_RECORDS);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function getOrCreateDeviceAesKey(): Promise<CryptoKey> {
  const existing = typeof localStorage !== 'undefined' ? localStorage.getItem(KEY_STORAGE) : null;
  if (existing) {
    const raw = Uint8Array.from(atob(existing), (c) => c.charCodeAt(0));
    return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  }
  const raw = crypto.getRandomValues(new Uint8Array(32));
  if (typeof localStorage !== 'undefined') {
    localStorage.setItem(KEY_STORAGE, btoa(String.fromCharCode(...raw)));
  }
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}

async function putEncrypted<T>(key: string, value: T): Promise<void> {
  const db = await openDb();
  const aesKey = await getOrCreateDeviceAesKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const encoded = new TextEncoder().encode(JSON.stringify(value));
  const encrypted = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, encoded);
  const blob: EncryptedBlob = {
    iv: Array.from(iv),
    ciphertext: Array.from(new Uint8Array(encrypted)),
  };
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_RECORDS, 'readwrite');
    tx.objectStore(STORE_RECORDS).put(blob, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getEncrypted<T>(key: string): Promise<T | null> {
  const db = await openDb();
  const blob = await new Promise<EncryptedBlob | undefined>((resolve, reject) => {
    const tx = db.transaction(STORE_RECORDS, 'readonly');
    const req = tx.objectStore(STORE_RECORDS).get(key);
    req.onsuccess = () => resolve(req.result as EncryptedBlob | undefined);
    req.onerror = () => reject(req.error);
  });
  if (!blob) return null;
  const aesKey = await getOrCreateDeviceAesKey();
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: new Uint8Array(blob.iv) },
    aesKey,
    new Uint8Array(blob.ciphertext)
  );
  return JSON.parse(new TextDecoder().decode(decrypted)) as T;
}

const LOCAL_INCIDENTS_KEY = 'citizen_incidents_v1';
const LOCAL_PROFILE_KEY = 'citizen_profile_v1';

export async function loadLocalIncidents(): Promise<IncidentRecord[]> {
  try {
    return (await getEncrypted<IncidentRecord[]>(LOCAL_INCIDENTS_KEY)) ?? [];
  } catch {
    return [];
  }
}

export async function saveLocalIncidents(records: IncidentRecord[]): Promise<void> {
  await putEncrypted(LOCAL_INCIDENTS_KEY, records);
}

export async function createLocalOfflineIncident(
  partial: Pick<
    IncidentRecord,
    | 'tenantId'
    | 'citizenId'
    | 'stateCode'
    | 'districtCode'
    | 'title'
    | 'summary'
    | 'severity'
    | 'source'
    | 'location'
    | 'sensorSnapshotSummary'
  > & { connect112?: boolean }
): Promise<IncidentRecord> {
  const now = new Date();
  const clientEventId = crypto.randomUUID();
  const existing = await loadLocalIncidents();
  const nextClock = existing.reduce((m, r) => Math.max(m, r.lamportClock), 0) + 1;

  const created: IncidentRecord = {
    clientEventId,
    tenantId: partial.tenantId,
    citizenId: partial.citizenId,
    stateCode: partial.stateCode ?? 'JH',
    districtCode: partial.districtCode ?? 'JH-RANCHI',
    title: partial.title,
    summary: partial.summary,
    severity: partial.severity,
    source: partial.source,
    provenance: 'LOCAL_DEVICE',
    lifecycleState: 'OPEN',
    deliveryState: 'QUEUED',
    erss112Status: partial.connect112 !== false ? 'QUEUED_FOR_112' : 'NONE',
    location: partial.location,
    sensorSnapshotSummary: partial.sensorSnapshotSummary,
    advisoryNotice:
      partial.source === 'EDGE_AI_ASSISTED'
        ? 'Consumer sensor cues are advisory only and never medical diagnoses.'
        : undefined,
    lamportClock: nextClock,
    createdAt: now.toISOString(),
    updatedAt: now.toISOString(),
    expiresAt: new Date(now.getTime() + 3600_000).toISOString(),
  };

  await saveLocalIncidents([created, ...existing]);
  return created;
}

export async function updateLocalIncidentDelivery(
  clientEventId: string,
  deliveryState: DeliveryState,
  serverIncidentId?: string,
  receipt?: DeliveryReceipt,
  erss112Status?: Erss112Status,
  erss112ReferenceId?: string
): Promise<IncidentRecord[]> {
  const list = await loadLocalIncidents();
  const updated = list.map((item) => {
    if (item.clientEventId !== clientEventId) return item;
    if (deliveryState === 'DELIVERED_CONFIRMED' && !receipt) {
      return { ...item, deliveryState: 'DELIVERY_UNKNOWN' as DeliveryState, updatedAt: new Date().toISOString() };
    }
    return {
      ...item,
      deliveryState,
      serverIncidentId: serverIncidentId ?? item.serverIncidentId,
      deliveryReceipt: receipt ?? item.deliveryReceipt,
      erss112Status: erss112Status ?? item.erss112Status,
      erss112ReferenceId: erss112ReferenceId ?? item.erss112ReferenceId,
      updatedAt: new Date().toISOString(),
    };
  });
  await saveLocalIncidents(updated);
  return updated;
}

export async function loadLocalProfile(): Promise<OfflineEmergencyProfile | null> {
  try {
    return await getEncrypted<OfflineEmergencyProfile>(LOCAL_PROFILE_KEY);
  } catch {
    return null;
  }
}

export async function saveLocalProfile(profile: OfflineEmergencyProfile): Promise<void> {
  await putEncrypted(LOCAL_PROFILE_KEY, profile);
}

export async function wipeLocalVault(): Promise<void> {
  if (typeof indexedDB !== 'undefined') {
    await new Promise<void>((resolve) => {
      const req = indexedDB.deleteDatabase(DB_NAME);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    });
  }
  if (typeof localStorage !== 'undefined') {
    localStorage.removeItem(KEY_STORAGE);
  }
}
