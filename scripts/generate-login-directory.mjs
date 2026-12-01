import { writeFileSync } from 'node:fs';
import { INDIA_STATES_AND_UTS, getAllDistrictEntries } from '../packages/shared/dist/index.js';

const districts = getAllDistrictEntries();

const stateRows = INDIA_STATES_AND_UTS.map(
  (s) =>
    `| ${s.name} | ${s.kind === 'STATE' ? 'State' : 'UT'} | \`${s.code}\` | \`STATE-${s.code}\` | \`state.${s.code.toLowerCase()}@demo.jeevmesh.in\` | ${s.districts.length} |`
).join('\n');

const districtRows = districts
  .map(
    (d) =>
      `| ${d.stateName} | ${d.districtName} | \`${d.districtCode}\` | \`HOSP-${d.districtCode}\` | \`PHC-${d.districtCode}\` | \`HW-${d.districtCode}\` | \`AMB-${d.districtCode}\` |`
  )
  .join('\n');

const dirDoc = `# JeevMesh Complete India Login Directory

> **Development/Staging Seed Notice:** Seeded demo credentials below use development password \`JeevMeshDemo!2026\` when \`ENABLE_DEMO_SEED=true\` (disabled in production).

- **Central Ministry (\`CENTRAL_MINISTRY\` — All India Scope):** Credential ID \`MOHFW-CENTRAL-IN\` · Email \`central@mohfw.demo.jeevmesh.in\`
- **Doctors (\`DOCTOR\` — NMC/SMC Verified):** \`NMC-JH-2026-1042\` (Ranchi), \`NMC-MH-2026-2201\` (Pune), \`SMC-DL-2026-3310\` (New Delhi)
- **Citizens (\`CITIZEN\` — Aadhaar/ABHA OTP):** Use any 12-digit Aadhaar or 14-digit ABHA ID in Citizen OTP login.

## 1. All 28 States & 8 Union Territories (\`STATE_MINISTRY\` — State/UT Scope)

| State / UT | Type | Code | State Ministry Login ID | Email | Districts |
|---|---|---|---|---|---|
${stateRows}

## 2. All ${districts.length} Districts Across India (District-Only Scope)

Every district has 4 dedicated role logins:
- \`DISTRICT_HOSPITAL\`: \`HOSP-<DISTRICT_CODE>\`
- \`HEALTH_CENTRE\` (PHC/CHC): \`PHC-<DISTRICT_CODE>\`
- \`HEALTH_WORKER\` (ASHA / First-Aid): \`HW-<DISTRICT_CODE>\`
- \`AMBULANCE_OPERATOR\` (112/108): \`AMB-<DISTRICT_CODE>\`

| State / UT | District | District Code | District Hospital ID | Health Centre (PHC) ID | Health Worker ID | Ambulance Operator ID |
|---|---|---|---|---|---|---|
${districtRows}
`;

writeFileSync('docs/INDIA_LOGIN_DIRECTORY.md', dirDoc, 'utf8');

