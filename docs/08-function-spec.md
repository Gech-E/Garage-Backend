# 8. Function-Level Specification

**Project:** Meda Garage · **Status:** Final draft v1.0 (for review) · **Date:** 29 Dec 2026
**Phase:** P1 for functions F-01 to F-46. P2 functions are in 8.4 and are not implemented in P1.
**Depends on:** 3 to 7
**Feeds into:** Implementation prompts (one function per prompt, team guideline 7.2), 9. Test plan

> High-scrutiny functions have every field filled in. Money, stock, security and state functions are high scrutiny. Simple helpers can skip edge cases if they are truly trivial. The spec and the test file together are the full brief for an implementation prompt. Paste both.

---

## 8.0 Shared rules for every function

| Rule | Detail |
|---|---|
| Time | Functions receive `now: Date` from `utils/clock`. They never call `new Date()` directly. Tests use fake time. |
| Money | Integers in santim. `BigInt` only in ledger. Totals are recomputed on the server, never read from the client. |
| Errors | Throw `ApiError(status, errorCode, message, details?)`. Never throw raw DB or provider errors to the caller. |
| Logs | Never log passwords, OTP, codes, tokens, full phone numbers or provider secrets. Log `requestId`, IDs and outcome. |
| Transactions | Any function that changes two or more rows uses one DB transaction. |
| Concurrency | Rows changed by users use `version` checks (doc 4). Stock uses conditional updates. |
| Idempotency | Functions that create money, orders, deliveries, returns or uploads accept an `idempotencyKey` or a natural key (unique in DB). |
| External calls | 10 s timeout. Retry only on network error or 5xx, max 2 retries with backoff (200 ms, 800 ms). Never retry payment create without idempotency. |
| Owner check | Every function that acts for a user takes the actor, and checks that the actor owns or may act on the resource. |

---

## 8.1 Index

