# Evently — From-Zero Build Plan

**Purpose:** Build Evently from an empty repository into a secure, usable, production-minded marketplace in small verified phases.

## Product rule

The first launch is a focused marketplace, not an everything-platform. The first complete customer journey is: discover a professional → view real profile/services → submit an event brief/booking request → professional accepts or declines → both can communicate → booking is completed → eligible review can be submitted.

Do not add payment processing until this loop works reliably.

## Fixed constraints

- Build from scratch; do not assume an existing codebase.
- Use a modular monolith, not microservices.
- TypeScript end-to-end where practical.
- Keep monthly costs near zero during development; verify current provider limits before production.
- No fake data in real product flows, fake success messages, dead buttons, or unverified claims.
- Use ReactBits selectively for a small number of visual components. Do not install the whole library or make animated effects the core design.
- Preserve the Evently design direction: cream/off-white surfaces, navy foundation, coral/terracotta and teal accents, editorial serif headings paired with readable sans-serif body type. Test contrast and do not use color alone for status.
- Work phase by phase. Do not start the next phase if the current exit gate fails unless the owner explicitly accepts the gap.

## Phase 0 — Product and repository setup

Tasks:

1. Create a Git repository named `evently`; add a README, `.gitignore`, and this plan/spec set.
2. Create a package-manager lockfile and pin supported Node.js version in project docs.
3. Choose one monorepo layout and stick to it:
   - `apps/web` — React + Vite + TypeScript
   - `apps/api` — Express + TypeScript
   - `packages/shared` — shared validation schemas/types only where safe
   - `docs` — product/architecture decisions
4. Add `AGENTS.md`, `PRD.md`, `architecture.md`, `design.md`, and `PHASE_PLAN.md` to the repository root.
5. Add a short decision log for provider choices, environment variables, and any change to the specified stack.
6. Do not implement product features yet.

Exit gate:

- Repository has a clean initial commit.
- README explains setup and the product scope.
- No credentials or `.env` files are committed.

## Phase 1 — Local development foundation

Tasks:

1. Scaffold React + Vite + TypeScript frontend.
2. Scaffold Express + TypeScript API.
3. Configure strict TypeScript, formatting/linting, environment validation, and consistent error handling.
4. Add `/health` and readiness checks.
5. Add PostgreSQL connection and Drizzle migrations; use a local PostgreSQL installation or a managed development database with a free tier.
6. Create `.env.example` with names only and explain how to configure secrets locally.
7. Add CI for typecheck, lint, tests, build, and migration checks.
8. Add a small `/api/v1` convention and versioned response/error contract.

Exit gate:

- A new developer can follow the README and run web, API, and database locally.
- A clean database can be migrated from zero.
- Build and checks pass.
- No real secrets are in the repository.

## Phase 2 — Authentication and authorization

Tasks:

1. Implement registration, login, logout, current-user endpoint, email verification, forgot/reset password, and session revocation.
2. Use a mature server-side session library and PostgreSQL-backed session store for the browser app; use secure cookies, session rotation, CSRF protection, exact CORS origins, and rate limits.
3. Hash passwords with Argon2id or a vetted supported implementation. Never invent cryptography.
4. Add roles: customer, professional, admin. A professional may list multiple service categories.
5. Implement authorization in server/domain services; the frontend only hides unavailable actions for usability.
6. Add tests for IDOR, cross-user access, role escalation, CSRF, and session revocation.

Exit gate:

- Private API endpoints reject unauthenticated users.
- Changing record IDs never grants access to another user's private data.
- Admin routes are server-protected and audited.
- Reset and verification tokens are short-lived, single-use, and stored safely.

Status: Phase 2 authentication screens and API flows are implemented for local
development. Registration, login, verification, forgot-password, and
reset-password screens are connected to the API with same-origin credentials,
CSRF tokens, client-side form constraints, accessible feedback, and loading
states. Development uses a bounded, in-memory mail sink; its no-store inbox
is mounted only in `NODE_ENV=development`, does not send email, and does not
log tokens. Production keeps the unconfigured provider and does not mount the
token inbox.

