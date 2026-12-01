# JeevMesh REST API Documentation

Base URL (local): `http://localhost:4000`

All authenticated endpoints accept `Authorization: Bearer <jwt>` or the `jm_access_token` HttpOnly cookie (cookie mutations require `X-JeevMesh-CSRF: 1`).

## Health
- `GET /health` — Service liveness probe.

## Authentication & Role-Specific Logins
- `POST /api/v1/auth/register` — Registers a `CITIZEN` user (`role !== 'CITIZEN'` is rejected with `403 ROLE_RESTRICTED`).
- `POST /api/v1/auth/citizen/otp/request` & `POST /api/v1/auth/citizen/otp/verify` — Aadhaar (12-digit) / ABHA (14-digit) OTP flow. Stores salted SHA-256 hash (`aadhaar_abha_hash`) and masked display ID (`XXXX-XXXX-1234`), never raw Aadhaar.
- `POST /api/v1/auth/doctor/login` — Verifies government Medical Registration / License ID against `medical_license_registry` (`verified = TRUE`) plus password.
- `POST /api/v1/auth/portal/login` — Role-verified login for `HEALTH_WORKER`, `AMBULANCE_OPERATOR`, `HEALTH_CENTRE`, `DISTRICT_HOSPITAL` (`HOSP-<DISTRICT_CODE>`), `STATE_MINISTRY` (`STATE-<STATE_CODE>`), and `CENTRAL_MINISTRY` (`MOHFW-CENTRAL-IN`).
- `POST /api/v1/auth/login` — Email/password login returning `{ user, accessToken, refreshToken }` and setting HttpOnly cookie.
- `GET /api/v1/auth/me` — Returns authenticated claims + `jurisdictionLevel`.
- `POST /api/v1/auth/logout` — Clears session cookie.

## Jurisdictions & ERSS-112
- `GET /api/v1/jurisdictions` — Returns all 28 States, 8 Union Territories, and seeded districts.
- `GET /api/v1/erss112/dispatches` — Returns geo-scoped ERSS-112 dispatch records.

## Portal A: Citizen Sentinel (`CITIZEN`+)
- `GET /api/v1/citizen/profile` — Reads citizen's emergency profile, contacts, and permissions.
- `PUT /api/v1/citizen/profile` — Upserts encrypted/structured emergency profile.
- `POST /api/v1/citizen/contacts` — Adds an emergency contact.
- `DELETE /api/v1/citizen/contacts/:contactId` — Deletes a contact owned by caller (`IDOR`-safe).
- `PUT /api/v1/citizen/permissions` — Grants or revokes a specific permission (`LOCATION`, `MICROPHONE`, `BLUETOOTH`, `SMS_FALLBACK`, `WEARABLE_PPG`, `MOTION_SENSORS`) and writes an audit log entry.
- `POST /api/v1/incidents/sync` — Idempotent SOS sync keyed by `(tenant_id, client_event_id)`. Returns verified `DeliveryReceipt` (`ackId`, `confirmedAt`) and enforces location consent.
- `GET /api/v1/citizen/incidents` — Lists caller's own incidents.
- `GET /api/v1/citizen/export` — Exports all caller data as JSON.
- `DELETE /api/v1/citizen/account` — Permanently deletes caller account and cascades personal records.

## Portal B & C: Responder Mesh & Emergency Command
- `GET /api/v1/incidents` — (`RESPONDER`, `COMMANDER`) Lists tenant incidents ordered by severity & timestamp.
- `PATCH /api/v1/incidents/:incidentId/status` — (`RESPONDER`, `COMMANDER`) Transitions lifecycle state (`OPEN -> ACKNOWLEDGED -> DISPATCHED -> ON_SCENE -> RESOLVED | CANCELLED`). Only `COMMANDER` may set `assignedResponderId` or reprioritize `severity`.
- `GET /api/v1/responders` — (`RESPONDER`, `COMMANDER`) Lists tenant responder availability.
- `PUT /api/v1/responder/availability` — (`RESPONDER`) Updates unit availability & code.

## Portal D: IoT & Privacy Governance (`GOVERNANCE_ADMIN`)
- `GET /api/v1/governance/devices` — Lists registered ESP32-S3 / wearable nodes.
- `POST /api/v1/governance/devices` — Registers a hardware node with sensor list & provenance.
- `GET /api/v1/governance/overview` — Returns recent audit logs, retention policy, and aggregated permission consent counts.
- `PUT /api/v1/governance/retention` — Updates tenant retention windows.

## Portal E: Public Health Analytics (`HEALTH_ANALYST`, `COMMANDER`)
- `GET /api/v1/analytics/summary` — Returns aggregate incident totals, mean time to confirmation, provenance split, and k-anonymous (`k=3`) severity/source breakdowns.
