import { createIcons, icons } from 'https://cdn.jsdelivr.net/npm/lucide@latest/+esm';

const API = '/api';

export function refreshIcons() {
  try { createIcons({ icons }); } catch (e) { /* icons are decorative */ }
}

export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* Minimal, safe markdown: ## headings, - lists, **bold**, *italic*, paragraphs. */
export function md(text) {
  const lines = String(text ?? '').replace(/\r/g, '').split('\n');
  const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/(^|[^*])\*(?!\s)(.+?)\*/g, '$1<em>$2</em>');
  let html = '', list = false, para = [];
  const flushPara = () => { if (para.length) { html += `<p>${para.map(inline).join('<br>')}</p>`; para = []; } };
  const closeList = () => { if (list) { html += '</ul>'; list = false; } };
  for (const raw of lines) {
    const line = raw.trimEnd();
    if (!line.trim()) { flushPara(); closeList(); continue; }
    const h = line.match(/^#{1,4}\s+(.*)$/);
    if (h) { flushPara(); closeList(); html += `<h3>${inline(h[1])}</h3>`; continue; }
    const li = line.match(/^\s*[-*]\s+(.*)$/);
    if (li) { flushPara(); if (!list) { html += '<ul>'; list = true; } html += `<li>${inline(li[1])}</li>`; continue; }
    closeList(); para.push(line);
  }
  flushPara(); closeList();
  return html;
}

/* ---------------------------------------------------------------- API ----- */

export class ApiError extends Error {
  constructor(message, status, locked = false) {
    super(message);
    this.status = status;
    this.locked = locked;
  }
}

