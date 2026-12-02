# Waydidi Travel — Current System Technical Audit (Stage 0)

**Repository:** `https://github.com/waydidi/website` (`main` @ `55de7ad`)  
**Audit Date:** 2026-12-02  
**Audit Mode:** Strictly read-only (zero application files, database tables, or migrations modified; zero secret values exposed).

---

## 1. Executive Summary

Waydidi Travel is **not** an early prototype—it is a substantial, actively deployed production codebase built on **vinext (Next.js 16.2.6 / React 19.2.6) running on Cloudflare Workers** with **Cloudflare D1 (SQLite)**, **Durable Objects**, **184 API routes**, **55 public/customer/agency/driver pages**, **40+ admin pages**, **192 database tables**, **161 automated test files**, and **56 Playwright E2E specs**.

However, the audit uncovered **major architectural, operational, financial, and business-model divergences** between the current repository and Waydidi's Single-Owner Master Platform Direction:

1. **Single-Owner Model Conflict:** The admin system is built around **5 internal staff roles** (`owner`, `operations`, `finance`, `editor`, `support`), multi-staff account creation (`/admin/staff`), multi-user Telegram admin teams (`telegram_admins`), multi-staff chat assignment, plus **three external multi-org/partner ecosystems** (B2B Travel Agencies with multi-user `agency_members`, QR Storefronts, and Affiliates).
2. **Excluded Feature Present (PWA):** A Progressive Web App (`public/manifest.webmanifest`, `public/sw.js`, `public/offline.html`, `components/pwa/pwa-provider.tsx`) is **live in `app/layout.tsx`** despite the Master Prompt's strict "No PWA" exclusion. (Restaurant Reservations and Dedicated Driver App are confirmed absent.)
3. **LINE Driver Dispatch Missing (Telegram Used Instead):** Driver job offers, atomic claiming, onboarding, return-leg offers, and evidence flows are thoroughly built on **Telegram** (`lib/telegram/driver-group.ts`), while **LINE Messaging API** has **zero driver dispatch** and suffers from **two conflicting webhook routes** sharing one `LINE_CHANNEL_SECRET`.
4. **Disconnected Live GPS & Bypassed Passenger Verification:** Backend endpoints `/api/driver/location` and `/api/driver/stop` have **zero frontend callers** in `/driver/trip/[token]`, starving the live map, ETA, route deviation, and stop alerts. `passenger_verified` PIN checking is bypassed (`standby -> trip_started` directly).
5. **Critical Database & Financial Debt:**
   - `bookings` has hit Cloudflare D1's hard **100-column limit** (`100/100`).
   - **3-way schema drift**: `db/schema.ts` (113 tables) misses **79** of **192** total tables and **41** columns; `drizzle/meta/_journal.json` stopped at migration `0055`; duplicate migration numbers exist (`0125`, `0127`); 4 `post_helper_*` tables and 6 `affiliates` columns exist only in runtime DDL.
   - **Float write bug** in `lib/cash-collection.ts:18` writes `SUM(amount_minor)/100.0` (REAL) into `bookings.amount_paid` (`INTEGER`); `app/api/checkout/route.ts:382,455` divides satang by `100` into float THB when `CANCELLATION_OPTIONS=1`.
   - **3 conflicting driver cost tables** (`booking_costs`, `journey_costs`, `telegram_driver_leg_costs`), **no formal Supplier Cost Approval workflow**, **no transport supplier or vehicle fleet tables**, **no double-entry financial ledger**, **no payout table** (`markWeekPaid` updates rows in a non-atomic `for` loop), and **no online deposit/balance split**.
   - **Production R2 is disabled** (`vite.config.ts:20-26`); binary uploads chunk into D1 `stored_file_parts`, while `lib/booking-fulfillment.ts:67` returns `pending_configuration` when `env.BUCKET` is absent.
   - **`PRAGMA foreign_keys` is never enabled** anywhere in the repo; only 39/188 migration tables declare `REFERENCES`.

---

## 2. Classification Key

Every system and feature below is classified strictly per audit rules:
- **Implemented and verified working** — End-to-end code verified across UI, API, DB, and/or tests.
- **Implemented but incomplete** — Real code exists, but missing required flows, edge-case guards, or UI/backend wiring.
- **Frontend only** — UI exists without backend persistence or API calls.
- **Backend only** — API/DB logic exists with zero UI callers.
- **Mock data** — Static mockups, sample data, or test-mode stubs only.
- **Configured but not connected** — Code/config exists, gated OFF by default or unbound in production.
- **Missing** — Does not exist in the repository.
- **Unknown / cannot verify** — Cannot be determined solely from repository inspection (e.g., live Cloudflare dashboard secrets/flags).

---

## 3. Technology Stack, Hosting & Tooling Audit

