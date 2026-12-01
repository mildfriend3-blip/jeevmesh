# JeevMesh Setup & Deployment Instructions

## 1. Local Setup
- **Prerequisites:** Node.js `>= 20`, npm `>= 10`. (Optional: PostgreSQL 15+, Android Studio / Gradle for mobile APK builds, PlatformIO for ESP32-S3 flashing).
- Copy `.env.example` to `.env` and adjust ports or database driver (`DB_DRIVER=pglite` requires zero external DB).
- Run `npm install`, `npm test`, and `npm run build`.
- Start API (`npm run dev:api`) and Web (`npm run dev:web`).

## 2. Staging Deployment (Recommended Before Production)
1. Provision a managed PostgreSQL database and apply `apps/api/migrations/001_initial.sql`.
2. Configure staging environment variables:
   - `NODE_ENV=staging`
   - `DB_DRIVER=postgres`
   - `DATABASE_URL=postgresql://...`
   - `ENABLE_DEMO_SEED=false` (or `true` only on isolated QA staging)
   - `COOKIE_SECURE=true`
   - Unique `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CSRF_SECRET`.
3. Build and run `@jeevmesh/api` behind a TLS reverse proxy (Nginx, Caddy, or Cloud Load Balancer).
4. Build `@jeevmesh/web` (`npm run build -w @jeevmesh/web`) with `NEXT_PUBLIC_API_URL` pointing to your staging API origin and `NEXT_PUBLIC_SHOW_DEMO_BANNER=false` for production-like staging.
5. Verify `/health`, citizen SOS offline sync, RBAC isolation, and analytics before promoting to production.

## 3. Android Companion App Build
1. Open `apps/mobile` inside a React Native Android build environment with Android SDK 34 & JDK 17+.
2. Register `JeevMeshPackage()` in `MainApplication.kt`.
3. Run `npx react-native run-android` against an emulator or physical Android device.

## 4. ESP32-S3 Firmware Build
1. Open `firmware/esp32-s3` in PlatformIO (`pio`).
2. Verify GPIO pin assignments in `include/jeevmesh_config.h` against your wiring schematic.
3. Run `pio run -e esp32s3 -t upload` with an ESP32-S3 DevKitC connected over USB.
