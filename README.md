# Stubly — Event Ticket Booking System

Stubly is a full-stack app for browsing events and booking tickets. It was
built spec-first and test-first for the Incubyte Software Craftsperson
assessment.

People can browse and search upcoming events, book tickets, and cancel
bookings. Admins can create, edit and delete events and add seats. Under
the hood, booking is safe when many people buy at once, and every booking
records a tamper-evident copy of the price paid.

**Live demo:** https://incubyte.wraient.com

Demo account (or register your own): `demo-reviewer@example.com` /
`DemoPass123!`. It already owns two bookings.

| Desktop | Mobile |
|---|---|
| ![Events on desktop](docs/screenshots/desktop/events.png) | ![Events on mobile](docs/screenshots/mobile/events.png) |
| ![Booking dialog on desktop](docs/screenshots/desktop/booking-dialog.png) | ![Booking dialog on mobile](docs/screenshots/mobile/booking-dialog.png) |
| ![Ticket on desktop](docs/screenshots/desktop/ticket.png) | ![Ticket on mobile](docs/screenshots/mobile/ticket.png) |
| ![My tickets on desktop](docs/screenshots/desktop/my-bookings.png) | ![My tickets on mobile](docs/screenshots/mobile/my-bookings.png) |
| ![Log in with password shown](docs/screenshots/desktop/login.png) | ![Logout confirmation](docs/screenshots/mobile/logout.png) |

## Contents

