# Waydidi Travel — Migration & Transition Plan

**Objective:** Evolve live production `https://waydidi.com` from its current audited state to the Target Architecture with **zero downtime**, **zero data loss**, **strictly additive database changes**, and **explicit Owner approval before every production rollout**.

---

## 1. Environment Separation & Production Safety Setup (Wave 0 — Prerequisite)

Currently, pushing to GitHub `main` triggers Cloudflare Workers Builds straight to production (`waydidi-website` / `waydidi-website-db`) with no staging environment and no automated D1 migration step (`AGENTS.md:7,26`).

### Target 3-Environment Setup
| Environment | Cloudflare Worker | D1 Database | R2 Bucket | Domain | Deploy Trigger |
|---|---|---|---|---|---|
| **Local Dev** | Miniflare / Wrangler dev | Local SQLite D1 | Emulated R2 | `localhost:5199` | Manual `npm run dev` |
| **Staging** | `waydidi-website-staging` | `waydidi-website-db-staging` | `waydidi-files-staging` | `staging.waydidi.com` (`noindex`) | Push to `staging` branch (or PR preview) |
| **Production** | `waydidi-website` | `waydidi-website-db` | `waydidi-files-prod` | `waydidi.com` | **Explicit Owner approval** + tagged release / `main` merge |

### Pre-Deployment Checklist (Required for Every Wave)
1. Take Cloudflare D1 backup snapshot (Time Travel bookmark + export) prior to applying any production migration.
2. Apply migrations to **Staging D1** first; run full `npm run lint`, `npm run typecheck`, `npm test`, and `npm run e2e`.
3. Deliver Deployment Readiness Packet to Owner: Change Summary, Files Changed, Migration SQL, Test Results, Rollback Plan, Env Requirements.
4. Wait for explicit Owner approval before deploying to Production.

---

## 2. Wave 1 — P0 Financial Safety, Schema Hygiene & R2 Enablement

### 2.1 Immediate Bug Fixes (Zero Breaking Changes)
1. **Fix Float Write Bug (`lib/cash-collection.ts:18-19`):** Replace `SUM(amount_minor)/100.0` with integer satang columns (`amount_paid_minor`) and `CAST(SUM(amount_minor) / 100 AS INTEGER)` for legacy display column. Add regression test asserting `typeof(amount_paid) = 'integer'`.
2. **Fix Checkout Float THB (`app/api/checkout/route.ts:382,455`):** Keep entire checkout calculation in integer satang (`*_minor`), rounding cleanly only at legacy THB boundary if needed.
3. **Fix Non-Atomic Payout Loop (`lib/reports.ts:143-155`):** Wrap weekly payout updates in a single D1 `batch` with idempotency check (interim fix before Wave 4 `payouts` table).
4. **Fix Premature Confirmation & PDF Bypass:**
   - `lib/manual-booking.ts:110`: Set `status = 'pending_payment'` when `payment = 'waiting'` instead of `'confirmed'`.
   - `app/api/admin/bookings/[reference]/confirmation/route.ts:18-54`: Require `status IN ('confirmed','completed')` before issuing Confirmation PDF/email.
5. **Fix RBAC & AI Safety Guardrails:**
   - Restrict `POST /api/admin/trips/commissions`, `/api/admin/refunds`, `/api/admin/reports/payouts` explicitly to Owner in-handler.
   - Lock `WAYDIDI_SLIP_AUTO_APPROVE` permanently OFF in code/config (AI OCR remains advisory only; Owner approves all slips).
   - Replace hardcoded `SLIP_OCR_MODEL = "claude-opus-5-5"` (`lib/payment-slip-ocr.ts:8`) with `resolveModels(env).smart` and log every OCR call to `ai_activity_log`.
   - Fix WhatsApp `GET` verify token comparison (`app/api/integrations/whatsapp/webhook/route.ts:13`) to use `constantTimeEqual`.

### 2.2 Database 3-Way Drift Reconciliation (Strictly Additive)
1. **Resolve Duplicate Migration Numbers (Without Altering Already-Applied Prod History):**
   - Do **not** rename existing `0125_*` or `0127_*` files if any environment already tracks them by filename; instead, freeze `0000`–`0128` as legacy baseline and start clean sequential migrations at `0129_*` with a CI uniqueness check preventing future number collisions.
2. **Capture Undocumented Runtime DDL in `0129_reconcile_runtime_schema.sql`:**
   - Idempotent `CREATE TABLE IF NOT EXISTS` for the 4 runtime-only tables (`post_helper_topics`, `post_helper_knowledge`, `post_helper_usage`, `post_helper_drafts`) and safe additive sync for the 6 runtime-only `affiliates` columns.
