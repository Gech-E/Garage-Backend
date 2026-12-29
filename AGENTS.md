# AGENTS.md

Rules for any AI tool that works in this repository: Claude, Cursor, Copilot, Codex, Gemini or
anything else. Humans follow them too.

Read this file before you change anything. It is short on purpose. The details live in
[`docs/`](docs/README.md), and this file tells you where.

---

## 1. What this repository is

The **backend API** for Meda Garage, a spare-parts marketplace in Ethiopia. Backend only (D-40).
The web dashboards and mobile apps live in other repositories and talk to this API only over HTTP
(doc 5, `openapi/openapi.yaml`).

| Part       | Choice                                                                      |
| ---------- | --------------------------------------------------------------------------- |
| Runtime    | Node.js **22** LTS (`.nvmrc`)                                               |
| Server     | **Express 5** (not 4)                                                       |
| Language   | TypeScript 6, strict, **ESM** (`"type": "module"`, `nodenext`)              |
| Database   | PostgreSQL 16 on **Supabase** (D-7), through **Prisma 7.10** + `pg` adapter |
| Validation | **Zod 4**                                                                   |
| Tests      | Vitest 5 + Supertest                                                        |
| Logs       | Pino (structured, redacted)                                                 |

### Where the truth lives

1. **`docs/`**: the product and technical spec. Read them in the order in `docs/README.md`.
2. **This file**: how to work in the repo.
3. **The code**: what exists today.

If the code and the docs disagree, **do not pick one quietly**. Either fix the code to match the
docs, or change the docs in the same PR (and every other doc it affects). If you cannot tell
which one is right, stop and ask.

---

## 2. Commands

```bash
nvm use                    # Node 22
npm install                # also generates the Prisma client and turns on Git hooks
cp .env.example .env       # then set JWT_ACCESS_SECRET (32+ characters)
docker compose up -d       # local Postgres on 127.0.0.1:5433
npm run prisma:migrate     # apply migrations to your local database
npm run dev                # start the API in watch mode
```

| Before you hand back work, run | What it does                                |
| ------------------------------ | ------------------------------------------- |
| `npm run check`                | lint + format check + typecheck + all tests |
| `npm run build`                | compile to `dist/`                          |

Other scripts: `npm test`, `npm run test:watch`, `npm run test:coverage`, `npm run lint:fix`,
`npm run format`, `npm run prisma:generate`, `npm run prisma:validate`.

---

## 3. Scope rules (read before touching anything)

- **One task per change.** Unrelated work goes in a separate commit and PR. Auth work and a
  logging tweak are two PRs.
- **Stay inside what you were asked to do.** Do not refactor, rename or "clean up" neighbouring
  code. If you see something wrong, **say so** in your answer. Do not fix it silently in the same
  diff.
- **Do not invent scope.** If doc 4 does not define a field, table or state, do not make one up.
  Ask.
- **Do not change a decision.** Decisions have `D-##` numbers (full list: doc 10, section 10.9).
  All are decided except **D-26** (minimum payout amount) and **D-27** (Telebirr signature
  details). Do not resolve those two yourself.
- **Phase 2 is off limits.** Files and features marked P2 (doc 7, section 7.10) are not built in P1.
- **Build in order.** Doc 7, section 7.7 lists the creation order. A file may only depend on files
  that already exist.
- **No new dependency** (npm package, external service, Docker image) without asking first.

---

## 4. Before you write code

1. Find the requirement IDs for the task: `FR-###`, `UC-##`, `F-##` (doc 8), `T-…` (doc 9).
2. Read those sections. Doc 5 for the endpoint, doc 4 for the tables, doc 8 for the function
   rules, doc 9 for the test cases.
3. Check that every file you will create is listed in **doc 7**. If not, add it to doc 7 in the
   same PR.
4. **Write the test first** (doc 9 rule). Use the test IDs from doc 9 in the test names.

---

## 5. Architecture and layer rules