| # | Function | File | Use case | Scrutiny | Phase |
| F-01 | normalisePhone | src/utils/phone.ts | UC-01 | Medium | P1 |
| F-02 | validatePasswordPolicy | src/security/password.ts | UC-01, UC-02 | High |
| F-03 | generateOtpCode, hashOtpCode, compareOtp | src/security/otp.ts | UC-01, UC-02 | High |
| F-04 | requestOtp | src/services/otp.service.ts | UC-01, UC-02 | High |
| F-05 | verifyOtp | src/services/otp.service.ts | UC-01, UC-02 | High |
| F-06 | registerUser | src/services/auth.service.ts | UC-01 | High |
| F-07 | loginWithPassword | src/services/auth.service.ts | UC-01 | High |
| F-08 | recordFailedSignIn | src/services/auth.service.ts | UC-01 | High |
| F-09 | rotateRefreshToken | src/services/session.service.ts | UC-01 | High |
| F-10 | revokeSessionFamily | src/services/session.service.ts | UC-02 | High |
| F-11 | resetPassword | src/services/auth.service.ts | UC-02 | High |
| F-12 | changePhone | src/services/auth.service.ts | UC-02 | High |
| F-13 | computeDisplayPrice | packages/money/src/display-price.ts | UC-04, UC-05 | High |
| F-14 | computeDeliveryFee | packages/money/src/fees.ts | UC-06 | High |
| F-15 | computeCommission | packages/money/src/commission.ts | UC-09 | High |
| F-16 | computeGrandTotal | packages/money/src/totals.ts | UC-06 | High |
| F-17 | buildQuote | src/services/quote.service.ts | UC-06 | High |
| F-18 | placeOrder | src/services/order.service.ts | UC-06 | High |
| F-19 | reserveStock, releaseStock, consumeStock | src/services/stock.service.ts | UC-04, UC-06, UC-07 | High |
| F-20 | acceptOrder, rejectOrder | src/services/order-acceptance.service.ts | UC-07 | High |
| F-21 | cancelOrder | src/services/order.service.ts | UC-06 | High |
| F-22 | expireMerchantResponses | src/services/order-timeout.service.ts | UC-07 | High |
| F-23 | handleTelebirrCallback | src/webhooks/telebirr.webhook.ts + payment.service.ts | UC-06 | High |
| F-24 | canTransition (order, delivery, return, payment) | src/statemachines/* | All | High |
| F-25 | createDeliveryOffers, acceptDeliveryOffer | src/services/delivery.service.ts | UC-08 | High |
| F-26 | advanceDeliveryStep | src/services/delivery.service.ts | UC-08 | High |
| F-27 | confirmDeliveryCode | src/services/delivery-code.service.ts | UC-08 | High |
| F-28 | recordCashCollected | src/services/cash.service.ts | UC-09 | High |
| F-29 | enforceRiderCashLimit | src/services/cash.service.ts | UC-09 | High |
| F-30 | processOfflineQueue | src/services/delivery-sync.service.ts | UC-08 | High |
| F-31 | createReturn | src/services/return.service.ts | UC-10 | High |
| F-32 | decideReturn | src/services/return-decision.service.ts | UC-10 | High |
| F-33 | computeRefundAmount | src/services/return-decision.service.ts | UC-10 | High |
| F-34 | submitReview | src/services/review.service.ts | UC-11 | Medium |
| F-35 | buildPayoutBatch | src/services/payout.service.ts | UC-09, UC-15 | High |
| F-36 | approvePayoutBatch | src/services/payout.service.ts | UC-15 | High |
| F-37 | retryRefund | src/services/refund.service.ts | UC-09 | High |
| F-38 | requestDataExport | src/services/data-request.service.ts | UC-16 | High |
| F-39 | requestAccountDeletion, runDeletionJob | src/services/data-request.service.ts | UC-16 | High |
| F-40 | bulkImportListings | src/services/import.service.ts | UC-04 | High |
| F-41 | runStaleStockJob | src/jobs/handlers/stale-stock.job.ts | UC-04 | Medium |
| F-42 | applyAdminUserAction | src/services/admin.service.ts | UC-13 | High |
| F-43 | publishConfigVersion | src/services/config.service.ts | UC-13 | High |
| F-44 | enqueueNotification, sendCriticalNotification | src/services/notification*.service.ts | UC-12 | High |
| F-45 | verifyRawSignature | src/integrations/telebirr/telebirr.signature.ts | UC-06 | High |
| F-46 | redact | src/utils/redact.ts | All | High |

---

## F-01 normalisePhone

| Field | Detail |
|---|---|
| Signature | `normalisePhone(input: string): string` |
| Purpose | Turn a local or international Ethiopian mobile number into E.164. |
| Inputs | `input`: raw string from the user (may have spaces, dashes, brackets). |
| Output | `+2519XXXXXXXX` or `+2517XXXXXXXX`. |
| Throws | `ApiError(400, "INVALID_PHONE", "Enter a valid Ethiopian mobile number")`. |
| Rules | Strip spaces, dashes, dots, brackets. Accept `09XXXXXXXX`, `07XXXXXXXX`, `9XXXXXXXX`, `7XXXXXXXX`, `2519XXXXXXXX`, `2517XXXXXXXX`, `+2519XXXXXXXX`, `+2517XXXXXXXX`. Total 9 digits after the country code. Reject all others (FR-001, FR-002). |
| Side effects | None. |
| Edge cases | Empty string: throw. `00251…` prefix: accept (international dialling). Letters: throw. Landline (starts with 011 etc.): throw, because OTP needs mobile. |
| Test file | tests/utils/phone.test.ts |

Examples: `0912 34 56 78` → `+251912345678`. `+251 91 234 5678` → `+251912345678`. `011 123 4567` → throw.

---

## F-02 validatePasswordPolicy

| Field | Detail |
|---|---|
| Signature | `validatePasswordPolicy(password: string): { ok: true } \| { ok: false; rules: ("length" \| "letter" \| "digit" \| "common")[] }` |
| Purpose | Check password rules from FR-010 before hashing. |
| Rules | At least 8 characters. At least one letter (A-Z or a-z, also Ethiopic letters count as letters). At least one digit. Not in the 1,000 common passwords list (case-insensitive compare). Maximum 128 characters (protects against hash cost abuse). |
| Output | Ok, or the list of failed rules (for field messages). |
| Throws | None. Returns the result. |
| Edge cases | Leading and trailing spaces: kept as typed, not trimmed. Unicode normalisation NFC before check. |
| Test file | tests/security/password.test.ts |

---

## F-03 OTP helpers

| Field | Detail |
|---|---|
| Signatures | `generateOtpCode(): string` · `hashOtpCode(code: string, phoneE164: string, purpose: OtpPurpose, pepper: string): string` · `compareOtp(code: string, storedHash: string, phoneE164, purpose, pepper): boolean` |
| generateOtpCode | `crypto.randomInt(0, 1_000_000)` padded to 6 digits. |
| hashOtpCode | `HMAC-SHA256(pepper, phoneE164 + "|" + purpose + "|" + code)`, hex. Binding to phone and purpose stops reuse of a code for another action. |
| compareOtp | Recomputes the hash and uses `crypto.timingSafeEqual`. Never `===`. |
| Throws | Missing pepper: throw at startup (config), not at call time. |
| Logs | Never logs code, hash or pepper. |
| Test file | tests/security/otp.test.ts |

---

## F-04 requestOtp

| Field | Detail |
|---|---|
| Signature | `requestOtp(input: { phone: string; purpose: OtpPurpose; deviceId: string; ip: string; language: "en" \| "am" }, deps, now: Date): Promise<{ otpRequestId: string; expiresInSeconds: 300; resendInSeconds: 60 }>` |
| Purpose | Create and send one OTP. |
| Use case | UC-01, UC-02. FR-001 to FR-006. SC-06. |
| Steps | 1. `phone = normalisePhone(input.phone)`. 2. Count sends for this phone in last 60 minutes. If ≥ 5: throw 429 `OTP_SEND_LIMIT` with `retryAfter`. 3. Count sends for this device in last 24 hours. If ≥ 10: throw 429 same. 4. If `purpose = register` and an active user with this phone exists: throw 409 `PHONE_ALREADY_REGISTERED`. 5. If `purpose = login` or `reset_password` and no user exists: still create a row and return the same response (no enumeration). Do not send SMS. 6. Generate code, hash it, insert `OtpRequest` with `expiresAt = now + 5 min`. 7. Enqueue SMS job (`send_notification` with type `otp`). The code is in the job payload only, encrypted, and deleted after send. 8. Return the response. |
| Side effects | Writes `OtpRequest`. Enqueues SMS. |
| Throws | 400 `INVALID_PHONE`; 409 `PHONE_ALREADY_REGISTERED`; 429 `OTP_SEND_LIMIT`; 503 `SMS_UNAVAILABLE` (only if the job cannot be queued). |
| Edge cases | Two requests in the same second: both allowed under limit. Device ID missing: treat as `unknown` and apply the phone limit only. SMS provider down: job retries on secondary (NFR-08). Staff phone numbers: same rules. |
| Test file | tests/services/otp.service.test.ts |

Note on the code in the job payload: the code is in an encrypted field for at most the time to send. A test checks that no log or API response includes the code (doc 9, security).

---

## F-05 verifyOtp

| Field | Detail |
|---|---|
| Signature | `verifyOtp(input: { otpRequestId: string; code: string }, deps, now: Date): Promise<{ verificationToken: string; expiresInSeconds: 300 }>` |
| Purpose | Check the code and issue a short-lived verification token. |
| Steps | 1. Load `OtpRequest` by id in a transaction with `FOR UPDATE`. 2. If not found: 404 `NOT_FOUND`. 3. If `usedAt` set: 410 `OTP_USED`. 4. If `expiresAt <= now`: 410 `OTP_EXPIRED`. 5. If `wrongAttempts >= 5` or `lockedUntil > now`: 423 `OTP_LOCKED`. 6. If `!compareOtp`: `wrongAttempts + 1`. If it reaches 5, set `lockedUntil = now + 15 min`. Commit. Throw 401 `INVALID_CODE` (use a message, not the count). 7. If right: set `usedAt = now`. Create `verificationToken` (random 32 bytes, stored as hash in `VerificationToken` with purpose and 5 min expiry). Commit. Return token. |
| Side effects | Updates `OtpRequest`. Creates a verification token row. |
| Throws | 401 `INVALID_CODE`; 404; 410 `OTP_EXPIRED`, `OTP_USED`; 423 `OTP_LOCKED`. |
| Edge cases | Two parallel verifies with right code: the row lock lets only one set `usedAt`. The other gets 410 `OTP_USED`. A wrong code after expiry: expiry wins (check expiry first). Locked number from another request: the lock is per OTP request and also per phone (blind index count of wrong attempts in last 15 minutes). |
| Test file | tests/services/otp.service.test.ts |

---

## F-06 registerUser

| Field | Detail |
|---|---|
| Signature | `registerUser(input: { verificationToken: string; fullName: string; role: "customer" \| "merchant_owner"; password: string; consents: ConsentInput[]; over18Confirmed: boolean; ip: string; device: string }, deps, now: Date): Promise<{ user: PublicUser; session: NewSession }>` |
| Purpose | Create the account after OTP. |
| Use case | UC-01. FR-003, FR-009 to FR-011, FR-250, FR-251, FR-257. |
| Steps | 1. Consume verification token (`purpose = register`, not used, not expired). Get phone. 2. `validatePasswordPolicy`. If fail: 400 `WEAK_PASSWORD` with rules. 3. Check each consent: `accepted = true`, policy kind exists, version is the current one for that kind. Else 400 `CONSENT_REQUIRED`. 4. `over18Confirmed` must be true. Else 400 `CONSENT_REQUIRED`. 5. Hash password (Argon2id). 6. Transaction: insert `User` (phone, name, status active, phoneVerifiedAt now), `UserCredential`, `RoleAssignment` for role, one `Consent` per policy, mark token used. 7. Create session (F-09 helper `createSession`). 8. Write AuditLog `user.register`. 9. Return. |
| Side effects | Multiple inserts in one transaction. Audit write. |
| Throws | 400 `WEAK_PASSWORD`, `CONSENT_REQUIRED`, `ROLE_NOT_ALLOWED`, `VALIDATION_FAILED`; 401 `VERIFICATION_EXPIRED`; 409 `PHONE_ALREADY_REGISTERED` (unique constraint on phone, mapped in the catch). |
| Edge cases | Role `merchant_owner` with social sign-in later: handled in social.service. Race with a second registration of the same phone: unique constraint wins, the second gets 409. Verification token used twice: second call gets 401 `VERIFICATION_EXPIRED`. |
| Test file | tests/services/auth.service.test.ts |

---

## F-07 loginWithPassword

| Field | Detail |
|---|---|
| Signature | `loginWithPassword(input: { phone: string; password: string; rememberMe: boolean; captchaToken?: string; ip: string; deviceId: string; device: string }, deps, now: Date): Promise<{ user: PublicUser; session: NewSession } \| { mfaRequired: true; mfaChallengeToken: string }>` |
| Purpose | Password sign-in with lockout and CAPTCHA rules. |
| Use case | UC-01, UC-02. FR-013, FR-020, FR-024, FR-025, FR-032, FR-036. |
| Steps | 1. Normalise phone (F-01). Invalid format: return 401 `INVALID_CREDENTIALS` (same as unknown). 2. Count failures from this IP in 15 min. If ≥ 3 and no valid `captchaToken`: 428 `CAPTCHA_REQUIRED`. Verify CAPTCHA with provider. 3. Load user by phone blind index. If none: run a dummy Argon2 verify (to keep timing the same), record `LoginAttempt` with `userId = null`, throw 401 `INVALID_CREDENTIALS`. 4. If `status = locked` and `lockedUntil > now`: 423 `ACCOUNT_LOCKED` with `lockedUntil`. 5. If `status` is suspended, banned or deleted: 403 `ACCOUNT_SUSPENDED` with `suspendedReason` and support contact. 6. Verify password (Argon2id). If wrong: F-08. 7. If correct: reset failure counter. If user has an admin_ops, finance, call_center, field_agent or super_admin role: return `mfaRequired` with challenge token (5 min), do not create session. 8. Create session with `rememberMe` (F-09). 9. Record `LoginAttempt` success. Return user and session. |
| Side effects | `LoginAttempt` row. Session row. Maybe SMS on lock (via F-08). |
| Throws | 401 `INVALID_CREDENTIALS`; 403 `ACCOUNT_SUSPENDED`; 423 `ACCOUNT_LOCKED`; 428 `CAPTCHA_REQUIRED`; 502 `UPSTREAM_ERROR` (CAPTCHA provider down: fail closed, show retry). |
| Edge cases | Account exists but has no password (social-only or OTP-only): respond 401 `INVALID_CREDENTIALS`, and the sign-in screen suggests OTP. Lock expired: auto-unlock if `lockedUntil <= now`. Password changed on another device: old sessions are already revoked (F-11). |
| Test file | tests/services/auth.service.test.ts |

Security note: The dummy verify step stops timing from revealing whether a phone number exists.

---

## F-08 recordFailedSignIn

| Field | Detail |
|---|---|
| Signature | `recordFailedSignIn(userId: string \| null, phoneBlindIndex: string, ip: string, deviceId: string, now: Date, deps): Promise<{ locked: boolean; lockedUntil?: Date }>` |
| Purpose | Count wrong passwords and lock after 5 in 15 minutes. |
| Rules | Count `LoginAttempt` with `result = wrong_password` for this user in last 15 min. If count reaches 5: set `status = locked`, `lockedUntil = now + 15 min`. Send SMS to owner once per lock (dedupe key `lock:<userId>:<lockedUntil>`). |
| Side effects | `LoginAttempt` row. User update. SMS job. |
| Edge cases | Concurrent wrong attempts: use `UPDATE … WHERE status <> 'locked'` so the SMS is sent once. Attacker locks a real user by typing wrong passwords: accepted trade-off, documented. Lock does not block OTP sign-in (FR-014). Hmm: decision D-23: OTP sign-in should be allowed during lock to limit denial of service, but then the OTP path needs its own limits (already in F-04/F-05). |
| Test file | tests/services/auth.service.test.ts |

---

## F-09 rotateRefreshToken (and createSession)

| Field | Detail |
|---|---|
| Signature | `rotateRefreshToken(rawToken: string, deps, now: Date): Promise<{ accessToken: string; refreshToken: string; session: { id, familyId, expiresAt } }>` and `createSession(input: { userId, rememberMe, deviceLabel, appVersion, approxRegion }, deps, now): Promise<NewSession>` |
| Purpose | Issue and rotate refresh tokens. Detect reuse (NFR-19). |
| Use case | UC-01. FR-020, FR-027, FR-029. |
| createSession | Creates `Session` with new `familyId` (UUID), random 32-byte refresh token, `refreshTokenHash = SHA-256(token)`, `expiresAt = now + 30 d (rememberMe) or now + 24 h idle`. Returns raw refresh token once. |
| rotateRefreshToken steps | 1. Hash the raw token. 2. Find `Session` where `refreshTokenHash = hash OR previousTokenHash = hash`. 3. If not found: 401 `SESSION_EXPIRED`. 4. If found by `previousTokenHash` (already used): revoke the whole family (`revokedAt`, `revokeReason = reuse_detected`), write AuditLog and security notification, throw 401 `SESSION_REUSED`. 5. If `revokedAt` or `expiresAt <= now` or idle too long: 401 `SESSION_EXPIRED`. 6. Conditional update: `UPDATE Session SET previousTokenHash = old, refreshTokenHash = newHash, lastActiveAt = now WHERE id = ? AND refreshTokenHash = oldHash`. If 0 rows: a parallel rotation won. Treat as reuse: revoke family, 401 `SESSION_REUSED`. 7. Issue new access JWT (15 min, claims: user id, role list, session id, token version). Return pair. |
| Side effects | Session update. On reuse: family revoke, AuditLog, notification. |
| Throws | 401 `SESSION_EXPIRED`, `SESSION_REUSED`. |
| Edge cases | Two tabs refresh at the same moment: the second call looks like reuse. The web client uses one refresh lock in the browser so only one call runs (frontend rule in doc 6). Mobile uses a single refresh queue. Clock skew: server time only. |
| Test file | tests/services/session.service.test.ts |

---

## F-10 revokeSessionFamily

| Field | Detail |
|---|---|
| Signature | `revokeSessionFamily(params: { userId: string; familyId?: string; sessionId?: string; reason: RevokeReason }, deps, now): Promise<{ revokedCount: number }>` |
| Purpose | Sign out one device, or all devices. |
| Rules | `familyId` set: revoke all rows with that family. `sessionId` set: revoke that one row (and its family, if it is the last one). No params: revoke all for `userId`. Always set `revokedAt` (never delete). Also set `passwordChangedAt` on user if reason is password. |
| Side effects | Session updates. AuditLog for `logout_all`, `password_reset`, `admin`, `suspended`. |
| Throws | 404 `NOT_FOUND` if session not owned by `userId`. |
| Edge cases | Revoking a session that is already revoked: no change, return 0. Access tokens still valid for up to 15 minutes: access checks look at a token version or session status on critical routes (FR-036 needs 60 s, so user status is checked on each request with a 30 s cache). |
| Test file | tests/services/session.service.test.ts |

---

## F-11 resetPassword

| Field | Detail |
|---|---|
| Signature | `resetPassword(input: { verificationToken: string; newPassword: string }, deps, now): Promise<{ ok: true }>` |
| Purpose | Set a new password after an OTP reset. |
| Use case | UC-02. FR-021, FR-022, SC-11. |
| Steps | 1. Validate password (F-02). 2. Consume reset token (single use, purpose `reset_password`, not expired). Conditional update. 3. Hash password. 4. Transaction: update `UserCredential`, set `passwordChangedAt = now`, unlock account if locked, revoke all sessions (reason `password_reset`), mark token used. 5. Queue SMS notice to the account phone (FR-022). 6. AuditLog `user.password_reset`. |
| Throws | 400 `WEAK_PASSWORD`; 401 `VERIFICATION_EXPIRED`; 410 `VERIFICATION_USED`. |
| Edge cases | Same password as before: allowed, still revokes sessions. Token used twice in parallel: only one conditional update wins. |
| Test file | tests/services/auth.service.test.ts |

---

## F-12 changePhone

| Field | Detail |
|---|---|
| Signature | `changePhone(input: { userId; newPhoneVerificationToken: string; passwordOrOldOtpProof: { password?: string; oldOtpVerificationToken?: string } }, deps, now): Promise<{ ok: true }>` |
| Purpose | Change the login phone number safely. |
| Use case | UC-02. FR-030, SC-05. |
| Rules | Needs the new number verified by OTP (token) AND either the current password or a verified OTP on the old number. Check the new number is not used by another active account. Update phone and blind index in one transaction. Revoke other sessions (reason `password_change`). Send SMS notice to old number. |
| Throws | 401 `INVALID_CREDENTIALS` (wrong password); 409 `PHONE_ALREADY_REGISTERED`; 401 `VERIFICATION_EXPIRED`. |
| Edge cases | User changes to a number that was previously theirs: allowed. Number used by a deleted account in grace: blocked until grace ends (FR-045). |
| Test file | tests/services/auth.service.test.ts |

---

## F-13 computeDisplayPrice

| Field | Detail |
|---|---|
| Signature | `computeDisplayPrice(priceSantim: number, discountPercent: number): number` |
| Package | `packages/money/src/display-price.ts` (pure) |
| Purpose | The price the buyer pays per unit after discount. |
| Use case | UC-04, UC-05, UC-06. FR-083. SC-20. |
| Formula | `discounted = floor((priceSantim × (100 − discountPercent) + 50) / 100)`. This rounds half up to the nearest santim. |
| Inputs | `priceSantim` integer ≥ 1. `discountPercent` integer 0 to 90. |
| Output | Integer santim ≥ 0. |
| Throws | `RangeError` if inputs are not integers or out of range (the service turns it into 400 `VALIDATION_FAILED`). |
| Worked examples | 294,120 with 20% → 235,296 (2,352.96 ETB). 100 with 0% → 100. 1 with 90% → 0 (round half up of 0.1 → 0). 99 with 50% → 50 (49.5 rounds up to 50). |
| Test file | packages/money/tests/display-price.test.ts |

Check against SRS section 8 item 7: the wrong design value 2,451 was 16.7% off 2,941.20. The correct 20% off value is 2,352.96.

---

## F-14 computeDeliveryFee

| Field | Detail |
|---|---|
| Signature | `computeDeliveryFee(zone: { baseFeeSantim: number; perKmFeeSantim: number }, distanceMeters: number): number` |
| Package | `packages/money/src/fees.ts` |
| Purpose | Delivery fee from the zone table (FR-129, FR-178). |
| Formula | `fee = baseFeeSantim + perKmFeeSantim × ceil(distanceMeters / 1000)`. |
| Rules | Distance is merchant-to-address straight-line or route, decided by Ops (SRS open question 3). Until that is decided, this doc assumes straight-line from the map pin. The fee is shown to the customer before payment. |
| Throws | `RangeError` for negative distance or non-integer fees. |
| Edge cases | Distance 0: fee = base. Distance over the zone maximum: the zone check fails first (F-17). |
| Test file | packages/money/tests/fees.test.ts |

---

## F-15 computeCommission

| Field | Detail |
|---|---|
| Signature | `computeCommission(grossSantim: number, commissionBps: number): number` |
| Package | `packages/money/src/commission.ts` |
| Purpose | Platform commission on the item total (FR-142). |
| Formula | `floor((grossSantim × commissionBps + 5000) / 10000)` (round half up). |
| Rules | Applied to items total after discount, not delivery fee (decision D-24, confirm with Finance). `commissionBps` is 0 during trial (FR-079, FR-142). |
| Worked examples | 100,000 santim (1,000 ETB) with 700 bps (7%) → 7,000 (70 ETB). 0 bps → 0. |
| Throws | `RangeError` if bps < 0 or > 3,000. |
| Test file | packages/money/tests/commission.test.ts |

---

## F-16 computeGrandTotal

| Field | Detail |
|---|---|
| Signature | `computeGrandTotal(input: { itemsSubtotalSantim: number; discountSantim: number; deliveryFeeSantim: number }): number` |
| Package | `packages/money/src/totals.ts` |
| Purpose | Single formula for the total the customer pays (FR-128). |
| Formula | `grand = itemsSubtotal − discount + deliveryFee`. |
| Rules | All inputs integers ≥ 0. Result must be ≥ 0, otherwise throw. Client never sends this number. |
| Throws | `RangeError` if any input negative or result negative. |
| Test file | packages/money/tests/totals.test.ts |

Worked example from doc 5: 294,120 − 58,824 + 5,000 = 240,296.

---

## F-17 buildQuote

| Field | Detail |
|---|---|
| Signature | `buildQuote(input: { userId: string; addressId?: string; fulfilment: "delivery" \| "pickup"; paymentMethod: "cod" \| "telebirr"; promoCode?: string }, deps, now): Promise<Quote>` |
| Purpose | Show the customer the final numbers before they pay (FR-127 to FR-134). Also used by order creation. |
| Steps | 1. Load cart (with listings and shop). 2. Check cart has one shop (FR-125). Check shop is verified and open (FR-075). 3. For each line: listing status live, not deleted, quantity ≤ available (`quantity − reservedQuantity`). Collect problems. 4. For each line: `unit = computeDisplayPrice(listing or variant price, discount)`. Line total = unit × qty. 5. Items subtotal = sum of line totals (before discount, see step 6). Discount = sum of (original − discounted) × qty. Subtotal after discount = original sum − discount. Store the field names exactly as doc 4 (`itemsSubtotalSantim` = original sum, `discountSantim` = discount). 6. Delivery: find zone containing `addressId` point (F-18 helper). Outside: 422 `ADDRESS_OUTSIDE_ZONE` (unless pickup). Fee = computeDeliveryFee. Pickup: fee 0. 7. COD: check limit (FR-134): default limit from ConfigVersion; new customer (no completed orders) uses lower limit. Over: 422 `COD_LIMIT_EXCEEDED`. 8. Promo: validate (FR-146). Invalid: return warning, not error. 9. Grand total = computeGrandTotal. 10. Return quote with `quoteId` (stored, valid for 10 minutes) and any warnings. |
| Side effects | Writes a `Quote` snapshot (short life). No stock change. |
| Throws | 404 `NOT_FOUND` (cart missing); 409 `ITEM_UNAVAILABLE`, `SHOP_CLOSED`; 422 `ADDRESS_OUTSIDE_ZONE`, `COD_LIMIT_EXCEEDED`. |
| Edge cases | Cart empty: 422 `CART_EMPTY`. Price changed since cart add: quote uses the current price and returns `priceChanges` list (FR-127, SC-19). Listing has variant options not chosen: 422 `OPTION_REQUIRED`. |
| Test file | tests/services/quote.service.test.ts |

---

## F-18 placeOrder

| Field | Detail |
|---|---|
| Signature | `placeOrder(input: { userId: string; quoteId: string; cartVersion: number; idempotencyKey: string; requestHash: string }, deps, now): Promise<{ order: Order; payment: Payment; replayed: boolean }>` |
| Purpose | Create the order, payment record and stock reservation in one transaction (FR-136, FR-137). |
| Use case | UC-06. FR-124 to FR-137. NFR-15. SC-23, SC-27. |
| Steps | 1. Idempotency check: find `IdempotencyKey(userId, key)`. If exists and `requestHash` equals: return stored response (`replayed: true`). If hash differs: 422 `IDEMPOTENCY_KEY_REUSED`. 2. Begin transaction (isolation READ COMMITTED with row locks, or SERIALIZABLE for stock rows). 3. Lock cart row. If `cart.version !== cartVersion`: 409 `CART_CHANGED`. 4. Load quote. If expired (> 10 min) or not owned: 422 `QUOTE_EXPIRED`. 5. For each line: `reserveStock` (F-19) with conditional update. Any failure: rollback, 422 `INSUFFICIENT_STOCK` with item list. 6. Insert `Order` (status `awaiting_payment` if telebirr, `placed` if cod), `OrderItem` snapshots, `OrderStatusHistory` row. Set `responseDeadlineAt` for cod/placed = now + merchant window (from ConfigVersion). For telebirr, the deadline starts when paid. 7. Insert `Payment` (`pending`, `expiresAt = now + payment window`). 8. Clear the cart lines. 9. Store `IdempotencyKey` with response body. 10. Commit. 11. After commit (outside transaction): enqueue merchant notification (cod) or payment initiation job (telebirr). Payment initiation is a job so the order is never lost if the provider is slow. |
| Side effects | Rows: Order, OrderItem, OrderStatusHistory, Payment, IdempotencyKey, cart changes. Stock reservation. Jobs. |
| Throws | 409 `CART_CHANGED`, `OUT_OF_STOCK`; 422 `QUOTE_EXPIRED`, `INSUFFICIENT_STOCK`, `IDEMPOTENCY_KEY_REUSED`; 423 `ACCOUNT_RESTRICTED`; 429 `ORDER_RATE_LIMIT` (checked before the transaction). |
| Edge cases | Double tap with the same key: second call waits on the first via the unique key insert; then returns stored response. Network drops after commit, before the client sees the reply: client retries with same key and gets the same order. Two customers buy last unit: row lock on listing; second gets `INSUFFICIENT_STOCK`. Quote used after cart changed: `CART_CHANGED`. |
| Test file | tests/services/order.service.test.ts |

Decision reminder (D-5): stock is reserved at creation so two buyers cannot pay for the same unit.

---

## F-19 reserveStock, releaseStock, consumeStock

| Field | Detail |
|---|---|
| Signatures | `reserveStock(tx, target: { listingId; variantId? }, qty: number, now): Promise<void>` · `releaseStock(tx, target, qty, now): Promise<void>` · `consumeStock(tx, target, qty, now): Promise<void>` |
| Purpose | Move stock between available, reserved and sold (doc 4, 4.2.5). |
| reserveStock | `UPDATE Listing SET reservedQuantity = reservedQuantity + qty, version = version + 1 WHERE id = ? AND status = 'live' AND quantity - reservedQuantity >= qty`. If 0 rows: throw `INSUFFICIENT_STOCK` (or `ITEM_UNAVAILABLE` if not live). Same for variant if present. |
| releaseStock | `reservedQuantity = reservedQuantity - qty WHERE reservedQuantity >= qty`. If 0 rows, log an error and throw (should never happen; indicates a bug). |
| consumeStock | On completion: `quantity = quantity - qty, reservedQuantity = reservedQuantity - qty WHERE reservedQuantity >= qty AND quantity >= qty`. |
| Rules | Always inside the caller's transaction. Never `SELECT` then `UPDATE` (race). Conditional update only. |
| Side effects | Listing version increments. Low-stock check after update (FR-093): if `quantity - reservedQuantity <= lowStockThreshold`, enqueue alert once per day. |
| Throws | 422 `INSUFFICIENT_STOCK`; 409 `ITEM_UNAVAILABLE`. |
| Test file | tests/services/stock.service.test.ts |

---

## F-20 acceptOrder and rejectOrder

| Field | Detail |
|---|---|
| Signatures | `acceptOrder(input: { orderId; shopId; actorId; expectedVersion: number }, deps, now): Promise<Order>` · `rejectOrder(input: { orderId; shopId; actorId; expectedVersion; reason: RejectReason; note?: string }, deps, now): Promise<Order>` |
| Purpose | Merchant decision on an order. |
| Use case | UC-07. FR-149, FR-152, FR-094, FR-200. SC-26, SC-27. |
| acceptOrder steps | 1. Check actor is owner or staff of `shopId`. 2. Transaction. 3. Load order with `FOR UPDATE`. 4. If status not `placed`: 409 `INVALID_STATE`. 5. If `now > responseDeadlineAt`: 409 `RESPONSE_WINDOW_CLOSED`. 6. If version mismatch: 409 `CHANGED_BY_OTHER`. 7. Stock already reserved at placement (F-18), so no new reserve. Update status to `accepted`, `acceptedAt = now`, version + 1. 8. Insert status history. 9. Commit. 10. Enqueue buyer notification (FR-200). |
| rejectOrder steps | Same checks. Reason required from enum; `other` needs note ≥ 10 chars. Status to `rejected`. `releaseStock` for each item. Payment: if paid, create refund (F-37) with reason `merchant_rejected`. Notify buyer. Count rejection for acceptance rate (FR-157). |
| Throws | 403 `FORBIDDEN`; 404 `NOT_FOUND`; 409 `INVALID_STATE`, `RESPONSE_WINDOW_CLOSED`, `CHANGED_BY_OTHER`; 400 `VALIDATION_FAILED`. |
| Edge cases | Accept at the exact deadline: `now > deadline` is strict, so exactly at deadline is allowed. Timeout job and accept run at the same time: row lock; whichever commits first wins, the other sees the new state. |
| Test file | tests/services/order-acceptance.service.test.ts |

Note (decision D-5, also in docs 4 and 5): stock is reserved at placement, so accept does not change stock. SRS FR-094 says stock is decremented on accept. This pack changes that wording. The SRS must be updated to match before build.

---

## F-21 cancelOrder

| Field | Detail |
|---|---|
| Signature | `cancelOrder(input: { orderId; actorId; actorRole: "customer" \| "admin" \| "system"; reason: CancelReason; note? }, deps, now): Promise<Order>` |
| Purpose | Cancel before or after acceptance by the right actor. |
| Use case | UC-06. FR-138, FR-139. SC-28. |
| Rules | Customer, status `placed` or `awaiting_payment`: allowed, no fee. Customer, status `accepted`: not allowed here; support handles it (409 `INVALID_STATE` with message "Contact support to cancel an accepted order"). Admin: from `placed`, `accepted`, `rider_assigned` with reason; fee rule from config (FR-139). System: timeouts and payment failure. |
| Steps | Transaction with `FOR UPDATE`. Update status `cancelled`, `cancelledAt`, `cancelReason`. `releaseStock`. If paid: create refund. If rider assigned: cancel delivery and notify Ops (FR-176). Status history. Notify buyer and merchant. |
| Throws | 403 `FORBIDDEN`; 409 `INVALID_STATE`, `CHANGED_BY_OTHER`. |
| Edge cases | Customer cancels while merchant accepts (SC-28): row lock; the first commit wins, the loser gets `INVALID_STATE` with the current status. |
| Test file | tests/services/order.service.test.ts |

---

## F-22 expireMerchantResponses

| Field | Detail |
|---|---|
| Signature | `expireMerchantResponses(deps, now): Promise<{ expiredCount: number }>` |
| Purpose | Auto-cancel orders the merchant did not answer in time (FR-150, SC-26). Runs as a job. |
| Steps | 1. Select orders where `status = 'placed'` and `responseDeadlineAt <= now`, limit 100, `FOR UPDATE SKIP LOCKED`. 2. For each: `cancelOrder` with actor `system`, reason `merchant_timeout`. 3. Count missed order for merchant (FR-150). 4. Refund if paid. |
| Side effects | Order cancel, stock release, refund, notifications, merchant counter. |
| Rules | Idempotent: rerunning does nothing for already cancelled orders. Survives restart because deadline is in the database (NFR-09). |
| Throws | Per-order errors are logged and the batch continues (NFR-10). |
| Test file | tests/services/order-timeout.service.test.ts |

---

## F-23 handleTelebirrCallback

| Field | Detail |
|---|---|
| Signature | `handleTelebirrCallback(rawBody: Buffer, headers: Record<string, string>, deps, now): Promise<{ status: "processed" \| "duplicate" \| "ignored" }>` |
| Purpose | Process a payment result from Telebirr safely (NFR-26, FR-135, SC-24, SC-25). |
| Steps | 1. `verifyRawSignature(rawBody, headers)` (F-45). Fail: 401 `INVALID_SIGNATURE`. No logging of body. 2. Parse JSON after verify. 3. Check `timestamp` within ±5 minutes of `now`. Else 401 `REPLAY_SUSPECTED`. 4. Insert `PaymentEvent(provider, providerEventId)` with `ON CONFLICT DO NOTHING`. If nothing inserted: return `duplicate`. 5. Load payment by `providerRef`. If none: record event as ignored, return `ignored`. 6. Transaction with `FOR UPDATE` on payment and order. 7. If result success and payment `pending`: set `paid`, `paidAt`. If order `awaiting_payment`: set `placed`, set `responseDeadlineAt`, enqueue merchant notification. 8. If result success and order already `cancelled` (late payment, SC-25): set payment `paid`, create automatic refund (F-37) with reason `late_payment`. 9. If result failed and payment pending: set `failed`. If order `awaiting_payment`: cancel order with `payment_failed`, release stock. 10. Mark `PaymentEvent.processedAt`. Commit. |
| Side effects | Payment, order, stock release, refund, notification jobs, event row. |
| Throws | 401 `INVALID_SIGNATURE`, `REPLAY_SUSPECTED`. Other errors return 500 to provider so it retries, but the event row is only marked processed inside the same transaction. |
| Edge cases | Same event delivered twice in parallel: unique insert, one wins. Event arrives before order row is committed: impossible because payment is created in the same transaction as the order, and the provider callback needs the provider reference, which is saved after the provider call. If the provider reference save fails after the provider call: the payment recheck job (F-22 family) finds it by our reference. |
| Test file | tests/webhooks/telebirr.webhook.test.ts |

---

## F-24 canTransition (state machines)

| Field | Detail |
|---|---|
| Signature | `canTransition<T extends string>(machine: StateMachine<T>, from: T, to: T, actor: ActorType): { ok: true } \| { ok: false; reason: string }` |
| Purpose | One place that decides every allowed status change (FR-155, FR-165, doc 4 4.4). |
| Rules | Table driven. Each machine lists allowed `(from, to, actorTypes)`. Anything not in the table is rejected. |
| Used by | Order, delivery, return, dispute, payment, shop, listing services. |
| Tests | Test every row in the table, plus every impossible pair for each machine (for example `delivered → picked_up` must fail). |
| Test file | tests/statemachines/*.test.ts |

---

## F-25 createDeliveryOffers and acceptDeliveryOffer

| Field | Detail |
|---|---|
| Signatures | `createDeliveryOffers(orderId, deps, now): Promise<{ offeredTo: string[] }>` · `acceptDeliveryOffer(offerId, riderId, deps, now): Promise<Delivery>` |
| Purpose | Offer a job to nearby online riders, and let one win (FR-162, FR-163, SC-29). |
| Use case | UC-08. |
| createDeliveryOffers steps | 1. Load order (status `accepted`) and pickup point. 2. Find online riders with no current job and status active, within the zone, nearest first. Limit 5 per round. 3. Create one `DeliveryOffer` per rider (`expiresAt = now + 2 min`). 4. Enqueue push per rider. 5. If no riders: schedule a retry after 60 s. After 5 min with no rider: escalate to Ops (FR-175). |
| acceptDeliveryOffer steps | 1. Transaction. 2. Lock offer, check `status = sent` and `expiresAt > now`. Else 410 `OFFER_EXPIRED`. 3. Lock rider row. Check rider active, online, `currentDeliveryId` null, cash under limit (F-29). 4. Create `Delivery` if none (unique on `orderId`), set `riderId`, `status = assigned`. 5. Set rider `currentDeliveryId` (unique, DB-01). 6. Mark this offer accepted. Mark other offers for this order `withdrawn` and push "already taken" to riders who tapped. 7. Set order status `rider_assigned`. 8. Commit. 9. Notify merchant and buyer. |
| Throws | 403 `CASH_LIMIT_REACHED`; 409 `ALREADY_TAKEN` (unique constraint or order not accepted); 410 `OFFER_EXPIRED`; 409 `INVALID_STATE`. |
| Edge cases | Two riders accept at the same second: DB-02 unique on order makes one win. Rider accepts an offer after it was withdrawn: `status = withdrawn` → 409 `ALREADY_TAKEN`. |
| Test file | tests/services/delivery.service.test.ts |

---

## F-26 advanceDeliveryStep

| Field | Detail |
|---|---|
| Signature | `advanceDeliveryStep(input: { deliveryId; riderId; to: "arrived_shop" \| "picked_up" \| "arrived_buyer"; clientEventId: string; clientOccurredAt: Date }, deps, now): Promise<Delivery>` |
| Purpose | Move the rider through steps in order (FR-165, FR-166, FR-182). |
| Steps | 1. Idempotency: if `DeliveryEvent` with `clientEventId` exists: return current delivery. 2. Transaction, lock delivery. 3. Check `riderId` owns delivery. Else 404 `NOT_FOUND`. 4. `canTransition(delivery, current, to, "rider")`. Else 409 `INVALID_STEP`. 5. If `to = picked_up`: order must have hand-over confirmed (`handedOverAt` set by merchant or rider code). Else 409 `HANDOVER_NOT_CONFIRMED`. 6. Update delivery status, set `pickedUpAt` if applicable. Insert `DeliveryEvent` with `clientOccurredAt` and `queuedOffline`. 7. Update order status to `picked_up` when `to = picked_up`. 8. Commit. 9. Notify buyer on `picked_up` and `arrived_buyer` (FR-200). |
| Edge cases | Offline events arriving out of order: `processOfflineQueue` (F-30) sends them in order. If an event is for a step already passed: treat as duplicate, return current state. Step skipped: rejected with the expected step name. |
| Test file | tests/services/delivery.service.test.ts |

---

## F-27 confirmDeliveryCode

| Field | Detail |
|---|---|
| Signature | `confirmDeliveryCode(input: { deliveryId; riderId; code: string; clientEventId }, deps, now): Promise<Delivery>` |
| Purpose | Mark delivered only if the buyer's 4-digit code is right (FR-167, SC-31). |
| Steps | 1. Transaction with lock on `DeliveryCode` and `Delivery`. 2. If `lockedAt` set: 423 `DELIVERY_CODE_LOCKED`. 3. If delivery not `arrived_buyer`: 409 `INVALID_STEP`. 4. Compare: `timingSafeEqual(hash(code), codeHash)`. 5. Wrong: `attempts + 1`. If 5: `lockedAt = now`, alert Ops, notify rider "Call operations". Commit. Throw 401 `INVALID_CODE` with attempts left in `details`. 6. Right: `attempts = 0`. Delivery `delivered`, `deliveredAt = now`. Order `delivered`. Insert `DeliveryEvent`. If COD: rider must now submit cash (F-28). Commit. 7. Notify buyer and merchant. Enqueue completion job after return window. |
| Security | The code is never returned in any response, never logged, never sent to merchant or rider (FR-167, FR-204). Code is generated when the rider is assigned, hashed, and shown only in the buyer's order screen. |
| Throws | 401 `INVALID_CODE`; 409 `INVALID_STEP`; 423 `DELIVERY_CODE_LOCKED`. |
| Edge cases | Buyer changed phone? Code is per delivery, not per phone. Two attempts at the same time: lock makes them run one after the other. Ops unlock: `unlock-code` resets `attempts` and `lockedAt` and writes AuditLog. |
| Test file | tests/services/delivery-code.service.test.ts |

---

## F-28 recordCashCollected

| Field | Detail |
|---|---|
| Signature | `recordCashCollected(input: { deliveryId; riderId; collectedSantim: number; reason?: string }, deps, now): Promise<CashEntry>` |
| Purpose | Record COD money from the buyer (FR-169, FR-170). |
| Steps | 1. Transaction. Load delivery, must be `delivered` and owned by rider. 2. Load order total (`grandTotalSantim`). 3. If `collectedSantim !== grandTotalSantim` and `reason` empty: 422 `REASON_REQUIRED`. 4. Insert `CashEntry` with expected and collected, `discrepancyReason`. 5. Ledger: debit `rider_cash_held`, credit `customer_receivable` for collected amount; if discrepancy, debit or credit `correction` line with reason. Must balance (DB-12). 6. Mark payment `paid` (COD). 7. Update rider cash held total. 8. If mismatch: alert Finance. 9. Commit. |
| Throws | 403 `FORBIDDEN`; 409 `INVALID_STATE` (not delivered); 422 `REASON_REQUIRED`, `VALIDATION_FAILED` (negative amount). |
| Edge cases | Rider submits twice: second call returns 409 `INVALID_STATE` because `CashEntry` exists (unique per order). |
| Test file | tests/services/cash.service.test.ts |

---

## F-29 enforceRiderCashLimit

| Field | Detail |
|---|---|
| Signature | `enforceRiderCashLimit(riderId: string, deps): Promise<{ heldSantim: number; limitSantim: number; allowed: boolean }>` |
| Purpose | Stop a rider from taking new COD jobs when cash held is over the limit (FR-171, SC-34). |
| Rule | `heldSantim = sum(CashEntry.collectedSantim for rider where not deposited) − sum(CashDeposit.amountSantim)`. `allowed = heldSantim + nextOrderCodAmount <= limit` for COD orders. Non-COD orders: always allowed. |
| Used by | acceptDeliveryOffer (F-25). |
| Test file | tests/services/cash.service.test.ts |

---

## F-30 processOfflineQueue

| Field | Detail |
|---|---|
| Signature | `processOfflineQueue(events: QueuedRiderEvent[], riderId, deps, now): Promise<{ results: { clientEventId, status: "applied" \| "duplicate" \| "rejected", error? }[] }>` |
| Purpose | Apply the rider's queued actions in the order they happened (FR-182, SC-30). |
| Steps | 1. Sort by `clientOccurredAt` ascending, then by `clientEventId`. 2. For each event: call the matching function (F-26, F-27, F-28, unreachable). 3. Each event runs in its own transaction. 4. A rejected event does not stop later events for other deliveries. For the same delivery, later events are rejected too, with `INVALID_STEP`. 5. Return per-event result so the app can clear the queue. |
| Limits | Max 200 events per call. Max payload 64 KB. |
| Test file | tests/services/delivery-sync.service.test.ts |

---

## F-31 createReturn

| Field | Detail |
|---|---|
| Signature | `createReturn(input: { orderId; customerId; reason: ReturnReason; photoUploadIds: string[]; idempotencyKey }, deps, now): Promise<Return>` |
| Purpose | Start a return inside the window (FR-183, FR-184). |
| Rules | Order status `delivered` or `completed`. `now <= deliveredAt + returnWindow` (from ConfigVersion, default 24 h). Category `isReturnable = true` for all items (FR-184). Photos 1 to 5, owned by customer, `ready`. No existing return for the order (DB unique). |
| Steps | Transaction. Insert `Return` with `windowEndsAt`. Link photos (`referencedCount + 1`). Status history. Notify merchant (12 h response clock starts). Order status `return_requested`. |
| Throws | 422 `RETURN_WINDOW_CLOSED`; 422 `NOT_RETURNABLE`; 409 `CONFLICT` (already has return). |
| Edge cases | Return opened on the last second of the window: allowed. Photos uploaded but not ready: 422 `UPLOAD_NOT_READY`. |
| Test file | tests/services/return.service.test.ts |

---

## F-32 decideReturn

| Field | Detail |
|---|---|
| Signature | `decideReturn(input: { returnId; adminId; decision: "refund" \| "exchange" \| "reject"; reason: string; amountSantim?: number }, deps, now): Promise<ReturnDecision>` |
| Purpose | Admin decides a return (FR-186, FR-188, FR-189). |
| Rules | `reason` required, ≥ 10 characters. Status must be `admin_review`. `refund` amount computed by F-33 unless admin override with reason and four-eyes above limit. |
| Steps | Transaction. Insert `ReturnDecision`. Refund: create refund (F-37) for computed amount to original payment method (COD: to Telebirr number from customer, FR-189). Exchange: create a new order flow (out of P1 scope, mark as manual). Reject: close return. Adjust merchant ledger (`return_adjustment`) and payout draft. Status history. Notify both sides with reason (FR-186). Audit log. |
| Throws | 403 `FORBIDDEN` (not admin); 409 `INVALID_STATE`; 422 `REASON_REQUIRED`; 403 `FOUR_EYES_REQUIRED`. |
| Edge cases | Decision after 2 disputes: blocked; a dispute has one second decision that is final (FR-190). |
| Test file | tests/services/return-decision.service.test.ts |

---

## F-33 computeRefundAmount

| Field | Detail |
|---|---|
| Signature | `computeRefundAmount(input: { returnedItems: { lineTotalSantim: number }[]; deliveryFeeSantim: number; reason: ReturnReason; faultOf: "merchant" \| "customer" \| "delivery" \| "unknown" }): number` |
| Purpose | Refund per policy (FR-188). |
| Rules | Default: refund items total. Delivery fee refunded only if fault is merchant or delivery (decision D-25, pending legal and product). Customer-fault returns: items total minus restocking fee from config (default 0, decision pending). Never refund more than paid (DB-13). |
| Throws | `RangeError` for negatives. |
| Test file | packages/money/tests/refund.test.ts |

---

## F-34 submitReview

| Field | Detail |
|---|---|
| Signature | `submitReview(input: { orderId; authorId; direction: "customer_to_shop" \| "customer_to_rider" \| "shop_to_customer"; rating: number; comment?: string }, deps, now): Promise<Review>` |
| Purpose | Rate after a completed order (FR-192, FR-193, FR-196). |
| Rules | Order status `completed`. Author is the buyer or merchant owner or staff for that direction. Rating integer 1 to 5. Comment ≤ 500 characters, trimmed. One per direction (DB unique). Editable within 24 h (`editableUntil`). If comment has a phone number, link or listed bad word: `status = held`, not public. |
| Throws | 403 `NOT_OWNER`; 409 `INVALID_STATE` (not completed); 409 `CONFLICT` (already reviewed); 400 `VALIDATION_FAILED`. |
| Side effects | Updates shop or rider `ratingAvg`, `ratingCount` (only published reviews count). |
| Test file | tests/services/review.service.test.ts |

---

## F-35 buildPayoutBatch

| Field | Detail |
|---|---|
| Signature | `buildPayoutBatch(input: { periodFrom: Date; periodTo: Date; createdById: string }, deps, now): Promise<PayoutBatch>` |
| Purpose | Weekly list of what each merchant is owed (FR-143, FR-226). |
| Steps | 1. Find completed orders with `completedAt` in period and not already in a batch. 2. Per shop: gross = sum of order items totals (after discount). Commission = computeCommission(gross, shop.commissionBps). Returns adjustment = sum of `return_adjustment` ledger lines in period (negative). Net = gross − commission + adjustment. 3. Net below minimum payout (config): carry to next batch (min amount decision D-26). 4. Net negative: create receivable (no payout). 5. Insert `PayoutBatch` (`pending_approval` if total above four-eyes limit, else `approved` after review). 6. Insert `Payout` per shop. Ledger lines for commission and payout (balanced). 7. Commit. |
| Throws | No error. An empty batch is returned when nothing is due. 409 `PERIOD_ALREADY_BATCHED`. |
| Edge cases | Order completed after batch built: next batch. Shop suspended: payout held (SC-43). Payout account in hold (FR-080): status `hold`, batch includes but export skips. |
| Test file | tests/services/payout.service.test.ts |

---

## F-36 approvePayoutBatch

| Field | Detail |
|---|---|
| Signature | `approvePayoutBatch(batchId: string, approverId: string, deps, now): Promise<PayoutBatch>` |
| Purpose | Second approval above the limit (FR-228, four-eyes). |
| Rules | Batch status `pending_approval`. `approverId !== createdById` if `totalNetSantim > fourEyesLimit`. Approver must have Finance role and MFA session. |
| Throws | 403 `FOUR_EYES_REQUIRED` (same person); 403 `FORBIDDEN`; 409 `INVALID_STATE`. |
| Test file | tests/services/payout.service.test.ts |

---

## F-37 retryRefund

| Field | Detail |
|---|---|
| Signature | `retryRefund(refundId: string, deps, now): Promise<Refund>` (also called by the job) |
| Purpose | Send money back to the customer, with retries (FR-144, SC-39). |
| Steps | 1. Load refund. If `succeeded` or `exception`: return. 2. If `nextAttemptAt > now`: return (not due). 3. Call provider refund with idempotency key = refundId (so retries never double refund). 4. Success: `succeeded`, ledger lines (`refund`), payment `refunded` or `partially_refunded`. 5. Failure: `attemptCount + 1`. If < 3: `nextAttemptAt = now + backoff(attempt)`. If = 3: `exception`, alert Finance. 6. Timeout: treat as failure, but check status with provider first to avoid double refund. |
| Rules | Refund amount ≤ payment amount (DB-13). Four-eyes needed above limit before it runs (FR-228). |
| Throws | Provider errors are caught and stored in `providerStatusRaw` (sanitised). |
| Test file | tests/services/refund.service.test.ts |

---

## F-38 requestDataExport

| Field | Detail |
|---|---|
| Signature | `requestDataExport(userId: string, deps, now): Promise<DataRequest>` |
| Purpose | Create a zip of the user's data (FR-048, FR-262). |
| Rules | One open export at a time. `dueAt = now + 7 days`. Job builds JSON and CSV for: profile, addresses, vehicles, orders, reviews, consents, sessions list (no tokens). Never includes other users' data, staff notes, audit data about the user. Zip stored as private Upload with `expiresAt = ready + 48 h`. Link is signed and only the owner can use it. |
| Throws | 409 `CONFLICT` if export already in progress. |
| Test file | tests/services/data-request.service.test.ts |

---

## F-39 requestAccountDeletion and runDeletionJob

| Field | Detail |
|---|---|
| Signatures | `requestAccountDeletion(userId, deps, now): Promise<DataRequest>` · `runDeletionJob(requestId, deps, now): Promise<DataRequest>` |
| Purpose | 14-day grace, then erase or anonymise within 30 days (FR-045 to FR-047, NFR-38). |
| requestAccountDeletion | Check blockers first (`DataRequest.blockers`): unpaid payouts, cash owed, open disputes, active deliveries. If any: status `blocked`, return list. Else set `deletionRequestedAt = now`, `deletionDueAt = now + 14 days`, status `pending_deletion`, revoke all sessions except current. |
| Sign-in during grace | Cancels request: status `cancelled`, user `active`. Done in F-07 when user is `pending_deletion`. |
| runDeletionJob | After grace: re-check blockers. If blocked: stay blocked, notify user. If `legalHold`: stop. Else transaction: anonymise `User` (name to "Deleted user", phone and email to tombstone values, `status = deleted`), delete avatar and addresses and vehicles, keep orders and payments with de-identified snapshots, revoke sessions, write AuditLog. Keep the user id. |
| Throws | 409 `CONFLICT` if already deleted. |
| Edge cases | Phone number reused by another person after purge: allowed only after tombstone. Order snapshots keep the buyer first name only if the law allows (confirm, SRS open question 11). |
| Test file | tests/services/data-request.service.test.ts |

---

## F-40 bulkImportListings

| Field | Detail |
|---|---|
| Signature | `bulkImportListings(input: { shopId; actorId; file: UploadRef }, deps, now): Promise<ImportJob>` (runs as a job) |
| Purpose | Import up to 2,000 rows safely and idempotently (FR-088, FR-089, NFR-05, SC-12, SC-13). |
| Steps | 1. Check file type by magic bytes and size (≤ 10 MB). 2. Parse CSV or XLSX streaming. 3. Max 2,000 data rows. More: reject with 422 `IMPORT_TOO_LARGE`. 4. Validate each row: required columns, price (> 0, ≤ 9,999,999 ETB), quantity (≥ 0), condition enum, discount 0 to 90, vehicle fitment format. Collect errors with row numbers. 5. Valid rows in batches of 100 in transactions. Upsert by (shopId, partNumber or name+brand, condition): existing → update price, quantity, discount (version + 1, history row). New → create listing as `draft` (or `live` per shop setting). 6. Build error report CSV: original columns + `error` column. Store as Upload. 7. Job status `succeeded` with counts: created, updated, failed. Partial success is normal. |
| Rules | Re-upload same file: same result, no duplicates (idempotent). Each row independent. A bad row never blocks good rows. Progress updated every 100 rows (NFR-05). |
| Throws | 422 `INVALID_FILE_TYPE`, `IMPORT_TOO_LARGE`, `EMPTY_FILE`; 400 `MISSING_COLUMNS`. |
| Test file | tests/services/import.service.test.ts |

---

## F-41 runStaleStockJob

| Field | Detail |
|---|---|
| Signature | `runStaleStockJob(deps, now): Promise<{ promptedCount: number; hiddenCount: number }>` |
| Purpose | Ask merchants to confirm stock after 14 days; hide after 21 days (FR-095, SC-14). |
| Steps | 1. Listings `live` with `lastConfirmedAt <= now − 14 d`: create prompt notification (once per 14 days, dedupe). 2. Listings `live` with `lastConfirmedAt <= now − 21 d`: status `auto_hidden`, history row. 3. Do not touch listings with orders in progress (they stay until order completes). |
| Test file | tests/jobs/handlers/stale-stock.job.test.ts |

Note: the 14 and 21 day values come from config (FR-095 says configurable).

---

## F-42 applyAdminUserAction

| Field | Detail |
|---|---|
| Signature | `applyAdminUserAction(input: { adminId; targetUserId; action: "suspend" \| "ban" \| "unlock" \| "reactivate" \| "reset_sessions"; reason: string }, deps, now): Promise<User>` |
| Purpose | Staff action on a user with a reason (FR-026, FR-036, FR-199, FR-210). |
| Rules | `reason` ≥ 10 characters. Admin cannot act on Super admin. Admin cannot act on self. Target `legalHold` does not block suspend, only deletion. |
| Steps | Transaction. Apply. For suspend or ban: revoke all sessions (reason `suspended`), set `suspendedReason`. Open orders for the user: move to Ops queue. AuditLog with before and after. Notify user (security category). |
| Throws | 403 `FORBIDDEN`; 422 `REASON_REQUIRED`; 409 `INVALID_STATE` (for example reactivate a banned user). |
| Test file | tests/services/admin.service.test.ts |

---

## F-43 publishConfigVersion

| Field | Detail |
|---|---|
| Signature | `publishConfigVersion(input: { key: string; value: Json; effectiveAt: Date; reason: string; actorId; actorRole }, deps, now): Promise<ConfigVersion>` |
| Purpose | Change settings without changing old orders (FR-214, FR-215). |
| Rules | `effectiveAt > now`. Key in allow-list. Commission and fee keys: Super admin only (FR-214). Value validated by key schema (for example `commission.default` integer 0 to 3000 bps). Previous version gets `supersededAt = effectiveAt`. |
| Orders | Orders store the version id at placement for commission, fee and timeouts (doc 4). |
| Throws | 403 `FORBIDDEN`; 422 `VALIDATION_FAILED`; 409 `CONFLICT` (same key and effectiveAt). |
| Test file | tests/services/config.service.test.ts |

---

## F-44 enqueueNotification and sendCriticalNotification

| Field | Detail |
|---|---|
| Signatures | `enqueueNotification(input: { userId; category; title; body; deepLink; dedupeKey }, deps, now): Promise<Notification \| null>` · `sendCriticalNotification(input same, deps, now): Promise<void>` |
| Purpose | Create the in-app item and deliver push, then SMS if not seen in 60 s (FR-200, FR-203, FR-204). |
| Rules | Dedupe: if `dedupeKey` exists for user: return null. Category check: user preference (FR-055). Security and critical order categories cannot be turned off. Language: user's preferred language. Delivery code never in body (FR-204, enforced by a test that scans templates). Quiet hours skip non-critical only (FR-205). |
| sendCriticalNotification | Creates item, sends push, schedules a check job at +60 s. The check job sends SMS if push not delivered or opened (FR-203). |
| Throws | Never throws to the caller for provider errors. Logs and retries via job (NFR-10). |
| Test file | tests/services/notification.service.test.ts |

---

## F-45 verifyRawSignature

| Field | Detail |
|---|---|
| Signature | `verifyRawSignature(rawBody: Buffer, headers: Record<string, string>, secret: string): boolean` |
| Purpose | Verify provider signature over exact bytes (NFR-26). |
| Rules | Use HMAC-SHA256 over `rawBody` (exact bytes). Compare with `timingSafeEqual`. Signature header name and format: confirm with the Telebirr integration spec before coding (open item D-27). Missing header, wrong length or non-hex: false, never throws. The route must use a raw body parser; the JSON parser is never run first on this route. |
| Test file | tests/integrations/telebirr/telebirr.signature.test.ts |

---

## F-46 redact

| Field | Detail |
|---|---|
| Signature | `redact(value: unknown): unknown` |
| Purpose | Remove secrets from logs and error details (checklist section 6, NFR-30). |
| Rules | Recursively replace values for keys: `password`, `passwordHash`, `token`, `accessToken`, `refreshToken`, `code`, `otp`, `codeHash`, `tokenHash`, `authorization`, `cookie`, `secret`, `apiKey`, `pepper`, `totpSecret`, `recoveryCode`. Phones: keep last 3 digits only. Emails: keep first char and domain. Strings matching known secret patterns: replace. |
| Used by | Logger, error middleware, provider error mapper. |
| Test file | tests/utils/redact.test.ts |

---

## 8.2 Checklist check (production documentation checklist 2026)

- [ ] Every high-scrutiny function has signature, purpose, inputs, outputs, throws, side effects, edge cases and test file (checklist 5.2).
- [ ] Permission checks and ownership checks are in the function, not only in middleware (checklist 2.2, NFR-21).
- [ ] Duplicate and concurrent actions are covered by a rule (checklist 3.7, 5.5).
- [ ] External failure behaviour is written for each call (checklist 2.4).
- [ ] Money formulas have worked examples (NFR-13).
- [ ] Secrets never logged; `redact` is used by the logger (NFR-30).
- [ ] Audit writes are listed where required (checklist 1.5, FR-217).

---

## 8.3 Open items found while writing this doc

| # | Item | Why it matters |
|---|---|---|
| D-5 | SRS FR-094 says stock is decremented on accept. Docs 4, 5 and 8 reserve stock at placement and consume it on completion. | Decided in this pack. SRS FR-094 must be updated before build. |
| D-23 | Account lock after 5 wrong passwords (FR-024) can be used to lock a real customer's account. Should OTP sign-in still work during a lock? | Denial-of-service risk. Proposed: yes, OTP path has its own limits. |
| D-24 | Commission base: items total after discount, or including delivery fee? | Changes payouts. Finance to confirm. |
| D-25 | Who pays for delivery when a return is caused by the merchant or the delivery? | Affects refund rules (F-33). Legal and product. |
| D-26 | Minimum payout amount and carry-over rule. | F-35. Not in SRS. |
| D-27 | Telebirr signature header and algorithm. | F-45. Must come from the provider's spec. |
| D-28 | Distance for delivery fee: straight-line or road route. | F-14, SRS open question 3. |
| D-29 | Exchange returns: manual in P1? | F-32. Proposed: manual, not automated. |
| D-30 | Restocking fee for customer-fault returns. | F-33. Default 0. |

---

## 8.4 Phase 2 functions (not built in P1)

Specified now so the P2 build starts from the same rules. Do not implement in P1.

| # | Function | File | Rule | SRS | Test file |
|---|---|---|---|---|---|
| F-P2-01 | reserveBookingSlot | src/services/booking-slot.service.ts | Conditional insert on (providerId, startsAt) for active bookings. A second request gets 409 `SLOT_TAKEN`. Capacity (`capacityPerDay`) and working hours are checked in the same transaction. | FR-268 | tests/services/booking-slot.service.test.ts |
| F-P2-02 | createBooking | src/services/booking.service.ts | Creates `pending` booking with `responseDeadlineAt = now + provider window`. Slot held. Idempotency key required, same as F-18. | FR-266, FR-267 | tests/services/booking.service.test.ts |
| F-P2-03 | acceptBooking, rejectBooking | src/services/booking.service.ts | Same pattern as F-20. Reject releases the slot. Timeout releases the slot and counts a missed booking. | FR-267 | tests/services/booking.service.test.ts |
| F-P2-04 | holdEscrow | src/services/escrow.service.ts | Called after payment succeeds for orders with escrow. Partner call is a job. Amount held equals grand total. No release until partner confirms hold. | FR-271 | tests/services/escrow.service.test.ts |
| F-P2-05 | releaseEscrow | src/services/escrow.service.ts | Release on buyer confirmation, or auto-release after the configured period, unless a dispute hold exists. Ledger entry written. | FR-271 | tests/services/escrow.service.test.ts |
| F-P2-06 | openWarrantyClaim | src/services/warranty-claim.service.ts | Only inside the warranty period for that part. Needs evidence uploads (ready status). Exclusions from WarrantyTerm are shown before the claim. | FR-272 | tests/services/warranty-claim.service.test.ts |
| F-P2-07 | addInstallerFee | src/services/quote.service.ts | Adds `installerFeeSantim` to the quote. Included in `computeGrandTotal` as a fourth input. F-16 gets a P2 version with a fourth argument, default 0 in P1. | FR-274, FR-128 | tests/services/quote.service.test.ts |

Note: F-16 in P1 takes three inputs. The P2 change adds the installer fee as a fourth input with default 0, so P1 callers do not change.
