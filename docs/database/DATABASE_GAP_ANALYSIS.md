# Waydidi Travel — Database Audit & Gap Analysis (Stage 0)

**Database Engine:** Cloudflare D1 (SQLite)  
**ORM / Access:** Drizzle ORM `0.45.2` (`db/schema.ts`, `db/index.ts`) + Raw D1 SQL (`env.DB.prepare`)  
**Audit Mode:** Strictly read-only (zero tables or migrations modified or deleted).

---

## 1. Current Database Baseline & Structural Findings

| Metric | Verified Count / Finding | Evidence |
|---|---|---|
| **Total Unique Tables (Union)** | **192 tables** | Union across `db/schema.ts`, `drizzle/*.sql`, and runtime DDL |
| **Tables in `db/schema.ts`** | **113 tables** (**79 missing**, 41.1% drift) | `db/schema.ts:1-1662` |
| **SQL Migrations (`drizzle/*.sql`)** | **131 files** (`0000`–`0128`), **188 tables**, **29 triggers** | `drizzle/*.sql` |
| **Drizzle Kit Metadata Cutoff** | Snapshots stop at `0047`; `_journal.json` stops at `0055` (**75 handwritten untracked migrations**) | `drizzle/meta/_journal.json`, `drizzle/meta/0047_snapshot.json` |
| **Duplicate Migration Sequence IDs** | **2 collisions:** `0125` (`fb_leads_hand_reason` & `telegram_booking_drafts`) and `0127` (`ride_searches` & `sales_ai_foundations`) | `drizzle/0125_*.sql`, `drizzle/0127_*.sql` |
| **Runtime DDL Bootstraps** | **66 tables** across **27 files**; **4 tables exist ONLY in runtime DDL** (`post_helper_topics`, `post_helper_knowledge`, `post_helper_usage`, `post_helper_drafts`); **6 columns on `affiliates` exist ONLY in runtime `ALTER TABLE`** | `lib/telegram/post-helper.ts:35-38`, `lib/affiliates.ts:31-32` |
| **Column Drift in `db/schema.ts`** | **41 columns** added in migrations `0069`–`0081` missing from `db/schema.ts` (`website_conversations`: 33, `website_chat_messages`: 7, `drivers`: 1) | `db/schema.ts:582,1409,1412` |
| **`bookings` Column Count** | **100 / 100 columns** — exact Cloudflare D1 per-table hard limit! | `db/schema.ts:9-114` |
| **Foreign Key Enforcement** | `PRAGMA foreign_keys` is **NEVER enabled** (0 occurrences in repo); only **39 / 188** migration tables (20.7%) declare `REFERENCES`; core booking/payment tables have 0 FKs | Repo-wide scan + `db/index.ts:1-13` |
| **Money Units** | **25** satang (`*_minor`), **66** THB major integers, **9** `REAL` float financial columns, **5** USD micros | See Section 2.1 |
| **Critical Float Write Bug** | `lib/cash-collection.ts:18` writes `SUM(amount_minor)/100.0` (REAL float) into `bookings.amount_paid` (`INTEGER`) and `booking_payments.amount_paid` | `lib/cash-collection.ts:18-19` |

---

## 2. Data Integrity, Financial Safety & Debt Findings

### 2.1 Financial Precision & Immutability Gaps
1. **Float Write Bug (`P0`):**
   - `lib/cash-collection.ts:18`: `amount_paid = COALESCE((SELECT SUM(amount_minor) FROM cash_receipts ...), 0) / 100.0` stores SQLite `REAL` values into `bookings.amount_paid` (`INTEGER`).
   - `app/api/checkout/route.ts:382,455`: `total = cancellationFareMinor(...) / 100` stores non-integer floats in `bookings.total` when `CANCELLATION_OPTIONS=1`.
2. **`REAL` Float Financial Columns (`P1`):**
   - `site_translation_usage.usd`, `flight_settings.usd_per_call`, `storefronts.(discount_percent, commission_percent)`, `booking_storefronts.(discount_percent, commission_percent)`, `affiliates.(commission_percent, discount_percent)`, `booking_affiliates.commission_percent`. (Percentages should be integer basis points `*_bps`; USD should be integer `*_microusd`.)
