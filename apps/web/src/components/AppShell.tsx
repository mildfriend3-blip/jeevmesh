'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Activity,
  BarChart3,
  Cpu,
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

const NAV_ITEMS = [
  { href: '/', label: 'Overview', icon: Activity },
  { href: '/citizen', label: 'Citizen Sentinel', icon: ShieldAlert },
  { href: '/responder', label: 'Responder Mesh', icon: Radio },
  { href: '/command', label: 'Emergency Command', icon: ShieldCheck },
  { href: '/governance', label: 'IoT & Governance', icon: Cpu },
  { href: '/analytics', label: 'Health Analytics', icon: BarChart3 },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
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
      <header className="sticky top-0 z-30 border-b border-jm-border bg-jm-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3">
          <Link href="/" className="flex items-center gap-3">
            <img
              src="/brand/jeevmesh-icon.svg"
              alt="JeevMesh"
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

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Toggle theme"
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

        <nav className="mx-auto flex max-w-7xl gap-1 overflow-x-auto px-4 pb-2">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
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

      <main className="mx-auto max-w-7xl px-4 py-6">{children}</main>
    </div>
  );
}