| Component | Current Implementation | Status | Evidence |
|---|---|---|---|
| **Frontend Framework** | Next.js `16.2.6` (App Router), React `19.2.6`, TypeScript `5.9.3` (`strict: true`), Tailwind CSS `4.2.1`, shadcn/ui (`63` components in `components/ui/`) | Implemented and verified working | `package.json:40,45,72,74`, `tsconfig.json:7`, `components.json:1-21`, `app/globals.css:1-590` |
| **Backend / Edge Runtime** | `vinext` `0.0.50` + Vite `8.0.13` + `@cloudflare/vite-plugin` `1.37.1` + Wrangler `4.92.0` on Cloudflare Worker `waydidi-website` (`nodejs_compat`, Smart Placement) | Implemented and verified working | `vite.config.ts:8-56`, `worker/index.ts:1-233`, `package.json:59,75-77` |
| **Database** | Cloudflare D1 (`waydidi-website-db`, binding `DB`), Drizzle ORM `0.45.2` + raw SQL (`env.DB.prepare`) | Implemented but incomplete (heavy schema drift) | `vite.config.ts:12-13,42-50`, `db/index.ts:1-13`, `db/schema.ts` (113 tables) vs `drizzle/*.sql` (188 tables) + runtime DDL (4 extra tables) |
| **Object Storage** | Cloudflare R2 (`BUCKET`) | Configured but not connected (production) / Fallback working | `vite.config.ts:20-26,54-55` (R2 omitted on `build` unless `R2_BUCKET_NAME` set); `lib/file-store.ts:4-37` chunks 900 KB parts into D1 `stored_file_parts`. `lib/booking-fulfillment.ts:67` & `lib/confirmation-refresh.ts:16` bypass `file-store.ts` and degrade if `!env.BUCKET`. |
| **Durable Objects** | `NonChat` (`NON_AGENT`, SQLite-backed `non-chat-v1`) for 5s chat debounce & async AI replies | Implemented and verified working | `vite.config.ts:52-53`, `worker/index.ts:22-32`, `lib/cee/schedule.ts:11-29` |
| **Background Jobs / Crons** | Two Cloudflare Cron triggers (`* * * * *` and `*/5 * * * *`) + 5 separate D1 outbox/queue tables (no Cloudflare Queues) | Implemented and verified working | `vite.config.ts:41`, `worker/index.ts:169-207`, `lib/operations-automation.ts:152-223` |
| **API Architecture** | **184** unversioned App Router route handlers (`182` in `app/api/**`, `1` `.well-known/mcp.json`, `1` `app/mcp/route.ts`). **Zero `/api/v1` routes.** | Implemented but incomplete (no `/api/v1` versioning) | `app/api/**`, `app/.well-known/mcp.json/route.ts`, `app/mcp/route.ts` |
| **Hosting & Deployment** | GitHub `main` deploys directly to production (`https://waydidi.com`) via Cloudflare Workers Builds. No staging environment or automated D1 migration step in CI. | Implemented but incomplete (no staging/migration pipeline) | `AGENTS.md:7,26`, `vite.config.ts:6-13`, `.github/workflows/ci.yml` |
| **Testing & CI** | 161 files in `tests/` (156 top-level `*.test.mjs` using Node test runner + Miniflare D1), 56 files in `e2e/` (53 Playwright specs + axe-core WCAG 2.1 AA). CI runs `ubuntu-24.04` checks + E2E + partial `windows-latest` subset (4 unit tests). | Implemented and verified working (minor CI blind spots) | `.github/workflows/ci.yml`, `playwright.config.ts:1-38`, `scripts/run.mjs:76` (`tests/browser/mobile-scroll.test.mjs` excluded by non-recursive `readdir`) |
| **Internationalization** | Dual layer: static dictionaries (`messages/{en,th,zh}.json`, 440 keys each) + AI DOM translator (12 languages via `/api/translate` + D1 cache). | Implemented but incomplete | `messages/{en,th,zh}.json` (0/440 `th`/`zh` keys marked `"reviewed"`, causing `legal.*` & `payment.*` fallback to English per `lib/i18n.ts:24-36`); `PUBLIC_LANGUAGE_URLS=0` default (`.env.example:16`). |
| **Browser Extension** | Internal Chrome/Edge MV3 extension (`extensions/fb-leads`, v1.8.1) scraping FB travel groups + semi-automated reply queue. | Implemented and verified working (feature-flagged OFF) | `extensions/fb-leads/manifest.json`, `.env.example:111-123` (`FB_LEADS_ENABLED` off by default) |

---

## 4. Excluded Features Verification

| Excluded Scope | Status | Evidence & Action Needed |
|---|---|---|
| **No PWA** | **Implemented but incomplete (POLICY VIOLATION)** | `public/manifest.webmanifest:1-22`, `public/sw.js:1-47`, `public/offline.html:1-39`, `public/_headers:1-16`, `app/layout.tsx:10,55-59,75`, `components/pwa/pwa-provider.tsx:18-59` actively register `/sw.js` in production. `components/pwa/pwa-install.tsx` is orphaned (never imported), masked by a false-positive assertion in `tests/pwa-production.test.mjs:19`. **Requires Owner approval to safely decommission (unregister SW first).** |
| **No Restaurant Reservations** | **Missing (COMPLIANT)** | Zero restaurant booking routes, tables, or UI. `"restaurant"` appears only as place taxonomy (`lib/place-taxonomy.ts:5,14`), informational meal stops in Trip Planner (`components/trip-planner/attractions-workspace.tsx:320`), AI recommendations (`lib/cee/bot.ts:60`), and partner voucher copy (`lib/reward-rules.ts:21`). |
| **No Dedicated Driver App** | **Missing (COMPLIANT)** | Zero React Native/Expo/Flutter/native driver projects. Drivers receive per-job tokenized mobile web links (`/driver/trip/[token]`) plus Telegram driver group offers (`app/drivers/page.tsx:176`). Note stale `drivers/portal` path reference in `lib/maintenance-paths.ts:8` & `lib/site-languages.ts:27`. |

