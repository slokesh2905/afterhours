# Afterhours v2 design

Afterhours retains the kata’s booking and inventory contracts while adding a public event detail endpoint, server-side discovery sorting and pagination, saved events, a waitlist, and an administrator sales dashboard.

The waitlist records interest in future sold-out events. Seats returned by cancellation or added by an administrator reappear in the public inventory. A waitlist entry never reserves a seat. A successful booking clears the attendee’s entry in the same transaction. Confirmed sales use the price recorded on the booking.

The React SPA follows the Claude Design boards with Barlow Condensed headings, DM Sans body text, lime accents, responsive layouts, and light and dark palettes. Keep the disabled Sold out booking control and place the waitlist action below it. Use the project’s credited photography. Browser routes support direct navigation through the production server.

Build and verify the API first, then the data helpers and screens. Keep the submission guide, evidence, and AI usage disclosures current. Verify the required endpoints on SQLite and Postgres and exercise attendee and administrator flows in the browser.
