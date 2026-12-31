/**
 * StarCraft TMG — Command Center & HD-2D Visual Dice Arena Main App Orchestrator (v1.0)
 */
(function (root) {
  'use strict';

  const PHOTOS_KEY = 'sctmg_custom_photos_v1';
  const OVERRIDES_KEY = 'sctmg_rule_overrides_v1';
  const UI_MODE_KEY = 'sctmg_ui_mode_v1';
  const THEME_KEY = 'sctmg_theme_v1';
  const COLORBLIND_KEY = 'sctmg_colorblind_v1';
  const WELCOME_KEY = 'sctmg_welcome_dismissed_v1';
  const SAVED_MATCHUPS_KEY = 'sctmg_saved_matchups_v1';
  const SHARE = root.SCTMG_MATCHUP_SHARE;
  const ATTACK_WORKFLOW = root.SCTMG_ATTACK_WORKFLOW;
  const LIVE_APP_URL = 'https://sil3ntazn.github.io/starcraft-tmg-dice-calculator/';
  const APP_VIEWS = ['arena', 'army', 'map', 'scoreboard', 'overlay', 'table'];
  const BEGINNER_COMBAT_MODES = ['duel', 'shooting', 'fighting'];

  const QUICK_DUELS = [
    { label: 'Marines vs Zerglings', a: 'marine', b: 'zergling', mode: 'duel' },
    { label: 'Tank Mode · Twin Cannon', a: 'siege_tank', b: 'stalker', mode: 'shooting', distance: 10 },
    { label: 'Siege Mode · Shock Cannon', a: 'siege_tank', b: 'stalker', mode: 'shooting', distance: 16, aOpts: { siegeMode: true } },
    { label: 'Zealots vs Hydralisks', a: 'zealot', b: 'hydralisk', mode: 'duel' },
    { label: 'Raynor vs Kerrigan', a: 'jim_raynor', b: 'kerrigan', mode: 'duel' },
    { label: 'Artanis vs Immortal', a: 'artanis', b: 'immortal', mode: 'duel' },
  ];

  let appState = {
    view: 'arena', // arena | army | map | scoreboard
    uiMode: 'beginner', // beginner | full
    theme: 'dark', // dark | oled | light
    colorblind: false,
    combatMode: 'duel',
    firstStrike: 'A',
    distance: 10,
    templateHits: 3,
    rollSeed: SHARE?.newSeed() ?? 0,
    deckTab: 'd6',
    chartMetric: 'slain',
    liveWatch: false,
    unitAId: 'marine',
    unitBId: 'zergling',
    aOpts: { size: 'small', modelsAlive: null, upgrades: [], activeAbilities: [], cardBoosts: [], hitMod: 0, roaMod: 0, armorMod: 0, evadeMod: 0, precision: 0, tough: 0, dodge: 0, siegeMode: false, metabolicBoost: false, stimpack: false, highGround: false, engaged: false, hidden: false, burrowed: false, stationary: false, evadeGranted: false, noLos: false },
    bOpts: { size: 'small', modelsAlive: null, upgrades: [], activeAbilities: [], cardBoosts: [], hitMod: 0, roaMod: 0, armorMod: 0, evadeMod: 0, precision: 0, tough: 0, dodge: 0, siegeMode: false, metabolicBoost: false, stimpack: false, highGround: false, engaged: false, hidden: false, burrowed: false, stationary: false, evadeGranted: false, noLos: false },
    focusExtraIds: ['marauder', 'siege_tank', ''],
    focusExtraModes: ['assault', 'assault', 'assault'],
    focusExtraSizes: ['small', 'small', 'small'],
    objFlipSupply: 1,
    objFlipSticky: true,
    pinnedBuild: null,
    chargeDist: 8,
    chargeMode: 'd6',
    overrides: { ...(root.SCTMG_ENGINE ? root.SCTMG_ENGINE.DEFAULT_OVERRIDES : {}) },
    customPhotos: {},
    savedMatchups: [],
    welcomeDismissed: false,
  };

  let lastSim = null;
  let lastDuel = null;
  let lastWinRate = null;
  let lastBattleVersions = null;
  let openingWeapon = '';
  let guidedTableRoll = null;
  let sharedMatchup = null;
  let invalidMatchupLink = false;
  const modalOpeners = new WeakMap();
  const portraitUploads = new Map();
  let toastTimer = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function toast(msg) {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
  }

  function getUnits() {
    return (root.SCTMG_UNITS && root.SCTMG_UNITS.OFFICIAL_UNITS) || [];
  }

  function findUnit(id) {
    const units = getUnits();
    return units.find((u) => u.id === id) || units.find((u) => u.name.toLowerCase() === String(id || '').toLowerCase()) || units[0];
  }

  function renderUnitReferences(unit) {
    const refs = root.SCTMG_UNIT_REFERENCES?.getUnitReferences(unit) || [];
    return `<div class="unit-reference-links">${refs.map(({ label, url }) =>
      `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer" aria-label="${esc(`${label} for ${unit.name}`)}">${esc(label)}</a>`).join('')}</div>`;
  }

  function getUnitModelsForOpts(unit, opts) {
    const tier = (opts.size === 'large' && unit.large) ? unit.large : (unit.small || { models: 1 });
    return opts.modelsAlive != null ? Math.max(1, Math.min(tier.models, opts.modelsAlive)) : tier.models;
  }

  function getUnitMineralsForOpts(unit, opts) {
    const tier = (opts.size === 'large' && unit.large) ? unit.large : (unit.small || { cost: 0 });
    let cost = Number(tier.cost) || 0;
    const sel = new Set((opts.upgrades || []).map((s) => s.toLowerCase()));
    for (const w of (unit.weaponUpgrades || [])) {
      if (sel.has(w.name.toLowerCase())) cost += (opts.size === 'large' && w.costL > 0) ? w.costL : w.costS;
    }
    for (const a of (unit.abilityUpgrades || [])) {
      if (sel.has(a.name.toLowerCase())) cost += (opts.size === 'large' && a.costL > 0) ? a.costL : a.costS;
    }
    return cost;
  }

  function effectiveSimMode() {
    const m = appState.combatMode;
    if (m === 'fighting' || m === 'melee-duel') return 'fighting';
    if (m === 'both' || m === 'duel') return 'both';
    return 'shooting';
  }

  function updateThemeToggleBtn() {
    if (typeof document === 'undefined') return;
    const btn = document.getElementById('btnThemeToggle');
    if (!btn) return;
    const th = document.documentElement.getAttribute('data-theme') || appState.theme || 'dark';
    const icon = th === 'light' ? '☀️' : (th === 'oled' ? '✨' : '🌙');
    const lbl = th === 'light' ? 'Light' : (th === 'oled' ? 'OLED' : 'Dark');
    btn.textContent = icon;
    btn.title = `Theme: ${lbl} (click to cycle Dark / OLED / Light)`;
    btn.setAttribute('aria-label', `Theme: ${lbl} — click to switch`);
  }

  function loadPersistedSettings() {
    try {
      const ph = localStorage.getItem(PHOTOS_KEY);
      if (ph) {
        const parsedPh = JSON.parse(ph);
        if (parsedPh && typeof parsedPh === 'object' && !Array.isArray(parsedPh)) appState.customPhotos = parsedPh;
      }
    } catch { /* ignore */ }
    try {
      root.SCTMG_MODELS?.setCustomPortraits(appState.customPhotos);
      const ov = localStorage.getItem(OVERRIDES_KEY);
      if (ov) {
        const parsedOv = JSON.parse(ov);
        if (parsedOv && typeof parsedOv === 'object' && !Array.isArray(parsedOv)) appState.overrides = { ...appState.overrides, ...parsedOv };
      }
    } catch { /* ignore */ }
    try {
      const um = localStorage.getItem(UI_MODE_KEY);
      if (um === 'beginner' || um === 'full') appState.uiMode = um;
      appState.welcomeDismissed = localStorage.getItem(WELCOME_KEY) === '1';
      const sm = localStorage.getItem(SAVED_MATCHUPS_KEY);
      if (sm) {
        const parsedSm = JSON.parse(sm);
        if (Array.isArray(parsedSm)) appState.savedMatchups = parsedSm;
      }
      const savedTheme = localStorage.getItem(THEME_KEY);
      if (savedTheme === 'dark' || savedTheme === 'oled' || savedTheme === 'light') {
        appState.theme = savedTheme;
        document.documentElement.setAttribute('data-theme', savedTheme);
      }
      updateThemeToggleBtn();
      if (localStorage.getItem(COLORBLIND_KEY) === '1') {
        appState.colorblind = true;
        document.documentElement.setAttribute('data-colorblind', '');
      }
    } catch { /* ignore */ }

    const VALID_MODES = [...BEGINNER_COMBAT_MODES, 'shoot-duel', 'melee-duel', 'both', 'shoot-wipe'];
    const PRO_ONLY_MODES = ['shoot-duel', 'melee-duel', 'both', 'shoot-wipe'];
    const params = new URLSearchParams(window.location.search);
    if (params.has('match')) {
      const saved = SHARE?.decode(params.get('match'), getUnits(), makeCleanUnitOpts(), root.SCTMG_ENGINE.DEFAULT_OVERRIDES);
      if (saved) {
        const { sim, versions, ...inputs } = saved;
        sharedMatchup = { sim, versions };
        Object.assign(appState, inputs);
        if (APP_VIEWS.includes(params.get('v'))) appState.view = params.get('v');
        if (PRO_ONLY_MODES.includes(appState.combatMode)) appState.uiMode = 'full';
        return;
      }
      invalidMatchupLink = true;
    }
    // Older links use individual parameters, and army links carry an army seed.
    const pA = params.get('a');
    const pB = params.get('b');
    const pMode = params.get('mode');
    const pDist = Number(params.get('dist'));
    const pAtk = params.get('atk');
    if (pA && getUnits().some((u) => u.id === pA)) appState.unitAId = pA;
    if (pB && getUnits().some((u) => u.id === pB)) appState.unitBId = pB;
    if (Number.isFinite(pDist) && pDist >= 1 && pDist <= 24) appState.distance = pDist;
    if (pAtk === 'B' || pAtk === 'A') appState.firstStrike = pAtk;
    if (pMode && VALID_MODES.includes(pMode)) {
      appState.combatMode = pMode;
      if (PRO_ONLY_MODES.includes(pMode)) appState.uiMode = 'full';
    }
    if (APP_VIEWS.includes(params.get('v'))) {
      appState.view = params.get('v');
    }
    if (params.get('seed') && root.SCTMG_ARMY_BUILDER) {
      const imp = root.SCTMG_ARMY_BUILDER.decodeSeed(params.get('seed'));
      if (imp) {
        setTimeout(() => {
          root.SCTMG_ARMY_BUILDER.importArmyObject(imp);
          switchView('army');
          toast(`✅ Imported shared army "${imp.name}"!`);
        }, 120);
      }
    }
  }

  function makeCleanUnitOpts(overrides) {
    return {
      size: 'small',
      modelsAlive: null,
      upgrades: [],
      activeAbilities: [],
      cardBoosts: [],
      selectedPrimaryWeapon: '',
      highGround: false,
      evadeGranted: false,
      engaged: false,
      hidden: false,
      burrowed: false,
      stationary: false,
      siegeMode: false,
      metabolicBoost: false,
      stimpack: false,
      hitMod: 0,
      roaMod: 0,
      armorMod: 0,
      evadeMod: 0,
      precision: 0,
      tough: 0,
      dodge: 0,
      noLos: false,
      ...(overrides || {}),
    };
  }

  function getActiveCombatants(uA, uB, aO, bO) {
    const bAtk = appState.firstStrike === 'B';
    return {
      bAtk,
      atkSide: bAtk ? 'B' : 'A',
      defSide: bAtk ? 'A' : 'B',
      atkUnit: bAtk ? uB : uA,
      defUnit: bAtk ? uA : uB,
      atkOpts: bAtk ? bO : aO,
      defOpts: bAtk ? aO : bO,
    };
  }

  function matchupDataVersions() {
    return {
      rules: root.SCTMG_RULES?.RULES_VERSION ?? null,
      units: root.SCTMG_UNITS?.UNITS_VERSION ?? null,
      cards: root.SCTMG_CARDS?.CARDS_VERSION ?? null,
    };
  }

  function matchupVersionNotice() {
    if (invalidMatchupLink) return 'This matchup link could not be loaded. Check that you copied the full link and that both units are available.';
    if (!sharedMatchup) return '';
    const versions = matchupDataVersions();
    if (sharedMatchup.sim !== SHARE.SIMULATOR_VERSION
        || Object.keys(versions).some((kind) => sharedMatchup.versions?.[kind] !== versions[kind])) {
      return 'This matchup was shared with a different simulator or rules data version. The saved inputs and seed are loaded, but the results may differ.';
    }
    return '';
  }

  function beginNewRoll() {
    appState.rollSeed = SHARE?.newSeed() ?? 0;
    sharedMatchup = null;
    invalidMatchupLink = false;
    recomputeAndRender(true);
  }

  function syncAttackerRoleUi() {
    if (typeof document === 'undefined') return;
    const bAtk = appState.firstStrike === 'B';
    const revBtn = document.getElementById('btnReverseFirst');
    if (revBtn) {
      revBtn.textContent = `${bAtk ? 'B' : 'A'} attacks first`;
      revBtn.setAttribute('aria-label', `Unit ${bAtk ? 'B' : 'A'} attacks first. Switch opening attacker.`);
    }
    const headA = document.getElementById('unitACardHead');
    const headB = document.getElementById('unitBCardHead');
    if (headA) {
      const h2 = headA.querySelector('.card-title');
      if (h2) h2.innerHTML = `<span class="sigil-a">◆</span> Unit A · <span class="tag-pill ${!bAtk ? 'tag-attacker' : ''}">${!bAtk ? '⚔️ ATTACKER' : '🛡️ DEFENDER'}</span>`;
      const bA = document.getElementById('btnMakeUnitAAtk');
      if (bA) bA.style.display = bAtk ? '' : 'none';
    }
    if (headB) {
      const h2 = headB.querySelector('.card-title');
      if (h2) h2.innerHTML = `<span class="sigil-b">◆</span> Unit B · <span class="tag-pill ${bAtk ? 'tag-attacker' : ''}">${bAtk ? '⚔️ ATTACKER' : '🛡️ DEFENDER'}</span>`;
      const bB = document.getElementById('btnMakeUnitBAtk');
      if (bB) bB.style.display = bAtk ? 'none' : '';
    }
  }

  function syncArenaControls() {
    const slider = document.getElementById('rngCombatDist');
    slider.step = Math.round(appState.distance * 10) / 10 === appState.distance ? '0.1' : 'any';
    slider.value = String(appState.distance);
    document.getElementById('lblCombatDist').textContent = `${appState.distance}"`;
    document.querySelectorAll('#arenaPhaseSwitcher .phase-btn[data-mode]').forEach((btn) => {
      const active = btn.dataset.mode === appState.combatMode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    });
  }

  function renderOpeningAttack(attacker, defender, attackerOpts, defenderOpts) {
    const host = document.getElementById('arenaAttackSetup');
    const input = {
      attacker, defender, attackerOpts, defenderOpts,
      mode: appState.combatMode, distance: appState.distance, templateHits: appState.templateHits, overrides: appState.overrides,
    };
    const { attacks, message, action } = ATTACK_WORKFLOW.inspectOpening(input);
    if (!attacks.length) {
      host.innerHTML = `<div><strong>Opening weapon unavailable</strong><p>${esc(message)}</p></div>
        ${action ? `<button type="button" class="btn btn-sm" id="btnFixOpeningAttack">${esc(action.label)}</button>` : ''}`;
      host.querySelector('#btnFixOpeningAttack')?.addEventListener('click', () => {
        if (action.distance != null) appState.distance = action.distance;
        if (action.mode) appState.combatMode = action.mode;
        recomputeAndRender(false);
        (host.querySelector('#btnRollOpeningAtTable') || document.getElementById('rngCombatDist')).focus({ preventScroll: true });
      });
      return;
    }
    const chosen = attacks.find((attack) => attack.ctx.weapon.name === openingWeapon) || attacks[0];
    host.innerHTML = `
      <div>
        <label for="arenaOpeningWeapon">Opening weapon</label>
        <select class="input-sm" id="arenaOpeningWeapon" ${attacks.length === 1 ? 'disabled' : ''}>
          ${attacks.map((attack, index) => `<option value="${index}" ${attack === chosen ? 'selected' : ''}>${esc(attack.ctx.weapon.name)}</option>`).join('')}
        </select>
        <p id="arenaOpeningPool"></p>
      </div>
      <div class="inline-controls opening-attack-actions">
        <button type="button" class="btn btn-sm" id="btnRollOpeningAtTable">Roll at the table</button>
        <button type="button" class="btn btn-sm" id="btnCompareOpeningOdds">Compare odds</button>
      </div>`;
    const select = host.querySelector('#arenaOpeningWeapon');
    const summary = host.querySelector('#arenaOpeningPool');
    const update = () => {
      const attack = attacks[Number(select.value)];
      openingWeapon = attack.ctx.weapon.name;
      summary.textContent = `${attacker.name} → ${defender.name} · ${ATTACK_WORKFLOW.describePool(attack.ctx).slice(0, 2).join(' · ')}`;
    };
    select.addEventListener('change', update);
    update();
    const button = host.querySelector('#btnRollOpeningAtTable');
    button.addEventListener('click', () => startGuidedAttack(attacks[Number(select.value)], button));
    host.querySelector('#btnCompareOpeningOdds').addEventListener('click', (event) => {
      openOpeningComparison(input, attacks[Number(select.value)].ctx, event.currentTarget);
    });
  }

  function openOpeningComparison(input, weaponContext, trigger) {
    const body = document.getElementById('openingComparisonBody');
    const canSiege = weaponContext.phase === 'assault' && ['siege_tank', 'infested_siege_tank'].includes(input.attacker.id);
    const seed = appState.rollSeed;
    body.innerHTML = `
      <p class="muted">${esc(input.attacker.name)} → ${esc(input.defender.name)} at ${esc(input.distance)}″. Compare one weapon batch at a time.</p>
      <form class="inline-controls">
        <label>Change <select class="input-sm" id="compareOpeningChange">
          <option value="cover">${input.defenderOpts.evadeGranted ? 'Remove cover' : 'Give defender cover'}</option>
          ${input.mode !== 'fighting' ? '<option value="distance">Starting distance</option>' : ''}
          ${canSiege ? `<option value="siege">${input.attackerOpts.siegeMode ? 'Return to Tank Mode' : 'Deploy Siege Mode'}</option>` : ''}
        </select></label>
        <label id="compareOpeningDistanceRow" hidden>Distance (in.) <input class="input-xs" id="compareOpeningDistance" type="number" inputmode="decimal" min="1" max="24" step="any" value="${input.distance}" required disabled></label>
        <button type="submit" class="btn btn-sm btn-primary">Compare</button>
      </form>
      <div id="openingComparisonResult" aria-live="polite"></div>`;
    const type = body.querySelector('#compareOpeningChange');
    const distance = body.querySelector('#compareOpeningDistance');
    const output = body.querySelector('#openingComparisonResult');
    const showResult = () => {
      const result = ATTACK_WORKFLOW.compareOpening(input, weaponContext.weapon.name, { kind: type.value, distance: distance.valueAsNumber }, seed);
      if (!result) return;
      const format = (n) => n.toFixed(2);
      const pct = (n) => `${(100 * n).toFixed(1)}%`;
      const delta = (n, digits, units = '') => `${n.toFixed(digits) > 0 ? '+' : ''}${n.toFixed(digits)}${units}`;
      const { baseline, alternative, changeLabel, trials } = result;
      output.innerHTML = `<div class="table-scroll" tabindex="0" role="region" aria-label="Opening attack odds"><table class="audit-table">
        <thead><tr><th>Outcome</th><th>Current · ${esc(baseline.weapon)}</th><th>${esc(changeLabel)} · ${esc(alternative.weapon)}</th><th>Change</th></tr></thead>
        <tbody><tr><th scope="row">Average damage</th><td>${format(baseline.damage)}</td><td>${format(alternative.damage)}</td><td>${delta(alternative.damage - baseline.damage, 2)}</td></tr>
        <tr><th scope="row">Squad wipe</th><td>${pct(baseline.wipe)}</td><td>${pct(alternative.wipe)}</td><td>${delta(100 * (alternative.wipe - baseline.wipe), 1, ' pp')}</td></tr></tbody>
        </table></div>
        ${alternative.note ? `<p>${esc(alternative.note)}</p>` : ''}
        <p class="muted">${trials.toLocaleString()} seeded rolls per setup. Estimates use the current unit sizes and rule settings. pp means percentage points.</p>`;
    };
    type.addEventListener('change', () => {
      distance.disabled = type.value !== 'distance';
      distance.closest('label').hidden = distance.disabled;
      output.replaceChildren();
    });
    body.querySelector('form').addEventListener('submit', (event) => { event.preventDefault(); showResult(); });
    openModal('openingComparisonModal', null, trigger);
    showResult();
  }

  function renderTableRollJournal() {
    const log = root.SCTMG_TABLE_ROLL_LOG;
    log.render(document.getElementById('tableRollJournal'), {
      activeGuided: () => Boolean(guidedTableRoll),
      resume: (draft, trigger) => startGuidedAttack(draft.attack, trigger, draft),
      undo: (entry) => undoTabletopRoll(entry.id, { fromHistory: true }),
    });
  }

  function usesDesktopRollControls() {
    return window.matchMedia('(pointer: fine) and (not (any-pointer: coarse))').matches;
  }

  function focusPhysicalRollEntry() {
    const hits = document.getElementById('rrHits');
    if (hits && usesDesktopRollControls()) {
      hits.focus({ preventScroll: true });
      hits.closest('.physical-roll-card')?.scrollIntoView({ block: 'center' });
      return;
    }
    document.getElementById('physicalRollHelperHeading')?.focus();
  }

  function undoTabletopRoll(id, { fromHistory = false } = {}) {
    const log = root.SCTMG_TABLE_ROLL_LOG;
    const { entries, draft } = log.read();
    const entry = entries.find((row) => !row.undone);
    if (entry?.id !== id) {
      renderTableRollJournal();
      return 'Roll history changed. Review the latest roll before undoing.';
    }
    if (entry.live) {
      const result = root.SCTMG_SCOREBOARD.undoTableRoll(entry);
      if (result.error) return result.error;
    }
    log.markUndone(id);
    const restored = root.SCTMG_FAST_ROLLER.restoreUndo(entry);
    const returnToGuide = entry.guided && (!draft || draft.appliedId === id);
    if (returnToGuide) {
      startGuidedAttack(entry.guided.attack, null, { ...entry.guided, rollId: log.newId() });
    } else if (!guidedTableRoll && restored && !fromHistory) {
      focusPhysicalRollEntry();
    }
    renderTableRollJournal();
    if (!returnToGuide && (fromHistory || !restored)) {
      document.querySelector('.table-roll-journal summary')?.focus({ preventScroll: true });
    }
    if (!fromHistory || returnToGuide) {
      toast(restored || entry.guided ? 'Tabletop roll undone.' : 'Roll undone. Your current dice are still entered.');
    }
    return '';
  }

  function endGuidedAttack() {
    guidedTableRoll = null;
    document.getElementById('tableGuidedAttack').hidden = true;
    document.getElementById('tableMatchup').hidden = false;
    document.getElementById('tableRollHost').hidden = false;
  }

  function startGuidedAttack(attack, trigger, restored) {
    const arena = root.SCTMG_ARENA;
    if (arena.getPlaybackState().playing) arena.togglePlay();
    const host = document.getElementById('tableGuidedAttack');
    const matchup = document.getElementById('tableMatchup');
    const tray = document.getElementById('tableRollHost');
    const key = JSON.stringify([attack.attacker.id, attack.defender.id, attack.ctx, attack.defenderBefore, attack.distance, attack.assumesEngagement]);
    if (!restored && guidedTableRoll?.key === key) {
      guidedTableRoll.trigger = trigger;
      switchView('table');
      guidedTableRoll.focusStage();
      return;
    }
    const guided = { key, trigger };
    guidedTableRoll = guided;
    const log = root.SCTMG_TABLE_ROLL_LOG;
    const saved = restored || log.read().draft;
    const matchingDraft = saved?.key === key ? saved : null;
    let rollId = matchingDraft?.rollId || log.newId();
    const backToArena = () => {
      switchView('arena');
      const target = guided.trigger?.isConnected && guided.trigger.closest('#arenaWorkspace') ? guided.trigger : document.getElementById('btnRollOpeningAtTable');
      (target || document.getElementById('btnArenaStep')).focus();
    };
    host.hidden = false;
    matchup.hidden = true;
    tray.hidden = true;
    guided.focusStage = ATTACK_WORKFLOW.renderPhysicalAttack(host, attack, {
      onExit: (applied) => {
        endGuidedAttack();
        if (applied) {
          log.save({ draft: null });
          root.SCTMG_FAST_ROLLER.loadPhysicalDefender(applied.defender, applied.outcome.modelsAlive, {
            ...applied.outcome, hpPerModel: applied.defenderBefore.hpPerModel, weapon: applied.weapon, rollId: applied.rollId,
          });
          document.getElementById('physicalRollHelperHeading')?.focus();
        } else {
          document.getElementById('btnTableUseDefender').focus();
        }
        renderTableRollJournal();
      },
      onArena: backToArena,
      onDraft: (draft) => {
        if (!draft.appliedId && log.read().entries.some((entry) => entry.id === rollId)) return;
        log.save({ draft: { ...draft, attack, key, rollId } });
      },
      onApply: (roll, draft) => {
        const prior = log.read().entries.find((entry) => entry.id === rollId);
        if (prior) {
          if (prior.undone) {
            rollId = log.newId();
            log.save({ draft: { ...draft, attack, key, rollId } });
            toast('This roll was already undone. Review the dice before applying again.');
          } else if (log.read().draft?.rollId === rollId) {
            startGuidedAttack(prior.guided.attack, trigger, { ...prior.guided, appliedId: prior.id });
            toast('This roll is already saved.');
          } else {
            toast('This roll is already saved in tabletop history.');
          }
          return null;
        }
        const { defender, defenderBefore, attacker, ctx } = attack;
        const { outcome, armorSaved, evadeSaved } = roll.result;
        const guidedSnapshot = { ...draft, attack, key, rollId };
        const entry = log.newEntry({
          weapon: ctx.weapon.name, attacker: attacker.name, defender: defender.name,
          counts: `${roll.hitsValue} natural hits${roll.surgeValue == null ? '' : ` · Surge die ${roll.surgeValue}`} · ${armorSaved} Armour · ${evadeSaved} Evade`,
          before: log.squadCondition(defenderBefore), after: log.squadCondition(outcome, defenderBefore.shieldMax),
          damage: outcome.damageDealt, kills: outcome.kills, supplyBefore: outcome.supplyBefore, supplyAfter: outcome.supplyAfter,
          guided: guidedSnapshot, manualBefore: root.SCTMG_FAST_ROLLER.getManualSnapshot(),
        }, rollId);
        log.record(entry, { draft: { ...guidedSnapshot, appliedId: entry.id } });
        renderTableRollJournal();
        return entry.id;
      },
      onRetract: (id) => {
        log.markUndone(id);
        rollId = log.newId();
        renderTableRollJournal();
      },
    }, matchingDraft);
    switchView('table');
    if (matchingDraft) guided.focusStage();
    else document.getElementById('guidedAttackHeading').focus();
  }

  function inspectArenaUnit(side) {
    const E = root.SCTMG_ENGINE;
    const models = root.SCTMG_MODELS;
    const arena = root.SCTMG_ARENA;
    if (arena.getPlaybackState().playing) arena.togglePlay();
    const unit = findUnit(side === 'A' ? appState.unitAId : appState.unitBId);
    const opts = side === 'A' ? appState.aOpts : appState.bOpts;
    const playback = arena.getPlaybackState();
    const state = side === 'A' ? playback.stateA : playback.stateB;
    const step = playback.activeStep;
    const meta = models.getModelMeta(unit, opts);
    const tank = unit.id === 'siege_tank' || unit.id === 'infested_siege_tank';
    const status = [
      meta.variantLabel || (tank ? 'Tank Mode' : ''),
      E.isFlyingUnit(unit) ? 'Flying' : '',
      opts.highGround ? 'High ground' : '',
      opts.evadeGranted ? 'Cover / Evade granted' : '',
      opts.hidden ? 'Hidden' : '',
      opts.burrowed ? 'Burrowed' : '',
      opts.stationary ? 'Stationary' : '',
      opts.engaged || step?.engaged ? 'Engaged' : '',
      opts.stimpack ? 'Stimpack' : '',
      state?.shieldMax ? (state.shielded ? 'Shielded' : 'Shields broken') : '',
      state?.modelsAlive === 0 ? 'Eliminated' : '',
    ].filter(Boolean);
    const weapons = ['assault', 'combat'].flatMap((phase) => E.getEffectiveWeapons(unit, opts.upgrades, phase, opts));
    const portrait = (path, alt) => path ? `<img src="${esc(path)}" alt="${esc(alt)}" />` : '<p>Artwork unavailable</p>';
    const currentArt = models.getSpritePath(unit, opts);
    const modes = tank ? [false, true].map((siegeMode) => {
      const modeOpts = { ...opts, siegeMode };
      const label = siegeMode ? 'Siege Mode' : 'Tank Mode';
      const art = models.getBundledSpritePath(unit, modeOpts);
      const names = E.getEffectiveWeapons(unit, opts.upgrades, 'assault', modeOpts).map((weapon) => weapon.name);
      return `<figure ${siegeMode === Boolean(opts.siegeMode) ? 'class="inspect-current-mode"' : ''}>
        ${portrait(art, `${unit.name} in ${label}`)}
        <figcaption><strong>${label}</strong>${siegeMode === Boolean(opts.siegeMode) ? ' · Active' : ''}<small>${esc(names.join(', '))}</small></figcaption>
      </figure>`;
    }).join('') : '';
    const activePath = models.getBundledSpritePath(unit, opts);
    document.getElementById('unitInspectHeading').textContent = unit.name;
    document.getElementById('unitInspectBody').innerHTML = `
      ${tank ? `<div class="inspect-modes">${modes}</div>` : ''}
      ${!tank || currentArt !== activePath ? `<div class="inspect-portrait">${portrait(currentArt, unit.name)}</div>` : ''}
      <p>${esc(unit.faction)} · ${esc(meta.baseMm)} base${state ? ` · ${state.modelsAlive}/${state.modelsMax} models` : ''}</p>
      ${status.length ? `<ul class="attack-chips" aria-label="Active statuses">${status.map((value) => `<li>${esc(value)}</li>`).join('')}</ul>` : ''}
      ${step?.attackerSide === side && step.phase !== 'charge' ? `<p><strong>Current volley</strong> ${esc(step.weaponName)}</p>` : ''}
      <h3>Equipped weapons</h3>
      ${weapons.length ? `<ul class="inspect-weapons">${weapons.map((weapon) => `<li>
        <strong>${esc(weapon.name)}</strong><span>${weapon.phase === 'combat' ? 'Close combat' : `Range ${esc(weapon.range)}`} · ${esc(weapon.roa)} attack dice per firing model · ${esc(weapon.dmg)} damage</span>
      </li>`).join('')}</ul>` : '<p>No weapons equipped.</p>'}
      ${renderUnitReferences(unit)}`;
    const dialog = document.getElementById('unitInspectDialog');
    dialog.showModal();
    dialog.addEventListener('close', () => {
      document.querySelector(`[data-hud-inspect="${side}"]`)?.focus({ preventScroll: true });
    }, { once: true });
  }

  function restoreRecentBattle(record) {
    appState.unitAId = record.unitA.id;
    appState.unitBId = record.unitB.id;
    appState.aOpts = makeCleanUnitOpts(structuredClone(record.aOpts));
    appState.bOpts = makeCleanUnitOpts(structuredClone(record.bOpts));
    appState.combatMode = record.duel.mode;
    appState.firstStrike = record.duel.firstStrike;
    appState.distance = record.distance;
    if (record.context) {
      appState.rollSeed = record.context.seed;
      appState.templateHits = record.context.templateHits;
      appState.overrides = { ...record.context.overrides };
      sharedMatchup = { sim: SHARE.SIMULATOR_VERSION, versions: record.context.versions };
    }
    invalidMatchupLink = false;
    if (!BEGINNER_COMBAT_MODES.includes(appState.combatMode) && appState.uiMode === 'beginner') {
      setUiMode('full', true);
    }
    recomputeAndRender(false, { recordedBattle: record });
  }

  function recomputeAndRender(autoPlayDuel, { preserveTableInputs = false, recordedBattle } = {}) {
    const E = root.SCTMG_ENGINE;
    if (!E) return;
    const uA = findUnit(appState.unitAId);
    const uB = findUnit(appState.unitBId);
    if (!uA || !uB) return;

    const aModels = getUnitModelsForOpts(uA, appState.aOpts);
    const bModels = getUnitModelsForOpts(uB, appState.bOpts);
    const aO = { ...appState.aOpts, modelsAlive: aModels };
    const bO = { ...appState.bOpts, modelsAlive: bModels };
    const { atkUnit, defUnit, atkOpts, defOpts } = getActiveCombatants(uA, uB, aO, bO);
    syncArenaControls();
    syncAttackerRoleUi();
    renderOpeningAttack(atkUnit, defUnit, atkOpts, defOpts);

    const simMode = effectiveSimMode();
    const rollSeed = appState.rollSeed;
    lastSim = E.runMonteCarlo(atkUnit, defUnit, simMode, {
      attackerOpts: atkOpts,
      defenderOpts: defOpts,
      distance: appState.distance,
      templateHits: appState.templateHits,
      overrides: appState.overrides,
      random: SHARE?.createRandom(rollSeed ^ 0x51c08a43),
    }, 8000);

    lastDuel = recordedBattle?.duel ?? E.runFullDuel(uA, uB, appState.combatMode, {
      aOpts: aO,
      bOpts: bO,
      firstStrike: appState.firstStrike,
      distance: appState.distance,
      templateHits: appState.templateHits,
      overrides: appState.overrides,
      random: SHARE?.createRandom(rollSeed),
    });

    const isSymmetricDuel = ['duel', 'shoot-duel', 'melee-duel'].includes(appState.combatMode);
    lastWinRate = isSymmetricDuel
      ? E.runDuelWinRate(uA, uB, appState.combatMode, {
          aOpts: aO,
          bOpts: bO,
          firstStrike: appState.firstStrike,
          distance: appState.distance,
          templateHits: appState.templateHits,
          overrides: appState.overrides,
          random: SHARE?.createRandom(rollSeed ^ 0xf343027b),
        }, 600)
      : null;

    lastBattleVersions = recordedBattle?.context?.versions ?? matchupDataVersions();
    if (root.SCTMG_ARENA) {
      root.SCTMG_ARENA.setDistance(appState.distance);
      root.SCTMG_ARENA.loadDuel(uA, uB, lastDuel, aO, bO, autoPlayDuel, {
        seed: rollSeed,
        templateHits: appState.templateHits,
        overrides: appState.overrides,
        versions: lastBattleVersions,
      });
    }
    const hasSteps = Boolean(lastDuel && Array.isArray(lastDuel.steps) && lastDuel.steps.length > 0);
    ['btnArenaPlay', 'btnArenaStep', 'btnArenaReplay', 'btnArenaSkip', 'btnExportArenaVideo'].forEach((id) => {
      const btn = document.getElementById(id);
      if (btn) btn.disabled = !hasSteps;
    });

    renderWelcomeStrip();
    renderBeginnerBanner(atkUnit, defUnit, atkOpts, defOpts, uA, uB);
    renderKpiStrip(atkUnit, defUnit, atkOpts, defOpts, uA, uB);
    renderUnitCard('A', uA, aO, document.getElementById('attackerPanel'));
    renderUnitCard('B', uB, bO, document.getElementById('defenderPanel'));
    renderActiveDeck(atkUnit, defUnit, atkOpts, defOpts);
    updateCatalogHeader();
    const notice = document.getElementById('matchupVersionNotice');
    if (notice) {
      notice.textContent = matchupVersionNotice();
      notice.hidden = !notice.textContent;
    }
    if (appState.view === 'table' && !preserveTableInputs) renderTableMatchup();
  }

  function setUiMode(mode, silent) {
    appState.uiMode = mode === 'full' ? 'full' : 'beginner';
    document.documentElement.setAttribute('data-ui-mode', appState.uiMode);
    document.querySelectorAll('.vm-btn').forEach((x) => x.classList.toggle('active', x.dataset.uiMode === appState.uiMode));
    try { localStorage.setItem(UI_MODE_KEY, appState.uiMode); } catch { /* ignore */ }
    if (appState.uiMode === 'beginner') {
      if (!BEGINNER_COMBAT_MODES.includes(appState.combatMode)) {
        appState.combatMode = 'duel';
      }
      if (!['d6', 'chart', 'focusfire', 'charge'].includes(appState.deckTab)) {
        appState.deckTab = 'd6';
      }
    }
    if (!silent) {
      recomputeAndRender(false);
      toast(appState.uiMode === 'beginner' ? '🌱 Beginner Mode ON — simplified layout & plain-English tips!' : '⚙️ Pro / Full Mode ON — all 7 duel modes, modifiers & 9 math tabs unlocked!');
    }
  }

  function renderWelcomeStrip() {
    const el = document.getElementById('welcomeQuickStart');
    if (!el) return;
    if (appState.uiMode !== 'beginner' || appState.welcomeDismissed) {
      el.hidden = true;
      el.innerHTML = '';
      return;
    }
    el.hidden = false;
    el.innerHTML = `
      <div class="welcome-strip-inner">
        <div class="welcome-copy">
          <div class="welcome-title"><strong>New to StarCraft TMG?</strong></div>
          <p class="welcome-intro">Practice the four phases of a tabletop round, or watch one attack to learn what the dice mean.</p>
        </div>
        <div class="welcome-actions">
          <button type="button" class="btn btn-sm btn-primary" id="btnWelcomePractice">Practice a round</button>
          <button type="button" class="btn btn-sm" id="btnWelcomePlayDemo">Watch one attack</button>
          <button type="button" class="btn btn-sm" id="btnWelcomeHowTo">How to play</button>
          <button type="button" class="btn btn-xs" id="btnWelcomeDismiss">Hide</button>
        </div>
      </div>
    `;
    el.querySelector('#btnWelcomePlayDemo').addEventListener('click', () => {
      appState.unitAId = 'marine';
      appState.unitBId = 'zergling';
      appState.combatMode = 'shooting';
      appState.firstStrike = 'A';
      appState.distance = 10;
      appState.aOpts = makeCleanUnitOpts();
      appState.bOpts = makeCleanUnitOpts();
      beginNewRoll();
      toast('Watch the Marine rifle attack and follow the dice below the arena.');
    });
    el.querySelector('#btnWelcomePractice').addEventListener('click', () => openNewcomerModal('practice'));
    el.querySelector('#btnWelcomeHowTo').addEventListener('click', () => openNewcomerModal('overview'));
    el.querySelector('#btnWelcomeDismiss').addEventListener('click', () => {
      appState.welcomeDismissed = true;
      try { localStorage.setItem(WELCOME_KEY, '1'); } catch { /* ignore */ }
      renderWelcomeStrip();
    });
  }

  function buildUnitQuickRead(unit, opts) {
    const bits = [];
    const baseStr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getBaseSize(unit, opts) : '32mm';
    const isFly = root.SCTMG_ENGINE && root.SCTMG_ENGINE.isFlyingUnit(unit);
    if (isFly) bits.push('✈️ Flying (immune to Charge & Melee)');
    if (unit.stats && unit.stats.shield > 0) bits.push(`💠 Plasma Shield (${unit.stats.shield} extra HP on 1st model)`);
    const ranged = (unit.weapons || []).filter((w) => w.phase === 'assault');
    const melee = (unit.weapons || []).filter((w) => w.phase === 'combat');
    const maxRng = ranged.reduce((m, w) => Math.max(m, Number(w.rangeInches) || 0), 0);
    if (ranged.length && melee.length) bits.push(`🎯 Ranged (${maxRng}") + 🗡️ Melee`);
    else if (ranged.length) bits.push(`🎯 Ranged shooter (${maxRng}" range)`);
    else if (melee.length) bits.push('🗡️ Close-combat specialist');
    const surgeTags = [...new Set((unit.weapons || []).flatMap((w) => w.surge || []).filter(Boolean))];
    if (surgeTags.length) bits.push(`⚡ Surge skips Armour vs ${surgeTags.join('/')}`);
    const traits = root.SCTMG_ENGINE ? root.SCTMG_ENGINE.extractUnitPassiveTraits(unit, opts.upgrades) : null;
    if (traits && traits.impact) bits.push(`💥 Charge IMPACT (${traits.impact.dicePerModel + (traits.impactExtraDice || 0)} dice/model)`);
    return `💡 <strong>Quick Read:</strong> ${esc(unit.faction)} ${esc(unit.unitType)} (${esc(baseStr)} base) · ${bits.slice(0, 3).join(' · ') || 'Support & tactical utility unit'}`;
  }

  function updateCatalogHeader() {
    const pill = document.getElementById('catalogCountPill');
    if (pill) {
      const uCnt = getUnits().length;
      const pCnt = root.SCTMG_PRICES ? root.SCTMG_PRICES.TOTAL_KITS_SCANNED : 25;
      const ver = (root.SCTMG_UNITS && root.SCTMG_UNITS.UNITS_VERSION) || 100;
      pill.textContent = `${uCnt} units · data v${ver} · ${pCnt} price listings`;
    }
    const rulesBtn = document.getElementById('btnRulesGlossary');
    if (rulesBtn && root.SCTMG_ENGINE) {
      const diffs = Object.keys(root.SCTMG_ENGINE.DEFAULT_OVERRIDES).filter((k) => appState.overrides[k] !== root.SCTMG_ENGINE.DEFAULT_OVERRIDES[k]).length;
      rulesBtn.textContent = diffs > 0 ? `Rules · ${diffs} overrides` : 'Rules';
    }
  }

  function renderBeginnerBanner(uA, uB, aO, bO, origA, origB) {
    const el = document.getElementById('beginnerMatchupBanner');
    if (!el || !lastSim) return;
    const E = root.SCTMG_ENGINE;
    const wp = Math.round(lastSim.wipeProb * 100);
    const hasAnyWeps = (uA.weapons && uA.weapons.length > 0) || (uA.weaponUpgrades && uA.weaponUpgrades.length > 0);
    const simMode = effectiveSimMode();
    const anyFlying = Boolean(E && E.isFlyingUnit && (E.isFlyingUnit(uA) || E.isFlyingUnit(uB)));
    const ctxs = Array.isArray(lastSim.contexts) ? lastSim.contexts : [];
    const noEligible = hasAnyWeps && lastSim.avgDamage <= 0 && (ctxs.length === 0 || ctxs.every((c) => !c.eligible));
    const firstReason = (ctxs.find((c) => c.reasons && c.reasons.length) || {}).reasons?.[0] || '';
    const safeA = esc(uA.name);
    const safeB = esc(uB.name);
    const nameDuelA = esc((origA || uA).name);
    const nameDuelB = esc((origB || uB).name);

    let verdict;
    if (!hasAnyWeps) {
      verdict = `🏗️ Support / Structure Unit — ${safeA} has no weapons (provides warp-in, aura, or tactical utility).`;
    } else if (simMode === 'fighting' && anyFlying) {
      verdict = `✈️ Flying Restriction (Part 11) — Flying units cannot Charge or engage in Close Combat; switch to Shoot Only or Full Duel.`;
    } else if (noEligible) {
      verdict = `⛔ No Eligible Attacks — ${safeA} cannot attack ${safeB} in this mode/range${firstReason ? ` (${esc(firstReason)})` : ''}.`;
    } else if (wp >= 75) {
      verdict = `🔥 Overwhelming Advantage — ${safeA} wipes ${safeB} ${wp}% of the time in 1 activation!`;
    } else if (wp >= 35) {
      verdict = `⚔️ Deadly Trade — ${safeA} averages ${lastSim.avgKills} kills (${lastSim.avgDamage} dmg) and wipes ${wp}% of the time.`;
    } else {
      verdict = `🛡️ Tough Target — ${safeB} absorbs the volley; ${safeA} averages ${lastSim.avgDamage} dmg (${lastSim.avgKills} slain).`;
    }
    const surgeHint = lastSim.funnel.avgSurgeBypass > 0
      ? `⚡ Surge/Crit bypasses <strong>${lastSim.funnel.avgSurgeBypass}</strong> Armour saves on average.`
      : `ℹ️ No Surge Tag trigger against ${safeB} (${esc((uB.tags || []).join(', '))}).`;

    const adv = (E && E.computeBestPlayAdvisor)
      ? E.computeBestPlayAdvisor(uA, uB, {
          attackerOpts: aO,
          defenderOpts: bO,
          distance: appState.distance,
          templateHits: appState.templateHits,
          overrides: appState.overrides,
        }, 320)
      : null;

    el.innerHTML = `
      <div class="insight-row-flex">
        <div>
          <div class="insight-main"><strong>${verdict}</strong></div>
          <div class="insight-sub">${surgeHint} ${lastWinRate ? ` · Full Duel Win Rate: <strong>${nameDuelA} ${Math.round(lastWinRate.winRateA * 100)}%</strong> vs <strong>${nameDuelB} ${Math.round(lastWinRate.winRateB * 100)}%</strong>` : ''}</div>
        </div>
        <button type="button" class="btn btn-sm" id="btnInsightFindCounters" title="Find the best Terran, Zerg &amp; Protoss counters against ${safeB}!">🎯 Best Counters vs ${safeB}</button>
      </div>
      ${adv ? `
        <div class="advisor-strip" id="liveCombatAdvisor">
          <div class="advisor-left">
            <span class="adjutant-tag">🧠 BEST PLAY RIGHT NOW</span>
            <strong>${esc(adv.topAction.label)}</strong>
            <span class="muted">(${esc(adv.topAction.note)})</span>
            ${adv.bestSpend ? `<span class="advisor-spend-pill">⚡ Top Spend: <b>${esc(adv.bestSpend.label)}</b> <em>+${adv.bestSpend.deltaDmg} DMG${adv.bestSpend.deltaWipe > 0 ? ` / +${adv.bestSpend.deltaWipe}% wipe` : ''}</em></span>` : ''}
          </div>
          <div class="inline-controls">
            ${adv.topAction.applySiege ? `<button type="button" class="btn btn-xs btn-primary" id="btnAdvisorApplyPlay" data-adv-dist="${adv.topAction.applyDist}" data-adv-mode="shooting" data-adv-siege="1">💣 Deploy Siege</button>` : (adv.topAction.applyDist && adv.topAction.applyDist !== appState.distance ? `<button type="button" class="btn btn-xs btn-primary" id="btnAdvisorApplyPlay" data-adv-dist="${adv.topAction.applyDist}" data-adv-mode="${esc(adv.topAction.applyMode)}">⚡ Apply (${adv.topAction.applyDist}")</button>` : '')}
            ${adv.bestSpend ? `<button type="button" class="btn btn-xs" id="btnAdvisorEquipSpend" data-spend-kind="${esc(adv.bestSpend.kind)}" data-spend-key="${esc(adv.bestSpend.key)}">+ Activate Buff</button>` : ''}
          </div>
        </div>` : ''}
    `;
    const cBtn = el.querySelector('#btnInsightFindCounters');
    if (cBtn) cBtn.addEventListener('click', () => openCounterFinderModal());
    const apBtn = el.querySelector('#btnAdvisorApplyPlay');
    if (apBtn) apBtn.addEventListener('click', () => {
      const nextDist = Number(apBtn.dataset.advDist) || appState.distance;
      const nextMode = apBtn.dataset.advMode || appState.combatMode;
      const deploySiege = apBtn.dataset.advSiege === '1';
      appState.distance = Math.max(1, Math.min(24, nextDist));
      const activeAtkOpts = appState.firstStrike === 'B' ? appState.bOpts : appState.aOpts;
      if (deploySiege) activeAtkOpts.siegeMode = true;
      if (['shooting', 'fighting', 'both'].includes(nextMode)) {
        if (nextMode === 'both' && appState.uiMode === 'beginner') setUiMode('full', true);
        appState.combatMode = nextMode;
      }
      recomputeAndRender(true);
      toast(deploySiege ? `💣 Deployed Siege Mode at ${appState.distance}"!` : `🧠 Applied recommended play (${appState.distance}" · ${appState.combatMode})!`);
    });
    const spBtn = el.querySelector('#btnAdvisorEquipSpend');
    if (spBtn) spBtn.addEventListener('click', () => {
      const kind = spBtn.dataset.spendKind;
      const key = spBtn.dataset.spendKey;
      const activeAtkOpts = appState.firstStrike === 'B' ? appState.bOpts : appState.aOpts;
      if (kind === 'ability') {
        activeAtkOpts.activeAbilities = [...new Set([...(activeAtkOpts.activeAbilities || []), key])];
      } else if (kind === 'card') {
        activeAtkOpts.cardBoosts = [...new Set([...(activeAtkOpts.cardBoosts || []), key])];
      }
      recomputeAndRender(true);
      toast(`⚡ Activated recommended combat buff!`);
    });
  }

  function renderKpiStrip(uA, uB, aO, bO, origA, origB) {
    const el = document.getElementById('kpiStrip');
    if (!el || !lastSim) return;
    const isBeg = appState.uiMode === 'beginner';
    const prA = root.SCTMG_PRICES ? root.SCTMG_PRICES.getUnitPrice(uA.id, aO.modelsAlive) : null;
    const prB = root.SCTMG_PRICES ? root.SCTMG_PRICES.getUnitPrice(uB.id, bO.modelsAlive) : null;
    const costA = getUnitMineralsForOpts(uA, aO);
    const costB = getUnitMineralsForOpts(uB, bO);
    const bAtk = appState.firstStrike === 'B';
    const atkWinPct = lastWinRate ? Math.round((bAtk ? lastWinRate.winRateB : lastWinRate.winRateA) * 100) : 0;
    const defWinPct = lastWinRate ? Math.round((bAtk ? lastWinRate.winRateA : lastWinRate.winRateB) * 100) : 0;
    el.innerHTML = `
      <div class="kpi-tile" title="Average total HP + Shield damage dealt across 8,000 simulated rolls">
        <span>${isBeg ? `Average Damage (${esc(uA.name)})` : `Expected Damage (${bAtk ? 'Unit B→A' : 'Unit A→B'})`}</span>
        <strong>${lastSim.avgDamage}</strong>
        <small>${isBeg ? `Typical roll: ${lastSim.p10Damage}–${lastSim.p90Damage} dmg` : `Median ${lastSim.medianDamage} · P10–P90: ${lastSim.p10Damage}–${lastSim.p90Damage}`}</small>
      </div>
      <div class="kpi-tile" title="Average defender models removed from the board in 1 attack">
        <span>${isBeg ? 'Models Knocked Out' : 'Models Slain / Wipe %'}</span>
        <strong>${lastSim.avgKills} / ${bO.modelsAlive}</strong>
        <small>${Math.round(lastSim.wipeProb * 100)}% chance to wipe ${esc(uB.name)}${lastSim.shieldBreakProb > 0 ? ` · ${Math.round(lastSim.shieldBreakProb * 100)}% break Shields` : ''}</small>
      </div>
      <div class="kpi-tile" title="How much enemy Supply drops when models die, plus Surge/Crit dice that skip Armour">
        <span>${isBeg ? 'Enemy Supply Lost' : 'Supply Eroded'}</span>
        <strong>${lastSim.avgSupplyLost > 0 ? `-${lastSim.avgSupplyLost}` : '0'} Sup</strong>
        <small>${isBeg ? `${lastSim.funnel.avgSurgeBypass} hits skip Armour (Surge)` : `Surge/Crit Bypass: ${lastSim.funnel.avgSurgeBypass} dice`}</small>
      </div>
      <div class="kpi-tile" title="Full multi-round head-to-head battle winner over 600 simulated duels">
        <span>${lastWinRate ? (isBeg ? 'Who Wins Full Duel?' : 'Full Duel Win Rate') : 'Mineral Efficiency'}</span>
        <strong>${lastWinRate ? `${atkWinPct}%` : `${lastSim.mineralsEfficiency}×`}</strong>
        <small>${lastWinRate ? `${esc(uA.name)} vs ${defWinPct}% ${esc(uB.name)} (~${lastWinRate.avgRounds} rds)` : `Kills ~${lastSim.expectedMineralsKilled} of ${costB} Min (${costA} Min atk)`}</small>
      </div>
      <div class="kpi-tile kpi-price" title="Live lowest US retail box price from ThriftHammer.com">
        <span>💰 ${isBeg ? 'Real Box Cost (US)' : 'ThriftHammer Box Cost'}</span>
        <strong>${prA ? `$${prA.totalPrice.toFixed(2)}` : 'Wave 3/4'} vs ${prB ? `$${prB.totalPrice.toFixed(2)}` : 'Wave 3/4'}</strong>
        <small>${prA ? `${prA.pctOff}% off $${prA.totalMsrp.toFixed(0)}` : 'Upcoming'} · ${prB ? `${prB.pctOff}% off $${prB.totalMsrp.toFixed(0)}` : 'Upcoming'}</small>
      </div>
    `;
  }

  function renderUnitCard(side, unit, opts, host) {
    if (!host || !unit) return;
    const isA = side === 'A';
    const units = getUnits();
    const byFac = { Terran: [], Zerg: [], Protoss: [] };
    for (const u of units) (byFac[u.faction] || byFac.Terran).push(u);

    const tier = (opts.size === 'large' && unit.large) ? unit.large : unit.small;
    const curMin = getUnitMineralsForOpts(unit, opts);
    const curSup = root.SCTMG_ENGINE ? root.SCTMG_ENGINE.getCurrentSupply(unit, opts.modelsAlive) : tier.supply;
    const pr = root.SCTMG_PRICES ? root.SCTMG_PRICES.getUnitPrice(unit.id, opts.modelsAlive) : null;
    const allUpgrades = [...(unit.weaponUpgrades || []), ...(unit.abilityUpgrades || [])];
    const combatActives = root.SCTMG_ENGINE && root.SCTMG_ENGINE.getUnitCombatActiveAbilities
      ? root.SCTMG_ENGINE.getUnitCombatActiveAbilities(unit, opts.upgrades)
      : [];
    const passiveTraits = root.SCTMG_ENGINE && root.SCTMG_ENGINE.extractUnitPassiveTraits
      ? root.SCTMG_ENGINE.extractUnitPassiveTraits(unit, opts.upgrades)
      : null;
    const autoPassives = (passiveTraits && Array.isArray(passiveTraits.autoPassives)) ? passiveTraits.autoPassives : [];
    const combatCards = (root.SCTMG_ENGINE && root.SCTMG_ENGINE.getCombatCardBoosts)
      ? root.SCTMG_ENGINE.getCombatCardBoosts(unit.faction).filter((cb) => !root.SCTMG_ENGINE.unitMatchesCardBoost || root.SCTMG_ENGINE.unitMatchesCardBoost(unit, cb))
      : [];
    const hasSiege = (unit.weapons || []).some((w) => (w.effectsRaw || '').toUpperCase().includes('SIEGE MODE'));
    const isNova = unit.id === 'nova_assault_mode' || unit.id === 'nova_stealth_mode';
    const isZergling = unit.id === 'zergling';
    const multiProfiles = root.SCTMG_ENGINE ? root.SCTMG_ENGINE.getMultiProfileChoices(unit, null, opts) : [];
    const activePrimary = (opts.selectedPrimaryWeapon && multiProfiles.includes(opts.selectedPrimaryWeapon)) ? opts.selectedPrimaryWeapon : (multiProfiles[0] || '');
    const hasTemplateWeapon = (unit.weapons || []).some((w) => /\b(BT|FT)\b/i.test(String(w.roa || '') + ' ' + String(w.surgeDice || '')));
    const sprPath = root.SCTMG_MODELS ? root.SCTMG_MODELS.getSpritePath(unit, opts) : '';
    const baseStr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getBaseSize(unit, opts) : '32mm';
    const variantLabel = root.SCTMG_MODELS?.getModelMeta(unit, opts).variantLabel;
    const cardEl = host.closest('.card');
    if (cardEl) {
      cardEl.classList.remove('unit-faction-terran', 'unit-faction-zerg', 'unit-faction-protoss');
      cardEl.classList.add(`unit-faction-${String(unit.faction || 'Terran').toLowerCase()}`);
    }

    host.innerHTML = `
      <div class="unit-hero-header">
        <button type="button" class="unit-sprite-thumb-box unit-sprite-btn" data-open-picker="${side}" aria-label="Browse Unit ${side} roster. Current unit: ${esc(variantLabel ? `${unit.name}, ${variantLabel}` : unit.name)}">
          ${sprPath ? `<img src="${esc(sprPath)}" alt="" class="unit-sprite-thumb" />` : '<span class="unit-art-missing">Art pending</span>'}
        </button>
        <div class="unit-hero-controls">
          <div class="unit-selector-row">
            <select class="input-full unit-sel" data-side-unit="${side}" aria-label="Select Unit ${side}">
              ${Object.entries(byFac).map(([fac, list]) => `
                <optgroup label="${fac} (${list.length})">
                  ${list.map((u) => `<option value="${esc(u.id)}" ${u.id === unit.id ? 'selected' : ''}>${esc(u.name)} (${u.unitType} · ${u.small.cost} Min)</option>`).join('')}
                </optgroup>
              `).join('')}
            </select>
            <button type="button" class="btn btn-sm btn-primary" data-open-picker="${side}">🔍 Roster</button>
            ${unit.large ? `
              <div class="tab-strip">
                <button type="button" class="tab-btn ${opts.size === 'small' ? 'active' : ''}" data-side-size="${side}|small">S (${unit.small.models})</button>
                <button type="button" class="tab-btn ${opts.size === 'large' ? 'active' : ''}" data-side-size="${side}|large">L (${unit.large.models})</button>
              </div>` : ''}
          </div>

          <div class="unit-meta-row">
            <span class="faction-pill faction-${unit.faction.toLowerCase()}">${esc(unit.faction)}</span>
            <span class="tag-pill">${esc(unit.unitType)}</span>
            ${variantLabel ? `<span class="tag-pill">${esc(variantLabel)}</span>` : ''}
            ${isNova ? `<button type="button" class="btn btn-xs btn-primary" data-nova-swap="${side}|${unit.id === 'nova_assault_mode' ? 'nova_stealth_mode' : 'nova_assault_mode'}" title="Switch Nova between Assault Mode and Stealth Mode instantly!">⚡ ${unit.id === 'nova_assault_mode' ? 'Stealth Mode' : 'Assault Mode'}</button>` : ''}
            <button type="button" class="base-size-pill base-pill-btn" data-open-bases="${esc(baseStr)}" title="Click to open Interactive Base Size Scale Chart &amp; Magnet Guide (5×2mm slot)">⭕ ${esc(baseStr)} Base</button>
            <span>Models: <input type="number" class="input-xs" data-side-models="${side}" min="1" max="${tier.models}" value="${opts.modelsAlive}" />/${tier.models}</span>
            <span>💎 <strong>${curMin}</strong> Min</span>
            <span>📦 <strong>${curSup}</strong> Sup</span>
            ${((appState.firstStrike === 'B') ? isA : !isA) ? `<button type="button" class="btn btn-xs" data-open-counters="1" title="Rank the best Terran, Zerg &amp; Protoss counters against ${esc(unit.name)}!">🎯 Counters</button>` : ''}
            <button type="button" class="btn btn-xs" data-open-portrait title="Use your own miniature photo or transparent sprite throughout the app">${Object.hasOwn(appState.customPhotos, unit.id) ? 'Change art' : 'Add art'}</button>
            <input type="file" accept="image/png,image/jpeg,image/webp,image/avif,image/gif" data-side-photo="${esc(unit.id)}" hidden />
            ${Object.hasOwn(appState.customPhotos, unit.id) ? `<button type="button" class="btn btn-xs" data-reset-portrait="${esc(unit.id)}">Use default art</button>` : ''}
          </div>
        </div>
      </div>

      ${renderUnitReferences(unit)}

      ${pr ? `
        <div class="unit-price-strip">
          <span>💰 <strong>$${pr.totalPrice.toFixed(2)}</strong> <span class="muted">(${pr.boxes}× ${esc(pr.boxName)} · MSRP $${pr.totalMsrp.toFixed(2)}${pr.pctOff ? `, -${pr.pctOff}%` : ''})</span></span>
          <div class="inline-controls">
            <button type="button" class="btn btn-xs" data-open-retailers="${esc(pr.slug)}">🏪 ${pr.retailerCount} Retailers</button>
            <a href="${esc(pr.url)}" target="_blank" rel="noopener" class="btn btn-xs btn-primary">Buy ↗</a>
          </div>
        </div>` : `<div class="unit-price-strip muted">📦 Upcoming Retail Wave / Summoned Unit (Not yet listed on ThriftHammer)</div>`}

      <div class="stat-strip-6 big-stats">
        <div title="Plasma Shields (Protoss): Extra HP buffer on the first model; Shielded status breaks once exceeded"><span>${appState.uiMode === 'beginner' ? 'Shield' : 'SHLD'}</span><strong>${esc(unit.stats.shieldRaw)}</strong></div>
        <div title="Movement Speed in inches (second number like 4/7 applies when only 1 model remains!)"><span>${appState.uiMode === 'beginner' ? 'Speed' : 'SPD'}</span><strong>${esc(unit.stats.speedRaw)}</strong></div>
        <div title="Evade Save (D6 target): Rolled only when granted Evade by High Ground, Cover, Hidden, Burrowed, or an Ability"><span>${appState.uiMode === 'beginner' ? 'Evade' : 'EVA'}</span><strong>${esc(unit.stats.evadeRaw)}</strong></div>
        <div title="Armour Save (D6 target): Lower is tougher! Roll this or higher on D6 to block each incoming hit"><span>${appState.uiMode === 'beginner' ? 'Armour' : 'ARM'}</span><strong>${esc(unit.stats.armorRaw)}</strong></div>
        <div title="Hit Points per model: How much damage removes 1 miniature from the squad"><span>HP</span><strong>${unit.stats.hp}</strong></div>
        <div title="Model Size (1–5): Size 3+ grants High Ground cover &amp; interacts with terrain / anti-titan weapons"><span>${appState.uiMode === 'beginner' ? 'Size' : 'SIZ'}</span><strong>${esc(unit.stats.sizeRaw)}</strong></div>
      </div>

      ${appState.uiMode === 'beginner' ? `<div class="stat-mini-legend muted">💡 <strong>Reading stats:</strong> Lower Armour/Evade = tougher · Speed <code>4/7</code> = 7" lone survivor · Tags below trigger enemy <strong>SURGE</strong> &amp; <strong>PIERCE</strong>!</div>` : ''}
      ${appState.uiMode === 'beginner' ? `<div class="unit-beginner-blurb">${buildUnitQuickRead(unit, opts)}</div>` : ''}

      <div class="tags-row" title="Combat Tags — enemy weapons with matching SURGE or PIERCE tags deal extra damage to these!">
        ${(unit.tags || []).map((t) => `<span class="combat-tag-pill">${esc(t)}</span>`).join('')}
      </div>

      <!-- MULTI-PROFILE WEAPON SWITCHER (e.g. Artanis Strike / Sweep) & BLAST TEMPLATE COVERAGE -->
      ${multiProfiles.length >= 2 ? `
        <div class="inline-controls" style="margin-top:8px;">
          <span class="subsec-lbl" style="margin:0;">➤ Weapon Profile:</span>
          <div class="tab-strip">
            ${multiProfiles.map((pn) => `<button type="button" class="tab-btn ${activePrimary === pn ? 'active' : ''}" data-side-primary="${side}|${esc(pn)}">${esc(pn.replace(/^.*?\b(Strike|Sweep)\b/i, '$1'))}</button>`).join('')}
          </div>
        </div>` : ''}
      ${hasTemplateWeapon ? `
        <div class="inline-controls" style="margin-top:8px;font-size:12px;">
          <span>💥 <strong>Blast Template Models Covered:</strong></span>
          <input type="number" class="input-xs" data-template-hits="1" min="1" max="18" value="${appState.templateHits}" />
          <span class="muted">(Feeds <code>BT+4</code> RoA &amp; <code>BT</code> Surge when Siege Mode is active)</span>
        </div>` : ''}

      <!-- WEAPONS TABLE -->
      <div class="table-scroll" style="margin-top:8px;">
        <table class="weapon-table">
          <thead><tr>
            <th>Weapon</th>
            <th title="Phase: 🎯 Ranged Assault Phase or 🗡️ Close Combat Melee Phase">Ph</th>
            <th title="Range in inches (E = Engaged 1&quot; melee)">RNG</th>
            <th title="Allowed Target type (All, Ground only, or Flying only)">TGT</th>
            <th title="Rate of Attack: Number of D6 dice rolled per model">RoA</th>
            <th title="Hit Target Number on a D6 (lower is more accurate)">HIT</th>
            <th title="Surge Tag: If target has this tag, roll the Surge Die to bypass Armour!">SURGE</th>
            <th title="Surge Die (D3, D3+1, or D6): How many hits skip Armour automatically on a tag match!">S.DIE</th>
            <th title="Damage dealt by each unsaved die">DMG</th>
            <th title="Click any yellow keyword badge to read its official rulebook definition!">Keywords</th>
          </tr></thead>
          <tbody>
            ${[...(unit.weapons || []), ...(unit.weaponUpgrades || []).filter((w) => (opts.upgrades || []).some((s) => s.toLowerCase() === w.name.toLowerCase()))].map((w) => `
              <tr>
                <td><strong>${esc(w.name)}</strong>${w.replaces ? ` <small class="muted">(for ${esc(w.replaces)})</small>` : ''}</td>
                <td>${w.phase === 'combat' ? '🗡️' : '🎯'}</td>
                <td>${esc(w.range)}</td>
                <td>${esc(w.target)}</td>
                <td><strong>${esc(w.roa)}</strong></td>
                <td>${esc(w.hitRaw)}</td>
                <td>${esc(w.surgeRaw)}</td>
                <td><span class="sdie-badge">${esc(w.surgeDice)}</span></td>
                <td><strong>${w.dmg}</strong></td>
                <td>${(w.effects || []).map((ef) => `<button type="button" class="kw-pill" data-kw-lookup="${esc(ef)}" title="Click to read official ${esc(ef)} rule">${esc(ef)}</button>`).join(' ') || '—'}</td>
              </tr>
            `).join('') || '<tr><td colspan="10" class="muted">No direct weapons (Utility / Summon unit)</td></tr>'}
          </tbody>
        </table>
      </div>

      <!-- AUTO-ACTIVE PASSIVES ALREADY INCLUDED IN SIMULATION -->
      ${autoPassives.length ? `
        <div class="unit-subsec">
          <div class="subsec-lbl">✅ Auto-Included Passive Abilities (Always Calculated in Sim)</div>
          <div class="auto-passive-strip">
            ${autoPassives.map((ap) => `<span class="auto-passive-pill" title="Automatically included in every simulated roll!">✓ <strong>${esc(ap.name)}</strong>: ${esc(ap.summary)}</span>`).join('')}
          </div>
        </div>` : ''}

      <!-- ACTIVE, REACTION & SITUATIONAL COMBAT ABILITIES (CP / Biomass / Psionic Energy) -->
      ${combatActives.length ? `
        <div class="unit-subsec">
          <div class="subsec-lbl">⚡ Combat Abilities — Click to Trigger in Simulation <span class="muted">(Active, Reaction &amp; Situational)</span></div>
          <div class="roster-upgrades-strip">
            ${combatActives.map((ab) => {
              const on = (opts.activeAbilities || []).some((s) => s.toLowerCase() === ab.name.toLowerCase());
              const sideIco = ab.side === 'defense' ? '🛡️' : (ab.side === 'charge' ? '🏃' : '⚔️');
              const sideCls = ab.side === 'defense' ? 'ab-def-chip' : (ab.side === 'charge' ? 'ab-chg-chip' : '');
              return `<button type="button" class="upg-chip active-ab-chip ${sideCls} ${on ? 'active' : ''}" data-side-active="${side}|${esc(ab.name)}" title="${esc(ab.state || 'Active')} (${esc(ab.energy)}): ${esc(ab.text)}">${on ? '✓ ' : `${sideIco} `}<strong>${esc(ab.name)}</strong> <span class="muted">(${esc(ab.state || 'Active')} · ${esc(ab.energy)} · ${esc(ab.summary)})</span></button>`;
            }).join('')}
          </div>
        </div>` : ''}

      <!-- UPGRADES (with live +DMG / +Wipe% Delta Badges on Active Attacker!) -->
      ${allUpgrades.length ? (() => {
        const isActiveAtkSide = (side === (appState.firstStrike === 'B' ? 'B' : 'A'));
        const oppUnit = findUnit(isA ? appState.unitBId : appState.unitAId);
        const oppOptsRaw = isA ? appState.bOpts : appState.aOpts;
        const oppOpts = oppUnit ? { ...oppOptsRaw, modelsAlive: getUnitModelsForOpts(oppUnit, oppOptsRaw) } : null;
        const deltaBadgeFor = (up, isEquipped) => {
          if (!isActiveAtkSide || !oppUnit || !root.SCTMG_ENGINE || !lastSim) return '';
          const nextUpgs = isEquipped
            ? (opts.upgrades || []).filter((s) => s.toLowerCase() !== up.name.toLowerCase())
            : [...(opts.upgrades || []), up.name];
          const simAlt = root.SCTMG_ENGINE.runMonteCarlo(unit, oppUnit, effectiveSimMode(), {
            attackerOpts: { ...opts, upgrades: nextUpgs },
            defenderOpts: oppOpts,
            distance: appState.distance,
            templateHits: appState.templateHits,
            overrides: appState.overrides,
          }, 220);
          const dDmg = +(isEquipped ? (lastSim.avgDamage - simAlt.avgDamage) : (simAlt.avgDamage - lastSim.avgDamage)).toFixed(1);
          const dWipe = Math.round((isEquipped ? (lastSim.wipeProb - simAlt.wipeProb) : (simAlt.wipeProb - lastSim.wipeProb)) * 100);
          if (Math.abs(dDmg) >= 0.25 || Math.abs(dWipe) >= 4) {
            const cls = dDmg >= 0 ? 'upg-delta-pos' : 'upg-delta-neg';
            return ` <span class="upg-delta-pill ${cls}">${dDmg >= 0 ? '+' : ''}${dDmg} DMG${Math.abs(dWipe) >= 5 ? ` · ${dWipe >= 0 ? '+' : ''}${dWipe}%` : ''}</span>`;
          }
          return /HP|Evade|Armour|Tough|Dodge|Shield|Heal|Burrow|Hidden/i.test(String(up.text || up.name))
            ? ' <span class="upg-delta-pill upg-delta-util">DEF/UTIL</span>'
            : '';
        };
        return `
        <div class="unit-subsec">
          <div class="subsec-lbl">Official Card Upgrades (Click to Equip${isActiveAtkSide ? ' · Live vs Defender' : ''})</div>
          <div class="roster-upgrades-strip">
            ${allUpgrades.map((up) => {
              const on = (opts.upgrades || []).some((s) => s.toLowerCase() === up.name.toLowerCase());
              const c = (opts.size === 'large' && up.costL > 0) ? up.costL : up.costS;
              return `<button type="button" class="upg-chip ${on ? 'active' : ''}" data-side-upg="${side}|${esc(up.name)}" title="${esc(up.text || up.effectsRaw || '')}">${on ? '✓ ' : '+ '}${esc(up.name)} (${c} Min)${deltaBadgeFor(up, on)}</button>`;
            }).join('')}
          </div>
        </div>`;
      })() : ''}

      <!-- OFFICIAL FACTION & TACTICAL CARD COMBAT BUFFS -->
      ${combatCards.length ? (() => {
        const activeCardsCount = (opts.cardBoosts || []).length;
        return `
        <div class="unit-subsec">
          <details class="beginner-mods-drawer" ${activeCardsCount > 0 ? 'open' : ''}>
            <summary>🃏 ${esc(unit.faction)} Faction &amp; Tactical Card Buffs${activeCardsCount > 0 ? ` <span class="tag-pill">${activeCardsCount} Active</span>` : ' <span class="muted">(Toggle live card plays)</span>'}</summary>
            <div class="roster-upgrades-strip" style="margin-top:8px;">
              ${combatCards.map((cb) => {
                const on = (opts.cardBoosts || []).some((x) => x.toLowerCase() === cb.id.toLowerCase());
                return `<button type="button" class="upg-chip card-buff-chip ${on ? 'active' : ''}" data-side-card="${side}|${esc(cb.id)}" title="${esc(cb.cardName)} (${cb.isFactionCard ? 'Faction Card' : cb.cost + ' Gas'}): ${esc(cb.description)}">${on ? '🃏 ' : '+ '}<strong>${esc(cb.name)}</strong> <span class="muted">(${esc(cb.cardName)} · ${esc(cb.summary)})</span></button>`;
              }).join('')}
            </div>
          </details>
        </div>`;
      })() : ''}

      <!-- TACTICAL CONDITIONS & BUFFS (Signature toggles always visible; situational modifiers neatly tucked in Beginner Mode) -->
      ${(() => {
        const isActiveAtkSide = (side === (appState.firstStrike === 'B' ? 'B' : 'A'));
        const activeModCount = [opts.highGround, opts.evadeGranted, opts.engaged, opts.hidden, opts.burrowed, opts.stationary].filter(Boolean).length
          + [opts.hitMod, opts.armorMod, opts.precision, opts.tough, opts.dodge].filter((n) => Number(n) !== 0).length;
        const sigBtns = `
          ${hasSiege ? `<button type="button" class="status-chip ${opts.siegeMode ? 'active' : ''}" data-side-bool="${side}|siegeMode" aria-pressed="${Boolean(opts.siegeMode)}" title="Deploy the tank to use the Shock Cannon. Speed becomes 0&quot; while deployed.">💣 Siege Mode</button>` : ''}
          ${isZergling ? `<button type="button" class="status-chip ${opts.metabolicBoost ? 'active' : ''}" data-side-bool="${side}|metabolicBoost" aria-pressed="${Boolean(opts.metabolicBoost)}" title="Show the winged variant and add 2&quot; to its Arena movement speed.">🦋 Winged Speedling</button>` : ''}
          ${isActiveAtkSide ? `<button type="button" class="status-chip ${opts.stimpack ? 'active' : ''}" data-side-bool="${side}|stimpack" title="Adds +1 Rate of Attack die per model on ranged attacks (e.g. Terran Stimpack)">💉 Stimpack (+1 RoA)</button>` : ''}
        `;
        const sitControls = `
          <div class="status-chips">
            <button type="button" class="status-chip ${opts.highGround ? 'active' : ''}" data-side-bool="${side}|highGround" title="Grants Evade vs lower ranged shooters &amp; raises unit onto an elevated cliff plateau on the Arena!">⛰️ High Ground</button>
            <button type="button" class="status-chip ${opts.evadeGranted ? 'active' : ''}" data-side-bool="${side}|evadeGranted" title="Unit has an Evade roll from cover or Tactical Card (renders tactical cover barricade on Arena!)">🛡️ Cover / Evade</button>
            <button type="button" class="status-chip ${opts.engaged ? 'active' : ''}" data-side-bool="${side}|engaged" title="Within 1&quot; of an enemy unit (blocks normal shooting unless weapon has PINPOINT)">⚔️ Engaged</button>
            <button type="button" class="status-chip ${opts.hidden ? 'active' : ''}" data-side-bool="${side}|hidden" title="Cannot be targeted beyond 4&quot; and immune to IMPACT hits (stealth cloak shimmer on Arena!)">👁️ Hidden</button>
            <button type="button" class="status-chip ${opts.burrowed ? 'active' : ''}" data-side-bool="${side}|burrowed" title="Zerg underground ambush status — grants Evade &amp; shows Zerg burrow mound on Arena!">🕳️ Burrowed</button>
            <button type="button" class="status-chip ${opts.stationary ? 'active' : ''}" data-side-bool="${side}|stationary" title="Unit did not move this round (triggers Stationary abilities like Lurking)">⚓ Stationary</button>
          </div>
          <div class="mods-mini-grid">
            <label title="Bonus/penalty to Hit roll (+1 makes 4+ into 3+)">Hit Mod <select class="input-xs" data-side-num="${side}|hitMod">${[-2, -1, 0, 1, 2].map((v) => `<option value="${v}" ${opts.hitMod === v ? 'selected' : ''}>${v >= 0 ? '+' + v : v}</option>`).join('')}</select></label>
            <label title="Bonus/penalty to Armour Save (+1 makes 5+ into 4+)">Arm Mod <select class="input-xs" data-side-num="${side}|armorMod">${[-2, -1, 0, 1, 2].map((v) => `<option value="${v}" ${opts.armorMod === v ? 'selected' : ''}>${v >= 0 ? '+' + v : v}</option>`).join('')}</select></label>
            <label title="Salvage up to X missed Attack dice into Hits">Precision <input type="number" class="input-xs" min="0" max="10" data-side-num="${side}|precision" value="${opts.precision}" /></label>
            <label title="Convert up to X failed Armour rolls into saves">Tough <input type="number" class="input-xs" min="0" max="10" data-side-num="${side}|tough" value="${opts.tough}" /></label>
            <label title="Reduce incoming Surge / Crit bypass dice by X">Dodge <input type="number" class="input-xs" min="0" max="10" data-side-num="${side}|dodge" value="${opts.dodge}" /></label>
          </div>
        `;
        if (appState.uiMode === 'full') {
          return `<div class="unit-subsec"><div class="subsec-lbl">Tactical Statuses &amp; Combat Buffs</div><div class="status-chips" style="margin-bottom:5px;">${sigBtns}</div>${sitControls}</div>`;
        }
        return `
          <div class="unit-subsec">
            ${(hasSiege || isZergling || isActiveAtkSide) ? `<div class="status-chips" style="margin-bottom:6px;">${sigBtns}</div>` : ''}
            <details class="beginner-mods-drawer" ${activeModCount > 0 ? 'open' : ''}>
              <summary>⚙️ Terrain, Cover &amp; Buffs <span class="muted">(High Ground, Evade, Hidden...)</span>${activeModCount > 0 ? ` <span class="tag-pill">${activeModCount} Active</span>` : ''}</summary>
              <div style="margin-top:8px;">${sitControls}</div>
            </details>
          </div>
        `;
      })()}

      ${(unit.abilities || []).length ? (appState.uiMode === 'full' ? `
        <div class="unit-subsec">
          <div class="subsec-lbl">Special Abilities</div>
          <div class="abilities-mini">
            ${unit.abilities.map((ab) => `<div class="ab-line"><strong>${esc(ab.name)}</strong> <span class="tag-pill">${esc(ab.state)}${ab.energy ? ` · ${esc(ab.energy)}` : ''}</span> — ${esc(ab.text)}</div>`).join('')}
          </div>
        </div>` : `
        <div class="unit-subsec">
          <details class="beginner-mods-drawer">
            <summary>✨ Special Abilities <span class="tag-pill">${unit.abilities.length}</span> <span class="muted">(Read what this unit’s rules do)</span></summary>
            <div class="abilities-mini" style="margin-top:8px;">
              ${unit.abilities.map((ab) => `<div class="ab-line"><strong>${esc(ab.name)}</strong> <span class="tag-pill">${esc(ab.state)}${ab.energy ? ` · ${esc(ab.energy)}` : ''}</span> — ${esc(ab.text)}</div>`).join('')}
            </div>
          </details>
        </div>`) : ''}
    `;

    bindUnitCardEvents(host);
  }

  function selectUnitForSide(side, unitId) {
    const idKey = side === 'A' ? 'unitAId' : 'unitBId';
    const optsKey = side === 'A' ? 'aOpts' : 'bOpts';
    if (appState[idKey] === unitId) return;
    appState[idKey] = unitId;
    appState[optsKey] = makeCleanUnitOpts();
    if (root.SCTMG_SFX && root.SCTMG_SFX.playWarpIn) root.SCTMG_SFX.playWarpIn();
    recomputeAndRender(false);
  }

  async function preparePortrait(file) {
    if (file.size > 20 * 1024 * 1024 || (file.type && !/^image\/(?:png|jpeg|webp|avif|gif)$/i.test(file.type))) {
      throw new Error('Choose a PNG, JPG, WebP, AVIF, or GIF image under 20 MB.');
    }
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const canvas = document.createElement('canvas');
      const longest = Math.max(image.naturalWidth, image.naturalHeight);
      for (const max of [384, 256, 192, 128, 96, 64]) {
        const scale = Math.min(1, max / longest);
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        canvas.getContext('2d').drawImage(image, 0, 0, canvas.width, canvas.height);
        const portrait = canvas.toDataURL('image/webp', 0.82);
        if (portrait.length <= 32000) return portrait;
      }
      throw new Error('The browser could not resize this image. Try a smaller file.');
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  function savePortrait(id, data) {
    const photos = { ...appState.customPhotos };
    if (data) photos[id] = data;
    else delete photos[id];
    try {
      localStorage.setItem(PHOTOS_KEY, JSON.stringify(photos));
    } catch {
      toast('Browser storage is full or unavailable. Your previous artwork is still saved.');
      return false;
    }
    appState.customPhotos = photos;
    root.SCTMG_ARENA?.setCustomPhotos(photos);
    root.SCTMG_ARMY_BUILDER?.render();
    recomputeAndRender(false);
    return true;
  }

  function bindUnitCardEvents(host) {
    host.querySelectorAll('[data-side-unit]').forEach((sel) => sel.addEventListener('change', () => {
      selectUnitForSide(sel.dataset.sideUnit, sel.value);
    }));
    host.querySelectorAll('[data-open-picker]').forEach((btn) => btn.addEventListener('click', () => {
      openUnitPickerModal(btn.dataset.openPicker, btn);
    }));
    host.querySelectorAll('[data-open-counters]').forEach((btn) => btn.addEventListener('click', () => {
      openCounterFinderModal();
    }));
    host.querySelectorAll('[data-open-bases]').forEach((btn) => btn.addEventListener('click', () => {
      openBaseGuideModal(btn.dataset.openBases);
    }));
    host.querySelectorAll('[data-nova-swap]').forEach((btn) => btn.addEventListener('click', () => {
      const [side, targetId] = btn.dataset.novaSwap.split('|');
      selectUnitForSide(side, targetId);
      toast(`⚡ Switched Nova to ${targetId.includes('stealth') ? 'Stealth Mode' : 'Assault Mode'}!`);
    }));
    host.querySelectorAll('[data-side-card]').forEach((btn) => btn.addEventListener('click', () => {
      const [side, cardBoostId] = btn.dataset.sideCard.split('|');
      const o = side === 'A' ? appState.aOpts : appState.bOpts;
      o.cardBoosts = o.cardBoosts || [];
      const idx = o.cardBoosts.findIndex((x) => x.toLowerCase() === cardBoostId.toLowerCase());
      if (idx >= 0) o.cardBoosts.splice(idx, 1); else o.cardBoosts.push(cardBoostId);
      recomputeAndRender(false);
    }));
    host.querySelectorAll('[data-side-active]').forEach((btn) => btn.addEventListener('click', () => {
      const [side, name] = btn.dataset.sideActive.split('|');
      const o = side === 'A' ? appState.aOpts : appState.bOpts;
      o.activeAbilities = o.activeAbilities || [];
      const idx = o.activeAbilities.findIndex((x) => x.toLowerCase() === name.toLowerCase());
      if (idx >= 0) o.activeAbilities.splice(idx, 1); else o.activeAbilities.push(name);
      recomputeAndRender(false);
    }));
    host.querySelectorAll('[data-side-primary]').forEach((btn) => btn.addEventListener('click', () => {
      const [side, name] = btn.dataset.sidePrimary.split('|');
      const o = side === 'A' ? appState.aOpts : appState.bOpts;
      o.selectedPrimaryWeapon = name;
      recomputeAndRender(false);
    }));
    host.querySelectorAll('[data-template-hits]').forEach((tplInp) => tplInp.addEventListener('change', () => {
      appState.templateHits = Math.max(1, Math.min(18, Number(tplInp.value) || 3));
      recomputeAndRender(false);
    }));
    host.querySelectorAll('[data-side-size]').forEach((btn) => btn.addEventListener('click', () => {
      const [side, sz] = btn.dataset.sideSize.split('|');
      const o = side === 'A' ? appState.aOpts : appState.bOpts;
      o.size = sz;
      o.modelsAlive = null;
      recomputeAndRender(false);
    }));
    host.querySelectorAll('[data-side-models]').forEach((inp) => inp.addEventListener('change', () => {
      const o = inp.dataset.sideModels === 'A' ? appState.aOpts : appState.bOpts;
      o.modelsAlive = Math.max(1, Number(inp.value) || 1);
      recomputeAndRender(false);
    }));
    host.querySelectorAll('[data-side-upg]').forEach((btn) => btn.addEventListener('click', () => {
      const [side, name] = btn.dataset.sideUpg.split('|');
      const o = side === 'A' ? appState.aOpts : appState.bOpts;
      const idx = o.upgrades.findIndex((x) => x.toLowerCase() === name.toLowerCase());
      if (idx >= 0) o.upgrades.splice(idx, 1); else o.upgrades.push(name);
      recomputeAndRender(false);
    }));
    host.querySelectorAll('[data-side-bool]').forEach((btn) => btn.addEventListener('click', () => {
      const [side, key] = btn.dataset.sideBool.split('|');
      const o = side === 'A' ? appState.aOpts : appState.bOpts;
      o[key] = !o[key];
      recomputeAndRender(false);
    }));
    host.querySelectorAll('[data-side-num]').forEach((el) => el.addEventListener('change', () => {
      const [side, key] = el.dataset.sideNum.split('|');
      const o = side === 'A' ? appState.aOpts : appState.bOpts;
      o[key] = Number(el.value) || 0;
      recomputeAndRender(false);
    }));
    host.querySelector('[data-open-portrait]')?.addEventListener('click', () => {
      host.querySelector('[data-side-photo]')?.click();
    });
    host.querySelectorAll('[data-reset-portrait]').forEach((btn) => btn.addEventListener('click', () => {
      const id = btn.dataset.resetPortrait;
      portraitUploads.delete(id);
      if (savePortrait(id, null)) toast(`Default art restored for ${findUnit(id).name}.`);
    }));
    host.querySelectorAll('[data-side-photo]').forEach((inp) => inp.addEventListener('change', async () => {
      const file = inp.files && inp.files[0];
      if (!file) return;
      const id = inp.dataset.sidePhoto;
      const upload = Symbol();
      portraitUploads.set(id, upload);
      inp.value = '';
      try {
        const data = await preparePortrait(file);
        if (portraitUploads.get(id) !== upload) return;
        if (savePortrait(id, data)) toast(`Custom art saved on this device for ${findUnit(id).name}.`);
      } catch (error) {
        if (portraitUploads.get(id) === upload) {
          toast(error instanceof DOMException ? 'This image could not be opened.' : error.message);
        }
      } finally {
        if (portraitUploads.get(id) === upload) portraitUploads.delete(id);
      }
    }));
    host.querySelectorAll('[data-open-retailers]').forEach((btn) => btn.addEventListener('click', () => {
      openRetailerModal(btn.dataset.openRetailers);
    }));
    host.querySelectorAll('[data-kw-lookup]').forEach((btn) => btn.addEventListener('click', () => {
      openRulesModal(btn.dataset.kwLookup.split('(')[0].trim());
    }));
  }

  function renderActiveDeck(uA, uB, aO, bO) {
    const E = root.SCTMG_ENGINE;
    if (!E || !lastSim) return;
    const simMode = effectiveSimMode();
    const opts = { attackerOpts: aO, defenderOpts: bO, distance: appState.distance, templateHits: appState.templateHits, overrides: appState.overrides };

    document.querySelectorAll('#analyticsDeckTabs [data-deck]').forEach((b) => {
      b.classList.toggle('active', b.dataset.deck === appState.deckTab);
    });
    document.querySelectorAll('.deck-pane').forEach((p) => {
      p.classList.toggle('active', p.id === 'deck-' + appState.deckTab);
    });

    if (appState.deckTab === 'd6') {
      const strips = E.computeD6ProbStrips(uA, uB, simMode, opts);
      const rootEl = document.getElementById('d6ProbStrips');
      if (rootEl) {
        const d6Guide = `
          <div class="beginner-mech-strip">
            <div>
              <strong>🎲 How StarCraft TMG Dice Work (No Wound Roll!):</strong>
              <span><b>1. Hit</b> (roll <code>RoA</code> D6/model; 6 always hits, 1 always misses) → <b>2. Surge</b> (if target matches Surge Tag, colored Surge Die hits <em>skip Armour</em>!) → <b>3. Armour</b> (remaining hits save on <code>ARM+</code>) → <b>4. Evade</b> (rolled <em>only</em> in High Ground, Cover, Hidden, Burrowed, or Ability).</span>
            </div>
            <div class="inline-controls">
              <button type="button" class="btn btn-xs" data-open-academy="combat">🎓 Dice &amp; Surge Guide</button>
              <button type="button" class="btn btn-xs" data-open-academy="terrain">⛰️ Cover &amp; Evade Guide</button>
            </div>
          </div>
        `;
        rootEl.innerHTML = d6Guide + (strips.length ? strips.map((st) => `
          <div class="d6-strip-card">
            <div class="d6-strip-head">
              <strong>${esc(st.weaponName)}</strong>
              <span>${st.totalDice} Dice · Effective DMG <strong>${st.effDmg}</strong>${st.pierceTriggered ? ` <em class="txt-accent">(PIERCE ${esc(st.pierceTriggered)})</em>` : ''}</span>
            </div>
            ${!st.eligible ? `<div class="alert-danger-box">${esc(st.reasons.join(' · '))}</div>` : `
            <div class="d6-rows-grid">
              <div>
                <div class="d6-row-lbl">${st.autoHitsLabel ? `1. ${esc(st.autoHitsLabel)}` : `1. Hit (${st.effHitTN}+ · ${Math.round(st.hitProb * 100)}%)${st.effPrecision ? ` + Precision (${st.effPrecision})` : ''}`}</div>
                <div class="face-strip">${st.hitFaces.length ? st.hitFaces.map((f) => `<span class="face-box face-${f.kind}">${f.face}</span>`).join('') : `<span class="surge-pill surge-active">${esc(st.autoHitsLabel || 'Auto-Hits')}</span>`}</div>
              </div>
              <div>
                <div class="d6-row-lbl">2. Surge (${esc(st.effSurgeDice)}) ${st.surgeMatches ? `⚡ Avg ${st.expectedSurge.toFixed(1)} Bypass` : '— Mismatch'}${st.effCrit ? ` + Crit(${st.effCrit})` : ''}${st.effDodge ? ` − Dodge(${st.effDodge})` : ''}</div>
                <div class="face-strip">${st.surgeDist.length ? st.surgeDist.map((d) => `<span class="face-box face-surge" title="${Math.round(d.prob * 100)}%">+${d.val}</span>`).join('') : '<span class="muted">No Surge bypass</span>'}</div>
              </div>
              <div>
                <div class="d6-row-lbl">${st.armorFaces.length ? `3. Armour (${st.effArmorTN}+ · ${Math.round(st.armorSaveProb * 100)}% save)${st.effTough ? ` + Tough(${st.effTough})` : ''}` : '3. Armour (Bypassed / Direct)'}</div>
                <div class="face-strip">${st.armorFaces.length ? st.armorFaces.map((f) => `<span class="face-box face-${f.kind}">${f.face}</span>`).join('') : '<span class="muted">Skips Armour</span>'}</div>
              </div>
              <div>
                <div class="d6-row-lbl">4. Evade (${st.evadeEligible && st.effEvadeTN ? `${st.effEvadeTN}+ · ${esc(st.evadeReason)}` : esc(st.evadeReason)})</div>
                <div class="face-strip">${st.evadeFaces.length ? st.evadeFaces.map((f) => `<span class="face-box face-${f.kind}">${f.face}</span>`).join('') : '<span class="muted">Not triggered</span>'}</div>
              </div>
            </div>`}
          </div>
        `).join('') : ((uA.weapons && uA.weapons.length)
          ? '<p class="muted">No active weapons in this combat mode. Switch combat mode (e.g., Full Duel or Close Combat) to see D6 strips.</p>'
          : `<p class="muted">🏗️ <strong>${esc(uA.name)}</strong> has no weapons (pure support / structure unit).</p>`));
        rootEl.querySelectorAll('[data-open-academy]').forEach((b) => b.addEventListener('click', () => openNewcomerModal(b.dataset.openAcademy)));
      }
    } else if (appState.deckTab === 'chart') {
      drawProbChart(uA, uB, aO, bO);
    } else if (appState.deckTab === 'funnel') {
      const f = lastSim.funnel;
      const maxBar = Math.max(1, f.attackDice, f.avgDamage);
      const bars = [
        ['Attack Pool Dice', f.attackDice, '#38bdf8'],
        ['Hits (+ Precision)', f.avgHits, '#22c55e'],
        ['Surge / Crit Bypass', f.avgSurgeBypass, '#facc15'],
        ['Post-Armour Pool', f.avgPostArmor, '#f97316'],
        ['Post-Evade Pool', f.avgPostEvade, '#ef4444'],
        ['Expected Total Damage', f.avgDamage, '#ec4899'],
      ];
      document.getElementById('attackFunnel').innerHTML = bars.map(([lbl, val, col]) => `
        <div class="funnel-row">
          <span class="funnel-lbl">${lbl}</span>
          <div class="funnel-track"><div class="funnel-fill" style="width:${Math.min(100, Math.round((val / maxBar) * 100))}%;background:${col}"></div></div>
          <strong class="funnel-val">${val}</strong>
        </div>
      `).join('');
      const rem = Math.max(0, bO.modelsAlive - Math.round(lastSim.avgKills));
      const newSup = E.getCurrentSupply(uB, rem);
      document.getElementById('targetSquadGrid').innerHTML = `
        <div class="squad-status-summary">
          Expected Remaining: <strong>${rem} / ${bO.modelsAlive} models</strong> · Active Supply drops from <strong>${E.getCurrentSupply(uB, bO.modelsAlive)}</strong> → <strong>${newSup}</strong>
        </div>
        <div class="squad-model-dots">
          ${Array.from({ length: bO.modelsAlive }, (_, i) => `<div class="model-dot ${i < Math.round(lastSim.avgKills) ? 'slain' : 'alive'}">${i < Math.round(lastSim.avgKills) ? '☠️' : '●'}</div>`).join('')}
        </div>
      `;
    } else if (appState.deckTab === 'benchmark') {
      const rows = E.runTargetBenchmark(uA, simMode, opts);
      document.getElementById('targetBenchmarkRoot').innerHTML = `
        <div class="table-scroll">
          <table class="audit-table">
            <thead><tr><th>Canonical StarCraft Target</th><th>Tags</th><th>Avg DMG</th><th>Avg Slain</th><th>Wipe %</th><th>Supply Lost</th><th>Min Eff.</th></tr></thead>
            <tbody>
              ${rows.map((r) => `
                <tr>
                  <td><strong>${esc(r.target.label)}</strong></td>
                  <td><small class="muted">${esc(r.target.tags.join(', '))}</small></td>
                  <td><strong>${r.avgDamage}</strong></td>
                  <td>${r.avgKills} / ${r.target.small.models}</td>
                  <td><strong>${Math.round(r.wipeProb * 100)}%</strong></td>
                  <td>${r.avgSupplyLost > 0 ? `-${r.avgSupplyLost}` : '0'}</td>
                  <td>${r.mineralsEfficiency}×</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    } else if (appState.deckTab === 'focusfire') {
      const allU = getUnits();
      const extraSpecs = [0, 1, 2].map((idx) => {
        const uid = appState.focusExtraIds[idx] || '';
        const u = uid ? findUnit(uid) : null;
        const md = (appState.focusExtraModes && appState.focusExtraModes[idx]) || 'assault';
        const sz = (appState.focusExtraSizes && appState.focusExtraSizes[idx]) || 'small';
        return { idx, uid, unit: u, mode: md, size: sz };
      });
      const attackersSpec = [{ unit: uA, mode: simMode, opts: aO }];
      for (const ex of extraSpecs) {
        if (!ex.unit) continue;
        const tier = (ex.size === 'large' && ex.unit.large) ? ex.unit.large : ex.unit.small;
        attackersSpec.push({
          unit: ex.unit,
          mode: ex.mode,
          opts: { size: ex.size, modelsAlive: tier.models, upgrades: [], siegeMode: ex.unit.id === 'siege_tank' },
        });
      }
      const ff = E.runMultiSquadFocusFire(attackersSpec, uB, bO, opts, 1200);
      const objFlip = E.computeObjectiveFlipOdds
        ? E.computeObjectiveFlipOdds(attackersSpec, uB, bO, {
            ...opts,
            attackerBoardSupply: appState.objFlipSupply,
            defenderControls: appState.objFlipSticky,
          }, 700)
        : null;
      const rootEl = document.getElementById('focusFireRoot');
      const renderSquadPortrait = (unit, opts) => {
        if (!unit) return '<div class="ff-slot-empty">+</div>';
        const sprite = root.SCTMG_MODELS?.getSpritePath(unit, opts);
        return sprite ? `<img src="${esc(sprite)}" alt="" class="ff-slot-spr" />`
          : '<span class="ff-slot-spr unit-art-missing">Art pending</span>';
      };
      rootEl.innerHTML = `
        <div class="ff-builder-head">
          <div class="muted" style="font-size:12px;">🔥 Pit <strong>${attackersSpec.length} attacking squads</strong> in sequence against <strong>${esc(uB.name)}</strong> (${bO.modelsAlive} models · ${ff.totalDefHpPool} total HP${(uB.stats && uB.stats.shield > 0) ? ` + ${uB.stats.shield} Shield` : ''}) to calculate combined wipe odds &amp; wasted overkill!</div>
        </div>
        <div class="ff-slots-grid">
          <div class="ff-slot-card ff-slot-primary">
            ${renderSquadPortrait(uA, aO)}
            <div class="ff-slot-meta">
              <div class="ff-slot-tag">SQUAD 1 (ACTIVE ATTACKER)</div>
              <strong>${esc(uA.name)}</strong>
              <span class="muted">${aO.modelsAlive} models · ${esc(simMode)}</span>
            </div>
          </div>
          ${extraSpecs.map((ex) => `
            <div class="ff-slot-card">
              ${renderSquadPortrait(ex.unit, { siegeMode: ex.unit?.id === 'siege_tank' })}
              <div class="ff-slot-meta">
                <div class="ff-slot-tag">SQUAD ${ex.idx + 2}</div>
                <select class="input-sm" data-ff-unit="${ex.idx}" aria-label="Focus Fire Attacker ${ex.idx + 2}">
                  <option value="">— None —</option>
                  ${allU.map((u) => `<option value="${esc(u.id)}" ${ex.uid === u.id ? 'selected' : ''}>${esc(u.name)} (${u.faction} · ${u.small.cost} Min)</option>`).join('')}
                </select>
                ${ex.unit ? `
                  <div class="inline-controls" style="margin-top:4px;">
                    <select class="input-xs" data-ff-mode="${ex.idx}">
                      <option value="assault" ${ex.mode === 'assault' ? 'selected' : ''}>🎯 Ranged</option>
                      <option value="combat" ${ex.mode === 'combat' ? 'selected' : ''}>🗡️ Melee</option>
                      <option value="both" ${ex.mode === 'both' ? 'selected' : ''}>⚔️ Both</option>
                    </select>
                    ${ex.unit.large ? `
                      <select class="input-xs" data-ff-size="${ex.idx}">
                        <option value="small" ${ex.size === 'small' ? 'selected' : ''}>Small (${ex.unit.small.models})</option>
                        <option value="large" ${ex.size === 'large' ? 'selected' : ''}>Large (${ex.unit.large.models})</option>
                      </select>` : ''}
                  </div>` : ''}
              </div>
            </div>
          `).join('')}
        </div>
        <div class="kpi-strip" style="margin-top:10px;">
          <div class="kpi-tile"><span>Combined Wipe %</span><strong class="${ff.wipeProbPct >= 70 ? 'txt-good' : ''}">${ff.wipeProbPct}%</strong></div>
          <div class="kpi-tile"><span>Supply Drop %</span><strong>${ff.supplyDropProbPct}%</strong></div>
          ${ff.shieldBreakProbPct != null ? `<div class="kpi-tile"><span>Shield Break %</span><strong class="txt-info">${ff.shieldBreakProbPct}%</strong></div>` : ''}
          <div class="kpi-tile"><span>Avg Kills</span><strong>${ff.avgTotalKills} / ${bO.modelsAlive}</strong></div>
          <div class="kpi-tile"><span>Effective / Total DMG</span><strong>${ff.avgEffectiveDamage} / ${ff.avgTotalDamage}</strong></div>
          <div class="kpi-tile" title="Damage dealt beyond the target's total remaining HP"><span>⚠️ Overkill Wasted</span><strong class="${ff.avgOverkill > 4 ? 'txt-danger' : ''}">${ff.avgOverkill} DMG</strong></div>
        </div>
        <div class="ff-contrib-list" style="margin-top:10px;">
          ${ff.perSquad.map((sq, i) => `
            <div class="funnel-row">
              <span class="funnel-lbl"><strong>#${i + 1} ${esc(sq.name)}</strong> <small class="muted">(${sq.minerals} Min)</small></span>
              <div class="funnel-track"><div class="funnel-fill" style="width:${Math.min(100, Math.round(sq.sharePct))}%;background:${i === 0 ? '#38bdf8' : (i === 1 ? '#facc15' : (i === 2 ? '#c084fc' : '#22c55e'))}"></div></div>
              <span class="ff-contrib-stat"><strong>${sq.avgDamage}</strong> dmg (${sq.sharePct}%) · ${sq.avgKills} slain · ${sq.finishPct}% finisher</span>
            </div>
          `).join('')}
        </div>
        ${objFlip ? `
          <div class="obj-flip-card" style="margin-top:12px;">
            <div class="inline-controls" style="justify-content:space-between;flex-wrap:wrap;gap:8px;margin-bottom:6px;">
              <strong>🎯 Sticky Objective Flip Calculator (Part 8.9.1)</strong>
              <div class="inline-controls">
                <label style="font-size:12px;">Your Supply within 3": <input type="number" id="inpObjFlipSup" class="input-xs" min="0" max="12" value="${appState.objFlipSupply}" /></label>
                <label class="chk-inline" style="font-size:12px;" title="Checked: Enemy holds Sticky Marker (ties stay Enemy). Unchecked: You already hold Sticky Marker (ties stay Yours)."><input type="checkbox" id="chkObjFlipSticky" ${appState.objFlipSticky ? 'checked' : ''} /> Enemy holds Sticky (ties stay Enemy)</label>
              </div>
            </div>
            <div class="muted" style="font-size:11.5px;margin-bottom:8px;line-height:1.4;">💡 <strong>How Sticky Markers work:</strong> In Phase 4 Scoring, compare total <em>Current Supply</em> of models within <strong>3"</strong> of a Mission Marker. Ties <strong>never</strong> flip control — shoot enemies first to drop their Dynamic Supply, then walk onto the 3" ring!</div>
            <div class="kpi-strip">
              <div class="kpi-tile"><span>${appState.objFlipSticky ? '🎯 Flip / Steal Odds' : '🛡️ Hold Marker Odds'}</span><strong class="${objFlip.stealProbPct >= 70 ? 'txt-good' : (objFlip.stealProbPct >= 40 ? 'txt-accent' : 'txt-danger')}">${objFlip.stealProbPct}%</strong><small>With ${objFlip.attackerBoardSupply} Supply within 3" (${appState.objFlipSticky ? 'must beat enemy' : 'ties stay yours'})</small></div>
              <div class="kpi-tile"><span>Enemy Supply Erosion</span><strong>${objFlip.defSupBefore} → ${objFlip.avgDefSupAfter} Sup</strong><small>-${objFlip.avgSupplyEroded} avg eroded (${objFlip.supplyDropProbPct}% drop)</small></div>
              <div class="kpi-tile"><span>Recommended Supply</span><strong>${objFlip.minSupplyFor75} Sup</strong><small>Needed within 3" for ≥75% ${appState.objFlipSticky ? 'Flip' : 'Hold'}!</small></div>
            </div>
          </div>` : ''}
      `;
      const oSup = rootEl.querySelector('#inpObjFlipSup');
      if (oSup) oSup.addEventListener('change', () => {
        const raw = Number(oSup.value);
        appState.objFlipSupply = Number.isFinite(raw) ? Math.max(0, Math.min(12, Math.round(raw))) : 1;
        renderActiveDeck(uA, uB, aO, bO);
      });
      const oStk = rootEl.querySelector('#chkObjFlipSticky');
      if (oStk) oStk.addEventListener('change', () => { appState.objFlipSticky = oStk.checked; renderActiveDeck(uA, uB, aO, bO); });
      rootEl.querySelectorAll('[data-ff-unit]').forEach((el) => el.addEventListener('change', () => {
        appState.focusExtraIds[Number(el.dataset.ffUnit)] = el.value;
        renderActiveDeck(uA, uB, aO, bO);
      }));
      rootEl.querySelectorAll('[data-ff-mode]').forEach((el) => el.addEventListener('change', () => {
        appState.focusExtraModes[Number(el.dataset.ffMode)] = el.value;
        renderActiveDeck(uA, uB, aO, bO);
      }));
      rootEl.querySelectorAll('[data-ff-size]').forEach((el) => el.addEventListener('change', () => {
        appState.focusExtraSizes[Number(el.dataset.ffSize)] = el.value;
        renderActiveDeck(uA, uB, aO, bO);
      }));
    } else if (appState.deckTab === 'compare') {
      const rootEl = document.getElementById('buildCompareRoot');
      const pin = appState.pinnedBuild;
      rootEl.innerHTML = `
        <div class="inline-controls" style="margin-bottom:10px;">
          <button type="button" id="btnPinBuild" class="btn btn-sm btn-primary">📌 Pin Current Attacker Build</button>
          ${pin ? '<button type="button" id="btnClearPin" class="btn btn-sm">Clear Pin</button>' : ''}
        </div>
        ${!pin ? '<p class="muted">Click <strong>📌 Pin Current Attacker Build</strong>, then toggle Upgrades, Small/Large size, or Buffs on the active attacker to compare exact Damage, Wipe %, and Mineral Efficiency side-by-side!</p>' : `
        <div class="table-scroll" tabindex="0" role="region" aria-label="Attacker build comparison">
          <table class="audit-table">
            <thead><tr><th>Metric</th><th>Pinned: ${esc(pin.label)}</th><th>Live: ${esc(uA.name)} (${aO.upgrades.length ? aO.upgrades.join(', ') : 'Base'})</th><th>Delta</th></tr></thead>
            <tbody>
              <tr><td>Mineral Cost</td><td>${pin.cost} Min</td><td>${getUnitMineralsForOpts(uA, aO)} Min</td><td>${getUnitMineralsForOpts(uA, aO) - pin.cost >= 0 ? '+' : ''}${getUnitMineralsForOpts(uA, aO) - pin.cost}</td></tr>
              <tr><td>Expected Damage</td><td>${pin.sim.avgDamage}</td><td><strong>${lastSim.avgDamage}</strong></td><td><strong>${(lastSim.avgDamage - pin.sim.avgDamage) >= 0 ? '+' : ''}${(lastSim.avgDamage - pin.sim.avgDamage).toFixed(2)}</strong></td></tr>
              <tr><td>Avg Models Slain</td><td>${pin.sim.avgKills}</td><td><strong>${lastSim.avgKills}</strong></td><td>${(lastSim.avgKills - pin.sim.avgKills) >= 0 ? '+' : ''}${(lastSim.avgKills - pin.sim.avgKills).toFixed(2)}</td></tr>
              <tr><td>Full Wipe %</td><td>${Math.round(pin.sim.wipeProb * 100)}%</td><td><strong>${Math.round(lastSim.wipeProb * 100)}%</strong></td><td>${Math.round((lastSim.wipeProb - pin.sim.wipeProb) * 100)}%</td></tr>
            </tbody>
          </table>
        </div>`}
      `;
      rootEl.querySelector('#btnPinBuild').addEventListener('click', () => {
        appState.pinnedBuild = {
          label: `${uA.name} (${aO.upgrades.length ? aO.upgrades.join(', ') : 'Base'})`,
          cost: getUnitMineralsForOpts(uA, aO),
          sim: { ...lastSim },
        };
        renderActiveDeck(uA, uB, aO, bO);
      });
      const clr = rootEl.querySelector('#btnClearPin');
      if (clr) clr.addEventListener('click', () => { appState.pinnedBuild = null; renderActiveDeck(uA, uB, aO, bO); });
    } else if (appState.deckTab === 'attrition') {
      const rows = E.runAttritionForecast(uA, uB, simMode, opts, 3);
      document.getElementById('attritionRoot').innerHTML = `
        <div class="table-scroll" tabindex="0" role="region" aria-label="Attrition forecast">
          <table class="audit-table">
            <thead><tr><th>Round</th><th>Cumulative Avg DMG</th><th>Avg Target Models Left</th><th>Avg Target Supply Left</th><th>Cumulative Wipe %</th></tr></thead>
            <tbody>
              ${rows.map((r) => `
                <tr>
                  <td><strong>Round ${r.round}</strong></td>
                  <td>${r.avgCumulativeDamage}</td>
                  <td>${r.avgModelsRemaining} / ${bO.modelsAlive}</td>
                  <td>${r.avgSupplyRemaining}</td>
                  <td><strong>${Math.round(r.wipeProb * 100)}%</strong></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    } else if (appState.deckTab === 'roi') {
      const roi = E.runResourceRoi(uA, uB, simMode, opts);
      document.getElementById('roiRoot').innerHTML = `
        <p class="muted" style="margin-top:0;">Baseline: <strong>${roi.baseline.avgDamage} DMG</strong> (${Math.round(roi.baseline.wipeProb * 100)}% Wipe). Positive delta = more offensive damage; negative delta = damage prevented by defensive buff.</p>
        <div class="table-scroll" tabindex="0" role="region" aria-label="Resource ROI breakdown">
          <table class="audit-table">
            <thead><tr><th>Side</th><th>Buff / Ability / Upgrade</th><th>Cost</th><th>New Avg DMG</th><th>Δ Damage</th><th>Δ Wipe %</th></tr></thead>
            <tbody>
              ${roi.rows.map((r) => `
                <tr>
                  <td><span class="tag-pill">${r.side === 'offense' ? '⚔️ Offense' : '🛡️ Defense'}</span></td>
                  <td><strong>${esc(r.label)}</strong></td>
                  <td>${esc(r.cost)}</td>
                  <td>${r.avgDamage}</td>
                  <td class="${r.deltaDmg > 0 ? 'txt-good' : (r.deltaDmg < 0 ? 'txt-info' : '')}"><strong>${r.deltaDmg >= 0 ? '+' : ''}${r.deltaDmg}</strong></td>
                  <td>${r.deltaWipe >= 0 ? '+' : ''}${r.deltaWipe}%</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    } else if (appState.deckTab === 'charge') {
      const rootEl = document.getElementById('chargeRoot');
      const effSpd = E.getEffectiveSpeed ? E.getEffectiveSpeed(uA, aO, aO.modelsAlive) : (Number(uA.stats && uA.stats.speed) || 0);
      const isSieged = Boolean(aO && aO.siegeMode);
      const isImmobile = isSieged || effSpd <= 0;
      const isFly = E.isFlyingUnit && E.isFlyingUnit(uA);
      const defIsFly = E.isFlyingUnit && E.isFlyingUnit(uB);
      if (isImmobile || isFly || defIsFly) {
        rootEl.innerHTML = `
          <div class="beginner-helper-strip" style="margin:0;">
            <div>🚫 <strong>${esc(uA.name)} cannot declare a Charge${defIsFly && !isFly && !isImmobile ? ` against ${esc(uB.name)}` : ''}</strong> — ${isFly ? 'FLYING units can never Charge, be Charged, or suffer IMPACT hits (Part 11).' : (defIsFly ? `${esc(uB.name)} is a FLYING unit — Ground units can never Charge or Engage FLYING targets (Part 11).` : (isSieged ? 'Deployed in <strong>SIEGE MODE</strong> (immobile — pack into Tank Mode to move or Charge).' : 'Immobile structure / unit (Speed: <code>-</code>) cannot move or Charge (Part 5.1).'))}</div>
          </div>
        `;
      } else {
        const isSolo = aO.modelsAlive === 1 && uA.stats.speedSingle && uA.stats.speedSingle !== uA.stats.speed;
        const hasMetabolic = Boolean(uA.id === 'zergling' && aO.metabolicBoost);
        const spd = effSpd;
        const res = E.computeChargeOdds(spd, appState.chargeDist, appState.chargeMode);
        const table = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map((d) => ({ d, r: E.computeChargeOdds(spd, d, appState.chargeMode) }));
        rootEl.innerHTML = `
          <div class="beginner-mech-strip" style="margin-bottom:10px;">
            <div>
              <strong>⚡ How Charging Works:</strong>
              <span>Formula is <code>Unit Speed + 1D6 + 1" Engagement Range</code> (no Line of Sight needed!). <strong>Zealots / Zerglings</strong> roll <code>2D6 keep highest</code>; <strong>Swarm Raptors</strong> add <code>+2" Leap</code>. Landing a Charge triggers free <strong>IMPACT</strong> hits before melee!</span>
            </div>
            <button type="button" class="btn btn-xs" id="btnChargeLearnRules">🎓 Charge &amp; Melee Rules</button>
          </div>
          <div class="inline-controls" style="margin-bottom:10px;flex-wrap:wrap;">
            <span><strong>${esc(uA.name)}</strong> Speed: <strong>${spd}"</strong>${isSolo ? ' <span class="tag-pill">⚡ Solo-Model Speed!</span>' : ` (Card: ${esc(uA.stats.speedRaw)})`}${hasMetabolic ? ' <span class="tag-pill">Winged Speedling (+2")</span>' : ''}</span>
            <label>Distance: <input type="number" id="chgDistInp" class="input-xs" min="2" max="18" value="${appState.chargeDist}" />"</label>
            <select id="chgModeSel" class="input-sm">
              <option value="d6" ${appState.chargeMode === 'd6' ? 'selected' : ''}>Standard Charge (Speed + 1D6 + 1" ER)</option>
              <option value="2d6-high" ${appState.chargeMode === '2d6-high' ? 'selected' : ''}>Zealot Charge (Speed + 2D6 keep highest + 1" ER)</option>
              <option value="leap" ${appState.chargeMode === 'leap' ? 'selected' : ''}>Raptor Leap (Speed + 1D6 + 2" + 1" ER)</option>
            </select>
            <span class="console-outcome-pill">${Math.round(res.prob * 100)}% Success (Need ${Math.max(1, res.neededRoll)}+ · Avg Reach ${res.avgReach}")</span>
          </div>
          <div class="charge-pills">
            ${table.map((row) => `<div class="charge-pill ${row.d === appState.chargeDist ? 'active' : ''}"><span>${row.d}"</span><strong>${Math.round(row.r.prob * 100)}%</strong></div>`).join('')}
          </div>
        `;
        rootEl.querySelector('#chgDistInp').addEventListener('change', (e) => { appState.chargeDist = Number(e.target.value) || 8; renderActiveDeck(uA, uB, aO, bO); });
        rootEl.querySelector('#chgModeSel').addEventListener('change', (e) => { appState.chargeMode = e.target.value; renderActiveDeck(uA, uB, aO, bO); });
        const chLearn = rootEl.querySelector('#btnChargeLearnRules');
        if (chLearn) chLearn.addEventListener('click', () => openNewcomerModal('phases'));
      }
    }
  }

  function drawProbChart(uA, uB, aO, bO) {
    const canvas = document.getElementById('probChartCanvas');
    if (!canvas || !lastSim) return;
    const E = root.SCTMG_ENGINE;
    const rawA = findUnit(appState.unitAId);
    const rawB = findUnit(appState.unitBId);
    const active = getActiveCombatants(
      rawA, rawB,
      { ...appState.aOpts, modelsAlive: getUnitModelsForOpts(rawA, appState.aOpts) },
      { ...appState.bOpts, modelsAlive: getUnitModelsForOpts(rawB, appState.bOpts) }
    );
    const att = uA || active.atkUnit;
    const def = uB || active.defUnit;
    const attO = aO || active.atkOpts;
    const defO = bO || active.defOpts;
    const kc = (E && E.computeKillCurve)
      ? E.computeKillCurve(att, def, effectiveSimMode(), {
          attackerOpts: attO, defenderOpts: defO, distance: appState.distance,
          templateHits: appState.templateHits, overrides: appState.overrides,
        }, 1200)
      : null;

    const c = canvas.getContext('2d');
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.max(320, Math.round(rect.width || 620));
    canvas.height = 220;
    const W = canvas.width;
    const H = canvas.height;
    c.clearRect(0, 0, W, H);

    const dist = appState.chartMetric === 'damage' ? lastSim.dmgDist : lastSim.killsDist;
    const trimmed = dist.length > 26 ? dist.slice(0, 26) : dist;
    const maxP = Math.max(0.05, ...trimmed.map((d) => d.prob));
    const padL = 36, padB = 28, padT = 20, padR = 12;
    const bw = Math.max(8, (W - padL - padR) / Math.max(1, trimmed.length) - 4);
    const supBefore = (E && def) ? E.getCurrentSupply(def, defO.modelsAlive) : 1;

    const isLight = typeof document !== 'undefined' && document.documentElement.getAttribute('data-theme') === 'light';
    const axisCol = isLight ? '#334155' : '#94a3b8';
    const valCol = isLight ? '#0f172a' : '#e2e8f0';

    trimmed.forEach((row, i) => {
      const x = padL + i * ((W - padL - padR) / Math.max(1, trimmed.length)) + 2;
      const bh = (row.prob / maxP) * (H - padT - padB);
      const y = H - padB - bh;
      let fillCol = isLight ? '#0284c7' : '#38bdf8';
      if (appState.chartMetric !== 'damage') {
        const rem = Math.max(0, defO.modelsAlive - row.val);
        const supAfter = (E && def) ? E.getCurrentSupply(def, rem) : supBefore;
        if (rem <= 0) fillCol = isLight ? '#e11d48' : '#f43f5e';
        else if (supAfter < supBefore) fillCol = isLight ? '#d97706' : '#f59e0b';
        else fillCol = isLight ? '#ca8a04' : '#facc15';
      }
      c.fillStyle = fillCol;
      c.beginPath();
      c.roundRect(x, y, bw, bh, [4, 4, 0, 0]);
      c.fill();
      c.fillStyle = axisCol;
      c.font = '700 10px monospace';
      c.textAlign = 'center';
      c.fillText(String(row.val), x + bw * 0.5, H - 10);
      if (row.prob >= 0.05) {
        c.fillStyle = valCol;
        c.fillText(`${Math.round(row.prob * 100)}%`, x + bw * 0.5, y - 4);
      }
    });

    const pills = document.getElementById('thresholdPills');
    if (pills) {
      const p1Plus = lastSim.killsDist.filter((d) => d.val >= 1).reduce((a, b) => a + b.prob, 0);
      pills.innerHTML = `
        <span class="tag-pill">P(≥1 Slain): <strong>${Math.round(p1Plus * 100)}%</strong></span>
        ${kc ? `<span class="tag-pill kc-pill-supply">📉 Supply Drop: <strong>${kc.pSupplyDropPct}%</strong></span>` : ''}
        ${kc && kc.pShieldBreakPct != null ? `<span class="tag-pill kc-pill-shield">💠 Shield Break: <strong>${kc.pShieldBreakPct}%</strong></span>` : ''}
        ${kc ? `<span class="tag-pill">💀 ≥50% Squad Slain: <strong>${kc.pHalfOrMorePct}%</strong></span>` : ''}
        <span class="tag-pill kc-pill-wipe">☠️ Full Wipe: <strong>${Math.round(lastSim.wipeProb * 100)}%</strong></span>
        <span class="tag-pill">Median DMG: <strong>${lastSim.medianDamage}</strong> · P90: <strong>${lastSim.p90Damage}</strong></span>
      `;
    }

    const bpHost = document.getElementById('killCurveBreakpoints');
    if (bpHost && kc) {
      const cumBins = kc.bins.filter((b) => b.kills >= 1 && b.cumAtLeastPct >= 2).slice(0, 10);
      bpHost.innerHTML = `
        <div class="beginner-mech-strip" style="margin-bottom:8px;">
          <div>
            <strong>📈 Reading the Chart &amp; Breakpoints:</strong>
            <span>Each bar shows how likely that exact outcome is across 8,000 simulated rolls. <strong class="txt-accent">Amber bars</strong> drop enemy Dynamic Supply (helping you steal Sticky Objectives!); <strong class="txt-danger">Red bars</strong> wipe the squad! The table below shows how moving closer or claiming Size 3+ High Ground changes the odds.</span>
          </div>
        </div>
        <div class="kc-legend muted" style="font-size:11.5px;margin-bottom:8px;">
          Chart Key: <span class="kc-key-slain">■</span> Models Slain · <span class="kc-key-supply">■</span> Triggers Supply Drop · <span class="kc-key-wipe">■</span> Full Squad Wipe
        </div>
        ${cumBins.length ? `
          <div class="kc-cum-strip">
            ${cumBins.map((b) => `
              <div class="kc-bin-pill ${b.wipesSquad ? 'kc-wipe' : (b.causesSupplyDrop ? 'kc-supply' : '')}" title="Exact ${b.probPct}% for ${b.kills} slain · Supply left: ${b.supplyAfter}">
                <span>≥${b.kills} Slain</span>
                <strong>${b.cumAtLeastPct}%</strong>
                ${b.wipesSquad ? '<small>WIPE</small>' : (b.causesSupplyDrop ? `<small>Sup→${b.supplyAfter}</small>` : '')}
              </div>
            `).join('')}
          </div>` : ''}
        <div class="table-scroll" style="margin-top:10px;">
          <table class="audit-table">
            <thead><tr><th>Range / Terrain Breakpoint</th><th>Avg DMG</th><th>Avg Slain</th><th>📉 Supply Drop %</th><th>☠️ Full Wipe %</th></tr></thead>
            <tbody>
              ${kc.breakpoints.map((bp) => `
                <tr>
                  <td><strong>${esc(bp.label)}</strong></td>
                  <td><strong>${bp.avgDamage}</strong></td>
                  <td>${bp.avgKills} / ${defO.modelsAlive}</td>
                  <td><strong>${bp.pSupplyDropPct}%</strong></td>
                  <td><strong>${bp.pWipePct}%</strong></td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      `;
    }
  }

  function openModal(id, initialFocus, opener = document.activeElement) {
    const el = document.getElementById(id);
    if (!el) return;
    if (!el.classList.contains('open')) {
      modalOpeners.set(el, opener);
      el.classList.add('open');
      el.querySelector('.modal-body')?.scrollTo(0, 0);
    }
    (initialFocus || el.querySelector(`[data-close-modal="${id}"]`))?.focus({ preventScroll: true });
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (!el || !el.classList.contains('open')) return;
    let trigger = modalOpeners.get(el);
    modalOpeners.delete(el);
    el.classList.remove('open');
    if (id === 'unitPickerModal' && unitPickerTrigger) {
      const { openPicker, tablePick, hudUnit } = unitPickerTrigger.dataset;
      const selector = hudUnit ? `[data-hud-unit="${hudUnit}"]`
        : (tablePick ? `[data-table-pick="${tablePick}"]` : `.unit-selector-row [data-open-picker="${openPicker}"]`);
      trigger = unitPickerTrigger.isConnected ? unitPickerTrigger : document.querySelector(selector);
      unitPickerTrigger = null;
    }
    const closedMenu = trigger?.closest('details:not([open])');
    if (closedMenu) trigger = closedMenu.querySelector(':scope > summary');
    if (trigger?.isConnected) trigger.focus({ preventScroll: true });
  }

  function keepModalFocus(event, modal) {
    const controls = [...modal.querySelectorAll('a[href], button, input, select, textarea, summary, [tabindex]')].filter((el) => {
      if (el.tabIndex < 0 || el.matches(':disabled') || !el.getClientRects().length || getComputedStyle(el).visibility === 'hidden') return false;
      const collapsed = el.closest('details:not([open])');
      return !collapsed || collapsed.querySelector(':scope > summary')?.contains(el);
    });
    const first = controls[0];
    const last = controls.at(-1);
    const active = document.activeElement;
    if (!modal.contains(active) || active === (event.shiftKey ? first : last)) {
      event.preventDefault();
      (event.shiftKey ? last : first)?.focus();
    }
  }

  function openRetailerModal(slug) {
    const prod = root.SCTMG_PRICES && root.SCTMG_PRICES.getProductBySlug(slug);
    if (!prod) return;
    document.getElementById('retailerModalTitle').textContent = `💰 ${prod.name} (${prod.sku || 'StarCraft TMG'})`;
    document.getElementById('retailerModalBody').innerHTML = `
      <div class="price-hero-row" style="margin-bottom:12px;">
        <span class="price-best">$${prod.price.toFixed(2)}</span>
        <span class="price-msrp">MSRP $${prod.msrp.toFixed(2)}</span>
        ${prod.pctOff ? `<span class="discount-badge">-${prod.pctOff}% vs MSRP</span>` : ''}
        <a href="${esc(prod.url)}" target="_blank" rel="noopener" class="btn btn-sm btn-primary">Open on ThriftHammer ↗</a>
      </div>
      <div class="table-scroll" tabindex="0" role="region" aria-label="Retailer price comparison">
        <table class="audit-table">
          <thead><tr><th>Retailer</th><th>Price</th><th>Discount</th><th>Stock Status</th></tr></thead>
          <tbody>
            ${(prod.retailers || []).map((r) => `
              <tr>
                <td><strong>${esc(r.retailer)}</strong></td>
                <td><strong>$${r.price.toFixed(2)}</strong></td>
                <td>${esc(r.discount)}</td>
                <td class="${r.inStock ? 'stock-in' : 'stock-out'}">${esc(r.stockLabel)}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
      <p class="muted" style="font-size:12px;margin-top:10px;">Prices auto-synced from <a href="https://thrifthammer.com/products/?category=starcraft" target="_blank" rel="noopener">ThriftHammer.com</a> (${esc(root.SCTMG_PRICES.LAST_UPDATED)}).</p>
    `;
    openModal('retailerModal');
  }

  function openRulesModal(initialQuery) {
    const R = root.SCTMG_RULES || { RULE_SECTIONS: [], KEYWORDS_GLOSSARY: [] };
    const body = document.getElementById('rulesModalBody');
    const q = String(initialQuery || '');
    const renderBody = (query, activeTab) => {
      const lq = query.toLowerCase();
      const kws = (R.KEYWORDS_GLOSSARY || []).filter((k) => !lq || k.term.toLowerCase().includes(lq) || k.definition.toLowerCase().includes(lq));
      const ov = appState.overrides;
      body.innerHTML = `
        <div class="inline-controls" style="margin-bottom:12px;justify-content:space-between;flex-wrap:wrap;">
          <div class="tab-strip">
            <button type="button" class="tab-btn ${activeTab === 'keywords' ? 'active' : ''}" data-rm-tab="keywords">🏷️ 76 Official Keywords (${kws.length})</button>
            <button type="button" class="tab-btn ${activeTab === 'rulebook' ? 'active' : ''}" data-rm-tab="rulebook">📘 Official Rulebook (${(R.RULE_SECTIONS || []).length} Parts)</button>
            <button type="button" class="tab-btn ${activeTab === 'overrides' ? 'active' : ''}" data-rm-tab="overrides">⚡ Day-0 Rule Overrides</button>
          </div>
          <input type="search" id="rmSearch" class="input-sm" placeholder="Search keyword or rule..." value="${esc(query)}" />
        </div>
        ${activeTab === 'keywords' ? `
          <div class="kw-glossary-list">
            ${kws.map((k) => `<div class="kw-entry"><strong>${esc(k.term)}</strong><p>${esc(k.definition)}</p></div>`).join('') || '<p class="muted">No matching keyword.</p>'}
          </div>` : (
          activeTab === 'rulebook' ? `
            <div class="kw-glossary-list">
              ${(R.RULE_SECTIONS || []).map((sec) => `
                <details class="rule-details" ${lq ? 'open' : ''}>
                  <summary><strong>${esc(sec.title)}</strong></summary>
                  ${(sec.items || []).map((it) => `
                    <div class="rule-item">
                      <h4>${esc(it.title)}</h4>
                      ${it.text ? `<p>${esc(it.text)}</p>` : ''}
                      ${(it.subItems || []).map((s) => `<div class="rule-sub"><strong>${esc(s.title)}:</strong> ${esc(s.text)}</div>`).join('')}
                    </div>
                  `).join('')}
                </details>
              `).join('')}
            </div>` : `
            <div class="overrides-list">
              <p class="muted">If Archon Studio drops a brand-new mid-tournament balance FAQ before the next Command Center sync, flip any combat rule dial below for instant recalculation:</p>
              ${[
                ['evadeBlocksSurge', 'Eligible Evade rolls can cancel Surge / Critical Hit dice (Official FAQ)'],
                ['highGroundGrantsEvade', 'HIGH GROUND (Size 3+) grants Evade vs Ranged Attacks from lower elevation'],
                ['engagedRangedGrantsEvade', 'Engaged targets gain Evade vs Ranged Attacks'],
                ['indirectNoLosGrantsEvade', 'INDIRECT FIRE without Line of Sight grants target Evade'],
                ['hiddenImmuneToImpact', 'HIDDEN units are immune to IMPACT charge hits'],
              ].map(([k, lbl]) => `
                <label class="tactical-item"><input type="checkbox" data-ov-key="${k}" ${ov[k] ? 'checked' : ''} /> <span>${lbl}</span></label>
              `).join('')}
              <button type="button" id="btnResetOv" class="btn btn-sm" style="margin-top:10px;">↺ Reset to Official Rules</button>
            </div>`)}
      `;
      body.querySelectorAll('[data-rm-tab]').forEach((b) => b.addEventListener('click', () => renderBody(body.querySelector('#rmSearch').value, b.dataset.rmTab)));
      const sr = body.querySelector('#rmSearch');
      if (sr) sr.addEventListener('input', () => { renderBody(sr.value, activeTab); const s2 = body.querySelector('#rmSearch'); if (s2) { s2.focus(); s2.setSelectionRange(sr.value.length, sr.value.length); } });
      body.querySelectorAll('[data-ov-key]').forEach((cb) => cb.addEventListener('change', () => {
        appState.overrides[cb.dataset.ovKey] = cb.checked;
        try { localStorage.setItem(OVERRIDES_KEY, JSON.stringify(appState.overrides)); } catch { /* ignore */ }
        recomputeAndRender(false);
      }));
      const rst = body.querySelector('#btnResetOv');
      if (rst) rst.addEventListener('click', () => {
        appState.overrides = { ...root.SCTMG_ENGINE.DEFAULT_OVERRIDES };
        try { localStorage.removeItem(OVERRIDES_KEY); } catch { /* ignore */ }
        recomputeAndRender(false);
        renderBody('', 'overrides');
      });
    };
    renderBody(q, 'keywords');
    openModal('rulesModal');
  }

  function exportProfileBackup(storage, opts) {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const excludePhotos = Boolean(opts && opts.excludePhotos);
    const data = {};
    if (store) {
      for (let i = 0; i < store.length; i++) {
        const k = store.key(i);
        if (!k || !k.startsWith('sctmg_')) continue;
        if (k === 'sctmg_live_cache_v1') continue; // never bloat profile with live Firestore cache
        if (excludePhotos && k === PHOTOS_KEY) continue;
        data[k] = store.getItem(k);
      }
    }
    return {
      schema: 'sctmg-profile-backup-v2',
      exportedAt: new Date().toISOString(),
      keyCount: Object.keys(data).length,
      data,
    };
  }

  function encodeTransferCode(backupObj) {
    const json = JSON.stringify(backupObj);
    try {
      const b64 = (typeof btoa === 'function')
        ? btoa(unescape(encodeURIComponent(json)))
        : Buffer.from(json, 'utf8').toString('base64');
      return 'SCTMG-BK1-' + b64.replace(/=+$/, '');
    } catch {
      return json;
    }
  }

  function decodeTransferCode(rawStr) {
    const s = String(rawStr || '').trim();
    if (!s) return null;
    try {
      let json = s;
      if (s.startsWith('SCTMG-BK1-')) {
        const b64 = s.slice(10);
        json = (typeof atob === 'function')
          ? decodeURIComponent(escape(atob(b64)))
          : Buffer.from(b64, 'base64').toString('utf8');
      }
      const parsed = JSON.parse(json);
      if (!parsed || typeof parsed !== 'object') return null;
      // Support both v2 envelope ({ schema, data }) and v1 flat ({ sctmg_...: ... })
      const dataMap = (parsed.data && typeof parsed.data === 'object') ? parsed.data : parsed;
      const clean = {};
      for (const [k, v] of Object.entries(dataMap)) {
        if (k.startsWith('sctmg_') && typeof v === 'string') clean[k] = v;
      }
      return Object.keys(clean).length ? clean : null;
    } catch {
      return null;
    }
  }

  function importProfileBackup(rawStr, storage) {
    const store = storage || (typeof localStorage !== 'undefined' ? localStorage : null);
    const clean = decodeTransferCode(rawStr);
    if (!clean || !store) return { ok: false, restoredKeys: 0 };
    let count = 0;
    for (const [k, v] of Object.entries(clean)) {
      store.setItem(k, v);
      count++;
    }
    return { ok: true, restoredKeys: count };
  }

  function summarizeProfileStore() {
    const readCount = (k) => {
      try {
        const raw = localStorage.getItem(k);
        if (!raw) return 0;
        const p = JSON.parse(raw);
        return Array.isArray(p) ? p.length : Object.keys(p || {}).length;
      } catch { return 0; }
    };
    return {
      armies: readCount('sctmg_saved_armies_v1'),
      owned: readCount('sctmg_owned_boxes_v1'),
      matches: readCount('sctmg_match_history_v1'),
      missions: readCount('sctmg_custom_missions_v1'),
      matchups: readCount(SAVED_MATCHUPS_KEY),
      painted: readCount('sctmg_paint_progress_v1'),
    };
  }

  function getMatchupShareUrl() {
    const link = new URL(window.location.protocol === 'file:' ? LIVE_APP_URL : window.location.href);
    link.search = '';
    link.hash = '';
    link.searchParams.set('v', appState.view);
    link.searchParams.set('match', SHARE.encode(appState, makeCleanUnitOpts(), root.SCTMG_ENGINE.DEFAULT_OVERRIDES,
      lastBattleVersions ?? matchupDataVersions()));
    return link.href;
  }

  function openShareModal(customTitle, customUrl, seedCode) {
    const versions = lastBattleVersions ?? matchupDataVersions();
    const shareUrl = customUrl || getMatchupShareUrl();
    const prof = summarizeProfileStore();
    document.getElementById('shareModalTitle').textContent = customTitle || '📱 Tabletop QR Share & Full Profile Transfer';
    const qrTooLong = Boolean(root.SCTMG_QR && root.SCTMG_QR.exceedsCapacity && root.SCTMG_QR.exceedsCapacity(shareUrl));
    const qrHtml = qrTooLong
      ? `<div class="muted" style="width:190px;padding:12px;text-align:center;font-size:12px;line-height:1.45;">This link is too long for a QR code. Use <strong>Copy Link</strong>${seedCode ? ' or <strong>Copy Army Seed</strong>' : ''}.</div>`
      : (root.SCTMG_QR ? root.SCTMG_QR.renderSvg(shareUrl, 190) : '');
    document.getElementById('shareModalBody').innerHTML = `
      <div class="share-qr-layout">
        <div class="qr-card">${qrHtml}</div>
        <div class="share-info">
          <label class="field-lbl" for="shareUrlBox">${customUrl ? 'Shareable URL' : 'Repeatable matchup link'}</label>
          <input type="text" id="shareUrlBox" class="input-full" readonly value="${esc(shareUrl)}" />
          ${customUrl ? '' : `<p class="muted">Restores squad sizes, upgrades, field conditions, rule overrides, and the dice seed. The same versions reproduce the battle rolls and main Arena odds.</p>
            <p class="share-match-meta">Seed <b>${appState.rollSeed}</b> · Rules v${versions.rules ?? '?'} · Units v${versions.units ?? '?'} · Cards v${versions.cards ?? '?'}</p>`}
          <div class="inline-controls" style="margin-top:8px;">
            <button type="button" id="btnCopyShareUrl" class="btn btn-sm btn-primary">📋 Copy Link</button>
            ${seedCode ? `<button type="button" id="btnCopySeedOnly" class="btn btn-sm">🔑 Copy Army Seed</button>` : ''}
          </div>
          ${seedCode ? `<div style="margin-top:8px;"><label class="field-lbl">Portable Army Seed Code</label><textarea class="input-full" rows="2" readonly>${esc(seedCode)}</textarea></div>` : ''}
          <hr class="sep" />
          <label class="field-lbl">☁️ Full Profile Backup &amp; PC ↔ Phone Transfer</label>
          <div class="profile-summary-pills" style="margin-bottom:8px;">
            <span class="tag-pill">🛡️ ${prof.armies} Armies</span>
            <span class="tag-pill">📦 ${prof.owned} Owned Boxes</span>
            <span class="tag-pill">🏆 ${prof.matches} Matches</span>
            <span class="tag-pill">🎨 ${prof.painted} Hobby Logs</span>
            <span class="tag-pill">⭐ ${prof.matchups} Matchups</span>
            <span class="tag-pill">🗺️ ${prof.missions} Custom Missions</span>
          </div>
          <div class="inline-controls" style="flex-wrap:wrap;">
            <button type="button" id="btnExportBackup" class="btn btn-sm btn-primary">⬇️ Download .JSON Backup</button>
            <label class="btn btn-sm">⬆️ Restore .JSON <input type="file" id="inpRestoreBackup" accept=".json" hidden /></label>
            <button type="button" id="btnCopyTransferCode" class="btn btn-sm" title="Copy a compact PC-to-Phone transfer code (includes all armies, owned boxes, paint progress, history &amp; settings)">📲 Copy Transfer Code</button>
          </div>
          <div class="inline-controls" style="margin-top:8px;">
            <input type="text" id="inpTransferCode" class="input-sm" style="flex:1;" placeholder="Paste SCTMG-BK1-... transfer code from your PC or Phone..." />
            <button type="button" id="btnApplyTransferCode" class="btn btn-sm btn-primary">📥 Restore Code</button>
          </div>
        </div>
      </div>
    `;
    document.getElementById('btnCopyShareUrl').addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(shareUrl);
        toast('Share link copied.');
      } catch {
        const input = document.getElementById('shareUrlBox');
        input.focus();
        input.select();
        toast('Copy the selected link.');
      }
    });
    const cs = document.getElementById('btnCopySeedOnly');
    if (cs) cs.addEventListener('click', () => {
      if (navigator.clipboard) navigator.clipboard.writeText(seedCode).catch(() => {});
      toast('🔑 Army Seed copied!');
    });
    document.getElementById('btnExportBackup').addEventListener('click', () => {
      const dump = exportProfileBackup(localStorage, { excludePhotos: false });
      const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `starcraft-tmg-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      toast(`📦 Downloaded full profile backup (${dump.keyCount} data stores)!`);
    });
    document.getElementById('btnCopyTransferCode').addEventListener('click', () => {
      const dump = exportProfileBackup(localStorage, { excludePhotos: true });
      const code = encodeTransferCode(dump);
      if (navigator.clipboard) navigator.clipboard.writeText(code).catch(() => {});
      const box = document.getElementById('inpTransferCode');
      if (box) box.value = code;
      toast(`📲 Copied PC↔Phone Transfer Code (${dump.keyCount} stores · ${code.length} chars)!`);
    });
    document.getElementById('btnApplyTransferCode').addEventListener('click', () => {
      const box = document.getElementById('inpTransferCode');
      const res = importProfileBackup(box ? box.value : '', localStorage);
      if (res.ok) {
        toast(`✅ Restored ${res.restoredKeys} profile stores! Reloading...`);
        setTimeout(() => window.location.reload(), 650);
      } else {
        toast('⚠️ Invalid transfer code — paste a full SCTMG-BK1-... code or backup JSON.');
      }
    });
    document.getElementById('inpRestoreBackup').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        const res = importProfileBackup(r.result, localStorage);
        if (res.ok) {
          toast(`✅ Restored ${res.restoredKeys} profile stores! Reloading...`);
          setTimeout(() => window.location.reload(), 650);
        } else {
          toast('⚠️ Invalid backup JSON.');
        }
      };
      r.readAsText(f);
    });
    openModal('shareModal');
  }

  const TOUR_STEPS = [
    { view: 'arena', selector: '.arena-card', title: '1 / 7 · HD-2D Koprulu Battlefield Arena', text: 'Watch all 59 unique StarCraft TMG units fight in real time with weapon-matched VFX (Gauss bursts, Siege artillery blasts, Psi Blades, Psionic Storm, Acid Spit & Flamethrowers), proportional official base sizes, and live Three-Pool D6 + Surge dice rolls!' },
    { view: 'arena', selector: '#arenaPhaseSwitcher', title: '2 / 7 · 7 Combat Modes & Engagement Distance', text: 'Test Full Duels, Assault-only gunfights, Close Combat brawls, Assault → Charge (+ IMPACT) → Combat, or Shoot to Wipe. Drag the Distance slider to auto-check Burst Fire, Long Range (-1 Hit), and Hidden (4")!' },
    { view: 'arena', selector: '.matchup-grid', title: '3 / 7 · Official Unit Cards, Base Sizes & ThriftHammer Prices', text: 'Pick any Terran, Zerg, or Protoss unit, inspect its official Archon Studio Base Size (32mm–150mm), toggle Small/Large squad sizes, equip Card Upgrades, flip Siege Mode / High Ground / Burrowed, and see live US street prices & multi-retailer deals from ThriftHammer.com!' },
    { view: 'arena', selector: '#analyticsDeckTabs', title: '4 / 7 · 9-Tab Deep-Dive Mathhammer Analytics', text: 'Switch across D6 & Surge face strips, 8,000-trial probability charts, Three-Pool Funnel & Dynamic Supply drop, 7-Profile Target Benchmarks, 2–3v1 Focus Fire, Upgrade Comparisons, 3-Round Attrition, Resource ROI, and Charge Odds!' },
    { view: 'army', selector: '#armyBuilderRoot', title: '5 / 7 · Command Center Army Builder & Starter Optimizer', text: 'Muster legal StarCraft TMG forces with Minerals, 10% Vespene Gas, Faction + Tactical Cards, and 5 Army Slots (Hero/Core/Elite/Support/Air). See exact ThriftHammer buy cost AND how much a Faction Starter Set saves you!' },
    { view: 'map', selector: '#tacticalMapRoot', title: '6 / 7 · Tools of War: Maps, Deployments & Missions', text: 'Browse all 14 official Missions, 14 Deployment Maps, and 59 approved Battlefield Maps, or design custom 36"×36" / 54"×36" / 72"×36" layouts with High Ground, Grass, Creep Tumors, 3" Control Rings, 6" Zone of Influence & Inch Ruler!' },
    { view: 'scoreboard', selector: '#scoreboardRoot', title: '7 / 7 · Live 4-Phase Game-Day Scoreboard & Phone Sync', text: 'Play real tabletop games step-by-step across all 4 official phases (Movement, Assault, Combat, Scoring & Cleanup), track Dynamic Supply Pool, First-to-Pass initiative, Sticky Mission Markers, Organised Play Priority, Three-Pool Dice Tray, and QR Phone-to-Phone Sync!' },
  ];

  let tourIdx = -1;

  function renderTourStep() {
    const ov = document.getElementById('tourOverlay');
    if (!ov) return;
    if (tourIdx < 0 || tourIdx >= TOUR_STEPS.length) {
      ov.hidden = true;
      ov.innerHTML = '';
      document.querySelectorAll('.tour-highlight').forEach((el) => el.classList.remove('tour-highlight'));
      return;
    }
    const step = TOUR_STEPS[tourIdx];
    switchView(step.view);
    document.querySelectorAll('.tour-highlight').forEach((el) => el.classList.remove('tour-highlight'));
    setTimeout(() => {
      const target = document.querySelector(step.selector);
      if (target) {
        target.classList.add('tour-highlight');
        target.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
      ov.hidden = false;
      ov.innerHTML = `
        <div class="tour-card">
          <div class="tour-head">
            <strong>${esc(step.title)}</strong>
            <button type="button" class="btn btn-xs" id="btnTourClose">✕</button>
          </div>
          <p class="tour-text">${esc(step.text)}</p>
          <div class="tour-footer">
            <button type="button" class="btn btn-sm" id="btnTourPrev" ${tourIdx === 0 ? 'disabled' : ''}>← Back</button>
            <button type="button" class="btn btn-sm btn-primary" id="btnTourNext">${tourIdx === TOUR_STEPS.length - 1 ? '✅ Finish Tour!' : 'Next →'}</button>
          </div>
        </div>
      `;
      ov.querySelector('#btnTourClose').addEventListener('click', () => { tourIdx = -1; renderTourStep(); });
      ov.querySelector('#btnTourPrev').addEventListener('click', () => { tourIdx = Math.max(0, tourIdx - 1); renderTourStep(); });
      ov.querySelector('#btnTourNext').addEventListener('click', () => {
        if (tourIdx >= TOUR_STEPS.length - 1) tourIdx = -1; else tourIdx++;
        renderTourStep();
      });
    }, 80);
  }

  let unitPickerTrigger = null;

  function openUnitPickerModal(side, trigger) {
    const titleEl = document.getElementById('unitPickerTitle');
    const body = document.getElementById('unitPickerBody');
    if (!body) return;
    unitPickerTrigger = trigger;
    titleEl.textContent = `HD-2D Roster · Unit ${side}`;
    const isA = side === 'A';
    const curId = isA ? appState.unitAId : appState.unitBId;
    const curOpts = isA ? appState.aOpts : appState.bOpts;
    const roster = getUnits();
    const roles = [...new Set(roster.map((u) => u.unitType))].sort();
    const normalize = (value) => value.toLowerCase().replace(/['’]/g, '').replace(/[-–—()\s]+/g, ' ').trim();
    let faction = '';

    body.innerHTML = `
      <div class="picker-toolbar">
        <div class="picker-fields">
          <input type="search" id="pickerSearchInp" class="input-sm" aria-label="Search units by name or tag" placeholder="Name or tag" />
          <select class="input-sm" id="pickerRole" aria-label="Unit type">
            <option value="">All unit types</option>
            ${roles.map((role) => `<option value="${esc(role)}">${esc(role)}</option>`).join('')}
          </select>
        </div>
        <div class="tab-strip" role="group" aria-label="Faction">
          ${['', 'Terran', 'Zerg', 'Protoss'].map((f) => `<button type="button" class="tab-btn ${f ? '' : 'active'}" data-pk-fac="${f}" aria-pressed="${!f}">${f || 'All'}</button>`).join('')}
        </div>
        <span class="picker-count muted" role="status"></span>
      </div>
      <div class="visual-picker-grid"></div>
    `;

    const search = body.querySelector('#pickerSearchInp');
    const role = body.querySelector('#pickerRole');
    const grid = body.querySelector('.visual-picker-grid');
    const count = body.querySelector('.picker-count');
    const factionButtons = body.querySelectorAll('[data-pk-fac]');
    const renderResults = () => {
      const query = normalize(search.value);
      const matches = roster.filter((u) =>
        (!faction || u.faction === faction)
        && (!role.value || u.unitType === role.value)
        && [u.name, ...(u.tags || [])].some((term) => normalize(term).includes(query)));
      count.textContent = `${matches.length} of ${roster.length} units`;
      grid.innerHTML = matches.map((u) => {
        const selected = u.id === curId;
        const opts = selected ? curOpts : undefined;
        const model = root.SCTMG_MODELS?.getModelMeta(u, opts);
        const spr = root.SCTMG_MODELS?.getSpritePath(u, opts);
        const fac = esc(u.faction.toLowerCase());
        const pr = root.SCTMG_PRICES?.getUnitPrice(u.id, u.small.models);
        return `
          <article class="roster-result ${selected ? 'tile-selected' : ''}">
          <button type="button" class="visual-unit-tile faction-border-${fac}" data-pk-pick="${esc(u.id)}" ${selected ? 'aria-current="true"' : ''}>
            <span class="vut-sprite-box">${spr ? `<img src="${esc(spr)}" alt="" loading="lazy" decoding="async" />` : '<span class="unit-art-missing">Art pending</span>'}</span>
            <span class="vut-info">
              <span class="vut-name">${esc(u.name)}</span>
              <span class="vut-meta">
                <span class="faction-pill faction-${fac}">${esc(u.faction)}</span>
                <span class="tag-pill">${esc(u.unitType)}</span>
                <span class="base-size-pill">${esc(model?.baseMm || '32mm')}</span>
                ${model?.variantLabel ? `<span class="tag-pill">${esc(model.variantLabel)}</span>` : ''}
              </span>
              <span class="vut-stats">${u.small.cost}&nbsp;Min · ${u.small.models}m · ARM&nbsp;${esc(u.stats.armorRaw)} · HP&nbsp;${u.stats.hp}</span>
              ${pr ? `<span class="vut-price">$${pr.price.toFixed(2)} <span class="muted">(${pr.pctOff}% off)</span></span>` : ''}
            </span>
          </button>
          ${renderUnitReferences(u)}
          </article>
        `;
      }).join('') || '<p class="muted">No units match these filters.</p>';
      grid.scrollTop = 0;
    };
    search.addEventListener('input', renderResults);
    role.addEventListener('change', renderResults);
    factionButtons.forEach((btn) => btn.addEventListener('click', () => {
      faction = btn.dataset.pkFac;
      factionButtons.forEach((other) => {
        const active = other === btn;
        other.classList.toggle('active', active);
        other.setAttribute('aria-pressed', String(active));
      });
      renderResults();
    }));
    grid.addEventListener('click', (event) => {
      const tile = event.target.closest('[data-pk-pick]');
      if (!tile) return;
      const picked = tile.dataset.pkPick;
      selectUnitForSide(side, picked);
      closeModal('unitPickerModal');
      if (picked !== curId) toast(`✅ Deployed ${findUnit(picked).name} as Unit ${side}!`);
    });
    renderResults();
    openModal('unitPickerModal');
  }

  function openCounterFinderModal() {
    const uA = findUnit(appState.unitAId);
    const uB = findUnit(appState.unitBId);
    const bAtk = appState.firstStrike === 'B';
    const defUnit = bAtk ? uA : uB;
    const defOptsRaw = bAtk ? appState.aOpts : appState.bOpts;
    const loadSide = bAtk ? 'B' : 'A';
    const titleEl = document.getElementById('counterFinderTitle');
    const body = document.getElementById('counterFinderBody');
    if (!defUnit || !body || !root.SCTMG_ENGINE) return;
    if (titleEl) titleEl.textContent = `🎯 Best Counters vs ${defUnit.name} (${defUnit.faction} · ${(defUnit.tags || []).join(', ')})`;

    let facFilter = 'All';
    let sortMode = 'eff'; // eff | dmg | wipe

    const renderCounters = () => {
      const pool = getUnits().filter((u) => facFilter === 'All' || u.faction === facFilter);
      const dModels = getUnitModelsForOpts(defUnit, defOptsRaw);
      const rows = root.SCTMG_ENGINE.findBestCounters(defUnit, pool, effectiveSimMode(), {
        defenderOpts: { ...defOptsRaw, modelsAlive: dModels },
        distance: appState.distance,
        templateHits: appState.templateHits,
        overrides: appState.overrides,
      }, 30);
      if (sortMode === 'dmg') rows.sort((a, b) => b.avgDamage - a.avgDamage);
      else if (sortMode === 'wipe') rows.sort((a, b) => (b.wipeProb - a.wipeProb) || (b.avgDamage - a.avgDamage));
      const top = rows.slice(0, 12);

      body.innerHTML = `
        <div class="picker-toolbar" style="margin-bottom:10px;">
          <div class="tab-strip">
            ${['All', 'Terran', 'Zerg', 'Protoss'].map((f) => `<button type="button" class="tab-btn ${facFilter === f ? 'active' : ''}" data-cf-fac="${f}">${f === 'All' ? 'All Races' : f}</button>`).join('')}
          </div>
          <div class="tab-strip">
            <button type="button" class="tab-btn ${sortMode === 'eff' ? 'active' : ''}" data-cf-sort="eff">💎 Best per 100 Min</button>
            <button type="button" class="tab-btn ${sortMode === 'dmg' ? 'active' : ''}" data-cf-sort="dmg">💥 Highest Raw DMG</button>
            <button type="button" class="tab-btn ${sortMode === 'wipe' ? 'active' : ''}" data-cf-sort="wipe">☠️ Highest Wipe %</button>
          </div>
          <span class="muted" style="font-size:12px;">Simulated @ ${appState.distance}" (${effectiveSimMode()})</span>
        </div>
        <div class="table-scroll">
          <table class="audit-table">
            <thead><tr><th>#</th><th>Counter Unit</th><th>Minerals</th><th>Avg DMG</th><th>DMG / 100 Min</th><th>Wipe %</th><th>Surge Bypass</th><th>Box Price</th><th>Action</th></tr></thead>
            <tbody>
              ${top.map((r, i) => {
                const spr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getSpritePath(r.unit) : '';
                const pr = root.SCTMG_PRICES ? root.SCTMG_PRICES.getUnitPrice(r.unit.id, r.unit.small.models) : null;
                return `
                  <tr>
                    <td><strong>#${i + 1}</strong></td>
                    <td>
                      <div class="inline-controls">
                        ${spr ? `<img src="${esc(spr)}" alt="${esc(r.unit.name)}" class="mini-sprite-icon" loading="lazy" />` : ''}
                        <div>
                          <strong>${esc(r.unit.name)}</strong>
                          <div><span class="faction-pill faction-${r.unit.faction.toLowerCase()}">${esc(r.unit.faction)}</span> <span class="tag-pill">${esc(r.unit.unitType)}</span></div>
                        </div>
                      </div>
                    </td>
                    <td>💎 ${r.minerals}</td>
                    <td><strong>${r.avgDamage}</strong> <small class="muted">(${r.avgKills} slain)</small></td>
                    <td class="txt-good"><strong>${r.dmgPer100Min}</strong></td>
                    <td><strong>${Math.round(r.wipeProb * 100)}%</strong></td>
                    <td class="txt-accent">${r.surgeBypass > 0 ? `⚡ ${r.surgeBypass}` : '—'}</td>
                    <td>${pr ? `$${pr.price.toFixed(2)}` : '<span class="muted">—</span>'}</td>
                    <td><button type="button" class="btn btn-xs btn-primary" data-cf-load="${esc(r.unit.id)}">⚔️ Load Unit ${loadSide}</button></td>
                  </tr>
                `;
              }).join('') || '<tr><td colspan="9" class="muted">No units deal damage at this distance/mode. Try Full Duel or adjust Distance!</td></tr>'}
            </tbody>
          </table>
        </div>
      `;
      body.querySelectorAll('[data-cf-fac]').forEach((b) => b.addEventListener('click', () => { facFilter = b.dataset.cfFac; renderCounters(); }));
      body.querySelectorAll('[data-cf-sort]').forEach((b) => b.addEventListener('click', () => { sortMode = b.dataset.cfSort; renderCounters(); }));
      body.querySelectorAll('[data-cf-load]').forEach((b) => b.addEventListener('click', () => {
        const uid = b.dataset.cfLoad;
        closeModal('counterFinderModal');
        selectUnitForSide(loadSide, uid);
        recomputeAndRender(true);
        toast(`🎯 Loaded top counter ${findUnit(uid).name} vs ${defUnit.name}!`);
      }));
    };
    renderCounters();
    openModal('counterFinderModal');
  }

  function openBaseGuideModal(highlightBase) {
    const body = document.getElementById('baseGuideBody');
    if (!body) return;
    const M = root.SCTMG_MODELS;
    const units = getUnits();

    const groups = new Map();
    for (const u of units) {
      const b = M ? M.getBaseSize(u) : '32mm';
      if (!groups.has(b)) groups.set(b, []);
      groups.get(b).push(u);
    }

    const scaleDefs = [
      { key: '25mm', r: 12.5, label: '25mm', note: 'Scarabs, Drones, Roachlings' },
      { key: '32mm', r: 16, label: '32mm', note: 'Marines, Medics, Zerglings' },
      { key: '40mm', r: 20, label: '40mm', note: 'Heroes, Zealots, Adepts, Templars' },
      { key: '50mm', r: 25, label: '50mm', note: 'Marauders, Firebats, Roaches, Flight' },
      { key: '80mm', r: 40, label: '80mm', note: 'Goliaths, Stalkers, Queens, Ravagers' },
      { key: '100mm', r: 50, label: '100mm', note: 'Immortals' },
      { key: '150mm', r: 75, label: '150mm', note: 'Siege Tanks, Reavers' },
      { key: '40×100mm Oval', rx: 50, ry: 20, oval: true, label: '40×100mm', note: 'Hydralisks' },
    ];

    // Calculate active Army Builder magnet & base breakdown!
    let armyMagHtml = '';
    const activeArmy = root.SCTMG_ARMY_BUILDER && root.SCTMG_ARMY_BUILDER.getActiveArmy ? root.SCTMG_ARMY_BUILDER.getActiveArmy() : null;
    if (activeArmy && activeArmy.units && activeArmy.units.length) {
      const counts = new Map();
      let totalModels = 0;
      for (const row of activeArmy.units) {
        const u = findUnit(row.unitId);
        if (!u) continue;
        const tier = (row.size === 'large' && u.large) ? u.large : u.small;
        const m = Number(tier.models) || 1;
        const b = M ? M.getBaseSize(u) : '32mm';
        counts.set(b, (counts.get(b) || 0) + m);
        totalModels += m;
      }
      const slotsStr = [...counts.entries()].map(([k, v]) => `<span class="tag-pill">${v}× ${esc(k)}</span>`).join(' ');
      armyMagHtml = `
        <div class="beginner-helper-strip" style="margin-bottom:12px;">
          <div>
            🧲 <strong>Your Active Army ("${esc(activeArmy.name)}") Magnetizing List:</strong>
            <strong>${totalModels}</strong> models → needs <strong>${totalModels}× 5×2mm N52 magnets</strong> (1 per Archon Studio under-base slot; use 2× for 80–150mm heavy kits!).
          </div>
          <div class="inline-controls">${slotsStr}</div>
        </div>
      `;
    }

    // Build proportional SVG comparator (1mm = 0.72px)
    const sc = 0.72;
    let curX = 22;
    const svgShapes = scaleDefs.map((d) => {
      const w = d.oval ? d.rx * 2 * sc : d.r * 2 * sc;
      const cx = curX + w * 0.5;
      curX += w + 18;
      const hi = highlightBase && highlightBase.toLowerCase().includes(d.key.split(' ')[0].toLowerCase());
      const stroke = hi ? '#facc15' : '#38bdf8';
      const fill = hi ? 'rgba(250,204,21,0.2)' : 'rgba(56,189,248,0.14)';
      const shape = d.oval
        ? `<ellipse cx="${cx.toFixed(1)}" cy="68" rx="${(d.rx * sc).toFixed(1)}" ry="${(d.ry * sc).toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="${hi ? 2.6 : 1.6}" />`
        : `<circle cx="${cx.toFixed(1)}" cy="68" r="${(d.r * sc).toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="${hi ? 2.6 : 1.6}" />`;
      return `${shape}<text x="${cx.toFixed(1)}" y="138" text-anchor="middle" fill="${hi ? '#facc15' : '#cbd5e1'}" font-size="11" font-family="monospace" font-weight="700">${d.label}</text>`;
    }).join('');
    const svgW = Math.ceil(curX + 12);

    const orderedKeys = ['25mm', '25mm Flight', '32mm', '40mm', '50mm', '50mm Flight', '40×100mm Oval', '80mm', '100mm', '150mm'];
    const allKeys = [...new Set([...orderedKeys.filter((k) => groups.has(k)), ...groups.keys()])];

    body.innerHTML = `
      ${armyMagHtml}
      <div class="base-svg-wrap">
        <div class="muted" style="font-size:11.5px;margin-bottom:6px;">
          📏 <strong>True-to-Scale Footprint Comparison</strong> (All StarCraft TMG ranges, Line of Sight &amp; <code>1" = 25.4mm</code> Engagement Range are measured base-to-base!)
        </div>
        <div style="overflow-x:auto;">
          <svg viewBox="0 0 ${svgW} 152" width="${svgW}" height="152" role="img" aria-label="True-to-scale StarCraft TMG Base Size Comparison">
            <line x1="22" y1="14" x2="${(22 + 25.4 * sc).toFixed(1)}" y2="14" stroke="#22c55e" stroke-width="3" />
            <text x="${(28 + 25.4 * sc).toFixed(1)}" y="18" fill="#4ade80" font-size="11" font-family="monospace" font-weight="700">1" (25.4mm) Engagement Range</text>
            ${svgShapes}
          </svg>
        </div>
      </div>
      <div class="base-groups-grid">
        ${allKeys.map((bk) => {
          const list = groups.get(bk) || [];
          const isHi = highlightBase && highlightBase.toLowerCase() === bk.toLowerCase();
          return `
            <div class="base-group-card ${isHi ? 'base-group-hi' : ''}">
              <div class="base-group-head">
                <strong>⭕ ${esc(bk)}</strong>
                <span class="tag-pill">${list.length} unit${list.length === 1 ? '' : 's'}</span>
              </div>
              <div class="base-unit-chips">
                ${list.map((u) => {
                  const spr = M ? M.getSpritePath(u) : '';
                  return `<button type="button" class="base-unit-chip" data-bg-pick="${esc(u.id)}" title="Click to load ${esc(u.name)} into Unit A">${spr ? `<img src="${esc(spr)}" alt="${esc(u.name)}" />` : ''}<span>${esc(u.name)}</span></button>`;
                }).join('')}
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
    body.querySelectorAll('[data-bg-pick]').forEach((b) => b.addEventListener('click', () => {
      const uid = b.dataset.bgPick;
      closeModal('baseGuideModal');
      selectUnitForSide('A', uid);
      switchView('arena');
      toast(`⭕ Loaded ${findUnit(uid).name} (${M ? M.getBaseSize(uid) : ''}) into Unit A!`);
    }));
    openModal('baseGuideModal');
  }

  function renderQuickDuelStrip() {
    const quickHost = document.getElementById('quickDuelPills');
    if (!quickHost) return;
    const saved = Array.isArray(appState.savedMatchups) ? appState.savedMatchups : [];
    quickHost.innerHTML = QUICK_DUELS.map((q, i) => `<button type="button" class="preset-pill" data-qd="${i}">${q.label}</button>`).join('')
      + saved.map((sm) => `
          <span class="saved-preset-wrap">
            <button type="button" class="preset-pill preset-saved" data-sm-load="${esc(sm.id)}" title="Saved custom matchup (${esc(sm.mode)} @ ${sm.distance}&quot;)">⭐ ${esc(sm.label)}</button>
            <button type="button" class="saved-preset-del" data-sm-del="${esc(sm.id)}" title="Remove saved matchup" aria-label="Remove">×</button>
          </span>
        `).join('')
      + '<button type="button" id="btnRandomDuel" class="preset-pill preset-random">Random duel</button>'
      + '<button type="button" id="btnSaveMatchup" class="preset-pill preset-save" title="Save this matchup as a preset">Save preset</button>';

    quickHost.querySelectorAll('[data-qd]').forEach((b) => b.addEventListener('click', () => {
      const q = QUICK_DUELS[Number(b.dataset.qd)];
      appState.unitAId = q.a; appState.unitBId = q.b; appState.combatMode = q.mode;
      appState.firstStrike = 'A';
      appState.aOpts = makeCleanUnitOpts(q.aOpts);
      appState.bOpts = makeCleanUnitOpts();
      if (q.distance) appState.distance = q.distance;
      recomputeAndRender(true);
    }));
    quickHost.querySelectorAll('[data-sm-load]').forEach((b) => b.addEventListener('click', () => {
      const sm = (appState.savedMatchups || []).find((x) => x.id === b.dataset.smLoad);
      if (!sm) return;
      appState.unitAId = sm.a; appState.unitBId = sm.b; appState.combatMode = sm.mode || 'duel';
      appState.firstStrike = sm.firstStrike === 'B' ? 'B' : 'A';
      appState.distance = Number(sm.distance) || 10;
      appState.aOpts = makeCleanUnitOpts(sm.aOpts || {});
      appState.bOpts = makeCleanUnitOpts(sm.bOpts || {});
      if (!BEGINNER_COMBAT_MODES.includes(appState.combatMode) && appState.uiMode === 'beginner') {
        setUiMode('full', true);
      }
      recomputeAndRender(true);
      toast(`⭐ Loaded saved matchup: ${sm.label}`);
    }));
    quickHost.querySelectorAll('[data-sm-del]').forEach((b) => b.addEventListener('click', () => {
      appState.savedMatchups = (appState.savedMatchups || []).filter((x) => x.id !== b.dataset.smDel);
      try { localStorage.setItem(SAVED_MATCHUPS_KEY, JSON.stringify(appState.savedMatchups)); } catch { /* ignore */ }
      renderQuickDuelStrip();
    }));
    quickHost.querySelector('#btnRandomDuel').addEventListener('click', () => {
      const fighters = getUnits().filter((u) => (u.weapons || []).length > 0);
      const a = fighters[Math.floor(Math.random() * fighters.length)];
      const b = fighters[Math.floor(Math.random() * fighters.length)];
      appState.unitAId = a.id; appState.unitBId = b.id;
      appState.firstStrike = 'A';
      appState.aOpts = makeCleanUnitOpts();
      appState.bOpts = makeCleanUnitOpts();
      recomputeAndRender(true);
    });
    quickHost.querySelector('#btnSaveMatchup').addEventListener('click', () => {
      const uA = findUnit(appState.unitAId), uB = findUnit(appState.unitBId);
      const label = `${uA.name.split(' ')[0]} vs ${uB.name.split(' ')[0]}`;
      appState.savedMatchups = appState.savedMatchups || [];
      appState.savedMatchups.unshift({
        id: 'sm-' + Date.now(),
        label,
        a: appState.unitAId,
        b: appState.unitBId,
        mode: appState.combatMode,
        firstStrike: appState.firstStrike,
        distance: appState.distance,
        aOpts: { size: appState.aOpts.size, upgrades: [...(appState.aOpts.upgrades || [])], activeAbilities: [...(appState.aOpts.activeAbilities || [])], cardBoosts: [...(appState.aOpts.cardBoosts || [])], siegeMode: Boolean(appState.aOpts.siegeMode), metabolicBoost: Boolean(appState.aOpts.metabolicBoost), stimpack: Boolean(appState.aOpts.stimpack), highGround: Boolean(appState.aOpts.highGround), hidden: Boolean(appState.aOpts.hidden), burrowed: Boolean(appState.aOpts.burrowed), evadeGranted: Boolean(appState.aOpts.evadeGranted) },
        bOpts: { size: appState.bOpts.size, upgrades: [...(appState.bOpts.upgrades || [])], activeAbilities: [...(appState.bOpts.activeAbilities || [])], cardBoosts: [...(appState.bOpts.cardBoosts || [])], siegeMode: Boolean(appState.bOpts.siegeMode), metabolicBoost: Boolean(appState.bOpts.metabolicBoost), stimpack: Boolean(appState.bOpts.stimpack), highGround: Boolean(appState.bOpts.highGround), hidden: Boolean(appState.bOpts.hidden), burrowed: Boolean(appState.bOpts.burrowed), evadeGranted: Boolean(appState.bOpts.evadeGranted) },
      });
      if (appState.savedMatchups.length > 6) appState.savedMatchups = appState.savedMatchups.slice(0, 6);
      try { localStorage.setItem(SAVED_MATCHUPS_KEY, JSON.stringify(appState.savedMatchups)); } catch { /* ignore */ }
      renderQuickDuelStrip();
      toast(`⭐ Saved "${label}" to your quick matchup bar!`);
    });
  }

  function openNewcomerModal(initialTab, opener) {
    const body = document.getElementById('guideModalBody');
    const tab = (typeof initialTab === 'string' && initialTab) ? initialTab : 'overview';
    if (root.SCTMG_HOW_TO_PLAY && root.SCTMG_HOW_TO_PLAY.renderInto) {
      root.SCTMG_HOW_TO_PLAY.renderInto(body, tab, {
        onClose: () => closeModal('guideModal'),
        onStartTour: () => {
          closeModal('guideModal');
          tourIdx = 0;
          renderTourStep();
        },
        onOpenBaseGuide: () => {
          closeModal('guideModal');
          openBaseGuideModal('');
        },
        onOpenRules: (kw) => {
          closeModal('guideModal');
          openRulesModal(kw || '');
        },
        onLoadStarter: (fac) => {
          closeModal('guideModal');
          if (root.SCTMG_ARMY_BUILDER && root.SCTMG_ARMY_BUILDER.loadStarterByFaction) {
            root.SCTMG_ARMY_BUILDER.loadStarterByFaction(fac);
          }
          switchView('army');
        },
        onLaunchDuel: (idA, idB, mode, dist) => {
          closeModal('guideModal');
          appState.unitAId = idA || 'marine';
          appState.unitBId = idB || 'zergling';
          appState.combatMode = mode || 'duel';
          appState.firstStrike = 'A';
          appState.distance = dist != null ? dist : 10;
          appState.aOpts = makeCleanUnitOpts();
          appState.bOpts = makeCleanUnitOpts();
          switchView('arena');
          beginNewRoll();
        },
      });
    }
    openModal('guideModal', null, opener);
  }

  function switchView(viewName) {
    appState.view = viewName;
    document.documentElement.dataset.appView = viewName;
    document.querySelectorAll('.app-view-tab, .mob-nav-btn').forEach((b) => {
      const on = b.dataset.appView === viewName;
      b.classList.toggle('active', on);
      if (b.classList.contains('app-view-tab')) {
        b.setAttribute('aria-selected', String(on));
        b.tabIndex = on ? 0 : -1;
      }
      if (b.classList.contains('mob-nav-btn')) {
        if (on) b.setAttribute('aria-current', 'page');
        else b.removeAttribute('aria-current');
      }
    });
    document.querySelectorAll('.workspace-pane').forEach((p) => {
      p.classList.toggle('active', p.id === viewName + 'Workspace');
    });
    const arenaCmd = document.getElementById('arenaCommandRow');
    if (arenaCmd) arenaCmd.style.display = viewName === 'arena' ? '' : 'none';
    if (viewName === 'arena' && root.SCTMG_ARENA) setTimeout(() => root.SCTMG_ARENA.resize(), 40);
    if (viewName === 'map' && root.SCTMG_TACTICAL_MAP) root.SCTMG_TACTICAL_MAP.render();
    if (viewName === 'table') {
      const firstRollerMount = root.SCTMG_FAST_ROLLER?.setTableHost(document.getElementById('tableRollHost'));
      renderTableMatchup(firstRollerMount && !root.SCTMG_TABLE_ROLL_LOG.read().manual);
      renderTableRollJournal();
    } else {
      root.SCTMG_FAST_ROLLER?.setTableHost(null);
    }
  }

  function renderTableMatchup(loadInitialDefender = false) {
    const host = document.getElementById('tableMatchup');
    if (!host) return;
    const uA = findUnit(appState.unitAId);
    const uB = findUnit(appState.unitBId);
    if (!uA || !uB) return;
    const active = getActiveCombatants(uA, uB, appState.aOpts, appState.bOpts);
    const loadDefender = () => {
      root.SCTMG_FAST_ROLLER?.loadPhysicalDefender(active.defUnit, getUnitModelsForOpts(active.defUnit, active.defOpts));
    };
    const renderSide = (side, unit, opts) => {
      const portrait = root.SCTMG_MODELS?.getSpritePath(unit, opts);
      const models = getUnitModelsForOpts(unit, opts);
      return `<article class="table-unit">
        <button type="button" class="table-unit-picker" data-table-pick="${side}" aria-label="Choose ${side === active.atkSide ? 'attacker' : 'defender'}. Current unit: ${esc(unit.name)}">
          ${portrait ? `<img src="${esc(portrait)}" alt="" />` : '<span class="table-art-missing">Art pending</span>'}
          <span><small>${side === active.atkSide ? 'Attacker' : 'Defender'}</small>
          <strong>${esc(unit.name)}</strong><small>${models} ${models === 1 ? 'model' : 'models'} · Armour ${esc(unit.stats.armorRaw)} · ${unit.stats.hp} HP</small></span>
        </button>
        ${renderUnitReferences(unit)}
      </article>`;
    };
    const warning = matchupVersionNotice();
    host.innerHTML = `
      ${warning ? `<p class="matchup-notice" role="status">${esc(warning)}</p>` : ''}
      <div class="table-matchup">${renderSide('A', uA, appState.aOpts)}${renderSide('B', uB, appState.bOpts)}</div>
      <div class="table-actions">
        <button type="button" class="btn btn-sm" id="btnTableSwap">Swap attacker</button>
        <label class="table-distance">Distance (in.) <input type="number" min="1" max="24" step="any" inputmode="decimal" value="${appState.distance}" id="tableDistance" class="input-xs" /></label>
        <button type="button" class="btn btn-sm" id="btnTableShare">Share matchup</button>
        <button type="button" class="btn btn-sm btn-primary" id="btnTableUseDefender">Use ${esc(active.defUnit.name)} in roll helper</button>
      </div>
      <p class="muted table-hint">Roll dice at the table, then enter hits and saves below to calculate damage and models lost.</p>
    `;
    host.querySelectorAll('[data-table-pick]').forEach((btn) => btn.addEventListener('click', () => {
      openUnitPickerModal(btn.dataset.tablePick, btn);
    }));
    host.querySelector('#btnTableSwap').addEventListener('click', () => {
      appState.firstStrike = active.defSide;
      recomputeAndRender(false);
      host.querySelector('#btnTableSwap')?.focus();
    });
    host.querySelector('#btnTableShare').addEventListener('click', () => openShareModal());
    host.querySelector('#tableDistance').addEventListener('change', (event) => {
      const value = Number(event.currentTarget.value);
      appState.distance = value > 0 ? Math.min(24, Math.max(1, Math.round(value * 10) / 10)) : appState.distance;
      event.currentTarget.value = String(appState.distance);
      recomputeAndRender(false, { preserveTableInputs: true });
    });
    host.querySelector('#btnTableUseDefender').addEventListener('click', () => {
      loadDefender();
      document.getElementById('rrHits')?.focus();
    });
    if (loadInitialDefender) loadDefender();
  }

  let deferredPwaPrompt = null;
  let wakeLockSentinel = null;

  function syncVoiceButtonUi() {
    const vBtn = document.getElementById('btnArenaVoiceToggle');
    if (!vBtn || !root.SCTMG_SFX) return;
    const on = root.SCTMG_SFX.isVoiceEnabled();
    vBtn.textContent = on ? 'Voice on' : 'Voice off';
    vBtn.setAttribute('aria-pressed', String(on));
    vBtn.classList.toggle('btn-primary', on);
  }

  function openVoicePackModal() {
    const body = document.getElementById('voicePackBody');
    const S = root.SCTMG_SFX;
    if (!body || !S) return;
    let activeRace = 'Terran';

    const renderPack = () => {
      const slots = S.listCustomVoiceSlots();
      const customCount = Object.keys(slots).length;
      const profile = S.VOICE_LINES[activeRace] || S.VOICE_LINES.Terran;
      const sysVoices = S.getAvailableSystemVoices ? S.getAvailableSystemVoices() : [];
      const curVoicePref = S.getPreferredVoice ? S.getPreferredVoice(activeRace) : '';
      const recSupported = S.canRecordAudio && S.canRecordAudio();
      body.innerHTML = `
        <div class="beginner-helper-strip" style="margin-bottom:12px;">
          <div>
            🎙️ <strong>Race Voice Announcer &amp; Bring-Your-Own StarCraft Audio:</strong> Enjoy upgraded sci-fi faction comms (radio squelch <strong>Adjutant</strong>, sub-bass <strong>Overmind</strong>, harmonic <strong>Executor</strong>), OR load your own authentic StarCraft / SC2 audio clips privately in your browser (via <b>📁 Import .mp3/.wav/.ogg</b> or 1-click <b>● Rec</b> while playing the sound from your game)!
          </div>
          <div class="inline-controls">
            <button type="button" id="btnVpToggleVoice" class="btn btn-sm ${S.isVoiceEnabled() ? 'btn-primary' : ''}">${S.isVoiceEnabled() ? '🎙️ Voice Announcer: ON' : '🔇 Voice Announcer: OFF'}</button>
            <label class="btn btn-sm btn-primary" title="Select multiple StarCraft .mp3/.wav/.ogg files at once — auto-matches by filename (e.g. Terran_Supply.mp3, Protoss_Pylons.wav)!">
              📂 Bulk Auto-Import <input type="file" id="inpVpBulk" accept="audio/*" multiple hidden />
            </label>
            ${customCount > 0 ? '<button type="button" id="btnVpClearAll" class="btn btn-xs btn-danger">🗑️ Clear All (' + customCount + ')</button>' : ''}
          </div>
        </div>

        <div class="inline-controls" style="justify-content:space-between;margin-bottom:10px;flex-wrap:wrap;">
          <div class="tab-strip">
            ${['Terran', 'Zerg', 'Protoss'].map((f) => {
              const cnt = S.VOICE_EVENTS.filter((ev) => slots[`${f}::${ev.key}`]).length;
              return `<button type="button" class="tab-btn ${activeRace === f ? 'active' : ''}" data-vp-race="${f}">${f} (${cnt}/${S.VOICE_EVENTS.length} Custom)</button>`;
            }).join('')}
          </div>
          <div class="inline-controls">
            <span class="tag-pill">Persona: <strong>${esc(profile.voiceName)}</strong></span>
            ${sysVoices.length ? `
              <select id="selVpSysVoice" class="input-sm" aria-label="Fallback System Voice for ${esc(activeRace)}" style="max-width:200px;">
                <option value="">Auto (${esc(activeRace)} Best)</option>
                ${sysVoices.map((v) => `<option value="${esc(v.name)}" ${curVoicePref === v.name ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}
              </select>` : ''}
          </div>
        </div>

        <div class="voice-slot-grid">
          ${S.VOICE_EVENTS.map((ev) => {
            const sk = S.slotKey(activeRace, ev.key);
            const custom = slots[sk];
            const isRec = S.isRecordingSlot && S.isRecordingSlot(activeRace, ev.key);
            const fallbackLine = (profile.lines && profile.lines[ev.key]) || '';
            return `
              <div class="voice-slot-row ${custom ? 'voice-slot-custom' : ''}">
                <div>
                  <strong>${ev.icon} ${esc(ev.label)}</strong>
                  <div class="muted" style="font-size:11.5px;">
                    ${custom ? `🎵 Custom Audio: <b>${esc(custom.fileName)}</b>` : `🗣️ Built-in Comms: "${esc(fallbackLine)}"`}
                  </div>
                </div>
                <div class="inline-controls">
                  <button type="button" class="btn btn-xs btn-primary" data-vp-test="${esc(activeRace)}|${esc(ev.key)}">▶ Test</button>
                  <label class="btn btn-xs">📁 Import <input type="file" accept="audio/*" data-vp-upload="${esc(activeRace)}|${esc(ev.key)}" hidden /></label>
                  ${recSupported ? `<button type="button" class="btn btn-xs ${isRec ? 'btn-danger' : ''}" data-vp-rec="${esc(activeRace)}|${esc(ev.key)}" title="Capture a clip directly from your mic/speakers (up to 8s) — great for recording lines straight from StarCraft II!">${isRec ? '■ Stop' : '● Rec'}</button>` : ''}
                  ${custom ? `<button type="button" class="btn btn-xs btn-danger" data-vp-del="${esc(activeRace)}|${esc(ev.key)}" title="Revert to built-in voice">✕</button>` : ''}
                </div>
              </div>
            `;
          }).join('')}
        </div>

        <details class="beginner-mods-drawer" style="margin-top:12px;">
          <summary>📖 How to Import Your Own Authentic StarCraft / StarCraft II Sounds (2 Quick Ways)</summary>
          <div class="muted" style="font-size:12px;margin-top:6px;line-height:1.5;">
            <div><strong>Method 1 — File Import (Best Quality):</strong> Drop any local <code>.mp3</code>, <code>.wav</code>, or <code>.ogg</code> StarCraft voice clips using <b>📁 Import</b> (per slot) or <b>📂 Bulk Auto-Import</b> (select a whole folder of clips named e.g. <code>Protoss_Pylons.mp3</code>, <code>Zerg_Overlords.ogg</code>, <code>Terran_Victory.wav</code>).</div>
            <div style="margin-top:4px;"><strong>Method 2 — 1-Click Live Capture (No File Extraction Needed):</strong> Click <b>● Rec</b> on any slot, play the voice line from your copy of StarCraft / StarCraft II, then click <b>■ Stop</b>! Your clip is saved privately in your browser's offline IndexedDB storage and never uploaded anywhere.</div>
          </div>
        </details>
      `;

      const tog = body.querySelector('#btnVpToggleVoice');
      if (tog) tog.addEventListener('click', () => {
        S.setVoiceEnabled(!S.isVoiceEnabled());
        syncVoiceButtonUi();
        renderPack();
        if (S.isVoiceEnabled()) S.speakRaceVoice(activeRace, 'battle_start', true);
      });
      const clr = body.querySelector('#btnVpClearAll');
      if (clr) clr.addEventListener('click', async () => {
        await S.clearCustomVoicePack();
        renderPack();
        toast('🗑️ Cleared custom audio pack (reverted to built-in voices).');
      });
      const bulk = body.querySelector('#inpVpBulk');
      if (bulk) bulk.addEventListener('change', async (e) => {
        const files = Array.from(e.target.files || []);
        let matched = 0;
        for (const f of files) {
          const hit = S.matchFilenameToSlot(f.name);
          if (hit) {
            await S.saveCustomVoiceClip(hit.faction, hit.eventKey, f);
            matched++;
          }
        }
        if (matched > 0) {
          S.setVoiceEnabled(true);
          syncVoiceButtonUi();
        }
        renderPack();
        toast(matched > 0
          ? `🎵 Auto-matched & saved ${matched} of ${files.length} StarCraft audio clips!`
          : `ℹ️ No filenames auto-matched (${files.length} files). Use 📁 Import on individual slots below!`);
      });
      body.querySelectorAll('[data-vp-race]').forEach((b) => b.addEventListener('click', () => {
        activeRace = b.dataset.vpRace;
        renderPack();
      }));
      const sv = body.querySelector('#selVpSysVoice');
      if (sv) sv.addEventListener('change', (e) => {
        if (S.setPreferredVoice) S.setPreferredVoice(activeRace, e.target.value);
        S.speakRaceVoice(activeRace, 'battle_start', true);
      });
      body.querySelectorAll('[data-vp-rec]').forEach((b) => b.addEventListener('click', async () => {
        const [fac, ev] = b.dataset.vpRec.split('|');
        if (S.isRecordingSlot && S.isRecordingSlot(fac, ev)) {
          S.stopRecordingSlot();
          return;
        }
        const res = await S.startRecordingSlot(fac, ev, (done) => {
          syncVoiceButtonUi();
          renderPack();
          if (done.ok) {
            S.speakRaceVoice(fac, ev, true);
            toast(`🎙️ Captured custom clip for ${fac} (${ev})!`);
          } else {
            toast(`⚠️ ${done.reason || 'Recording canceled'}`);
          }
        });
        if (res.ok) {
          renderPack();
          toast('🔴 Recording (up to 8s)... play your StarCraft sound and tap ■ Stop!');
        } else {
          toast(`⚠️ ${res.reason}`);
        }
      }));
      body.querySelectorAll('[data-vp-test]').forEach((b) => b.addEventListener('click', () => {
        const [f, ev] = b.dataset.vpTest.split('|');
        S.speakRaceVoice(f, ev, true);
      }));
      body.querySelectorAll('[data-vp-upload]').forEach((inp) => inp.addEventListener('change', async (e) => {
        const f = e.target.files && e.target.files[0];
        if (!f) return;
        const [fac, ev] = inp.dataset.vpUpload.split('|');
        await S.saveCustomVoiceClip(fac, ev, f);
        S.setVoiceEnabled(true);
        syncVoiceButtonUi();
        renderPack();
        S.speakRaceVoice(fac, ev, true);
        toast(`🎵 Imported "${f.name}" for ${fac} (${ev})!`);
      }));
      body.querySelectorAll('[data-vp-del]').forEach((b) => b.addEventListener('click', async () => {
        const [fac, ev] = b.dataset.vpDel.split('|');
        await S.deleteCustomVoiceClip(fac, ev);
        renderPack();
      }));
    };

    S.loadCustomVoicePack().then(renderPack).catch(renderPack);
    openModal('voicePackModal');
  }

  function buildMatchupCardSpec(uA, uB, aO, bO, sim, winRate, dist, mode) {
    const M = root.SCTMG_MODELS;
    const P = root.SCTMG_PRICES;
    const modelsA = aO && aO.modelsAlive ? aO.modelsAlive : (uA && uA.small ? uA.small.models : 1);
    const modelsB = bO && bO.modelsAlive ? bO.modelsAlive : (uB && uB.small ? uB.small.models : 1);
    const minA = uA ? getUnitMineralsForOpts(uA, aO || { size: 'small', upgrades: [] }) : 0;
    const minB = uB ? getUnitMineralsForOpts(uB, bO || { size: 'small', upgrades: [] }) : 0;
    const baseA = (M && uA) ? M.getBaseSize(uA, aO || {}) : '32mm';
    const baseB = (M && uB) ? M.getBaseSize(uB, bO || {}) : '32mm';
    const sprA = (M && uA) ? M.getSpritePath(uA, aO || {}) : '';
    const sprB = (M && uB) ? M.getSpritePath(uB, bO || {}) : '';
    const prA = (P && uA) ? P.getUnitPrice(uA.id, modelsA) : null;
    const prB = (P && uB) ? P.getUnitPrice(uB.id, modelsB) : null;
    const wipePct = sim ? Math.round((sim.wipeProb || 0) * 100) : 0;
    const surgeBypass = sim && sim.funnel ? sim.funnel.avgSurgeBypass : 0;
    const killsBins = (sim && Array.isArray(sim.killsDist) ? sim.killsDist : [])
      .slice(0, 10)
      .map((d) => ({ kills: d.val, probPct: Math.round((d.prob || 0) * 100) }));

    const collectStatuses = (o) => {
      const tags = [];
      if (!o) return tags;
      if (o.siegeMode) tags.push('SIEGE');
      if (o.highGround) tags.push('HIGH GROUND');
      if (o.hidden) tags.push('HIDDEN');
      if (o.burrowed) tags.push('BURROWED');
      if (o.metabolicBoost) tags.push('SPEEDLING');
      return tags;
    };

    const fmtCardPrice = (pr) => {
      if (!pr) return 'Wave 3/4 / Summon';
      const total = pr.totalPrice != null ? pr.totalPrice : pr.price;
      const prefix = pr.boxes > 1 ? `${pr.boxes}× ` : '';
      return `${prefix}$${total.toFixed(2)} (${pr.bestRetailer})`;
    };

    return {
      width: 1200,
      height: 630,
      title: 'STARCRAFT TMG · BATTLE ODDS CARD',
      mode: mode || 'duel',
      distance: Number(dist) || 10,
      attacker: {
        id: uA ? uA.id : '',
        name: uA ? uA.name : 'Unit A',
        faction: uA ? uA.faction : 'Terran',
        models: modelsA,
        minerals: minA,
        baseSize: baseA,
        spritePath: sprA,
        boxPriceText: fmtCardPrice(prA),
        upgrades: (aO && Array.isArray(aO.upgrades)) ? aO.upgrades : [],
        statuses: collectStatuses(aO),
      },
      defender: {
        id: uB ? uB.id : '',
        name: uB ? uB.name : 'Unit B',
        faction: uB ? uB.faction : 'Zerg',
        models: modelsB,
        minerals: minB,
        baseSize: baseB,
        spritePath: sprB,
        boxPriceText: fmtCardPrice(prB),
        upgrades: (bO && Array.isArray(bO.upgrades)) ? bO.upgrades : [],
        statuses: collectStatuses(bO),
      },
      kpis: {
        avgDamage: sim ? sim.avgDamage : 0,
        medianDamage: sim ? sim.medianDamage : 0,
        avgKills: sim ? sim.avgKills : 0,
        wipePct,
        surgeBypass,
        winRateAPct: winRate ? Math.round((winRate.winRateA || 0) * 100) : null,
        winRateBPct: winRate ? Math.round((winRate.winRateB || 0) * 100) : null,
      },
      killsBins,
      footerUrl: 'sil3ntazn.github.io/starcraft-tmg-dice-calculator · Prices via ThriftHammer.com',
    };
  }

  function loadSpriteImageSafe(path) {
    return new Promise((resolve) => {
      if (!path || typeof Image === 'undefined') { resolve(null); return; }
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = path;
    });
  }

  let cardExporting = false;

  async function exportMatchupCardPng() {
    if (cardExporting || !lastSim || typeof document === 'undefined') return;
    cardExporting = true;
    try {
    const uA = findUnit(appState.unitAId);
    const uB = findUnit(appState.unitBId);
    if (!uA || !uB) return;
    const aO = { ...appState.aOpts, modelsAlive: getUnitModelsForOpts(uA, appState.aOpts) };
    const bO = { ...appState.bOpts, modelsAlive: getUnitModelsForOpts(uB, appState.bOpts) };
    const act = getActiveCombatants(uA, uB, aO, bO);
    const wrForCard = (lastWinRate && act.bAtk)
      ? { ...lastWinRate, winRateA: lastWinRate.winRateB, winRateB: lastWinRate.winRateA }
      : lastWinRate;
    const spec = buildMatchupCardSpec(act.atkUnit, act.defUnit, act.atkOpts, act.defOpts, lastSim, wrForCard, appState.distance, appState.combatMode);

    const [imgA, imgB] = await Promise.all([
      loadSpriteImageSafe(spec.attacker.spritePath),
      loadSpriteImageSafe(spec.defender.spritePath),
    ]);

    const canvas = document.createElement('canvas');
    canvas.width = spec.width;
    canvas.height = spec.height;
    const c = canvas.getContext('2d');
    if (!c) return;

    const facColor = (f) => (f === 'Terran' ? '#38bdf8' : (f === 'Zerg' ? '#c084fc' : '#facc15'));
    const colA = facColor(spec.attacker.faction);
    const colB = facColor(spec.defender.faction);

    // 1. Background Koprulu gradient + subtle tactical grid
    const bg = c.createLinearGradient(0, 0, 1200, 630);
    bg.addColorStop(0, '#070d1c');
    bg.addColorStop(0.5, '#0c162c');
    bg.addColorStop(1, '#080e1e');
    c.fillStyle = bg;
    c.fillRect(0, 0, 1200, 630);

    c.strokeStyle = 'rgba(56, 189, 248, 0.06)';
    c.lineWidth = 1;
    for (let gx = 0; gx < 1200; gx += 48) { c.beginPath(); c.moveTo(gx, 0); c.lineTo(gx, 630); c.stroke(); }
    for (let gy = 0; gy < 630; gy += 48) { c.beginPath(); c.moveTo(0, gy); c.lineTo(1200, gy); c.stroke(); }

    // Outer frame border
    c.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    c.lineWidth = 3;
    c.strokeRect(14, 14, 1172, 602);

    // 2. Top Header Bar
    c.fillStyle = 'rgba(15, 23, 42, 0.85)';
    c.fillRect(16, 16, 1168, 56);
    c.fillStyle = '#f8fafc';
    c.font = '800 22px system-ui, Segoe UI, sans-serif';
    c.textAlign = 'left';
    c.fillText('⚔️ STARCRAFT TMG · BATTLE ODDS CARD', 36, 51);

    c.fillStyle = '#38bdf8';
    c.font = '700 15px monospace';
    c.textAlign = 'right';
    c.fillText(`MODE: ${String(spec.mode).toUpperCase()}  ·  RANGE: ${spec.distance}"  ·  8,000-TRIAL MONTE CARLO`, 1164, 50);

    // 3. Unit Side Panels (Attacker Left, Defender Right)
    const drawUnitPanel = (x, unitSpec, img, col, roleLabel) => {
      c.fillStyle = 'rgba(15, 23, 42, 0.82)';
      c.beginPath();
      c.roundRect(x, 88, 505, 224, 14);
      c.fill();
      c.strokeStyle = col;
      c.lineWidth = 2;
      c.stroke();

      // Sprite frame
      c.fillStyle = 'rgba(2, 6, 23, 0.72)';
      c.beginPath();
      c.roundRect(x + 16, 108, 174, 174, 12);
      c.fill();
      c.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      c.lineWidth = 1;
      c.stroke();

      if (img) {
        const scale = Math.min(156 / img.width, 156 / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        c.imageSmoothingEnabled = true;
        c.drawImage(img, x + 16 + (174 - dw) / 2, 108 + (174 - dh) / 2, dw, dh);
      } else {
        c.fillStyle = col;
        c.font = '800 36px system-ui, sans-serif';
        c.textAlign = 'center';
        c.fillText(unitSpec.faction.slice(0, 1), x + 103, 208);
      }

      // Text details
      const tx = x + 206;
      c.textAlign = 'left';
      c.fillStyle = col;
      c.font = '800 13px monospace';
      c.fillText(`${roleLabel} · ${unitSpec.faction.toUpperCase()}`, tx, 122);

      c.fillStyle = '#ffffff';
      c.font = '800 26px system-ui, Segoe UI, sans-serif';
      const trimName = unitSpec.name.length > 18 ? unitSpec.name.slice(0, 17) + '…' : unitSpec.name;
      c.fillText(trimName, tx, 154);

      c.fillStyle = '#cbd5e1';
      c.font = '700 15px monospace';
      c.fillText(`Squad: ${unitSpec.models}m  ·  💎 ${unitSpec.minerals} Min`, tx, 186);
      c.fillText(`Base: ⭕ ${unitSpec.baseSize}`, tx, 212);

      c.fillStyle = '#4ade80';
      c.font = '700 14px system-ui, sans-serif';
      c.fillText(`💰 ${unitSpec.boxPriceText}`, tx, 242);

      const extraNotes = [
        ...(unitSpec.upgrades || []),
        ...((unitSpec.statuses || []).map((st) => `[${st}]`)),
      ];
      if (extraNotes.length) {
        c.fillStyle = '#facc15';
        c.font = '600 13px system-ui, sans-serif';
        const upgTxt = extraNotes.join(' · ');
        c.fillText(upgTxt.length > 36 ? upgTxt.slice(0, 35) + '…' : upgTxt, tx, 270);
      }
    };

    drawUnitPanel(36, spec.attacker, imgA, colA, 'UNIT A · ATTACKER');
    drawUnitPanel(659, spec.defender, imgB, colB, 'UNIT B · DEFENDER');

    // Center VS badge
    c.fillStyle = '#0f172a';
    c.beginPath();
    c.arc(600, 198, 38, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = '#facc15';
    c.lineWidth = 3;
    c.stroke();
    c.fillStyle = '#facc15';
    c.font = '900 24px system-ui, sans-serif';
    c.textAlign = 'center';
    c.fillText('VS', 600, 207);

    // 4. Four KPI Metric Cards
    const kpiBoxes = [
      { lbl: 'EXPECTED DAMAGE', val: `${spec.kpis.avgDamage} DMG`, sub: `Median ${spec.kpis.medianDamage}`, accent: '#38bdf8' },
      { lbl: 'AVG MODELS SLAIN', val: `${spec.kpis.avgKills} / ${spec.defender.models}`, sub: 'Target casualties', accent: '#facc15' },
      { lbl: 'FULL SQUAD WIPE', val: `${spec.kpis.wipePct}%`, sub: '1-activation wipe odds', accent: spec.kpis.wipePct >= 60 ? '#4ade80' : '#f43f5e' },
      {
        lbl: spec.kpis.winRateAPct != null ? 'FULL DUEL WIN ODDS' : 'SURGE / CRIT BYPASS',
        val: spec.kpis.winRateAPct != null ? `${spec.kpis.winRateAPct}% vs ${spec.kpis.winRateBPct}%` : `${spec.kpis.surgeBypass} hits`,
        sub: spec.kpis.winRateAPct != null ? `${spec.attacker.name.split(' ')[0]} vs ${spec.defender.name.split(' ')[0]}` : 'Armour-skipping hits',
        accent: '#c084fc',
      },
    ];
    kpiBoxes.forEach((box, idx) => {
      const bx = 36 + idx * 288;
      c.fillStyle = 'rgba(15, 23, 42, 0.88)';
      c.beginPath();
      c.roundRect(bx, 332, 266, 102, 12);
      c.fill();
      c.strokeStyle = 'rgba(148, 163, 184, 0.25)';
      c.lineWidth = 1.5;
      c.stroke();

      c.textAlign = 'left';
      c.fillStyle = '#94a3b8';
      c.font = '700 12px monospace';
      c.fillText(box.lbl, bx + 16, 358);

      c.fillStyle = box.accent;
      c.font = '900 28px system-ui, Segoe UI, sans-serif';
      c.fillText(box.val, bx + 16, 396);

      c.fillStyle = '#cbd5e1';
      c.font = '600 12px system-ui, sans-serif';
      c.fillText(box.sub, bx + 16, 420);
    });

    // 5. Compact Kill-Curve Bar Chart Strip
    c.fillStyle = 'rgba(15, 23, 42, 0.85)';
    c.beginPath();
    c.roundRect(36, 452, 1128, 116, 12);
    c.fill();
    c.strokeStyle = 'rgba(148, 163, 184, 0.22)';
    c.lineWidth = 1;
    c.stroke();

    c.textAlign = 'left';
    c.fillStyle = '#cbd5e1';
    c.font = '700 13px monospace';
    c.fillText('📈 KILL-CURVE PROBABILITY DISTRIBUTION (MODELS SLAIN)', 54, 476);

    const bins = spec.killsBins.length ? spec.killsBins : [{ kills: 0, probPct: 100 }];
    const maxPct = Math.max(10, ...bins.map((b) => b.probPct));
    const barGap = 14;
    const availW = 1080;
    const bw = Math.min(84, Math.floor((availW - barGap * (bins.length - 1)) / Math.max(1, bins.length)));
    bins.forEach((b, i) => {
      const x = 58 + i * (bw + barGap);
      const bh = Math.max(4, Math.round((b.probPct / maxPct) * 52));
      const y = 542 - bh;
      c.fillStyle = b.kills >= spec.defender.models ? '#f43f5e' : (b.kills > 0 ? '#facc15' : '#64748b');
      c.beginPath();
      c.roundRect(x, y, bw, bh, [4, 4, 0, 0]);
      c.fill();
      c.textAlign = 'center';
      c.fillStyle = '#e2e8f0';
      c.font = '700 12px monospace';
      c.fillText(`${b.kills}m`, x + bw / 2, 558);
      if (b.probPct >= 3) {
        c.fillStyle = '#f8fafc';
        c.fillText(`${b.probPct}%`, x + bw / 2, y - 5);
      }
    });

    // 6. Footer Bar
    c.fillStyle = '#94a3b8';
    c.font = '700 13px monospace';
    c.textAlign = 'left';
    c.fillText(`🔗 ${spec.footerUrl}`, 36, 598);
    c.textAlign = 'right';
    const versions = matchupDataVersions();
    c.fillText(`SEED ${appState.rollSeed} · RULES v${versions.rules ?? '?'} · UNITS v${versions.units ?? '?'}`, 1164, 598);

    const safeName = `sctmg-${spec.attacker.id}-vs-${spec.defender.id}.png`.replace(/[^a-z0-9_.-]/gi, '_');
    const triggerDownload = (url) => {
      const a = document.createElement('a');
      a.href = url;
      a.download = safeName;
      document.body.appendChild(a);
      a.click();
      a.remove();
    };

    if (canvas.toBlob) {
      canvas.toBlob(async (blob) => {
        if (!blob) return;
        const objUrl = URL.createObjectURL(blob);
        triggerDownload(objUrl);
        setTimeout(() => URL.revokeObjectURL(objUrl), 5000);
        let copiedImg = false;
        try {
          if (navigator.clipboard && typeof ClipboardItem !== 'undefined') {
            await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
            copiedImg = true;
          }
        } catch { /* clipboard image unsupported on some browsers */ }
        toast(copiedImg
          ? `🖼️ Downloaded "${safeName}" & copied PNG to clipboard!`
          : `🖼️ Downloaded 1200×630 Battle Odds Card "${safeName}"!`);
      }, 'image/png');
    } else {
      triggerDownload(canvas.toDataURL('image/png'));
      toast(`🖼️ Downloaded 1200×630 Battle Odds Card "${safeName}"!`);
    }
    } finally {
      setTimeout(() => { cardExporting = false; }, 450);
    }
  }

  function wireGlobalEvents() {
    document.addEventListener('table-roll-recorded', renderTableRollJournal);
    document.addEventListener('table-roll-storage-status', renderTableRollJournal);
    document.addEventListener('table-roll-undo', (event) => {
      event.detail.error = undoTabletopRoll(event.detail.id);
    });
    document.addEventListener('table-roll-open-live', (event) => {
      switchView('scoreboard');
      root.SCTMG_SCOREBOARD.openSubTab('match');
      if (!usesDesktopRollControls()) {
        document.querySelector('#scoreboardRoot [data-sb-tab="match"]')?.focus();
        return;
      }
      const recorded = document.getElementById(`sb-roll-${event.detail}`);
      const destination = recorded || document.getElementById('sbTimelineHeading');
      destination?.focus({ preventScroll: true });
      destination?.scrollIntoView({ block: 'center' });
    });
    document.addEventListener('table-roll-open-history', () => {
      if (appState.view !== 'table') switchView('table');
      const history = document.querySelector('.table-roll-journal');
      if (!history) return;
      history.open = true;
      const summary = history.querySelector('summary');
      summary.focus({ preventScroll: true });
      history.scrollIntoView({ block: 'start' });
    });
    const consoleMenus = [...document.querySelectorAll('.console-menu')];
    document.addEventListener('click', (event) => {
      for (const menu of consoleMenus) {
        if (menu.open && (!menu.contains(event.target) || event.target.closest?.('[data-close-console-menu]'))) {
          menu.open = false;
        }
      }
    });
    document.querySelectorAll('.app-view-tab, .mob-nav-btn').forEach((b) => b.addEventListener('click', () => {
      switchView(b.dataset.appView);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }));
    const workspaceTabs = [...document.querySelectorAll('.app-view-tab')];
    document.querySelector('.app-view-tabs').addEventListener('keydown', (event) => {
      const index = workspaceTabs.indexOf(event.target);
      if (index < 0) return;
      const count = workspaceTabs.length;
      const next = {
        ArrowLeft: (index + count - 1) % count,
        ArrowRight: (index + 1) % count,
        Home: 0,
        End: count - 1,
      }[event.key];
      if (!Number.isInteger(next)) return;
      event.preventDefault();
      if (next !== index) workspaceTabs[next].click();
      workspaceTabs[next].focus({ preventScroll: true });
    });

    // Installable Phone & PC PWA prompt
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredPwaPrompt = e;
      const btn = document.getElementById('btnInstallPwa');
      if (btn) btn.style.display = '';
    });
    const installBtn = document.getElementById('btnInstallPwa');
    if (installBtn) {
      installBtn.addEventListener('click', async () => {
        if (!deferredPwaPrompt) {
          toast('📲 On iPhone Safari: tap Share → Add to Home Screen!');
          return;
        }
        deferredPwaPrompt.prompt();
        const choice = await deferredPwaPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') {
          installBtn.style.display = 'none';
          toast('📲 StarCraft TMG Arena installed!');
        }
        deferredPwaPrompt = null;
      });
    }

    // Phone Screen Wake Lock (keeps screen awake during tabletop matches!)
    const wakeBtn = document.getElementById('btnWakeLock');
    if (wakeBtn) {
      wakeBtn.addEventListener('click', async () => {
        if (!('wakeLock' in navigator)) {
          toast('💡 Screen Wake Lock not supported in this browser.');
          return;
        }
        try {
          if (wakeLockSentinel) {
            await wakeLockSentinel.release();
            wakeLockSentinel = null;
            wakeBtn.setAttribute('aria-pressed', 'false');
            wakeBtn.classList.remove('btn-primary');
            toast('💡 Screen Wake Lock OFF');
          } else {
            wakeLockSentinel = await navigator.wakeLock.request('screen');
            wakeBtn.setAttribute('aria-pressed', 'true');
            wakeBtn.classList.add('btn-primary');
            toast('💡 Screen Wake Lock ON (phone stays awake!)');
          }
        } catch {
          toast('💡 Could not activate Screen Wake Lock.');
        }
      });
    }

    document.querySelectorAll('#arenaPhaseSwitcher .phase-btn[data-mode]').forEach((b) => b.addEventListener('click', () => {
      appState.combatMode = b.dataset.mode;
      recomputeAndRender(false);
    }));

    document.querySelectorAll('.vm-btn').forEach((b) => b.addEventListener('click', () => {
      setUiMode(b.dataset.uiMode, false);
    }));
    const unlockModes = document.getElementById('btnUnlockProModes');
    if (unlockModes) unlockModes.addEventListener('click', () => setUiMode('full', false));
    const unlockTabs = document.getElementById('btnUnlockProTabs');
    if (unlockTabs) unlockTabs.addEventListener('click', () => setUiMode('full', false));

    document.querySelectorAll('#analyticsDeckTabs [data-deck]').forEach((b) => b.addEventListener('click', () => {
      appState.deckTab = b.dataset.deck;
      const uA = findUnit(appState.unitAId), uB = findUnit(appState.unitBId);
      const c = getActiveCombatants(uA, uB, { ...appState.aOpts, modelsAlive: getUnitModelsForOpts(uA, appState.aOpts) }, { ...appState.bOpts, modelsAlive: getUnitModelsForOpts(uB, appState.bOpts) });
      renderActiveDeck(c.atkUnit, c.defUnit, c.atkOpts, c.defOpts);
    }));

    document.querySelectorAll('#chartMetricTabs [data-metric]').forEach((b) => b.addEventListener('click', () => {
      appState.chartMetric = b.dataset.metric;
      document.querySelectorAll('#chartMetricTabs [data-metric]').forEach((x) => x.classList.toggle('active', x === b));
      drawProbChart();
    }));

    renderQuickDuelStrip();

    const on = (id, ev, fn) => { const el = document.getElementById(id); if (el) el.addEventListener(ev, fn); };
    on('btnRollDice', 'click', () => {
      beginNewRoll();
      const uA = findUnit(appState.unitAId);
      if (uA && root.SCTMG_SFX && root.SCTMG_SFX.isVoiceEnabled && root.SCTMG_SFX.isVoiceEnabled()) {
        root.SCTMG_SFX.speakRaceVoice(uA.faction, 'battle_start', false);
      }
    });
    on('btnSwapUnits', 'click', () => {
      const tmpId = appState.unitAId; appState.unitAId = appState.unitBId; appState.unitBId = tmpId;
      const tmpO = appState.aOpts; appState.aOpts = appState.bOpts; appState.bOpts = tmpO;
      recomputeAndRender(false);
    });
    on('btnArenaPlay', 'click', () => root.SCTMG_ARENA && root.SCTMG_ARENA.togglePlay());
    on('btnArenaStep', 'click', () => root.SCTMG_ARENA?.stepOnce());
    on('btnArenaReplay', 'click', () => root.SCTMG_ARENA && root.SCTMG_ARENA.replay());
    on('btnArenaSkip', 'click', () => root.SCTMG_ARENA && root.SCTMG_ARENA.skipToEnd());
    on('arenaWoundsHud', 'click', (event) => {
      const inspect = event.target.closest('[data-hud-inspect]');
      if (inspect) { inspectArenaUnit(inspect.dataset.hudInspect); return; }
      const pick = event.target.closest('[data-hud-unit]');
      if (pick) {
        if (root.SCTMG_ARENA?.getPlaybackState().playing) root.SCTMG_ARENA.togglePlay();
        openUnitPickerModal(pick.dataset.hudUnit, pick);
      }
      const siege = event.target.closest('[data-hud-siege]');
      if (!siege) return;
      const side = siege.dataset.hudSiege;
      const opts = side === 'A' ? appState.aOpts : appState.bOpts;
      opts.siegeMode = !opts.siegeMode;
      recomputeAndRender(false);
      document.querySelector(`[data-hud-siege="${side}"]`)?.focus({ preventScroll: true });
    });
    on('arenaDiceConsole', 'click', (event) => {
      const arena = root.SCTMG_ARENA;
      if (event.target.closest('.attack-explanation summary') && arena.getPlaybackState().playing) {
        event.preventDefault();
        arena.togglePlay();
        const details = document.querySelector('#arenaDiceConsole .attack-explanation');
        if (details) {
          details.open = true;
          details.querySelector('summary').focus({ preventScroll: true });
        }
        return;
      }
      const rule = event.target.closest('[data-attack-rule]');
      if (rule) { openRulesModal(rule.dataset.attackRule); return; }
      const roll = event.target.closest('[data-roll-active]');
      if (!roll) return;
      const step = arena.getPlaybackState().activeStep;
      if (!step?.defenderBefore || !step.batch?.ctx?.weapon) return;
      const unitFor = (side) => findUnit(side === 'A' ? appState.unitAId : appState.unitBId);
      startGuidedAttack({
        attacker: unitFor(step.attackerSide),
        defender: unitFor(step.defenderSide),
        ctx: step.batch.ctx,
        defenderBefore: step.defenderBefore,
        distance: step.distanceAfter,
      }, roll);
    });
    const setActiveAttackerSide = (side, announce) => {
      appState.firstStrike = side === 'B' ? 'B' : 'A';
      syncAttackerRoleUi();
      recomputeAndRender(Boolean(announce));
      if (announce) {
        const atk = findUnit(appState.firstStrike === 'B' ? appState.unitBId : appState.unitAId);
        const def = findUnit(appState.firstStrike === 'B' ? appState.unitAId : appState.unitBId);
        toast(`⚔️ Active Attacker: Unit ${appState.firstStrike} (${atk ? atk.name : ''}) → ${def ? def.name : ''}!`);
      }
    };
    on('btnReverseFirst', 'click', () => setActiveAttackerSide(appState.firstStrike === 'A' ? 'B' : 'A', true));
    on('btnMakeUnitAAtk', 'click', () => setActiveAttackerSide('A', true));
    on('btnMakeUnitBAtk', 'click', () => setActiveAttackerSide('B', true));
    on('btnCopySummary', 'click', async () => {
      if (!lastSim) return;
      const rawA = findUnit(appState.unitAId), rawB = findUnit(appState.unitBId);
      const c = getActiveCombatants(rawA, rawB, appState.aOpts, appState.bOpts);
      const bA = root.SCTMG_MODELS ? root.SCTMG_MODELS.getBaseSize(c.atkUnit, c.atkOpts) : '32mm';
      const bB = root.SCTMG_MODELS ? root.SCTMG_MODELS.getBaseSize(c.defUnit, c.defOpts) : '32mm';
      const txt = [
        `⚔️ StarCraft TMG Matchup: ${c.atkUnit.name} (${c.atkUnit.faction}, ${bA}) → ${c.defUnit.name} (${c.defUnit.faction}, ${bB}) [${appState.combatMode} @ ${appState.distance}"]`,
        `• Expected Damage: ${lastSim.avgDamage} (Median ${lastSim.medianDamage}, P10–P90: ${lastSim.p10Damage}–${lastSim.p90Damage})`,
        `• Models Slain: ${lastSim.avgKills} | Wipe Odds: ${Math.round(lastSim.wipeProb * 100)}% | Surge/Crit Bypass: ${lastSim.funnel.avgSurgeBypass}`,
        lastWinRate ? `• Full Duel Win Rate: ${rawA.name} ${Math.round(lastWinRate.winRateA * 100)}% vs ${rawB.name} ${Math.round(lastWinRate.winRateB * 100)}%` : `• Mineral Efficiency: ${lastSim.mineralsEfficiency}×`,
        getMatchupShareUrl(),
      ].join('\n');
      try {
        await navigator.clipboard.writeText(txt);
        toast('Matchup odds and repeatable link copied.');
      } catch {
        openShareModal();
        const input = document.getElementById('shareUrlBox');
        input.focus();
        input.select();
        toast('Clipboard unavailable. Copy the selected matchup link.');
      }
    });
    on('btnExportMatchupCard', 'click', () => { exportMatchupCardPng(); });
    on('btnExportArenaVideo', 'click', async () => {
      if (!root.SCTMG_ARENA || !root.SCTMG_ARENA.recordReplayVideo) return;
      const btn = document.getElementById('btnExportArenaVideo');
      const prevTxt = btn ? btn.textContent : '🎬 Replay Clip';
      if (btn) { btn.disabled = true; btn.textContent = '⏺ Recording...'; }
      toast('🎬 Recording animated HD-2D battle replay clip (.webm)...');
      try {
        // Let the export menu close and the canvas paint before starting capture.
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const res = await root.SCTMG_ARENA.recordReplayVideo();
        if (res && res.ok && res.blob) {
          const url = URL.createObjectURL(res.blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = res.filename || 'starcraft-tmg-replay.webm';
          document.body.appendChild(a);
          a.click();
          a.remove();
          setTimeout(() => URL.revokeObjectURL(url), 5000);
          toast(`🎬 Downloaded "${res.filename}" (${Math.max(1, Math.round(res.size / 1024))} KB)!`);
        } else {
          toast(`⚠️ ${(res && res.reason) || 'Could not record battle video.'}`);
        }
      } finally {
        if (btn) { btn.disabled = false; btn.textContent = prevTxt; }
      }
    });
    on('selArenaBiome', 'change', (e) => root.SCTMG_ARENA && root.SCTMG_ARENA.setBiome(e.target.value));
    document.querySelectorAll('#arenaSpeedTabs [data-speed]').forEach((b) => b.addEventListener('click', () => {
      document.querySelectorAll('#arenaSpeedTabs [data-speed]').forEach((x) => {
        x.classList.toggle('active', x === b);
        x.setAttribute('aria-pressed', String(x === b));
      });
      if (root.SCTMG_ARENA) root.SCTMG_ARENA.setSpeed(Number(b.dataset.speed));
    }));
    on('btnArenaSfxToggle', 'click', () => {
      if (!root.SCTMG_SFX) return;
      const next = !root.SCTMG_SFX.isEnabled();
      root.SCTMG_SFX.setEnabled(next);
      updateArenaSoundButton();
    });
    function updateArenaSoundButton() {
      const button = document.getElementById('btnArenaSfxToggle');
      const on = root.SCTMG_SFX?.isEnabled();
      if (!button) return;
      button.textContent = on ? 'Sound on' : 'Sound off';
      button.setAttribute('aria-pressed', String(Boolean(on)));
    }
    updateArenaSoundButton();
    on('btnArenaVoiceToggle', 'click', () => {
      if (!root.SCTMG_SFX) return;
      const next = !root.SCTMG_SFX.isVoiceEnabled();
      root.SCTMG_SFX.setVoiceEnabled(next);
      syncVoiceButtonUi();
      const uA = findUnit(appState.unitAId);
      if (next) root.SCTMG_SFX.speakRaceVoice(uA ? uA.faction : 'Terran', 'battle_start', true);
      toast(next ? '🎙️ Race Voice Announcer ON (Click 🎵 Sound Pack to import StarCraft clips!)' : '🔇 Race Voice Announcer OFF');
    });
    on('btnVoicePackModal', 'click', openVoicePackModal);
    syncVoiceButtonUi();
    on('rngArenaSfxVol', 'input', (e) => root.SCTMG_SFX && root.SCTMG_SFX.setVolume(Number(e.target.value) / 100));
    on('rngCombatDist', 'input', (e) => {
      appState.distance = Math.round(Number(e.target.value) * 10) / 10;
      recomputeAndRender(false);
    });

    on('btnCommandPalette', 'click', (event) => root.SCTMG_COMMAND_HUB?.openCommandPalette(event.currentTarget));
    on('btnTacticalPuzzles', 'click', () => root.SCTMG_COMMAND_HUB && root.SCTMG_COMMAND_HUB.openPuzzlesModal());
    on('btnProxyPrinter', 'click', () => root.SCTMG_COMMAND_HUB && root.SCTMG_COMMAND_HUB.openProxyPrinterModal());
    on('btnBalanceLab', 'click', () => root.SCTMG_BALANCE_LAB && root.SCTMG_BALANCE_LAB.openModal('lab', {
      unitAId: appState.firstStrike === 'B' ? appState.unitBId : appState.unitAId,
      unitBId: appState.firstStrike === 'B' ? appState.unitAId : appState.unitBId,
      distance: appState.distance,
    }));
    on('btnRulesGlossary', 'click', () => openRulesModal(''));
    on('btnBaseGuide', 'click', () => openBaseGuideModal(''));
    on('btnNewcomerTour', 'click', (event) => openNewcomerModal('overview', event.currentTarget));
    on('btnShareApp', 'click', () => openShareModal());
    on('btnTableHowTo', 'click', (event) => openNewcomerModal('overview', event.currentTarget));
    on('btnColorblindToggle', 'click', () => {
      appState.colorblind = !appState.colorblind;
      document.documentElement.toggleAttribute('data-colorblind', appState.colorblind);
      try { localStorage.setItem(COLORBLIND_KEY, appState.colorblind ? '1' : '0'); } catch { /* ignore */ }
      toast(appState.colorblind ? '👁️ Colorblind-Safe Palette ON' : '👁️ Default Palette restored');
    });
    on('btnThemeToggle', 'click', () => {
      const order = ['dark', 'oled', 'light'];
      const cur = document.documentElement.getAttribute('data-theme') || appState.theme || 'dark';
      const curIdx = order.indexOf(cur);
      appState.theme = order[(curIdx >= 0 ? curIdx + 1 : 1) % order.length];
      document.documentElement.classList.add('theme-switching');
      document.documentElement.setAttribute('data-theme', appState.theme);
      requestAnimationFrame(() => requestAnimationFrame(() => document.documentElement.classList.remove('theme-switching')));
      try { localStorage.setItem(THEME_KEY, appState.theme); } catch { /* ignore */ }
      updateThemeToggleBtn();
      if (appState.deckTab === 'chart') drawProbChart();
      toast(`🎨 Theme: ${appState.theme.toUpperCase()}`);
    });

    // Live Real-Time Sync button & Live Watch toggle
    on('btnLiveSyncNow', 'click', async () => {
      if (!root.SCTMG_LIVE_FEED) return;
      toast('📡 Checking sc.starcraft-tmg.com for live updates...');
      const res = await root.SCTMG_LIVE_FEED.checkForLiveUpdates({ force: true });
      toast(res.message);
      recomputeAndRender(false);
      if (root.SCTMG_ARMY_BUILDER) root.SCTMG_ARMY_BUILDER.render();
      if (root.SCTMG_SCOREBOARD) root.SCTMG_SCOREBOARD.render();
    });
    on('chkLiveWatch', 'change', (e) => {
      appState.liveWatch = e.target.checked;
      if (root.SCTMG_LIVE_FEED) root.SCTMG_LIVE_FEED.setLiveWatch(appState.liveWatch, 60000);
      toast(appState.liveWatch ? '📡 Real-Time 60s Live Watch ENABLED' : '📡 Live Watch paused');
    });

    document.querySelectorAll('[data-close-modal]').forEach((b) => b.addEventListener('click', () => closeModal(b.dataset.closeModal)));
    document.querySelectorAll('.modal-backdrop').forEach((m) => m.addEventListener('click', (e) => { if (e.target === m) closeModal(m.id); }));

    // Keyboard shortcuts (Ctrl/Cmd+K opens Command Palette; Escape closes modals, OBS overlay, or tours; Arena hotkeys paused while overlay/modal is open)
    document.addEventListener('keydown', (e) => {
      if (e.defaultPrevented || document.getElementById('unitInspectDialog').open) return;
      const openDialogs = [...document.querySelectorAll('.modal-backdrop.open')];
      const activeDialog = openDialogs.find((modal) => modal.contains(document.activeElement)) || openDialogs.at(-1);
      if ((e.ctrlKey || e.metaKey) && String(e.key || '').toLowerCase() === 'k') {
        e.preventDefault();
        if (activeDialog?.id === 'commandPaletteModal') {
          document.getElementById('cmdPalInput')?.focus();
        } else if (root.SCTMG_COMMAND_HUB?.openCommandPalette) {
          if (activeDialog) closeModal(activeDialog.id);
          root.SCTMG_COMMAND_HUB.openCommandPalette();
        }
        return;
      }
      if (activeDialog) {
        if (e.key === 'Tab') keepModalFocus(e, activeDialog);
        if (e.key === 'Escape') {
          e.preventDefault();
          closeModal(activeDialog.id);
        }
        return;
      }
      if (e.key === 'Escape') {
        const openMenu = consoleMenus.find((menu) => menu.open);
        if (openMenu) {
          openMenu.open = false;
          openMenu.querySelector('summary')?.focus();
          return;
        }
        if (obsOverlayActive && closeObsOverlayFn) {
          closeObsOverlayFn();
          return;
        }
        const tourEl = document.getElementById('tourOverlay');
        if (tourEl && !tourEl.hidden) {
          tourEl.hidden = true;
          return;
        }
      }
      if (obsOverlayActive || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target?.closest?.('input, textarea, select, button, a, summary, [contenteditable], [role="button"]')) return;
      if (e.code === 'Space' && appState.view === 'arena') { e.preventDefault(); root.SCTMG_ARENA && root.SCTMG_ARENA.togglePlay(); }
      else if (e.key === 'ArrowRight' && appState.view === 'arena') { root.SCTMG_ARENA?.stepOnce(); }
      else if (e.key.toLowerCase() === 'r' && appState.view === 'arena') { beginNewRoll(); }
      else if (e.key.toLowerCase() === 's' && appState.view === 'arena') { document.getElementById('btnReverseFirst').click(); }
    });
  }

  let lastLiveCheckMs = 0;
  let obsOverlayActive = false;
  let closeObsOverlayFn = null;

  function showLiveUpdateDiffBanner(st) {
    let banner = document.getElementById('liveUpdateDiffBanner');
    if (!banner) {
      const host = document.getElementById('arenaWorkspace');
      if (!host) return;
      banner = document.createElement('section');
      banner.id = 'liveUpdateDiffBanner';
      banner.className = 'live-update-banner';
      host.insertBefore(banner, host.firstChild);
    }
    const rv = st.remoteVersions || {};
    const diffs = Array.isArray(st.diffs) ? st.diffs : [];
    banner.hidden = false;
    banner.innerHTML = `
      <div class="live-update-inner">
        <div>
          <strong>🆕 Live Official Update Applied!</strong>
          <span class="tag-pill">Units v${rv.unitsVersion || '?'}</span>
          <span class="tag-pill">Cards v${rv.cardsVersion || '?'}</span>
          <span class="tag-pill">Rules v${rv.rulesVersion || '?'}</span>
          ${diffs.length ? `<div class="muted" style="font-size:12px;margin-top:4px;">${diffs.slice(0, 4).map((d) => `• <strong>${esc(d.unitName)}</strong>: ${esc(d.summary)}`).join(' &nbsp; ')}${diffs.length > 4 ? ` (+${diffs.length - 4} more)` : ''}</div>` : `<div class="muted" style="font-size:12px;margin-top:4px;">${esc(st.message)}</div>`}
        </div>
        <div class="inline-controls">
          <button type="button" class="btn btn-xs btn-primary" id="btnOpenUnnFeed">📡 View UNN Changelogs</button>
          <button type="button" class="btn btn-xs" id="btnDismissLiveBanner">✕</button>
        </div>
      </div>
    `;
    const uBtn = banner.querySelector('#btnOpenUnnFeed');
    if (uBtn) uBtn.addEventListener('click', () => {
      switchView('scoreboard');
      if (root.SCTMG_SCOREBOARD && root.SCTMG_SCOREBOARD.openSubTab) root.SCTMG_SCOREBOARD.openSubTab('community');
    });
    const dBtn = banner.querySelector('#btnDismissLiveBanner');
    if (dBtn) dBtn.addEventListener('click', () => { banner.hidden = true; });
  }

  function boot() {
    if (root.SCTMG_LIVE_FEED) {
      root.SCTMG_LIVE_FEED.applyCachedOverlayIfNewer();
      root.SCTMG_LIVE_FEED.subscribe((st) => {
        const badge = document.getElementById('liveFeedBadge');
        if (badge) {
          badge.textContent = st.state === 'checking' ? '⏳ Syncing...' : (st.state === 'offline' ? '📦 Offline' : '🟢 Live');
          badge.title = st.message;
        }
        if (st.state === 'updated') {
          updateCatalogHeader();
          recomputeAndRender(false);
          if (root.SCTMG_ARMY_BUILDER) root.SCTMG_ARMY_BUILDER.render();
          if (root.SCTMG_SCOREBOARD) root.SCTMG_SCOREBOARD.render();
          if (root.SCTMG_TACTICAL_MAP) root.SCTMG_TACTICAL_MAP.render();
          showLiveUpdateDiffBanner(st);
          toast(`🆕 ${st.message}`);
        }
      });
    }

    loadPersistedSettings();

    if (root.SCTMG_ARENA) {
      const woundsHud = document.getElementById('arenaWoundsHud');
      root.SCTMG_ARENA.init(document.getElementById('arenaCanvas'), {
        onImpact: () => root.SCTMG_ARENA.renderWoundsHud(woundsHud),
        onRestoreBattle: restoreRecentBattle,
        onStepChange: (pb) => {
          const playBtn = document.getElementById('btnArenaPlay');
          if (playBtn) playBtn.textContent = pb.playing && !pb.finished ? 'Ⅱ Pause' : '▶ Play';
          const runState = document.getElementById('arenaRunState');
          if (runState) {
            runState.dataset.state = !pb.totalSteps ? 'ready' : pb.finished ? 'complete' : pb.playing ? 'playing' : 'ready';
            runState.textContent = !pb.totalSteps ? 'No valid attacks' : pb.finished ? 'Complete'
              : pb.playing ? 'Playing' : pb.activeStep ? 'Paused' : 'Ready';
          }
          const shot = document.getElementById('arenaShotLabel');
          if (shot) {
            const step = pb.activeStep;
            shot.hidden = !step;
            shot.textContent = step ? `${pb.unitNames[step.attackerSide]} · ${step.weaponName} → ${pb.unitNames[step.defenderSide]}` : '';
          }
          root.SCTMG_ARENA.renderWoundsHud(woundsHud);
          const diceConsole = document.getElementById('arenaDiceConsole');
          diceConsole.hidden = !pb.totalSteps;
          if (pb.totalSteps) root.SCTMG_ARENA.renderDiceConsole(diceConsole);
          if (root.SCTMG_ARENA.renderBattleHistory) {
            root.SCTMG_ARENA.renderBattleHistory(document.getElementById('arenaBattleHistory'), toast);
          }
        },
        onDistanceChange: (newDist) => {
          appState.distance = Math.max(1, Math.min(24, Number(newDist) || 1));
          recomputeAndRender(false);
        },
      });
    }

    if (root.SCTMG_ARMY_BUILDER) {
      root.SCTMG_ARMY_BUILDER.init(document.getElementById('armyBuilderRoot'), {
        onToast: toast,
        onArmyUpdated: (army, val) => {
          const badge = document.getElementById('armyTabPtsBadge');
          if (badge) {
            const prTxt = val.costSummary && val.costSummary.bestTotalPrice > 0 ? ` · $${val.costSummary.bestTotalPrice.toFixed(0)}` : '';
            badge.textContent = `${val.mineralsSpent}/${val.mineralLimit || '∞'} Min${prTxt}`;
          }
        },
        onSendToArena: (side, unitId, size, upgrades) => {
          if (side === 'A') {
            appState.unitAId = unitId;
            appState.aOpts = makeCleanUnitOpts({ size, upgrades: [...(upgrades || [])] });
          } else {
            appState.unitBId = unitId;
            appState.bOpts = makeCleanUnitOpts({ size, upgrades: [...(upgrades || [])] });
          }
          switchView('arena');
          recomputeAndRender(true);
          toast(`⚔️ Loaded unit into Unit ${side} on Dice Arena!`);
        },
        onShareArmy: (army, seed) => {
          const url = `${window.location.origin}${window.location.pathname}?v=army&seed=${encodeURIComponent(seed)}`;
          openShareModal(`📱 Share "${army.name}" (Seed & QR)`, url, seed);
        },
        onLaunchMatchup: (idA, idB, dist, tplHits) => {
          appState.unitAId = idA;
          appState.unitBId = idB;
          appState.firstStrike = 'A';
          appState.aOpts = makeCleanUnitOpts();
          appState.bOpts = makeCleanUnitOpts();
          if (dist != null) {
            appState.distance = Math.max(1, Math.min(24, Number(dist) || 10));
          }
          if (tplHits != null && tplHits > 0) appState.templateHits = tplHits;
          switchView('arena');
          recomputeAndRender(true);
          toast(`⚔️ Loaded ${findUnit(idA).name} vs ${findUnit(idB).name} @ ${appState.distance}"!`);
        },
      });
    }

    if (root.SCTMG_TACTICAL_MAP) {
      root.SCTMG_TACTICAL_MAP.init(document.getElementById('tacticalMapRoot'), {
        onToast: toast,
        onSelectMission: (m) => {
          if (root.SCTMG_SCOREBOARD) root.SCTMG_SCOREBOARD.loadMission(m);
          switchView('scoreboard');
          toast(`🏆 Loaded mission "${m.name}" into Live Scoreboard!`);
        },
        onSendMeasuredToArena: ({ unitAId, unitBId, distance, templateHits, bHighGround }) => {
          if (unitAId && getUnits().some((u) => u.id === unitAId) && unitAId !== appState.unitAId) {
            appState.unitAId = unitAId;
            appState.aOpts = makeCleanUnitOpts();
          }
          if (unitBId && getUnits().some((u) => u.id === unitBId) && unitBId !== appState.unitBId) {
            appState.unitBId = unitBId;
            appState.bOpts = makeCleanUnitOpts();
          }
          appState.distance = Math.max(1, Math.min(24, Number(distance) || 10));
          if (templateHits != null && templateHits > 0) appState.templateHits = templateHits;
          if (typeof bHighGround === 'boolean') appState.bOpts.highGround = bHighGround;
          switchView('arena');
          recomputeAndRender(true);
          toast(`📐 Sent measured tabletop shot (${appState.distance}"${templateHits ? ` · ${templateHits} template hits` : ''}${bHighGround ? ' · High Ground Evade' : ''}) to Dice Arena!`);
        },
      });
    }

    let obsOverlayBg = 'dark';
    const closeObsOverlay = () => {
      const host = document.getElementById('obsOverlayWorkspace');
      obsOverlayActive = false;
      if (host) {
        host.hidden = true;
        host.innerHTML = '';
        host.className = 'obs-overlay-stage';
      }
      document.body.classList.remove('obs-overlay-mode');
      switchView('scoreboard');
    };
    closeObsOverlayFn = closeObsOverlay;
    const refreshObsOverlay = () => {
      const host = document.getElementById('obsOverlayWorkspace');
      if (!host || !obsOverlayActive || !root.SCTMG_SCOREBOARD || !root.SCTMG_SCOREBOARD.renderStreamOverlay) return;
      root.SCTMG_SCOREBOARD.renderStreamOverlay(
        host,
        obsOverlayBg,
        closeObsOverlay,
        (nextBg) => {
          obsOverlayBg = nextBg;
          refreshObsOverlay();
        }
      );
    };
    const openObsOverlay = () => {
      const host = document.getElementById('obsOverlayWorkspace');
      if (!host) return;
      obsOverlayActive = true;
      host.hidden = false;
      document.body.classList.add('obs-overlay-mode');
      refreshObsOverlay();
    };

    if (root.SCTMG_SCOREBOARD) {
      root.SCTMG_SCOREBOARD.init(document.getElementById('scoreboardRoot'), {
        onTableTarget: (target) => {
          endGuidedAttack();
          root.SCTMG_FAST_ROLLER.resumeLiveTarget(target);
          switchView('table');
          focusPhysicalRollEntry();
        },
        onToast: toast,
        onBadgeUpdate: (txt) => {
          const b = document.getElementById('scoreTabBadge');
          if (b) b.textContent = txt;
        },
        onStateChange: refreshObsOverlay,
        onOpenOverlay: openObsOverlay,
      });
    }

    if (root.SCTMG_BALANCE_LAB) {
      root.SCTMG_BALANCE_LAB.init({
        onOpenDialog: openModal,
        onCloseDialog: closeModal,
        onToast: toast,
        onPatchApplied: (uid, defId) => {
          if (uid && uid !== appState.unitAId) {
            appState.unitAId = uid;
            appState.aOpts = makeCleanUnitOpts();
          }
          if (defId && defId !== appState.unitBId) {
            appState.unitBId = defId;
            appState.bOpts = makeCleanUnitOpts();
          }
          recomputeAndRender(false);
          if (root.SCTMG_ARMY_BUILDER) root.SCTMG_ARMY_BUILDER.render();
        },
        onLaunchUnit: (uid, defId) => {
          appState.unitAId = uid;
          if (defId) appState.unitBId = defId;
          appState.firstStrike = 'A';
          appState.aOpts = makeCleanUnitOpts();
          if (defId) appState.bOpts = makeCleanUnitOpts();
          switchView('arena');
          recomputeAndRender(true);
          const u = findUnit(uid);
          toast(`📊 Loaded Meta Leader ${u ? u.name : uid} into HD-2D Arena!`);
        },
      });
    }

    if (root.SCTMG_COMMAND_HUB) {
      root.SCTMG_COMMAND_HUB.init({
        onOpenDialog: openModal,
        onCloseDialog: closeModal,
        onToast: toast,
        onLaunchMatchup: (idA, idB, dist, mode) => {
          appState.unitAId = idA;
          appState.unitBId = idB;
          appState.firstStrike = 'A';
          if (dist) appState.distance = dist;
          if (mode) appState.combatMode = mode;
          appState.aOpts = makeCleanUnitOpts();
          appState.bOpts = makeCleanUnitOpts();
          switchView('arena');
          recomputeAndRender(true);
        },
        onSelectUnit: (side, unitId) => {
          if (side === 'B') {
            appState.unitBId = unitId;
            appState.bOpts = makeCleanUnitOpts();
          } else {
            appState.unitAId = unitId;
            appState.aOpts = makeCleanUnitOpts();
          }
          switchView('arena');
          recomputeAndRender(false);
          const u = findUnit(unitId);
          toast(`⚔️ Loaded ${u ? u.name : unitId} as Unit ${side}!`);
        },
        onOpenRules: (q) => openRulesModal(q || ''),
        onOpenCardVault: (cardName) => {
          switchView('army');
          if (root.SCTMG_ARMY_BUILDER && root.SCTMG_ARMY_BUILDER.openSubTab) {
            root.SCTMG_ARMY_BUILDER.openSubTab('cards', cardName || '');
          }
        },
        onOpenPrice: (slug) => {
          switchView('army');
          const prod = root.SCTMG_PRICES && root.SCTMG_PRICES.getProductBySlug ? root.SCTMG_PRICES.getProductBySlug(slug) : null;
          if (root.SCTMG_ARMY_BUILDER && root.SCTMG_ARMY_BUILDER.openSubTab) {
            root.SCTMG_ARMY_BUILDER.openSubTab('prices', prod ? prod.name.replace(/^StarCraft\s+/i, '') : '');
          }
        },
        onLoadMission: (m) => {
          if (root.SCTMG_SCOREBOARD) root.SCTMG_SCOREBOARD.loadMission(m);
          switchView('scoreboard');
          toast(`🏆 Loaded mission "${m.name}" into Live Scoreboard!`);
        },
        onOpenOverlay: openObsOverlay,
        onOpenShare: () => openShareModal(),
        onOpenBases: () => openBaseGuideModal(''),
        onRandomDuel: () => {
          const btn = document.getElementById('btnRandomDuel');
          if (btn) btn.click();
        },
        onCycleTheme: () => {
          const btn = document.getElementById('btnThemeToggle');
          if (btn) btn.click();
        },
        onLaunchPuzzleArena: (rep, title) => {
          appState.unitAId = rep.unitAId;
          appState.unitBId = rep.unitBId;
          appState.firstStrike = 'A';
          appState.distance = rep.distance || 10;
          appState.combatMode = rep.mode || 'duel';
          appState.aOpts = makeCleanUnitOpts(rep.aOpts || {});
          appState.bOpts = makeCleanUnitOpts(rep.bOpts || {});
          switchView('arena');
          recomputeAndRender(true);
          toast(`🧩 Loaded Puzzle Scenario: ${title}`);
        },
      });
    }

    wireGlobalEvents();
    setUiMode(appState.uiMode, true);
    if (appState.view === 'overlay') {
      obsOverlayBg = 'transparent';
      openObsOverlay();
    } else {
      switchView(appState.view);
    }
    recomputeAndRender(false);

    // Silent real-time version check on boot + auto re-check whenever user returns to tab after 15+ min!
    if (root.SCTMG_LIVE_FEED) {
      lastLiveCheckMs = Date.now();
      setTimeout(() => root.SCTMG_LIVE_FEED.checkForLiveUpdates({ force: false }), 1200);
      document.addEventListener('visibilitychange', () => {
        if (!document.hidden && (Date.now() - lastLiveCheckMs) > 15 * 60 * 1000) {
          lastLiveCheckMs = Date.now();
          root.SCTMG_LIVE_FEED.checkForLiveUpdates({ force: false });
        }
      });
    }

    // Register offline PWA Service Worker and auto-refresh once when an updated SW claims an existing session
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      const hadController = Boolean(navigator.serviceWorker.controller);
      let swReloading = false;
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (hadController && !swReloading) {
          swReloading = true;
          window.location.reload();
        }
      });
      navigator.serviceWorker.register('sw.js').then((reg) => {
        try { reg.update(); } catch { /* ignore */ }
      }).catch(() => {});
    }
  }

  root.SCTMG_PROFILE_BACKUP = {
    exportProfileBackup,
    importProfileBackup,
    encodeTransferCode,
    decodeTransferCode,
    buildMatchupCardSpec,
  };
  if (typeof module === 'object' && module.exports) {
    module.exports = root.SCTMG_PROFILE_BACKUP;
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', boot);
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this)));
