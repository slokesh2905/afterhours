# Afterhours

A Bengaluru event guide and ticket desk built with FastAPI, SQLAlchemy, React, TypeScript and Tailwind CSS. The programme is fictional. Dates are generated relative to the first seed run, prices are in Indian rupees, and event times are displayed in Bengaluru time.

![Afterhours event guide](docs/discover.jpg)

## Live demo

[afterhours-unej.onrender.com](https://afterhours-unej.onrender.com) runs the same Docker image as the Compose setup below, on Render with a managed PostgreSQL database. It uses free plans, so the first request after a quiet period can take about a minute while the service wakes up. Register an account to book and cancel tickets. Administrator access is created with the seed command in this README, so the live demo offers customer features only. The deployment is described by [render.yaml](render.yaml).

## Try it with PostgreSQL

Install Docker with Compose. Run the commands below from the repository root. Generate a local database password once per installation. Keep the same value when restarting the existing database volume.

```sh
python -c "from pathlib import Path; from secrets import token_urlsafe; p=Path('.env'); p.exists() or p.write_text('AFTERHOURS_DB_PASSWORD='+token_urlsafe(32)+'\n')"
docker compose up --build -d
```

Open [the event guide](http://localhost:8173) or [interactive API documentation](http://localhost:8173/docs). Compose runs the compiled SPA and API on the same origin and stores PostgreSQL data in a named volume. The first start seeds eight events. Re-running the seed preserves existing inventory and bookings.

Select **Book tickets**, create an account, choose two tickets, and confirm. Download the calendar entry from the confirmation, open **My bookings**, cancel the booking, and check the available seats again. The checkout records a reservation. It does not collect a payment.

To create a local administrator, run the following command and enter a password at the prompt. Sign in with the new address and open **Manage events** in the account menu.

```sh
docker compose exec web python -m scripts.seed --admin-email desk@example.com
```

Stop the app with `docker compose down`. The next start uses the same database.

## Develop locally

Use Python 3.12 and Node.js 22.18 or newer. A file-backed SQLite database is the default for development. To use an existing PostgreSQL database, set `DATABASE_URL` for both the seed command and the backend process.

```sh
python -m venv .venv
```

Activate the environment with `.venv\Scripts\Activate.ps1` in PowerShell or `source .venv/bin/activate` in a POSIX shell.

```sh
python -m pip install -r backend/requirements-dev.txt
python -m scripts.seed
python -m uvicorn backend.main:app --reload
```

In a second terminal, start the React development server. Vite forwards API calls to port 8000.

```sh
cd frontend
npm ci
npm run dev
```

Open the local URL printed by Vite. For a single-process preview, run `npm run build` in `frontend`, then `python -m uvicorn serve:app --port 8173` from the repository root. Use `python -m scripts.seed --admin-email desk@example.com` with the local environment to provision an administrator.

## Features

- Discover Bengaluru events with server-side filters, sorting and pagination, and share a direct link to any event.
- Save events and reserve tickets, then download a calendar entry or manage bookings from your account.
- Reserve seats for a few minutes while you check out, with a live countdown.
- Join the waitlist for a future sold-out event. When seats free up, people in the queue get an exclusive, time-limited offer in order, before the seats are opened to everyone.
- Manage listings and inventory or review tickets sold, revenue, cancellations and waitlist counts from the admin sales dashboard.
- Browse the [Claude Design reference boards](docs/design/).

## Booking and inventory decisions

* Each successful reservation stores its owner, event, purchase timestamp, quantity, unit price, total price and status. Integer paise preserve the original total when a listing price changes.
* The database checks availability as it subtracts the requested seats. That write and creation of the booking share a transaction. Two requests for the last seat can produce only one confirmed booking.
* Cancellation checks ownership, event start and booking status. The booking transition and inventory restoration commit together. A second cancellation returns a conflict.
* **Holds.** `POST /api/events/{id}/hold` sets seats aside for the caller for 5 minutes (`HOLD_SECONDS`). A hold never changes `seats_available`; only a confirmed booking does. What the public can book is `seats_available` minus every unexpired hold, checked under the event's row lock and again inside the same atomic `UPDATE` that decrements stock. A buyer's own hold never blocks them, and booking spends it. Holds are capped at the event's start and are one per person per event.
* **Waitlist priority.** People join the waitlist for a number of tickets (default 1). Whenever seats are freed (a cancellation, an administrator adding seats or editing stock, or a lapsed hold), the queue is walked in order and each person gets an exclusive offer for what they asked for, or whatever is left, for 10 minutes (`OFFER_SECONDS`). Only after that are leftover seats open to the public. A lapsed offer removes the person from the queue and passes the seats on. Cancellation still restores exactly the cancelled tickets to `seats_available`.
* **No background job.** Expiry is applied lazily under the event lock on every write to that event and whenever someone reads their own holds or waitlist, so it behaves the same on SQLite and PostgreSQL.
* Unique event codes are enforced by the database. Deleting an event with booking history returns a conflict so receipts remain available to their owners.
* Public visitors can explore the programme. The required event-list and search routes require a bearer token. Registration creates a customer account. Passwords are hashed with Argon2 and the database stores a digest of each expiring access token.

![Booking receipt](docs/confirmation.jpg)

## REST API

| Action | Endpoint | Access |
| --- | --- | --- |
| Register or sign in | `POST /api/auth/register`, `POST /api/auth/login` | Public |
| Browse | `GET /api/discover` | Public |
| List or search upcoming events | `GET /api/events`, `GET /api/events/search` | Signed in |
| Create an event | `POST /api/events` | Admin |
| Update or delete | `PUT /api/events/{id}`, `DELETE /api/events/{id}` | Admin |
| Increase inventory | `POST /api/events/{id}/add-seats` | Admin |
| Book tickets | `POST /api/events/{id}/book` | Signed in |
| Hold or release seats during checkout (addition) | `POST /api/events/{id}/hold`, `DELETE /api/events/{id}/hold` | Signed in |
| List my holds and waitlist offers (addition) | `GET /api/holds/me` | Signed in |
| View booking history | `GET /api/bookings/me` | Owner |
| Cancel | `POST /api/bookings/{id}/cancel` | Owner |
| Public event detail (addition) | `GET /api/discover/{id}` | Public |
| Save or unsave (addition) | `PUT /api/events/{id}/save`, `DELETE /api/events/{id}/save` | Signed in |
| List saved events (addition) | `GET /api/saved/me` | Signed in |
| Join (optional `{"tickets": n}`) or leave the waitlist (addition) | `POST /api/events/{id}/waitlist`, `DELETE /api/events/{id}/waitlist` | Signed in |
| List waitlist entries (addition) | `GET /api/waitlist/me` | Signed in |
| Sales report (addition) | `GET /api/admin/sales` | Admin |

Discovery adds `sort`, `limit`, `offset` and an `X-Total-Count` response header. Event list responses remain plain arrays.

Search supports name, venue, category, date bounds and price bounds in paise. The generated OpenAPI schema includes field names and example request structures.

## Verification

```sh
python -m pytest -q --cov=backend --cov-config=backend/.coveragerc --cov-report=term-missing backend/tests tests
cd frontend
npm test
npm run build
```

To exercise the same backend suite on PostgreSQL, set `AFTERHOURS_TEST_POSTGRES_URL` to a test database URL for a role with schema creation privileges. Each test creates and removes its own randomly named schema.

For the browser acceptance run, build the frontend first. From the repository root run the following commands. The check starts its own server and temporary database. It covers discovery, deep links, saved events, registration through cancellation, the waitlist from joining to booking after seats are added, all four administrator operations, the sales dashboard, and checkout on a mobile viewport.

```sh
python -m pip install playwright
python -m playwright install chromium
python -m scripts.browser_check
```

Set `CHROME_PATH` to an installed Chromium browser to use it instead. Pass `--screenshots` to refresh the images under `docs/`. See the [test report](docs/verification.md) and [mobile screenshot](docs/mobile.jpg).

## My AI Usage

**Tools.** I used OpenAI Codex, Claude Code and Claude Design. Every AI-assisted commit carries a co-author trailer, and the complete exported chat history for each session is in [prompts/](prompts/).

**How I used them.**

* **OpenAI Codex** helped build the first version: the FastAPI service, the React app, the first tests and the first browser checks. We started by comparing backend options and examining what happens when two people buy the last seat.
* **Claude Code** helped brainstorm and plan v2: which features to add, which to leave out, and the test-first order for the API. It also analysed the Claude Design export, checked the finished work against the plan, and found problems such as a missing sold-out button and uncredited photos.
* **Claude Design** produced the visual system and 38 screen boards from a brief I wrote. The brief asked it to evolve the existing Afterhours identity rather than replace it. [Design reference boards](docs/design/) show the result.
* **Codex, again, implemented v2** from the plan Claude Code wrote: the test-first API features, the ported screens and the updated browser checks. Those commits carry a Codex co-author trailer. Claude Code then switched the app onto the new routes, re-ran every check, fixed the documentation, and its commits carry the Claude trailer.

* **Claude Code (Sonnet 5.5) added holds and waitlist priority** in a later session: it brainstormed the behaviour with me, wrote the [design](docs/superpowers/specs/2026-12-13-seat-holds-and-waitlist-priority-design.md) and [plan](docs/superpowers/plans/2026-12-13-seat-holds-and-waitlist-priority.md), and built it test-first. An Opus 5.5 advisor was consulted twice: once before the plan was written, when it flagged that the lock must come before any read of holds, that admin edits must also lock, and that the client must add back a user's own hold when deciding bookability; and once on the finished branch, when it found that the waitlist chooser was stuck at one ticket and that the seats-left count was wrong after reserving. Each slice is a failing-test commit followed by the commit that passes it.

**What I decided.** The most consequential choice was to test two simultaneous purchases. It led to enforcing availability inside the inventory update itself. I applied the same discipline to the new features: each backend behaviour has a failing test before its implementation. When the design boards conflicted with the brief, I changed the design. Sold-out events keep a disabled Book button and offer the waitlist separately, and cancellation never books waitlisted people automatically: freed seats are offered to the queue first, in order, and each person confirms their own booking.

**Reflection.** AI made it practical to build and check several layers together, including the API, the browser journeys and a full redesign. It was weakest at fitting the requirements: the design drifted from the brief, an earlier plan nearly dropped a required behaviour, and generated images and trailers needed checking by hand. The tests, build, browser run and Git history are the evidence for the behaviour, not the conversations. I verify what AI produces before I trust it.

## Credits

The brand, fictional programme, interface and event copy were created for this kata. Product references were [District](https://www.district.in/), [BookMyShow Bengaluru](https://in.bookmyshow.com/explore/home/bengaluru) and [Paytm](https://paytm.com/). Source links for locally bundled event photographs appear in [photography credits](docs/photography.md). The frontend includes Barlow Condensed, DM Sans and Lucide icons.

## Private bundle submission

Add the original Codex exports, Claude Code sessions, and Claude Design conversation to `prompts/` before creating the private submission bundle. Commit the exports locally once you have reviewed them. Run the following from the repository root in PowerShell.

```powershell
$fullName = Read-Host 'Enter the full name used on your application'
if ([string]::IsNullOrWhiteSpace($fullName)) { throw 'Enter your full name.' }
$bundle = Join-Path .. ($fullName.Trim() + '.bundle')
git bundle create "$bundle" --all
git bundle verify "$bundle"
```
