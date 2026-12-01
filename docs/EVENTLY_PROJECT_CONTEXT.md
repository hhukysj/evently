# Evently — Project Context and Current State

**Purpose:** Give a new developer, reviewer, or AI coding agent a reliable orientation to Evently’s product, architecture, data model, APIs, features, and remaining work. This document is a source-based snapshot; it is not a deployment sign-off.

## 1. Product at a glance

Evently is a marketplace connecting people planning events with event organizers, managers, artists, and vendors. Its core customer journey is:

1. Discover a published service and view its real details.
2. Send the professional an event brief as a booking request.
3. The professional accepts or declines; participants can communicate.
4. The booking may be cancelled under role-specific rules or completed.
5. A customer may review eligible completed work; reports and moderation support trust and safety.

Evently is not currently a ticketing platform. Payments, payment claims, provider-proposed booking-term amendments, and real-time chat are outside the current MVP scope. No ratings, reviews, verification claims, availability, or popularity should be fabricated.

## 2. Current standing

The source tree and plan contain implementations for authentication, provider onboarding and admin approval, service listings and moderation, public discovery/detail, booking requests, cancellation and messaging, completion and reviews, and trust/report workflows. There are Playwright specs for provider workflows, booking workflows, and a marketplace lifecycle.

That does **not** mean all milestones or launch criteria are complete. The current `PHASE_PLAN.md` explicitly says:

- **M1:** Implementation and local verification complete; owner review pending.
- **M2/M2.1:** Listing APIs, UI, migrations, moderation, and local integration workflow are present; CI and owner review are pending in that plan entry.
- **M3:** Discovery and service-detail UI have been added since older README statements that say they are missing. The README contains stale status text and should not be treated as the latest milestone ledger.
- **M4/M5:** Booking request, response, cancellation, and messaging source/UI exist. The owner reported that migrations 0009 and 0010 were applied to `evently_verify_clean` and that the M4.2 booking integration suite passed 7/7; this was not rechecked while writing this document. The current plan text saying migration 0010 and M4 integration verification are pending is stale. M5's later E2E workflow still requires a successful run after its synchronization fixes. Provider-proposed term amendments are deferred.
- **M6/M7:** Completion, reviews, trust pages, reports, email adapter, and launch planning work are described as present in the worktree, but the plan says checks/database integration verification are pending, production email delivery is unverified, and deployment, restore, operational, cost/quota, and legal reviews remain.
- **Production launch:** Not established. A production environment, verified backup restore, monitoring/alerts, security and operational review, legal review, and cost/quota review are not evidenced by source presence alone.

Some verification results have been reported during development, including successful local checks and PostgreSQL integration runs against dedicated verification databases. Those are historical results, not proof of current CI status, current database state, or production readiness. No tests, builds, database access, Git status inspection, or CI lookup were performed while preparing this document.

**Practical conclusion:** Evently has a broad MVP implementation in progress, but it should be described as **implemented in source with release/exit gates still requiring verification and review**, not “complete and foolproof.” Software cannot be declared foolproof; security and operations need repeated testing and monitoring.

## 3. Technology and repository structure

- **Runtime:** Node.js `>=24.11.1 <25`; npm `>=11.6.4 <12` (root `package.json`).
- **Workspace layout:** npm workspaces for `apps/web`, `apps/api`, and `packages/shared`.
- **Web:** React 19, TypeScript, Vite. Native location/history handling is used in `App.tsx`; the current app does not use Wouter or React Query.
- **API:** Express 5 and TypeScript, organized as a modular monolith.
- **Database:** PostgreSQL 17, Drizzle ORM, reviewed SQL migrations.
- **Contracts:** Shared Zod schemas and inferred TypeScript types in `packages/shared`.
- **Tests:** Vitest unit/component/API tests, PostgreSQL integration suites, and Playwright E2E suites.

Key folders:

