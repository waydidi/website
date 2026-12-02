# Waydidi Travel — Phased Development Roadmap

**Approach:** Preserve working functionality, fix P0 safety/financial bugs first, deliver high-leverage single-owner automation early, and prepare clean `/api/v1` contracts for future native iOS/Android customer apps.  
**Rule:** Stop at the end of every phase, deliver the 10-point Phase Completion Report, and wait for explicit Owner approval before proceeding or deploying to production.

---

## Multi-Agent Engineering Role Ownership (Section 13)

To enable parallel development without merge conflicts:
- **Agent 1 — Principal Architect:** Architecture decisions, `/api/v1` contracts, shared types (`lib/modules/shared/*`), PR review, integration verification.
- **Agent 2 — Backend Engineer:** `lib/modules/{identity,pricing,quotations,bookings,finance,audit}/*`, `app/api/v1/**`, `worker/index.ts`.
- **Agent 3 — Database Engineer:** `db/schema.ts`, `drizzle/0129_*.sql+`, backfill scripts, FK/trigger integrity, `tests/*-db*.test.mjs`.
- **Agent 4 — Frontend Engineer:** `app/(public)/**`, `app/account/**`, `app/booking/**`, `app/quote/**`, `app/trip/**`, `app/itinerary/**`, `components/{home,account,trip,booking}/**`.
- **Agent 5 — Owner Dashboard Engineer:** `app/admin/**`, `components/{admin-*,bookings-admin,chat-admin,drivers-admin,trip-planner}/**`.
- **Agent 6 — Integration Engineer:** `lib/modules/{dispatch,notifications,ai-ops}/*`, LINE Messaging API, Stripe, Google Maps, Resend, WhatsApp, R2, `app/api/v1/webhooks/**`.
- **Agent 7 — QA & Security Engineer:** `tests/**`, `e2e/**`, `.github/workflows/ci.yml`, security reviews, 15 Critical Test Scenarios.

---

## Phase 0 — Technical Audit ✅ COMPLETE (Awaiting Owner Approval)

- [x] Full repository, stack, hosting, worker, cron, and exclusion audit
- [x] Complete audit of 55 public/customer/agency/driver pages, pricing engine, quotations, bookings, itineraries, and tracking
- [x] Complete audit of 40+ admin pages (mapped to 19 Owner modules), auth/RBAC, unnecessary staff/multi-org structures, and security controls
- [x] Complete audit of 192 DB tables, 131 migrations, 27 runtime DDL files, data integrity, and 26-domain gap analysis
- [x] Complete audit of 184 API routes, LINE/Telegram/WhatsApp/Stripe/Maps/Resend/PDF/R2 integrations, and AI guardrails
- [x] Delivered all 7 Stage 0 documents
- [ ] **GATE: Owner review, decisions on 7 open items, and explicit approval to begin Phase 1**

---

## Phase 1 — Foundation, Safety Fixes, Owner Security & Shared API Base

**Goal:** Eliminate P0 financial/schema risks, establish Staging + R2, enforce Single-Owner security, remove excluded PWA, and lay the `/api/v1` foundation.

### Workstreams & Ownership
1. **Staging & Production R2 Setup** *(Architect + Integration)*
   - Create Staging Worker + Staging D1 + Staging/Prod R2 buckets; enable R2 dual-read/write in `lib/file-store.ts` and fix `lib/booking-fulfillment.ts:67` PDF caching.
2. **P0 Financial & Gate Bug Fixes** *(Backend + DB)*
   - Fix `lib/cash-collection.ts:18` `/100.0` float write, `app/api/checkout/route.ts:382,455` float THB, `lib/reports.ts:143-155` non-atomic payout loop, `lib/manual-booking.ts:110` premature confirmation, `app/api/admin/bookings/[ref]/confirmation/route.ts` status guard, `POST /api/admin/trips/commissions` role guard, disable `WAYDIDI_SLIP_AUTO_APPROVE`, fix hardcoded `SLIP_OCR_MODEL`, fix WhatsApp `constantTimeEqual`.
