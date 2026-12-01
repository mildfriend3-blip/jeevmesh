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
7. **Rate Limiting & Audit Logging:** Sliding-window per-IP rate limits (`30 req/min` on auth routes, `300 req/min` on API routes) and immutable `audit_logs` records for logins, permission changes, syncs, governance updates, exports, and account deletions.
8. **Data Minimization & Erasure:** Volatile sensor ring buffers purge immediately on permission revocation; citizens can export JSON or permanently delete their account and wipe local storage.

## Pre-Production Hardening Checklist
- Rotate `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `CSRF_SECRET` with >= 32-byte CSPRNG values.
- Set `ENABLE_DEMO_SEED=false`, `NODE_ENV=production`, and `COOKIE_SECURE=true`.
- Terminate TLS 1.3 at reverse proxy / load balancer and enforce HSTS.
- Bind PostgreSQL over TLS (`sslmode=require`) with dedicated least-privilege DB role.
