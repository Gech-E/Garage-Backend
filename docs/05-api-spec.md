# 5. API Specification

**Project:** Meda Garage · **Status:** Final draft v1.0 (for review) · **Date:** 29 Dec 2026
**Phase:** P1 for sections 5.2.1 to 5.2.15. P2 paths are reserved in 5.2.16 and return 404 while the feature flag is off.
**Depends on:** 3. Use Cases, 4. Database · SRS section 2, 3 (NFR-17 to NFR-26, NFR-58, NFR-65)
**Feeds into:** Controllers and routes (doc 7), function spec (doc 8), API tests (doc 9)

> Backend PR reviewers: use this doc with the PR checklist. If the shipped endpoint does not match this doc, either fix the code or change this doc in the same PR. Never leave them different.

---

## 5.1 Conventions (apply to every endpoint)

| Topic | Rule |
|---|---|
| Base path | `/api/v1`. Breaking changes need `/api/v2`. |
| Format | JSON in and out (`application/json`). Uploads use `multipart/form-data` or a signed upload URL. |
| Time | ISO 8601 in UTC (`2026-12-28T09:30:00Z`). Apps show Addis time (FR-051). |
| Money | Integer santim fields ending in `Santim`. Example: `"grandTotalSantim": 235296` means 2,352.96 ETB. |
| IDs | UUID strings. Order numbers are human-readable strings and are used only for lookup by number. |
| Success envelope | `{ "statusCode": 200, "success": true, "message": "…", "data": { … } }` |
| Error envelope | `{ "statusCode": 409, "success": false, "message": "…", "errorCode": "OUT_OF_STOCK", "details": [ … ], "requestId": "…" }` |
| Messages | Short, in English. The app shows the Amharic text from its own string table using `errorCode` (NFR-54). |
| Language | `Accept-Language: am` or `en`. Affects notification text and error messages only. |
| Pagination | Cursor based: `?limit=20&cursor=…`. Response has `nextCursor` (null at the end). Max `limit` 50. |
| Filtering and sorting | `?status=placed&sort=-placedAt`. Only fields listed in this doc are allowed. Others return 400. |
| Field selection | Not used in P1. Each endpoint returns a fixed shape. |
| Idempotency | Every `POST` that creates money, orders, deliveries, returns or uploads needs an `Idempotency-Key` header (UUID). Same key and same body returns the saved response. Same key and different body returns 422. Keys live 24 hours (doc 4, `IdempotencyKey`). |
| Versioning | Old mobile versions get a `426 Upgrade Required` with `errorCode: APP_UPDATE_REQUIRED` when below the minimum version (NFR-66). |
| Timeouts | Client timeout 15 s (NFR-58). Server handles external calls with a 10 s timeout and a retry policy (doc 8). |
| Request ID | Every request gets `X-Request-Id`. The server echoes it and writes it to every log line (NFR-60). |
| CORS | Web dashboards only. Exact origins from config, never `*` (same rule as the worksim repo). |
| Rate limits | Per IP and per account. Limits are in 5.4. Response `429` includes `Retry-After` seconds. |

### 5.1.1 Authentication (decision needed, see 5.6 D-1)

- **Web dashboards (Admin, Finance, Call center, Merchant web):** access and refresh tokens in `httpOnly`, `Secure`, `SameSite=Strict` cookies.
- **Mobile apps (Customer, Merchant, Rider):** access token sent as `Authorization: Bearer <token>`. Refresh token is kept in Android Keystore or iOS Keychain (NFR-31) and sent in the body of `POST /auth/refresh`.
- Access token lifetime: 15 minutes (NFR-19). Refresh token rotates on every use. Reuse of an old refresh token revokes the whole family and signs the user out everywhere (NFR-19, DB `Session.familyId`).
- Staff roles (Admin, Finance, Call center, Field agent, Super admin) need TOTP MFA before any non-auth endpoint works (FR-033). A session without MFA gets `403 MFA_REQUIRED`.
- Every protected endpoint checks: (1) token valid, (2) account status is `active`, (3) role grants the action, (4) the resource belongs to the caller or the caller's shop (NFR-21, checklist 2.2). The role check happens on the server every time (FR-035).

### 5.1.2 Public and protected

- **Public:** health, search, product and shop pages, catalog reads, auth flows, legal documents, webhooks (with signature).
- **Protected:** everything else. Anonymous users get `401 UNAUTHENTICATED`.

---

## 5.2 Endpoint table (quick reference)

Legend for Auth: **P** = public, **U** = any signed-in user, **C** = Customer, **M** = Merchant owner or staff, **R** = Rider, **A** = admin_ops or super_admin (see doc 4 roles), **F** = Finance, **G** = call-center agent, **FA** = field agent, **W** = webhook (signature).
P2 endpoints are listed at the end. They exist only when their feature flag is on, otherwise they return `404`.

### 5.2.1 Auth and sessions

| Method | Path | Auth | Use case | FR | Phase |
| POST | /auth/otp/request | P | UC-01 | FR-001 to FR-006 | P1 |
| POST | /auth/otp/verify | P | UC-01 | FR-004, FR-007, FR-008 |
| POST | /auth/register | P (needs verified OTP token) | UC-01 | FR-003, FR-009, FR-010, FR-250, FR-251, FR-257 |
| POST | /auth/login/password | P | UC-01 | FR-013, FR-024, FR-025 |
| POST | /auth/login/otp | P | UC-01 | FR-014 |
| POST | /auth/social/google | P | UC-01 | FR-015, FR-018 |
| POST | /auth/social/facebook | P | UC-01 | FR-016, FR-018 |
| POST | /auth/social/link | U | UC-02 | FR-018, FR-019 |
| DELETE | /auth/social/:provider | U | UC-02 | FR-019 |
| POST | /auth/refresh | P (refresh token) | UC-01 | NFR-19 |
| POST | /auth/logout | U | UC-01 | FR-027 |
| POST | /auth/logout-all | U | UC-02 | FR-028 |
| POST | /auth/password/forgot | P | UC-02 | FR-021 |
| POST | /auth/password/reset | P (reset token) | UC-02 | FR-021, FR-022 |
| POST | /auth/password/change | U | UC-02 | FR-023 |
| POST | /auth/phone/change/request | U | UC-02 | FR-030 |
| POST | /auth/phone/change/confirm | U | UC-02 | FR-030 |
| GET | /auth/sessions | U | UC-02 | FR-029 |
| DELETE | /auth/sessions/:id | U | UC-02 | FR-029 |
| GET | /auth/login-history | U | UC-02 | FR-032 |
| POST | /auth/mfa/totp/setup | M, A, F, G, FA | UC-02 | FR-033, FR-034 |
| POST | /auth/mfa/totp/verify | M, A, F, G, FA | UC-02 | FR-033, FR-034 |
| POST | /auth/mfa/totp/disable | M (re-auth) | UC-02 | FR-034 |

