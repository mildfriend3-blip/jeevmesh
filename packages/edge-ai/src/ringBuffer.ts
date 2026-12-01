import type { PermissionType, SensorKind } from '@jeevmesh/shared';

export interface Mpu6050Sample {
  kind: 'MPU6050';
  timestampMs: number;
  axG: number;
  ayG: number;
  azG: number;
  gxDps: number;
  gyDps: number;
  gzDps: number;
}

export interface Max30102Sample {
  kind: 'MAX30102';
  timestampMs: number;
  heartRateBpm: number;
  spo2Percent: number;
  signalQuality: number; // 0..1
}

export interface Inmp441FeatureSample {
  kind: 'INMP441';
  timestampMs: number;
  rmsDbfs: number; // e.g., -90 to 0 dBFS
  spectralCentroidHz: number;
  voiceActivityRatio: number; // 0..1
}

export interface GpsSample {
  kind: 'GPS';
  timestampMs: number;
  latitude: number;
  longitude: number;
  hdop: number;
  satellites: number;
}

export type SensorSample =
  | Mpu6050Sample
  | Max30102Sample
  | Inmp441FeatureSample
  | GpsSample;

export const SENSOR_REQUIRED_PERMISSION: Record<
  Exclude<SensorKind, 'ESP32_S3'>,
  PermissionType
> = {
  MPU6050: 'MOTION_SENSORS',
  MAX30102: 'WEARABLE_PPG',
  INMP441: 'MICROPHONE',
  GPS: 'LOCATION',
};

export class VolatileRingBuffer<T> {
  private readonly items: T[] = [];

  constructor(private readonly capacity: number) {
    if (capacity < 1) throw new Error('RingBuffer capacity must be >= 1');
  }

  push(item: T): void {
    if (this.items.length >= this.capacity) {
      this.items.shift();
    }
    this.items.push(item);
  }

  snapshot(): T[] {
    return [...this.items];
  }

  clear(): void {
    this.items.length = 0;
  }

  get length(): number {
    return this.items.length;
  }
}

export interface RingBufferConfig {
  mpuCapacity: number;
  ppgCapacity: number;
  audioFeatureCapacity: number;
  gpsCapacity: number;
}

export const DEFAULT_RING_BUFFER_CONFIG: RingBufferConfig = {
  mpuCapacity: 120,
  ppgCapacity: 30,
  audioFeatureCapacity: 40,
  gpsCapacity: 10,
};

export class MultiSensorIngestionPipeline {
  private readonly permissions = new Set<PermissionType>();
  public readonly mpuBuffer: VolatileRingBuffer<Mpu6050Sample>;
  public readonly ppgBuffer: VolatileRingBuffer<Max30102Sample>;
  public readonly audioBuffer: VolatileRingBuffer<Inmp441FeatureSample>;
  public readonly gpsBuffer: VolatileRingBuffer<GpsSample>;

  constructor(config: RingBufferConfig = DEFAULT_RING_BUFFER_CONFIG) {
    this.mpuBuffer = new VolatileRingBuffer(config.mpuCapacity);
    this.ppgBuffer = new VolatileRingBuffer(config.ppgCapacity);
    this.audioBuffer = new VolatileRingBuffer(config.audioFeatureCapacity);
    this.gpsBuffer = new VolatileRingBuffer(config.gpsCapacity);
  }

  setPermission(permission: PermissionType, granted: boolean): void {
    if (granted) {
      this.permissions.add(permission);
      return;
    }
    this.permissions.delete(permission);
    // Immediately purge volatile buffers on permission revocation
    if (permission === 'MOTION_SENSORS') this.mpuBuffer.clear();
    if (permission === 'WEARABLE_PPG') this.ppgBuffer.clear();
    if (permission === 'MICROPHONE') this.audioBuffer.clear();
    if (permission === 'LOCATION') this.gpsBuffer.clear();
  }

  hasPermission(permission: PermissionType): boolean {
    return this.permissions.has(permission);
  }

  ingest(sample: SensorSample): { accepted: boolean; reason?: string } {
    const req = SENSOR_REQUIRED_PERMISSION[sample.kind];
    if (!this.permissions.has(req)) {
      return { accepted: false, reason: `PERMISSION_DENIED:${req}` };
    }
    switch (sample.kind) {
      case 'MPU6050':
        this.mpuBuffer.push(sample);
        break;
      case 'MAX30102':
        this.ppgBuffer.push(sample);
        break;
      case 'INMP441':
        this.audioBuffer.push(sample);
        break;
      case 'GPS':
        this.gpsBuffer.push(sample);
        break;
    }
    return { accepted: true };
  }
}
