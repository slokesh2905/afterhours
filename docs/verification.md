# Verification report

Verified on 12 December 2026 on the committed v2 code, and re-verified on 13 December 2026 after adding seat holds and waitlist priority (backend suites on both databases, frontend tests, build and the browser run). The packaged Docker Compose stack was checked on 12 December and not re-run after the holds change. All event and account data used by the automated checks is synthetic.

| Check | Result | Evidence |
| --- | --- | --- |
| FastAPI with file-backed SQLite | 84 passed, 0 failures (82 API tests, programme generation, production routing) | [JUnit report](../backend/test-results.xml) |
| Same suite on PostgreSQL 17 | 84 passed, 0 failures | [JUnit report](../backend/test-results-postgres.xml) |
| Frontend behaviour | 20 passed | Discovery queries, ticket rules, booking tabs, admin edit preservation and calendar file encoding |
| TypeScript and production build | Passed | Type checking followed by the Vite production build |
| Browser journeys | Passed | [Reproducible acceptance run](../scripts/browser_check.py) |
| Packaged Docker Compose stack | Passed | Fresh PostgreSQL 17 volume, checks listed below |
| Layout | Passed at 1440 × 1000 and 390 × 844 | [Desktop](discover.jpg), [receipt](confirmation.jpg) and [mobile](mobile.jpg) |

Application statement coverage for the API on SQLite was 97%, excluding test code. The SQLite and PostgreSQL rows exercise the same 84 tests against separate database implementations. Every new endpoint was added with a failing test commit followed by the commit that makes it pass. The history shows these pairs for event detail and pagination, saved events, the waitlist, sales and the production route fallback.

## Cases worth inspecting

* Two buyers request the final seat at the same time. The server confirms one booking, returns one conflict and leaves zero seats.
* Two cancellation requests race against the same booking. The server restores the seats once. A different user cannot cancel the booking.
* The event start time bounds booking and cancellation. Invalid ticket quantities leave inventory unchanged.
* An administrator changes the ticket price after purchase. The booking history keeps its unit price and total, and the sales report counts revenue at that purchase price. An event with booking history cannot be deleted, and a blocked delete leaves its saved-event rows intact.
* Cancelling a booking returns exactly its tickets to `seats_available`. Nobody on the waitlist is booked automatically: the freed seats are offered to the queue in order for 10 minutes, and a successful booking by the offer holder clears their entry.
* Two buyers request a hold on the last seat at the same time. One gets 201, the other 409, and exactly one hold exists. Seats held by someone else cannot be booked, and the conflict message says what the caller can actually book.
* A lapsed hold frees its seats immediately. A lapsed waitlist offer removes the person from the queue and offers the seats to the next person, including when the next request is a refused purchase.
* A person's own hold or offer never blocks them, in the API or the interface.
* Sold-out events keep a disabled **Sold out** button, with **Join waitlist** offered separately.
* Discovery sort, `limit` and `offset` are optional. `GET /api/events` with none of them returns a plain array of every upcoming event, and the `X-Total-Count` header carries the total.
* In the packaged app, a reload of `/events/1` returns the web app, while unknown `/api/...` paths return a JSON 404 and `/docs` and `/openapi.json` stay reachable.
* A guest chooses two tickets, creates an account during checkout, confirms the booking and downloads its calendar entry. Cancellation removes the calendar action.
* The browser run also saves an event, joins the waitlist for the sold-out show, and books after an administrator adds seats. It exercises create, update, add seats and delete as an administrator, opens the sales dashboard, reloads a deep link, and completes checkout on a mobile viewport.

## Packaged stack

`docker compose up --build` was run in a separate Compose project with a fresh database volume. The following checks passed, and the project and its volume were then removed:

* The homepage and a reload of `/events/1` return the web app.
* An unknown API path returns a JSON 404.
* A sold-out event shows a disabled **Sold out** button and **Join waitlist** on its detail page.
* A date range and a price range together return the two matching events in both the API and the interface. An unencoded `+05:30` offset is rejected with a 422, and the client sends it encoded.
* An administrator created with the seed command signs in and reads the sales report.

The [README](../README.md) contains the commands to repeat these checks and run the app. The [design reference boards](design/README.md) show the Claude Design source for the interface.