---

## 5. Website & Customer Booking Platform Audit

### 5.1 Public Website & Customer Screens
| Area / Screen | Routes / Files | Status | Evidence & Findings |
|---|---|---|---|
| **Homepage & Search** | `app/page.tsx`, `app/reservation/page.tsx`, `components/home/home-page.tsx` | Implemented and verified working (with dev banner) | Live `BookingFlow` (`/api/fare-quote`, `/api/hourly-quote`, `/api/ride-search`, `/api/checkout`). **Caveat:** `home-page.tsx:33-36` still renders `<DevNotice />` telling visitors online booking is not ready yet. |
| **Service & SEO Landing Pages** | `app/airport-transfer/page.tsx`, `app/[slug]/page.tsx`, `app/destinations/**`, `app/transfers/**`, `app/blog/**`, `app/trips/**` | Implemented / Feature-flagged | `/airport-transfer`, `/destinations/*`, `/blog/*`, `/trips/*` work live. `/transfers`, `/transfers/[slug]`, `/transfers/city/[city]` return `404` unless `TRANSFER_ROUTE_PAGES=1` (`lib/transfer-routes-server.ts:5`). |
| **Pricing Engine (Retail)** | `lib/pricing.ts`, `lib/hourly-area-pricing.ts`, `lib/hourly-city-pricing.ts`, `lib/seasons.ts`, `lib/promo.ts`, `lib/route-stops.ts`, `lib/booking-quote-check.ts`, `app/api/checkout/route.ts` | Implemented and verified working (with float & B2B gaps) | Server-side Google Places + Routes v2 + polygon matching + 30-min quote TTL + checkout re-validation prevents frontend price tampering. **Gaps:** (1) `CANCELLATION_OPTIONS=1` creates float THB in `checkout/route.ts:382,455`; (2) **Zero agency contract pricing**—signed-in agencies silently receive direct retail rates (`lib/crm.ts:110` only has free-text `rate_notes`). |
| **Quotation Management** | `app/quote/[token]/page.tsx`, `lib/crm.ts`, `lib/sales-ai/quote-drafts.ts`, `app/api/multi-city-requests/route.ts`, `app/api/hourly-requests/route.ts` | Implemented but incomplete | Fragmented across 4 mechanisms (`fare_quotes`/`hourly_quotes`, `crm_quotes`, `ai_quote_drafts`, `smart_trips`). `crm_quotes` supports versioning & expiry, but **single vehicle only** and accepting redirects to manual `/f/[token]` form (no direct booking/payment conversion). `SALES_AI_QUOTE_APPROVAL` and `MULTI_CITY_REQUESTS` default OFF. |
| **Booking Creation & Checkout** | `app/api/checkout/route.ts`, `app/pay/[reference]/page.tsx`, `app/booking/confirmation/[reference]/page.tsx`, `lib/booking-fulfillment.ts` | Implemented and verified working (Stripe + Cash) | Embedded Stripe Checkout + cash booking + atomic confirmation gate on online checkout. **Gaps:** (1) No online deposit/remaining balance split (always charges 100%); (2) `lib/manual-booking.ts:110` marks `transfer`/`waiting` manual bookings `status="confirmed"` before payment; (3) `app/api/admin/bookings/[ref]/confirmation/route.ts:18-54` allows sending Confirmation PDF without checking `status === 'confirmed'`. |
| **Chat Payment Link (`/chat-pay/[id]`)** | `app/chat-pay/[id]/page.tsx`, `app/api/chat-pay/[id]/route.ts`, `lib/chat-pay.ts`, `lib/payments/payso-provider.ts` | Mock data / Stub | `paysoCheckoutUrl()` returns `null` (`lib/chat-pay.ts:83-86`); `payso-provider.ts` throws `PAYSO_NOT_CONFIGURED`. Only works with fake `PAYSO_TEST_MODE=1`. |
| **Multi-Leg Bookings** | `lib/journey-legs.ts`, `db/schema.ts:636,1303`, `lib/trip-booking.ts` | Implemented but incomplete (2-leg cap) | Hardcoded `JourneyLeg = "outbound" | "return"` (`CHECK(leg IN ('outbound','return'))`). Cannot book 3+ legs (multi-city is manual form text only). Multi-day Smart Trips collapse into 1 booking row with no per-day legs. Single `vehicle` column per booking; no supplier per leg. |
| **Customer Account & My Bookings** | `app/account/**` (12 pages), `app/liff/**` (2 pages), `app/api/account/**` (22 routes), `lib/customer-auth.ts`, `lib/social-auth.ts` | Implemented and verified working | Strong Email OTP, Google/Apple/LINE/Facebook OAuth, LINE LIFF, strict `ownedBy()` isolation, encrypted tax billing profiles, saved places/passengers, loyalty/tiers/coupons/gifts, receipts, bank slip upload. **Minor gaps:** `/booking/manage` Cancel tab is `mailto:`-only (`booking-lookup.tsx:485-504`); `driverStatuses()` (`lib/customer-auth.ts:104-109`) only queries `outbound` leg; stepper bug on `app/account/trips/[reference]/page.tsx:23-30`. |
| **Trip Tracking & Live Map** | `app/trip/[reference]/page.tsx`, `components/trip/trip-view.tsx`, `app/driver/trip/[token]/trip-client.tsx`, `app/api/driver/location/route.ts`, `app/api/driver/stop/route.ts` | **Backend only / Disconnected E2E** | `/api/driver/location` and `/api/driver/stop` have **ZERO frontend callers**. Driver web portal never streams GPS or stop declarations, starving customer live map, ETA, route deviation, and stop alerts. `passenger_verified` PIN check is bypassed (`lib/trip-rules.ts:21-28` goes `standby -> trip_started`). `LiveMap` (`trip-view.tsx:310,338`) hardcodes `dropoffPoint` and `DEMO_MAP_ID` with no road polyline. `assignDriver()` exposes driver details to customers before driver acceptance (`driver_offers` is unused). |
| **Itinerary Management** | `app/itinerary/[token]/page.tsx`, `app/trips/**`, `lib/trip-plan.ts`, `lib/smart-trips.ts`, `lib/trip-pdf.ts` | Implemented and verified working (PDF Thai/ZH bug) | Pure conflict-detection engine, multi-day grouping, frozen `smart_trip_versions`, direct Stripe checkout, SSRF-hardened image fetch. **Gap:** `lib/trip-pdf.ts:15` and `lib/confirmation-pdf.ts:32-42` use Helvetica only and strip all Thai/Chinese characters via `latin()` (unlike `lib/receipt-pdf.ts` which embeds Noto Sans Thai). |
| **Help, FAQ & Legal** | `app/help/page.tsx`, `app/privacy/`, `app/terms/`, `app/refund-policy/`, `app/data-deletion/` | Frontend only / Static content | Static pages; Help WhatsApp/Phone links appear only when `WAYDIDI_WHATSAPP_NUMBER` / `WAYDIDI_SUPPORT_PHONE` are set. |

