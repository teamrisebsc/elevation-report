/**
 * elevation_report_data.js
 * Team Elevation (Dwight Dillon & Kander McInnis) BSCpro scraper.
 *
 * Logs into BSCpro with Dwight's own credentials, then:
 *   1. Pulls the recruit roster and keeps only records tagged
 *      Team (Hierarchy) = "Elevation" (BSCpro custom field 108656).
 *   2. Exports this month's appointments and computes, for Elevation
 *      roster members only:
 *        - Activity: appointment count per Trainee
 *        - Closing Ratio: sale / reported-outcome per Trainer (min. floor
 *          of MIN_CLOSING_SAMPLE reported outcomes, so a 1-for-1 early in
 *          the month doesn't outrank someone with a real sample size)
 *   3. Pulls this month's production (scope=base -- Elevation is a base
 *      team, not a separate superbase SMD) and sums net points
 *      (actual_point, excluding chargebacks and held/pending records)
 *      per writing agent, for Elevation roster members only.
 *
 * Writes data/elevation_report_data.json.
 *
 * KNOWN LIMITATIONS (v1 -- read before trusting the output):
 *  - Married-couple merging ("spouse rule") is NOT applied automatically.
 *    Team RISE's own training leaderboard merges couples' numbers by hand
 *    against a maintained couples list -- Elevation doesn't have one yet.
 *    If two names on the leaderboard are a couple, treat their individual
 *    ranks as provisional and merge by hand before presenting.
 *  - GX here means "net production points this month," not a full GX
 *    qualification check (3 recruits + 15,000 points). Recruit counts are
 *    included in the roster summary so a human can cross-check GX
 *    qualification, but this script does not compute it directly.
 *  - No taproot/fast-start bonus-credit logic (see Team RISE's
 *    reference_gx_taproot_rule memory for what that would involve) --
 *    recruit counts here are direct-recruit counts only.
 *  - Closing Ratio numerator/denominator: numerator = appointments where
 *    BSCpro's "Did you make a sale?" field is exactly "Yes"; denominator =
 *    appointments where that field is "Yes" or "Not Yet" (i.e. a
 *    determination was made -- appointments with no outcome logged yet are
 *    excluded from both). Credited to the Trainer field (whoever actually
 *    ran/sat in on the appointment).
 *  - This is a first working version modeled on Team RISE's own daily
 *    report / GX / appointments scrapers. Run it once headed (see README)
 *    with Dwight watching before trusting it unattended -- BSCpro's page
 *    layout and selectors are the same kind of thing that needed several
 *    rounds of fixes on the original scripts.
 *
 * Usage: node elevation_report_data.js
 */
require('dotenv').config();
const { chromium } = require('playwright');
const XLSX = require('xlsx');
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const OUT_FILE = path.join(DATA_DIR, 'elevation_report_data.json');
const XLSX_FILE = path.join(DATA_DIR, 'elevation_appointments_month.xlsx');

const TEAM_NAME = 'Elevation';
const TEAM_HIERARCHY_FIELD_ID = '108656';
const MIN_CLOSING_SAMPLE = 8; // minimum reported outcomes before a Closing Ratio counts on the leaderboard

const NOW = new Date();
const YEAR = NOW.getFullYear();
const MONTH_1 = NOW.getMonth() + 1;
const pad2 = n => String(n).padStart(2, '0');
const YM_SLASH = `${YEAR}/${pad2(MONTH_1)}`;
const YM_DASH = `${YEAR}-${pad2(MONTH_1)}`;
const MON_SHORT = NOW.toLocaleDateString('en-US', { month: 'short' });
const TODAY_DAY = NOW.getDate();
const START_ISO = `${YM_DASH}-01`;
const END_ISO = `${YM_DASH}-${pad2(TODAY_DAY)}`;