### 5.2.2 Users, profile, addresses, vehicles, privacy

| Method | Path | Auth | Use case | FR | Phase |
| GET | /users/me | U | UC-02 | FR-038 | P1 |
| PATCH | /users/me | U | UC-02 | FR-038, FR-050, FR-051 |
| PUT | /users/me/avatar | U (multipart or signed URL) | UC-02 | FR-039 |
| DELETE | /users/me/avatar | U | UC-02 | FR-039 |
| GET | /users/me/consents | U | UC-12 | FR-251 |
| GET | /users/me/notification-preferences | U | UC-12 | FR-055 to FR-057 |
| PUT | /users/me/notification-preferences | U | UC-12 | FR-055 to FR-057 |
| POST | /users/me/deactivate | U | UC-16 | FR-044 |
| POST | /users/me/reactivate | U (sign-in cancels) | UC-16 | FR-044 |
| POST | /users/me/data-requests | U | UC-16 | FR-048, FR-262 |
| GET | /users/me/data-requests/:id | U | UC-16 | FR-262 |
| POST | /users/me/deletion-requests | U | UC-16 | FR-045 to FR-047 |
| DELETE | /users/me/deletion-requests/current | U | UC-16 | FR-045 |
| GET | /users/me/addresses | C | UC-06 | FR-040 |
| POST | /users/me/addresses | C | UC-06 | FR-040, FR-133 |
| PATCH | /users/me/addresses/:id | C | UC-06 | FR-040 |
| DELETE | /users/me/addresses/:id | C | UC-06 | FR-040 |
| GET | /users/me/vehicles | C | UC-05 | FR-041 |
| POST | /users/me/vehicles | C | UC-05 | FR-041, FR-042 |
| PATCH | /users/me/vehicles/:id | C | UC-05 | FR-041, FR-042 |
| POST | /users/me/vehicles/:id/activate | C | UC-05 | FR-041 |
| DELETE | /users/me/vehicles/:id | C | UC-05 | FR-041 |
| GET | /users/me/favourites | U | UC-05 | FR-114 |
| PUT | /users/me/favourites/:targetType/:id | U | UC-05 | FR-114 |
| DELETE | /users/me/favourites/:targetType/:id | U | UC-05 | FR-114 |
| GET | /users/me/recent-searches | U | UC-05 | FR-113 |
| DELETE | /users/me/recent-searches | U | UC-05 | FR-113 |

### 5.2.3 Merchant onboarding, shop and staff

| Method | Path | Auth | Use case | FR | Phase |
| POST | /shops | U (role merchant) | UC-03 | FR-060, FR-061 | P1 |
| GET | /shops/me | M | UC-03 | FR-060, FR-061 |
| PUT | /shops/me/steps/:step | M | UC-03 | FR-061, FR-062, FR-065, FR-067 |
| POST | /shops/me/submit | M | UC-03 | FR-070, FR-071, FR-253 |
| PATCH | /shops/me | M | UC-03 | FR-078 |
| POST | /shops/me/documents | M | UC-03 | FR-064, FR-247 |
| POST | /shops/me/photos | M | UC-03 | FR-069 |
| DELETE | /shops/me/photos/:id | M | UC-03 | FR-069 |
| PUT | /shops/me/hours | M | UC-03 | FR-067, FR-068 |
| PUT | /shops/me/availability | M | UC-04 | FR-075 |
| GET | /shops/me/staff | M (owner) | UC-03 | FR-077 |
| POST | /shops/me/staff | M (owner) | UC-03 | FR-077 |
| DELETE | /shops/me/staff/:userId | M (owner) | UC-03 | FR-077 |
| GET | /shops/me/payout-accounts | M (owner) | UC-09 | FR-080 |
| POST | /shops/me/payout-accounts | M (owner) | UC-09 | FR-080 |
| PUT | /shops/me/payout-accounts/:id | M (owner, OTP) | UC-09 | FR-080 |
| GET | /shops/me/dashboard | M | UC-04 | FR-100, FR-101 |
| GET | /shops/me/statements | M (owner) | UC-15 | FR-103 |
| GET | /shops/me/statements/export | M (owner) | UC-15 | FR-103 |
| POST | /field/shops | FA | UC-17 | FR-074 |
| POST | /field/shops/:id/stock-photos | FA | UC-17 | FR-074 |
| GET | /admin/shops | A | UC-03 | FR-072 |
| GET | /admin/shops/:id | A | UC-03 | FR-072, FR-247 |
| POST | /admin/shops/:id/approve | A | UC-03 | FR-072, FR-079 |
| POST | /admin/shops/:id/reject | A | UC-03 | FR-072, FR-073 |
| POST | /admin/shops/:id/request-info | A | UC-03 | FR-072 |
| POST | /admin/shops/:id/suspend | A | UC-13 | FR-210 |
| POST | /admin/shops/:id/unsuspend | A | UC-13 | FR-210 |

### 5.2.4 Catalog, listings and stock (merchant)

