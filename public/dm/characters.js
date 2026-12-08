/* DM Characters & NPCs — gallery wired to /api/dm/characters. */
import {
  api, esc, toast, confirmDialog, debounce, fmtDate, resizeImageBlob,
  initials, STATUS_LABEL, VISIBILITY_LABEL, refreshIcons, getSession,
} from '../common.js';
import { renderDmShell, guardDmPage, showDmEmail, pageError } from './shell.js';

const gallery = document.getElementById('gallery');
const search = document.getElementById('search');
const main = document.getElementById('main');

let characters = [];
let activeFilter = 'all';
let expandedId = null;
let creating = false;

/* ------------------------------ data ------------------------------ */

async function load() {
  gallery.innerHTML = '<div class="empty-state"><div class="spinner" aria-label="Loading"></div></div>';
  try {
    const q = search.value.trim();
    const rows = await api.get('/dm/characters' + (q ? `?q=${encodeURIComponent(q)}` : ''));
    characters = Array.isArray(rows) ? rows : [];
    render();
  } catch (err) {
    pageError(gallery, err.message || 'The archive could not be opened.');
  }
}

async function createCharacter(fields) {
  const row = await api.post('/dm/characters', fields);
  characters.push(row);
  expandedId = row.id;
  toast(`${row.name} added to the archive.`);
  render();
  return row;
}

async function uploadPortrait(id, file) {
  const portrait = await resizeImageBlob(file);
  await fetch(`/api/dm/characters/${id}/image`, {
    method: 'PUT',
    headers: { 'content-type': portrait.type, authorization: `Bearer ${getSession()?.access_token}` },
    body: portrait,
  }).then(async (res) => {
    if (!res.ok) {
      const data = await res.json().catch(() => ({}));
      throw new Error(data.error || 'The portrait could not be saved.');
    }
  });
}

async function changeVisibility(row, visibility) {
  try {
    const updated = await api.patch(`/dm/characters/${row.id}`, { visibility });
    Object.assign(row, updated);
    toast(`"${row.name}" is now ${VISIBILITY_LABEL[visibility].toLowerCase()}.`);
    render();
  } catch (err) {
    toast(err.message, 'error');
  }
}

async function deleteCharacter(row) {
  const ok = await confirmDialog(
    'Delete this character?',
    `"${row.name}" will be removed from the archive, along with the portrait and session attendance. This cannot be undone.`,
    'Delete',
    true,
  );
  if (!ok) return;
  try {
    await api.del(`/dm/characters/${row.id}`);
    characters = characters.filter((c) => c.id !== row.id);
    if (expandedId === row.id) expandedId = null;
    toast(`"${row.name}" was deleted.`);
    render();
  } catch (err) {
    toast(err.message, 'error');
  }
}

/* ----------------------------- helpers ---------------------------- */

const visibilityBadge = (v) => `<span class="badge badge-${v}">${VISIBILITY_LABEL[v] || v}</span>`;
const statusBadge = (s) => `<span class="badge">${STATUS_LABEL[s] || s}</span>`;

function portraitStyle(row) {
  if (!row.imageUrl) return '';
  return ` style="background-image:url('${esc(row.imageUrl)}');background-size:cover;background-position:center"`;
}

