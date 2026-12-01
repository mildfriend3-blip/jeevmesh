'use client';

import React, { useState } from 'react';
import { CheckCircle2, Navigation, XCircle } from 'lucide-react';
import type { AlarmVerificationState, IncidentLifecycleState } from '@jeevmesh/shared';
import { apiRequest } from '@/lib/api';

export interface TriageIncidentShape {
  id: string;
  district_code?: string | null;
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
  selectedResponderId,
  onUpdated,
  onError,
  onSuccessNote,
}: {
  incident: TriageIncidentShape;
  token: string | null;
  simulateOffline: boolean;
  supportLocation?: { lat: number; lon: number } | null;
  selectedResponderId?: string;
  onUpdated: () => Promise<void> | void;
  onError: (msg: string) => void;
  onSuccessNote?: (msg: string) => void;
}) {
  const [busy, setBusy] = useState(false);

  const isClosed =
    incident.lifecycle_state === 'RESOLVED' || incident.lifecycle_state === 'CANCELLED';

  async function markFalseAlarm() {
    if (!token || busy) return;
    setBusy(true);
    try {
      await apiRequest(`/api/v1/incidents/${incident.id}/verify-alarm`, {
        method: 'PATCH',
        token,
        simulateOffline,
        body: {
          alarmStatus: 'FALSE_ALARM',
          verificationNote: 'Confirmed false alarm after check',
        },
      });
      onSuccessNote?.('Marked as False Alarm and closed.');
      await onUpdated();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update alarm');
    } finally {
      setBusy(false);
    }
  }

  async function verifyAndSendSupport() {
    if (!token || busy) return;
    setBusy(true);
    try {
      const res = await apiRequest<{
        assignedUnitCode: string;
        assignedResponderName: string;
        distanceKm: number | null;
        roadDistanceKm?: number | null;
        etaMinutes?: number | null;
        dispatchOrigin?: { lat: number; lon: number } | null;
        dispatchTarget: { lat: number; lon: number } | null;
      }>(`/api/v1/incidents/${incident.id}/dispatch-support`, {
        method: 'POST',
        token,
        simulateOffline,
        body: {
          responderId: selectedResponderId || undefined,
          supportOriginLat: supportLocation?.lat,
          supportOriginLon: supportLocation?.lon,
          note: 'Verified and dispatched local support team to alert coordinates',
        },
      });
      const fromCoords = res.dispatchOrigin
        ? ` from ${res.dispatchOrigin.lat.toFixed(4)}, ${res.dispatchOrigin.lon.toFixed(4)}`
        : '';
      const coords = res.dispatchTarget
        ? `${res.dispatchTarget.lat.toFixed(4)}, ${res.dispatchTarget.lon.toFixed(4)}`
        : incident.district_code ?? 'alert location';
      const etaText =
        res.etaMinutes !== null && res.etaMinutes !== undefined
          ? ` · ${res.roadDistanceKm ?? res.distanceKm} km · Est. ${res.etaMinutes} min to reach`
          : '';
      onSuccessNote?.(
        `Dispatched ${res.assignedResponderName} (${res.assignedUnitCode})${fromCoords} to ${coords}${etaText}.`
      );
      await onUpdated();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to send support');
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
      onSuccessNote?.(
        lifecycleState === 'ON_SCENE' ? 'Team marked as arrived on-scene.' : 'Emergency resolved.'
      );
      await onUpdated();
    } catch (err) {
      onError(err instanceof Error ? err.message : 'Failed to update status');
    } finally {
      setBusy(false);
    }
  }

  if (isClosed) {
    return null;
  }

  const needsDispatch =
    incident.lifecycle_state === 'OPEN' || incident.lifecycle_state === 'ACKNOWLEDGED';

  return (
    <div className="flex flex-wrap items-center gap-2">
      {needsDispatch && (
        <button
          type="button"
          disabled={busy || !token}
          onClick={() => void verifyAndSendSupport()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-red-700 disabled:opacity-50"
        >
          <Navigation className="h-3.5 w-3.5" />
          Send Local Team{incident.district_code ? ` (${incident.district_code})` : ''}
        </button>
      )}

      {incident.lifecycle_state === 'DISPATCHED' && (
        <button
          type="button"
          disabled={busy || !token}
          onClick={() => void updateLifecycle('ON_SCENE')}
          className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-semibold text-sky-600 hover:opacity-90 disabled:opacity-50 dark:text-sky-300"
        >
          <CheckCircle2 className="h-3.5 w-3.5" /> Confirm Reached Scene
        </button>
      )}

      {incident.lifecycle_state === 'ON_SCENE' && (
        <button
          type="button"
          disabled={busy || !token}
          onClick={() => void updateLifecycle('RESOLVED')}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
        >
          <CheckCircle2 className="h-3.5 w-3.5" /> Mark Resolved
        </button>
      )}

      <button
        type="button"
        disabled={busy || !token}
        onClick={() => void markFalseAlarm()}
        className="inline-flex items-center gap-1 rounded-lg border border-jm-border bg-jm-surface px-2.5 py-1.5 text-xs font-medium text-jm-muted hover:text-jm-text disabled:opacity-50"
      >
        <XCircle className="h-3.5 w-3.5" /> False Alarm
      </button>
    </div>
  );
}
