# Waydidi Travel — Security & Compliance Requirements

**Scope:** Single-Owner Admin Security, Customer Isolation, External Driver/Supplier Scoped Access, Financial & AI Guardrails, PDPA Data Protection, Webhook Security, and Automated Security Testing.  
**Audit Baseline:** Grounded in verified findings from Stage 0 inspection of `worker/index.ts`, `lib/staff-security.ts`, `lib/customer-auth.ts`, `lib/field-crypto.ts`, `lib/pii.ts`, `lib/trip-access.ts`, `lib/turnstile.ts`, and all 184 API routes.

---

## 1. Single-Owner Authentication & Account Hardening

Waydidi has **one internal administrator: the Owner**. All internal staff roles (`operations`, `finance`, `editor`, `support`), staff creation UIs (`/admin/staff`), and multi-staff permissions are prohibited under the target model.

### Required Controls (Closing Verified Audit Gaps)
| Requirement | Current State (Audit Evidence) | Target Security Requirement |
|---|---|---|
| **Strong Password Hashing** | PBKDF2-HMAC-SHA256, 100k iterations, 16-byte salt, constant-time compare (`lib/staff-security.ts:14-26`) | Preserve PBKDF2-SHA256 (Workers WebCrypto max 100k iterations); enforce min 14-char passphrase policy; prohibit common/reused passwords. |
| **Mandatory TOTP MFA** | Implemented & mandatory (`lib/staff-security.ts:27-70`), AES-256-GCM encrypted secret, `last_totp_step` anti-replay | Preserve mandatory TOTP MFA; require fresh TOTP confirmation before password change, recovery-code rotation, or sensitive system setting edits. |
| **MFA Recovery Codes** | **MISSING** (lockout requires manual DBA SQL reset) | Implement 10 single-use CSPRNG recovery codes stored SHA-256 hashed in `owner_recovery_codes`; atomic single-use consumption; alert Owner via email/Telegram when a recovery code is used. |
| **Secure Password Change & Recovery** | **MISSING** | Add authenticated password change (requires current password + fresh TOTP + revokes all other sessions) and out-of-band Owner recovery link flow (short-lived HMAC token to verified Owner email + TOTP or recovery code required). |
| **Session Management & Idle Timeout** | `components/admin-key-login.tsx:14` defaults `remember = true` → **30-day session bypassing 30-min idle timeout** (`lib/staff-security.ts:70`) | Default `remember = false` (8-hour max, 30-min idle timeout). Even if extended session is selected, enforce a strict sliding idle timeout (e.g., max 24h idle, 7d absolute). Provide Owner UI to view all active sessions and revoke any/all sessions immediately. |
| **Login History & Suspicious-Login Protection** | **MISSING** (`staff_sessions` stores no IP/UA; failed attempts not persisted) | Persist every login attempt (`success`, `bad_password`, `bad_mfa`, `locked`, `revoked`) in immutable `owner_login_history` with hashed IP, Cloudflare country/ASN, and User-Agent. Add per-username exponential lockout, Turnstile verification on `/api/v1/auth/owner/login`, and immediate email/Telegram alert on new country/device login or ≥5 consecutive failures. |
| **Defense-in-Depth Authz** | Worker edge gate (`worker/index.ts:71-86`) + uneven in-route checks (`refunds`, `payouts`, `trips/commissions` missing explicit checks) | Enforce **both** Worker edge gate AND explicit `requireOwner()` check inside every `/api/v1/admin/*` route handler (zero reliance on a single layer). |

---

## 2. Customer Authentication & Strict Ownership Isolation

### Controls to Preserve & Extend
- **Preserve Existing Strong Controls:** Unbiased 6-digit email OTP (`lib/customer-auth.ts`, 10m TTL, max 5 attempts, IP + email rate limits, anti-enumeration), PKCE/state/nonce OAuth for Google/Apple/LINE/Facebook (`lib/social-auth.ts`), verified-email-only identity linking (`lib/social-customer.ts:17-30`), and `ownedBy(customer)` scoping on every booking, receipt, slip, place, passenger, and billing profile.
- **Native Mobile App Token Security (Phase 5 Ready):**
  - Support `Authorization: Bearer <token>` on `/api/v1/customer/*` and `/api/v1/bookings/*` using 256-bit opaque random tokens stored SHA-256 hashed in `customer_sessions` (never unsigned or unrevocable long-lived JWTs).
  - Support per-device revocation and "Sign out all devices".