function openEditor(row) {
  const back = document.createElement('div');
  back.className = 'modal-back open';
  back.innerHTML = `<div class="modal">
    <div class="modal-header">
      <h2>Edit Character</h2>
      <button type="button" class="btn btn-ghost btn-icon" data-close>&#10005;</button>
    </div>
    <form data-edit-form>
      <div class="form-grid">
        <div class="field full">
          <label>Name *</label>
          <input class="input" name="name" required maxlength="200" value="${esc(row.name)}">
        </div>
        <div class="field">
          <label>Type</label>
          <select class="select" name="kind">
            <option value="pc"${row.kind === 'pc' ? ' selected' : ''}>Player Character</option>
            <option value="npc"${row.kind === 'npc' ? ' selected' : ''}>Non-Player Character</option>
          </select>
        </div>
        <div class="field">
          <label>Title or role</label>
          <input class="input" name="title" maxlength="200" value="${esc(row.title)}" placeholder="e.g. Aes Sedai">
        </div>
        <div class="field">
          <label>Ancestry / origin</label>
          <input class="input" name="ancestry" maxlength="200" value="${esc(row.ancestry)}" placeholder="e.g. Andor">
        </div>
        <div class="field">
          <label>Status</label>
          <select class="select" name="status">
            ${['alive', 'dead', 'missing', 'unknown'].map((s) => `<option value="${s}"${row.status === s ? ' selected' : ''}>${STATUS_LABEL[s]}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Played by</label>
          <input class="input" name="playerName" maxlength="200" value="${esc(row.playerName)}" placeholder="Player name (PCs)">
        </div>
        <div class="field">
          <label>Visibility</label>
          <select class="select" name="visibility">
            ${['private', 'pending', 'published'].map((v) => `<option value="${v}"${row.visibility === v ? ' selected' : ''}>${VISIBILITY_LABEL[v]}</option>`).join('')}
          </select>
        </div>
        <div class="field full">
          <label>Description</label>
          <textarea class="textarea" name="description" placeholder="Who is this character?">${esc(row.description)}</textarea>
        </div>
        <div class="field full">
          <label>Appearance</label>
          <textarea class="textarea" name="appearance">${esc(row.appearance)}</textarea>
        </div>
        <div class="field full">
          <label>Personality</label>
          <textarea class="textarea" name="personality">${esc(row.personality)}</textarea>
        </div>
        <div class="field full">
          <label>History</label>
          <textarea class="textarea" name="history">${esc(row.history)}</textarea>
        </div>
        <div class="field full">
          <label>Tags</label>
          <input class="input" name="tags" value="${esc((row.tags || []).join(', '))}" placeholder="comma, separated, tags">
          <span class="hint">Comma-separated, up to 30 tags.</span>
        </div>
        <div class="field full">
          <label>Director's notes (never shown to players)</label>
          <textarea class="textarea" name="dmNotes">${esc(row.dmNotes)}</textarea>
        </div>
        <div class="field full">
          <label>Secrets (never shown to players)</label>
          <textarea class="textarea" name="secrets">${esc(row.secrets)}</textarea>
        </div>
        <div class="field full">
          <label>Game mechanics notes (never shown to players)</label>
          <textarea class="textarea" name="gameNotes">${esc(row.gameNotes)}</textarea>
        </div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" data-cancel>Cancel</button>
        <button type="submit" class="btn btn-gold">Save changes</button>
      </div>
    </form>
  </div>`;

  const close = () => back.remove();
  back.addEventListener('click', (e) => { if (e.target === back) close(); });
  back.querySelector('[data-close]').onclick = close;
  back.querySelector('[data-cancel]').onclick = close;

  back.querySelector('[data-edit-form]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const el = e.currentTarget.elements;
    const patch = {
      name: el.name.value.trim(),
      kind: el.kind.value,
      title: el.title.value.trim(),
      ancestry: el.ancestry.value.trim(),
      status: el.status.value,
      playerName: el.playerName.value.trim(),
      visibility: el.visibility.value,
      description: el.description.value,
      appearance: el.appearance.value,
      personality: el.personality.value,
      history: el.history.value,
      dmNotes: el.dmNotes.value,
      secrets: el.secrets.value,
      gameNotes: el.gameNotes.value,
      tags: el.tags.value,
    };
    try {
      const updated = await api.patch(`/dm/characters/${row.id}`, patch);
      Object.assign(row, updated);
      close();
      toast(`"${row.name}" was saved.`);
      render();
    } catch (err) {
      toast(err.message, 'error');
    }
  });

  document.body.appendChild(back);
  back.querySelector('[name="name"]').focus();
}

function openCreator() {
  if (creating) return;
  const back = document.createElement('div');
  back.className = 'modal-back open';
  creating = true;
  back.innerHTML = `<div class="modal">
    <div class="modal-header">
      <h2>New Character</h2>
      <button type="button" class="btn btn-ghost btn-icon" data-close>&#10005;</button>
    </div>
    <form data-form>
      <div class="form-grid">
        <div class="field full">
          <label>Character name *</label>
          <input class="input" name="name" required maxlength="200" placeholder="Enter character name">
        </div>
        <div class="field full">
          <label>Character portrait</label>
          <div class="portrait-preview-row">
            <div class="portrait-preview" data-preview>?</div>
            <div>
              <input class="input" name="portrait" type="file" accept="image/*">
              <span class="hint">Choose an image from your computer (saved after creating).</span>
            </div>
          </div>
        </div>
        <div class="field">
          <label>Character type</label>
          <select class="select" name="kind">
            <option value="pc">Player Character</option>
            <option value="npc" selected>Non-Player Character</option>
          </select>
        </div>
        <div class="field">
          <label>Title or role</label>
          <input class="input" name="title" maxlength="200" placeholder="e.g. Aes Sedai">
        </div>
        <div class="field">
          <label>Ancestry / origin</label>
          <input class="input" name="ancestry" maxlength="200" placeholder="e.g. Andor">
        </div>
        <div class="field">
          <label>Status</label>
          <select class="select" name="status">
            ${['alive', 'dead', 'missing', 'unknown'].map((s) => `<option value="${s}">${STATUS_LABEL[s]}</option>`).join('')}
          </select>
        </div>
        <div class="field">
          <label>Played by</label>
          <input class="input" name="playerName" maxlength="200" placeholder="Player name (PCs)">
        </div>
        <div class="field full">
          <label>Description</label>
          <textarea class="textarea" name="description" placeholder="Who is this character?"></textarea>
        </div>
        <div class="field full">
          <label>Appearance</label>
          <textarea class="textarea" name="appearance" placeholder="Physical appearance..."></textarea>
        </div>
        <div class="field full">
          <label>Personality</label>
          <textarea class="textarea" name="personality" placeholder="Personality and behaviour..."></textarea>
        </div>
        <div class="field full">
          <label>History</label>
          <textarea class="textarea" name="history" placeholder="Background and story..."></textarea>
        </div>
        <div class="field full">
          <label>Tags</label>
          <input class="input" name="tags" placeholder="comma, separated, tags">
        </div>
        <div class="field full">
          <label>Director's notes (never shown to players)</label>
          <textarea class="textarea" name="dmNotes"></textarea>
        </div>
        <div class="field full">
          <label>Secrets (never shown to players)</label>
          <textarea class="textarea" name="secrets"></textarea>
        </div>
        <div class="field full">
          <label>Game mechanics notes (never shown to players)</label>
          <textarea class="textarea" name="gameNotes"></textarea>
        </div>
        <div class="field full">
          <label>Visibility</label>
          <select class="select" name="visibility">
            <option value="private" selected>Private</option>
            <option value="pending">Pending</option>
            <option value="published">Published</option>
          </select>
          <span class="hint">Only published characters appear on the player website.</span>
        </div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" data-cancel>Cancel</button>
        <button type="submit" class="btn btn-gold">Create Character</button>
      </div>
    </form>
  </div>`;

  const close = () => { back.remove(); creating = false; };
  back.addEventListener('click', (e) => { if (e.target === back) close(); });
  back.querySelector('[data-close]').onclick = close;
  back.querySelector('[data-cancel]').onclick = close;
  document.addEventListener('keydown', function escClose(e) {
    if (e.key === 'Escape') { close(); document.removeEventListener('keydown', escClose); }
  });

  const fileInput = back.querySelector('[name="portrait"]');
  const preview = back.querySelector('[data-preview]');
  fileInput.addEventListener('change', () => {
    const file = fileInput.files[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) { toast('Please choose an image file.', 'error'); fileInput.value = ''; return; }
    preview.textContent = initials(back.querySelector('[name="name"]').value) || '?';
  });

  back.querySelector('[data-form]').addEventListener('submit', async (e) => {
    e.preventDefault();
    const el = e.currentTarget.elements;
    const submitBtn = e.currentTarget.querySelector('[type="submit"]');
    const file = fileInput.files[0];
    submitBtn.disabled = true;
    try {
      const row = await createCharacter({
        name: el.name.value.trim(),
        kind: el.kind.value,
        title: el.title.value.trim(),
        ancestry: el.ancestry.value.trim(),
        status: el.status.value,
        playerName: el.playerName.value.trim(),
        description: el.description.value,
        appearance: el.appearance.value,
        personality: el.personality.value,
        history: el.history.value,
        tags: el.tags.value,
        visibility: el.visibility.value,
      });
      if (file) {
        try { await uploadPortrait(row.id, file); await load(); }
        catch (err) { toast(`Character saved, but the portrait failed: ${err.message}`, 'error'); }
      }
      close();
    } catch (err) {
      toast(err.message, 'error');
      submitBtn.disabled = false;
    }
  });

  document.body.appendChild(back);
  back.querySelector('[name="name"]').focus();
}

/* ------------------------------ render ---------------------------- */

function render() {
  const query = search.value.toLowerCase().trim();
  const filtered = characters.filter((c) => {
    const matchesFilter =
      activeFilter === 'all' ||
      c.kind === activeFilter ||
      c.visibility === activeFilter;
    const matchesSearch = !query ||
      `${c.name} ${c.title} ${c.ancestry} ${c.playerName}`.toLowerCase().includes(query);
    return matchesFilter && matchesSearch;
  });

  gallery.innerHTML = '';

  if (!filtered.length) {
    if (!characters.length) {
      gallery.innerHTML = `<div class="empty-state">
        <div class="empty-symbol">&#10022;</div>
        <h2>The pages are yet unwritten</h2>
        <p>Heroes, allies, enemies and strangers. Their stories will shape the fate of this world.</p>
        <button type="button" class="btn btn-gold" id="emptyCreateBtn">+ Add the first character</button>
      </div>`;
      document.getElementById('emptyCreateBtn').onclick = openCreator;
    } else {
      gallery.innerHTML = `<div class="empty-state">
        <div class="empty-symbol">&#8982;</div>
        <h2>No entries found</h2>
        <p>There are no characters matching this search or filter.</p>
      </div>`;
    }
    return;
  }

  filtered.forEach((row) => {
    const card = document.createElement('article');
    card.className = 'character-card' + (expandedId === row.id ? ' expanded' : '');

    card.innerHTML = `
      <div class="portrait"${row.imageUrl ? portraitStyle(row) : ''}>
        ${row.imageUrl ? '' : `<div class="portrait-symbol">${esc(initials(row.name))}</div>`}
      </div>
      <div class="card-info">
        <div class="card-type">${row.kind === 'pc' ? 'Player Character' : 'Non-Player Character'}</div>
        <div class="card-name">${esc(row.name)}</div>
        <div class="card-subtitle">${esc(row.title || 'No title recorded')}</div>
        <div class="card-meta">${visibilityBadge(row.visibility)}${statusBadge(row.status)}</div>
      </div>
      <div class="card-bottom">
        <span>Updated ${esc(fmtDate(row.updatedAt))}</span>
        <span class="expand-label">${expandedId === row.id ? 'Close profile &#8593;' : 'Explore profile &#8595;'}</span>
      </div>`;

    card.addEventListener('click', () => {
      expandedId = expandedId === row.id ? null : row.id;
      render();
    });

    if (expandedId === row.id) card.appendChild(buildProfile(row));
    gallery.appendChild(card);
  });
}

function buildProfile(row) {
  const profile = document.createElement('div');
  profile.className = 'profile';

  const section = (title, text) => `
    <section class="profile-section">
      <h3>${title}</h3>
      <p class="${text ? '' : 'placeholder'}">${esc(text || `No ${title.toLowerCase()} recorded yet.`)}</p>
    </section>`;

  profile.innerHTML = `
    <div class="profile-top">
      <div>
        <h2>${esc(row.name)}</h2>
        <div class="profile-subtitle">${esc(row.title || 'Character profile')}</div>
        <span class="profile-type">${row.kind === 'pc' ? 'Player Character' : 'NPC'} &middot; ${esc(row.ancestry || 'Unknown origin')}</span>
      </div>
      <div class="profile-actions">
        <button type="button" class="btn btn-dark btn-sm" data-visibility="published">Publish</button>
        <button type="button" class="btn btn-dark btn-sm" data-visibility="pending">Mark pending</button>
        <button type="button" class="btn btn-dark btn-sm" data-visibility="private">Withdraw</button>
        <button type="button" class="btn btn-dark btn-sm" data-edit>Edit</button>
        <button type="button" class="btn btn-danger-dark btn-sm" data-delete>Delete</button>
      </div>
    </div>
    <div class="profile-grid">
      ${section('Description', row.description)}
      ${section('Appearance', row.appearance)}
      ${section('Personality', row.personality)}
      ${section('History', row.history)}
    </div>
    <div class="secrets-toggle"><button type="button" data-secrets>Director's eyes only: notes, secrets &amp; game notes</button></div>
    <div class="profile-grid" data-secrets-grid hidden>
      ${section('Notes', row.dmNotes)}
      ${section('Secrets', row.secrets)}
      ${section('Game mechanics', row.gameNotes)}
    </div>`;

  profile.querySelector('[data-secrets]').addEventListener('click', () => {
    const grid = profile.querySelector('[data-secrets-grid]');
    grid.hidden = !grid.hidden;
  });
  profile.querySelectorAll('[data-visibility]').forEach((btn) => {
    btn.addEventListener('click', () => changeVisibility(row, btn.dataset.visibility));
  });
  profile.querySelector('[data-edit]').addEventListener('click', () => openEditor(row));
  profile.querySelector('[data-delete]').addEventListener('click', () => deleteCharacter(row));

  return profile;
}

/* ------------------------------- boot ----------------------------- */

(async function boot() {
  renderDmShell('characters');
  const session = await guardDmPage();
  if (!session) return;
  showDmEmail(session);

  document.querySelectorAll('.filter').forEach((button) => {
    button.addEventListener('click', () => {
      document.querySelectorAll('.filter').forEach((b) => b.classList.remove('active'));
      button.classList.add('active');
      activeFilter = button.dataset.filter;
      render();
    });
  });

  search.addEventListener('input', debounce(load, 300));
  document.getElementById('createBtn').addEventListener('click', openCreator);

  await load();
  refreshIcons();
})();