const readme = `# JeevMesh

**Local Response. Connected Care. Even Offline.**

## Live Cloudflare Deployment

- **Live Web Platform (All 5 Portals):** https://jeevmesh-web.mildfriend3-actionproof.workers.dev
- **Live Backend API + D1 Database:** https://jeevmesh-api.mildfriend3-actionproof.workers.dev
- **API Health Check:** https://jeevmesh-api.mildfriend3-actionproof.workers.dev/health

> *Working Name Notice:* "JeevMesh" is a working product name pending independent trademark and domain availability checks prior to commercial release.

JeevMesh is an offline-first emergency response, ERSS-112 connected, and privacy-preserving personal safety platform engineered from scratch.

## Architecture & Modules
- **Five Web Portals** (\`apps/web\`, Next.js + TypeScript + Tailwind CSS)
- **PostgreSQL-backed API & Geo-Scoped RBAC Engine** (\`apps/api\`, Fastify + PostgreSQL / embedded PGlite)
- **AES-256-GCM Encrypted Offline-First Engine** (\`packages/offline-engine\`)
- **Bounded-Hop BLE Forwarding & 160-char SMS Fallback Protocol** (\`packages/mesh-protocol\`)
- **Multi-Sensor Ring Buffer, Fault Detection & On-Device Inference** (\`packages/edge-ai\`)
- **React Native Android Companion App + Native Kotlin Modules** (\`apps/mobile\`)
- **ESP32-S3 Multi-Sensor + NimBLE Firmware** (\`firmware/esp32-s3\`)

## Quick Start (Local Development)

\`\`\`bash
cp .env.example .env
npm install
npm test
npm run dev:api   # http://127.0.0.1:4000 (embedded Postgres via PGlite)
npm run dev:web   # http://localhost:3000
\`\`\`

## Role-Specific Login IDs (All India)

> **Dev Seed Password:** \`JeevMeshDemo!2026\` (active only when \`ENABLE_DEMO_SEED=true\` in non-production environments).

### National, Clinical & Citizen Logins

| Role | Access Scope | Login Method / Credential ID | Notes |
|---|---|---|---|
| \`CITIZEN\` | Own records only | **Aadhaar (12-digit) or ABHA (14-digit) + OTP** | Sandbox OTP hint shown in dev; raw Aadhaar is hashed & masked |
| \`DOCTOR\` | Assigned District | \`NMC-JH-2026-1042\`, \`NMC-MH-2026-2201\`, \`SMC-DL-2026-3310\` | Verified against \`medical_license_registry\` |
| \`CENTRAL_MINISTRY\` | **All India** (28 States, 8 UTs, ${districts.length} Districts) | \`MOHFW-CENTRAL-IN\` (\`central@mohfw.demo.jeevmesh.in\`) | National oversight across every state & district |
| \`GOVERNANCE_ADMIN\` | IoT & Privacy Governance | \`governance@demo.jeevmesh.local\` | Devices, permissions, retention & audit logs |
| \`HEALTH_ANALYST\` | Privacy-Preserving Analytics | \`analyst@demo.jeevmesh.local\` | k-anonymous (\`k=3\`) aggregated reporting |

### Universal District-Level Credential Formula (All ${districts.length} Districts)

Every single district across all **28 States and 8 Union Territories** has 4 provisioned logins strictly scoped to that district:

- **District Hospital (\`DISTRICT_HOSPITAL\`):** \`HOSP-<DISTRICT_CODE>\` (e.g., \`HOSP-JH-RANCHI\`, \`HOSP-MH-PUNE\`, \`HOSP-LA-LEH\`)
- **Health Centre (\`HEALTH_CENTRE\` / PHC / CHC):** \`PHC-<DISTRICT_CODE>\` (e.g., \`PHC-JH-RANCHI\`, \`PHC-KL-ERNAKULAM\`)
- **Trained Health Worker (\`HEALTH_WORKER\` / ASHA / First-Aid):** \`HW-<DISTRICT_CODE>\` (e.g., \`HW-JH-RANCHI\`, \`HW-TN-CHENNAI\`)
- **112 Ambulance Operator (\`AMBULANCE_OPERATOR\`):** \`AMB-<DISTRICT_CODE>\` (e.g., \`AMB-JH-RANCHI\`, \`AMB-DL-NEW-DELHI\`)

### All 28 States & 8 Union Territories (\`STATE_MINISTRY\` — State/UT Scope)

| State / UT | Type | Code | State Ministry Login ID | Email | Districts |
|---|---|---|---|---|---|
${stateRows}

<details>
<summary><strong>Click to expand: All ${districts.length} District Logins (Hospital, Health Centre, Health Worker & 112 Ambulance)</strong></summary>

| State / UT | District | District Code | District Hospital ID | Health Centre (PHC) ID | Health Worker ID | Ambulance Operator ID |
|---|---|---|---|---|---|---|
${districtRows}

</details>

Full standalone directory: [docs/INDIA_LOGIN_DIRECTORY.md](./docs/INDIA_LOGIN_DIRECTORY.md)

## Documentation Index

- [Complete India Login Directory](./docs/INDIA_LOGIN_DIRECTORY.md)
- [Architecture & ADRs](./docs/ARCHITECTURE.md)
- [API Reference](./docs/API.md)
- [Setup Instructions](./docs/SETUP.md)
- [Security Review](./docs/SECURITY_REVIEW.md)
- [Testing Report](./docs/TESTING_REPORT.md)
- [Deployment Instructions](./docs/DEPLOYMENT.md)
- [Known Limitations & Unverified Hardware](./docs/KNOWN_LIMITATIONS.md)
- [Brand & Design System](./docs/BRAND_SYSTEM.md)
`;

writeFileSync('README.md', readme, 'utf8');
console.log(
  `Generated README.md and docs/INDIA_LOGIN_DIRECTORY.md for ${districts.length} districts across ${INDIA_STATES_AND_UTS.length} States/UTs.`
);