- **CSRF Protection:** All cookie-authenticated mutating requests MUST validate `Origin` (`sameOrigin`) and `Content-Type: application/json` (or multipart boundary for file uploads).

---

## 3. External Driver & Supplier Access Security (LINE + Scoped Links)

Drivers and suppliers are **external business contacts**—never internal admin accounts.

### 3.1 LINE Driver Dispatch Security Controls
1. **Webhook Signature Verification:** Verify `X-Line-Signature` (HMAC-SHA256 base64) using `constantTimeEqual` against raw request body BEFORE parsing JSON. Reject missing/invalid signatures with `401`.
2. **Replay Deduplication:** Deduplicate inbound LINE `webhookEventId` in D1 so replayed deliveries cannot trigger duplicate actions or messages.
3. **Allowlist Enforcement:**
   - Validate `source.groupId` against active `line_driver_groups` before posting or processing group actions.
   - Validate `source.userId` against verified, active `line_driver_identities` before allowing job acceptance, rejection, or status updates.
4. **Pre-Assignment PII Redaction (Hard Rule):**
   - LINE Job Offer Flex Cards MUST ONLY include: Job ID, Service Type, Date, Pickup Time, Passenger Count, Luggage, Pickup Area (general district/airport), Drop-off Area, Vehicle Type, Approved Driver Cost, Accept/Reject buttons.
   - **MUST NEVER disclose before assignment:** Customer name, phone number, email, flight number, exact hotel/residence pickup address, booking total paid by customer, or sensitive notes.
5. **Postback Tamper Resistance & Atomic Claim Locking:**
   - Never trust postback payload values (cost, leg, status); always re-read canonical state from D1.
   - Execute job acceptance inside an atomic D1 conditional write (`UPDATE line_job_offers SET status='accepted', accepted_driver_id=?, accepted_at=? WHERE id=? AND status='open' AND expires_at > ?`) backed by a partial unique index on `booking_leg_id WHERE status='accepted'`.
   - Record every accept attempt, win, rejection, and expiry in immutable `line_job_offer_events`.

### 3.2 Scoped Driver Web Links (`/driver/trip/[token]`)
- Tokens are 48-char CSPRNG hex, SHA-256 hashed in `booking_assignments.token_hash`, scoped strictly to **one `booking_leg_id`**, revocable immediately on reassignment/cancellation, and auto-expiring after trip completion.
- A driver token MUST NEVER grant access to other legs of the same booking, unrelated bookings, customer billing/payment details, or previously uploaded driver bank details.
- **Hardening Target:** Prefer `HttpOnly; Secure; SameSite=Strict` driver cookie where supported; minimize `sessionStorage` fallback exposure (`lib/driver-token.ts`) by tightening CSP (`worker/index.ts:230`) to eliminate `'unsafe-inline'` in `script-src` via nonces/hashes.

---

## 4. Financial Integrity & AI Security Guardrails

### 4.1 Financial Controls
1. **Integer Satang Only:** All financial calculations, storage (`*_minor`), API payloads, and ledger entries MUST use integer satang (never `REAL` or IEEE-754 floats). Fix `lib/cash-collection.ts:18` and `app/api/checkout/route.ts:382,455` in Phase 1.
2. **Server-Side Pricing & Fail-Closed Contracts:** Never trust frontend prices/totals/discounts. Re-calculate from server tables at checkout. Agency bookings without a valid active contract for the service date MUST fail closed (`422`), never falling back to retail rates.
3. **Append-Only Ledger & Triggers:** All financial receipts, cash receipts, refunds, cost approvals, payouts, and `financial_ledger_entries` MUST be protected by SQLite `BEFORE UPDATE` and `BEFORE DELETE` `RAISE(ABORT, ...)` triggers.
4. **Atomic Transactions & Idempotency:** Every money-moving operation (checkout, webhook settlement, slip approval, cash receipt, refund reservation, payout batch) MUST run in one guarded D1 `batch` with a unique idempotency key.
5. **Owner-Only Approval Gates:**
   - **Supplier Cost Approval:** Only the Owner can approve supplier costs; any post-approval cost edit invalidates the previous approval (`superseded`) and requires fresh Owner approval before dispatch/payout.
   - **Refunds & Payouts:** Only the Owner can approve refunds, expenses, and supplier/driver payouts.
   - **Status Separation:** Keep `cost_approved`, `supplier_accepted`, and `customer_confirmed` strictly separate—never display a booking or driver as confirmed until its exact conditions are satisfied.