function normName(name) {
  return String(name || '')
    .replace(/\s*\((?=[A-Za-z0-9]*[0-9])[A-Za-z0-9]{4,7}\)\s*$/, '') // strip trailing (CODE123)
    .trim()
    .toUpperCase()
    .replace(/\s+/g, ' ');
}

async function login(page) {
  const email = process.env.BSCPRO_EMAIL_DWIGHT;
  const password = process.env.BSCPRO_PASSWORD_DWIGHT;
  if (!email || !password) {
    throw new Error('BSCPRO_EMAIL_DWIGHT / BSCPRO_PASSWORD_DWIGHT not set -- copy .env.example to .env and fill in your BSCpro login.');
  }
  await page.goto('https://bscpro.com/auth/login');
  await page.waitForSelector('#login', { timeout: 30000 });
  await page.fill('#login', email);
  await page.fill('#password', password);
  await page.click('input[type="submit"]');
  await page.waitForURL('**/dashboard**', { timeout: 20000 });
  console.log('Logged into BSCpro as', email);
}

async function waitForGrid(page, minRecords = 1, timeout = 30000) {
  try {
    await page.waitForFunction((min) => {
      return typeof w2ui !== 'undefined' && w2ui['grid'] && w2ui['grid'].records && w2ui['grid'].records.length >= min;
    }, minRecords, { timeout });
    return true;
  } catch (e) {
    return false;
  }
}

async function expandGridLimit(page) {
  return await page.evaluate(() => new Promise((resolve) => {
    const grid = w2ui['grid'];
    if (!grid) return resolve(0);
    grid.limit = 5000;
    const onLoad = () => { grid.off('load', onLoad); resolve(grid.records.length); };
    grid.on('load', onLoad);
    grid.reload();
    setTimeout(() => { grid.off('load', onLoad); resolve(grid.records.length); }, 25000);
  }));
}

