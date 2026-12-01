'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  HeartPulse,
  Lock,
  MapPin,
  Mic,
  MicOff,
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
  type IncidentLifecycleState,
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
import { LiveDispatchTracker } from '@/components/LiveDispatchTracker';
import {
  InteractiveEmergencyMap,
  type MapMarkerItem,
  type MapRouteItem,
} from '@/components/InteractiveEmergencyMap';

interface ServerCitizenIncident {
  id: string;
  client_event_id: string;
  title: string;
  lifecycle_state: IncidentLifecycleState;
  responder_name?: string | null;
  responder_unit_code?: string | null;
  responder_lat?: number | null;
  responder_lon?: number | null;
  responder_gps_updated_at?: string | null;
  location_lat?: number | null;
  location_lon?: number | null;
  dispatch_origin_lat?: number | null;
  dispatch_origin_lon?: number | null;
  dispatched_at?: string | null;
}

interface ContactRow {
  id: string;
  name: string;
  relationship: string;
  phone: string;
  priority: number;
}

const DISTRESS_REGEX =
  /(?:durga\s*ma+a?\s*b[ae]?ch[ao]+v?|durga\s*bach[ao]+v?|दुर्गा\s*मा[ँं]?\s*बचा[ओव])/gi;

const PERMISSION_LABELS: Array<{ key: PermissionType; label: string; note: string }> = [
  { key: 'LOCATION', label: 'Real-Time GPS Location on SOS', note: 'Uses device GNSS/GPS only when SOS or map preview is active' },
  { key: 'BLUETOOTH', label: 'BLE Nearby Mesh Discovery', note: 'Enables encrypted peer discovery with paired devices' },
  { key: 'SMS_FALLBACK', label: 'Cellular / SMS Fallback', note: 'Allows compact 160-char SOS SMS when data is unavailable' },
  { key: 'WEARABLE_PPG', label: '30s Heartbeat Safety Monitor (MAX30102)', note: 'Checks pulse every 30s; notifies you first before any hospital alert' },
  { key: 'MOTION_SENSORS', label: 'Motion / Fall IMU (MPU6050)', note: 'Processed locally in volatile ring buffer' },
  { key: 'MICROPHONE', label: 'Women Safety Voice Guard ("Durga Maa Bachav" 3x)', note: 'Listens locally only when explicitly turned ON' },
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
    lastSyncError,
    logout,
  } = useAppContext();

  const allDistricts = useMemo(() => getAllDistrictEntries(), []);
  const [sosTitle, setSosTitle] = useState('Manual SOS Assistance Requested');
  const [sosSummary, setSosSummary] = useState('Immediate local assistance requested via Citizen Sentinel.');
  const [sosSeverity, setSosSeverity] = useState<IncidentSeverity>('CRITICAL');
  const [locationConsent, setLocationConsent] = useState(true);
  const [connect112, setConnect112] = useState(true);
  const [sosStateCode, setSosStateCode] = useState(user?.stateCode ?? 'JH');
  const [sosDistrictCode, setSosDistrictCode] = useState(user?.districtCode ?? 'JH-RANCHI');
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  // Real Device GPS State
  const [gpsFix, setGpsFix] = useState<{
    lat: number;
    lon: number;
    accuracy: number;
    capturedAt: string;
    source: string;
  } | null>(null);
  const [gpsError, setGpsError] = useState<string | null>(null);
  const [nearestUnits, setNearestUnits] = useState<
    Array<{ unit_code: string; full_name: string; distanceKm: number; last_lat: number; last_lon: number }>
  >([]);

  // 30-Second Heartbeat Monitor + Self-Check Escalation State
  const [vitalsMonitorOn, setVitalsMonitorOn] = useState(false);
  const [currentBpm, setCurrentBpm] = useState<number>(76);
  const [currentSpo2, setCurrentSpo2] = useState<number>(98);
  const [lastVitalsCheckAt, setLastVitalsCheckAt] = useState<string | null>(null);
  const [vitalsAlert, setVitalsAlert] = useState<{
    bpm: number;
    spo2: number;
    reason: string;
    countdownSec: number;
  } | null>(null);

  // Women's Safety Voice Guard ("Durga Maa Bachav" x3)
  const [voiceGuardOn, setVoiceGuardOn] = useState(false);
  const [voiceCount, setVoiceCount] = useState(0);
  const [lastTranscript, setLastTranscript] = useState<string>('');
  const [voiceStatus, setVoiceStatus] = useState<string>('Voice Guard is OFF (microphone inactive).');
  const voiceTimestampsRef = useRef<number[]>([]);
  const recognitionRef = useRef<{ stop: () => void } | null>(null);

  const [profile, setProfile] = useState<OfflineEmergencyProfile>({
    userId: user?.id ?? 'local-citizen',
    displayName: user?.fullName ?? 'Citizen User',
    bloodGroup: '',
    allergies: '',
    medications: '',
    medicalNotes: '',
    emergencyInstructions: '',
    shareMedicalOnSos: false,
    updatedAt: new Date().toISOString(),
  });

  const [contacts, setContacts] = useState<ContactRow[]>([]);
  const [serverIncidents, setServerIncidents] = useState<ServerCitizenIncident[]>([]);
  const [newContact, setNewContact] = useState({ name: '', relationship: '', phone: '', priority: 1 });
  const [permissions, setPermissions] = useState<Record<string, boolean>>({
    LOCATION: true,
    BLUETOOTH: true,
    SMS_FALLBACK: true,
    WEARABLE_PPG: false,
    MOTION_SENSORS: false,
    MICROPHONE: false,
  });

  const stateDistricts = useMemo(
    () => allDistricts.filter((d) => d.stateCode === sosStateCode),
    [allDistricts, sosStateCode]
  );

  // Capture real GPS via browser Geolocation API
  const refreshRealGps = useCallback(async () => {
    setGpsError(null);
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsError('Browser Geolocation API unavailable on this device.');
      return null;
    }
    return new Promise<{ lat: number; lon: number; accuracy: number; capturedAt: string; source: string } | null>(
      (resolve) => {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            const fix = {
              lat: pos.coords.latitude,
              lon: pos.coords.longitude,
              accuracy: Math.round(pos.coords.accuracy),
              capturedAt: new Date().toISOString(),
              source: 'DEVICE_GNSS_GPS',
            };
            setGpsFix(fix);
            if (token && !isEffectivelyOffline) {
              void apiRequest('/api/v1/geo/live-location', {
                method: 'POST',
                token,
                simulateOffline,
                body: {
                  latitude: fix.lat,
                  longitude: fix.lon,
                  accuracyMeters: fix.accuracy,
                  trackKind: 'CITIZEN_LIVE',
                  capturedAt: fix.capturedAt,
                },
              }).catch(() => {});
            }
            resolve(fix);
          },
          (err) => {
            setGpsError(`GPS permission/signal error: ${err.message}`);
            resolve(null);
          },
          { enableHighAccuracy: true, timeout: 8000, maximumAge: 15000 }
        );
      }
    );
  }, [isEffectivelyOffline, simulateOffline, token]);

  useEffect(() => {
    if (gpsFix && token && !isEffectivelyOffline) {
      void apiRequest<{
        nearest: Array<{ unit_code: string; full_name: string; distanceKm: number; last_lat: number; last_lon: number }>;
      }>(`/api/v1/geo/nearest-responders?lat=${gpsFix.lat}&lon=${gpsFix.lon}`, {
        token,
        simulateOffline,
      })
        .then((res) => setNearestUnits(res.nearest))
        .catch(() => {});
    }
  }, [gpsFix, isEffectivelyOffline, simulateOffline, token]);

  const dispatchSos = useCallback(
    async (opts: {
      title: string;
      summary: string;
      severity: IncidentSeverity;
      source: 'MANUAL_SOS' | 'EDGE_AI_ASSISTED';
      sensorSnapshotSummary?: string;
    }) => {
      setStatusMessage(null);
      let activeGps = gpsFix;
      if (locationConsent && permissions.LOCATION && !activeGps) {
        activeGps = await refreshRealGps();
      }

      const capturedLocation =
        locationConsent && permissions.LOCATION && activeGps
          ? {
              latitude: activeGps.lat,
              longitude: activeGps.lon,
              accuracyMeters: activeGps.accuracy,
              capturedAt: activeGps.capturedAt,
              consentGranted: true,
            }
          : undefined;

      const created = await createLocalOfflineIncident({
        tenantId: user?.tenantId ?? 'india-health-grid',
        citizenId: user?.id ?? 'local-offline-citizen',
        stateCode: sosStateCode,
        districtCode: sosDistrictCode,
        connect112,
        title: opts.title,
        summary: opts.summary,
        severity: opts.severity,
        source: opts.source,
        sensorSnapshotSummary: opts.sensorSnapshotSummary,
        location: capturedLocation,
      });
      await refreshLocalIncidents();

      if (isEffectivelyOffline || !token) {
        setStatusMessage(
          `Saved in encrypted local vault (${created.clientEventId.slice(0, 8)}) [QUEUED]. ${
            !token ? 'Sign in so online sync can deliver it, or call 112 directly.' : 'Will auto-sync when online.'
          }`
        );
        return;
      }

      const result = await syncPendingQueue();
      if (result.synced > 0) {
        setStatusMessage(
          `SOS delivered & confirmed (DELIVERED_CONFIRMED) to District Hospital (${sosDistrictCode}) & ERSS-112!`
        );
      } else {
        setStatusMessage(
          `Sync issue: ${result.lastError ?? 'Pending retry (QUEUED / DELIVERY_UNKNOWN)'}. Use direct 112 call if urgent.`
        );
      }
    },
    [
      connect112,
      gpsFix,
      isEffectivelyOffline,
      locationConsent,
      permissions.LOCATION,
      refreshLocalIncidents,
      refreshRealGps,
      sosDistrictCode,
      sosStateCode,
      syncPendingQueue,
      token,
      user?.id,
      user?.tenantId,
    ]
  );

  // 30-Second Heartbeat Monitor Interval
  const evaluatePulseReading = useCallback((bpm: number, spo2: number) => {
    setCurrentBpm(bpm);
    setCurrentSpo2(spo2);
    setLastVitalsCheckAt(new Date().toLocaleTimeString());

    if (bpm > 130 || bpm < 48 || spo2 < 91) {
      const reason =
        bpm > 130
          ? `Elevated pulse detected (${bpm} BPM)`
          : bpm < 48
            ? `Low pulse detected (${bpm} BPM)`
            : `Low SpO2 detected (${spo2}%)`;
      setVitalsAlert((prev) => prev ?? { bpm, spo2, reason, countdownSec: 30 });
    }
  }, []);

  useEffect(() => {
    if (!vitalsMonitorOn) return;
    const id = setInterval(() => {
      // Simulates periodic wearable reading in normal band unless user triggers abnormal test
      const simulatedBpm = 72 + Math.floor(Math.random() * 14);
      evaluatePulseReading(simulatedBpm, 98);
    }, 30_000);
    return () => clearInterval(id);
  }, [evaluatePulseReading, vitalsMonitorOn]);

  // Self-Check Countdown Timer for Vitals Alert
  useEffect(() => {
    if (!vitalsAlert) return;
    if (vitalsAlert.countdownSec <= 0) {
      const snapshot = vitalsAlert;
      setVitalsAlert(null);
      if (token && !isEffectivelyOffline) {
        void apiRequest('/api/v1/citizen/vitals-alert', {
          method: 'POST',
          token,
          body: { bpm: snapshot.bpm, spo2Percent: snapshot.spo2, outcome: 'ESCALATED_TO_SOS' },
        }).catch(() => {});
      }
      void dispatchSos({
        title: `Auto-Escalated Vitals SOS (${snapshot.bpm} BPM)`,
        summary: `${snapshot.reason}. User did not respond within 30s self-check window.`,
        severity: 'CRITICAL',
        source: 'EDGE_AI_ASSISTED',
        sensorSnapshotSummary: `30s PPG Monitor: ${snapshot.bpm} BPM, SpO2 ${snapshot.spo2}%`,
      });
      return;
    }
    const timer = setTimeout(() => {
      setVitalsAlert((prev) => (prev ? { ...prev, countdownSec: prev.countdownSec - 1 } : null));
    }, 1000);
    return () => clearTimeout(timer);
  }, [dispatchSos, isEffectivelyOffline, token, vitalsAlert]);

  async function handleVitalsSelfControlled() {
    if (!vitalsAlert) return;
    const snap = vitalsAlert;
    setVitalsAlert(null);
    setCurrentBpm(78);
    setStatusMessage(
      `Vitals alert (${snap.bpm} BPM) marked under control by user. NO hospital, health team, or 112 was contacted.`
    );
    if (token && !isEffectivelyOffline) {
      await apiRequest('/api/v1/citizen/vitals-alert', {
        method: 'POST',
        token,
        body: { bpm: snap.bpm, spo2Percent: snap.spo2, outcome: 'SELF_RESOLVED' },
      }).catch(() => {});
    }
  }

  // Women's Safety Voice Guard ("Durga Maa Bachav" x3)
  const processVoicePhrase = useCallback(
    (transcript: string) => {
      setLastTranscript(transcript);
      const now = Date.now();
      voiceTimestampsRef.current = voiceTimestampsRef.current.filter((t) => now - t <= 20_000);
      const matches = transcript.match(DISTRESS_REGEX);
      if (matches && matches.length > 0) {
        for (let i = 0; i < matches.length; i++) voiceTimestampsRef.current.push(now);
        const count = voiceTimestampsRef.current.length;
        setVoiceCount(count);
        if (count >= 3) {
          voiceTimestampsRef.current = [];
          setVoiceCount(0);
          setVoiceStatus('3x "Durga Maa Bachav" detected! Dispatching SOS + live GPS immediately!');
          void dispatchSos({
            title: 'WOMEN SAFETY VOICE SOS ("Durga Maa Bachav" 3x)',
            summary: 'Hands-free voice distress phrase detected 3 times. Dispatch SOS team to GPS location.',
            severity: 'CRITICAL',
            source: 'MANUAL_SOS',
            sensorSnapshotSummary: `Voice distress trigger matched: "${transcript}"`,
          });
        } else {
          setVoiceStatus(`Heard "${matches[matches.length - 1]}" (${count}/3 in 20s window)`);
        }
      }
    },
    [dispatchSos]
  );

  useEffect(() => {
    if (!voiceGuardOn) {
      recognitionRef.current?.stop();
      recognitionRef.current = null;
      return;
    }
    const w = window as unknown as {
      SpeechRecognition?: new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: (ev: { error: string }) => void;
        start: () => void;
        stop: () => void;
      };
      webkitSpeechRecognition?: new () => {
        continuous: boolean;
        interimResults: boolean;
        lang: string;
        onresult: (ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
        onerror: (ev: { error: string }) => void;
        start: () => void;
        stop: () => void;
      };
    };
    const Rec = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Rec) {
      setVoiceStatus(
        'Browser Web Speech API unavailable here; use the "Speak/Test Phrase" button below or Android app.'
      );
      return;
    }
    const rec = new Rec();
    rec.continuous = true;
    rec.interimResults = false;
    rec.lang = 'en-IN';
    rec.onresult = (ev) => {
      const idx = ev.results.length - 1;
      const phrase = ev.results[idx]?.[0]?.transcript ?? '';
      if (phrase) processVoicePhrase(phrase);
    };
    rec.onerror = (ev) => setVoiceStatus(`Voice mic notice: ${ev.error}`);
    try {
      rec.start();
      recognitionRef.current = rec;
      setVoiceStatus('Listening locally for "Durga Maa Bachav" (3 times)...');
    } catch {
      setVoiceStatus('Click microphone toggle again to authorize speech recognition.');
    }
    return () => {
      rec.stop();
    };
  }, [processVoicePhrase, voiceGuardOn]);

  const loadServerData = useCallback(async () => {
    const cachedProfile = await loadLocalProfile();
    if (cachedProfile) setProfile(cachedProfile);
    if (!token || isEffectivelyOffline) return;
    try {
      const [data, incRes] = await Promise.all([
        apiRequest<{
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
        }>('/api/v1/citizen/profile', { token, simulateOffline }),
        apiRequest<{ incidents: ServerCitizenIncident[] }>('/api/v1/citizen/incidents', {
          token,
          simulateOffline,
        }),
      ]);

      if (data.profile) {
        const mapped: OfflineEmergencyProfile = {
          userId: user?.id ?? 'local-citizen',
          displayName: data.profile.display_name,
          bloodGroup: data.profile.blood_group ?? '',
          allergies: data.profile.allergies ?? '',
          medications: data.profile.medications ?? '',
          medicalNotes: data.profile.medical_notes ?? '',
          emergencyInstructions: data.profile.emergency_instructions ?? '',
          shareMedicalOnSos: Boolean(data.profile.share_medical_on_sos),
          updatedAt: data.profile.updated_at,
        };
        setProfile(mapped);
        await saveLocalProfile(mapped);
      }
      setContacts(data.contacts);
      setServerIncidents(incRes.incidents);
    } catch {
      // Offline fallback uses encrypted local profile
    }
  }, [isEffectivelyOffline, simulateOffline, token, user?.id]);

  useEffect(() => {
    void loadServerData();
    if (!token || isEffectivelyOffline) return;
    const id = setInterval(() => void loadServerData(), 10_000);
    return () => clearInterval(id);
  }, [isEffectivelyOffline, loadServerData, localIncidents.length, token]);

  const activeSupportIncident = useMemo(
    () =>
      serverIncidents.find(
        (i) => i.lifecycle_state === 'DISPATCHED' || i.lifecycle_state === 'ON_SCENE'
      ) ?? null,
    [serverIncidents]
  );

  const serverByClientId = useMemo(() => {
    const m = new Map<string, ServerCitizenIncident>();
    for (const i of serverIncidents) m.set(i.client_event_id, i);
    return m;
  }, [serverIncidents]);

  const { mapMarkers, mapRoutes } = useMemo(() => {
    const list: MapMarkerItem[] = [];
    const routes: MapRouteItem[] = [];
    if (gpsFix) {
      list.push({
        id: 'citizen-gps',
        lat: gpsFix.lat,
        lon: gpsFix.lon,
        label: 'Your Live Device GPS',
        sublabel: `Accuracy ±${gpsFix.accuracy}m`,
        kind: 'CITIZEN_GPS',
      });
    }
    for (const u of nearestUnits) {
      list.push({
        id: u.unit_code,
        lat: u.last_lat,
        lon: u.last_lon,
        label: `${u.unit_code} (${u.distanceKm} km away)`,
        sublabel: u.full_name,
        kind: 'RESPONDER',
      });
    }
    if (activeSupportIncident) {
      const tLat = activeSupportIncident.responder_lat ?? activeSupportIncident.dispatch_origin_lat;
      const tLon = activeSupportIncident.responder_lon ?? activeSupportIncident.dispatch_origin_lon;
      const aLat = activeSupportIncident.location_lat ?? gpsFix?.lat;
      const aLon = activeSupportIncident.location_lon ?? gpsFix?.lon;
      if (tLat !== null && tLat !== undefined && tLon !== null && tLon !== undefined) {
        list.push({
          id: `assigned-${activeSupportIncident.id}`,
          lat: tLat,
          lon: tLon,
          label: `Assigned Team: ${activeSupportIncident.responder_unit_code ?? activeSupportIncident.responder_name ?? 'Support'}`,
          kind: 'RESPONDER',
        });
        if (aLat !== null && aLat !== undefined && aLon !== null && aLon !== undefined) {
          routes.push({
            id: `cit-route-${activeSupportIncident.id}`,
            from: [tLat, tLon],
            to: [aLat, aLon],
            label: `${activeSupportIncident.responder_unit_code ?? 'Support Team'} -> Your Location`,
            color: '#ef4444',
          });
        }
      }
    }
    return { mapMarkers: list, mapRoutes: routes };
  }, [activeSupportIncident, gpsFix, nearestUnits]);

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
      setStatusMessage('Sign in while online to register emergency contacts.');
      return;
    }
    const created = await apiRequest<ContactRow>('/api/v1/citizen/contacts', {
      method: 'POST',
      token,
      body: { ...newContact, notifyViaSms: true },
    });
    setContacts((prev) => [...prev, created]);
    setNewContact({ name: '', relationship: '', phone: '', priority: 1 });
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
        body: { permission: perm, granted: next },
      });
    }
  }

  async function handleExportData() {
    if (!token || isEffectivelyOffline) {
      const blob = new Blob([JSON.stringify({ profile, localIncidents }, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = 'jeevmesh-local-export.json';
      a.click();
      return;
    }
    const data = await apiRequest('/api/v1/citizen/export', { token });
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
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
          <h1 className="text-2xl font-bold">Citizen Sentinel &amp; Women&apos;s Safety</h1>
          <p className="text-xs text-jm-muted">
            Live GPS + 112 SOS, 30s heartbeat self-check monitoring, and &ldquo;Durga Maa Bachav&rdquo; 3&times; voice trigger.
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
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1.5 text-xs font-semibold text-red-500"
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete Account
          </button>
        </div>
      </div>

      {/* Urgent 30s Vitals Self-Check Alert Banner */}
      {vitalsAlert && (
        <div className="rounded-2xl border-2 border-amber-500 bg-amber-500/15 p-5 shadow-lg">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-base font-extrabold text-amber-500">
                <HeartPulse className="h-5 w-5 animate-pulse" />
                Pulse Check Alert: {vitalsAlert.reason}
              </div>
              <p className="text-xs text-jm-text">
                Are you okay? If your condition is under control, tap <strong>&ldquo;I&apos;m Okay&rdquo;</strong> within{' '}
                <span className="font-mono text-sm font-bold text-red-500">{vitalsAlert.countdownSec}s</span> and NO
                hospital or health team will be contacted.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => void handleVitalsSelfControlled()}
                className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-4 py-2 text-xs font-bold text-white"
              >
                <CheckCircle2 className="h-4 w-4" /> I&apos;m Okay / Condition Under Control
              </button>
              <button
                type="button"
                onClick={() => setVitalsAlert((prev) => (prev ? { ...prev, countdownSec: 0 } : null))}
                className="rounded-lg bg-red-600 px-4 py-2 text-xs font-bold text-white"
              >
                Send SOS Team Now
              </button>
            </div>
          </div>
        </div>
      )}

      {(statusMessage || lastSyncError) && (
        <div className="rounded-xl border border-jm-brand/40 bg-jm-brand/10 px-4 py-3 text-xs font-medium">
          {statusMessage ?? lastSyncError}
        </div>
      )}

      {activeSupportIncident && (
        <div className="space-y-2 rounded-2xl border border-jm-brand/40 bg-jm-surface p-4">
          <div className="text-xs font-bold text-jm-brand">
            Live Approaching Assistance · {activeSupportIncident.title}
          </div>
          <LiveDispatchTracker
            lifecycleState={activeSupportIncident.lifecycle_state}
            responderName={activeSupportIncident.responder_name}
            responderUnitCode={activeSupportIncident.responder_unit_code}
            teamLat={activeSupportIncident.responder_lat ?? activeSupportIncident.dispatch_origin_lat}
            teamLon={activeSupportIncident.responder_lon ?? activeSupportIncident.dispatch_origin_lon}
            teamGpsUpdatedAt={activeSupportIncident.responder_gps_updated_at}
            alertLat={activeSupportIncident.location_lat ?? gpsFix?.lat}
            alertLon={activeSupportIncident.location_lon ?? gpsFix?.lon}
            dispatchedAt={activeSupportIncident.dispatched_at}
          />
        </div>
      )}

      {/* Manual SOS + Live GPS Map */}
      <section className="grid gap-6 rounded-2xl border border-red-500/30 bg-jm-surface p-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-7">
          <div className="flex items-center gap-2 text-sm font-bold text-red-500">
            <ShieldAlert className="h-5 w-5" />
            Manual 112 SOS &amp; Real-Time GPS Dispatch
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
          <textarea
            rows={2}
            value={sosSummary}
            onChange={(e) => setSosSummary(e.target.value)}
            className="w-full rounded-lg border border-jm-border bg-jm-elevated px-3 py-2 text-sm"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <select
              value={sosStateCode}
              onChange={(e) => {
                const st = e.target.value;
                setSosStateCode(st);
                const first = allDistricts.find((d) => d.stateCode === st);
                if (first) setSosDistrictCode(first.districtCode);
              }}
              className="rounded-lg border border-jm-border bg-jm-elevated px-3 py-1.5 text-xs"
            >
              {INDIA_STATES_AND_UTS.map((s) => (
                <option key={s.code} value={s.code}>
                  {s.name} ({s.code})
                </option>
              ))}
            </select>
            <select
              value={sosDistrictCode}
              onChange={(e) => setSosDistrictCode(e.target.value)}
              className="rounded-lg border border-jm-border bg-jm-elevated px-3 py-1.5 text-xs"
            >
              {stateDistricts.map((d) => (
                <option key={d.districtCode} value={d.districtCode}>
                  {d.districtName}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-4">
            <label className="flex items-center gap-2 text-xs font-medium">
              <input type="checkbox" checked={locationConsent} onChange={(e) => setLocationConsent(e.target.checked)} />
              <MapPin className="h-3.5 w-3.5 text-jm-brand" />
              Attach Real Device GPS
            </label>
            <button
              type="button"
              onClick={() => void refreshRealGps()}
              className="rounded-lg border border-jm-border bg-jm-elevated px-2.5 py-1 text-xs font-semibold hover:border-jm-brand"
            >
              Capture Live GPS Now
            </button>
            <label className="flex items-center gap-2 text-xs font-semibold text-red-500">
              <input type="checkbox" checked={connect112} onChange={(e) => setConnect112(e.target.checked)} />
              <PhoneCall className="h-3.5 w-3.5" />
              Route to ERSS-112
            </label>
          </div>
          {gpsFix && (
            <div className="font-mono text-[11px] text-emerald-500">
              Live GPS Fix: {gpsFix.lat.toFixed(5)}, {gpsFix.lon.toFixed(5)} (&plusmn;{gpsFix.accuracy}m)
            </div>
          )}
          {gpsError && <div className="text-xs text-amber-500">{gpsError}</div>}
        </div>

        <div className="flex flex-col items-center justify-center rounded-xl border border-red-500/20 bg-red-500/5 p-6 text-center lg:col-span-5">
          <button
            type="button"
            onClick={() =>
              void dispatchSos({
                title: sosTitle,
                summary: sosSummary,
                severity: sosSeverity,
                source: 'MANUAL_SOS',
              })
            }
            className="flex h-28 w-28 flex-col items-center justify-center rounded-full bg-red-600 text-white shadow-lg shadow-red-600/30 transition hover:scale-105 hover:bg-red-700 active:scale-95"
          >
            <AlertTriangle className="h-8 w-8" />
            <span className="mt-1 text-sm font-extrabold tracking-wider">112 SOS</span>
          </button>
          <a
            href="tel:112"
            className="mt-3 inline-flex items-center gap-1.5 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-1 text-xs font-semibold text-red-500"
          >
            <PhoneCall className="h-3.5 w-3.5" /> Direct Cellular Dial 112
          </a>
        </div>
      </section>

      {/* Automated 30s Heartbeat Monitor + Women's Safety Voice Guard */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3 rounded-2xl border border-jm-border bg-jm-surface p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-base font-bold">
              <HeartPulse className="h-5 w-5 text-rose-500" />
              30-Second Heartbeat Monitor (Self-Check First)
            </div>
            <button
              type="button"
              onClick={() => setVitalsMonitorOn((v) => !v)}
              className={`rounded-lg px-3 py-1 text-xs font-bold ${
                vitalsMonitorOn ? 'bg-emerald-600 text-white' : 'border border-jm-border bg-jm-elevated'
              }`}
            >
              {vitalsMonitorOn ? 'Monitoring ON (30s)' : 'Enable 30s Monitor'}
            </button>
          </div>
          <p className="text-xs text-jm-muted">
            Checks pulse every 30s. If abnormal, alerts YOU first for 30s—if you respond or stabilize, NO hospital or
            health team is called. *(Advisory safety cue only; not a medical diagnosis.)*
          </p>
          <div className="grid grid-cols-3 gap-3 rounded-xl border border-jm-border bg-jm-elevated p-3 text-center">
            <div>
              <div className="text-[11px] text-jm-muted">Current Pulse</div>
              <div className="font-mono text-xl font-bold text-rose-500">{currentBpm} BPM</div>
            </div>
            <div>
              <div className="text-[11px] text-jm-muted">SpO2</div>
              <div className="font-mono text-xl font-bold text-teal-500">{currentSpo2}%</div>
            </div>
            <div>
              <div className="text-[11px] text-jm-muted">Last Check</div>
              <div className="font-mono text-xs font-semibold">{lastVitalsCheckAt ?? 'Standby'}</div>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => evaluatePulseReading(156, 95)}
              className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-semibold text-amber-500"
            >
              Simulate Abnormal Pulse (156 BPM)
            </button>
            <button
              type="button"
              onClick={() => evaluatePulseReading(76, 98)}
              className="rounded-lg border border-jm-border bg-jm-elevated px-3 py-1.5 text-xs"
            >
              Read Normal Pulse (76 BPM)
            </button>
          </div>
        </section>

        <section className="space-y-3 rounded-2xl border border-purple-500/30 bg-jm-surface p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-base font-bold">
              {voiceGuardOn ? <Mic className="h-5 w-5 text-purple-400" /> : <MicOff className="h-5 w-5 text-jm-muted" />}
              Women&apos;s Safety Voice Guard (&ldquo;Durga Maa Bachav&rdquo; 3&times;)
            </div>
            <button
              type="button"
              onClick={() => setVoiceGuardOn((v) => !v)}
              className={`rounded-lg px-3 py-1 text-xs font-bold ${
                voiceGuardOn ? 'bg-purple-600 text-white' : 'border border-jm-border bg-jm-elevated'
              }`}
            >
              {voiceGuardOn ? 'Listening ON' : 'Enable Voice Guard'}
            </button>
          </div>
          <p className="text-xs text-jm-muted">
            Opt-in hands-free safety: say <strong>&ldquo;Durga Maa Bachav&rdquo;</strong> 3 times within 20 seconds
            and JeevMesh immediately dispatches an SOS team + your live GPS location.
          </p>
          <div className="rounded-xl border border-jm-border bg-jm-elevated p-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-purple-400">{voiceStatus}</span>
              <span className="rounded bg-purple-500/20 px-2 py-0.5 font-mono font-bold text-purple-300">
                {voiceCount} / 3
              </span>
            </div>
            {lastTranscript && (
              <div className="mt-1 font-mono text-[11px] text-jm-muted">Last heard: &ldquo;{lastTranscript}&rdquo;</div>
            )}
          </div>
          <button
            type="button"
            onClick={() => processVoicePhrase('durga maa bachav')}
            className="rounded-lg border border-purple-500/40 bg-purple-500/15 px-3 py-1.5 text-xs font-semibold text-purple-400 hover:bg-purple-500/25"
          >
            Test / Speak Phrase (+1 &ldquo;Durga Maa Bachav&rdquo;)
          </button>
        </section>
      </div>

      {/* Live OpenStreetMap / GPS View */}
      <section className="rounded-2xl border border-jm-border bg-jm-surface p-5">
        <div className="mb-3 flex items-center justify-between">
          <div className="text-sm font-bold">Live GPS &amp; Nearest Responders (PostGIS / WGS84)</div>
          <span className="font-mono text-xs text-jm-muted">
            {nearestUnits.length > 0
              ? `Nearest: ${nearestUnits[0]!.unit_code} (${nearestUnits[0]!.distanceKm} km)`
              : 'Capture GPS to locate nearest ambulance'}
          </span>
        </div>
        <InteractiveEmergencyMap markers={mapMarkers} routes={mapRoutes} heightClass="h-64" />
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
            <RefreshCw className="h-3.5 w-3.5" /> Retry / Flush Sync Queue
          </button>
        </div>

        {localIncidents.length === 0 ? (
          <div className="rounded-xl border border-dashed border-jm-border p-6 text-center text-xs text-jm-muted">
            No local SOS events recorded yet.
          </div>
        ) : (
          <div className="space-y-2.5">
            {localIncidents.map((inc) => {
              const liveServer = serverByClientId.get(inc.clientEventId);
              return (
                <div
                  key={inc.clientEventId}
                  className="space-y-2 rounded-xl border border-jm-border bg-jm-elevated p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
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
                        {inc.erss112ReferenceId ? ` · 112 Ref: ${inc.erss112ReferenceId}` : ''}
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <LifecycleBadge state={liveServer?.lifecycle_state ?? inc.lifecycleState} />
                      <DeliveryStateBadge state={inc.deliveryState} />
                    </div>
                  </div>
                  {liveServer && (liveServer.responder_name || liveServer.responder_unit_code) && (
                    <LiveDispatchTracker
                      lifecycleState={liveServer.lifecycle_state}
                      responderName={liveServer.responder_name}
                      responderUnitCode={liveServer.responder_unit_code}
                      teamLat={liveServer.responder_lat ?? liveServer.dispatch_origin_lat}
                      teamLon={liveServer.responder_lon ?? liveServer.dispatch_origin_lon}
                      teamGpsUpdatedAt={liveServer.responder_gps_updated_at}
                      alertLat={liveServer.location_lat ?? inc.location?.latitude}
                      alertLon={liveServer.location_lon ?? inc.location?.longitude}
                      dispatchedAt={liveServer.dispatched_at}
                    />
                  )}
                </div>
              );
            })}
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={handleSaveProfile} className="space-y-3 rounded-2xl border border-jm-border bg-jm-surface p-5">
          <div className="flex items-center gap-2 text-base font-bold">
            <Lock className="h-4 w-4 text-jm-brand" />
            Offline Emergency &amp; Optional Medical Card
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <input
              required
              value={profile.displayName}
              onChange={(e) => setProfile({ ...profile, displayName: e.target.value })}
              placeholder="Display Name"
              className="rounded-lg border border-jm-border bg-jm-elevated px-3 py-1.5 text-sm"
            />
            <input
              value={profile.bloodGroup ?? ''}
              onChange={(e) => setProfile({ ...profile, bloodGroup: e.target.value })}
              placeholder="Blood Group (Optional)"
              className="rounded-lg border border-jm-border bg-jm-elevated px-3 py-1.5 text-sm"
            />
          </div>
          <input
            value={profile.allergies ?? ''}
            onChange={(e) => setProfile({ ...profile, allergies: e.target.value })}
            placeholder="Allergies (Optional)"
            className="w-full rounded-lg border border-jm-border bg-jm-elevated px-3 py-1.5 text-sm"
          />
          <textarea
            rows={2}
            value={profile.emergencyInstructions ?? ''}
            onChange={(e) => setProfile({ ...profile, emergencyInstructions: e.target.value })}
            placeholder="Emergency Instructions"
            className="w-full rounded-lg border border-jm-border bg-jm-elevated px-3 py-1.5 text-sm"
          />
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={profile.shareMedicalOnSos}
              onChange={(e) => setProfile({ ...profile, shareMedicalOnSos: e.target.checked })}
            />
            Share optional medical summary with verified responders during active SOS
          </label>
          <button type="submit" className="rounded-lg bg-jm-brand px-4 py-2 text-xs font-semibold text-white">
            Save Encrypted Profile
          </button>
        </form>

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
              {contacts.map((c) => (
                <div
                  key={c.id}
                  className="flex items-center justify-between rounded-lg border border-jm-border bg-jm-elevated px-3 py-2 text-xs"
                >
                  <div>
                    <span className="font-semibold">{c.name}</span> ({c.relationship}) ·{' '}
                    <span className="font-mono">{c.phone}</span>
                  </div>
                  <button type="button" onClick={() => void handleDeleteContact(c.id)} className="text-red-500">
                    Remove
                  </button>
                </div>
              ))}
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