### 4.2 AI Security Boundaries
- **Hard Prohibitions (Enforced in Code & Tool Definitions):** AI modules (`lib/cee/*`, `lib/sales-ai/*`, `lib/payment-slip-ocr.ts`, `lib/telegram/*`) MUST NOT have tools or code paths to:
  - Approve supplier costs.
  - Approve refunds or supplier/driver payouts.
  - Auto-approve payment slips (`WAYDIDI_SLIP_AUTO_APPROVE` permanently disabled; OCR is advisory extraction only).
  - Alter confirmed booking prices or confirm supplier assignments without valid acceptance.
  - Delete business records, deploy code, or modify production config.
- **Untrusted Input Handling:** Treat all LLM outputs, customer chat messages, uploaded slips, and external webhooks as untrusted; validate with strict Zod schemas before any DB write.
- **Mandatory Auditability:** Every AI invocation across the entire platform (chat, quote drafts, slip OCR, translations, itinerary/booking builders, FB leads) MUST log to immutable `ai_activity_log` with redaction (`lib/sales-ai/redact.ts`), booking/customer reference, model, tokens, USD cost micros, and approval status.

---

## 5. Data Protection (PDPA), Encryption & Secret Hygiene

| Control | Current Audit Finding | Target Requirement |
|---|---|---|
| **Field Encryption (`PII_ENCRYPTION_KEY`)** | Strong AES-256-GCM + AAD (`lib/field-crypto.ts`), but **fails open to plaintext** when key unset (`lib/pii.ts:22-26`) and lacks key rotation. | In Staging/Production, **fail closed** (refuse to write bank numbers / tax IDs if `PII_ENCRYPTION_KEY` is missing). Add key-version prefix (`enc:v2:<kid>:...`) to support safe zero-downtime key rotation. |
| **Plaintext Bank Numbers in Chats** | `lib/line.ts:83-86` & Telegram driver bank alerts send plaintext bank account numbers into chat messages. | Stop sending raw bank account numbers in LINE/Telegram chats; send masked last-4 digits + deep link to Owner Dashboard (`SensitiveValue` reveal logged in `audit_logs`). |
| **Secret Separation** | `lib/trip-secret.ts:6` falls back to `WAYDIDI_ADMIN_SESSION_SECRET` if `WAYDIDI_TRIP_PIN_SECRET` is unset. | Require distinct, dedicated secrets (`WAYDIDI_ADMIN_SESSION_SECRET`, `WAYDIDI_TRIP_PIN_SECRET`, `PII_ENCRYPTION_KEY`, `RATE_LIMIT_SALT`, `LINE_DRIVER_CHANNEL_SECRET`, `LINE_CUSTOMER_CHANNEL_SECRET`); fail closed if any required secret is unset in production. |
| **Turnstile Bot Protection** | Fails open (`return true`) when `TURNSTILE_SECRET_KEY` is unset (`lib/turnstile.ts:16`); not applied to admin login. | Enforce Turnstile on admin login, customer OTP, and public lead forms; alert in `/admin/integrations/health` if unconfigured in production. |
| **Log Sanitization** | `admin.email` logged to console in 11+ admin routes; raw `error` objects logged in 5 routes (`crm`, `itinerary`, `forms`, `driver/trips`, `line`). | Strip emails, phone numbers, tokens, and raw upstream error payloads from `console.*`; write structured redacted logs (`actorId`, `errorCode`, `requestId`) and route audit events to `audit_logs`. |
| **Private File Storage** | Production R2 disabled (`vite.config.ts:20-26`); files chunked in D1. | Store all KYC docs, slips, receipts, contracts, and trip evidence in **private Cloudflare R2** (no public bucket access), served only through authenticated ownership-checked endpoints with `Cache-Control: private, no-store` and sandbox CSP headers. |
| **HTTP Headers & CSP** | Strong HSTS/XFO/Referrer-Policy; CSP allows `'unsafe-inline'` in `script-src` & `style-src` (`worker/index.ts:230`). | Migrate inline bootstrap scripts to nonce/hash-based CSP to remove `'unsafe-inline'` from `script-src`. |
| **Webhook Verification** | Strong HMAC on Stripe/LINE/Telegram/WhatsApp POST; WhatsApp GET uses `===` (`whatsapp/webhook/route.ts:13`). | Use `constantTimeEqual` on ALL secret/token comparisons including WhatsApp GET verification; add replay deduplication on LINE webhooks. |

