# JeevMesh Local Development Setup

## Requirements
- **Node.js:** `>= 20.0.0` (verified on `v24.14.1`)
- **npm:** `>= 10.0.0` (verified on `11.11.0`)
- **PostgreSQL:** Optional locally (`DB_DRIVER=pglite` runs real embedded PostgreSQL in Node.js; set `DB_DRIVER=postgres` for external PostgreSQL).
- **C++ Host Tests (Optional):** `g++` (C++17) for host verification of `firmware/esp32-s3` sensor fusion & ring buffer logic.
- **Android Build (Optional):** JDK 17+, Android SDK 34, Gradle, React Native CLI.
- **ESP32-S3 Flashing (Optional):** PlatformIO (`pio`).

## Step-by-Step Local Run
1. Install workspace dependencies:
   ```bash
   npm install
   ```
2. Create `.env` from template:
   ```bash
   cp .env.example .env
   ```
3. Run all automated unit, integration, and security tests:
   ```bash
   npm test
   ```
4. Start the API server (`http://127.0.0.1:4000`):
   ```bash
   npm run dev:api
   ```
5. Start the Next.js Web Portal (`http://localhost:3000`):
   ```bash
   npm run dev:web
   ```