3. **Database Hygiene & Drift Sync** *(Database)*
   - `0129_reconcile_runtime_schema.sql` & `0130_integrity_hardening.sql`: capture 4 `post_helper_*` tables & 6 `affiliates` cols, sync `db/schema.ts` (all 192 tables + 41 missing cols), add missing indexes (`payment_slips.booking_reference`, `drivers.phone`), add DB immutability triggers on `cash_receipts`, `hourly_overtime_receipts`, `booking_receipt_documents`, `sensitive_access_log`, `ai_activity_log`; enable `PRAGMA foreign_keys = ON`; add CI migration lint preventing duplicate sequence numbers.
4. **Single-Owner Security & Unified Audit Logs** *(Backend + Owner Dashboard + DB)*
   - `0131_owner_security_and_audit.sql`: `owner_recovery_codes`, `owner_login_history`, immutable `audit_logs`.
   - Collapse 5-role staff RBAC UI (`/admin/staff` retired, non-owner roles disabled); fix default `remember = false` + explicit idle timeout; add Owner password change, MFA backup recovery codes, active session list & revocation, login history, suspicious-login alerts, Turnstile on admin login, and Owner Audit Logs UI (including `sensitive_access_log`).
5. **Safe PWA Decommissioning** *(Frontend + QA)*
   - Deploy self-unregistering `sw.js`, remove `PwaProvider`/manifest/meta tags and orphaned `PwaInstall`, clean up PWA tests (per Owner approval).
6. **Shared `/api/v1` Foundation & Responsive Website Polish** *(Architect + Backend + Frontend)*
   - Standard `/api/v1` response/error envelope, Zod boundary helpers, `Idempotency-Key` middleware, cursor pagination, dual Cookie + Bearer auth on `/api/v1/auth/customer/*` (Phase 5 readiness), and responsive booking navigation cleanup (remove `<DevNotice />` when Owner approves).

### Phase 1 Exit Criteria & Tests
- Zero float values written to money columns; all 161 existing tests + 56 E2E specs pass + `tests/browser/mobile-scroll.test.mjs` wired into CI.
- Critical Scenarios verified: #1 (Customer isolation), #2 (Unauthenticated admin blocked), #10 (Price tamper blocked), #14 (Owner MFA + recovery + session revocation).

---

## Phase 2 — Unified Pricing, Multi-Option Quotations & Multi-Leg Booking Engine

**Goal:** Break the 2-leg & 100-column caps, unify quotations with direct booking conversion, enforce agency contract fail-closed pricing, and deliver a seamless customer booking flow.

### Workstreams & Ownership
1. **Multi-Leg & Passenger Normalization** *(Database + Backend)*
   - `0132_legs_passengers_quotations.sql`: `booking_legs` (`N` legs, per-leg pickup/dropoff/date/time/vehicle/driver/supplier/status), `booking_passengers`, `quotations`, `quotation_versions`, `quotation_options`, `quotation_legs`, `crm_tags`, `crm_contact_tags`.
   - Backfill existing bookings into `booking_legs` (1 leg one-way, 2 legs round-trip); unlock multi-city (3+ legs) and per-day multi-day tour legs!
2. **Server-Side Pricing Engine Hardening & Agency Contracts** *(Backend)*
   - Consolidate transfer, hourly, city-pair, tour, multi-stop, multi-day, seasonal, promo, and route-stop pricing under `lib/modules/pricing` in pure integer satang (`*_minor`).
   - Add `supplier_contracts` (`contract_type = 'agency_rate'`) validation: if agency booking has no valid contract for service date, **fail closed** (never silently fall back to retail rates).
3. **Unified Quotation Management & Direct Conversion** *(Backend + Frontend + Owner Dashboard)*
   - Dedicated `/admin/quotations` module supporting multi-vehicle options, multi-leg & multi-day itineraries, version history snapshots, expiry, and AI draft review.
   - Upgrade `/quote/[token]` so customers select a vehicle option and convert **directly into a Booking + Payment flow** (eliminating manual `/f/[token]` detour).
