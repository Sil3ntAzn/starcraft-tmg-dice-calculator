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
    try {
      root.localStorage.setItem(storageKey, JSON.stringify(cache));
      storageFailed = false;
    } catch {
      storageFailed = true;
    }
  }

  function newEntry(entry) {
    return { ...entry, id: root.crypto?.randomUUID?.() || (Date.now().toString(36) + Math.random().toString(36).slice(2)), at: Date.now() };
  }

  function record(entry, patch = {}) {
    const { entries } = read();
    if (entries.some((row) => row.id === entry.id)) return;
    save({ ...patch, entries: [entry, ...entries].slice(0, 50) });
  }

  function markUndone(id, patch = {}) {
    const entries = read().entries.map((row) => row.id === id ? { ...row, undone: true } : row);
    save({ ...patch, entries });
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
    if (!entries.length && (!draft || active)) return;

    const details = document.createElement('details');
    details.className = 'card table-roll-journal';
    details.innerHTML = '<summary>Tabletop roll history (' + entries.length + ')</summary><div class="card-body"></div>';
    const body = details.querySelector('.card-body');
    body.innerHTML = (storageFailed ? '<p role="status">Rolls are saved for this session. Browser storage is unavailable.</p>' : '')
      + (latest ? '<button type="button" class="btn btn-sm" data-undo-table-roll>Undo last tabletop roll</button>' : '')
      + entries.map((entry) => '<article><h4>' + esc(entry.weapon) + ' → ' + esc(entry.defender)
        + (entry.undone ? ' · Undone' : (entry.live ? ' · Live' : '')) + '</h4>'
        + '<p>' + esc(entry.attacker ? entry.attacker + ' · ' : '') + esc(entry.damage) + ' damage · ' + esc(entry.kills)
        + ' lost · Supply ' + esc(entry.supplyBefore) + ' → ' + esc(entry.supplyAfter) + '</p>'
        + '<p class="muted">Before ' + esc(describeCondition(entry.before)) + '<br>After ' + esc(describeCondition(entry.after)) + '</p>'
        + '<p class="muted">' + esc(entry.counts) + '</p></article>').join('');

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
      body.querySelector('[data-undo-table-roll]')?.addEventListener('click', () => callbacks.undo(latest));
      host.appendChild(details);
    }
  }

  return { storageKey, read, save, newEntry, record, markUndone, squadCondition, render };
}));
