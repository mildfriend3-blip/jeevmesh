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


---

## 5. Cloudflare Workers Deployment (the live site)

Two Workers, one D1 database:

| Worker | Source | Serves |
|---|---|---|
| `jeevmesh-api` | `apps/cf-api/src/index.ts` | the REST API + D1 |
| `jeevmesh-web` | `apps/web` static export | the five portals |

### 5.1 One-time setup

Signing keys are **Worker secrets**, never files in the repository:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
npx wrangler secret put JWT_ACCESS_SECRET --name jeevmesh-api   # required
npx wrangler secret put IDENTITY_PEPPER  --name jeevmesh-api   # recommended
```

`JWT_ACCESS_SECRET` is required. Without it the API answers `/health` with
`authMode: MISCONFIGURED_NO_JWT_SECRET` and refuses every authenticated request — it
does **not** fall back to a default key.

`ALLOW_SANDBOX_OTP_RETURN=true` is a demo-only switch that returns the citizen OTP in
the API response. It is off by default. With it on, anyone who can reach the endpoint
can sign in as any citizen; enable it only on a synthetic-data deployment.

### 5.2 Build

```bash
npm run build:cf
```

That builds the API bundle and the web static export with `NEXT_PUBLIC_API_URL` baked
in, then verifies the emitted bundle actually contains it before writing the deployable
output. Set `NEXT_PUBLIC_API_URL` yourself to target a different API origin.

### 5.3 Deploy

```bash
export CLOUDFLARE_API_TOKEN=...      # Workers Scripts:Edit + D1:Edit
export CLOUDFLARE_ACCOUNT_ID=...
npm run deploy:cf                    # applies D1 migrations, then deploys both Workers
```

### 5.4 Rate limiting

The Worker carries a per-isolate sliding-window limiter (20 req/min on `/api/v1/auth/*`,
120/min on writes, 600/min on reads). Workers scale out, so that is a floor, not a
ceiling — back it with a WAF rule:

> Security → WAF → Rate limiting rules → new rule
> - Path: `/api/v1/auth/*`
> - Requests: 10 per 1 minute per IP
> - Action: Block

### 5.5 Verify after deploying

```bash
curl -s https://jeevmesh-api.mildfriend3-actionproof.workers.dev/health
```

Expected: `"authMode":"CONFIGURED"` and `"sandboxOtpInResponse":false`. Anything else
means the deployment is not ready to be shown to anyone.
