# Codex Brief — Port VenueIQ into Evently (features, dataset, demo data, one synchronized backend)

**Audience:** Codex (AI coding agent) working in the Evently monorepo.
**Owner intent:** Every feature of the VenueIQ prototype becomes a feature of Evently, each on its own page, using Evently's single backend (Express + PostgreSQL + Drizzle + shared Zod contracts). Real VenueIQ data is loaded as the starting dataset. Clearly labelled sample (demo) data fills the gaps until real data is entered.

Companion inputs the owner will place in the repo (ask if they are missing; do not invent them):

| File | Put at | Content |
|---|---|---|
| `hotels_with_halls.json` | `apps/api/seed-data/venueiq/` | 101 hotels with nested halls and provenance |
| `halls_flat.csv` | `apps/api/seed-data/venueiq/` | 378 hall rows (same data, flat, for import tests) |
| `cvent_venue_data.json` | `apps/api/seed-data/venueiq/` | Cvent venue-level records (97 hotels) |
| `vendor_demo_seed.json` | `apps/api/seed-data/venueiq/` | Vendor category lists and 7 fictional demo vendors |
| `VENUEIQ_analysis.md` | `docs/` | Full analysis of the VenueIQ prototype |

---

## 0. Non-negotiable rules (inherited from Evently — read first)

1. Read `AGENTS.md`, `PRD.md`, `architecture.md`, `design.md`, `PHASE_PLAN.md`, and `EVENTLY_PROJECT_CONTEXT.md` before coding. If this brief conflicts with `AGENTS.md`, **`AGENTS.md` wins**; stop and report the conflict.
2. Never read `.env`, never print credentials. Never touch the primary `evently` database or `evently_verify_fresh`.
3. **Do not run migrations, seeds, integration tests or E2E tests** unless the owner explicitly names the isolated target database and approves the write scope for that run. Your job is to **write** migrations, seed code and tests, then tell the owner the exact commands to run. Never use `drizzle-kit push`.
4. Do not mutate Git state (no commit, reset, checkout, stash) unless asked. Preserve unrelated uncommitted work. Do not touch `desktop.ini`.
5. Work **phase by phase** (section 9). After each phase: report what changed, what was actually run, what was not run, then **stop and wait for owner approval**.
6. Any new dependency must be recorded in `dependencies.md` (need, maintenance/security notes, license, bundle impact) and must be justified. Prefer zero new dependencies. Ask before adding one.
7. Never trust client-supplied ownership, role, status, price, verification or sample flags. Validate every input with shared Zod schemas at the route boundary. Return explicit DTOs, never raw rows.
8. Evently must not fabricate ratings, reviews, verification claims, availability or popularity. This rule shapes how demo data is handled (section 5).
9. Report honestly: separate "source written", "unit tests pass", "integration tests pass", "migration applied", "production ready".

---

## 1. What "synchronize the backends" means here

VenueIQ has **no backend**. It is one HTML file whose data is embedded JavaScript constants and whose state lives in the browser's `localStorage`. So synchronization is not a sync job between two servers. It means:

- **Evently's PostgreSQL database is the only source of truth.** VenueIQ's constants become seed data; its `localStorage` keys become tables.
- **One identity system:** Evently sessions, roles (`customer`, `professional`, `admin`), CSRF, rate limits. VenueIQ's open "Administrator · Demo access" is dropped.
- **One of each cross-cutting service:** notifications, reports, audit log, moderation, email adapter, error envelope, migrations chain (continue after `0011`).
- **One contract layer:** new Zod schemas in `packages/shared`, used by API routes and web clients.
- **One admin area:** VenueIQ's 11 back-office tabs become Evently admin pages under `/admin/...`.

### 1.1 `localStorage` key → Evently replacement

| VenueIQ key | Purpose in prototype | Evently replacement |
|---|---|---|
| `venueiq_admin_hotels` | Admin edits to hotels and halls | `venues`, `venue_halls` tables + audit log |
| `venueiq_vendors` | Vendor profiles, reviews, photos, promotions | Existing `professional_profiles`, `service_listings`, `reviews`, `reports` (extended, section 6.4) |
| `venueiq_demo_briefs` | Event briefs saved in browser | `event_briefs` table (customer-owned) |
| `venueiq_demo_supplier_catalog_v14_20261120` | Seed marker for demo vendors | Sample-data set key in seed script (section 5) |
| `venueiq_excel_last_backup` | Undo for last Excel import | `venue_import_batches` table (section 6.6) |

### 1.2 One-time migration of prototype edits
If the owner made edits inside the prototype's admin, they are only in that browser. The owner can export them with the prototype's Excel master export (38-column sheet). Support this by building the Excel/CSV importer (phase V7) against the **same column headers**, so that file can be loaded into Evently. Do not try to read a browser's `localStorage`.

---

## 2. Feature inventory → Evently pages

Each feature gets **its own page and route**. Follow Evently's existing routing approach (native location/history handling in `apps/web/src/App.tsx`; no router library is installed, do not add one). Put each screen in its own file/folder under `apps/web/src/` and add an API client file per module.

### 2.1 Public / customer pages

