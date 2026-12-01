# JeevMesh REST API Documentation

Base URL (local): `http://localhost:4000`

All authenticated endpoints accept `Authorization: Bearer <jwt>` or the `jm_access_token` HttpOnly cookie (cookie mutations require `X-JeevMesh-CSRF: 1`).

## Health
- `GET /health` — Service liveness probe.

## Authentication
- `POST /api/v1/auth/register` — Registers a `CITIZEN` user (`role !== 'CITIZEN'` is rejected with `403 ROLE_RESTRICTED`).
- `POST /api/v1/auth/login` — Authenticates credentials with `scrypt` verification, returns `{ user, accessToken, refreshToken }` and sets HttpOnly cookie.
- `GET /api/v1/auth/me` — Returns authenticated token claims.
- `POST /api/v1/auth/logout` — Clears session cookie.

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
