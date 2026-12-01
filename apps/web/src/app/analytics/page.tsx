'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { BarChart3, Lock, RefreshCw } from 'lucide-react';
import { apiRequest } from '@/lib/api';
import { useAppContext } from '@/components/ThemeAndSessionContext';

interface AnalyticsResponse {
  privacyNotice: string;
  kAnonymityThreshold: number;
  jurisdictionScope?: string;
  stateCode?: string | null;
  districtCode?: string | null;
  totals: {
    total_incidents: number;
    resolved_count: number;
    avg_ack_seconds: number | null;
  };
  bySeverity: Array<{ severity: string; count: number | null; suppressed: boolean }>;
  bySource: Array<{ source: string; count: number | null; suppressed: boolean }>;
  byProvenance: Array<{ provenance: string; count: number }>;
  byState?: Array<{ state_code: string | null; count: number }>;
}

export default function AnalyticsPortalPage() {
  const { token, isEffectivelyOffline, simulateOffline } = useAppContext();
  const [data, setData] = useState<AnalyticsResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAnalytics = useCallback(async () => {
    if (!token || isEffectivelyOffline) return;
    setError(null);
    try {
      const res = await apiRequest<AnalyticsResponse>('/api/v1/analytics/summary', {
        token,
        simulateOffline,
      });
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Requires HEALTH_ANALYST or COMMANDER role');
    }
  }, [isEffectivelyOffline, simulateOffline, token]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Portal E · Public Health &amp; Institutional Analytics</h1>
          <p className="text-xs text-jm-muted">
            Privacy-preserving regional &amp; institutional trends with k-anonymity cohort suppression.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadAnalytics()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-jm-border bg-jm-surface px-3 py-1.5 text-xs font-semibold"
        >
          <RefreshCw className="h-3.5 w-3.5" /> Refresh Report
        </button>
      </div>

      {!token && (
        <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs">
          Sign in as <strong>HEALTH_ANALYST</strong> or <strong>COMMANDER</strong> on Overview to view
          privacy-preserving analytics.
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-4 text-xs text-red-500">
          {error}
        </div>
      )}

      {data && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-jm-brand/30 bg-jm-brand/10 px-4 py-3 text-xs">
            <div className="flex items-center gap-2">
              <Lock className="h-4 w-4 shrink-0 text-jm-brand" />
              <span>{data.privacyNotice}</span>
            </div>
            {data.jurisdictionScope && (
              <span className="font-mono font-bold text-jm-brand">
                Scope: {data.jurisdictionScope}
                {data.stateCode ? ` (${data.stateCode})` : ''}
              </span>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="rounded-2xl border border-jm-border bg-jm-surface p-5">
              <div className="text-xs text-jm-muted">Total Sector Incidents</div>
              <div className="mt-1 text-3xl font-bold">{data.totals.total_incidents}</div>
            </div>
            <div className="rounded-2xl border border-jm-border bg-jm-surface p-5">
              <div className="text-xs text-jm-muted">Resolved Incidents</div>
              <div className="mt-1 text-3xl font-bold text-emerald-500">{data.totals.resolved_count}</div>
            </div>
            <div className="rounded-2xl border border-jm-border bg-jm-surface p-5">
              <div className="text-xs text-jm-muted">Mean Time to Confirmation</div>
              <div className="mt-1 text-3xl font-bold">
                {data.totals.avg_ack_seconds !== null
                  ? `${Math.round(data.totals.avg_ack_seconds)}s`
                  : 'N/A'}
              </div>
            </div>
          </div>

          <div className="grid gap-6 md:grid-cols-2">
            <div className="rounded-2xl border border-jm-border bg-jm-surface p-5">
              <div className="mb-3 flex items-center gap-2 text-sm font-bold">
                <BarChart3 className="h-4 w-4 text-jm-brand" />
                Breakdown by Severity (k={data.kAnonymityThreshold} Protected)
              </div>
              <div className="space-y-2">
                {data.bySeverity.map((row) => (
                  <div
                    key={row.severity}
                    className="flex items-center justify-between rounded-lg border border-jm-border bg-jm-elevated px-3 py-2 text-xs"
                  >
                    <span className="font-semibold">{row.severity}</span>
                    <span className="font-mono">
                      {row.suppressed ? 'Suppressed (< k)' : row.count}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-jm-border bg-jm-surface p-5">
              <div className="mb-3 flex items-center gap-2 text-sm font-bold">
                <BarChart3 className="h-4 w-4 text-jm-brand" />
                Data Provenance Split (Demo vs Verified)
              </div>
              <div className="space-y-2">
                {data.byProvenance.map((row) => (
                  <div
                    key={row.provenance}
                    className="flex items-center justify-between rounded-lg border border-jm-border bg-jm-elevated px-3 py-2 text-xs"
                  >
                    <span className="font-mono font-semibold">{row.provenance}</span>
                    <span className="font-mono font-bold">{row.count}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {data.byState && data.byState.length > 0 && (
            <div className="rounded-2xl border border-jm-border bg-jm-surface p-5">
              <div className="mb-3 flex items-center gap-2 text-sm font-bold">
                <BarChart3 className="h-4 w-4 text-jm-brand" />
                Incidents by State / UT (Scoped)
              </div>
              <div className="grid gap-2 sm:grid-cols-3 md:grid-cols-4">
                {data.byState.map((row) => (
                  <div
                    key={row.state_code ?? 'UNSPECIFIED'}
                    className="flex items-center justify-between rounded-lg border border-jm-border bg-jm-elevated px-3 py-2 text-xs"
                  >
                    <span className="font-mono font-semibold">{row.state_code ?? 'UNSPECIFIED'}</span>
                    <span className="font-mono font-bold">{row.count}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