Verified locally against PostgreSQL 17: the integration suite passed (3
database-backed tests, including sessions, logout, verification/reset,
unauthorized admin access, expiry/single-use checks, audited admin action,
and shared rate-limit counters); `npm run check` passed (28 unit/UI tests,
typecheck, lint, formatting, and production builds); `npm audit --omit=dev`
reported zero vulnerabilities; and the Drizzle migration consistency check
passed. The production web build was verified to use production JSX and omit
the development inbox endpoint/UI.

Phase 2 is **complete and approved**. Production registration and account-email
flows remain intentionally unavailable (`503`) until a real email provider is
selected and configured.

## Phase 3 — Marketplace foundation

### Milestone 1 — Provider onboarding and admin approval

Tasks:

1. Add provider applications with verified-customer ownership, controlled provider types, bounded application details, one pending application per user, and resubmission after rejection.
2. Add admin-only bounded application list/detail and explicit approve/reject actions with reviewer attribution and audit records.
3. Approve transactionally: promote the user, rotate the authorization version, invalidate existing sessions, create a uniquely-slugged draft professional profile, copy provider types, and record the review audit event.
4. Add owner-only professional profile read/update endpoints with explicit editable fields. Keep profile slugs server-generated and profiles private drafts.
5. Add customer application, admin review, and professional profile screens using the existing React and API patterns.
6. Add real-PostgreSQL migration, transaction, concurrency, ownership, authorization, and frontend tests. The original Milestone 1 scope excluded listings, public discovery, and publication; service-listing work was subsequently delivered as a separate milestone ahead of its planned Phase 5 work.

Implementation status: implemented; local verification complete; owner review pending.

Historical Milestone 1 exit gate:

- Verified active customers can apply and view only their own status; pending duplicates are rejected and rejected applications can be resubmitted.
- Admin-only review is atomic, audited, concurrency-safe, and cannot be performed by ordinary users.
- Approval creates a professional role and private draft profile while revoking prior sessions, including sessions racing with the role change.
- Profile reads/updates derive ownership from the session and reject unsupported fields.
- PostgreSQL migrations, authorization/integration tests, frontend workflow tests, checks, and CI pass.
- At the time Milestone 1 was completed, it did not include public publishing, discovery, listings, uploads, bookings, payments, or other later-phase features. See the early-delivery note below for the current service-listing scope.

### Milestone 2 — Provider service listings (delivered ahead of Phase 5)

Implementation status: the migrations, shared contracts, listing APIs, provider and admin management UI, and verified local integration workflow are present in the worktree. CI and owner review remain pending.

Implemented scope:

- Versioned service-listing and category schema, seeded categories, moderation audit support, and migrations.
- Owner-scoped provider listing management, bounded pagination, create/edit, publish/unpublish, and ETag-based concurrency checks.
- An admin-only, bounded listing queue with publication/moderation/category/city filters, detail review, and hide/restore actions using the existing audited transactions.
- Owner-only moderation reasons for hidden listings; public listing projections continue to omit moderation data.
- Public listing search/detail APIs with visibility and privacy filtering.
- Provider-facing dashboard and forms for managing listings, including visible feedback when moderation hides a listing.

Pending or unstarted scope:

- Customer-facing public discovery and listing-detail UI is not implemented.
- Admin queue actions are implemented, but a full audit-history screen and moderation workflows for profile/portfolio content are not.
- The broader Phase 5 professional profile, portfolio, and upload work remains pending. Search capabilities beyond the filters implemented by the current API remain pending.
- Favorites remain optional and unstarted.
- Booking workflows, payments, and production readiness are not completed by this milestone.

## Phase 4 — Design system and ReactBits selection

