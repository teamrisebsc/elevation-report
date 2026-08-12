/**
 * build_elevation_report_html.js
 * Reads data/elevation_report_data.json (produced by elevation_report_data.js)
 * and renders data/elevation_report.html -- a Team RISE-teal styled report
 * combining the Activity / Closing Ratio / GX Top-3 leaderboard with a
 * roster + licensing snapshot for Team Elevation.
 *
 * Usage: node build_elevation_report_html.js
 */
const fs = require('fs');
const path = require('path');

const DATA_DIR = path.join(__dirname, 'data');
const IN_FILE = path.join(DATA_DIR, 'elevation_report_data.json');
const OUT_FILE = path.join(DATA_DIR, 'elevation_report.html');

if (!fs.existsSync(IN_FILE)) {
  console.error(`ERROR: ${IN_FILE} not found -- run "node elevation_report_data.js" first.`);
  process.exit(1);
}
const data = JSON.parse(fs.readFileSync(IN_FILE, 'utf8'));

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function medal(i) {
  return ['🥇', '🥈', '🥉'][i] || `${i + 1}.`;
}

function podiumRows(items, renderLine) {
  if (!items || items.length === 0) {
    return '<p class="empty">Not enough data yet this month.</p>';
  }
  return `<ol class="podium">${items.map((item, i) => `<li><span class="medal">${medal(i)}</span><span class="line">${renderLine(item)}</span></li>`).join('')}</ol>`;
}

const activityHtml = podiumRows(data.activity_top3, item => `<strong>${esc(item.name)}</strong> — ${item.count} appointment${item.count === 1 ? '' : 's'}`);
const closingHtml = podiumRows(data.closing_top3, item => `<strong>${esc(item.name)}</strong> — ${item.ratio}% (${item.sales}/${item.outcomes})`);
const gxHtml = podiumRows(data.gx_top3, item => `<strong>${esc(item.name)}</strong> — ${item.points.toLocaleString()} pts`);

const recruits = data.recruits_this_month || [];
const recruitsHtml = recruits.length
  ? `<ul class="plain-list">${recruits.map(r => `<li>${esc(r.name)} <span class="muted">(started ${esc(r.start_date)})</span></li>`).join('')}</ul>`
  : '<p class="empty">No new recruits logged yet this month.</p>';

const lic = data.licensing || { has_test_date: [], no_test_date: [] };
const licensingHtml = `
  <div class="lic-col">
    <h4>Test date on file</h4>
    ${lic.has_test_date.length ? `<ul class="plain-list">${lic.has_test_date.map(r => `<li>${esc(r.name)} <span class="muted">— ${esc(r.test_date)}</span></li>`).join('')}</ul>` : '<p class="empty">None</p>'}
  </div>
  <div class="lic-col">
    <h4>Pre-licensed, no test date yet</h4>
    ${lic.no_test_date.length ? `<ul class="plain-list">${lic.no_test_date.map(n => `<li>${esc(n)}</li>`).join('')}</ul>` : '<p class="empty">None</p>'}
  </div>
`;

const roster = data.roster || [];

