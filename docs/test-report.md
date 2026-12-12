# Test report

Generated 2026-12-12 (updated after the event-details and Stubly redesign slices). Server suite: 69 tests in 8 files, all passing.
Web suite: 7 tests in 2 files, all passing. CI runs both suites plus
production builds on every push (`.github/workflows/ci.yml`).

## Server coverage (Vitest v8, `server/src` plus seed)

| Metric | All files | Excluding entrypoints* |
|---|---|---|
| Lines | 78.13% (1047/1340) | 89.83% (1016/1131) |
| Branches | 88.51% (239/270) | — |
| Functions | 90.69% (78/86) | — |

\* Entrypoints excluded from the second column: `src/index.ts` (process
bootstrap), `src/config.ts` (environment parsing at startup), and
`prisma/seed.ts` (demo data script). These run only outside tests.

Highest-risk modules are covered most: auth 93.84%, bookings 91.29%,
events service/routes 95–100%. The Prisma event repository is lowest
at 71.08% because several defensive error-mapping branches only fire
under rare database failures.

## What is tested

- Unit tests per service with fake ports and a fake clock: auth rules,
  event validation, booking and cancel rules, HMAC signer.
- Integration tests with Supertest against a real Postgres
  (CI service container): every endpoint, error codes, admin guard,
  duplicate codes and emails.
- Concurrency: two bookings race for the last seat and exactly one
  succeeds; two concurrent price edits yield one 200 and one clean 409;
  concurrent cancels return seats exactly once.
- Auditability: editing a stored booking price directly in the
  database fails HMAC verification.
- Frontend: Book disabled with a reason when sold out or started,
  booking dialog totals and POST body.

## Reproduce

```bash
npm install
npm test --workspace=server   # needs TEST_DATABASE_URL (see CI workflow)
npm test --workspace=web
cd server && npx vitest run --coverage --coverage.provider=v8
```
