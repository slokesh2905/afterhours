# Afterhours

A Bengaluru event guide and ticket desk built with FastAPI, SQLAlchemy, React, TypeScript and Tailwind CSS. The programme is fictional. Dates are generated relative to the first seed run, prices are in Indian rupees, and event times are displayed in Bengaluru time.

![Afterhours event guide](docs/discover.jpg)

## Try it with PostgreSQL

Install Docker with Compose. Run the commands below from the repository root. Generate a local database password once per installation. Keep the same value when restarting the existing database volume.

```sh
python -c "from pathlib import Path; from secrets import token_urlsafe; p=Path('.env'); p.exists() or p.write_text('AFTERHOURS_DB_PASSWORD='+token_urlsafe(32)+'\n')"
docker compose up --build -d
```

Open [the event guide](http://localhost:8173) or [interactive API documentation](http://localhost:8173/docs). Compose runs the compiled SPA and API on the same origin and stores PostgreSQL data in a named volume. The first start seeds seven events. Re-running the seed preserves existing inventory and bookings.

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

## Booking and inventory decisions

* Each successful reservation stores its owner, event, purchase timestamp, quantity, unit price, total price and status. Integer paise preserve the original total when a listing price changes.
* The database checks availability as it subtracts the requested seats. That write and creation of the booking share a transaction. Two requests for the last seat can produce only one confirmed booking.
* Cancellation checks ownership, event start and booking status. The booking transition and inventory restoration commit together. A second cancellation returns a conflict.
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
| View booking history | `GET /api/bookings/me` | Owner |
| Cancel | `POST /api/bookings/{id}/cancel` | Owner |

Search supports name, venue, category, date bounds and price bounds in paise. The generated OpenAPI schema includes field names and example request structures.

## Verification

```sh
python -m pytest -q --cov=backend --cov-config=backend/.coveragerc --cov-report=term-missing backend/tests tests
cd frontend
npm test
npm run build
```

To exercise the same backend suite on PostgreSQL, set `AFTERHOURS_TEST_POSTGRES_URL` to a test database URL for a role with schema creation privileges. Each test creates and removes its own randomly named schema.

For the browser acceptance run, build the frontend first. From the repository root run the following commands. The check starts its own server and temporary database, exercises registration through cancellation, checks all four administrator operations, and opens checkout on a mobile viewport.

```sh
python -m pip install playwright
python -m playwright install chromium
python -m scripts.browser_check
```

Set `CHROME_PATH` to an installed Chromium browser to use it instead. Pass `--screenshots` to refresh the images under `docs/`. See the [test report](docs/verification.md) and [mobile screenshot](docs/mobile.jpg).

## My AI Usage

OpenAI Codex contributed to the initial brainstorming, implementation, tests, UI design, verification and documentation. The conversation began by comparing backend options and examining the last-seat race. The applicant selected Python and requested an original interface informed by District, BookMyShow and Paytm. Codex then coordinated separate API, discovery and booking-interface tasks in the same repository.

The most consequential AI-assisted decision was to test two simultaneous purchases, alongside the ordinary successful booking. That led to an inventory check inside the database write. Browser acceptance checks also exercised the contracts between the separately implemented screens and API, including signing in partway through checkout and returning seats after cancellation.

AI accelerated the first implementation and made it practical to exercise several layers together. Its output required verification. The tests, build, browser run and Git history are the evidence of the resulting behaviour. AI-assisted commits include a co-author trailer.

## Credits

The brand, fictional programme, interface and event copy were created for this kata. Product references were [District](https://www.district.in/), [BookMyShow Bengaluru](https://in.bookmyshow.com/explore/home/bengaluru) and [Paytm](https://paytm.com/). Source links for locally bundled event photographs appear in [photography credits](docs/photography.md). The frontend includes Barlow Condensed, DM Sans and Lucide icons.

## Private bundle submission

Add the complete original development chat export(s) under `prompts/` and commit them before preparing the final bundle. Replace `YOUR-FULL-NAME` with the name used on the application. Run from the project root.

```sh
git add prompts
git commit -m "docs: include original assessment chat history" -m "Co-authored-by: Codex <AI@users.noreply.github.com>"
git bundle create ../YOUR-FULL-NAME.bundle --all
git bundle verify ../YOUR-FULL-NAME.bundle
```
