'use client';

import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { DeliveryReceipt, Erss112Status, IncidentRecord } from '@jeevmesh/shared';
import {
  apiRequest,
  isTokenExpired,
  OfflineTransportError,
  UnauthenticatedError,
  type AuthUser,
} from '@/lib/api';
import {
  loadLocalIncidents,
  updateLocalIncidentDelivery,
} from '@/lib/browserVault';

interface AppContextValue {
  theme: 'light' | 'dark';
  toggleTheme: () => void;
  user: AuthUser | null;
  token: string | null;
  setSession: (user: AuthUser | null, token: string | null) => void;
  logout: () => void;
  simulateOffline: boolean;
  setSimulateOffline: (v: boolean) => void;
  browserOnline: boolean;
  isEffectivelyOffline: boolean;
  localIncidents: IncidentRecord[];
  refreshLocalIncidents: () => Promise<void>;
  syncPendingQueue: () => Promise<{ synced: number; unknown: number; lastError?: string }>;
  syncing: boolean;
  lastSyncError: string | null;
}

const AppContext = createContext<AppContextValue | null>(null);

/**
 * Session storage, not localStorage: the access token is a bearer credential,
 * so it should die with the tab rather than sit on disk for the next person to
 * use the machine. This is mitigation, not a cure -- a script injected into the
 * page can still read it, which is why the app ships a strict CSP and why
 * httpOnly cookies are the right long-term answer.
 */
const SESSION_KEY = 'jm_web_session_v2';
const LEGACY_SESSION_KEY = 'jm_web_session_v1';
const THEME_KEY = 'jm_web_theme_v1';

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<'light' | 'dark'>('dark');
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [simulateOffline, setSimulateOffline] = useState(false);
  const [browserOnline, setBrowserOnline] = useState(true);
  const [localIncidents, setLocalIncidents] = useState<IncidentRecord[]>([]);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);

  useEffect(() => {
    const savedTheme = localStorage.getItem(THEME_KEY);
    if (savedTheme === 'light' || savedTheme === 'dark') {
      setTheme(savedTheme);
    }
    localStorage.removeItem(LEGACY_SESSION_KEY);
    const savedSession = sessionStorage.getItem(SESSION_KEY);
    if (savedSession) {
      try {
        const parsed = JSON.parse(savedSession) as { user: AuthUser; token: string };
        if (isTokenExpired(parsed.token)) {
          // An expired token restored from storage used to leave the UI signed
          // in and every action failing with a 401.
          sessionStorage.removeItem(SESSION_KEY);
        } else {
          setUser(parsed.user);
          setToken(parsed.token);
        }
      } catch {
        sessionStorage.removeItem(SESSION_KEY);
      }
    }
    setBrowserOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    const onOnline = () => setBrowserOnline(true);
    const onOffline = () => setBrowserOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') root.classList.add('dark');
    else root.classList.remove('dark');
    localStorage.setItem(THEME_KEY, theme);
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const setSession = useCallback((nextUser: AuthUser | null, nextToken: string | null) => {
    setUser(nextUser);
    setToken(nextToken);
    if (nextUser && nextToken) {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ user: nextUser, token: nextToken }));
    } else {
      sessionStorage.removeItem(SESSION_KEY);
    }
  }, []);

  const logout = useCallback(() => {
    setSession(null, null);
  }, [setSession]);

  // The API is the authority on whether a session is still good.
  useEffect(() => {
    const onUnauthorized = () => setSession(null, null);
    window.addEventListener('jeevmesh:unauthorized', onUnauthorized);
    return () => window.removeEventListener('jeevmesh:unauthorized', onUnauthorized);
  }, [setSession]);

  const refreshLocalIncidents = useCallback(async () => {
    const rows = await loadLocalIncidents();
    setLocalIncidents(rows);
  }, []);

  useEffect(() => {
    void refreshLocalIncidents();
  }, [refreshLocalIncidents]);

  const isEffectivelyOffline = simulateOffline || !browserOnline;

  const syncPendingQueue = useCallback(async () => {
    if (isEffectivelyOffline || !token) {
      return { synced: 0, unknown: 0 };
    }
    setSyncing(true);
    setLastSyncError(null);
    let synced = 0;
    let unknown = 0;
    let lastError: string | undefined;
    try {
      const all = await loadLocalIncidents();
      const pending = all.filter(
        (i) =>
          i.deliveryState === 'QUEUED' ||
          i.deliveryState === 'DELIVERY_UNKNOWN' ||
          i.deliveryState === 'SENT' ||
          i.deliveryState === 'FAILED'
      );
      for (const inc of pending) {
        if (Date.now() > new Date(inc.expiresAt).getTime()) {
          await updateLocalIncidentDelivery(inc.clientEventId, 'EXPIRED');
          continue;
        }
        await updateLocalIncidentDelivery(inc.clientEventId, 'SENDING');
        try {
          const res = await apiRequest<{
            serverIncidentId: string;
            deliveryState: 'DELIVERED_CONFIRMED';
            erss112Status?: Erss112Status;
            erss112ReferenceId?: string;
            receipt: DeliveryReceipt;
          }>('/api/v1/incidents/sync', {
            method: 'POST',
            token,
            simulateOffline,
            body: {
              clientEventId: inc.clientEventId,
              title: inc.title,
              summary: inc.summary,
              severity: inc.severity,
              source: inc.source,
              provenance: inc.provenance,
              stateCode: inc.stateCode,
              districtCode: inc.districtCode,
              connect112: inc.erss112Status !== 'NONE',
              location: inc.location,
              sensorSnapshotSummary: inc.sensorSnapshotSummary,
              lamportClock: inc.lamportClock,
              createdAt: inc.createdAt,
              expiresAt: inc.expiresAt,
            },
          });
          await updateLocalIncidentDelivery(
            inc.clientEventId,
            'DELIVERED_CONFIRMED',
            res.serverIncidentId,
            res.receipt,
            res.erss112Status,
            res.erss112ReferenceId
          );
          synced += 1;
        } catch (err) {
          if (err instanceof OfflineTransportError) {
            await updateLocalIncidentDelivery(inc.clientEventId, 'DELIVERY_UNKNOWN');
            unknown += 1;
          } else if (err instanceof UnauthenticatedError) {
            // Re-queue rather than mark failed: the incident is fine, the
            // session is not, and it will sync once the user signs in again.
            await updateLocalIncidentDelivery(inc.clientEventId, 'QUEUED');
            lastError = 'Sign in again to deliver this alert.';
            setLastSyncError(lastError);
          } else {
            lastError = err instanceof Error ? err.message : 'Sync rejected by server';
            setLastSyncError(lastError);
            await updateLocalIncidentDelivery(inc.clientEventId, 'FAILED');
          }
        }
      }
      await refreshLocalIncidents();
    } finally {
      setSyncing(false);
    }
    return { synced, unknown, lastError };
  }, [isEffectivelyOffline, refreshLocalIncidents, simulateOffline, token]);

  // Automatic flush when connectivity returns
  useEffect(() => {
    if (!isEffectivelyOffline && token) {
      void syncPendingQueue();
    }
  }, [isEffectivelyOffline, token, syncPendingQueue]);

  return (
    <AppContext.Provider
      value={{
        theme,
        toggleTheme,
        user,
        token,
        setSession,
        logout,
        simulateOffline,
        setSimulateOffline,
        browserOnline,
        isEffectivelyOffline,
        localIncidents,
        refreshLocalIncidents,
        syncPendingQueue,
        syncing,
        lastSyncError,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useAppContext() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useAppContext must be used inside AppProvider');
  return ctx;
}