| Method | Path | Auth | Use case | FR | Phase |
| GET | /shops/me/listings | M | UC-04 | FR-086, FR-091 | P1 |
| POST | /shops/me/listings | M | UC-04 | FR-081 to FR-085 |
| GET | /shops/me/listings/:id | M | UC-04 | FR-096 |
| PATCH | /shops/me/listings/:id | M | UC-04 | FR-081 to FR-083, FR-097 |
| POST | /shops/me/listings/:id/publish | M | UC-04 | FR-087 |
| POST | /shops/me/listings/:id/hide | M | UC-04 | FR-086 |
| POST | /shops/me/listings/:id/archive | M | UC-04 | FR-086 |
| POST | /shops/me/listings/:id/restore | M | UC-04 | FR-086 |
| DELETE | /shops/me/listings/:id | M (only if no orders) | UC-04 | FR-086 |
| POST | /shops/me/listings/:id/stock-confirm | M | UC-04 | FR-095 |
| PATCH | /shops/me/listings/:id/stock | M | UC-04 | FR-092, FR-094 |
| POST | /shops/me/listings/bulk-update | M | UC-04 | FR-090 |
| POST | /shops/me/listings/import | M (returns job id) | UC-04 | FR-088, FR-089 |
| GET | /shops/me/listings/import/:jobId | M | UC-04 | FR-088 |
| GET | /shops/me/listings/import/:jobId/errors.csv | M | UC-04 | FR-088 |
| POST | /shops/me/listings/:id/photos | M | UC-04 | FR-081, FR-238 |
| DELETE | /shops/me/listings/:id/photos/:photoId | M | UC-04 | FR-246 |
| POST | /shops/me/special-offers | M | UC-04 | FR-102 |
| GET | /shops/me/listings/:id/history | M | UC-04 | FR-096 |
| POST | /catalog/part-proposals | M | UC-04 | FR-084 |
| GET | /admin/moderation | A | UC-13 | FR-232 |
| POST | /admin/moderation/parts/:id/approve | A | UC-13 | FR-084 |
| POST | /admin/moderation/parts/:id/reject | A | UC-13 | FR-084 |
| POST | /admin/listings/:id/suspend | A | UC-13 | FR-099 |
| POST | /admin/listings/:id/restore | A | UC-13 | FR-099 |
| POST | /admin/fitment/imports | A | UC-13 | FR-122 |
| GET | /admin/fitment/versions | A | UC-13 | FR-122 |

### 5.2.5 Public search and catalog

| Method | Path | Auth | Use case | FR | Phase |
| GET | /home | P | UC-05 | FR-106 | P1 |
| GET | /search | P | UC-05 | FR-104 to FR-110, FR-123 |
| GET | /search/suggestions | P | UC-05 | FR-113 |
| GET | /catalog/categories | P | UC-05 | FR-106 |
| GET | /catalog/vehicles/makes | P | UC-05 | FR-107 |
| GET | /catalog/vehicles/models | P | UC-05 | FR-107 |
| GET | /parts/:partId | P | UC-05 | FR-117 |
| GET | /parts/:partId/listings | P | UC-05 | FR-111 |
| GET | /listings/:id | P | UC-05 | FR-117, FR-118 |
| GET | /shops/:id | P | UC-05 | FR-058, FR-194 |
| GET | /shops/:id/listings | P | UC-05 | FR-123 |
| GET | /shops/:id/reviews | P | UC-11 | FR-192, FR-194, FR-195 |
| POST | /search-requests | U | UC-05 | FR-116 |

### 5.2.6 Cart, checkout and customer orders

| Method | Path | Auth | Use case | FR | Phase |
| GET | /cart | C | UC-06 | FR-126, FR-127 | P1 |
| PUT | /cart/items/:listingId | C | UC-06 | FR-124, FR-125 |
| DELETE | /cart/items/:listingId | C | UC-06 | FR-126 |
| DELETE | /cart | C | UC-06 | FR-126 |
| POST | /cart/replace-shop | C | UC-06 | FR-125 |
| POST | /checkout/quote | C | UC-06 | FR-127, FR-128, FR-129, FR-134 |
| POST | /orders | C (Idempotency-Key) | UC-06 | FR-136, FR-137 |
| GET | /orders | C | UC-06 | FR-141, FR-154 |
| GET | /orders/:id | C | UC-06 | FR-154, FR-155 |
| POST | /orders/:id/cancel | C | UC-06 | FR-138, FR-139 |
| POST | /orders/:id/reorder | C | UC-06 | FR-145 |
| GET | /orders/:id/receipt | C | UC-09 | FR-140 |
| GET | /orders/:id/receipt.pdf | C | UC-09 | FR-140 |
| GET | /payments/:id | C | UC-06 | FR-135 |
| POST | /payments/:id/recheck | C | UC-06 | FR-135 |
| GET | /transactions | C | UC-09 | FR-141 |
| POST | /promo-codes/validate | C | UC-06 | FR-146 |
| POST | /orders/:id/rate-merchant | C | UC-11 | FR-192, FR-193 |
| POST | /orders/:id/rate-rider | C | UC-11 | FR-192, FR-193 |
| PATCH | /reviews/:id | C | UC-11 | FR-192 |
| POST | /reports | U | UC-11 | FR-197 |

### 5.2.7 Merchant orders

| Method | Path | Auth | Use case | FR | Phase |
| GET | /shop-orders | M | UC-07 | FR-154 | P1 |
| GET | /shop-orders/:id | M | UC-07 | FR-148, FR-156 |
| POST | /shop-orders/:id/accept | M | UC-07 | FR-149, FR-152 |
| POST | /shop-orders/:id/reject | M (reason) | UC-07 | FR-149 |
| POST | /shop-orders/:id/handed-over | M | UC-08 | FR-153 |
| POST | /shop-orders/:id/verify-rider-code | M | UC-08 | FR-153 |
| GET | /shop-orders/:id/slip | M | UC-07 | FR-158 |
| POST | /shop-returns/:id/respond | M | UC-10 | FR-185 |
| POST | /shop-reviews/:id/reply | M | UC-11 | FR-195 |

### 5.2.8 Rider

| Method | Path | Auth | Use case | FR | Phase |
| GET | /rider/me | R | UC-08 | FR-160 | P1 |
| POST | /rider/availability | R | UC-08 | FR-161 |
| GET | /rider/offers | R | UC-08 | FR-162 |
| POST | /rider/offers/:id/accept | R | UC-08 | FR-162, FR-163 |
| POST | /rider/offers/:id/decline | R | UC-08 | FR-162 |
| GET | /rider/jobs/current | R | UC-08 | FR-164 |
| POST | /rider/jobs/:id/status | R | UC-08 | FR-165, FR-166 |
| POST | /rider/jobs/:id/delivery-code | R | UC-08 | FR-167 |
| POST | /rider/jobs/:id/unreachable | R | UC-08 | FR-168 |
| POST | /rider/jobs/:id/cash | R | UC-09 | FR-169 |
| POST | /rider/jobs/:id/issues | R (photo optional) | UC-08 | FR-180, FR-181 |
| POST | /rider/location | R | UC-08 | FR-173, NFR-36 |
| POST | /rider/sync | R (batch of queued events) | UC-08 | FR-182 |
| GET | /rider/earnings | R | UC-09 | FR-170 |
| GET | /rider/cash | R | UC-09 | FR-170, FR-171 |