// --- Step 1: roster, filtered to Team (Hierarchy) = Elevation ---
async function scrapeElevationRoster(page) {
  console.log('\n=== ROSTER (Team Hierarchy = Elevation) ===');
  await page.goto('https://bscpro.com/speedfilter_new', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(4000);

  await page.waitForFunction(() => {
    return typeof w2ui !== 'undefined' && w2ui['grid'] && w2ui['grid'].records !== undefined;
  }, { timeout: 25000 });

  // Clear the default date-range + "direct only" filters so the full roster loads,
  // same approach as Team RISE's daily_report_data.js.
  await page.evaluate(() => {
    const input = document.querySelector('input[name="speedfilter_daterange"]');
    if (input) {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set;
      setter.call(input, '1 Jan 2010 - 31 Dec 2030');
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }
    const grid = window.w2ui && window.w2ui['grid'];
    if (grid && grid.postData) {
      grid.postData.select_date = '1 Jan 2010 - 31 Dec 2030';
      grid.postData.show_only_direct = false;
    }
  });
  await page.waitForTimeout(2000);

  try {
    const directToggle = page.locator('input[type="checkbox"]').filter({ hasText: /direct/i }).first();
    if (await directToggle.count() > 0 && await directToggle.isChecked()) {
      await directToggle.uncheck();
      await page.waitForTimeout(1000);
    }
  } catch (_) {}

  await page.evaluate(() => {
    const grid = w2ui['grid'];
    if (!grid) return;
    if (grid.postData) {
      grid.postData.select_date = '1 Jan 2010 - 31 Dec 2030';
      grid.postData.show_only_direct = false;
    }
    grid.searchData = [];
    grid.limit = 5000;
    grid.offset = 0;
    if (grid.last) { grid.last.search = ''; grid.last.searchFields = []; }
    grid.request('get-records');
  });

  await page.waitForFunction(() => {
    const g = window.w2ui && window.w2ui['grid'];
    return g && g.records && g.records.length > 0;
  }, { timeout: 45000 });

  const all = await page.evaluate((TEAM_FIELD) => {
    const grid = w2ui['grid'];
    if (!grid || !grid.records) return [];
    return grid.records.map(r => ({
      name: r.name?.trim() || '',
      code: r.code || '',
      email: r.email || '',
      phone: r.contact || '',
      start_date: r.start_date || '',
      recruiter: (() => {
        if (!r.recruiter) return '';
        if (typeof r.recruiter === 'string') return r.recruiter.trim();
        if (typeof r.recruiter === 'object') return r.recruiter.name || r.recruiter.agent_name || '';
        return String(r.recruiter);
      })(),
      team_leader: (() => {
        const tl = r.custom_field?.[TEAM_FIELD]?.field_data;
        if (!tl) return '';
        if (Array.isArray(tl)) return tl.join(', ');
        if (typeof tl === 'object') return tl.name || '';
        return String(tl);
      })(),
      pre_license_date: r.custom_field?.['134']?.field_data || '',
      test_date_fl: r.custom_field?.['138']?.field_data || '',
      level_code: r.level_code || '',
      is_active: r.is_active,
    }));
  }, TEAM_HIERARCHY_FIELD_ID);

  console.log(`  Total roster records seen: ${all.length}`);
  const elevation = all.filter(r => (r.team_leader || '').trim() === TEAM_NAME);
  console.log(`  Elevation-tagged: ${elevation.length}`);
  if (elevation.length === 0) {
    console.log('  WARNING: 0 records tagged "Elevation" -- if Dwight\'s login only shows his own downline,');
    console.log('  the Team (Hierarchy) field may be blank on his view. Falling back to the full roster his login returns.');
  }
  return elevation.length > 0 ? elevation : all;
}

// --- Step 2: appointments this month -> activity + closing ratio ---
function parseApptTime(raw) {
  if (!raw) return { dateStr: '', timeStr: '' };
  const match = raw.match(/(\w+)\s+(\d+),\s+(\d{4})\s+([\d:]+\s*[AP]M)/i);
  if (!match) return { dateStr: '', timeStr: raw };
  const [, month, day, year, time] = match;
  const months = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
  const m = String(months[month] || 0).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return { dateStr: `${year}-${m}-${d}`, timeStr: time.trim() };
}

function parseApptRow(row) {
  const { dateStr } = parseApptTime(row['Appt. Time'] || '');
  const isBlankOrNA = (v) => !v || v.toUpperCase() === 'N/A';
  let trainer = (row['Trainer'] || '').trim();
  let trainee = (row['Trainee'] || '').trim();
  if (isBlankOrNA(trainer) && !isBlankOrNA(trainee)) trainer = trainee;
  else if (isBlankOrNA(trainee) && !isBlankOrNA(trainer)) trainee = trainer;
  return {
    date: dateStr,
    trainer,
    trainee,
    sale: (row['Did you make a sale?'] || '').trim(),
  };
}

async function scrapeAppointmentsThisMonth(page) {
  console.log('\n=== APPOINTMENTS (this month) ===');
  await page.goto('https://bscpro.com/appointments', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(5000);

  await page.locator('input[name="apppointment_date"]').click();
  await page.waitForTimeout(1500);
  await page.evaluate(() => {
    const items = document.querySelectorAll('.daterangepicker .ranges li');
    for (const li of items) {
      const t = (li.innerText || '').trim();
      if (t === 'This Month' || t === 'Current Month') { li.click(); return; }
    }
  });
  await page.waitForTimeout(3000);

  let prevCount = 0;
  let stable = 0;
  for (let i = 0; i < 40; i++) {
    await page.evaluate(() => {
      window.scrollTo(0, document.body.scrollHeight);
      const g = document.querySelector('.w2ui-grid-records');
      if (g) g.scrollTop = g.scrollHeight;
    });
    await page.waitForTimeout(700);
    const count = await page.evaluate(() => document.querySelectorAll('tr.w2ui-odd, tr.w2ui-even').length);
    if (count === prevCount) {
      stable++;
      if (stable >= 4) break;
    } else {
      stable = 0;
      prevCount = count;
    }
  }

  const exportBtn = page.locator('a.export-btn, a:has-text("Export"), button:has-text("Export")').first();
  await exportBtn.click();
  await page.waitForTimeout(1500);

  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 30000 }),
    page.locator('text=Excel').first().click(),
  ]);
  await download.saveAs(XLSX_FILE);
  console.log('  Saved appointments export to', XLSX_FILE);

  const wb = XLSX.readFile(XLSX_FILE);
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json(ws, { defval: '' });
  const all = rows.map(parseApptRow).filter(r => r.date);
  console.log(`  ${all.length} appointment rows this month`);
  return all;
}

