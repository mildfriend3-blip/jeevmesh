'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Building2,
  Cpu,
  Lock,
  PhoneCall,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import {
  INDIA_STATES_AND_UTS,
  getAllDistrictEntries,
} from '@jeevmesh/shared';
import { apiRequest, DEMO_ACCOUNTS, type AuthUser } from '@/lib/api';
import { useAppContext } from '@/components/ThemeAndSessionContext';

type LoginTab = 'CITIZEN_OTP' | 'DOCTOR' | 'HIERARCHY_PORTAL' | 'EMAIL';

const PORTALS = [
  {
    href: '/citizen',
    title: 'Citizen Sentinel',
    role: 'CITIZEN (Aadhaar / ABHA)',
    desc: 'Internet + Offline SOS with ERSS-112 dispatch, Aadhaar/ABHA OTP identity, encrypted medical card, and contacts.',
    icon: ShieldAlert,
    accent: 'text-red-500',
  },
  {
    href: '/responder',
    title: 'Responder, Doctor & Ambulance Mesh',
    role: 'DOCTOR / HEALTH_WORKER / AMBULANCE / PHC',
    desc: 'District-scoped triage for NMC-verified doctors, first-aid health workers, 112 ambulance operators, and health centres.',
    icon: Radio,
    accent: 'text-teal-500',
  },
  {
    href: '/command',
    title: 'District Hospital & Ministry Command',
    role: 'DISTRICT_HOSPITAL / STATE / CENTRAL',
    desc: 'Strict hierarchical command: District Hospital -> State/UT Ministry (36) -> Central Ministry (All ~785+ Districts).',
    icon: ShieldCheck,
    accent: 'text-sky-500',
  },
  {
    href: '/governance',
    title: 'IoT & Privacy Governance',
    role: 'GOVERNANCE_ADMIN / CENTRAL_MINISTRY',
    desc: 'ESP32-S3 & sensor fleet health, permission monitoring, retention policy controls, and immutable audit logs.',
    icon: Cpu,
    accent: 'text-amber-500',
  },
  {
    href: '/analytics',
    title: 'Public Health Analytics',
    role: 'HEALTH_ANALYST / MINISTRIES',
    desc: 'Scope-aware & k-anonymous (k=3) regional/national incident trends and ERSS-112 response metrics.',
    icon: BarChart3,
    accent: 'text-emerald-500',
  },
];

