# Team Elevation Report

Generates a Team Elevation (Dwight Dillon & Kander McInnis) report combining:
- an Activity / Closing Ratio / GX Top-3 leaderboard (same idea as Team RISE's Tuesday training leaderboard)
- a roster + licensing pipeline snapshot (same idea as Team RISE's daily report)

filtered to just the Elevation team, pulled live from BSCpro with **Dwight's own login**.

## One-time setup

1. Install [Node.js](https://nodejs.org/) (LTS version) if it isn't already on this machine.
2. Open a terminal in this folder and run:
   ```
   npm install
   npx playwright install chromium
   ```
3. Copy `.env.example` to `.env` and fill in Dwight's BSCpro email/password:
   ```
   BSCPRO_EMAIL_DWIGHT=dwight@example.com
   BSCPRO_PASSWORD_DWIGHT=hispassword
   ```
4. Copy `commands/elevation-report.md` into this Claude Code install's commands folder, normally:
   ```
   ~/.claude/commands/elevation-report.md
   ```
   After that, typing `/elevation-report` in Claude Code will run the whole thing.

## Running it

Either type `/elevation-report` in Claude Code (recommended -- it also publishes the report as
a shareable page when it's done), or run the two scripts by hand:

```
node elevation_report_data.js
node build_elevation_report_html.js
```

The first run should be done **watching the browser window** (it opens visibly, not headless)
so any BSCpro login prompt, 2FA, or page-layout surprise can be caught immediately rather than
failing silently. After that first successful run, it's fine to let it run unattended.

Output:
- `data/elevation_report_data.json` -- raw scraped + computed numbers
- `data/elevation_report.html` -- the finished report, teal-styled to match Team RISE branding

## What it actually measures

- **Activity** -- appointment count this month, per Trainee, Elevation roster only.
- **Closing Ratio** -- sales ÷ reported outcomes ("Yes" or "Not Yet" on "Did you make a sale?"),
  credited to whoever ran the appointment (BSCpro's Trainer field). Requires at least 8 reported
  outcomes to show up on the leaderboard, so an early 1-for-1 doesn't outrank a real sample size.
- **GX** -- net production points this month (chargebacks and held/pending records excluded),
  per writing agent. This is *not* a full GX-qualification check (3 recruits + 15,000 points in
  the month) -- cross-check that by hand using the Roster / New Recruits sections in the report.
- **Roster / Licensing** -- everyone tagged Team (Hierarchy) = "Elevation" in BSCpro, plus who
  has a licensing test date on file vs. still pending one.

## Known limitations (read before presenting numbers as final)

- **No married-couple merging.** Team RISE's own leaderboard merges couples' numbers by hand
  against a maintained couples list -- Elevation doesn't have one yet. If two leaderboard names
  are a couple, treat the individual ranks as provisional.
- **No taproot/fast-start bonus credit** in the recruit counts -- direct recruits only.
- **Team (Hierarchy) filter fallback:** if Dwight's BSCpro login only shows his own downline (and
  none of those records happen to be tagged "Elevation" for some reason), the script falls back
  to using his full visible roster instead of filtering, and prints a warning in the console.
  If you see that warning, it's worth double-checking the Team (Hierarchy) field is populated.
- **This is a v1** modeled closely on Team RISE's own working scrapers, but has not yet been run
  against Dwight's actual BSCpro login. BSCpro's page layout is the kind of thing that has needed
  small selector fixes on the original scripts before -- expect the same here on the first couple
  of runs, and loop in Brilynn if something breaks that isn't covered by this README.

## No auto-send

This command does not email, text, or post the report anywhere on its own -- it only builds the
report and (via the `/elevation-report` command) publishes it as a private page Dwight can view
and share himself.
