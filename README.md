# Stubly — Event Ticket Booking System

A full-stack event ticket booking system built spec-first and test-first
for the Incubyte Software Craftsperson assessment: JWT auth, searchable
events, atomic booking under concurrency, cancellable bookings, admin
event management, and an auditable price history.

**Live demo:** https://incubyte-assessment-rushikeshwastaken-7067s-projects.vercel.app

Throwaway demo account (register your own instead if you prefer):
`demo-reviewer@example.com` / `DemoPass123!` — it owns one demo booking.
Admin screens need the seeded admin account; see Setup.

![Events](docs/screenshots/events.png)

![Booking dialog](docs/screenshots/booking-dialog.png)

![Confirmed ticket](docs/screenshots/ticket.png)

![My tickets](docs/screenshots/my-bookings.png)

## Stack

- **Web:** Vite + React + Tailwind SPA, React Router and TanStack Query.
- **API:** Express + TypeScript, exported as a Vercel serverless function
  (`api/index.ts`). No long-running server in production.
- **Database:** Postgres (Neon, attached via the Vercel Marketplace)
  through Prisma. Pooled URL at runtime, direct URL for migrations.
- **Tests:** Vitest unit tests with fake ports and a fake clock, Supertest
  integration tests against a real Postgres, React Testing Library for
  the key UI rules. GitHub Actions runs everything on push.

Note: the Neon free tier scales to zero after about five idle minutes,
so the first request after a quiet period can take a few seconds.

## Architecture

Ports-and-adapters per backend module (`auth`, `events`, `bookings`):

```
route -> controller -> service -> port (interface) -> Prisma adapter
```

Rules live in services. Postgres enforces invariants (unique codes and
emails, check constraints, foreign keys). Cross-module calls go through
ports only — bookings never touch the events tables directly. The web
app talks to the API through one typed client (`lib/api-client`).
Full spec: [docs/specs/event-ticket-booking-spec.md](docs/specs/event-ticket-booking-spec.md).

Key decisions (also in the spec):

- **D1 Admin seeded from env** at startup, idempotently. No self-service
  admin, and nobody can squat the admin email before first deploy.
- **D2 Deleting an event with any bookings returns 409 `has_bookings`.**
  Nobody silently loses tickets; the audit trail stays intact.
- **D3 No payments, seat holds, or idempotency keys in v1.** The brief
  does not need them; each slots into the booking module later.
- **D4 Price proof.** Prices live in an append-only `event_price_history`.
  Each booking stores the history row id, a unit/total snapshot in
  integer cents, and an HMAC signature with a key version. Editing a
  stored booking price directly in the database fails verification —
  there is a test for exactly that.

**Concurrency.** Booking is one transaction with one conditional atomic
update: `UPDATE events SET seats = seats - n WHERE id = ? AND seats >= n`.
If the count is zero the booking fails with 409 `sold_out` and no seat
changes. There is no read-then-write gap for two buyers to race through.
A test races two bookings for the last seat; exactly one succeeds.
Cancel uses the same pattern (`WHERE status = 'confirmed'`), so seats
come back exactly once.

## Setup

Prerequisites: Node >= 20 and a Postgres database (or Docker).

```bash
npm install
cp .env.example .env   # fill in the values below
```

| Variable | Meaning |
|---|---|
| `DATABASE_URL` | Pooled Postgres URL used at runtime |
| `DIRECT_URL` | Direct Postgres URL used for migrations |
| `JWT_SECRET` | At least 32 chars; signs login tokens |
| `BOOKING_SIGNING_SECRET` | At least 32 chars; HMAC key for booking snapshots |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | Seeded admin, set both or neither |
| `TEST_DATABASE_URL` | Separate test database for integration tests |

Apply migrations, start the admin seed once (the server seeds the admin
on boot), then seed demo events and run everything:

```bash
cd server && npx prisma migrate deploy
npm run dev:server   # http://localhost:3001 — seeds the admin on first boot
cd server && npm run db:seed   # demo events; run after the admin exists
npm run dev:web      # http://localhost:5173, proxies /api to the server
```

On Vercel all of these variables are project env vars; the build runs
`npm run build` plus `prisma generate` (see `vercel.json`).

## API

Errors always look like `{ "error": { "code": "...", "message": "..." } }`.
Money is integer cents.

| Endpoint | Who | Notes |
|---|---|---|
| `POST /api/auth/register` | public | 201 + token; 409 `email_taken` |
| `POST /api/auth/login` | public | 200 + token; generic 401 |
| `GET /api/events` | public | Upcoming events, soonest first |
| `GET /api/events/search` | public | name, venue, category, date and price filters |
| `POST /api/events` | admin | 201; 409 `code_taken` |
| `PUT /api/events/:id` | admin | Price edits append price history |
| `DELETE /api/events/:id` | admin | 409 `has_bookings` when bookings exist |
| `POST /api/events/:id/book` | user | `{tickets}`; 409 `sold_out` / `already_started` |
| `POST /api/events/:id/add-seats` | admin | `{seats}` |
| `GET /api/bookings/me` | user | Own bookings with event summary |
| `POST /api/bookings/:id/cancel` | owner | 403 `not_owner`, 409 `already_cancelled` |

## Tests

```bash
npm test --workspace=server   # 69 tests; needs TEST_DATABASE_URL
npm test --workspace=web      # 7 tests
```

Original assessment coverage report: [docs/test-report.md](docs/test-report.md).
CI (`.github/workflows/ci.yml`) runs unit and integration tests against
a Postgres service container, then builds server and web on every push.

## My AI Usage

Tools: Muse Ember 1.1 (main build/review session) and Claude Code
(early planning runs), both through T3 Code. Incubyte's own Bee plugin
(`/bee:sdd`) drove the spec-first workflow per slice.

The later UI redesign used Codex for the booking flow and browser checks, image generation for event artwork, and Muse Ember 1.1 for database optimization.

How I used them:

- **Decisions stayed mine.** The admin-from-env choice, blocking event
  deletion with 409, and leaving holds/payments/idempotency out of v1
  were my calls, argued before any code. The brief's gaps (overselling
  under concurrency, price at booking time, event deletion) went into
  the spec as decisions D1–D4 first.
- **AI wrote tests and code slice by slice; I reviewed each diff.**
  Every slice follows red (failing test commit) → green → refactor,
  with a `Co-authored-by: Muse-Code` trailer on AI-assisted commits.
  One deliberate override: Bee defaults to code-first per slice, but
  the assessment requires failing tests first, so I ran Bee for spec
  and architecture, then TDD by hand.
- **AI was used for setup grunt work** — Vercel project and Neon
  database provisioning in the browser, CI wiring, seed data, and
  screenshots. Secrets (database URLs, signing keys) were set in
  Vercel directly and masked in terminal output.
- **Reviews:** a separate council review pass per slice produced fixes
  such as the event summary on My Bookings and, late in the build, a
  price-history timestamp race found by CI and fixed at the pivot
  between the closing and opening history rows.

Reflection: the AI was fastest at boilerplate, test scaffolding, and
second opinions on races. It was wrong-footed twice — proposing
idempotency keys and seat holds the brief never asked for — and the
useful habit was asking "what does the brief actually require?" before
accepting any design. The craft-round risk is real: I kept commits
small so every line stays explainable.

Raw, unedited session exports are in [`prompts/`](prompts/), as the
brief requires. Database URLs and signing secrets were masked in
terminal output at the source, so the exports contain no live
credentials.