---

## 6. Owner Admin System Audit (vs. 19 Required Modules)

| # | Required Owner Module | Current Route(s) & Code | Status | Evidence & Gaps |
|---|---|---|---|---|
| 1 | **Overview Dashboard** | `/admin` (`app/admin/page.tsx`, `lib/admin-overview.ts`) | Implemented but incomplete | Shows today/7d/30d revenue, cash due, upcoming rides. Missing pending supplier cost approvals, refund requests, monthly expenses/profit, failed integrations, automation errors. |
| 2 | **Booking Management** | `/admin/bookings` (`app/admin/bookings/page.tsx`) | Implemented and verified working | Full transfer/hourly/tour views, list/cards/calendar/board, bin/restore, manual booking, forms, driver assign. Hard `.limit(100)` pagination cap (`page.tsx:64`). |
| 3 | **Quotation Management** | Embedded in `/admin/crm` (`view=quotes`) + Telegram `ai_quote_drafts` | Implemented but incomplete | Fragmented; no dedicated quotations module; CRM quotes single-vehicle only. |
| 4 | **Customer CRM** | `/admin/crm` + `/admin/users` | Implemented but incomplete | Real pipeline, contacts, leads, tasks, retention, email outbox, CSV export. Split across `crm_contacts` vs `customers` (`/admin/users`); **no customer tags table**. |
| 5 | **Supplier Management** | `/admin/suppliers` (`app/api/admin/suppliers/route.ts`) | Implemented but incomplete | **Attraction contact book only** (`kind='attraction'`). **Zero transport/fleet supplier entity, contracts, rates, or SLAs.** |
| 6 | **Driver Management** | `/admin/drivers` (+ `/admin/driver-applications`) | Implemented and verified working | Driver CRUD, docs/KYC images, encrypted bank accounts, applications. Conflates vehicle fields onto driver row; lacks `supplier_id`. |
| 7 | **Vehicle Management** | None (`lib/vehicles.ts:6-11` hardcoded 4 classes) | **Missing** | No `vehicles` DB table, no fleet inventory, no admin CRUD UI, no insurance/inspection tracking. |
| 8 | **Supplier Cost Approval** | `app/api/admin/driver-costs/route.ts` (unused), `update_leg_cost` in `payments-workspace.tsx` | **Missing / Backend only** | Zero formal approval workflow, zero cost snapshot/history, zero invalidation on cost edit, zero separation of Cost Approved / Supplier Accepted / Customer Confirmed. `driver-costs/route.ts:30-35` has dead code and zero UI callers. |
| 9 | **Dispatch Center** | `/admin/operations`, `/admin/calendar`, `/admin/trips/live` | Implemented but incomplete | `/admin/operations` (`operations-workspace.tsx`) is DB-backed with inbox/evidence/exceptions, **but unlinked from `AdminShell` sidebar** (`components/admin-shell.tsx:100-142`) and `SHOW_DETAIL_PANEL=false` (`L32`). |
| 10 | **Payment Management** | `/admin/financials#payments` (`payments-workspace.tsx`, `payment-slips-review.tsx`, `payment-review-workspace.tsx`) | Implemented and verified working | Stripe reconcile, cash receipts, overtime charges, bank slip OCR/review, discrepancy review. |
| 11 | **Refund Approval** | `app/api/admin/refunds/route.ts` + badge in `bookings/page.tsx:137` | **Backend only** | Full refund backend exists, but **zero admin UI callers** invoke `/api/admin/refunds` (only Telegram cancellation buttons exist). |
| 12 | **Supplier Payouts** | `/admin/reports?tab=payouts` (`lib/reports.ts:143-155`) | Implemented but incomplete | Driver weekly payout marking only (non-atomic `for` loop, drops `payment_reference`/`paid_at` on `journey_costs`, ignores `telegram_driver_leg_costs`). No supplier payout table or WHT tracking. |
| 13 | **Receipt Management** | `GET /api/admin/payments/[ref]/receipt` + `/admin/receipt-maker` | Implemented / **Frontend only** | Automated booking receipt PDFs work (with Thai font). `/admin/receipt-maker` (`receipt-maker.tsx:1-38`) is **frontend-only `window.print()`** with zero DB persistence. |
| 14 | **Itinerary Management** | `/admin/trips/**`, `/admin/attractions`, `/admin/route-stops` | Implemented and verified working | Multi-day smart trip builder, packages, attractions catalog, route stops, versioning. |
| 15 | **Reports** | `/admin/reports` & `/admin/financials#reports` | Implemented and verified working | Revenue, driver payouts, discounts, booking funnel, web monitoring, CSV exports. Missing expense/profit P&L ledger. |
| 16 | **AI Activity Log** | `/admin/ai-activity` (`app/api/admin/ai-activity/route.ts`) | Implemented and verified working | Owner-only append-only redacted log with USD cost tracking. Missing coverage for slip OCR, translations, `/add_booking`, `/add_trip`, and FB leads. |
| 17 | **System Settings** | `/admin/settings`, `/admin/profile` | Implemented but incomplete | Only Maintenance toggle is editable. No owner password change, MFA backup codes, session list/revoke, or configurable operational settings (e.g., dispatch timeout). |
| 18 | **Integrations** | Read-only env flags in `/admin/settings` + `/admin/chat?tab=telegram\|cee` | Implemented but incomplete | Fragmented; mostly read-only status indicators; no unified integration health/webhook status panel. |
| 19 | **Audit Logs** | `sensitive_access_log` (no UI), `pricing_audit`, `booking_events` | **Missing** | No unified immutable `audit_logs` table or Admin Audit Log UI. Most admin mutations only emit ephemeral `console.info(...)`. |