```text
routes/         wiring only: middlewares + controller. No logic.
controllers/    read the request, call a service, shape the response
services/       business rules
repos/          Prisma queries. ONLY for money, stock and orders (D-20)
schemas/        Zod request and response schemas (source of openapi/openapi.yaml)
serializers/    DB row -> public API shape (no hidden fields leak)
money/          pure santim math: no DB, no HTTP, no clock
statemachines/  pure state transitions: no I/O
integrations/   one folder per provider (Telebirr, SMS, push, storage, maps)
webhooks/       raw body + signature check, then call a service
jobs/           DB-backed queue handlers
security/       hashing, tokens, OTP, encryption
middlewares/    auth, role, csrf, validate, rate limit, request id, errors
utils/          stateless helpers (api-error, response, logger, auth-cookies)
```

| Layer                | May call                                                  | Must not                                        |
| -------------------- | --------------------------------------------------------- | ----------------------------------------------- |
| routes               | middlewares, controllers                                  | contain logic, call services or Prisma          |
| controllers          | services, serializers                                     | call Prisma, read `process.env`, call providers |
| services             | repos, integrations, statemachines, money, security, jobs | read `req`, set cookies, send responses         |
| repos                | Prisma                                                    | contain business rules                          |
| integrations         | HTTP clients, provider SDKs                               | log secrets or full payloads                    |
| webhooks             | services, only after the signature check                  | trust the body before the signature check       |
| money, statemachines | nothing (pure)                                            | do I/O or read the time                         |

**Repo layer (D-20):** `repos/` is only for money, stock and order paths. Other services call
Prisma directly. Never mix both patterns in one module.

If a change does not fit this shape, say so. Do not force it in somewhere.

---

## 6. Things that will break if you do not know them

- **Express 5: `req.query` is read-only.** Assigning to it throws. Validated query values are in
  `req.validatedQuery` (see `src/middlewares/validate.middleware.ts`). Never write `req.query = …`.
- **Express 5 catches errors from `async` handlers.** Do not add an `asyncHandler` wrapper or a
  `try/catch` that only calls `next(err)`.
- **ESM imports need `.js`.** Write `import x from './foo.js'` even though the file is `foo.ts`.
  Use `import type` for types only (lint enforces it).
- **Prisma 7 with the new generator.** The client is generated into `src/generated/prisma` (not in
  Git, never edit it). Use the shared client from `src/config/db.ts`. Import Prisma types from
  `src/generated/prisma/client.js`, **not** from `@prisma/client`. After a schema change, run
  `npm run prisma:generate`.
- **The Prisma CLI, `@prisma/client` and `@prisma/adapter-pg` must be the same version.** Update
  them together. Do not move to Prisma 8 or TypeScript 7 until the team decides.
- **Supabase pooler.** The app uses the pooled `DATABASE_URL` (transaction mode). No session
  features: no session advisory locks, no `LISTEN/NOTIFY`, no `SET` (only `SET LOCAL` inside a
  transaction). Migrations use the direct connection (`DIRECT_URL`). Doc 4, section 4.0.1.
- **Do not use Supabase as a backend.** No Supabase Auth, no Data API (PostgREST), no GraphQL, no
  Realtime, no Supabase client SDK for app data. This API is the only way into the data.
- **Env vars only through `src/config/env.ts`.** Never read `process.env` anywhere else. A new
  variable goes into the Zod schema, `.env.example` (fake value) and doc 7, section 7.6.
- **No `console.*`.** Use the Pino logger (`req.log` inside a request, `logger` outside).
- **Zod 4 API.** Use `z.uuid()`, `z.url()`, `z.email()`, `z.prettifyError()`. The old
  `z.string().uuid()` style and `error.flatten()` are deprecated.
- **Time comes from a clock.** Functions get `now: Date` (from `utils/clock` once it exists). Do not
  call `new Date()` or `Date.now()` inside business logic. Tests use fake time.

---

## 7. API rules (doc 5, section 5.1)

- Base path `/api/v1`. `/health`, `/ready` and `/version` are at the root.
- Success: `{ statusCode, success: true, message, data }` (`SuccessResponse` in `src/utils/response.ts`).
- Error: `{ statusCode, success: false, message, errorCode, details, requestId }`.
  Throw `new ApiError(status, errorCode, message, details?)` from `src/utils/api-error.ts`.
  The error middleware builds the response.
