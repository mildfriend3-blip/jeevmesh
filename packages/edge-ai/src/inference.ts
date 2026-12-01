import type { IncidentSeverity } from '@jeevmesh/shared';
import type { MultiSensorIngestionPipeline } from './ringBuffer.js';
import { evaluateAllSensors, type SensorHealthReport } from './health.js';

export interface EdgeInferenceResult {
  score: number; // 0..1 weighted risk index
  triggered: boolean;
  recommendedSeverity: IncidentSeverity;
  cues: string[];
  sensorHealth: SensorHealthReport[];
  advisoryDisclaimer: string;
}

export const NON_DIAGNOSTIC_DISCLAIMER =
  'On-device sensor cues indicate physical motion, acoustic energy, or optical pulse patterns only. Consumer sensors do NOT provide medical diagnoses.';

export interface EdgeInferenceConfig {
  impactThresholdG: number;
  stillnessVarianceMaxG: number;
  acousticSpikeDbfs: number;
  triggerThreshold: number;
}

export const DEFAULT_INFERENCE_CONFIG: EdgeInferenceConfig = {
  impactThresholdG: 2.8,
  stillnessVarianceMaxG: 0.12,
  acousticSpikeDbfs: -18,
  triggerThreshold: 0.65,
};

function accelMagnitude(ax: number, ay: number, az: number): number {
  return Math.sqrt(ax * ax + ay * ay + az * az);
}

/**
 * Lightweight deterministic on-device fusion scorer.
 * Runs locally on volatile ring buffers without cloud streaming.
 * Manual SOS operates completely independently of this module.
 */
export function runOnDeviceSafetyInference(
  pipeline: MultiSensorIngestionPipeline,
  nowMs: number = Date.now(),
  config: EdgeInferenceConfig = DEFAULT_INFERENCE_CONFIG
): EdgeInferenceResult {
  const health = evaluateAllSensors(pipeline, nowMs);
  const cues: string[] = [];
  let score = 0;

  const mpuHealth = health.find((h) => h.sensor === 'MPU6050');
  if (mpuHealth && (mpuHealth.status === 'HEALTHY' || mpuHealth.status === 'DEGRADED')) {
    const mpu = pipeline.mpuBuffer.snapshot();
    const mags = mpu.map((s) => accelMagnitude(s.axG, s.ayG, s.azG));
    const maxImpact = mags.length > 0 ? Math.max(...mags) : 0;
    const minFreefall = mags.length > 0 ? Math.min(...mags) : 1;

    if (maxImpact >= config.impactThresholdG) {
      score += 0.45;
      cues.push(`High-G motion impulse detected (${maxImpact.toFixed(2)}g)`);
      if (minFreefall < 0.55) {
        score += 0.15;
        cues.push('Pre-impact free-fall dip observed');
      }
      const tail = mags.slice(-5);
      if (tail.length >= 4) {
        const mean = tail.reduce((a, b) => a + b, 0) / tail.length;
        const maxDev = Math.max(...tail.map((v) => Math.abs(v - mean)));
        if (maxDev <= config.stillnessVarianceMaxG) {
          score += 0.25;
          cues.push('Post-impact low-movement stillness window');
        }
      }
    }
  }

  const audioHealth = health.find((h) => h.sensor === 'INMP441');
  if (audioHealth && audioHealth.status === 'HEALTHY') {
    const audio = pipeline.audioBuffer.snapshot();
    const peakDb = audio.length > 0 ? Math.max(...audio.map((a) => a.rmsDbfs)) : -90;
    const highVoice = audio.some((a) => a.rmsDbfs >= config.acousticSpikeDbfs && a.voiceActivityRatio >= 0.6);
    if (highVoice) {
      score += 0.2;
      cues.push(`Transient acoustic spike (${peakDb.toFixed(1)} dBFS)`);
    }
  }

  const ppgHealth = health.find((h) => h.sensor === 'MAX30102');
  if (ppgHealth && ppgHealth.status === 'HEALTHY') {
    const latest = pipeline.ppgBuffer.snapshot().at(-1);
    if (latest && (latest.heartRateBpm >= 145 || latest.heartRateBpm <= 42)) {
      score += 0.15;
      cues.push(`Notable optical pulse rate deviation (${latest.heartRateBpm} bpm advisory)`);
    }
  }

  const boundedScore = Math.min(1, Number(score.toFixed(3)));
  const triggered = boundedScore >= config.triggerThreshold;
  const recommendedSeverity: IncidentSeverity =
    boundedScore >= 0.85 ? 'CRITICAL' : boundedScore >= 0.65 ? 'HIGH' : boundedScore >= 0.4 ? 'MEDIUM' : 'LOW';

  return {
    score: boundedScore,
    triggered,
    recommendedSeverity,
    cues,
    sensorHealth: health,
    advisoryDisclaimer: NON_DIAGNOSTIC_DISCLAIMER,
  };
}
