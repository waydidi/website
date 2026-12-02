# Waydidi Travel — Target Architecture

**Architecture Style:** Modular Monolith + Shared Versioned API (`/api/v1`)  
**Scope:** Public Website, Customer Booking Platform, Owner Admin Dashboard, LINE Driver Dispatch, External Supplier Workflows, and Future Native Customer Apps (React Native / Expo).  
**Explicit Exclusions Enforced:** No PWA, No Restaurant Reservation System, No Dedicated Driver App, No Internal Staff/Employee Management.

---

## 1. Architectural Principles

1. **Preserve & Evolve, Never Rewrite:** Retain the proven `vinext` (Next.js 16 App Router + React 19) on Cloudflare Workers runtime, existing UI/test assets, and D1 database while fixing schema drift, column limits, and financial gaps.
2. **Single Backend, Single Source of Truth:** All clients—Public Website, Customer Portal, Owner Admin Dashboard, LINE Driver/Supplier webhooks, and future iOS/Android Expo apps—consume the exact same business logic through `/api/v1`. Zero duplicated pricing, booking, or financial rules.
3. **Single-Owner Authority:** Exactly one internal administrator (`Owner`) with mandatory TOTP MFA, recovery codes, login history, and immutable audit logging. External drivers and suppliers interact via LINE Messaging API and narrow, job-scoped links—never internal staff accounts.
4. **Financial & Operational Correctness First:** Integer satang (`*_minor`) everywhere, atomic D1 batches, idempotency keys, append-only financial/audit records protected by DB triggers, and hard Owner approval gates for supplier costs, refunds, and payouts. AI assists—never approves money.
5. **No Premature Infrastructure Churn:** Stay on Cloudflare Workers + D1 + R2 + Durable Objects unless concrete scale triggers justify migration (criteria documented in Section 4).

---

## 2. High-Level System Architecture

```mermaid
flowchart TD
    subgraph Clients["Client Surfaces"]
        WEB["Public Website & Customer Portal (Responsive Web)"]
        ADMIN["Owner Admin Dashboard (19 Modules, Owner-Only)"]
        NATIVE["Future Native Apps (Phase 5: React Native / Expo iOS & Android)"]
        LINE_DRV["External Drivers & Suppliers (LINE Groups / 1:1 / Scoped Web Links)"]
    end

    subgraph Edge["Cloudflare Worker (waydidi-website)"]
        GATE["Edge Security Gate (Headers, CSP, Rate Limit, Auth, Maintenance)"]
        SSR["vinext App Router (SSR / RSC)"]
        API["Shared Versioned API (/api/v1/* + legacy /api/* adapters)"]
        WH["Verified Webhooks (Stripe, LINE Unified, WhatsApp, Telegram Admin)"]
        DO["Durable Objects (NonChat AI Debounce, Future Live Trip WS)"]
        CRON["Scheduled Workers (1m & 5m Automation + Outbox Recovery)"]
    end

    subgraph Domain["Modular Monolith Domain Core (lib/modules/*)"]
        IAM["Identity & Access (Owner / Customer / Driver Token)"]
        PRICING["Pricing & Quotation Engine"]
        BOOKING["Multi-Leg Booking & Itinerary Engine"]
        DISPATCH["Supplier, Cost Approval & LINE Dispatch"]
        FINANCE["Payments, Refunds, Expenses, Payouts & Ledger"]
        TRACK["Trip Tracking, GPS & Evidence"]
        CRM["Customer CRM & Communications"]
        AI["AI Assistant & Guarded Automation"]
        AUDIT["Immutable Audit & AI Activity Logs"]
    end

    subgraph Data["Cloudflare Data & Storage"]
        D1[("Cloudflare D1 (SQLite, FKs ON, Integer Satang)")]
        R2[("Cloudflare R2 (Private Docs, Slips, Evidence, PDFs)")]
    end

    subgraph Ext["External Services"]
        STRIPE["Stripe (Checkout, Refunds, Webhooks)"]
        LINE["LINE Messaging API & LIFF"]
        GMAPS["Google Maps / Places / Routes v2"]
        RESEND["Resend Email"]
        CLAUDE["Anthropic Claude API"]
        WA["WhatsApp Cloud API"]
    end

    WEB --> GATE
    ADMIN --> GATE
    NATIVE --> GATE
    LINE_DRV --> LINE
    LINE_DRV --> GATE

    GATE --> SSR
    GATE --> API
    GATE --> WH

    SSR --> Domain
    API --> Domain
    WH --> Domain
    CRON --> Domain
    DO --> AI

    Domain --> D1
    Domain --> R2
    FINANCE --> STRIPE
    DISPATCH --> LINE
    PRICING --> GMAPS
    TRACK --> GMAPS
    CRM --> RESEND
    CRM --> WA
    AI --> CLAUDE
```