3. **Sync `db/schema.ts`:** Add all 79 missing tables and 41 missing columns (`drivers.license_number`, `website_conversations` 33 cols, `website_chat_messages` 7 cols) so Drizzle types match D1 100%.
4. **Add Missing Indexes & Immutability Triggers (`0130_integrity_hardening.sql`):**
   - Add `idx_payment_slips_booking_reference` and normalized `drivers` phone index.
   - Add `BEFORE UPDATE` / `BEFORE DELETE` immutability triggers on `cash_receipts`, `hourly_overtime_receipts`, `booking_receipt_documents`, `sensitive_access_log`, and `ai_activity_log`.
   - Enable `PRAGMA foreign_keys = ON` on D1 connections after verifying zero orphan rows in staging/production.

### 2.3 Cloudflare R2 Production Cutover & Blob Migration
1. Provision `waydidi-files-prod` (and `waydidi-files-staging`) R2 buckets; set `R2_BUCKET_NAME` in build config (`vite.config.ts:24-26`).
2. **Dual-Read, R2-Write Pattern in `lib/file-store.ts`:**
   - All new writes go exclusively to R2 (`env.BUCKET`).
   - Reads check R2 first, falling back to legacy D1 `stored_file_parts` if not yet migrated.
3. Run an idempotent background backfill script copying existing `stored_file_parts` blobs to R2 and verifying SHA-256 checksums. Only after 100% verification + Owner sign-off, purge migrated rows from `stored_file_parts` (never drop the table until verified empty and quiet for 30 days).
4. Route `lib/booking-fulfillment.ts:67` and `lib/confirmation-refresh.ts:16` through `lib/file-store.ts` so confirmation PDF caching works seamlessly.

---

## 3. Wave 2 — Single-Owner Simplification & PWA Decommissioning

### 3.1 Safe PWA Decommissioning (Requires Owner Decision #1)
**Critical:** Simply deleting `public/sw.js` can leave returning visitors stuck with stale cached service workers. Follow the safe 2-step removal:
1. **Release A (Unregistering SW):** Replace `public/sw.js` with a self-unregistering worker (`self.registration.unregister()` + `caches.keys().then(delete all)`); remove `<PwaProvider>`, manifest link, and Apple PWA meta tags from `app/layout.tsx`; delete orphaned `components/pwa/pwa-install.tsx` and update/remove `tests/pwa*.test.mjs`.
2. **Release B (30+ days later):** Remove `public/sw.js`, `public/manifest.webmanifest`, `public/offline.html`, `public/pwa/`, and `docs/pwa-release.md`.

### 3.2 Single-Owner Collapse (Non-Destructive)
1. **Collapse Admin UI & Authz:**
   - Remove `/admin/staff` from navigation and disable staff-creation endpoints (`POST /api/admin/staff` action `create`) so no additional internal staff accounts can be created.
   - Replace 5-role `allowedStaffRoute` branching with strict single-owner authentication (`requireOwner()`).
   - Remove multi-staff assignment UI (`mine`/`unassigned` chat filters, multi-reviewer claim locks, role dropdowns).
2. **Preserve Historical Data (Do NOT Drop Columns/Tables Yet):**
   - Keep `staff_accounts` (sole active `owner` row; any non-owner accounts deactivated via Owner review) and historical `staff_id`/`owner_id` columns intact for audit continuity.
   - Apply Owner Decision #3 on B2B Agency Portal (`/agency`), Storefronts (`/s/[slug]`), and Affiliates (`/partner/[id]/[key]`): either keep with proper contract pricing, hide behind feature flags, or sunset cleanly.
3. **Add Missing Owner Security Tables (`0131_owner_security_and_audit.sql`):**
   - `owner_recovery_codes`, `owner_login_history`, `audit_logs` (trigger-immutable), and fix `AdminKeyLogin` default `remember = false` + explicit idle timeout.

---

## 4. Wave 3 — Multi-Leg Normalization, Quotations & Shared `/api/v1`

1. **Additive Core Tables (`0132_legs_passengers_quotations.sql`):**
   - Create `booking_legs`, `booking_passengers`, `quotations`, `quotation_versions`, `quotation_options`, `quotation_legs`, `crm_tags`, `crm_contact_tags`.
2. **Backfill `booking_legs` from Existing `bookings` & `journey_legs`:**
   - Every existing 1-way booking → 1 `booking_legs` row (`leg_index = 1`).
   - Every existing round-trip booking → 2 `booking_legs` rows (`leg_index = 1` outbound, `leg_index = 2` return).
   - Dual-write during transition so legacy views stay green while `/api/v1/bookings` reads/writes `booking_legs` natively (unlocking 3+ leg multi-city and per-day multi-day tour dispatch!).