### 5.2.9 Dispatch and operations

| Method | Path | Auth | Use case | FR | Phase |
| GET | /ops/dispatch/board | A (admin_ops role) | UC-08 | FR-174 | P1 |
| POST | /ops/orders/:id/assign-rider | A (admin_ops) | UC-08 | FR-174 |
| POST | /ops/orders/:id/reassign-rider | A (admin_ops) | UC-08 | FR-174, FR-176 |
| POST | /ops/deliveries/:id/unreachable-decision | A (admin_ops) | UC-08 | FR-168 |
| POST | /ops/deliveries/:id/unlock-code | A (admin_ops) | UC-08 | FR-167 |
| POST | /ops/orders/:id/override-status | A (admin_ops, reason) | UC-08 | FR-155, FR-166 |
| POST | /ops/orders/:id/delivery-photo-exception | A (admin_ops) | UC-08 | FR-181 |
| GET | /admin/riders | A | UC-13 | FR-211 |
| POST | /admin/riders | A | UC-13 | FR-160 |
| POST | /admin/riders/:id/approve | A | UC-13 | FR-160, FR-211 |
| POST | /admin/riders/:id/suspend | A | UC-13 | FR-160, FR-199 |

### 5.2.10 Returns, disputes and reviews (admin side)

| Method | Path | Auth | Use case | FR | Phase |
| POST | /orders/:id/returns | C (Idempotency-Key) | UC-10 | FR-183, FR-184 | P1 |
| GET | /returns/:id | C, M, A | UC-10 | FR-186 |
| POST | /returns/:id/evidence | C, M | UC-10 | FR-183, FR-185 |
| POST | /returns/:id/dispute | C, M | UC-10 | FR-190 |
| GET | /admin/returns | A | UC-10 | FR-213 |
| POST | /admin/returns/:id/decision | A | UC-10 | FR-186, FR-188 |
| POST | /admin/disputes/:id/decision | A (second decision, final) | UC-10 | FR-190 |
| POST | /admin/reviews/:id/hide | A | UC-11 | FR-195 |
| POST | /admin/reviews/:id/approve | A | UC-11 | FR-196 |
| GET | /admin/reports | A | UC-11 | FR-197 |
| POST | /admin/reports/:id/action | A | UC-11 | FR-197, FR-199 |

### 5.2.11 Notifications and devices

| Method | Path | Auth | Use case | FR | Phase |
| GET | /notifications | U | UC-12 | FR-201 | P1 |
| POST | /notifications/:id/read | U | UC-12 | FR-201 |
| POST | /notifications/read-all | U | UC-12 | FR-201 |
| DELETE | /notifications/:id | U | UC-12 | FR-201 |
| POST | /devices | U (push token) | UC-12 | FR-200 |
| DELETE | /devices/:id | U | UC-12 | FR-200 |

### 5.2.12 Finance

| Method | Path | Auth | Use case | FR | Phase |
| GET | /finance/cash-reconciliation | F | UC-15 | FR-172, FR-225 | P1 |
| POST | /finance/cash-deposits | F | UC-15 | FR-172 |
| GET | /finance/payout-batches | F | UC-15 | FR-226 |
| POST | /finance/payout-batches | F | UC-15 | FR-226 |
| POST | /finance/payout-batches/:id/approve | F (second approver above limit) | UC-15 | FR-228 |
| POST | /finance/payout-batches/:id/export | F | UC-15 | FR-226 |
| POST | /finance/payout-batches/:id/mark-paid | F | UC-15 | FR-226 |
| GET | /finance/exceptions | F | UC-15 | FR-144 |
| POST | /finance/refunds | F or A | UC-15 | FR-188, FR-228 |
| POST | /finance/refunds/:id/approve | F (four-eyes) | UC-15 | FR-228 |
| GET | /finance/monthly-commission | F | UC-15 | FR-227 |
| GET | /finance/ledger | F | UC-15 | NFR-14 |

### 5.2.13 Admin, configuration and go/no-go

| Method | Path | Auth | Use case | FR | Phase |
| GET | /admin/overview | A | UC-13 | FR-209 | P1 |
| GET | /admin/users | A | UC-13 | FR-210 |
| GET | /admin/users/:id | A | UC-13 | FR-210 |
| POST | /admin/users/:id/suspend | A (reason) | UC-13 | FR-199, FR-210 |
| POST | /admin/users/:id/ban | A (reason) | UC-13 | FR-199 |
| POST | /admin/users/:id/unlock | A (reason) | UC-13 | FR-026 |
| POST | /admin/users/:id/reactivate | A (reason) | UC-13 | FR-036 |
| POST | /admin/users/:id/resend-otp | A (reason) | UC-13 | NFR-70 |
| POST | /admin/users/:id/reset-sessions | A (reason) | UC-13 | NFR-70 |
| POST | /admin/users/:id/merge | A (Super admin) | UC-13 | FR-049 |
| GET | /admin/orders | A | UC-13 | FR-212 |
| POST | /admin/orders/:id/cancel | A (reason) | UC-13 | FR-212 |
| POST | /admin/orders/:id/refund | A (reason, four-eyes above limit) | UC-13 | FR-212, FR-228 |
| GET | /admin/config | A | UC-13 | FR-214 |
| POST | /admin/config/:key/versions | A (Super admin for fees and commission) | UC-13 | FR-214, FR-215 |
| GET | /admin/zones | A | UC-13 | FR-233 |
| POST | /admin/zones | A | UC-13 | FR-233 |
| PATCH | /admin/zones/:id | A | UC-13 | FR-233, FR-215 |
| POST | /admin/zones/fee-preview | A | UC-13 | FR-233 |
| GET | /admin/feature-flags | A | UC-13 | FR-231 |
| PUT | /admin/feature-flags/:key | A (Super admin) | UC-13 | FR-231 |
| POST | /admin/announcements | A | UC-13 | FR-230 |
| GET | /admin/reports/:name | A, F | UC-13 | FR-216 |
| GET | /admin/reports/:name.csv | A, F | UC-13 | FR-216 |
| GET | /admin/audit-log | A (read), Super admin (export) | UC-13 | FR-217, FR-218 |
| GET | /admin/sms-deliveries | A | UC-13 | FR-206 |
| GET | /admin/go-no-go | A | UC-13 | FR-235 |
| POST | /admin/surveys/responses | U (in-app) | UC-13 | FR-236 |
| GET | /admin/jobs/dead-letters | A | UC-13 | NFR-10 |
| POST | /admin/jobs/dead-letters/:id/retry | A | UC-13 | NFR-10 |