Tasks:

1. Establish design tokens, typography, spacing, buttons, fields, cards, status labels, dialogs, toast/alert patterns, and responsive breakpoints.
2. Browse https://reactbits.dev/ and select no more than a few components for the first version, such as a subtle landing hero effect or restrained background.
3. For each selected ReactBits component, document source/license, dependencies, bundle impact, accessibility, reduced-motion behavior, and intended page.
4. Prefer simple CSS for ordinary product interactions. Avoid heavy animated backgrounds on mobile and task-focused dashboards.
5. Build reusable marketplace-specific components yourself: professional card, service package, booking status, filter bar, form sections, and empty/error/loading states.
6. Keep the established Evently visual direction: cream/off-white, navy, coral/terracotta, teal, editorial serif heading, readable sans-serif body.

Exit gate:

- Mobile and desktop layouts are consistent.
- Keyboard focus, reduced motion, contrast, and semantic controls work.
- No visual dependency adds unnecessary cost or critical performance problems.

## Phase 5 — Professional profiles, services, and discovery

The service-listing foundation and provider management UI described under
Phase 3 Milestone 2 were delivered ahead of this phase. The following work
remains in Phase 5; their presence does not mean the milestone or its exit gate
is complete.

Tasks:

1. Extend professional profile and service presentation with the remaining profile, service-area, portfolio metadata, and public/private field rules.
2. Add safe image upload using object storage; enforce content type, file size, dimensions, ownership, and deletion behavior.
3. Build customer-facing public profile, discovery, and listing-detail pages with real database data.
4. Extend backend search as needed for keyword, price range, service area, and sorting; retain bounded pagination and only expose filters actually implemented.
5. Continue using PostgreSQL queries/full-text search. Avoid paid search APIs and external map APIs until validated need.
6. Decide whether favorites fit the first release; this remains optional and unstarted.

Exit gate:

- Search/filter tests verify actual backend behavior.
- Public APIs omit private fields.
- No fake rating, review count, availability, or verification data.
- No production upload stored on ephemeral server disk.

## Phase 6 — Event briefs and booking workflow

M4 delivered the event brief and request/response workflow with the booking
status transitions `requested → accepted | declined`. M4 did not include
cancellation or persistent participant messaging.

M5 extends this lifecycle with `cancelled` and participant messaging. A
customer may cancel while a request is `requested` or `accepted`; a
professional may cancel only while it is `accepted`. Acceptance and
cancellation serialize on the booking row. Provider-proposed term amendments
are formally deferred until after the MVP.

Tasks:

1. M4: Build the customer event brief and request workflow with event type, date/time/timezone, location, estimated guest count, budget range, requested services, and notes.
2. M4: Let customers submit booking requests; professionals may accept or decline using explicit actions.
3. M5: Let customers cancel while `requested` or `accepted`; let professionals cancel while `accepted`. Record the actor, time, optional reason, status-history event, and other-party notification atomically.
4. M5: Maintain one participant conversation per booking and provide persistent, paginated messages with participant-only access and recipient notifications.
5. Store booking status history and durable in-app notifications for lifecycle transitions.
6. Enforce transitions in a domain service and database transaction; use row locks or conditional updates for concurrent acceptance/cancellation.
7. Make retry-sensitive creation idempotent or safely deduplicated.
8. Ensure all screens use real API/database state.

Provider-proposed term amendments are deferred until after the MVP; no UI or API should imply they are supported.

Exit gate:

- Invalid transitions are rejected server-side.
- Concurrent accept/cancel attempts cannot corrupt state.
- Cancellation permissions are enforced for both participants, with stale-state conflicts surfaced to the client.
- Duplicate submissions are handled safely.
- Tests cover customer request, professional response, cancellation, participant messaging, IDOR rejection, and concurrent acceptance/cancellation.
- No payment-success UI or payment claim exists.

