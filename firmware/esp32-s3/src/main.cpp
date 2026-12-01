#ifndef JEEVMESH_HOST_TEST
#include <Arduino.h>
#include <Wire.h>
#include <driver/i2s.h>
#include <NimBLEDevice.h>
#include <cmath>
#include <cstdio>

#include "jeevmesh_config.h"
#include "ring_buffer.h"
#include "sensor_fusion.h"

using namespace jeevmesh;

static StaticRingBuffer<ImuSample, JM_MPU_RING_CAP> g_imuRing;
static StaticRingBuffer<PpgSample, JM_PPG_RING_CAP> g_ppgRing;
static StaticRingBuffer<AudioFeatureSample, JM_AUDIO_RING_CAP> g_audioRing;
static GpsFix g_latestGps{};

static volatile bool g_sosButtonTriggered = false;
static uint8_t g_permissionMask = 0x0F;  // Configurable via BLE control characteristic

static NimBLECharacteristic* g_sosChar = nullptr;
static NimBLECharacteristic* g_healthChar = nullptr;

void IRAM_ATTR onSosButtonIsr() {
  g_sosButtonTriggered = true;
}

class ControlCallbacks : public NimBLECharacteristicCallbacks {
  void onWrite(NimBLECharacteristic* pCharacteristic) override {
    std::string val = pCharacteristic->getValue();
    if (!val.empty()) {
      g_permissionMask = static_cast<uint8_t>(val[0]);
      // Immediately clear volatile buffers if permission bit is revoked
      if ((g_permissionMask & (1 << 0)) == 0) g_imuRing.clear();
      if ((g_permissionMask & (1 << 1)) == 0) g_ppgRing.clear();
      if ((g_permissionMask & (1 << 2)) == 0) g_audioRing.clear();
      if ((g_permissionMask & (1 << 3)) == 0) g_latestGps = GpsFix{};
    }
  }
};

static bool readMpu6050(ImuSample& out, uint32_t nowMs) {
  Wire.beginTransmission(I2C_ADDR_MPU6050);
  Wire.write(0x3B);  // ACCEL_XOUT_H
  if (Wire.endTransmission(false) != 0) return false;
  if (Wire.requestFrom(I2C_ADDR_MPU6050, 6, true) != 6) return false;

  int16_t rawX = (Wire.read() << 8) | Wire.read();
  int16_t rawY = (Wire.read() << 8) | Wire.read();
  int16_t rawZ = (Wire.read() << 8) | Wire.read();

  out.timestampMs = nowMs;
  out.axG = rawX / 16384.0f;
  out.ayG = rawY / 16384.0f;
  out.azG = rawZ / 16384.0f;
  return true;
}

static void initInmp441I2s() {
  i2s_config_t cfg = {
      .mode = static_cast<i2s_mode_t>(I2S_MODE_MASTER | I2S_MODE_RX),
      .sample_rate = 16000,
      .bits_per_sample = I2S_BITS_PER_SAMPLE_32BIT,
      .channel_format = I2S_CHANNEL_FMT_ONLY_LEFT,
      .communication_format = I2S_COMM_FORMAT_STAND_I2S,
      .intr_alloc_flags = ESP_INTR_FLAG_LEVEL1,
      .dma_buf_count = 4,
      .dma_buf_len = 256,
      .use_apll = false,
      .tx_desc_auto_clear = false,
      .fixed_mclk = 0,
  };
  i2s_pin_config_t pins = {
      .bck_io_num = PIN_I2S_SCK,
      .ws_io_num = PIN_I2S_WS,
      .data_out_num = I2S_PIN_NO_CHANGE,
      .data_in_num = PIN_I2S_SD,
  };
  i2s_driver_install(I2S_NUM_0, &cfg, 0, nullptr);
  i2s_set_pin(I2S_NUM_0, &pins);
}