3. **Stand Up `/api/v1/*` Facade:**
   - Extract pure domain services under `lib/modules/*`; mount `/api/v1/*` with standard envelope, Zod validation, `Idempotency-Key`, Bearer + Cookie customer auth, and cursor pagination.
   - Keep legacy `/api/*` paths delegating to the same domain services until all frontend pages migrate.

---

## 5. Wave 4 — Suppliers, Cost Approvals, LINE Driver Dispatch & Finance Ledger

### 5.1 Suppliers, Contracts, Vehicles & Cost Approvals (`0133_suppliers_vehicles_cost_approvals.sql`)
- Create `transport_suppliers`, `supplier_contracts`, `vehicles`, `supplier_cost_approvals`.
- Backfill initial `vehicles` rows from existing `drivers.(vehicle, car_plate, vehicle_type, car_image_key)` while keeping legacy columns readable during transition.
- Backfill historical cost records from `booking_costs`, `journey_costs`, and `telegram_driver_leg_costs` into `supplier_cost_approvals` (`status = 'approved'`, tagged `migrated_legacy`) so reports and dispatch share a **single source of truth**.

### 5.2 Driver Dispatch Migration: Telegram → LINE Messaging API (Zero-Disruption Cutover)
1. **Resolve Dual LINE Webhook Conflict:**
   - Preferred: Configure dedicated **LINE Driver Operations OA** with its own `LINE_DRIVER_CHANNEL_SECRET` + `LINE_DRIVER_CHANNEL_ACCESS_TOKEN` routed to `POST /api/v1/webhooks/line/driver`, keeping Customer OA on `POST /api/v1/webhooks/line/customer`.
   - Migrate legacy `/api/webhooks/line` admin form/trip-complete callbacks cleanly into the new router.
2. **Schema (`0134_line_driver_dispatch.sql`):** Create `line_driver_groups`, `line_driver_identities`, `line_job_offers`, `line_job_offer_events`.
3. **Staged Rollout:**
   - **Stage A (Pilot Group):** Enable `LINE_DRIVER_DISPATCH=1` for 1 authorized pilot LINE group; keep `TELEGRAM_DRIVER_JOBS` running for remaining bookings (mutually exclusive per leg via `dispatch_channel` so a leg is never double-offered on both Telegram and LINE!).
   - **Stage B (Full Rollout):** Onboard active drivers into `line_driver_identities`, switch default dispatch channel to LINE (configurable 2-hour timeout + escalation), and retire `TELEGRAM_DRIVER_JOBS` once 100% of active jobs complete cleanly.

### 5.3 Finance, Deposits, Expenses, Payouts & Canonical Ledger (`0135_finance_ledger.sql`)
- Create `payment_schedules`, `expenses`, `payouts`, `payout_items`, `financial_ledger_entries`, `documents`.
- Backfill historical settled payments, cash receipts, refunds, and paid driver costs into `financial_ledger_entries` with deterministic idempotency keys (`backfill:<table>:<id>`), reconciling totals 100% against existing `revenueReport()` and `driverPayouts()` before cutting over Reports UI.

---

## 6. Wave 5 — Live Tracking, Thai/ZH PDFs & Customer Experience Cutover

1. Wire `watchPosition` GPS telemetry (`/api/v1/driver/assignments/:token/location`), stop declarations, and separated `passenger_verified` PIN/check step into `/driver/trip/[token]`.
2. Upgrade `LiveMap` (`components/trip/trip-view.tsx`) to target `pickup` before pickup and `dropoff` after pickup, draw road polyline, and remove `DEMO_MAP_ID`.
3. Embed Noto Sans Thai (+ CJK font subset) into `lib/confirmation-pdf.ts` and `lib/trip-pdf.ts` so all customer PDFs render EN/TH/ZH cleanly.
4. Remove `<DevNotice />` from `components/home/home-page.tsx` once Owner approves full public booking launch.

---

## 7. Rollback Strategy

| Component | Rollback Procedure |
|---|---|
| **Worker Code Deploy** | Instant rollback via Cloudflare Workers Deployments (`wrangler rollback` or Cloudflare Dashboard → previous deployment version). |
| **Additive Database Migrations** | Because every migration is strictly additive (new tables/columns/indexes, no destructive drops), rolling back Worker code safely leaves new tables unused without breaking the previous deployment. For severe schema bugs, restore D1 via Cloudflare D1 Time Travel bookmark taken pre-deploy. |
| **Feature Rollouts (LINE Dispatch, Deposits, Multi-Leg, R2)** | Each major capability is gated behind an off-by-default Cloudflare Worker variable (`LINE_DRIVER_DISPATCH=0`, `DEPOSITS_ENABLED=0`, etc.) for instant kill-switch rollback without redeploy. |
| **R2 Blob Migration** | Dual-read fallback in `lib/file-store.ts` preserves access to `stored_file_parts` throughout migration; switching off writes to R2 reverts cleanly. |