Implementation status: M4's request/accept/decline workflow is present, and
the M5 source, UI, migration, and tests are implemented. In this work session,
`npm run check` completed typecheck, lint, and formatting, then Vitest could not
start because the environment denied access while resolving `vitest.config.ts`;
the unit-test and production-build portions remain unverified. Migration 0010
and the M5 integration suite are also pending. The exit gate is not met.

## Phase 7 — Messaging, notifications, reviews, and reports

Booking-linked persistent messaging and message notifications are pulled
forward into M5 to complete the booking lifecycle. Other Phase 7 work remains
in scope below.

Tasks:

1. Implement persistent paginated messages and conversations.
2. Check conversation membership on every read/write.
3. Start with refresh/polling. Add WebSockets only when actual usage needs them.
4. Add in-app notifications for booking events and messages.
5. Add email for verification/reset and important events through a provider free tier if available.
6. Allow one review per eligible completed booking; enforce with a database constraint.
7. Add report submission and a basic moderation queue.
8. Do not implement attachments until secure upload and abuse handling exist.

Exit gate:

- Unauthorized conversation access is blocked.
- Ineligible/duplicate reviews are rejected.
- Email failure cannot undo a booking.
- Reports are persisted and reviewable.

### Milestone M6 — Booking completion and verified reviews

M6 adds the `accepted → completed` transition, recorded with its actor and
time, booking status history, and an in-app notification. Customer confirmation
and professional completion use a locked booking row so completion serializes
with cancellation. A customer may submit one review only for their completed
booking. Public discovery shows actual published review aggregates and verified
reviews; new services display “No reviews yet.” Administrators can hide or
restore reviews with an audit record.

M6 exit criteria:

- Only a participant can complete an accepted booking; stale concurrent
  transitions return a conflict and preserve one valid final state.
- Non-customers, non-participants, and customers with non-completed bookings
  cannot create reviews; duplicate reviews are rejected by application logic
  and the database constraint.
- Public review lists and aggregates include only published reviews and expose
  no private booking data.
- Review moderation is administrator-only and audited.
- Unit, API integration, and web component tests cover positive and negative
  completion/review flows. Database integration verification is reported
  separately from `npm run check`.

### Milestone M7 — Production readiness and trust baseline

M7 adds configured transactional email for verification and password recovery,
public Terms, Privacy, Community Guidelines, and Support routes, user reports
and an administrator review queue, and a launch runbook. Legal copy requires
appropriate review before public launch; implementation does not substitute
for legal approval.

M7 exit criteria:

- Configured production email delivery succeeds through the provider adapter;
  missing or failed delivery returns a safe service-unavailable response.
- Reports are authenticated, bounded, persisted, visible to administrators,
  and resolved or dismissed with audit records.
- Required trust pages are reachable publicly and support submission works.
- `.env.example` contains required variable names only, without credentials;
  deployment, migration, backup/restore, and single-city launch steps are
  documented.
- Staging deployment, backup restore, security checks, operational alerts,
  cost/quota review, and legal review are complete before launch.

Implementation status: M6/M7 source changes are present in this worktree.
This does not mark either exit gate complete: checks and database integration
verification are pending, production email configuration and delivery are
unverified, and deployment, restore, operational, and legal reviews remain.

## Phase 8 — Admin and trust operations

Tasks:

1. Build admin-only report queue, profile moderation, user suspension, and audited actions.
2. Define whether professionals need approval before public listing.
3. Add account deactivation/deletion and data retention workflow.
4. Add terms, privacy notice, community guidelines, and support contact before public launch.
5. Ensure administrative actions are attributable and never silently impersonate users.

Exit gate:

- Non-admin API calls fail even if sent manually.
- Admin actions create audit entries.
- Suspended/deactivated accounts behave consistently across UI and API.

## Phase 9 — Production hardening and launch

Tasks:

1. Choose hosting/database/storage based on actual current pricing, region, backup, idle, and usage limits.
2. Separate development, staging, and production credentials and data.
3. Configure HTTPS, secure headers, exact CORS, CSRF, rate limits, upload limits, and safe errors.
4. Add structured redacted logs, error monitoring, health checks, and alerting.
5. Run dependency/secret scans and security tests.
6. Load-test search, profile, booking, and message endpoints; tune from evidence.
7. Test database backup restoration.
8. Write deployment, rollback, support, and incident-response steps.

Exit gate:

- Staging deployment is repeatable.
- Restore from backup is verified.
- Critical security and user-journey tests pass.
- No known critical/high security issue remains without an explicitly approved mitigation.
- Actual monthly costs and quotas are documented.

## Phase 9 — Payments and monetization

Deferred until the booking workflow is dependable.

Tasks:

1. Decide commission model, refund/cancellation rules, invoicing/tax handling, and merchant-of-record responsibilities.
2. Verify current Razorpay requirements/fees and alternatives available in India.
3. Use provider-hosted checkout/tokenized payment flow; never store raw card details.
4. Verify signed webhooks and idempotency; browser redirects are not proof of payment.
5. Store payment/refund state separately from booking state and keep a reconciliation ledger.
6. Test failed payment, duplicate webhook, refund, and reconciliation.

Exit gate:

- Server-verified provider events are authoritative.
- Payment and booking states cannot contradict silently.
- Reconciliation is testable and support procedures exist.

## Low-cost defaults

- **Database:** PostgreSQL. Prefer an existing suitable free allowance during development; compare Neon and Supabase terms and region. Plan backups before real production data.
- **Frontend hosting:** Cloudflare Pages or Vercel free tier for a static Vite build, subject to current limits.
- **API hosting:** use an environment that supports a long-running Node/Express server. Do not assume a static host runs a conventional Express process.
- **Uploads:** object storage with quotas; never ephemeral local disk.
- **Email:** provider free tier for transactional messages, with a local development mail sink.
- **Search:** PostgreSQL.
- **Maps:** text-based service areas until distance search is essential.
- **Realtime:** polling initially.
- **Cache/queue:** none until metrics justify them.
- **AI API:** none required for core product workflows.

Free plans can pause, impose quotas, limit backups, or change. Verify current provider terms before production use.

## Definition of done for every task

- Real API/database behavior exists, or the feature is explicitly deferred.
- Server-side validation and authorization exist.
- Loading, empty, error, success, and permission-denied states are handled where applicable.
- Tests cover business rules and important negative cases.
- Typecheck, lint, build, and relevant tests were run; results are reported accurately.
- Every visible control works or is visibly disabled with a reason.
- No secrets or sensitive fields are exposed.
- Agent reports changed files, tests, setup steps, costs, known gaps, and exit-gate status.

## VenueIQ integration phases V0-V9

| Phase | Status |
| --- | --- |
| V0 — Reconnaissance and decisions | Closed: D-V1-D-V9 defaults are recorded. |
| V1 — Schema, contracts, transform | Source implemented; isolated migration/seed verification remains owner-run. |
| V2 — Venue and hall APIs/pages | Source implemented; isolated database integration verification remains owner-run. |
| V3 — Tools | Source implemented. |
| V4 — Event briefs | Source implemented; isolated authorization/idempotency verification remains owner-run. |
| V5 — Supplier unification and sample data | Source implemented; isolated database verification remains owner-run. |
| V6 — Admin venue management | Source implemented; isolated database verification remains owner-run. |
| V7 — CSV import/export | Source implemented; XLSX remains deferred for dependency approval. |
| V8 — Synchronization hardening | Source and static verification reconciled; staging, database, backup, security, and Playwright production gates remain outstanding. |
| V9 — Optional deferred features | Closed as deferred: gallery/photo storage (D-V4), social promotion moderation, reduced placement (D-V5), and quotations. No migration or dependency added. |
