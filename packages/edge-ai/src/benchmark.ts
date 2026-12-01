import { MultiSensorIngestionPipeline, type SensorSample } from './ringBuffer.js';
import { runOnDeviceSafetyInference } from './inference.js';

export interface BenchmarkScenario {
  name: string;
  expectedTrigger: boolean;
  samples: SensorSample[];
  nowMs: number;
}

export interface BenchmarkMetrics {
  totalScenarios: number;
  truePositives: number;
  falsePositives: number;
  trueNegatives: number;
  falseNegatives: number;
  precision: number;
  recall: number;
  falseTriggerRate: number;
}

export function evaluateSyntheticBenchmark(scenarios: BenchmarkScenario[]): BenchmarkMetrics {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;

  for (const sc of scenarios) {
    const pipeline = new MultiSensorIngestionPipeline();
    pipeline.setPermission('MOTION_SENSORS', true);
    pipeline.setPermission('MICROPHONE', true);
    pipeline.setPermission('WEARABLE_PPG', true);
    for (const s of sc.samples) {
      pipeline.ingest(s);
    }
    const res = runOnDeviceSafetyInference(pipeline, sc.nowMs);
    if (sc.expectedTrigger && res.triggered) tp += 1;
    else if (!sc.expectedTrigger && res.triggered) fp += 1;
    else if (!sc.expectedTrigger && !res.triggered) tn += 1;
    else fn += 1;
  }

  const negatives = fp + tn;
  return {
    totalScenarios: scenarios.length,
    truePositives: tp,
    falsePositives: fp,
    trueNegatives: tn,
    falseNegatives: fn,
    precision: tp + fp === 0 ? 1 : Number((tp / (tp + fp)).toFixed(3)),
    recall: tp + fn === 0 ? 1 : Number((tp / (tp + fn)).toFixed(3)),
    falseTriggerRate: negatives === 0 ? 0 : Number((fp / negatives).toFixed(3)),
  };
}
