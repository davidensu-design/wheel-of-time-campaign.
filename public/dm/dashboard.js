/* DM dashboard — stats, recent activity and latest sessions from /api/dm/dashboard. */
import { api, esc, fmtDate, toast, STATUS_LABEL, refreshIcons } from '../common.js';
import { renderDmShell, guardDmPage, showDmEmail, pageError } from './shell.js';

const statsEl = document.getElementById('stats');
const activityEl = document.getElementById('activityCard');
const sessionsEl = document.getElementById('sessionsCard');

function statCard(label, value) {
  return `<div class="stat-card"><div class="stat-label">${esc(label)}</div><div class="stat-value">${value}</div></div>`;
}

function renderDashboard(data) {
  const c = data.counts || {};
  statsEl.innerHTML = [
    statCard('Player Characters', c.pcs ?? 0),
    statCard('NPCs', c.npcs ?? 0),
    statCard('Sessions', `${c.sessionsPlayed ?? 0} played` + (c.sessionsPlanned ? ` · ${c.sessionsPlanned} planned` : '')),
    statCard('Publishing Queue', `${c.pending ?? 0} pending · ${c.published ?? 0} live`),
  ].join('');

  const recent = data.recent || [];
  activityEl.innerHTML = recent.length
    ? recent.map((r) => `<div class="activity-item">
        <span>${esc(r.action)} — ${esc(r.label || r.entityType)}</span>
        <span class="when">${esc(fmtDate(r.createdAt))}</span>
      </div>`).join('')
    : `<div class="empty-state"><div class="symbol">&#10022;</div><h4>The chronicle awaits</h4><p>Your campaign activity will appear here.</p></div>`;

  const latest = data.latestSessions || [];
  sessionsEl.innerHTML = latest.length
    ? latest.map((s) => `<div class="session-link-row">
        <span>#${s.number ?? '—'} · ${esc(s.title)}</span>
        <span><span class="badge badge-${s.visibility}">${s.visibility}</span> ${esc(STATUS_LABEL[s.status] || s.status)}</span>
      </div>`).join('')
    : `<div class="empty-state"><div class="symbol">&#9776;</div><h4>No sessions yet</h4><p>Session notes and summaries will appear here.</p></div>`;
}

(async function boot() {
  renderDmShell('overview');
  const session = await guardDmPage();
  if (!session) return;
  showDmEmail(session);

  try {
    const data = await api.get('/dm/dashboard');
    renderDashboard(data);
    const name = data.campaign?.name;
    if (name) document.querySelector('.welcome h3').textContent = `Welcome, Director — ${name}`;
  } catch (err) {
    pageError(statsEl.closest('section'), err.message || 'The dashboard could not be loaded.');
    activityEl.innerHTML = '';
    sessionsEl.innerHTML = '';
    toast(err.message, 'error');
  }
  refreshIcons();
})();
