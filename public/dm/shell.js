/* DM layout: shared sidebar + topbar shell for every Dungeon Master page. */
import { esc, getSession, requireDmSession, signOutDm, toast } from '../common.js';

const COMING_SOON = ['locations', 'quests', 'timeline'];

const NAV = [
  { label: 'Campaign' },
  { id: 'overview', href: 'index.html', text: 'Overview', icon: 'home' },
  { id: 'characters', href: 'characters.html', text: 'Characters & NPCs', icon: 'users' },
  { id: 'sessions', href: 'sessions.html', text: 'Sessions', icon: 'scroll-text', soon: false },
  { id: 'locations', text: 'Maps & Locations', icon: 'map', soon: true },
  { id: 'quests', text: 'Quests', icon: 'flag', soon: true },
  { id: 'timeline', text: 'Timeline', icon: 'clock', soon: true },
  { label: 'Management' },
  { id: 'portal', text: 'Player Portal', icon: 'globe', soon: true },
  { id: 'publishing', href: 'publishing.html', text: 'Publishing', icon: 'send' },
  { id: 'settings', href: 'settings.html', text: 'Settings', icon: 'settings' },
];

/* Inline SVG icons (Lucide paths) so the shell renders before the CDN resolves. */
const ICONS = {
  home: '<path d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/>',
  users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  'scroll-text': '<path d="M15 12h-5"/><path d="M15 8h-5"/><path d="M19 17V5a2 2 0 0 0-2-2H4"/><path d="M8 21h12a2 2 0 0 0 2-2v-1a1 1 0 0 0-1-1H11a1 1 0 0 0-1 1v1a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v2a1 1 0 0 0 1 1h3"/>',
  map: '<path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="m9 3 0 15"/><path d="m15 6 0 15"/>',
  flag: '<path d="M4 15s1-1 4-1 5 2 8 2 4-1 4-1V3s-1 1-4 1-5-2-8-2-4 1-4 1z"/><line x1="4" x2="4" y1="22" y2="15"/>',
  clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"/><path d="M2 12h20"/>',
  send: '<path d="m22 2-7 20-4-9-9-4Z"/><path d="M22 2 11 13"/>',
  settings: '<path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/>',
  logOut: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>',
  wheel: '<circle cx="32" cy="32" r="27"/><circle cx="32" cy="32" r="21" stroke-width="1.2" opacity=".7"/><circle cx="32" cy="32" r="4.5"/>',
};

const icon = (name, size = 16) => {
  const body = ICONS[name] ?? ICONS.wheel;
  return `<svg viewBox="${name === 'wheel' ? '0 0 64 64' : '0 0 24 24'}" width="${size}" height="${size}" fill="none" stroke="currentColor" stroke-width="${name === 'wheel' ? 2.2 : 2}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
};

/**
 * Render the sidebar shell. `active` is the nav id of the current page;
 * `content` selector is where the page's main content lives (defaults to `.main`).
 */
export function renderDmShell(active) {
  const root = document.getElementById('dmLayout');
  if (!root) return;
  root.innerHTML = `
    <aside class="sidebar">
      <div class="brand">
        <h1>The Wheel of Time</h1>
        <p>Director's Chronicle</p>
      </div>
      <nav>
        ${NAV.map((item) => {
          if (item.label) return `<div class="nav-label">${item.label}</div>`;
          if (item.soon) {
            return `<span class="nav-link nav-soon" title="Coming in a future phase">${icon(item.icon)}<span>${esc(item.text)}</span><em class="soon-tag">soon</em></span>`;
          }
          return `<a href="${item.href}" class="nav-link${item.id === active ? ' active' : ''}">${icon(item.icon)}<span>${esc(item.text)}</span></a>`;
        }).join('')}
      </nav>
      <div class="sidebar-foot">
        <span class="dm-email" id="dmEmail"></span>
        <button type="button" class="btn btn-ghost btn-sm" id="signOutBtn">${icon('logOut', 14)} Sign out</button>
      </div>
    </aside>`;

  document.getElementById('signOutBtn').addEventListener('click', async () => {
    await signOutDm();
    window.location.href = '../index.html';
  });
}

/** Fill the email in the sidebar footer once the session is known. */
export function showDmEmail(user) {
  const el = document.getElementById('dmEmail');
  if (el && user?.email) el.textContent = user.email;
}

/** Guard: require a DM session before a page does anything; returns the session or null. */
export async function guardDmPage() {
  try {
    return await requireDmSession();
  } catch (err) {
    toast(err.message || 'Please sign in.', 'error');
    const back = document.createElement('div');
    back.className = 'modal-back open';
    back.innerHTML = `<div class="modal" role="dialog" aria-modal="true">
      <h3>Director sign-in required</h3>
      <p>This page is only available to the Dungeon Master.</p>
      <div class="actions"><a class="btn btn-gold" href="../index.html">Back to the gate</a></div></div>`;
    document.body.appendChild(back);
    return null;
  }
}

/** Standard error banner helper for DM pages. */
export function pageError(container, message) {
  container.innerHTML = `<div class="empty-state"><div class="symbol">⌕</div>
    <h4>Something went wrong</h4><p>${esc(message)}</p></div>`;
}

export { COMING_SOON, icon as dmIcon };