async function request(method, path, body, retried = false) {
  const headers = {};
  const session = getSession();
  if (session?.access_token) headers.authorization = `Bearer ${session.access_token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  const res = await fetch(API + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  // A 401 halfway through usually means the cached token expired: refresh once.
  if (res.status === 401 && !retried) {
    const fresh = await refreshToken();
    if (fresh) return request(method, path, body, true);
  }
  if (!res.ok) throw new ApiError(data?.error || 'Something went wrong.', res.status, !!data?.locked);
  return data;
}

async function refreshToken() {
  const user = window.netlifyIdentity?.currentUser?.();
  if (!user?.jwt) return null;
  try {
    const token = await user.jwt();
    storeSession({ ...(getSession() || {}), access_token: token, expires_at: Date.now() + 50_000 });
    return token;
  } catch { return null; }
}

export const api = {
  get: (path) => request('GET', path),
  post: (path, body) => request('POST', path, body),
  patch: (path, body) => request('PATCH', path, body),
  put: (path, body) => request('PUT', path, body),
  del: (path) => request('DELETE', path),
};

/* ----------------------------------------------------------- Identity ----- */

let identityWidget = null;

export function getSession() {
  try { return JSON.parse(sessionStorage.getItem('wot_identity') || 'null'); } catch { return null; }
}

function storeSession(user) {
  if (user) sessionStorage.setItem('wot_identity', JSON.stringify(user));
  else sessionStorage.removeItem('wot_identity');
}

export function loadIdentity() {
  if (identityWidget) return;
  identityWidget = document.createElement('script');
  identityWidget.src = 'https://identity.netlify.com/v1/netlify-identity-widget.js';
  document.head.appendChild(identityWidget);
}

/* Wrap the widget's modal flow in a promise; resolves with the user's token. */
function identityLogin() {
  return new Promise((resolve, reject) => {
    loadIdentity();
    const widget = window.netlifyIdentity;
    if (!widget) return reject(new Error('Sign-in is still loading. Please try again in a moment.'));
    const stop = () => {
      widget.off('login', onLogin);
      widget.off('error', onError);
      widget.close();
    };
    const onLogin = (user) => { stop(); resolve(user); };
    const onError = (err) => { stop(); reject(new Error(err?.message || 'Sign-in failed.')); };
    widget.on('login', onLogin);
    widget.on('error', onError);
    widget.open();
  });
}

/* Ensure a usable DM session exists; returns { access_token } or redirects on failure. */
export async function requireDmSession() {
  let session = getSession();
  if (session?.access_token && session.expires_at && session.expires_at > Date.now() + 30_000) return session;

  const widget = await new Promise((resolve) => {
    loadIdentity();
    const w = window.netlifyIdentity;
    if (w) return resolve(w);
    window.addEventListener('netlify-identity-ready', () => resolve(window.netlifyIdentity), { once: true });
    setTimeout(() => resolve(null), 8000);
  });

  if (!widget) throw new Error('Could not reach the sign-in service. Check your connection and reload.');
  if (!widget.currentUser()) {
    try { await identityLogin(); } catch { /* fall through to the API check below */ }
  }

  const user = widget.currentUser();
  if (user?.jwt?.()) {
    const token = await user.jwt();
    // The /api/dm/me round-trip confirms the server accepts this account.
    const me = await api.get('/dm/me');
    session = { access_token: token, expires_at: Date.now() + 50_000, email: me.user?.email || user.email };
    storeSession(session);
    return session;
  }
  throw new Error('Please sign in to continue.');
}

export async function signOutDm() {
  try { window.netlifyIdentity?.currentUser()?.logout?.(); } catch { /* ignore */ }
  storeSession(null);
}

/* ------------------------------------------------------------- UI ------- */

export function toast(message, type = 'ok') {
  let box = document.querySelector('.toasts');
  if (!box) { box = document.createElement('div'); box.className = 'toasts'; document.body.appendChild(box); }
  const el = document.createElement('div');
  el.className = 'toast' + (type === 'error' ? ' error' : '');
  el.textContent = message;
  box.appendChild(el);
  setTimeout(() => el.remove(), type === 'error' ? 6000 : 3000);
}

export function confirmDialog(title, text, confirmLabel = 'Confirm', danger = false) {
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'modal-back open';
    back.innerHTML = `<div class="modal" role="dialog" aria-modal="true">
      <h3>${esc(title)}</h3><p>${esc(text)}</p>
      <div class="actions"><button class="btn" data-no>Cancel</button>
      <button class="btn ${danger ? 'btn-wine' : 'btn-gold'}" data-yes>${esc(confirmLabel)}</button></div></div>`;
    const done = (v) => { back.remove(); resolve(v); };
    back.addEventListener('click', (e) => { if (e.target === back) done(false); });
    back.querySelector('[data-no]').onclick = () => done(false);
    back.querySelector('[data-yes]').onclick = () => done(true);
    document.body.appendChild(back);
    back.querySelector('[data-yes]').focus();
  });
}

export function debounce(fn, ms = 200) {
  let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

export function fmtDate(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return isNaN(d) ? String(iso) : d.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

/* Scale a picked image down client-side, then hand back a JPEG blob for upload. */
export function resizeImageBlob(file, max = 1024) {
  return new Promise((resolve, reject) => {
    if (!file || !file.type.startsWith('image/')) return reject(new Error('Please choose an image file.'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * scale); c.height = Math.round(img.height * scale);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      c.toBlob((blob) => {
        if (!blob) return reject(new Error('That image could not be processed.'));
        if (blob.size > 4 * 1024 * 1024) return reject(new Error('Images must be under 4 MB.'));
        resolve(new File([blob], 'portrait.jpg', { type: 'image/jpeg' }));
      }, 'image/jpeg', 0.85);
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That image could not be read.')); };
    img.src = url;
  });
}

export const WHEEL_SVG = (cls = '') => `<svg class="${cls}" viewBox="0 0 64 64" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true">
  <circle cx="32" cy="32" r="27"/><circle cx="32" cy="32" r="21" stroke-width="1.2" opacity=".7"/><circle cx="32" cy="32" r="4.5"/>
  ${[0, 1, 2, 3, 4, 5, 6].map((i) => { const a = (i * 360 / 7 - 90) * Math.PI / 180; return `<line x1="${(32 + 4.5 * Math.cos(a)).toFixed(2)}" y1="${(32 + 4.5 * Math.sin(a)).toFixed(2)}" x2="${(32 + 27 * Math.cos(a)).toFixed(2)}" y2="${(32 + 27 * Math.sin(a)).toFixed(2)}"/>`; }).join('')}
</svg>`;

export function initials(name) {
  return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
}

export const STATUS_LABEL = { alive: 'Alive', dead: 'Deceased', missing: 'Missing', unknown: 'Unknown', planned: 'Planned', played: 'Played' };
export const VISIBILITY_LABEL = { private: 'Private', pending: 'Pending', published: 'Published' };