| # | VenueIQ feature | New Evently route | Auth | Notes |
|---|---|---|---|---|
| 1 | Hero search + corporate/social mode | `/venues` (search form on top) and a mode switch persisted in the URL as `?segment=corporate\|social` | public | Mode changes labels (Delegates/Guests), event-type options and "recommended" ordering |
| 2 | Venue results, filters, sort, pagination (15/page) | `/venues` | public | Server-side filters and pagination; see 6.2 |
| 3 | Venue detail with hall capacity chart (ft/m switch) | `/venues/:id` | public | Replaces the expandable card; deep link replaces `?hotel=<id>` |
| 4 | Hall finder across all venues (6/page) | `/halls` | public | Filters: text, min theatre capacity, min area, min height |
| 5 | Compare up to 3 venues | `/compare?ids=1,2,3` | public | Shareable URL; max 3 enforced client **and** server |
| 6 | Quick event cost estimator | `/tools/cost-estimator` | public | Pure calculation, no DB; optional "attach to brief" for signed-in users |
| 7 | Event brief (RFP draft) | `/event-briefs`, `/event-briefs/new`, `/event-briefs/:id` | customer | Persisted server-side; see 6.3 |
| 8 | Travel booking desk | `/tools/travel` | public | Outbound links only (Booking.com, Google Flights) |
| 9 | Supplier (vendor) discovery by category/city/sort (8/page) | `/suppliers`, `/suppliers/:id` | public | Unified with Evently `/services` (see 6.4); do not create a second parallel marketplace |
| 10 | Supplier reviews + "report this review" | on `/suppliers/:id` and `/services/:id` | customer | Uses Evently's verified-review and report flows only |
| 11 | Share modal (WhatsApp, X, Facebook, LinkedIn, copy, native) | shared component used on venue, supplier and site pages | public | Client-only utility |
| 12 | Planning hub ("Plan your event") | `/plan` | public | Landing page that links the pages above; replaces the prototype's single long page |
| 13 | Data disclaimer banner | shared component on venue/hall/compare pages | public | "Indicative; reconfirm with the venue" wording |

Keep Evently's existing pages (`/services`, `/booking-requests`, etc.) intact. Add navigation entries for the new pages without removing current ones.

### 2.2 Professional (supplier) pages — VenueIQ "vendor portal"

The prototype's vendor portal maps onto Evently's existing professional area. **Extend, do not duplicate.**

| Portal section | Evently destination |
|---|---|
| Dashboard, profile health | `/professional/profile` (add completeness indicator, computed server-side, informational only) |
| Company profile (tagline, specialties, service areas, experience, team) | `/professional/profile` (new optional fields) |
| Service catalogue (packages with price and unit) | `/professional/services` (existing service listings; see pricing fields) |
| Portfolio projects | `/professional/portfolio` (new, phase V5) |
| Enquiries inbox | Existing `/professional/booking-requests` |
| Customer reviews view | `/professional/reviews` (read-only list of published reviews on own listings) |
| Photos / gallery | Deferred (decision D-V4) |
| Social promotions | Deferred (phase V9, optional) |
| New vendor registration | Existing provider application flow (`/provider-applications`) |

### 2.3 Admin pages — VenueIQ back office

| VenueIQ admin tab | Evently admin route | Status |
|---|---|---|
| Overview (KPIs, verification cards) | `/admin/venues/overview` and a widget on the existing admin landing page | build |
| Venues & halls (add/edit hotel and hall) | `/admin/venues`, `/admin/venues/:id`, `/admin/venues/:id/halls/:hallId` | build |
| Excel import / export | `/admin/venues/import` | build |
| Data sources (Cvent audit, verification audit CSVs) | `/admin/venues/data-sources` | build |
| Vendors (approve, visibility, moderation) | Existing `/admin/provider-applications`, `/admin/service-listings`, `/admin/trust` | reuse; add sample-data filter |
| Vendor portal (admin view) | Not needed; admin uses existing pages | skip |
| RFPs & enquiries | `/admin/event-briefs` | build (the prototype only had a placeholder) |
| Clients & accounts | Existing admin user suspension; add list page only if missing | reuse |
| Quotations | — | **deferred**, prototype only had a placeholder |
| Plans & billing | — | **excluded**, payments are out of Evently MVP scope |
| Growth plan (static social marketing text) | — | **excluded**, marketing content, not product |

---

## 3. Data model (new migrations `0012` onward)

Match Evently's existing conventions for primary keys, timestamps, naming, enums and constraints — inspect `apps/api/src/db/schema.ts` first and copy the style. The columns below are the required content, not the final syntax. Write reviewed SQL migrations through the normal Drizzle workflow. **Do not apply them.**

### 3.1 `venues`