| Path | Responsibility |
| --- | --- |
| `apps/web/src/` | Single-page application, screens, API clients, CSS, component tests |
| `apps/api/src/modules/` | Auth, providers, service listings, bookings, trust domain modules |
| `apps/api/src/db/` | Drizzle schema and database client |
| `apps/api/drizzle/` | Ordered PostgreSQL migration SQL and Drizzle metadata |
| `apps/api/src/testing/` | Integration database identity/safety helpers |
| `packages/shared/src/` | Shared request/response validation schemas and types |
| `e2e/` | Browser end-to-end specs and diagnostics |
| `docs/decisions/` | Decisions on foundation, onboarding, listing moderation, and fixture safety |

## 4. Architecture and request flow

Evently is a **modular monolith**, not a collection of microservices. `apps/api/src/server.ts` constructs PostgreSQL-backed repositories and domain services for auth, providers, service listings, booking requests, and trust, then passes them to `createApp` in `apps/api/src/app.ts`. The app mounts versioned routes under `/api/v1`.

Typical request flow:

```text
Browser screen
  → web API client (same-origin /api request, session credentials, CSRF for mutation)
  → Express middleware (origin/session/authentication/role/rate limit)
  → route validation with shared Zod contract
  → domain service (eligibility and state rules)
  → Drizzle repository and PostgreSQL transaction/constraints
  → explicit response DTO (never a raw database row)
```

The Vite development server proxies `/api` to the API’s local port. The API defaults to `127.0.0.1:3001` and the web development server defaults to `127.0.0.1:5173`; `PORT` configures the API port and the Vite proxy reads the same root environment setting. Health endpoints include `/health`, `/ready`, and `/api/v1/health`.

Production code does not use mock marketplace data. Reads and mutations are bounded and validated; multi-record state changes use transactions. Booking decisions use serialized/conditional state transitions so conflicting actions cannot silently overwrite each other. Notifications and status history are persisted with relevant lifecycle changes.

## 5. Security and privacy model

- Browser authentication uses server-side sessions backed by PostgreSQL. The API uses secure cookie settings in production, session rotation, CSRF tokens on mutations, exact origin checks, and rate limits.
- Passwords use Argon2. Email verification and password reset use short-lived, single-use tokens stored safely.
- Roles include `customer`, `professional`, and `admin`; account states include `active`, `suspended`, and `deactivated`.
- Authorization is enforced by API middleware and domain/repository checks. A hidden frontend control is not treated as an authorization boundary.
- Customer booking access is limited to their own requests; professional access is limited to requests for their listings; conversation messages are participant-only; trust moderation is admin-only and audited.
- Public listing/review DTOs exclude owner-only and moderation data. Booking DTOs use submitted service/provider snapshots so the customer’s original brief is not silently rewritten by later listing edits.
- Sensitive admin actions use audit records. Database foreign keys and restrictive deletion behavior preserve booking history and reviews where required.
- Logs and HTTP errors are designed to avoid credentials and private record leakage. Test-only diagnostics are kept out of production behavior.

Continue to follow `AGENTS.md`: never read `.env` or disclose credentials, never use the primary `evently` database for tests, do not use `evently_verify_fresh`, and preserve existing work. Integration/E2E database commands require an explicitly approved isolated target and identity verification. Never run migrations, fixture cleanup, or database tests merely because a task mentions them.

## 6. Database model

The current Drizzle schema (`apps/api/src/db/schema.ts`) defines these principal tables:

| Area | Tables | Purpose |
| --- | --- | --- |
| Identity | `users`, `sessions`, `account_tokens` | Accounts, server sessions, verification/reset token records |
| Provider onboarding | `provider_applications`, `provider_application_types`, `professional_profiles`, `professional_profile_types` | Application/review, approved professional identity and provider categories |
| Marketplace | `service_categories`, `service_listings` | Controlled taxonomy and professional-owned service offers |
| Booking | `booking_requests`, `booking_status_history`, `conversations`, `messages`, `notifications` | Event briefs, lifecycle evidence, participant conversation, in-app inbox |
| Trust | `reviews`, `reports`, `admin_audit_logs` | Verified customer feedback, user reports, administrative audit trail |
| Abuse controls | `rate_limit_counters` | Persistent rate-limit tracking |

Important data rules:

- Listings have publication status (`draft`/`published`) and moderation status (`visible`/`hidden`). Only eligible published and visible listings appear publicly.
- Booking statuses are `requested`, `accepted`, `declined`, `cancelled`, and `completed`. M4’s original scope was request/accept/decline; M5 added cancellation and conversations; M6 added completion.
- A booking stores an immutable submitted listing ID snapshot and public service/provider snapshots, while its live listing FK may become null if the listing is removed. Event dates are local calendar dates paired with an IANA timezone, not UTC timestamps.
- History, participant messages, and reviews use restrictive references to avoid silently deleting evidence. Reviews are unique per booking and constrained to integer ratings 1–5. Only published reviews contribute to public summaries.
- Reports support targets such as listings, reviews, users, and general support; admin state changes are audited.

Migration SQL currently present in the repository is ordered `0000` through `0011`, including `0009_evently_booking_foundation`, `0010_booking_cancellation_conversations`, and `0011_completion_reviews_reports`. **The presence of a migration file does not prove that it is applied to any particular database.** Migration status must be established only through the authorized identity verifier and a read-only migration-history check against the explicitly approved isolated target.

## 7. API surface

All application routes are under `/api/v1`. Exact schemas and route implementation live in each module’s `routes.ts`; this summary describes route families rather than replacing source contracts.

| API family | Main operations |
| --- | --- |
| Health | `GET /health` at root, `GET /ready`, and `GET /api/v1/health` |
| Auth | `/auth/csrf`, register, verification request/consume, login, current user, logout, forgot/reset password |
| Account administration | `POST /admin/users/:userId/suspend` (admin, audited) |
| Provider applications | `/provider-applications` submit and `/provider-applications/me` status; admin list/detail and approve/reject under `/admin/provider-applications` |
| Professional profile | `/professional/me` and `PATCH /professional/me/profile` |
| Service listings | Provider management under `/professional/service-listings`; public search/detail under `/service-listings`; admin queue and hide/restore under `/admin/service-listings` |
| Booking requests | Customer create/list/detail under `/booking-requests`; professional incoming list/detail under `/professional/booking-requests` |
| Booking lifecycle | Accept/decline, cancel, complete, and participant messages under `/bookings/:id/...`; booking notifications under `/notifications` |
| Reviews | Public listing reviews under `/service-listings/:id/reviews`; customer review submission under `/bookings/:id/review`; admin list/hide/restore under `/admin/trust/reviews...` |
| Reports | Authenticated `POST /reports`; admin report list and resolve/dismiss under `/admin/trust/reports...` |

Shared schemas in `packages/shared` define the accepted payloads and query parameters. For implementation work, inspect actual route registration and DTOs rather than relying on this overview. Booking creation is idempotent per customer/key; conflicting reuse is rejected. API errors use a safe envelope and appropriate status classes (validation, unauthenticated/forbidden, not found, conflict, rate limit, unavailable).

Production verification/password-reset email uses a Resend adapter configured by `EMAIL_PROVIDER_API_KEY` and `EMAIL_FROM`; without configuration, account-email operations fail safely with service unavailable. The development email inbox is in-memory and development-only; it is not production delivery.

## 8. Web application and user-facing features

The `apps/web/src/App.tsx` route resolver currently provides:

- **Public:** home, `/services`, `/services/:id`, `/terms`, `/privacy`, `/community-guidelines`, `/contact`.
- **Account:** `/register`, `/login`, `/verify-email`, `/forgot-password`, `/reset-password`.
- **Customer:** provider application, booking request journey, `/booking-requests`, booking conversation/lifecycle controls, review submission, and report submission.
- **Professional:** profile, `/professional/services`, `/professional/booking-requests`, incoming request decisions, messaging, cancellation/completion controls.
- **Admin:** `/admin/provider-applications`, `/admin/service-listings`, `/admin/trust` for reports and review moderation.

Service discovery uses real public API data and supported server-side filters/pagination. Listing details show actual description, location, pricing and real published review data. Booking requests collect the event brief and timezone; submission is not a confirmation. Booking pages show lifecycle status, messages, and permitted next actions. Trust pages provide policy/support content and authenticated support report submission. Admin moderation actions are authenticated, audited, and reflected in public visibility.

The front end is intentionally not a payment, calendar-availability, or real-time messaging client. Messaging is persistent and reloadable but does not imply instant delivery. Before claiming a particular screen state is complete, verify its current tests and API wiring.