3. **Missing Immutability Triggers (`P1`):**
   - Trigger-enforced append-only tables (good): `payment_review_events`, `payment_review_observations` (`0109`), `booking_change_history` (`0110`), `notification_delivery_reviews` (`0115`).
   - **Missing `BEFORE UPDATE` / `BEFORE DELETE` triggers:** `cash_receipts`, `hourly_overtime_receipts`, `booking_receipt_documents`, `booking_leg_prices`, `sensitive_access_log`, `ai_activity_log`.
4. **Non-Atomic Payout Loop & Silent Data Loss (`P0`):**
   - `lib/reports.ts:143-155` (`markWeekPaid`) updates `booking_costs` and `journey_costs` in a non-atomic `for` loop (not a D1 `batch`), silently discards `paymentReference` and `paidAt` on `journey_costs` (columns don't exist), and ignores `telegram_driver_leg_costs` completely.

### 2.2 Duplicate Sources of Truth
1. **3 Conflicting Driver Cost Tables:** `booking_costs` (THB int, per booking), `journey_costs` (satang `cost_minor`, per leg, no `paid_at`), `telegram_driver_leg_costs` (satang, return-leg only, ignored by reports).
2. **4+ Disconnected Quotation Tables:** `fare_quotes`, `hourly_quotes`, `crm_quotes`/`crm_quote_versions`, `ai_quote_drafts`, plus `booking_forms` and `smart_trips`.
3. **2 Customer Identity Tables:** `customers` (auth/member) vs `crm_contacts` (CRM, synced by 15 triggers in `0095` that have no runtime bootstrap).
4. **2 Settings Tables:** `app_settings` (`0072`) vs `site_settings` (`0091`).
5. **2 Flight Caches:** `flight_status_cache` (`0025`) vs `flight_lookups` (`0086`).
6. **2 Chat Assignment Models:** `website_chat_assignments` (`0067`) vs columns on `website_conversations` (`0069`).
7. **5 Separate Outbound Notification Queues:** `booking_notifications`, `booking_deliveries`, `telegram_delivery_jobs`, `crm_outbox`, `member_reward_emails`.

### 2.3 Missing Indexes
- `payment_slips` lacks an index on `booking_reference` despite frequent `WHERE booking_reference = ?` lookups (`lib/payment-slips.ts:59,75`).
- `drivers` lacks an index on normalized `phone` (`lib/telegram/booking-tasks.ts:99` performs full-table `LIKE` scans).

### 2.4 Unnecessary Staff & Multi-Org Tables / Columns (Documented Only — Do NOT Delete in Audit)
- **Internal Multi-Staff RBAC:** `staff_accounts` (`role IN ('owner','operations','finance','editor','support')`), `staff_sessions`, `staff_challenges`, `telegram_admins` (multi-user), `website_chat_assignments`, `website_conversations.(assigned_staff_id, assigned_telegram_user_id, assigned_name, assigned_at)`, `crm_*.owner_id`, `crm_events.staff_id`, `crm_quote_versions.staff_id`, `payment_review_state.owner_id`, `support_reviews.(admin_staff_id, admin_name)`, `sensitive_access_log.(staff_id, staff_role)`.
- **Multi-Org / Partner Ecosystems (Owner Decision Required):** `agency_applications`, `agency_members` (`manager`/`booker`), `crm_partner_accounts`, `storefronts`, `booking_storefronts`, `affiliates`, `affiliate_clicks`, `booking_affiliates`.

---

## 3. Complete 26-Domain Gap Analysis

| # | Required Business Domain | Current Status | Existing Tables | Gap Summary vs. Target Platform |
|---|---|---|---|---|
| 1 | **Owner Identity** | Partial (Over-built RBAC) | `staff_accounts`, `staff_sessions`, `staff_challenges`, `telegram_admins` | Built for 5 staff roles. Missing `owner_recovery_codes`, `owner_login_history`, IP/UA tracking on sessions, and suspicious-login alert state. |
| 2 | **Customers** | Exists (Split) | `customers`, `customer_login_codes`, `customer_sessions`, `customer_identities`, `customer_booking_links`, `customer_billing_profiles`, `customer_saved_places`, `customer_saved_passengers` | Split from `crm_contacts`; guest bookings store raw PII on `bookings` without a unified `customer_id`; missing mobile refresh/device fields for Phase 5. |
| 3 | **CRM** | Exists (Partial) | `crm_contacts`, `crm_sources`, `crm_leads`, `crm_tasks`, `crm_events`, `crm_retention_rules`, `crm_outbox`, `crm_sync_state`, `crm_marketing_tokens`, `fb_leads` | Missing normalized `crm_tags` / `crm_contact_tags` and computed/cached CLV; `0095` triggers lack runtime bootstrap; carries multi-staff `owner_id`. |
| 4 | **Pricing** | Exists (Fragmented) | `pricing_areas`, `pricing_rules`, `pricing_audit`, `hourly_packages`, `hourly_area_rates`, `hourly_city_pair_rates`, `price_seasons`, `route_inclusions`, `route_stop_offers`, `promo_codes`, `promo_redemptions` | Mixes THB integers & satang; `hourly_packages` legacy overlap; hardcoded vehicle classes (`lib/vehicles.ts`); **missing agency contract pricing tables** and supplier rate cards. |
| 5 | **Quotations** | Partial (Fragmented) | `fare_quotes`, `hourly_quotes`, `crm_quotes`, `crm_quote_versions`, `ai_quote_drafts`, `ai_quote_prompts`, `smart_trips`, `smart_trip_versions`, `ride_searches`, `booking_forms` | No unified multi-leg, multi-vehicle-option quotation schema (`quotations`, `quotation_versions`, `quotation_options`, `quotation_legs`) with direct booking conversion. |
| 6 | **Bookings** | Exists (At 100-Col Cap) | `bookings` (100 cols), `booking_events`, `booking_changes`, `booking_change_requests`, `booking_change_history`, `booking_cancellation_requests`, `booking_archives`, `booking_route_stops`, `booking_policy_snapshots`, `booking_tax_invoices`, `booking_contacts` | Hard-blocked at D1's 100-col cap; no immutable initial-price snapshot separate from mutable `total`; lacks explicit `customer_confirmed_at`, `supplier_accepted_at`, `cost_approved_at` separation. |
| 7 | **Booking Legs** | Partial (2-Leg Cap) | `journey_legs`, `booking_leg_prices` | **`CHECK(leg IN ('outbound','return'))` hard-caps at 2 legs.** Cannot model 3+ leg multi-city trips or per-day multi-day tour legs with independent drivers, suppliers, vehicles, and statuses. |
| 8 | **Passengers** | **Missing (Per-Booking)** | `bookings.passengers` (count only), `customer_saved_passengers` | No `booking_passengers` table for per-booking / per-leg passenger manifests (full names, phone, nationality, passport/ID, age/child seat). |
| 9 | **Suppliers** | **Missing (Transport)** | `suppliers` (`0062` — attractions only) | Zero transport supplier master table (`transport_suppliers` or unified `suppliers` with `supplier_type`: `transport`/`attraction`/`agency`, tax/bank details, service zones, SLA, LINE group ID). |
| 10 | **Supplier Contracts** | **Missing** | None | Zero tables for `supplier_contracts` & `supplier_contract_rates` (effective dates, route/hourly net rates, currency, cancellation terms, agency contract pricing). |
| 11 | **Supplier Offers** | Partial (Driver-Only) | `driver_offers` (dead/unused), `telegram_driver_jobs` | No LINE-native `line_job_offers` / `supplier_offers` supporting group broadcast, configurable timeout (default 2h), supplier counter-offers, atomic acceptance, and escalation. |
| 12 | **Cost Approvals** | **Missing** | `booking_costs`, `journey_costs`, `telegram_driver_leg_costs` (mutable, conflicting) | Zero `supplier_cost_approvals` table with cost snapshots, Owner approver, approval timestamp, revision history, and automatic invalidation on cost edit. |
| 13 | **Drivers** | Exists (Conflated) | `drivers`, `driver_applications`, `driver_availability`, `driver_payout_details`, `telegram_driver_links`, `telegram_driver_forms` | Conflates driver person + single vehicle + bank details; no `supplier_id` FK; no `line_driver_identities` table (LINE User ID, authorized groups, verification status). |
| 14 | **Vehicles** | **Missing** | Hardcoded `lib/vehicles.ts`; text cols on `drivers` | No `vehicle_classes` or `vehicles` tables (plate, make, model, year, capacity, luggage, owner/supplier FK, default driver FK, insurance/registration expiry, photos). |
| 15 | **Payments** | Exists (Needs Hardening) | `booking_payments`, `payment_provider_events`, `cash_receipts`, `payment_slips`, `hourly_overtime_charges`, `hourly_overtime_receipts`, `chat_payment_links`, `payment_review_*` | Fix float write bug; add `payment_schedules` / installment support (deposit + remaining balance); add DB immutability triggers on `cash_receipts` & `hourly_overtime_receipts`. |
| 16 | **Refunds** | Exists (Good Base) | `booking_refunds` | Strong idempotency & satang columns. Add FK to `bookings`, append-only `refund_events` / Owner approval audit, and ledger posting. |
| 17 | **Expenses** | **Missing** | None (`booking_costs.additional_costs` int only) | No `expenses` table for trip-linked & operating expenses (tolls, parking, ferry, driver overnight/meals, fuel, receipt doc FK, VAT, Owner approval). |
| 18 | **Payouts** | **Missing (Table)** | Mutable `payment_status` flags on `booking_costs`/`journey_costs`/`booking_affiliates` | No `payouts` + `payout_items` tables for atomic, auditable supplier/driver payout batches, bank transfer refs, WHT (3% 50 Tawi), and payout slip docs. |
| 19 | **Financial Ledger** | **Missing** | None | No append-only `financial_ledger_entries` (immutable double-entry or canonical signed-satang journal unifying revenue, deposits, refunds, Stripe fees, supplier costs, expenses, payouts, commissions). |
| 20 | **Trip Events** | Exists (Good Base) | `driver_status_events`, `booking_events`, `journey_exceptions`, `journey_stop_declarations`, `passenger_verifications` | Generalize from 2-leg `leg` string to `booking_leg_id`; enforce `passenger_verified` separate from `trip_started`. |
| 21 | **GPS Logs** | Exists (Backend-Only) | `journey_locations`, `driver_trip_evidence` | Schema is solid (`UNIQUE(assignment_id, sequence_number)`, `purge_after`). Add FK to `booking_assignments`/`booking_legs` and connect driver frontend. |
| 22 | **Documents** | Partial | `booking_receipt_documents`, `stored_file_parts`, `driver_trip_evidence`, `admin_evidence_photos`, `payment_slips` | Add unified `documents` registry (quotations, confirmations, receipts, tax invoices, itineraries, supplier contracts, driver KYC, trip evidence) backed by **R2 object keys** + ownership/access metadata. |
| 23 | **Notifications** | Exists (Fragmented) | 5 separate queues + `notification_delivery_reviews` + `channel_delivery_status` | Consolidate into a unified `notifications` / `notification_deliveries` outbox across Email, LINE, WhatsApp, and future Push. |
| 24 | **Workflows** | **Missing (Unified)** | Ad-hoc state tables & 20+ cron tasks | Add lightweight `workflow_runs` & `workflow_steps` (dispatch timeout escalation, payment balance reminders, failed-job dead-letter queue & Owner retry). |
| 25 | **Audit Logs** | Partial (Scattered) | `sensitive_access_log`, `pricing_audit`, `booking_events`, `booking_changes`, `payment_review_events`, `notification_delivery_reviews` | Missing unified immutable `audit_logs` (`actor_type`, `actor_id`, `action`, `entity_type`, `entity_id`, `before_json`, `after_json`, `ip_hash`, `created_at`) with DB `BEFORE UPDATE/DELETE` triggers. |
| 26 | **AI Activity Logs** | Exists (Good Base) | `ai_activity_log`, `telegram_assistant_budget`, `telegram_assistant_reservations`, `ai_quote_drafts` | Sync into `db/schema.ts`, add DB immutability triggers, wire ALL AI call sites (slip OCR, translations, `/add_booking`, `/add_trip`, FB leads), add explicit `owner_approval_id` / `booking_reference` columns. |

---

## 4. Target Additive Schema Blueprint (Key New Tables)

All new tables MUST use:
- Integer satang (`*_minor INTEGER NOT NULL`) — never `REAL` for money.
- Explicit `FOREIGN KEY (...) REFERENCES ...` (with `PRAGMA foreign_keys = ON`).
- Explicit `created_at` / `updated_at` ISO-8601 UTC timestamps.
- `BEFORE UPDATE` and `BEFORE DELETE` `RAISE(ABORT, ...)` triggers on all append-only financial, approval, and audit tables.

### 4.1 Multi-Leg & Passenger Normalization (Breaks 100-Col & 2-Leg Limits)
- `booking_legs(id TEXT PK, booking_reference TEXT NOT NULL REFERENCES bookings(reference), leg_index INTEGER NOT NULL, leg_type TEXT NOT NULL, service_date TEXT NOT NULL, service_time TEXT NOT NULL, pickup_label TEXT NOT NULL, pickup_place_id TEXT, pickup_lat REAL, pickup_lng REAL, dropoff_label TEXT NOT NULL, dropoff_place_id TEXT, dropoff_lat REAL, dropoff_lng REAL, route_polyline TEXT, distance_meters INTEGER, duration_seconds INTEGER, vehicle_class TEXT NOT NULL, assigned_supplier_id TEXT REFERENCES transport_suppliers(id), assigned_driver_id TEXT REFERENCES drivers(id), assigned_vehicle_id TEXT REFERENCES vehicles(id), customer_price_minor INTEGER NOT NULL, cost_approval_status TEXT NOT NULL DEFAULT 'unapproved', supplier_acceptance_status TEXT NOT NULL DEFAULT 'unassigned', operational_status TEXT NOT NULL DEFAULT 'scheduled', UNIQUE(booking_reference, leg_index))`
- `booking_passengers(id TEXT PK, booking_reference TEXT NOT NULL REFERENCES bookings(reference), booking_leg_id TEXT REFERENCES booking_legs(id), full_name TEXT NOT NULL, phone TEXT, nationality TEXT, is_lead INTEGER NOT NULL DEFAULT 0, child_seat_type TEXT, notes TEXT, created_at TEXT NOT NULL)`

### 4.2 Suppliers, Contracts, Vehicles & Cost Approvals
- `transport_suppliers(id TEXT PK, name TEXT NOT NULL, legal_name TEXT, contact_name TEXT, phone TEXT, email TEXT, line_group_id TEXT, line_user_id TEXT, service_areas_json TEXT NOT NULL DEFAULT '[]', bank_code TEXT, bank_account_name TEXT, bank_account_number_enc TEXT, tax_id_enc TEXT, status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`
- `supplier_contracts(id TEXT PK, supplier_id TEXT NOT NULL REFERENCES transport_suppliers(id), contract_type TEXT NOT NULL CHECK(contract_type IN ('supplier_cost','agency_rate')), agency_id TEXT, effective_from TEXT NOT NULL, effective_to TEXT, currency TEXT NOT NULL DEFAULT 'THB', rate_card_json TEXT NOT NULL, terms_json TEXT NOT NULL, document_id TEXT REFERENCES documents(id), status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL)`
- `vehicles(id TEXT PK, supplier_id TEXT REFERENCES transport_suppliers(id), driver_id TEXT REFERENCES drivers(id), vehicle_class TEXT NOT NULL, plate_number TEXT NOT NULL, plate_province TEXT, make TEXT, model TEXT, year INTEGER, seat_capacity INTEGER NOT NULL, luggage_capacity INTEGER NOT NULL, insurance_expires_at TEXT, registration_expires_at TEXT, photo_key TEXT, status TEXT NOT NULL DEFAULT 'active', created_at TEXT NOT NULL, updated_at TEXT NOT NULL)`
- `supplier_cost_approvals(id TEXT PK, booking_reference TEXT NOT NULL REFERENCES bookings(reference), booking_leg_id TEXT NOT NULL REFERENCES booking_legs(id), supplier_id TEXT REFERENCES transport_suppliers(id), driver_id TEXT REFERENCES drivers(id), revision INTEGER NOT NULL, approved_cost_minor INTEGER NOT NULL, currency TEXT NOT NULL DEFAULT 'THB', status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected','superseded')), cost_snapshot_json TEXT NOT NULL, approved_by_owner_id TEXT, approved_at TEXT, rejected_reason TEXT, created_at TEXT NOT NULL, UNIQUE(booking_leg_id, revision))` *(append-only revisions; any cost change marks prior row `superseded` and requires fresh Owner approval!)*

### 4.3 LINE Driver Dispatch
- `line_driver_groups(id TEXT PK, line_group_id TEXT NOT NULL UNIQUE, name TEXT NOT NULL, region TEXT NOT NULL DEFAULT 'all', supplier_id TEXT REFERENCES transport_suppliers(id), active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL)`
- `line_driver_identities(id TEXT PK, line_user_id TEXT NOT NULL UNIQUE, driver_id TEXT NOT NULL REFERENCES drivers(id), display_name TEXT, verified INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, linked_at TEXT NOT NULL)`
- `line_job_offers(id TEXT PK, booking_reference TEXT NOT NULL REFERENCES bookings(reference), booking_leg_id TEXT NOT NULL REFERENCES booking_legs(id), cost_approval_id TEXT NOT NULL REFERENCES supplier_cost_approvals(id), line_group_id TEXT NOT NULL, offer_round INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL CHECK(status IN ('open','accepted','expired','cancelled')), approved_cost_minor INTEGER NOT NULL, timeout_minutes INTEGER NOT NULL DEFAULT 120, expires_at TEXT NOT NULL, accepted_by_line_user_id TEXT, accepted_driver_id TEXT REFERENCES drivers(id), accepted_at TEXT, line_message_id TEXT, created_at TEXT NOT NULL)` + partial unique index `WHERE status = 'accepted'` on `(booking_leg_id)` enforcing **only one winning driver per leg**.
- `line_job_offer_events(id TEXT PK, offer_id TEXT NOT NULL REFERENCES line_job_offers(id), line_user_id TEXT NOT NULL, action TEXT NOT NULL CHECK(action IN ('accept_attempt','accepted','rejected','expired','reassigned')), reason TEXT, created_at TEXT NOT NULL)` *(append-only)*

### 4.4 Payments, Expenses, Payouts & Canonical Financial Ledger
- `payment_schedules(id TEXT PK, booking_reference TEXT NOT NULL REFERENCES bookings(reference), kind TEXT NOT NULL CHECK(kind IN ('deposit','balance','full','overtime','addon')), amount_minor INTEGER NOT NULL, due_at TEXT, status TEXT NOT NULL CHECK(status IN ('pending','paid','cancelled','refunded')), paid_at TEXT, created_at TEXT NOT NULL)`
- `expenses(id TEXT PK, booking_reference TEXT REFERENCES bookings(reference), booking_leg_id TEXT REFERENCES booking_legs(id), supplier_id TEXT REFERENCES transport_suppliers(id), driver_id TEXT REFERENCES drivers(id), category TEXT NOT NULL, amount_minor INTEGER NOT NULL, vat_minor INTEGER NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT 'THB', description TEXT NOT NULL, receipt_document_id TEXT REFERENCES documents(id), status TEXT NOT NULL CHECK(status IN ('draft','approved','paid','rejected')), approved_by_owner_id TEXT, approved_at TEXT, incurred_at TEXT NOT NULL, created_at TEXT NOT NULL)`
- `payouts(id TEXT PK, idempotency_key TEXT NOT NULL UNIQUE, payee_type TEXT NOT NULL CHECK(payee_type IN ('driver','supplier','agency','affiliate','storefront')), payee_id TEXT NOT NULL, gross_minor INTEGER NOT NULL, wht_minor INTEGER NOT NULL DEFAULT 0, net_minor INTEGER NOT NULL, currency TEXT NOT NULL DEFAULT 'THB', status TEXT NOT NULL CHECK(status IN ('draft','approved','paid','cancelled')), bank_snapshot_enc TEXT, transfer_reference TEXT, slip_document_id TEXT REFERENCES documents(id), approved_by_owner_id TEXT, approved_at TEXT, paid_at TEXT, created_at TEXT NOT NULL)`
- `payout_items(id TEXT PK, payout_id TEXT NOT NULL REFERENCES payouts(id), source_type TEXT NOT NULL, source_id TEXT NOT NULL, booking_reference TEXT, booking_leg_id TEXT, amount_minor INTEGER NOT NULL, UNIQUE(source_type, source_id))` *(prevents double-paying any booking leg or expense!)*
- `financial_ledger_entries(id TEXT PK, idempotency_key TEXT NOT NULL UNIQUE, entry_type TEXT NOT NULL CHECK(entry_type IN ('customer_payment','payment_fee','refund','supplier_cost_accrual','expense','payout','commission','adjustment')), direction TEXT NOT NULL CHECK(direction IN ('credit','debit')), amount_minor INTEGER NOT NULL CHECK(amount_minor > 0), currency TEXT NOT NULL DEFAULT 'THB', booking_reference TEXT, booking_leg_id TEXT, counterparty_type TEXT, counterparty_id TEXT, source_table TEXT NOT NULL, source_id TEXT NOT NULL, occurred_at TEXT NOT NULL, created_at TEXT NOT NULL)` *(immutable via DB triggers)*

### 4.5 Owner Security, Documents, Workflows & Unified Audit Logs
- `owner_recovery_codes(id TEXT PK, owner_id TEXT NOT NULL REFERENCES staff_accounts(id), code_hash TEXT NOT NULL UNIQUE, used_at TEXT, created_at TEXT NOT NULL)`
- `owner_login_history(id TEXT PK, owner_id TEXT REFERENCES staff_accounts(id), username_attempted TEXT NOT NULL, outcome TEXT NOT NULL CHECK(outcome IN ('success','bad_password','bad_mfa','locked','revoked')), ip_hash TEXT NOT NULL, country TEXT, user_agent TEXT, suspicious INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL)` *(immutable)*
- `documents(id TEXT PK, doc_type TEXT NOT NULL, owner_type TEXT NOT NULL, owner_id TEXT NOT NULL, booking_reference TEXT, r2_key TEXT NOT NULL UNIQUE, mime_type TEXT NOT NULL, byte_size INTEGER NOT NULL, sha256 TEXT NOT NULL, immutable INTEGER NOT NULL DEFAULT 1, created_by TEXT, created_at TEXT NOT NULL)`
- `audit_logs(id TEXT PK, actor_type TEXT NOT NULL CHECK(actor_type IN ('owner','customer','driver','system','ai','webhook')), actor_id TEXT, action TEXT NOT NULL, entity_type TEXT NOT NULL, entity_id TEXT NOT NULL, before_json TEXT, after_json TEXT, metadata_json TEXT, ip_hash TEXT, created_at TEXT NOT NULL)` *(immutable via DB triggers)*
- `crm_tags(id TEXT PK, name TEXT NOT NULL UNIQUE, color TEXT, created_at TEXT NOT NULL)` & `crm_contact_tags(contact_id TEXT NOT NULL REFERENCES crm_contacts(id), tag_id TEXT NOT NULL REFERENCES crm_tags(id), PRIMARY KEY(contact_id, tag_id))`
