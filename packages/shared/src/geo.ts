export interface ArrivalEstimate {
  straightKm: number;
  roadKm: number;
  estimatedTotalMinutes: number;
  remainingMinutes: number;
  isOnSiteProximity: boolean;
  label: string;
}

export function calculateHaversineKm(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number
): number {
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) ** 2;
  return Number((R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a))).toFixed(2));
}

/**
 * Estimates realistic ambulance / support arrival time from live team GPS to alert GPS.
 * Returns null if either coordinate pair is missing so we never fabricate an ETA.
 */
export function calculateArrivalEstimate(params: {
  teamLat?: number | null;
  teamLon?: number | null;
  alertLat?: number | null;
  alertLon?: number | null;
  dispatchedAt?: string | null;
  nowMs?: number;
  roadSpeedKmh?: number;
  routeFactor?: number;
}): ArrivalEstimate | null {
  const {
    teamLat,
    teamLon,
    alertLat,
    alertLon,
    dispatchedAt,
    nowMs = Date.now(),
    roadSpeedKmh = 32,
    routeFactor = 1.3,
  } = params;

  if (
    teamLat === null ||
    teamLat === undefined ||
    teamLon === null ||
    teamLon === undefined ||
    alertLat === null ||
    alertLat === undefined ||
    alertLon === null ||
    alertLon === undefined
  ) {
    return null;
  }

  const straightKm = calculateHaversineKm(teamLat, teamLon, alertLat, alertLon);
  const roadKm = Number((straightKm * routeFactor).toFixed(2));
  const isOnSiteProximity = straightKm < 0.05;
  const estimatedTotalMinutes = isOnSiteProximity
    ? 1
    : Math.max(2, Math.ceil((roadKm / roadSpeedKmh) * 60));

  let remainingMinutes = estimatedTotalMinutes;
  if (!isOnSiteProximity && dispatchedAt) {
    const dispatchedMs = Date.parse(dispatchedAt);
    if (Number.isFinite(dispatchedMs)) {
      const elapsedMin = Math.max(0, (nowMs - dispatchedMs) / 60_000);
      remainingMinutes = Math.max(1, Math.ceil(estimatedTotalMinutes - elapsedMin));
    }
  }

  const label = isOnSiteProximity
    ? 'Team within 50m of alert site'
    : `~${remainingMinutes} min away (${roadKm} km road)`;

  return {
    straightKm,
    roadKm,
    estimatedTotalMinutes,
    remainingMinutes,
    isOnSiteProximity,
    label,
  };
}
