# Waydidi Travel — Shared API Specification (`/api/v1`)

**Current Baseline:** 184 unversioned routes (`182` under `app/api/**`, `1` `.well-known/mcp.json`, `1` `app/mcp/route.ts`); **0** routes under `/api/v1`.  
**Target:** Unified, versioned `/api/v1` API shared by the Public Website, Customer Booking Platform, Owner Admin Dashboard, LINE Driver/Supplier Workflows, and Future Native Customer Apps (React Native / Expo).  
**Backwards Compatibility:** Existing `/api/*` routes remain operational as thin adapters or legacy routes during migration until all consumers cut over.

---

## 1. Cross-Cutting API Contracts & Standards

### 1.1 Versioning & Base URL
- Base path: `https://waydidi.com/api/v1` (Staging: `https://staging.waydidi.com/api/v1`).
- Breaking changes require `/api/v2`; additive fields are non-breaking.

### 1.2 Authentication Transports (Web + Native App Ready)
| Actor | Web Transport | Future Native App Transport | Enforcement |
|---|---|---|---|
| **Owner** | `HttpOnly; Secure; SameSite=Strict` cookie (`waydidi_admin_session`) + CSRF `Origin` check | Not applicable (Owner Admin is web-only) | Edge Worker Gate + in-handler `requireOwner()` |
| **Customer** | `HttpOnly; Secure; SameSite=Lax` cookie (`waydidi_account`) + CSRF `Origin` check on mutations | `Authorization: Bearer <opaque_session_token>` (hashed in `customer_sessions`, refresh/revoke supported) | `requireCustomer()` + `ownedBy(customer)` on every resource |
| **External Driver** | Scoped job link cookie (`waydidi_driver`) or `X-Driver-Token` (assignment-scoped, revocable, expiring) | Not applicable (No Driver App; LINE + scoped web links only) | `requireActiveDriverAssignment()` (scoped to single `booking_leg_id`) |
| **Webhooks** | Provider HMAC headers (`stripe-signature`, `x-line-signature`, `x-hub-signature-256`, `x-telegram-bot-api-secret-token`) | N/A | Constant-time verification + idempotent event claim before processing |

### 1.3 Standard Response & Error Envelopes
```json
// Success
{
  "ok": true,
  "data": { ... },
  "meta": { "requestId": "req_...", "nextCursor": null }
}

// Error
{
  "ok": false,
  "error": {
    "code": "COST_APPROVAL_REQUIRED",
    "message": "Human-readable error message",
    "details": { ... }
  },
  "meta": { "requestId": "req_..." }
}
```
- **Standard Status Codes:** `200`, `201`, `202` (async accepted), `400` (`VALIDATION_ERROR`), `401` (`UNAUTHENTICATED`), `403` (`FORBIDDEN`), `404` (`NOT_FOUND`), `409` (`CONFLICT` / `IDEMPOTENCY_MISMATCH` / `JOB_ALREADY_TAKEN`), `422` (`BUSINESS_RULE_VIOLATION`), `429` (`RATE_LIMITED`), `503` (`SERVICE_UNAVAILABLE`).