- `errorCode` must come from doc 5, section 5.5. Add it to `ERROR_CODE` in `src/constants/index.ts`.
  Do not invent new codes. If one is missing, add it to doc 5 in the same PR.
- `details` items are objects (`{ field?, rule?, itemId?, message }`), never plain strings.
- Never return stack traces, SQL, provider errors, secrets or full phone numbers.
- Validate every input with `validate({ body, params, query })` and a schema in `src/schemas/`.
- IDs are UUIDs. Times are ISO 8601 UTC. Pagination is cursor based (opaque base64, max 50).
- **Money is an integer in santim** (field names end in `Santim`). Never use floats for money.
  `BigInt` only in the ledger. Totals are always recomputed on the server, never taken from the client.
- An API change updates the Zod schema, `openapi/openapi.yaml` and doc 5 **in the same PR**.

---

## 8. Auth and security (doc 5, section 5.1.1)

**Two auth paths, both on purpose (D-1).** Do not remove either one.

| Client         | Access token                    | Refresh token                                        |
| -------------- | ------------------------------- | ---------------------------------------------------- |
| Web dashboards | `access_token` httpOnly cookie  | `refresh_token` httpOnly cookie, path `/api/v1/auth` |
| Mobile apps    | `Authorization: Bearer <token>` | body of `POST /auth/refresh`                         |

(This is different from the WorkSim repo, which allowed cookies only.)

- Cookies are set and cleared **only** with `src/utils/auth-cookies.ts`, and **only in
  controllers**. They are `httpOnly`, `SameSite=Strict`, and `Secure` in production.
- **CSRF:** a cookie-authenticated `POST/PUT/PATCH/DELETE` must send `X-CSRF-Token` that
  matches the readable `csrf` cookie (`src/middlewares/csrf.middleware.ts`). Do not skip it for
  any route.
- Tokens: `src/security/tokens.ts`. Access JWT is 15 minutes, HS256 pinned, issuer, audience and
  `kid` checked. The refresh token is opaque and random, and **only its hash is stored**.
- **Refresh tokens rotate on every use.** Reuse of an old token revokes the whole family
  (`SESSION_REUSED`), with a 30-second grace window, used once (D-46). Never make refresh tokens
  reusable.
- Passwords use **Argon2id** (D-2), not bcrypt. OTP hashes use `OTP_PEPPER`. Refresh token
  hashes must use `REFRESH_TOKEN_PEPPER` (doc 7, 7.6). It is not in `tokens.ts` yet: add it with
  the `/auth` routes.
- Every protected route checks, **on the server, every time**: (1) valid token, (2) account
  active, (3) role (`requireRole(...)`), (4) the caller owns the resource. Staff roles need MFA.
- CORS takes exact origins from `CORS_ORIGINS`. Never `*`.
- Do not weaken helmet, CORS, rate limits, body limits, cookie flags or log redaction. Do not do it
  to make a test pass either.
- Webhooks use the raw body and check the signature before parsing. Duplicates are de-duplicated
  by event id.

---

## 9. Database rules (doc 4)

- Write the schema from doc 4. **Every schema change has a migration in the same PR.** CI fails
  if one is missing.
- Constraints Prisma cannot express (partial unique indexes, CHECKs, grants, RLS, `postgis`,
  `pg_trgm`) go in **hand-written SQL migrations**.
- App tables live in a schema the Supabase Data API does not expose. RLS is on, with no policies.
  The app never connects as `postgres`.
- **Never run migrations or destructive SQL against a shared, staging or production database.**
  Only your local or test database. Tell a human when a migration needs to be applied.
- Any change to two or more rows uses **one transaction**.
- Rows that users edit use `version` checks. Stock uses conditional updates
  (`… WHERE quantity - reservedQuantity >= qty`).
- **Stock (D-37):** reserve when the order is placed; it leaves `quantity` when the payment is
  confirmed (Telebirr paid, or COD cash recorded). Every stock change writes a `StockMovement` row
  and is idempotent.
- **Ledger:** `entryGroupId` comes from the business event (for example `payment_paid:<id>`),
  never random. Never update or delete ledger or audit rows.
