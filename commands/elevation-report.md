# Elevation Report — Team Elevation

Generate the Team Elevation report (Activity / Closing Ratio / GX Top-3 leaderboard, plus a
roster and licensing pipeline snapshot) and publish it as an Artifact so Dwight can view and
share it. Does **not** auto-send anywhere — this command only builds and publishes the page.

Run this from the `elevation-report-package` folder (wherever it was placed on this machine).

---

## Step 0 — First-time setup check

If `.env` doesn't exist yet in this folder, stop and tell the user to follow the "One-time
setup" section of `README.md` first (Node install, `npm install`, `npx playwright install
chromium`, and filling in `BSCPRO_EMAIL_DWIGHT` / `BSCPRO_PASSWORD_DWIGHT` in `.env`).

---

## Step 1 — Scrape BSCpro

```
node elevation_report_data.js
```

This opens a visible (not headless) browser window, logs into BSCpro with Dwight's own
credentials, and pulls the Elevation roster, this month's appointments, and this month's
production. Takes a few minutes. If it errors:
- A login failure usually means `.env` has the wrong email/password — don't guess, ask the user
  to double check it.
- A "no grid" or timeout error on a page usually means BSCpro's layout shifted — note which step
  failed and stop rather than presenting partial/wrong numbers as final.

Watch the browser on the first run in case something needs a manual click (e.g. an unexpected
BSCpro prompt) — after a clean first run this can be trusted to run unattended.

---

## Step 2 — Build the report

```
node build_elevation_report_html.js
```

Reads `data/elevation_report_data.json` from Step 1 and writes `data/elevation_report.html`.

---

## Step 3 — Publish as an Artifact

Read `data/elevation_report.html` and publish it with the Artifact tool:
- `file_path`: `data/elevation_report.html`
- `title`: "Team Elevation Report"
- `favicon`: 🚀
- `description`: a one-line summary of the current month and top performer, e.g. "Aug 2026 Elevation leaderboard — Activity, Closing Ratio, and GX Top 3, plus roster & licensing."

On a **re-run**, publish to the same URL by passing the same `file_path` again (do not create a
new artifact each time) — see the Artifact tool's update behavior.

Tell the user the link when done. This report is private until Dwight chooses to share it —
nothing is sent to anyone automatically.

---

## Notes

- Elevation is a Team RISE **base** team (not a separate superbase SMD) — BSCpro's default
  `scope_filter=base` already covers it; no superbase toggle needed.
- "GX" in this report means net production points this month, not a full GX-qualification check
  (3 recruits + 15,000 points/month) — see the Roster and New Recruits sections in the report
  itself to check qualification by hand.
- Married-couple numbers are **not** auto-merged (see README's Known Limitations) — if a
  leaderboard name is part of a couple, mention that the number is per-individual, not combined.
- See `README.md` in this folder for the full setup, data-source, and limitation notes.
