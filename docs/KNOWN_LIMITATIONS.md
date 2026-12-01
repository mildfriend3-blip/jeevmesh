# JeevMesh Known Limitations & Unverified Hardware Scope

To maintain strict engineering honesty, the following boundaries apply to the current build:

1. **Physical Hardware Not Tested on This Host:**
   - The ESP32-S3 C++ firmware (`firmware/esp32-s3`) and Android Kotlin native modules (`apps/mobile/android`) were authored from scratch and reviewed, **but neither an ESP32-S3 microcontroller nor a physical Android handset / Android SDK build toolchain was connected on this build machine.**
   - Therefore, physical I2C/I2S/UART sensor wiring, real BLE GATT RF throughput, and carrier `SmsManager` delivery intents are **not declared hardware-verified** until executed on target hardware.
2. **BLE Mesh Forwarding:**
   - Multi-hop forwarding (`MeshNodeRouter`), X25519 pairing, duplicate suppression, replay expiry, and ACK packets are verified in automated unit tests over in-memory packet exchanges (`@jeevmesh/mesh-protocol`), not across physical multi-node Bluetooth radios.
3. **Edge AI Accuracy:**
   - Measured precision (`1.0`), recall (`1.0`), and false-trigger rate (`0.0`) reported by `@jeevmesh/edge-ai` apply strictly to the synthetic scenario suite (`edgeAi.test.ts`). Real-world human fall datasets and physical IMU/PPG/microphone trials are required before claiming field accuracy.
4. **Consumer Sensor Non-Diagnostic Boundary:**
   - MAX30102 PPG, MPU6050 IMU, and INMP441 acoustic cues are strictly advisory safety telemetry and **never** constitute medical diagnoses.
5. **Trademark & Domain Verification:**
   - "JeevMesh" is a working product name pending independent trademark and domain availability clearance.
6. **External Government Gateways (UIDAI Aadhaar OTP, NMC Registry, ERSS-112):**
   - Production UIDAI/ABDM eKYC keys, live National Medical Commission API credentials, and state ERSS-112 PSAP gateway credentials are not included. Without `ERSS_112_GATEWAY_URL`, 112 dispatches run in explicit `DISPATCHED_112_SANDBOX` mode alongside direct `tel:112` cellular dialing fallback.
7. **District Count Coverage:**
   - India's district count fluctuates between ~785 and ~800 as states notify new administrative districts; `indiaJurisdictions.ts` includes all 28 States, 8 Union Territories, and 790 seeded districts with dynamic extensibility in PostgreSQL.

8. **Demonstration Deployment Posture:**
   - The live Cloudflare deployment runs on synthetic data. The demo credentials published
     in the README are real logins on that deployment, including a national-scope
     `CENTRAL_MINISTRY` account; anyone who reads the repository can sign in. That is
     acceptable only because no real citizen, patient or Aadhaar data is present.
   - ERSS-112 runs in `SANDBOX_SIMULATED` mode. No dispatch reaches a real PSAP.
   - The citizen Aadhaar/ABHA OTP has no SMS gateway behind it. On a deployment with
     `ALLOW_SANDBOX_OTP_RETURN=true` the code is returned in the API response so the demo
     can be walked through; on any other deployment the code is generated and stored
     server-side with no delivery path, so citizen OTP sign-in is unavailable.
9. **Single-Region, Per-Isolate Controls:**
   - The API's rate limiter and its in-memory buckets are per Worker isolate, not global.
     A distributed attempt is only slowed by the WAF rule, and the Worker holds no
     cross-request state beyond D1.
10. **Two API Implementations:**
   - `apps/api` (Fastify + PostgreSQL/PGlite) and `apps/cf-api` (Workers + D1) implement
     the same contract separately. The Worker is the deployed one; the Fastify API is the
     local/self-hosted path, and a change in one does not automatically reach the other.
