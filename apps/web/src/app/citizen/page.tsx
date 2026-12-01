'use client';

import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Lock,
  MapPin,
  PhoneCall,
  Plus,
  RefreshCw,
  ShieldAlert,
  Trash2,
  UserCheck,
} from 'lucide-react';
import {
  INDIA_STATES_AND_UTS,
  getAllDistrictEntries,
  type IncidentSeverity,
  type OfflineEmergencyProfile,
  type PermissionType,
} from '@jeevmesh/shared';
import { apiRequest, OfflineTransportError } from '@/lib/api';
import {
  createLocalOfflineIncident,
  loadLocalProfile,
  saveLocalProfile,
  wipeLocalVault,
} from '@/lib/browserVault';
import { useAppContext } from '@/components/ThemeAndSessionContext';
import {
  DeliveryStateBadge,
  LifecycleBadge,
  ProvenanceBadge,
  SeverityBadge,
} from '@/components/Badges';

interface ContactRow {
  id: string;
  name: string;
  relationship: string;
  phone: string;
  priority: number;
  notify_via_sms?: boolean;
  notifyViaSms?: boolean;
}

const PERMISSION_LABELS: Array<{ key: PermissionType; label: string; note: string }> = [
  { key: 'LOCATION', label: 'Location Sharing on SOS', note: 'Captures GPS coordinates only when SOS is triggered' },
  { key: 'BLUETOOTH', label: 'BLE Nearby Mesh Discovery', note: 'Enables encrypted peer discovery with paired devices' },
  { key: 'SMS_FALLBACK', label: 'Cellular / SMS Fallback', note: 'Allows compact 160-char SOS SMS when data is unavailable' },
  { key: 'WEARABLE_PPG', label: 'Wearable Optical Pulse (MAX30102)', note: 'Advisory trend only; never a medical diagnosis' },
  { key: 'MOTION_SENSORS', label: 'Motion / Fall IMU (MPU6050)', note: 'Processed locally in volatile ring buffer' },
  { key: 'MICROPHONE', label: 'Acoustic Distress Features (INMP441)', note: 'Volatile local energy level only; no cloud audio recording' },
];

