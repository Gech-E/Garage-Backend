# 7. Folder and File Structure

**Project:** Meda Garage · **Status:** Final draft v1.0 (for review) · **Date:** 29 Dec 2026
**Phase:** P1 for sections 7.0 to 7.9. P2 files are in 7.10 and are not created in the P1 build.
**Depends on:** 4. Database, 5. API, 6. Frontend
**Feeds into:** PR reviews (Template Steward and PR Steward), 8. Function spec, 9. Test plan

> This is the file list the reviewers check every PR against. A file in a PR that is not listed here is a question for the team, not an assumption. Add the file to this doc in the same PR.

---

## 7.0 Repository layout

```
meda-garage/
├── backend/          Node 22 LTS, Express 5, TypeScript, Prisma, PostgreSQL 16
├── web/              React 19, Vite, TypeScript, Tailwind, shadcn/ui, TanStack Query, Zustand
│                     Contains: admin dashboard, merchant web, public legal pages
├── mobile/           React Native with Expo, TypeScript (D-14)
│   ├── src/shells/customer/
│   ├── src/shells/merchant/
│   └── src/shells/rider/
├── packages/
│   ├── contracts/    Shared TypeScript types and Zod schemas for API shapes (single source)
│   ├── money/        Santim math, display formatting, fee and discount helpers (pure, no I/O)
│   └── i18n/         String tables: en and am
├── e2e/              Browser and device end-to-end tests
├── infra/            Deployment, environment templates, backup and alert configs
├── docs/             This documentation set (docs 3 to 9), SRS, runbooks
├── .github/          CI workflows, PR template, CODEOWNERS
├── .husky/           Pre-commit and pre-push hooks
├── AGENTS.md         Rules for AI tools (copy the pattern from the team repo)
└── README.md
```

**Rules**

- `backend/`, `web/` and `mobile/` each have their own `package.json` and lockfile. They are **not** one npm workspace (same rule as the worksim repo, so dependencies never leak between apps). `packages/*` is consumed by copy-in versioned release, or by a path alias the team agrees on (D-18).
- No app code at repo root.
- `packages/money` has no database, HTTP or time access. Every function takes its inputs as arguments. This keeps money rules easy to test (NFR-13).
- `packages/contracts` is the only place the API shapes are written as code. Backend validates requests with them. Web and mobile use the same types. This enforces "API contract changes land on both sides together" (doc 5, team guideline).

---

## 7.1 Backend (`backend/`)

### 7.1.1 Top-level layout

```
backend/
├── prisma/
│   ├── schema.prisma
│   ├── migrations/             Prisma generated + hand-written SQL (DB-01 to DB-21)
│   └── seed/                   Seed data (cities, categories, policies, config, admin)
├── src/
│   ├── app.ts                  Express app factory (no listen here)
│   ├── server.ts               Starts HTTP server and workers
│   ├── config/                 Env loader and typed config (no secrets in code)
│   ├── routes/                 Wiring only. No logic.
│   ├── controllers/            Read request, call service, shape response
│   ├── services/               Business rules. Calls repos and integrations.
│   ├── repos/                  Prisma queries (see 7.1.4 note)
│   ├── middlewares/            Auth, roles, validation, rate limit, idempotency, errors
│   ├── schemas/                Zod request schemas (re-export from packages/contracts)
│   ├── serializers/            DB row to public API shape (no hidden fields leak)
│   ├── money/                  Thin wrapper over packages/money with DB types
│   ├── statemachines/          Order, delivery, shop, listing, payment transitions
│   ├── integrations/           One file per external provider (see 7.1.5)
│   ├── jobs/                   Worker entry, job handlers, scheduler (DB-backed)
│   ├── webhooks/               Signature check and parsers (raw body)
│   ├── security/               Hashing, OTP, encryption, token families, signed URLs
│   ├── utils/                  Stateless helpers: ApiError, response envelope, time, ids
│   └── types/                  Express augmentation, shared internal types
└── tests/                      Mirrors src/ exactly (7.1.6)
```

Note on folder name: the team template uses `middlewares/` (AGENTS.md in the worksim repo), while the doc 9 pattern uses `middleware/`. **Pick one before the first PR (D-19). This doc uses `middlewares/` to match the template.** The test folder must match.

### 7.1.1a Root and tooling files (this repository)

| File | Purpose |
|---|---|
| Dockerfile | Multi-stage build. `runtime` target (non-root, production deps only, health check) and `migrate` target (`prisma migrate deploy`) |
| .dockerignore | Keeps `.env`, `.git`, tests and docs out of the image |
| docker-compose.yml | Local Postgres 16. Profile `app` adds the migrate job and the API |
| prisma.config.ts | Prisma CLI config (schema and migrations paths, `DATABASE_URL`) |
| eslint.config.js | ESLint flat config (typescript-eslint, Prettier compatible) |
| vitest.config.ts | Test config and safe test env values |
| commitlint.config.js | Conventional Commits rules for the `commit-msg` hook |
| .husky/pre-commit | lint-staged (ESLint and Prettier on staged files) |
| .husky/commit-msg | commitlint |
| .husky/pre-push | Lint, format check, typecheck and all tests |
| .github/workflows/ci.yml | Quality, tests on Postgres 16, audit and secret scan, Docker image smoke test |
| .github/workflows/pr-policy.yml | Checks the PR description sections |
| .github/pull_request_template.md | PR description template that passes the PR policy |
| .github/dependabot.yml | Weekly updates for npm, GitHub Actions and Docker |
| .editorconfig, .gitattributes, .prettierignore | Line endings and formatting |
| tests/helpers/testApp.ts | Small Express app with the real middlewares for HTTP tests (helper, not a mirror test) |

