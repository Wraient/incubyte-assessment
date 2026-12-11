# Spec — Event Ticket Booking System

Bee workflow: FEATURE / HIGH risk / greenfield. Spec confirmed by developer.
Process note: Bee SDD defaults to code-first per slice. Developer-approved
override for this assessment: failing test first (TDD) per slice.
Artifacts: context `.claude/bee-context.local.md`, design `.claude/DESIGN.md`,
architecture `.claude/bee-architecture.local.md`.

## Problem

Incubyte take-home assessment. Build a full-stack event ticket booking
system that proves craft: spec-first thinking, TDD, clean modular code,
concurrency safety, auditability, CI/CD and live deployment.
Deadline: 13 Dec, 10 PM IST.

## Users

- Visitor: browses and searches upcoming events.
- Registered user: books tickets, views and cancels own bookings.
- Admin (seeded from env): creates, edits, deletes events, adds seats.

## In scope

- JWT register/login. Admin seeded from `ADMIN_EMAIL`/`ADMIN_PASSWORD` (D1).
- Events: list upcoming, search/filter, admin CRUD, add seats.
- Bookings: book with atomic seat decrement, cancel, my bookings.
- Price auditability: append-only price history + signed snapshot (D4).
- React SPA: auth, events, booking dialog, my bookings, admin screens.
- CI on GitHub Actions. Live deploy on Vercel + Neon Postgres.

## Out of scope (v1, D3)

Payments, seat holds with TTL, idempotency keys, email verification,
password reset, generic audit-log table. Each has a noted extension point.

## Decisions (developer-approved)

- D1 Admin seeded from env at startup, idempotent. No self-service admin.
- D2 Delete of an event with any bookings (confirmed or cancelled) returns 409 `has_bookings`, preserving the audit trail.
- D3 No holds/payments/idempotency in v1.
- D4 Price proof: server-side derivation + `event_price_history` +
  booking `priceHistoryId` + snapshot + HMAC signature with key version.
- Concurrency: one conditional atomic UPDATE inside the booking transaction.
- Money is integer cents. Error shape is `{ "error": { "code", "message" } }`.

## API contract

| Endpoint | Who | Success | Key failures |
|---|---|---|---|
| POST /api/auth/register | public | 201 + token | 400 validation, 409 email_taken |
| POST /api/auth/login | public | 200 + token | 401 invalid_credentials |
| GET /api/events | public | 200 upcoming, soonest first | — |
| GET /api/events/search | public | 200 filtered list | 400 invalid filter |
| POST /api/events | admin | 201 event | 403, 409 code_taken |
| PUT /api/events/:id | admin | 200 event | 403, 404, 409 code_taken |
| DELETE /api/events/:id | admin | 200 | 403, 404, 409 has_bookings (any bookings) |
| POST /api/events/:id/book | user | 201 booking | 400 invalid_tickets, 409 sold_out, 409 already_started |
| POST /api/events/:id/add-seats | admin | 200 event | 400, 403, 404 |
| GET /api/bookings/me | user | 200 own bookings | 401 |
| POST /api/bookings/:id/cancel | owner | 200 booking | 403 not_owner, 404, 409 already_cancelled, 409 already_started |

Search filters: name, venue, category, date range, price range (cents).

## Data model

- `users`: id PK, email UNIQUE (lowercased), passwordHash, role user|admin, createdAt.
- `events`: id PK, code UNIQUE, name, venue, category, startsAt timestamptz UTC,
  priceCents int CHECK >= 0 (current-price fast-read copy), capacity int,
  seatsAvailable int CHECK >= 0 and <= capacity, createdBy FK users, createdAt.
  Indexes: startsAt, category.
- `event_price_history`: id PK, eventId FK, priceCents int CHECK >= 0,
  effectiveFrom, effectiveTo (null = current), changedBy FK users, createdAt.
  Partial unique index: one current row per event. Append-only by port design.