static bool sampleInmp441Rms(AudioFeatureSample& out, uint32_t nowMs) {
  int32_t samples[128] = {0};
  size_t bytesRead = 0;
  if (i2s_read(I2S_NUM_0, samples, sizeof(samples), &bytesRead, 5) != ESP_OK || bytesRead == 0) {
    return false;
  }
  const size_t n = bytesRead / sizeof(int32_t);
  double sumSq = 0.0;
  for (size_t i = 0; i < n; ++i) {
    const double norm = static_cast<double>(samples[i] >> 8) / 8388608.0;
    sumSq += norm * norm;
  }
  const double rms = std::sqrt(sumSq / static_cast<double>(n));
  out.timestampMs = nowMs;
  out.rmsDbfs = static_cast<float>(20.0 * std::log10(rms + 1e-6));
  return true;
}

static void initBle() {
  NimBLEDevice::init("JeevMesh-ESP32S3");
  NimBLEDevice::setSecurityAuth(true, true, true);
  NimBLEServer* server = NimBLEDevice::createServer();
  NimBLEService* service = server->createService(JEEVMESH_BLE_SERVICE_UUID);

  g_sosChar = service->createCharacteristic(
      JEEVMESH_CHAR_SOS_TX_UUID, NIMBLE_PROPERTY::READ | NIMBLE_PROPERTY::NOTIFY);
  g_healthChar = service->createCharacteristic(
      JEEVMESH_CHAR_HEALTH_UUID, NIMBLE_PROPERTY::READ | NIMBLE_PROPERTY::NOTIFY);
  NimBLECharacteristic* ctrlChar = service->createCharacteristic(
      JEEVMESH_CHAR_CTRL_UUID, NIMBLE_PROPERTY::WRITE);
  ctrlChar->setCallbacks(new ControlCallbacks());

  service->start();
  NimBLEAdvertising* adv = NimBLEDevice::getAdvertising();
  adv->addServiceUUID(JEEVMESH_BLE_SERVICE_UUID);
  adv->start();
}

void setup() {
  Serial.begin(115200);
  pinMode(PIN_SOS_BUTTON, INPUT_PULLUP);
  pinMode(PIN_STATUS_LED, OUTPUT);
  attachInterrupt(digitalPinToInterrupt(PIN_SOS_BUTTON), onSosButtonIsr, FALLING);

  Wire.begin(PIN_I2C_SDA, PIN_I2C_SCL);
  // Wake MPU6050
  Wire.beginTransmission(I2C_ADDR_MPU6050);
  Wire.write(0x6B);
  Wire.write(0x00);
  Wire.endTransmission(true);

  Serial1.begin(GPS_BAUD_RATE, SERIAL_8N1, PIN_GPS_RX, PIN_GPS_TX);
  initInmp441I2s();
  initBle();
}

void loop() {
  const uint32_t nowMs = millis();

  if (g_permissionMask & (1 << 0)) {
    ImuSample imu{};
    if (readMpu6050(imu, nowMs)) {
      g_imuRing.push(imu);
    }
  }

  if (g_permissionMask & (1 << 2)) {
    AudioFeatureSample aud{};
    if (sampleInmp441Rms(aud, nowMs)) {
      g_audioRing.push(aud);
    }
  }

  const bool manualSos = g_sosButtonTriggered;
  const EdgeSafetyDecision decision = evaluateEdgeSafety(
      g_imuRing, g_ppgRing, g_audioRing, g_latestGps, manualSos, g_permissionMask, nowMs);

  char buf[160];
  std::snprintf(
      buf, sizeof(buf),
      "{\"fw\":\"%s\",\"sos\":%d,\"score\":%.2f,\"imuFault\":%d,\"ppgFault\":%d,\"audFault\":%d,\"gpsFault\":%d}",
      JEEVMESH_FW_VERSION,
      (manualSos || decision.riskScore >= 0.70f) ? 1 : 0,
      decision.riskScore,
      static_cast<int>(decision.imuFault),
      static_cast<int>(decision.ppgFault),
      static_cast<int>(decision.audioFault),
      static_cast<int>(decision.gpsFault));

  if (g_healthChar) {
    g_healthChar->setValue(buf);
    g_healthChar->notify();
  }
  if (manualSos && g_sosChar) {
    digitalWrite(PIN_STATUS_LED, HIGH);
    g_sosChar->setValue(buf);
    g_sosChar->notify();
    g_sosButtonTriggered = false;
  }

  delay(50);
}
#endif
