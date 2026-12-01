#include "sensor_fusion.h"
#include <cmath>

namespace jeevmesh {

namespace {
constexpr uint8_t PERM_MOTION = 1 << 0;
constexpr uint8_t PERM_PPG    = 1 << 1;
constexpr uint8_t PERM_AUDIO  = 1 << 2;
constexpr uint8_t PERM_GPS    = 1 << 3;
}  // namespace

EdgeSafetyDecision evaluateEdgeSafety(
    const StaticRingBuffer<ImuSample, 64>& imuRing,
    const StaticRingBuffer<PpgSample, 16>& ppgRing,
    const StaticRingBuffer<AudioFeatureSample, 16>& audioRing,
    const GpsFix& latestGps,
    bool manualSosPressed,
    uint8_t permissionMask,
    uint32_t nowMs) {

  EdgeSafetyDecision out{};
  out.manualSosActive = manualSosPressed;

  // 1. Evaluate MPU6050 IMU
  if ((permissionMask & PERM_MOTION) == 0) {
    out.imuFault = SensorFault::PERMISSION_REVOKED;
  } else if (imuRing.empty() || (nowMs - imuRing.latest().timestampMs) > 5000) {
    out.imuFault = SensorFault::DISCONNECTED;
  } else {
    const auto& s = imuRing.latest();
    if (!std::isfinite(s.axG) || !std::isfinite(s.ayG) || !std::isfinite(s.azG) ||
        std::fabs(s.axG) > 32.0f || std::fabs(s.ayG) > 32.0f || std::fabs(s.azG) > 32.0f) {
      out.imuFault = SensorFault::INVALID_READING;
    } else {
      out.imuFault = SensorFault::OK;
      float maxG = 0.0f;
      for (std::size_t i = 0; i < imuRing.size(); ++i) {
        const auto& sample = imuRing.at(i);
        const float mag = std::sqrt(
            sample.axG * sample.axG + sample.ayG * sample.ayG + sample.azG * sample.azG);
        if (mag > maxG) maxG = mag;
      }
      if (maxG >= 2.8f) {
        out.impactDetected = true;
        out.riskScore += 0.55f;
      }
    }
  }

  // 2. Evaluate MAX30102 PPG (advisory only, never diagnostic)
  if ((permissionMask & PERM_PPG) == 0) {
    out.ppgFault = SensorFault::PERMISSION_REVOKED;
  } else if (ppgRing.empty() || (nowMs - ppgRing.latest().timestampMs) > 8000) {
    out.ppgFault = SensorFault::DISCONNECTED;
  } else {
    const auto& p = ppgRing.latest();
    if (!std::isfinite(p.heartRateBpm) || p.heartRateBpm < 25.0f || p.heartRateBpm > 240.0f ||
        p.spo2Pct < 50.0f || p.spo2Pct > 100.0f) {
      out.ppgFault = SensorFault::INVALID_READING;
    } else {
      out.ppgFault = SensorFault::OK;
      if (p.quality >= 0.5f && (p.heartRateBpm >= 145.0f || p.heartRateBpm <= 42.0f)) {
        out.riskScore += 0.15f;
      }
    }
  }

  // 3. Evaluate INMP441 volatile acoustic level
  if ((permissionMask & PERM_AUDIO) == 0) {
    out.audioFault = SensorFault::PERMISSION_REVOKED;
  } else if (audioRing.empty() || (nowMs - audioRing.latest().timestampMs) > 5000) {
    out.audioFault = SensorFault::DISCONNECTED;
  } else {
    const auto& a = audioRing.latest();
    if (!std::isfinite(a.rmsDbfs) || a.rmsDbfs > 0.0f || a.rmsDbfs < -120.0f) {
      out.audioFault = SensorFault::INVALID_READING;
    } else {
      out.audioFault = SensorFault::OK;
      if (a.rmsDbfs >= -18.0f) {
        out.acousticSpike = true;
        out.riskScore += 0.25f;
      }
    }
  }

  // 4. Evaluate GPS fix validity
  if ((permissionMask & PERM_GPS) == 0) {
    out.gpsFault = SensorFault::PERMISSION_REVOKED;
  } else if (!latestGps.valid || (nowMs - latestGps.timestampMs) > 15000) {
    out.gpsFault = SensorFault::DISCONNECTED;
  } else if (std::fabs(latestGps.latitude) > 90.0 || std::fabs(latestGps.longitude) > 180.0) {
    out.gpsFault = SensorFault::INVALID_READING;
  } else {
    out.gpsFault = SensorFault::OK;
  }

  if (manualSosPressed) {
    out.riskScore = 1.0f;
  } else if (out.riskScore > 1.0f) {
    out.riskScore = 1.0f;
  }

  return out;
}

}  // namespace jeevmesh
