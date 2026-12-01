'use client';

import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity,
  ArrowRight,
  Info,
  BarChart3,
  Building2,
  Cpu,
  Eye,
  EyeOff,
  HeartPulse,
  Lock,
  Mic,
  PhoneCall,
  Radio,
  ShieldAlert,
  ShieldCheck,
  Stethoscope,
  UserCheck,
} from 'lucide-react';
import {
  INDIA_STATES_AND_UTS,
  getAllDistrictEntries,
} from '@jeevmesh/shared';
import { apiRequest, type AuthUser } from '@/lib/api';
import { useAppContext } from '@/components/ThemeAndSessionContext';

type LoginTab =
  | 'CITIZEN_OTP'
  | 'DOCTOR'
  | 'HEALTH_WORKER'
  | 'AMBULANCE'
  | 'FACILITY_HOSPITAL'
  | 'MINISTRY';

function PasswordInput({
  value,
  onChange,
  placeholder = 'Password',
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="relative">
      <input
        type={visible ? 'text' : 'password'}
        required
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="w-full rounded-lg border border-jm-border bg-jm-surface py-2 pl-3 pr-9 text-xs"
      />
      <button
        type="button"
        onClick={() => setVisible((v) => !v)}
        aria-label={visible ? 'Hide password' : 'Show password'}
        title={visible ? 'Hide password' : 'Show password'}
        className="absolute inset-y-0 right-0 flex items-center px-2.5 text-jm-muted hover:text-jm-text"
      >
        {visible ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
      </button>
    </div>
  );
}

const PORTALS = [
  {
    href: '/citizen',
    title: 'Citizen Sentinel & Women Safety',
    role: 'CITIZEN (Aadhaar / ABHA)',
    desc: 'Real-time GPS + 112 SOS, 30s heartbeat self-check monitoring, "Durga Maa Bachav" (3x) voice distress trigger, and offline encrypted vault.',
    icon: ShieldAlert,
    accent: 'text-red-500',
  },
  {
    href: '/responder',
    title: 'Doctor, Health Worker & 112 Ambulance Mesh',
    role: 'DOCTOR / HEALTH_WORKER / AMBULANCE / PHC',
    desc: 'District-scoped triage for NMC-verified doctors, trained ASHA/first-aid personnel, 112 ambulance units, and PHCs.',
    icon: Radio,
    accent: 'text-teal-500',
  },
  {
    href: '/command',
    title: 'District Hospital & Ministry Command',
    role: 'DISTRICT_HOSPITAL / STATE / CENTRAL',
    desc: 'Interactive OpenStreetMap/PostGIS GPS map, clickable 791 districts, State/UT Ministry view, and Central Ministry national command.',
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
  const { user, setSession, logout } = useAppContext();

  const allDistricts = useMemo(() => getAllDistrictEntries(), []);
  const [tab, setTab] = useState<LoginTab>('CITIZEN_OTP');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  // Citizen Aadhaar / ABHA OTP state
  const [idType, setIdType] = useState<'AADHAAR' | 'ABHA'>('AADHAAR');
  const [identifier, setIdentifier] = useState('');
  const [citizenName, setCitizenName] = useState('');
  const [selectedState, setSelectedState] = useState('JH');
  const [selectedDistrict, setSelectedDistrict] = useState('JH-RANCHI');
  const [otpChallengeId, setOtpChallengeId] = useState<string | null>(null);
  const [sandboxOtpHint, setSandboxOtpHint] = useState<string | null>(null);
  const [otpCode, setOtpCode] = useState('');

  // Doctor NMC License state
  const [licenseId, setLicenseId] = useState('');
  const [docPassword, setDocPassword] = useState('');

  // Role-specific Portal state
  const [portalState, setPortalState] = useState('JH');
  const [portalDistrict, setPortalDistrict] = useState('JH-RANCHI');
  const [facilityRole, setFacilityRole] = useState<'DISTRICT_HOSPITAL' | 'HEALTH_CENTRE'>('DISTRICT_HOSPITAL');
  const [ministryRole, setMinistryRole] = useState<'STATE_MINISTRY' | 'CENTRAL_MINISTRY'>('STATE_MINISTRY');
  const [credentialId, setCredentialId] = useState('');
  const [portalPassword, setPortalPassword] = useState('');

  const citizenDistricts = useMemo(
    () => allDistricts.filter((d) => d.stateCode === selectedState),
    [allDistricts, selectedState]
  );
  const portalDistricts = useMemo(
    () => allDistricts.filter((d) => d.stateCode === portalState),
    [allDistricts, portalState]
  );

  function selectTab(next: LoginTab) {
    setTab(next);
    setError(null);
    if (next === 'HEALTH_WORKER') setCredentialId(`HW-${portalDistrict}`);
    else if (next === 'AMBULANCE') setCredentialId(`AMB-${portalDistrict}`);
    else if (next === 'FACILITY_HOSPITAL') {
      setCredentialId(`${facilityRole === 'DISTRICT_HOSPITAL' ? 'HOSP' : 'PHC'}-${portalDistrict}`);
    } else if (next === 'MINISTRY') {
      setCredentialId(ministryRole === 'CENTRAL_MINISTRY' ? 'MOHFW-CENTRAL-IN' : `STATE-${portalState}`);
    }
  }

  async function handleRequestOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ challengeId: string; sandboxOtpHint?: string }>(
        '/api/v1/auth/citizen/otp/request',
        {
          method: 'POST',
          body: {
            idType,
            identifier,
            stateCode: selectedState,
            districtCode: selectedDistrict,
            fullName: citizenName || undefined,
          },
        }
      );
      setOtpChallengeId(res.challengeId);
      setSandboxOtpHint(res.sandboxOtpHint ?? null);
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
      setError(err instanceof Error ? err.message : 'Doctor license verification failed');
    } finally {
      setLoading(false);
    }
  }

  async function handleSpecializedLogin(
    e: React.FormEvent,
    role:
      | 'HEALTH_WORKER'
      | 'AMBULANCE_OPERATOR'
      | 'HEALTH_CENTRE'
      | 'DISTRICT_HOSPITAL'
      | 'STATE_MINISTRY'
      | 'CENTRAL_MINISTRY',
    redirectHref: string
  ) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiRequest<{ user: AuthUser; accessToken: string }>(
        '/api/v1/auth/portal/login',
        {
          method: 'POST',
          body: { role, credentialId, password: portalPassword },
        }
      );
      setSession(res.user, res.accessToken);
      router.push(redirectHref);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Portal sign in failed');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="space-y-8">
      <div
        role="note"
        className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-800 dark:text-amber-200"
      >
        <Info className="h-3.5 w-3.5 shrink-0" />
        <strong>Demonstration deployment.</strong>
        <span>
          All records are synthetic, no government gateway is connected (ERSS-112 runs in
          sandbox mode), and the demo credentials are published in the{' '}
          <a
            className="font-semibold underline"
            href="https://github.com/mildfriend3-blip/jeevmesh#role-specific-login-ids--passwords-all-india"
            target="_blank"
            rel="noreferrer noopener"
          >
            repository README
          </a>
          . In a real emergency, call 112.
        </span>
      </div>

      <section className="grid gap-6 rounded-2xl border border-jm-border bg-jm-surface p-6 lg:grid-cols-12">
        <div className="space-y-4 lg:col-span-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-jm-brand/30 bg-jm-brand/10 px-3 py-1 text-xs font-semibold text-jm-brand">
              <Activity className="h-3.5 w-3.5" />
              PostGIS &amp; Live GPS Emergency Grid
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-red-500/30 bg-red-500/10 px-3 py-1 text-xs font-semibold text-red-500">
              <PhoneCall className="h-3.5 w-3.5" />
              ERSS-112 Connected
            </span>
          </div>

          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Local Response. Connected Care. Even Offline.
          </h1>
          <p className="text-sm leading-relaxed text-jm-muted">
            Designed for rapid real-world emergencies: automatic <strong>30-second heartbeat monitoring</strong>{' '}
            with user self-check cancellation, <strong>Women&apos;s Safety Voice Trigger (&ldquo;Durga Maa Bachav&rdquo; 3&times;)</strong>,
            and strict role-isolated portals across <strong>28 States, 8 Union Territories, and {allDistricts.length} Districts</strong>.
          </p>

          <div className="grid gap-3 pt-1 sm:grid-cols-3">
            <div className="rounded-xl border border-jm-border bg-jm-elevated p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-rose-500">
                <HeartPulse className="h-3.5 w-3.5" /> 30s Pulse Self-Check
              </div>
              <div className="mt-1 text-xs text-jm-muted">
                Alerts you first; stays silent if you confirm you&apos;re okay. Escalates if unresponsive.
              </div>
            </div>
            <div className="rounded-xl border border-jm-border bg-jm-elevated p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-purple-400">
                <Mic className="h-3.5 w-3.5" /> Durga Maa Bachav (3&times;)
              </div>
              <div className="mt-1 text-xs text-jm-muted">
                Hands-free women&apos;s safety voice trigger dispatches SOS + live GPS immediately.
              </div>
            </div>
            <div className="rounded-xl border border-jm-border bg-jm-elevated p-3">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-jm-brand">
                <Building2 className="h-3.5 w-3.5" /> Strict Geo Isolation
              </div>
              <div className="mt-1 text-xs text-jm-muted">
                District Hospital &rarr; State/UT Ministry &rarr; Central Ministry clearance.
              </div>
            </div>
          </div>
        </div>

        {/* Dedicated Role-Specific Login Console (No Quick-Demo Clutter) */}
        <div className="rounded-xl border border-jm-border bg-jm-elevated p-5 lg:col-span-6">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Lock className="h-4 w-4 text-jm-brand" />
              {user ? 'Signed In Session' : 'Sign In by Role'}
            </div>
            {user && (
              <button
                type="button"
                onClick={logout}
                className="text-xs font-semibold text-red-500 hover:underline"
              >
                Switch Account / Sign Out
              </button>
            )}
          </div>

          {user ? (
            <div className="space-y-3 text-sm">
              <div className="rounded-lg border border-jm-border bg-jm-surface p-4">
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
              <div className="flex flex-wrap gap-2">
                <Link
                  href="/citizen"
                  className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white"
                >
                  Open Citizen Sentinel &amp; SOS
                </Link>
                {user.role !== 'CITIZEN' && (
                  <Link
                    href={
                      ['DISTRICT_HOSPITAL', 'STATE_MINISTRY', 'CENTRAL_MINISTRY', 'COMMANDER'].includes(
                        user.role
                      )
                        ? '/command'
                        : '/responder'
                    }
                    className="rounded-lg bg-jm-brand px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    Open Authorized Operations Portal
                  </Link>
                )}
              </div>
            </div>
          ) : (
            <>
              <div className="mb-3 grid grid-cols-2 gap-1 rounded-lg border border-jm-border bg-jm-surface p-1 text-[11px] font-semibold sm:grid-cols-3">
                <button
                  type="button"
                  onClick={() => selectTab('CITIZEN_OTP')}
                  className={`rounded-md px-2 py-1.5 ${tab === 'CITIZEN_OTP' ? 'bg-jm-brand text-white' : 'text-jm-muted hover:text-jm-text'}`}
                >
                  Citizen (Aadhaar/ABHA)
                </button>
                <button
                  type="button"
                  onClick={() => selectTab('DOCTOR')}
                  className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 ${tab === 'DOCTOR' ? 'bg-jm-brand text-white' : 'text-jm-muted hover:text-jm-text'}`}
                >
                  <Stethoscope className="h-3 w-3" /> Doctor (NMC)
                </button>
                <button
                  type="button"
                  onClick={() => selectTab('HEALTH_WORKER')}
                  className={`inline-flex items-center justify-center gap-1 rounded-md px-2 py-1.5 ${tab === 'HEALTH_WORKER' ? 'bg-jm-brand text-white' : 'text-jm-muted hover:text-jm-text'}`}
                >
                  <UserCheck className="h-3 w-3" /> Health Worker
                </button>
                <button
                  type="button"
                  onClick={() => selectTab('AMBULANCE')}
                  className={`rounded-md px-2 py-1.5 ${tab === 'AMBULANCE' ? 'bg-jm-brand text-white' : 'text-jm-muted hover:text-jm-text'}`}
                >
                  112 Ambulance
                </button>
                <button
                  type="button"
                  onClick={() => selectTab('FACILITY_HOSPITAL')}
                  className={`rounded-md px-2 py-1.5 ${tab === 'FACILITY_HOSPITAL' ? 'bg-jm-brand text-white' : 'text-jm-muted hover:text-jm-text'}`}
                >
                  PHC / District Hosp
                </button>
                <button
                  type="button"
                  onClick={() => selectTab('MINISTRY')}
                  className={`rounded-md px-2 py-1.5 ${tab === 'MINISTRY' ? 'bg-jm-brand text-white' : 'text-jm-muted hover:text-jm-text'}`}
                >
                  State / Central Ministry
                </button>
              </div>

              {tab === 'CITIZEN_OTP' && (
                <div className="space-y-2.5">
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
                          placeholder="Your Full Name"
                          className="rounded-lg border border-jm-border bg-jm-surface px-3 py-1.5 text-xs"
                        />
                      </div>
                      <input
                        required
                        value={identifier}
                        onChange={(e) => setIdentifier(e.target.value)}
                        placeholder={
                          idType === 'AADHAAR'
                            ? 'Enter 12-digit Aadhaar (e.g. 412398765432)'
                            : 'Enter 14-digit ABHA ID'
                        }
                        className="w-full rounded-lg border border-jm-border bg-jm-surface px-3 py-2 font-mono text-xs"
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
                        className="w-full rounded-lg bg-jm-brand py-2 text-xs font-semibold text-white hover:opacity-90"
                      >
                        Request Aadhaar / ABHA OTP
                      </button>
                    </form>
                  ) : (
                    <form onSubmit={handleVerifyOtp} className="space-y-2.5">
                      {sandboxOtpHint ? (
                        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-xs">
                          <strong>Sandbox Verification OTP:</strong>{' '}
                          <span className="font-mono font-bold">{sandboxOtpHint}</span>
                          <div className="mt-1 text-[11px] text-amber-700 dark:text-amber-200">
                            Demo deployment only — the API returned this code because
                            ALLOW_SANDBOX_OTP_RETURN is enabled. Never enable it on a real
                            deployment.
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-lg border border-jm-border bg-jm-surface px-3 py-2 text-xs text-jm-muted">
                          No SMS gateway is connected to this deployment, so the code is not
                          shown here. Use a portal credential to sign in, or ask the operator
                          for the sandbox OTP.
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
                          Verify OTP &amp; Continue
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
                    Verified against the Government Medical Council Registry (e.g.{' '}
                    <span className="font-mono">NMC-JH-2026-1042</span>).
                  </div>
                  <input
                    required
                    value={licenseId}
                    onChange={(e) => setLicenseId(e.target.value)}
                    placeholder="Doctor Government License / NMC ID"
                    className="w-full rounded-lg border border-jm-border bg-jm-surface px-3 py-2 font-mono text-xs"
                  />
                  <PasswordInput
                    value={docPassword}
                    onChange={setDocPassword}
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

              {(tab === 'HEALTH_WORKER' || tab === 'AMBULANCE' || tab === 'FACILITY_HOSPITAL') && (
                <form
                  onSubmit={(e) =>
                    handleSpecializedLogin(
                      e,
                      tab === 'HEALTH_WORKER'
                        ? 'HEALTH_WORKER'
                        : tab === 'AMBULANCE'
                          ? 'AMBULANCE_OPERATOR'
                          : facilityRole,
                      tab === 'FACILITY_HOSPITAL' && facilityRole === 'DISTRICT_HOSPITAL'
                        ? '/command'
                        : '/responder'
                    )
                  }
                  className="space-y-2.5"
                >
                  {tab === 'FACILITY_HOSPITAL' && (
                    <select
                      value={facilityRole}
                      onChange={(e) => {
                        const r = e.target.value as 'DISTRICT_HOSPITAL' | 'HEALTH_CENTRE';
                        setFacilityRole(r);
                        setCredentialId(`${r === 'DISTRICT_HOSPITAL' ? 'HOSP' : 'PHC'}-${portalDistrict}`);
                      }}
                      className="w-full rounded-lg border border-jm-border bg-jm-surface px-3 py-1.5 text-xs font-semibold"
                    >
                      <option value="DISTRICT_HOSPITAL">District Hospital (District-Only Scope)</option>
                      <option value="HEALTH_CENTRE">Health Centre — PHC / CHC</option>
                    </select>
                  )}

                  <div className="grid gap-2 sm:grid-cols-2">
                    <select
                      value={portalState}
                      onChange={(e) => {
                        const st = e.target.value;
                        setPortalState(st);
                        const first = allDistricts.find((d) => d.stateCode === st);
                        const nextDist = first?.districtCode ?? portalDistrict;
                        setPortalDistrict(nextDist);
                        const prefix =
                          tab === 'HEALTH_WORKER'
                            ? 'HW'
                            : tab === 'AMBULANCE'
                              ? 'AMB'
                              : facilityRole === 'DISTRICT_HOSPITAL'
                                ? 'HOSP'
                                : 'PHC';
                        setCredentialId(`${prefix}-${nextDist}`);
                      }}
                      className="rounded-lg border border-jm-border bg-jm-surface px-2.5 py-1.5 text-xs"
                    >
                      {INDIA_STATES_AND_UTS.map((s) => (
                        <option key={s.code} value={s.code}>
                          {s.name} ({s.code})
                        </option>
                      ))}
                    </select>
                    <select
                      value={portalDistrict}
                      onChange={(e) => {
                        const dist = e.target.value;
                        setPortalDistrict(dist);
                        const prefix =
                          tab === 'HEALTH_WORKER'
                            ? 'HW'
                            : tab === 'AMBULANCE'
                              ? 'AMB'
                              : facilityRole === 'DISTRICT_HOSPITAL'
                                ? 'HOSP'
                                : 'PHC';
                        setCredentialId(`${prefix}-${dist}`);
                      }}
                      className="rounded-lg border border-jm-border bg-jm-surface px-2.5 py-1.5 text-xs"
                    >
                      {portalDistricts.map((d) => (
                        <option key={d.districtCode} value={d.districtCode}>
                          {d.districtName}
                        </option>
                      ))}
                    </select>
                  </div>

                  <input
                    required
                    value={credentialId}
                    onChange={(e) => setCredentialId(e.target.value)}
                    placeholder="Official District Credential ID"
                    className="w-full rounded-lg border border-jm-border bg-jm-surface px-3 py-2 font-mono text-xs"
                  />
                  <PasswordInput
                    value={portalPassword}
                    onChange={setPortalPassword}
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-lg bg-jm-brand py-2 text-xs font-semibold text-white"
                  >
                    Sign In
                  </button>
                </form>
              )}

              {tab === 'MINISTRY' && (
                <form
                  onSubmit={(e) => handleSpecializedLogin(e, ministryRole, '/command')}
                  className="space-y-2.5"
                >
                  <select
                    value={ministryRole}
                    onChange={(e) => {
                      const r = e.target.value as 'STATE_MINISTRY' | 'CENTRAL_MINISTRY';
                      setMinistryRole(r);
                      setCredentialId(r === 'CENTRAL_MINISTRY' ? 'MOHFW-CENTRAL-IN' : `STATE-${portalState}`);
                    }}
                    className="w-full rounded-lg border border-jm-border bg-jm-surface px-3 py-1.5 text-xs font-semibold"
                  >
                    <option value="STATE_MINISTRY">State / UT Ministry of Health (State-Only Scope)</option>
                    <option value="CENTRAL_MINISTRY">Central Ministry of Health (All-India Scope)</option>
                  </select>

                  {ministryRole === 'STATE_MINISTRY' && (
                    <select
                      value={portalState}
                      onChange={(e) => {
                        setPortalState(e.target.value);
                        setCredentialId(`STATE-${e.target.value}`);
                      }}
                      className="w-full rounded-lg border border-jm-border bg-jm-surface px-2.5 py-1.5 text-xs"
                    >
                      {INDIA_STATES_AND_UTS.map((s) => (
                        <option key={s.code} value={s.code}>
                          {s.name} ({s.code})
                        </option>
                      ))}
                    </select>
                  )}

                  <input
                    required
                    value={credentialId}
                    onChange={(e) => setCredentialId(e.target.value)}
                    placeholder="Ministry Credential ID (e.g. STATE-JH or MOHFW-CENTRAL-IN)"
                    className="w-full rounded-lg border border-jm-border bg-jm-surface px-3 py-2 font-mono text-xs"
                  />
                  <PasswordInput
                    value={portalPassword}
                    onChange={setPortalPassword}
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full rounded-lg bg-jm-brand py-2 text-xs font-semibold text-white"
                  >
                    Sign In to {ministryRole === 'CENTRAL_MINISTRY' ? 'Central Ministry' : 'State Ministry'}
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
