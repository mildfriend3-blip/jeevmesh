#pragma once

// JeevMesh ESP32-S3 Hardware Pin Map & Protocol Constants
// Verify board schematic before flashing physical hardware.

#define JEEVMESH_FW_VERSION "0.1.0"

// Hardware SOS Tactile Button (Active Low, Internal Pullup)
#define PIN_SOS_BUTTON      4
#define PIN_STATUS_LED      2

// Shared I2C Bus (MPU6050 IMU + MAX30102 PPG)
#define PIN_I2C_SDA         8
#define PIN_I2C_SCL         9
#define I2C_ADDR_MPU6050    0x68
#define I2C_ADDR_MAX30102   0x57

// INMP441 I2S Digital Microphone
#define PIN_I2S_SCK         12
#define PIN_I2S_WS          11
#define PIN_I2S_SD          10

// GNSS / GPS Module (UART1 NMEA 9600bps)
#define PIN_GPS_RX          17
#define PIN_GPS_TX          18
#define GPS_BAUD_RATE       9600

// JeevMesh BLE GATT Service & Characteristics
#define JEEVMESH_BLE_SERVICE_UUID   "7a6d0001-4a65-6576-4d65-736800000001"
#define JEEVMESH_CHAR_SOS_TX_UUID   "7a6d0002-4a65-6576-4d65-736800000001"
#define JEEVMESH_CHAR_HEALTH_UUID   "7a6d0003-4a65-6576-4d65-736800000001"
#define JEEVMESH_CHAR_CTRL_UUID     "7a6d0004-4a65-6576-4d65-736800000001"

// Sensor Ring Buffer Capacities (volatile SRAM, zero raw audio retention)
#define JM_MPU_RING_CAP     64
#define JM_PPG_RING_CAP     16
#define JM_AUDIO_RING_CAP   16
