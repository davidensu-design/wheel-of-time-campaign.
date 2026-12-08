import { createIcons, icons } from 'https://cdn.jsdelivr.net/npm/lucide@latest/+esm';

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
    back.className = 'modal-back';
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

/* Downscale a picked image to a small JPEG data URL (keeps the database light). */
export function resizeImage(file, max = 480) {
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
      resolve(c.toDataURL('image/jpeg', 0.82));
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
