'use client';

import React, { useEffect, useState } from 'react';
import { Clock, MapPin, Navigation } from 'lucide-react';
import { calculateArrivalEstimate, type IncidentLifecycleState } from '@jeevmesh/shared';

export function LiveDispatchTracker({
  lifecycleState,
  responderName,
  responderUnitCode,
  teamLat,
  teamLon,
  teamGpsUpdatedAt,
  alertLat,
  alertLon,
  dispatchedAt,
}: {
  lifecycleState: IncidentLifecycleState;
  responderName?: string | null;
  responderUnitCode?: string | null;
  teamLat?: number | null;
  teamLon?: number | null;
  teamGpsUpdatedAt?: string | null;
  alertLat?: number | null;
  alertLon?: number | null;
  dispatchedAt?: string | null;
}) {
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (lifecycleState !== 'DISPATCHED') return;
    const id = setInterval(() => setNowMs(Date.now()), 15_000);
    return () => clearInterval(id);
  }, [lifecycleState]);

  if (!responderName && !responderUnitCode) {
    return null;
  }

  const eta = calculateArrivalEstimate({
    teamLat,
    teamLon,
    alertLat,
    alertLon,
    dispatchedAt,
    nowMs,
  });

  const hasTeamCoords =
    teamLat !== null && teamLat !== undefined && teamLon !== null && teamLon !== undefined;
  const hasAlertCoords =
    alertLat !== null && alertLat !== undefined && alertLon !== null && alertLon !== undefined;

  return (
    <div className="rounded-lg border border-jm-brand/30 bg-jm-brand/5 px-3 py-2 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 font-semibold text-jm-text">
          <Navigation className="h-3.5 w-3.5 text-jm-brand" />
          <span>
            {responderName ?? 'Support Team'}
            {responderUnitCode ? ` (${responderUnitCode})` : ''}
          </span>
        </div>

        {lifecycleState === 'ON_SCENE' ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-300">
            Team Reached Location
          </span>
        ) : lifecycleState === 'RESOLVED' ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-600 dark:text-emerald-300">
            Completed
          </span>
        ) : eta ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-bold text-amber-600 dark:text-amber-300">
            <Clock className="h-3 w-3" />
            {eta.isOnSiteProximity
              ? 'At Alert Site (<50m)'
              : `Est. ${eta.remainingMinutes} min to reach · ${eta.roadKm} km`}
          </span>
        ) : (
          <span className="text-[11px] text-jm-muted">Awaiting live team GPS signal</span>
        )}
      </div>

      <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-jm-muted">
        <span>
          Team Live GPS:{' '}
          {hasTeamCoords ? (
            <strong className="text-jm-brand">
              {teamLat!.toFixed(5)}, {teamLon!.toFixed(5)}
            </strong>
          ) : (
            'Not shared yet'
          )}
          {teamGpsUpdatedAt && hasTeamCoords
            ? ` (updated ${new Date(teamGpsUpdatedAt).toLocaleTimeString()})`
            : ''}
        </span>
        {hasAlertCoords && (
          <span className="inline-flex items-center gap-1">
            <MapPin className="h-3 w-3 text-red-500" />
            Alert: {alertLat!.toFixed(5)}, {alertLon!.toFixed(5)}
          </span>
        )}
      </div>
    </div>
  );
}
