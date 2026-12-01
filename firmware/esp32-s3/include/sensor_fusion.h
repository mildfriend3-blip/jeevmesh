#pragma once
#include <cstdint>
#include "ring_buffer.h"

namespace jeevmesh {

enum class SensorFault : uint8_t {
  OK = 0,
  DISCONNECTED = 1,
  INVALID_READING = 2,
  PERMISSION_REVOKED = 3
};

struct ImuSample {
  uint32_t timestampMs;
  float axG;
  float ayG;
  float azG;
};

struct PpgSample {
  uint32_t timestampMs;
  float heartRateBpm;
  float spo2Pct;
  float quality;
};

struct AudioFeatureSample {
  uint32_t timestampMs;
  float rmsDbfs;
};

struct GpsFix {
  uint32_t timestampMs;
  double latitude;
  double longitude;
  float hdop;
  uint8_t satellites;
  bool valid;
};

struct EdgeSafetyDecision {
  bool impactDetected;
  bool acousticSpike;
  bool manualSosActive;
  float riskScore;
  SensorFault imuFault;
  SensorFault ppgFault;
  SensorFault audioFault;
  SensorFault gpsFault;
};

EdgeSafetyDecision evaluateEdgeSafety(
    const StaticRingBuffer<ImuSample, 64>& imuRing,
    const StaticRingBuffer<PpgSample, 16>& ppgRing,
    const StaticRingBuffer<AudioFeatureSample, 16>& audioRing,
    const GpsFix& latestGps,
    bool manualSosPressed,
    uint8_t permissionMask,
    uint32_t nowMs);

}  // namespace jeevmesh
