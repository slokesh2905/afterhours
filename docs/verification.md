# Verification report

Verified on 10 December 2026. All event and account data used by the automated checks is synthetic.

| Check | Result | Evidence |
| --- | --- | --- |
| FastAPI with file-backed SQLite | 37 passed, 0 failures | [JUnit report](../backend/test-results.xml) |
| Same API suite on PostgreSQL 18 | 37 passed, 0 failures | [JUnit report](../backend/test-results-postgres.xml) |
| Upcoming programme generation | 1 passed | [Seed test](../tests/test_seed.py) |
| Frontend behaviour | 11 passed | Discovery, ticket rules, admin edit preservation and calendar file encoding |
| TypeScript and production build | Passed | Type checking followed by the Vite production build |
| Browser journeys | Passed | [Reproducible acceptance run](../scripts/browser_check.py) |
| Layout | Passed at 1440 × 1000 and 390 × 844 | [Desktop](discover.jpg) and [mobile](mobile.jpg) |

Application statement coverage for the API on SQLite was 97%, excluding test code. The SQLite and PostgreSQL rows exercise the same 37 tests against separate database implementations.

## Cases worth inspecting

* Two buyers request the final seat at the same time. The server confirms one booking, returns one conflict and leaves zero seats.
* Two cancellation requests race against the same booking. The server restores the seats once. A different user cannot cancel the booking.
* The event start time bounds booking and cancellation. Invalid ticket quantities leave inventory unchanged.
* An administrator changes the ticket price after purchase. The booking history keeps its unit price and total. An event with booking history cannot be deleted.
* A guest chooses two tickets, creates an account during checkout, confirms the booking and downloads its calendar entry. Cancellation removes the calendar action. The browser run also signs in as an admin and exercises create, update, add seats and delete.

The [README](../README.md) contains the commands to repeat these checks and run the app.

The Docker Compose build also completed from its npm lockfile. The packaged FastAPI server returned HTTP 200 for the homepage on port 8173 and returned all seven seeded events from its PostgreSQL 17 database after a container recreation.
