# Seat holds and waitlist priority: design

Status: awaiting approval. Nothing has been built.

## Intent and why

Booking today is instant and anonymous: whoever's `UPDATE` reaches the database first gets the seat. The owner wants booking to behave more realistically, the way ticketing sites do:

1. **Checkout hold.** Choosing tickets reserves them for a few minutes while the buyer confirms. Other buyers cannot take them in that time.
2. **Waitlist priority window.** When seats free up (a cancellation, an admin adding seats, an expired hold), the people on the waitlist get first claim, in queue order, for a limited time. Only then do the seats go back to the public.

## Goals

- Holds and offers are exclusive. While one is active, nobody else can book those seats.
- Expiry is automatic: a lapsed hold frees its seats, and a lapsed offer passes to the next person in the queue.
- Overselling stays impossible under concurrency, with the same database-level guarantee we have today, on SQLite and Postgres.
- The kata's stated rules stay true: booking decreases `seats_available`, cancelling returns the tickets, the ticket count is validated, past events cannot be booked, and only the owner can cancel.
- The frontend shows a visible countdown for holds and offers.

## Non-goals

- Payments. "Confirm" stands in for paying.
- Email or push notifications for offers. The UI shows offers when the user opens the app.
- A background sweeper, Redis, or any new infrastructure.
- Several simultaneous holds per user per event.
- Bot or abuse protection beyond one hold per user per event.

## Anti-goals (a failure even if the tests pass)

- Any path that sells more seats than exist.
- A hold or offer that never expires and strands inventory.
- `seats_available` drifting from the sum of confirmed and cancelled bookings.
- Breaking the existing endpoints' contract for the kata's reviewers.

## Constraints

- No migration tool. The schema comes from `Base.metadata.create_all`, and the live Render database already has the old tables. New tables are created automatically. Changing an existing table needs a small, idempotent startup step.
- **My call:** do not add a column to `events`. Held seats are the sum of unexpired rows in a new table.
- Every write to an event's inventory takes the event row lock first, using the same `UPDATE events SET ... WHERE id = ? RETURNING` trick that `waitlist.join` already uses. The held total and the booking guard are computed under that lock.
- Existing code compares timestamps with `utc_now()` and normalises them with `as_utc`, because SQLite drops the timezone. The new code follows that.

## Approaches considered

| | Idea | Trade-off |
|---|---|---|
| **A (chosen)** | A `seat_holds` table. Seats bookable by the public = `seats_available` minus unexpired holds. Expiry is lazy, applied under the event lock. | Keeps the kata invariants. No infrastructure. A little more logic on every write. |
| B | Subtract seats from `seats_available` at hold time and add them back on expiry. | Simple, but breaks "booking decreases seats" and "cancel returns seats", and expiry has to repair counts. |
| C | A sweeper job or a Redis TTL. | Closest to large sites, but adds infrastructure and a second source of truth that can drift. |

## Design

### Data

New table `seat_holds`:

| Column | Notes |
|---|---|
| `id` | primary key |
| `event_id` | FK to events, `ondelete=CASCADE`, indexed |
| `user_id` | FK to users, `ondelete=CASCADE` |
| `tickets` | `CHECK tickets > 0` |
| `kind` | `'checkout'` or `'offer'` |
| `expires_at` | timezone-aware |

Unique on (`event_id`, `user_id`): at most one hold or offer per user per event.

Existing table `waitlist_entries` gets `tickets` (int, default 1, `CHECK tickets > 0`). The startup step adds the column if it is missing, with `ALTER TABLE ... ADD COLUMN`. **My call**, because the live database already has the table.

### Definitions

- **active hold:** `expires_at > now`.
- **held(event):** the sum of `tickets` over active holds.
- **bookable for user U:** `seats_available - (held(event) - U's own active hold)`. Your own hold never blocks you.
- **window lengths:** checkout hold 5 minutes, waitlist offer 10 minutes. Both can be set by the environment variables `HOLD_SECONDS` and `OFFER_SECONDS`. `expires_at = min(now + window, event.starts_at)`.

### Settle (runs under the event lock before any inventory write)

1. Delete expired holds.
2. Remove the waitlist entry of anyone whose **offer** expired. A lapsed offer drops you from the queue. **My call:** this is simple and realistic, and a returning user can rejoin at the back.
3. Allocate. While free seats exist, where free = `seats_available - held`, walk the waitlist in `id` order. Skip entries that already have an active hold. For each remaining entry, create an `offer` for `min(entry.tickets, free)` and reduce free by that amount. **My call:** partial offers are allowed, since the user can decline or let it lapse.

