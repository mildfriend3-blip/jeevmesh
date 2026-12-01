# JeevMesh Brand & Design System

> **Naming Notice:** "JeevMesh" is a working product name pending independent trademark and domain availability verification prior to public commercial launch.

## Brand Essence
- **Name:** JeevMesh
- **Tagline:** Local Response. Connected Care. Even Offline.
- **Visual Metaphor:** A hexagonal resilient mesh lattice anchoring a continuous vital pulse — representing peer-to-peer local coordination and trustworthy emergency telemetry.

## Color Tokens

| Token | Light Mode | Dark Mode | Usage |
|---|---|---|---|
| `--jm-bg` | `#F8FAFC` | `#090E1A` | Primary application canvas |
| `--jm-surface` | `#FFFFFF` | `#111827` | Cards, panels, drawers |
| `--jm-surface-elevated` | `#F1F5F9` | `#1A2333` | Secondary containers, table headers |
| `--jm-border` | `#E2E8F0` | `#243044` | Hairline structural borders |
| `--jm-text` | `#0F172A` | `#F1F5F9` | Primary body & heading text |
| `--jm-text-muted` | `#475569` | `#94A3B8` | Metadata, secondary descriptions |
| `--jm-brand` | `#0D9488` | `#14B8A6` | Primary brand actions, verified connectivity |
| `--jm-sos` | `#DC2626` | `#EF4444` | Manual SOS trigger & CRITICAL priority only |
| `--jm-warn` | `#D97706` | `#F59E0B` | Offline queued, degraded sensor, delivery unknown |
| `--jm-ok` | `#059669` | `#10B981` | `DELIVERED_CONFIRMED`, healthy sensors |

## Truthful State Badge Rules
1. Never render `DELIVERED_CONFIRMED` in green unless backed by a verified server/responder cryptographic or persisted ACK.
2. `CREATED_LOCAL` and `QUEUED` must clearly indicate the record resides on-device and has not yet reached a remote coordinator.
3. Demo / simulated scenarios must carry an explicit `DEMO` or `SIMULATED` pill and never masquerade as live emergency traffic.