- `bookings`: id PK, userId FK, eventId FK RESTRICT,
  priceHistoryId FK RESTRICT, tickets int CHECK > 0,
  unitPriceCents snapshot, totalCents CHECK = tickets * unitPriceCents,
  status confirmed|cancelled, snapshotHmac, signingKeyVersion, createdAt.
  Indexes: (userId, createdAt), (eventId, status).

Rule split: Postgres enforces invariants (unique, checks, FKs).
Services enforce time/ownership rules inside transactions.

## Architecture summary

Modular ports-and-adapters per backend module
(auth, events, bookings): route → controller → service → port → Prisma adapter.
Cross-module calls go through ports only (e.g. Bookings calls
EventsPort.tryDecrementSeats and getCurrentPriceHistory).
Frontend features call only `lib/api-client`. Full detail in
`.claude/bee-architecture.local.md` (local) and README later.

## Slices (Bee slice loop — one slice at a time, TDD red→green→refactor)

### Slice 1 — Walking skeleton
- [x] Repo layout: `server/` (Express+TS, exported app), `web/` (Vite React),
      root `api/index.ts` Vercel function entry, root `vercel.json`
- [x] `GET /api/health` returns 200 `{ ok: true }` (failing test first)
- [x] Web shell loads and shows app title
- [x] GitHub Actions CI runs server tests on push
- [x] Vercel production deployment is green

### Slice 2 — Auth
- [x] Register hashes password, rejects duplicate email with 409 `email_taken`
- [x] Login returns JWT; wrong credentials return generic 401
- [x] Admin seeded from env at startup; second run is a no-op
- [x] Registering with the admin email fails as duplicate

### Slice 3 — Events admin CRUD + search
- [x] Admin-only create/update/delete; non-admin gets 403
- [x] Duplicate event code rejected with 409 `code_taken` on create and update
- [x] Price create/change appends `event_price_history` in same transaction
- [x] Update cannot set seatsAvailable below already-sold tickets (409)
- [x] Public upcoming list + search by name/venue/category/date/price

### Slice 4 — Booking core
- [x] Book derives price server-side in transaction; client price ignored
- [x] Atomic conditional seat decrement; invalid tickets leave seats unchanged
- [x] Sold out → 409 `sold_out`; past start → 409 `already_started`
- [x] Booking stores priceHistoryId, snapshot, HMAC; totals are exact cents
- [x] Concurrency test: two bookings race for last seat, exactly one succeeds

### Slice 5 — Cancel, my bookings, delete guard
- [x] Only owner can cancel (`not_owner` 403); only before event starts
- [x] Cancel returns seats exactly once; second cancel → 409 `already_cancelled`
- [x] Delete event with any bookings (confirmed or cancelled) → 409 `has_bookings`
- [x] Audit check: direct DB edit of booking price fails HMAC verification

### Slice 6 — Frontend
- [x] Login/register pages wired to API with mapped error messages
- [x] Events list with search/filter; Book disabled with reason when sold out/started
- [x] Booking dialog with stepper and live total; success refreshes seats
- [x] My Bookings page with Cancel; admin screens for event CRUD + add seats
- [x] Responsive pass on mobile viewport; loading/empty/error states everywhere

### Slice 7 — Hardening and submission
- [x] Coverage report committed; all tests green in CI
- [x] Live demo seeded with example events; README with setup, screenshots,
      architecture, decisions, and "My AI Usage" section
- [x] `prompts/` contains raw unedited AI exports for every session used
- [x] Final check: fresh clone installs, migrates, seeds, runs by README steps

## Testing strategy

Unit tests per service with fake ports and fake clock. Integration tests
with Supertest against a real Postgres (local Docker / Neon branch).
One explicit concurrency test for the last-seat race. Frontend tests for
disabled-Book rules. Each slice: failing test commit, passing commit,
refactor commit when needed. Small commits, conventional messages.

## Risks

- Vercel serverless + Prisma pooling: use pooled runtime URL, direct URL
  for migrations only. One Prisma client per function instance.
- Neon free tier scales to zero: first request after idle can be slow.
  Note this in README.
- Deadline: slices shipped in order; Slice 6 design polish is the flex scope.
