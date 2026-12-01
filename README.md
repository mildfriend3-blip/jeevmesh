# JeevMesh

**Local Response. Connected Care. Even Offline.**

[![Live site](https://img.shields.io/badge/live%20site-visit-5980A6)](https://jeevmesh-web.mildfriend3-actionproof.workers.dev)
[![API health](https://img.shields.io/badge/API-health-1B6B3A)](https://jeevmesh-api.mildfriend3-actionproof.workers.dev/health)
[![CI](https://github.com/mildfriend3-blip/jeevmesh/actions/workflows/ci.yml/badge.svg)](https://github.com/mildfriend3-blip/jeevmesh/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

## Live Cloudflare Deployment

| What | Where |
|---|---|
| **Web platform (all five portals)** | <https://jeevmesh-web.mildfriend3-actionproof.workers.dev> |
| **Backend API + D1 database** | <https://jeevmesh-api.mildfriend3-actionproof.workers.dev> |
| **API health check** | <https://jeevmesh-api.mildfriend3-actionproof.workers.dev/health> |
| **Source** | <https://github.com/mildfriend3-blip/jeevmesh> |

The site and the API are two separate Workers: the web app is a static export that
talks to the API over CORS, and the API's allow-list names the web origin. Both are
built and deployed by one command — see [Deploying](#deploying-to-cloudflare).

> **This is a demonstration deployment.** Every record is synthetic, no government
> gateway is connected (ERSS-112 runs in sandbox mode), and the demo credentials below
> are public by design. It holds no real citizen, patient or Aadhaar data, and it is
> not a substitute for calling 112.

> *Working Name Notice:* "JeevMesh" is a working product name pending independent trademark and domain availability checks prior to commercial release.

JeevMesh is an offline-first emergency response, ERSS-112 connected, and privacy-preserving personal safety platform engineered from scratch.

## Architecture & Modules
- **Five Web Portals** (`apps/web`, Next.js + TypeScript + Tailwind CSS)
- **PostgreSQL-backed API & Geo-Scoped RBAC Engine** (`apps/api`, Fastify + PostgreSQL / embedded PGlite)
- **AES-256-GCM Encrypted Offline-First Engine** (`packages/offline-engine`)
- **Bounded-Hop BLE Forwarding & 160-char SMS Fallback Protocol** (`packages/mesh-protocol`)
- **Multi-Sensor Ring Buffer, Fault Detection & On-Device Inference** (`packages/edge-ai`)
- **React Native Android Companion App + Native Kotlin Modules** (`apps/mobile`)
- **ESP32-S3 Multi-Sensor + NimBLE Firmware** (`firmware/esp32-s3`)

## Quick Start (Local Development)

```bash
cp .env.example .env
npm install
npm test          # 18 tests across the four library packages
npm run dev:api   # http://127.0.0.1:4000 (embedded Postgres via PGlite)
npm run dev:web   # http://localhost:3000
```

The API workspace (`apps/api`) runs PGlite, which is PostgreSQL compiled to WebAssembly:
it needs roughly 4 GB of RAM to run its suite, so `npm test` runs the four library
packages and the API suite is the slow, memory-hungry tail. On a small machine, run
`npm test -w @jeevmesh/shared` and friends individually.

## Deploying to Cloudflare

```bash
# one-time: signing keys live in Worker secrets, never in the repo
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
npx wrangler secret put JWT_ACCESS_SECRET --name jeevmesh-api
npx wrangler secret put IDENTITY_PEPPER  --name jeevmesh-api

# build both Workers, then deploy
npm run build:cf
CLOUDFLARE_API_TOKEN=... npm run deploy:cf
```

`npm run build:cf` builds the API bundle and the web static export **with the API
origin baked in**, and fails if the bundle does not contain it — a static export built
without `NEXT_PUBLIC_API_URL` would call `http://localhost:4000` from the public
internet. Full detail, including the WAF rate-limit rule that backs up the in-Worker
limiter, is in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

The API returns `authMode: MISCONFIGURED_NO_JWT_SECRET` on `/health` and refuses every
authenticated request if the signing secret is missing. That is deliberate: a default
secret in a public repository is a signing key anyone can read.

## Role-Specific Login IDs & Passwords (All India)

| Tier / Role | Access Scope | Credential / Login ID | Password |
|---|---|---|---|
| `CENTRAL_MINISTRY` | **All India** (28 States, 8 UTs, 791 Districts) | `MOHFW-CENTRAL-IN` | `LOkESh@119` |
| `STATE_MINISTRY` | Respective State / UT | `STATE-<STATE_CODE>` (36 logins below) | `INDIa@114` |
| `DISTRICT_HOSPITAL` | Respective District only | `HOSP-<DISTRICT_CODE>` | `India@113` |
| `HEALTH_CENTRE` (PHC) | Respective District only | `PHC-<DISTRICT_CODE>` | `indiA@112` |
| `HEALTH_WORKER` (ASHA) | Respective District only | `HW-<DISTRICT_CODE>` | `India@113` |
| `AMBULANCE_OPERATOR` (112) | Respective District only | `AMB-<DISTRICT_CODE>` | `India@113` |
| `DOCTOR` (NMC/SMC) | Assigned District | `NMC-JH-2026-1042`, `NMC-MH-2026-2201`, `SMC-DL-2026-3310` | `India@113` |
| `CITIZEN` | Own records only | **Aadhaar (12-digit) or ABHA (14-digit) + OTP** | OTP Flow |
| `GOVERNANCE_ADMIN` / `HEALTH_ANALYST` | Governance / k-Anon Analytics | `governance@demo.jeevmesh.local` / `analyst@demo.jeevmesh.local` | `JeevMeshDemo!2026` |

### Universal District-Level Credential Formula (All 791 Districts)

Every single district across all **28 States and 8 Union Territories** has 4 provisioned logins strictly scoped to that district:

- **District Hospital (`DISTRICT_HOSPITAL`):** `HOSP-<DISTRICT_CODE>` (e.g., `HOSP-JH-RANCHI`, `HOSP-MH-PUNE`, `HOSP-LA-LEH`)
- **Health Centre (`HEALTH_CENTRE` / PHC / CHC):** `PHC-<DISTRICT_CODE>` (e.g., `PHC-JH-RANCHI`, `PHC-KL-ERNAKULAM`)
- **Trained Health Worker (`HEALTH_WORKER` / ASHA / First-Aid):** `HW-<DISTRICT_CODE>` (e.g., `HW-JH-RANCHI`, `HW-TN-CHENNAI`)
- **112 Ambulance Operator (`AMBULANCE_OPERATOR`):** `AMB-<DISTRICT_CODE>` (e.g., `AMB-JH-RANCHI`, `AMB-DL-NEW-DELHI`)

### All 28 States & 8 Union Territories (`STATE_MINISTRY` — State/UT Scope)

| State / UT | Type | Code | State Ministry Login ID | Email | Districts |
|---|---|---|---|---|---|
| Andhra Pradesh | State | `AP` | `STATE-AP` | `state.ap@demo.jeevmesh.in` | 26 |
| Arunachal Pradesh | State | `AR` | `STATE-AR` | `state.ar@demo.jeevmesh.in` | 27 |
| Assam | State | `AS` | `STATE-AS` | `state.as@demo.jeevmesh.in` | 35 |
| Bihar | State | `BR` | `STATE-BR` | `state.br@demo.jeevmesh.in` | 38 |
| Chhattisgarh | State | `CG` | `STATE-CG` | `state.cg@demo.jeevmesh.in` | 33 |
| Goa | State | `GA` | `STATE-GA` | `state.ga@demo.jeevmesh.in` | 2 |
| Gujarat | State | `GJ` | `STATE-GJ` | `state.gj@demo.jeevmesh.in` | 34 |
| Haryana | State | `HR` | `STATE-HR` | `state.hr@demo.jeevmesh.in` | 22 |
| Himachal Pradesh | State | `HP` | `STATE-HP` | `state.hp@demo.jeevmesh.in` | 12 |
| Jharkhand | State | `JH` | `STATE-JH` | `state.jh@demo.jeevmesh.in` | 24 |
| Karnataka | State | `KA` | `STATE-KA` | `state.ka@demo.jeevmesh.in` | 31 |
| Kerala | State | `KL` | `STATE-KL` | `state.kl@demo.jeevmesh.in` | 14 |
| Madhya Pradesh | State | `MP` | `STATE-MP` | `state.mp@demo.jeevmesh.in` | 55 |
| Maharashtra | State | `MH` | `STATE-MH` | `state.mh@demo.jeevmesh.in` | 36 |
| Manipur | State | `MN` | `STATE-MN` | `state.mn@demo.jeevmesh.in` | 16 |
| Meghalaya | State | `ML` | `STATE-ML` | `state.ml@demo.jeevmesh.in` | 12 |
| Mizoram | State | `MZ` | `STATE-MZ` | `state.mz@demo.jeevmesh.in` | 11 |
| Nagaland | State | `NL` | `STATE-NL` | `state.nl@demo.jeevmesh.in` | 16 |
| Odisha | State | `OD` | `STATE-OD` | `state.od@demo.jeevmesh.in` | 30 |
| Punjab | State | `PB` | `STATE-PB` | `state.pb@demo.jeevmesh.in` | 23 |
| Rajasthan | State | `RJ` | `STATE-RJ` | `state.rj@demo.jeevmesh.in` | 50 |
| Sikkim | State | `SK` | `STATE-SK` | `state.sk@demo.jeevmesh.in` | 6 |
| Tamil Nadu | State | `TN` | `STATE-TN` | `state.tn@demo.jeevmesh.in` | 38 |
| Telangana | State | `TS` | `STATE-TS` | `state.ts@demo.jeevmesh.in` | 33 |
| Tripura | State | `TR` | `STATE-TR` | `state.tr@demo.jeevmesh.in` | 8 |
| Uttar Pradesh | State | `UP` | `STATE-UP` | `state.up@demo.jeevmesh.in` | 75 |
| Uttarakhand | State | `UK` | `STATE-UK` | `state.uk@demo.jeevmesh.in` | 13 |
| West Bengal | State | `WB` | `STATE-WB` | `state.wb@demo.jeevmesh.in` | 23 |
| Andaman and Nicobar Islands | UT | `AN` | `STATE-AN` | `state.an@demo.jeevmesh.in` | 3 |
| Chandigarh | UT | `CH` | `STATE-CH` | `state.ch@demo.jeevmesh.in` | 1 |
| Dadra and Nagar Haveli and Daman and Diu | UT | `DH` | `STATE-DH` | `state.dh@demo.jeevmesh.in` | 3 |
| Delhi | UT | `DL` | `STATE-DL` | `state.dl@demo.jeevmesh.in` | 11 |
| Jammu and Kashmir | UT | `JK` | `STATE-JK` | `state.jk@demo.jeevmesh.in` | 20 |
| Ladakh | UT | `LA` | `STATE-LA` | `state.la@demo.jeevmesh.in` | 5 |
| Lakshadweep | UT | `LD` | `STATE-LD` | `state.ld@demo.jeevmesh.in` | 1 |
| Puducherry | UT | `PY` | `STATE-PY` | `state.py@demo.jeevmesh.in` | 4 |

<details>
<summary><strong>Click to expand: All 791 District Logins (Hospital, Health Centre, Health Worker & 112 Ambulance)</strong></summary>

| State / UT | District | District Code | District Hospital ID | Health Centre (PHC) ID | Health Worker ID | Ambulance Operator ID |
|---|---|---|---|---|---|---|
| Andhra Pradesh | Alluri Sitharama Raju | `AP-ALLURI-SITHARAMA-RAJU` | `HOSP-AP-ALLURI-SITHARAMA-RAJU` | `PHC-AP-ALLURI-SITHARAMA-RAJU` | `HW-AP-ALLURI-SITHARAMA-RAJU` | `AMB-AP-ALLURI-SITHARAMA-RAJU` |
| Andhra Pradesh | Anakapalli | `AP-ANAKAPALLI` | `HOSP-AP-ANAKAPALLI` | `PHC-AP-ANAKAPALLI` | `HW-AP-ANAKAPALLI` | `AMB-AP-ANAKAPALLI` |
| Andhra Pradesh | Ananthapuramu | `AP-ANANTHAPURAMU` | `HOSP-AP-ANANTHAPURAMU` | `PHC-AP-ANANTHAPURAMU` | `HW-AP-ANANTHAPURAMU` | `AMB-AP-ANANTHAPURAMU` |
| Andhra Pradesh | Annamayya | `AP-ANNAMAYYA` | `HOSP-AP-ANNAMAYYA` | `PHC-AP-ANNAMAYYA` | `HW-AP-ANNAMAYYA` | `AMB-AP-ANNAMAYYA` |
| Andhra Pradesh | Bapatla | `AP-BAPATLA` | `HOSP-AP-BAPATLA` | `PHC-AP-BAPATLA` | `HW-AP-BAPATLA` | `AMB-AP-BAPATLA` |
| Andhra Pradesh | Chittoor | `AP-CHITTOOR` | `HOSP-AP-CHITTOOR` | `PHC-AP-CHITTOOR` | `HW-AP-CHITTOOR` | `AMB-AP-CHITTOOR` |
| Andhra Pradesh | Dr. B.R. Ambedkar Konaseema | `AP-DR-B-R-AMBEDKAR-KONASEEM` | `HOSP-AP-DR-B-R-AMBEDKAR-KONASEEM` | `PHC-AP-DR-B-R-AMBEDKAR-KONASEEM` | `HW-AP-DR-B-R-AMBEDKAR-KONASEEM` | `AMB-AP-DR-B-R-AMBEDKAR-KONASEEM` |
| Andhra Pradesh | East Godavari | `AP-EAST-GODAVARI` | `HOSP-AP-EAST-GODAVARI` | `PHC-AP-EAST-GODAVARI` | `HW-AP-EAST-GODAVARI` | `AMB-AP-EAST-GODAVARI` |
| Andhra Pradesh | Eluru | `AP-ELURU` | `HOSP-AP-ELURU` | `PHC-AP-ELURU` | `HW-AP-ELURU` | `AMB-AP-ELURU` |
| Andhra Pradesh | Guntur | `AP-GUNTUR` | `HOSP-AP-GUNTUR` | `PHC-AP-GUNTUR` | `HW-AP-GUNTUR` | `AMB-AP-GUNTUR` |
| Andhra Pradesh | Kakinada | `AP-KAKINADA` | `HOSP-AP-KAKINADA` | `PHC-AP-KAKINADA` | `HW-AP-KAKINADA` | `AMB-AP-KAKINADA` |
| Andhra Pradesh | Krishna | `AP-KRISHNA` | `HOSP-AP-KRISHNA` | `PHC-AP-KRISHNA` | `HW-AP-KRISHNA` | `AMB-AP-KRISHNA` |
| Andhra Pradesh | Kurnool | `AP-KURNOOL` | `HOSP-AP-KURNOOL` | `PHC-AP-KURNOOL` | `HW-AP-KURNOOL` | `AMB-AP-KURNOOL` |
| Andhra Pradesh | Nandyal | `AP-NANDYAL` | `HOSP-AP-NANDYAL` | `PHC-AP-NANDYAL` | `HW-AP-NANDYAL` | `AMB-AP-NANDYAL` |
| Andhra Pradesh | NTR | `AP-NTR` | `HOSP-AP-NTR` | `PHC-AP-NTR` | `HW-AP-NTR` | `AMB-AP-NTR` |
| Andhra Pradesh | Palnadu | `AP-PALNADU` | `HOSP-AP-PALNADU` | `PHC-AP-PALNADU` | `HW-AP-PALNADU` | `AMB-AP-PALNADU` |
| Andhra Pradesh | Parvathipuram Manyam | `AP-PARVATHIPURAM-MANYAM` | `HOSP-AP-PARVATHIPURAM-MANYAM` | `PHC-AP-PARVATHIPURAM-MANYAM` | `HW-AP-PARVATHIPURAM-MANYAM` | `AMB-AP-PARVATHIPURAM-MANYAM` |
| Andhra Pradesh | Prakasam | `AP-PRAKASAM` | `HOSP-AP-PRAKASAM` | `PHC-AP-PRAKASAM` | `HW-AP-PRAKASAM` | `AMB-AP-PRAKASAM` |
| Andhra Pradesh | Sri Potti Sriramulu Nellore | `AP-SRI-POTTI-SRIRAMULU-NELL` | `HOSP-AP-SRI-POTTI-SRIRAMULU-NELL` | `PHC-AP-SRI-POTTI-SRIRAMULU-NELL` | `HW-AP-SRI-POTTI-SRIRAMULU-NELL` | `AMB-AP-SRI-POTTI-SRIRAMULU-NELL` |
| Andhra Pradesh | Sri Sathya Sai | `AP-SRI-SATHYA-SAI` | `HOSP-AP-SRI-SATHYA-SAI` | `PHC-AP-SRI-SATHYA-SAI` | `HW-AP-SRI-SATHYA-SAI` | `AMB-AP-SRI-SATHYA-SAI` |
| Andhra Pradesh | Srikakulam | `AP-SRIKAKULAM` | `HOSP-AP-SRIKAKULAM` | `PHC-AP-SRIKAKULAM` | `HW-AP-SRIKAKULAM` | `AMB-AP-SRIKAKULAM` |
| Andhra Pradesh | Tirupati | `AP-TIRUPATI` | `HOSP-AP-TIRUPATI` | `PHC-AP-TIRUPATI` | `HW-AP-TIRUPATI` | `AMB-AP-TIRUPATI` |
| Andhra Pradesh | Visakhapatnam | `AP-VISAKHAPATNAM` | `HOSP-AP-VISAKHAPATNAM` | `PHC-AP-VISAKHAPATNAM` | `HW-AP-VISAKHAPATNAM` | `AMB-AP-VISAKHAPATNAM` |
| Andhra Pradesh | Vizianagaram | `AP-VIZIANAGARAM` | `HOSP-AP-VIZIANAGARAM` | `PHC-AP-VIZIANAGARAM` | `HW-AP-VIZIANAGARAM` | `AMB-AP-VIZIANAGARAM` |
| Andhra Pradesh | West Godavari | `AP-WEST-GODAVARI` | `HOSP-AP-WEST-GODAVARI` | `PHC-AP-WEST-GODAVARI` | `HW-AP-WEST-GODAVARI` | `AMB-AP-WEST-GODAVARI` |
| Andhra Pradesh | YSR Kadapa | `AP-YSR-KADAPA` | `HOSP-AP-YSR-KADAPA` | `PHC-AP-YSR-KADAPA` | `HW-AP-YSR-KADAPA` | `AMB-AP-YSR-KADAPA` |
| Arunachal Pradesh | Anjaw | `AR-ANJAW` | `HOSP-AR-ANJAW` | `PHC-AR-ANJAW` | `HW-AR-ANJAW` | `AMB-AR-ANJAW` |
| Arunachal Pradesh | Bichom | `AR-BICHOM` | `HOSP-AR-BICHOM` | `PHC-AR-BICHOM` | `HW-AR-BICHOM` | `AMB-AR-BICHOM` |
| Arunachal Pradesh | Changlang | `AR-CHANGLANG` | `HOSP-AR-CHANGLANG` | `PHC-AR-CHANGLANG` | `HW-AR-CHANGLANG` | `AMB-AR-CHANGLANG` |
| Arunachal Pradesh | Dibang Valley | `AR-DIBANG-VALLEY` | `HOSP-AR-DIBANG-VALLEY` | `PHC-AR-DIBANG-VALLEY` | `HW-AR-DIBANG-VALLEY` | `AMB-AR-DIBANG-VALLEY` |
| Arunachal Pradesh | East Kameng | `AR-EAST-KAMENG` | `HOSP-AR-EAST-KAMENG` | `PHC-AR-EAST-KAMENG` | `HW-AR-EAST-KAMENG` | `AMB-AR-EAST-KAMENG` |
| Arunachal Pradesh | East Siang | `AR-EAST-SIANG` | `HOSP-AR-EAST-SIANG` | `PHC-AR-EAST-SIANG` | `HW-AR-EAST-SIANG` | `AMB-AR-EAST-SIANG` |
| Arunachal Pradesh | Kamle | `AR-KAMLE` | `HOSP-AR-KAMLE` | `PHC-AR-KAMLE` | `HW-AR-KAMLE` | `AMB-AR-KAMLE` |
| Arunachal Pradesh | Keyi Panyor | `AR-KEYI-PANYOR` | `HOSP-AR-KEYI-PANYOR` | `PHC-AR-KEYI-PANYOR` | `HW-AR-KEYI-PANYOR` | `AMB-AR-KEYI-PANYOR` |
| Arunachal Pradesh | Kra Daadi | `AR-KRA-DAADI` | `HOSP-AR-KRA-DAADI` | `PHC-AR-KRA-DAADI` | `HW-AR-KRA-DAADI` | `AMB-AR-KRA-DAADI` |
| Arunachal Pradesh | Kurung Kumey | `AR-KURUNG-KUMEY` | `HOSP-AR-KURUNG-KUMEY` | `PHC-AR-KURUNG-KUMEY` | `HW-AR-KURUNG-KUMEY` | `AMB-AR-KURUNG-KUMEY` |
| Arunachal Pradesh | Lepa Rada | `AR-LEPA-RADA` | `HOSP-AR-LEPA-RADA` | `PHC-AR-LEPA-RADA` | `HW-AR-LEPA-RADA` | `AMB-AR-LEPA-RADA` |
| Arunachal Pradesh | Lohit | `AR-LOHIT` | `HOSP-AR-LOHIT` | `PHC-AR-LOHIT` | `HW-AR-LOHIT` | `AMB-AR-LOHIT` |
| Arunachal Pradesh | Longding | `AR-LONGDING` | `HOSP-AR-LONGDING` | `PHC-AR-LONGDING` | `HW-AR-LONGDING` | `AMB-AR-LONGDING` |
| Arunachal Pradesh | Lower Dibang Valley | `AR-LOWER-DIBANG-VALLEY` | `HOSP-AR-LOWER-DIBANG-VALLEY` | `PHC-AR-LOWER-DIBANG-VALLEY` | `HW-AR-LOWER-DIBANG-VALLEY` | `AMB-AR-LOWER-DIBANG-VALLEY` |
| Arunachal Pradesh | Lower Siang | `AR-LOWER-SIANG` | `HOSP-AR-LOWER-SIANG` | `PHC-AR-LOWER-SIANG` | `HW-AR-LOWER-SIANG` | `AMB-AR-LOWER-SIANG` |
| Arunachal Pradesh | Lower Subansiri | `AR-LOWER-SUBANSIRI` | `HOSP-AR-LOWER-SUBANSIRI` | `PHC-AR-LOWER-SUBANSIRI` | `HW-AR-LOWER-SUBANSIRI` | `AMB-AR-LOWER-SUBANSIRI` |
| Arunachal Pradesh | Namsai | `AR-NAMSAI` | `HOSP-AR-NAMSAI` | `PHC-AR-NAMSAI` | `HW-AR-NAMSAI` | `AMB-AR-NAMSAI` |
| Arunachal Pradesh | Pakke-Kessang | `AR-PAKKE-KESSANG` | `HOSP-AR-PAKKE-KESSANG` | `PHC-AR-PAKKE-KESSANG` | `HW-AR-PAKKE-KESSANG` | `AMB-AR-PAKKE-KESSANG` |
| Arunachal Pradesh | Papum Pare | `AR-PAPUM-PARE` | `HOSP-AR-PAPUM-PARE` | `PHC-AR-PAPUM-PARE` | `HW-AR-PAPUM-PARE` | `AMB-AR-PAPUM-PARE` |
| Arunachal Pradesh | Shi-Yomi | `AR-SHI-YOMI` | `HOSP-AR-SHI-YOMI` | `PHC-AR-SHI-YOMI` | `HW-AR-SHI-YOMI` | `AMB-AR-SHI-YOMI` |
| Arunachal Pradesh | Siang | `AR-SIANG` | `HOSP-AR-SIANG` | `PHC-AR-SIANG` | `HW-AR-SIANG` | `AMB-AR-SIANG` |
| Arunachal Pradesh | Tawang | `AR-TAWANG` | `HOSP-AR-TAWANG` | `PHC-AR-TAWANG` | `HW-AR-TAWANG` | `AMB-AR-TAWANG` |
| Arunachal Pradesh | Tirap | `AR-TIRAP` | `HOSP-AR-TIRAP` | `PHC-AR-TIRAP` | `HW-AR-TIRAP` | `AMB-AR-TIRAP` |
| Arunachal Pradesh | Upper Siang | `AR-UPPER-SIANG` | `HOSP-AR-UPPER-SIANG` | `PHC-AR-UPPER-SIANG` | `HW-AR-UPPER-SIANG` | `AMB-AR-UPPER-SIANG` |
| Arunachal Pradesh | Upper Subansiri | `AR-UPPER-SUBANSIRI` | `HOSP-AR-UPPER-SUBANSIRI` | `PHC-AR-UPPER-SUBANSIRI` | `HW-AR-UPPER-SUBANSIRI` | `AMB-AR-UPPER-SUBANSIRI` |
| Arunachal Pradesh | West Kameng | `AR-WEST-KAMENG` | `HOSP-AR-WEST-KAMENG` | `PHC-AR-WEST-KAMENG` | `HW-AR-WEST-KAMENG` | `AMB-AR-WEST-KAMENG` |
| Arunachal Pradesh | West Siang | `AR-WEST-SIANG` | `HOSP-AR-WEST-SIANG` | `PHC-AR-WEST-SIANG` | `HW-AR-WEST-SIANG` | `AMB-AR-WEST-SIANG` |
| Assam | Bajali | `AS-BAJALI` | `HOSP-AS-BAJALI` | `PHC-AS-BAJALI` | `HW-AS-BAJALI` | `AMB-AS-BAJALI` |
| Assam | Baksa | `AS-BAKSA` | `HOSP-AS-BAKSA` | `PHC-AS-BAKSA` | `HW-AS-BAKSA` | `AMB-AS-BAKSA` |
| Assam | Barpeta | `AS-BARPETA` | `HOSP-AS-BARPETA` | `PHC-AS-BARPETA` | `HW-AS-BARPETA` | `AMB-AS-BARPETA` |
| Assam | Biswanath | `AS-BISWANATH` | `HOSP-AS-BISWANATH` | `PHC-AS-BISWANATH` | `HW-AS-BISWANATH` | `AMB-AS-BISWANATH` |
| Assam | Bongaigaon | `AS-BONGAIGAON` | `HOSP-AS-BONGAIGAON` | `PHC-AS-BONGAIGAON` | `HW-AS-BONGAIGAON` | `AMB-AS-BONGAIGAON` |
| Assam | Cachar | `AS-CACHAR` | `HOSP-AS-CACHAR` | `PHC-AS-CACHAR` | `HW-AS-CACHAR` | `AMB-AS-CACHAR` |
| Assam | Charaideo | `AS-CHARAIDEO` | `HOSP-AS-CHARAIDEO` | `PHC-AS-CHARAIDEO` | `HW-AS-CHARAIDEO` | `AMB-AS-CHARAIDEO` |
| Assam | Chirang | `AS-CHIRANG` | `HOSP-AS-CHIRANG` | `PHC-AS-CHIRANG` | `HW-AS-CHIRANG` | `AMB-AS-CHIRANG` |
| Assam | Darrang | `AS-DARRANG` | `HOSP-AS-DARRANG` | `PHC-AS-DARRANG` | `HW-AS-DARRANG` | `AMB-AS-DARRANG` |
| Assam | Dhemaji | `AS-DHEMAJI` | `HOSP-AS-DHEMAJI` | `PHC-AS-DHEMAJI` | `HW-AS-DHEMAJI` | `AMB-AS-DHEMAJI` |
| Assam | Dhubri | `AS-DHUBRI` | `HOSP-AS-DHUBRI` | `PHC-AS-DHUBRI` | `HW-AS-DHUBRI` | `AMB-AS-DHUBRI` |
| Assam | Dibrugarh | `AS-DIBRUGARH` | `HOSP-AS-DIBRUGARH` | `PHC-AS-DIBRUGARH` | `HW-AS-DIBRUGARH` | `AMB-AS-DIBRUGARH` |
| Assam | Dima Hasao | `AS-DIMA-HASAO` | `HOSP-AS-DIMA-HASAO` | `PHC-AS-DIMA-HASAO` | `HW-AS-DIMA-HASAO` | `AMB-AS-DIMA-HASAO` |
| Assam | Goalpara | `AS-GOALPARA` | `HOSP-AS-GOALPARA` | `PHC-AS-GOALPARA` | `HW-AS-GOALPARA` | `AMB-AS-GOALPARA` |
| Assam | Golaghat | `AS-GOLAGHAT` | `HOSP-AS-GOLAGHAT` | `PHC-AS-GOLAGHAT` | `HW-AS-GOLAGHAT` | `AMB-AS-GOLAGHAT` |
| Assam | Hailakandi | `AS-HAILAKANDI` | `HOSP-AS-HAILAKANDI` | `PHC-AS-HAILAKANDI` | `HW-AS-HAILAKANDI` | `AMB-AS-HAILAKANDI` |
| Assam | Hojai | `AS-HOJAI` | `HOSP-AS-HOJAI` | `PHC-AS-HOJAI` | `HW-AS-HOJAI` | `AMB-AS-HOJAI` |
| Assam | Jorhat | `AS-JORHAT` | `HOSP-AS-JORHAT` | `PHC-AS-JORHAT` | `HW-AS-JORHAT` | `AMB-AS-JORHAT` |
| Assam | Kamrup | `AS-KAMRUP` | `HOSP-AS-KAMRUP` | `PHC-AS-KAMRUP` | `HW-AS-KAMRUP` | `AMB-AS-KAMRUP` |
| Assam | Kamrup Metropolitan | `AS-KAMRUP-METROPOLITAN` | `HOSP-AS-KAMRUP-METROPOLITAN` | `PHC-AS-KAMRUP-METROPOLITAN` | `HW-AS-KAMRUP-METROPOLITAN` | `AMB-AS-KAMRUP-METROPOLITAN` |
| Assam | Karbi Anglong | `AS-KARBI-ANGLONG` | `HOSP-AS-KARBI-ANGLONG` | `PHC-AS-KARBI-ANGLONG` | `HW-AS-KARBI-ANGLONG` | `AMB-AS-KARBI-ANGLONG` |
| Assam | Karimganj | `AS-KARIMGANJ` | `HOSP-AS-KARIMGANJ` | `PHC-AS-KARIMGANJ` | `HW-AS-KARIMGANJ` | `AMB-AS-KARIMGANJ` |
| Assam | Kokrajhar | `AS-KOKRAJHAR` | `HOSP-AS-KOKRAJHAR` | `PHC-AS-KOKRAJHAR` | `HW-AS-KOKRAJHAR` | `AMB-AS-KOKRAJHAR` |
| Assam | Lakhimpur | `AS-LAKHIMPUR` | `HOSP-AS-LAKHIMPUR` | `PHC-AS-LAKHIMPUR` | `HW-AS-LAKHIMPUR` | `AMB-AS-LAKHIMPUR` |
| Assam | Majuli | `AS-MAJULI` | `HOSP-AS-MAJULI` | `PHC-AS-MAJULI` | `HW-AS-MAJULI` | `AMB-AS-MAJULI` |
| Assam | Morigaon | `AS-MORIGAON` | `HOSP-AS-MORIGAON` | `PHC-AS-MORIGAON` | `HW-AS-MORIGAON` | `AMB-AS-MORIGAON` |
| Assam | Nagaon | `AS-NAGAON` | `HOSP-AS-NAGAON` | `PHC-AS-NAGAON` | `HW-AS-NAGAON` | `AMB-AS-NAGAON` |
| Assam | Nalbari | `AS-NALBARI` | `HOSP-AS-NALBARI` | `PHC-AS-NALBARI` | `HW-AS-NALBARI` | `AMB-AS-NALBARI` |
| Assam | Sivasagar | `AS-SIVASAGAR` | `HOSP-AS-SIVASAGAR` | `PHC-AS-SIVASAGAR` | `HW-AS-SIVASAGAR` | `AMB-AS-SIVASAGAR` |
| Assam | Sonitpur | `AS-SONITPUR` | `HOSP-AS-SONITPUR` | `PHC-AS-SONITPUR` | `HW-AS-SONITPUR` | `AMB-AS-SONITPUR` |
| Assam | South Salmara-Mankachar | `AS-SOUTH-SALMARA-MANKACHAR` | `HOSP-AS-SOUTH-SALMARA-MANKACHAR` | `PHC-AS-SOUTH-SALMARA-MANKACHAR` | `HW-AS-SOUTH-SALMARA-MANKACHAR` | `AMB-AS-SOUTH-SALMARA-MANKACHAR` |
| Assam | Tamulpur | `AS-TAMULPUR` | `HOSP-AS-TAMULPUR` | `PHC-AS-TAMULPUR` | `HW-AS-TAMULPUR` | `AMB-AS-TAMULPUR` |
| Assam | Tinsukia | `AS-TINSUKIA` | `HOSP-AS-TINSUKIA` | `PHC-AS-TINSUKIA` | `HW-AS-TINSUKIA` | `AMB-AS-TINSUKIA` |
| Assam | Udalguri | `AS-UDALGURI` | `HOSP-AS-UDALGURI` | `PHC-AS-UDALGURI` | `HW-AS-UDALGURI` | `AMB-AS-UDALGURI` |
| Assam | West Karbi Anglong | `AS-WEST-KARBI-ANGLONG` | `HOSP-AS-WEST-KARBI-ANGLONG` | `PHC-AS-WEST-KARBI-ANGLONG` | `HW-AS-WEST-KARBI-ANGLONG` | `AMB-AS-WEST-KARBI-ANGLONG` |
| Bihar | Araria | `BR-ARARIA` | `HOSP-BR-ARARIA` | `PHC-BR-ARARIA` | `HW-BR-ARARIA` | `AMB-BR-ARARIA` |
| Bihar | Arwal | `BR-ARWAL` | `HOSP-BR-ARWAL` | `PHC-BR-ARWAL` | `HW-BR-ARWAL` | `AMB-BR-ARWAL` |
| Bihar | Aurangabad | `BR-AURANGABAD` | `HOSP-BR-AURANGABAD` | `PHC-BR-AURANGABAD` | `HW-BR-AURANGABAD` | `AMB-BR-AURANGABAD` |
| Bihar | Banka | `BR-BANKA` | `HOSP-BR-BANKA` | `PHC-BR-BANKA` | `HW-BR-BANKA` | `AMB-BR-BANKA` |
| Bihar | Begusarai | `BR-BEGUSARAI` | `HOSP-BR-BEGUSARAI` | `PHC-BR-BEGUSARAI` | `HW-BR-BEGUSARAI` | `AMB-BR-BEGUSARAI` |
| Bihar | Bhagalpur | `BR-BHAGALPUR` | `HOSP-BR-BHAGALPUR` | `PHC-BR-BHAGALPUR` | `HW-BR-BHAGALPUR` | `AMB-BR-BHAGALPUR` |
| Bihar | Bhojpur | `BR-BHOJPUR` | `HOSP-BR-BHOJPUR` | `PHC-BR-BHOJPUR` | `HW-BR-BHOJPUR` | `AMB-BR-BHOJPUR` |
| Bihar | Buxar | `BR-BUXAR` | `HOSP-BR-BUXAR` | `PHC-BR-BUXAR` | `HW-BR-BUXAR` | `AMB-BR-BUXAR` |
| Bihar | Darbhanga | `BR-DARBHANGA` | `HOSP-BR-DARBHANGA` | `PHC-BR-DARBHANGA` | `HW-BR-DARBHANGA` | `AMB-BR-DARBHANGA` |
| Bihar | East Champaran | `BR-EAST-CHAMPARAN` | `HOSP-BR-EAST-CHAMPARAN` | `PHC-BR-EAST-CHAMPARAN` | `HW-BR-EAST-CHAMPARAN` | `AMB-BR-EAST-CHAMPARAN` |
| Bihar | Gaya | `BR-GAYA` | `HOSP-BR-GAYA` | `PHC-BR-GAYA` | `HW-BR-GAYA` | `AMB-BR-GAYA` |
| Bihar | Gopalganj | `BR-GOPALGANJ` | `HOSP-BR-GOPALGANJ` | `PHC-BR-GOPALGANJ` | `HW-BR-GOPALGANJ` | `AMB-BR-GOPALGANJ` |
| Bihar | Jamui | `BR-JAMUI` | `HOSP-BR-JAMUI` | `PHC-BR-JAMUI` | `HW-BR-JAMUI` | `AMB-BR-JAMUI` |
| Bihar | Jehanabad | `BR-JEHANABAD` | `HOSP-BR-JEHANABAD` | `PHC-BR-JEHANABAD` | `HW-BR-JEHANABAD` | `AMB-BR-JEHANABAD` |
| Bihar | Kaimur | `BR-KAIMUR` | `HOSP-BR-KAIMUR` | `PHC-BR-KAIMUR` | `HW-BR-KAIMUR` | `AMB-BR-KAIMUR` |
| Bihar | Katihar | `BR-KATIHAR` | `HOSP-BR-KATIHAR` | `PHC-BR-KATIHAR` | `HW-BR-KATIHAR` | `AMB-BR-KATIHAR` |
| Bihar | Khagaria | `BR-KHAGARIA` | `HOSP-BR-KHAGARIA` | `PHC-BR-KHAGARIA` | `HW-BR-KHAGARIA` | `AMB-BR-KHAGARIA` |
| Bihar | Kishanganj | `BR-KISHANGANJ` | `HOSP-BR-KISHANGANJ` | `PHC-BR-KISHANGANJ` | `HW-BR-KISHANGANJ` | `AMB-BR-KISHANGANJ` |
| Bihar | Lakhisarai | `BR-LAKHISARAI` | `HOSP-BR-LAKHISARAI` | `PHC-BR-LAKHISARAI` | `HW-BR-LAKHISARAI` | `AMB-BR-LAKHISARAI` |
| Bihar | Madhepura | `BR-MADHEPURA` | `HOSP-BR-MADHEPURA` | `PHC-BR-MADHEPURA` | `HW-BR-MADHEPURA` | `AMB-BR-MADHEPURA` |
| Bihar | Madhubani | `BR-MADHUBANI` | `HOSP-BR-MADHUBANI` | `PHC-BR-MADHUBANI` | `HW-BR-MADHUBANI` | `AMB-BR-MADHUBANI` |
| Bihar | Munger | `BR-MUNGER` | `HOSP-BR-MUNGER` | `PHC-BR-MUNGER` | `HW-BR-MUNGER` | `AMB-BR-MUNGER` |
| Bihar | Muzaffarpur | `BR-MUZAFFARPUR` | `HOSP-BR-MUZAFFARPUR` | `PHC-BR-MUZAFFARPUR` | `HW-BR-MUZAFFARPUR` | `AMB-BR-MUZAFFARPUR` |
| Bihar | Nalanda | `BR-NALANDA` | `HOSP-BR-NALANDA` | `PHC-BR-NALANDA` | `HW-BR-NALANDA` | `AMB-BR-NALANDA` |
| Bihar | Nawada | `BR-NAWADA` | `HOSP-BR-NAWADA` | `PHC-BR-NAWADA` | `HW-BR-NAWADA` | `AMB-BR-NAWADA` |
| Bihar | Patna | `BR-PATNA` | `HOSP-BR-PATNA` | `PHC-BR-PATNA` | `HW-BR-PATNA` | `AMB-BR-PATNA` |
| Bihar | Purnia | `BR-PURNIA` | `HOSP-BR-PURNIA` | `PHC-BR-PURNIA` | `HW-BR-PURNIA` | `AMB-BR-PURNIA` |
| Bihar | Rohtas | `BR-ROHTAS` | `HOSP-BR-ROHTAS` | `PHC-BR-ROHTAS` | `HW-BR-ROHTAS` | `AMB-BR-ROHTAS` |
| Bihar | Saharsa | `BR-SAHARSA` | `HOSP-BR-SAHARSA` | `PHC-BR-SAHARSA` | `HW-BR-SAHARSA` | `AMB-BR-SAHARSA` |
| Bihar | Samastipur | `BR-SAMASTIPUR` | `HOSP-BR-SAMASTIPUR` | `PHC-BR-SAMASTIPUR` | `HW-BR-SAMASTIPUR` | `AMB-BR-SAMASTIPUR` |
| Bihar | Saran | `BR-SARAN` | `HOSP-BR-SARAN` | `PHC-BR-SARAN` | `HW-BR-SARAN` | `AMB-BR-SARAN` |
| Bihar | Sheikhpura | `BR-SHEIKHPURA` | `HOSP-BR-SHEIKHPURA` | `PHC-BR-SHEIKHPURA` | `HW-BR-SHEIKHPURA` | `AMB-BR-SHEIKHPURA` |
| Bihar | Sheohar | `BR-SHEOHAR` | `HOSP-BR-SHEOHAR` | `PHC-BR-SHEOHAR` | `HW-BR-SHEOHAR` | `AMB-BR-SHEOHAR` |
| Bihar | Sitamarhi | `BR-SITAMARHI` | `HOSP-BR-SITAMARHI` | `PHC-BR-SITAMARHI` | `HW-BR-SITAMARHI` | `AMB-BR-SITAMARHI` |
| Bihar | Siwan | `BR-SIWAN` | `HOSP-BR-SIWAN` | `PHC-BR-SIWAN` | `HW-BR-SIWAN` | `AMB-BR-SIWAN` |
| Bihar | Supaul | `BR-SUPAUL` | `HOSP-BR-SUPAUL` | `PHC-BR-SUPAUL` | `HW-BR-SUPAUL` | `AMB-BR-SUPAUL` |
| Bihar | Vaishali | `BR-VAISHALI` | `HOSP-BR-VAISHALI` | `PHC-BR-VAISHALI` | `HW-BR-VAISHALI` | `AMB-BR-VAISHALI` |
| Bihar | West Champaran | `BR-WEST-CHAMPARAN` | `HOSP-BR-WEST-CHAMPARAN` | `PHC-BR-WEST-CHAMPARAN` | `HW-BR-WEST-CHAMPARAN` | `AMB-BR-WEST-CHAMPARAN` |
| Chhattisgarh | Balod | `CG-BALOD` | `HOSP-CG-BALOD` | `PHC-CG-BALOD` | `HW-CG-BALOD` | `AMB-CG-BALOD` |
| Chhattisgarh | Baloda Bazar | `CG-BALODA-BAZAR` | `HOSP-CG-BALODA-BAZAR` | `PHC-CG-BALODA-BAZAR` | `HW-CG-BALODA-BAZAR` | `AMB-CG-BALODA-BAZAR` |
| Chhattisgarh | Balrampur | `CG-BALRAMPUR` | `HOSP-CG-BALRAMPUR` | `PHC-CG-BALRAMPUR` | `HW-CG-BALRAMPUR` | `AMB-CG-BALRAMPUR` |
| Chhattisgarh | Bastar | `CG-BASTAR` | `HOSP-CG-BASTAR` | `PHC-CG-BASTAR` | `HW-CG-BASTAR` | `AMB-CG-BASTAR` |
| Chhattisgarh | Bemetara | `CG-BEMETARA` | `HOSP-CG-BEMETARA` | `PHC-CG-BEMETARA` | `HW-CG-BEMETARA` | `AMB-CG-BEMETARA` |
| Chhattisgarh | Bijapur | `CG-BIJAPUR` | `HOSP-CG-BIJAPUR` | `PHC-CG-BIJAPUR` | `HW-CG-BIJAPUR` | `AMB-CG-BIJAPUR` |
| Chhattisgarh | Bilaspur | `CG-BILASPUR` | `HOSP-CG-BILASPUR` | `PHC-CG-BILASPUR` | `HW-CG-BILASPUR` | `AMB-CG-BILASPUR` |
| Chhattisgarh | Dantewada | `CG-DANTEWADA` | `HOSP-CG-DANTEWADA` | `PHC-CG-DANTEWADA` | `HW-CG-DANTEWADA` | `AMB-CG-DANTEWADA` |
| Chhattisgarh | Dhamtari | `CG-DHAMTARI` | `HOSP-CG-DHAMTARI` | `PHC-CG-DHAMTARI` | `HW-CG-DHAMTARI` | `AMB-CG-DHAMTARI` |
| Chhattisgarh | Durg | `CG-DURG` | `HOSP-CG-DURG` | `PHC-CG-DURG` | `HW-CG-DURG` | `AMB-CG-DURG` |
| Chhattisgarh | Gariaband | `CG-GARIABAND` | `HOSP-CG-GARIABAND` | `PHC-CG-GARIABAND` | `HW-CG-GARIABAND` | `AMB-CG-GARIABAND` |
| Chhattisgarh | Gaurela-Pendra-Marwahi | `CG-GAURELA-PENDRA-MARWAHI` | `HOSP-CG-GAURELA-PENDRA-MARWAHI` | `PHC-CG-GAURELA-PENDRA-MARWAHI` | `HW-CG-GAURELA-PENDRA-MARWAHI` | `AMB-CG-GAURELA-PENDRA-MARWAHI` |
| Chhattisgarh | Janjgir-Champa | `CG-JANJGIR-CHAMPA` | `HOSP-CG-JANJGIR-CHAMPA` | `PHC-CG-JANJGIR-CHAMPA` | `HW-CG-JANJGIR-CHAMPA` | `AMB-CG-JANJGIR-CHAMPA` |
| Chhattisgarh | Jashpur | `CG-JASHPUR` | `HOSP-CG-JASHPUR` | `PHC-CG-JASHPUR` | `HW-CG-JASHPUR` | `AMB-CG-JASHPUR` |
| Chhattisgarh | Kabirdham | `CG-KABIRDHAM` | `HOSP-CG-KABIRDHAM` | `PHC-CG-KABIRDHAM` | `HW-CG-KABIRDHAM` | `AMB-CG-KABIRDHAM` |
| Chhattisgarh | Kanker | `CG-KANKER` | `HOSP-CG-KANKER` | `PHC-CG-KANKER` | `HW-CG-KANKER` | `AMB-CG-KANKER` |
| Chhattisgarh | Khairagarh-Chhuikhadan-Gandai | `CG-KHAIRAGARH-CHHUIKHADAN-G` | `HOSP-CG-KHAIRAGARH-CHHUIKHADAN-G` | `PHC-CG-KHAIRAGARH-CHHUIKHADAN-G` | `HW-CG-KHAIRAGARH-CHHUIKHADAN-G` | `AMB-CG-KHAIRAGARH-CHHUIKHADAN-G` |
| Chhattisgarh | Kondagaon | `CG-KONDAGAON` | `HOSP-CG-KONDAGAON` | `PHC-CG-KONDAGAON` | `HW-CG-KONDAGAON` | `AMB-CG-KONDAGAON` |
| Chhattisgarh | Korba | `CG-KORBA` | `HOSP-CG-KORBA` | `PHC-CG-KORBA` | `HW-CG-KORBA` | `AMB-CG-KORBA` |
| Chhattisgarh | Koriya | `CG-KORIYA` | `HOSP-CG-KORIYA` | `PHC-CG-KORIYA` | `HW-CG-KORIYA` | `AMB-CG-KORIYA` |
| Chhattisgarh | Mahasamund | `CG-MAHASAMUND` | `HOSP-CG-MAHASAMUND` | `PHC-CG-MAHASAMUND` | `HW-CG-MAHASAMUND` | `AMB-CG-MAHASAMUND` |
| Chhattisgarh | Manendragarh-Chirmiri-Bharatpur | `CG-MANENDRAGARH-CHIRMIRI-BH` | `HOSP-CG-MANENDRAGARH-CHIRMIRI-BH` | `PHC-CG-MANENDRAGARH-CHIRMIRI-BH` | `HW-CG-MANENDRAGARH-CHIRMIRI-BH` | `AMB-CG-MANENDRAGARH-CHIRMIRI-BH` |
| Chhattisgarh | Mohla-Manpur-Ambagarh Chowki | `CG-MOHLA-MANPUR-AMBAGARH-CH` | `HOSP-CG-MOHLA-MANPUR-AMBAGARH-CH` | `PHC-CG-MOHLA-MANPUR-AMBAGARH-CH` | `HW-CG-MOHLA-MANPUR-AMBAGARH-CH` | `AMB-CG-MOHLA-MANPUR-AMBAGARH-CH` |
| Chhattisgarh | Mungeli | `CG-MUNGELI` | `HOSP-CG-MUNGELI` | `PHC-CG-MUNGELI` | `HW-CG-MUNGELI` | `AMB-CG-MUNGELI` |
| Chhattisgarh | Narayanpur | `CG-NARAYANPUR` | `HOSP-CG-NARAYANPUR` | `PHC-CG-NARAYANPUR` | `HW-CG-NARAYANPUR` | `AMB-CG-NARAYANPUR` |
| Chhattisgarh | Raigarh | `CG-RAIGARH` | `HOSP-CG-RAIGARH` | `PHC-CG-RAIGARH` | `HW-CG-RAIGARH` | `AMB-CG-RAIGARH` |
| Chhattisgarh | Raipur | `CG-RAIPUR` | `HOSP-CG-RAIPUR` | `PHC-CG-RAIPUR` | `HW-CG-RAIPUR` | `AMB-CG-RAIPUR` |
| Chhattisgarh | Rajnandgaon | `CG-RAJNANDGAON` | `HOSP-CG-RAJNANDGAON` | `PHC-CG-RAJNANDGAON` | `HW-CG-RAJNANDGAON` | `AMB-CG-RAJNANDGAON` |
| Chhattisgarh | Sakti | `CG-SAKTI` | `HOSP-CG-SAKTI` | `PHC-CG-SAKTI` | `HW-CG-SAKTI` | `AMB-CG-SAKTI` |
| Chhattisgarh | Sarangarh-Bilaigarh | `CG-SARANGARH-BILAIGARH` | `HOSP-CG-SARANGARH-BILAIGARH` | `PHC-CG-SARANGARH-BILAIGARH` | `HW-CG-SARANGARH-BILAIGARH` | `AMB-CG-SARANGARH-BILAIGARH` |
| Chhattisgarh | Sukma | `CG-SUKMA` | `HOSP-CG-SUKMA` | `PHC-CG-SUKMA` | `HW-CG-SUKMA` | `AMB-CG-SUKMA` |
| Chhattisgarh | Surajpur | `CG-SURAJPUR` | `HOSP-CG-SURAJPUR` | `PHC-CG-SURAJPUR` | `HW-CG-SURAJPUR` | `AMB-CG-SURAJPUR` |
| Chhattisgarh | Surguja | `CG-SURGUJA` | `HOSP-CG-SURGUJA` | `PHC-CG-SURGUJA` | `HW-CG-SURGUJA` | `AMB-CG-SURGUJA` |
| Goa | North Goa | `GA-NORTH-GOA` | `HOSP-GA-NORTH-GOA` | `PHC-GA-NORTH-GOA` | `HW-GA-NORTH-GOA` | `AMB-GA-NORTH-GOA` |
| Goa | South Goa | `GA-SOUTH-GOA` | `HOSP-GA-SOUTH-GOA` | `PHC-GA-SOUTH-GOA` | `HW-GA-SOUTH-GOA` | `AMB-GA-SOUTH-GOA` |
| Gujarat | Ahmedabad | `GJ-AHMEDABAD` | `HOSP-GJ-AHMEDABAD` | `PHC-GJ-AHMEDABAD` | `HW-GJ-AHMEDABAD` | `AMB-GJ-AHMEDABAD` |
| Gujarat | Amreli | `GJ-AMRELI` | `HOSP-GJ-AMRELI` | `PHC-GJ-AMRELI` | `HW-GJ-AMRELI` | `AMB-GJ-AMRELI` |
| Gujarat | Anand | `GJ-ANAND` | `HOSP-GJ-ANAND` | `PHC-GJ-ANAND` | `HW-GJ-ANAND` | `AMB-GJ-ANAND` |
| Gujarat | Aravalli | `GJ-ARAVALLI` | `HOSP-GJ-ARAVALLI` | `PHC-GJ-ARAVALLI` | `HW-GJ-ARAVALLI` | `AMB-GJ-ARAVALLI` |
| Gujarat | Banaskantha | `GJ-BANASKANTHA` | `HOSP-GJ-BANASKANTHA` | `PHC-GJ-BANASKANTHA` | `HW-GJ-BANASKANTHA` | `AMB-GJ-BANASKANTHA` |
| Gujarat | Bharuch | `GJ-BHARUCH` | `HOSP-GJ-BHARUCH` | `PHC-GJ-BHARUCH` | `HW-GJ-BHARUCH` | `AMB-GJ-BHARUCH` |
| Gujarat | Bhavnagar | `GJ-BHAVNAGAR` | `HOSP-GJ-BHAVNAGAR` | `PHC-GJ-BHAVNAGAR` | `HW-GJ-BHAVNAGAR` | `AMB-GJ-BHAVNAGAR` |
| Gujarat | Botad | `GJ-BOTAD` | `HOSP-GJ-BOTAD` | `PHC-GJ-BOTAD` | `HW-GJ-BOTAD` | `AMB-GJ-BOTAD` |
| Gujarat | Chhota Udaipur | `GJ-CHHOTA-UDAIPUR` | `HOSP-GJ-CHHOTA-UDAIPUR` | `PHC-GJ-CHHOTA-UDAIPUR` | `HW-GJ-CHHOTA-UDAIPUR` | `AMB-GJ-CHHOTA-UDAIPUR` |
| Gujarat | Dahod | `GJ-DAHOD` | `HOSP-GJ-DAHOD` | `PHC-GJ-DAHOD` | `HW-GJ-DAHOD` | `AMB-GJ-DAHOD` |
| Gujarat | Dang | `GJ-DANG` | `HOSP-GJ-DANG` | `PHC-GJ-DANG` | `HW-GJ-DANG` | `AMB-GJ-DANG` |
| Gujarat | Devbhoomi Dwarka | `GJ-DEVBHOOMI-DWARKA` | `HOSP-GJ-DEVBHOOMI-DWARKA` | `PHC-GJ-DEVBHOOMI-DWARKA` | `HW-GJ-DEVBHOOMI-DWARKA` | `AMB-GJ-DEVBHOOMI-DWARKA` |
| Gujarat | Gandhinagar | `GJ-GANDHINAGAR` | `HOSP-GJ-GANDHINAGAR` | `PHC-GJ-GANDHINAGAR` | `HW-GJ-GANDHINAGAR` | `AMB-GJ-GANDHINAGAR` |
| Gujarat | Gir Somnath | `GJ-GIR-SOMNATH` | `HOSP-GJ-GIR-SOMNATH` | `PHC-GJ-GIR-SOMNATH` | `HW-GJ-GIR-SOMNATH` | `AMB-GJ-GIR-SOMNATH` |
| Gujarat | Jamnagar | `GJ-JAMNAGAR` | `HOSP-GJ-JAMNAGAR` | `PHC-GJ-JAMNAGAR` | `HW-GJ-JAMNAGAR` | `AMB-GJ-JAMNAGAR` |
| Gujarat | Junagadh | `GJ-JUNAGADH` | `HOSP-GJ-JUNAGADH` | `PHC-GJ-JUNAGADH` | `HW-GJ-JUNAGADH` | `AMB-GJ-JUNAGADH` |
| Gujarat | Kheda | `GJ-KHEDA` | `HOSP-GJ-KHEDA` | `PHC-GJ-KHEDA` | `HW-GJ-KHEDA` | `AMB-GJ-KHEDA` |
| Gujarat | Kutch | `GJ-KUTCH` | `HOSP-GJ-KUTCH` | `PHC-GJ-KUTCH` | `HW-GJ-KUTCH` | `AMB-GJ-KUTCH` |
| Gujarat | Mahisagar | `GJ-MAHISAGAR` | `HOSP-GJ-MAHISAGAR` | `PHC-GJ-MAHISAGAR` | `HW-GJ-MAHISAGAR` | `AMB-GJ-MAHISAGAR` |
| Gujarat | Mehsana | `GJ-MEHSANA` | `HOSP-GJ-MEHSANA` | `PHC-GJ-MEHSANA` | `HW-GJ-MEHSANA` | `AMB-GJ-MEHSANA` |
| Gujarat | Morbi | `GJ-MORBI` | `HOSP-GJ-MORBI` | `PHC-GJ-MORBI` | `HW-GJ-MORBI` | `AMB-GJ-MORBI` |
| Gujarat | Narmada | `GJ-NARMADA` | `HOSP-GJ-NARMADA` | `PHC-GJ-NARMADA` | `HW-GJ-NARMADA` | `AMB-GJ-NARMADA` |
| Gujarat | Navsari | `GJ-NAVSARI` | `HOSP-GJ-NAVSARI` | `PHC-GJ-NAVSARI` | `HW-GJ-NAVSARI` | `AMB-GJ-NAVSARI` |
| Gujarat | Panchmahal | `GJ-PANCHMAHAL` | `HOSP-GJ-PANCHMAHAL` | `PHC-GJ-PANCHMAHAL` | `HW-GJ-PANCHMAHAL` | `AMB-GJ-PANCHMAHAL` |
| Gujarat | Patan | `GJ-PATAN` | `HOSP-GJ-PATAN` | `PHC-GJ-PATAN` | `HW-GJ-PATAN` | `AMB-GJ-PATAN` |
| Gujarat | Porbandar | `GJ-PORBANDAR` | `HOSP-GJ-PORBANDAR` | `PHC-GJ-PORBANDAR` | `HW-GJ-PORBANDAR` | `AMB-GJ-PORBANDAR` |
| Gujarat | Rajkot | `GJ-RAJKOT` | `HOSP-GJ-RAJKOT` | `PHC-GJ-RAJKOT` | `HW-GJ-RAJKOT` | `AMB-GJ-RAJKOT` |
| Gujarat | Sabarkantha | `GJ-SABARKANTHA` | `HOSP-GJ-SABARKANTHA` | `PHC-GJ-SABARKANTHA` | `HW-GJ-SABARKANTHA` | `AMB-GJ-SABARKANTHA` |
| Gujarat | Surat | `GJ-SURAT` | `HOSP-GJ-SURAT` | `PHC-GJ-SURAT` | `HW-GJ-SURAT` | `AMB-GJ-SURAT` |
| Gujarat | Surendranagar | `GJ-SURENDRANAGAR` | `HOSP-GJ-SURENDRANAGAR` | `PHC-GJ-SURENDRANAGAR` | `HW-GJ-SURENDRANAGAR` | `AMB-GJ-SURENDRANAGAR` |
| Gujarat | Tapi | `GJ-TAPI` | `HOSP-GJ-TAPI` | `PHC-GJ-TAPI` | `HW-GJ-TAPI` | `AMB-GJ-TAPI` |
| Gujarat | Vadodara | `GJ-VADODARA` | `HOSP-GJ-VADODARA` | `PHC-GJ-VADODARA` | `HW-GJ-VADODARA` | `AMB-GJ-VADODARA` |
| Gujarat | Valsad | `GJ-VALSAD` | `HOSP-GJ-VALSAD` | `PHC-GJ-VALSAD` | `HW-GJ-VALSAD` | `AMB-GJ-VALSAD` |
| Gujarat | Vav-Tharad | `GJ-VAV-THARAD` | `HOSP-GJ-VAV-THARAD` | `PHC-GJ-VAV-THARAD` | `HW-GJ-VAV-THARAD` | `AMB-GJ-VAV-THARAD` |
| Haryana | Ambala | `HR-AMBALA` | `HOSP-HR-AMBALA` | `PHC-HR-AMBALA` | `HW-HR-AMBALA` | `AMB-HR-AMBALA` |
| Haryana | Bhiwani | `HR-BHIWANI` | `HOSP-HR-BHIWANI` | `PHC-HR-BHIWANI` | `HW-HR-BHIWANI` | `AMB-HR-BHIWANI` |
| Haryana | Charkhi Dadri | `HR-CHARKHI-DADRI` | `HOSP-HR-CHARKHI-DADRI` | `PHC-HR-CHARKHI-DADRI` | `HW-HR-CHARKHI-DADRI` | `AMB-HR-CHARKHI-DADRI` |
| Haryana | Faridabad | `HR-FARIDABAD` | `HOSP-HR-FARIDABAD` | `PHC-HR-FARIDABAD` | `HW-HR-FARIDABAD` | `AMB-HR-FARIDABAD` |
| Haryana | Fatehabad | `HR-FATEHABAD` | `HOSP-HR-FATEHABAD` | `PHC-HR-FATEHABAD` | `HW-HR-FATEHABAD` | `AMB-HR-FATEHABAD` |
| Haryana | Gurugram | `HR-GURUGRAM` | `HOSP-HR-GURUGRAM` | `PHC-HR-GURUGRAM` | `HW-HR-GURUGRAM` | `AMB-HR-GURUGRAM` |
| Haryana | Hisar | `HR-HISAR` | `HOSP-HR-HISAR` | `PHC-HR-HISAR` | `HW-HR-HISAR` | `AMB-HR-HISAR` |
| Haryana | Jhajjar | `HR-JHAJJAR` | `HOSP-HR-JHAJJAR` | `PHC-HR-JHAJJAR` | `HW-HR-JHAJJAR` | `AMB-HR-JHAJJAR` |
| Haryana | Jind | `HR-JIND` | `HOSP-HR-JIND` | `PHC-HR-JIND` | `HW-HR-JIND` | `AMB-HR-JIND` |
| Haryana | Kaithal | `HR-KAITHAL` | `HOSP-HR-KAITHAL` | `PHC-HR-KAITHAL` | `HW-HR-KAITHAL` | `AMB-HR-KAITHAL` |
| Haryana | Karnal | `HR-KARNAL` | `HOSP-HR-KARNAL` | `PHC-HR-KARNAL` | `HW-HR-KARNAL` | `AMB-HR-KARNAL` |
| Haryana | Kurukshetra | `HR-KURUKSHETRA` | `HOSP-HR-KURUKSHETRA` | `PHC-HR-KURUKSHETRA` | `HW-HR-KURUKSHETRA` | `AMB-HR-KURUKSHETRA` |
| Haryana | Mahendragarh | `HR-MAHENDRAGARH` | `HOSP-HR-MAHENDRAGARH` | `PHC-HR-MAHENDRAGARH` | `HW-HR-MAHENDRAGARH` | `AMB-HR-MAHENDRAGARH` |
| Haryana | Nuh | `HR-NUH` | `HOSP-HR-NUH` | `PHC-HR-NUH` | `HW-HR-NUH` | `AMB-HR-NUH` |
| Haryana | Palwal | `HR-PALWAL` | `HOSP-HR-PALWAL` | `PHC-HR-PALWAL` | `HW-HR-PALWAL` | `AMB-HR-PALWAL` |
| Haryana | Panchkula | `HR-PANCHKULA` | `HOSP-HR-PANCHKULA` | `PHC-HR-PANCHKULA` | `HW-HR-PANCHKULA` | `AMB-HR-PANCHKULA` |
| Haryana | Panipat | `HR-PANIPAT` | `HOSP-HR-PANIPAT` | `PHC-HR-PANIPAT` | `HW-HR-PANIPAT` | `AMB-HR-PANIPAT` |
| Haryana | Rewari | `HR-REWARI` | `HOSP-HR-REWARI` | `PHC-HR-REWARI` | `HW-HR-REWARI` | `AMB-HR-REWARI` |
| Haryana | Rohtak | `HR-ROHTAK` | `HOSP-HR-ROHTAK` | `PHC-HR-ROHTAK` | `HW-HR-ROHTAK` | `AMB-HR-ROHTAK` |
| Haryana | Sirsa | `HR-SIRSA` | `HOSP-HR-SIRSA` | `PHC-HR-SIRSA` | `HW-HR-SIRSA` | `AMB-HR-SIRSA` |
| Haryana | Sonipat | `HR-SONIPAT` | `HOSP-HR-SONIPAT` | `PHC-HR-SONIPAT` | `HW-HR-SONIPAT` | `AMB-HR-SONIPAT` |
| Haryana | Yamunanagar | `HR-YAMUNANAGAR` | `HOSP-HR-YAMUNANAGAR` | `PHC-HR-YAMUNANAGAR` | `HW-HR-YAMUNANAGAR` | `AMB-HR-YAMUNANAGAR` |
| Himachal Pradesh | Bilaspur | `HP-BILASPUR` | `HOSP-HP-BILASPUR` | `PHC-HP-BILASPUR` | `HW-HP-BILASPUR` | `AMB-HP-BILASPUR` |
| Himachal Pradesh | Chamba | `HP-CHAMBA` | `HOSP-HP-CHAMBA` | `PHC-HP-CHAMBA` | `HW-HP-CHAMBA` | `AMB-HP-CHAMBA` |
| Himachal Pradesh | Hamirpur | `HP-HAMIRPUR` | `HOSP-HP-HAMIRPUR` | `PHC-HP-HAMIRPUR` | `HW-HP-HAMIRPUR` | `AMB-HP-HAMIRPUR` |
| Himachal Pradesh | Kangra | `HP-KANGRA` | `HOSP-HP-KANGRA` | `PHC-HP-KANGRA` | `HW-HP-KANGRA` | `AMB-HP-KANGRA` |
| Himachal Pradesh | Kinnaur | `HP-KINNAUR` | `HOSP-HP-KINNAUR` | `PHC-HP-KINNAUR` | `HW-HP-KINNAUR` | `AMB-HP-KINNAUR` |
| Himachal Pradesh | Kullu | `HP-KULLU` | `HOSP-HP-KULLU` | `PHC-HP-KULLU` | `HW-HP-KULLU` | `AMB-HP-KULLU` |
| Himachal Pradesh | Lahaul and Spiti | `HP-LAHAUL-AND-SPITI` | `HOSP-HP-LAHAUL-AND-SPITI` | `PHC-HP-LAHAUL-AND-SPITI` | `HW-HP-LAHAUL-AND-SPITI` | `AMB-HP-LAHAUL-AND-SPITI` |
| Himachal Pradesh | Mandi | `HP-MANDI` | `HOSP-HP-MANDI` | `PHC-HP-MANDI` | `HW-HP-MANDI` | `AMB-HP-MANDI` |
| Himachal Pradesh | Shimla | `HP-SHIMLA` | `HOSP-HP-SHIMLA` | `PHC-HP-SHIMLA` | `HW-HP-SHIMLA` | `AMB-HP-SHIMLA` |
| Himachal Pradesh | Sirmaur | `HP-SIRMAUR` | `HOSP-HP-SIRMAUR` | `PHC-HP-SIRMAUR` | `HW-HP-SIRMAUR` | `AMB-HP-SIRMAUR` |
| Himachal Pradesh | Solan | `HP-SOLAN` | `HOSP-HP-SOLAN` | `PHC-HP-SOLAN` | `HW-HP-SOLAN` | `AMB-HP-SOLAN` |
| Himachal Pradesh | Una | `HP-UNA` | `HOSP-HP-UNA` | `PHC-HP-UNA` | `HW-HP-UNA` | `AMB-HP-UNA` |
| Jharkhand | Bokaro | `JH-BOKARO` | `HOSP-JH-BOKARO` | `PHC-JH-BOKARO` | `HW-JH-BOKARO` | `AMB-JH-BOKARO` |
| Jharkhand | Chatra | `JH-CHATRA` | `HOSP-JH-CHATRA` | `PHC-JH-CHATRA` | `HW-JH-CHATRA` | `AMB-JH-CHATRA` |
| Jharkhand | Deoghar | `JH-DEOGHAR` | `HOSP-JH-DEOGHAR` | `PHC-JH-DEOGHAR` | `HW-JH-DEOGHAR` | `AMB-JH-DEOGHAR` |
| Jharkhand | Dhanbad | `JH-DHANBAD` | `HOSP-JH-DHANBAD` | `PHC-JH-DHANBAD` | `HW-JH-DHANBAD` | `AMB-JH-DHANBAD` |
| Jharkhand | Dumka | `JH-DUMKA` | `HOSP-JH-DUMKA` | `PHC-JH-DUMKA` | `HW-JH-DUMKA` | `AMB-JH-DUMKA` |
| Jharkhand | East Singhbhum | `JH-EAST-SINGHBHUM` | `HOSP-JH-EAST-SINGHBHUM` | `PHC-JH-EAST-SINGHBHUM` | `HW-JH-EAST-SINGHBHUM` | `AMB-JH-EAST-SINGHBHUM` |
| Jharkhand | Garhwa | `JH-GARHWA` | `HOSP-JH-GARHWA` | `PHC-JH-GARHWA` | `HW-JH-GARHWA` | `AMB-JH-GARHWA` |
| Jharkhand | Giridih | `JH-GIRIDIH` | `HOSP-JH-GIRIDIH` | `PHC-JH-GIRIDIH` | `HW-JH-GIRIDIH` | `AMB-JH-GIRIDIH` |
| Jharkhand | Godda | `JH-GODDA` | `HOSP-JH-GODDA` | `PHC-JH-GODDA` | `HW-JH-GODDA` | `AMB-JH-GODDA` |
| Jharkhand | Gumla | `JH-GUMLA` | `HOSP-JH-GUMLA` | `PHC-JH-GUMLA` | `HW-JH-GUMLA` | `AMB-JH-GUMLA` |
| Jharkhand | Hazaribagh | `JH-HAZARIBAGH` | `HOSP-JH-HAZARIBAGH` | `PHC-JH-HAZARIBAGH` | `HW-JH-HAZARIBAGH` | `AMB-JH-HAZARIBAGH` |
| Jharkhand | Jamtara | `JH-JAMTARA` | `HOSP-JH-JAMTARA` | `PHC-JH-JAMTARA` | `HW-JH-JAMTARA` | `AMB-JH-JAMTARA` |
| Jharkhand | Khunti | `JH-KHUNTI` | `HOSP-JH-KHUNTI` | `PHC-JH-KHUNTI` | `HW-JH-KHUNTI` | `AMB-JH-KHUNTI` |
| Jharkhand | Koderma | `JH-KODERMA` | `HOSP-JH-KODERMA` | `PHC-JH-KODERMA` | `HW-JH-KODERMA` | `AMB-JH-KODERMA` |
| Jharkhand | Latehar | `JH-LATEHAR` | `HOSP-JH-LATEHAR` | `PHC-JH-LATEHAR` | `HW-JH-LATEHAR` | `AMB-JH-LATEHAR` |
| Jharkhand | Lohardaga | `JH-LOHARDAGA` | `HOSP-JH-LOHARDAGA` | `PHC-JH-LOHARDAGA` | `HW-JH-LOHARDAGA` | `AMB-JH-LOHARDAGA` |
| Jharkhand | Pakur | `JH-PAKUR` | `HOSP-JH-PAKUR` | `PHC-JH-PAKUR` | `HW-JH-PAKUR` | `AMB-JH-PAKUR` |
| Jharkhand | Palamu | `JH-PALAMU` | `HOSP-JH-PALAMU` | `PHC-JH-PALAMU` | `HW-JH-PALAMU` | `AMB-JH-PALAMU` |
| Jharkhand | Ramgarh | `JH-RAMGARH` | `HOSP-JH-RAMGARH` | `PHC-JH-RAMGARH` | `HW-JH-RAMGARH` | `AMB-JH-RAMGARH` |
| Jharkhand | Ranchi | `JH-RANCHI` | `HOSP-JH-RANCHI` | `PHC-JH-RANCHI` | `HW-JH-RANCHI` | `AMB-JH-RANCHI` |
| Jharkhand | Sahebganj | `JH-SAHEBGANJ` | `HOSP-JH-SAHEBGANJ` | `PHC-JH-SAHEBGANJ` | `HW-JH-SAHEBGANJ` | `AMB-JH-SAHEBGANJ` |
| Jharkhand | Seraikela Kharsawan | `JH-SERAIKELA-KHARSAWAN` | `HOSP-JH-SERAIKELA-KHARSAWAN` | `PHC-JH-SERAIKELA-KHARSAWAN` | `HW-JH-SERAIKELA-KHARSAWAN` | `AMB-JH-SERAIKELA-KHARSAWAN` |
| Jharkhand | Simdega | `JH-SIMDEGA` | `HOSP-JH-SIMDEGA` | `PHC-JH-SIMDEGA` | `HW-JH-SIMDEGA` | `AMB-JH-SIMDEGA` |
| Jharkhand | West Singhbhum | `JH-WEST-SINGHBHUM` | `HOSP-JH-WEST-SINGHBHUM` | `PHC-JH-WEST-SINGHBHUM` | `HW-JH-WEST-SINGHBHUM` | `AMB-JH-WEST-SINGHBHUM` |
| Karnataka | Bagalkot | `KA-BAGALKOT` | `HOSP-KA-BAGALKOT` | `PHC-KA-BAGALKOT` | `HW-KA-BAGALKOT` | `AMB-KA-BAGALKOT` |
| Karnataka | Ballari | `KA-BALLARI` | `HOSP-KA-BALLARI` | `PHC-KA-BALLARI` | `HW-KA-BALLARI` | `AMB-KA-BALLARI` |
| Karnataka | Belagavi | `KA-BELAGAVI` | `HOSP-KA-BELAGAVI` | `PHC-KA-BELAGAVI` | `HW-KA-BELAGAVI` | `AMB-KA-BELAGAVI` |
| Karnataka | Bengaluru Rural | `KA-BENGALURU-RURAL` | `HOSP-KA-BENGALURU-RURAL` | `PHC-KA-BENGALURU-RURAL` | `HW-KA-BENGALURU-RURAL` | `AMB-KA-BENGALURU-RURAL` |
| Karnataka | Bengaluru Urban | `KA-BENGALURU-URBAN` | `HOSP-KA-BENGALURU-URBAN` | `PHC-KA-BENGALURU-URBAN` | `HW-KA-BENGALURU-URBAN` | `AMB-KA-BENGALURU-URBAN` |
| Karnataka | Bidar | `KA-BIDAR` | `HOSP-KA-BIDAR` | `PHC-KA-BIDAR` | `HW-KA-BIDAR` | `AMB-KA-BIDAR` |
| Karnataka | Chamarajanagar | `KA-CHAMARAJANAGAR` | `HOSP-KA-CHAMARAJANAGAR` | `PHC-KA-CHAMARAJANAGAR` | `HW-KA-CHAMARAJANAGAR` | `AMB-KA-CHAMARAJANAGAR` |
| Karnataka | Chikkaballapura | `KA-CHIKKABALLAPURA` | `HOSP-KA-CHIKKABALLAPURA` | `PHC-KA-CHIKKABALLAPURA` | `HW-KA-CHIKKABALLAPURA` | `AMB-KA-CHIKKABALLAPURA` |
| Karnataka | Chikkamagaluru | `KA-CHIKKAMAGALURU` | `HOSP-KA-CHIKKAMAGALURU` | `PHC-KA-CHIKKAMAGALURU` | `HW-KA-CHIKKAMAGALURU` | `AMB-KA-CHIKKAMAGALURU` |
| Karnataka | Chitradurga | `KA-CHITRADURGA` | `HOSP-KA-CHITRADURGA` | `PHC-KA-CHITRADURGA` | `HW-KA-CHITRADURGA` | `AMB-KA-CHITRADURGA` |
| Karnataka | Dakshina Kannada | `KA-DAKSHINA-KANNADA` | `HOSP-KA-DAKSHINA-KANNADA` | `PHC-KA-DAKSHINA-KANNADA` | `HW-KA-DAKSHINA-KANNADA` | `AMB-KA-DAKSHINA-KANNADA` |
| Karnataka | Davanagere | `KA-DAVANAGERE` | `HOSP-KA-DAVANAGERE` | `PHC-KA-DAVANAGERE` | `HW-KA-DAVANAGERE` | `AMB-KA-DAVANAGERE` |
| Karnataka | Dharwad | `KA-DHARWAD` | `HOSP-KA-DHARWAD` | `PHC-KA-DHARWAD` | `HW-KA-DHARWAD` | `AMB-KA-DHARWAD` |
| Karnataka | Gadag | `KA-GADAG` | `HOSP-KA-GADAG` | `PHC-KA-GADAG` | `HW-KA-GADAG` | `AMB-KA-GADAG` |
| Karnataka | Hassan | `KA-HASSAN` | `HOSP-KA-HASSAN` | `PHC-KA-HASSAN` | `HW-KA-HASSAN` | `AMB-KA-HASSAN` |
| Karnataka | Haveri | `KA-HAVERI` | `HOSP-KA-HAVERI` | `PHC-KA-HAVERI` | `HW-KA-HAVERI` | `AMB-KA-HAVERI` |
| Karnataka | Kalaburagi | `KA-KALABURAGI` | `HOSP-KA-KALABURAGI` | `PHC-KA-KALABURAGI` | `HW-KA-KALABURAGI` | `AMB-KA-KALABURAGI` |
| Karnataka | Kodagu | `KA-KODAGU` | `HOSP-KA-KODAGU` | `PHC-KA-KODAGU` | `HW-KA-KODAGU` | `AMB-KA-KODAGU` |
| Karnataka | Kolar | `KA-KOLAR` | `HOSP-KA-KOLAR` | `PHC-KA-KOLAR` | `HW-KA-KOLAR` | `AMB-KA-KOLAR` |
| Karnataka | Koppal | `KA-KOPPAL` | `HOSP-KA-KOPPAL` | `PHC-KA-KOPPAL` | `HW-KA-KOPPAL` | `AMB-KA-KOPPAL` |
| Karnataka | Mandya | `KA-MANDYA` | `HOSP-KA-MANDYA` | `PHC-KA-MANDYA` | `HW-KA-MANDYA` | `AMB-KA-MANDYA` |
| Karnataka | Mysuru | `KA-MYSURU` | `HOSP-KA-MYSURU` | `PHC-KA-MYSURU` | `HW-KA-MYSURU` | `AMB-KA-MYSURU` |
| Karnataka | Raichur | `KA-RAICHUR` | `HOSP-KA-RAICHUR` | `PHC-KA-RAICHUR` | `HW-KA-RAICHUR` | `AMB-KA-RAICHUR` |
| Karnataka | Ramanagara | `KA-RAMANAGARA` | `HOSP-KA-RAMANAGARA` | `PHC-KA-RAMANAGARA` | `HW-KA-RAMANAGARA` | `AMB-KA-RAMANAGARA` |
| Karnataka | Shivamogga | `KA-SHIVAMOGGA` | `HOSP-KA-SHIVAMOGGA` | `PHC-KA-SHIVAMOGGA` | `HW-KA-SHIVAMOGGA` | `AMB-KA-SHIVAMOGGA` |
| Karnataka | Tumakuru | `KA-TUMAKURU` | `HOSP-KA-TUMAKURU` | `PHC-KA-TUMAKURU` | `HW-KA-TUMAKURU` | `AMB-KA-TUMAKURU` |
| Karnataka | Udupi | `KA-UDUPI` | `HOSP-KA-UDUPI` | `PHC-KA-UDUPI` | `HW-KA-UDUPI` | `AMB-KA-UDUPI` |
| Karnataka | Uttara Kannada | `KA-UTTARA-KANNADA` | `HOSP-KA-UTTARA-KANNADA` | `PHC-KA-UTTARA-KANNADA` | `HW-KA-UTTARA-KANNADA` | `AMB-KA-UTTARA-KANNADA` |
| Karnataka | Vijayanagara | `KA-VIJAYANAGARA` | `HOSP-KA-VIJAYANAGARA` | `PHC-KA-VIJAYANAGARA` | `HW-KA-VIJAYANAGARA` | `AMB-KA-VIJAYANAGARA` |
| Karnataka | Vijayapura | `KA-VIJAYAPURA` | `HOSP-KA-VIJAYAPURA` | `PHC-KA-VIJAYAPURA` | `HW-KA-VIJAYAPURA` | `AMB-KA-VIJAYAPURA` |
| Karnataka | Yadgir | `KA-YADGIR` | `HOSP-KA-YADGIR` | `PHC-KA-YADGIR` | `HW-KA-YADGIR` | `AMB-KA-YADGIR` |
| Kerala | Alappuzha | `KL-ALAPPUZHA` | `HOSP-KL-ALAPPUZHA` | `PHC-KL-ALAPPUZHA` | `HW-KL-ALAPPUZHA` | `AMB-KL-ALAPPUZHA` |
| Kerala | Ernakulam | `KL-ERNAKULAM` | `HOSP-KL-ERNAKULAM` | `PHC-KL-ERNAKULAM` | `HW-KL-ERNAKULAM` | `AMB-KL-ERNAKULAM` |
| Kerala | Idukki | `KL-IDUKKI` | `HOSP-KL-IDUKKI` | `PHC-KL-IDUKKI` | `HW-KL-IDUKKI` | `AMB-KL-IDUKKI` |
| Kerala | Kannur | `KL-KANNUR` | `HOSP-KL-KANNUR` | `PHC-KL-KANNUR` | `HW-KL-KANNUR` | `AMB-KL-KANNUR` |
| Kerala | Kasaragod | `KL-KASARAGOD` | `HOSP-KL-KASARAGOD` | `PHC-KL-KASARAGOD` | `HW-KL-KASARAGOD` | `AMB-KL-KASARAGOD` |
| Kerala | Kollam | `KL-KOLLAM` | `HOSP-KL-KOLLAM` | `PHC-KL-KOLLAM` | `HW-KL-KOLLAM` | `AMB-KL-KOLLAM` |
| Kerala | Kottayam | `KL-KOTTAYAM` | `HOSP-KL-KOTTAYAM` | `PHC-KL-KOTTAYAM` | `HW-KL-KOTTAYAM` | `AMB-KL-KOTTAYAM` |
| Kerala | Kozhikode | `KL-KOZHIKODE` | `HOSP-KL-KOZHIKODE` | `PHC-KL-KOZHIKODE` | `HW-KL-KOZHIKODE` | `AMB-KL-KOZHIKODE` |
| Kerala | Malappuram | `KL-MALAPPURAM` | `HOSP-KL-MALAPPURAM` | `PHC-KL-MALAPPURAM` | `HW-KL-MALAPPURAM` | `AMB-KL-MALAPPURAM` |
| Kerala | Palakkad | `KL-PALAKKAD` | `HOSP-KL-PALAKKAD` | `PHC-KL-PALAKKAD` | `HW-KL-PALAKKAD` | `AMB-KL-PALAKKAD` |
| Kerala | Pathanamthitta | `KL-PATHANAMTHITTA` | `HOSP-KL-PATHANAMTHITTA` | `PHC-KL-PATHANAMTHITTA` | `HW-KL-PATHANAMTHITTA` | `AMB-KL-PATHANAMTHITTA` |
| Kerala | Thiruvananthapuram | `KL-THIRUVANANTHAPURAM` | `HOSP-KL-THIRUVANANTHAPURAM` | `PHC-KL-THIRUVANANTHAPURAM` | `HW-KL-THIRUVANANTHAPURAM` | `AMB-KL-THIRUVANANTHAPURAM` |
| Kerala | Thrissur | `KL-THRISSUR` | `HOSP-KL-THRISSUR` | `PHC-KL-THRISSUR` | `HW-KL-THRISSUR` | `AMB-KL-THRISSUR` |
| Kerala | Wayanad | `KL-WAYANAD` | `HOSP-KL-WAYANAD` | `PHC-KL-WAYANAD` | `HW-KL-WAYANAD` | `AMB-KL-WAYANAD` |
| Madhya Pradesh | Agar Malwa | `MP-AGAR-MALWA` | `HOSP-MP-AGAR-MALWA` | `PHC-MP-AGAR-MALWA` | `HW-MP-AGAR-MALWA` | `AMB-MP-AGAR-MALWA` |
| Madhya Pradesh | Alirajpur | `MP-ALIRAJPUR` | `HOSP-MP-ALIRAJPUR` | `PHC-MP-ALIRAJPUR` | `HW-MP-ALIRAJPUR` | `AMB-MP-ALIRAJPUR` |
| Madhya Pradesh | Anuppur | `MP-ANUPPUR` | `HOSP-MP-ANUPPUR` | `PHC-MP-ANUPPUR` | `HW-MP-ANUPPUR` | `AMB-MP-ANUPPUR` |
| Madhya Pradesh | Ashoknagar | `MP-ASHOKNAGAR` | `HOSP-MP-ASHOKNAGAR` | `PHC-MP-ASHOKNAGAR` | `HW-MP-ASHOKNAGAR` | `AMB-MP-ASHOKNAGAR` |
| Madhya Pradesh | Balaghat | `MP-BALAGHAT` | `HOSP-MP-BALAGHAT` | `PHC-MP-BALAGHAT` | `HW-MP-BALAGHAT` | `AMB-MP-BALAGHAT` |
| Madhya Pradesh | Barwani | `MP-BARWANI` | `HOSP-MP-BARWANI` | `PHC-MP-BARWANI` | `HW-MP-BARWANI` | `AMB-MP-BARWANI` |
| Madhya Pradesh | Betul | `MP-BETUL` | `HOSP-MP-BETUL` | `PHC-MP-BETUL` | `HW-MP-BETUL` | `AMB-MP-BETUL` |
| Madhya Pradesh | Bhind | `MP-BHIND` | `HOSP-MP-BHIND` | `PHC-MP-BHIND` | `HW-MP-BHIND` | `AMB-MP-BHIND` |
| Madhya Pradesh | Bhopal | `MP-BHOPAL` | `HOSP-MP-BHOPAL` | `PHC-MP-BHOPAL` | `HW-MP-BHOPAL` | `AMB-MP-BHOPAL` |
| Madhya Pradesh | Burhanpur | `MP-BURHANPUR` | `HOSP-MP-BURHANPUR` | `PHC-MP-BURHANPUR` | `HW-MP-BURHANPUR` | `AMB-MP-BURHANPUR` |
| Madhya Pradesh | Chhatarpur | `MP-CHHATARPUR` | `HOSP-MP-CHHATARPUR` | `PHC-MP-CHHATARPUR` | `HW-MP-CHHATARPUR` | `AMB-MP-CHHATARPUR` |
| Madhya Pradesh | Chhindwara | `MP-CHHINDWARA` | `HOSP-MP-CHHINDWARA` | `PHC-MP-CHHINDWARA` | `HW-MP-CHHINDWARA` | `AMB-MP-CHHINDWARA` |
| Madhya Pradesh | Damoh | `MP-DAMOH` | `HOSP-MP-DAMOH` | `PHC-MP-DAMOH` | `HW-MP-DAMOH` | `AMB-MP-DAMOH` |
| Madhya Pradesh | Datia | `MP-DATIA` | `HOSP-MP-DATIA` | `PHC-MP-DATIA` | `HW-MP-DATIA` | `AMB-MP-DATIA` |
| Madhya Pradesh | Dewas | `MP-DEWAS` | `HOSP-MP-DEWAS` | `PHC-MP-DEWAS` | `HW-MP-DEWAS` | `AMB-MP-DEWAS` |
| Madhya Pradesh | Dhar | `MP-DHAR` | `HOSP-MP-DHAR` | `PHC-MP-DHAR` | `HW-MP-DHAR` | `AMB-MP-DHAR` |
| Madhya Pradesh | Dindori | `MP-DINDORI` | `HOSP-MP-DINDORI` | `PHC-MP-DINDORI` | `HW-MP-DINDORI` | `AMB-MP-DINDORI` |
| Madhya Pradesh | Guna | `MP-GUNA` | `HOSP-MP-GUNA` | `PHC-MP-GUNA` | `HW-MP-GUNA` | `AMB-MP-GUNA` |
| Madhya Pradesh | Gwalior | `MP-GWALIOR` | `HOSP-MP-GWALIOR` | `PHC-MP-GWALIOR` | `HW-MP-GWALIOR` | `AMB-MP-GWALIOR` |
| Madhya Pradesh | Harda | `MP-HARDA` | `HOSP-MP-HARDA` | `PHC-MP-HARDA` | `HW-MP-HARDA` | `AMB-MP-HARDA` |
| Madhya Pradesh | Indore | `MP-INDORE` | `HOSP-MP-INDORE` | `PHC-MP-INDORE` | `HW-MP-INDORE` | `AMB-MP-INDORE` |
| Madhya Pradesh | Jabalpur | `MP-JABALPUR` | `HOSP-MP-JABALPUR` | `PHC-MP-JABALPUR` | `HW-MP-JABALPUR` | `AMB-MP-JABALPUR` |
| Madhya Pradesh | Jhabua | `MP-JHABUA` | `HOSP-MP-JHABUA` | `PHC-MP-JHABUA` | `HW-MP-JHABUA` | `AMB-MP-JHABUA` |
| Madhya Pradesh | Katni | `MP-KATNI` | `HOSP-MP-KATNI` | `PHC-MP-KATNI` | `HW-MP-KATNI` | `AMB-MP-KATNI` |
| Madhya Pradesh | Khandwa | `MP-KHANDWA` | `HOSP-MP-KHANDWA` | `PHC-MP-KHANDWA` | `HW-MP-KHANDWA` | `AMB-MP-KHANDWA` |
| Madhya Pradesh | Khargone | `MP-KHARGONE` | `HOSP-MP-KHARGONE` | `PHC-MP-KHARGONE` | `HW-MP-KHARGONE` | `AMB-MP-KHARGONE` |
| Madhya Pradesh | Maihar | `MP-MAIHAR` | `HOSP-MP-MAIHAR` | `PHC-MP-MAIHAR` | `HW-MP-MAIHAR` | `AMB-MP-MAIHAR` |
| Madhya Pradesh | Mandla | `MP-MANDLA` | `HOSP-MP-MANDLA` | `PHC-MP-MANDLA` | `HW-MP-MANDLA` | `AMB-MP-MANDLA` |
| Madhya Pradesh | Mandsaur | `MP-MANDSAUR` | `HOSP-MP-MANDSAUR` | `PHC-MP-MANDSAUR` | `HW-MP-MANDSAUR` | `AMB-MP-MANDSAUR` |
| Madhya Pradesh | Mauganj | `MP-MAUGANJ` | `HOSP-MP-MAUGANJ` | `PHC-MP-MAUGANJ` | `HW-MP-MAUGANJ` | `AMB-MP-MAUGANJ` |
| Madhya Pradesh | Morena | `MP-MORENA` | `HOSP-MP-MORENA` | `PHC-MP-MORENA` | `HW-MP-MORENA` | `AMB-MP-MORENA` |
| Madhya Pradesh | Narmadapuram | `MP-NARMADAPURAM` | `HOSP-MP-NARMADAPURAM` | `PHC-MP-NARMADAPURAM` | `HW-MP-NARMADAPURAM` | `AMB-MP-NARMADAPURAM` |
| Madhya Pradesh | Narsinghpur | `MP-NARSINGHPUR` | `HOSP-MP-NARSINGHPUR` | `PHC-MP-NARSINGHPUR` | `HW-MP-NARSINGHPUR` | `AMB-MP-NARSINGHPUR` |
| Madhya Pradesh | Neemuch | `MP-NEEMUCH` | `HOSP-MP-NEEMUCH` | `PHC-MP-NEEMUCH` | `HW-MP-NEEMUCH` | `AMB-MP-NEEMUCH` |
| Madhya Pradesh | Niwari | `MP-NIWARI` | `HOSP-MP-NIWARI` | `PHC-MP-NIWARI` | `HW-MP-NIWARI` | `AMB-MP-NIWARI` |
| Madhya Pradesh | Pandhurna | `MP-PANDHURNA` | `HOSP-MP-PANDHURNA` | `PHC-MP-PANDHURNA` | `HW-MP-PANDHURNA` | `AMB-MP-PANDHURNA` |
| Madhya Pradesh | Panna | `MP-PANNA` | `HOSP-MP-PANNA` | `PHC-MP-PANNA` | `HW-MP-PANNA` | `AMB-MP-PANNA` |
| Madhya Pradesh | Raisen | `MP-RAISEN` | `HOSP-MP-RAISEN` | `PHC-MP-RAISEN` | `HW-MP-RAISEN` | `AMB-MP-RAISEN` |
| Madhya Pradesh | Rajgarh | `MP-RAJGARH` | `HOSP-MP-RAJGARH` | `PHC-MP-RAJGARH` | `HW-MP-RAJGARH` | `AMB-MP-RAJGARH` |
| Madhya Pradesh | Ratlam | `MP-RATLAM` | `HOSP-MP-RATLAM` | `PHC-MP-RATLAM` | `HW-MP-RATLAM` | `AMB-MP-RATLAM` |
| Madhya Pradesh | Rewa | `MP-REWA` | `HOSP-MP-REWA` | `PHC-MP-REWA` | `HW-MP-REWA` | `AMB-MP-REWA` |
| Madhya Pradesh | Sagar | `MP-SAGAR` | `HOSP-MP-SAGAR` | `PHC-MP-SAGAR` | `HW-MP-SAGAR` | `AMB-MP-SAGAR` |
| Madhya Pradesh | Satna | `MP-SATNA` | `HOSP-MP-SATNA` | `PHC-MP-SATNA` | `HW-MP-SATNA` | `AMB-MP-SATNA` |
| Madhya Pradesh | Sehore | `MP-SEHORE` | `HOSP-MP-SEHORE` | `PHC-MP-SEHORE` | `HW-MP-SEHORE` | `AMB-MP-SEHORE` |
| Madhya Pradesh | Seoni | `MP-SEONI` | `HOSP-MP-SEONI` | `PHC-MP-SEONI` | `HW-MP-SEONI` | `AMB-MP-SEONI` |
| Madhya Pradesh | Shahdol | `MP-SHAHDOL` | `HOSP-MP-SHAHDOL` | `PHC-MP-SHAHDOL` | `HW-MP-SHAHDOL` | `AMB-MP-SHAHDOL` |
| Madhya Pradesh | Shajapur | `MP-SHAJAPUR` | `HOSP-MP-SHAJAPUR` | `PHC-MP-SHAJAPUR` | `HW-MP-SHAJAPUR` | `AMB-MP-SHAJAPUR` |
| Madhya Pradesh | Sheopur | `MP-SHEOPUR` | `HOSP-MP-SHEOPUR` | `PHC-MP-SHEOPUR` | `HW-MP-SHEOPUR` | `AMB-MP-SHEOPUR` |
| Madhya Pradesh | Shivpuri | `MP-SHIVPURI` | `HOSP-MP-SHIVPURI` | `PHC-MP-SHIVPURI` | `HW-MP-SHIVPURI` | `AMB-MP-SHIVPURI` |
| Madhya Pradesh | Sidhi | `MP-SIDHI` | `HOSP-MP-SIDHI` | `PHC-MP-SIDHI` | `HW-MP-SIDHI` | `AMB-MP-SIDHI` |
| Madhya Pradesh | Singrauli | `MP-SINGRAULI` | `HOSP-MP-SINGRAULI` | `PHC-MP-SINGRAULI` | `HW-MP-SINGRAULI` | `AMB-MP-SINGRAULI` |
| Madhya Pradesh | Tikamgarh | `MP-TIKAMGARH` | `HOSP-MP-TIKAMGARH` | `PHC-MP-TIKAMGARH` | `HW-MP-TIKAMGARH` | `AMB-MP-TIKAMGARH` |
| Madhya Pradesh | Ujjain | `MP-UJJAIN` | `HOSP-MP-UJJAIN` | `PHC-MP-UJJAIN` | `HW-MP-UJJAIN` | `AMB-MP-UJJAIN` |
| Madhya Pradesh | Umaria | `MP-UMARIA` | `HOSP-MP-UMARIA` | `PHC-MP-UMARIA` | `HW-MP-UMARIA` | `AMB-MP-UMARIA` |
| Madhya Pradesh | Vidisha | `MP-VIDISHA` | `HOSP-MP-VIDISHA` | `PHC-MP-VIDISHA` | `HW-MP-VIDISHA` | `AMB-MP-VIDISHA` |
| Maharashtra | Ahilyanagar | `MH-AHILYANAGAR` | `HOSP-MH-AHILYANAGAR` | `PHC-MH-AHILYANAGAR` | `HW-MH-AHILYANAGAR` | `AMB-MH-AHILYANAGAR` |
| Maharashtra | Akola | `MH-AKOLA` | `HOSP-MH-AKOLA` | `PHC-MH-AKOLA` | `HW-MH-AKOLA` | `AMB-MH-AKOLA` |
| Maharashtra | Amravati | `MH-AMRAVATI` | `HOSP-MH-AMRAVATI` | `PHC-MH-AMRAVATI` | `HW-MH-AMRAVATI` | `AMB-MH-AMRAVATI` |
| Maharashtra | Beed | `MH-BEED` | `HOSP-MH-BEED` | `PHC-MH-BEED` | `HW-MH-BEED` | `AMB-MH-BEED` |
| Maharashtra | Bhandara | `MH-BHANDARA` | `HOSP-MH-BHANDARA` | `PHC-MH-BHANDARA` | `HW-MH-BHANDARA` | `AMB-MH-BHANDARA` |
| Maharashtra | Buldhana | `MH-BULDHANA` | `HOSP-MH-BULDHANA` | `PHC-MH-BULDHANA` | `HW-MH-BULDHANA` | `AMB-MH-BULDHANA` |
| Maharashtra | Chandrapur | `MH-CHANDRAPUR` | `HOSP-MH-CHANDRAPUR` | `PHC-MH-CHANDRAPUR` | `HW-MH-CHANDRAPUR` | `AMB-MH-CHANDRAPUR` |
| Maharashtra | Chhatrapati Sambhajinagar | `MH-CHHATRAPATI-SAMBHAJINAGA` | `HOSP-MH-CHHATRAPATI-SAMBHAJINAGA` | `PHC-MH-CHHATRAPATI-SAMBHAJINAGA` | `HW-MH-CHHATRAPATI-SAMBHAJINAGA` | `AMB-MH-CHHATRAPATI-SAMBHAJINAGA` |
| Maharashtra | Dharashiv | `MH-DHARASHIV` | `HOSP-MH-DHARASHIV` | `PHC-MH-DHARASHIV` | `HW-MH-DHARASHIV` | `AMB-MH-DHARASHIV` |
| Maharashtra | Dhule | `MH-DHULE` | `HOSP-MH-DHULE` | `PHC-MH-DHULE` | `HW-MH-DHULE` | `AMB-MH-DHULE` |
| Maharashtra | Gadchiroli | `MH-GADCHIROLI` | `HOSP-MH-GADCHIROLI` | `PHC-MH-GADCHIROLI` | `HW-MH-GADCHIROLI` | `AMB-MH-GADCHIROLI` |
| Maharashtra | Gondia | `MH-GONDIA` | `HOSP-MH-GONDIA` | `PHC-MH-GONDIA` | `HW-MH-GONDIA` | `AMB-MH-GONDIA` |
| Maharashtra | Hingoli | `MH-HINGOLI` | `HOSP-MH-HINGOLI` | `PHC-MH-HINGOLI` | `HW-MH-HINGOLI` | `AMB-MH-HINGOLI` |
| Maharashtra | Jalgaon | `MH-JALGAON` | `HOSP-MH-JALGAON` | `PHC-MH-JALGAON` | `HW-MH-JALGAON` | `AMB-MH-JALGAON` |
| Maharashtra | Jalna | `MH-JALNA` | `HOSP-MH-JALNA` | `PHC-MH-JALNA` | `HW-MH-JALNA` | `AMB-MH-JALNA` |
| Maharashtra | Kolhapur | `MH-KOLHAPUR` | `HOSP-MH-KOLHAPUR` | `PHC-MH-KOLHAPUR` | `HW-MH-KOLHAPUR` | `AMB-MH-KOLHAPUR` |
| Maharashtra | Latur | `MH-LATUR` | `HOSP-MH-LATUR` | `PHC-MH-LATUR` | `HW-MH-LATUR` | `AMB-MH-LATUR` |
| Maharashtra | Mumbai City | `MH-MUMBAI-CITY` | `HOSP-MH-MUMBAI-CITY` | `PHC-MH-MUMBAI-CITY` | `HW-MH-MUMBAI-CITY` | `AMB-MH-MUMBAI-CITY` |
| Maharashtra | Mumbai Suburban | `MH-MUMBAI-SUBURBAN` | `HOSP-MH-MUMBAI-SUBURBAN` | `PHC-MH-MUMBAI-SUBURBAN` | `HW-MH-MUMBAI-SUBURBAN` | `AMB-MH-MUMBAI-SUBURBAN` |
| Maharashtra | Nagpur | `MH-NAGPUR` | `HOSP-MH-NAGPUR` | `PHC-MH-NAGPUR` | `HW-MH-NAGPUR` | `AMB-MH-NAGPUR` |
| Maharashtra | Nanded | `MH-NANDED` | `HOSP-MH-NANDED` | `PHC-MH-NANDED` | `HW-MH-NANDED` | `AMB-MH-NANDED` |
| Maharashtra | Nandurbar | `MH-NANDURBAR` | `HOSP-MH-NANDURBAR` | `PHC-MH-NANDURBAR` | `HW-MH-NANDURBAR` | `AMB-MH-NANDURBAR` |
| Maharashtra | Nashik | `MH-NASHIK` | `HOSP-MH-NASHIK` | `PHC-MH-NASHIK` | `HW-MH-NASHIK` | `AMB-MH-NASHIK` |
| Maharashtra | Palghar | `MH-PALGHAR` | `HOSP-MH-PALGHAR` | `PHC-MH-PALGHAR` | `HW-MH-PALGHAR` | `AMB-MH-PALGHAR` |
| Maharashtra | Parbhani | `MH-PARBHANI` | `HOSP-MH-PARBHANI` | `PHC-MH-PARBHANI` | `HW-MH-PARBHANI` | `AMB-MH-PARBHANI` |
| Maharashtra | Pune | `MH-PUNE` | `HOSP-MH-PUNE` | `PHC-MH-PUNE` | `HW-MH-PUNE` | `AMB-MH-PUNE` |
| Maharashtra | Raigad | `MH-RAIGAD` | `HOSP-MH-RAIGAD` | `PHC-MH-RAIGAD` | `HW-MH-RAIGAD` | `AMB-MH-RAIGAD` |
| Maharashtra | Ratnagiri | `MH-RATNAGIRI` | `HOSP-MH-RATNAGIRI` | `PHC-MH-RATNAGIRI` | `HW-MH-RATNAGIRI` | `AMB-MH-RATNAGIRI` |
| Maharashtra | Sangli | `MH-SANGLI` | `HOSP-MH-SANGLI` | `PHC-MH-SANGLI` | `HW-MH-SANGLI` | `AMB-MH-SANGLI` |
| Maharashtra | Satara | `MH-SATARA` | `HOSP-MH-SATARA` | `PHC-MH-SATARA` | `HW-MH-SATARA` | `AMB-MH-SATARA` |
| Maharashtra | Sindhudurg | `MH-SINDHUDURG` | `HOSP-MH-SINDHUDURG` | `PHC-MH-SINDHUDURG` | `HW-MH-SINDHUDURG` | `AMB-MH-SINDHUDURG` |
| Maharashtra | Solapur | `MH-SOLAPUR` | `HOSP-MH-SOLAPUR` | `PHC-MH-SOLAPUR` | `HW-MH-SOLAPUR` | `AMB-MH-SOLAPUR` |
| Maharashtra | Thane | `MH-THANE` | `HOSP-MH-THANE` | `PHC-MH-THANE` | `HW-MH-THANE` | `AMB-MH-THANE` |
| Maharashtra | Wardha | `MH-WARDHA` | `HOSP-MH-WARDHA` | `PHC-MH-WARDHA` | `HW-MH-WARDHA` | `AMB-MH-WARDHA` |
| Maharashtra | Washim | `MH-WASHIM` | `HOSP-MH-WASHIM` | `PHC-MH-WASHIM` | `HW-MH-WASHIM` | `AMB-MH-WASHIM` |
| Maharashtra | Yavatmal | `MH-YAVATMAL` | `HOSP-MH-YAVATMAL` | `PHC-MH-YAVATMAL` | `HW-MH-YAVATMAL` | `AMB-MH-YAVATMAL` |
| Manipur | Bishnupur | `MN-BISHNUPUR` | `HOSP-MN-BISHNUPUR` | `PHC-MN-BISHNUPUR` | `HW-MN-BISHNUPUR` | `AMB-MN-BISHNUPUR` |
| Manipur | Chandel | `MN-CHANDEL` | `HOSP-MN-CHANDEL` | `PHC-MN-CHANDEL` | `HW-MN-CHANDEL` | `AMB-MN-CHANDEL` |
| Manipur | Churachandpur | `MN-CHURACHANDPUR` | `HOSP-MN-CHURACHANDPUR` | `PHC-MN-CHURACHANDPUR` | `HW-MN-CHURACHANDPUR` | `AMB-MN-CHURACHANDPUR` |
| Manipur | Imphal East | `MN-IMPHAL-EAST` | `HOSP-MN-IMPHAL-EAST` | `PHC-MN-IMPHAL-EAST` | `HW-MN-IMPHAL-EAST` | `AMB-MN-IMPHAL-EAST` |
| Manipur | Imphal West | `MN-IMPHAL-WEST` | `HOSP-MN-IMPHAL-WEST` | `PHC-MN-IMPHAL-WEST` | `HW-MN-IMPHAL-WEST` | `AMB-MN-IMPHAL-WEST` |
| Manipur | Jiribam | `MN-JIRIBAM` | `HOSP-MN-JIRIBAM` | `PHC-MN-JIRIBAM` | `HW-MN-JIRIBAM` | `AMB-MN-JIRIBAM` |
| Manipur | Kakching | `MN-KAKCHING` | `HOSP-MN-KAKCHING` | `PHC-MN-KAKCHING` | `HW-MN-KAKCHING` | `AMB-MN-KAKCHING` |
| Manipur | Kamjong | `MN-KAMJONG` | `HOSP-MN-KAMJONG` | `PHC-MN-KAMJONG` | `HW-MN-KAMJONG` | `AMB-MN-KAMJONG` |
| Manipur | Kangpokpi | `MN-KANGPOKPI` | `HOSP-MN-KANGPOKPI` | `PHC-MN-KANGPOKPI` | `HW-MN-KANGPOKPI` | `AMB-MN-KANGPOKPI` |
| Manipur | Noney | `MN-NONEY` | `HOSP-MN-NONEY` | `PHC-MN-NONEY` | `HW-MN-NONEY` | `AMB-MN-NONEY` |
| Manipur | Pherzawl | `MN-PHERZAWL` | `HOSP-MN-PHERZAWL` | `PHC-MN-PHERZAWL` | `HW-MN-PHERZAWL` | `AMB-MN-PHERZAWL` |
| Manipur | Senapati | `MN-SENAPATI` | `HOSP-MN-SENAPATI` | `PHC-MN-SENAPATI` | `HW-MN-SENAPATI` | `AMB-MN-SENAPATI` |
| Manipur | Tamenglong | `MN-TAMENGLONG` | `HOSP-MN-TAMENGLONG` | `PHC-MN-TAMENGLONG` | `HW-MN-TAMENGLONG` | `AMB-MN-TAMENGLONG` |
| Manipur | Tengnoupal | `MN-TENGNOUPAL` | `HOSP-MN-TENGNOUPAL` | `PHC-MN-TENGNOUPAL` | `HW-MN-TENGNOUPAL` | `AMB-MN-TENGNOUPAL` |
| Manipur | Thoubal | `MN-THOUBAL` | `HOSP-MN-THOUBAL` | `PHC-MN-THOUBAL` | `HW-MN-THOUBAL` | `AMB-MN-THOUBAL` |
| Manipur | Ukhrul | `MN-UKHRUL` | `HOSP-MN-UKHRUL` | `PHC-MN-UKHRUL` | `HW-MN-UKHRUL` | `AMB-MN-UKHRUL` |
| Meghalaya | East Garo Hills | `ML-EAST-GARO-HILLS` | `HOSP-ML-EAST-GARO-HILLS` | `PHC-ML-EAST-GARO-HILLS` | `HW-ML-EAST-GARO-HILLS` | `AMB-ML-EAST-GARO-HILLS` |
| Meghalaya | East Jaintia Hills | `ML-EAST-JAINTIA-HILLS` | `HOSP-ML-EAST-JAINTIA-HILLS` | `PHC-ML-EAST-JAINTIA-HILLS` | `HW-ML-EAST-JAINTIA-HILLS` | `AMB-ML-EAST-JAINTIA-HILLS` |
| Meghalaya | East Khasi Hills | `ML-EAST-KHASI-HILLS` | `HOSP-ML-EAST-KHASI-HILLS` | `PHC-ML-EAST-KHASI-HILLS` | `HW-ML-EAST-KHASI-HILLS` | `AMB-ML-EAST-KHASI-HILLS` |
| Meghalaya | Eastern West Khasi Hills | `ML-EASTERN-WEST-KHASI-HILLS` | `HOSP-ML-EASTERN-WEST-KHASI-HILLS` | `PHC-ML-EASTERN-WEST-KHASI-HILLS` | `HW-ML-EASTERN-WEST-KHASI-HILLS` | `AMB-ML-EASTERN-WEST-KHASI-HILLS` |
| Meghalaya | North Garo Hills | `ML-NORTH-GARO-HILLS` | `HOSP-ML-NORTH-GARO-HILLS` | `PHC-ML-NORTH-GARO-HILLS` | `HW-ML-NORTH-GARO-HILLS` | `AMB-ML-NORTH-GARO-HILLS` |
| Meghalaya | Ri-Bhoi | `ML-RI-BHOI` | `HOSP-ML-RI-BHOI` | `PHC-ML-RI-BHOI` | `HW-ML-RI-BHOI` | `AMB-ML-RI-BHOI` |
| Meghalaya | South Garo Hills | `ML-SOUTH-GARO-HILLS` | `HOSP-ML-SOUTH-GARO-HILLS` | `PHC-ML-SOUTH-GARO-HILLS` | `HW-ML-SOUTH-GARO-HILLS` | `AMB-ML-SOUTH-GARO-HILLS` |
| Meghalaya | South West Garo Hills | `ML-SOUTH-WEST-GARO-HILLS` | `HOSP-ML-SOUTH-WEST-GARO-HILLS` | `PHC-ML-SOUTH-WEST-GARO-HILLS` | `HW-ML-SOUTH-WEST-GARO-HILLS` | `AMB-ML-SOUTH-WEST-GARO-HILLS` |
| Meghalaya | South West Khasi Hills | `ML-SOUTH-WEST-KHASI-HILLS` | `HOSP-ML-SOUTH-WEST-KHASI-HILLS` | `PHC-ML-SOUTH-WEST-KHASI-HILLS` | `HW-ML-SOUTH-WEST-KHASI-HILLS` | `AMB-ML-SOUTH-WEST-KHASI-HILLS` |
| Meghalaya | West Garo Hills | `ML-WEST-GARO-HILLS` | `HOSP-ML-WEST-GARO-HILLS` | `PHC-ML-WEST-GARO-HILLS` | `HW-ML-WEST-GARO-HILLS` | `AMB-ML-WEST-GARO-HILLS` |
| Meghalaya | West Jaintia Hills | `ML-WEST-JAINTIA-HILLS` | `HOSP-ML-WEST-JAINTIA-HILLS` | `PHC-ML-WEST-JAINTIA-HILLS` | `HW-ML-WEST-JAINTIA-HILLS` | `AMB-ML-WEST-JAINTIA-HILLS` |
| Meghalaya | West Khasi Hills | `ML-WEST-KHASI-HILLS` | `HOSP-ML-WEST-KHASI-HILLS` | `PHC-ML-WEST-KHASI-HILLS` | `HW-ML-WEST-KHASI-HILLS` | `AMB-ML-WEST-KHASI-HILLS` |
| Mizoram | Aizawl | `MZ-AIZAWL` | `HOSP-MZ-AIZAWL` | `PHC-MZ-AIZAWL` | `HW-MZ-AIZAWL` | `AMB-MZ-AIZAWL` |
| Mizoram | Champhai | `MZ-CHAMPHAI` | `HOSP-MZ-CHAMPHAI` | `PHC-MZ-CHAMPHAI` | `HW-MZ-CHAMPHAI` | `AMB-MZ-CHAMPHAI` |
| Mizoram | Hnahthial | `MZ-HNAHTHIAL` | `HOSP-MZ-HNAHTHIAL` | `PHC-MZ-HNAHTHIAL` | `HW-MZ-HNAHTHIAL` | `AMB-MZ-HNAHTHIAL` |
| Mizoram | Khawzawl | `MZ-KHAWZAWL` | `HOSP-MZ-KHAWZAWL` | `PHC-MZ-KHAWZAWL` | `HW-MZ-KHAWZAWL` | `AMB-MZ-KHAWZAWL` |
| Mizoram | Kolasib | `MZ-KOLASIB` | `HOSP-MZ-KOLASIB` | `PHC-MZ-KOLASIB` | `HW-MZ-KOLASIB` | `AMB-MZ-KOLASIB` |
| Mizoram | Lawngtlai | `MZ-LAWNGTLAI` | `HOSP-MZ-LAWNGTLAI` | `PHC-MZ-LAWNGTLAI` | `HW-MZ-LAWNGTLAI` | `AMB-MZ-LAWNGTLAI` |
| Mizoram | Lunglei | `MZ-LUNGLEI` | `HOSP-MZ-LUNGLEI` | `PHC-MZ-LUNGLEI` | `HW-MZ-LUNGLEI` | `AMB-MZ-LUNGLEI` |
| Mizoram | Mamit | `MZ-MAMIT` | `HOSP-MZ-MAMIT` | `PHC-MZ-MAMIT` | `HW-MZ-MAMIT` | `AMB-MZ-MAMIT` |
| Mizoram | Saitual | `MZ-SAITUAL` | `HOSP-MZ-SAITUAL` | `PHC-MZ-SAITUAL` | `HW-MZ-SAITUAL` | `AMB-MZ-SAITUAL` |
| Mizoram | Serchhip | `MZ-SERCHHIP` | `HOSP-MZ-SERCHHIP` | `PHC-MZ-SERCHHIP` | `HW-MZ-SERCHHIP` | `AMB-MZ-SERCHHIP` |
| Mizoram | Siaha | `MZ-SIAHA` | `HOSP-MZ-SIAHA` | `PHC-MZ-SIAHA` | `HW-MZ-SIAHA` | `AMB-MZ-SIAHA` |
| Nagaland | Chumoukedima | `NL-CHUMOUKEDIMA` | `HOSP-NL-CHUMOUKEDIMA` | `PHC-NL-CHUMOUKEDIMA` | `HW-NL-CHUMOUKEDIMA` | `AMB-NL-CHUMOUKEDIMA` |
| Nagaland | Dimapur | `NL-DIMAPUR` | `HOSP-NL-DIMAPUR` | `PHC-NL-DIMAPUR` | `HW-NL-DIMAPUR` | `AMB-NL-DIMAPUR` |
| Nagaland | Kiphire | `NL-KIPHIRE` | `HOSP-NL-KIPHIRE` | `PHC-NL-KIPHIRE` | `HW-NL-KIPHIRE` | `AMB-NL-KIPHIRE` |
| Nagaland | Kohima | `NL-KOHIMA` | `HOSP-NL-KOHIMA` | `PHC-NL-KOHIMA` | `HW-NL-KOHIMA` | `AMB-NL-KOHIMA` |
| Nagaland | Longleng | `NL-LONGLENG` | `HOSP-NL-LONGLENG` | `PHC-NL-LONGLENG` | `HW-NL-LONGLENG` | `AMB-NL-LONGLENG` |
| Nagaland | Mokokchung | `NL-MOKOKCHUNG` | `HOSP-NL-MOKOKCHUNG` | `PHC-NL-MOKOKCHUNG` | `HW-NL-MOKOKCHUNG` | `AMB-NL-MOKOKCHUNG` |
| Nagaland | Mon | `NL-MON` | `HOSP-NL-MON` | `PHC-NL-MON` | `HW-NL-MON` | `AMB-NL-MON` |
| Nagaland | Niuland | `NL-NIULAND` | `HOSP-NL-NIULAND` | `PHC-NL-NIULAND` | `HW-NL-NIULAND` | `AMB-NL-NIULAND` |
| Nagaland | Noklak | `NL-NOKLAK` | `HOSP-NL-NOKLAK` | `PHC-NL-NOKLAK` | `HW-NL-NOKLAK` | `AMB-NL-NOKLAK` |
| Nagaland | Peren | `NL-PEREN` | `HOSP-NL-PEREN` | `PHC-NL-PEREN` | `HW-NL-PEREN` | `AMB-NL-PEREN` |
| Nagaland | Phek | `NL-PHEK` | `HOSP-NL-PHEK` | `PHC-NL-PHEK` | `HW-NL-PHEK` | `AMB-NL-PHEK` |
| Nagaland | Shamator | `NL-SHAMATOR` | `HOSP-NL-SHAMATOR` | `PHC-NL-SHAMATOR` | `HW-NL-SHAMATOR` | `AMB-NL-SHAMATOR` |
| Nagaland | Tseminyu | `NL-TSEMINYU` | `HOSP-NL-TSEMINYU` | `PHC-NL-TSEMINYU` | `HW-NL-TSEMINYU` | `AMB-NL-TSEMINYU` |
| Nagaland | Tuensang | `NL-TUENSANG` | `HOSP-NL-TUENSANG` | `PHC-NL-TUENSANG` | `HW-NL-TUENSANG` | `AMB-NL-TUENSANG` |
| Nagaland | Wokha | `NL-WOKHA` | `HOSP-NL-WOKHA` | `PHC-NL-WOKHA` | `HW-NL-WOKHA` | `AMB-NL-WOKHA` |
| Nagaland | Zunheboto | `NL-ZUNHEBOTO` | `HOSP-NL-ZUNHEBOTO` | `PHC-NL-ZUNHEBOTO` | `HW-NL-ZUNHEBOTO` | `AMB-NL-ZUNHEBOTO` |
| Odisha | Angul | `OD-ANGUL` | `HOSP-OD-ANGUL` | `PHC-OD-ANGUL` | `HW-OD-ANGUL` | `AMB-OD-ANGUL` |
| Odisha | Balangir | `OD-BALANGIR` | `HOSP-OD-BALANGIR` | `PHC-OD-BALANGIR` | `HW-OD-BALANGIR` | `AMB-OD-BALANGIR` |
| Odisha | Balasore | `OD-BALASORE` | `HOSP-OD-BALASORE` | `PHC-OD-BALASORE` | `HW-OD-BALASORE` | `AMB-OD-BALASORE` |
| Odisha | Bargarh | `OD-BARGARH` | `HOSP-OD-BARGARH` | `PHC-OD-BARGARH` | `HW-OD-BARGARH` | `AMB-OD-BARGARH` |
| Odisha | Bhadrak | `OD-BHADRAK` | `HOSP-OD-BHADRAK` | `PHC-OD-BHADRAK` | `HW-OD-BHADRAK` | `AMB-OD-BHADRAK` |
| Odisha | Boudh | `OD-BOUDH` | `HOSP-OD-BOUDH` | `PHC-OD-BOUDH` | `HW-OD-BOUDH` | `AMB-OD-BOUDH` |
| Odisha | Cuttack | `OD-CUTTACK` | `HOSP-OD-CUTTACK` | `PHC-OD-CUTTACK` | `HW-OD-CUTTACK` | `AMB-OD-CUTTACK` |
| Odisha | Deogarh | `OD-DEOGARH` | `HOSP-OD-DEOGARH` | `PHC-OD-DEOGARH` | `HW-OD-DEOGARH` | `AMB-OD-DEOGARH` |
| Odisha | Dhenkanal | `OD-DHENKANAL` | `HOSP-OD-DHENKANAL` | `PHC-OD-DHENKANAL` | `HW-OD-DHENKANAL` | `AMB-OD-DHENKANAL` |
| Odisha | Gajapati | `OD-GAJAPATI` | `HOSP-OD-GAJAPATI` | `PHC-OD-GAJAPATI` | `HW-OD-GAJAPATI` | `AMB-OD-GAJAPATI` |
| Odisha | Ganjam | `OD-GANJAM` | `HOSP-OD-GANJAM` | `PHC-OD-GANJAM` | `HW-OD-GANJAM` | `AMB-OD-GANJAM` |
| Odisha | Jagatsinghpur | `OD-JAGATSINGHPUR` | `HOSP-OD-JAGATSINGHPUR` | `PHC-OD-JAGATSINGHPUR` | `HW-OD-JAGATSINGHPUR` | `AMB-OD-JAGATSINGHPUR` |
| Odisha | Jajpur | `OD-JAJPUR` | `HOSP-OD-JAJPUR` | `PHC-OD-JAJPUR` | `HW-OD-JAJPUR` | `AMB-OD-JAJPUR` |
| Odisha | Jharsuguda | `OD-JHARSUGUDA` | `HOSP-OD-JHARSUGUDA` | `PHC-OD-JHARSUGUDA` | `HW-OD-JHARSUGUDA` | `AMB-OD-JHARSUGUDA` |
| Odisha | Kalahandi | `OD-KALAHANDI` | `HOSP-OD-KALAHANDI` | `PHC-OD-KALAHANDI` | `HW-OD-KALAHANDI` | `AMB-OD-KALAHANDI` |
| Odisha | Kandhamal | `OD-KANDHAMAL` | `HOSP-OD-KANDHAMAL` | `PHC-OD-KANDHAMAL` | `HW-OD-KANDHAMAL` | `AMB-OD-KANDHAMAL` |
| Odisha | Kendrapara | `OD-KENDRAPARA` | `HOSP-OD-KENDRAPARA` | `PHC-OD-KENDRAPARA` | `HW-OD-KENDRAPARA` | `AMB-OD-KENDRAPARA` |
| Odisha | Kendujhar | `OD-KENDUJHAR` | `HOSP-OD-KENDUJHAR` | `PHC-OD-KENDUJHAR` | `HW-OD-KENDUJHAR` | `AMB-OD-KENDUJHAR` |
| Odisha | Khordha | `OD-KHORDHA` | `HOSP-OD-KHORDHA` | `PHC-OD-KHORDHA` | `HW-OD-KHORDHA` | `AMB-OD-KHORDHA` |
| Odisha | Koraput | `OD-KORAPUT` | `HOSP-OD-KORAPUT` | `PHC-OD-KORAPUT` | `HW-OD-KORAPUT` | `AMB-OD-KORAPUT` |
| Odisha | Malkangiri | `OD-MALKANGIRI` | `HOSP-OD-MALKANGIRI` | `PHC-OD-MALKANGIRI` | `HW-OD-MALKANGIRI` | `AMB-OD-MALKANGIRI` |
| Odisha | Mayurbhanj | `OD-MAYURBHANJ` | `HOSP-OD-MAYURBHANJ` | `PHC-OD-MAYURBHANJ` | `HW-OD-MAYURBHANJ` | `AMB-OD-MAYURBHANJ` |
| Odisha | Nabarangpur | `OD-NABARANGPUR` | `HOSP-OD-NABARANGPUR` | `PHC-OD-NABARANGPUR` | `HW-OD-NABARANGPUR` | `AMB-OD-NABARANGPUR` |
| Odisha | Nayagarh | `OD-NAYAGARH` | `HOSP-OD-NAYAGARH` | `PHC-OD-NAYAGARH` | `HW-OD-NAYAGARH` | `AMB-OD-NAYAGARH` |
| Odisha | Nuapada | `OD-NUAPADA` | `HOSP-OD-NUAPADA` | `PHC-OD-NUAPADA` | `HW-OD-NUAPADA` | `AMB-OD-NUAPADA` |
| Odisha | Puri | `OD-PURI` | `HOSP-OD-PURI` | `PHC-OD-PURI` | `HW-OD-PURI` | `AMB-OD-PURI` |
| Odisha | Rayagada | `OD-RAYAGADA` | `HOSP-OD-RAYAGADA` | `PHC-OD-RAYAGADA` | `HW-OD-RAYAGADA` | `AMB-OD-RAYAGADA` |
| Odisha | Sambalpur | `OD-SAMBALPUR` | `HOSP-OD-SAMBALPUR` | `PHC-OD-SAMBALPUR` | `HW-OD-SAMBALPUR` | `AMB-OD-SAMBALPUR` |
| Odisha | Subarnapur | `OD-SUBARNAPUR` | `HOSP-OD-SUBARNAPUR` | `PHC-OD-SUBARNAPUR` | `HW-OD-SUBARNAPUR` | `AMB-OD-SUBARNAPUR` |
| Odisha | Sundargarh | `OD-SUNDARGARH` | `HOSP-OD-SUNDARGARH` | `PHC-OD-SUNDARGARH` | `HW-OD-SUNDARGARH` | `AMB-OD-SUNDARGARH` |
| Punjab | Amritsar | `PB-AMRITSAR` | `HOSP-PB-AMRITSAR` | `PHC-PB-AMRITSAR` | `HW-PB-AMRITSAR` | `AMB-PB-AMRITSAR` |
| Punjab | Barnala | `PB-BARNALA` | `HOSP-PB-BARNALA` | `PHC-PB-BARNALA` | `HW-PB-BARNALA` | `AMB-PB-BARNALA` |
| Punjab | Bathinda | `PB-BATHINDA` | `HOSP-PB-BATHINDA` | `PHC-PB-BATHINDA` | `HW-PB-BATHINDA` | `AMB-PB-BATHINDA` |
| Punjab | Faridkot | `PB-FARIDKOT` | `HOSP-PB-FARIDKOT` | `PHC-PB-FARIDKOT` | `HW-PB-FARIDKOT` | `AMB-PB-FARIDKOT` |
| Punjab | Fatehgarh Sahib | `PB-FATEHGARH-SAHIB` | `HOSP-PB-FATEHGARH-SAHIB` | `PHC-PB-FATEHGARH-SAHIB` | `HW-PB-FATEHGARH-SAHIB` | `AMB-PB-FATEHGARH-SAHIB` |
| Punjab | Fazilka | `PB-FAZILKA` | `HOSP-PB-FAZILKA` | `PHC-PB-FAZILKA` | `HW-PB-FAZILKA` | `AMB-PB-FAZILKA` |
| Punjab | Ferozepur | `PB-FEROZEPUR` | `HOSP-PB-FEROZEPUR` | `PHC-PB-FEROZEPUR` | `HW-PB-FEROZEPUR` | `AMB-PB-FEROZEPUR` |
| Punjab | Gurdaspur | `PB-GURDASPUR` | `HOSP-PB-GURDASPUR` | `PHC-PB-GURDASPUR` | `HW-PB-GURDASPUR` | `AMB-PB-GURDASPUR` |
| Punjab | Hoshiarpur | `PB-HOSHIARPUR` | `HOSP-PB-HOSHIARPUR` | `PHC-PB-HOSHIARPUR` | `HW-PB-HOSHIARPUR` | `AMB-PB-HOSHIARPUR` |
| Punjab | Jalandhar | `PB-JALANDHAR` | `HOSP-PB-JALANDHAR` | `PHC-PB-JALANDHAR` | `HW-PB-JALANDHAR` | `AMB-PB-JALANDHAR` |
| Punjab | Kapurthala | `PB-KAPURTHALA` | `HOSP-PB-KAPURTHALA` | `PHC-PB-KAPURTHALA` | `HW-PB-KAPURTHALA` | `AMB-PB-KAPURTHALA` |
| Punjab | Ludhiana | `PB-LUDHIANA` | `HOSP-PB-LUDHIANA` | `PHC-PB-LUDHIANA` | `HW-PB-LUDHIANA` | `AMB-PB-LUDHIANA` |
| Punjab | Malerkotla | `PB-MALERKOTLA` | `HOSP-PB-MALERKOTLA` | `PHC-PB-MALERKOTLA` | `HW-PB-MALERKOTLA` | `AMB-PB-MALERKOTLA` |
| Punjab | Mansa | `PB-MANSA` | `HOSP-PB-MANSA` | `PHC-PB-MANSA` | `HW-PB-MANSA` | `AMB-PB-MANSA` |
| Punjab | Moga | `PB-MOGA` | `HOSP-PB-MOGA` | `PHC-PB-MOGA` | `HW-PB-MOGA` | `AMB-PB-MOGA` |
| Punjab | Pathankot | `PB-PATHANKOT` | `HOSP-PB-PATHANKOT` | `PHC-PB-PATHANKOT` | `HW-PB-PATHANKOT` | `AMB-PB-PATHANKOT` |
| Punjab | Patiala | `PB-PATIALA` | `HOSP-PB-PATIALA` | `PHC-PB-PATIALA` | `HW-PB-PATIALA` | `AMB-PB-PATIALA` |
| Punjab | Rupnagar | `PB-RUPNAGAR` | `HOSP-PB-RUPNAGAR` | `PHC-PB-RUPNAGAR` | `HW-PB-RUPNAGAR` | `AMB-PB-RUPNAGAR` |
| Punjab | Sahibzada Ajit Singh Nagar | `PB-SAHIBZADA-AJIT-SINGH-NAG` | `HOSP-PB-SAHIBZADA-AJIT-SINGH-NAG` | `PHC-PB-SAHIBZADA-AJIT-SINGH-NAG` | `HW-PB-SAHIBZADA-AJIT-SINGH-NAG` | `AMB-PB-SAHIBZADA-AJIT-SINGH-NAG` |
| Punjab | Sangrur | `PB-SANGRUR` | `HOSP-PB-SANGRUR` | `PHC-PB-SANGRUR` | `HW-PB-SANGRUR` | `AMB-PB-SANGRUR` |
| Punjab | Shaheed Bhagat Singh Nagar | `PB-SHAHEED-BHAGAT-SINGH-NAG` | `HOSP-PB-SHAHEED-BHAGAT-SINGH-NAG` | `PHC-PB-SHAHEED-BHAGAT-SINGH-NAG` | `HW-PB-SHAHEED-BHAGAT-SINGH-NAG` | `AMB-PB-SHAHEED-BHAGAT-SINGH-NAG` |
| Punjab | Sri Muktsar Sahib | `PB-SRI-MUKTSAR-SAHIB` | `HOSP-PB-SRI-MUKTSAR-SAHIB` | `PHC-PB-SRI-MUKTSAR-SAHIB` | `HW-PB-SRI-MUKTSAR-SAHIB` | `AMB-PB-SRI-MUKTSAR-SAHIB` |
| Punjab | Tarn Taran | `PB-TARN-TARAN` | `HOSP-PB-TARN-TARAN` | `PHC-PB-TARN-TARAN` | `HW-PB-TARN-TARAN` | `AMB-PB-TARN-TARAN` |
| Rajasthan | Ajmer | `RJ-AJMER` | `HOSP-RJ-AJMER` | `PHC-RJ-AJMER` | `HW-RJ-AJMER` | `AMB-RJ-AJMER` |
| Rajasthan | Alwar | `RJ-ALWAR` | `HOSP-RJ-ALWAR` | `PHC-RJ-ALWAR` | `HW-RJ-ALWAR` | `AMB-RJ-ALWAR` |
| Rajasthan | Anupgarh | `RJ-ANUPGARH` | `HOSP-RJ-ANUPGARH` | `PHC-RJ-ANUPGARH` | `HW-RJ-ANUPGARH` | `AMB-RJ-ANUPGARH` |
| Rajasthan | Balotra | `RJ-BALOTRA` | `HOSP-RJ-BALOTRA` | `PHC-RJ-BALOTRA` | `HW-RJ-BALOTRA` | `AMB-RJ-BALOTRA` |
| Rajasthan | Banswara | `RJ-BANSWARA` | `HOSP-RJ-BANSWARA` | `PHC-RJ-BANSWARA` | `HW-RJ-BANSWARA` | `AMB-RJ-BANSWARA` |
| Rajasthan | Baran | `RJ-BARAN` | `HOSP-RJ-BARAN` | `PHC-RJ-BARAN` | `HW-RJ-BARAN` | `AMB-RJ-BARAN` |
| Rajasthan | Barmer | `RJ-BARMER` | `HOSP-RJ-BARMER` | `PHC-RJ-BARMER` | `HW-RJ-BARMER` | `AMB-RJ-BARMER` |
| Rajasthan | Beawar | `RJ-BEAWAR` | `HOSP-RJ-BEAWAR` | `PHC-RJ-BEAWAR` | `HW-RJ-BEAWAR` | `AMB-RJ-BEAWAR` |
| Rajasthan | Bharatpur | `RJ-BHARATPUR` | `HOSP-RJ-BHARATPUR` | `PHC-RJ-BHARATPUR` | `HW-RJ-BHARATPUR` | `AMB-RJ-BHARATPUR` |
| Rajasthan | Bhilwara | `RJ-BHILWARA` | `HOSP-RJ-BHILWARA` | `PHC-RJ-BHILWARA` | `HW-RJ-BHILWARA` | `AMB-RJ-BHILWARA` |
| Rajasthan | Bikaner | `RJ-BIKANER` | `HOSP-RJ-BIKANER` | `PHC-RJ-BIKANER` | `HW-RJ-BIKANER` | `AMB-RJ-BIKANER` |
| Rajasthan | Bundi | `RJ-BUNDI` | `HOSP-RJ-BUNDI` | `PHC-RJ-BUNDI` | `HW-RJ-BUNDI` | `AMB-RJ-BUNDI` |
| Rajasthan | Chittorgarh | `RJ-CHITTORGARH` | `HOSP-RJ-CHITTORGARH` | `PHC-RJ-CHITTORGARH` | `HW-RJ-CHITTORGARH` | `AMB-RJ-CHITTORGARH` |
| Rajasthan | Churu | `RJ-CHURU` | `HOSP-RJ-CHURU` | `PHC-RJ-CHURU` | `HW-RJ-CHURU` | `AMB-RJ-CHURU` |
| Rajasthan | Dausa | `RJ-DAUSA` | `HOSP-RJ-DAUSA` | `PHC-RJ-DAUSA` | `HW-RJ-DAUSA` | `AMB-RJ-DAUSA` |
| Rajasthan | Deeg | `RJ-DEEG` | `HOSP-RJ-DEEG` | `PHC-RJ-DEEG` | `HW-RJ-DEEG` | `AMB-RJ-DEEG` |
| Rajasthan | Dholpur | `RJ-DHOLPUR` | `HOSP-RJ-DHOLPUR` | `PHC-RJ-DHOLPUR` | `HW-RJ-DHOLPUR` | `AMB-RJ-DHOLPUR` |
| Rajasthan | Didwana-Kuchaman | `RJ-DIDWANA-KUCHAMAN` | `HOSP-RJ-DIDWANA-KUCHAMAN` | `PHC-RJ-DIDWANA-KUCHAMAN` | `HW-RJ-DIDWANA-KUCHAMAN` | `AMB-RJ-DIDWANA-KUCHAMAN` |
| Rajasthan | Dudu | `RJ-DUDU` | `HOSP-RJ-DUDU` | `PHC-RJ-DUDU` | `HW-RJ-DUDU` | `AMB-RJ-DUDU` |
| Rajasthan | Dungarpur | `RJ-DUNGARPUR` | `HOSP-RJ-DUNGARPUR` | `PHC-RJ-DUNGARPUR` | `HW-RJ-DUNGARPUR` | `AMB-RJ-DUNGARPUR` |
| Rajasthan | Gangapur City | `RJ-GANGAPUR-CITY` | `HOSP-RJ-GANGAPUR-CITY` | `PHC-RJ-GANGAPUR-CITY` | `HW-RJ-GANGAPUR-CITY` | `AMB-RJ-GANGAPUR-CITY` |
| Rajasthan | Hanumangarh | `RJ-HANUMANGARH` | `HOSP-RJ-HANUMANGARH` | `PHC-RJ-HANUMANGARH` | `HW-RJ-HANUMANGARH` | `AMB-RJ-HANUMANGARH` |
| Rajasthan | Jaipur | `RJ-JAIPUR` | `HOSP-RJ-JAIPUR` | `PHC-RJ-JAIPUR` | `HW-RJ-JAIPUR` | `AMB-RJ-JAIPUR` |
| Rajasthan | Jaipur Rural | `RJ-JAIPUR-RURAL` | `HOSP-RJ-JAIPUR-RURAL` | `PHC-RJ-JAIPUR-RURAL` | `HW-RJ-JAIPUR-RURAL` | `AMB-RJ-JAIPUR-RURAL` |
| Rajasthan | Jaisalmer | `RJ-JAISALMER` | `HOSP-RJ-JAISALMER` | `PHC-RJ-JAISALMER` | `HW-RJ-JAISALMER` | `AMB-RJ-JAISALMER` |
| Rajasthan | Jalore | `RJ-JALORE` | `HOSP-RJ-JALORE` | `PHC-RJ-JALORE` | `HW-RJ-JALORE` | `AMB-RJ-JALORE` |
| Rajasthan | Jhalawar | `RJ-JHALAWAR` | `HOSP-RJ-JHALAWAR` | `PHC-RJ-JHALAWAR` | `HW-RJ-JHALAWAR` | `AMB-RJ-JHALAWAR` |
| Rajasthan | Jhunjhunu | `RJ-JHUNJHUNU` | `HOSP-RJ-JHUNJHUNU` | `PHC-RJ-JHUNJHUNU` | `HW-RJ-JHUNJHUNU` | `AMB-RJ-JHUNJHUNU` |
| Rajasthan | Jodhpur | `RJ-JODHPUR` | `HOSP-RJ-JODHPUR` | `PHC-RJ-JODHPUR` | `HW-RJ-JODHPUR` | `AMB-RJ-JODHPUR` |
| Rajasthan | Jodhpur Rural | `RJ-JODHPUR-RURAL` | `HOSP-RJ-JODHPUR-RURAL` | `PHC-RJ-JODHPUR-RURAL` | `HW-RJ-JODHPUR-RURAL` | `AMB-RJ-JODHPUR-RURAL` |
| Rajasthan | Karauli | `RJ-KARAULI` | `HOSP-RJ-KARAULI` | `PHC-RJ-KARAULI` | `HW-RJ-KARAULI` | `AMB-RJ-KARAULI` |
| Rajasthan | Kekri | `RJ-KEKRI` | `HOSP-RJ-KEKRI` | `PHC-RJ-KEKRI` | `HW-RJ-KEKRI` | `AMB-RJ-KEKRI` |
| Rajasthan | Khairthal-Tijara | `RJ-KHAIRTHAL-TIJARA` | `HOSP-RJ-KHAIRTHAL-TIJARA` | `PHC-RJ-KHAIRTHAL-TIJARA` | `HW-RJ-KHAIRTHAL-TIJARA` | `AMB-RJ-KHAIRTHAL-TIJARA` |
| Rajasthan | Kota | `RJ-KOTA` | `HOSP-RJ-KOTA` | `PHC-RJ-KOTA` | `HW-RJ-KOTA` | `AMB-RJ-KOTA` |
| Rajasthan | Kotputli-Behror | `RJ-KOTPUTLI-BEHROR` | `HOSP-RJ-KOTPUTLI-BEHROR` | `PHC-RJ-KOTPUTLI-BEHROR` | `HW-RJ-KOTPUTLI-BEHROR` | `AMB-RJ-KOTPUTLI-BEHROR` |
| Rajasthan | Nagaur | `RJ-NAGAUR` | `HOSP-RJ-NAGAUR` | `PHC-RJ-NAGAUR` | `HW-RJ-NAGAUR` | `AMB-RJ-NAGAUR` |
| Rajasthan | Neem Ka Thana | `RJ-NEEM-KA-THANA` | `HOSP-RJ-NEEM-KA-THANA` | `PHC-RJ-NEEM-KA-THANA` | `HW-RJ-NEEM-KA-THANA` | `AMB-RJ-NEEM-KA-THANA` |
| Rajasthan | Pali | `RJ-PALI` | `HOSP-RJ-PALI` | `PHC-RJ-PALI` | `HW-RJ-PALI` | `AMB-RJ-PALI` |
| Rajasthan | Phalodi | `RJ-PHALODI` | `HOSP-RJ-PHALODI` | `PHC-RJ-PHALODI` | `HW-RJ-PHALODI` | `AMB-RJ-PHALODI` |
| Rajasthan | Pratapgarh | `RJ-PRATAPGARH` | `HOSP-RJ-PRATAPGARH` | `PHC-RJ-PRATAPGARH` | `HW-RJ-PRATAPGARH` | `AMB-RJ-PRATAPGARH` |
| Rajasthan | Rajsamand | `RJ-RAJSAMAND` | `HOSP-RJ-RAJSAMAND` | `PHC-RJ-RAJSAMAND` | `HW-RJ-RAJSAMAND` | `AMB-RJ-RAJSAMAND` |
| Rajasthan | Salumbar | `RJ-SALUMBAR` | `HOSP-RJ-SALUMBAR` | `PHC-RJ-SALUMBAR` | `HW-RJ-SALUMBAR` | `AMB-RJ-SALUMBAR` |
| Rajasthan | Sanchore | `RJ-SANCHORE` | `HOSP-RJ-SANCHORE` | `PHC-RJ-SANCHORE` | `HW-RJ-SANCHORE` | `AMB-RJ-SANCHORE` |
| Rajasthan | Sawai Madhopur | `RJ-SAWAI-MADHOPUR` | `HOSP-RJ-SAWAI-MADHOPUR` | `PHC-RJ-SAWAI-MADHOPUR` | `HW-RJ-SAWAI-MADHOPUR` | `AMB-RJ-SAWAI-MADHOPUR` |
| Rajasthan | Shahpura | `RJ-SHAHPURA` | `HOSP-RJ-SHAHPURA` | `PHC-RJ-SHAHPURA` | `HW-RJ-SHAHPURA` | `AMB-RJ-SHAHPURA` |
| Rajasthan | Sikar | `RJ-SIKAR` | `HOSP-RJ-SIKAR` | `PHC-RJ-SIKAR` | `HW-RJ-SIKAR` | `AMB-RJ-SIKAR` |
| Rajasthan | Sirohi | `RJ-SIROHI` | `HOSP-RJ-SIROHI` | `PHC-RJ-SIROHI` | `HW-RJ-SIROHI` | `AMB-RJ-SIROHI` |
| Rajasthan | Sri Ganganagar | `RJ-SRI-GANGANAGAR` | `HOSP-RJ-SRI-GANGANAGAR` | `PHC-RJ-SRI-GANGANAGAR` | `HW-RJ-SRI-GANGANAGAR` | `AMB-RJ-SRI-GANGANAGAR` |
| Rajasthan | Tonk | `RJ-TONK` | `HOSP-RJ-TONK` | `PHC-RJ-TONK` | `HW-RJ-TONK` | `AMB-RJ-TONK` |
| Rajasthan | Udaipur | `RJ-UDAIPUR` | `HOSP-RJ-UDAIPUR` | `PHC-RJ-UDAIPUR` | `HW-RJ-UDAIPUR` | `AMB-RJ-UDAIPUR` |
| Sikkim | Gangtok | `SK-GANGTOK` | `HOSP-SK-GANGTOK` | `PHC-SK-GANGTOK` | `HW-SK-GANGTOK` | `AMB-SK-GANGTOK` |
| Sikkim | Gyalshing | `SK-GYALSHING` | `HOSP-SK-GYALSHING` | `PHC-SK-GYALSHING` | `HW-SK-GYALSHING` | `AMB-SK-GYALSHING` |
| Sikkim | Mangan | `SK-MANGAN` | `HOSP-SK-MANGAN` | `PHC-SK-MANGAN` | `HW-SK-MANGAN` | `AMB-SK-MANGAN` |
| Sikkim | Namchi | `SK-NAMCHI` | `HOSP-SK-NAMCHI` | `PHC-SK-NAMCHI` | `HW-SK-NAMCHI` | `AMB-SK-NAMCHI` |
| Sikkim | Pakyong | `SK-PAKYONG` | `HOSP-SK-PAKYONG` | `PHC-SK-PAKYONG` | `HW-SK-PAKYONG` | `AMB-SK-PAKYONG` |
| Sikkim | Soreng | `SK-SORENG` | `HOSP-SK-SORENG` | `PHC-SK-SORENG` | `HW-SK-SORENG` | `AMB-SK-SORENG` |
| Tamil Nadu | Ariyalur | `TN-ARIYALUR` | `HOSP-TN-ARIYALUR` | `PHC-TN-ARIYALUR` | `HW-TN-ARIYALUR` | `AMB-TN-ARIYALUR` |
| Tamil Nadu | Chengalpattu | `TN-CHENGALPATTU` | `HOSP-TN-CHENGALPATTU` | `PHC-TN-CHENGALPATTU` | `HW-TN-CHENGALPATTU` | `AMB-TN-CHENGALPATTU` |
| Tamil Nadu | Chennai | `TN-CHENNAI` | `HOSP-TN-CHENNAI` | `PHC-TN-CHENNAI` | `HW-TN-CHENNAI` | `AMB-TN-CHENNAI` |
| Tamil Nadu | Coimbatore | `TN-COIMBATORE` | `HOSP-TN-COIMBATORE` | `PHC-TN-COIMBATORE` | `HW-TN-COIMBATORE` | `AMB-TN-COIMBATORE` |
| Tamil Nadu | Cuddalore | `TN-CUDDALORE` | `HOSP-TN-CUDDALORE` | `PHC-TN-CUDDALORE` | `HW-TN-CUDDALORE` | `AMB-TN-CUDDALORE` |
| Tamil Nadu | Dharmapuri | `TN-DHARMAPURI` | `HOSP-TN-DHARMAPURI` | `PHC-TN-DHARMAPURI` | `HW-TN-DHARMAPURI` | `AMB-TN-DHARMAPURI` |
| Tamil Nadu | Dindigul | `TN-DINDIGUL` | `HOSP-TN-DINDIGUL` | `PHC-TN-DINDIGUL` | `HW-TN-DINDIGUL` | `AMB-TN-DINDIGUL` |
| Tamil Nadu | Erode | `TN-ERODE` | `HOSP-TN-ERODE` | `PHC-TN-ERODE` | `HW-TN-ERODE` | `AMB-TN-ERODE` |
| Tamil Nadu | Kallakurichi | `TN-KALLAKURICHI` | `HOSP-TN-KALLAKURICHI` | `PHC-TN-KALLAKURICHI` | `HW-TN-KALLAKURICHI` | `AMB-TN-KALLAKURICHI` |
| Tamil Nadu | Kanchipuram | `TN-KANCHIPURAM` | `HOSP-TN-KANCHIPURAM` | `PHC-TN-KANCHIPURAM` | `HW-TN-KANCHIPURAM` | `AMB-TN-KANCHIPURAM` |
| Tamil Nadu | Kanyakumari | `TN-KANYAKUMARI` | `HOSP-TN-KANYAKUMARI` | `PHC-TN-KANYAKUMARI` | `HW-TN-KANYAKUMARI` | `AMB-TN-KANYAKUMARI` |
| Tamil Nadu | Karur | `TN-KARUR` | `HOSP-TN-KARUR` | `PHC-TN-KARUR` | `HW-TN-KARUR` | `AMB-TN-KARUR` |
| Tamil Nadu | Krishnagiri | `TN-KRISHNAGIRI` | `HOSP-TN-KRISHNAGIRI` | `PHC-TN-KRISHNAGIRI` | `HW-TN-KRISHNAGIRI` | `AMB-TN-KRISHNAGIRI` |
| Tamil Nadu | Madurai | `TN-MADURAI` | `HOSP-TN-MADURAI` | `PHC-TN-MADURAI` | `HW-TN-MADURAI` | `AMB-TN-MADURAI` |
| Tamil Nadu | Mayiladuthurai | `TN-MAYILADUTHURAI` | `HOSP-TN-MAYILADUTHURAI` | `PHC-TN-MAYILADUTHURAI` | `HW-TN-MAYILADUTHURAI` | `AMB-TN-MAYILADUTHURAI` |
| Tamil Nadu | Nagapattinam | `TN-NAGAPATTINAM` | `HOSP-TN-NAGAPATTINAM` | `PHC-TN-NAGAPATTINAM` | `HW-TN-NAGAPATTINAM` | `AMB-TN-NAGAPATTINAM` |
| Tamil Nadu | Namakkal | `TN-NAMAKKAL` | `HOSP-TN-NAMAKKAL` | `PHC-TN-NAMAKKAL` | `HW-TN-NAMAKKAL` | `AMB-TN-NAMAKKAL` |
| Tamil Nadu | Nilgiris | `TN-NILGIRIS` | `HOSP-TN-NILGIRIS` | `PHC-TN-NILGIRIS` | `HW-TN-NILGIRIS` | `AMB-TN-NILGIRIS` |
| Tamil Nadu | Perambalur | `TN-PERAMBALUR` | `HOSP-TN-PERAMBALUR` | `PHC-TN-PERAMBALUR` | `HW-TN-PERAMBALUR` | `AMB-TN-PERAMBALUR` |
| Tamil Nadu | Pudukkottai | `TN-PUDUKKOTTAI` | `HOSP-TN-PUDUKKOTTAI` | `PHC-TN-PUDUKKOTTAI` | `HW-TN-PUDUKKOTTAI` | `AMB-TN-PUDUKKOTTAI` |
| Tamil Nadu | Ramanathapuram | `TN-RAMANATHAPURAM` | `HOSP-TN-RAMANATHAPURAM` | `PHC-TN-RAMANATHAPURAM` | `HW-TN-RAMANATHAPURAM` | `AMB-TN-RAMANATHAPURAM` |
| Tamil Nadu | Ranipet | `TN-RANIPET` | `HOSP-TN-RANIPET` | `PHC-TN-RANIPET` | `HW-TN-RANIPET` | `AMB-TN-RANIPET` |
| Tamil Nadu | Salem | `TN-SALEM` | `HOSP-TN-SALEM` | `PHC-TN-SALEM` | `HW-TN-SALEM` | `AMB-TN-SALEM` |
| Tamil Nadu | Sivaganga | `TN-SIVAGANGA` | `HOSP-TN-SIVAGANGA` | `PHC-TN-SIVAGANGA` | `HW-TN-SIVAGANGA` | `AMB-TN-SIVAGANGA` |
| Tamil Nadu | Tenkasi | `TN-TENKASI` | `HOSP-TN-TENKASI` | `PHC-TN-TENKASI` | `HW-TN-TENKASI` | `AMB-TN-TENKASI` |
| Tamil Nadu | Thanjavur | `TN-THANJAVUR` | `HOSP-TN-THANJAVUR` | `PHC-TN-THANJAVUR` | `HW-TN-THANJAVUR` | `AMB-TN-THANJAVUR` |
| Tamil Nadu | Theni | `TN-THENI` | `HOSP-TN-THENI` | `PHC-TN-THENI` | `HW-TN-THENI` | `AMB-TN-THENI` |
| Tamil Nadu | Thoothukudi | `TN-THOOTHUKUDI` | `HOSP-TN-THOOTHUKUDI` | `PHC-TN-THOOTHUKUDI` | `HW-TN-THOOTHUKUDI` | `AMB-TN-THOOTHUKUDI` |
| Tamil Nadu | Tiruchirappalli | `TN-TIRUCHIRAPPALLI` | `HOSP-TN-TIRUCHIRAPPALLI` | `PHC-TN-TIRUCHIRAPPALLI` | `HW-TN-TIRUCHIRAPPALLI` | `AMB-TN-TIRUCHIRAPPALLI` |
| Tamil Nadu | Tirunelveli | `TN-TIRUNELVELI` | `HOSP-TN-TIRUNELVELI` | `PHC-TN-TIRUNELVELI` | `HW-TN-TIRUNELVELI` | `AMB-TN-TIRUNELVELI` |
| Tamil Nadu | Tirupattur | `TN-TIRUPATTUR` | `HOSP-TN-TIRUPATTUR` | `PHC-TN-TIRUPATTUR` | `HW-TN-TIRUPATTUR` | `AMB-TN-TIRUPATTUR` |
| Tamil Nadu | Tiruppur | `TN-TIRUPPUR` | `HOSP-TN-TIRUPPUR` | `PHC-TN-TIRUPPUR` | `HW-TN-TIRUPPUR` | `AMB-TN-TIRUPPUR` |
| Tamil Nadu | Tiruvallur | `TN-TIRUVALLUR` | `HOSP-TN-TIRUVALLUR` | `PHC-TN-TIRUVALLUR` | `HW-TN-TIRUVALLUR` | `AMB-TN-TIRUVALLUR` |
| Tamil Nadu | Tiruvannamalai | `TN-TIRUVANNAMALAI` | `HOSP-TN-TIRUVANNAMALAI` | `PHC-TN-TIRUVANNAMALAI` | `HW-TN-TIRUVANNAMALAI` | `AMB-TN-TIRUVANNAMALAI` |
| Tamil Nadu | Tiruvarur | `TN-TIRUVARUR` | `HOSP-TN-TIRUVARUR` | `PHC-TN-TIRUVARUR` | `HW-TN-TIRUVARUR` | `AMB-TN-TIRUVARUR` |
| Tamil Nadu | Vellore | `TN-VELLORE` | `HOSP-TN-VELLORE` | `PHC-TN-VELLORE` | `HW-TN-VELLORE` | `AMB-TN-VELLORE` |
| Tamil Nadu | Viluppuram | `TN-VILUPPURAM` | `HOSP-TN-VILUPPURAM` | `PHC-TN-VILUPPURAM` | `HW-TN-VILUPPURAM` | `AMB-TN-VILUPPURAM` |
| Tamil Nadu | Virudhunagar | `TN-VIRUDHUNAGAR` | `HOSP-TN-VIRUDHUNAGAR` | `PHC-TN-VIRUDHUNAGAR` | `HW-TN-VIRUDHUNAGAR` | `AMB-TN-VIRUDHUNAGAR` |
| Telangana | Adilabad | `TS-ADILABAD` | `HOSP-TS-ADILABAD` | `PHC-TS-ADILABAD` | `HW-TS-ADILABAD` | `AMB-TS-ADILABAD` |
| Telangana | Bhadradri Kothagudem | `TS-BHADRADRI-KOTHAGUDEM` | `HOSP-TS-BHADRADRI-KOTHAGUDEM` | `PHC-TS-BHADRADRI-KOTHAGUDEM` | `HW-TS-BHADRADRI-KOTHAGUDEM` | `AMB-TS-BHADRADRI-KOTHAGUDEM` |
| Telangana | Hanumakonda | `TS-HANUMAKONDA` | `HOSP-TS-HANUMAKONDA` | `PHC-TS-HANUMAKONDA` | `HW-TS-HANUMAKONDA` | `AMB-TS-HANUMAKONDA` |
| Telangana | Hyderabad | `TS-HYDERABAD` | `HOSP-TS-HYDERABAD` | `PHC-TS-HYDERABAD` | `HW-TS-HYDERABAD` | `AMB-TS-HYDERABAD` |
| Telangana | Jagtial | `TS-JAGTIAL` | `HOSP-TS-JAGTIAL` | `PHC-TS-JAGTIAL` | `HW-TS-JAGTIAL` | `AMB-TS-JAGTIAL` |
| Telangana | Jangaon | `TS-JANGAON` | `HOSP-TS-JANGAON` | `PHC-TS-JANGAON` | `HW-TS-JANGAON` | `AMB-TS-JANGAON` |
| Telangana | Jayashankar Bhupalpally | `TS-JAYASHANKAR-BHUPALPALLY` | `HOSP-TS-JAYASHANKAR-BHUPALPALLY` | `PHC-TS-JAYASHANKAR-BHUPALPALLY` | `HW-TS-JAYASHANKAR-BHUPALPALLY` | `AMB-TS-JAYASHANKAR-BHUPALPALLY` |
| Telangana | Jogulamba Gadwal | `TS-JOGULAMBA-GADWAL` | `HOSP-TS-JOGULAMBA-GADWAL` | `PHC-TS-JOGULAMBA-GADWAL` | `HW-TS-JOGULAMBA-GADWAL` | `AMB-TS-JOGULAMBA-GADWAL` |
| Telangana | Kamareddy | `TS-KAMAREDDY` | `HOSP-TS-KAMAREDDY` | `PHC-TS-KAMAREDDY` | `HW-TS-KAMAREDDY` | `AMB-TS-KAMAREDDY` |
| Telangana | Karimnagar | `TS-KARIMNAGAR` | `HOSP-TS-KARIMNAGAR` | `PHC-TS-KARIMNAGAR` | `HW-TS-KARIMNAGAR` | `AMB-TS-KARIMNAGAR` |
| Telangana | Khammam | `TS-KHAMMAM` | `HOSP-TS-KHAMMAM` | `PHC-TS-KHAMMAM` | `HW-TS-KHAMMAM` | `AMB-TS-KHAMMAM` |
| Telangana | Kumuram Bheem Asifabad | `TS-KUMURAM-BHEEM-ASIFABAD` | `HOSP-TS-KUMURAM-BHEEM-ASIFABAD` | `PHC-TS-KUMURAM-BHEEM-ASIFABAD` | `HW-TS-KUMURAM-BHEEM-ASIFABAD` | `AMB-TS-KUMURAM-BHEEM-ASIFABAD` |
| Telangana | Mahabubabad | `TS-MAHABUBABAD` | `HOSP-TS-MAHABUBABAD` | `PHC-TS-MAHABUBABAD` | `HW-TS-MAHABUBABAD` | `AMB-TS-MAHABUBABAD` |
| Telangana | Mahabubnagar | `TS-MAHABUBNAGAR` | `HOSP-TS-MAHABUBNAGAR` | `PHC-TS-MAHABUBNAGAR` | `HW-TS-MAHABUBNAGAR` | `AMB-TS-MAHABUBNAGAR` |
| Telangana | Mancherial | `TS-MANCHERIAL` | `HOSP-TS-MANCHERIAL` | `PHC-TS-MANCHERIAL` | `HW-TS-MANCHERIAL` | `AMB-TS-MANCHERIAL` |
| Telangana | Medak | `TS-MEDAK` | `HOSP-TS-MEDAK` | `PHC-TS-MEDAK` | `HW-TS-MEDAK` | `AMB-TS-MEDAK` |
| Telangana | Medchal-Malkajgiri | `TS-MEDCHAL-MALKAJGIRI` | `HOSP-TS-MEDCHAL-MALKAJGIRI` | `PHC-TS-MEDCHAL-MALKAJGIRI` | `HW-TS-MEDCHAL-MALKAJGIRI` | `AMB-TS-MEDCHAL-MALKAJGIRI` |
| Telangana | Mulugu | `TS-MULUGU` | `HOSP-TS-MULUGU` | `PHC-TS-MULUGU` | `HW-TS-MULUGU` | `AMB-TS-MULUGU` |
| Telangana | Nagarkurnool | `TS-NAGARKURNOOL` | `HOSP-TS-NAGARKURNOOL` | `PHC-TS-NAGARKURNOOL` | `HW-TS-NAGARKURNOOL` | `AMB-TS-NAGARKURNOOL` |
| Telangana | Nalgonda | `TS-NALGONDA` | `HOSP-TS-NALGONDA` | `PHC-TS-NALGONDA` | `HW-TS-NALGONDA` | `AMB-TS-NALGONDA` |
| Telangana | Narayanpet | `TS-NARAYANPET` | `HOSP-TS-NARAYANPET` | `PHC-TS-NARAYANPET` | `HW-TS-NARAYANPET` | `AMB-TS-NARAYANPET` |
| Telangana | Nirmal | `TS-NIRMAL` | `HOSP-TS-NIRMAL` | `PHC-TS-NIRMAL` | `HW-TS-NIRMAL` | `AMB-TS-NIRMAL` |
| Telangana | Nizamabad | `TS-NIZAMABAD` | `HOSP-TS-NIZAMABAD` | `PHC-TS-NIZAMABAD` | `HW-TS-NIZAMABAD` | `AMB-TS-NIZAMABAD` |
| Telangana | Peddapalli | `TS-PEDDAPALLI` | `HOSP-TS-PEDDAPALLI` | `PHC-TS-PEDDAPALLI` | `HW-TS-PEDDAPALLI` | `AMB-TS-PEDDAPALLI` |
| Telangana | Rajanna Sircilla | `TS-RAJANNA-SIRCILLA` | `HOSP-TS-RAJANNA-SIRCILLA` | `PHC-TS-RAJANNA-SIRCILLA` | `HW-TS-RAJANNA-SIRCILLA` | `AMB-TS-RAJANNA-SIRCILLA` |
| Telangana | Ranga Reddy | `TS-RANGA-REDDY` | `HOSP-TS-RANGA-REDDY` | `PHC-TS-RANGA-REDDY` | `HW-TS-RANGA-REDDY` | `AMB-TS-RANGA-REDDY` |
| Telangana | Sangareddy | `TS-SANGAREDDY` | `HOSP-TS-SANGAREDDY` | `PHC-TS-SANGAREDDY` | `HW-TS-SANGAREDDY` | `AMB-TS-SANGAREDDY` |
| Telangana | Siddipet | `TS-SIDDIPET` | `HOSP-TS-SIDDIPET` | `PHC-TS-SIDDIPET` | `HW-TS-SIDDIPET` | `AMB-TS-SIDDIPET` |
| Telangana | Suryapet | `TS-SURYAPET` | `HOSP-TS-SURYAPET` | `PHC-TS-SURYAPET` | `HW-TS-SURYAPET` | `AMB-TS-SURYAPET` |
| Telangana | Vikarabad | `TS-VIKARABAD` | `HOSP-TS-VIKARABAD` | `PHC-TS-VIKARABAD` | `HW-TS-VIKARABAD` | `AMB-TS-VIKARABAD` |
| Telangana | Wanaparthy | `TS-WANAPARTHY` | `HOSP-TS-WANAPARTHY` | `PHC-TS-WANAPARTHY` | `HW-TS-WANAPARTHY` | `AMB-TS-WANAPARTHY` |
| Telangana | Warangal | `TS-WARANGAL` | `HOSP-TS-WARANGAL` | `PHC-TS-WARANGAL` | `HW-TS-WARANGAL` | `AMB-TS-WARANGAL` |
| Telangana | Yadadri Bhuvanagiri | `TS-YADADRI-BHUVANAGIRI` | `HOSP-TS-YADADRI-BHUVANAGIRI` | `PHC-TS-YADADRI-BHUVANAGIRI` | `HW-TS-YADADRI-BHUVANAGIRI` | `AMB-TS-YADADRI-BHUVANAGIRI` |
| Tripura | Dhalai | `TR-DHALAI` | `HOSP-TR-DHALAI` | `PHC-TR-DHALAI` | `HW-TR-DHALAI` | `AMB-TR-DHALAI` |
| Tripura | Gomati | `TR-GOMATI` | `HOSP-TR-GOMATI` | `PHC-TR-GOMATI` | `HW-TR-GOMATI` | `AMB-TR-GOMATI` |
| Tripura | Khowai | `TR-KHOWAI` | `HOSP-TR-KHOWAI` | `PHC-TR-KHOWAI` | `HW-TR-KHOWAI` | `AMB-TR-KHOWAI` |
| Tripura | North Tripura | `TR-NORTH-TRIPURA` | `HOSP-TR-NORTH-TRIPURA` | `PHC-TR-NORTH-TRIPURA` | `HW-TR-NORTH-TRIPURA` | `AMB-TR-NORTH-TRIPURA` |
| Tripura | Sepahijala | `TR-SEPAHIJALA` | `HOSP-TR-SEPAHIJALA` | `PHC-TR-SEPAHIJALA` | `HW-TR-SEPAHIJALA` | `AMB-TR-SEPAHIJALA` |
| Tripura | South Tripura | `TR-SOUTH-TRIPURA` | `HOSP-TR-SOUTH-TRIPURA` | `PHC-TR-SOUTH-TRIPURA` | `HW-TR-SOUTH-TRIPURA` | `AMB-TR-SOUTH-TRIPURA` |
| Tripura | Unakoti | `TR-UNAKOTI` | `HOSP-TR-UNAKOTI` | `PHC-TR-UNAKOTI` | `HW-TR-UNAKOTI` | `AMB-TR-UNAKOTI` |
| Tripura | West Tripura | `TR-WEST-TRIPURA` | `HOSP-TR-WEST-TRIPURA` | `PHC-TR-WEST-TRIPURA` | `HW-TR-WEST-TRIPURA` | `AMB-TR-WEST-TRIPURA` |
| Uttar Pradesh | Agra | `UP-AGRA` | `HOSP-UP-AGRA` | `PHC-UP-AGRA` | `HW-UP-AGRA` | `AMB-UP-AGRA` |
| Uttar Pradesh | Aligarh | `UP-ALIGARH` | `HOSP-UP-ALIGARH` | `PHC-UP-ALIGARH` | `HW-UP-ALIGARH` | `AMB-UP-ALIGARH` |
| Uttar Pradesh | Ambedkar Nagar | `UP-AMBEDKAR-NAGAR` | `HOSP-UP-AMBEDKAR-NAGAR` | `PHC-UP-AMBEDKAR-NAGAR` | `HW-UP-AMBEDKAR-NAGAR` | `AMB-UP-AMBEDKAR-NAGAR` |
| Uttar Pradesh | Amethi | `UP-AMETHI` | `HOSP-UP-AMETHI` | `PHC-UP-AMETHI` | `HW-UP-AMETHI` | `AMB-UP-AMETHI` |
| Uttar Pradesh | Amroha | `UP-AMROHA` | `HOSP-UP-AMROHA` | `PHC-UP-AMROHA` | `HW-UP-AMROHA` | `AMB-UP-AMROHA` |
| Uttar Pradesh | Auraiya | `UP-AURAIYA` | `HOSP-UP-AURAIYA` | `PHC-UP-AURAIYA` | `HW-UP-AURAIYA` | `AMB-UP-AURAIYA` |
| Uttar Pradesh | Ayodhya | `UP-AYODHYA` | `HOSP-UP-AYODHYA` | `PHC-UP-AYODHYA` | `HW-UP-AYODHYA` | `AMB-UP-AYODHYA` |
| Uttar Pradesh | Azamgarh | `UP-AZAMGARH` | `HOSP-UP-AZAMGARH` | `PHC-UP-AZAMGARH` | `HW-UP-AZAMGARH` | `AMB-UP-AZAMGARH` |
| Uttar Pradesh | Baghpat | `UP-BAGHPAT` | `HOSP-UP-BAGHPAT` | `PHC-UP-BAGHPAT` | `HW-UP-BAGHPAT` | `AMB-UP-BAGHPAT` |
| Uttar Pradesh | Bahraich | `UP-BAHRAICH` | `HOSP-UP-BAHRAICH` | `PHC-UP-BAHRAICH` | `HW-UP-BAHRAICH` | `AMB-UP-BAHRAICH` |
| Uttar Pradesh | Ballia | `UP-BALLIA` | `HOSP-UP-BALLIA` | `PHC-UP-BALLIA` | `HW-UP-BALLIA` | `AMB-UP-BALLIA` |
| Uttar Pradesh | Balrampur | `UP-BALRAMPUR` | `HOSP-UP-BALRAMPUR` | `PHC-UP-BALRAMPUR` | `HW-UP-BALRAMPUR` | `AMB-UP-BALRAMPUR` |
| Uttar Pradesh | Banda | `UP-BANDA` | `HOSP-UP-BANDA` | `PHC-UP-BANDA` | `HW-UP-BANDA` | `AMB-UP-BANDA` |
| Uttar Pradesh | Barabanki | `UP-BARABANKI` | `HOSP-UP-BARABANKI` | `PHC-UP-BARABANKI` | `HW-UP-BARABANKI` | `AMB-UP-BARABANKI` |
| Uttar Pradesh | Bareilly | `UP-BAREILLY` | `HOSP-UP-BAREILLY` | `PHC-UP-BAREILLY` | `HW-UP-BAREILLY` | `AMB-UP-BAREILLY` |
| Uttar Pradesh | Basti | `UP-BASTI` | `HOSP-UP-BASTI` | `PHC-UP-BASTI` | `HW-UP-BASTI` | `AMB-UP-BASTI` |
| Uttar Pradesh | Bhadohi | `UP-BHADOHI` | `HOSP-UP-BHADOHI` | `PHC-UP-BHADOHI` | `HW-UP-BHADOHI` | `AMB-UP-BHADOHI` |
| Uttar Pradesh | Bijnor | `UP-BIJNOR` | `HOSP-UP-BIJNOR` | `PHC-UP-BIJNOR` | `HW-UP-BIJNOR` | `AMB-UP-BIJNOR` |
| Uttar Pradesh | Budaun | `UP-BUDAUN` | `HOSP-UP-BUDAUN` | `PHC-UP-BUDAUN` | `HW-UP-BUDAUN` | `AMB-UP-BUDAUN` |
| Uttar Pradesh | Bulandshahr | `UP-BULANDSHAHR` | `HOSP-UP-BULANDSHAHR` | `PHC-UP-BULANDSHAHR` | `HW-UP-BULANDSHAHR` | `AMB-UP-BULANDSHAHR` |
| Uttar Pradesh | Chandauli | `UP-CHANDAULI` | `HOSP-UP-CHANDAULI` | `PHC-UP-CHANDAULI` | `HW-UP-CHANDAULI` | `AMB-UP-CHANDAULI` |
| Uttar Pradesh | Chitrakoot | `UP-CHITRAKOOT` | `HOSP-UP-CHITRAKOOT` | `PHC-UP-CHITRAKOOT` | `HW-UP-CHITRAKOOT` | `AMB-UP-CHITRAKOOT` |
| Uttar Pradesh | Deoria | `UP-DEORIA` | `HOSP-UP-DEORIA` | `PHC-UP-DEORIA` | `HW-UP-DEORIA` | `AMB-UP-DEORIA` |
| Uttar Pradesh | Etah | `UP-ETAH` | `HOSP-UP-ETAH` | `PHC-UP-ETAH` | `HW-UP-ETAH` | `AMB-UP-ETAH` |
| Uttar Pradesh | Etawah | `UP-ETAWAH` | `HOSP-UP-ETAWAH` | `PHC-UP-ETAWAH` | `HW-UP-ETAWAH` | `AMB-UP-ETAWAH` |
| Uttar Pradesh | Farrukhabad | `UP-FARRUKHABAD` | `HOSP-UP-FARRUKHABAD` | `PHC-UP-FARRUKHABAD` | `HW-UP-FARRUKHABAD` | `AMB-UP-FARRUKHABAD` |
| Uttar Pradesh | Fatehpur | `UP-FATEHPUR` | `HOSP-UP-FATEHPUR` | `PHC-UP-FATEHPUR` | `HW-UP-FATEHPUR` | `AMB-UP-FATEHPUR` |
| Uttar Pradesh | Firozabad | `UP-FIROZABAD` | `HOSP-UP-FIROZABAD` | `PHC-UP-FIROZABAD` | `HW-UP-FIROZABAD` | `AMB-UP-FIROZABAD` |
| Uttar Pradesh | Gautam Buddha Nagar | `UP-GAUTAM-BUDDHA-NAGAR` | `HOSP-UP-GAUTAM-BUDDHA-NAGAR` | `PHC-UP-GAUTAM-BUDDHA-NAGAR` | `HW-UP-GAUTAM-BUDDHA-NAGAR` | `AMB-UP-GAUTAM-BUDDHA-NAGAR` |
| Uttar Pradesh | Ghaziabad | `UP-GHAZIABAD` | `HOSP-UP-GHAZIABAD` | `PHC-UP-GHAZIABAD` | `HW-UP-GHAZIABAD` | `AMB-UP-GHAZIABAD` |
| Uttar Pradesh | Ghazipur | `UP-GHAZIPUR` | `HOSP-UP-GHAZIPUR` | `PHC-UP-GHAZIPUR` | `HW-UP-GHAZIPUR` | `AMB-UP-GHAZIPUR` |
| Uttar Pradesh | Gonda | `UP-GONDA` | `HOSP-UP-GONDA` | `PHC-UP-GONDA` | `HW-UP-GONDA` | `AMB-UP-GONDA` |
| Uttar Pradesh | Gorakhpur | `UP-GORAKHPUR` | `HOSP-UP-GORAKHPUR` | `PHC-UP-GORAKHPUR` | `HW-UP-GORAKHPUR` | `AMB-UP-GORAKHPUR` |
| Uttar Pradesh | Hamirpur | `UP-HAMIRPUR` | `HOSP-UP-HAMIRPUR` | `PHC-UP-HAMIRPUR` | `HW-UP-HAMIRPUR` | `AMB-UP-HAMIRPUR` |
| Uttar Pradesh | Hapur | `UP-HAPUR` | `HOSP-UP-HAPUR` | `PHC-UP-HAPUR` | `HW-UP-HAPUR` | `AMB-UP-HAPUR` |
| Uttar Pradesh | Hardoi | `UP-HARDOI` | `HOSP-UP-HARDOI` | `PHC-UP-HARDOI` | `HW-UP-HARDOI` | `AMB-UP-HARDOI` |
| Uttar Pradesh | Hathras | `UP-HATHRAS` | `HOSP-UP-HATHRAS` | `PHC-UP-HATHRAS` | `HW-UP-HATHRAS` | `AMB-UP-HATHRAS` |
| Uttar Pradesh | Jalaun | `UP-JALAUN` | `HOSP-UP-JALAUN` | `PHC-UP-JALAUN` | `HW-UP-JALAUN` | `AMB-UP-JALAUN` |
| Uttar Pradesh | Jaunpur | `UP-JAUNPUR` | `HOSP-UP-JAUNPUR` | `PHC-UP-JAUNPUR` | `HW-UP-JAUNPUR` | `AMB-UP-JAUNPUR` |
| Uttar Pradesh | Jhansi | `UP-JHANSI` | `HOSP-UP-JHANSI` | `PHC-UP-JHANSI` | `HW-UP-JHANSI` | `AMB-UP-JHANSI` |
| Uttar Pradesh | Kannauj | `UP-KANNAUJ` | `HOSP-UP-KANNAUJ` | `PHC-UP-KANNAUJ` | `HW-UP-KANNAUJ` | `AMB-UP-KANNAUJ` |
| Uttar Pradesh | Kanpur Dehat | `UP-KANPUR-DEHAT` | `HOSP-UP-KANPUR-DEHAT` | `PHC-UP-KANPUR-DEHAT` | `HW-UP-KANPUR-DEHAT` | `AMB-UP-KANPUR-DEHAT` |
| Uttar Pradesh | Kanpur Nagar | `UP-KANPUR-NAGAR` | `HOSP-UP-KANPUR-NAGAR` | `PHC-UP-KANPUR-NAGAR` | `HW-UP-KANPUR-NAGAR` | `AMB-UP-KANPUR-NAGAR` |
| Uttar Pradesh | Kasganj | `UP-KASGANJ` | `HOSP-UP-KASGANJ` | `PHC-UP-KASGANJ` | `HW-UP-KASGANJ` | `AMB-UP-KASGANJ` |
| Uttar Pradesh | Kaushambi | `UP-KAUSHAMBI` | `HOSP-UP-KAUSHAMBI` | `PHC-UP-KAUSHAMBI` | `HW-UP-KAUSHAMBI` | `AMB-UP-KAUSHAMBI` |
| Uttar Pradesh | Kushinagar | `UP-KUSHINAGAR` | `HOSP-UP-KUSHINAGAR` | `PHC-UP-KUSHINAGAR` | `HW-UP-KUSHINAGAR` | `AMB-UP-KUSHINAGAR` |
| Uttar Pradesh | Lakhimpur Kheri | `UP-LAKHIMPUR-KHERI` | `HOSP-UP-LAKHIMPUR-KHERI` | `PHC-UP-LAKHIMPUR-KHERI` | `HW-UP-LAKHIMPUR-KHERI` | `AMB-UP-LAKHIMPUR-KHERI` |
| Uttar Pradesh | Lalitpur | `UP-LALITPUR` | `HOSP-UP-LALITPUR` | `PHC-UP-LALITPUR` | `HW-UP-LALITPUR` | `AMB-UP-LALITPUR` |
| Uttar Pradesh | Lucknow | `UP-LUCKNOW` | `HOSP-UP-LUCKNOW` | `PHC-UP-LUCKNOW` | `HW-UP-LUCKNOW` | `AMB-UP-LUCKNOW` |
| Uttar Pradesh | Maharajganj | `UP-MAHARAJGANJ` | `HOSP-UP-MAHARAJGANJ` | `PHC-UP-MAHARAJGANJ` | `HW-UP-MAHARAJGANJ` | `AMB-UP-MAHARAJGANJ` |
| Uttar Pradesh | Mahoba | `UP-MAHOBA` | `HOSP-UP-MAHOBA` | `PHC-UP-MAHOBA` | `HW-UP-MAHOBA` | `AMB-UP-MAHOBA` |
| Uttar Pradesh | Mainpuri | `UP-MAINPURI` | `HOSP-UP-MAINPURI` | `PHC-UP-MAINPURI` | `HW-UP-MAINPURI` | `AMB-UP-MAINPURI` |
| Uttar Pradesh | Mathura | `UP-MATHURA` | `HOSP-UP-MATHURA` | `PHC-UP-MATHURA` | `HW-UP-MATHURA` | `AMB-UP-MATHURA` |
| Uttar Pradesh | Mau | `UP-MAU` | `HOSP-UP-MAU` | `PHC-UP-MAU` | `HW-UP-MAU` | `AMB-UP-MAU` |
| Uttar Pradesh | Meerut | `UP-MEERUT` | `HOSP-UP-MEERUT` | `PHC-UP-MEERUT` | `HW-UP-MEERUT` | `AMB-UP-MEERUT` |
| Uttar Pradesh | Mirzapur | `UP-MIRZAPUR` | `HOSP-UP-MIRZAPUR` | `PHC-UP-MIRZAPUR` | `HW-UP-MIRZAPUR` | `AMB-UP-MIRZAPUR` |
| Uttar Pradesh | Moradabad | `UP-MORADABAD` | `HOSP-UP-MORADABAD` | `PHC-UP-MORADABAD` | `HW-UP-MORADABAD` | `AMB-UP-MORADABAD` |
| Uttar Pradesh | Muzaffarnagar | `UP-MUZAFFARNAGAR` | `HOSP-UP-MUZAFFARNAGAR` | `PHC-UP-MUZAFFARNAGAR` | `HW-UP-MUZAFFARNAGAR` | `AMB-UP-MUZAFFARNAGAR` |
| Uttar Pradesh | Pilibhit | `UP-PILIBHIT` | `HOSP-UP-PILIBHIT` | `PHC-UP-PILIBHIT` | `HW-UP-PILIBHIT` | `AMB-UP-PILIBHIT` |
| Uttar Pradesh | Pratapgarh | `UP-PRATAPGARH` | `HOSP-UP-PRATAPGARH` | `PHC-UP-PRATAPGARH` | `HW-UP-PRATAPGARH` | `AMB-UP-PRATAPGARH` |
| Uttar Pradesh | Prayagraj | `UP-PRAYAGRAJ` | `HOSP-UP-PRAYAGRAJ` | `PHC-UP-PRAYAGRAJ` | `HW-UP-PRAYAGRAJ` | `AMB-UP-PRAYAGRAJ` |
| Uttar Pradesh | Raebareli | `UP-RAEBARELI` | `HOSP-UP-RAEBARELI` | `PHC-UP-RAEBARELI` | `HW-UP-RAEBARELI` | `AMB-UP-RAEBARELI` |
| Uttar Pradesh | Rampur | `UP-RAMPUR` | `HOSP-UP-RAMPUR` | `PHC-UP-RAMPUR` | `HW-UP-RAMPUR` | `AMB-UP-RAMPUR` |
| Uttar Pradesh | Saharanpur | `UP-SAHARANPUR` | `HOSP-UP-SAHARANPUR` | `PHC-UP-SAHARANPUR` | `HW-UP-SAHARANPUR` | `AMB-UP-SAHARANPUR` |
| Uttar Pradesh | Sambhal | `UP-SAMBHAL` | `HOSP-UP-SAMBHAL` | `PHC-UP-SAMBHAL` | `HW-UP-SAMBHAL` | `AMB-UP-SAMBHAL` |
| Uttar Pradesh | Sant Kabir Nagar | `UP-SANT-KABIR-NAGAR` | `HOSP-UP-SANT-KABIR-NAGAR` | `PHC-UP-SANT-KABIR-NAGAR` | `HW-UP-SANT-KABIR-NAGAR` | `AMB-UP-SANT-KABIR-NAGAR` |
| Uttar Pradesh | Shahjahanpur | `UP-SHAHJAHANPUR` | `HOSP-UP-SHAHJAHANPUR` | `PHC-UP-SHAHJAHANPUR` | `HW-UP-SHAHJAHANPUR` | `AMB-UP-SHAHJAHANPUR` |
| Uttar Pradesh | Shamli | `UP-SHAMLI` | `HOSP-UP-SHAMLI` | `PHC-UP-SHAMLI` | `HW-UP-SHAMLI` | `AMB-UP-SHAMLI` |
| Uttar Pradesh | Shravasti | `UP-SHRAVASTI` | `HOSP-UP-SHRAVASTI` | `PHC-UP-SHRAVASTI` | `HW-UP-SHRAVASTI` | `AMB-UP-SHRAVASTI` |
| Uttar Pradesh | Siddharthnagar | `UP-SIDDHARTHNAGAR` | `HOSP-UP-SIDDHARTHNAGAR` | `PHC-UP-SIDDHARTHNAGAR` | `HW-UP-SIDDHARTHNAGAR` | `AMB-UP-SIDDHARTHNAGAR` |
| Uttar Pradesh | Sitapur | `UP-SITAPUR` | `HOSP-UP-SITAPUR` | `PHC-UP-SITAPUR` | `HW-UP-SITAPUR` | `AMB-UP-SITAPUR` |
| Uttar Pradesh | Sonbhadra | `UP-SONBHADRA` | `HOSP-UP-SONBHADRA` | `PHC-UP-SONBHADRA` | `HW-UP-SONBHADRA` | `AMB-UP-SONBHADRA` |
| Uttar Pradesh | Sultanpur | `UP-SULTANPUR` | `HOSP-UP-SULTANPUR` | `PHC-UP-SULTANPUR` | `HW-UP-SULTANPUR` | `AMB-UP-SULTANPUR` |
| Uttar Pradesh | Unnao | `UP-UNNAO` | `HOSP-UP-UNNAO` | `PHC-UP-UNNAO` | `HW-UP-UNNAO` | `AMB-UP-UNNAO` |
| Uttar Pradesh | Varanasi | `UP-VARANASI` | `HOSP-UP-VARANASI` | `PHC-UP-VARANASI` | `HW-UP-VARANASI` | `AMB-UP-VARANASI` |
| Uttarakhand | Almora | `UK-ALMORA` | `HOSP-UK-ALMORA` | `PHC-UK-ALMORA` | `HW-UK-ALMORA` | `AMB-UK-ALMORA` |
| Uttarakhand | Bageshwar | `UK-BAGESHWAR` | `HOSP-UK-BAGESHWAR` | `PHC-UK-BAGESHWAR` | `HW-UK-BAGESHWAR` | `AMB-UK-BAGESHWAR` |
| Uttarakhand | Chamoli | `UK-CHAMOLI` | `HOSP-UK-CHAMOLI` | `PHC-UK-CHAMOLI` | `HW-UK-CHAMOLI` | `AMB-UK-CHAMOLI` |
| Uttarakhand | Champawat | `UK-CHAMPAWAT` | `HOSP-UK-CHAMPAWAT` | `PHC-UK-CHAMPAWAT` | `HW-UK-CHAMPAWAT` | `AMB-UK-CHAMPAWAT` |
| Uttarakhand | Dehradun | `UK-DEHRADUN` | `HOSP-UK-DEHRADUN` | `PHC-UK-DEHRADUN` | `HW-UK-DEHRADUN` | `AMB-UK-DEHRADUN` |
| Uttarakhand | Haridwar | `UK-HARIDWAR` | `HOSP-UK-HARIDWAR` | `PHC-UK-HARIDWAR` | `HW-UK-HARIDWAR` | `AMB-UK-HARIDWAR` |
| Uttarakhand | Nainital | `UK-NAINITAL` | `HOSP-UK-NAINITAL` | `PHC-UK-NAINITAL` | `HW-UK-NAINITAL` | `AMB-UK-NAINITAL` |
| Uttarakhand | Pauri Garhwal | `UK-PAURI-GARHWAL` | `HOSP-UK-PAURI-GARHWAL` | `PHC-UK-PAURI-GARHWAL` | `HW-UK-PAURI-GARHWAL` | `AMB-UK-PAURI-GARHWAL` |
| Uttarakhand | Pithoragarh | `UK-PITHORAGARH` | `HOSP-UK-PITHORAGARH` | `PHC-UK-PITHORAGARH` | `HW-UK-PITHORAGARH` | `AMB-UK-PITHORAGARH` |
| Uttarakhand | Rudraprayag | `UK-RUDRAPRAYAG` | `HOSP-UK-RUDRAPRAYAG` | `PHC-UK-RUDRAPRAYAG` | `HW-UK-RUDRAPRAYAG` | `AMB-UK-RUDRAPRAYAG` |
| Uttarakhand | Tehri Garhwal | `UK-TEHRI-GARHWAL` | `HOSP-UK-TEHRI-GARHWAL` | `PHC-UK-TEHRI-GARHWAL` | `HW-UK-TEHRI-GARHWAL` | `AMB-UK-TEHRI-GARHWAL` |
| Uttarakhand | Udham Singh Nagar | `UK-UDHAM-SINGH-NAGAR` | `HOSP-UK-UDHAM-SINGH-NAGAR` | `PHC-UK-UDHAM-SINGH-NAGAR` | `HW-UK-UDHAM-SINGH-NAGAR` | `AMB-UK-UDHAM-SINGH-NAGAR` |
| Uttarakhand | Uttarkashi | `UK-UTTARKASHI` | `HOSP-UK-UTTARKASHI` | `PHC-UK-UTTARKASHI` | `HW-UK-UTTARKASHI` | `AMB-UK-UTTARKASHI` |
| West Bengal | Alipurduar | `WB-ALIPURDUAR` | `HOSP-WB-ALIPURDUAR` | `PHC-WB-ALIPURDUAR` | `HW-WB-ALIPURDUAR` | `AMB-WB-ALIPURDUAR` |
| West Bengal | Bankura | `WB-BANKURA` | `HOSP-WB-BANKURA` | `PHC-WB-BANKURA` | `HW-WB-BANKURA` | `AMB-WB-BANKURA` |
| West Bengal | Birbhum | `WB-BIRBHUM` | `HOSP-WB-BIRBHUM` | `PHC-WB-BIRBHUM` | `HW-WB-BIRBHUM` | `AMB-WB-BIRBHUM` |
| West Bengal | Cooch Behar | `WB-COOCH-BEHAR` | `HOSP-WB-COOCH-BEHAR` | `PHC-WB-COOCH-BEHAR` | `HW-WB-COOCH-BEHAR` | `AMB-WB-COOCH-BEHAR` |
| West Bengal | Dakshin Dinajpur | `WB-DAKSHIN-DINAJPUR` | `HOSP-WB-DAKSHIN-DINAJPUR` | `PHC-WB-DAKSHIN-DINAJPUR` | `HW-WB-DAKSHIN-DINAJPUR` | `AMB-WB-DAKSHIN-DINAJPUR` |
| West Bengal | Darjeeling | `WB-DARJEELING` | `HOSP-WB-DARJEELING` | `PHC-WB-DARJEELING` | `HW-WB-DARJEELING` | `AMB-WB-DARJEELING` |
| West Bengal | Hooghly | `WB-HOOGHLY` | `HOSP-WB-HOOGHLY` | `PHC-WB-HOOGHLY` | `HW-WB-HOOGHLY` | `AMB-WB-HOOGHLY` |
| West Bengal | Howrah | `WB-HOWRAH` | `HOSP-WB-HOWRAH` | `PHC-WB-HOWRAH` | `HW-WB-HOWRAH` | `AMB-WB-HOWRAH` |
| West Bengal | Jalpaiguri | `WB-JALPAIGURI` | `HOSP-WB-JALPAIGURI` | `PHC-WB-JALPAIGURI` | `HW-WB-JALPAIGURI` | `AMB-WB-JALPAIGURI` |
| West Bengal | Jhargram | `WB-JHARGRAM` | `HOSP-WB-JHARGRAM` | `PHC-WB-JHARGRAM` | `HW-WB-JHARGRAM` | `AMB-WB-JHARGRAM` |
| West Bengal | Kalimpong | `WB-KALIMPONG` | `HOSP-WB-KALIMPONG` | `PHC-WB-KALIMPONG` | `HW-WB-KALIMPONG` | `AMB-WB-KALIMPONG` |
| West Bengal | Kolkata | `WB-KOLKATA` | `HOSP-WB-KOLKATA` | `PHC-WB-KOLKATA` | `HW-WB-KOLKATA` | `AMB-WB-KOLKATA` |
| West Bengal | Malda | `WB-MALDA` | `HOSP-WB-MALDA` | `PHC-WB-MALDA` | `HW-WB-MALDA` | `AMB-WB-MALDA` |
| West Bengal | Murshidabad | `WB-MURSHIDABAD` | `HOSP-WB-MURSHIDABAD` | `PHC-WB-MURSHIDABAD` | `HW-WB-MURSHIDABAD` | `AMB-WB-MURSHIDABAD` |
| West Bengal | Nadia | `WB-NADIA` | `HOSP-WB-NADIA` | `PHC-WB-NADIA` | `HW-WB-NADIA` | `AMB-WB-NADIA` |
| West Bengal | North 24 Parganas | `WB-NORTH-24-PARGANAS` | `HOSP-WB-NORTH-24-PARGANAS` | `PHC-WB-NORTH-24-PARGANAS` | `HW-WB-NORTH-24-PARGANAS` | `AMB-WB-NORTH-24-PARGANAS` |
| West Bengal | Paschim Bardhaman | `WB-PASCHIM-BARDHAMAN` | `HOSP-WB-PASCHIM-BARDHAMAN` | `PHC-WB-PASCHIM-BARDHAMAN` | `HW-WB-PASCHIM-BARDHAMAN` | `AMB-WB-PASCHIM-BARDHAMAN` |
| West Bengal | Paschim Medinipur | `WB-PASCHIM-MEDINIPUR` | `HOSP-WB-PASCHIM-MEDINIPUR` | `PHC-WB-PASCHIM-MEDINIPUR` | `HW-WB-PASCHIM-MEDINIPUR` | `AMB-WB-PASCHIM-MEDINIPUR` |
| West Bengal | Purba Bardhaman | `WB-PURBA-BARDHAMAN` | `HOSP-WB-PURBA-BARDHAMAN` | `PHC-WB-PURBA-BARDHAMAN` | `HW-WB-PURBA-BARDHAMAN` | `AMB-WB-PURBA-BARDHAMAN` |
| West Bengal | Purba Medinipur | `WB-PURBA-MEDINIPUR` | `HOSP-WB-PURBA-MEDINIPUR` | `PHC-WB-PURBA-MEDINIPUR` | `HW-WB-PURBA-MEDINIPUR` | `AMB-WB-PURBA-MEDINIPUR` |
| West Bengal | Purulia | `WB-PURULIA` | `HOSP-WB-PURULIA` | `PHC-WB-PURULIA` | `HW-WB-PURULIA` | `AMB-WB-PURULIA` |
| West Bengal | South 24 Parganas | `WB-SOUTH-24-PARGANAS` | `HOSP-WB-SOUTH-24-PARGANAS` | `PHC-WB-SOUTH-24-PARGANAS` | `HW-WB-SOUTH-24-PARGANAS` | `AMB-WB-SOUTH-24-PARGANAS` |
| West Bengal | Uttar Dinajpur | `WB-UTTAR-DINAJPUR` | `HOSP-WB-UTTAR-DINAJPUR` | `PHC-WB-UTTAR-DINAJPUR` | `HW-WB-UTTAR-DINAJPUR` | `AMB-WB-UTTAR-DINAJPUR` |
| Andaman and Nicobar Islands | Nicobar | `AN-NICOBAR` | `HOSP-AN-NICOBAR` | `PHC-AN-NICOBAR` | `HW-AN-NICOBAR` | `AMB-AN-NICOBAR` |
| Andaman and Nicobar Islands | North and Middle Andaman | `AN-NORTH-AND-MIDDLE-ANDAMAN` | `HOSP-AN-NORTH-AND-MIDDLE-ANDAMAN` | `PHC-AN-NORTH-AND-MIDDLE-ANDAMAN` | `HW-AN-NORTH-AND-MIDDLE-ANDAMAN` | `AMB-AN-NORTH-AND-MIDDLE-ANDAMAN` |
| Andaman and Nicobar Islands | South Andaman | `AN-SOUTH-ANDAMAN` | `HOSP-AN-SOUTH-ANDAMAN` | `PHC-AN-SOUTH-ANDAMAN` | `HW-AN-SOUTH-ANDAMAN` | `AMB-AN-SOUTH-ANDAMAN` |
| Chandigarh | Chandigarh | `CH-CHANDIGARH` | `HOSP-CH-CHANDIGARH` | `PHC-CH-CHANDIGARH` | `HW-CH-CHANDIGARH` | `AMB-CH-CHANDIGARH` |
| Dadra and Nagar Haveli and Daman and Diu | Dadra and Nagar Haveli | `DH-DADRA-AND-NAGAR-HAVELI` | `HOSP-DH-DADRA-AND-NAGAR-HAVELI` | `PHC-DH-DADRA-AND-NAGAR-HAVELI` | `HW-DH-DADRA-AND-NAGAR-HAVELI` | `AMB-DH-DADRA-AND-NAGAR-HAVELI` |
| Dadra and Nagar Haveli and Daman and Diu | Daman | `DH-DAMAN` | `HOSP-DH-DAMAN` | `PHC-DH-DAMAN` | `HW-DH-DAMAN` | `AMB-DH-DAMAN` |
| Dadra and Nagar Haveli and Daman and Diu | Diu | `DH-DIU` | `HOSP-DH-DIU` | `PHC-DH-DIU` | `HW-DH-DIU` | `AMB-DH-DIU` |
| Delhi | Central Delhi | `DL-CENTRAL-DELHI` | `HOSP-DL-CENTRAL-DELHI` | `PHC-DL-CENTRAL-DELHI` | `HW-DL-CENTRAL-DELHI` | `AMB-DL-CENTRAL-DELHI` |
| Delhi | East Delhi | `DL-EAST-DELHI` | `HOSP-DL-EAST-DELHI` | `PHC-DL-EAST-DELHI` | `HW-DL-EAST-DELHI` | `AMB-DL-EAST-DELHI` |
| Delhi | New Delhi | `DL-NEW-DELHI` | `HOSP-DL-NEW-DELHI` | `PHC-DL-NEW-DELHI` | `HW-DL-NEW-DELHI` | `AMB-DL-NEW-DELHI` |
| Delhi | North Delhi | `DL-NORTH-DELHI` | `HOSP-DL-NORTH-DELHI` | `PHC-DL-NORTH-DELHI` | `HW-DL-NORTH-DELHI` | `AMB-DL-NORTH-DELHI` |
| Delhi | North East Delhi | `DL-NORTH-EAST-DELHI` | `HOSP-DL-NORTH-EAST-DELHI` | `PHC-DL-NORTH-EAST-DELHI` | `HW-DL-NORTH-EAST-DELHI` | `AMB-DL-NORTH-EAST-DELHI` |
| Delhi | North West Delhi | `DL-NORTH-WEST-DELHI` | `HOSP-DL-NORTH-WEST-DELHI` | `PHC-DL-NORTH-WEST-DELHI` | `HW-DL-NORTH-WEST-DELHI` | `AMB-DL-NORTH-WEST-DELHI` |
| Delhi | Shahdara | `DL-SHAHDARA` | `HOSP-DL-SHAHDARA` | `PHC-DL-SHAHDARA` | `HW-DL-SHAHDARA` | `AMB-DL-SHAHDARA` |
| Delhi | South Delhi | `DL-SOUTH-DELHI` | `HOSP-DL-SOUTH-DELHI` | `PHC-DL-SOUTH-DELHI` | `HW-DL-SOUTH-DELHI` | `AMB-DL-SOUTH-DELHI` |
| Delhi | South East Delhi | `DL-SOUTH-EAST-DELHI` | `HOSP-DL-SOUTH-EAST-DELHI` | `PHC-DL-SOUTH-EAST-DELHI` | `HW-DL-SOUTH-EAST-DELHI` | `AMB-DL-SOUTH-EAST-DELHI` |
| Delhi | South West Delhi | `DL-SOUTH-WEST-DELHI` | `HOSP-DL-SOUTH-WEST-DELHI` | `PHC-DL-SOUTH-WEST-DELHI` | `HW-DL-SOUTH-WEST-DELHI` | `AMB-DL-SOUTH-WEST-DELHI` |
| Delhi | West Delhi | `DL-WEST-DELHI` | `HOSP-DL-WEST-DELHI` | `PHC-DL-WEST-DELHI` | `HW-DL-WEST-DELHI` | `AMB-DL-WEST-DELHI` |
| Jammu and Kashmir | Anantnag | `JK-ANANTNAG` | `HOSP-JK-ANANTNAG` | `PHC-JK-ANANTNAG` | `HW-JK-ANANTNAG` | `AMB-JK-ANANTNAG` |
| Jammu and Kashmir | Bandipora | `JK-BANDIPORA` | `HOSP-JK-BANDIPORA` | `PHC-JK-BANDIPORA` | `HW-JK-BANDIPORA` | `AMB-JK-BANDIPORA` |
| Jammu and Kashmir | Baramulla | `JK-BARAMULLA` | `HOSP-JK-BARAMULLA` | `PHC-JK-BARAMULLA` | `HW-JK-BARAMULLA` | `AMB-JK-BARAMULLA` |
| Jammu and Kashmir | Budgam | `JK-BUDGAM` | `HOSP-JK-BUDGAM` | `PHC-JK-BUDGAM` | `HW-JK-BUDGAM` | `AMB-JK-BUDGAM` |
| Jammu and Kashmir | Doda | `JK-DODA` | `HOSP-JK-DODA` | `PHC-JK-DODA` | `HW-JK-DODA` | `AMB-JK-DODA` |
| Jammu and Kashmir | Ganderbal | `JK-GANDERBAL` | `HOSP-JK-GANDERBAL` | `PHC-JK-GANDERBAL` | `HW-JK-GANDERBAL` | `AMB-JK-GANDERBAL` |
| Jammu and Kashmir | Jammu | `JK-JAMMU` | `HOSP-JK-JAMMU` | `PHC-JK-JAMMU` | `HW-JK-JAMMU` | `AMB-JK-JAMMU` |
| Jammu and Kashmir | Kathua | `JK-KATHUA` | `HOSP-JK-KATHUA` | `PHC-JK-KATHUA` | `HW-JK-KATHUA` | `AMB-JK-KATHUA` |
| Jammu and Kashmir | Kishtwar | `JK-KISHTWAR` | `HOSP-JK-KISHTWAR` | `PHC-JK-KISHTWAR` | `HW-JK-KISHTWAR` | `AMB-JK-KISHTWAR` |
| Jammu and Kashmir | Kulgam | `JK-KULGAM` | `HOSP-JK-KULGAM` | `PHC-JK-KULGAM` | `HW-JK-KULGAM` | `AMB-JK-KULGAM` |
| Jammu and Kashmir | Kupwara | `JK-KUPWARA` | `HOSP-JK-KUPWARA` | `PHC-JK-KUPWARA` | `HW-JK-KUPWARA` | `AMB-JK-KUPWARA` |
| Jammu and Kashmir | Poonch | `JK-POONCH` | `HOSP-JK-POONCH` | `PHC-JK-POONCH` | `HW-JK-POONCH` | `AMB-JK-POONCH` |
| Jammu and Kashmir | Pulwama | `JK-PULWAMA` | `HOSP-JK-PULWAMA` | `PHC-JK-PULWAMA` | `HW-JK-PULWAMA` | `AMB-JK-PULWAMA` |
| Jammu and Kashmir | Rajouri | `JK-RAJOURI` | `HOSP-JK-RAJOURI` | `PHC-JK-RAJOURI` | `HW-JK-RAJOURI` | `AMB-JK-RAJOURI` |
| Jammu and Kashmir | Ramban | `JK-RAMBAN` | `HOSP-JK-RAMBAN` | `PHC-JK-RAMBAN` | `HW-JK-RAMBAN` | `AMB-JK-RAMBAN` |
| Jammu and Kashmir | Reasi | `JK-REASI` | `HOSP-JK-REASI` | `PHC-JK-REASI` | `HW-JK-REASI` | `AMB-JK-REASI` |
| Jammu and Kashmir | Samba | `JK-SAMBA` | `HOSP-JK-SAMBA` | `PHC-JK-SAMBA` | `HW-JK-SAMBA` | `AMB-JK-SAMBA` |
| Jammu and Kashmir | Shopian | `JK-SHOPIAN` | `HOSP-JK-SHOPIAN` | `PHC-JK-SHOPIAN` | `HW-JK-SHOPIAN` | `AMB-JK-SHOPIAN` |
| Jammu and Kashmir | Srinagar | `JK-SRINAGAR` | `HOSP-JK-SRINAGAR` | `PHC-JK-SRINAGAR` | `HW-JK-SRINAGAR` | `AMB-JK-SRINAGAR` |
| Jammu and Kashmir | Udhampur | `JK-UDHAMPUR` | `HOSP-JK-UDHAMPUR` | `PHC-JK-UDHAMPUR` | `HW-JK-UDHAMPUR` | `AMB-JK-UDHAMPUR` |
| Ladakh | Drass | `LA-DRASS` | `HOSP-LA-DRASS` | `PHC-LA-DRASS` | `HW-LA-DRASS` | `AMB-LA-DRASS` |
| Ladakh | Kargil | `LA-KARGIL` | `HOSP-LA-KARGIL` | `PHC-LA-KARGIL` | `HW-LA-KARGIL` | `AMB-LA-KARGIL` |
| Ladakh | Leh | `LA-LEH` | `HOSP-LA-LEH` | `PHC-LA-LEH` | `HW-LA-LEH` | `AMB-LA-LEH` |
| Ladakh | Nubra | `LA-NUBRA` | `HOSP-LA-NUBRA` | `PHC-LA-NUBRA` | `HW-LA-NUBRA` | `AMB-LA-NUBRA` |
| Ladakh | Zanskar | `LA-ZANSKAR` | `HOSP-LA-ZANSKAR` | `PHC-LA-ZANSKAR` | `HW-LA-ZANSKAR` | `AMB-LA-ZANSKAR` |
| Lakshadweep | Lakshadweep | `LD-LAKSHADWEEP` | `HOSP-LD-LAKSHADWEEP` | `PHC-LD-LAKSHADWEEP` | `HW-LD-LAKSHADWEEP` | `AMB-LD-LAKSHADWEEP` |
| Puducherry | Karaikal | `PY-KARAIKAL` | `HOSP-PY-KARAIKAL` | `PHC-PY-KARAIKAL` | `HW-PY-KARAIKAL` | `AMB-PY-KARAIKAL` |
| Puducherry | Mahe | `PY-MAHE` | `HOSP-PY-MAHE` | `PHC-PY-MAHE` | `HW-PY-MAHE` | `AMB-PY-MAHE` |
| Puducherry | Puducherry | `PY-PUDUCHERRY` | `HOSP-PY-PUDUCHERRY` | `PHC-PY-PUDUCHERRY` | `HW-PY-PUDUCHERRY` | `AMB-PY-PUDUCHERRY` |
| Puducherry | Yanam | `PY-YANAM` | `HOSP-PY-YANAM` | `PHC-PY-YANAM` | `HW-PY-YANAM` | `AMB-PY-YANAM` |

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
