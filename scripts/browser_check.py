"""Browser acceptance check against a disposable, file-backed database and the built SPA."""
import os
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


def exercise(browser, url, password, capture):
    page = browser.new_page(viewport={"width": 1440, "height": 1000}, device_scale_factor=1)
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.goto(url)
    page.get_by_role("heading", name="After Dark").first.wait_for()
    page.evaluate("document.fonts.ready")
    page.wait_for_load_state("networkidle")
    if capture:
        page.screenshot(path=ROOT / "docs/discover.jpg", type="jpeg", quality=85)
    page.get_by_role("button", name="Next featured event").click()
    expect(page.locator("h1")).to_have_text("Open Air Frequency")
    page.get_by_role("button", name="Previous featured event").click()
    search = page.get_by_role("searchbox")
    search.fill("Ulsoor")
    expect(page.locator(".event-card")).to_have_count(1)
    expect(page.locator(".event-card h3")).to_have_text("Print Club")
    search.fill("")
    page.get_by_role("button", name="Comedy", exact=True).click()
    expect(page.locator(".event-card h3")).to_have_text("Off the Cuff")
    page.get_by_role("button", name="All events", exact=True).click()
    page.get_by_role("button", name="Book tickets", exact=True).click()
    page.get_by_role("button", name="Add one ticket").click()
    page.get_by_role("button", name="Sign in to book").click()
    page.get_by_role("button", name="Create an account").click()
    page.get_by_label("Your name").fill("Alex")
    page.get_by_label("Email address").fill("alex@example.test")
    page.locator('input[name="password"]').fill(password)
    page.get_by_role("button", name="Create account", exact=True).click()
    expect(page.locator(".af-total")).to_contain_text("1,998")
    page.get_by_role("button", name="Confirm booking").click()
    expect(page.get_by_text("Your booking is confirmed.")).to_be_visible()
    if capture:
        page.screenshot(path=ROOT / "docs/confirmation.jpg", type="jpeg", quality=85)
    with page.expect_download() as exported:
        page.get_by_text("Add to calendar", exact=True).click()
    download = exported.value
    assert download.suggested_filename.endswith(".ics")
    calendar = download.path().read_bytes()
    assert b"BEGIN:VCALENDAR\r\n" in calendar and b"SUMMARY:After Dark" in calendar
    page.get_by_role("button", name="View my bookings").click()
    page.get_by_role("button", name="Cancel booking", exact=True).click()
    page.get_by_role("button", name="Yes, cancel").click()
    expect(page.locator(".af-status")).to_have_text("cancelled")
    expect(page.get_by_text("Add to calendar", exact=True)).to_have_count(0)
    page.keyboard.press("Escape")
    page.get_by_role("button", name="Alex", exact=True).click()
    page.get_by_role("button", name="Sign out").click()
    page.get_by_role("button", name="Sign in", exact=True).click()
    page.get_by_label("Email address").fill("desk@example.test")
    page.locator('input[name="password"]').fill(password)
    page.get_by_role("dialog").get_by_role("button", name="Sign in", exact=True).click()
    page.get_by_role("button", name="Desk", exact=True).click()
    page.get_by_role("button", name="Manage events").click()
    page.get_by_role("button", name="Create event", exact=True).click()
    page.get_by_label("Event name").fill("Soundcheck")
    page.get_by_label("Unique event code").fill("AH-CHECK")
    page.get_by_label("Category", exact=True).fill("Music")
    page.get_by_label("Venue", exact=True).fill("Studio A")
    page.get_by_label("Start date and time").fill((datetime.now(UTC) + timedelta(days=12)).strftime("%Y-%m-%dT18:00"))
    page.get_by_label("Price per ticket").fill("299")
    page.get_by_label("Seats available").fill("3")
    page.get_by_role("button", name="Create event", exact=True).click()
    event = page.locator(".af-manage-list article").filter(has_text="AH-CHECK")
    event.get_by_role("button", name="Add seats").click()
    page.get_by_label("Additional seats").fill("2")
    page.get_by_role("button", name="Add seats", exact=True).click()
    expect(event).to_contain_text("5 seats available")
    event.get_by_role("button", name="Edit").click()
    page.get_by_label("Event name").fill("Soundcheck Live")
    page.get_by_role("button", name="Save changes").click()
    expect(event).to_contain_text("Soundcheck Live")
    event.get_by_role("button", name="Delete", exact=True).click()
    page.get_by_role("button", name="Delete event", exact=True).click()
    expect(event).to_have_count(0)
    page.keyboard.press("Escape")
    mobile = browser.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=1)
    mobile.goto(url)
    mobile.wait_for_load_state("networkidle")
    assert mobile.evaluate("document.documentElement.scrollWidth <= innerWidth"), "Mobile horizontal overflow"
    if capture:
        mobile.screenshot(path=ROOT / "docs/mobile.jpg", type="jpeg", quality=85)
    mobile.get_by_role("button", name="Book tickets", exact=True).click()
    expect(mobile.get_by_role("dialog")).to_be_visible()
    assert not errors, errors


def main():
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
        server = subprocess.Popen([sys.executable, "-m", "uvicorn", "serve:app", "--port", str(port)], cwd=ROOT,
                                  stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            for _ in range(100):
                try:
                    with urlopen(url + "/api/discover", timeout=2):
                        break
                except OSError:
                    time.sleep(0.1)
            else:
                raise RuntimeError("Build the frontend before running the acceptance check.")
            with sync_playwright() as pw:
                browser = pw.chromium.launch(executable_path=os.getenv("CHROME_PATH"))
                exercise(browser, url, password, "--screenshots" in sys.argv)
                browser.close()
        finally:
            server.terminate()
            server.wait(timeout=15)
            app.state.engine.dispose()
    print("PASS: discovery, registration, booking, cancellation, login, admin CRUD and mobile checkout.")


if __name__ == "__main__":
    main()
