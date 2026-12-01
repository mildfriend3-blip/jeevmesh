# JeevMesh Security Review & Threat Model

## Implemented Controls
1. **Authentication & Password Storage:** `scrypt` key derivation with per-user 16-byte random salt and `timingSafeEqual` comparison; HS256 JWT with short-lived access tokens (`900s`) and hashed refresh tokens in PostgreSQL.
2. **Role-Based Access Control (RBAC):** Five distinct roles (`CITIZEN`, `RESPONDER`, `COMMANDER`, `GOVERNANCE_ADMIN`, `HEALTH_ANALYST`) enforced via `requireCapability(...)` pre-handlers. Public registration cannot mint elevated roles (`403 ROLE_RESTRICTED`).
3. **Tenant Isolation, Geo-Jurisdiction Isolation & IDOR Defense:**
   - Every SQL query scopes by `tenant_id` from the verified JWT.
   - `DISTRICT_HOSPITAL`, `HEALTH_CENTRE`, `DOCTOR`, `HEALTH_WORKER`, and `AMBULANCE_OPERATOR` are strictly filtered to `state_code` + `district_code` (`403 JURISDICTION_FORBIDDEN` on cross-district mutation attempts).
   - `STATE_MINISTRY` is strictly filtered to `state_code` across all districts in that State/UT.
   - `CENTRAL_MINISTRY` holds national visibility across all 28 States, 8 Union Territories, and all districts.
   - Citizen endpoints scope by `citizen_id = req.authUser.sub`, and Aadhaar/ABHA identifiers are stored only as salted SHA-256 hashes + masked last-4 tails (`XXXX-XXXX-1234`).
4. **Input Validation & Injection Defense:** All request bodies and UUID path params are validated with Zod schemas; all database queries use parameterized `$1, $2...` bindings.
5. **CSRF, XSS & Security Headers:** Cookie-authenticated mutations require `X-JeevMesh-CSRF: 1`; responses enforce `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, restrictive `Permissions-Policy`, and `Content-Security-Policy`.
6. **Encryption at Rest & In Transit:**
   - Node/File vault & Browser IndexedDB vault encrypt local records using AES-256-GCM with unique 12-byte random IVs.
   - Android native module (`JeevMeshVaultModule.kt`) uses hardware-backed `AndroidKeyStore` AES-256-GCM keys.
   - BLE packets (`@jeevmesh/mesh-protocol`) use X25519 ECDH key agreement + HKDF-SHA256 + AES-256-GCM + HMAC-SHA256 + replay nonce/expiry windows.
7. **Rate Limiting & Audit Logging:** A sliding-window limiter in the Cloudflare Worker (`20 req/min` on `/api/v1/auth/*`, `120/min` on writes, `600/min` on reads), backed by a WAF rate-limiting rule for distributed traffic — the in-Worker limiter is per isolate, so on its own it is a floor and the docs say so. Immutable `audit_logs` records for logins, permission changes, syncs, governance updates, exports, and account deletions.
8. **Secret Handling:** The JWT signing key is a Worker secret with no default. The API fails closed — `/health` reports `authMode: MISCONFIGURED_NO_JWT_SECRET` and every authenticated route returns 503 — rather than signing with a placeholder key. The Aadhaar/ABHA identifier pepper (`IDENTITY_PEPPER`) is separate from the signing key.
9. **Sandbox OTP is opt-in:** Returning a citizen OTP in the API response is gated behind `ALLOW_SANDBOX_OTP_RETURN=true` and reported by `/health` as `sandboxOtpInResponse`. It is off unless a synthetic-data demo turns it on.
10. **Transport & Header Hygiene:** CORS never echoes the `null` origin and never pairs a wildcard origin with credentials; unknown origins simply get no `Access-Control-Allow-Origin`. The static site ships `_headers` with HSTS, `nosniff`, `DENY` framing and a restrictive permissions policy.
11. **Error Handling:** Unhandled errors return a generic message; the detail goes to the Worker log, so D1 error text (which names tables and columns) never reaches a caller.
8. **Data Minimization & Erasure:** Volatile sensor ring buffers purge immediately on permission revocation; citizens can export JSON or permanently delete their account and wipe local storage.

## Known Gaps (stated, not hidden)
- **Access tokens live in the browser.** The web client keeps the session token in `sessionStorage` (cleared when the tab closes) and drops it when the API answers 401. A script injected into the page could still read it; httpOnly cookies are the correct long-term fix and require the API to set them.
- **Demo credentials are public.** The README publishes working logins for a synthetic deployment, including a `CENTRAL_MINISTRY` account with national scope. That is intentional for the demo and must not be carried into any deployment holding real data.
- **Two API implementations.** `apps/api` (Fastify + PostgreSQL) and `apps/cf-api` (Workers + D1) implement the same contract independently, so a fix in one does not reach the other. The Worker is the deployed one.
- **The in-Worker rate limiter is per isolate.** It stops a single client hammering one instance; the WAF rule is what covers a distributed run.

## Pre-Production Hardening Checklist
- Rotate `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `CSRF_SECRET` with >= 32-byte CSPRNG values.
- Set `ENABLE_DEMO_SEED=false`, `NODE_ENV=production`, and `COOKIE_SECURE=true`.
- Terminate TLS 1.3 at reverse proxy / load balancer and enforce HSTS.
- Bind PostgreSQL over TLS (`sslmode=require`) with dedicated least-privilege DB role.
