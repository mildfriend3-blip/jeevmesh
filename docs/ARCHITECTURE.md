# JeevMesh System Architecture & Architecture Decision Records (ADRs)

## 1. High-Level Topology

```
+-----------------------+       BLE GATT / X25519       +--------------------------+
|  ESP32-S3 Wearable    | <---------------------------> |  Android Companion App   |
|  INMP441 / MAX30102 / |                               |  Keystore AES-256-GCM    |
|  MPU6050 / GPS / SOS  |                               |  BLE + SmsManager        |
+-----------------------+                               +------------+-------------+
                                                                     |
                                                          HTTPS / Idempotent Sync
                                                                     v
+-----------------------+       IndexedDB AES-GCM       +--------------------------+
|  Next.js 5 Portals    | <---------------------------> |  Fastify Core API        |
|  Citizen / Responder  |      Offline-First Vault      |  RBAC + Tenant Isolation |
|  Command / Gov / PubH |                               |  PostgreSQL / PGlite     |
+-----------------------+                               +--------------------------+
```

## 2. Architecture Decision Records

### ADR-001: Truthful Delivery State Machine
- **Decision:** Every incident tracks `deliveryState` strictly across `CREATED_LOCAL -> QUEUED -> SENDING -> SENT -> DELIVERED_CONFIRMED`, plus `DELIVERY_UNKNOWN`, `FAILED`, and `EXPIRED`.
- **Justification:** `DELIVERED_CONFIRMED` is mechanically guarded in `@jeevmesh/shared` (`assertDeliveryTransition`) and requires an explicit server/responder `DeliveryReceipt` (`ackId`, `acknowledgedBy`, `confirmedAt`). Network drops after transmission transition to `DELIVERY_UNKNOWN` instead of falsely telling the user their SOS was delivered.

### ADR-002: Embedded PGlite + Standard PostgreSQL Compatibility
- **Decision:** The API uses standard PostgreSQL SQL (`apps/api/migrations/001_initial.sql`) with a driver switch supporting both `pg` (`DB_DRIVER=postgres`) and `@electric-sql/pglite` (`DB_DRIVER=pglite`).
- **Justification:** Developers and automated CI suites can execute real PostgreSQL constraints, foreign keys, `JSONB`, and `UNIQUE (tenant_id, client_event_id)` idempotency checks locally without requiring an external database daemon, while staging/production uses managed PostgreSQL.

### ADR-003: Explicit Bounded-Hop BLE Forwarding (No Implicit Mesh Assumption)
- **Decision:** BLE hardware does not provide multi-hop mesh automatically. `@jeevmesh/mesh-protocol` implements explicit X25519 ECDH pairing, AES-256-GCM payload confidentiality, HMAC-SHA256 frame authentication over immutable fields, hop-limit (`maxHops <= 6`), seen-packet/nonce replay suppression, and explicit `SOS_ACK` propagation.

### ADR-004: Non-Diagnostic Edge AI & Independent Manual SOS
- **Decision:** `@jeevmesh/edge-ai` processes volatile ring buffers locally, purges buffers immediately upon permission revocation, flags disconnected/invalid sensors, and attaches an explicit non-diagnostic advisory notice. Manual SOS bypasses all AI scoring.

### ADR-005: Privacy-Preserving Public Health Analytics
- **Decision:** Portal E enforces server-side k-anonymity cohort suppression (`k=3`) and returns aggregate counts only—zero PII, coordinates, or individual medical fields.