Settle runs inside `book`, `cancel`, `add-seats`, admin event edit, hold create and release, and waitlist join and leave. It also runs for each queued event inside `GET /waitlist/me` and `GET /holds/me`, so a lapsed offer is passed on without waiting for someone else's write.

### API

| Endpoint | Behaviour |
|---|---|
| `POST /api/events/{id}/hold` `{tickets}` | Creates (or replaces) the caller's checkout hold. 201 returns `{event, tickets, total_price_paise, kind, expires_at}`. The same 409 errors as booking: sold out, only N available, already started. If the caller already holds an active **offer**, the offer is returned unchanged with 200. |
| `DELETE /api/events/{id}/hold` | Releases the caller's hold. 204, idempotent. Settle then runs, so freed seats go to the queue. |
| `GET /api/holds/me` | The caller's active holds and offers, with `expires_at`. |
| `POST /api/events/{id}/book` `{tickets}` | Unchanged request. It now uses the "bookable for user" guard. On success the caller's own hold on that event is deleted. A hold is not required, so the old one-call booking keeps working. |
| `POST /api/events/{id}/waitlist` `{tickets?}` | The body is optional, `tickets` defaults to 1. Joining is allowed when **nothing is bookable** (sold out, or every remaining seat is held). The old "Tickets are still available" 409 applies only when seats are bookable. |
| `GET /api/waitlist/me` | Each entry gains `tickets` and `offer: {tickets, expires_at} \| null`. `seats_back` stays but means "seats are bookable for you now". |
| `EventView` | Gains `seats_held`, computed with one grouped query for lists. `seats_available` keeps its current meaning. |

The booking guard stays a single atomic statement after the lock: `UPDATE events SET seats_available = seats_available - :n WHERE id = :id AND seats_available >= :n + :held_by_others AND starts_at > now`.

### Frontend

- **Booking panel:** "Book" becomes "Reserve". It opens a checkout panel with the ticket count, the total, a live countdown, and Confirm and Release buttons. At zero the panel shows "Your hold expired" and refreshes the event.
- **Offers:** a banner on the event page and on My Bookings reads "Seats reserved for you, mm:ss left", with a Book now button. The waitlist join control gets a ticket-count chooser.
- **Event status:** an event with no bookable seats but `seats_available > 0` shows "All seats on hold", not "Sold out". The Book button is disabled for it, and "Join waitlist" is offered.
- The copy "Seats are booked in order of purchase" on the event page is replaced.

### Error handling

| Case | Response |
|---|---|
| Hold or offer expired before confirm | `book` fails with 409 and the normal "Only N available" or "sold out" message. The UI shows the expiry notice. |
| Admin lowers `seats_available` below the held total | Existing holds stay, and confirming fails with 409 if seats no longer cover it. |
| Event started | 409, as today. |
| Event deleted | Holds cascade away. |

## Test plan (red, green, refactor, each in its own commit)

Backend tests come first and use no sleeping. Expiry is simulated by back-dating `expires_at` through a database session. They cover:

- Hold blocks other buyers; own hold does not block its owner.
- Hold release, expiry and replacement.
- Hold capped at the event start.
- The last-seat race with holds, using the existing two-thread barrier helper: two holds for one seat give `[201, 409]`.
- Cancel creates offers in queue order and returns seats to `seats_available`.
- Offer exclusivity: a public buyer is refused during the window and allowed after it lapses.
- A lapsed offer passes to the next entry, and the lapsed user is dropped from the queue.
- Partial offers and offer sizing.
- Add-seats and admin edit trigger offers.
- Waitlist join rules when seats are held.
- Booking by the offer holder consumes the offer, and a booking with no hold still works.
- The startup column step is idempotent.
- The rewritten `test_positions_and_cancel_returns_inventory_without_auto_promotion`, which today asserts there is no priority.

Frontend: unit tests for the countdown helper (like `tickets.test.mjs`) and an extension of `scripts/browser_check.py`.

## Left to the builder

- Module layout. I suggest `backend/holds.py` with `settle` and the helpers, plus a new router.
- The exact shape of the idempotent column step.
- Visual treatment of the countdown.
- Documentation updates: README, the test report, the "My AI Usage" section, and the `prompts/` history.

## Risks

- **Hold hoarding.** One hold per user per event limits it, but not multiple accounts. Accepted.
- **Settle cost.** It runs on every write for that event and reads only that event's rows, so it is cheap at this scale.