- Jobs use the DB-backed queue (`FOR UPDATE SKIP LOCKED`). No in-memory timers for business rules.

---

## 10. High-risk code: extra care

Money, stock, payments, refunds, payouts, auth, sessions, webhooks and jobs.

- Follow the matching **doc 8 function** (`F-##`) exactly: inputs, rules, errors, idempotency,
  edge cases. Do not "simplify" a rule.
- **Every function that changes money, stock or state must be safe to run twice.** It uses an
  `Idempotency-Key`, a natural unique key, or a conditional update on the current status. Map:
  doc 5, section 5.1.3.
- External calls: 10 s timeout, retry only on network errors or 5xx, at most 2 retries. Never
  retry a payment create without idempotency.
- Write the doc 9 tests for concurrency and double-submit, not just the happy path.
- In your answer, say clearly that the change touches a high-risk area.

---

## 11. Tests (doc 9)

- Vitest + Supertest. Test files mirror `src/` exactly: `src/a/b.ts` → `tests/a/b.test.ts`.
- Tests that need a real Postgres go in `tests/integration/`. CI runs them against Postgres 16.
- **Every new file or function gets tests in the same change**, not in a follow-up.
- No real network calls, no real secrets, no shared databases. Use fake time.
- Do not delete, skip or weaken a test to make it pass. If a test is wrong, say why.
- Test HTTP behaviour through the app with Supertest (`tests/helpers/testApp.ts` for small apps).

---

## 12. Secrets: hard rule, no exceptions

- Never put a real secret, key, token or connection string in code, tests, commits, PR text, logs
  or a chat with any AI tool.
- Never read `.env` and copy its values anywhere, not even to explain the config.
- Example values must be obviously fake (`your_jwt_access_secret_here`).
- Never log passwords, OTP codes, delivery codes, tokens, cookies, full phone numbers or provider
  secrets. Add new sensitive fields to the logger redaction list.
- CI runs gitleaks. A leaked secret must be rotated, not just deleted.

---

## 13. Git and pull requests

- `main` is the release branch. `dev` is the integration branch. **Branch from `dev`, open PRs
  into `dev`.** Never push to `main` or `dev` directly.
- Branch names: `type/short-description` (`feat/otp-request`, `fix/cart-total-rounding`).
- Commits: [Conventional Commits](https://www.conventionalcommits.org) (`feat(auth): add refresh
rotation`). commitlint enforces this.
- Git hooks: pre-commit runs lint and format on staged files. pre-push runs `npm run check`.
  **Never use `--no-verify`.**
- Fill in every section of the PR template. The **PR policy** check needs: Issue (`#12 - Title`),
  What this PR does, Commits (real hashes from this PR), Tests (numbers), Lint and build (both
  results).
- CI must be green: lint, format, typecheck, build, tests on Postgres, audit, secret scan, Docker.
- Do not change CI, hooks, lint rules or the PR policy to get around a failure. Fix the cause.

---

## 14. Definition of done

- [ ] It does what the task asked, and nothing more.
- [ ] It matches docs 4, 5 and 8, or the docs are updated in the same PR.
- [ ] Layer rules are followed. New files are listed in doc 7.
- [ ] Tests are written (doc 9 IDs) and pass. `npm run check` and `npm run build` pass.
- [ ] Schema changes have a migration. API changes update the schema, OpenAPI and doc 5.
- [ ] Money, stock and state changes are idempotent and use transactions.
- [ ] No secrets, no `console`, no `process.env` outside `config/env.ts`.
- [ ] Your answer lists what you changed, what you checked, and anything you noticed but did not
      change.

---

## 15. Stop and ask a human when

- The docs do not cover the case, or two docs disagree.
- The task needs a new table, field, state, error code, env var, dependency or external service
  that is not in the docs.
- The task would change a `D-##` decision, a security setting, CI, hooks or the PR policy.
- You would need to delete or skip tests, or touch a shared database.
- You are not sure. Say what you are unsure about and propose an approach. Do not guess.

---

## Keeping this file up to date

When a rule here changes (a new decision, a new tool, a new trap), update this file in the same PR.
`CLAUDE.md` only points here, so there is one set of rules for every tool.
