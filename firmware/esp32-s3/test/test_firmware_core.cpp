#include <cassert>
#include <iostream>
#include "ring_buffer.h"
#include "sensor_fusion.h"

int main() {
  using namespace jeevmesh;

  StaticRingBuffer<ImuSample, 64> imu;
  StaticRingBuffer<PpgSample, 16> ppg;
  StaticRingBuffer<AudioFeatureSample, 16> audio;
  GpsFix gps{1000, 23.3441, 85.3096, 1.2f, 8, true};

  // Manual SOS must work even when all sensor permissions are revoked (mask = 0)
  auto manualOnly = evaluateEdgeSafety(imu, ppg, audio, gps, true, 0x00, 1500);
  assert(manualOnly.manualSosActive == true);
  assert(manualOnly.riskScore == 1.0f);
  assert(manualOnly.imuFault == SensorFault::PERMISSION_REVOKED);

  // Impact + acoustic spike fusion test
  imu.push({1000, 2.5f, 1.5f, 2.0f});
  audio.push({1100, -14.0f});
  auto fused = evaluateEdgeSafety(imu, ppg, audio, gps, false, 0x0F, 1500);
  assert(fused.impactDetected == true);
  assert(fused.acousticSpike == true);
  assert(fused.riskScore >= 0.75f);
  assert(fused.gpsFault == SensorFault::OK);

  std::cout << "ESP32-S3 firmware core logic host tests passed.\n";
  return 0;
}