### 5.2.14 Call center (assisted orders)

| Method | Path | Auth | Use case | FR | Phase |
| GET | /agent/customers/search | G | UC-14 | FR-219, FR-223 | P1 |
| POST | /agent/customers | G (consent recorded) | UC-14 | FR-221 |
| POST | /agent/orders | G (Idempotency-Key) | UC-14 | FR-220 |
| GET | /agent/catalog/search | G | UC-14 | FR-220, FR-223 |
| GET | /agent/quick-replies | G | UC-14 | FR-224 |
| POST | /agent/calls | G | UC-14 | FR-222 |
| GET | /agent/calls | G | UC-14 | FR-222 |

### 5.2.15 Webhooks, health and system

| Method | Path | Auth | Use case | FR | Phase |
| POST | /webhooks/telebirr | W (signature, replay check) | UC-06 | FR-135, NFR-26 | P1 |
| POST | /webhooks/sms-delivery | W (provider signature) | UC-12 | FR-206 |
| GET | /health | P | — | checklist 2.4 |
| GET | /ready | P | — | checklist 2.4 |
| GET | /version | P | — | NFR-66 |

### 5.2.16 Phase 2 (hidden until feature flags are on)

These paths are reserved. They return `404 NOT_FOUND` while the flag is off. They do not appear in the public API docs.

`/services/*`, `/bookings/*`, `/providers/*`, `/escrow/*`, `/warranty/*`, `/fleet/*`, `/orders/:id/installers`, `/orders/merge`. Reserved for FR-263 to FR-283.

---

## 5.3 Endpoint detail (key endpoints)

Full detail is given for the endpoints with money, security, state or many edge cases. Other endpoints follow the same pattern and are checked against the table above.

### POST /auth/otp/request

**Purpose:** Send a 6-digit OTP by SMS for registration, login, reset or phone change.
**Auth:** Public.
**Linked:** UC-01, UC-02. FR-001 to FR-006. SC-06.

Request:
```json
{
  "phone": "0912345678",
  "purpose": "register",
  "deviceId": "7c1f…uuid"
}
```

Rules:
- `phone` is normalised to E.164 (`+251912345678`). Other formats: 400 `INVALID_PHONE`.
- `purpose` is one of `register`, `login`, `reset_password`, `change_phone`, `link_account`, `staff_consent`, `payout_change` (same list as doc 4, `OtpRequest.purpose`).
- Limits (FR-006): 5 sends per phone per hour and 10 per device per day. Over the limit: 429 `OTP_SEND_LIMIT` with `Retry-After`.
- Response is the same for a known and an unknown number when `purpose = login` or `reset_password`. This stops number guessing. For `register`, a known number gets 409 `PHONE_ALREADY_REGISTERED` with the Sign In and Forgot password options (FR-012, a decision in SRS language; see D-10 below).

Response 202:
```json
{
  "statusCode": 202,
  "success": true,
  "message": "Code sent",
  "data": {
    "otpRequestId": "uuid",
    "expiresInSeconds": 300,
    "resendInSeconds": 60
  }
}
```

Errors: 400 `INVALID_PHONE`; 409 `PHONE_ALREADY_REGISTERED` (register only); 429 `OTP_SEND_LIMIT`; 503 `SMS_UNAVAILABLE` (both providers down, NFR-08). The code is never in the response or in any log.

### POST /auth/otp/verify

Request: `{ "otpRequestId": "uuid", "code": "123456" }`.

Rules:
- Compares the HMAC hash (constant-time compare).
- Wrong code: `wrongAttempts + 1`. At 5: 423 `OTP_LOCKED` for 15 minutes (FR-007).
- Expired (5 minutes): 410 `OTP_EXPIRED`. Used: 410 `OTP_USED`. Each has its own message and offers Resend (FR-008).
- Success returns a short-lived `verificationToken` (5 minutes, single use). It is used by `/auth/register`, `/auth/login/otp`, `/auth/password/reset`, `/auth/phone/change/confirm`, `/shops/me/payout-accounts` (purpose `payout_change`) and `/field/shops` (purpose `staff_consent`).
- Wrong code: 401 `INVALID_CODE` with attempts left in `details`. The fifth wrong code returns 423 `OTP_LOCKED`.

Response 200: `{ "data": { "verificationToken": "…", "expiresInSeconds": 300 } }`.

### POST /auth/register

Request:
```json
{
  "verificationToken": "…",
  "fullName": "Abebe Kebede",
  "role": "customer",
  "password": "••••••••",
  "consents": [
    { "policyKind": "terms_customer", "policyVersion": "2026.12.1", "accepted": true },
    { "policyKind": "privacy", "policyVersion": "2026.12.1", "accepted": true }
  ],
  "over18Confirmed": true
}
```

Rules:
- `role` is `customer` or `merchant_owner` (FR-003). Other roles: 400 `ROLE_NOT_ALLOWED` (only Admin can create them).
- Password rules FR-010: 8+ characters, one letter, one digit, not in the 1,000 common list. Error: 400 `WEAK_PASSWORD` with `details` naming the rule.
- Every consent must be `accepted: true` with the current version. Missing or old version: 400 `CONSENT_REQUIRED` (FR-250, FR-252).
- Writes `User`, `UserCredential`, `RoleAssignment`, `Consent` rows, and the first `Session`, in one transaction (checklist 1.2).
- Response 201 with `{ "user": { id, fullName, phoneMasked, role, status } }` and tokens per 5.1.1. Never returns the password hash.

Errors: 400 validation (field names in `details`); 401 `VERIFICATION_EXPIRED`; 409 `PHONE_ALREADY_REGISTERED` (race with a second registration, DB unique constraint).

### POST /auth/login/password

Request: `{ "phone": "+251912345678", "password": "••••••••", "rememberMe": true, "captchaToken": "…optional" }`.