| Column | Type / rule |
|---|---|
| `id` | per Evently convention |
| `legacy_venueiq_id` | integer, unique, nullable (1–101 from the dataset; keeps traceability and Excel Hall Key compatibility) |
| `name`, `city`, `area` | text, required |
| `category` | enum: `five_star`, `four_star`, `business_hotel`, `resort` (map "5 Star", "4 Star", "Business Hotel", "Resort") |
| `guest_rooms` | integer ≥ 0 |
| `room_data_source` | enum: `hotel`, `cvent`, `manual`, `adjacent`, `unverified` |
| `adjacent_hotel_rooms` | integer, nullable (HICC case: 0 rooms on site, 287 at adjoining hotel) |
| `max_event_capacity` | integer ≥ 0; `0` means unknown, shown as "On request" |
| `capacity_verified` | boolean |
| `capacity_note` | text, nullable |
| `indicative_rate_inr` | integer, **nullable** (null = "Rate on request"; 65 of 101 are null) |
| `has_breakout_rooms` | boolean |
| `has_outdoor_space` | boolean, computed **at seed/import time** from the venue text and category (replaces the prototype's runtime regex `socialFit`; include Resort category) |
| `venue_summary` | text |
| `photo_url`, `photo_source_domain` | text, nullable |
| `photo_license_status` | enum: `unreviewed`, `approved`, `blocked` (default `unreviewed`; see D-V3) |
| `source_status_label` | text (raw label, internal) |
| `source_url` | text, nullable, https only |
| `rooms_source_url`, `rooms_source_note` | text, nullable |
| `rooms_verified` | boolean |
| `data_confidence` | enum: `hotel_published`, `indicative` (derived, see 6.1) |
| `cvent_url`, `cvent_retrieved_on`, `cvent_rooms`, `cvent_meeting_space_sqft`, `cvent_meeting_rooms`, `cvent_largest_room_sqft`, `cvent_note` | nullable |
| `cvent_rooms_conflict`, `cvent_meeting_space_inconsistent`, `room_source_issue` | boolean data-quality flags |
| `is_sample` | boolean, default false (section 5) |
| `sample_set_key` | text, nullable |
| `is_published` | boolean default true; `moderation_status` visible/hidden, same pattern as listings |
| `created_at`, `updated_at`, `created_by`, `updated_by` | per convention |

Indexes: `(city)`, `(category)`, `(max_event_capacity)`, `(is_published, moderation_status)`, trigram or lower-case index for name/city/area search only if existing conventions allow; otherwise use `ILIKE` with a bounded page size.

### 3.2 `venue_halls`

| Column | Type / rule |
|---|---|
| `id`, `venue_id` (FK, restrictive) | |
| `hall_key` | text, unique, format `H<legacy_venue_id>-<nnn>` (Excel round-trip key) |
| `name` | text, required |
| `length_ft`, `width_ft`, `height_ft`, `area_sqft` | numeric, nullable |
| `theatre`, `classroom`, `banquet`, `ushape`, `boardroom`, `conference`, `cluster`, `reception` | integer, nullable (null = not published; never store 0 to mean unknown in new code, but accept 0 from the dataset and convert to null) |
| `level`, `divisibility_note` | text, nullable |
| `space_type` | enum: `hall`, `outdoor_flexible`, `prefunction_not_independent` (dataset has 14 outdoor/flexible, 7 prefunction) |
| `verification_kind` | enum: `official_chart`, `official_schedule_pending`, `cvent_secondary`, `cvent_provisional`, `manual` |
| `verification_label` | text (raw label, internal) |
| `hall_source_url`, `verified_at` | nullable |
| `is_cvent_record`, `manually_edited` | boolean |
| `cvent_disagreed_fields`, `cvent_fallback_fields`, `cvent_provisional_replacements` | text[] or jsonb |
| `cvent_crosscheck` | jsonb, nullable (the Cvent row for audit) |
| `duplicate_of_hall_id` | FK nullable (5 rows in the dataset; excluded from public results) |
| `source_anomaly`, `dimension_note`, `data_quality_note` | text, nullable |
| `is_sample`, `sample_set_key` | as above |

Constraint: capacities and dimensions non-negative. Public queries always filter `duplicate_of_hall_id IS NULL`.

### 3.3 `event_briefs`

`id`, `customer_id` (FK users, restrictive), `segment` (corporate/social), `event_name`, `city`, `event_date` (local date) + `timezone` (IANA, same convention as `booking_requests`), `expected_guests` (int ≥ 1), `room_nights` (int ≥ 0, nullable), `budget_inr` (nullable), `requirements` (text, bounded length), `shortlisted_venue_ids` (join table `event_brief_venues`, max 3 rows), `status` (`draft`, `submitted`, `withdrawn`), `submitted_at`, `idempotency_key` (unique per customer, same approach as booking creation), `created_at`, `updated_at`.

A submitted brief is **not** a confirmation, not a booking and not sent to hotels (hotels have no accounts). It goes to the admin register and creates an in-app notification for admins.

### 3.4 Supplier extensions (on existing tables)

Inspect existing `service_categories`, `service_listings`, `professional_profiles` first, then add only what is missing:

- `service_categories.segment` enum `corporate`, `social`, `both`.
- Seed the VenueIQ categories (8 corporate, 14 social) **mapped onto the existing taxonomy** where a category already exists (for example Photography, Catering, Entertainment). Do not create duplicates; list the mapping in your phase report and wait for approval.
- `professional_profiles` optional fields: `tagline`, `specialties` (text[]), `service_areas` (text[]), `years_experience`, `team_size`, `website_url` (https only), `price_note`.
- `portfolio_items` table: `id`, `professional_profile_id`, `title`, `type`, `city`, `description`, `sort_order`, `is_sample`.
- `is_sample` and `sample_set_key` on `professional_profiles` and `service_listings`.
- Optional later: `placement` enum (`normal`, `reduced`) on listings if the owner wants VenueIQ's "Reduced" visibility. Existing `visible`/`hidden` already covers "Hidden". Do not add `placement` without owner approval (decision D-V5).

### 3.5 Import support

`venue_import_batches`: `id`, `admin_id`, `file_name`, `file_sha256`, `format` (csv/xlsx), `status` (`previewed`, `applied`, `undone`, `rejected`), `summary` (jsonb: adds, updates, errors), `before_snapshot` (jsonb of touched rows, size-bounded), `created_at`, `applied_at`, `undone_at`. Undo restores `before_snapshot` for that batch only and is itself audited.

### 3.6 Reuse existing tables
- `notifications`: admin notification on submitted brief; no new notification system.
- `reports`: extend target types with `venue` and `venue_hall` ("this data is wrong"). Existing admin report queue handles them.
- `admin_audit_logs`: every admin write below writes an audit record (who, action, entity, before/after summary, no secrets).
- `rate_limit_counters`: apply to public search endpoints and brief submission.

---

## 4. Dataset load (real data)

### 4.1 Expected contents (use as acceptance counts)

| Measure | Value |
|---|---|
| Venues | 101 across 21 cities |
| Hall rows | 378 (373 visible, 5 flagged duplicate) across 42 venues |
| Cvent venue records | 97 |
| Venues with an indicative rate | 36 (range ₹7,500–₹35,000); 65 null |
| Venues with hotel-verified room count | 20 |
| Venues with verified event capacity | 3 (legacy ids 17, 34, 36) |
| Room data source | cvent 76, hotel 20, unverified 4, adjacent 1 |
| Hall verification | official chart 121, official schedule pending 37, Cvent-based about 220 |
| Venue categories | 5 Star 72, Business Hotel 13, 4 Star 9, Resort 7 |

### 4.2 Seed rules

1. Write a deterministic **transform module** (pure functions, no DB) that converts the JSON into insert objects, plus unit tests that assert the counts above. Test with the real JSON from `apps/api/seed-data/venueiq/`.
2. A separate **seed runner** inserts rows inside one transaction, is idempotent (upsert on `legacy_venueiq_id` and `hall_key`), refuses to run unless an explicit env flag names the target and `NODE_ENV` is not `production` (see 5.2 for the controlled production path), and prints counts only (no data dump).
3. The seed data is **already merged** (official > Cvent > unverified rules applied). Load as-is. Re-implement the merge only inside the importer and admin edit flows (6.1) so future data follows the same rules.
4. Convert hall capacity `0` to `null`. Generate `hall_key` as `H<legacy_id>-<index+1 padded to 3>`.
5. Do not copy marketing `tag` text as customer-visible content; it contains internal wording ("Official factsheet data", "Unverified"). Store the raw label in `source_status_label` (internal) and expose only derived `data_confidence`.
6. Photos: store URLs but follow decision D-V3 for display.

### 4.3 Data honesty (must appear in UI copy and DTOs)

- 90 of 101 venues are "unverified profile, indicative only". Show "Indicative — confirm with the venue" on rooms, capacity and rate for them.
- Rates are indicative, not live, and there is **no availability data**. The event date field must never imply availability. Keep the prototype's note: "Event type and date prepare your event brief; these are not live availability."
- Only claim "Published by the hotel" when `verification_kind`/`room_data_source` actually say so.
- Cvent is a secondary, third-party source. Never present Cvent-derived values as hotel-confirmed.

---

## 5. Demo (sample) data until real data is entered

The prototype's only non-real data is **7 fictional suppliers** (1 corporate AV, 6 social: decor, photography, bridal makeup, planner, catering, DJ/entertainment). The hotel and hall dataset is real and is **not** demo data, but contains gaps (missing rates, empty hall lists for 59 venues). Evently forbids fabricated ratings, reviews and verification, so sample data follows strict rules.

### 5.1 Rules

1. Every sample row has `is_sample = true` and a `sample_set_key` (for example `venueiq-demo-2026-11`).
2. API DTOs for sample rows include `isSample: true`. The web UI shows a visible "Sample listing — fictional, for demonstration" badge on cards and detail pages, and the page `<title>`/meta must not present them as real businesses.
3. **No reviews, ratings, "verified", "popular", "available" or testimonials on sample rows.** Do not port the prototype's fictional demo reviews at all. Show "No reviews yet".
4. Sample suppliers **cannot receive booking requests**: the booking create endpoint rejects them with a `409` and a safe error code (for example `sample_listing_not_bookable`). The UI shows the badge and disables the request button with an explanation.
5. Sample rows are excluded from: review summaries, report-eligibility for "bookings", counts shown as marketplace statistics, search ranking boosts. They may appear in search lists after real listings.
6. Sample rows have no real contact details (email, phone, website empty), as in the prototype.
7. Sample images: the prototype's base64 JPEGs were removed from `vendor_demo_seed.json`. Use neutral placeholders until the owner supplies generated or licensed images (D-V4).
8. Sample **venue** gaps (for example a hotel with no hall list) are **not** filled with invented halls. Show "Hall dimensions and seating details on request", exactly as the prototype does.

### 5.2 Controls

- Sample seeding is a separate runner (`seed:samples`) distinct from the real-data runner.
- **Default environment behavior:** sample rows are seeded in development, test and staging. In production they are seeded only if the owner sets an explicit environment flag (name it `EVENTLY_ENABLE_SAMPLE_DATA`, document it in `.env.example` with a placeholder, never in code defaults).
- Provide `seed:samples:remove --set <key>` which deletes only rows with that `sample_set_key`, refuses to delete anything with `is_sample = false`, and prints counts. Writes an audit record when run through the admin API (CLI runs print a log line).
- Provide an admin filter "Sample / Real / All" on the existing admin service-listing and venue pages, so real data entry can proceed alongside samples.
- "Convert demo to real" from the prototype is replaced by: admin deletes the sample set, and the real professional goes through the normal provider application. Do not turn a sample row into a real one by flipping the flag.

---

## 6. Backend modules and API

Add modules under `apps/api/src/modules/` following the existing pattern (`routes.ts`, service, repository, DTO mapper, tests). Register routes under `/api/v1`. Mount in `server.ts` and `app.ts` the same way as existing modules. Update the shared package with request/response schemas first.

### 6.1 `venues` module

**Public**

| Method and path | Purpose |
|---|---|
| `GET /venues` | Search/list |
| `GET /venues/:id` | Detail with visible halls |
| `GET /venues/compare?ids=1,2,3` | 2–3 venues side by side; reject more than 3 |
| `GET /venues/cities` | Distinct cities with counts (for the dropdown and stats) |
| `GET /halls` | Cross-venue hall finder |

`GET /venues` query (all validated, bounded): `q`, `city`, `segment` (corporate/social), `minCapacity` (0–9000), `maxRate` (budget band; unknown-rate venues appear only when no budget is set, matching prototype), `categories[]`, `breakout`, `minRooms` (and `rooms150` convenience), `needRooms`, `sort` (`recommended` | `price` | `capacity` | `rooms`), `page`, `pageSize` (default 15, max 50).

Behavior to preserve:

- Text search over name + city + area, case-insensitive.
- `price` sort puts unknown rates last. `capacity` and `rooms` sort descending.
- `recommended` with `segment=social` sorts by outdoor-space fit (`has_outdoor_space` first) then name; for corporate it uses capacity descending then name. State the rule in code comments.
- Response includes `total`, `page`, `pageSize`, `totalPages`, `items`, and the stats needed for the header strip (venue count, city count).
- Convention-centre case: when `room_data_source = adjacent`, DTO sets `guestRooms: null`, `adjacentHotelRooms`, and the UI shows "No on-site guest rooms".

**Public DTO rules**

- Include `dataConfidence`, `isSample`, hall list (non-duplicate), `hasOutdoorSpace`, `hasBreakoutRooms`, derived display flags.
- **Exclude** internal provenance wording (`source_status_label`, `verification_label`, Cvent cross-check JSON, discrepancy lists, manual-edit flags, internal notes). A single public line "Confirm all specifications with the venue" is enough.
- Photo URL is returned only if `photo_license_status = approved` (default policy D-V3); otherwise `null` and the UI shows the placeholder.

**Merge service (server-side, reused by import and admin edit)** — port the prototype's rules:

1. Source priority: hotel/operator-published > Cvent > unverified profile.
2. For a hall with official evidence (`verification_kind` in `official_chart`, `official_schedule_pending`, has an https `hall_source_url`, not `manually_edited`, not a Cvent record): keep hotel values; fill only blank fields from Cvent and record fields that disagree.
3. Disagreement tolerance: `abs(cvent - hotel) / max(1, abs(hotel)) > 0.055` (5.5 %).
4. For a hall without official evidence: replace guessed values with Cvent values, set `verification_kind = cvent_provisional`, record replaced fields.
5. Hall name matching: lowercase, `&` → `and`, strip non-alphanumerics, collapse spaces; plus an alias table (keep the 15 aliases from the dataset in a seed-data file, not hard-coded).
6. Room count: per property; convention venues never borrow adjoining hotel rooms; mismatch between master and Cvent sets `cvent_rooms_conflict`.
7. If Cvent total meeting area is smaller than its largest hall, set `cvent_meeting_space_inconsistent` and add a data-quality note.
8. Admin edits to rooms, capacity or source clear the matching "verified" flag, set `manually_edited` / `room_data_source = manual`, and write an audit record.

Unit-test these rules with fixtures, including the documented case: Leela Delhi Grand Sapphire official theatre 3,000 vs Cvent 3,600 → official kept, discrepancy flagged on theatre/banquet/ushape/boardroom/reception/height.

**Admin**

| Method and path | Purpose |
|---|---|
| `GET /admin/venues` | Directory with search, data-status filter, sample filter, pagination |
| `POST /admin/venues`, `PATCH /admin/venues/:id` | Create/edit (audited) |
| `POST /admin/venues/:id/halls`, `PATCH /admin/venues/:id/halls/:hallId`, `DELETE ...` | Hall editor (audited; delete only for non-seeded or with confirmation rule decided by owner) |
| `POST /admin/venues/:id/hide`, `/restore` | Moderation, same pattern as service listings |
| `GET /admin/venues/overview` | KPIs: venue count, hall count, verified rooms, Cvent matches, hotel-sourced halls, flagged venues |
| `GET /admin/venues/audit.csv` | Verification audit export |
| `GET /admin/venues/cvent-audit.csv` | Cvent comparison export (columns as in the prototype: Hotel ID, Hotel, City, Room count master, Room count Cvent, mismatch, total meeting space, meeting rooms, largest room, reference, note) |

Admin responses may include internal provenance fields.

### 6.2 `halls` queries
`GET /halls`: `q` (hall, hotel or city), `minTheatre`, `minArea`, `minHeight`, `page`, `pageSize` (default 6, max 50). Area falls back to `length × width` when `area_sqft` is null. Joins to the venue for city and name. Add supporting indexes.

### 6.3 `event-briefs` module

| Method and path | Auth |
|---|---|
| `POST /event-briefs` (idempotency key) | customer |
| `GET /event-briefs`, `GET /event-briefs/:id` | customer, own only |
| `PATCH /event-briefs/:id` | customer, own, draft only |
| `POST /event-briefs/:id/submit`, `/withdraw` | customer, own |
| `GET /admin/event-briefs`, `GET /admin/event-briefs/:id` | admin |
| `POST /admin/event-briefs/:id/status` | admin, audited (statuses decided by owner; start with `new`, `in_review`, `closed`) |

Validation: guests integer ≥ 1 (the prototype requires this), name and city required, date as local date + timezone, shortlist ≤ 3 venues that exist and are visible. Cross-customer access returns 404/403 consistent with bookings. Add negative authorization tests.

The admin register keeps handling status separate from the customer's
`draft`/`submitted`/`withdrawn` lifecycle: submitted briefs start `new`, then
may move to `in_review` or `closed`, and `in_review` may move to `closed`.
Each transition records the prior and next handling status in
`admin_audit_logs` and refreshes the customer's in-app status notification.

### 6.4 Suppliers = Evently professionals and service listings

Do **not** build a second vendor system. Mapping:

| VenueIQ vendor concept | Evently equivalent |
|---|---|
| Vendor registration + Pending/Approved | `provider_applications` + admin approve/reject |
| Vendor profile | `professional_profiles` (+ new optional fields) |
| Service packages with price and unit | `service_listings` (verify pricing fields support "from price" and unit; extend only if missing) |
| Category (corporate/social) | `service_categories.segment` |
| Public visibility Hidden | `moderation_status = hidden` (existing) |
| Reduced placement | Deferred (D-V5) |
| Customer review (stars + text) | Existing `reviews`, **only** for completed bookings |
| "Report this review" | Existing `reports` with target review |
| Admin edit/remove/restore review | Existing admin trust review hide/restore (audited) |
| Verified booking flag | Implicit: Evently reviews are always tied to a completed booking |
| Profile completion score | Computed server-side, informational only |

**Important conflict to respect:** the prototype lets anyone post a review immediately and counts it. Evently allows reviews only after a completed booking. Keep Evently's rule. Do not import the prototype's open-review behavior.

**Keep the prototype's fairness rule:** a real provider is never hidden or down-ranked automatically because the profile is incomplete. Only an admin moderation action changes visibility. The 12-point completion score (name, category, segment, city, contact, email, phone, service areas, description ≥ 40 characters, ≥ 1 service, ≥ 1 portfolio item, ≥ 1 approved photo) is shown to the provider as guidance only. Email/phone/contact must not be exposed in public DTOs unless the existing privacy model already allows it; check `design.md` and `PRD.md`.

Public routes: add `/suppliers` as a segment-aware view over the existing `GET /service-listings` (filters: `segment`, `category`, `city`, `sort`, pagination 8/page). If `/services` already provides this, implement `/suppliers` as a thin, differently-framed page over the same endpoint and ask the owner whether to alias instead of duplicating.

### 6.5 `tools`
- Cost estimator: a pure function in `packages/shared` with Zod input and unit tests, used by the web page (no endpoint needed).

```
rooms   = roomCount × roomRate × nights
food    = guests × fbPerPersonPerDay × days
venue   = venueCostPerDay × days
total   = (rooms + food + venue) × (1 + contingencyPercent/100)
```
  Defaults: guests 300, days 2, nights 1, room rate 8,500, F&B 2,200, venue/AV 250,000, rooms 150, contingency 10 %. Clamp: guests 0–100,000; days and nights 0–365; money fields 0–100,000,000 (venue/day up to 1,000,000,000); rooms 0–100,000; contingency 0–100. Output formatted with `en-IN` grouping and a "before taxes and service charges" note. Include a download (CSV) of the estimate on the client.
- Travel desk: pure client helpers that build the Booking.com and Google Flights URLs, validate check-out after check-in and return after departure, require destination (hotels) and origin + destination (flights), and open with `noopener,noreferrer`. State "External search; Evently does not process or guarantee these bookings." No API key, no dependency, no tracking.

### 6.6 Import/export (`/admin/venues/import`)
- Export: CSV first (zero dependency). The column set must match the prototype's 38-column master so exports/imports round-trip: Hotel ID, Hotel Name, City, Locality, Property Category, Guest Rooms, Room Data Source, Hotel Data Status, Max Event Capacity (Pax), Indicative Room Rate (INR), Breakout Rooms, Venue Summary, Hotel Photo URL, Hall Key, Hall / Space, Length (ft), Width (ft), Height (ft), Area (sq ft), Theatre, Classroom, Banquet, U-Shape, Conference, Boardroom, Cluster, Reception, Floor / Level, Divisibility / Notes, Hall Verification Status, Customer Hall Display, Hall Photo URL, Official Hotel Source URL, Room Inventory Source URL, Hall Source URL, Cvent Venue URL, Cvent Hall URL, Internal Verification Notes.
- One row per hall; a venue with no halls gets one row with blank hall columns.
- Import flow: upload → parse → **validation preview** (adds, updates, errors, no writes) → admin confirms → apply in one transaction → batch record → **undo last import**.
- Rules to keep: never change Hotel ID or Hall Key for existing records; blank cells are ignored on existing rows; `[CLEAR]` clears optional text; `0` clears a numeric field; new hall = existing Hotel ID + blank Hall Key; new venue = blank ID and key with name and city.
- **Security:** limit file size (for example 5 MB), row count and column count; check content type and signature; reject macros/unknown formats; for XLSX limit decompressed size (zip-bomb guard); strip control characters; sanitize text (no HTML stored as markup; React escapes on render); on **export**, neutralize spreadsheet formula injection by prefixing a single quote to any cell that begins with `=`, `+`, `-`, `@`, tab or carriage return; accept only https URLs; admin only; rate limited; audited.
- **XLSX/XLS:** the prototype hand-wrote BIFF/zip readers. Do **not** port that. Phase V7 ships CSV. For XLSX, propose a maintained, MIT-licensed library in a decision record and `dependencies.md` entry (for example `exceljs`) and wait for owner approval. Legacy `.xls` is optional and should be dropped unless the owner insists.
- The prototype's "download whole HTML with embedded edits" (portable master) has no equivalent and is not needed.

---

## 7. Web implementation notes

- Reuse Evently's design system and accessibility rules from `design.md`. Do not copy the prototype's CSS; recreate the look using Evently's tokens. Every new page needs loading, empty, error and unauthorized states, plus keyboard and screen-reader support.
- API client files per module, using the existing same-origin `/api` client with session credentials and CSRF on mutations. No direct third-party calls from the browser except user-clicked outbound links.
- Keep filters and pagination state in the URL query string so pages are shareable and back/forward works.
- Capacity chart: table of hall name, dimensions, area, theatre, classroom, conference/boardroom, U-shape, banquet, reception, cluster; ft/m toggle (multiply by 0.3048, one decimal); show "—" for unknown; "Hall dimensions and seating details on request" when a venue has no visible halls; "confirm with venue" notice when the hall data is Cvent-sourced or has discrepancies (derive from DTO flag, do not expose raw internals).
- Indian number formatting (`en-IN`), INR symbol, "Rate on request" for null rate, "On request" for capacity 0/null.
- Compare page: rows for city, category, guest rooms, event capacity, rate, breakout, hall count, confidence. The "Compare" checkbox state lives in the URL or session storage; the fourth selection shows a clear message.
- Share component: WhatsApp (`wa.me`), X, Facebook sharer and LinkedIn sharer (these two need an absolute public URL), copy link/caption, native `navigator.share` when available. Instagram and YouTube only copy a caption. Build absolute URLs from `APP_ORIGIN`-derived config, not from user input.
- Escape all rendered text (React does by default). Never use `dangerouslySetInnerHTML` with data from the database. Validate external URLs as https before rendering links; add `rel="noopener noreferrer"`.
- SEO: the prototype set `noindex,nofollow`. Keep `noindex` on sample-heavy pages until the owner decides. Do not add analytics or third-party scripts.

---

## 8. Cross-cutting synchronization checklist

| Concern | Requirement |
|---|---|
| Auth | New customer/admin routes use existing session + CSRF + role middleware. Public venue/hall routes need no login but are rate limited. |
| Roles | No new role. Admin-managed venues (hotels have no accounts). A future hotel-manager role is out of scope. |
| Notifications | Reuse `notifications` for submitted briefs (admins) and brief status changes (customer). |
| Reports | Extend report target types (`venue`, `venue_hall`); reuse admin queue and audit. |
| Audit | Every admin mutation in 6.1, 6.3, 6.6 writes `admin_audit_logs`. |
| Errors | Use Evently's safe error envelope; no stack traces or private rows. |
| Migrations | Continue numbering after `0011`; one migration per phase; no destructive changes to existing tables; additive columns nullable or defaulted. |
| Contracts | New Zod schemas live in `packages/shared/src/`; routes and clients import them; no duplicate type definitions. |
| Email | No new email. Do not email hotels. If brief notifications by email are wanted later, use the existing provider adapter after the owner picks a provider. |
| Cost | No new paid service. Photos/media storage is deferred (D-V4). |
| Docs | Update `PHASE_PLAN.md` (add the V-phases), `README.md` route list, `dependencies.md`, and add `docs/decisions/` records for D-V1..D-V6. |
| Tests | Unit (transform, merge rules, estimator, URL builders), route tests with negative authorization, component tests for each new page, and E2E specs for the main journeys. Write them; do not run DB-touching suites without approval. |

---

## 9. Phases (stop after each one and wait for approval)

### Phase V0 — Read-only reconnaissance and decisions (no code, no DB)
- Read all specs and the current schema, routes, `App.tsx`, shared contracts, categories seed.
- Produce a gap report: current taxonomy vs VenueIQ categories, current listing pricing fields vs VenueIQ packages, current navigation, existing admin landing page.
- Draft decision records D-V1..D-V6 (section 10) with a recommendation each.
- **Exit:** owner answers decisions and approves V1.

### Phase V1 — Schema, contracts, transform (no DB applied)
- Migrations `0012+` for venues, halls, event briefs, import batches, supplier extensions, sample flags.
- Shared Zod schemas and types.
- Seed transform module and unit tests asserting section 4.1 counts against the real JSON.
- **Exit:** type check, lint, unit tests pass locally; migration SQL reviewed by owner. Report the exact command the owner should run against an approved isolated DB.

### Phase V2 — Venue and hall read APIs plus public pages
- `GET /venues`, `/venues/:id`, `/venues/cities`, `/halls`, `/venues/compare`.
- Pages: `/plan`, `/venues`, `/venues/:id`, `/halls`, `/compare`.
- Component tests; route tests (needs DB for integration tests: write them, do not run).
- **Exit:** owner runs seed + integration against an approved isolated DB and confirms counts.

### Phase V3 — Tools
- `/tools/cost-estimator`, `/tools/travel`, share component on venue pages.
- Pure unit tests; component tests.

### Phase V4 — Event briefs
- `event_briefs` module, customer pages, admin register `/admin/event-briefs`, admin notification.
- Negative authorization and idempotency tests.

### Phase V5 — Supplier unification and sample data
- Category segment mapping, profile fields, portfolio items, `/suppliers`, `/suppliers/:id`, `/professional/portfolio`, `/professional/reviews`.
- Sample-data seeder, remover, badges, booking-block for sample rows, admin sample filter.
- Tests proving sample rows never produce ratings, are not bookable, and never affect review summaries.

### Phase V6 — Admin venue management
- `/admin/venues` directory, detail, hall editor, hide/restore, overview, verification audit CSV, Cvent audit CSV and page.
- Merge service wired into admin edits; audit records; "manual edit clears verified".

### Phase V7 — Import/export
- CSV export and import with preview, batch record and undo. XLSX only after approval of the dependency decision.
- Security tests: oversize file, bad content type, formula-injection export, malformed rows.

### Phase V8 — Synchronization hardening and verification
- Cross-module consistency review (auth, audit, notifications, reports, contracts).
- Targeted Playwright journeys: search → detail → compare; hall finder; estimator; brief create/submit; admin edit venue; CSV import/undo; sample listing not bookable.
- Reconcile `PHASE_PLAN.md`, `README.md`, `dependencies.md`. Produce a final "what is implemented vs verified vs not verified" report.

### Phase V9 — Optional
- **Status: closed; explicitly deferred by decision and product scope.**
- Provider gallery/photo uploads remain deferred (D-V4); use neutral placeholders only.
- Social promotions with moderation remain deferred; no upload or moderation workflow is introduced.
- "Reduced" supplier placement remains excluded (D-V5); use existing visible/hidden moderation only.
- Supplier/admin quotations remain deferred pending product design.
- No V9 migration is required. No new schema or third-party dependency is introduced.

---

## 10. Decisions the owner must make (ask; do not guess)

| ID | Question | Recommended default |
|---|---|---|
| D-V1 | Alias `/suppliers` to existing `/services`, or keep a separate segment-aware page? | Thin separate page over the same endpoint |
| D-V2 | Public venue pages visible to anonymous users? | Yes (as in the prototype), `noindex` until reviewed |
| D-V3 | Show hot-linked hotel photos? The prototype notes "license and remote availability to confirm". | Default to placeholders; show only rows marked `approved`; owner reviews licences |
| D-V4 | Media storage for supplier photos and sample images (object storage adds cost and infrastructure) | Defer; placeholders now; decide before V9 |
| D-V5 | Keep VenueIQ's "Reduced" placement for suppliers? | No; use existing hidden/visible only |
| D-V6 | Brand/name of the venue section inside Evently (VenueIQ name retained or not) | Use Evently naming ("Venues") |
| D-V7 | Allow sample data in production? | Off by default; only via explicit env flag |
| D-V8 | XLSX support library | Ship CSV first; evaluate one MIT library |
| D-V9 | Cvent-derived data retention: its terms may restrict reuse | Owner confirms terms; keep `source_system` so it can be removed |

---

## 11. Acceptance criteria for the whole integration

1. All features in section 2 exist on their own routes, or are explicitly marked deferred/excluded with a reason.
2. All venue/hall/brief/supplier data lives in PostgreSQL; no `localStorage` is used for domain data.
3. Seed produces the counts in 4.1; sample seeding and removal work as in section 5.
4. Public DTOs never leak internal provenance, Cvent cross-check JSON, admin notes or sample-set keys.
5. No fabricated ratings, reviews, verification, availability or popularity anywhere, including sample data.
6. Sample suppliers are labelled, not bookable, excluded from review summaries.
7. Every new route has validation, authorization, and negative tests; every admin write is audited.
8. Existing Evently features (auth, onboarding, listings, bookings, messaging, reviews, trust) still pass their existing checks.
9. The final report states exactly which tests were run, which were not, which migrations were applied by the owner, and what remains before production (security review, backup restore rehearsal, monitoring, legal and licence review of third-party data and photos, cost review).

---

## 12. Known issues in the VenueIQ prototype (do not port these)

- Open admin with no authentication.
- All state in the browser; edits never reach other users.
- Enquiries, quotations, billing, availability are placeholders only.
- Reviews can be posted by anyone and count immediately; fictional demo reviews exist.
- Hot-linked photos from hotel CDNs and press sites with unreviewed licences.
- Base64 vendor images in `localStorage`.
- Hand-written XLS/XLSX readers and writers.
- Runtime regex for "outdoor fit" and runtime merge of Cvent data on every page load (move to seed/import time).
- Customer-facing text built by `innerHTML` templates (use React rendering).