export default function HomePage() {
  const router = useRouter();
  const { user, setSession } = useAppContext();

  const allDistricts = useMemo(() => getAllDistrictEntries(), []);
  const [tab, setTab] = useState<LoginTab>('CITIZEN_OTP');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Citizen Aadhaar / ABHA OTP state
  const [idType, setIdType] = useState<'AADHAAR' | 'ABHA'>('AADHAAR');
  const [identifier, setIdentifier] = useState('412398765432');
  const [citizenName, setCitizenName] = useState('Aarav Sharma');
  const [selectedState, setSelectedState] = useState('JH');
  const [selectedDistrict, setSelectedDistrict] = useState('JH-RANCHI');
  const [otpChallengeId, setOtpChallengeId] = useState<string | null>(null);
  const [sandboxOtpHint, setSandboxOtpHint] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');

  // Doctor NMC License state
  const [licenseId, setLicenseId] = useState('NMC-JH-2026-1042');
  const [docPassword, setDocPassword] = useState('JeevMeshDemo!2026');

  // Specialized Role / Hospital / Ministry state
  const [portalRole, setPortalRole] = useState<
    | 'HEALTH_WORKER'
    | 'AMBULANCE_OPERATOR'
    | 'HEALTH_CENTRE'
    | 'DISTRICT_HOSPITAL'
    | 'STATE_MINISTRY'
    | 'CENTRAL_MINISTRY'
  >('DISTRICT_HOSPITAL');
  const [portalState, setPortalState] = useState('JH');
  const [portalDistrict, setPortalDistrict] = useState('JH-RANCHI');
  const [credentialId, setCredentialId] = useState('HOSP-JH-RANCHI');
  const [portalPassword, setPortalPassword] = useState('JeevMeshDemo!2026');

  // Email Login/Register state
  const [emailMode, setEmailMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('citizen@demo.jeevmesh.local');
  const [password, setPassword] = useState('JeevMeshDemo!2026');
  const [fullName, setFullName] = useState('');

  const citizenDistricts = useMemo(
    () => allDistricts.filter((d) => d.stateCode === selectedState),
    [allDistricts, selectedState]
  );

  const portalDistricts = useMemo(
    () => allDistricts.filter((d) => d.stateCode === portalState),
    [allDistricts, portalState]
  );

  function syncSuggestedCredential(nextRole: typeof portalRole, stCode: string, distCode: string) {
    if (nextRole === 'CENTRAL_MINISTRY') setCredentialId('MOHFW-CENTRAL-IN');
    else if (nextRole === 'STATE_MINISTRY') setCredentialId(`STATE-${stCode}`);
    else if (nextRole === 'DISTRICT_HOSPITAL') setCredentialId(`HOSP-${distCode}`);
    else if (nextRole === 'HEALTH_CENTRE') setCredentialId('PHC-JH-RANCHI-01');
    else if (nextRole === 'AMBULANCE_OPERATOR') setCredentialId('AMB-112-JH-09');
    else setCredentialId('HW-JH-RANCHI-01');
  }

  async function handleRequestOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{
        challengeId: string;
        sandboxOtpHint?: string;
      }>('/api/v1/auth/citizen/otp/request', {
        method: 'POST',
        body: {
          idType,
          identifier,
          stateCode: selectedState,
          districtCode: selectedDistrict,
          fullName: citizenName,
        },
      });
      setOtpChallengeId(res.challengeId);
      setSandboxOtpHint(res.sandboxOtpHint ?? null);
      if (res.sandboxOtpHint) setOtpCode(res.sandboxOtpHint);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP request failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    if (!otpChallengeId) return;
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ user: AuthUser; accessToken: string }>(
        '/api/v1/auth/citizen/otp/verify',
        { method: 'POST', body: { challengeId: otpChallengeId, otp: otpCode } }
      );
      setSession(res.user, res.accessToken);
      router.push('/citizen');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OTP verification failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleDoctorLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ user: AuthUser; accessToken: string }>(
        '/api/v1/auth/doctor/login',
        { method: 'POST', body: { licenseId, password: docPassword } }
      );
      setSession(res.user, res.accessToken);
      router.push('/responder');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Doctor verification failed');
    } finally {
      setLoading(false);
    }
  }

  async function handlePortalLogin(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ user: AuthUser; accessToken: string }>(
        '/api/v1/auth/portal/login',
        {
          method: 'POST',
          body: { role: portalRole, credentialId, password: portalPassword },
        }
      );
      setSession(res.user, res.accessToken);
      if (
        portalRole === 'DISTRICT_HOSPITAL' ||
        portalRole === 'STATE_MINISTRY' ||
        portalRole === 'CENTRAL_MINISTRY'
      ) {
        router.push('/command');
      } else {
        router.push('/responder');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Portal authentication failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (emailMode === 'login') {
        const res = await apiRequest<{ user: AuthUser; accessToken: string }>(
          '/api/v1/auth/login',
          { method: 'POST', body: { email, password } }
        );
        setSession(res.user, res.accessToken);
      } else {
        const res = await apiRequest<{ user: AuthUser; accessToken: string }>(
          '/api/v1/auth/register',
          { method: 'POST', body: { email, password, fullName, role: 'CITIZEN' } }
        );
        setSession(res.user, res.accessToken);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  }

  async function quickDemoSignIn(demoEmail: string, targetHref: string) {
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ user: AuthUser; accessToken: string }>(
        '/api/v1/auth/login',
        {
          method: 'POST',
          body: { email: demoEmail, password: 'JeevMeshDemo!2026' },
        }
      );
      setSession(res.user, res.accessToken);
      router.push(targetHref);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign into demo account');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-8">
      <section className="grid gap-6 rounded-2xl border border-jm-border bg-jm-surface p-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-jm-brand/30 bg-jm-brand/10 px-3 py-1 text-xs font-semibold text-jm-brand">
              <Activity className="h-3.5 w-3.5" />
              Online + Offline Hybrid Grid
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500/30 bg-red-500/10 px-3 py-1 text-xs font-semibold text-red-500">
              <PhoneCall className="h-3.5 w-3.5" />
              ERSS-112 SOS Connected
            </span>
          </div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Local Response. Connected Care. Even Offline.
          </h1>
          <p className="text-sm leading-relaxed text-jm-muted">
            Works seamlessly online with ERSS-112 dispatch and falls back automatically to encrypted local
            storage, BLE mesh forwarding, and compact 160-char SMS when networks fail. Enforces strict
            jurisdictional isolation across <strong>28 States, 8 Union Territories, and {allDistricts.length} Districts</strong>.
          </p>

          <div className="grid gap-3 pt-1 sm:grid-cols-3">
            <div className="rounded-xl border border-jm-border bg-jm-elevated p-3">
              <div className="text-xs font-semibold text-jm-brand">District Hospital Scope</div>
              <div className="mt-1 text-xs text-jm-muted">
                Sees records strictly for its own District &amp; State only.
              </div>
            </div>
            <div className="rounded-xl border border-jm-border bg-jm-elevated p-3">
              <div className="text-xs font-semibold text-jm-brand">State/UT Ministry Scope</div>
              <div className="mt-1 text-xs text-jm-muted">
                Sees all districts inside its respective State/UT (36 logins).
              </div>
            </div>
            <div className="rounded-xl border border-jm-border bg-jm-elevated p-3">
              <div className="text-xs font-semibold text-jm-brand">Central Ministry Scope</div>
              <div className="mt-1 text-xs text-jm-muted">
                National visibility across all 36 States/UTs &amp; {allDistricts.length} Districts.
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-jm-border bg-jm-elevated p-5 lg:col-span-6">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Lock className="h-4 w-4 text-jm-brand" />
              {user ? 'Active Session' : 'Role-Verified Portal Authentication'}
            </div>
          </div>

          {user ? (
            <div className="space-y-3 text-sm">
              <div className="rounded-lg border border-jm-border bg-jm-surface p-3.5">
                <div className="font-bold">{user.fullName}</div>
                <div className="text-xs text-jm-muted">{user.email}</div>
                {user.facilityName && (
                  <div className="mt-1 text-xs font-medium text-jm-brand">{user.facilityName}</div>
                )}
                <div className="mt-2 flex flex-wrap gap-1.5 font-mono text-[11px]">
                  <span className="rounded bg-jm-brand/15 px-2 py-0.5 font-bold text-jm-brand">
                    {user.role}
                  </span>
                  <span className="rounded bg-jm-elevated px-2 py-0.5">
                    Scope: {user.jurisdictionLevel ?? 'DISTRICT'}
                  </span>
                  {user.stateCode && (
                    <span className="rounded bg-jm-elevated px-2 py-0.5">State: {user.stateCode}</span>
                  )}
                  {user.districtCode && (
                    <span className="rounded bg-jm-elevated px-2 py-0.5">
                      District: {user.districtCode}
                    </span>
                  )}
                </div>
              </div>
              <p className="text-xs text-jm-muted">
                Open a portal below or switch accounts using the Development Demo switcher.
              </p>
            </div>
          ) : (
            <>
              <div className="mb-3 flex flex-wrap gap-1 rounded-lg border border-jm-border bg-jm-surface p-1 text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setTab('CITIZEN_OTP')}
                  className={`rounded-md px-2.5 py-1.5 ${tab === 'CITIZEN_OTP' ? 'bg-jm-brand text-white' : 'text-jm-muted'}`}
                >
                  Citizen (Aadhaar/ABHA OTP)
                </button>
                <button
                  type="button"
                  onClick={() => setTab('DOCTOR')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 ${tab === 'DOCTOR' ? 'bg-jm-brand text-white' : 'text-jm-muted'}`}
                >
                  <Stethoscope className="h-3 w-3" /> Doctor (NMC ID)
                </button>
                <button
                  type="button"
                  onClick={() => setTab('HIERARCHY_PORTAL')}
                  className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1.5 ${tab === 'HIERARCHY_PORTAL' ? 'bg-jm-brand text-white' : 'text-jm-muted'}`}
                >
                  <Building2 className="h-3 w-3" /> Ambulance / Hospital / Ministry
                </button>
                <button
                  type="button"
                  onClick={() => setTab('EMAIL')}
                  className={`rounded-md px-2.5 py-1.5 ${tab === 'EMAIL' ? 'bg-jm-brand text-white' : 'text-jm-muted'}`}
                >
                  Email
                </button>
              </div>

              {tab === 'CITIZEN_OTP' && (
                <div className="space-y-3">
                  {!otpChallengeId ? (
                    <form onSubmit={handleRequestOtp} className="space-y-2.5">
                      <div className="grid gap-2 sm:grid-cols-2">
                        <select
                          value={idType}
                          onChange={(e) => setIdType(e.target.value as 'AADHAAR' | 'ABHA')}
                          className="rounded-lg border border-jm-border bg-jm-surface px-3 py-1.5 text-xs"
                        >
                          <option value="AADHAAR">Aadhaar ID (12 Digits)</option>
                          <option value="ABHA">ABHA Health ID (14 Digits)</option>
                        </select>
                        <input
                          required
                          value={citizenName}
                          onChange={(e) => setCitizenName(e.target.value)}
                          placeholder="Full Name"
                          className="rounded-lg border border-jm-border bg-jm-surface px-3 py-1.5 text-xs"
                        />
                      </div>
                      <input
                        required
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder={idType === 'AADHAAR' ? '12-digit Aadhaar (e.g. 412398765432)' : '14-digit ABHA ID'}
                        className="w-full rounded-lg border border-jm-border bg-jm-surface px-3 py-1.5 font-mono text-xs"
                      />
                      <div className="grid gap-2 sm:grid-cols-2">
                        <select
                          value={selectedState}
                          onChange={(e) => {
                            const st = e.target.value;
                            setSelectedState(st);
                            const first = allDistricts.find((d) => d.stateCode === st);
                            if (first) setSelectedDistrict(first.districtCode);
                          }}
                          className="rounded-lg border border-jm-border bg-jm-surface px-2.5 py-1.5 text-xs"
                        >
                          {INDIA_STATES_AND_UTS.map((s) => (
                            <option key={s.code} value={s.code}>
                              {s.name} ({s.kind === 'STATE' ? 'State' : 'UT'})
                            </option>
                          ))}
                        </select>
                        <select
                          value={selectedDistrict}
                          onChange={(e) => setSelectedDistrict(e.target.value)}
                          className="rounded-lg border border-jm-border bg-jm-surface px-2.5 py-1.5 text-xs"
                        >
                          {citizenDistricts.map((d) => (
                            <option key={d.districtCode} value={d.districtCode}>
                              {d.districtName}
                            </option>
                          ))}
                        </select>
                      </div>
                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full rounded-lg bg-jm-brand py-2 text-xs font-semibold text-white"
                      >
                        Request Aadhaar / ABHA OTP (Sandbox)
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleVerifyOtp} className="space-y-2.5">
                      {sandboxOtpHint && (
                        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
                          <strong>Sandbox OTP Hint:</strong>{' '}
                          <span className="font-mono font-bold">{sandboxOtpHint}</span>
                        </div>
                      )}
                      <input
                        required
                        value={otpCode}
                        onChange={(e) => setOtpCode(e.target.value)}
                        placeholder="Enter 6-digit OTP"
                        className="w-full rounded-lg border border-jm-border bg-jm-surface px-3 py-2 font-mono text-sm"
                      />
                      <div className="flex gap-2">
                        <button
                          type="submit"
                          disabled={loading}
                          className="flex-1 rounded-lg bg-jm-brand py-2 text-xs font-semibold text-white"
                        >
                          Verify OTP &amp; Open Sentinel
                        </button>
                        <button
                          type="button"
                          onClick={() => setOtpChallengeId(null)}
                          className="rounded-lg border border-jm-border px-3 py-2 text-xs"
                        >
                          Back
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}

              {tab === 'DOCTOR' && (
                <form onSubmit={handleDoctorLogin} className="space-y-2.5">
                  <div className="text-[11px] text-jm-muted">
                    Verified against the Government Medical License Registry (e.g.{' '}
                    <span className="font-mono">NMC-JH-2026-1042</span>,{' '}
                    <span className="font-mono">NMC-MH-2026-2201</span>,{' '}
                    <span className="font-mono">SMC-DL-2026-3310</span>).
                  </div>
                  <input
                    required
                    value={licenseId}
                    onChange={(e) => setLicenseId(e.target.value)}
                    placeholder="Government Doctor License / NMC Registration ID"
                    className="w-full rounded-lg border border-jm-border bg-jm-surface px-3 py-2 font-mono text-xs"
                  />
                  <input
                    type="password"
                    required
                    value={docPassword}
                    onChange={(e) => setDocPassword(e.target.value)}
                    placeholder="Password"
                    className="w-full rounded-lg border border-jm-border bg-jm-surface px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-lg bg-jm-brand py-2 text-xs font-semibold text-white"
                  >
                    Verify License &amp; Sign In as Doctor
                  </button>
                </form>
              )}

              {tab === 'HIERARCHY_PORTAL' && (
                <form onSubmit={handlePortalLogin} className="space-y-2.5">
                  <select
                    value={portalRole}
                    onChange={(e) => {
                      const nextRole = e.target.value as typeof portalRole;
                      setPortalRole(nextRole);
                      syncSuggestedCredential(nextRole, portalState, portalDistrict);
                    }}
                    className="w-full rounded-lg border border-jm-border bg-jm-surface px-3 py-1.5 text-xs font-semibold"
                  >
                    <option value="DISTRICT_HOSPITAL">District Hospital (District-Only Scope)</option>
                    <option value="STATE_MINISTRY">State / UT Ministry of Health (State-Only Scope)</option>
                    <option value="CENTRAL_MINISTRY">Central Ministry of Health (All India Scope)</option>
                    <option value="HEALTH_CENTRE">Primary / Community Health Centre (PHC/CHC)</option>
                    <option value="AMBULANCE_OPERATOR">112 / 108 Ambulance Operator</option>
                    <option value="HEALTH_WORKER">Trained Health Worker / First-Aid Responder</option>
                  </select>

                  {(portalRole === 'DISTRICT_HOSPITAL' || portalRole === 'STATE_MINISTRY') && (
                    <div className="grid gap-2 sm:grid-cols-2">
                      <select
                        value={portalState}
                        onChange={(e) => {
                          const st = e.target.value;
                          setPortalState(st);
                          const first = allDistricts.find((d) => d.stateCode === st);
                          const nextDist = first?.districtCode ?? portalDistrict;
                          setPortalDistrict(nextDist);
                          syncSuggestedCredential(portalRole, st, nextDist);
                        }}
                        className="rounded-lg border border-jm-border bg-jm-surface px-2.5 py-1.5 text-xs"
                      >
                        {INDIA_STATES_AND_UTS.map((s) => (
                          <option key={s.code} value={s.code}>
                            {s.name} ({s.code})
                          </option>
                        ))}
                      </select>

                      {portalRole === 'DISTRICT_HOSPITAL' && (
                        <select
                          value={portalDistrict}
                          onChange={(e) => {
                            setPortalDistrict(e.target.value);
                            syncSuggestedCredential(portalRole, portalState, e.target.value);
                          }}
                          className="rounded-lg border border-jm-border bg-jm-surface px-2.5 py-1.5 text-xs"
                        >
                          {portalDistricts.map((d) => (
                            <option key={d.districtCode} value={d.districtCode}>
                              {d.districtName}
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                  )}

                  <input
                    required
                    value={credentialId}
                    onChange={(e) => setCredentialId(e.target.value)}
                    placeholder="Official Credential ID (e.g. HOSP-JH-RANCHI, STATE-MH, MOHFW-CENTRAL-IN)"
                    className="w-full rounded-lg border border-jm-border bg-jm-surface px-3 py-2 font-mono text-xs"
                  />
                  <input
                    type="password"
                    required
                    value={portalPassword}
                    onChange={(e) => setPortalPassword(e.target.value)}
                    className="w-full rounded-lg border border-jm-border bg-jm-surface px-3 py-2 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-lg bg-jm-brand py-2 text-xs font-semibold text-white"
                  >
                    Sign In to {portalRole.replace(/_/g, ' ')}
                  </button>
                </form>
              )}

              {tab === 'EMAIL' && (
                <form onSubmit={handleEmailSubmit} className="space-y-2.5">
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => setEmailMode(emailMode === 'login' ? 'register' : 'login')}
                      className="text-xs font-semibold text-jm-brand hover:underline"
                    >
                      {emailMode === 'login' ? 'Register Citizen Account' : 'Back to Sign In'}
                    </button>
                  </div>
                  {emailMode === 'register' && (
                    <input
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Full Name"
                      className="w-full rounded-lg border border-jm-border bg-jm-surface px-3 py-1.5 text-xs"
                    />
                  )}
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className="w-full rounded-lg border border-jm-border bg-jm-surface px-3 py-1.5 text-xs"
                  />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full rounded-lg border border-jm-border bg-jm-surface px-3 py-1.5 text-xs"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-lg bg-jm-brand py-2 text-xs font-semibold text-white"
                  >
                    {emailMode === 'login' ? 'Sign In' : 'Register Citizen'}
                  </button>
                </form>
              )}

              {error && (
                <div className="mt-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-500">
                  {error}
                </div>
              )}
            </>
          )}

          {process.env.NEXT_PUBLIC_SHOW_DEMO_BANNER !== 'false' && (
            <div className="mt-4 border-t border-jm-border pt-3">
              <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-purple-500">
                Development Demo Quick-Switch (All Roles)
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.label}
                    type="button"
                    disabled={loading}
                    onClick={() => void quickDemoSignIn(acc.email, acc.portalHref)}
                    className="rounded-md border border-jm-border bg-jm-surface px-2 py-1 text-[11px] font-medium hover:border-jm-brand hover:text-jm-brand"
                  >
                    {acc.label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      <section>
        <h2 className="mb-4 text-lg font-bold">Integrated National &amp; Local Portals</h2>
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {PORTALS.map((p) => {
            const Icon = p.icon;
            return (
              <Link
                key={p.href}
                href={p.href}
                className="group flex flex-col justify-between rounded-2xl border border-jm-border bg-jm-surface p-5 transition hover:border-jm-brand"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="rounded-xl border border-jm-border bg-jm-elevated p-2.5">
                      <Icon className={`h-5 w-5 ${p.accent}`} />
                    </div>
                    <span className="rounded bg-jm-elevated px-2 py-0.5 font-mono text-[10px] font-semibold text-jm-muted">
                      {p.role}
                    </span>
                  </div>
                  <h3 className="mt-4 text-base font-bold group-hover:text-jm-brand">{p.title}</h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-jm-muted">{p.desc}</p>
                </div>
                <div className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-jm-brand">
                  Open Portal <ArrowRight className="h-3.5 w-3.5 transition group-hover:translate-x-0.5" />
                </div>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