## 9. Verification and delivery commands

Root scripts in `package.json`:

```powershell
npm ci
npm run dev:web
npm run dev:api
npm run check
npm run test:integration
npm run test:e2e
```

`npm run check` runs shared/workspace type checks, lint, Prettier check, unit/component tests, and production builds. It does **not** establish PostgreSQL integration safety, migration application, CI status, E2E success, or production behavior. `npm run test:integration` and E2E can create/delete fixture data; only run them after confirming the exact isolated database guard, target URL, and explicit authorization for that write scope.

Database scripts include normal `db:migrate` and a separate `db:migrate:integration` wrapper. The integration path is intended to require the explicit `EVENTLY_INTEGRATION_DATABASE_URL`, an approved exact target, password input via the documented secure local process, identity validation, and migration preflight. Never substitute the production/development `DATABASE_URL` for an integration target or invoke Drizzle directly to bypass the wrapper.

The API’s validated local environment variable names are `DATABASE_URL`, `PORT`, `SESSION_SECRET`, `APP_ORIGIN`, `TRUST_PROXY_HOPS`, `NODE_ENV`, `EVENTLY_TEST_RATE_LIMIT_NAMESPACE`, `EMAIL_PROVIDER_API_KEY`, and `EMAIL_FROM`. Docker Compose additionally uses `POSTGRES_USER`, `POSTGRES_PASSWORD`, and `POSTGRES_DB`. `.env.example` contains names/placeholders; do not copy real values into this document, an issue, or a chat.

## 10. Outstanding work and next priorities

Use `PHASE_PLAN.md` as the phase gate, and reconcile its stale portions as a documentation task before using it as a release checklist. Suggested order:

1. Establish the current worktree and CI status without disturbing uncommitted files.
2. Run approved non-database checks and the correct isolated PostgreSQL integration suite; report exact results separately.
3. Verify migrations 0000–0011 and booking/review/report integration behavior against only an explicitly approved isolated database. Do not infer migration state from filenames or prior runs.
4. Run the targeted Playwright workflows with the project’s E2E database guard; investigate fixture cleanup/residue through exact run-owned IDs before any reuse.
5. Verify production email with a configured provider in a non-production environment; validate legal copy with qualified review.
6. Complete deployment, backup-and-restore rehearsal, monitoring/alerting, incident/rollback procedures, cost/quota review, security review, and staging acceptance before claiming launch readiness.
7. Keep payments and provider-proposed term amendments deferred until their product, legal, operational, and state/reconciliation rules are explicitly designed.

## 11. Guidance for the next contributor

1. Read `AGENTS.md`, `PRD.md`, `architecture.md`, `design.md`, and `PHASE_PLAN.md` before implementation.
2. Inspect current source, tests, and uncommitted work before proposing edits; make small vertical changes and preserve unrelated work.
3. Treat Zod contracts and route DTOs as the API contract. Never trust client-supplied ownership, role, status, price, or review eligibility.
4. Add negative authorization and concurrency coverage alongside happy paths.
5. Do not run database operations without explicit target approval; never touch `evently` or `evently_verify_fresh` for verification.
6. Do not read `.env`, expose credentials, mutate Git state, or touch `desktop.ini` unless separately and explicitly directed.
7. Report what changed and what was actually run. Distinguish source implementation, tests passing, CI passing, database migration state, and production readiness.

## 12. Source of truth

This document is an orientation layer, not a replacement for the code or specifications. For decisions and exact behavior, consult:

- `AGENTS.md` — contributor safety and verification rules.
- `PRD.md` — product requirements and non-goals.
- `architecture.md` — technical boundaries, security, data, and transaction principles.
- `design.md` — visual, accessibility, and screen-state requirements.
- `PHASE_PLAN.md` — milestone scope and exit criteria (currently includes verification statuses that should be reconciled with the latest development records).
- `apps/api/src/db/schema.ts` and `apps/api/drizzle/` — database model and migration history files.
- `packages/shared/src/` — public validation contracts and types.
- `apps/api/src/modules/*/routes.ts` — actual endpoints, middleware, and response behavior.
- `apps/web/src/App.tsx` and screen/API-client files — actual browser routing and UI integration.