---

## 7. External Integrations & AI Operations Audit

| Integration | Status | Evidence & Key Findings |
|---|---|---|
| **LINE Messaging API & LIFF** | Implemented but incomplete (**No Driver Dispatch**) | **Conflict:** Two webhooks (`app/api/webhooks/line/route.ts` for admin forms/trip-complete to `LINE_ADMIN_TARGET_ID` vs `app/api/integrations/line/webhook/route.ts` for 1:1 customer chat) share the same `LINE_CHANNEL_SECRET`, yet LINE allows only ONE webhook URL per channel. Both verify HMAC `x-line-signature`. LIFF (`app/liff`, `lib/liff.ts`) works for customer login. **Zero LINE driver dispatch**, zero LINE driver/group allowlists, zero driver Flex job offers. |
| **Telegram** | Implemented and verified working | Production-grade driver dispatch (`lib/telegram/driver-group.ts`, atomic claim lock, 30m hold + reopen cron, South group split, return leg offers, 3-photo album outbox), daily jobs (`07:00`/`18:00` BKK), `/add_booking`, `/add_trip`, `/ask` read-only RBAC AI, owner quote approvals (`sq_*`). |
| **WhatsApp (Meta Cloud API)** | Configured but not connected (Sandbox) | Webhook `x-hub-signature-256` verified (`app/api/integrations/whatsapp/webhook/route.ts`); 24h window enforced; **no template messages**, **no media download/outbound media**, still on Meta test number (`docs/sales-intelligence/status.md`). Minor: `GET` verify_token uses `===` instead of `constantTimeEqual`. |
| **Google Maps / Places / Routes** | Implemented and verified working | Browser Places Autocomplete (`lib/google-places.ts`), Server Places text search + HMAC photo proxy (`/api/places/photo`), Routes v2 traffic (`app/api/route-traffic/route.ts`, 30m cache), polyline deviation (`lib/route-deviation.ts`). |
| **Stripe & Payments** | Implemented and verified working | Embedded Checkout, `stripe-signature` HMAC + 300s tolerance, atomic `payment_provider_events` idempotency, finance reconciliation (`lib/stripe-finance.ts`), atomic cash batches (`lib/cash-collection.ts` — fix `/100.0` float bug!). **No online deposit/balance split.** Pay Solutions (`payso`) is a **stub**. |
| **Email (Resend)** | Implemented and verified working | Direct Resend REST API (`lib/email.ts`) with `Idempotency-Key`, strict outcome classification, durable retry queues (`booking_deliveries`, `booking_notifications`, `crm_outbox`). |
| **PDF Generation (`pdf-lib`)** | Implemented but incomplete | Receipts (`lib/receipt-pdf.ts`) embed Noto Sans Thai (`@pdf-lib/fontkit`) with full Thai support. Confirmations (`lib/confirmation-pdf.ts:32-42`) & Trip Itineraries (`lib/trip-pdf.ts:14-15`) use Helvetica only and **strip all Thai/Chinese text**. |
| **Object Storage (R2)** | Configured but not connected (prod) | Unbound in production (`vite.config.ts:20-26`); private uploads fall back to D1 `stored_file_parts`; confirmation PDF caching fails to `pending_configuration`. |
| **AI Operations** | Implemented and verified working (with 2 policy risks) | Customer assistant (`NonChat` DO + `lib/cee/bot.ts`, server-priced tools), Owner-only Telegram quote approval (`SALES_AI_QUOTE_APPROVAL`, off by default), Read-only Telegram Team AI, Writing Assistant, Read-only MCP (`MCP_PUBLIC=0`). **Risks:** (1) `WAYDIDI_SLIP_AUTO_APPROVE=1` allows AI OCR + rules to auto-post cash receipts (conflicts with Master Prompt AI finance restriction—must remain OFF); (2) `lib/payment-slip-ocr.ts:8` hardcodes `SLIP_OCR_MODEL = "claude-opus-5-5"` and bypasses `ai_activity_log`. |