Rules:
- Same error for unknown number and wrong password: 401 `INVALID_CREDENTIALS` (checklist 2.2, no account enumeration).
- After 3 failures from one device or IP: `captchaToken` required, else 428 `CAPTCHA_REQUIRED` (FR-025).
- After 5 failures in 15 minutes for one account: 423 `ACCOUNT_LOCKED` with `lockedUntil` (FR-024). SMS to owner.
- Suspended or banned account: 403 `ACCOUNT_SUSPENDED` with reason and support contact (FR-036).
- Staff roles without MFA: response includes `mfaRequired: true` and a short `mfaChallengeToken`. Full session only after `/auth/mfa/totp/verify`.
- Remember me true: session 30 days. False: 24 hours of inactivity (FR-020).

### POST /auth/refresh

Request (mobile): `{ "refreshToken": "…" }`. Web: cookie only.

Rules:
- Old refresh token is marked used. A new pair is issued in the same family (NFR-19).
- If a used token is presented again: revoke the whole family, return 401 `SESSION_REUSED`, and write an AuditLog and a security notification.
- Expired or revoked: 401 `SESSION_EXPIRED`.
- Concurrency: two requests with the same token. One succeeds. The other is treated as reuse (doc 8, `rotateRefreshToken`). This is covered by a test in doc 9.

### POST /auth/password/reset

Request: `{ "verificationToken": "…", "newPassword": "…" }`.

Rules: The token is single use (SC-11). Success revokes all sessions (`revokeReason: password_reset`) and sends the SMS notice (FR-022). Second use: 410 `VERIFICATION_USED`.

### POST /orders

**Purpose:** Create an order from the current cart. This is the most important write in the system.
**Auth:** Customer.
**Headers:** `Idempotency-Key` (required). `X-Request-Id`.
**Linked:** UC-06. FR-124 to FR-139. SC-23, SC-25, SC-27.

Request:
```json
{
  "cartVersion": 7,
  "fulfilment": "delivery",
  "addressId": "uuid",
  "paymentMethod": "telebirr",
  "quoteId": "uuid"
}
```

Rules (all in one database transaction unless noted):
1. Lock the cart row. If `cartVersion` differs: 409 `CART_CHANGED` with the new cart. The customer confirms again (SC-19).
2. Re-check each listing: status live, shop open and verified, quantity ≤ available (`quantity − reservedQuantity`). Failure: 409 `OUT_OF_STOCK` or `ITEM_UNAVAILABLE` with the item id.
3. Recompute prices and fees on the server (FR-083, FR-128, FR-129). Ignore any amount from the client.
4. Check delivery zone for the address (FR-131). Outside: 422 `ADDRESS_OUTSIDE_ZONE` and pickup offered.
5. COD: check COD limit for the customer's history (FR-134). Over: 422 `COD_LIMIT_EXCEEDED`.
6. Create `Order` (status `awaiting_payment` for Telebirr, `placed` for COD), `OrderItem` rows (copied snapshots), and `Payment` (`pending`). Stock is reserved at creation for both methods, so two buyers cannot pay for the same last unit (decision D-5). Reserved stock is released on payment failure, payment timeout, or cancellation.
7. Store the key in `IdempotencyKey`. A repeated request with the same key returns the same order (201 again, `Idempotent-Replayed: true` header).
8. After commit: enqueue notification job (merchant) and, for Telebirr, the payment initiation.

Response 201:
```json
{
  "statusCode": 201,
  "success": true,
  "message": "Order successfully created",
  "data": {
    "order": {
      "id": "uuid",
      "orderNumber": "MG-261228-0001",
      "status": "awaiting_payment",
      "itemsSubtotalSantim": 294120,
      "discountSantim": 58824,
      "deliveryFeeSantim": 5000,
      "grandTotalSantim": 240296,
      "paymentMethod": "telebirr"
    },
    "payment": {
      "id": "uuid",
      "status": "pending",
      "checkoutUrl": "https://…"
    }
  }
}
```

Errors: 400 validation; 409 `CART_CHANGED`, `OUT_OF_STOCK`, `ITEM_UNAVAILABLE`, `SHOP_CLOSED`; 422 `ADDRESS_OUTSIDE_ZONE`, `COD_LIMIT_EXCEEDED`, `IDEMPOTENCY_KEY_REUSED`; 423 `ACCOUNT_RESTRICTED` (fake-order block, NFR-27); 429 `ORDER_RATE_LIMIT`; 502 `PAYMENT_PROVIDER_UNAVAILABLE` (order is not created if the provider cannot start the flow).

Note on the example: 294,120 − 58,824 + 5,000 = 240,296. The discount is 20 percent of 294,120 = 58,824. The displayed discounted price for that line is 235,296 (2,352.96 ETB), which matches the check in SRS section 8, item 7.

### POST /shop-orders/:id/accept

**Purpose:** Merchant accepts the order and reserves stock.
**Auth:** Merchant owner or staff of the shop.
**Linked:** UC-07. FR-149, FR-152, FR-094, NFR-15, SC-26, SC-27.

Request: `{ "version": 3 }` (order version from GET).

Rules:
- Only from `placed` (409 `INVALID_STATE` otherwise).
- Before deadline (`responseDeadlineAt`). After: 409 `RESPONSE_WINDOW_CLOSED`, and the timeout job cancels it.
- Stock was already reserved when the order was placed (`POST /orders`), so accept does not change stock. Accept re-checks that each listing is still live (409 `ITEM_UNAVAILABLE`) and runs the version check, in one transaction.
- Optimistic lock: version mismatch → 409 `CHANGED_BY_OTHER` ("changed by another user, reload").

Response 200: order with `status: accepted`.

### POST /shop-orders/:id/reject

Request: `{ "reason": "out_of_stock" | "closing_soon" | "cannot_deliver" | "other", "note": "optional, max 200" }`.

Rules: `reason` required. Stock not changed. Payment refunded if paid. Buyer notified (FR-200).

### POST /rider/offers/:id/accept

**Purpose:** Rider takes a delivery job.
**Auth:** Rider (status active, availability online).
**Linked:** UC-08. FR-162, FR-163, SC-29.

Rules:
- Offer must be `sent` and not expired (2 minutes). Expired: 410 `OFFER_EXPIRED`.
- Atomic: create `Delivery` assignment only if `Delivery.riderId IS NULL` and the rider has no current job (DB-01). Mark other offers for this delivery `withdrawn`.
- Loss of the race: 409 `ALREADY_TAKEN` ("already taken", SC-29).
- Rider with cash over the limit (FR-171): 403 `CASH_LIMIT_REACHED`.