### 7.1.2 Layer rules (checked in review)

| Layer | May call | Must not |
|---|---|---|
| routes | middlewares, controllers | Contain logic, call services or Prisma |
| controllers | services, serializers | Call Prisma, read raw env, make HTTP calls to providers |
| services | repos, integrations, statemachines, money, security, jobs (enqueue only) | Read `req`, set cookies, send HTTP responses |
| repos | Prisma | Contain business rules |
| integrations | HTTP clients, provider SDKs | Log secrets or full payloads |
| jobs | services | Call controllers |
| webhooks | services (after signature and replay check) | Trust parsed JSON before the signature check |
| statemachines | nothing (pure) | Do I/O |
| money | nothing (pure) | Read time or DB |

Repo layer note: the team's template calls Prisma from services directly, and AGENTS.md says the repo layer is a deliberate open decision. This doc **adds** `repos/` for the money, stock and order paths only, because transaction and lock rules are easier to test there. Decision D-20: either add `repos/` everywhere or nowhere. Do not mix two patterns in one module.

### 7.1.3 Backend files: identity and security

| File | Type | Purpose | Depends on | Test file |
|---|---|---|---|---|
| src/routes/auth.routes.ts | Route | Mounts `/auth/*` | auth.controller | tests/routes/auth.routes.test.ts |
| src/controllers/auth.controller.ts | Controller | OTP, register, login, refresh, logout, password, phone, sessions | auth.service, otp.service, session.service | tests/controllers/auth.controller.test.ts |
| src/services/auth.service.ts | Service | Register, password login, lockout, social link | repos/user.repo, security/password, session.service | tests/services/auth.service.test.ts |
| src/services/otp.service.ts | Service | Request OTP, limits, verify, lock | repos/otp.repo, security/otp, integrations/sms | tests/services/otp.service.test.ts |
| src/services/session.service.ts | Service | Create, rotate, revoke, family reuse | repos/session.repo, security/tokens | tests/services/session.service.test.ts |
| src/services/social.service.ts | Service | Google and Facebook token verify, link rules | integrations/google, integrations/facebook | tests/services/social.service.test.ts |
| src/services/mfa.service.ts | Service | TOTP setup, verify, recovery codes | security/totp | tests/services/mfa.service.test.ts |
| src/services/user.service.ts | Service | Profile, avatar, deactivate, deletion request | repos/user.repo, services/data-request.service | tests/services/user.service.test.ts |
| src/services/data-request.service.ts | Service | Export and deletion steps, blockers | repos, jobs | tests/services/data-request.service.test.ts |
| src/middlewares/auth.middleware.ts | Middleware | Reads access token (cookie or Bearer), checks status | security/tokens, repos/user.repo | tests/middlewares/auth.middleware.test.ts |
| src/middlewares/role.middleware.ts | Middleware | `requireRole(...)`, `requireMfa()` | — | tests/middlewares/role.middleware.test.ts |
| src/middlewares/owner.middleware.ts | Middleware | Ownership helper per resource type | repos | tests/middlewares/owner.middleware.test.ts |
| src/middlewares/rate-limit.middleware.ts | Middleware | Named limits from config (5.4) | utils/rate-store | tests/middlewares/rate-limit.middleware.test.ts |
| src/middlewares/idempotency.middleware.ts | Middleware | Idempotency-Key handling | repos/idempotency.repo | tests/middlewares/idempotency.middleware.test.ts |
| src/middlewares/validate.middleware.ts | Middleware | Zod validation for body, params, query (uses `req.validatedQuery`, Express 5 getter rule) | schemas | tests/middlewares/validate.middleware.test.ts |
| src/middlewares/error.middleware.ts | Middleware | Maps ApiError and unknown errors. No stack or SQL to client. | utils/api-error | tests/middlewares/error.middleware.test.ts |
| src/middlewares/request-id.middleware.ts | Middleware | Adds `X-Request-Id`, passes to logger | utils | tests/middlewares/request-id.middleware.test.ts |
| src/middlewares/app-version.middleware.ts | Middleware | 426 when app too old (NFR-66) | config | tests/middlewares/app-version.middleware.test.ts |
| src/middlewares/maintenance.middleware.ts | Middleware | 503 when maintenance on (FR-230) | repos/announcement.repo | tests/middlewares/maintenance.middleware.test.ts |
| src/security/password.ts | Util | Argon2id hash and verify, common-password list check | argon2 | tests/security/password.test.ts |
| src/security/otp.ts | Util | 6-digit generate, HMAC hash, constant-time compare | crypto | tests/security/otp.test.ts |
| src/security/tokens.ts | Util | Access JWT (15 min), refresh opaque token, hash | jsonwebtoken, crypto | tests/security/tokens.test.ts |
| src/security/encryption.ts | Util | AES-256-GCM for PII fields, key from secrets | crypto | tests/security/encryption.test.ts |
| src/security/blind-index.ts | Util | Keyed hash for lookup of encrypted fields | crypto | tests/security/blind-index.test.ts |
| src/security/signed-url.ts | Util | 15-minute signed URLs for private files (FR-247) | storage | tests/security/signed-url.test.ts |
| src/security/totp.ts | Util | TOTP and recovery code hashes | otplib | tests/security/totp.test.ts |
| src/security/common-passwords.ts | Data | 1,000 common passwords (FR-010) | — | tests/security/common-passwords.test.ts |
| src/utils/auth-cookies.ts | Util | Set and clear the access, refresh and csrf cookies (controllers only) | — | tests/utils/auth-cookies.test.ts |
| src/middlewares/csrf.middleware.ts | Middleware | CSRF double submit: `X-CSRF-Token` must match the `csrf` cookie on cookie-authenticated writes | — | tests/middlewares/csrf.middleware.test.ts |
| src/config/db.ts | Config | Prisma client with the pg driver adapter | — | — |
| src/constants/index.ts | Constants | HTTP status, error codes (5.5), roles, cookie names | — | — |
| src/routes/system.routes.ts | Routes | `GET /health` (liveness) and `GET /ready` (database check) | — | tests/routes/system.routes.test.ts |
| src/generated/prisma/ | Generated | Prisma client output. Not in Git; made by `prisma generate` | — | — |