const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Team Elevation Report — ${esc(data.for_month || '')}</title>
<style>
  :root {
    --teal: #008B8B;
    --teal-dark: #006666;
    --teal-soft: #e6f5f5;
    --ink: #1c2b2b;
    --muted: #5c6f6f;
    --bg: #f7fbfb;
    --surface: #ffffff;
    --border: #d8e9e9;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    background: var(--bg);
    color: var(--ink);
    font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Arial, sans-serif;
    padding: 32px 16px 64px;
  }
  .wrap { max-width: 880px; margin: 0 auto; }
  header {
    background: linear-gradient(135deg, var(--teal), var(--teal-dark));
    color: #fff;
    border-radius: 14px;
    padding: 28px 32px;
    margin-bottom: 24px;
  }
  header .eyebrow { font-size: 13px; letter-spacing: 0.08em; text-transform: uppercase; opacity: 0.85; }
  header h1 { margin: 4px 0 0; font-size: 28px; }
  header .sub { margin-top: 6px; font-size: 14px; opacity: 0.9; }
  section {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 20px 24px;
    margin-bottom: 18px;
  }
  h2 {
    margin: 0 0 14px;
    font-size: 18px;
    color: var(--teal-dark);
    border-bottom: 2px solid var(--teal-soft);
    padding-bottom: 8px;
  }
  .leaderboard-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 16px; }
  .board { background: var(--teal-soft); border-radius: 10px; padding: 14px 16px; }
  .board h3 { margin: 0 0 10px; font-size: 14px; color: var(--teal-dark); text-transform: uppercase; letter-spacing: 0.04em; }
  .podium { list-style: none; margin: 0; padding: 0; }
  .podium li { display: flex; align-items: baseline; gap: 8px; padding: 5px 0; font-size: 14px; }
  .medal { font-size: 16px; width: 22px; }
  .plain-list { list-style: none; margin: 0; padding: 0; }
  .plain-list li { padding: 3px 0; font-size: 14px; }
  .muted { color: var(--muted); font-size: 12.5px; }
  .empty { color: var(--muted); font-size: 13.5px; font-style: italic; margin: 0; }
  .lic-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 20px; }
  .lic-col h4 { margin: 0 0 8px; font-size: 13px; color: var(--teal-dark); }
  table.roster { width: 100%; border-collapse: collapse; font-size: 13px; }
  table.roster th, table.roster td { text-align: left; padding: 6px 8px; border-bottom: 1px solid var(--border); }
  table.roster th { color: var(--teal-dark); font-size: 11px; text-transform: uppercase; letter-spacing: 0.03em; }
  footer { text-align: center; color: var(--muted); font-size: 12px; margin-top: 24px; }
  .notes { font-size: 12.5px; color: var(--muted); line-height: 1.5; }
  @media (max-width: 600px) {
    .lic-grid { grid-template-columns: 1fr; }
  }
</style>
</head>
<body>
<div class="wrap">
  <header>
    <div class="eyebrow">Team Elevation • Dwight Dillon &amp; Kander McInnis</div>
    <h1>Elevation Report</h1>
    <div class="sub">${esc(data.for_month || '')} • ${esc(data.month_range || '')}</div>
  </header>

  <section>
    <h2>Leaderboard — Top 3</h2>
    <div class="leaderboard-grid">
      <div class="board">
        <h3>Activity</h3>
        ${activityHtml}
      </div>
      <div class="board">
        <h3>Closing Ratio</h3>
        ${closingHtml}
        <p class="muted" style="margin-top:8px;">Min. ${esc(data.closing_min_sample)} reported outcomes to qualify.</p>
      </div>
      <div class="board">
        <h3>GX (Net Points MTD)</h3>
        ${gxHtml}
      </div>
    </div>
  </section>

  <section>
    <h2>New Recruits This Month (${recruits.length})</h2>
    ${recruitsHtml}
  </section>

  <section>
    <h2>Licensing Pipeline</h2>
    <div class="lic-grid">
      ${licensingHtml}
    </div>
  </section>

  <section>
    <h2>Full Roster (${roster.length})</h2>
    <table class="roster">
      <thead><tr><th>Name</th><th>Level</th><th>Recruiter</th><th>Start Date</th></tr></thead>
      <tbody>
        ${roster.map(r => `<tr><td>${esc(r.name)}</td><td>${esc(r.level_code)}</td><td>${esc(r.recruiter)}</td><td>${esc(r.start_date)}</td></tr>`).join('')}
      </tbody>
    </table>
  </section>

  <p class="notes">
    Married-couple numbers are shown per individual, not merged — cross-check by hand if a leaderboard name is part of a couple.
    "GX" here is net production points this month, not a full GX qualification check (3 recruits + 15,000 points) — see the Roster and New Recruits sections above to check that by hand.
  </p>

  <footer>Generated ${esc(new Date(data.generated_at || Date.now()).toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' }))} • Team Elevation Report</footer>
</div>
</body>
</html>
`;

fs.writeFileSync(OUT_FILE, html);
console.log('Saved', OUT_FILE);
console.log('BUILD_COMPLETE');
