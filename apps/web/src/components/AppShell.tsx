'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  BarChart3,
  Cpu,
  ExternalLink,
  Github,
  HeartPulse,
  LogOut,
  Moon,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Wifi,
  WifiOff,
} from 'lucide-react';
import { useAppContext } from './ThemeAndSessionContext';

export const REPO_URL = 'https://github.com/mildfriend3-blip/jeevmesh';
export const DOCS_URL = `${REPO_URL}#readme`;
const API_ORIGIN = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/+$/, '');
export const API_HEALTH_URL = `${API_ORIGIN}/health`;

const NAV_ITEMS = [
  { href: '/', label: 'Overview', icon: Activity },
  { href: '/citizen', label: 'Citizen Sentinel', icon: ShieldAlert },
  { href: '/responder', label: 'Responder Mesh', icon: Radio },
  { href: '/command', label: 'Emergency Command', icon: ShieldCheck },
  { href: '/governance', label: 'IoT & Governance', icon: Cpu },
  { href: '/analytics', label: 'Health Analytics', icon: BarChart3 },
];

/** `/citizen/` and `/citizen` are the same page; the static export uses the former. */
function normalisePath(path: string): string {
  if (path.length > 1 && path.endsWith('/')) return path.slice(0, -1);
  return path || '/';
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const rawPathname = usePathname();
  const pathname = normalisePath(rawPathname ?? '/');
  const {
    theme,
    toggleTheme,
    user,
    logout,
    simulateOffline,
    setSimulateOffline,
    isEffectivelyOffline,
    localIncidents,
    syncPendingQueue,
    syncing,
  } = useAppContext();

  const queuedCount = localIncidents.filter(
    (i) => i.deliveryState === 'QUEUED' || i.deliveryState === 'DELIVERY_UNKNOWN'
  ).length;

  return (
    <div className="min-h-screen bg-jm-bg text-jm-text">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-jm-brand focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>

      <header className="sticky top-0 z-30 border-b border-jm-border bg-jm-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="flex items-center gap-3" aria-label="JeevMesh home">
            <img
              src="/brand/jeevmesh-icon.svg"
              alt=""
              width={36}
              height={36}
              className="h-9 w-9 rounded-xl shadow-sm"
            />
            <div>
              <div className="text-base font-bold tracking-tight">JeevMesh</div>
              <div className="text-[11px] font-medium text-jm-brand">
                Local Response · Connected Care · Even Offline
              </div>
            </div>
          </Link>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setSimulateOffline(!simulateOffline)}
              aria-pressed={simulateOffline}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                isEffectivelyOffline
                  ? 'border-amber-500/40 bg-amber-500/15 text-amber-600 dark:text-amber-300'
                  : 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              }`}
              title="Toggle offline simulation to test local-first emergency vault"
            >
              {isEffectivelyOffline ? <WifiOff className="h-3.5 w-3.5" /> : <Wifi className="h-3.5 w-3.5" />}
              {simulateOffline ? 'Offline Mode (Simulated)' : isEffectivelyOffline ? 'Offline' : 'Online'}
            </button>

            {queuedCount > 0 && (
              <button
                type="button"
                onClick={() => void syncPendingQueue()}
                disabled={isEffectivelyOffline || syncing}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-700 dark:text-amber-300 disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${syncing ? 'animate-spin' : ''}`} />
                {queuedCount} Queued
              </button>
            )}

            <a
              href={REPO_URL}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1.5 rounded-lg border border-jm-border bg-jm-elevated px-3 py-1.5 text-xs font-semibold text-jm-muted hover:text-jm-text"
              title="Source code on GitHub"
            >
              <Github className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Source</span>
            </a>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
              className="rounded-lg border border-jm-border bg-jm-elevated p-2 text-jm-muted hover:text-jm-text"
            >
              {theme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>

            {user ? (
              <div className="flex items-center gap-2 rounded-lg border border-jm-border bg-jm-elevated px-3 py-1.5 text-xs">
                <span className="font-semibold">{user.fullName}</span>
                <span className="rounded bg-jm-brand/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-jm-brand">
                  {user.role}
                </span>
                <button
                  type="button"
                  onClick={logout}
                  className="ml-1 text-jm-muted hover:text-jm-sos"
                  title="Sign out"
                  aria-label="Sign out"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <Link
                href="/"
                className="rounded-lg bg-jm-brand px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90"
              >
                Sign In
              </Link>
            )}
          </div>
        </div>

        <nav aria-label="Portals" className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 pb-2">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jm-brand ${
                  active
                    ? 'bg-jm-brand text-white shadow-sm'
                    : 'text-jm-muted hover:bg-jm-elevated hover:text-jm-text'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <main id="main-content" className="mx-auto max-w-7xl px-4 py-6">
        {children}
      </main>

      <footer className="mt-12 border-t border-jm-border bg-jm-surface">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 py-8 text-xs text-jm-muted sm:grid-cols-3">
          <div>
            <div className="mb-2 flex items-center gap-2 text-sm font-bold text-jm-text">
              <HeartPulse className="h-4 w-4 text-jm-brand" />
              JeevMesh
            </div>
            <p className="leading-relaxed">
              Offline-first emergency response, ERSS-112 integration and privacy-preserving
              personal safety. Demonstration deployment with synthetic data.
            </p>
          </div>

          <div>
            <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-jm-brand">
              Portals
            </div>
            <ul className="space-y-1">
              {NAV_ITEMS.map((item) => (
                <li key={item.href}>
                  <Link href={item.href} className="hover:text-jm-text">
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-jm-brand">
              Project
            </div>
            <ul className="space-y-1">
              <li>
                <a className="inline-flex items-center gap-1 hover:text-jm-text" href={REPO_URL} target="_blank" rel="noreferrer noopener">
                  <Github className="h-3 w-3" /> Source on GitHub
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </li>
              <li>
                <a className="inline-flex items-center gap-1 hover:text-jm-text" href={DOCS_URL} target="_blank" rel="noreferrer noopener">
                  Architecture &amp; docs <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </li>
              <li>
                <a className="inline-flex items-center gap-1 hover:text-jm-text" href={API_HEALTH_URL} target="_blank" rel="noreferrer noopener">
                  API health <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </li>
              <li>
                <a className="hover:text-jm-text" href="tel:112">
                  Emergency: dial 112
                </a>
              </li>
            </ul>
          </div>
        </div>
        <div className="border-t border-jm-border px-4 py-4 text-center text-[11px] text-jm-muted">
          JeevMesh v0.1.0 · MIT licensed · Not a substitute for calling 112
        </div>
      </footer>
    </div>
  );
}