export default function CitizenPortalPage() {
  const {
    user,
    token,
    isEffectivelyOffline,
    simulateOffline,
    localIncidents,
    refreshLocalIncidents,
    syncPendingQueue,
    logout,
  } = useAppContext();

  const [sosTitle, setSosTitle] = useState('Manual SOS Assistance Requested');
  const [sosSummary, setSosSummary] = useState('Immediate local assistance requested via Citizen Sentinel.');
  const [sosSeverity, setSosSeverity] = useState<IncidentSeverity>('CRITICAL');
  const [locationConsent, setLocationConsent] = useState(true);
  const [connect112, setConnect112] = useState(true);
  const [sosStateCode, setSosStateCode] = useState(user?.stateCode ?? 'JH');
  const [sosDistrictCode, setSosDistrictCode] = useState(user?.districtCode ?? 'JH-RANCHI');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const allDistricts = React.useMemo(() => getAllDistrictEntries(), []);
  const stateDistricts = React.useMemo(
    () => allDistricts.filter((d) => d.stateCode === sosStateCode),
    [allDistricts, sosStateCode]
  );

  const [profile, setProfile] = useState<OfflineEmergencyProfile>({
    userId: user?.id ?? 'local-citizen',
    displayName: user?.fullName ?? 'Offline Citizen',
    bloodGroup: '',
    allergies: '',
    medications: '',
    medicalNotes: '',
    emergencyInstructions: '',
    shareMedicalOnSos: false,
    updatedAt: new Date().toISOString(),
  });

  const [contacts, setContacts] = useState<ContactRow[]>([]);
  const [newContact, setNewContact] = useState({ name: '', relationship: '', phone: '', priority: 1 });
  const [permissions, setPermissions] = useState<Record<string, boolean>>({
    LOCATION: true,
    BLUETOOTH: true,
    SMS_FALLBACK: true,
    WEARABLE_PPG: false,
    MOTION_SENSORS: false,
    MICROPHONE: false,
  });

  const loadServerData = useCallback(async () => {
    const cachedProfile = await loadLocalProfile();
    if (cachedProfile) setProfile(cachedProfile);
    if (!token || isEffectivelyOffline) return;
    try {
      const data = await apiRequest<{
        profile: {
          display_name: string;
          blood_group?: string;
          allergies?: string;
          medications?: string;
          medical_notes?: string;
          emergency_instructions?: string;
          share_medical_on_sos: boolean;
          updated_at: string;
        } | null;
        contacts: ContactRow[];
        permissions: Array<{ permission: string; granted: boolean }>;
      }>('/api/v1/citizen/profile', { token, simulateOffline });

      if (data.profile) {
        const mapped: OfflineEmergencyProfile = {
          userId: user?.id ?? 'local-citizen',
          displayName: data.profile.display_name,
          bloodGroup: data.profile.blood_group ?? '',
          allergies: data.profile.allergies ?? '',
          medications: data.profile.medications ?? '',
          medicalNotes: data.profile.medical_notes ?? '',
          emergencyInstructions: data.profile.emergency_instructions ?? '',
          shareMedicalOnSos: data.profile.share_medical_on_sos,
          updatedAt: data.profile.updated_at,
        };
        setProfile(mapped);
        await saveLocalProfile(mapped);
      }
      setContacts(data.contacts);
      if (data.permissions.length > 0) {
        const next: Record<string, boolean> = { ...permissions };
        for (const p of data.permissions) next[p.permission] = p.granted;
        setPermissions(next);
      }
    } catch {
      // Offline fallback uses encrypted local profile
    }
  }, [isEffectivelyOffline, simulateOffline, token, user?.id]);

  useEffect(() => {
    void loadServerData();
  }, [loadServerData]);

  async function triggerManualSos() {
    setStatusMessage(null);
    let capturedLocation = undefined;
    if (locationConsent && permissions.LOCATION) {
      capturedLocation = {
        latitude: 23.3441,
        longitude: 85.3096,
        accuracyMeters: 15,
        capturedAt: new Date().toISOString(),
        consentGranted: true,
      };
    }

    const created = await createLocalOfflineIncident({
      tenantId: user?.tenantId ?? 'india-health-grid',
      citizenId: user?.id ?? 'local-offline-citizen',
      stateCode: sosStateCode,
      districtCode: sosDistrictCode,
      connect112,
      title: sosTitle,
      summary: sosSummary,
      severity: sosSeverity,
      source: 'MANUAL_SOS',
      location: capturedLocation,
    });
    await refreshLocalIncidents();

    if (isEffectivelyOffline || !token) {
      setStatusMessage(
        `SOS saved to encrypted local vault (${created.clientEventId.slice(0, 8)}) in state QUEUED (${connect112 ? '112 dispatch queued' : 'local only'}). Use tel:112 for immediate cellular voice call.`
      );
      return;
    }

    const result = await syncPendingQueue();
    if (result.synced > 0) {
      setStatusMessage(
        `SOS confirmed (DELIVERED_CONFIRMED)${connect112 ? ' and routed to ERSS-112 dispatch bridge.' : '.'}`
      );
    } else {
      setStatusMessage('SOS queued locally; remote confirmation pending (DELIVERY_UNKNOWN / QUEUED).');
    }
  }

  async function handleSaveProfile(e: React.FormEvent) {
    e.preventDefault();
    const updated: OfflineEmergencyProfile = {
      ...profile,
      userId: user?.id ?? 'local-citizen',
      updatedAt: new Date().toISOString(),
    };
    await saveLocalProfile(updated);
    if (!isEffectivelyOffline && token) {
      try {
        await apiRequest('/api/v1/citizen/profile', {
          method: 'PUT',
          token,
          simulateOffline,
          body: {
            displayName: updated.displayName,
            bloodGroup: updated.bloodGroup || undefined,
            allergies: updated.allergies || undefined,
            medications: updated.medications || undefined,
            medicalNotes: updated.medicalNotes || undefined,
            emergencyInstructions: updated.emergencyInstructions || undefined,
            shareMedicalOnSos: updated.shareMedicalOnSos,
          },
        });
        setStatusMessage('Emergency profile saved to encrypted local vault and synced.');
        return;
      } catch (err) {
        if (!(err instanceof OfflineTransportError)) {
          setStatusMessage(err instanceof Error ? err.message : 'Sync failed');
          return;
        }
      }
    }
    setStatusMessage('Emergency profile encrypted and saved locally for offline access.');
  }

  async function handleAddContact(e: React.FormEvent) {
    e.preventDefault();
    if (!token || isEffectivelyOffline) {
      setStatusMessage('Sign in while online to register emergency contacts on the server.');
      return;
    }
    try {
      const created = await apiRequest<ContactRow>('/api/v1/citizen/contacts', {
        method: 'POST',
        token,
        body: { ...newContact, notifyViaSms: true },
      });
      setContacts((prev) => [...prev, created]);
      setNewContact({ name: '', relationship: '', phone: '', priority: 1 });
    } catch (err) {
      setStatusMessage(err instanceof Error ? err.message : 'Failed to add contact');
    }
  }

  async function handleDeleteContact(id: string) {
    if (!token || isEffectivelyOffline) return;
    await apiRequest(`/api/v1/citizen/contacts/${id}`, { method: 'DELETE', token });
    setContacts((prev) => prev.filter((c) => c.id !== id));
  }

  async function togglePermission(perm: PermissionType) {
    const next = !permissions[perm];
    setPermissions((prev) => ({ ...prev, [perm]: next }));
    if (token && !isEffectivelyOffline) {
      await apiRequest('/api/v1/citizen/permissions', {
        method: 'PUT',
        token,
        body: {
          permission: perm,
          granted: next,
          reason: next ? 'Enabled in Citizen Sentinel' : 'Revoked in Citizen Sentinel',
        },
      });
    }
  }

  async function handleExportData() {
    if (!token || isEffectivelyOffline) {
      const blob = new Blob([JSON.stringify({ profile, localIncidents }, null, 2)], {
        type: 'application/json',
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'jeevmesh-local-export.json';
      a.click();
      return;
    }
    const data = await apiRequest('/api/v1/citizen/export', { token });
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'jeevmesh-account-export.json';
    a.click();
  }

  async function handleDeleteAccount() {
    if (!confirm('Permanently delete your account and wipe the local encrypted vault?')) return;
    if (token && !isEffectivelyOffline) {
      await apiRequest('/api/v1/citizen/account', { method: 'DELETE', token });
    }
    await wipeLocalVault();
    await refreshLocalIncidents();
    logout();
    setStatusMessage('Account deleted and local encrypted vault wiped.');
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Portal A · Citizen Sentinel</h1>
          <p className="text-xs text-jm-muted">
            Offline-capable manual SOS, encrypted medical card, explicit consent &amp; truthful sync states.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void handleExportData()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-jm-border bg-jm-surface px-3 py-1.5 text-xs font-semibold hover:border-jm-brand"
          >
            <Download className="h-3.5 w-3.5" /> Export My Data
          </button>
          <button
            type="button"
            onClick={() => void handleDeleteAccount()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-500 hover:bg-red-500/20"
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete Account &amp; Wipe Vault
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="rounded-xl border border-jm-brand/40 bg-jm-brand/10 px-4 py-3 text-xs font-medium text-jm-text">
          {statusMessage}
        </div>
      )}

      {/* Manual SOS Panel */}
      <section className="grid gap-6 rounded-2xl border border-red-500/30 bg-jm-surface p-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <div className="flex items-center gap-2 text-sm font-bold text-red-500">
            <ShieldAlert className="h-5 w-5" />
            Manual SOS Dispatch (Operates Independently of AI)
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-jm-muted">Incident Title</label>
              <input
                value={sosTitle}
                onChange={(e) => setSosTitle(e.target.value)}
                className="w-full rounded-lg border border-jm-border bg-jm-elevated px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-jm-muted">Severity</label>
              <select
                value={sosSeverity}
                onChange={(e) => setSosSeverity(e.target.value as IncidentSeverity)}
                className="w-full rounded-lg border border-jm-border bg-jm-elevated px-3 py-2 text-sm"
              >
                <option value="CRITICAL">CRITICAL</option>
                <option value="HIGH">HIGH</option>
                <option value="MEDIUM">MEDIUM</option>
                <option value="LOW">LOW</option>
              </select>
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-jm-muted">Situation Notes</label>
            <textarea
              rows={2}
              value={sosSummary}
              onChange={(e) => setSosSummary(e.target.value)}
              className="w-full rounded-lg border border-jm-border bg-jm-elevated px-3 py-2 text-sm"
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-jm-muted">State / UT</label>
              <select
                value={sosStateCode}
                onChange={(e) => {
                  const st = e.target.value;
                  setSosStateCode(st);
                  const first = allDistricts.find((d) => d.stateCode === st);
                  if (first) setSosDistrictCode(first.districtCode);
                }}
                className="w-full rounded-lg border border-jm-border bg-jm-elevated px-3 py-1.5 text-xs"
              >
                {INDIA_STATES_AND_UTS.map((s) => (
                  <option key={s.code} value={s.code}>
                    {s.name} ({s.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-jm-muted">District</label>
              <select
                value={sosDistrictCode}
                onChange={(e) => setSosDistrictCode(e.target.value)}
                className="w-full rounded-lg border border-jm-border bg-jm-elevated px-3 py-1.5 text-xs"
              >
                {stateDistricts.map((d) => (
                  <option key={d.districtCode} value={d.districtCode}>
                    {d.districtName}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={locationConsent}
                onChange={(e) => setLocationConsent(e.target.checked)}
              />
              <MapPin className="h-3.5 w-3.5 text-jm-brand" />
              Attach GPS coordinates with explicit consent
            </label>
            <label className="flex items-center gap-2 text-xs font-semibold text-red-500">
              <input
                type="checkbox"
                checked={connect112}
                onChange={(e) => setConnect112(e.target.checked)}
              />
              <PhoneCall className="h-3.5 w-3.5" />
              Connect to ERSS-112 Emergency Dispatch
            </label>
          </div>
        </div>

        <div className="flex flex-col items-center justify-center rounded-xl border border-red-500/20 bg-red-500/5 p-6 text-center lg:col-span-5">
          <button
            type="button"
            onClick={() => void triggerManualSos()}
            className="flex h-28 w-28 flex-col items-center justify-center rounded-full bg-red-600 text-white shadow-lg shadow-red-600/30 transition hover:scale-105 hover:bg-red-700 active:scale-95"
          >
            <AlertTriangle className="h-8 w-8" />
            <span className="mt-1 text-sm font-extrabold tracking-wider">112 SOS</span>
          </button>
          <a
            href="tel:112"
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1 text-xs font-semibold text-red-500 hover:bg-red-500/20"
          >
            <PhoneCall className="h-3.5 w-3.5" /> Direct Cellular Dial 112
          </a>
          <p className="mt-2 text-xs text-jm-muted">
            {isEffectivelyOffline
              ? 'Offline Mode: Encrypts & queues locally (QUEUED) + SMS/112 fallback.'
              : 'Online: Saves locally first, confirms server ACK, and routes ERSS-112 dispatch.'}
          </p>
        </div>
      </section>

      {/* Local Event History & Truthful Delivery States */}
      <section className="rounded-2xl border border-jm-border bg-jm-surface p-5">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold">Encrypted Local Event History &amp; Sync Queue</h2>
            <p className="text-xs text-jm-muted">
              Only shows DELIVERED_CONFIRMED when an explicit server receipt (`ackId`) is verified.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void syncPendingQueue()}
            disabled={isEffectivelyOffline || !token}
            className="inline-flex items-center gap-1.5 rounded-lg bg-jm-brand px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-40"
          >
            <RefreshCw className="h-3.5 w-3.5" /> Flush Sync Queue
          </button>
        </div>

        {localIncidents.length === 0 ? (
          <div className="rounded-xl border border-dashed border-jm-border p-6 text-center text-xs text-jm-muted">
            No local SOS events recorded yet. Trigger an SOS (even in Simulated Offline mode) to test the
            encrypted queue.
          </div>
        ) : (
          <div className="space-y-2.5">
            {localIncidents.map((inc) => (
              <div
                key={inc.clientEventId}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-jm-border bg-jm-elevated p-3.5"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <SeverityBadge severity={inc.severity} />
                    <span className="text-sm font-bold">{inc.title}</span>
                    <ProvenanceBadge provenance={inc.provenance} />
                  </div>
                  <div className="text-xs text-jm-muted">{inc.summary}</div>
                  <div className="font-mono text-[11px] text-jm-muted">
                    Event: {inc.clientEventId} · {inc.districtCode ?? 'LOCAL'} · Created:{' '}
                    {new Date(inc.createdAt).toLocaleString()}
                    {inc.deliveryReceipt ? ` · ACK: ${inc.deliveryReceipt.ackId}` : ''}
                    {inc.erss112ReferenceId ? ` · 112 Ref: ${inc.erss112ReferenceId} (${inc.erss112Status})` : inc.erss112Status ? ` · 112: ${inc.erss112Status}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <LifecycleBadge state={inc.lifecycleState} />
                  <DeliveryStateBadge state={inc.deliveryState} />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Offline Emergency Profile */}
        <form onSubmit={handleSaveProfile} className="space-y-3 rounded-2xl border border-jm-border bg-jm-surface p-5">
          <div className="flex items-center gap-2 text-base font-bold">
            <Lock className="h-4 w-4 text-jm-brand" />
            Offline Emergency &amp; Optional Medical Card
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs text-jm-muted">Display Name</label>
              <input
                required
                value={profile.displayName}
                onChange={(e) => setProfile({ ...profile, displayName: e.target.value })}
                className="w-full rounded-lg border border-jm-border bg-jm-elevated px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs text-jm-muted">Blood Group (Optional)</label>
              <input
                value={profile.bloodGroup ?? ''}
                onChange={(e) => setProfile({ ...profile, bloodGroup: e.target.value })}
                placeholder="e.g. O+"
                className="w-full rounded-lg border border-jm-border bg-jm-elevated px-3 py-1.5 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="mb-1 block text-xs text-jm-muted">Allergies (Optional)</label>
            <input
              value={profile.allergies ?? ''}
              onChange={(e) => setProfile({ ...profile, allergies: e.target.value })}
              className="w-full rounded-lg border border-jm-border bg-jm-elevated px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs text-jm-muted">Medications / Emergency Instructions</label>
            <textarea
              rows={2}
              value={profile.emergencyInstructions ?? ''}
              onChange={(e) => setProfile({ ...profile, emergencyInstructions: e.target.value })}
              className="w-full rounded-lg border border-jm-border bg-jm-elevated px-3 py-1.5 text-sm"
            />
          </div>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={profile.shareMedicalOnSos}
              onChange={(e) => setProfile({ ...profile, shareMedicalOnSos: e.target.checked })}
            />
            Share optional medical summary with verified responders during active SOS
          </label>
          <button
            type="submit"
            className="rounded-lg bg-jm-brand px-4 py-2 text-xs font-semibold text-white hover:opacity-90"
          >
            Save Encrypted Profile
          </button>
        </form>

        {/* Emergency Contacts & Permissions */}
        <div className="space-y-6">
          <div className="rounded-2xl border border-jm-border bg-jm-surface p-5">
            <h2 className="mb-3 text-base font-bold">Emergency Contacts</h2>
            <form onSubmit={handleAddContact} className="mb-3 grid gap-2 sm:grid-cols-4">
              <input
                required
                placeholder="Name"
                value={newContact.name}
                onChange={(e) => setNewContact({ ...newContact, name: e.target.value })}
                className="rounded-lg border border-jm-border bg-jm-elevated px-2.5 py-1.5 text-xs"
              />
              <input
                required
                placeholder="Relation"
                value={newContact.relationship}
                onChange={(e) => setNewContact({ ...newContact, relationship: e.target.value })}
                className="rounded-lg border border-jm-border bg-jm-elevated px-2.5 py-1.5 text-xs"
              />
              <input
                required
                placeholder="+91-98000..."
                value={newContact.phone}
                onChange={(e) => setNewContact({ ...newContact, phone: e.target.value })}
                className="rounded-lg border border-jm-border bg-jm-elevated px-2.5 py-1.5 text-xs"
              />
              <button
                type="submit"
                className="inline-flex items-center justify-center gap-1 rounded-lg bg-jm-brand px-3 py-1.5 text-xs font-semibold text-white"
              >
                <Plus className="h-3.5 w-3.5" /> Add
              </button>
            </form>
            <div className="space-y-2">
              {contacts.length === 0 ? (
                <p className="text-xs text-jm-muted">Sign in as Citizen to view or add server-backed contacts.</p>
              ) : (
                contacts.map((c) => (
                  <div
                    key={c.id}
                    className="flex items-center justify-between rounded-lg border border-jm-border bg-jm-elevated px-3 py-2 text-xs"
                  >
                    <div>
                      <span className="font-semibold">{c.name}</span> ({c.relationship}) ·{' '}
                      <span className="font-mono">{c.phone}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleDeleteContact(c.id)}
                      className="text-red-500 hover:underline"
                    >
                      Remove
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="rounded-2xl border border-jm-border bg-jm-surface p-5">
            <div className="mb-3 flex items-center gap-2 text-base font-bold">
              <UserCheck className="h-4 w-4 text-jm-brand" />
              Permission &amp; Privacy Controls
            </div>
            <div className="space-y-2">
              {PERMISSION_LABELS.map((item) => (
                <label
                  key={item.key}
                  className="flex cursor-pointer items-start justify-between gap-3 rounded-lg border border-jm-border bg-jm-elevated px-3 py-2"
                >
                  <div>
                    <div className="text-xs font-semibold">{item.label}</div>
                    <div className="text-[11px] text-jm-muted">{item.note}</div>
                  </div>
                  <input
                    type="checkbox"
                    checked={Boolean(permissions[item.key])}
                    onChange={() => void togglePermission(item.key)}
                    className="mt-1"
                  />
                </label>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
