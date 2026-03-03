import fetch from 'node-fetch';
import { Mailer } from './mailerScript.js';

const {
  JIRA_DOMAIN,
  JIRA_EMAIL,
  JIRA_TOKEN,
  JIRA_PROJECT_KEY
} = process.env;

// Deviation thresholds
const DEV_THRESHOLD   = 0.20;    // 20% for "on‑target"
const MAJOR_THRESHOLD = 0.50;    // >50% for "major miss"

const DEVELOPERS = [];

const auth = Buffer.from(`${JIRA_EMAIL}:${JIRA_TOKEN}`).toString('base64');

async function fetchAccountId(email) {
  const url = `https://${JIRA_DOMAIN}/rest/api/3/user/search?query=${encodeURIComponent(email)}`;
  const res = await fetch(url, {
    headers: {
      'Authorization': `Basic ${auth}`,
      'Accept': 'application/json'
    }
  });
  if (!res.ok) {
    const text = await res.text();
    throw new Error(`Failed to fetch user by email: ${res.status} ${res.statusText} — ${text}`);
  }
  const users = await res.json();
  if (!users.length) throw new Error(`No Jira user found for email ${email}`);
  return users[0].accountId;
}

/**
 * Fetch all issues assigned to a user within the current month.
 */
async function fetchIssuesForUser(accountId) {
  const allIssues = [];
  let nextPageToken = null;

  // Only issues where THIS user logged time this month.
  // (Optional) If you still want to restrict to assigned items, add: AND assignee = "<accountId>"
  const jql =
    `project = ${JIRA_PROJECT_KEY} ` +
    `AND worklogDate >= startOfMonth() ` +
    `AND worklogAuthor = "${accountId}"` +
    `AND assignee = "${accountId}"`;

  while (true) {
    const url = `https://${JIRA_DOMAIN}/rest/api/3/search/jql`;
    const body = {
      jql,
      fields: ["summary", "timeoriginalestimate"],
      maxResults: 100,
      ...(nextPageToken ? { nextPageToken } : {})
    };

    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Accept': 'application/json',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(body)
    });

    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Jira API error (search/jql): ${res.status} ${res.statusText} — ${text}`);
    }

    const data = await res.json();
    if (!Array.isArray(data.issues)) {
      throw new Error(`Unexpected Jira response: missing 'issues' array`);
    }

    allIssues.push(...data.issues);
    if (data.isLast) break;
    nextPageToken = data.nextPageToken;
    if (!nextPageToken) break;
  }

  return allIssues.map(issue => ({
    key: issue.key,
    estimate: (issue.fields.timeoriginalestimate || 0) / 3600
  }));
}

async function fetchDevActualForIssue(accountId,issueKey) {

  const now = new Date();
  const fromDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0));
  const toDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0));
  
  let startAt = 0;
  let totalSeconds = 0;

  while (true) {
    const url = `https://${JIRA_DOMAIN}/rest/api/3/issue/${issueKey}/worklog?startAt=${startAt}&maxResults=100`;
    const res = await fetch(url, {
      headers: {
        'Authorization': `Basic ${auth}`,
        'Accept': 'application/json'
      }
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Jira worklog error: ${res.status} ${res.statusText} — ${text}`);
    }

    const data = await res.json();

    for (const wl of data.worklogs || []) {
      if (wl?.author?.accountId !== accountId) continue;
      // wl.started is an ISO timestamp with timezone, safe to parse
      const started = wl.started ? new Date(wl.started) : null;
      if (!started) continue;
      if (started < fromDate || started >= toDate) continue;

      totalSeconds += wl.timeSpentSeconds || 0;
    }

    if (!data.worklogs || data.worklogs.length < 100) break;
    startAt += 100;
  }

  return totalSeconds / 3600; // hours
}


async function fetchTicketsForUser(accountId) {
  const issues = await fetchIssuesForUser(accountId);
  const tickets = [];

  for (const { key, estimate } of issues) {
    const actual = await fetchDevActualForIssue(accountId, key);
    tickets.push({ key, estimate, actual });
  }

  return tickets;
}

function analyzeTickets(tickets) {
  const withEstimate   = tickets.filter(t => t.estimate > 0);
  const withNoEstimate = tickets.filter(t => t.estimate === 0);
  const withNoActual   = tickets.filter(t => t.actual === 0);
  const withinTh = withEstimate.filter(t => Math.abs(t.actual - t.estimate)/t.estimate <= DEV_THRESHOLD);
  const majorMisses = withEstimate.filter(t => Math.abs(t.actual - t.estimate)/t.estimate > MAJOR_THRESHOLD);

  const estimateSum = withEstimate.reduce((sum, t) => sum + t.estimate, 0);
  const actualSum   = withEstimate.reduce((sum, t) => sum + t.actual,   0);

  return {
    kpi: withEstimate.length ? (withinTh.length/withEstimate.length)*100 : 0,
    total:         tickets.length,
    withEstimate:   withEstimate.length,
    withNoEstimate: withNoEstimate.length,
    withNoActual:   withNoActual.length,
    majorMisses:    majorMisses.length,
    avgEstimate:    withEstimate.length ? (estimateSum/withEstimate.length) : 0,
    avgActual:      withEstimate.length ? (actualSum/withEstimate.length) : 0
  };
}

function generateHtmlReport(resultsPerDev) {
  let html = `
    <h2 style=\"font-family:sans-serif;\">🧾 Jira Estimate Accuracy Report</h2>
    <div style=\"font-family:sans-serif; margin-bottom: 20px;\">
      <h3>Legend</h3>
      <table style=\"border-collapse: collapse;\" cellpadding=\"6\" border=\"1\">
        <thead style=\"background-color: #f4f4f4;\">
          <tr><th>Color</th><th>Meaning</th><th>Applies To</th></tr>
        </thead>
        <tbody>
          <tr><td style=\"color: #2ecc71; font-weight:bold;\">Green</td><td>Within ±${(DEV_THRESHOLD*100).toFixed(0)}%</td><td>KPI ≥ 70%, low missing/major misses</td></tr>
          <tr><td style=\"color: #f39c12; font-weight:bold;\">Orange</td><td>Slight deviation</td><td>Outside ±${(DEV_THRESHOLD*100).toFixed(0)}%</td></tr>
          <tr><td style=\"color: #e74c3c; font-weight:bold;\">Red</td><td>Major deviation</td><td>>${(MAJOR_THRESHOLD*100).toFixed(0)}% off</td></tr>
        </tbody>
      </table>
    </div>

    <h3 style=\"font-family:sans-serif;\">Overview</h3>
    <table style=\"font-family:sans-serif; border-collapse: collapse; width:100%; max-width:900px;\" border=\"1\" cellpadding=\"6\">
      <thead style=\"background-color: #f4f4f4;\">
        <tr><th>Developer</th><th>KPI (±${(DEV_THRESHOLD*100).toFixed(0)}%)</th><th>Total</th><th>With Estimate</th><th>No Estimate</th><th>0 Time</th><th>Major Misses</th><th>Avg Dev (%)</th><th>Avg Est (h)</th><th>Avg Act (h)</th></tr>
      </thead>
      <tbody>
  `;

  const getColor = (val, green, orange) => val >= green ? '#2ecc71' : (val >= orange ? '#f39c12' : '#e74c3c');

  for (const dev of resultsPerDev) {
    const s = dev.stats;
    const noEstimatePct = s.total ? (s.withNoEstimate/s.total)*100 : 0;
    const majorMissPct  = s.withEstimate? (s.majorMisses/s.withEstimate)*100 :0;
    const totalDev = dev.tickets.filter(t=>t.estimate>0)
                     .reduce((sum,t)=> sum + Math.abs(t.actual - t.estimate)/t.estimate,0);
    const avgDev = s.withEstimate ? (totalDev/s.withEstimate)*100 : 0;

    html += `
      <tr>
        <td>${dev.name}</td>
        <td style=\"color:${getColor(s.kpi,70,50)};font-weight:bold;\">${s.kpi.toFixed(1)}%</td>
        <td>${s.total}</td>
        <td>${s.withEstimate}</td>
        <td style=\"color:${getColor(100-noEstimatePct,90,80)};\">${s.withNoEstimate}</td>
        <td>${s.withNoActual}</td>
        <td style=\"color:${getColor(100-majorMissPct,90,80)};\">${s.majorMisses}</td>
        <td style=\"color:${getColor(100-avgDev,90,70)};\">${avgDev.toFixed(1)}%</td>
        <td>${s.avgEstimate.toFixed(1)}</td>
        <td>${s.avgActual.toFixed(1)}</td>
      </tr>
    `;
  }

  html += `</tbody></table><br><hr><br>
    <div style=\"font-family:sans-serif;font-size:14px;\">
      <strong>Guide:</strong><br>
      <span style=\"color:#f39c12;font-weight:bold;\">Orange</span>: >${(DEV_THRESHOLD*100).toFixed(0)}% ≤ ${(MAJOR_THRESHOLD*100).toFixed(0)}%<br>
      <span style=\"color:#e74c3c;font-weight:bold;\">Red</span>: >${(MAJOR_THRESHOLD*100).toFixed(0)}% off
    </div>`;

  for (const dev of resultsPerDev) {
    html += `<h3 style=\"font-family:sans-serif;\">Details for ${dev.name}</h3>` +
            `<table style=\"font-family:sans-serif;border-collapse: collapse;width:100%;max-width:800px;\" border=\"1\" cellpadding=\"6\">` +
            `<thead style=\"background-color:#f4f4f4;\"><tr><th>Issue</th><th>Est (h)</th><th>Act (h)</th></tr></thead><tbody>`;
    for (const t of dev.tickets) {
      const devPct = t.estimate>0 ? Math.abs(t.actual-t.estimate)/t.estimate : 0;
      const style = devPct>MAJOR_THRESHOLD
                   ? 'style=\"color:#e74c3c;\"'
                   : (devPct>DEV_THRESHOLD ? 'style=\"color:#f39c12;\"' : '');
      html += `<tr><td><a href=\"https://${JIRA_DOMAIN}/browse/${t.key}\" target=\"_blank\">${t.key}</a></td>` +
              `<td>${t.estimate.toFixed(1)}</td><td ${style}>${t.actual.toFixed(1)}</td></tr>`;
    }
    html += `</tbody></table><br>`;
  }

  return html;
}
(async () => {
  try {
    const resultsPerDev = [];
    for (const dev of DEVELOPERS) {
      const accountId = await fetchAccountId(dev.email);
      const tickets = await fetchTicketsForUser(accountId);
      const stats   = analyzeTickets(tickets);
      console.log(stats)
      resultsPerDev.push({ name: dev.name, stats, tickets });
    }

    const html = generateHtmlReport(resultsPerDev);
    console.log(html)
    new Mailer().sendMail(
      'adrian.pripon@everymatrix.com',
      'adrian.pripon@everymatrix.com',
      '',
      'Jira Estimate Accuracy Report',
      html,
      null
    );
  } catch (err) {
    console.error('Error:', err.message);
    process.exit(1);
  }
})();