### POST /rider/jobs/:id/status

Request: `{ "to": "arrived_shop" | "picked_up" | "arrived_buyer", "clientOccurredAt": "…", "clientEventId": "uuid" }`.
`delivered` is not set here. It goes to `/delivery-code`.

Rules:
- Only the next step is allowed (FR-165). Otherwise 409 `INVALID_STEP` with the expected step.
- `picked_up` requires that the shop has confirmed hand-over (`handed-over` or rider code, FR-166). Without it: 409 `HANDOVER_NOT_CONFIRMED`.
- `clientEventId` makes it idempotent (offline sync, FR-182).

### POST /rider/jobs/:id/delivery-code

Request: `{ "code": "4821", "clientEventId": "uuid" }`.

Rules:
- Only at `arrived_buyer`. Otherwise 409 `INVALID_STEP`.
- Compare hash. Wrong: `attempts + 1`. At 5: 423 `DELIVERY_CODE_LOCKED`, Ops alerted, unlock needs `/ops/deliveries/:id/unlock-code` (FR-167).
- Right: order to `delivered`, `deliveredAt` set. Cash step for COD is then required before the job closes (FR-169).
- The code is never returned in any response, never logged, and never sent to the rider or merchant (FR-167, FR-204).

### POST /rider/jobs/:id/cash

Request: `{ "collectedSantim": 240296, "reason": null }`.

Rules: `reason` required when `collectedSantim` differs from the expected total (DB-14). Alert Finance. Writes `CashEntry` and ledger lines.

### POST /admin/users/:id/suspend

Request: `{ "reason": "Repeated fake orders", "expiresAt": null }`.

Rules: reason required (min 10 characters). Sets `status = suspended`, revokes sessions within 60 seconds (FR-036). Open orders go to Ops (SC-03). Writes AuditLog. Returns 200.

### POST /finance/payout-batches/:id/approve

Rules: caller must differ from the creator when `totalNetSantim` is above the four-eyes limit (FR-228). Otherwise 403 `FOUR_EYES_REQUIRED`. Only from `pending_approval`.

### POST /admin/config/:key/versions

Request: `{ "value": 10, "effectiveAt": "2027-01-01T00:00:00Z", "reason": "Raise merchant window" }`.

Rules: Changes never affect existing orders (FR-215). `effectiveAt` must be in the future. Commission and fee keys need the Super admin role (FR-214). Writes AuditLog with before and after.

### POST /webhooks/telebirr

Rules:
- Verify signature on the raw body before parsing (NFR-26, same lesson as the worksim repo).
- Check `providerEventId` is new (`PaymentEvent` unique). Duplicate: 200 with no change (replay-safe).
- Check timestamp is within 5 minutes, otherwise reject as replay.
- Paid: payment to `paid`, order to `placed`, stock stays reserved.
- Failed: payment to `failed`, order to `cancelled`, reserved stock released.
- Success for an order already cancelled (late payment): create a refund job (SC-25).
- Always return 200 quickly for valid signatures. Heavy work goes to a job (NFR-10).

Errors: 401 `INVALID_SIGNATURE`. The body is not logged in full.

---

## 5.4 Rate limits

| Scope | Limit | Response when exceeded |
|---|---|---|
| OTP send per phone | 5 per hour | 429 `OTP_SEND_LIMIT` |
| OTP send per device | 10 per day | 429 `OTP_SEND_LIMIT` |
| OTP verify per request | 5 wrong codes, then 15 minute lock | 423 `OTP_LOCKED` |
| Password sign-in per account | 5 failures per 15 minutes, then 15 minute lock | 423 `ACCOUNT_LOCKED` |
| Password sign-in per IP | 20 per minute | 429 `RATE_LIMITED` |
| Search | 60 per minute per IP or user | 429 `RATE_LIMITED` |
| Order creation per customer | 10 per hour | 429 `ORDER_RATE_LIMIT` |
| Listing writes per shop | 300 per minute | 429 `RATE_LIMITED` |
| Bulk import per shop | 5 jobs per day | 429 `RATE_LIMITED` |
| Uploads per user | 50 per hour | 429 `RATE_LIMITED` |
| Webhooks | Not limited, signature only | — |

Limits live in config, not code (NFR-68 cost control). Counters use the shared store (Redis or the Postgres `Job`/counter table) so limits work across instances (NFR-11).

---

## 5.5 Error codes (full list)

