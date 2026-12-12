"""Browser acceptance check against a disposable database and the built SPA."""
import argparse
import os
import re
import secrets
import socket
import subprocess
import sys
import tempfile
import time
from datetime import UTC, datetime, timedelta
from pathlib import Path
from urllib.request import urlopen

from playwright.sync_api import expect, sync_playwright

ROOT = Path(__file__).resolve().parents[1]


def button(page, name):
    return page.get_by_role("button", name=name, exact=True)


def link(page, name):
    return page.get_by_role("link", name=name, exact=True)


def screenshot(page, path, *, full_page=False):
    page.evaluate("document.fonts.ready")
    page.screenshot(path=path, type="jpeg", quality=85, full_page=full_page, animations="disabled")


def snapshot(page, name, visual_dir):
    assert page.evaluate("document.documentElement.scrollWidth <= innerWidth"), f"Horizontal overflow on {name}"
    if visual_dir:
        screenshot(page, visual_dir / f"{name}-{page.viewport_size['width']}.jpg", full_page=True)


def sign_in(page, email, password):
    page.get_by_label("Email address").fill(email)
    page.get_by_label("Password", exact=True).fill(password)
    button(page, "Sign in").click()


def check_contract(page, url):
    assert page.request.get(url + "/docs").ok
    schema = page.request.get(url + "/openapi.json").json()
    for path, field in (("/api/events/{event_id}/book", "tickets"), ("/api/events/{event_id}/add-seats", "seats")):
        body = schema["paths"][path]["post"]["requestBody"]["content"]["application/json"]["schema"]
        model = schema["components"]["schemas"][body["$ref"].rsplit("/", 1)[-1]]
        assert model["required"] == [field] and list(model["properties"]) == [field]
    for path in ("/api/discover", "/api/events", "/api/events/search", "/api/bookings/me"):
        response = schema["paths"][path]["get"]["responses"]["200"]["content"]["application/json"]
        assert response["schema"]["type"] == "array"
    unknown = page.request.get(url + "/api/unknown")
    assert unknown.status == 404 and unknown.json() == {"detail": "Not Found"}


