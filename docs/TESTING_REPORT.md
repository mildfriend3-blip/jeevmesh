# JeevMesh Testing & Validation Report

## Automated Test Results (Executed Post-Final Edit)

| Package / Target | Runner / Compiler | Result | Coverage Summary |
|---|---|---|---|
| `@jeevmesh/shared` | `tsc` + `node --test` | **6 / 6 passed** | 28 States + 8 UTs + ~785+ districts dataset check, District/State/Central jurisdiction isolation, truthful delivery state machine, deterministic lifecycle conflict resolution, RBAC capabilities |
| `@jeevmesh/offline-engine` | `tsc` + `node --test` | **3 / 3 passed** | Offline SOS creation, duplicate `clientEventId` prevention, AES-256-GCM encrypted restart persistence, `DELIVERY_UNKNOWN` -> `DELIVERED_CONFIRMED` recovery, TTL `EXPIRED` |
| `@jeevmesh/mesh-protocol` | `tsc` + `node --test` | **3 / 3 passed** | X25519 ECDH pairing + SAS verification, bounded multi-hop forwarding, duplicate packet suppression, replay/expiry/MAC tamper rejection, 160-char SMS fallback encode/decode |
| `@jeevmesh/edge-ai` | `tsc` + `node --test` | **3 / 3 passed** | Permission-gated ingestion + immediate buffer purge on revocation, sensor disconnection & invalid PPG detection, synthetic benchmark evaluation (`precision=1`, `recall=1`, `falseTriggerRate=0` on 3 synthetic scenarios) |
| `@jeevmesh/api` | `tsc` + `node --test` (PGlite real PostgreSQL) | **12 / 12 passed** | Privilege escalation block, idempotent offline sync + ERSS-112 dispatch, cross-user IDOR block, Responder/Commander RBAC, all 36 State/UT & ~785+ District Hospital logins, Aadhaar/ABHA OTP flow without raw Aadhaar storage, Doctor NMC registry verification, Health Worker & Ambulance logins, strict District vs State vs Central Ministry isolation (`403 JURISDICTION_FORBIDDEN`), Governance & k-anonymous (`k=3`) Analytics isolation, JSON export & deletion, tenant isolation, CSRF & parameterized SQLi regression |
| `firmware/esp32-s3` (C++17 host core) | `g++ -std=c++17` | **Passed** | `StaticRingBuffer` + `evaluateEdgeSafety` manual SOS bypass when permissions = `0x00`, IMU + acoustic fusion, sensor fault codes |
| `@jeevmesh/web` | `next build` & `tsc --noEmit` | **Passed** | TypeScript strict check + production Next.js 15 build across all portals (`/`, `/citizen`, `/responder`, `/command`, `/governance`, `/analytics`) |

## Not Executed on Target Hardware / External Government Gateways
- **Android Kotlin Native Modules & APK (`apps/mobile`):** TypeScript/Kotlin sources implemented, but Android SDK/Gradle/ADB device testing was not available on this host.
- **ESP32-S3 Flashing & Physical Sensors (`firmware/esp32-s3`):** Host C++ core logic verified with `g++`, while physical I2C/I2S/UART sensor wiring and NimBLE RF transmission require flashing a physical ESP32-S3 board.
- **Live UIDAI / NMC / ERSS-112 Gateways:** Tested against local sandbox eKYC OTP, local `medical_license_registry`, and `DISPATCHED_112_SANDBOX` bridge; production government API keys are not bundled.