| HTTP | errorCode | Meaning |
|---|---|---|
| 400 | VALIDATION_FAILED | Input failed schema. `details` lists fields. |
| 400 | INVALID_PHONE | Phone format not accepted |
| 400 | WEAK_PASSWORD | Password rule failed |
| 400 | CONSENT_REQUIRED | Missing or old document version |
| 400 | ROLE_NOT_ALLOWED | Role cannot be chosen at sign-up |
| 400 | MISSING_COLUMNS | Import file lacks required columns |
| 401 | UNAUTHENTICATED | No or invalid token |
| 401 | INVALID_CREDENTIALS | Wrong phone or password (same message for both) |
| 401 | SESSION_EXPIRED | Refresh token expired or revoked |
| 401 | SESSION_REUSED | Old refresh token used again; family revoked |
| 401 | VERIFICATION_EXPIRED | Verification token expired |
| 401 | INVALID_CODE | Wrong OTP or delivery code. `details` shows attempts left. |
| 401 | REPLAY_SUSPECTED | Webhook timestamp outside 5 minutes |
| 401 | INVALID_SIGNATURE | Webhook signature failed |
| 403 | FORBIDDEN | Role does not allow the action |
| 403 | NOT_OWNER | Resource belongs to someone else (returned as 404 when hiding existence) |
| 403 | ACCOUNT_SUSPENDED | Account suspended or banned, with reason |
| 403 | MFA_REQUIRED | Staff role without MFA session |
| 403 | FOUR_EYES_REQUIRED | Needs second approver |
| 403 | CASH_LIMIT_REACHED | Rider over cash limit |
| 404 | NOT_FOUND | Resource missing or not visible to caller. Same response for both cases. |
| 404 | FEATURE_NOT_AVAILABLE | P2 feature flag is off |
| 409 | CONFLICT | Generic conflict |
| 409 | PHONE_ALREADY_REGISTERED | Number exists (register only) |
| 409 | CART_CHANGED | Cart version changed |
| 409 | OUT_OF_STOCK | Stock short at checkout or accept |
| 409 | ITEM_UNAVAILABLE | Listing hidden, removed or shop closed |
| 409 | SHOP_CLOSED | Shop not open for orders |
| 409 | INVALID_STATE | Order or other state does not allow this step |
| 409 | INVALID_STEP | Rider step out of order |
| 409 | HANDOVER_NOT_CONFIRMED | Pickup before merchant hand-over |
| 409 | RESPONSE_WINDOW_CLOSED | Merchant response too late |
| 409 | ALREADY_TAKEN | Another rider took the job |
| 409 | CHANGED_BY_OTHER | Optimistic lock failed |
| 409 | PERIOD_ALREADY_BATCHED | Period already in a payout batch |
| 410 | OFFER_EXPIRED | Rider offer timed out |
| 410 | VERIFICATION_USED | Link or code already used |
| 410 | OTP_EXPIRED | OTP is older than 5 minutes |
| 410 | OTP_USED | OTP already used |
| 422 | IDEMPOTENCY_KEY_REUSED | Same key, different body |
| 422 | INSUFFICIENT_STOCK | Stock short. `details` lists items. |
| 422 | ADDRESS_OUTSIDE_ZONE | Address outside delivery zones |
| 422 | COD_LIMIT_EXCEEDED | COD limit for this customer |
| 422 | CART_EMPTY | Quote requested with an empty cart |
| 422 | OPTION_REQUIRED | Variant options not chosen |
| 422 | QUOTE_EXPIRED | Quote older than 10 minutes. Ask for a new quote. |
| 422 | REASON_REQUIRED | A reason is needed (cash mismatch, admin action, decision) |
| 422 | RETURN_WINDOW_CLOSED | Return asked after the return window (24 h default) |
| 422 | NOT_RETURNABLE | Category marked non-returnable |
| 422 | UPLOAD_NOT_READY | Photo not yet scanned or ready |
| 422 | INVALID_FILE_TYPE | Import file is not CSV or XLSX (checked by content) |
| 422 | IMPORT_TOO_LARGE | More than 2,000 rows |
| 422 | EMPTY_FILE | Import file has no data rows |
| 409 | SLOT_TAKEN | (P2 only) Provider slot already booked. Used from the P2 booking API. |
| 423 | ACCOUNT_LOCKED | Too many failed sign-ins |
| 423 | OTP_LOCKED | Too many wrong OTP codes |
| 423 | DELIVERY_CODE_LOCKED | Too many wrong delivery codes |
| 423 | ACCOUNT_RESTRICTED | Account blocked from orders (fake-order rules, NFR-27) |
| 426 | APP_UPDATE_REQUIRED | App version too old (NFR-66) |
| 428 | CAPTCHA_REQUIRED | Show CAPTCHA first (FR-025) |
| 429 | RATE_LIMITED | Generic rate limit |
| 429 | OTP_SEND_LIMIT | OTP send limit (FR-006) |
| 429 | ORDER_RATE_LIMIT | Too many orders |
| 502 | PAYMENT_PROVIDER_UNAVAILABLE | Telebirr could not start |
| 502 | UPSTREAM_ERROR | Other provider failed. Message is generic. |
| 503 | SMS_UNAVAILABLE | SMS providers down (NFR-08) |
| 503 | MAINTENANCE | Maintenance mode (FR-230). `details` includes the message. |
| 500 | INTERNAL_ERROR | Unexpected. No stack trace or SQL in the response (checklist 6). |

Rules for all errors: no stack trace, no SQL text, no provider internals, no secret, no full phone number in `message` or `details`.

---

## 5.6 Open decisions for this doc

| # | Decision | Recommendation |
|---|---|---|
| D-1 | Mobile auth: cookies or bearer tokens | Web uses httpOnly cookies. Mobile uses Bearer access token and a refresh token in secure storage. Native apps do not handle cookies well. **This differs from the worksim repo rule ("no Bearer header"). Raise this with the team before coding.** |
| D-9 | Error envelope shape | Use the team template's `ApiError` shape. Add `errorCode` and `requestId`. Confirm the template allows extra fields. |
| D-10 | Phone already registered at OTP request | Showing "already registered" at `/otp/request` helps users, but lets anyone check if a number has an account. The SRS (FR-012) asks for this message. Accept it, and rate-limit the check (5.4). |
| D-5 | Stock reserved at order creation for Telebirr | Reserve at creation (see 5.3). Release on payment failure or timeout. |
| D-11 | Bulk import format | CSV first. XLSX in the same endpoint only if time allows. |
| D-12 | Cursor format | Opaque base64 of (sort key, id). Hides internal sort fields. |

---

## 5.7 Checklist check (production documentation checklist 2026)

- [ ] Every endpoint has purpose, method, path, who can call it, request, response, status codes (checklist 2.1).
- [ ] Every protected action checks role and resource ownership (2.2, NFR-21).
- [ ] Account disabled or role changed: sessions and access handled (2.2, FR-035, FR-036).
- [ ] Standard response shape and error codes (2.3, section 5.5).
- [ ] Validation on the server for every input (2.3, NFR-25).
- [ ] Pagination, filter and sort rules defined (2.3).
- [ ] File limits and types stated (2.3, FR-238).
- [ ] Bulk import: partial failure rules defined (2.3, FR-088).
- [ ] Versioning and minimum app version (2.3, NFR-66).
- [ ] Rate limits and their responses (2.4, 5.4).
- [ ] Idempotency on money, orders, uploads and returns (2.4, FR-136).
- [ ] Timeouts and retry rules for external calls (2.4, doc 8).
- [ ] Webhook signature, replay protection, raw-body check (2.4, NFR-26).
- [ ] No internal errors exposed (2.4, section 6).
- [ ] Health and readiness endpoints (2.4).
- [ ] Request ID on every log (2.4, NFR-60).
- [ ] Test list for each endpoint is in doc 9 (2.5).

---

## 5.8 Traceability note

Every endpoint in 5.2 lists its use case and FR. Every UC in doc 3 has at least one endpoint here. Check this with a script before merge: a UC with no endpoint, or an endpoint with no UC, fails the review.
