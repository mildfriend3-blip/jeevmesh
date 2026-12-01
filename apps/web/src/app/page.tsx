'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Cpu,
  Lock,
  Radio,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { apiRequest, DEMO_ACCOUNTS, type AuthUser } from '@/lib/api';
import { useAppContext } from '@/components/ThemeAndSessionContext';

const PORTALS = [
  {
    href: '/citizen',
    title: 'Citizen Sentinel',
    role: 'CITIZEN',
    desc: 'Manual SOS independent of AI, encrypted offline profile, consent-gated GPS, contacts, and truthful delivery state queue.',
    icon: ShieldAlert,
    accent: 'text-red-500',
  },
  {
    href: '/responder',
    title: 'Responder Mesh',
    role: 'RESPONDER',
    desc: 'Incoming incident triage, unit availability toggle, acknowledgement receipts, and field status updates.',
    icon: Radio,
    accent: 'text-teal-500',
  },
  {
    href: '/command',
    title: 'Emergency Command',
    role: 'COMMANDER',
    desc: 'Central incident command, responder allocation, priority overrides, tactical sector plot, and link telemetry.',
    icon: ShieldCheck,
    accent: 'text-sky-500',
  },
  {
    href: '/governance',
    title: 'IoT & Privacy Governance',
    role: 'GOVERNANCE_ADMIN',
    desc: 'ESP32-S3 & sensor fleet health, permission monitoring, retention policy controls, and immutable audit logs.',
    icon: Cpu,
    accent: 'text-amber-500',
  },
  {
    href: '/analytics',
    title: 'Public Health Analytics',
    role: 'HEALTH_ANALYST',
    desc: 'K-anonymous (k=3) regional incident trends, response latency metrics, and institution reporting without PII.',
    icon: BarChart3,
    accent: 'text-emerald-500',
  },
];

export default function HomePage() {
  const router = useRouter();
  const { user, setSession } = useAppContext();
  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [email, setEmail] = useState('citizen@demo.jeevmesh.local');
  const [password, setPassword] = useState('JeevMeshDemo!2026');
  const [fullName, setFullName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === 'login') {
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
        <div className="space-y-4 lg:col-span-7">
          <div className="inline-flex items-center gap-2 rounded-full border border-jm-brand/30 bg-jm-brand/10 px-3 py-1 text-xs font-semibold text-jm-brand">
            <Activity className="h-3.5 w-3.5" />
            Offline-First Emergency Response Architecture
          </div>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Local Response. Connected Care. Even Offline.
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-jm-muted">
            JeevMesh pairs an AES-256-GCM encrypted browser &amp; Android local vault with bounded-hop BLE
            forwarding, single-segment SMS fallback, and five role-isolated operational portals. Delivery
            states stay strictly truthful—never claiming confirmed delivery without an explicit server or
            responder acknowledgement.
          </p>

          <div className="grid gap-3 pt-2 sm:grid-cols-3">
            <div className="rounded-xl border border-jm-border bg-jm-elevated p-3">
              <div className="text-xs font-semibold text-jm-brand">Zero-Trust Offline Vault</div>
              <div className="mt-1 text-xs text-jm-muted">
                AES-256-GCM IndexedDB queue persists SOS records across reloads &amp; outages.
              </div>
            </div>
            <div className="rounded-xl border border-jm-border bg-jm-elevated p-3">
              <div className="text-xs font-semibold text-jm-brand">Manual SOS First</div>
              <div className="mt-1 text-xs text-jm-muted">
                Manual emergency triggers operate independently of edge sensor inference.
              </div>
            </div>
            <div className="rounded-xl border border-jm-border bg-jm-elevated p-3">
              <div className="text-xs font-semibold text-jm-brand">Explicit Provenance</div>
              <div className="mt-1 text-xs text-jm-muted">
                Every record tags LIVE_VERIFIED, LOCAL_DEVICE, or SIMULATED_DEMO transparently.
              </div>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-jm-border bg-jm-elevated p-5 lg:col-span-5">
          <div className="mb-4 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Lock className="h-4 w-4 text-jm-brand" />
              {user ? 'Active Session' : mode === 'login' ? 'Portal Sign In' : 'Citizen Registration'}
            </div>
            {!user && (
              <button
                type="button"
                onClick={() => setMode(mode === 'login' ? 'register' : 'login')}
                className="text-xs font-semibold text-jm-brand hover:underline"
              >
                {mode === 'login' ? 'Create Citizen Account' : 'Back to Sign In'}
              </button>
            )}
          </div>

          {user ? (
            <div className="space-y-3 text-sm">
              <div className="rounded-lg border border-jm-border bg-jm-surface p-3">
                <div className="font-semibold">{user.fullName}</div>
                <div className="text-xs text-jm-muted">{user.email}</div>
                <div className="mt-2 inline-block rounded bg-jm-brand/15 px-2 py-0.5 font-mono text-xs font-bold text-jm-brand">
                  Role: {user.role} · Tenant: {user.tenantId}
                </div>
              </div>
              <p className="text-xs text-jm-muted">
                Select a portal below or switch to a development demo role to inspect another interface.
              </p>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-3">
              {mode === 'register' && (
                <div>
                  <label className="mb-1 block text-xs font-medium text-jm-muted">Full Name</label>
                  <input
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Citizen Full Name"
                    className="w-full rounded-lg border border-jm-border bg-jm-surface px-3 py-2 text-sm outline-none focus:border-jm-brand"
                  />
                </div>
              )}
              <div>
                <label className="mb-1 block text-xs font-medium text-jm-muted">Email</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-jm-border bg-jm-surface px-3 py-2 text-sm outline-none focus:border-jm-brand"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-jm-muted">Password</label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-jm-border bg-jm-surface px-3 py-2 text-sm outline-none focus:border-jm-brand"
                />
              </div>
              {error && (
                <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-500">
                  {error}
                </div>
              )}
              <button
                type="submit"
                disabled={loading}
                className="w-full rounded-lg bg-jm-brand py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                {loading ? 'Authenticating...' : mode === 'login' ? 'Sign In' : 'Register Citizen'}
              </button>
            </form>
          )}

          {process.env.NEXT_PUBLIC_SHOW_DEMO_BANNER !== 'false' && (
            <div className="mt-4 border-t border-jm-border pt-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-bold uppercase tracking-wider text-purple-500">
                  Development Demo Accounts (Non-Production)
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {DEMO_ACCOUNTS.map((acc) => (
                  <button
                    key={acc.role}
                    type="button"
                    disabled={loading}
                    onClick={() => void quickDemoSignIn(acc.email, acc.portalHref)}
                    className="rounded-md border border-jm-border bg-jm-surface px-2.5 py-1 text-[11px] font-medium hover:border-jm-brand hover:text-jm-brand"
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
        <h2 className="mb-4 text-lg font-bold">Five Integrated Portals</h2>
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
                  <div className="flex items-center justify-between">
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