4. **Customer Booking Flow & Confirmation Integrity** *(Frontend + Backend)*
   - Complete responsive customer screens: Home, Search & Quote, Route Details, Vehicle Selection, Passenger Details (manifest), Booking Review, Payment, Confirmation.
   - Enforce truthful status display: never show `Confirmed` before required payment/confirmation rules are met; never show Driver/Vehicle as `Confirmed` before explicit driver/supplier acceptance.
   - Fix `/booking/manage` online cancellation request flow and `/account/trips/[ref]` stepper ordering bug + multi-leg driver status display.

### Phase 2 Exit Criteria & Tests
- Multi-leg booking (3+ legs) with independent drivers/vehicles/statuses tested E2E.
- Critical Scenarios verified: #8 (Cancelled booking cannot silently revert to confirmed), #9 (Unaccepted supplier cannot appear confirmed), #10 (Price manipulation blocked), Agency missing-contract fail-closed test.

---

## Phase 3 — Owner Operations, Supplier Cost Approval, LINE Dispatch & Financial Control

**Goal:** Deliver the complete single-owner operations & financial control center, including Supplier Cost Approval, LINE-based Driver Dispatch, Deposits/Balances, Refund Approval, Expenses, Payouts, and the Canonical Financial Ledger.

### Workstreams & Ownership
1. **Suppliers, Contracts, Drivers & Vehicles Modules** *(Database + Backend + Owner Dashboard)*
   - `0133_suppliers_vehicles_cost_approvals.sql`: `transport_suppliers`, `supplier_contracts`, `vehicles` (first-class fleet registry + admin `/admin/vehicles`), driver-to-supplier linkage, compliance dates.
2. **Supplier Cost Approval Engine (Critical Financial Control)** *(Backend + Owner Dashboard)*
   - `supplier_cost_approvals` with immutable revisions, cost snapshot, margin preview, Owner-only approval/rejection.
   - Editing any cost automatically marks prior approval `superseded` and requires fresh Owner approval.
   - Separate status badges and DB fields for **Cost Approved**, **Supplier Accepted**, and **Customer Confirmed**.
   - Consolidate legacy `booking_costs`, `journey_costs`, `telegram_driver_leg_costs` into the unified model.
3. **LINE Driver Dispatch (No Driver App)** *(Integration + Backend + Owner Dashboard)*
   - `0134_line_driver_dispatch.sql`: `line_driver_groups`, `line_driver_identities`, `line_job_offers`, `line_job_offer_events`.
   - Resolve dual LINE webhook conflict; implement verified `X-Line-Signature` webhook + authorized LINE User/Group ID validation + replay deduplication.
   - Implement all 7 LINE Message Types (Job Offer Flex Card with PII redaction, Job Accepted Card, Job Assigned 1:1 full details + scoped web link, Job Update, Job Cancellation, Trip Reminder, Trip Completion).
   - Atomic D1 claim lock (`WHERE status='open'`) so first valid acceptance wins; configurable Owner timeout (default 2 hours) with automatic escalation/re-offer to eligible groups.
   - Promote `/admin/operations` Dispatch Center into main Owner Admin sidebar.
4. **Payments, Deposits, Refunds, Expenses, Payouts & Financial Ledger** *(Backend + Database + Owner Dashboard)*
   - `0135_finance_ledger.sql`: `payment_schedules` (Deposits + Remaining Balances), `expenses`, `payouts`, `payout_items`, immutable `financial_ledger_entries`, `documents`.
   - Build Owner Refund Approval UI wired to `/api/v1/admin/refunds` (retiring backend-only gap).
   - Build Owner Expenses & Atomic Supplier/Driver Payouts UI (with bank snapshot, transfer ref, WHT, R2 slip).
   - Replace frontend-only `/admin/receipt-maker` with DB-backed Official Receipts & Tax Invoices.
   - Upgrade `/admin` Overview Dashboard to surface all actionable Owner KPIs (pending cost approvals, unconfirmed suppliers, pending dispatch, refund requests, outstanding balances, monthly revenue/expenses/estimated profit, failed integrations/jobs).

