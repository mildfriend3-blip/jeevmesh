import { createHash } from 'node:crypto';
import type { IncidentSeverity } from '@jeevmesh/shared';

export interface SmsFallbackMessage {
  clientEventId: string;
  severity: IncidentSeverity;
  latitude?: number;
  longitude?: number;
  unixSeconds: number;
  shortNote: string;
}

const SEV_TO_CODE: Record<IncidentSeverity, string> = {
  LOW: 'L',
  MEDIUM: 'M',
  HIGH: 'H',
  CRITICAL: 'C',
};

const CODE_TO_SEV: Record<string, IncidentSeverity> = {
  L: 'LOW',
  M: 'MEDIUM',
  H: 'HIGH',
  C: 'CRITICAL',
};

/**
 * Encodes an emergency SMS payload guaranteed to fit inside a single 160-character GSM-7 SMS segment.
 * Format: JM1|<shortEventId>|<sev>|<lat>,<lon>|<unixSec>|<note>|<crc8hex>
 */
export function encodeSmsFallback(msg: SmsFallbackMessage): string {
  const shortId = msg.clientEventId.replace(/-/g, '').slice(0, 12);
  const sev = SEV_TO_CODE[msg.severity];
  const coords =
    msg.latitude !== undefined && msg.longitude !== undefined
      ? `${msg.latitude.toFixed(5)},${msg.longitude.toFixed(5)}`
      : 'NA';
  const cleanNote = msg.shortNote.replace(/\|/g, ' ').replace(/[^\x20-\x7E]/g, '').slice(0, 56);
  const body = `JM1|${shortId}|${sev}|${coords}|${msg.unixSeconds}|${cleanNote}`;
  const tag = createHash('sha256').update(body).digest('hex').slice(0, 8);
  const full = `${body}|${tag}`;
  if (full.length > 160) {
    throw new Error(`SMS fallback exceeded 160 chars (${full.length})`);
  }
  return full;
}

export function decodeSmsFallback(raw: string): {
  shortEventId: string;
  severity: IncidentSeverity;
  latitude?: number;
  longitude?: number;
  unixSeconds: number;
  shortNote: string;
} {
  const parts = raw.trim().split('|');
  if (parts.length !== 7 || parts[0] !== 'JM1') {
    throw new Error('Invalid JeevMesh SMS fallback frame');
  }
  const [prefix, shortEventId, sevCode, coords, tsStr, note, tag] = parts as [
    string,
    string,
    string,
    string,
    string,
    string,
    string,
  ];
  const body = [prefix, shortEventId, sevCode, coords, tsStr, note].join('|');
  const expectedTag = createHash('sha256').update(body).digest('hex').slice(0, 8);
  if (tag !== expectedTag) {
    throw new Error('SMS fallback integrity check failed');
  }
  const severity = CODE_TO_SEV[sevCode];
  if (!severity) {
    throw new Error('Unknown severity code in SMS fallback');
  }
  let latitude: number | undefined;
  let longitude: number | undefined;
  if (coords !== 'NA') {
    const [latS, lonS] = coords.split(',');
    latitude = Number(latS);
    longitude = Number(lonS);
    if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) {
      throw new Error('Invalid coordinates in SMS fallback');
    }
  }
  const unixSeconds = Number(tsStr);
  if (!Number.isInteger(unixSeconds)) {
    throw new Error('Invalid timestamp in SMS fallback');
  }
  return { shortEventId, severity, latitude, longitude, unixSeconds, shortNote: note };
}