### 1.4 Mandatory Cross-Cutting Controls
- **Input Validation:** Strict `zod` schemas at every route boundary; unknown fields stripped; never trust client-submitted prices, totals, statuses, or roles.
- **Money Format:** All API money fields use integer satang (`*_minor`, e.g., `150000` = 1,500.00 THB) plus explicit `currency: "THB"`.
- **Idempotency:** All state-changing financial, booking, approval, and dispatch endpoints accept `Idempotency-Key` (stored with payload SHA-256; matching key + same payload replays response; matching key + different payload returns `409`).
- **Rate Limiting:** D1/edge sliding window on auth, OTP, quoting, maps/routes, checkout, slip upload, and public endpoints.
- **Pagination:** Keyset/cursor pagination (`?limit=50&cursor=...`, max 100) on all list endpoints (eliminates `/admin/bookings`'s hard 100-row cap).
- **Audit Logging:** Every Owner mutation, financial transition, cost approval, refund, payout, and PII reveal atomically writes to `audit_logs`.

---

## 2. Endpoint Specification by Domain

### 2.1 Identity & Authentication (`/api/v1/auth/*`)
| Method | Endpoint | Actor | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/auth/owner/login` | Public | Step 1 password check + Turnstile + rate limit → MFA challenge |
| `POST` | `/api/v1/auth/owner/mfa` | Challenge | Step 2 TOTP or one-time Recovery Code → Owner session (explicit idle timeout) |
| `POST` | `/api/v1/auth/owner/logout` | Owner | Revoke current Owner session |
| `GET` | `/api/v1/auth/owner/sessions` | Owner | List active Owner sessions (device/IP hash/created/last_used) |
| `DELETE` | `/api/v1/auth/owner/sessions/:id` | Owner | Revoke specific session (`:id = all` revokes all other sessions) |
| `POST` | `/api/v1/auth/owner/password` | Owner | Change Owner password (requires current password + fresh TOTP; revokes other sessions) |
| `POST` | `/api/v1/auth/owner/recovery-codes` | Owner | Generate/rotate 10 single-use MFA backup codes (shown once, hashed in DB) |
| `GET` | `/api/v1/auth/owner/login-history` | Owner | Paginated Owner login/failure/suspicious attempt history |
| `POST` | `/api/v1/auth/customer/otp/request` | Public | Request 6-digit email OTP (Turnstile + IP/email rate limits) |
| `POST` | `/api/v1/auth/customer/otp/verify` | Public | Verify OTP → web cookie or `{ accessToken, expiresAt }` for native apps |
| `GET` | `/api/v1/auth/customer/oauth/:provider/start` | Public | Start Google/Apple/LINE/Facebook OAuth (PKCE + state) |
| `GET/POST` | `/api/v1/auth/customer/oauth/:provider/callback` | Public | Complete OAuth callback (verified email linking only) |
| `POST` | `/api/v1/auth/customer/liff` | Public | Exchange verified LINE LIFF ID token for customer session |
| `GET/DELETE` | `/api/v1/auth/customer/session` | Customer | Inspect or revoke current customer session (`?all=1` revokes all) |

### 2.2 Public Catalog, Search & Server-Side Pricing (`/api/v1/pricing/*`, `/api/v1/public/*`)
| Method | Endpoint | Actor | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/public/services` | Public | Published service types, vehicle classes, capacities, baggage rules |
| `GET` | `/api/v1/public/routes` | Public | Published transfer routes & destinations |
| `GET` | `/api/v1/public/packages` | Public | Published tour/day-trip packages |
| `POST` | `/api/v1/pricing/quote` | Public / Customer | Unified server-side quote for `transfer`, `round_trip`, `hourly`, `city_to_city`, `tour`, `multi_stop`. Validates agency contract if agency context (fail-closed: returns `422 AGENCY_CONTRACT_MISSING`, never silently falls back to retail). Persists quote snapshot + expiry + returns all eligible vehicles with integer `*_minor` prices. |
| `POST` | `/api/v1/pricing/promo/validate` | Public / Customer | Server-side promo code validation against a saved quote ID |
| `POST` | `/api/v1/pricing/route-traffic` | Public | Cached Google Routes v2 polyline/ETA lookup (rate-limited) |

### 2.3 Quotations (`/api/v1/quotations/*`, `/api/v1/admin/quotations/*`)
| Method | Endpoint | Actor | Purpose |
|---|---|---|---|
| `GET/POST` | `/api/v1/admin/quotations` | Owner | List/create multi-leg, multi-vehicle, multi-day quotations (manual or promoted from AI draft) |
| `GET/PATCH` | `/api/v1/admin/quotations/:id` | Owner | Edit quotation (creates new immutable `quotation_versions` snapshot; resets expiry) |
| `POST` | `/api/v1/admin/quotations/:id/send` | Owner | Approve & issue tokenized customer link `/quote/:token` + send via Email/LINE/WhatsApp |
| `GET` | `/api/v1/quotations/:token` | Public (Token) | View active quotation with vehicle options, legs, itinerary summary, expiry countdown |
| `POST` | `/api/v1/quotations/:token/accept` | Public / Customer | Customer selects vehicle option → **directly creates pending Booking + Payment Schedule** (replaces manual `/f/[token]` dead-end) |

### 2.4 Customer Portal & Bookings (`/api/v1/bookings/*`, `/api/v1/customer/*`)
| Method | Endpoint | Actor | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/bookings` | Public / Customer | Create multi-leg booking from valid server quote ID (`Idempotency-Key` required). Re-validates all pricing, capacity, promos, gifts, route stops server-side. Creates `bookings`, `booking_legs`, `booking_passengers`, `payment_schedules`. |
| `GET` | `/api/v1/bookings` | Customer | Customer's own bookings (My Bookings, cursor-paginated, shows all legs + truthful confirmation/driver status) |
| `GET` | `/api/v1/bookings/:ref` | Customer / Token | Booking detail with legs, passengers, payment schedule, receipts, cancellation policy. **Never displays `confirmed` before required payment/confirmation rules are met; never displays driver as `confirmed` before driver acceptance.** |
| `POST` | `/api/v1/bookings/:ref/change-requests` | Customer | Request date/time/route change (server re-quotes difference) |
| `POST` | `/api/v1/bookings/:ref/cancel-requests` | Customer | Request cancellation with server-calculated refund preview from accepted policy snapshot |
| `GET` | `/api/v1/bookings/:ref/documents` | Customer | List & download Confirmation PDF, Official Receipts, Itinerary PDF (all supporting EN/TH/ZH) |
| `GET/POST` | `/api/v1/bookings/:ref/slips` | Customer | Upload PromptPay/bank transfer slip (magic-byte validated, stored in R2, OCR extracted as advisory; **Owner reviews & approves**) |
| `GET/PATCH` | `/api/v1/customer/profile` | Customer | Manage profile, preferences, marketing consent |
| `GET/POST/PATCH/DELETE` | `/api/v1/customer/{places,passengers,billing}` | Customer | Saved places, travellers, encrypted Thai tax invoice profiles |
| `GET` | `/api/v1/customer/export` | Customer | Complete PDPA JSON export (including billing profiles) |

### 2.5 Owner Booking, CRM, Supplier, Driver & Vehicle Admin (`/api/v1/admin/*`)
| Method | Endpoint | Actor | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/admin/overview` | Owner | Actionable single-owner command center (upcoming bookings, pending cost approvals, unconfirmed suppliers, pending driver assignments, refund requests, outstanding balances, monthly revenue/expenses/estimated profit, failed integrations/jobs) |
| `GET/POST` | `/api/v1/admin/bookings` | Owner | Paginated bookings search/filter + manual booking creation (respects payment/confirmation rules) |
| `GET/PATCH` | `/api/v1/admin/bookings/:ref` | Owner | Update booking, manage legs (`POST/PATCH /legs/:legId`), manage passengers, view full timeline |
| `GET/POST/PATCH` | `/api/v1/admin/crm/contacts` | Owner | Unified Customer + CRM directory, notes, tags (`POST/DELETE /:id/tags`), lead status, CLV, interaction timeline |
| `GET/POST/PATCH` | `/api/v1/admin/suppliers` | Owner | Transport & attraction supplier directory, service areas, LINE group IDs, bank/tax details |
| `GET/POST/PATCH` | `/api/v1/admin/suppliers/:id/contracts` | Owner | Supplier & agency rate contracts with effective dates and rate cards |
| `GET/POST/PATCH` | `/api/v1/admin/drivers` | Owner | External driver profiles, supplier link, LINE identity link, docs, availability, performance |
| `GET/POST/PATCH` | `/api/v1/admin/vehicles` | Owner | First-class vehicle fleet registry, classes, capacity, compliance dates |

### 2.6 Supplier Cost Approval & LINE Driver Dispatch (`/api/v1/admin/cost-approvals/*`, `/api/v1/admin/dispatch/*`)
| Method | Endpoint | Actor | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/admin/cost-approvals` | Owner | Queue of booking legs needing Owner supplier cost approval (with customer price, proposed cost, margin preview) |
| `POST` | `/api/v1/admin/bookings/:ref/legs/:legId/cost-approvals` | Owner | Propose or **Owner-approve** exact supplier cost (`approved_cost_minor`, `supplier_id`/`driver_id`). Any edit to an approved cost atomically marks prior approval `superseded` and clears `cost_approved` until re-approved. AI cannot call approve. |
| `POST` | `/api/v1/admin/bookings/:ref/legs/:legId/cost-approvals/:id/reject` | Owner | Reject proposed cost with reason |
| `GET` | `/api/v1/admin/dispatch/queue` | Owner | Live dispatch board: legs ready for dispatch (`cost_approved=true`, `supplier_accepted=false`), open LINE offers + expiry countdowns, active trips, exceptions |
| `POST` | `/api/v1/admin/dispatch/offers` | Owner | Broadcast LINE Flex Job Offer to eligible authorized LINE Driver Group(s) (requires valid active `supplier_cost_approvals` row; configurable timeout default `120` min) |
| `POST` | `/api/v1/admin/dispatch/offers/:offerId/cancel` | Owner | Cancel open job offer and notify LINE group |
| `POST` | `/api/v1/admin/dispatch/offers/:offerId/reoffer` | Owner | Escalate/re-distribute expired or rejected offer to alternate eligible group/drivers |

### 2.7 Payments, Refunds, Expenses, Payouts & Financial Ledger
| Method | Endpoint | Actor | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/payments/checkout` | Public / Customer | Create Stripe Checkout Session / PaymentIntent for `deposit`, `balance`, or `full` schedule item (`Idempotency-Key` required) |
| `GET` | `/api/v1/admin/payments` | Owner | Payment ledger, Stripe reconciliation, pending bank slips, discrepancies |
| `POST` | `/api/v1/admin/payments/cash-receipts` | Owner | Record verified cash/transfer receipt (atomic D1 batch, integer satang only, writes ledger entry) |
| `POST` | `/api/v1/admin/payments/slips/:id/decision` | Owner | Owner approves or rejects uploaded bank slip (atomic batch → `cash_receipts` + `financial_ledger_entries`) |
| `GET/POST` | `/api/v1/admin/refunds` | Owner | List refund requests; Owner approves & executes idempotent Stripe/manual refund + ledger entry |
| `GET/POST/PATCH` | `/api/v1/admin/expenses` | Owner | Record & Owner-approve trip/operating expenses with R2 receipt doc + ledger entry |
| `GET/POST` | `/api/v1/admin/payouts` | Owner | Build & Owner-approve atomic payout batches (`payouts` + `payout_items`, optional WHT, bank transfer ref, R2 slip) + ledger entry |
| `GET` | `/api/v1/admin/ledger` | Owner | Read-only filterable view & CSV export of immutable `financial_ledger_entries` |
| `GET/POST` | `/api/v1/admin/receipts` | Owner | Issue & download immutable official receipts / VAT tax invoices (replaces unpersisted `receipt-maker`) |

### 2.8 Live Trip Tracking, External Driver Links & Itineraries
| Method | Endpoint | Actor | Purpose |
|---|---|---|---|
| `GET` | `/api/v1/trips/:ref/live` | Customer / Share Token | Customer tracking state: leg status, pickup vs dropoff target, road polyline, live driver coordinates, ETA, standby photo |
| `GET` | `/api/v1/driver/assignments/:token` | Driver Token | Scoped job sheet for assigned leg only (never exposes unrelated bookings or pre-assignment PII) |
| `POST` | `/api/v1/driver/assignments/:token/status` | Driver Token | Idempotent status transition (`going_to_standby` → `standby` → **`passenger_verified`** → `trip_started` → `completed`, or `no_show`) |
| `POST` | `/api/v1/driver/assignments/:token/verify-passenger` | Driver Token | Separate passenger verification step (PIN / photo / confirmation) logged in `passenger_verifications` prior to `trip_started` |
| `POST` | `/api/v1/driver/assignments/:token/location` | Driver Token | Wired GPS breadcrumb ingestion (`sequence_number`, lat/lng, accuracy) triggering route deviation & stop detection |
| `POST` | `/api/v1/driver/assignments/:token/stop` | Driver Token | Driver stop declaration (reason, expected duration) |
| `POST` | `/api/v1/driver/assignments/:token/evidence` | Driver Token | Timestamped & GPS-stamped evidence photo upload to R2 |
| `GET/POST/PATCH/DELETE` | `/api/v1/admin/itineraries` | Owner | Multi-day itinerary CRUD, stop reordering, conflict detection, PDF export (`GET /api/v1/itineraries/:token/pdf` with EN/TH/ZH fonts) |

### 2.9 Webhooks, AI Operations, Reports, Settings & Audit Logs
| Method | Endpoint | Actor | Purpose |
|---|---|---|---|
| `POST` | `/api/v1/webhooks/stripe` | Stripe | Verified Stripe webhook (idempotent `payment_provider_events`, deposits/balances/refunds/disputes) |
| `POST` | `/api/v1/webhooks/line/driver` | LINE | Verified `x-line-signature` webhook for Driver Dispatch (authorized group/user check, atomic Accept/Reject postbacks, event logging) |
| `POST` | `/api/v1/webhooks/line/customer` | LINE | Verified `x-line-signature` webhook for 1:1 customer chat |
| `GET/POST` | `/api/v1/webhooks/whatsapp` | Meta | Verified `constantTimeEqual` GET challenge + `x-hub-signature-256` POST |
| `GET` | `/api/v1/admin/reports/{pnl,revenue,expenses,outstanding,funnel}` | Owner | Ledger-backed operational & financial reports + CSV exports |
| `GET/POST` | `/api/v1/admin/ai/activity` | Owner | Filterable immutable AI activity log across ALL AI call sites + human takeover & quote-draft review |
| `GET/PATCH` | `/api/v1/admin/settings` | Owner | Editable system settings (dispatch timeout, business hours, deposit policy, maintenance mode, AI flags) |
| `GET` | `/api/v1/admin/integrations/health` | Owner | Live config & recent webhook/delivery health for LINE, Stripe, Maps, Resend, WhatsApp, R2 |
| `GET` | `/api/v1/admin/audit-logs` | Owner | Paginated, filterable immutable system-wide audit log (including PII reveals) |