---

## 6. Immutable Audit Logging (`audit_logs`)

Every critical event MUST write an immutable row to `audit_logs` (protected by SQLite `BEFORE UPDATE` / `BEFORE DELETE` triggers):
- Owner login, failed login, MFA enrollment/recovery-code use, password change, session revocation.
- Supplier cost proposal, Owner approval, rejection, and superseding invalidation.
- LINE job offer dispatch, driver acceptance/rejection, manual assignment/reassignment.
- Booking creation, manual booking, price/route edit, cancellation, status override.
- Payment reconciliation, cash receipt, bank slip approval/rejection, refund approval/execution, expense approval, payout batch approval/payment, official receipt issuance.
- Sensitive PII reveal/export (`sensitive_access_log` unified into or surfaced alongside `audit_logs` in `/admin/audit-logs`).
- System settings, maintenance mode, and integration configuration changes.

---

## 7. Verification Matrix — 15 Critical Security Test Scenarios (CI Mandatory)

All 15 scenarios from Master Prompt Section 15 MUST have automated integration/API tests running in CI on every push:

| # | Critical Test Scenario | Target Phase | Automated Verification Strategy |
|---|---|---|---|
| 1 | Customer cannot access another customer's booking, receipt, slip, or profile | Phase 1 (expand E2E) | Unit/D1 (`tests/customer-accounts.test.mjs`) + new Playwright multi-customer isolation spec |
| 2 | Unauthenticated user cannot access Owner administration (UI & API) | Phase 1 | Worker edge gate + in-handler `requireOwner()` tests across all `/api/v1/admin/*` routes |
| 3 | Only the Owner can approve supplier costs | Phase 3 | API authz test rejecting unauthenticated/customer/AI/driver callers on `/cost-approvals` |
| 4 | Unassigned drivers cannot see complete customer information | Phase 3 | Assert LINE Job Offer Flex JSON contains zero customer name/phone/email/exact address/flight |
| 5 | Two drivers cannot successfully accept the same job | Phase 3 | Concurrent `Promise.all` webhook POSTs to `/api/v1/webhooks/line/driver` asserting exactly 1 win + 1 `JOB_ALREADY_TAKEN` |
| 6 | Supplier cost change invalidates previous approval | Phase 3 | Test editing approved cost marks prior `supplier_cost_approvals` row `superseded` and blocks dispatch until re-approved |
| 7 | Payment webhook cannot create duplicate payments | Phase 1 | Live signed/replayed/tampered POST test against `app/api/webhooks/stripe/route.ts` & `/api/v1/webhooks/stripe` |
| 8 | Cancelled booking cannot silently return to confirmed status | Phase 2 | State-machine guard test rejecting `cancelled -> confirmed` via API, webhook, or manual edit |
| 9 | Unaccepted supplier cannot appear as confirmed | Phase 2–3 | Assert customer booking/tracking API hides driver & marks supplier unconfirmed until explicit acceptance committed |
| 10 | Customer cannot manipulate prices through frontend requests | Phase 1–2 | Tampered total/discount/vehicle/promo/route-stop POST tests on `/api/v1/bookings` & `/api/checkout` |
| 11 | Refunds and payouts require Owner approval | Phase 3 | Authz + state-machine tests enforcing Owner session + audit log on `/api/v1/admin/refunds` & `/payouts` |
| 12 | LINE Webhooks must be validated before processing | Phase 3 | Missing/invalid `X-Line-Signature`, tampered body, replay `webhookEventId`, unauthorized group/user ID tests |
| 13 | External drivers cannot access unrelated bookings | Phase 3 | Driver token A requesting booking/leg/evidence B returns `403`/`404` |
| 14 | Owner MFA, recovery codes, and session revocation work correctly | Phase 1 | Full login → TOTP → anti-replay → recovery-code single-use → session revoke → immediate `401` test |
| 15 | AI cannot execute restricted financial actions without Owner approval | Phase 1 & 4 | Verify AI toolsets exclude cost/refund/payout approvals, slip OCR never auto-posts receipts, and every AI call logs to `ai_activity_log` |
