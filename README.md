# JeevMesh

**Local Response. Connected Care. Even Offline.**

> *Working Name Notice:* "JeevMesh" is a working product name pending independent trademark and domain availability checks prior to commercial release.

JeevMesh is an offline-first emergency response, personal safety, and community responder coordination platform engineered from scratch. It integrates:

- **Five Web Portals** (`apps/web`, Next.js + TypeScript + Tailwind CSS)
- **PostgreSQL-backed API & RBAC Engine** (`apps/api`, Fastify + PostgreSQL / embedded PGlite)
- **AES-256-GCM Encrypted Offline-First Engine** (`packages/offline-engine`)
- **Bounded-Hop BLE Forwarding & 160-char SMS Fallback Protocol** (`packages/mesh-protocol`)
- **Multi-Sensor Ring Buffer, Fault Detection & On-Device Inference** (`packages/edge-ai`)
- **React Native Android Companion App + Native Kotlin Modules** (`apps/mobile`)
- **ESP32-S3 Multi-Sensor + NimBLE Firmware** (`firmware/esp32-s3`)

## Quick Start (Local Development)

1. Copy `.env.example` to `.env`:
   ```bash
   cp .env.example .env
   ```
2. Install dependencies & verify tests:
   ```bash
   npm install
   npm test
   ```
3. Run the API server (zero-config embedded PostgreSQL via PGlite by default):
   ```bash
   npm run dev:api
   ```
4. Run the Next.js Web App in another terminal:
   ```bash
   npm run dev:web
   ```
5. Open `http://localhost:3000` and test the five portals, including the **Offline Mode (Simulated)** toggle in the header.

## Documentation Index

- [Architecture & ADRs](./docs/ARCHITECTURE.md)
- [API Reference](./docs/API.md)
- [Setup Instructions](./docs/SETUP.md)
- [Security Review](./docs/SECURITY_REVIEW.md)
- [Testing Report](./docs/TESTING_REPORT.md)
- [Deployment Instructions](./docs/DEPLOYMENT.md)
- [Known Limitations & Unverified Hardware](./docs/KNOWN_LIMITATIONS.md)
- [Brand & Design System](./docs/BRAND_SYSTEM.md)
