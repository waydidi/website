# Sales Intelligence: status

Updated 7 December 2026. PR 0 + PR 1 merged as #324; PR 2 merged on `main` (`dcff8af`, off by default until `SALES_AI_QUOTE_APPROVAL` is set). Wave 1 (Anti-Ban Shield & Admin Inbox Visibility) shipped on `main` (`#398` / `2f8c495`). Wave 2 (Approved Templates, Multimodal Intake, Hourly/Multi-Leg & 1-Tap Stripe Checkout) is in flight across PR A (backend) and PR B (Admin Inbox & Checkout UI).

## Evidence

| Check | Before (main `35f51ca`) | After PR 0 + PR 1 |
|---|---|---|
| `npm run build` | pass | pass |
| `npm run lint` | 0 errors, 65 warnings | 0 errors, 65 warnings (none in changed files) |
| `npm run typecheck` | not recorded separately | pass |
| `npm run test:unit` | 1171 / 1171 pass | 1182 / 1182 pass (11 new in `tests/sales-ai-foundations.test.mjs`) |
| `npm run e2e` (Playwright) | not run locally | not run locally; CI runs it on the PR |

## Implemented (sandbox-ready, nothing customer-facing switched on)

| Item | Where | Tests |
|---|---|---|
| PR 0 audit, architecture, plan, decisions | `docs/sales-intelligence/` | n/a |
| AI activity log (F13 core): append-only, redacted, owner-only page and API, keyset paging, monthly cost with unknown-cost count, retention purge | `lib/sales-ai/activity-log.ts`, `lib/sales-ai/redact.ts`, `app/admin/ai-activity`, `app/api/admin/ai-activity` | redaction, owner-only (4 roles denied), filter validation, paging, dedupe, purge |
| Configurable models and price table version; unknown model = unknown cost, counted at highest known price in totals | `lib/sales-ai/model-config.ts`, `lib/cee/bot.ts` | resolve, malformed id, unknown cost |
| Guarded assistant send (F11 core): the reply insert checks takeover/pause/closed in the same statement; system notices unaffected | `lib/website-chat.ts` `addBotMessage(..., { onlyWhileNonActive })` | takeover before insert; takeover during the model call; system notice still sent |
| WhatsApp 24-hour window checked at send time; outside it the message is kept, marked `outside_window`, logged, not sent | `lib/website-chat.ts`, `lib/sales-ai/whatsapp-rules.ts` | inside/outside/future/missing; no network call outside window |
| WhatsApp media references (no download) and forward-only delivery statuses, idempotent on retries | `lib/sales-ai/channel-events.ts`, WhatsApp webhook | signature failure, retry dedupe, out-of-order statuses, failed after delivered ignored |
| Per-channel kill switch `ASSISTANT_DISABLED_CHANNELS` | `lib/cee/bot.ts` | model never called, logged once |
| Configurable Graph API version `WHATSAPP_GRAPH_VERSION` | `lib/channels/index.ts` | n/a (default unchanged) |
| Assistant renamed to "Waydidi Assistant" (owner request) | `lib/cee/name.ts` and text across chat/admin/Telegram | existing chat/Telegram tests updated to the new label |

## PR 2: quotes approved by the owner (sandbox-ready, off until `SALES_AI_QUOTE_APPROVAL` is set)

| Check | Result |
|---|---|
| `npm run build` | pass |
| `npm run lint` | 0 errors, 65 warnings (unchanged; none in changed files) |
| `npm run typecheck` | pass |
| `npm run test:unit` | 1196 / 1196 pass (14 new in `tests/sales-ai-quote-approval.test.mjs`) |

Implemented: transfer prices become owner-approved drafts on listed channels (the assistant never sees or states the price; no payment-link tool there); English Telegram card with car options, price source, Approve & send, other car, Edit price (reply prompt, single use), Reject, Take over; owner-only (active `owner` staff account linked to the Telegram user); revisioned single-use buttons; newer draft replaces older; approval blocked if another person has the chat, the chat is closed, the draft expired or the pickup is under 3 hours away; CRM quote valid 3 hours (or until pickup) linked to the chat's CRM contact and lead; one customer message in English/Thai/Chinese with the quote link; WhatsApp 24-hour window respected; interrupted sends reported, never repeated; "needs your price" drafts for routes without a published price; activity-log events for every step; retention purge.

Tested: no price or link reaches the model; website chats unchanged when only WhatsApp is listed; operations, support, unknown users, bots and a deactivated owner refused; stale buttons refused; price prompt rules; concurrent double tap sends once; Thai message; superseded drafts; takeover/closed/expired blocks; outside-window approval recorded as not delivered; manual-price drafts; reject and take over; Telegram webhook secret and group check; retention.

Not built (decisions D16–D18): hourly quotes (go to staff), multi-leg quotes (PR 4), "Ask customer" / "Edit message" buttons (use Take over), margin floor (dropped, D20).

To try it on the test number: set `SALES_AI_QUOTE_APPROVAL=whatsapp`, make sure your Telegram account is in the Telegram team list and linked to your owner staff account, then message the test number for a transfer price.

## Wave 1: Anti-Ban Shield & Admin Inbox Visibility (shipped on `main`, #398)

Built from the 7 December 2026 Meta Anti-Ban & Coexistence security audit before connecting live number `+66 63 206 4884`:

- **PR A (Backend Anti-Ban & Coexistence Hardening):** Hard domain-scoped Waydidi Assistant prompt (Meta Jan 15, 2026 general-purpose AI compliance), WhatsApp idle-nudge exclusion (`sendIdleNudges` scoped to `web`), `smb_message_echoes` Coexistence sync + automatic `bot_paused` (`coexistence_app_reply`), multilingual `STOP` opt-out detection & suppression, Meta error-code circuit breakers (`131048` / `131049` / `130472` / `131026` / `131056` / `130429`) + per-recipient bot burst caps, Graph API version upgrade off expiring `v21.0`, and additive WhatsApp delivery/window/opt-out/pause fields on `/api/admin/chat`.
- **PR B (Admin Inbox WhatsApp Status UI):** `components/chat-admin/whatsapp-status.tsx`, `components/chat-admin/inbox.tsx`, and `tests/chat-admin-whatsapp-ui.test.mjs` — per-message WhatsApp delivery badges (`Sent`, `Delivered`, `Read`, `Failed (code)`, `Not sent · 24h window closed`, `Not sent · Customer opted out`, `Paused · Meta rate protection`), live 24-hour customer-service window countdown banner & composer guard, `Opted Out (STOP)` warning + explicit active-booking override toggle, Coexistence/pause reason pills (`Replied from WhatsApp App · AI paused`), sidebar status indicators, and right-panel `WhatsApp status` summary card.

## Wave 2: Approved Templates, Multimodal Intake & 1-Tap Checkout

- **PR A (Backend Templates, Multimodal AI Intake & Hourly/Multi-Leg Stripe Checkout):** Meta WhatsApp template sending API (`POST /api/admin/chat` `action: "send_template"`) with STOP/marketing enforcement, inbound image/flight/slip/voice extraction and slip-review queue linking, hourly & multi-leg quote fields (`service_type`, `hours`, `legs_json`), and direct 1-tap Stripe / cash checkout on `POST /api/quotes/[token]` and `/api/chat-pay/[id]`.
- **PR B (Admin Inbox Templates/Media & Mobile-First Checkout UI):**
  - `components/chat-admin/whatsapp-template-drawer.tsx` + `components/chat-admin/inbox.tsx`: 1-click **Send Approved Template** slide-over drawer (from closed-24h composer guard and WhatsApp header toolbar) supporting all 5 Meta EN/TH templates (`waydidi_booking_confirmed`, `waydidi_driver_assigned`, `waydidi_quote_ready`, `waydidi_support_reopen`, `waydidi_quote_followup`), Utility vs. Marketing badges, conversation auto-prefill, live WhatsApp bubble preview, strict STOP opt-out guardrails (Marketing blocked; Utility requires explicit active-booking confirmation), and Meta error handling (incl. `132001`).
  - `components/chat-admin/whatsapp-media-card.tsx` + `components/chat-admin/inbox.tsx`: inline image thumbnails, AI-extracted **Flight Ticket** cards (with verification banner), **Payment Slip** status cards (never shown as paid unless `approved`, with 1-click link to Slip Review Queue), and **Voice Note** transcript cards.
  - `app/quote/[token]/page.tsx`, `components/crm/quote-accept.tsx`, `app/chat-pay/[id]/page.tsx`, and `app/chat-pay/[id]/pay-button.tsx`: WhatsApp in-app browser mobile-first (`390px`) & desktop 1-tap checkout supporting Private Transfer, Hourly Chauffeur, and Multi-Leg quotes, Stripe (Card / Apple Pay / Google Pay / PromptPay) + Pay Cash options, legacy full-booking form link, and WCAG AAA orange-button contrast (`bg-brand text-ink`).
  - `tests/chat-admin-wave2-ui.test.mjs`: unit & contract tests covering template drawer guards/previews, media card logic, checkout payloads, and contrast checks.

## Behaviour changes to know about

- A staff reply on WhatsApp more than 24 hours after the customer's last message is no longer attempted as free-form text (Meta would reject it). The Admin Inbox displays a live 24-hour window countdown, disables free-form sends once closed, provides a 1-click **Send Approved Template** drawer, and marks any unsent message clearly (`Not sent · 24h window closed`).
- Opted-out WhatsApp customers (`STOP`) show an `Opted Out (STOP)` indicator in the Admin Inbox; Marketing templates are blocked completely and manual or Utility template replies require explicit active paid booking confirmation.
- Customers opening `/quote/[token]` from WhatsApp can confirm and pay online (Stripe Card / Apple Pay / Google Pay / PromptPay) or confirm Pay Cash in one step, with a secondary link to the legacy full booking form for extras.
- Payment confirmations on WhatsApp more than 24 hours after the customer's last message are likewise not sent as free-form text (they would fail at Meta). Website and email confirmations are unaffected.

## Blocked / needs the owner

- WhatsApp is on a Meta test number. Live number +66 63 206 4884 and coexistence: not touched.
- Approved WhatsApp templates: none yet (needed for follow-ups and messages outside 24 hours).
- Open question in `decisions.md`: approved WhatsApp templates (PR 5).

## Deferred to later PRs

PR 4 multi-leg, images, itineraries; PR 5 lead scoring, follow-ups, lost-quote analysis. Daily Sales Report stays excluded.

## Worker variables (all optional; defaults keep today's behaviour)

`SALES_AI_QUOTE_APPROVAL` (PR 2), `AI_MODEL_FAST`, `AI_MODEL_SMART`, `ASSISTANT_DISABLED_CHANNELS`, `AI_ACTIVITY_RETENTION_DAYS`, `WHATSAPP_GRAPH_VERSION`. The new tables are created on first use and by `drizzle/0127_sales_ai_foundations.sql` and `drizzle/0128_ai_quote_drafts.sql`.