### 7.1.4 Backend files: catalog, listings and merchant

| File | Type | Purpose | Test file |
|---|---|---|---|
| src/routes/shops.routes.ts | Route | `/shops/*` merchant and public | tests/routes/shops.routes.test.ts |
| src/controllers/shop.controller.ts | Controller | Onboarding steps, submit, hours, staff | tests/controllers/shop.controller.test.ts |
| src/services/shop.service.ts | Service | Wizard state, submit, re-verify rules, TIN check | tests/services/shop.service.test.ts |
| src/services/shop-verification.service.ts | Service | Admin approve, reject, request info | tests/services/shop-verification.service.test.ts |
| src/services/shop-staff.service.ts | Service | Owner and staff roles | tests/services/shop-staff.service.test.ts |
| src/services/shop-hours.service.ts | Service | Open and closed rules, urgent toggle, auto-close | tests/services/shop-hours.service.test.ts |
| src/services/payout-account.service.ts | Service | Payout details, OTP, 24-hour hold | tests/services/payout-account.service.test.ts |
| src/controllers/listing.controller.ts | Controller | Listing CRUD, publish, hide, archive, stock | tests/controllers/listing.controller.test.ts |
| src/services/listing.service.ts | Service | Listing rules, discount calc via money, status changes | tests/services/listing.service.test.ts |
| src/services/stock.service.ts | Service | `reserveStock`, `releaseStock`, `consumeStock`, stale check | tests/services/stock.service.test.ts |
| src/services/listing-history.service.ts | Service | Append price and quantity history | tests/services/listing-history.service.test.ts |
| src/services/moderation.service.ts | Service | Keyword rules, queues, suspend | tests/services/moderation.service.test.ts |
| src/services/part-proposal.service.ts | Service | New catalog part, duplicate check | tests/services/part-proposal.service.test.ts |
| src/services/import.service.ts | Service | CSV and XLSX parse, row validation, idempotent upsert, error report | tests/services/import.service.test.ts |
| src/services/search.service.ts | Service | Search query, typo tolerance, filters, cursor | tests/services/search.service.test.ts |
| src/services/fitment.service.ts | Service | Fitment import, versions, verified badge rules | tests/services/fitment.service.test.ts |
| src/services/favourite.service.ts | Service | Favourites and recent searches | tests/services/favourite.service.test.ts |
| src/repos/listing.repo.ts | Repo | Listing queries and locked updates | tests/repos/listing.repo.test.ts (integration DB) |
| src/repos/search.repo.ts | Repo | Search SQL (tsvector, trigram) | tests/repos/search.repo.test.ts (integration DB) |

### 7.1.5 Backend files: ordering, money, delivery

