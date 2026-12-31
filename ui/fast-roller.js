/**
 * StarCraft TMG — Live Tabletop Three-Pool Fast Dice Tray
 * Supports up to 120 D6 for physical tabletop play:
 *   - Roll Attack Pool (with Hit TN, Precision salvage, and Colored Surge Die D3/D3+1/D6)
 *   - 1-click "→ Roll Armour Pool" (auto-carries remaining dice after Surge/Crit - Dodge + Tough)
 *   - 1-click "→ Roll Evade Pool" (auto-carries Damage Pool + Anti-Evade)
 *   - Instant D6 Charge, 2D6 Keep Highest (Zealot Charge), & 2D6 Roll-Off!
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(typeof globalThis !== 'undefined' ? globalThis : root);
  } else {
    root.SCTMG_FAST_ROLLER = factory(root);
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (root) {
  'use strict';

  let container = null;
  let scoreboardHost = null;
  let tableHost = null;
  let state = {
    diceCount: 12,
    hitTN: 3,
    surgeDie: 'D3',
    surgeMatches: true,
    precision: 0,
    crit: 0,
    dodge: 0,
    armorTN: 5,
    tough: 0,
    evadeTN: 5,
    dmg: 1,
    lastAttack: null,
    lastArmor: null,
    lastEvade: null,
    quickMsg: '',
    // v4.0.0 Physical Tabletop Real-Roll Helper state
    rrUnitId: 'stalker',
    rrModelsAlive: 2,
    rrHpPerModel: null,
    rrShieldMax: null,
    rrLiveTarget: null,
    rrWeapon: '',
    rrHasRoll: false,
    rrDraftId: null,
    rrSourceRollId: null,
    rrShielded: true,
    rrDamageMarker: 0,
    rrHits: 0,
    rrBypass: 0,
    rrArmourSaved: 0,
    rrEvadeSaved: 0,
    rrDmgPerHit: 1,
  };
  const manualFields = Object.keys(state).filter((key) => key.startsWith('rr'));
  const getManualSnapshot = () => Object.fromEntries(manualFields.map((key) => [key, state[key]]));
  const log = () => root.SCTMG_TABLE_ROLL_LOG;
  const saveManual = () => log()?.save({ manual: getManualSnapshot() });
  const restoredManual = log()?.read().manual;
  if (restoredManual) restoreManual(restoredManual);

  function restoreManual(snapshot) {
    for (const key of manualFields) {
      if (Object.hasOwn(snapshot, key)) state[key] = snapshot[key];
    }
    render();
  }

  function clearCounts() {
    state.rrHasRoll = false;
    state.rrDraftId = null;
    state.rrHits = 0;
    state.rrBypass = 0;
    state.rrArmourSaved = 0;
    state.rrEvadeSaved = 0;
  }

  function restoreUndo(entry) {
    if (!entry?.manualBefore || state.rrDraftId || log()?.read().manual?.rrDraftId || (state.rrHasRoll && !state.rrSourceRollId)
      || (entry.guided && state.rrLiveTarget)) return false;
    const snapshot = { ...entry.manualBefore, rrDraftId: null, rrSourceRollId: entry.id };
    restoreManual(snapshot);
    saveManual();
    return true;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  /**
   * v4.0.0: Physical Tabletop "Real-Roll Helper"
   * Takes real physical dice results rolled on a tabletop and resolves exact Shield Break,
   * Models Slain, Damage Marker, and Dynamic Supply drop via SCTMG_ENGINE.
   */
  function computePhysicalRollOutcome(defender, rollInput) {
    const E = root.SCTMG_ENGINE;
    if (!defender || !E) return null;
    const inp = rollInput || {};
    const maxModels = (defender.large ? defender.large.models : (defender.small ? defender.small.models : 1)) || 1;
    const modelsAlive = Math.max(0, Math.min(maxModels, Math.round(Number(inp.modelsAlive ?? 1) || 0)));
    const hits = Math.max(0, Math.round(Number(inp.hits) || 0));
    const bypass = Math.min(hits, Math.max(0, Math.round(Number(inp.bypass) || 0)));
    const armorPool = Math.max(0, hits - bypass);
    const armorSaved = Math.min(armorPool, Math.max(0, Math.round(Number(inp.armorSaved) || 0)));
    const armorFailed = Math.max(0, armorPool - armorSaved);
    const preEvadeDice = bypass + armorFailed;
    const evadeSaved = Math.min(preEvadeDice, Math.max(0, Math.round(Number(inp.evadeSaved) || 0)));
    const unsavedDice = Math.max(0, preEvadeDice - evadeSaved);
    const dmgPerHit = Math.max(1, Math.round(Number(inp.dmgPerHit) || 1));
    const totalIncomingDmg = unsavedDice * dmgPerHit;

    const shieldMax = Math.max(0, Number(inp.shieldMax ?? defender.stats?.shield) || 0);
    const isShielded = Boolean(inp.shielded && shieldMax > 0);
    const startDmgMark = Math.max(0, Math.round(Number(inp.damageMarker) || 0));
    const supBefore = E.getCurrentSupply(defender, modelsAlive);
    const squadState = {
      hpPerModel: Math.max(1, Number(inp.hpPerModel ?? defender.stats?.hp) || 1),
      modelsMax: maxModels,
      modelsAlive,
      shieldMax,
      remainingShield: isShielded ? shieldMax : 0,
      shielded: isShielded,
      damageMarker: startDmgMark,
      supplyMax: supBefore,
      supplyCurrent: supBefore,
    };
    const res = E.applyDamageToSquad(defender, squadState, totalIncomingDmg, 0);
    // After a shield break the helper tracks only damage that reached the hull.
    const damageMarkerAfter = Math.max(0, res.damageMarker - (res.shielded ? 0 : res.remainingShield));
    return {
      hits,
      bypass,
      armorPool,
      armorSaved,
      armorFailed,
      evadeSaved,
      unsavedDice,
      totalIncomingDmg,
      kills: res.kills,
      modelsBefore: modelsAlive,
      modelsAfter: res.modelsAlive,
      wiped: Boolean(res.wiped),
      shieldBroken: Boolean(res.shieldBroken),
      shieldAfter: res.shielded ? Math.max(0, (res.remainingShield || 0) - (res.damageMarker || 0)) : 0,
      shieldMax,
      damageMarkerAfter,
      supplyBefore: res.supplyBefore,
      supplyAfter: res.supplyAfter,
      supplyLost: res.supplyLost,
      nextState: {
        modelsAlive: res.modelsAlive,
        shielded: res.shielded,
        damageMarker: damageMarkerAfter,
      },
    };
  }

  function renderShieldOutcome(out, recorded) {
    const shieldMax = recorded?.after.shieldMax ?? out.shieldMax;
    if (!shieldMax) return '';
    const shielded = recorded?.after.shielded ?? out.nextState.shielded;
    const remaining = recorded?.after.shield ?? out.shieldAfter;
    const broken = recorded ? recorded.before.shielded && !shielded : out.shieldBroken;
    const value = shielded ? `${remaining}/${shieldMax} shield HP` : (broken ? 'Broken' : 'Unshielded');
    const description = shielded ? 'Shielded status still applies' : 'Shielded status inactive';
    return `<div class="kpi-tile">
      <span>Plasma Shields</span>
      <strong class="${shielded ? 'txt-info' : 'txt-danger'}">${value}</strong>
      <small>${description}</small>
    </div>`;
  }

  function getRealRollOutcome(defender) {
    return computePhysicalRollOutcome(defender, {
      modelsAlive: state.rrModelsAlive,
      hpPerModel: state.rrHpPerModel,
      shieldMax: state.rrShieldMax,
      shielded: state.rrShielded,
      damageMarker: state.rrDamageMarker,
      hits: state.rrHits,
      bypass: state.rrBypass,
      armorSaved: state.rrArmourSaved,
      evadeSaved: state.rrEvadeSaved,
      dmgPerHit: state.rrDmgPerHit,
    });
  }

  function canApplyRealRoll(out) {
    return Boolean(out && state.rrModelsAlive > 0 && state.rrHasRoll && !invalidRoll(out));
  }

  function invalidRoll(out) {
    if (state.rrBypass > out.hits) return 'Hits that skip Armour cannot exceed total hits.';
    if (state.rrArmourSaved > out.armorPool) return `At most ${out.armorPool} Armour saves can pass.`;
    if (state.rrEvadeSaved > out.bypass + out.armorFailed) return `At most ${out.bypass + out.armorFailed} Evade saves can pass.`;
    return '';
  }

  function sameLiveSquad(a, b) {
    return a && b && a.playerKey === b.playerKey && a.uid === b.uid
      && a.instance === b.instance && a.roomCode === b.roomCode;
  }

  function resumeLiveTarget(target) {
    if (!sameLiveSquad(target, state.rrLiveTarget)) loadLiveTarget(target);
    else if (!state.rrDraftId && !state.rrHasRoll) loadLiveTarget(target, true);
  }

  function loadLiveTarget(target, keepRoll) {
    const unit = root.SCTMG_UNITS.OFFICIAL_UNITS.find((u) => u.id === target.unitId);
    if (unit) loadPhysicalDefender(unit, target.modelsAlive, { ...target, liveTarget: target }, keepRoll);
  }

  function renderRealRollOutcome(out, recorded) {
    const damage = recorded?.damage ?? out.totalIncomingDmg;
    const kills = recorded?.kills ?? out.kills;
    const modelsBefore = recorded?.before.modelsAlive ?? out.modelsBefore;
    const modelsAfter = recorded?.after.modelsAlive ?? out.modelsAfter;
    const wiped = modelsBefore > 0 && modelsAfter === 0;
    const marker = recorded?.after.hull ?? out.damageMarkerAfter;
    const supplyBefore = recorded?.supplyBefore ?? out.supplyBefore;
    const supplyAfter = recorded?.supplyAfter ?? out.supplyAfter;
    const supplyLost = supplyBefore - supplyAfter;
    return `
      <div class="kpi-strip physical-roll-kpis">
        <div class="kpi-tile">
          <span>Unsaved Damage</span>
          <strong>${damage} DMG</strong>
          <small>${recorded ? esc(recorded.weapon) : `${out.armorPool} Armour pool · ${out.unsavedDice} unsaved × ${state.rrDmgPerHit}`}</small>
        </div>
        <div class="kpi-tile">
          <span>Casualties</span>
          <strong class="${wiped ? 'txt-danger' : ''}">${kills} Slain ${wiped ? '(WIPED!)' : ''}</strong>
          <small>${modelsAfter}/${modelsBefore} models remain${marker > 0 ? ` · ${marker} ${recorded ? 'hull damage' : 'Dmg marker'}` : ''}</small>
        </div>
        <div class="kpi-tile">
          <span>Dynamic Supply</span>
          <strong>${supplyBefore} → ${supplyAfter} Sup</strong>
          <small>${supplyLost > 0 ? `-${supplyLost} Supply eroded!` : 'No Supply drop'}</small>
        </div>
        ${renderShieldOutcome(out, recorded)}
      </div>`;
  }

  function rollD6() { return 1 + Math.floor(Math.random() * 6); }
  function rollD3() { return Math.ceil(rollD6() / 2); }

  function rollAttack() {
    const n = Math.max(1, Math.min(120, Number(state.diceCount) || 1));
    const rolls = [];
    let hits = 0;
    for (let i = 0; i < n; i++) {
      const v = rollD6();
      const ok = v === 6 || (v !== 1 && v >= state.hitTN);
      rolls.push({ v, ok, salvaged: false });
      if (ok) hits++;
    }
    let precUsed = 0;
    for (const r of rolls) {
      if (!r.ok && precUsed < state.precision) {
        r.ok = true;
        r.salvaged = true;
        hits++;
        precUsed++;
      }
    }
    let surgeRolled = 0;
    if (state.surgeDie !== '-') {
      if (state.surgeDie === 'D3') surgeRolled = rollD3();
      else if (state.surgeDie === 'D3+1') surgeRolled = rollD3() + 1;
      else if (state.surgeDie === 'D6') surgeRolled = rollD6();
    }
    const rawBypass = (state.surgeMatches ? surgeRolled : 0) + state.crit;
    const bypass = Math.min(hits, Math.max(0, rawBypass - state.dodge));
    const armorPool = Math.max(0, hits - bypass);
    state.lastAttack = { rolls, hits, precUsed, surgeRolled, bypass, armorPool };
    state.lastArmor = null;
    state.lastEvade = null;
    if (root.SCTMG_SFX) root.SCTMG_SFX.playDiceRoll();
    render();
  }

  function rollArmor() {
    const pool = state.lastAttack ? state.lastAttack.armorPool : Math.max(1, Math.min(120, Number(state.diceCount) || 1));
    const bypass = state.lastAttack ? state.lastAttack.bypass : 0;
    const rolls = [];
    let fails = 0;
    for (let i = 0; i < pool; i++) {
      const v = rollD6();
      const saved = v === 6 || (v !== 1 && v >= state.armorTN);
      rolls.push({ v, saved, tough: false });
      if (!saved) fails++;
    }
    let toughUsed = 0;
    for (const r of rolls) {
      if (!r.saved && toughUsed < state.tough) {
        r.saved = true;
        r.tough = true;
        fails--;
        toughUsed++;
      }
    }
    const damagePool = bypass + fails;
    state.lastArmor = { rolls, fails, toughUsed, bypass, damagePool, totalDmg: damagePool * state.dmg };
    state.lastEvade = null;
    if (root.SCTMG_SFX) root.SCTMG_SFX.playDiceRoll();
    render();
  }

  function rollEvade() {
    const pool = state.lastArmor ? state.lastArmor.damagePool : (state.lastAttack ? state.lastAttack.hits : Math.max(1, Number(state.diceCount) || 1));
    const rolls = [];
    let remaining = 0;
    for (let i = 0; i < pool; i++) {
      const v = rollD6();
      const saved = v === 6 || (v !== 1 && v >= state.evadeTN);
      rolls.push({ v, saved });
      if (!saved) remaining++;
    }
    state.lastEvade = { rolls, remaining, evaded: pool - remaining, totalDmg: remaining * state.dmg };
    if (root.SCTMG_SFX) root.SCTMG_SFX.playDiceRoll();
    render();
  }

  function render() {
    if (!container) return;
    const a = state.lastAttack;
    const ar = state.lastArmor;
    const ev = state.lastEvade;

    container.innerHTML = `
      <div class="card fast-dice-tray">
        <div class="card-head">
          <h3 class="card-title">🎲 Tabletop Three-Pool Fast Dice Tray (Up to 120 D6 + Surge Die)</h3>
          <div class="inline-controls">
            <button type="button" class="btn btn-xs" id="frQuickCharge">⚡ Charge (D6)</button>
            <button type="button" class="btn btn-xs" id="frQuickZealot">💠 Zealot Charge (2D6 High)</button>
            <button type="button" class="btn btn-xs" id="frQuickRolloff">🎲 2D6 Roll-Off</button>
            ${(a || ar || ev || state.quickMsg) ? '<button type="button" class="btn btn-xs" id="frClearTray">↺ Clear</button>' : ''}
          </div>
        </div>
        <div class="card-body">
          ${state.quickMsg ? `<div class="quick-roll-banner">${state.quickMsg}</div>` : ''}
          <div class="fr-controls-grid">
            <label>Attack Dice (1–120)<input type="number" id="frDice" class="input-sm" min="1" max="120" value="${state.diceCount}" /></label>
            <label>Hit Target<select id="frHit" class="input-sm">${[2, 3, 4, 5, 6].map((v) => `<option value="${v}" ${state.hitTN === v ? 'selected' : ''}>${v}+</option>`).join('')}</select></label>
            <label>Surge Die<select id="frSurge" class="input-sm">${['-', 'D3', 'D3+1', 'D6'].map((v) => `<option value="${v}" ${state.surgeDie === v ? 'selected' : ''}>${v}</option>`).join('')}</select></label>
            <label class="chk-inline"><input type="checkbox" id="frSurgeMatch" ${state.surgeMatches ? 'checked' : ''} /> Surge Tag Matches</label>
            <label>Precision<input type="number" id="frPrec" class="input-sm" min="0" max="10" value="${state.precision}" /></label>
            <label>Crit Hit<input type="number" id="frCrit" class="input-sm" min="0" max="10" value="${state.crit}" /></label>
            <label>Def Dodge<input type="number" id="frDodge" class="input-sm" min="0" max="10" value="${state.dodge}" /></label>
            <label>Def Armour<select id="frArm" class="input-sm">${[2, 3, 4, 5, 6].map((v) => `<option value="${v}" ${state.armorTN === v ? 'selected' : ''}>${v}+</option>`).join('')}</select></label>
            <label>Def Tough<input type="number" id="frTough" class="input-sm" min="0" max="10" value="${state.tough}" /></label>
            <label>Def Evade<select id="frEva" class="input-sm">${[2, 3, 4, 5, 6].map((v) => `<option value="${v}" ${state.evadeTN === v ? 'selected' : ''}>${v}+</option>`).join('')}</select></label>
            <label>Weapon DMG<input type="number" id="frDmg" class="input-sm" min="1" max="12" value="${state.dmg}" /></label>
          </div>
          <div class="fr-action-row">
            <button type="button" class="btn btn-primary" id="btnFrAttack">1️⃣ Roll Attack Pool (${state.diceCount}D6)</button>
            <button type="button" class="btn" id="btnFrArmor">2️⃣ Roll Armour Pool (${a ? a.armorPool : state.diceCount}D6)</button>
            <button type="button" class="btn" id="btnFrEvade">3️⃣ Roll Evade Pool (${ar ? ar.damagePool : (a ? a.hits : state.diceCount)}D6)</button>
          </div>

          <div class="three-pool-row" style="margin-top:12px;">
            <div class="pool-box">
              <div class="pool-title">1. Attack Pool ${a ? `— ${a.hits}/${a.rolls.length} Hits · ${a.bypass} Surge/Crit Bypass → ${a.armorPool} to Armour` : ''}</div>
              <div class="dice-strip">
                ${a ? a.rolls.map((r) => `<span class="die-pip ${r.salvaged ? 'die-prec' : (r.ok ? 'die-hit' : 'die-miss')}">${r.v}</span>`).join('') : '<span class="muted">Click Roll Attack Pool</span>'}
              </div>
              ${a && state.surgeDie !== '-' ? `<div class="surge-pill ${state.surgeMatches ? 'surge-active' : 'surge-inactive'}">⚡ Surge ${state.surgeDie}: Rolled <strong>${a.surgeRolled}</strong>${state.surgeMatches ? ` (${a.bypass} bypassed Armour)` : ' (Tag mismatch)'}</div>` : ''}
            </div>
            <div class="pool-box">
              <div class="pool-title">2. Armour Pool ${ar ? `— ${ar.fails} Failed + ${ar.bypass} Bypass = ${ar.damagePool} Dice (${ar.totalDmg} DMG)` : ''}</div>
              <div class="dice-strip">
                ${ar ? ar.rolls.map((r) => `<span class="die-pip ${r.tough ? 'die-tough' : (r.saved ? 'die-save' : 'die-fail')}">${r.v}</span>`).join('') : '<span class="muted">Ready for Armour Save roll</span>'}
              </div>
            </div>
            <div class="pool-box">
              <div class="pool-title">3. Evade Pool ${ev ? `— ${ev.evaded} Evaded · Final: ${ev.remaining} Dice = ${ev.totalDmg} DMG` : ''}</div>
              <div class="dice-strip">
                ${ev ? ev.rolls.map((r) => `<span class="die-pip ${r.saved ? 'die-evade' : 'die-fail'}">${r.v}</span>`).join('') : '<span class="muted">Optional if Evade eligible</span>'}
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- v4.0.0: PHYSICAL TABLETOP "REAL-ROLL HELPER" -->
      ${(() => {
        const units = (root.SCTMG_UNITS && root.SCTMG_UNITS.OFFICIAL_UNITS) || [];
        const def = units.find((u) => u.id === state.rrUnitId) || units[0];
        const targets = root.SCTMG_SCOREBOARD?.getTableTargets() || [];
        const target = state.rrLiveTarget;
        const targetKey = target ? `${target.playerKey}|${target.uid}` : '';
        const latest = log()?.read().entries.find((entry) => !entry.undone);
        const recorded = latest?.id && latest.id === state.rrSourceRollId && !state.rrDraftId && !state.rrHasRoll ? latest : null;
        const maxM = target?.modelsMax || (def ? (def.large ? def.large.models : def.small.models) : 1);
        if (!target && state.rrModelsAlive > maxM) state.rrModelsAlive = maxM;
        const out = getRealRollOutcome(def);
        return def && out ? `
          <div class="card physical-roll-card">
            <div class="card-head">
              <h3 class="card-title" id="physicalRollHelperHeading" tabindex="-1">Physical Roll Helper</h3>
              <span class="muted" style="font-size:12px;">Enter the results for one weapon batch.</span>
            </div>
            <div class="card-body">
              <p class="muted physical-roll-note">Count all hits first. Surge and Critical hits that bypass Armour are part of that total. Enter only successful saves.</p>
              <div class="physical-roll-layout">
                <div class="fr-controls-grid">
                  ${tableHost || targets.length || target ? `<label style="grid-column:span 2;">Live defending squad
                    <select id="rrLiveTarget" class="input-sm">
                      <option value="">Standalone roll</option>
                      ${target && !targets.some((t) => `${t.playerKey}|${t.uid}` === targetKey) ? `<option value="${esc(targetKey)}" selected>${esc(target.name)} · unavailable</option>` : ''}
                      ${targets.map((t) => `<option value="${esc(`${t.playerKey}|${t.uid}`)}" ${`${t.playerKey}|${t.uid}` === targetKey ? 'selected' : ''}>${esc(t.label)}</option>`).join('')}
                    </select>
                    ${!targets.length ? '<small>Load an army in Live and deploy a squad to track it here.</small>' : ''}
                  </label>` : ''}
                  <label style="grid-column:span 2;"><span>Weapon name <small>(optional)</small></span><input id="rrWeapon" class="input-sm" maxlength="80" value="${esc(state.rrWeapon)}" /></label>
                  <label style="grid-column:span 2;">Defending Unit
                    <select id="rrUnitSel" class="input-sm" ${target ? 'disabled' : ''}>
                      ${units.map((u) => `<option value="${esc(u.id)}" ${u.id === def.id ? 'selected' : ''}>${esc(u.name)} (${esc(u.faction)} · HP ${u.stats.hp}${u.stats.shield > 0 ? ` · SHLD ${u.stats.shield}` : ''})</option>`).join('')}
                    </select>
                  </label>
                  <label>Models Alive (0–${maxM})<input type="number" inputmode="numeric" id="rrModels" class="input-sm" min="0" max="${maxM}" value="${state.rrModelsAlive}" ${target ? 'readonly tabindex="-1"' : ''} /></label>
                  <label>Damage already taken<input type="number" inputmode="numeric" id="rrPrevDmg" class="input-sm" min="0" max="40" value="${state.rrDamageMarker}" ${target ? 'readonly tabindex="-1"' : ''} /></label>
                  ${out.shieldMax > 0 ? `<label class="chk-inline"><input type="checkbox" id="rrShielded" ${state.rrShielded ? 'checked' : ''} ${target ? 'disabled' : ''} /> 💠 Shielded (${out.shieldMax})</label>` : ''}
                  <label>Hits rolled<input type="number" inputmode="numeric" id="rrHits" class="input-sm" min="0" max="120" value="${state.rrHits}" /></label>
                  <label>Hits that skip Armour<input type="number" inputmode="numeric" id="rrBypass" class="input-sm" min="0" max="120" value="${state.rrBypass}" /></label>
                  <label>Armour Saves Passed<input type="number" inputmode="numeric" id="rrArmSaved" class="input-sm" min="0" max="120" value="${state.rrArmourSaved}" /></label>
                  <label>Evade Saves Passed<input type="number" inputmode="numeric" id="rrEvaSaved" class="input-sm" min="0" max="120" value="${state.rrEvadeSaved}" /></label>
                  <label>Damage per unsaved hit<input type="number" inputmode="numeric" id="rrDmgHit" class="input-sm" min="1" max="12" value="${state.rrDmgPerHit}" /></label>
                </div>
                <div class="manual-roll-result" id="rrResultPanel">
                  <div id="rrLiveOutcome">${renderRealRollOutcome(out, recorded)}</div>
                  <p id="rrRollNotice" role="status" tabindex="-1" ${invalidRoll(out) || recorded ? '' : 'hidden'}>${esc(invalidRoll(out) || (recorded ? (recorded.live ? 'Result recorded in Live.' : 'Result saved to tabletop roll history.') : ''))}</p>
                  <div class="manual-roll-actions">
                    <button type="button" id="btnRrApplyToSquad" class="btn btn-sm btn-primary" ${canApplyRealRoll(out) ? '' : 'hidden'}>${target ? 'Apply result to Live' : 'Apply result to squad'}</button>
                    ${recorded ? '<button type="button" id="btnRrUndoRecorded" class="btn btn-sm">Undo this roll</button>' : ''}
                    ${recorded?.live ? '<button type="button" id="btnRrOpenLive" class="btn btn-sm">View match in Live</button>' : ''}
                    ${recorded ? '<button type="button" id="btnRrOpenHistory" class="btn btn-sm">Roll history</button>' : ''}
                    ${target ? `<button type="button" id="btnRrRefreshTarget" class="btn btn-sm" ${recorded ? 'hidden' : ''}>Refresh Live squad</button>` : ''}
                  </div>
                </div>
              </div>
            </div>
          </div>` : '';
      })()}
    `;

    const bindNum = (id, key, minV, maxV) => {
      const el = container.querySelector('#' + id);
      if (el) el.addEventListener('change', () => {
        const raw = Number(el.value);
        const val = Number.isFinite(raw) ? raw : minV;
        state[key] = Math.max(minV, Math.min(maxV, Math.round(val)));
        render();
      });
    };
    bindNum('frDice', 'diceCount', 1, 120);
    bindNum('frHit', 'hitTN', 2, 6);
    bindNum('frPrec', 'precision', 0, 20);
    bindNum('frCrit', 'crit', 0, 20);
    bindNum('frDodge', 'dodge', 0, 20);
    bindNum('frArm', 'armorTN', 2, 6);
    bindNum('frTough', 'tough', 0, 20);
    bindNum('frEva', 'evadeTN', 2, 6);
    bindNum('frDmg', 'dmg', 1, 12);

    const clr = container.querySelector('#frClearTray');
    if (clr) clr.addEventListener('click', () => {
      state.lastAttack = null; state.lastArmor = null; state.lastEvade = null; state.quickMsg = '';
      render();
    });

    const sr = container.querySelector('#frSurge');
    if (sr) sr.addEventListener('change', () => { state.surgeDie = sr.value; render(); });
    const sm = container.querySelector('#frSurgeMatch');
    if (sm) sm.addEventListener('change', () => { state.surgeMatches = sm.checked; render(); });

    container.querySelector('#btnFrAttack').addEventListener('click', rollAttack);
    container.querySelector('#btnFrArmor').addEventListener('click', rollArmor);
    container.querySelector('#btnFrEvade').addEventListener('click', rollEvade);

    container.querySelector('#frQuickCharge').addEventListener('click', () => {
      const r = rollD6();
      state.quickMsg = `⚡ Charge Roll: Rolled <strong>${r}</strong> (+ Speed + 1" ER)!`;
      if (root.SCTMG_SFX) root.SCTMG_SFX.playDiceRoll();
      render();
    });
    container.querySelector('#frQuickZealot').addEventListener('click', () => {
      const a1 = rollD6(), a2 = rollD6();
      state.quickMsg = `💠 Zealot Charge (2D6 Keep Highest): Rolled [${a1}, ${a2}] → <strong>+${Math.max(a1, a2)}"</strong> to Speed!`;
      if (root.SCTMG_SFX) root.SCTMG_SFX.playDiceRoll();
      render();
    });
    container.querySelector('#frQuickRolloff').addEventListener('click', () => {
      const p1a = rollD6(), p1b = rollD6(), p2a = rollD6(), p2b = rollD6();
      const s1 = p1a + p1b, s2 = p2a + p2b;
      state.quickMsg = `🎲 2D6 Roll-Off: Player 1 rolled <strong>${s1}</strong> (${p1a}+${p1b}) vs Player 2 rolled <strong>${s2}</strong> (${p2a}+${p2b}) → <strong>${s1 > s2 ? 'Player 1 Wins!' : (s2 > s1 ? 'Player 2 Wins!' : 'Tie — Roll Again!')}</strong>`;
      if (root.SCTMG_SFX) root.SCTMG_SFX.playDiceRoll();
      render();
    });

    // Bind Physical Tabletop Real-Roll Helper controls (live input updates without stealing focus!)
    const applyRrToSquad = () => {
      const units = (root.SCTMG_UNITS && root.SCTMG_UNITS.OFFICIAL_UNITS) || [];
      const def = units.find((u) => u.id === state.rrUnitId);
      if (!def) return;
      const out = getRealRollOutcome(def);
      if (!canApplyRealRoll(out)) return;
      if (!state.rrDraftId) {
        state.rrDraftId = log().newId();
        saveManual();
      }
      const prior = log().read().entries.find((row) => row.id === state.rrDraftId);
      if (prior) {
        const saved = log().read().manual;
        if (saved?.rrSourceRollId === prior.id) restoreManual(saved);
        else { clearCounts(); render(); }
        showRollNotice(prior.undone ? 'This roll was already undone.' : 'This roll is already recorded.', true);
        return;
      }
      const manualBefore = getManualSnapshot();
      const before = { modelsAlive: state.rrModelsAlive, shielded: state.rrShielded,
        remainingShield: state.rrShielded ? out.shieldMax : 0, damageMarker: state.rrDamageMarker };
      const after = { ...out.nextState, remainingShield: out.nextState.shielded ? out.shieldMax : 0 };
      const entry = log()?.newEntry({ weapon: state.rrWeapon.trim() || 'Manual roll', defender: def.name, manualBefore,
        counts: `${out.hits} hits · ${out.bypass} bypass · ${out.armorSaved} Armour · ${out.evadeSaved} Evade · ${state.rrDmgPerHit} damage per unsaved hit`,
        before: log().squadCondition(before, out.shieldMax), after: log().squadCondition(after, out.shieldMax),
        nextState: out.nextState, damage: out.totalIncomingDmg, kills: out.kills, supplyBefore: out.supplyBefore, supplyAfter: out.supplyAfter,
        live: state.rrLiveTarget,
      }, state.rrDraftId);
      if (entry?.live) {
        const applied = root.SCTMG_SCOREBOARD.applyTableRoll(entry);
        if (applied.error) { showRollNotice(applied.error, true); return; }
        state.rrLiveTarget = applied.target;
      }
      state.rrModelsAlive = out.nextState.modelsAlive;
      state.rrShielded = out.nextState.shielded;
      state.rrDamageMarker = out.nextState.damageMarker;
      clearCounts();
      state.rrSourceRollId = entry.id;
      if (entry) log().record(entry, { manual: getManualSnapshot() });
      render();
      document.dispatchEvent(new Event('table-roll-recorded'));
      showRollNotice(entry.live ? 'Result recorded in Live.' : 'Result saved to tabletop roll history.', true);
    };
    const showRollNotice = (message, focus = false) => {
      const el = container.querySelector('#rrRollNotice');
      if (!el) return;
      el.textContent = message;
      el.hidden = !message;
      if (message && focus) {
        el.focus({ preventScroll: true });
        el.closest('.manual-roll-result')?.scrollIntoView({ block: 'center' });
      }
    };
    const saveRollEdit = () => {
      state.rrDraftId ||= log().newId();
      state.rrSourceRollId = null;
      container.querySelector('#btnRrUndoRecorded')?.remove();
      container.querySelector('#btnRrOpenLive')?.remove();
      container.querySelector('#btnRrOpenHistory')?.remove();
      const refresh = container.querySelector('#btnRrRefreshTarget');
      if (refresh) refresh.hidden = false;
      saveManual();
    };
    const updateRealRollLive = () => {
      const host = container.querySelector('#rrLiveOutcome');
      if (!host) return;
      const units = (root.SCTMG_UNITS && root.SCTMG_UNITS.OFFICIAL_UNITS) || [];
      const def = units.find((u) => u.id === state.rrUnitId) || units[0];
      if (!def) return;
      const out = getRealRollOutcome(def);
      if (!out) return;
      host.innerHTML = renderRealRollOutcome(out);
      container.querySelector('#btnRrApplyToSquad').hidden = !canApplyRealRoll(out);
      showRollNotice(invalidRoll(out));
      saveRollEdit();
    };
    const bindRrNum = (id, key, minV, maxV) => {
      const el = container.querySelector('#' + id);
      if (!el) return;
      el.addEventListener('input', () => {
        const raw = el.value === '' ? minV : Number(el.value);
        const val = Number.isFinite(raw) ? raw : minV;
        state[key] = Math.max(minV, Math.min(maxV, Math.round(val)));
        if (key === 'rrHits') state.rrHasRoll = el.value !== '';
        updateRealRollLive();
      });
      el.addEventListener('change', () => {
        el.value = String(state[key]);
      });
    };
    const rrSel = container.querySelector('#rrUnitSel');
    if (rrSel) rrSel.addEventListener('change', () => {
      const units = (root.SCTMG_UNITS && root.SCTMG_UNITS.OFFICIAL_UNITS) || [];
      const u = units.find((x) => x.id === rrSel.value);
      if (u) {
        loadPhysicalDefender(u, u.small?.models || 1);
        container.querySelector('#rrUnitSel')?.focus({ preventScroll: true });
      }
    });
    container.querySelector('#rrLiveTarget')?.addEventListener('change', (event) => {
      const key = event.target.value;
      const target = root.SCTMG_SCOREBOARD?.getTableTargets().find((t) => `${t.playerKey}|${t.uid}` === key);
      if (target) loadLiveTarget(target);
      else if (!key) {
        state.rrLiveTarget = null;
        saveManual();
        render();
      } else showRollNotice('That squad is unavailable. Choose another squad.');
      container.querySelector('#rrLiveTarget')?.focus({ preventScroll: true });
    });
    container.querySelector('#btnRrRefreshTarget')?.addEventListener('click', () => {
      const current = root.SCTMG_SCOREBOARD.getTableTargets().find((t) => sameLiveSquad(t, state.rrLiveTarget));
      if (current) {
        loadLiveTarget(current, true);
        showRollNotice('Live squad updated. Review the new preview.', true);
      } else showRollNotice('That squad is unavailable. Choose another squad.', true);
    });
    container.querySelector('#rrWeapon')?.addEventListener('input', (event) => {
      state.rrWeapon = event.target.value;
      updateRealRollLive();
    });
    bindRrNum('rrModels', 'rrModelsAlive', 0, Number(container.querySelector('#rrModels')?.max) || 36);
    bindRrNum('rrPrevDmg', 'rrDamageMarker', 0, 40);
    bindRrNum('rrHits', 'rrHits', 0, 120);
    bindRrNum('rrBypass', 'rrBypass', 0, 120);
    bindRrNum('rrArmSaved', 'rrArmourSaved', 0, 120);
    bindRrNum('rrEvaSaved', 'rrEvadeSaved', 0, 120);
    bindRrNum('rrDmgHit', 'rrDmgPerHit', 1, 12);
    const rrSh = container.querySelector('#rrShielded');
    if (rrSh) rrSh.addEventListener('change', () => { state.rrShielded = rrSh.checked; updateRealRollLive(); });
    const rrApply = container.querySelector('#btnRrApplyToSquad');
    if (rrApply) rrApply.addEventListener('click', applyRrToSquad);
    container.querySelector('#btnRrUndoRecorded')?.addEventListener('click', () => {
      const detail = { id: state.rrSourceRollId, error: '' };
      document.dispatchEvent(new CustomEvent('table-roll-undo', { detail }));
      if (detail.error) showRollNotice(detail.error, true);
    });
    container.querySelector('#btnRrOpenLive')?.addEventListener('click', () => {
      document.dispatchEvent(new CustomEvent('table-roll-open-live', { detail: state.rrSourceRollId }));
    });
    container.querySelector('#btnRrOpenHistory')?.addEventListener('click', () => {
      document.dispatchEvent(new Event('table-roll-open-history'));
    });
  }

  function mount(host) {
    if (!host) return;
    if (!container) container = document.createElement('div');
    if (container.parentElement === host) return;
    host.appendChild(container);
    render();
  }

  function init(el) {
    scoreboardHost = el;
    if (!tableHost) mount(el);
  }

  function setTableHost(el) {
    if (el === tableHost) return false;
    const firstMount = Boolean(el && !container);
    tableHost = el;
    mount(el || (scoreboardHost?.isConnected ? scoreboardHost : null));
    return firstMount;
  }

  function loadPhysicalDefender(unit, modelsAlive, condition, keepRoll = false) {
    if (!unit) return;
    state.rrUnitId = unit.id;
    state.rrModelsAlive = modelsAlive;
    state.rrHpPerModel = condition?.hpPerModel ?? null;
    state.rrShieldMax = condition?.shieldMax ?? null;
    state.rrLiveTarget = condition?.liveTarget ?? null;
    state.rrShielded = condition?.shielded ?? Boolean(unit.stats?.shield > 0);
    // The manual helper uses a hull-only marker after shields break.
    state.rrDamageMarker = Math.max(0, (condition?.damageMarker || 0) - (state.rrShielded ? 0 : condition?.remainingShield || 0));
    if (!keepRoll) {
      state.rrWeapon = condition?.weapon ?? '';
      state.rrSourceRollId = condition?.rollId ?? null;
      clearCounts();
      state.rrDmgPerHit = 1;
    }
    saveManual();
    render();
  }

  return { init, render, setTableHost, loadPhysicalDefender, resumeLiveTarget, getManualSnapshot, restoreUndo, computePhysicalRollOutcome };
}));