### Phase 3 Exit Criteria & Tests
- Full E2E flow: Quote → Deposit Payment → Owner Cost Approval → LINE Group Flex Offer → Concurrent 2-Driver Accept Race (1 wins, 1 rejected) → Post-Assignment 1:1 Details → Balance Payment → Payout Batch → Ledger Reconciliation.
- Critical Scenarios verified: #3 (Owner-only cost approval), #4 (Pre-assignment PII hidden), #5 (Concurrent driver accept race), #6 (Cost edit invalidates approval), #7 (Duplicate payment webhook blocked), #11 (Owner-only refunds & payouts), #12 (LINE webhook signature & allowlist validation), #13 (Driver cross-booking isolation).

---

## Phase 4 — Live Tracking, Itineraries, Customer Experience & Guarded AI Automation

**Goal:** Complete end-to-end live trip tracking, multilingual PDFs, unified CRM, and Owner-audited AI operations automation.

### Workstreams & Ownership
1. **Live Trip Tracking & Driver Web Link Completion** *(Frontend + Backend + Integration)*
   - Wire `watchPosition` GPS streaming (`/api/v1/driver/assignments/:token/location`) and stop declaration UI (`/stop`) into `/driver/trip/[token]` with offline queue resilience.
   - Enforce **separated `passenger_verified` step** (PIN / confirmation UI) prior to `trip_started`.
   - Fix `LiveMap` (`components/trip/trip-view.tsx`) to draw road polyline, target pickup vs dropoff dynamically, and remove `DEMO_MAP_ID`.
2. **Itineraries & Multilingual PDF Documents** *(Backend + Frontend)*
   - Keep itineraries cleanly separated from confirmed bookings; embed Noto Sans Thai + CJK font support into `lib/confirmation-pdf.ts` and `lib/trip-pdf.ts` (matching `lib/receipt-pdf.ts`).
   - Review `messages/th.json` and `messages/zh.json` (`legal.*`, `payment.*`) so static i18n no longer falls back to English.
3. **Unified Customer CRM & Omnichannel Notifications** *(Backend + Owner Dashboard + Integration)*
   - Merge `/admin/crm` + `/admin/users` into a unified Customer CRM with tags, notes, CLV, and full interaction timeline.
   - Consolidate the 5 notification queues into a unified retryable outbox; add WhatsApp Business templates & live number cutover (when Owner approves); add failed-job monitoring in Overview + Integrations Health page.
4. **AI-Assisted Operations (Strictly Guarded)** *(Integration + Owner Dashboard)*
   - Expand AI assistance for multi-day itinerary drafting, route/image understanding, supplier offer collection & comparison, CRM lead scoring, message drafting, and follow-up automation.
   - Wire **every** AI call site (chat, slip OCR, translations, `/add_booking`, `/add_trip`, FB leads) into immutable `ai_activity_log` with booking/customer linkage and human takeover.
   - Automated tests enforcing **Critical Scenario #15**: AI can NEVER approve supplier costs, refunds, payouts, or alter confirmed booking prices.

### Phase 4 Exit Criteria & Tests
- Live GPS → route deviation alert → passenger verification → trip start → evidence photo → completion verified E2E.
- All 15 Critical Test Scenarios green in CI (`ubuntu-24.04` + expanded `windows-latest` + Playwright desktop & phone).

---

## Phase 5 — Future Native Customer Applications (Post-Stability Only)

**Gate:** Begin **ONLY** after the Website, Owner Operations, and `/api/v1` are stable in production and Owner explicitly authorizes native mobile development. **No Dedicated Driver App.**

- **Stack:** React Native + Expo (iOS + Android) consuming the exact same `/api/v1` backend, pricing engine, booking logic, customer auth (`Authorization: Bearer`), and Stripe PaymentSheet.
- **Capabilities:** Customer registration/login (OTP + Apple/Google/LINE OAuth + Biometric unlock), Search & Quote, Vehicle Selection, Multi-leg Booking, Deposit/Balance Payment, My Bookings, Live Trip Tracking, Itinerary & PDF viewer, Receipts, Push Notifications (`push_tokens`), Universal/App Deep Links, App Store & Google Play release.
