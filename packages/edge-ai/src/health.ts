import type { SensorKind } from '@jeevmesh/shared';
import type {
  GpsSample,
  Inmp441FeatureSample,
  Max30102Sample,
  Mpu6050Sample,
  MultiSensorIngestionPipeline,
} from './ringBuffer.js';

export type SensorHealthStatus = 'HEALTHY' | 'DEGRADED' | 'DISCONNECTED' | 'INVALID_DATA' | 'REVOKED';

export interface SensorHealthReport {
  sensor: Exclude<SensorKind, 'ESP32_S3'>;
  status: SensorHealthStatus;
  detail: string;
  lastSampleAtMs?: number;
}

function allFinite(values: number[]): boolean {
  return values.every((v) => Number.isFinite(v));
}

function isFlatlined(values: number[], minDelta = 1e-6): boolean {
  if (values.length < 5) return false;
  const first = values[0]!;
  return values.every((v) => Math.abs(v - first) <= minDelta);
}

export function evaluateMpuHealth(
  samples: Mpu6050Sample[],
  permitted: boolean,
  nowMs: number,
  staleAfterMs = 5000
): SensorHealthReport {
  if (!permitted) return { sensor: 'MPU6050', status: 'REVOKED', detail: 'Permission not granted' };
  const latest = samples.at(-1);
  if (!latest) return { sensor: 'MPU6050', status: 'DISCONNECTED', detail: 'No MPU6050 frames received' };
  if (nowMs - latest.timestampMs > staleAfterMs) {
    return { sensor: 'MPU6050', status: 'DISCONNECTED', detail: 'MPU6050 stream stale', lastSampleAtMs: latest.timestampMs };
  }
  if (!allFinite([latest.axG, latest.ayG, latest.azG, latest.gxDps, latest.gyDps, latest.gzDps])) {
    return { sensor: 'MPU6050', status: 'INVALID_DATA', detail: 'Non-finite IMU sample', lastSampleAtMs: latest.timestampMs };
  }
  if (Math.abs(latest.axG) > 32 || Math.abs(latest.ayG) > 32 || Math.abs(latest.azG) > 32) {
    return { sensor: 'MPU6050', status: 'INVALID_DATA', detail: 'IMU acceleration out of sensor range', lastSampleAtMs: latest.timestampMs };
  }
  if (isFlatlined(samples.slice(-8).map((s) => s.azG))) {
    return { sensor: 'MPU6050', status: 'DEGRADED', detail: 'Suspected I2C bus stuck / flatlined Z-axis', lastSampleAtMs: latest.timestampMs };
  }
  return { sensor: 'MPU6050', status: 'HEALTHY', detail: 'Nominal', lastSampleAtMs: latest.timestampMs };
}

export function evaluatePpgHealth(
  samples: Max30102Sample[],
  permitted: boolean,
  nowMs: number,
  staleAfterMs = 8000
): SensorHealthReport {
  if (!permitted) return { sensor: 'MAX30102', status: 'REVOKED', detail: 'Permission not granted' };
  const latest = samples.at(-1);
  if (!latest) return { sensor: 'MAX30102', status: 'DISCONNECTED', detail: 'No MAX30102 frames received' };
  if (nowMs - latest.timestampMs > staleAfterMs) {
    return { sensor: 'MAX30102', status: 'DISCONNECTED', detail: 'PPG stream stale', lastSampleAtMs: latest.timestampMs };
  }
  if (
    !allFinite([latest.heartRateBpm, latest.spo2Percent, latest.signalQuality]) ||
    latest.heartRateBpm < 25 ||
    latest.heartRateBpm > 240 ||
    latest.spo2Percent < 50 ||
    latest.spo2Percent > 100
  ) {
    return { sensor: 'MAX30102', status: 'INVALID_DATA', detail: 'Out-of-range PPG reading', lastSampleAtMs: latest.timestampMs };
  }
  if (latest.signalQuality < 0.45) {
    return { sensor: 'MAX30102', status: 'DEGRADED', detail: 'Low optical contact / motion artifact', lastSampleAtMs: latest.timestampMs };
  }
  return { sensor: 'MAX30102', status: 'HEALTHY', detail: 'Nominal', lastSampleAtMs: latest.timestampMs };
}

export function evaluateAudioHealth(
  samples: Inmp441FeatureSample[],
  permitted: boolean,
  nowMs: number,
  staleAfterMs = 5000
): SensorHealthReport {
  if (!permitted) return { sensor: 'INMP441', status: 'REVOKED', detail: 'Permission not granted' };
  const latest = samples.at(-1);
  if (!latest) return { sensor: 'INMP441', status: 'DISCONNECTED', detail: 'No INMP441 frames received' };
  if (nowMs - latest.timestampMs > staleAfterMs) {
    return { sensor: 'INMP441', status: 'DISCONNECTED', detail: 'I2S audio feature stream stale', lastSampleAtMs: latest.timestampMs };
  }
  if (!allFinite([latest.rmsDbfs, latest.spectralCentroidHz]) || latest.rmsDbfs > 0 || latest.rmsDbfs < -120) {
    return { sensor: 'INMP441', status: 'INVALID_DATA', detail: 'Invalid acoustic dBFS level', lastSampleAtMs: latest.timestampMs };
  }
  return { sensor: 'INMP441', status: 'HEALTHY', detail: 'Nominal', lastSampleAtMs: latest.timestampMs };
}

export function evaluateGpsHealth(
  samples: GpsSample[],
  permitted: boolean,
  nowMs: number,
  staleAfterMs = 15000
): SensorHealthReport {
  if (!permitted) return { sensor: 'GPS', status: 'REVOKED', detail: 'Permission not granted' };
  const latest = samples.at(-1);
  if (!latest) return { sensor: 'GPS', status: 'DISCONNECTED', detail: 'No GPS fix received' };
  if (nowMs - latest.timestampMs > staleAfterMs) {
    return { sensor: 'GPS', status: 'DISCONNECTED', detail: 'GPS fix stale', lastSampleAtMs: latest.timestampMs };
  }
  if (
    !allFinite([latest.latitude, latest.longitude, latest.hdop]) ||
    Math.abs(latest.latitude) > 90 ||
    Math.abs(latest.longitude) > 180
  ) {
    return { sensor: 'GPS', status: 'INVALID_DATA', detail: 'Invalid coordinates', lastSampleAtMs: latest.timestampMs };
  }
  if (latest.satellites < 4 || latest.hdop > 5) {
    return { sensor: 'GPS', status: 'DEGRADED', detail: 'Weak GNSS fix (low satellites or high HDOP)', lastSampleAtMs: latest.timestampMs };
  }
  return { sensor: 'GPS', status: 'HEALTHY', detail: 'Nominal', lastSampleAtMs: latest.timestampMs };
}

export function evaluateAllSensors(
  pipeline: MultiSensorIngestionPipeline,
  nowMs: number = Date.now()
): SensorHealthReport[] {
  return [
    evaluateMpuHealth(pipeline.mpuBuffer.snapshot(), pipeline.hasPermission('MOTION_SENSORS'), nowMs),
    evaluatePpgHealth(pipeline.ppgBuffer.snapshot(), pipeline.hasPermission('WEARABLE_PPG'), nowMs),
    evaluateAudioHealth(pipeline.audioBuffer.snapshot(), pipeline.hasPermission('MICROPHONE'), nowMs),
    evaluateGpsHealth(pipeline.gpsBuffer.snapshot(), pipeline.hasPermission('LOCATION'), nowMs),
  ];
}