def exercise(browser, url, password, capture, visual_dir):
    page = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=1)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(url)
    check_contract(page, url)
    expect(page.locator("h1")).to_have_text("After Dark")
    expect(page.locator(".event-card")).to_have_count(6)
    snapshot(page, "discover", visual_dir)
    if capture:
        screenshot(page, ROOT / "docs/discover.jpg")
    button(page, "Next featured event").click()
    expect(page.locator("h1")).to_have_text("Open Air Frequency")
    button(page, "Previous featured event").click()
    button(page, "Load more").click()
    expect(page.locator(".event-card")).to_have_count(8)
    search = page.get_by_role("searchbox")
    search.fill("Ulsoor")
    expect(page.locator(".event-card")).to_have_count(1)
    expect(page.locator(".event-card h3")).to_have_text("Print Club")
    search.fill("")
    button(page, "Comedy").click()
    expect(page.locator(".event-card")).to_have_count(1)
    expect(page.locator(".event-card h3")).to_have_text("Off the Cuff")
    button(page, "All events").click()
    page.get_by_label("Sort").select_option("price_asc")
    expect(page.locator(".event-card h3").first).to_have_text("Full Court Sundays")
    link(page, "Book tickets").click()
    detail_url = page.url
    assert "/events/" in detail_url
    page.reload()
    expect(page.get_by_role("heading", name="After Dark", exact=True)).to_be_visible()
    snapshot(page, "detail-light", visual_dir)
    button(page, "Dark theme").click()
    expect(page.locator("html")).to_have_attribute("data-theme", "dark")
    snapshot(page, "detail-dark", visual_dir)
    button(page, "Light theme").click()
    button(page, "Add one ticket").click()
    button(page, "Sign in to book").click()
    button(page, "Sign in").click()
    expect(page.get_by_text("Enter a valid email address.")).to_be_visible()
    snapshot(page, "signin", visual_dir)
    button(page, "Create an account").click()
    snapshot(page, "register", visual_dir)
    page.get_by_label("Your name").fill("Alex")
    page.get_by_label("Email address").fill("alex@example.test")
    page.get_by_label("Password", exact=True).fill(password)
    button(page, "Create account").click()
    expect(page).to_have_url(detail_url)
    expect(page.locator(".af-total")).to_contain_text("1,998")
    button(page, "Save").click()
    expect(button(page, "Saved")).to_have_attribute("aria-pressed", "true")
    page.get_by_role("navigation").get_by_role("link", name="Saved", exact=True).click()
    expect(page.get_by_role("heading", name="After Dark")).to_be_visible()
    snapshot(page, "saved", visual_dir)
    link(page, "After Dark").click()
    button(page, "Add one ticket").click()
    seats_left = page.locator("aside").get_by_text(re.compile(r"^\d+ seats left$"))
    stock = seats_left.inner_text()
    button(page, "Reserve seats").click()
    expect(page.get_by_text("Seats held for you", exact=True)).to_be_visible()
    # Holding does not change stock, so the panel must still show the same count.
    expect(seats_left).to_have_text(stock)
    button(page, "Confirm booking").click()
    expect(page.get_by_text("Your booking is confirmed.")).to_be_visible()
    # The earlier save toast should have timed out so it is not captured in the receipt image.
    expect(page.get_by_text("Event saved.")).to_have_count(0, timeout=8_000)
    snapshot(page, "confirmation", visual_dir)
    if capture:
        screenshot(page, ROOT / "docs/confirmation.jpg")
    page.reload()
    expect(page.get_by_text("Your booking is confirmed.")).to_be_visible()
    with page.expect_download() as exported:
        link(page, "Add to calendar").click()
    download = exported.value
    assert download.suggested_filename.endswith(".ics")
    calendar = download.path().read_bytes()
    assert b"BEGIN:VCALENDAR\r\n" in calendar and b"SUMMARY:After Dark" in calendar
    link(page, "View my bookings").click()
    snapshot(page, "bookings", visual_dir)
    button(page, "Cancel booking").click()
    expect(page.get_by_role("dialog")).to_be_visible()
    button(page, "Yes, cancel").click()
    expect(page.locator(".af-status")).to_have_text("Cancelled")
    expect(link(page, "Add to calendar")).to_have_count(0)

    search.fill("Last Set")
    card = page.locator(".event-card").filter(has_text="Last Set")
    expect(card.get_by_role("button", name="Sold out Last Set at The Signal Room")).to_be_disabled()
    link(card, "Join waitlist").click()
    waitlist_url = page.url
    expect(button(page, "Sold out")).to_be_disabled()
    button(page, "Join waitlist").click()
    expect(page.get_by_text("You’re on the waitlist", exact=True)).to_be_visible()
    snapshot(page, "waitlist", visual_dir)
    if visual_dir:
        page.set_viewport_size({"width": 390, "height": 844})
        snapshot(page, "waitlist", visual_dir)
        page.set_viewport_size({"width": 1440, "height": 1000})
    page.get_by_role("navigation").get_by_role("link", name="My bookings").click()
    expect(page.get_by_role("heading", name="On the waitlist")).to_be_visible()

    desk = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=1)
    desk.on("pageerror", lambda error: errors.append(str(error)))
    desk.goto(url + "/admin/events")
    sign_in(desk, "desk@example.test", password)
    expect(desk.get_by_role("heading", name="Manage events")).to_be_visible()
    expect(desk.locator(".af-manage-list article").first).to_be_visible()
    snapshot(desk, "manage-events", visual_dir)
    sold = desk.locator(".af-manage-list article").filter(has_text="AH-LATE")
    button(sold, "Add seats").click()
    desk.get_by_label("Additional seats").fill("2")
    button(desk.get_by_role("dialog"), "Add seats").click()
    expect(sold).to_contain_text("2 seats available")

    page.reload()
    expect(page.get_by_text("Seats reserved for you ·", exact=False)).to_be_visible()
    link(page, "Book tickets").click()
    expect(page).to_have_url(waitlist_url)
    expect(page.get_by_text("Seats reserved for you from the waitlist", exact=True)).to_be_visible()
    button(page, "Confirm booking").click()
    link(page, "View my bookings").click()
    expect(page.get_by_role("heading", name="Last Set at The Signal Room")).to_be_visible()
    expect(page.get_by_role("heading", name="On the waitlist")).to_have_count(0)

    link(desk, "Sales dashboard").click()
    expect(desk.get_by_role("heading", name="Sales dashboard")).to_be_visible()
    sales = desk.locator("article").filter(has_text="Last Set at The Signal Room")
    expect(sales).to_contain_text("₹599")
    expect(sales).to_contain_text("50%")
    snapshot(desk, "sales", visual_dir)
    link(desk, "Manage events").click()
    button(desk, "Create event").click()
    desk.get_by_label("Event name").fill("Soundcheck")
    desk.get_by_label("Unique event code").fill("AH-NIGHT")
    desk.get_by_label("Category", exact=True).fill("Music")
    desk.get_by_label("Venue", exact=True).fill("Studio A")
    desk.get_by_label("Start date and time").fill((datetime.now(UTC) + timedelta(days=12)).strftime("%Y-%m-%dT18:00"))
    desk.get_by_label("Price per ticket").fill("299")
    desk.get_by_label("Seats available").fill("3")
    button(desk, "Create event").click()
    expect(desk.get_by_text("This event code is already in use.")).to_be_visible()
    snapshot(desk, "event-editor", visual_dir)
    desk.get_by_label("Unique event code").fill("AH-CHECK")
    button(desk, "Create event").click()
    event = desk.locator(".af-manage-list article").filter(has_text="AH-CHECK")
    button(event, "Edit").click()
    desk.get_by_label("Event name").fill("Soundcheck Live")
    button(desk, "Save changes").click()
    expect(event).to_contain_text("Soundcheck Live")
    button(event, "Delete").click()
    button(desk.get_by_role("dialog"), "Delete event").click()
    expect(event).to_have_count(0)

    mobile = browser.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=1)
    mobile.on("pageerror", lambda error: errors.append(str(error)))
    mobile.goto(url)
    expect(mobile.locator("h1")).to_have_text("After Dark")
    snapshot(mobile, "discover", visual_dir)
    if capture:
        screenshot(mobile, ROOT / "docs/mobile.jpg")
    link(mobile, "Book tickets").click()
    expect(button(mobile, "Sign in to book")).to_be_visible()
    snapshot(mobile, "detail-light", visual_dir)
    button(mobile, "Dark theme").click()
    snapshot(mobile, "detail-dark", visual_dir)
    button(mobile, "Sign in to book").click()
    snapshot(mobile, "signin", visual_dir)
    button(mobile, "Create an account").click()
    snapshot(mobile, "register", visual_dir)
    button(mobile, "Use existing account").click()
    sign_in(mobile, "alex@example.test", password)
    expect(button(mobile, "Reserve seats")).to_be_visible()
    button(mobile, "Reserve seats").click()
    expect(button(mobile, "Confirm booking")).to_be_visible()
    button(mobile, "Confirm booking").click()
    expect(mobile.get_by_text("Your booking is confirmed.")).to_be_visible()
    snapshot(mobile, "confirmation", visual_dir)
    link(mobile, "View my bookings").click()
    expect(mobile.get_by_role("heading", name="After Dark", exact=True)).to_be_visible()
    snapshot(mobile, "bookings", visual_dir)
    link(mobile.get_by_role("navigation"), "Saved").click()
    expect(link(mobile, "After Dark")).to_be_visible()
    snapshot(mobile, "saved", visual_dir)
    button(mobile, "Unsave After Dark").click()
    expect(mobile.get_by_role("heading", name="Nothing saved yet")).to_be_visible()
    button(mobile, "Alex").click()
    button(mobile, "Sign out").click()
    mobile.goto(url + "/admin/events")
    sign_in(mobile, "desk@example.test", password)
    expect(mobile.locator(".af-manage-list article").first).to_be_visible()
    snapshot(mobile, "manage-events", visual_dir)
    button(mobile, "Create event").click()
    snapshot(mobile, "event-editor", visual_dir)
    button(mobile, "Back").click()
    link(mobile, "Sales dashboard").click()
    expect(mobile.locator("article").first).to_be_visible()
    snapshot(mobile, "sales", visual_dir)
    assert not errors, errors


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--screenshots", action="store_true", help="Refresh the README screenshots.")
    parser.add_argument("--visual-dir", type=Path, help="Save desktop and mobile visual review screenshots here.")
    args = parser.parse_args()
    if args.visual_dir:
        args.visual_dir.mkdir(parents=True, exist_ok=True)
    if not (ROOT / "frontend/dist/index.html").is_file():
        raise RuntimeError("Build the frontend before running the acceptance check.")
    with tempfile.TemporaryDirectory() as directory:
        os.environ["DATABASE_URL"] = "sqlite:///" + (Path(directory) / "acceptance.db").as_posix()
        from backend.main import app
        from backend.models import User
        from backend.security import hash_password
        from scripts.seed import seed
        from sqlalchemy.orm import Session

        seed()
        password = secrets.token_urlsafe(24)
        with Session(app.state.engine) as session:
            session.add(User(name="Desk", email="desk@example.test", password_hash=hash_password(password), role="admin"))
            session.commit()
        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
        url = f"http://127.0.0.1:{port}"
        server = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "serve:app", "--port", str(port)],
            cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
        )
        try:
            for _ in range(100):
                try:
                    with urlopen(url + "/api/discover", timeout=2):
                        break
                except OSError:
                    time.sleep(0.1)
            else:
                raise RuntimeError("The acceptance server did not start.")
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=os.getenv("CHROME_PATH"))
                exercise(browser, url, password, args.screenshots, args.visual_dir)
                browser.close()
        finally:
            server.terminate()
            server.wait(timeout=15)
            app.state.engine.dispose()
    print("PASS: discovery, deep links, saved events, registration, booking, calendar, cancellation, waitlist, admin CRUD, sales and mobile.")


if __name__ == "__main__":
    main()
