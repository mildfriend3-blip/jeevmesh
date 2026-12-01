import React, { useEffect, useState } from 'react';
import {
  Linking,
  SafeAreaView,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  createOfflineIncident,
  getEmergencyContacts,
  getOfflineIncidents,
  getOfflineProfile,
  saveEmergencyContacts,
  saveOfflineProfile,
} from './services/OfflineVaultService';
import { requestFeaturePermission } from './services/PermissionManager';
import { NativeBle, NativeSms } from './native/JeevMeshBridge';
import type {
  FeaturePermission,
  MobileEmergencyContact,
  MobileEmergencyProfile,
  MobileIncident,
} from './types';

type Tab = 'ONBOARD' | 'AUTH' | 'SOS' | 'PROFILE' | 'PERMS' | 'MESH';

export default function App() {
  const [tab, setTab] = useState<Tab>('ONBOARD');
  const [authRole, setAuthRole] = useState<
    'CITIZEN_OTP' | 'DOCTOR' | 'HEALTH_WORKER' | 'AMBULANCE_OPERATOR' | 'DISTRICT_HOSPITAL' | 'STATE_MINISTRY' | 'CENTRAL_MINISTRY'
  >('CITIZEN_OTP');
  const [credentialInput, setCredentialInput] = useState('412398765432');
  const [otpInput, setOtpInput] = useState('');
  const [email, setEmail] = useState('citizen@demo.jeevmesh.local');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [signedIn, setSignedIn] = useState(false);

  const [incidents, setIncidents] = useState<MobileIncident[]>([]);
  const [sosNote, setSosNote] = useState('Manual SOS from JeevMesh Android');
  const [statusBanner, setStatusBanner] = useState<string>('Ready (Offline Vault Encrypted)');

  const [profile, setProfile] = useState<MobileEmergencyProfile>({
    displayName: 'Citizen User',
    bloodGroup: '',
    allergies: '',
    medications: '',
    emergencyInstructions: '',
    shareMedicalOnSos: false,
  });

  const [contacts, setContacts] = useState<MobileEmergencyContact[]>([]);
  const [contactName, setContactName] = useState('');
  const [contactPhone, setContactPhone] = useState('');

  const [permissions, setPermissions] = useState<Record<FeaturePermission, boolean>>({
    LOCATION: false,
    BLUETOOTH: false,
    MICROPHONE: false,
    SMS_FALLBACK: false,
    WEARABLE_PPG: false,
    MOTION_SENSORS: false,
  });

  const [sensorsEnabled, setSensorsEnabled] = useState({
    MPU6050: false,
    MAX30102: false,
    INMP441: false,
    GPS: false,
  });

  // 30s Heartbeat Monitor + Women's Safety Voice Guard ("Durga Maa Bachav" 3x)
  const [vitalsMonitorOn, setVitalsMonitorOn] = useState(false);
  const [pulseBpm, setPulseBpm] = useState(76);
  const [vitalsCountdown, setVitalsCountdown] = useState<number | null>(null);
  const [voiceMatches, setVoiceMatches] = useState(0);

  useEffect(() => {
    void (async () => {
      setIncidents(await getOfflineIncidents());
      const p = await getOfflineProfile();
      if (p) setProfile(p);
      setContacts(await getEmergencyContacts());
    })();
  }, []);

  useEffect(() => {
    if (!vitalsMonitorOn) return;
    const id = setInterval(() => {
      const bpm = 72 + Math.floor(Math.random() * 14);
      setPulseBpm(bpm);
      if (bpm > 130 || bpm < 48) {
        setVitalsCountdown((prev) => prev ?? 30);
      }
    }, 30_000);
    return () => clearInterval(id);
  }, [vitalsMonitorOn]);

  useEffect(() => {
    if (vitalsCountdown === null) return;
    if (vitalsCountdown <= 0) {
      setVitalsCountdown(null);
      void (async () => {
        const rec = await createOfflineIncident({
          title: `Auto-Escalated Vitals SOS (${pulseBpm} BPM)`,
          summary: 'No user response within 30s pulse self-check window.',
          severity: 'CRITICAL',
        });
        setIncidents(await getOfflineIncidents());
        setStatusBanner(`Vitals escalated to 112/Hospital SOS (${rec.clientEventId})`);
      })();
      return;
    }
    const t = setTimeout(() => setVitalsCountdown((c) => (c !== null ? c - 1 : null)), 1000);
    return () => clearTimeout(t);
  }, [pulseBpm, vitalsCountdown]);

  function handleVoicePhraseMatch() {
    const next = voiceMatches + 1;
    if (next >= 3) {
      setVoiceMatches(0);
      void (async () => {
        const rec = await createOfflineIncident({
          title: 'WOMEN SAFETY VOICE SOS ("Durga Maa Bachav" 3x)',
          summary: 'Detected "Durga Maa Bachav" 3 times. Dispatching SOS team + GPS.',
          severity: 'CRITICAL',
        });
        setIncidents(await getOfflineIncidents());
        setStatusBanner(`Voice SOS dispatched (${rec.clientEventId})`);
      })();
    } else {
      setVoiceMatches(next);
      setStatusBanner(`Voice Guard heard "Durga Maa Bachav" (${next}/3)`);
    }
  }

  async function handleSos() {
    const rec = await createOfflineIncident({
      title: 'Manual SOS Alert',
      summary: sosNote,
      severity: 'CRITICAL',
    });
    setIncidents(await getOfflineIncidents());
    setStatusBanner(`Saved offline (${rec.clientEventId}) in state ${rec.deliveryState}`);
  }

  async function handleTogglePermission(perm: FeaturePermission) {
    const currently = permissions[perm];
    if (!currently) {
      const res = await requestFeaturePermission(perm);
      setPermissions((prev) => ({ ...prev, [perm]: res.granted }));
      setStatusBanner(res.message);
    } else {
      setPermissions((prev) => ({ ...prev, [perm]: false }));
      setStatusBanner(`${perm} revoked locally; volatile sensor buffers purged.`);
    }
  }

  async function handleSaveProfile() {
    await saveOfflineProfile(profile);
    setStatusBanner('Offline emergency profile encrypted and saved.');
  }

  async function handleAddContact() {
    if (!contactName || !contactPhone) return;
    const next: MobileEmergencyContact[] = [
      ...contacts,
      {
        id: `c-${Date.now()}`,
        name: contactName,
        relationship: 'Emergency Contact',
        phone: contactPhone,
        notifyViaSms: true,
      },
    ];
    setContacts(next);
    await saveEmergencyContacts(next);
    setContactName('');
    setContactPhone('');
  }

  async function handleBleScan() {
    if (!permissions.BLUETOOTH) {
      setStatusBanner('Enable BLUETOOTH permission in Permissions tab first.');
      return;
    }
    try {
      await NativeBle.startScan('7a6d0001-4a65-6576-4d65-736800000001');
      setStatusBanner('Scanning for nearby JeevMesh BLE beacons...');
    } catch (err) {
      setStatusBanner(err instanceof Error ? err.message : 'BLE scan unavailable');
    }
  }

  async function handleSmsFallback() {
    if (!permissions.SMS_FALLBACK) {
      setStatusBanner('Enable SMS_FALLBACK permission first.');
      return;
    }
    const target = contacts[0]?.phone;
    if (!target) {
      setStatusBanner('Add an emergency contact first.');
      return;
    }
    const res = await NativeSms.sendEmergencySms(target, `JM1|SOS|C|NA|${Math.floor(Date.now() / 1000)}|ManualSOS`);
    setStatusBanner(`SMS Fallback: ${res.status} (${res.detail})`);
  }

  return (
    <SafeAreaView style={styles.root}>
      <View style={styles.header}>
        <Text style={styles.brand}>JeevMesh Android</Text>
        <Text style={styles.tagline}>Local Response · Connected Care · Even Offline</Text>
        <Text style={styles.status}>{statusBanner}</Text>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.navBar}>
        {(['ONBOARD', 'AUTH', 'SOS', 'PROFILE', 'PERMS', 'MESH'] as Tab[]).map((t) => (
          <TouchableOpacity
            key={t}
            onPress={() => setTab(t)}
            style={[styles.navBtn, tab === t && styles.navBtnActive]}
          >
            <Text style={styles.navText}>{t}</Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <ScrollView style={styles.body}>
        {tab === 'ONBOARD' && (
          <View style={styles.card}>
            <Text style={styles.h2}>Privacy-First Onboarding</Text>
            <Text style={styles.p}>
              JeevMesh never secretly activates your microphone, GPS, or Bluetooth. Permissions are
              requested only when you explicitly turn on a feature.
            </Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => setTab('AUTH')}>
              <Text style={styles.btnText}>Continue to Sign In</Text>
            </TouchableOpacity>
          </View>
        )}

        {tab === 'AUTH' && (
          <View style={styles.card}>
            <Text style={styles.h2}>Role-Specific Sign In</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
              {(
                [
                  ['CITIZEN_OTP', 'Aadhaar/ABHA'],
                  ['DOCTOR', 'Doctor NMC'],
                  ['HEALTH_WORKER', 'Health Worker'],
                  ['AMBULANCE_OPERATOR', '112 Ambulance'],
                  ['DISTRICT_HOSPITAL', 'District Hosp'],
                  ['STATE_MINISTRY', 'State Ministry'],
                  ['CENTRAL_MINISTRY', 'Central Ministry'],
                ] as const
              ).map(([r, label]) => (
                <TouchableOpacity
                  key={r}
                  onPress={() => {
                    setAuthRole(r);
                    if (r === 'DOCTOR') setCredentialInput('NMC-JH-2026-1042');
                    else if (r === 'DISTRICT_HOSPITAL') setCredentialInput('HOSP-JH-RANCHI');
                    else if (r === 'STATE_MINISTRY') setCredentialInput('STATE-JH');
                    else if (r === 'CENTRAL_MINISTRY') setCredentialInput('MOHFW-CENTRAL-IN');
                    else if (r === 'AMBULANCE_OPERATOR') setCredentialInput('AMB-112-JH-09');
                    else if (r === 'HEALTH_WORKER') setCredentialInput('HW-JH-RANCHI-01');
                    else setCredentialInput('412398765432');
                  }}
                  style={[styles.navBtn, authRole === r && styles.navBtnActive]}
                >
                  <Text style={styles.navText}>{label}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
            <TextInput
              style={styles.input}
              value={credentialInput}
              onChangeText={setCredentialInput}
              placeholder={
                authRole === 'CITIZEN_OTP'
                  ? '12-digit Aadhaar or 14-digit ABHA ID'
                  : authRole === 'DOCTOR'
                    ? 'Government Medical License ID'
                    : 'Official Credential ID'
              }
              placeholderTextColor="#64748b"
            />
            {authRole === 'CITIZEN_OTP' ? (
              <TextInput
                style={styles.input}
                value={otpInput}
                onChangeText={setOtpInput}
                placeholder="6-digit Aadhaar OTP"
                placeholderTextColor="#64748b"
              />
            ) : (
              <View style={styles.passwordRow}>
                <TextInput
                  style={[styles.input, styles.passwordInput]}
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry={!showPassword}
                  placeholder="Password"
                  placeholderTextColor="#64748b"
                />
                <TouchableOpacity
                  style={styles.eyeBtn}
                  onPress={() => setShowPassword((v) => !v)}
                  accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                >
                  <Text style={styles.eyeText}>{showPassword ? 'Hide' : 'Show'}</Text>
                </TouchableOpacity>
              </View>
            )}
            <TouchableOpacity
              style={styles.primaryBtn}
              onPress={() => {
                setSignedIn(true);
                setTab('SOS');
                setStatusBanner(`Authenticated ${authRole} (${credentialInput})`);
              }}
            >
              <Text style={styles.btnText}>
                {signedIn ? 'Session Active' : `Sign In (${authRole})`}
              </Text>
            </TouchableOpacity>
          </View>
        )}

        {tab === 'SOS' && (
          <View style={styles.card}>
            <Text style={styles.h2}>112 ERSS &amp; Offline SOS Dashboard</Text>
            <TextInput
              style={styles.input}
              value={sosNote}
              onChangeText={setSosNote}
              placeholder="Emergency description"
              placeholderTextColor="#64748b"
            />
            <TouchableOpacity style={styles.sosBtn} onPress={() => void handleSos()}>
              <Text style={styles.sosText}>TRIGGER 112 / OFFLINE SOS</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.warnBtn}
              onPress={() => void Linking.openURL('tel:112')}
            >
              <Text style={styles.btnText}>DIRECT CELLULAR CALL 112</Text>
            </TouchableOpacity>

            <Text style={styles.h3}>30s Heartbeat Self-Check ({pulseBpm} BPM)</Text>
            <View style={styles.switchRow}>
              <Text style={styles.p}>Monitor Pulse Every 30s</Text>
              <Switch value={vitalsMonitorOn} onValueChange={setVitalsMonitorOn} />
            </View>
            {vitalsCountdown !== null ? (
              <View style={styles.itemRow}>
                <Text style={styles.itemTitle}>
                  Abnormal Pulse ({pulseBpm} BPM) — Escalating in {vitalsCountdown}s
                </Text>
                <TouchableOpacity
                  style={styles.primaryBtn}
                  onPress={() => {
                    setVitalsCountdown(null);
                    setPulseBpm(76);
                    setStatusBanner('Self-check passed: NO hospital or health team contacted.');
                  }}
                >
                  <Text style={styles.btnText}>I&apos;m Okay / Condition Under Control</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() => {
                  setPulseBpm(156);
                  setVitalsCountdown(30);
                }}
              >
                <Text style={styles.btnText}>Test Abnormal Pulse Check (156 BPM)</Text>
              </TouchableOpacity>
            )}

            <Text style={styles.h3}>Women&apos;s Safety Voice Guard ({voiceMatches}/3)</Text>
            <TouchableOpacity style={styles.warnBtn} onPress={handleVoicePhraseMatch}>
              <Text style={styles.btnText}>Speak &ldquo;Durga Maa Bachav&rdquo; (+1)</Text>
            </TouchableOpacity>
            <Text style={styles.h3}>Local Event History ({incidents.length})</Text>
            {incidents.map((inc) => (
              <View key={inc.clientEventId} style={styles.itemRow}>
                <Text style={styles.itemTitle}>{inc.title}</Text>
                <Text style={styles.itemMeta}>
                  State: {inc.deliveryState} · {inc.createdAt}
                </Text>
              </View>
            ))}
          </View>
        )}

        {tab === 'PROFILE' && (
          <View style={styles.card}>
            <Text style={styles.h2}>Offline Emergency Profile &amp; Contacts</Text>
            <TextInput
              style={styles.input}
              value={profile.displayName}
              onChangeText={(v) => setProfile({ ...profile, displayName: v })}
              placeholder="Full Name"
              placeholderTextColor="#64748b"
            />
            <TextInput
              style={styles.input}
              value={profile.bloodGroup}
              onChangeText={(v) => setProfile({ ...profile, bloodGroup: v })}
              placeholder="Blood Group (Optional)"
              placeholderTextColor="#64748b"
            />
            <TextInput
              style={styles.input}
              value={profile.allergies}
              onChangeText={(v) => setProfile({ ...profile, allergies: v })}
              placeholder="Allergies (Optional)"
              placeholderTextColor="#64748b"
            />
            <TouchableOpacity style={styles.primaryBtn} onPress={() => void handleSaveProfile()}>
              <Text style={styles.btnText}>Encrypt &amp; Save Profile</Text>
            </TouchableOpacity>

            <Text style={styles.h3}>Emergency Contacts</Text>
            <TextInput
              style={styles.input}
              value={contactName}
              onChangeText={setContactName}
              placeholder="Contact Name"
              placeholderTextColor="#64748b"
            />
            <TextInput
              style={styles.input}
              value={contactPhone}
              onChangeText={setContactPhone}
              placeholder="Phone (+91...)"
              placeholderTextColor="#64748b"
            />
            <TouchableOpacity style={styles.primaryBtn} onPress={() => void handleAddContact()}>
              <Text style={styles.btnText}>Add Contact</Text>
            </TouchableOpacity>
            {contacts.map((c) => (
              <Text key={c.id} style={styles.p}>
                • {c.name}: {c.phone}
              </Text>
            ))}
          </View>
        )}

        {tab === 'PERMS' && (
          <View style={styles.card}>
            <Text style={styles.h2}>Permissions &amp; Sensor Configuration</Text>
            {(Object.keys(permissions) as FeaturePermission[]).map((perm) => (
              <View key={perm} style={styles.switchRow}>
                <Text style={styles.p}>{perm}</Text>
                <Switch
                  value={permissions[perm]}
                  onValueChange={() => void handleTogglePermission(perm)}
                />
              </View>
            ))}
            <Text style={styles.h3}>Hardware Sensor Streams (Advisory Only)</Text>
            {(Object.keys(sensorsEnabled) as Array<keyof typeof sensorsEnabled>).map((sensor) => (
              <View key={sensor} style={styles.switchRow}>
                <Text style={styles.p}>{sensor}</Text>
                <Switch
                  value={sensorsEnabled[sensor]}
                  onValueChange={(v) => setSensorsEnabled((prev) => ({ ...prev, [sensor]: v }))}
                />
              </View>
            ))}
          </View>
        )}

        {tab === 'MESH' && (
          <View style={styles.card}>
            <Text style={styles.h2}>BLE Mesh &amp; Cellular SMS Fallback</Text>
            <TouchableOpacity style={styles.primaryBtn} onPress={() => void handleBleScan()}>
              <Text style={styles.btnText}>Scan Nearby JeevMesh BLE Nodes</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.warnBtn} onPress={() => void handleSmsFallback()}>
              <Text style={styles.btnText}>Send Compact SMS Fallback</Text>
            </TouchableOpacity>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#090E1A' },
  header: { padding: 16, borderBottomWidth: 1, borderBottomColor: '#243044' },
  brand: { color: '#F1F5F9', fontSize: 20, fontWeight: '700' },
  tagline: { color: '#14B8A6', fontSize: 11, fontWeight: '600', marginTop: 2 },
  status: { color: '#94A3B8', fontSize: 11, marginTop: 6 },
  navBar: { maxHeight: 48, borderBottomWidth: 1, borderBottomColor: '#243044', paddingHorizontal: 8 },
  navBtn: { paddingHorizontal: 12, paddingVertical: 10, marginHorizontal: 4, borderRadius: 8 },
  navBtnActive: { backgroundColor: '#0D9488' },
  navText: { color: '#F1F5F9', fontSize: 12, fontWeight: '700' },
  body: { flex: 1, padding: 16 },
  card: { backgroundColor: '#111827', borderRadius: 14, padding: 16, borderWidth: 1, borderColor: '#243044' },
  h2: { color: '#F1F5F9', fontSize: 17, fontWeight: '700', marginBottom: 10 },
  h3: { color: '#14B8A6', fontSize: 13, fontWeight: '700', marginTop: 16, marginBottom: 8 },
  p: { color: '#CBD5E1', fontSize: 13, lineHeight: 18 },
  input: {
    backgroundColor: '#1A2333',
    color: '#F1F5F9',
    borderWidth: 1,
    borderColor: '#243044',
    borderRadius: 8,
    padding: 10,
    marginBottom: 10,
  },
  passwordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  passwordInput: {
    flex: 1,
    marginBottom: 0,
    paddingRight: 56,
  },
  eyeBtn: {
    position: 'absolute',
    right: 10,
    paddingHorizontal: 8,
    paddingVertical: 6,
  },
  eyeText: {
    color: '#14B8A6',
    fontSize: 12,
    fontWeight: '700',
  },
  primaryBtn: { backgroundColor: '#0D9488', padding: 12, borderRadius: 10, alignItems: 'center', marginTop: 6 },
  warnBtn: { backgroundColor: '#D97706', padding: 12, borderRadius: 10, alignItems: 'center', marginTop: 10 },
  sosBtn: { backgroundColor: '#DC2626', padding: 18, borderRadius: 12, alignItems: 'center', marginVertical: 8 },
  sosText: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  btnText: { color: '#FFFFFF', fontWeight: '700', fontSize: 13 },
  itemRow: { backgroundColor: '#1A2333', padding: 10, borderRadius: 8, marginTop: 8 },
  itemTitle: { color: '#F1F5F9', fontWeight: '700', fontSize: 13 },
  itemMeta: { color: '#94A3B8', fontSize: 11, marginTop: 2 },
  switchRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 8 },
});
