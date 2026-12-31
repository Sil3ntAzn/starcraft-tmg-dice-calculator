/**
 * StarCraft TMG — v5.0.0 "What-If" Balance & Homebrew Unit Lab + 59-Unit Meta Efficiency Leaderboard
 * Classic UMD module (zero-bundler, 100% offline PWA & Node testable).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(typeof globalThis !== 'undefined' ? globalThis : root);
  } else {
    root.SCTMG_BALANCE_LAB = factory(root);
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (root) {
  'use strict';

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  let callbacks = {};
  const originalSnapshots = new Map(); // unitId -> deep clone of official unit before temporary balance patch
  const patchedUnitIds = new Set();
  let cachedMetaRows = null;
  let cachedMetaVer = null;

  function getUnits() {
    return (root.SCTMG_UNITS && root.SCTMG_UNITS.OFFICIAL_UNITS) || [];
  }

  function sanitizeRoa(raw, fallback) {
    const fb = String(fallback || '1').trim() || '1';
    const s = String(raw == null ? '' : raw).trim().toUpperCase();
    if (!s) return fb;
    if (s === 'BT' || s === 'FT' || s === 'D3' || s === 'D6') return s;
    const tpl = s.match(/^(BT|FT)\s*\+\s*(\d+)$/);
    if (tpl) {
      const bonus = Math.max(0, Math.min(12, parseInt(tpl[2], 10)));
      return bonus > 0 ? `${tpl[1]}+${bonus}` : tpl[1];
    }
    if (/^-?\d+(\.\d+)?$/.test(s)) {
      const n = Math.round(Number(s));
      if (Number.isFinite(n)) return String(Math.max(1, Math.min(24, n)));
    }
    return fb;
  }

  /**
   * Builds a deep-cloned "What-If" patched copy of a unit without mutating official data.
   */
  function buildPatchedUnit(unit, patch) {
    if (!unit) return null;
    const p = patch || {};
    const clone = JSON.parse(JSON.stringify(unit));
    if (p.hp != null) clone.stats.hp = Math.max(1, Math.min(40, Math.round(Number(p.hp) || 1)));
    if (p.shield != null) {
      const sh = Math.max(0, Math.min(20, Math.round(Number(p.shield) || 0)));
      clone.stats.shield = sh;
      clone.stats.shieldRaw = sh > 0 ? String(sh) : '-';
    }
    if (p.armor != null) {
      const a = Math.max(2, Math.min(6, Math.round(Number(p.armor) || 5)));
      clone.stats.armor = a;
      clone.stats.armorRaw = `${a}+`;
    }
    if (p.evade != null) {
      const ev = Number(p.evade);
      if (ev >= 2 && ev <= 6) { clone.stats.evade = Math.round(ev); clone.stats.evadeRaw = `${Math.round(ev)}+`; }
      else { clone.stats.evade = null; clone.stats.evadeRaw = '-'; }
    }
    if (p.speed != null) {
      const sp = Math.max(0, Math.min(16, Math.round(Number(p.speed) || 0)));
      clone.stats.speed = sp;
      clone.stats.speedSingle = Math.max(sp, clone.stats.speedSingle || sp);
      clone.stats.speedRaw = sp > 0 ? String(sp) : '-';
    }
    if (p.cost != null && clone.small) {
      clone.small.cost = Math.max(10, Math.min(1000, Math.round(Number(p.cost) || clone.small.cost)));
    }
    if (clone.weapons && clone.weapons.length) {
      const wIdx = Math.max(0, Math.min(clone.weapons.length - 1, Number(p.weaponIdx) || 0));
      const w = clone.weapons[wIdx];
      if (p.roa != null && String(p.roa).trim() !== '') w.roa = sanitizeRoa(p.roa, w.roa);
      if (p.hit != null) {
        const h = Math.max(2, Math.min(6, Math.round(Number(p.hit) || 3)));
        w.hit = h;
        w.hitRaw = `${h}+`;
      }
      if (p.dmg != null) w.dmg = Math.max(1, Math.min(12, Math.round(Number(p.dmg) || 1)));
      if (p.surgeDice != null) w.surgeDice = String(p.surgeDice);
      if (Array.isArray(p.surgeTags)) {
        w.surge = [...p.surgeTags];
        w.surgeRaw = p.surgeTags.length ? p.surgeTags.join(', ') : '-';
      }
    }
    return clone;
  }

  /**
   * Simulates Before (Official) vs After (Patched) head-to-head combat diff!
   */
  function evaluateBalancePatch(baseUnit, patchedUnit, defenderUnit, mode, distance, trials) {
    const E = root.SCTMG_ENGINE;
    if (!E || !baseUnit || !patchedUnit || !defenderUnit) return null;
    const N = Math.max(300, Math.min(3000, Number(trials) || 1000));
    const dist = Math.max(1, Math.min(24, Number(distance) || 10));
    const simMode = mode || ((baseUnit.weapons || []).some((w) => w.phase === 'assault') ? 'shooting' : 'fighting');

    const before = E.runMonteCarlo(baseUnit, defenderUnit, simMode, { distance: dist }, N);
    const after = E.runMonteCarlo(patchedUnit, defenderUnit, simMode, { distance: dist }, N);
    const duelBefore = E.runDuelWinRate(baseUnit, defenderUnit, 'duel', { distance: dist }, Math.min(300, N));
    const duelAfter = E.runDuelWinRate(patchedUnit, defenderUnit, 'duel', { distance: dist }, Math.min(300, N));

    const costBefore = Math.max(1, (baseUnit.small && baseUnit.small.cost) || 100);
    const costAfter = Math.max(1, (patchedUnit.small && patchedUnit.small.cost) || 100);
    const dmgPer100Before = +((before.avgDamage / costBefore) * 100).toFixed(2);
    const dmgPer100After = +((after.avgDamage / costAfter) * 100).toFixed(2);

    return {
      before,
      after,
      deltaDmg: +(after.avgDamage - before.avgDamage).toFixed(2),
      deltaKills: +(after.avgKills - before.avgKills).toFixed(2),
      deltaWipePct: Math.round((after.wipeProb - before.wipeProb) * 100),
      winBeforePct: Math.round(duelBefore.winRateA * 100),
      winAfterPct: Math.round(duelAfter.winRateA * 100),
      deltaWinPct: Math.round((duelAfter.winRateA - duelBefore.winRateA) * 100),
      dmgPer100Before,
      dmgPer100After,
      deltaDmgPer100: +(dmgPer100After - dmgPer100Before).toFixed(2),
    };
  }

  function applyLivePatchToUnit(unitId, patchedUnit) {
    const units = getUnits();
    const idx = units.findIndex((u) => u.id === unitId);
    if (idx < 0 || !patchedUnit) return false;
    if (!originalSnapshots.has(unitId)) {
      originalSnapshots.set(unitId, JSON.parse(JSON.stringify(units[idx])));
    }
    units[idx] = JSON.parse(JSON.stringify(patchedUnit));
    patchedUnitIds.add(unitId);
    cachedMetaRows = null;
    return true;
  }

  function resetAllLivePatches() {
    const units = getUnits();
    let restored = 0;
    for (const [uid, orig] of originalSnapshots.entries()) {
      const idx = units.findIndex((u) => u.id === uid);
      if (idx >= 0) {
        units[idx] = JSON.parse(JSON.stringify(orig));
        restored++;
      }
    }
    originalSnapshots.clear();
    patchedUnitIds.clear();
    cachedMetaRows = null;
    return restored;
  }

  function getPatchedUnitIds() {
    return Array.from(patchedUnitIds);
  }

  function getMetaRows(force) {
    const E = root.SCTMG_ENGINE;
    const ver = `${(root.SCTMG_UNITS && root.SCTMG_UNITS.UNITS_VERSION) || 1}:${patchedUnitIds.size}`;
    if (!force && cachedMetaRows && cachedMetaVer === ver) return cachedMetaRows;
    cachedMetaRows = (E && E.computeMetaLeaderboard) ? E.computeMetaLeaderboard(getUnits(), root.SCTMG_PRICES) : [];
    cachedMetaVer = ver;
    return cachedMetaRows;
  }

  function openModal(initialTab, context) {
    const modal = document.getElementById('balanceLabModal');
    const body = document.getElementById('balanceLabBody');
    if (!modal || !body) return;
    const units = getUnits();
    const ctx = context || {};

    let activeTab = initialTab === 'meta' ? 'meta' : 'lab';
    let selUnitId = ctx.unitAId || (units[0] && units[0].id) || 'marine';
    let defUnitId = ctx.unitBId || (units[1] && units[1].id) || 'immortal';
    let labDist = ctx.distance || 10;
    let metaFac = 'All';
    let metaRole = 'All';
    let metaSort = 'combined'; // combined | antiArm | antiLight | tank | dollar

    const makeDraftFromUnit = (u) => {
      const w0 = (u && u.weapons && u.weapons[0]) || null;
      return {
        hp: u.stats.hp,
        shield: u.stats.shield || 0,
        armor: u.stats.armor || 5,
        evade: u.stats.evade != null ? u.stats.evade : 0,
        speed: u.stats.speed || 0,
        cost: u.small ? u.small.cost : 100,
        weaponIdx: 0,
        roa: w0 ? w0.roa : '2',
        hit: w0 ? w0.hit : 3,
        dmg: w0 ? w0.dmg : 1,
        surgeDice: w0 ? (w0.surgeDice || '-') : '-',
        surgeTags: w0 ? [...(w0.surge || [])] : [],
      };
    };

    const getOfficialUnit = (uid) => originalSnapshots.get(uid) || units.find((u) => u.id === uid) || units[0];
    let draft = makeDraftFromUnit(units.find((u) => u.id === selUnitId) || units[0]);

    const render = () => {
      const officialU = getOfficialUnit(selUnitId);
      const defU = units.find((u) => u.id === defUnitId) || units[0];
      const patchedU = buildPatchedUnit(officialU, draft);
      const diff = activeTab === 'lab' ? evaluateBalancePatch(officialU, patchedU, defU, null, labDist, 900) : null;
      const wSel = (officialU && officialU.weapons && officialU.weapons[draft.weaponIdx]) || null;
      const metaRows = activeTab === 'meta' ? getMetaRows(false) : [];
      const filteredMeta = metaRows
        .filter((r) => (metaFac === 'All' || r.faction === metaFac) && (metaRole === 'All' || r.unitType === metaRole))
        .slice()
        .sort((a, b) => {
          if (metaSort === 'antiArm') return b.antiArmPer100 - a.antiArmPer100;
          if (metaSort === 'antiLight') return b.antiLightPer100 - a.antiLightPer100;
          if (metaSort === 'tank') return b.tankPer100 - a.tankPer100;
          if (metaSort === 'dollar') return b.powerPerDollar - a.powerPerDollar;
          return b.combinedScore - a.combinedScore;
        });

      const fmtDelta = (n, suf) => {
        const s = suf || '';
        if (n > 0) return `<span class="txt-good">+${n}${s}</span>`;
        if (n < 0) return `<span class="txt-danger">${n}${s}</span>`;
        return `<span class="muted">0${s}</span>`;
      };

      body.innerHTML = `
        <div class="inline-controls" style="justify-content:space-between;margin-bottom:12px;flex-wrap:wrap;">
          <div class="tab-strip">
            <button type="button" class="tab-btn ${activeTab === 'lab' ? 'active' : ''}" data-bl-tab="lab">🧪 What-If Balance &amp; Homebrew Lab</button>
            <button type="button" class="tab-btn ${activeTab === 'meta' ? 'active' : ''}" data-bl-tab="meta">📊 59-Unit Meta Efficiency Leaderboard</button>
          </div>
          ${patchedUnitIds.size ? `<button type="button" id="btnBlResetAll" class="btn btn-xs btn-danger">↺ Reset ${patchedUnitIds.size} Live Patch${patchedUnitIds.size > 1 ? 'es' : ''}</button>` : ''}
        </div>

        ${activeTab === 'lab' ? `
          <div class="beginner-mech-strip" style="margin-bottom:10px;">
            <div>
              <strong>🧪 How the What-If Lab Works:</strong>
              <span>Experiment with custom balance tweaks or campaign bosses! Remember: lower <strong>ARM</strong> / <strong>Hit</strong> = stronger (<code>3+</code> beats <code>5+</code>), <strong>RoA</strong> = dice rolled per model, and <strong>Surge</strong> skips Armour against matching tags. Changes stay strictly temporary — click <strong>↺ Official Stats</strong> anytime!</span>
            </div>
          </div>
          <div class="inline-controls" style="margin-bottom:10px;flex-wrap:wrap;gap:8px;">
            <label style="font-size:12px;">Unit to Tweak:
              <select id="blUnitSel" class="input-sm">
                ${units.map((u) => `<option value="${esc(u.id)}" ${u.id === selUnitId ? 'selected' : ''}>${esc(u.name)} (${u.faction})${patchedUnitIds.has(u.id) ? ' 🧪' : ''}</option>`).join('')}
              </select>
            </label>
            <label style="font-size:12px;">Test vs Defender:
              <select id="blDefSel" class="input-sm">
                ${units.map((u) => `<option value="${esc(u.id)}" ${u.id === defUnitId ? 'selected' : ''}>${esc(u.name)} (${u.faction})</option>`).join('')}
              </select>
            </label>
            <label style="font-size:12px;">Dist: <input type="number" id="blDistInp" class="input-xs" min="1" max="24" value="${labDist}" />"</label>
            <button type="button" id="btnBlResetDraft" class="btn btn-xs">↺ Official Stats</button>
            <button type="button" id="btnBlApplyLive" class="btn btn-sm btn-primary">⚡ Apply Patch to Live Arena</button>
          </div>

          <div class="fr-controls-grid" style="margin-bottom:12px;">
            <label>HP <input type="number" id="blHp" class="input-sm" min="1" max="40" value="${draft.hp}" /></label>
            <label>SHLD <input type="number" id="blShld" class="input-sm" min="0" max="20" value="${draft.shield}" /></label>
            <label>ARM <select id="blArm" class="input-sm">${[2, 3, 4, 5, 6].map((v) => `<option value="${v}" ${draft.armor === v ? 'selected' : ''}>${v}+</option>`).join('')}</select></label>
            <label>EVA <select id="blEva" class="input-sm"><option value="0" ${!draft.evade ? 'selected' : ''}>None (-)</option>${[2, 3, 4, 5, 6].map((v) => `<option value="${v}" ${draft.evade === v ? 'selected' : ''}>${v}+</option>`).join('')}</select></label>
            <label>Speed <input type="number" id="blSpd" class="input-sm" min="0" max="16" value="${draft.speed}" /></label>
            <label>Small Cost (Min) <input type="number" id="blCost" class="input-sm" min="10" max="1000" step="10" value="${draft.cost}" /></label>
            ${wSel ? `
              <label>Weapon <select id="blWeapIdx" class="input-sm">${officialU.weapons.map((w, i) => `<option value="${i}" ${i === draft.weaponIdx ? 'selected' : ''}>${esc(w.name)} (${w.phase})</option>`).join('')}</select></label>
              <label>RoA <input type="text" id="blRoa" class="input-sm" value="${esc(draft.roa)}" /></label>
              <label>Hit <select id="blHit" class="input-sm">${[2, 3, 4, 5, 6].map((v) => `<option value="${v}" ${draft.hit === v ? 'selected' : ''}>${v}+</option>`).join('')}</select></label>
              <label>DMG <input type="number" id="blDmg" class="input-sm" min="1" max="12" value="${draft.dmg}" /></label>
              <label>Surge Die <select id="blSDie" class="input-sm">${['-', 'D3', 'D3+1', 'D6'].map((s) => `<option value="${s}" ${draft.surgeDice === s ? 'selected' : ''}>${s}</option>`).join('')}</select></label>
              <div style="display:flex;gap:8px;align-items:flex-end;padding-bottom:4px;">
                <label class="chk-inline"><input type="checkbox" id="blTagLight" ${draft.surgeTags.includes('Light') ? 'checked' : ''} /> Surge Light</label>
                <label class="chk-inline"><input type="checkbox" id="blTagArm" ${draft.surgeTags.includes('Armoured') ? 'checked' : ''} /> Surge Armoured</label>
              </div>
            ` : ''}
          </div>

          ${diff ? `
            <div class="kpi-strip">
              <div class="kpi-tile"><span>Expected Damage</span><strong>${diff.before.avgDamage} → ${diff.after.avgDamage}</strong><small>Delta: ${fmtDelta(diff.deltaDmg, ' DMG')}</small></div>
              <div class="kpi-tile"><span>Models Slain</span><strong>${diff.before.avgKills} → ${diff.after.avgKills}</strong><small>Delta: ${fmtDelta(diff.deltaKills)}</small></div>
              <div class="kpi-tile"><span>Full Wipe %</span><strong>${Math.round(diff.before.wipeProb * 100)}% → ${Math.round(diff.after.wipeProb * 100)}%</strong><small>Delta: ${fmtDelta(diff.deltaWipePct, '%')}</small></div>
              <div class="kpi-tile"><span>Full Duel Win Rate</span><strong>${diff.winBeforePct}% → ${diff.winAfterPct}%</strong><small>Delta: ${fmtDelta(diff.deltaWinPct, '%')}</small></div>
              <div class="kpi-tile"><span>DMG / 100 Minerals</span><strong>${diff.dmgPer100Before} → ${diff.dmgPer100After}</strong><small>Delta: ${fmtDelta(diff.deltaDmgPer100)}</small></div>
            </div>
          ` : ''}
          <p class="muted" style="font-size:11.5px;margin:10px 0 0;">💡 Patches stay strictly in memory for theorycrafting &amp; custom campaign bosses — reload or click <strong>Reset</strong> anytime to return to official Archon Studio stats.</p>
        ` : `
          <div class="beginner-mech-strip" style="margin-bottom:10px;">
            <div>
              <strong>📊 Reading the 59-Unit Leaderboard:</strong>
              <span><strong>Anti-Arm / 100m</strong> = damage per 100 Minerals vs heavy Armoured targets (Immortal/Tank); <strong>Anti-Light / 100m</strong> = swarm clear vs Light squads (Zergling/Marine); <strong>Tankiness / 100m</strong> = effective wounds per 100 Minerals; <strong>Power / $10</strong> = tabletop strength per $10 spent at ThriftHammer!</span>
            </div>
          </div>
          <div class="picker-toolbar" style="margin-bottom:10px;">
            <div class="tab-strip">
              ${['All', 'Terran', 'Zerg', 'Protoss'].map((f) => `<button type="button" class="tab-btn ${metaFac === f ? 'active' : ''}" data-ml-fac="${f}">${f === 'All' ? 'All Races' : f}</button>`).join('')}
            </div>
            <div class="tab-strip">
              ${['All', 'Hero', 'Core', 'Elite', 'Support'].map((r) => `<button type="button" class="tab-btn ${metaRole === r ? 'active' : ''}" data-ml-role="${r}">${r}</button>`).join('')}
            </div>
            <div class="tab-strip">
              <button type="button" class="tab-btn ${metaSort === 'combined' ? 'active' : ''}" data-ml-sort="combined">🏆 Overall</button>
              <button type="button" class="tab-btn ${metaSort === 'antiArm' ? 'active' : ''}" data-ml-sort="antiArm">🛡️ Anti-Armoured</button>
              <button type="button" class="tab-btn ${metaSort === 'antiLight' ? 'active' : ''}" data-ml-sort="antiLight">🦠 Anti-Light</button>
              <button type="button" class="tab-btn ${metaSort === 'tank' ? 'active' : ''}" data-ml-sort="tank">🏰 Tankiness</button>
              <button type="button" class="tab-btn ${metaSort === 'dollar' ? 'active' : ''}" data-ml-sort="dollar">💰 Power / $</button>
            </div>
          </div>
          <div class="table-scroll" style="max-height:460px;overflow-y:auto;">
            <table class="audit-table">
              <thead><tr><th>#</th><th>Unit</th><th>Cost</th><th>Anti-Arm / 100m</th><th>Anti-Light / 100m</th><th>Tankiness / 100m</th><th>Power / $10</th><th>Action</th></tr></thead>
              <tbody>
                ${filteredMeta.map((r, i) => {
                  const spr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getSpritePath({ id: r.id }) : '';
                  return `
                    <tr>
                      <td><strong>#${i + 1}</strong></td>
                      <td>
                        <div class="inline-controls" style="gap:6px;">
                          ${spr ? `<img src="${esc(spr)}" alt="${esc(r.name)}" class="mini-sprite-icon" loading="lazy" />` : ''}
                          <div>
                            <strong>${esc(r.name)}</strong>
                            <div><span class="faction-pill faction-${r.faction.toLowerCase()}" style="font-size:9.5px;">${r.faction}</span> <span class="tag-pill">${r.unitType}</span></div>
                          </div>
                        </div>
                      </td>
                      <td>💎 ${r.cost} <small class="muted">(${r.models}m)</small></td>
                      <td class="${metaSort === 'antiArm' ? 'txt-good' : ''}"><strong>${r.antiArmPer100}</strong></td>
                      <td class="${metaSort === 'antiLight' ? 'txt-good' : ''}"><strong>${r.antiLightPer100}</strong></td>
                      <td class="${metaSort === 'tank' ? 'txt-info' : ''}"><strong>${r.tankPer100}</strong></td>
                      <td class="${metaSort === 'dollar' ? 'txt-accent' : ''}">${r.streetPrice ? `<strong>${r.powerPerDollar}</strong> <small class="muted">($${r.streetPrice.toFixed(0)})</small>` : '<span class="muted">—</span>'}</td>
                      <td><button type="button" class="btn btn-xs btn-primary" data-ml-arena="${esc(r.id)}">⚔️ Arena</button></td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>
        `}
      `;

      body.querySelectorAll('[data-bl-tab]').forEach((b) => b.addEventListener('click', () => { activeTab = b.dataset.blTab; render(); }));
      const rAll = body.querySelector('#btnBlResetAll');
      if (rAll) rAll.addEventListener('click', () => {
        const cnt = resetAllLivePatches();
        draft = makeDraftFromUnit(getOfficialUnit(selUnitId));
        render();
        if (callbacks.onPatchApplied) callbacks.onPatchApplied();
        if (callbacks.onToast) callbacks.onToast(`↺ Restored ${cnt} patched unit${cnt > 1 ? 's' : ''} to official Archon Studio stats!`);
      });

      if (activeTab === 'lab') {
        const onEl = (id, ev, fn) => { const el = body.querySelector('#' + id); if (el) el.addEventListener(ev, fn); };
        onEl('blUnitSel', 'change', (e) => {
          selUnitId = e.target.value;
          draft = makeDraftFromUnit(units.find((u) => u.id === selUnitId) || units[0]);
          render();
        });
        onEl('blDefSel', 'change', (e) => { defUnitId = e.target.value; render(); });
        onEl('blDistInp', 'change', (e) => { labDist = Math.max(1, Math.min(24, Number(e.target.value) || 10)); render(); });
        onEl('blHp', 'change', (e) => { draft.hp = Math.max(1, Math.min(40, Number(e.target.value) || 1)); render(); });
        onEl('blShld', 'change', (e) => { draft.shield = Math.max(0, Math.min(20, Number(e.target.value) || 0)); render(); });
        onEl('blArm', 'change', (e) => { draft.armor = Number(e.target.value) || 5; render(); });
        onEl('blEva', 'change', (e) => { draft.evade = Number(e.target.value) || 0; render(); });
        onEl('blSpd', 'change', (e) => { draft.speed = Math.max(0, Math.min(16, Number(e.target.value) || 0)); render(); });
        onEl('blCost', 'change', (e) => { draft.cost = Math.max(10, Math.min(1000, Number(e.target.value) || 100)); render(); });
        onEl('blWeapIdx', 'change', (e) => {
          draft.weaponIdx = Number(e.target.value) || 0;
          const w = officialU.weapons[draft.weaponIdx];
          if (w) {
            draft.roa = w.roa; draft.hit = w.hit; draft.dmg = w.dmg;
            draft.surgeDice = w.surgeDice || '-'; draft.surgeTags = [...(w.surge || [])];
          }
          render();
        });
        onEl('blRoa', 'change', (e) => { draft.roa = sanitizeRoa(e.target.value, wSel ? wSel.roa : '1'); render(); });
        onEl('blHit', 'change', (e) => { draft.hit = Number(e.target.value) || 3; render(); });
        onEl('blDmg', 'change', (e) => { draft.dmg = Math.max(1, Math.min(12, Number(e.target.value) || 1)); render(); });
        onEl('blSDie', 'change', (e) => { draft.surgeDice = e.target.value; render(); });
        const syncTags = () => {
          const tags = [];
          if (body.querySelector('#blTagLight') && body.querySelector('#blTagLight').checked) tags.push('Light');
          if (body.querySelector('#blTagArm') && body.querySelector('#blTagArm').checked) tags.push('Armoured');
          draft.surgeTags = tags;
          render();
        };
        onEl('blTagLight', 'change', syncTags);
        onEl('blTagArm', 'change', syncTags);
        onEl('btnBlResetDraft', 'click', () => { draft = makeDraftFromUnit(officialU); render(); });
        onEl('btnBlApplyLive', 'click', () => {
          applyLivePatchToUnit(selUnitId, patchedU);
          render();
          if (callbacks.onPatchApplied) callbacks.onPatchApplied(selUnitId, defUnitId);
          if (callbacks.onToast) callbacks.onToast(`🧪 Applied custom Balance Patch to ${officialU.name} in Live Arena!`);
        });
      } else {
        body.querySelectorAll('[data-ml-fac]').forEach((b) => b.addEventListener('click', () => { metaFac = b.dataset.mlFac; render(); }));
        body.querySelectorAll('[data-ml-role]').forEach((b) => b.addEventListener('click', () => { metaRole = b.dataset.mlRole; render(); }));
        body.querySelectorAll('[data-ml-sort]').forEach((b) => b.addEventListener('click', () => { metaSort = b.dataset.mlSort; render(); }));
        body.querySelectorAll('[data-ml-arena]').forEach((b) => b.addEventListener('click', () => {
          const uid = b.dataset.mlArena;
          if (callbacks.onCloseDialog) callbacks.onCloseDialog(modal.id);
          else modal.classList.remove('open');
          if (callbacks.onLaunchUnit) callbacks.onLaunchUnit(uid, metaSort === 'antiLight' ? 'zergling' : 'immortal');
        }));
      }
    };

    render();
    if (callbacks.onOpenDialog) callbacks.onOpenDialog(modal.id);
    else modal.classList.add('open');
  }

  function init(cbs) {
    callbacks = cbs || {};
  }

  return {
    init,
    openModal,
    buildPatchedUnit,
    evaluateBalancePatch,
    applyLivePatchToUnit,
    resetAllLivePatches,
    getPatchedUnitIds,
    getMetaRows,
  };
}));