function computeActivityAndClosing(appointments, rosterNameSet) {
  const activity = {}; // trainee -> count
  const closing = {}; // trainer -> { sales, outcomes }

  for (const a of appointments) {
    const traineeKey = normName(a.trainee);
    if (rosterNameSet.has(traineeKey)) {
      activity[a.trainee] = (activity[a.trainee] || 0) + 1;
    }
    const trainerKey = normName(a.trainer);
    if (rosterNameSet.has(trainerKey)) {
      if (a.sale === 'Yes' || a.sale === 'Not Yet') {
        if (!closing[a.trainer]) closing[a.trainer] = { sales: 0, outcomes: 0 };
        closing[a.trainer].outcomes++;
        if (a.sale === 'Yes') closing[a.trainer].sales++;
      }
    }
  }

  const activityTop3 = Object.entries(activity)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([name, count]) => ({ name, count }));

  const closingTop3 = Object.entries(closing)
    .filter(([, v]) => v.outcomes >= MIN_CLOSING_SAMPLE)
    .map(([name, v]) => ({ name, sales: v.sales, outcomes: v.outcomes, ratio: +(v.sales / v.outcomes * 100).toFixed(1) }))
    .sort((a, b) => b.ratio - a.ratio)
    .slice(0, 3);

  return { activity_all: activity, activity_top3: activityTop3, closing_all: closing, closing_top3: closingTop3 };
}

// --- Step 3: production this month (base scope) -> GX net points ---
async function scrapeProductionThisMonth(page) {
  console.log('\n=== PRODUCTION (this month, base scope) ===');
  await page.goto('https://bscpro.com/production_new', { waitUntil: 'domcontentloaded', timeout: 60000 });
  await page.waitForTimeout(5000);

  // Elevation is a RISE base team, not a separate superbase SMD -- base scope covers it.
  await page.evaluate(() => {
    const sel = document.getElementById('scope_filter');
    if (!sel) return;
    Array.from(sel.options).forEach(o => { o.selected = o.value === 'base'; });
    sel.dispatchEvent(new Event('change', { bubbles: true }));
    const $ = window.jQuery || window.$;
    if ($ && $.fn && $.fn.selectpicker) $(sel).selectpicker('refresh');
  });
  await page.waitForTimeout(6000);

  await page.evaluate(({ startIso, endIso }) => {
    const $ = window.jQuery || window.$;
    if (!$) return;
    const el = $('input[name="production_daterange"]');
    if (!el.length) return;
    const drp = el.data('daterangepicker');
    const moment = window.moment;
    if (!drp || !moment) return;
    const start = moment(startIso);
    const end = moment(endIso);
    drp.setStartDate(start);
    drp.setEndDate(end);
    if (typeof drp.callback === 'function') drp.callback(start, end, drp.chosenLabel);
  }, { startIso: START_ISO, endIso: END_ISO });
  await page.waitForTimeout(6000);

  const hasGrid = await waitForGrid(page, 1, 30000);
  if (!hasGrid) {
    console.log('  No production grid loaded -- skipping GX section this run.');
    return [];
  }
  await expandGridLimit(page);
  await page.waitForTimeout(2000);

  const records = await page.evaluate(() => {
    const grid = w2ui['grid'];
    if (!grid || !grid.records) return [];
    return grid.records.map(r => {
      const actual_point = parseFloat(r.actual_point || 0) || 0;
      const agents = Array.isArray(r.agents)
        ? r.agents.filter(a => a && typeof a === 'object').map(a => ({
            name: (a.name || a.agent_name || '').trim(),
            agent_type: a.agent_type || '',
          })).filter(a => a.name)
        : [];
      const cb_date = r.cb_date || '';
      const isChargedBack = !!(cb_date && String(cb_date).trim() !== '' && String(cb_date).trim() !== '0000-00-00');
      const isHeld = String(r.pending_submission || '').trim() === '1';
      return { client: r.client_name || '', points: actual_point, agents, isChargedBack, isHeld };
    });
  });
  console.log(`  ${records.length} production records this month (base scope)`);
  return records;
}