---

## 8. Authentication, Single-Owner Alignment & Unnecessary Staff/Multi-Org Structures

### 8.1 Does Current Authentication Match the Single-Owner Model?
**No.** Current admin authentication (`lib/staff-security.ts`, `drizzle/0059_staff_security.sql`, `worker/index.ts:68-86`) is built as a **5-role multi-staff RBAC platform**:
- **Roles:** `owner`, `operations`, `finance`, `editor`, `support`.
- **Strengths to preserve:** PBKDF2-SHA256 (100k iterations), mandatory AES-256-GCM encrypted TOTP MFA with anti-replay (`last_totp_step`), hashed opaque session cookies (`HttpOnly; Secure; SameSite=Strict`), Worker-edge auth gate, CSRF `sameOrigin` + `isJsonRequest`.
- **Owner Security Gaps:**
  - **No MFA recovery/backup codes** (lost authenticator requires manual DBA SQL intervention).
  - **No password change or password recovery UI/API.**
  - **No login history table** (IP/UA/failed logins unrecorded) and **no suspicious-login alerts**.
  - **No Turnstile** on `/api/admin/session` or `/api/admin-setup`.
  - **Default 30-day idle-exempt session bug:** `components/admin-key-login.tsx:14` defaults `remember = true`, giving 30-day sessions that bypass the 30-minute idle timeout (`lib/staff-security.ts:70`), contradicting the Settings page copy.
  - **RBAC boundary bug:** `operations` can invoke `POST /api/admin/trips/commissions` (`markCommissionPaid`); `/api/admin/refunds` & `/api/admin/reports/payouts` lack in-handler role checks.

### 8.2 Inventory of Unnecessary Staff & Multi-Organization Structures (Documented Only — NOT Deleted)
1. **Internal Multi-Staff RBAC:**
   - **Pages & UI:** `app/admin/staff/page.tsx`, `app/admin/profile/page.tsx` (role display), `components/admin-shell.tsx` (role-filtered nav), `components/chat-admin/` (multi-staff chat assignment `mine`/`unassigned`), `components/payment-review-workspace.tsx` (claim/release multi-reviewer lock).
   - **APIs & Libs:** `app/api/admin/staff/route.ts`, `lib/staff-security.ts` (`StaffRole`, `allowedStaffRoute`), `lib/sensitive-access-rules.ts` (`FULL_PII_ROLES`), `lib/payment-discrepancies.ts` (`canReviewPayments`), `app/api/admin/chat/telegram/route.ts` (multi-user Telegram staff roster).
   - **DB Tables & Columns:** `staff_accounts.role`, `telegram_admins` (multi-user), `website_chat_assignments`, `website_conversations.(assigned_staff_id, assigned_telegram_user_id, assigned_name, assigned_at)`, `crm_contacts.owner_id`, `crm_leads.owner_id`, `crm_tasks.owner_id`, `crm_partner_accounts.owner_id`, `crm_retention_rules.owner_id`, `crm_events.staff_id`, `crm_quote_versions.staff_id`, `payment_review_state.owner_id`, `support_reviews.(admin_staff_id, admin_name)`, `sensitive_access_log.(staff_id, staff_role)`.
