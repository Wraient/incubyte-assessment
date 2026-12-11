# Design Brief — Event Ticket Booking (Bee design-agent lightweight pass)

Full visual polish lands in Slice 6. This brief locks direction early so
backend DTOs and frontend states stay aligned.

## Principles

- Mobile-first, responsive. Reviewer will open it on a phone-sized viewport.
- One primary action per screen. Book is always the dominant button.
- Every async state is designed: loading skeleton, empty, error, sold out, started.
- Disabled is communicated, never silent: sold-out and already-started events
  show the reason next to the disabled Book button.

## Screens

1. Events home: search bar + filters (category, date range, price range),
   event cards with date, venue, price, seats left.
2. Booking dialog: ticket stepper (min 1, max seats left), live total price.
3. Auth: login and register on one centered card, clear error codes mapped to text.
4. My Bookings: booking cards with status chip, Cancel button only when cancellable.
5. Admin: event form (create/edit), delete with confirm, add-seats action.

## Tokens

- Tailwind default palette with one accent color for primary actions.
- Status colors: confirmed = green chip, cancelled = neutral chip,
  sold out = red text, started = muted text.