function computeGX(prodRecords, rosterNameSet) {
  const points = {}; // writing agent -> net points
  for (const r of prodRecords) {
    if (r.isChargedBack || r.isHeld) continue;
    const writer = r.agents.find(a => a.agent_type === 'writing_agent') || r.agents[0];
    if (!writer) continue;
    const key = normName(writer.name);
    if (!rosterNameSet.has(key)) continue;
    points[writer.name] = (points[writer.name] || 0) + r.points;
  }
  const top3 = Object.entries(points)
    .map(([name, pts]) => ({ name, points: +pts.toFixed(1) }))
    .sort((a, b) => b.points - a.points)
    .slice(0, 3);
  return { points_all: points, gx_top3: top3 };
}

(async () => {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });

  const browser = await chromium.launch({ headless: false, slowMo: 60 });
  const context = await browser.newContext({ acceptDownloads: true });
  const page = await context.newPage();
  await page.setViewportSize({ width: 1600, height: 900 });

  const report = {
    generated_at: new Date().toISOString(),
    team: TEAM_NAME,
    for_month: `${MON_SHORT} ${YEAR}`,
    month_range: `1 ${MON_SHORT} ${YEAR} - ${TODAY_DAY} ${MON_SHORT} ${YEAR}`,
  };

  try {
    await login(page);

    const roster = await scrapeElevationRoster(page);
    report.roster = roster;
    const rosterNameSet = new Set(roster.map(r => normName(r.name)));

    const appointments = await scrapeAppointmentsThisMonth(page);
    const { activity_top3, closing_top3 } = computeActivityAndClosing(appointments, rosterNameSet);
    report.activity_top3 = activity_top3;
    report.closing_top3 = closing_top3;
    report.closing_min_sample = MIN_CLOSING_SAMPLE;

    const production = await scrapeProductionThisMonth(page);
    const { gx_top3 } = computeGX(production, rosterNameSet);
    report.gx_top3 = gx_top3;

    // Recruits this month (from roster, for a human GX-qualification cross-check)
    report.recruits_this_month = roster.filter(r => String(r.start_date || '').startsWith(YM_SLASH) || String(r.start_date || '').startsWith(YM_DASH));

    // Licensing snapshot (has test date / no test date)
    report.licensing = {
      has_test_date: roster.filter(r => r.test_date_fl).map(r => ({ name: r.name, test_date: r.test_date_fl })),
      no_test_date: roster.filter(r => !r.test_date_fl && r.pre_license_date).map(r => r.name),
    };

    fs.writeFileSync(OUT_FILE, JSON.stringify(report, null, 2));
    console.log('\nSaved to', OUT_FILE);
    console.log('SCRAPE_COMPLETE');
  } catch (err) {
    console.error('ERROR:', err.message);
    console.error(err.stack);
    fs.writeFileSync(OUT_FILE, JSON.stringify(report, null, 2));
    process.exit(1);
  } finally {
    await browser.close();
  }
})();
