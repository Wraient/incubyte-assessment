# Test report

Generated 2026-12-12 from a fresh run on a clean Postgres 16 database.

| Suite | Files | Tests | Result |
|---|---|---|---|
| Server (Vitest + Supertest, real Postgres) | 8 | 69 | ✅ all passing |
| Web (Vitest + Testing Library, jsdom) | 3 | 10 | ✅ all passing |

CI runs both suites plus production builds on every push
(`.github/workflows/ci.yml`).

## Server suite

```
 ✓ test/bookings/bookings.integration.test.ts (16 tests)
 ✓ test/events/events.integration.test.ts (12 tests)
 ✓ test/events/events.service.test.ts (11 tests)
 ✓ test/bookings/bookings.service.test.ts (7 tests)
 ✓ test/auth/auth.integration.test.ts (11 tests)
 ✓ test/auth/auth.service.test.ts (7 tests)
 ✓ test/auth/auth.adapters.test.ts (3 tests)
 ✓ test/health.test.ts (2 tests)

 Test Files  8 passed (8)
      Tests  69 passed (69)
```

## Web suite

```
 ✓ test/auth-ui.test.tsx (3 tests)
 ✓ test/events-page.test.tsx (4 tests)
 ✓ test/booking-dialog.test.tsx (3 tests)

 Test Files  3 passed (3)
      Tests  10 passed (10)
```

## Server coverage (Vitest v8)

| Metric | All files | Excluding entrypoints* |
|---|---|---|
| Lines | 79.10% (1060/1340) | 90.98% (1029/1131) |
| Branches | 88.36% (243/275) | — |
| Functions | 91.86% (79/86) | — |

\* Entrypoints excluded from the second column: `src/index.ts` (process
bootstrap), `src/config.ts` (environment parsing at startup), and
`prisma/seed.ts` (demo data script). They only run outside tests.

| Module | Lines |
|---|---|
| `modules/auth` | 93.84% |
| `modules/bookings` | 93.87% |
| `modules/events` | 87.50% (service 95.08%, routes 100%) |
| `shared` | 90.38% |

The Prisma event repository is lowest at 77.69%: its uncovered lines are
defensive error-mapping branches that only fire on rare database failures.

## What is tested

- **Unit tests** per service with fake ports and a fake clock: auth rules,
  event validation, booking and cancellation rules, the HMAC signer.
- **Integration tests** with Supertest against real Postgres: every
  endpoint, error codes, the admin guard, duplicate event codes and emails.
- **Concurrency:** two bookings racing for the last seat (exactly one
  succeeds), two concurrent price edits (one 200, one clean 409), and
  concurrent cancels (seats are returned exactly once).
- **Auditability:** editing a stored booking price directly in the
  database fails HMAC verification.
- **Frontend:** Book is disabled with a reason when an event is sold out
  or has started; the booking dialog total and request body; the
  show-password toggle; logout asks for confirmation and only clears the
  session after the user confirms.

## Reproduce

```bash
npm install
docker run -d --rm --name ticket-testdb -e POSTGRES_USER=test \
  -e POSTGRES_PASSWORD=test -e POSTGRES_DB=test -p 55432:5432 postgres:16-alpine
export DATABASE_URL=postgresql://test:test@localhost:55432/test
export DIRECT_URL=$DATABASE_URL TEST_DATABASE_URL=$DATABASE_URL
(cd server && npx prisma migrate deploy && npx vitest run --coverage)
npm test --workspace=web
```
