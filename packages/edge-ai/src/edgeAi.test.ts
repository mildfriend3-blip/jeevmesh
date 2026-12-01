import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  MultiSensorIngestionPipeline,
  VoiceDistressDetector,
  evaluate30SecHeartbeatCheck,
  evaluateAllSensors,
  evaluateSyntheticBenchmark,
  runOnDeviceSafetyInference,
  type BenchmarkScenario,
} from './index.js';

describe('@jeevmesh/edge-ai', () => {
  it('gates ingestion by permission and purges volatile buffers upon revocation', () => {
    const pipeline = new MultiSensorIngestionPipeline();
    const denied = pipeline.ingest({
      kind: 'INMP441',
      timestampMs: 1000,
      rmsDbfs: -20,
      spectralCentroidHz: 900,
      voiceActivityRatio: 0.8,
    });
    assert.equal(denied.accepted, false);

    pipeline.setPermission('MICROPHONE', true);
    const ok = pipeline.ingest({
      kind: 'INMP441',
      timestampMs: 1000,
      rmsDbfs: -20,
      spectralCentroidHz: 900,
      voiceActivityRatio: 0.8,
    });
    assert.equal(ok.accepted, true);
    assert.equal(pipeline.audioBuffer.length, 1);

    // Revoke must immediately clear buffer
    pipeline.setPermission('MICROPHONE', false);
    assert.equal(pipeline.audioBuffer.length, 0);
  });

  it('detects sensor disconnection and invalid PPG readings', () => {
    const pipeline = new MultiSensorIngestionPipeline();
    pipeline.setPermission('WEARABLE_PPG', true);
    pipeline.ingest({
      kind: 'MAX30102',
      timestampMs: 1000,
      heartRateBpm: 999,
      spo2Percent: 98,
      signalQuality: 0.9,
    });
    const health = evaluateAllSensors(pipeline, 2000);
    const ppg = health.find((h) => h.sensor === 'MAX30102');
    assert.equal(ppg?.status, 'INVALID_DATA');
  });

  it('measures synthetic benchmark precision, recall, and false-trigger rate', () => {
    const t0 = 10_000;
    const scenarios: BenchmarkScenario[] = [
      {
        name: 'Normal walking',
        expectedTrigger: false,
        nowMs: t0 + 1000,
        samples: Array.from({ length: 8 }, (_, i) => ({
          kind: 'MPU6050' as const,
          timestampMs: t0 + i * 100,
          axG: 0.1,
          ayG: 0.2,
          azG: 1.0 + (i % 2) * 0.2,
          gxDps: 5,
          gyDps: 5,
          gzDps: 5,
        })),
      },
      {
        name: 'Brief phone tap without stillness',
        expectedTrigger: false,
        nowMs: t0 + 1000,
        samples: [
          { kind: 'MPU6050', timestampMs: t0 + 100, axG: 0, ayG: 0, azG: 3.1, gxDps: 0, gyDps: 0, gzDps: 0 },
          { kind: 'MPU6050', timestampMs: t0 + 200, axG: 0.5, ayG: 0.4, azG: 1.4, gxDps: 20, gyDps: 10, gzDps: 5 },
          { kind: 'MPU6050', timestampMs: t0 + 300, axG: -0.2, ayG: 0.1, azG: 0.8, gxDps: 15, gyDps: 10, gzDps: 5 },
          { kind: 'MPU6050', timestampMs: t0 + 400, axG: 0.4, ayG: 0.3, azG: 1.3, gxDps: 12, gyDps: 8, gzDps: 4 },
          { kind: 'MPU6050', timestampMs: t0 + 500, axG: 0.0, ayG: 0.2, azG: 0.9, gxDps: 10, gyDps: 4, gzDps: 2 },
        ],
      },
      {
        name: 'Severe fall with free-fall, high-G impact, and stillness',
        expectedTrigger: true,
        nowMs: t0 + 1000,
        samples: [
          { kind: 'MPU6050', timestampMs: t0 + 100, axG: 0.1, ayG: 0.1, azG: 0.3, gxDps: 90, gyDps: 40, gzDps: 10 },
          { kind: 'MPU6050', timestampMs: t0 + 200, axG: 2.0, ayG: 1.5, azG: 3.2, gxDps: 180, gyDps: 90, gzDps: 30 },
          { kind: 'MPU6050', timestampMs: t0 + 300, axG: 0.0, ayG: 0.0, azG: 1.0, gxDps: 0, gyDps: 0, gzDps: 0 },
          { kind: 'MPU6050', timestampMs: t0 + 400, axG: 0.01, ayG: 0.0, azG: 1.0, gxDps: 0, gyDps: 0, gzDps: 0 },
          { kind: 'MPU6050', timestampMs: t0 + 500, axG: 0.0, ayG: 0.01, azG: 1.0, gxDps: 0, gyDps: 0, gzDps: 0 },
          { kind: 'MPU6050', timestampMs: t0 + 600, axG: 0.0, ayG: 0.0, azG: 1.0, gxDps: 0, gyDps: 0, gzDps: 0 },
          { kind: 'MPU6050', timestampMs: t0 + 700, axG: 0.0, ayG: 0.0, azG: 1.0, gxDps: 0, gyDps: 0, gzDps: 0 },
        ],
      },
    ];

    const metrics = evaluateSyntheticBenchmark(scenarios);
    assert.equal(metrics.truePositives, 1);
    assert.equal(metrics.falsePositives, 0);
    assert.equal(metrics.recall, 1);
    assert.equal(metrics.falseTriggerRate, 0);

    // Ensure advisory disclaimer is always attached
    const p = new MultiSensorIngestionPipeline();
    const res = runOnDeviceSafetyInference(p, t0);
    assert.match(res.advisoryDisclaimer, /NOT provide medical diagnoses/i);
  });

  it('triggers women safety SOS after 3x "Durga Maa Bachav" utterances in rolling window', () => {
    const detector = new VoiceDistressDetector(3, 20_000);
    const s1 = detector.processTranscript('durga maa bachav', 1000);
    assert.equal(s1.triggered, false);
    assert.equal(s1.matchesInWindow, 1);

    const s2 = detector.processTranscript('durga ma bchav', 4000);
    assert.equal(s2.triggered, false);
    assert.equal(s2.matchesInWindow, 2);

    const s3 = detector.processTranscript('durga maa bachao please', 7000);
    assert.equal(s3.triggered, true);
    assert.equal(s3.matchesInWindow, 3);
  });

  it('detects abnormal 30s heartbeat check and stays normal inside safe band', () => {
    const ok = evaluate30SecHeartbeatCheck(78, 98);
    assert.equal(ok.abnormal, false);

    const high = evaluate30SecHeartbeatCheck(156, 97);
    assert.equal(high.abnormal, true);
    assert.match(high.reason ?? '', /Elevated heart rate/);
  });
});
