# Seat holds and waitlist priority: implementation plan

> **For agentic workers:** use superpowers:executing-plans. Steps use checkbox syntax. Every slice is a red commit (`test:`, watched failing) followed by a green commit (`feat:`), both ending with the co-author trailer `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.

**Goal:** exclusive checkout holds and a waitlist priority window for freed seats.
**Architecture:** a `seat_holds` table; seats bookable by the public = `seats_available` minus unexpired holds; expiry applied lazily by `settle()` under the event row lock.
**Tech stack:** FastAPI, SQLAlchemy 2, pytest (SQLite, optional Postgres), React and TypeScript.
**Spec:** `docs/superpowers/specs/2026-12-13-seat-holds-and-waitlist-priority-design.md`

## Global constraints

- Windows: `HOLD_SECONDS` default 300, `OFFER_SECONDS` default 600, read at call time. `expires_at = min(now + window, event.starts_at)`.
- Do not alter the `events` table. `waitlist_entries.tickets` is added by an idempotent startup step.
- Lock first, read second. The first statement on an event in a transaction is `lock_event()`, and every read of holds or `held` comes after it. SQLite only opens a transaction on DML.
- Tests simulate expiry by back-dating `seat_holds.expires_at` with a DB session. No sleeping, no clock patching.
- Existing tests may only change where the spec says so: `test_positions_and_cancel_returns_inventory_without_auto_promotion`. Any other failure is a regression.
- Baseline: 55 backend tests pass on SQLite. Run the full suite after every green commit.

## Review focus

- 409 messages quote what the caller can book (`seats_available - held by others`), not raw `seats_available` (Task 1).
- Admin `PUT /events/{id}` locks and settles when it changes `seats_available` (Task 2).
- Multi-event settling in `GET /waitlist/me` and `/holds/me` locks events in ascending `event_id` (Task 4).
- The startup column step works on SQLite and under the Postgres per-test `search_path` schema, and runs twice safely (Task 3).
- The frontend adds back the user's own hold or offer when deciding bookability (Task 5).

## Files

- Create `backend/holds.py`: `lock_event`, `settle`, `held_by_others`, `bookable`, the hold router.
- Create `backend/tests/test_holds.py`: holds, settle and offers.
- Modify `backend/models.py`, `backend/schemas.py`, `backend/bookings.py`, `backend/events.py`, `backend/waitlist.py`, `backend/main.py`, `backend/tests/test_waitlist.py`.
- Modify `frontend/src/flows/{api.ts,BookingDetail.tsx,Bookings.tsx,tickets.ts,tickets.test.mjs}`, `frontend/src/{discovery.ts,types.ts}`.

## Task 1: holds and the booking guard

**Interfaces — produces:** `SeatHold` model; `lock_event(db, event_id) -> Event | None`; `held_by_others(db, event_id, user_id, now) -> int`; `POST /api/events/{id}/hold`, `DELETE /api/events/{id}/hold`.

- [ ] Red tests in `test_holds.py`: `test_hold_blocks_other_buyers_but_not_its_owner`, `test_hold_release_and_replacement`, `test_expired_hold_frees_seats` (back-dated), `test_hold_is_capped_at_event_start`, `test_two_holds_for_the_last_seat_give_201_and_409` (reuse the barrier `compete` helper), `test_409_quotes_what_the_caller_can_book` (3 seats, 3 held by another user: "sold out", not "Only 3"), `test_book_consumes_own_hold`, `test_book_without_hold_still_works`.
- [ ] Run and watch them fail, then commit `test: ...`.
- [ ] Implement the model, `holds.py`, `hold` router wired in `main.py`, and the guard in `bookings.book`. Guard: `seats_available >= :n + held_by_others`. Commit `feat: ...`.

## Task 2: settle, offers and expiry

**Interfaces — produces:** `settle(db, event, now) -> None`: delete expired holds; drop waitlist entries whose offer lapsed; allocate `offer` holds in `WaitlistEntry.id` order, each `min(entry.tickets, free)`, skipping entries that already hold something and skipping started events.

- [ ] Red tests: `test_cancel_offers_seats_to_the_queue_in_order`, `test_cancel_still_returns_seats_to_seats_available`, `test_offer_is_exclusive_until_it_lapses`, `test_lapsed_offer_passes_on_and_drops_the_user`, `test_partial_offer`, `test_add_seats_creates_offers`, `test_admin_edit_of_seats_creates_offers`, `test_offer_holder_booking_consumes_the_offer`, and the rewrite of `test_positions_and_cancel_returns_inventory_without_auto_promotion`.
- [ ] Implement `settle` and call it from `book`, `cancel`, `add_seats`, hold create and release. `events.edit` locks first and settles when `seats_available` changes. Commit red then green.

## Task 3: waitlist ticket counts and the startup column

- [ ] Red tests: `test_join_waitlist_with_tickets_defaults_to_one`, `test_join_allowed_when_all_remaining_seats_are_held`, `test_join_refused_when_seats_are_bookable`, `test_ensure_columns_adds_tickets_to_an_old_table_and_is_idempotent` (create the old table shape by hand, run twice).
- [ ] Implement `WaitlistEntry.tickets`, `ensure_columns(engine)` called from the app lifespan after `create_all` (inspect, then `ALTER TABLE ... ADD COLUMN tickets INTEGER NOT NULL DEFAULT 1`), the optional `{tickets}` body, and the new join rule.

## Task 4: views

- [ ] Red tests: `test_event_views_report_seats_held`, `test_waitlist_me_shows_tickets_and_offer`, `test_holds_me_lists_active_holds_and_offers`, `test_reading_waitlist_me_passes_a_lapsed_offer_on`.
- [ ] Implement `EventView.seats_held` (one grouped query for lists), `WaitlistView.tickets` and `offer`, `GET /api/holds/me`. Settle the user's events in ascending `event_id`, committing after each event.

## Task 5: frontend

- [ ] Red tests in `tickets.test.mjs`: `bookableSeats(event, ownHold)` adds the user's own hold back, a countdown helper `secondsLeft(expiresAt, now)` floors at 0, and `bookingLabel` yields "All seats on hold" when `seats_available > 0` and nothing is bookable.
- [ ] Implement the helpers in `tickets.ts`. Wire the `BookingDetail` checkout panel (Reserve, countdown, Confirm, Release, expired notice), the offer banner on the event page and My Bookings, and the ticket chooser on waitlist join. Replace the "booked in order of purchase" copy. `npm test` and `npm run build` must pass.

## Task 6: docs and reports

- [ ] Regenerate `test-results.xml`, and `test-results-postgres.xml` only if a Postgres URL is available (otherwise say so). Update the README (endpoints, test report, "My AI Usage") and keep `prompts/` untouched except for adding this session's history.
