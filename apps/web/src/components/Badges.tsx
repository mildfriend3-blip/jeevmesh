import React from 'react';
import type {
  AlarmVerificationState,
  DataProvenance,
  DeliveryState,
  IncidentLifecycleState,
  IncidentSeverity,
} from '@jeevmesh/shared';

export function DeliveryStateBadge({ state }: { state: DeliveryState }) {
  const styles: Record<DeliveryState, string> = {
    CREATED_LOCAL: 'bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-400/30',
    QUEUED: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    SENDING: 'bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30',
    SENT: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
    DELIVERED_CONFIRMED: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    DELIVERY_UNKNOWN: 'bg-orange-500/15 text-orange-700 dark:text-orange-300 border-orange-500/30',
    FAILED: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30',
    EXPIRED: 'bg-zinc-500/15 text-zinc-600 dark:text-zinc-400 border-zinc-500/30',
  };
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-[11px] font-semibold ${styles[state]}`}>
      {state}
    </span>
  );
}

export function SeverityBadge({ severity }: { severity: IncidentSeverity }) {
  const styles: Record<IncidentSeverity, string> = {
    CRITICAL: 'bg-red-600 text-white border-red-700',
    HIGH: 'bg-orange-500/20 text-orange-700 dark:text-orange-300 border-orange-500/40',
    MEDIUM: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    LOW: 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30',
  };
  return (
    <span className={`inline-flex items-center rounded-md border px-2 py-0.5 text-[11px] font-bold tracking-wide ${styles[severity]}`}>
      {severity}
    </span>
  );
}

export function ProvenanceBadge({ provenance }: { provenance: DataProvenance }) {
  if (provenance === 'SIMULATED_DEMO') {
    return (
      <span className="inline-flex items-center rounded-md border border-purple-500/30 bg-purple-500/15 px-2 py-0.5 text-[11px] font-semibold text-purple-700 dark:text-purple-300">
        DEMO / SIMULATED
      </span>
    );
  }
  if (provenance === 'LOCAL_DEVICE') {
    return (
      <span className="inline-flex items-center rounded-md border border-teal-500/30 bg-teal-500/15 px-2 py-0.5 text-[11px] font-semibold text-teal-700 dark:text-teal-300">
        LOCAL DEVICE
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-md border border-emerald-500/30 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
      VERIFIED LIVE
    </span>
  );
}

export function LifecycleBadge({ state }: { state: IncidentLifecycleState }) {
  const labels: Record<IncidentLifecycleState, string> = {
    OPEN: 'Open',
    ACKNOWLEDGED: 'Acknowledged',
    DISPATCHED: 'Team Dispatched',
    ON_SCENE: 'On Scene',
    RESOLVED: 'Resolved',
    CANCELLED: 'False Alarm / Closed',
  };
  const colors: Record<IncidentLifecycleState, string> = {
    OPEN: 'border-amber-500/40 bg-amber-500/10 text-amber-600 dark:text-amber-300',
    ACKNOWLEDGED: 'border-sky-500/40 bg-sky-500/10 text-sky-600 dark:text-sky-300',
    DISPATCHED: 'border-jm-brand/40 bg-jm-brand/15 text-jm-brand',
    ON_SCENE: 'border-indigo-500/40 bg-indigo-500/15 text-indigo-600 dark:text-indigo-300',
    RESOLVED: 'border-emerald-500/40 bg-emerald-500/15 text-emerald-600 dark:text-emerald-300',
    CANCELLED: 'border-zinc-500/30 bg-zinc-500/10 text-jm-muted',
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${colors[state]}`}>
      {labels[state]}
    </span>
  );
}

export function AlarmVerificationBadge({ state }: { state?: AlarmVerificationState | string | null }) {
  const val = (state ?? 'UNVERIFIED') as AlarmVerificationState;
  if (val === 'UNVERIFIED') {
    return (
      <span className="inline-flex items-center rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-600 dark:text-amber-300">
        Needs Check
      </span>
    );
  }
  if (val === 'VERIFIED_TRUE') {
    return (
      <span className="inline-flex items-center rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-300">
        Verified
      </span>
    );
  }
  return (
    <span className="inline-flex items-center rounded-full border border-zinc-500/30 bg-zinc-500/10 px-2 py-0.5 text-[11px] font-medium text-jm-muted">
      False Alarm
    </span>
  );
}
