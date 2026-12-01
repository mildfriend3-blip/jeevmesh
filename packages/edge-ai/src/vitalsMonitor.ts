export interface VitalsCheckResult {
  bpm: number;
  spo2Percent: number;
  abnormal: boolean;
  reason?: string;
  advisoryDisclaimer: string;
}

export interface VitalsThresholds {
  minNormalBpm: number;
  maxNormalBpm: number;
  minNormalSpo2: number;
}

export const DEFAULT_VITALS_THRESHOLDS: VitalsThresholds = {
  minNormalBpm: 48,
  maxNormalBpm: 130,
  minNormalSpo2: 91,
};

export function evaluate30SecHeartbeatCheck(
  bpm: number,
  spo2Percent: number,
  thresholds: VitalsThresholds = DEFAULT_VITALS_THRESHOLDS
): VitalsCheckResult {
  const advisoryDisclaimer =
    'Advisory pulse check every 30s. If you confirm you are okay or pulse stabilizes, no alert is sent.';
  if (!Number.isFinite(bpm) || bpm < 25 || bpm > 240) {
    return {
      bpm,
      spo2Percent,
      abnormal: false,
      reason: 'Invalid/disconnected sensor reading ignored',
      advisoryDisclaimer,
    };
  }
  if (bpm > thresholds.maxNormalBpm) {
    return {
      bpm,
      spo2Percent,
      abnormal: true,
      reason: `Elevated heart rate (${bpm} BPM > ${thresholds.maxNormalBpm} BPM)`,
      advisoryDisclaimer,
    };
  }
  if (bpm < thresholds.minNormalBpm) {
    return {
      bpm,
      spo2Percent,
      abnormal: true,
      reason: `Low heart rate (${bpm} BPM < ${thresholds.minNormalBpm} BPM)`,
      advisoryDisclaimer,
    };
  }
  if (Number.isFinite(spo2Percent) && spo2Percent < thresholds.minNormalSpo2) {
    return {
      bpm,
      spo2Percent,
      abnormal: true,
      reason: `Low SpO2 reading (${spo2Percent}% < ${thresholds.minNormalSpo2}%)`,
      advisoryDisclaimer,
    };
  }
  return { bpm, spo2Percent, abnormal: false, advisoryDisclaimer };
}