2. **Multi-Org B2B Travel Agency Portal (Commercial Feature — Requires Owner Scope Decision):**
   - **Routes:** `app/agencies/**`, `app/agency/**` (6 pages), `app/api/agencies/**`, `app/api/agency/**` (9 routes including multi-member org team `app/api/agency/team/route.ts`), `app/admin/agencies/page.tsx`, `app/admin/trips/commissions/page.tsx`.
   - **DB Tables:** `agency_applications`, `agency_members` (`manager`/`booker` multi-user org teams), `crm_partner_accounts`, `booking_forms.agency_id`, `smart_trips.agency_id`.
3. **Reseller Storefronts & Affiliate Portals (Commercial Features — Requires Owner Scope Decision):**
   - **Storefronts:** `app/s/[slug]/page.tsx`, `app/admin/storefronts/page.tsx`, `app/api/admin/storefronts/route.ts`, tables `storefronts`, `booking_storefronts`.
   - **Affiliates:** `app/partners/page.tsx`, `app/partner/[id]/[key]/page.tsx`, `app/admin/affiliates/page.tsx`, `app/api/admin/affiliates/route.ts`, `worker/index.ts:154-161` (`wd_ref` cookie), tables `affiliates`, `affiliate_clicks`, `booking_affiliates`.

---

## 9. Keep, Improve, Do Not Change & Technical Risks

### What Should Be Reused
- Cloudflare Worker + `vinext` + D1 + `NonChat` Durable Object core architecture.
- Server-side pricing calculators, Google Places/Routes v2 integration, `lib/booking-quote-check.ts`, `lib/trip-plan.ts` itinerary scheduler.
- Customer auth (`lib/customer-auth.ts`, `lib/social-auth.ts`, `lib/liff.ts`) and `ownedBy()` isolation model.
- Stripe Embedded Checkout, `payment_provider_events` idempotency, `lib/stripe-finance.ts`, `lib/refunds.ts`, `lib/receipt-db.ts`, `lib/receipt-pdf.ts` (Thai font pattern), `lib/field-crypto.ts` (AES-256-GCM + AAD).
- `components/ui/` (63 shadcn components), `components/account/` (19 components), G7 design tokens (`app/globals.css`), `lib/driver-step-queue.ts` (IndexedDB offline step sync), and the existing 161 unit/integration + 56 E2E test suites.
- Telegram driver-dispatch concurrency pattern (`lib/telegram/driver-group.ts` atomic claim SQL + hold/reopen + PII redaction) as the blueprint for **LINE Driver Dispatch**.

### What Should Be Improved
1. **Fix immediate financial/data bugs:** `lib/cash-collection.ts:18` (`/100.0` float write), `checkout/route.ts:382,455` (float THB), `lib/reports.ts:143-155` (non-atomic payout loop), manual booking / admin confirmation status gates, `operations` commission payout bug.
2. **Database hygiene & missing domains:** Reconcile 3-way schema drift & duplicate migrations (`0125`/`0127`), enable `PRAGMA foreign_keys`, move beyond `bookings`'s 100-col cap with N-leg `booking_legs`, add `booking_passengers`, `transport_suppliers`, `supplier_contracts`, `supplier_cost_approvals`, `vehicles`, `expenses`, `payouts`, `financial_ledger_entries`, `documents`, `audit_logs`.
3. **Production R2:** Enable Cloudflare R2 bucket in production so binary files leave D1 `stored_file_parts` and PDF caching works.
4. **Shared `/api/v1`:** Introduce versioned API contracts supporting Web + Owner Dashboard + future React Native/Expo apps without duplicating pricing/booking logic.
5. **Driver Operations & Tracking:** Unify LINE webhooks, build LINE Driver Dispatch, wire `/api/driver/location` & `/api/driver/stop` + PIN verification into `/driver/trip/[token]`, enforce driver acceptance before showing assigned driver to customers.
6. **Owner Security & Admin Consolidation:** Collapse 5-role staff RBAC to Single-Owner, add MFA recovery codes / password change / login history / suspicious-login alerts / unified Audit Logs UI, link `/admin/operations`, build Refund Approval & Supplier Cost Approval UIs, replace frontend-only `/admin/receipt-maker` with DB-backed receipts.
7. **Thai/Chinese PDF & i18n Polish:** Embed Noto Sans Thai (and CJK fallback if needed) in `lib/confirmation-pdf.ts` and `lib/trip-pdf.ts`; review `messages/th.json` & `messages/zh.json` `legal.*`/`payment.*` strings.

