'use client';

import React, { useState } from 'react';
import { CheckCircle2, Navigation, ShieldAlert, XCircle } from 'lucide-react';
import type { AlarmVerificationState, IncidentLifecycleState } from '@jeevmesh/shared';
import { apiRequest } from '@/lib/api';

export interface TriageIncidentShape {
  id: string;
  lifecycle_state: IncidentLifecycleState;
  alarm_verification?: AlarmVerificationState | string | null;
  location_lat: number | null;
  location_lon: number | null;
  location_consent: boolean | number;
}

export function IncidentTriageControls({
  incident,
  token,
  simulateOffline,
  supportLocation,
  onUpdated,
  onError,
  onSuccessNote,
}: {
  incident: TriageIncidentShape;
  token: string | null;
  simulateOffline: boolean;
  supportLocation?: { lat: number; lon: number } | null;
  onUpdated: () => Promise<void> | void;
  onError: (msg: string) => void;
  onSuccessNote?: (msg: string) => void;
}) {
  const [busy, setBusy] = useState(false);

  const isClosed =
    incident.lifecycle_state === 'RESOLVED' || incident.lifecycle_state === 'CANCELLED';
  const alarmState = (incident.alarm_verification ?? 'UNVERIFIED') as AlarmVerificationState;

  async function verifyAlarm(alarmStatus: 'VERIFIED_TRUE' | 'FALSE_ALARM') {
    if (!token || busy) return;
    setBusy(true);
    try {
      await apiRequest(`/api/v1/incidents/${incident.id}/verify-alarm`, {
        method: 'PATCH',
        token,
        simulateOffline,
        body: {
          alarmStatus,
          verificationNote:
            alarmStatus === 'FALSE_ALARM'
              ? 'Marked as false alarm after operational verification'
              : 'Verified true emergency — cleared for immediate dispatch',
        },
      });
      onSuccessNote?.(
        alarmStatus === 'FALSE_ALARM'
          ? 'Alarm marked FALSE_ALARM and cancelled.'
          : 'Alarm verified as TRUE EMERGENCY.'
      );
      await onUpdated();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to verify alarm');
    } finally {
      setBusy(false);
    }
  }

  async function deployImmediateSupport() {
    if (!token || busy) return;
    setBusy(true);
    try {
      const res = await apiRequest<{
        assignedUnitCode: string;
        assignedResponderName: string;
        distanceKm: number | null;
        dispatchTarget: { lat: number; lon: number } | null;
      }>(`/api/v1/incidents/${incident.id}/dispatch-support`, {
        method: 'POST',
        token,
        simulateOffline,
        body: {
          supportOriginLat: supportLocation?.lat,
          supportOriginLon: supportLocation?.lon,
          note: 'Immediate support deployed to exact alert coordinates',
        },
      });
      const targetText = res.dispatchTarget
        ? `${res.dispatchTarget.lat.toFixed(4)}, ${res.dispatchTarget.lon.toFixed(4)}`
        : 'district sector';
      const distText = res.distanceKm !== null ? ` (${res.distanceKm} km away)` : '';
      onSuccessNote?.(
        `Support unit ${res.assignedUnitCode} (${res.assignedResponderName}) deployed to ${targetText}${distText}.`
      );
      await onUpdated();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to deploy immediate support');
    } finally {
      setBusy(false);
    }
  }

  async function updateLifecycle(lifecycleState: IncidentLifecycleState) {
    if (!token || busy) return;
    setBusy(true);
    try {
      await apiRequest(`/api/v1/incidents/${incident.id}/status`, {
        method: 'PATCH',
        token,
        simulateOffline,
        body: { lifecycleState },
      });
      await onUpdated();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update status');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {!isClosed && alarmState !== 'VERIFIED_TRUE' && (
        <button
          type="button"
          disabled={busy || !token}
          onClick={() => void verifyAlarm('VERIFIED_TRUE')}
          className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-600 hover:opacity-90 disabled:opacity-50 dark:text-emerald-300"
        >
          <ShieldAlert className="h-3 w-3" /> True Alarm
        </button>
      )}

      {!isClosed && (
        <button
          type="button"
          disabled={busy || !token}
          onClick={() => void verifyAlarm('FALSE_ALARM')}
          className="inline-flex items-center gap-1 rounded-lg border border-zinc-500/40 bg-zinc-500/15 px-2.5 py-1 text-[11px] font-semibold text-jm-muted hover:text-jm-text disabled:opacity-50"
        >
          <XCircle className="h-3 w-3" /> False Alarm
        </button>
      )}

      {!isClosed && incident.lifecycle_state !== 'DISPATCHED' && incident.lifecycle_state !== 'ON_SCENE' && (
        <button
          type="button"
          disabled={busy || !token}
          onClick={() => void deployImmediateSupport()}
          className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-red-700 disabled:opacity-50"
        >
          <Navigation className="h-3 w-3" /> Deploy Support Now
        </button>
      )}

      {incident.lifecycle_state === 'OPEN' && (
        <button
          type="button"
          disabled={busy || !token}
          onClick={() => void updateLifecycle('ACKNOWLEDGED')}
          className="inline-flex items-center gap-1 rounded-lg bg-jm-brand px-2.5 py-1 text-[11px] font-semibold text-white hover:opacity-90 disabled:opacity-50"
        >
          <CheckCircle2 className="h-3 w-3" /> Acknowledge
        </button>
      )}

      {(incident.lifecycle_state === 'ACKNOWLEDGED' || incident.lifecycle_state === 'DISPATCHED') && (
        <button
          type="button"
          disabled={busy || !token}
          onClick={() => void updateLifecycle('ON_SCENE')}
          className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-2.5 py-1 text-[11px] font-semibold text-sky-600 disabled:opacity-50 dark:text-sky-300"
        >
          Mark On-Scene
        </button>
      )}

      {!isClosed && (
        <button
          type="button"
          disabled={busy || !token}
          onClick={() => void updateLifecycle('RESOLVED')}
          className="rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-semibold text-emerald-600 disabled:opacity-50 dark:text-emerald-300"
        >
          Resolve
        </button>
      )}
    </div>
  );
}
