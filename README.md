# Incubyte Tickets — Event Ticket Booking System

Full-stack event ticket booking system built spec-first with Bee and TDD.
Spec: [docs/specs/event-ticket-booking-spec.md](docs/specs/event-ticket-booking-spec.md)

## Stack

- Web: Vite + React + Tailwind, deployed on Vercel
- API: Express + TypeScript as a Vercel serverless function
- Database: Postgres (Neon via Vercel Marketplace) through Prisma

## Run locally

```bash
npm install
npm run dev:server   # http://localhost:3001
npm run dev:web      # http://localhost:5173, proxies /api to the server
```

Copy `.env.example` to `.env` and fill in values for later slices
(database, JWT secret, admin seed, booking signing secret).

## Tests

```bash
npm test --workspace=server
npm run build --workspace=web
```

## Status

Slice 2 (auth) complete. Slices 3–7 in progress per spec.
Auth API is live: register, login, JWT, and env-seeded admin.

Live demo: https://incubyte-assessment-rushikeshwastaken-7067s-projects.vercel.app