### What Should NOT Be Changed (Without Separate Justification)
- Do **not** rewrite the frontend/backend framework (`vinext` + Next.js App Router + Cloudflare Workers) or migrate off D1 prematurely.
- Do **not** alter working Stripe webhook idempotency, customer `ownedBy()` isolation, or append-only `booking_receipt_documents` / `payment_review_events` / `booking_change_history` guarantees.
- Do **not** drop any existing production tables or migrations during early phases—use strictly additive migrations and deprecate/archive legacy tables only after explicit Owner sign-off.
- Do **not** deploy automatically to production without staging validation and Owner approval.

### Top Technical Risks
| Severity | Risk | Evidence |
|---|---|---|
| **P0** | **`bookings` table at D1 100/100 column limit** — any new booking column fails deployment. | `db/schema.ts:9-114` |
| **P0** | **Float values written into integer money columns** (`amount_paid`, `total`) breaking satang guarantees. | `lib/cash-collection.ts:18`, `app/api/checkout/route.ts:382,455` |
| **P0** | **No Supplier Cost Approval, 3 conflicting driver cost tables, non-atomic payout loop** — financial control & reconciliation risk. | `booking_costs`, `journey_costs`, `telegram_driver_leg_costs`, `lib/reports.ts:143-155` |
| **P0** | **Production deploys directly from `main` with no staging env and no automated D1 migrations** + duplicate migration IDs (`0125`, `0127`) and 3-way schema drift. | `AGENTS.md:7,26`, `drizzle/0125_*`, `drizzle/0127_*` |
| **P1** | **Dual conflicting LINE webhooks** sharing one secret + **zero LINE driver dispatch**. | `app/api/webhooks/line/route.ts`, `app/api/integrations/line/webhook/route.ts` |
| **P1** | **Live GPS & stop reporting completely disconnected from driver UI** + bypassed passenger PIN verification + premature driver/booking confirmation display. | `app/driver/trip/[token]/trip-client.tsx`, `lib/trip-rules.ts:21-28`, `lib/manual-booking.ts:110` |
| **P1** | **Owner lockout & audit blind spot** (no MFA recovery codes, no password reset, no login history, no unified `audit_logs`, default 30-day idle-exempt login). | `components/admin-key-login.tsx:14`, `lib/staff-security.ts:70` |
| **P1** | **Production R2 disabled** — binary uploads bloat D1 (`stored_file_parts`) and background PDF caching degrades to `pending_configuration`. | `vite.config.ts:20-26`, `lib/booking-fulfillment.ts:67` |
| **P1** | **Agency contract pricing missing** — silent fallback to retail prices violates Master Prompt rule. | `app/api/fare-quote/route.ts`, `app/api/checkout/route.ts` |
| **P1** | **AI financial auto-approve flag (`WAYDIDI_SLIP_AUTO_APPROVE`)** + hardcoded `SLIP_OCR_MODEL = "claude-opus-5-5"` unlogged in `ai_activity_log`. | `lib/payment-slips.ts:100`, `lib/payment-slip-ocr.ts:8` |

---

## 10. Decisions Required from the Owner Before Phase 1

1. **PWA Removal:** Approve decommissioning the existing PWA (`sw.js` safe unregister → remove `manifest.webmanifest` & `PwaProvider`) to comply with the strict "No PWA" rule?
2. **Multi-Staff Collapse Timing:** Confirm collapsing the 5-role RBAC UI (`/admin/staff`, `operations`/`finance`/`editor`/`support` roles, multi-user `telegram_admins`) into a strict Single-Owner model while preserving existing audit attribution columns in DB?
3. **Commercial Partner Portals (Agencies, Storefronts, Affiliates, FB Leads Extension):** Should existing B2B Agency Portal (`/agency` + `agency_members`), QR Storefronts (`/s/[slug]`), Affiliate Portal (`/partner/[id]/[key]`), and FB Leads extension be **retained** (with proper Agency Contract Pricing added where needed), **frozen/hidden**, or **phased out**?
4. **Driver Dispatch Transition (Telegram → LINE):** Should we run LINE Driver Dispatch in parallel with existing Telegram Driver Groups during rollout (recommended), or cut over directly from Telegram to LINE? Also confirm whether **two separate LINE Official Accounts** (one for Customers, one for Driver Dispatch) or **one unified LINE OA** will be used.
5. **Cloudflare R2 & Staging Environment:** Approve enabling a production Cloudflare R2 bucket and creating a dedicated Staging Worker + Staging D1 + Staging R2 environment?
6. **Payment Gateway Strategy:** Keep **Stripe + PromptPay Bank Slips (Owner-reviewed only; `WAYDIDI_SLIP_AUTO_APPROVE` permanently OFF)**, or also complete the stubbed **Pay Solutions (`payso`)** integration? Confirm deposit percentage rules (e.g., 20%/30%/50% deposit + balance due X hours before pickup).
7. **Homepage `<DevNotice />` & Off-by-Default Flags:** Confirm which flags (`TRANSFER_ROUTE_PAGES`, `ROUTE_STOPS`, `CANCELLATION_OPTIONS`, `MULTI_CITY_REQUESTS`, `PUBLIC_LANGUAGE_URLS`) should be enabled after Phase 1/2 stabilization and when to remove `<DevNotice />`.