- [How it works](#how-it-works)
- [Stack](#stack)
- [Backend design](#backend-design)
- [Key decisions](#key-decisions)
- [Run it locally](#run-it-locally)
- [API](#api)
- [Tests](#tests)
- [Project structure](#project-structure)
- [My AI Usage](#my-ai-usage)

## How it works

```mermaid
flowchart LR
    user(["Browser<br/>React SPA"])
    dns["Cloudflare DNS<br/>incubyte.wraient.com"]
    subgraph vercel["Vercel (Singapore region)"]
        cdn["Edge CDN<br/>static SPA build"]
        fn["Serverless function<br/>Express API: api/index.ts"]
    end
    db[("Neon Postgres<br/>Prisma ORM")]
    ci["GitHub Actions<br/>tests + builds"]

    user -- "1. resolve name" --> dns
    user -- "2. HTML, JS, CSS, images" --> cdn
    user -- "3. /api/* with JWT" --> fn
    fn -- "SQL in transactions" --> db
    ci -. "every push" .-> vercel
```

1. Cloudflare only answers DNS for `incubyte.wraient.com`. The browser
   talks to Vercel directly.
2. Vercel serves the built React app from its CDN. Hashed JS/CSS files are
   cached for a year; the HTML is always revalidated so deploys show up at
   once.
3. Every `/api/*` request runs the same Express app inside one Vercel
   serverless function, which talks to Neon Postgres in the same region.
   `GET /api/events` is also edge-cached for 15 seconds.

A booking from click to ticket:

```mermaid
sequenceDiagram
    actor U as User
    participant W as React app
    participant A as Express API
    participant S as BookingsService
    participant D as Postgres

    U->>W: Choose 2 tickets, Confirm booking
    W->>A: POST /api/events/:id/book {tickets: 2} + Bearer JWT
    A->>A: requireAuth checks the token
    A->>S: book(userId, eventId, 2)
    S->>D: BEGIN
    S->>D: UPDATE events SET seats = seats - 2<br/>WHERE id = ? AND seats >= 2 AND startsAt > now
    alt one row updated
        S->>D: INSERT booking (price snapshot + HMAC signature)
        S->>D: COMMIT
        A-->>W: 201 booking
        W-->>U: Ticket page with event details
    else no row updated
        S->>D: ROLLBACK
        A-->>W: 409 sold_out or already_started
        W-->>U: Clear error, seats unchanged
    end
```

The seat check and the seat decrement are one SQL statement, so two people
cannot both buy the last seat. A test races two bookings for one seat and
checks that exactly one wins.

## Stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | React 18, Vite, Tailwind CSS 4, React Router, TanStack Query | Required by the brief; TanStack Query caches the catalogue so pages open instantly |
| Backend | Node.js, TypeScript, Express | Required by the brief; small and easy to test |
| Database | PostgreSQL (Neon) through Prisma | Real transactions and constraints for seat counts and unique codes |
| Auth | JWT (HS256) with bcrypt password hashes | Token auth as the brief asks; stateless on serverless |
| Hosting | Vercel (SPA + serverless API), Cloudflare DNS | One deploy for both halves; custom subdomain |
| Tests | Vitest, Supertest, React Testing Library | Fast unit tests plus integration tests against real Postgres |
| CI | GitHub Actions with a Postgres service container | Runs every test and both builds on each push |

## Backend design

Each backend module (`auth`, `events`, `bookings`) uses ports and adapters:
business rules live in a service that only knows about interfaces, and the
Prisma code that talks to the database sits behind those interfaces.

```mermaid
flowchart TB
    subgraph http["HTTP layer"]
        routes["Express routes<br/>validate input with zod"]
        mw["Auth middleware<br/>requireAuth, requireAdmin"]
    end
    subgraph core["Business rules (no database code)"]
        auth["AuthService"]
        events["EventsService"]
        bookings["BookingsService"]
    end
    subgraph ports["Ports (interfaces)"]
        p1["UserRepository<br/>PasswordHasher<br/>TokenSigner"]
        p2["EventRepository"]
        p3["BookingRepository<br/>BookingSigner<br/>Clock"]
    end
    subgraph adapters["Adapters"]
        a1["Prisma repositories"]
        a2["bcrypt, JWT, HMAC"]
    end
    db[("Postgres")]

    routes --> mw --> core
    auth --> p1
    events --> p2
    bookings --> p3
    p1 & p2 & p3 --> a1 & a2
    a1 --> db
```

- **Services hold the rules** (ticket count limits, no past events, only
  the owner can cancel). Unit tests run them with fake repositories and a
  fake clock, so they are fast and need no database.
- **Postgres enforces the invariants too:** unique event codes and
  emails, check constraints on seats and prices, and foreign keys.
- **`composition.ts`** wires real adapters into the services in one place.
  Tests swap in fakes there.
- **Seats and bookings change together.** The bookings repository
  decrements seats and inserts the booking in one transaction, so the
  seat count can never drift from the bookings that exist.

Data model:

```mermaid
erDiagram
    USER ||--o{ BOOKING : makes
    USER ||--o{ EVENT : creates
    EVENT ||--o{ BOOKING : has
    EVENT ||--o{ EVENT_PRICE_HISTORY : "priced by"
    EVENT_PRICE_HISTORY ||--o{ BOOKING : "price used"
    USER {
        uuid id
        string email "unique"
        string passwordHash
        enum role "user or admin"
    }
    EVENT {
        uuid id
        string code "unique"
        string name
        string venue
        string category
        timestamptz startsAt
        int priceCents
        int seatsAvailable
    }
    EVENT_PRICE_HISTORY {
        uuid id
        int priceCents
        timestamptz effectiveFrom
        timestamptz effectiveTo
    }
    BOOKING {
        uuid id
        int tickets
        int unitPriceCents
        int totalCents
        enum status "confirmed or cancelled"
        string snapshotHmac
        timestamptz createdAt
    }
```

Money is always stored as integer cents.

## Key decisions

These were settled in the spec ([docs/specs/event-ticket-booking-spec.md](docs/specs/event-ticket-booking-spec.md))
before any code was written.

- **Browsing events needs no login.** The brief lists `GET /api/events`
  and `GET /api/events/search` under protected routes. I made them public
  on purpose: visitors can see what is on before creating an account,
  which is how real ticketing sites work. Everything that changes data
  (booking, cancelling, all admin actions) still requires a valid JWT.
- **D1 — The admin is seeded from environment variables** on startup.
  There is no self-service admin signup, so nobody can claim the admin
  email first.
- **D2 — An event with bookings cannot be deleted** (409 `has_bookings`).
  Nobody silently loses a ticket, and the history stays intact.
- **D3 — No payments, seat holds or idempotency keys.** The brief does not
  ask for them, and each could be added inside the bookings module later.
- **D4 — Price proof.** Every price change appends a row to
  `event_price_history`. A booking stores which price row it used, the
  unit and total price, and an HMAC signature over that snapshot. If
  someone edits a stored booking price directly in the database,
  verification fails, and a test checks exactly that.
- **Cancellation** uses the same single-statement pattern as booking
  (`WHERE status = 'confirmed'`), so seats come back exactly once even if
  two cancel requests arrive together.

## Run it locally

You need Node.js 20 or newer and a Postgres database. Docker is the
quickest way to get one.

```bash
git clone https://github.com/Wraient/incubyte-assessment.git
cd incubyte-assessment
npm install

# 1. Start a local Postgres
docker run -d --name stubly-db -e POSTGRES_USER=dev -e POSTGRES_PASSWORD=dev \
  -e POSTGRES_DB=stubly -p 5432:5432 postgres:16-alpine

# 2. Configure the server
cp .env.example .env
```

Fill in `.env`:

| Variable | What to put |
|---|---|
| `DATABASE_URL` | `postgresql://dev:dev@localhost:5432/stubly` |
| `DIRECT_URL` | Same as `DATABASE_URL` locally (on Neon: the non-pooled URL, used for migrations) |
| `JWT_SECRET` | Any random string of 32+ characters (`openssl rand -hex 32`) |
| `BOOKING_SIGNING_SECRET` | Another random string of 32+ characters |
| `ADMIN_EMAIL` / `ADMIN_PASSWORD` | The admin account to create on first start |
| `TEST_DATABASE_URL` | A separate database for integration tests |
| `PORT` | API port, default `3001` |

```bash
# 3. Create the tables
cd server && npx prisma migrate deploy && cd ..

# 4. Start the API (creates the admin on first boot)
npm run dev:server            # http://localhost:3001

# 5. In a second terminal: add demo events, then start the web app
npm run db:seed --workspace=server
npm run dev:web               # http://localhost:5173, proxies /api to :3001
```

Log in with your `ADMIN_EMAIL` to see the Admin page.

**Deploying:** Vercel builds with `vercel.json` (`npm run build` plus
`prisma generate`). Set the same variables as Vercel environment
variables and run `npx prisma migrate deploy` against the production
database once per schema change.

## API

Errors always have the shape `{ "error": { "code": "...", "message": "..." } }`.

| Endpoint | Who | Notes |
|---|---|---|
| `POST /api/auth/register` | public | 201 + token; 409 `email_taken` |
| `POST /api/auth/login` | public | 200 + token; generic 401 so emails cannot be probed |
| `GET /api/events` | public | Upcoming events, soonest first |
| `GET /api/events/search` | public | Filter by name, venue, category, date range, price range |
| `POST /api/events` | admin | 201; 409 `code_taken` for a duplicate event code |
| `PUT /api/events/:id` | admin | Price changes append to price history |
| `DELETE /api/events/:id` | admin | 409 `has_bookings` when bookings exist |
| `POST /api/events/:id/book` | user | Body `{ "tickets": 2 }`; 409 `sold_out` / `already_started` |
| `POST /api/events/:id/add-seats` | admin | Body `{ "seats": 50 }` |
| `GET /api/bookings/me` | user | Your bookings with an event summary |
| `POST /api/bookings/:id/cancel` | owner | 403 `not_owner`, 409 `already_cancelled` / `already_started` |

## Tests

79 tests in total: 69 on the server, 10 on the web app. The full report,
with coverage, is in [docs/test-report.md](docs/test-report.md).

```bash
npm test --workspace=server   # needs TEST_DATABASE_URL pointing at a Postgres
npm test --workspace=web
```

- **Unit tests** check each service's rules with fake repositories and a
  fake clock.
- **Integration tests** call every endpoint over HTTP (Supertest) against
  a real Postgres, including race tests for the last seat and for double
  cancels.
- **UI tests** cover the Book button rules, the booking dialog, the
  show-password toggle and the logout confirmation.

Server line coverage is 79% overall and 91% excluding startup scripts.
The commit history shows the red-green-refactor loop: a `test:` commit
with failing tests lands before each `feat:` commit for the backend.

## Project structure

```
api/index.ts            Vercel entry: runs the Express app as one function
server/
  prisma/               Schema, migrations, demo seed
  src/
    app.ts              Express app: routes, error handler
    composition.ts      Wires adapters into services
    modules/
      auth/             Register, login, JWT, admin seed
      events/           Event CRUD, search, add seats, price history
      bookings/         Book, cancel, list mine, HMAC signer
    shared/             Errors, clock
  test/                 Unit and integration tests, by module
web/
  src/
    features/           Pages: events, auth, bookings, admin
    components/         Shared UI pieces
    lib/                Typed API client, auth store, query cache
  test/                 UI tests
docs/                   Spec, test report, screenshots
prompts/                AI session history (see below)
.github/workflows/      CI pipeline
```

## My AI Usage

### Tools

| Tool | Used for |
|---|---|
| **T3 Code** | The workspace that ran every AI session below and kept the full thread history |
| **Muse Ember 1.1** (Muse Code) | Main build: spec with Incubyte's Bee plugin, the TDD slices, Vercel and Neon setup, review fixes |
| **Claude Code** (Claude Opus 5.5) | Finishing work: custom subdomain, desktop layout fixes, speed measurement and caching, show-password and logout confirmation, final tests, this README |
| **Codex** | The "Stubly" UI redesign: booking flow, ticket reveal, browser checks |
| **DeepSeek V4.1 Flash, Muse Spark** (via OpenCode) | Independent "council" reviews of each backend slice |
| **Image generation** | Event artwork |

### How I used them

- **I made the decisions; the AI argued them with me first.** Public
  browsing, the admin-from-env setup, blocking deletes of booked events,
  and leaving out payments and seat holds were my calls. The brief's gaps
  (overselling under load, price at booking time, deleting booked events)
  went into the spec as decisions before any code.
- **Tests first, one slice at a time.** For each backend slice the AI
  wrote failing tests from the spec, I checked they failed for the right
  reason, then the implementation followed. Bee's default is code-first,
  so I used it for the spec and architecture and ran TDD by hand.
- **Every diff was reviewed.** Each slice also got a separate council
  review by other models. That caught real issues, such as a missing event
  summary on My Bookings and a timestamp race in price history that CI
  exposed.
- **Setup and grunt work.** Provisioning Vercel and Neon in the browser,
  CI wiring, seed data, screenshots, and DNS for the subdomain. Secrets
  were set directly in Vercel and never printed.
- **Every AI-assisted commit has a `Co-authored-by` trailer.**

### Reflection

AI was fastest at boilerplate, test scaffolding and second opinions on
concurrency. It also went wrong in ways I had to catch: it proposed
idempotency keys and seat holds the brief never asked for, and an early
attempt to host the app under `wraient.com/incubyte` broke the plain
Vercel URL. The habit that helped most was asking "what does the brief
actually require?" before accepting a design, and checking every change
in a real browser rather than trusting a passing build. Small commits
kept every line explainable.

### Session history (`prompts/`)

[`prompts/`](prompts/) holds the complete AI history, unedited:

- `prompts/t3code/` — the two T3 Code threads that built the whole
  project, exported from T3 Code's local store, with every sub-agent
  thread they started. Each thread has a raw `.jsonl` log and a readable
  `transcript.md`. See [`prompts/README.md`](prompts/README.md).
- The provider-native logs saved by each tool (Muse, Claude Code, Codex)
  for the same sessions.

Credentials were never printed in the sessions, so nothing needed
redacting.