| File | Type | Purpose | Test file |
|---|---|---|---|
| src/routes/cart.routes.ts, orders.routes.ts, shop-orders.routes.ts | Routes | Wiring | tests/routes/*.test.ts |
| src/controllers/cart.controller.ts | Controller | Cart endpoints | tests/controllers/cart.controller.test.ts |
| src/services/cart.service.ts | Service | Add, change, replace shop, cart version | tests/services/cart.service.test.ts |
| src/services/quote.service.ts | Service | Server totals for checkout quote | tests/services/quote.service.test.ts |
| src/services/order.service.ts | Service | Place order (transaction), cancel, reorder | tests/services/order.service.test.ts |
| src/services/order-acceptance.service.ts | Service | Accept, reject, handed-over | tests/services/order-acceptance.service.test.ts |
| src/services/order-timeout.service.ts | Service | Auto-cancel and reminders | tests/services/order-timeout.service.test.ts |
| src/services/delivery.service.ts | Service | Offers, accept, steps, code, unreachable | tests/services/delivery.service.test.ts |
| src/services/delivery-code.service.ts | Service | Code hash, attempts, lock | tests/services/delivery-code.service.test.ts |
| src/services/cash.service.ts | Service | Cash collected, mismatch, limit check | tests/services/cash.service.test.ts |
| src/services/rider.service.ts | Service | Rider profile, availability, location | tests/services/rider.service.test.ts |
| src/services/dispatch.service.ts | Service | Unassigned list, assign, reassign, escalate | tests/services/dispatch.service.test.ts |
| src/services/delivery-sync.service.ts | Service | Ordered offline event replay with clientEventId | tests/services/delivery-sync.service.test.ts |
| src/services/payment.service.ts | Service | Create payment, status, recheck, refund trigger | tests/services/payment.service.test.ts |
| src/services/refund.service.ts | Service | Refund create, retry, exception, four-eyes | tests/services/refund.service.test.ts |
| src/services/ledger.service.ts | Service | Double-entry lines, balance check | tests/services/ledger.service.test.ts |
| src/services/commission.service.ts | Service | Commission per order and per period | tests/services/commission.service.test.ts |
| src/services/payout.service.ts | Service | Batch build, approve, export, mark paid, retries | tests/services/payout.service.test.ts |
| src/services/receipt.service.ts | Service | Receipt data and PDF render | tests/services/receipt.service.test.ts |
| src/services/zone.service.ts | Service | Point in polygon, fee calc input | tests/services/zone.service.test.ts |
| src/services/promo.service.ts | Service | Promo validation, one use | tests/services/promo.service.test.ts |
| src/money/index.ts | Wrapper | Re-exports `packages/money` with Prisma BigInt conversion | tests/money/index.test.ts |
| src/statemachines/order.machine.ts | Pure | Allowed order transitions (doc 4, 4.4) | tests/statemachines/order.machine.test.ts |
| src/statemachines/delivery.machine.ts | Pure | Rider steps | tests/statemachines/delivery.machine.test.ts |
| src/statemachines/payment.machine.ts | Pure | Payment states | tests/statemachines/payment.machine.test.ts |
| src/statemachines/shop.machine.ts | Pure | Shop verification states | tests/statemachines/shop.machine.test.ts |
| src/statemachines/listing.machine.ts | Pure | Listing states | tests/statemachines/listing.machine.test.ts |
| src/statemachines/return.machine.ts | Pure | Return and dispute states | tests/statemachines/return.machine.test.ts |

`packages/money` (shared, pure) holds `computeDisplayPrice`, `computeGrandTotal`, `computeDeliveryFee`, `computeCommission`, `toEtbString`. Tests live in `packages/money/tests/`.

### 7.1.6 Backend files: returns, reviews, notifications, admin, finance, call center

| File | Type | Purpose | Test file |
|---|---|---|---|
| src/services/return.service.ts | Service | Create return within window, evidence, merchant response | tests/services/return.service.test.ts |
| src/services/return-decision.service.ts | Service | Admin decision, refund amount, ledger adjust | tests/services/return-decision.service.test.ts |
| src/services/dispute.service.ts | Service | One dispute, second decision final | tests/services/dispute.service.test.ts |
| src/services/review.service.ts | Service | Submit, edit window, verified purchase only | tests/services/review.service.test.ts |
| src/services/review-moderation.service.ts | Service | Hold rules, phone and link detection, hide | tests/services/review-moderation.service.test.ts |
| src/services/report.service.ts | Service | Reports, auto-hide after 3 reports (FR-198) | tests/services/report.service.test.ts |
| src/services/notification.service.ts | Service | Create notification, dedupe, categories, critical rules | tests/services/notification.service.test.ts |
| src/services/notification-dispatch.service.ts | Service | Push, SMS fallback after 60 s, retry | tests/services/notification-dispatch.service.test.ts |
| src/services/config.service.ts | Service | Versioned config read at effective time | tests/services/config.service.test.ts |
| src/services/feature-flag.service.ts | Service | Flags per city and role | tests/services/feature-flag.service.test.ts |
| src/services/audit.service.ts | Service | Write AuditLog (append only) | tests/services/audit.service.test.ts |
| src/services/admin.service.ts | Service | Overview metrics, user actions with reason | tests/services/admin.service.test.ts |
| src/services/report-export.service.ts | Service | CSV export, streaming, row limit | tests/services/report-export.service.test.ts |
| src/services/go-no-go.service.ts | Service | Seven Phase 1 metrics vs targets | tests/services/go-no-go.service.test.ts |
| src/services/call.service.ts | Service | Call log, masked phone, notes encrypted | tests/services/call.service.test.ts |
| src/services/assisted-order.service.ts | Service | Agent-created order with consent evidence | tests/services/assisted-order.service.test.ts |
| src/services/light-profile.service.ts | Service | Caller without account, converts on register | tests/services/light-profile.service.test.ts |
| src/services/field-shop.service.ts | Service | Field-agent draft merchant with OTP consent | tests/services/field-shop.service.test.ts |
| src/services/consent.service.ts | Service | Consent records, re-accept blocking | tests/services/consent.service.test.ts |
| src/services/policy.service.ts | Service | Current versions, effective dates | tests/services/policy.service.test.ts |

### 7.1.7 Backend files: integrations, webhooks and jobs

| File | Type | Purpose | Test file |
|---|---|---|---|
| src/integrations/sms/sms.gateway.ts | Interface | `send(to, text, options)` | tests/integrations/sms/sms.gateway.test.ts |
| src/integrations/sms/primary-sms.ts | Adapter | Primary SMS provider | tests/integrations/sms/primary-sms.test.ts |
| src/integrations/sms/secondary-sms.ts | Adapter | Fallback SMS provider (NFR-08) | tests/integrations/sms/secondary-sms.test.ts |
| src/integrations/telebirr/telebirr.client.ts | Adapter | Create checkout, query status, refund | tests/integrations/telebirr/telebirr.client.test.ts |
| src/integrations/telebirr/telebirr.signature.ts | Util | Verify callback signature on raw bytes | tests/integrations/telebirr/telebirr.signature.test.ts |
| src/integrations/push/push.gateway.ts | Adapter | Firebase Cloud Messaging send | tests/integrations/push/push.gateway.test.ts |
| src/integrations/maps/maps.client.ts | Adapter | Reverse geocode, distance (with fallback to manual) | tests/integrations/maps/maps.client.test.ts |
| src/integrations/storage/object-storage.ts | Adapter | Put, get, signed URL, delete (encrypted at rest) | tests/integrations/storage/object-storage.test.ts |
| src/integrations/scanner/malware-scan.ts | Adapter | Virus scan before file is ready (FR-239) | tests/integrations/scanner/malware-scan.test.ts |
| src/integrations/google/google-oauth.ts | Adapter | Verify Google ID token | tests/integrations/google/google-oauth.test.ts |
| src/integrations/facebook/facebook-oauth.ts | Adapter | Verify Facebook token | tests/integrations/facebook/facebook-oauth.test.ts |
| src/integrations/email/email.gateway.ts | Adapter | Optional email (FR-031) | tests/integrations/email/email.gateway.test.ts |
| src/webhooks/telebirr.webhook.ts | Handler | Raw body, signature, replay, timestamp window | tests/webhooks/telebirr.webhook.test.ts |
| src/webhooks/sms-delivery.webhook.ts | Handler | Delivery reports | tests/webhooks/sms-delivery.webhook.test.ts |
| src/jobs/worker.ts | Entry | Pulls due jobs from `Job` table, locks, runs | tests/jobs/worker.test.ts |
| src/jobs/scheduler.ts | Entry | Enqueues recurring jobs (daily ledger check, stale stock, retention) | tests/jobs/scheduler.test.ts |
| src/jobs/handlers/order-timeout.job.ts | Handler | Merchant response timeout | tests/jobs/handlers/order-timeout.job.test.ts |
| src/jobs/handlers/delivery-offer-expire.job.ts | Handler | Offer expiry | tests/jobs/handlers/delivery-offer-expire.job.test.ts |
| src/jobs/handlers/payment-recheck.job.ts | Handler | Pending payment re-check | tests/jobs/handlers/payment-recheck.job.test.ts |
| src/jobs/handlers/send-notification.job.ts | Handler | Push and SMS | tests/jobs/handlers/send-notification.job.test.ts |
| src/jobs/handlers/payout-batch.job.ts | Handler | Weekly batch build | tests/jobs/handlers/payout-batch.job.test.ts |
| src/jobs/handlers/import-csv.job.ts | Handler | Bulk import in background | tests/jobs/handlers/import-csv.job.test.ts |
| src/jobs/handlers/retention-purge.job.ts | Handler | Retention rules (NFR-38) | tests/jobs/handlers/retention-purge.job.test.ts |
| src/jobs/handlers/stale-stock.job.ts | Handler | 14 and 21 day rules (FR-095) | tests/jobs/handlers/stale-stock.job.test.ts |
| src/jobs/handlers/ledger-check.job.ts | Handler | Daily reconciliation (NFR-14) | tests/jobs/handlers/ledger-check.job.test.ts |
| src/jobs/handlers/data-export.job.ts | Handler | Zip export (FR-048) | tests/jobs/handlers/data-export.job.test.ts |
| src/jobs/handlers/report-build.job.ts | Handler | Monthly commission and go/no-go | tests/jobs/handlers/report-build.job.test.ts |

### 7.1.8 Backend files: config, utils, types and server

| File | Type | Purpose | Test file |
|---|---|---|---|
| src/config/env.ts | Config | Typed env, fails on missing required | tests/config/env.test.ts |
| src/config/limits.ts | Config | Rate limits (5.4) and business timers (defaults from ConfigVersion) | tests/config/limits.test.ts |
| src/utils/api-error.ts | Util | `ApiError(status, errorCode, message, details?)` | tests/utils/api-error.test.ts |
| src/utils/response.ts | Util | Success envelope | tests/utils/response.test.ts |
| src/utils/clock.ts | Util | Injected clock (tests use fake time) | tests/utils/clock.test.ts |
| src/utils/ids.ts | Util | UUID v7 and order number generator | tests/utils/ids.test.ts |
| src/utils/phone.ts | Util | Normalise to E.164, mask for display | tests/utils/phone.test.ts |
| src/utils/logger.ts | Util | Pino logger with redaction list | tests/utils/logger.test.ts |
| src/utils/redact.ts | Util | Field redaction list (password, token, code, phone) | tests/utils/redact.test.ts |
| src/utils/rate-store.ts | Util | Counter store abstraction | tests/utils/rate-store.test.ts |
| src/types/express.d.ts | Types | `req.user`, `req.validatedQuery` | — |
| src/app.ts | App | Express factory | tests/app.test.ts |
| src/server.ts | Entry | Listen, graceful shutdown | tests/server.test.ts |

### 7.1.9 Backend: routes list (wiring only)

`auth`, `users`, `shops`, `catalog`, `listings`, `search`, `cart`, `checkout`, `orders`, `shop-orders`, `payments`, `rider`, `ops`, `returns`, `reviews`, `reports`, `notifications`, `devices`, `finance`, `admin`, `agent`, `field`, `webhooks`, `system` (health, ready, version).

Route order matters: the global middleware order is:
1. request-id
2. logger
3. security headers (HSTS, CSP for web)
4. CORS (exact origins)
5. app-version (for mobile)
6. maintenance
7. body parser (size limit 1 MB, uploads use signed URLs)
8. rate limit (global)
9. routes
10. not-found
11. error handler (last)

Webhook routes are mounted **before** the JSON body parser, with a raw body parser, so signatures are checked on the exact bytes (worksim lesson, doc 9 tests this).

---

## 7.2 Web (`web/`) — admin, merchant web, legal pages

```
web/
├── src/
│   ├── main.tsx
│   ├── App.tsx
│   ├── routes/                 Route table (role-based, see doc 6)
│   ├── pages/
│   │   ├── admin/              overview, merchants, riders, orders, dispatch, disputes, moderation,
│   │   │                       users, config, zones, flags, announcements, fitment, reports, audit, sms,
│   │   │                       go-no-go, jobs
│   │   ├── finance/            reconciliation, deposits, payouts, refunds, commission
│   │   ├── agent/              search, order, calls
│   │   ├── field/              shop-new
│   │   ├── merchant/           dashboard, orders, parts, import, stock, returns, reviews,
│   │   │                       statements, payouts, staff, settings
│   │   ├── public/             legal pages, landing (P1 minimal)
│   │   └── auth/               login, mfa
│   ├── components/
│   │   ├── ui/                 shadcn primitives (unmodified, team rule)
│   │   ├── common/             shared (EmptyState, ErrorState, StatusChip, ConfirmDialog, ...)
│   │   ├── money/              PriceText, MoneyInput
│   │   ├── forms/              PhoneInput, OtpInput, PasswordInput
│   │   ├── tables/             CursorTable, AuditTable
│   │   ├── admin/              DispatchMap, ZoneEditor, ReasonDialog
│   │   └── upload/             FileUploader
│   ├── hooks/                  TanStack Query hooks (one per endpoint group)
│   ├── lib/                    api client (cookies, no token in JS), query client, formatting
│   ├── stores/                 Zustand: session user object only (no tokens)
│   ├── schemas/                Re-export from packages/contracts
│   ├── i18n/                   Uses packages/i18n
│   └── styles/                 Tailwind config, tokens (from Figma Variables, D-16)
├── tests/                      Mirrors src/ (7.4)
└── e2e/                        Playwright (see doc 9)
```

Web rules:
- Tokens live only in the session cookie. JS never reads them (team rule).
- Protected routes check the session on load (`GET /users/me`), then role.
- Tables use cursor pagination and show headers (NFR-49).

---

## 7.3 Mobile (`mobile/`)

```
mobile/
├── src/
│   ├── app/                    Root, navigator, deep-link map (notification to screen)
│   ├── shells/
│   │   ├── customer/           Tabs: Home, Search, Orders, Favourites, Account
│   │   ├── merchant/           Tabs: Dashboard, Orders, Parts, Returns, Account
│   │   └── rider/              Tabs: Home, Job, Earnings, Cash, Account
│   ├── screens/                One folder per screen key (doc 6, 6.4)
│   ├── components/             Shared components (doc 6, 6.7)
│   ├── hooks/                  Query hooks, offline queue hook
│   ├── offline/                Queue (ordered, persisted, clientEventId), sync runner
│   ├── storage/                Secure storage wrapper: Keychain and Keystore only (NFR-31)
│   ├── push/                   Push token registration, notification handler
│   ├── location/               Just-in-time permission with reason (FR-255), rider location sharing
│   ├── i18n/                   Uses packages/i18n
│   ├── theme/                  Tokens from Figma (D-16)
│   └── api/                    Client, timeouts 15 s, Idempotency-Key helper, refresh logic
├── __tests__/                  Mirrors src/ (7.4)
├── e2e/                        Maestro or Detox flows (D-21)
└── app.config.ts               Min version, no secrets (NFR-24)
```

Mobile rules:
- No token in AsyncStorage or plain storage (NFR-31). Keychain or Keystore only.
- Screenshots disabled on OTP and payout screens (NFR-31, Should).
- Certificate pinning on API host (NFR-31, Should; decision D-22).
- Bundle does not contain secrets. Secret scan in CI (NFR-24).
- Each shell has its own size check (NFR-04).

---

## 7.4 Tests folder rule

- Test file path mirrors the source path exactly under `tests/` (backend, web) or `__tests__/` (mobile).
- Integration tests with a real Postgres database live in `backend/tests/integration/` (they do not mirror one source file).
- E2E tests live in `e2e/`.
- Name pattern: `<name>.test.ts`. End-to-end: `<journey>.e2e.ts`.
- No test file is placed next to source code.

---

## 7.5 Shared packages (`packages/`)

| File | Purpose | Test file |
|---|---|---|
| packages/money/src/santim.ts | Parse and format ETB, santim ↔ ETB string | packages/money/tests/santim.test.ts |
| packages/money/src/display-price.ts | `computeDisplayPrice(priceSantim, discountPercent)` | packages/money/tests/display-price.test.ts |
| packages/money/src/fees.ts | `computeDeliveryFee(zone, distanceMeters)` with rounding | packages/money/tests/fees.test.ts |
| packages/money/src/commission.ts | `computeCommission(gross, bps)` | packages/money/tests/commission.test.ts |
| packages/money/src/totals.ts | `computeGrandTotal(items, discount, fee)` | packages/money/tests/totals.test.ts |
| packages/contracts/src/auth.schema.ts | Register, login, OTP request and verify | packages/contracts/tests/auth.schema.test.ts |
| packages/contracts/src/order.schema.ts | Place order, cart | packages/contracts/tests/order.schema.test.ts |
| packages/contracts/src/delivery.schema.ts | Rider steps, code (4 digits) | packages/contracts/tests/delivery.schema.test.ts |
| packages/contracts/src/listing.schema.ts | Listing, price, discount range | packages/contracts/tests/listing.schema.test.ts |
| packages/contracts/src/errors.ts | errorCode list (doc 5, 5.5) | packages/contracts/tests/errors.test.ts |
| packages/i18n/src/en.json, am.json | Strings | Lint: same keys in both (NFR-54) |

---

## 7.6 Config and environment files (no secrets in repo)

| File | Commit? | Contents |
|---|---|---|
| backend/.env.example | Yes | Variable names and fake values like `your_otp_pepper_here` |
| backend/.env | No (gitignored) | Real local values |
| web/.env.example | Yes | Public API base URL only |
| mobile/app.config.ts | Yes | Public API base URL, min version, feature flags defaults |
| infra/env/staging.template | Yes | Names only |
| infra/env/production.template | Yes | Names only |

Secrets list (names only, stored in the secrets manager, NFR-24):

| Name | Used by |
|---|---|
| DATABASE_URL | Backend |
| JWT_ACCESS_SECRET | Auth |
| OTP_PEPPER | OTP hashing |
| FIELD_ENCRYPTION_KEY | PII encryption |
| BLIND_INDEX_KEY | Lookup of encrypted fields |
| SMS_PRIMARY_KEY, SMS_SECONDARY_KEY | SMS |
| TELEBIRR_APP_KEY, TELEBIRR_PUBLIC_KEY | Payments and callback verify |
| FCM_SERVICE_ACCOUNT | Push |
| MAPS_API_KEY | Maps |
| STORAGE_ACCESS_KEY, STORAGE_SECRET_KEY | Object storage |
| GOOGLE_CLIENT_ID, FACEBOOK_APP_SECRET | Social sign-in verify |
| SENTRY_DSN | Error tracking |

Rule: The secret scan in CI blocks any value matching a known pattern. Log lines never contain these values (doc 9, security tests).

---

## 7.7 Creation order (for AI-assisted, one file per prompt)

Build in this order. Each file may depend only on files above it. This follows the team rule that dependent files must already exist.

1. `backend/prisma/schema.prisma` and hand-written SQL for DB-01 to DB-21 (doc 4). Run migration on a test database.
2. `packages/money/*` (pure, test first).
3. `packages/contracts/*` (schemas).
4. `backend/src/config/env.ts`, `utils/*`, `security/*` (pure helpers).
5. `backend/src/statemachines/*` (pure).
6. `backend/src/repos/*` for user, session, otp.
7. `backend/src/services/otp.service.ts`, `session.service.ts`, `auth.service.ts`.
8. `backend/src/middlewares/*` (auth, validate, error, request-id, rate-limit, idempotency).
9. `backend/src/controllers/auth.controller.ts`, `backend/src/routes/auth.routes.ts`, `backend/src/app.ts`.
10. Auth integration tests (doc 9, 9.3.6) must pass before continuing.
11. `shop`, `listing`, `stock`, `search` services and repos.
12. `cart`, `quote`, `order`, `order-acceptance`, `order-timeout`.
13. `payment.service`, `integrations/telebirr/*`, `webhooks/telebirr.webhook.ts`.
14. `jobs/*` (worker and order timeout first, because timers depend on them).
15. `delivery`, `delivery-code`, `cash`, `rider`, `dispatch`, `delivery-sync`.
16. `refund`, `ledger`, `commission`, `payout`, `receipt`.
17. `return`, `dispute`, `review`, `report`.
18. `notification` services and push and SMS gateways.
19. `admin`, `config`, `zone`, `feature-flag`, `audit`, `go-no-go`.
20. `agent`, `call`, `assisted-order`, `light-profile`, `field-shop`.
21. `web/` admin and finance screens, then merchant web, then agent and field.
22. `mobile/` customer shell, then merchant, then rider (rider last because it has the most offline rules).
23. `e2e/` journeys (doc 9, 9.12).
24. P2 only, after the go decision: booking, provider onboarding, escrow, warranty, fleet (7.10).

---

## 7.8 Checklist check (production documentation checklist 2026)

- [ ] Every new file is listed in this doc before the PR is opened (PR steward rule).
- [ ] Layer rules followed (routes, controllers, services, repos, integrations) (7.1.2).
- [ ] Folder naming chosen once (`middlewares/` or `middleware/`) and used everywhere (D-19).
- [ ] No secret in code, config examples or logs (7.6, NFR-24, NFR-30).
- [ ] Config values come from env or ConfigVersion, not from code constants (7.1.8).
- [ ] Jobs use the DB-backed queue, not in-memory timers (NFR-09).
- [ ] Webhooks use raw body and replay check (7.1.7, NFR-26).
- [ ] Every file has a test file in the mirror path (7.4).
- [ ] Migrations are in the same PR as schema changes (doc 4, 4.8).
- [ ] Mobile storage uses Keychain and Keystore only (7.3, NFR-31).

---

## 7.9 Open decisions for this doc

| # | Decision | Recommendation |
|---|---|---|
| D-14 | Mobile framework | React Native with Expo (see doc 6) |
| D-18 | How `packages/` is shared | Path alias inside the monorepo, copy-in release later if needed |
| D-19 | `middlewares/` or `middleware/` | `middlewares/` (team template) |
| D-20 | Repo layer everywhere or nowhere | Add `repos/` for money, stock, orders, and use Prisma directly in other services only if the team agrees. Do not mix patterns. |
| D-21 | Mobile E2E tool | Maestro (simpler to run in CI) or Detox |
| D-22 | Certificate pinning | Yes for production builds, with a rotation plan |

---

## 7.10 Phase 2 files (not created in the P1 build)

Folders and files below are reserved. Do not create them in P1 PRs. Each one needs the P2 go decision first. Names match doc 4 4.2.13 and doc 8 section 8.4.

| File | Type | Purpose | Phase | Test file |
|---|---|---|---|---|
| src/routes/providers.routes.ts, bookings.routes.ts, escrow.routes.ts, warranty.routes.ts, fleet.routes.ts | Route | Wiring. Mounted, but return 404 while the feature flag is off. | P2 | tests/routes/*.test.ts |
| src/controllers/provider.controller.ts | Controller | Provider profile and services | P2 | tests/controllers/provider.controller.test.ts |
| src/services/provider.service.ts | Service | Provider profile and capacity | P2 | tests/services/provider.service.test.ts |
| src/services/provider-onboarding.service.ts | Service | Reuses the shop wizard, adds services and capacity steps | P2 | tests/services/provider-onboarding.service.test.ts |
| src/services/booking.service.ts | Service | Create, accept, reject, complete bookings | P2 | tests/services/booking.service.test.ts |
| src/services/booking-slot.service.ts | Service | Slot creation and double-booking guard | P2 | tests/services/booking-slot.service.test.ts |
| src/services/booking-review.service.ts | Service | Reviews after completed bookings only | P2 | tests/services/booking-review.service.test.ts |
| src/services/escrow.service.ts | Service | Hold, release on buyer confirm, auto-release, dispute hold | P2 | tests/services/escrow.service.test.ts |
| src/services/warranty.service.ts | Service | Warranty terms per part | P2 | tests/services/warranty.service.test.ts |
| src/services/warranty-claim.service.ts | Service | Claim flow and mediation state | P2 | tests/services/warranty-claim.service.test.ts |
| src/services/fleet.service.ts | Service | Fleet accounts, members, approvals, bulk pricing | P2 | tests/services/fleet.service.test.ts |
| src/statemachines/booking.machine.ts | Pure | Booking states | P2 | tests/statemachines/booking.machine.test.ts |
| src/integrations/escrow/escrow-partner.client.ts | Adapter | Licensed escrow partner (needs legal approval first) | P2 | tests/integrations/escrow/escrow-partner.client.test.ts |
| web/src/pages/provider/*, web/src/pages/fleet/* | Pages | Provider and fleet dashboards | P2 | web/tests mirror |
| mobile/src/shells/customer/screens/booking/* | Screens | Booking flow (doc 6, 6.4.5) | P2 | __tests__ mirror |

Changes to P1 files that P2 needs (add in the P2 PR, not before):
- `quote.service.ts`: installer fee line (`installerFeeSantim`), P2 only.
- `order.service.ts`: merged cart with a provider (FR-273, FR-274), P2 only.