---

## 3. Target Modular Monolith Layout (`lib/modules/`)

Rather than keeping 200+ flat files in `lib/`, new and refactored domain logic is organized into cohesive modules with pure rules separated from D1/network adapters (preserving Waydidi's proven pure-rules testing pattern):

| Module | Responsibilities | Key Existing Assets Reused |
|---|---|---|
| `identity` | Single-Owner auth (PBKDF2, TOTP MFA, backup codes, sessions, login history, suspicious-login alerts), Customer auth (OTP, OAuth, LIFF, mobile Bearer tokens), Driver scoped tokens | `lib/staff-security.ts` (simplified), `lib/customer-auth.ts`, `lib/social-auth.ts`, `lib/liff.ts`, `lib/trip-access.ts` |
| `crm` | Unified Customer + CRM view, notes, tags, lead pipeline, interaction history, lifetime value, retention outbox | `lib/crm.ts`, `lib/crm-rules.ts`, `lib/crm-email-queue.ts` |
| `pricing` | Server-only retail pricing (transfer, hourly, city-pair, tour, multi-stop, multi-day, seasonal, promos, route stops) + **Agency Contract Pricing** (fail-closed if contract missing) | `lib/pricing.ts`, `lib/hourly-area-pricing.ts`, `lib/hourly-city-pricing.ts`, `lib/seasons.ts`, `lib/promo.ts`, `lib/booking-quote-check.ts` |
| `quotations` | Unified multi-vehicle, multi-leg, multi-day quotations with version snapshots, expiry, customer links (`/quote/[token]`), and **direct convert-to-booking/checkout** | `crm_quotes`, `crm_quote_versions`, `ai_quote_drafts` |
| `bookings` | Multi-leg (`N` legs) bookings, per-leg driver/supplier/vehicle/status, passenger manifests, strict confirmation state machine, change history, cancellation workflow | `lib/booking-*.ts`, `lib/journey-legs.ts` (generalized) |
| `suppliers` | Transport suppliers, attraction suppliers, supplier contracts (validity dates & contracted rates), drivers (linked to supplier or independent), first-class `vehicles` fleet registry | `lib/driver-management.ts`, `lib/attractions.ts` |
| `cost-approvals` | Immutable supplier cost proposals, **Owner-only approval**, automatic invalidation on cost edit, strict separation of `cost_approved` / `supplier_accepted` / `customer_confirmed` | New module consolidating `booking_costs`, `journey_costs`, `telegram_driver_leg_costs` |
| `dispatch` | **LINE Messaging API driver dispatch** (Flex job offer card, PII redaction pre-assignment, atomic D1 claim lock, configurable timeout default 2h, escalation/re-offer, post-assignment full sheet, lifecycle notices) | Blueprint from `lib/telegram/driver-group.ts` + `lib/assignment-service.ts` |
| `finance` | Deposits & remaining balances, Stripe + PromptPay slip verification (Owner-reviewed only), atomic cash collection, Owner-approved refunds, expenses, supplier/driver payouts, immutable receipts/tax invoices, **append-only Financial Ledger** | `lib/payments/*`, `lib/stripe-finance.ts`, `lib/cash-collection.ts`, `lib/refunds.ts`, `lib/receipt-db.ts`, `lib/receipt-pdf.ts` |
| `tracking` | Live driver GPS ingestion (`/api/v1/driver/location`), stop declarations, **separated passenger verification vs trip-start**, route deviation alerts, timestamped evidence photos, customer live map with polyline + ETA | `lib/route-deviation.ts`, `lib/trip-evidence.ts`, `lib/driver-step-queue.ts` |
| `itineraries` | Multi-day itinerary builder (separate from confirmed booking data), conflict detection, opening hours, buffer time, map polyline, gallery, **Thai/Chinese/English PDF export** | `lib/trip-plan.ts`, `lib/smart-trips.ts`, `lib/trip-pdf.ts` (upgraded with Noto Sans Thai/CJK) |
| `documents` | Unified private document registry (quotations, confirmations, receipts, tax invoices, itinerary PDFs, supplier/driver docs, trip evidence) stored in **Cloudflare R2** with strict ownership checks | `lib/file-store.ts`, `lib/receipt-pdf.ts`, `lib/confirmation-pdf.ts` |
| `notifications` | Unified outbound notification outbox across Email (Resend), LINE, WhatsApp (with templates), and future Mobile Push, with exponential retry and Owner Delivery Reviews | `lib/email.ts`, `lib/operations-automation.ts`, `lib/delivery-review-db.ts` |
| `ai-ops` | Guarded AI assistant (quoting, itinerary drafting, image understanding, CRM drafting, supplier offer collection) with hard prohibitions on financial approvals and mandatory logging to `ai_activity_log` | `lib/cee/*`, `lib/sales-ai/*`, `NonChat` DO |
| `audit` | Unified append-only `audit_logs` (auth, settings, finance, bookings, suppliers, PII reveals) with DB immutability triggers and Owner Audit Log viewer | `lib/sensitive-access.ts` (extended) |

---

## 4. Infrastructure & Technology Decisions

### 4.1 Database: Stay on Cloudflare D1 vs. PostgreSQL / Neon
- **Decision: Preserve Cloudflare D1 for Phases 1–4.**
- **Rationale:** The entire production codebase, 161 Miniflare integration tests, Smart Placement latency profile, and zero-ops Cloudflare Workers Builds workflow already run cleanly on D1. Migrating to Postgres/Neon right now would burn months rewriting 192 tables and raw SQL queries with zero customer value.
- **Prerequisites to Make D1 Rock-Solid:**
  1. Refactor beyond `bookings`'s 100-column cap via normalized `booking_legs` and `booking_passengers`.
  2. Enable `PRAGMA foreign_keys = ON` and add missing FKs + immutability triggers.
  3. Move binary blobs out of D1 `stored_file_parts` into **Cloudflare R2**.
  4. Consolidate Drizzle schema + automated D1 migrations (eliminating 3-way drift).
- **Objective Triggers to Re-evaluate PostgreSQL / Neon Later:**
  - Single-DB size approaching D1's 10 GB limit (unlikely once blobs move to R2).
  - Sustained write contention exceeding single-primary SQLite throughput (>500 concurrent writes/sec).
  - Multi-region active-active write requirements during Southeast Asia expansion.

### 4.2 Object Storage: Enable Cloudflare R2 in Production
- **Decision: Enable R2 (`WAYDIDI_BUCKET`) in Staging and Production** (Phase 1).
- Eliminates 900 KB D1 chunking in `stored_file_parts`, unlocks background confirmation PDF caching (`lib/booking-fulfillment.ts:67`), prevents D1 size bloat from driver evidence photos and payment slips, and supports lifecycle retention rules.

### 4.3 Background Processing & Real-Time Tracking
- **Near-term (Phases 1–3):** Standardize the 5 ad-hoc outbox tables into a unified `notification_jobs` / `workflow_runs` outbox processed by the existing 1m & 5m Cron triggers with atomic claim leases and exponential backoff. Add **Cloudflare Queues** only if cron batch execution approaches the Worker CPU/duration limit.
- **Live Tracking (Phase 4):** Start with polling `/api/v1/trips/:ref/live` (5–10s interval) fed by driver web `watchPosition` POSTs to `/api/v1/driver/location`. Upgrade to a dedicated **`TripTrackDO` Durable Object** with WebSocket fan-out only when concurrent active trips exceed polling efficiency.

### 4.4 LINE Driver Dispatch Architecture (No Dedicated Driver App)

```mermaid
sequenceDiagram
    participant Owner as Owner Dashboard
    participant API as Waydidi Backend (/api/v1)
    participant DB as Cloudflare D1
    participant LINE as LINE Messaging API
    participant Group as Authorized LINE Driver Group
    participant Drv as Selected Driver (1:1 LINE + Web Link)

    Owner->>API: 1. Approve exact Supplier/Driver Cost
    API->>DB: Write immutable supplier_cost_approvals (status=approved)
    API->>DB: Create line_job_offers (status=open, expires_at=+2h)
    API->>LINE: Send Flex Job Offer Card (NO customer PII/phone/exact address)
    LINE->>Group: Deliver Flex Card (Accept / Reject postbacks)
    Drv->>LINE: Tap Accept (postback)
    LINE->>API: Webhook POST (verified X-Line-Signature)
    API->>DB: Verify authorized LINE user & group + Atomic UPDATE WHERE status='open'
    alt First valid acceptance wins
        API->>DB: Assign driver to leg (supplier_accepted=true) + Audit Log
        API->>LINE: Notify group: Job taken / no longer available
        API->>LINE: Send 1:1 full job sheet + scoped /driver/trip/{token} link to winning driver
    else Already taken or expired
        API->>LINE: Reply privately: Job no longer available
    end
```

- **Webhook Consolidation:** Resolve the current conflict between `/api/webhooks/line` and `/api/integrations/line/webhook` by either:
  - **Option A (Recommended):** Two separate LINE Official Accounts—`Customer OA` (1:1 customer chat + LIFF) and `Operations/Driver OA` (driver dispatch groups + 1:1 driver job sheets), with separate secrets (`LINE_CUSTOMER_CHANNEL_SECRET`, `LINE_DRIVER_CHANNEL_SECRET`), OR
  - **Option B:** One unified webhook router `/api/v1/webhooks/line` dispatching by `source.type` (`group`/`room` vs `user`) and allowlisted driver/group IDs.

---

## 5. Future Native Customer Application Readiness (Phase 5)

Native iOS & Android apps (React Native + Expo) are **excluded from Phases 1–4**, but `/api/v1` is designed from Phase 1 to support them cleanly:

1. **Dual Auth Transport:** Every `/api/v1/customer/*` endpoint accepts either `HttpOnly` web session cookies **or** `Authorization: Bearer <token>` (opaque hashed token in `customer_sessions`, with refresh/revocation support).
2. **No HTML/RSC Coupling:** All customer booking, quoting, payment intent creation, My Bookings, tracking, itinerary, and receipt download operations expose pure JSON DTOs under `/api/v1`.
3. **Stripe Mobile SDK Compatibility:** `/api/v1/payments/checkout` supports both `mode: "embedded_web"` (Stripe Embedded Checkout) and future `mode: "payment_sheet"` (Stripe PaymentIntent + Ephemeral Key for React Native).
4. **Device & Push Placeholders:** Customer session model leaves room for `device_platform` (`web`/`ios`/`android`) and `push_tokens` in Phase 5 without schema redesign.
5. **Deep Links:** Stable canonical URLs (`/booking/:ref`, `/quote/:token`, `/trip/:ref`, `/itinerary/:token`) map 1:1 to future Universal Links / App Links.

---

## 6. Owner Admin Dashboard Information Architecture (19 Modules)

The Owner Dashboard consolidates the currently scattered 40+ admin routes into a clean, single-owner navigation structure without any staff management or RBAC clutter:

1. **Overview** (actionable ops queue: pending cost approvals, unconfirmed suppliers, pending driver assignments, refund requests, outstanding balances, monthly revenue/expenses/estimated profit, failed integrations/jobs)
2. **Bookings** (multi-leg management, search/pagination beyond 100 rows, timeline)
3. **Quotations** (dedicated workspace for multi-vehicle, versioned, multi-day quotes & AI drafts)
4. **Customer CRM** (unified view merging `customers` + `crm_contacts`, notes, tags, CLV, interaction history)
5. **Suppliers** (transport suppliers, contracts, service areas, rate cards, attraction suppliers)
6. **Drivers** (profiles, LINE identity link, docs, performance, availability)
7. **Vehicles** (first-class fleet registry, classes, capacity, compliance expiry)
8. **Supplier Cost Approval** (dedicated Owner approval queue with margin preview & revision history)
9. **Dispatch Center** (promoted into main sidebar: LINE job offers, active assignments, live GPS, exceptions, evidence review)
10. **Payments** (deposits, balances, Stripe reconciliation, bank slip review, cash receipts)
11. **Refund Approval** (dedicated Owner UI backed by existing `/api/admin/refunds` engine)
12. **Supplier Payouts** (atomic payout batches for drivers & suppliers with receipts & WHT)
13. **Receipts** (DB-persisted official receipts & tax invoices; retires unpersisted `window.print()` maker)
14. **Itineraries** (multi-day smart trips, packages, attractions, route stops)
15. **Reports** (ledger-backed P&L, revenue vs expenses, outstanding balances, funnel, exports)
16. **AI Activity Log** (all AI call sites, cost telemetry, approval status, human takeover)
17. **System Settings** (Owner security: password change, MFA recovery codes, sessions, login history; dispatch timeout; business settings; maintenance mode)
18. **Integrations** (unified health & webhook config for LINE, Stripe, Google Maps, Resend, WhatsApp, Telegram)
19. **Audit Logs** (unified immutable system-wide audit viewer including PII reveals)
