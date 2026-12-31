(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory(root);
  else root.SCTMG_TABLE_ROLL_LOG = factory(root);
}(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';

  const storageKey = 'sctmg_table_rolls_v1';
  let cache = { draft: null, manual: null, entries: [] };
  let storageFailed = false;

  function read() {
    if (!storageFailed) {
      try {
        const saved = JSON.parse(root.localStorage.getItem(storageKey) || 'null');
        if (Array.isArray(saved?.entries)) cache = saved;
      } catch { /* Keep the current session usable when storage is unavailable. */ }
    }
    return cache;
  }

  function save(patch) {
    cache = { ...read(), ...patch };
    const previousFailure = storageFailed;
    try {
      root.localStorage.setItem(storageKey, JSON.stringify(cache));
      storageFailed = false;
    } catch {
      storageFailed = true;
    }
    if (storageFailed !== previousFailure) root.document?.dispatchEvent(new Event('table-roll-storage-status'));
  }

  function newId() {
    return root.crypto?.randomUUID?.() || (Date.now().toString(36) + Math.random().toString(36).slice(2));
  }

  function newEntry(entry, id = newId()) {
    return { ...entry, id, at: Date.now() };
  }

  function record(entry, patch = {}) {
    const { entries } = read();
    if (entries.some((row) => row.id === entry.id)) return;
    save({ ...patch, entries: [entry, ...entries].slice(0, 50) });
  }

  function replace(entry, patch = {}) {
    const { entries } = read();
    if (!entries.some((row) => row.id === entry.id)) return record(entry, patch);
    save({ ...patch, entries: entries.map((row) => row.id === entry.id ? { ...entry, at: row.at } : row) });
  }

  function markUndone(id, patch = {}) {
    const { draft, entries } = read();
    save({
      ...(draft?.appliedId === id ? { draft: { ...draft, appliedId: null, rollId: newId() } } : {}),
      ...patch,
      entries: entries.map((row) => row.id === id ? { ...row, undone: true } : row),
    });
  }

  function squadCondition(state, shieldMax = state.shieldMax) {
    const remainingShield = state.remainingShield || 0;
    const marker = state.damageMarker || 0;
    return {
      modelsAlive: state.modelsAlive,
      shielded: Boolean(state.shielded),
      shield: state.shielded ? Math.max(0, remainingShield - marker) : 0,
      shieldMax: shieldMax || 0,
      hull: Math.max(0, marker - remainingShield),
    };
  }

  const esc = (value) => String(value ?? '').replace(/[&<>"']/g, (char) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

  const describeCondition = (s) => [
    s.modelsAlive + (s.modelsAlive === 1 ? ' model' : ' models'),
    s.shieldMax && s.modelsAlive ? (s.shielded ? 'Shields ' + s.shield + '/' + s.shieldMax : 'Shields broken') : '',
    s.modelsAlive && s.hull ? s.hull + ' hull damage' : '',
  ].filter(Boolean).join(' · ');

  function render(host, callbacks) {
    if (!host) return;
    const { draft, entries } = read();
    const latest = entries.find((row) => !row.undone);
    const active = callbacks.activeGuided();
    host.innerHTML = '';
    if (storageFailed) {
      const notice = document.createElement('p');
      notice.setAttribute('role', 'status');
      notice.textContent = 'Browser storage is unavailable. Keep this tab open to retain your rolls.';
      host.appendChild(notice);
    }
    if (!entries.length && (!draft || active)) return;

    const details = document.createElement('details');
    details.className = 'card table-roll-journal';
    details.innerHTML = '<summary>Tabletop roll history (' + entries.length + ')</summary><div class="card-body"></div>';
    const body = details.querySelector('.card-body');
    body.innerHTML = (latest ? '<div class="table-roll-history-actions"><button type="button" class="btn btn-sm" data-undo-table-roll aria-describedby="tableRollUndoTarget">Undo last tabletop roll</button>'
      + '<span id="tableRollUndoTarget" class="muted">' + esc(latest.weapon) + ' → ' + esc(latest.live?.label || latest.defender) + '</span></div>' : '')
      + '<p class="table-roll-history-notice" role="status" tabindex="-1" hidden></p>'
      + '<div class="table-roll-entries" tabindex="0" role="region" aria-label="Recorded tabletop rolls">'
      + entries.map((entry) => '<article><h4>' + esc(entry.weapon) + ' → ' + esc(entry.defender)
        + (entry.undone ? ' · Undone' : (entry.live ? ' · Live' : '')) + '</h4>'
        + '<p>' + esc(entry.attacker ? entry.attacker + ' · ' : '') + esc(entry.damage) + ' damage · ' + esc(entry.kills)
        + ' lost · Supply ' + esc(entry.supplyBefore) + ' → ' + esc(entry.supplyAfter) + '</p>'
        + '<dl class="table-roll-conditions"><div><dt>Before</dt><dd>' + esc(describeCondition(entry.before)) + '</dd></div>'
        + '<div><dt>After</dt><dd>' + esc(describeCondition(entry.after)) + '</dd></div></dl>'
        + '<p class="muted">' + esc(entry.counts) + '</p></article>').join('') + '</div>';

    if (draft && !active) {
      const resume = document.createElement('button');
      resume.type = 'button';
      resume.className = 'btn btn-primary btn-sm';
      resume.id = 'btnResumeTableRoll';
      resume.textContent = 'Resume ' + (draft.appliedId ? 'saved result' : 'tabletop roll') + ' · ' + draft.attack.ctx.weapon.name;
      resume.addEventListener('click', () => callbacks.resume(draft, resume));
      host.appendChild(resume);
    }
    if (entries.length) {
      const open = host.dataset.historyOpen === 'true';
      details.open = open;
      details.addEventListener('toggle', () => { host.dataset.historyOpen = String(details.open); });
      body.querySelector('[data-undo-table-roll]')?.addEventListener('click', () => {
        const error = callbacks.undo(latest);
        const notice = host.querySelector('.table-roll-history-notice');
        if (!notice) return;
        notice.textContent = error || 'Tabletop roll undone.';
        notice.hidden = false;
        if (error) notice.focus({ preventScroll: true });
      });
      host.appendChild(details);
    }
  }

  return { storageKey, read, save, newId, newEntry, record, replace, markUndone, squadCondition, render };
}));
