/**
 * StarCraft TMG — Command Center & HD-2D Visual Dice Arena Main App Orchestrator (v1.0)
 */
(function (root) {
  'use strict';

  const PHOTOS_KEY = 'sctmg_custom_photos_v1';
  const OVERRIDES_KEY = 'sctmg_rule_overrides_v1';
  const UI_MODE_KEY = 'sctmg_ui_mode_v1';
  const WELCOME_KEY = 'sctmg_welcome_dismissed_v1';
  const SAVED_MATCHUPS_KEY = 'sctmg_saved_matchups_v1';

  const QUICK_DUELS = [
    { label: '🛡️ Marines vs Zerglings', a: 'marine', b: 'zergling', mode: 'duel' },
    { label: '🔥 Siege Tank vs Stalkers', a: 'siege_tank', b: 'stalker', mode: 'shoot-duel' },
    { label: '💠 Zealots vs Hydralisks', a: 'zealot', b: 'hydralisk', mode: 'duel' },
    { label: '⭐ Raynor vs Kerrigan', a: 'jim_raynor', b: 'kerrigan', mode: 'duel' },
    { label: '⚡ Artanis vs Immortal', a: 'artanis', b: 'immortal', mode: 'duel' },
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

  function loadPersistedSettings() {
    try {
      const ph = localStorage.getItem(PHOTOS_KEY);
      if (ph) appState.customPhotos = JSON.parse(ph);
    } catch { /* ignore */ }
    try {
      const ov = localStorage.getItem(OVERRIDES_KEY);
      if (ov) appState.overrides = { ...appState.overrides, ...JSON.parse(ov) };
    } catch { /* ignore */ }
    try {
      const um = localStorage.getItem(UI_MODE_KEY);
      if (um === 'beginner' || um === 'full') appState.uiMode = um;
      appState.welcomeDismissed = localStorage.getItem(WELCOME_KEY) === '1';
      const sm = localStorage.getItem(SAVED_MATCHUPS_KEY);
      if (sm) appState.savedMatchups = JSON.parse(sm);
    } catch { /* ignore */ }

    // Check URL params (?a=marine&b=zergling&mode=duel&v=arena)
    const params = new URLSearchParams(window.location.search);
    if (params.get('a')) appState.unitAId = params.get('a');
    if (params.get('b')) appState.unitBId = params.get('b');
    if (params.get('mode')) appState.combatMode = params.get('mode');
    if (params.get('v') && ['arena', 'army', 'map', 'scoreboard'].includes(params.get('v'))) {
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

  function recomputeAndRender(autoPlayDuel) {
    const E = root.SCTMG_ENGINE;
    if (!E) return;
    const uA = findUnit(appState.unitAId);
    const uB = findUnit(appState.unitBId);
    if (!uA || !uB) return;

    const aModels = getUnitModelsForOpts(uA, appState.aOpts);
    const bModels = getUnitModelsForOpts(uB, appState.bOpts);
    const aO = { ...appState.aOpts, modelsAlive: aModels };
    const bO = { ...appState.bOpts, modelsAlive: bModels };

    const simMode = effectiveSimMode();
    lastSim = E.runMonteCarlo(uA, uB, simMode, {
      attackerOpts: aO,
      defenderOpts: bO,
      distance: appState.distance,
      templateHits: appState.templateHits,
      overrides: appState.overrides,
    }, 8000);

    lastDuel = E.runFullDuel(uA, uB, appState.combatMode, {
      aOpts: aO,
      bOpts: bO,
      firstStrike: appState.firstStrike,
      distance: appState.distance,
      templateHits: appState.templateHits,
      overrides: appState.overrides,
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
        }, 600)
      : null;

    if (root.SCTMG_ARENA) {
      root.SCTMG_ARENA.setDistance(appState.distance);
      root.SCTMG_ARENA.setCustomPhotos(appState.customPhotos);
      root.SCTMG_ARENA.loadDuel(uA, uB, lastDuel, aO, bO, autoPlayDuel);
      root.SCTMG_ARENA.renderWoundsHud(document.getElementById('arenaWoundsHud'));
      root.SCTMG_ARENA.renderDiceConsole(document.getElementById('arenaDiceConsole'));
    }

    renderWelcomeStrip();
    renderBeginnerBanner(uA, uB, aO, bO);
    renderKpiStrip(uA, uB, aO, bO);
    renderUnitCard('A', uA, aO, document.getElementById('attackerPanel'));
    renderUnitCard('B', uB, bO, document.getElementById('defenderPanel'));
    renderActiveDeck(uA, uB, aO, bO);
    updateCatalogHeader();
  }

  function setUiMode(mode, silent) {
    appState.uiMode = mode === 'full' ? 'full' : 'beginner';
    document.documentElement.setAttribute('data-ui-mode', appState.uiMode);
    document.querySelectorAll('.vm-btn').forEach((x) => x.classList.toggle('active', x.dataset.uiMode === appState.uiMode));
    try { localStorage.setItem(UI_MODE_KEY, appState.uiMode); } catch { /* ignore */ }
    if (appState.uiMode === 'beginner') {
      if (!['duel', 'shooting', 'fighting'].includes(appState.combatMode)) {
        appState.combatMode = 'duel';
        document.querySelectorAll('#arenaPhaseSwitcher .phase-btn').forEach((x) => x.classList.toggle('active', x.dataset.mode === 'duel'));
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
          <div class="welcome-title"><span class="adjutant-tag">📡 ADJUTANT BRIEFING</span> <strong>New to StarCraft: Tabletop Miniatures Game?</strong> Start in 3 easy steps:</div>
          <div class="welcome-steps-row">
            <span class="w-step"><b>1</b> Pick 2 units below (or tap a Quick Matchup)</span>
            <span class="w-arrow">→</span>
            <span class="w-step"><b>2</b> Tap <strong>▶ Watch Battle</strong> for live animations &amp; plain-English dice</span>
            <span class="w-arrow">→</span>
            <span class="w-step"><b>3</b> Open <strong>🛡️ Army Builder</strong> for starter lists &amp; real US box prices</span>
          </div>
        </div>
        <div class="welcome-actions">
          <button type="button" class="btn btn-sm btn-primary" id="btnWelcomePlayDemo">▶ Watch Demo Battle</button>
          <button type="button" class="btn btn-sm" id="btnWelcomePractice">🎮 Play 1st Turn</button>
          <button type="button" class="btn btn-sm" id="btnWelcomeHowTo">🧭 How to Play</button>
          <button type="button" class="btn btn-sm" id="btnWelcomePickRace">🚀 Which Race?</button>
          <button type="button" class="btn btn-sm" id="btnWelcomeTour">🎯 60s Tour</button>
          <button type="button" class="btn btn-xs" id="btnWelcomeDismiss" title="Hide this welcome bar (you can always open How to Play at the top)">✕ Hide</button>
        </div>
      </div>
    `;
    el.querySelector('#btnWelcomePlayDemo').addEventListener('click', () => {
      appState.unitAId = 'marine';
      appState.unitBId = 'zergling';
      appState.combatMode = 'duel';
      appState.distance = 10;
      recomputeAndRender(true);
      toast('🎬 Playing Marines vs Zerglings — watch the plain-English dice narration below the arena!');
    });
    el.querySelector('#btnWelcomePractice').addEventListener('click', () => openNewcomerModal('practice'));
    el.querySelector('#btnWelcomeHowTo').addEventListener('click', () => openNewcomerModal('setup'));
    el.querySelector('#btnWelcomePickRace').addEventListener('click', () => openNewcomerModal('races'));
    el.querySelector('#btnWelcomeTour').addEventListener('click', () => { tourIdx = 0; renderTourStep(); });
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
      pill.textContent = `${uCnt} Official Units (v${ver}) · 3 Races · ${pCnt} ThriftHammer SKUs`;
    }
    const rulesBtn = document.getElementById('btnRulesGlossary');
    if (rulesBtn && root.SCTMG_ENGINE) {
      const diffs = Object.keys(root.SCTMG_ENGINE.DEFAULT_OVERRIDES).filter((k) => appState.overrides[k] !== root.SCTMG_ENGINE.DEFAULT_OVERRIDES[k]).length;
      rulesBtn.textContent = diffs > 0 ? `📖 Rules ⚡${diffs}` : '📖 Rules';
    }
  }

  function renderBeginnerBanner(uA, uB, aO, bO) {
    const el = document.getElementById('beginnerMatchupBanner');
    if (!el || !lastSim) return;
    const wp = Math.round(lastSim.wipeProb * 100);
    const verdict = wp >= 75
      ? `🔥 Overwhelming Advantage — ${uA.name} wipes ${uB.name} ${wp}% of the time in 1 activation!`
      : (wp >= 35
        ? `⚔️ Deadly Trade — ${uA.name} averages ${lastSim.avgKills} kills (${lastSim.avgDamage} dmg) and wipes ${wp}% of the time.`
        : `🛡️ Tough Target — ${uB.name} absorbs the volley; ${uA.name} averages ${lastSim.avgDamage} dmg (${lastSim.avgKills} slain).`);
    const surgeHint = lastSim.funnel.avgSurgeBypass > 0
      ? `⚡ Surge/Crit bypasses <strong>${lastSim.funnel.avgSurgeBypass}</strong> Armour saves on average.`
      : `ℹ️ No Surge Tag trigger against ${uB.name} (${(uB.tags || []).join(', ')}).`;
    el.innerHTML = `
      <div class="insight-row-flex">
        <div>
          <div class="insight-main"><strong>${verdict}</strong></div>
          <div class="insight-sub">${surgeHint} ${lastWinRate ? ` · Full Duel Win Rate: <strong>${uA.name} ${Math.round(lastWinRate.winRateA * 100)}%</strong> vs <strong>${uB.name} ${Math.round(lastWinRate.winRateB * 100)}%</strong>` : ''}</div>
        </div>
        <button type="button" class="btn btn-sm" id="btnInsightFindCounters" title="Find the best Terran, Zerg &amp; Protoss counters against ${esc(uB.name)}!">🎯 Best Counters vs ${esc(uB.name)}</button>
      </div>
    `;
    const cBtn = el.querySelector('#btnInsightFindCounters');
    if (cBtn) cBtn.addEventListener('click', () => openCounterFinderModal());
  }

  function renderKpiStrip(uA, uB, aO, bO) {
    const el = document.getElementById('kpiStrip');
    if (!el || !lastSim) return;
    const isBeg = appState.uiMode === 'beginner';
    const prA = root.SCTMG_PRICES ? root.SCTMG_PRICES.getUnitPrice(uA.id, aO.modelsAlive) : null;
    const prB = root.SCTMG_PRICES ? root.SCTMG_PRICES.getUnitPrice(uB.id, bO.modelsAlive) : null;
    const costA = getUnitMineralsForOpts(uA, aO);
    const costB = getUnitMineralsForOpts(uB, bO);
    el.innerHTML = `
      <div class="kpi-tile" title="Average total HP + Shield damage dealt across 8,000 simulated rolls">
        <span>${isBeg ? 'Average Damage' : 'Expected Damage'}</span>
        <strong>${lastSim.avgDamage}</strong>
        <small>${isBeg ? `Typical roll: ${lastSim.p10Damage}–${lastSim.p90Damage} dmg` : `Median ${lastSim.medianDamage} · P10–P90: ${lastSim.p10Damage}–${lastSim.p90Damage}`}</small>
      </div>
      <div class="kpi-tile" title="Average defender models removed from the board in 1 attack">
        <span>${isBeg ? 'Models Knocked Out' : 'Models Slain / Wipe %'}</span>
        <strong>${lastSim.avgKills} / ${bO.modelsAlive}</strong>
        <small>${Math.round(lastSim.wipeProb * 100)}% chance to wipe squad${lastSim.shieldBreakProb > 0 ? ` · ${Math.round(lastSim.shieldBreakProb * 100)}% break Shields` : ''}</small>
      </div>
      <div class="kpi-tile" title="How much enemy Supply drops when models die, plus Surge/Crit dice that skip Armour">
        <span>${isBeg ? 'Enemy Supply Lost' : 'Supply Eroded'}</span>
        <strong>-${lastSim.avgSupplyLost} Sup</strong>
        <small>${isBeg ? `${lastSim.funnel.avgSurgeBypass} hits skip Armour (Surge)` : `Surge/Crit Bypass: ${lastSim.funnel.avgSurgeBypass} dice`}</small>
      </div>
      <div class="kpi-tile" title="Full multi-round head-to-head battle winner over 600 simulated duels">
        <span>${lastWinRate ? (isBeg ? 'Who Wins Full Duel?' : 'Full Duel Win Rate') : 'Mineral Efficiency'}</span>
        <strong>${lastWinRate ? `${Math.round(lastWinRate.winRateA * 100)}%` : `${lastSim.mineralsEfficiency}×`}</strong>
        <small>${lastWinRate ? `${esc(uA.name)} vs ${Math.round(lastWinRate.winRateB * 100)}% ${esc(uB.name)} (~${lastWinRate.avgRounds} rds)` : `Kills ~${lastSim.expectedMineralsKilled} of ${costB} Min (${costA} Min atk)`}</small>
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
    const combatCards = root.SCTMG_ENGINE && root.SCTMG_ENGINE.getCombatCardBoosts
      ? root.SCTMG_ENGINE.getCombatCardBoosts(unit.faction)
      : [];
    const hasSiege = (unit.weapons || []).some((w) => (w.effectsRaw || '').toUpperCase().includes('SIEGE MODE'));
    const isNova = unit.id === 'nova_assault_mode' || unit.id === 'nova_stealth_mode';
    const isZergling = unit.id === 'zergling';
    const multiProfiles = root.SCTMG_ENGINE ? root.SCTMG_ENGINE.getMultiProfileChoices(unit, null, opts) : [];
    const activePrimary = (opts.selectedPrimaryWeapon && multiProfiles.includes(opts.selectedPrimaryWeapon)) ? opts.selectedPrimaryWeapon : (multiProfiles[0] || '');
    const hasTemplateWeapon = (unit.weapons || []).some((w) => /\b(BT|FT)\b/i.test(String(w.roa || '') + ' ' + String(w.surgeDice || '')));
    const sprPath = root.SCTMG_MODELS ? root.SCTMG_MODELS.getSpritePath(unit, opts) : '';
    const baseStr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getBaseSize(unit, opts) : '32mm';
    const cardEl = host.closest('.card');
    if (cardEl) {
      cardEl.classList.remove('unit-faction-terran', 'unit-faction-zerg', 'unit-faction-protoss');
      cardEl.classList.add(`unit-faction-${String(unit.faction || 'Terran').toLowerCase()}`);
    }

    host.innerHTML = `
      <div class="unit-hero-header">
        ${sprPath ? `<button type="button" class="unit-sprite-thumb-box unit-sprite-btn" data-open-picker="${side}" title="Click to browse Visual HD-2D Roster for Unit ${side}"><img src="${esc(sprPath)}" alt="${esc(unit.name)} HD-2D miniature" class="unit-sprite-thumb" loading="lazy" /></button>` : ''}
        <div class="unit-hero-controls">
          <div class="unit-selector-row">
            <select class="input-full unit-sel" data-side-unit="${side}" aria-label="Select Unit ${side}">
              ${Object.entries(byFac).map(([fac, list]) => `
                <optgroup label="${fac} (${list.length})">
                  ${list.map((u) => `<option value="${esc(u.id)}" ${u.id === unit.id ? 'selected' : ''}>${esc(u.name)} (${u.unitType} · ${u.small.cost} Min)</option>`).join('')}
                </optgroup>
              `).join('')}
            </select>
            <button type="button" class="btn btn-sm btn-primary" data-open-picker="${side}" title="Open Visual HD-2D StarCraft Unit Picker with search, race filters &amp; prices">🔍 Pick</button>
            ${unit.large ? `
              <div class="tab-strip">
                <button type="button" class="tab-btn ${opts.size === 'small' ? 'active' : ''}" data-side-size="${side}|small">S (${unit.small.models})</button>
                <button type="button" class="tab-btn ${opts.size === 'large' ? 'active' : ''}" data-side-size="${side}|large">L (${unit.large.models})</button>
              </div>` : ''}
          </div>

          <div class="unit-meta-row">
            <span class="faction-pill faction-${unit.faction.toLowerCase()}">${esc(unit.faction)}</span>
            <span class="tag-pill">${esc(unit.unitType)}</span>
            ${isNova ? `<button type="button" class="btn btn-xs btn-primary" data-nova-swap="${side}|${unit.id === 'nova_assault_mode' ? 'nova_stealth_mode' : 'nova_assault_mode'}" title="Switch Nova between Assault Mode and Stealth Mode instantly!">⚡ ${unit.id === 'nova_assault_mode' ? 'Stealth Mode' : 'Assault Mode'}</button>` : ''}
            <button type="button" class="base-size-pill base-pill-btn" data-open-bases="${esc(baseStr)}" title="Click to open Interactive Base Size Scale Chart &amp; Magnet Guide (5×2mm slot)">⭕ ${esc(baseStr)} Base</button>
            <span>Models: <input type="number" class="input-xs" data-side-models="${side}" min="1" max="${tier.models}" value="${opts.modelsAlive}" />/${tier.models}</span>
            <span>💎 <strong>${curMin}</strong> Min</span>
            <span>📦 <strong>${curSup}</strong> Sup</span>
            ${!isA ? `<button type="button" class="btn btn-xs" data-open-counters="1" title="Rank the best Terran, Zerg &amp; Protoss counters against ${esc(unit.name)}!">🎯 Counters</button>` : ''}
            <label class="btn btn-xs photo-upload-lbl" title="Upload photo of your own painted miniature to show in the HD-2D Arena!">
              📸 Photo <input type="file" accept="image/*" data-side-photo="${side}" hidden />
            </label>
          </div>
        </div>
      </div>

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

      <!-- ACTIVE COMBAT ABILITIES (CP / Biomass / Psionic Energy) -->
      ${combatActives.length ? `
        <div class="unit-subsec">
          <div class="subsec-lbl">⚡ Active Abilities (Click to Trigger in Combat)</div>
          <div class="roster-upgrades-strip">
            ${combatActives.map((ab) => {
              const on = (opts.activeAbilities || []).some((s) => s.toLowerCase() === ab.name.toLowerCase());
              return `<button type="button" class="upg-chip active-ab-chip ${on ? 'active' : ''}" data-side-active="${side}|${esc(ab.name)}" title="${esc(ab.text)}">${on ? '⚡ ' : '○ '}<strong>${esc(ab.name)}</strong> <span class="muted">(${esc(ab.energy)} · ${esc(ab.summary)})</span></button>`;
            }).join('')}
          </div>
        </div>` : ''}

      <!-- UPGRADES -->
      ${allUpgrades.length ? `
        <div class="unit-subsec">
          <div class="subsec-lbl">Official Card Upgrades (Click to Equip)</div>
          <div class="roster-upgrades-strip">
            ${allUpgrades.map((up) => {
              const on = (opts.upgrades || []).some((s) => s.toLowerCase() === up.name.toLowerCase());
              const c = (opts.size === 'large' && up.costL > 0) ? up.costL : up.costS;
              return `<button type="button" class="upg-chip ${on ? 'active' : ''}" data-side-upg="${side}|${esc(up.name)}" title="${esc(up.text || up.effectsRaw || '')}">${on ? '✓ ' : '+ '}${esc(up.name)} (${c} Min)</button>`;
            }).join('')}
          </div>
        </div>` : ''}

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
        const activeModCount = [opts.highGround, opts.evadeGranted, opts.engaged, opts.hidden, opts.burrowed, opts.stationary].filter(Boolean).length
          + [opts.hitMod, opts.armorMod, opts.precision, opts.tough, opts.dodge].filter((n) => Number(n) !== 0).length;
        const sigBtns = `
          ${hasSiege ? `<button type="button" class="status-chip ${opts.siegeMode ? 'active' : ''}" data-side-bool="${side}|siegeMode" title="Deploy Siege Tank to unlock long-range Shock Cannon Blast Template &amp; Siege Mode sprite!">💣 Siege Mode</button>` : ''}
          ${isZergling ? `<button type="button" class="status-chip ${opts.metabolicBoost ? 'active' : ''}" data-side-bool="${side}|metabolicBoost" title="Swap Zergling squad to official Archon Studio Winged Speedling visual form!">🦋 Winged Speedling</button>` : ''}
          ${isA ? `<button type="button" class="status-chip ${opts.stimpack ? 'active' : ''}" data-side-bool="${side}|stimpack" title="Adds +1 Rate of Attack die per model (e.g. Terran Stimpack)">💉 Stimpack (+1 RoA)</button>` : ''}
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
            ${(hasSiege || isZergling || isA) ? `<div class="status-chips" style="margin-bottom:6px;">${sigBtns}</div>` : ''}
            <details class="beginner-mods-drawer" ${activeModCount > 0 ? 'open' : ''}>
              <summary>⚙️ Terrain, Cover &amp; Buffs <span class="muted">(Optional)</span>${activeModCount > 0 ? ` <span class="tag-pill">${activeModCount} Active</span>` : ''}</summary>
              <div style="margin-top:8px;">${sitControls}</div>
            </details>
          </div>
        `;
      })()}

      ${appState.uiMode === 'full' && (unit.abilities || []).length ? `
        <div class="unit-subsec">
          <div class="subsec-lbl">Special Abilities</div>
          <div class="abilities-mini">
            ${unit.abilities.map((ab) => `<div class="ab-line"><strong>${esc(ab.name)}</strong> <span class="tag-pill">${esc(ab.state)}${ab.energy ? ` · ${esc(ab.energy)}` : ''}</span> — ${esc(ab.text)}</div>`).join('')}
          </div>
        </div>` : ''}
    `;

    bindUnitCardEvents(host);
  }

  function selectUnitForSide(side, unitId) {
    if (side === 'A') {
      appState.unitAId = unitId;
      appState.aOpts.modelsAlive = null;
      appState.aOpts.upgrades = [];
      appState.aOpts.activeAbilities = [];
      appState.aOpts.cardBoosts = [];
      appState.aOpts.size = 'small';
      appState.aOpts.selectedPrimaryWeapon = '';
      appState.aOpts.siegeMode = false;
      appState.aOpts.metabolicBoost = false;
    } else {
      appState.unitBId = unitId;
      appState.bOpts.modelsAlive = null;
      appState.bOpts.upgrades = [];
      appState.bOpts.activeAbilities = [];
      appState.bOpts.cardBoosts = [];
      appState.bOpts.size = 'small';
      appState.bOpts.selectedPrimaryWeapon = '';
      appState.bOpts.siegeMode = false;
      appState.bOpts.metabolicBoost = false;
    }
    if (root.SCTMG_SFX && root.SCTMG_SFX.playWarpIn) root.SCTMG_SFX.playWarpIn();
    recomputeAndRender(false);
  }

  function bindUnitCardEvents(host) {
    host.querySelectorAll('[data-side-unit]').forEach((sel) => sel.addEventListener('change', () => {
      selectUnitForSide(sel.dataset.sideUnit, sel.value);
    }));
    host.querySelectorAll('[data-open-picker]').forEach((btn) => btn.addEventListener('click', () => {
      openUnitPickerModal(btn.dataset.openPicker);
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
    host.querySelectorAll('[data-side-photo]').forEach((inp) => inp.addEventListener('change', () => {
      const file = inp.files && inp.files[0];
      if (!file) return;
      const side = inp.dataset.sidePhoto;
      const u = findUnit(side === 'A' ? appState.unitAId : appState.unitBId);
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          const c = document.createElement('canvas');
          c.width = 128; c.height = 128;
          const cx = c.getContext('2d');
          const s = Math.min(img.width, img.height);
          cx.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, 128, 128);
          appState.customPhotos[u.id] = c.toDataURL('image/jpeg', 0.82);
          try { localStorage.setItem(PHOTOS_KEY, JSON.stringify(appState.customPhotos)); } catch { /* ignore */ }
          recomputeAndRender(false);
          toast(`📸 Saved painted miniature photo for ${u.name}!`);
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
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
        rootEl.innerHTML = strips.length ? strips.map((st) => `
          <div class="d6-strip-card">
            <div class="d6-strip-head">
              <strong>${esc(st.weaponName)}</strong>
              <span>${st.totalDice} Dice · Effective DMG <strong>${st.effDmg}</strong>${st.pierceTriggered ? ` <em class="txt-accent">(PIERCE ${esc(st.pierceTriggered)})</em>` : ''}</span>
            </div>
            ${!st.eligible ? `<div class="alert-danger-box">${esc(st.reasons.join(' · '))}</div>` : `
            <div class="d6-rows-grid">
              <div>
                <div class="d6-row-lbl">1. Hit (${st.effHitTN}+ · ${Math.round(st.hitProb * 100)}%)${st.effPrecision ? ` + Precision (${st.effPrecision})` : ''}</div>
                <div class="face-strip">${st.hitFaces.map((f) => `<span class="face-box face-${f.kind}">${f.face}</span>`).join('')}</div>
              </div>
              <div>
                <div class="d6-row-lbl">2. Surge (${esc(st.effSurgeDice)}) ${st.surgeMatches ? `⚡ Avg ${st.expectedSurge.toFixed(1)} Bypass` : '— Mismatch'}${st.effCrit ? ` + Crit(${st.effCrit})` : ''}${st.effDodge ? ` − Dodge(${st.effDodge})` : ''}</div>
                <div class="face-strip">${st.surgeDist.length ? st.surgeDist.map((d) => `<span class="face-box face-surge" title="${Math.round(d.prob * 100)}%">+${d.val}</span>`).join('') : '<span class="muted">No Surge bypass</span>'}</div>
              </div>
              <div>
                <div class="d6-row-lbl">3. Armour (${st.effArmorTN}+ · ${Math.round(st.armorSaveProb * 100)}% save)${st.effTough ? ` + Tough(${st.effTough})` : ''}</div>
                <div class="face-strip">${st.armorFaces.map((f) => `<span class="face-box face-${f.kind}">${f.face}</span>`).join('')}</div>
              </div>
              <div>
                <div class="d6-row-lbl">4. Evade (${st.evadeEligible && st.effEvadeTN ? `${st.effEvadeTN}+ · ${esc(st.evadeReason)}` : esc(st.evadeReason)})</div>
                <div class="face-strip">${st.evadeFaces.length ? st.evadeFaces.map((f) => `<span class="face-box face-${f.kind}">${f.face}</span>`).join('') : '<span class="muted">Not triggered</span>'}</div>
              </div>
            </div>`}
          </div>
        `).join('') : '<p class="muted">No active weapons in this combat mode. Switch combat mode (e.g., Full Duel or Close Combat) to see D6 strips.</p>';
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
                  <td>-${r.avgSupplyLost}</td>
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
      const rootEl = document.getElementById('focusFireRoot');
      const sprOf = (u, o) => root.SCTMG_MODELS ? root.SCTMG_MODELS.getSpritePath(u, o) : '';
      rootEl.innerHTML = `
        <div class="ff-builder-head">
          <div class="muted" style="font-size:12px;">🔥 Pit <strong>${attackersSpec.length} attacking squads</strong> in sequence against <strong>${esc(uB.name)}</strong> (${bO.modelsAlive} models · ${ff.totalDefHpPool} total HP${bO.shieldMax ? ' + Shield' : ''}) to calculate combined wipe odds &amp; wasted overkill!</div>
        </div>
        <div class="ff-slots-grid">
          <div class="ff-slot-card ff-slot-primary">
            <img src="${esc(sprOf(uA, aO))}" alt="${esc(uA.name)}" class="ff-slot-spr" />
            <div class="ff-slot-meta">
              <div class="ff-slot-tag">SQUAD 1 (UNIT A)</div>
              <strong>${esc(uA.name)}</strong>
              <span class="muted">${aO.modelsAlive} models · ${esc(simMode)}</span>
            </div>
          </div>
          ${extraSpecs.map((ex) => `
            <div class="ff-slot-card">
              ${ex.unit ? `<img src="${esc(sprOf(ex.unit, { siegeMode: ex.unit.id === 'siege_tank' }))}" alt="${esc(ex.unit.name)}" class="ff-slot-spr" />` : '<div class="ff-slot-empty">+</div>'}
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
      `;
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
          <button type="button" id="btnPinBuild" class="btn btn-sm btn-primary">📌 Pin Current Unit A Build</button>
          ${pin ? '<button type="button" id="btnClearPin" class="btn btn-sm">Clear Pin</button>' : ''}
        </div>
        ${!pin ? '<p class="muted">Click <strong>📌 Pin Current Unit A Build</strong>, then toggle Upgrades, Small/Large size, or Buffs on Unit A to compare exact Damage, Wipe %, and Mineral Efficiency side-by-side!</p>' : `
        <table class="audit-table">
          <thead><tr><th>Metric</th><th>Pinned: ${esc(pin.label)}</th><th>Live: ${esc(uA.name)} (${aO.upgrades.length ? aO.upgrades.join(', ') : 'Base'})</th><th>Delta</th></tr></thead>
          <tbody>
            <tr><td>Mineral Cost</td><td>${pin.cost} Min</td><td>${getUnitMineralsForOpts(uA, aO)} Min</td><td>${getUnitMineralsForOpts(uA, aO) - pin.cost >= 0 ? '+' : ''}${getUnitMineralsForOpts(uA, aO) - pin.cost}</td></tr>
            <tr><td>Expected Damage</td><td>${pin.sim.avgDamage}</td><td><strong>${lastSim.avgDamage}</strong></td><td><strong>${(lastSim.avgDamage - pin.sim.avgDamage) >= 0 ? '+' : ''}${(lastSim.avgDamage - pin.sim.avgDamage).toFixed(2)}</strong></td></tr>
            <tr><td>Avg Models Slain</td><td>${pin.sim.avgKills}</td><td><strong>${lastSim.avgKills}</strong></td><td>${(lastSim.avgKills - pin.sim.avgKills) >= 0 ? '+' : ''}${(lastSim.avgKills - pin.sim.avgKills).toFixed(2)}</td></tr>
            <tr><td>Full Wipe %</td><td>${Math.round(pin.sim.wipeProb * 100)}%</td><td><strong>${Math.round(lastSim.wipeProb * 100)}%</strong></td><td>${Math.round((lastSim.wipeProb - pin.sim.wipeProb) * 100)}%</td></tr>
          </tbody>
        </table>`}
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
      `;
    } else if (appState.deckTab === 'roi') {
      const roi = E.runResourceRoi(uA, uB, simMode, opts);
      document.getElementById('roiRoot').innerHTML = `
        <p class="muted" style="margin-top:0;">Baseline: <strong>${roi.baseline.avgDamage} DMG</strong> (${Math.round(roi.baseline.wipeProb * 100)}% Wipe). Positive delta = more offensive damage; negative delta = damage prevented by defensive buff.</p>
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
      `;
    } else if (appState.deckTab === 'charge') {
      const rootEl = document.getElementById('chargeRoot');
      const isSolo = aO.modelsAlive === 1 && uA.stats.speedSingle && uA.stats.speedSingle !== uA.stats.speed;
      const spd = isSolo ? uA.stats.speedSingle : (uA.stats.speed || 4);
      const res = E.computeChargeOdds(spd, appState.chargeDist, appState.chargeMode);
      const table = [5, 6, 7, 8, 9, 10, 11, 12, 13, 14].map((d) => ({ d, r: E.computeChargeOdds(spd, d, appState.chargeMode) }));
      rootEl.innerHTML = `
        <div class="inline-controls" style="margin-bottom:10px;flex-wrap:wrap;">
          <span><strong>${esc(uA.name)}</strong> Speed: <strong>${spd}"</strong>${isSolo ? ' <span class="tag-pill">⚡ Solo-Model Speed Active!</span>' : ` (Card: ${esc(uA.stats.speedRaw)})`}</span>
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
    }
  }

  function drawProbChart(uA, uB, aO, bO) {
    const canvas = document.getElementById('probChartCanvas');
    if (!canvas || !lastSim) return;
    const E = root.SCTMG_ENGINE;
    const att = uA || findUnit(appState.unitAId);
    const def = uB || findUnit(appState.unitBId);
    const attO = aO || { ...appState.aOpts, modelsAlive: getUnitModelsForOpts(att, appState.aOpts) };
    const defO = bO || { ...appState.bOpts, modelsAlive: getUnitModelsForOpts(def, appState.bOpts) };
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

    trimmed.forEach((row, i) => {
      const x = padL + i * ((W - padL - padR) / Math.max(1, trimmed.length)) + 2;
      const bh = (row.prob / maxP) * (H - padT - padB);
      const y = H - padB - bh;
      let fillCol = '#38bdf8';
      if (appState.chartMetric !== 'damage') {
        const rem = Math.max(0, defO.modelsAlive - row.val);
        const supAfter = (E && def) ? E.getCurrentSupply(def, rem) : supBefore;
        if (rem <= 0) fillCol = '#f43f5e';
        else if (supAfter < supBefore) fillCol = '#f59e0b';
        else fillCol = '#facc15';
      }
      c.fillStyle = fillCol;
      c.beginPath();
      c.roundRect(x, y, bw, bh, [4, 4, 0, 0]);
      c.fill();
      c.fillStyle = '#94a3b8';
      c.font = '600 10px monospace';
      c.textAlign = 'center';
      c.fillText(String(row.val), x + bw * 0.5, H - 10);
      if (row.prob >= 0.05) {
        c.fillStyle = '#e2e8f0';
        c.fillText(`${Math.round(row.prob * 100)}%`, x + bw * 0.5, y - 4);
      }
    });

    const pills = document.getElementById('thresholdPills');
    if (pills) {
      const p1Plus = lastSim.killsDist.filter((d) => d.val >= 1).reduce((a, b) => a + b.prob, 0);
      pills.innerHTML = `
        <span class="tag-pill">P(≥1 Slain): <strong>${Math.round(p1Plus * 100)}%</strong></span>
        ${kc ? `<span class="tag-pill" style="border-color:rgba(245,158,11,0.55);color:#fbbf24;">📉 Supply Drop: <strong>${kc.pSupplyDropPct}%</strong></span>` : ''}
        ${kc && kc.pShieldBreakPct != null ? `<span class="tag-pill" style="border-color:rgba(56,189,248,0.55);color:#7dd3fc;">💠 Shield Break: <strong>${kc.pShieldBreakPct}%</strong></span>` : ''}
        ${kc ? `<span class="tag-pill">💀 ≥50% Squad Slain: <strong>${kc.pHalfOrMorePct}%</strong></span>` : ''}
        <span class="tag-pill" style="border-color:rgba(244,63,94,0.55);color:#fda4af;">☠️ Full Wipe: <strong>${Math.round(lastSim.wipeProb * 100)}%</strong></span>
        <span class="tag-pill">Median DMG: <strong>${lastSim.medianDamage}</strong> · P90: <strong>${lastSim.p90Damage}</strong></span>
      `;
    }

    const bpHost = document.getElementById('killCurveBreakpoints');
    if (bpHost && kc) {
      const cumBins = kc.bins.filter((b) => b.kills >= 1 && b.cumAtLeastPct >= 2).slice(0, 10);
      bpHost.innerHTML = `
        <div class="kc-legend muted" style="font-size:11.5px;margin-bottom:8px;">
          Chart Key: <span style="color:#facc15;">■</span> Models Slain · <span style="color:#f59e0b;">■</span> Triggers Supply Drop · <span style="color:#f43f5e;">■</span> Full Squad Wipe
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

  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add('open');
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove('open');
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

  function openShareModal(customTitle, customUrl, seedCode) {
    const shareUrl = customUrl || `${window.location.origin}${window.location.pathname}?v=${appState.view}&a=${encodeURIComponent(appState.unitAId)}&b=${encodeURIComponent(appState.unitBId)}&mode=${encodeURIComponent(appState.combatMode)}`;
    document.getElementById('shareModalTitle').textContent = customTitle || '📱 Tabletop QR Share & Full Profile Backup';
    document.getElementById('shareModalBody').innerHTML = `
      <div class="share-qr-layout">
        <div class="qr-card">${root.SCTMG_QR ? root.SCTMG_QR.renderSvg(shareUrl, 190) : ''}</div>
        <div class="share-info">
          <label class="field-lbl">Live Shareable URL (Works on Phone &amp; Desktop)</label>
          <input type="text" id="shareUrlBox" class="input-full" readonly value="${esc(shareUrl)}" />
          <div class="inline-controls" style="margin-top:8px;">
            <button type="button" id="btnCopyShareUrl" class="btn btn-sm btn-primary">📋 Copy Link</button>
            ${seedCode ? `<button type="button" id="btnCopySeedOnly" class="btn btn-sm">🔑 Copy Army Seed</button>` : ''}
          </div>
          ${seedCode ? `<div style="margin-top:8px;"><label class="field-lbl">Portable Army Seed Code</label><textarea class="input-full" rows="2" readonly>${esc(seedCode)}</textarea></div>` : ''}
          <hr class="sep" />
          <label class="field-lbl">📦 Full Offline Profile Backup (Armies, Paint Progress, Match History, Custom Mini Photos)</label>
          <div class="inline-controls">
            <button type="button" id="btnExportBackup" class="btn btn-sm">⬇️ Download Backup (.json)</button>
            <label class="btn btn-sm">⬆️ Restore Backup <input type="file" id="inpRestoreBackup" accept=".json" hidden /></label>
          </div>
        </div>
      </div>
    `;
    document.getElementById('btnCopyShareUrl').addEventListener('click', () => {
      if (navigator.clipboard) navigator.clipboard.writeText(shareUrl).catch(() => {});
      toast('🔗 Share link copied!');
    });
    const cs = document.getElementById('btnCopySeedOnly');
    if (cs) cs.addEventListener('click', () => {
      if (navigator.clipboard) navigator.clipboard.writeText(seedCode).catch(() => {});
      toast('🔑 Army Seed copied!');
    });
    document.getElementById('btnExportBackup').addEventListener('click', () => {
      const dump = {};
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('sctmg_')) dump[k] = localStorage.getItem(k);
      }
      const blob = new Blob([JSON.stringify(dump, null, 2)], { type: 'application/json' });
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = `starcraft-tmg-backup-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      toast('📦 Profile backup downloaded!');
    });
    document.getElementById('inpRestoreBackup').addEventListener('change', (e) => {
      const f = e.target.files && e.target.files[0];
      if (!f) return;
      const r = new FileReader();
      r.onload = () => {
        try {
          const obj = JSON.parse(r.result);
          for (const [k, v] of Object.entries(obj)) if (k.startsWith('sctmg_')) localStorage.setItem(k, v);
          toast('✅ Backup restored! Reloading...');
          setTimeout(() => window.location.reload(), 600);
        } catch { toast('⚠️ Invalid backup JSON.'); }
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

  function openUnitPickerModal(side) {
    const titleEl = document.getElementById('unitPickerTitle');
    const body = document.getElementById('unitPickerBody');
    if (!body) return;
    if (titleEl) titleEl.textContent = `🔍 Visual HD-2D StarCraft Roster — Choose Unit ${side}`;
    const curId = side === 'A' ? appState.unitAId : appState.unitBId;
    let facFilter = 'All';
    let roleFilter = 'All';
    let q = '';

    const renderPicker = () => {
      const lq = q.trim().toLowerCase();
      const units = getUnits().filter((u) => {
        if (facFilter !== 'All' && u.faction !== facFilter) return false;
        if (roleFilter !== 'All' && u.unitType !== roleFilter) return false;
        if (lq && !u.name.toLowerCase().includes(lq) && !(u.tags || []).some((t) => t.toLowerCase().includes(lq))) return false;
        return true;
      });
      body.innerHTML = `
        <div class="picker-toolbar">
          <input type="search" id="pickerSearchInp" class="input-sm" placeholder="Search unit name or tag (e.g. Zealot, Light, Flying)..." value="${esc(q)}" style="flex:1;min-width:200px;" />
          <div class="tab-strip">
            ${['All', 'Terran', 'Zerg', 'Protoss'].map((f) => `<button type="button" class="tab-btn ${facFilter === f ? 'active' : ''}" data-pk-fac="${f}">${f}</button>`).join('')}
          </div>
          <div class="tab-strip">
            ${['All', 'Hero', 'Core', 'Elite', 'Support', 'Air'].map((r) => `<button type="button" class="tab-btn ${roleFilter === r ? 'active' : ''}" data-pk-role="${r}">${r}</button>`).join('')}
          </div>
        </div>
        <div class="muted" style="font-size:12px;margin-bottom:8px;">Showing <strong>${units.length}</strong> of ${getUnits().length} official StarCraft TMG units · Click any card to deploy as Unit ${side}:</div>
        <div class="visual-picker-grid">
          ${units.map((u) => {
            const spr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getSpritePath(u) : '';
            const baseStr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getBaseSize(u) : '32mm';
            const pr = root.SCTMG_PRICES ? root.SCTMG_PRICES.getUnitPrice(u.id, u.small.models) : null;
            return `
              <button type="button" class="visual-unit-tile faction-border-${u.faction.toLowerCase()} ${u.id === curId ? 'tile-selected' : ''}" data-pk-pick="${esc(u.id)}">
                <div class="vut-sprite-box">${spr ? `<img src="${esc(spr)}" alt="${esc(u.name)}" loading="lazy" />` : ''}</div>
                <div class="vut-info">
                  <div class="vut-name">${esc(u.name)}</div>
                  <div class="vut-meta">
                    <span class="faction-pill faction-${u.faction.toLowerCase()}">${esc(u.faction)}</span>
                    <span class="tag-pill">${esc(u.unitType)}</span>
                    <span class="base-size-pill">⭕ ${esc(baseStr)}</span>
                  </div>
                  <div class="vut-stats">💎 ${u.small.cost} Min · ${u.small.models}m · ARM ${esc(u.stats.armorRaw)} · HP ${u.stats.hp}</div>
                  <div class="vut-price">${pr ? `💰 $${pr.price.toFixed(2)} <span class="muted">(${pr.pctOff}% off)</span>` : '<span class="muted">📦 Wave 3/4 / Summon</span>'}</div>
                </div>
              </button>
            `;
          }).join('') || '<p class="muted">No matching units.</p>'}
        </div>
      `;
      const sr = body.querySelector('#pickerSearchInp');
      if (sr) sr.addEventListener('input', (e) => { q = e.target.value; renderPicker(); const s2 = body.querySelector('#pickerSearchInp'); if (s2) { s2.focus(); s2.setSelectionRange(q.length, q.length); } });
      body.querySelectorAll('[data-pk-fac]').forEach((b) => b.addEventListener('click', () => { facFilter = b.dataset.pkFac; renderPicker(); }));
      body.querySelectorAll('[data-pk-role]').forEach((b) => b.addEventListener('click', () => { roleFilter = b.dataset.pkRole; renderPicker(); }));
      body.querySelectorAll('[data-pk-pick]').forEach((b) => b.addEventListener('click', () => {
        const picked = b.dataset.pkPick;
        closeModal('unitPickerModal');
        selectUnitForSide(side, picked);
        toast(`✅ Deployed ${findUnit(picked).name} as Unit ${side}!`);
      }));
    };
    renderPicker();
    openModal('unitPickerModal');
  }

  function openCounterFinderModal() {
    const uB = findUnit(appState.unitBId);
    const titleEl = document.getElementById('counterFinderTitle');
    const body = document.getElementById('counterFinderBody');
    if (!uB || !body || !root.SCTMG_ENGINE) return;
    if (titleEl) titleEl.textContent = `🎯 Best Counters vs ${uB.name} (${uB.faction} · ${(uB.tags || []).join(', ')})`;

    let facFilter = 'All';
    let sortMode = 'eff'; // eff | dmg | wipe

    const renderCounters = () => {
      const pool = getUnits().filter((u) => facFilter === 'All' || u.faction === facFilter);
      const bModels = getUnitModelsForOpts(uB, appState.bOpts);
      const rows = root.SCTMG_ENGINE.findBestCounters(uB, pool, effectiveSimMode(), {
        defenderOpts: { ...appState.bOpts, modelsAlive: bModels },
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
                    <td><button type="button" class="btn btn-xs btn-primary" data-cf-load="${esc(r.unit.id)}">⚔️ Load Unit A</button></td>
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
        selectUnitForSide('A', uid);
        recomputeAndRender(true);
        toast(`🎯 Loaded top counter ${findUnit(uid).name} vs ${uB.name}!`);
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
      + '<button type="button" id="btnRandomDuel" class="preset-pill preset-random">🎲 Random Duel</button>'
      + '<button type="button" id="btnSaveMatchup" class="preset-pill preset-save" title="Pin current Unit A vs Unit B (with upgrades, abilities &amp; distance) as a 1-click preset!">⭐ Save</button>';

    quickHost.querySelectorAll('[data-qd]').forEach((b) => b.addEventListener('click', () => {
      const q = QUICK_DUELS[Number(b.dataset.qd)];
      appState.unitAId = q.a; appState.unitBId = q.b; appState.combatMode = q.mode;
      appState.aOpts.modelsAlive = null; appState.bOpts.modelsAlive = null;
      appState.aOpts.upgrades = []; appState.bOpts.upgrades = [];
      appState.aOpts.activeAbilities = []; appState.bOpts.activeAbilities = [];
      document.querySelectorAll('#arenaPhaseSwitcher .phase-btn').forEach((x) => x.classList.toggle('active', x.dataset.mode === q.mode));
      recomputeAndRender(true);
    }));
    quickHost.querySelectorAll('[data-sm-load]').forEach((b) => b.addEventListener('click', () => {
      const sm = (appState.savedMatchups || []).find((x) => x.id === b.dataset.smLoad);
      if (!sm) return;
      appState.unitAId = sm.a; appState.unitBId = sm.b; appState.combatMode = sm.mode || 'duel';
      appState.distance = Number(sm.distance) || 10;
      appState.aOpts = { ...appState.aOpts, ...(sm.aOpts || {}) };
      appState.bOpts = { ...appState.bOpts, ...(sm.bOpts || {}) };
      const distInp = document.getElementById('rngCombatDist');
      if (distInp) distInp.value = String(appState.distance);
      const distLbl = document.getElementById('lblCombatDist');
      if (distLbl) distLbl.textContent = `${appState.distance}"`;
      document.querySelectorAll('#arenaPhaseSwitcher .phase-btn').forEach((x) => x.classList.toggle('active', x.dataset.mode === appState.combatMode));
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
      appState.aOpts.modelsAlive = null; appState.bOpts.modelsAlive = null;
      appState.aOpts.activeAbilities = []; appState.bOpts.activeAbilities = [];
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
        distance: appState.distance,
        aOpts: { size: appState.aOpts.size, upgrades: [...(appState.aOpts.upgrades || [])], activeAbilities: [...(appState.aOpts.activeAbilities || [])], siegeMode: Boolean(appState.aOpts.siegeMode) },
        bOpts: { size: appState.bOpts.size, upgrades: [...(appState.bOpts.upgrades || [])], activeAbilities: [...(appState.bOpts.activeAbilities || [])], siegeMode: Boolean(appState.bOpts.siegeMode) },
      });
      if (appState.savedMatchups.length > 6) appState.savedMatchups = appState.savedMatchups.slice(0, 6);
      try { localStorage.setItem(SAVED_MATCHUPS_KEY, JSON.stringify(appState.savedMatchups)); } catch { /* ignore */ }
      renderQuickDuelStrip();
      toast(`⭐ Saved "${label}" to your quick matchup bar!`);
    });
  }

  function openNewcomerModal(initialTab) {
    const body = document.getElementById('guideModalBody');
    let pState = { step: 0, supplyAvail: 6, hitRolls: [], hits: 0, surgeRoll: 0, armRolls: [], kills: 0, claimed: false };

    const renderTab = (tab) => {
      body.innerHTML = `
        <div class="guide-banner-top">
          <div>
            <strong>Brand new to StarCraft: Tabletop Miniatures Game?</strong>
            <div class="muted" style="font-size:12px;">Every step below is verified against Archon Studio's official Rulebook (Parts 1–12).</div>
          </div>
          <button type="button" id="btnStartLiveTour" class="btn btn-sm btn-primary">🎯 Launch 60-Second Live App Tour</button>
        </div>
        <div class="tab-strip" style="margin-bottom:12px;width:100%;">
          <button type="button" class="tab-btn ${tab === 'practice' ? 'active' : ''}" data-gd-tab="practice">🎮 Play 1st Turn</button>
          <button type="button" class="tab-btn ${tab === 'setup' ? 'active' : ''}" data-gd-tab="setup">1️⃣ Setup &amp; Armies</button>
          <button type="button" class="tab-btn ${tab === 'phases' ? 'active' : ''}" data-gd-tab="phases">2️⃣ The 4 Round Phases</button>
          <button type="button" class="tab-btn ${tab === 'combat' ? 'active' : ''}" data-gd-tab="combat">3️⃣ Three-Pool Dice</button>
          <button type="button" class="tab-btn ${tab === 'example' ? 'active' : ''}" data-gd-tab="example">4️⃣ Round-1 Playthrough</button>
          <button type="button" class="tab-btn ${tab === 'races' ? 'active' : ''}" data-gd-tab="races">5️⃣ Pick a Race &amp; Cheat Sheet</button>
        </div>
        ${tab === 'practice' ? `
          <div class="guide-step practice-sim-box">
            <div class="inline-controls" style="justify-content:space-between;margin-bottom:8px;">
              <h4 style="margin:0;">🎮 Interactive 2-Minute Practice: Play Your First StarCraft TMG Turn!</h4>
              <span class="tag-pill">Step ${Math.min(5, pState.step + 1)} / 5</span>
            </div>
            <div class="practice-hud-bar">
              <span>📦 Round 1 Supply Pool: <strong>6</strong> (Available: <strong class="txt-accent">${pState.supplyAvail}</strong>)</span>
              <span>🛡️ Your Marines: <strong>${pState.step >= 1 ? '6 On Board (Supply 1)' : 'In Reserves'}</strong></span>
              <span>🦠 Enemy Zerglings: <strong>${12 - pState.kills}/12</strong> (Supply: <strong>${(12 - pState.kills) >= 7 ? 1 : 0}</strong>)</span>
              <span>🎯 Objective #5: <strong>${pState.claimed ? 'TERRAN (Sticky!)' : 'Neutral'}</strong></span>
            </div>
            ${pState.step === 0 ? `
              <p><strong>Phase 1 — Movement (Deploy from Reserves):</strong> Remember the #1 StarCraft TMG rule — <em>nothing starts on the board!</em> Your 6-model Marine squad costs <strong>1 Supply</strong> (out of your 6 Available Supply in Round 1).</p>
              <button type="button" class="btn btn-primary" id="btnPracNext">🚀 Deploy 6 Marines onto Red Entry Edge (Uses 1 Supply)</button>
            ` : (pState.step === 1 ? `
              <p><strong>Phase 2 — Assault (Pool 1: Roll Attack Dice):</strong> 12 Zerglings sprint to 10" away! Each of your 6 Marines shoots a <strong>C-14 Rifle</strong> (<code>RoA 2</code> = 12 dice hitting on <code>3+</code>) plus 1 colored <strong>Surge Die</strong> (<code>D3</code> vs <em>Light</em>).</p>
              <button type="button" class="btn btn-primary" id="btnPracNext">🎲 Roll 12 Attack Dice + Surge D3!</button>
            ` : (pState.step === 2 ? `
              <p><strong>Step 2 Result — Apply Surge vs Light!</strong> You rolled <strong>${pState.hits}/12 hits</strong> and rolled <strong>${pState.surgeRoll}</strong> on your Surge Die!</p>
              <div class="dice-strip" style="margin-bottom:8px;">${pState.hitRolls.map((r) => `<span class="die-pip ${r >= 3 ? 'die-hit' : 'die-miss'}">${r}</span>`).join('')}</div>
              <p>Because Zerglings have the <strong>Light</strong> tag, up to <strong>${Math.min(pState.hits, pState.surgeRoll)}</strong> of those hits skip Armour completely! Click below to roll Zergling Armour Saves (<code>6+</code>) for the remaining <strong>${Math.max(0, pState.hits - pState.surgeRoll)}</strong> hits.</p>
              <button type="button" class="btn btn-primary" id="btnPracNext">⚡ Apply Surge (${Math.min(pState.hits, pState.surgeRoll)} Bypass) &amp; Roll Armour Saves!</button>
            ` : (pState.step === 3 ? `
              <p><strong>Pool 2 Result — Dynamic Supply Drops Immediately!</strong> Zerglings rolled Armour Saves (<code>6+</code>):</p>
              <div class="dice-strip" style="margin-bottom:8px;">${pState.armRolls.map((r) => `<span class="die-pip ${r >= 6 ? 'die-save' : 'die-fail'}">${r}</span>`).join('') || '<span class="muted">All hits bypassed Armour via Surge!</span>'}</div>
              <p>💥 <strong>${pState.kills} Zerglings</strong> (1 HP each) are eliminated! ${(12 - pState.kills) < 7 ? 'Their surviving squad dropped below 7 models — their <strong>Dynamic Supply immediately fell from 1 → 0!</strong>' : 'Your Marines hold 1 Supply within 3" of Objective #5!'}</p>
              <button type="button" class="btn btn-primary" id="btnPracNext">🏆 Phase 4: Score Sticky Objective #5!</button>
            ` : `
              <p>🎉 <strong>Round 1 Complete — You Just Played StarCraft: TMG!</strong></p>
              <p>Your Marines hold <strong>Sticky Control</strong> of Objective #5 (ties never flip it!), your Exhausted cards refresh, Round 2 Supply Pool escalates to <strong>8</strong>, and whoever trails in VP takes the <strong>First Player Marker</strong>.</p>
              <div class="inline-controls">
                <button type="button" class="btn btn-primary" id="btnPracFinishArena">⚔️ Play Full Marines vs Zerglings Duel in Arena!</button>
                <button type="button" class="btn" id="btnPracRestart">↺ Replay Practice</button>
              </div>
            `)))}
          </div>
        ` : (tab === 'setup' ? `
          <div class="guide-step">
            <h4>Step 1 — Pick Your Scale, Race &amp; Build Your Army (Part 9.1)</h4>
            <p>Choose an Engagement Scale: <strong>Skirmish</strong> (1,000 Minerals / 100 Gas · 36"×36"), <strong>Standard</strong> (2,000 Minerals / 200 Gas · 54"×36"), or <strong>Grand Offensive</strong> (3,000 Minerals / 300 Gas · 72"×36").</p>
            <ul class="guide-list">
              <li>Pick 1 Race — <strong>Terran</strong> (Command Points), <strong>Zerg</strong> (Biomass), or <strong>Protoss</strong> (Psionic Energy) — and 1 <strong>Faction Card</strong> (sets your starting Army Slots &amp; resource income).</li>
              <li>Spend <strong>Vespene Gas (10% of Minerals)</strong> on <strong>Tactical Cards</strong> to unlock extra Hero, Core, Elite, Support &amp; Air slots plus tactical powers.</li>
              <li>Spend <strong>Minerals</strong> on <strong>Units</strong> (Small or Large size) and <strong>Upgrades</strong>. Every Unit's starting <strong>Supply Value</strong> fills that many Army Slots of its role.</li>
            </ul>
          </div>
          <div class="guide-step">
            <h4>Step 2 — Pre-Game Draft &amp; Tabletop Setup (Part 9.2–9.3)</h4>
            <ul class="guide-list">
              <li>Draft <strong>1 Mission Card</strong> (sets Round count, Starting Supply, Extra Supply/Round, and VP scoring) and <strong>1 Deployment Card</strong> (sets Entry Edges and 5 numbered 32mm Mission Markers: 1 &amp; 3 Red, 2 &amp; 4 Blue, 5 Neutral).</li>
              <li>Each Entry Edge creates a <strong>6" Zone of Influence (ZoI)</strong> — enemies can never deploy from Reserves inside your ZoI.</li>
              <li><strong>Crucial StarCraft Rule:</strong> All Units start the game OFF the table in <strong>Reserves</strong> (nothing starts on the board!). Roll-off (2D6) to assign the <strong>First Player Marker</strong> for Round 1.</li>
              <li><strong>Bases Matter (Part 2.3):</strong> All measurements, Line of Sight (top-down 2D), and Engagement Range (1") are strictly base-to-base! Every unit card in this app shows its exact official <strong>Base Size (25mm–150mm)</strong>.</li>
            </ul>
          </div>
        ` : (tab === 'phases' ? `
          <div class="guide-step">
            <h4>Start of Every Round — Refresh &amp; Supply Pool Escalation</h4>
            <p>Every Unit on the table gains <strong>STATIONARY</strong> status (lost the moment any model moves). Your <strong>Supply Pool</strong> increases per the Mission Card (e.g., 6 → 8 → 10 → 12 → <strong>Unlimited in the Final Round!</strong>). You may only deploy Units whose Current Supply ≤ <strong>Available Supply</strong> (Supply Pool − Total Current Supply of your on-board units).</p>
          </div>
          <div class="guide-step">
            <h4>Alternating Activations &amp; The "First-to-Pass" Rule!</h4>
            <p>Players take turns activating <strong>ONE Unit at a time</strong>! Whenever you have no eligible units left (or choose to stop activating), you <strong>Pass</strong>. <strong>The FIRST player to Pass in Phase 1 or Phase 2 immediately claims the First Player Marker for the next Phase!</strong></p>
          </div>
          <div class="guide-step">
            <h4>Phase 1: Movement · Choose 1 Action per Unit</h4>
            <ul class="guide-list">
              <li><strong>Deploy:</strong> Bring a Unit from Reserves onto your Entry Edge (requires Available Supply; cannot end in Enemy 6" ZoI).</li>
              <li><strong>Move:</strong> Pick a <em>Leading Model</em>, move it up to its <strong>SPD</strong> (use the second number like <code>4/7</code> when 1 model remains!), then place the rest in <strong>3" Coherency</strong>.</li>
              <li><strong>Disengage:</strong> Leave 1" Engagement Range (cannot Shoot or Charge in Phase 2 unless your Supply &gt; Enemy Combined Supply = <em>Tactical Mass</em>).</li>
              <li><strong>Hold:</strong> Stay put (keeps <code>STATIONARY</code> status).</li>
            </ul>
          </div>
          <div class="guide-step">
            <h4>Phase 2: Assault · Choose 1 Action per Unit</h4>
            <ul class="guide-list">
              <li><strong>Ranged Attack:</strong> Shoot an Unengaged Enemy (unless weapon has <code>PINPOINT</code>) within Range &amp; LoS whose Combat Tag matches <code>TGT</code>.</li>
              <li><strong>Charge:</strong> Unengaged Ground Units only (Flying units can never Charge or be Charged). Roll <strong>1D6 + SPD</strong> (no LoS needed!) to move within 1" Engagement Range, then immediately trigger any <code>IMPACT (X) Y+</code> hits!</li>
              <li><strong>Run / Hold:</strong> Extra movement action or hold position.</li>
            </ul>
          </div>
          <div class="guide-step">
            <h4>Phase 3: Combat &amp; Phase 4: Scoring &amp; Cleanup</h4>
            <ul class="guide-list">
              <li><strong>Phase 3 (Combat):</strong> Mandatory! Alternate activating Engaged Ground Units. Optionally <strong>Close Ranks</strong> up to 3" closer, then models in the <strong>Fighting Rank</strong> (within 1") + <strong>Supporting Rank</strong> (Base-to-Base with Fighting Rank) strike with Combat Phase weapons.</li>
              <li><strong>Phase 4 (Scoring &amp; Cleanup):</strong> Compare Total Supply within <strong>3"</strong> of each Mission Marker (<strong>Control is Sticky</strong> — ties never flip control!). Score Mission VP → resolve End-of-Round effects → refresh all Exhausted Faction/Tactical Cards → <strong>player with FEWER VP takes the First Player Marker</strong> for next Round (tie = 2D6 Roll-Off)!</li>
            </ul>
          </div>
        ` : (tab === 'combat' ? `
          <div class="guide-step">
            <h4>The Three-Pool Attack Sequence (Part 8.7.4 &amp; 8.8.1)</h4>
            <ol class="guide-list">
              <li><strong>Pool 1 — Attack Pool (Roll to Hit):</strong> Roll <code>RoA</code> D6 per eligible model + <strong>1 colored Surge Die</strong> (<code>D3</code>, <code>D3+1</code>, or <code>D6</code>). Modifiers adjust the Target Number (strictly clamped <strong>2+ to 6+</strong>; natural 6 always succeeds, natural 1 always fails). Hits move to the <strong>Armour Pool</strong>. (<code>PRECISION (X)</code> salvages up to X misses!)</li>
              <li><strong>Resolve Surge &amp; Critical Hit:</strong> If the target has a matching <strong>Combat Tag</strong> (e.g., <em>Light</em> or <em>Armoured</em>), pluck up to the Surge Die result (plus <code>CRITICAL HIT (X)</code>, minus defender <code>DODGE (X)</code>) directly out of the Armour Pool into the <strong>Damage Pool</strong> — bypassing Armour completely!</li>
              <li><strong>Pool 2 — Armour Pool (Armour Saves):</strong> Defender rolls remaining Armour Pool dice vs <strong>ARM</strong>. Results ≥ ARM are saved; failures move to the <strong>Damage Pool</strong>. (<code>TOUGH (X)</code> converts up to X failed saves into successes!)</li>
              <li><strong>Pool 3 — Conditional Evade Roll:</strong> Rolled ONLY if defender has an <strong>EVA</strong> stat AND is granted Evade by <strong>HIGH GROUND (Size 3+)</strong> vs lower shooters, <strong>Engaged</strong> vs Ranged, <strong>HIDDEN</strong>, <strong>BURROWED</strong>, <strong>INDIRECT FIRE (No LoS)</strong>, or an Ability (e.g. Combat Shield / Precognition). <code>ANTI-EVADE (X)</code> worsens Evade by X.</li>
              <li><strong>Damage, Shields &amp; Dynamic Supply:</strong> Multiply surviving dice by <strong>DMG</strong> (note: <code>PIERCE [Tag] (X)</code> upgrades weapon DMG to X against matching tags!). Protoss <strong>SHLD</strong> adds to the 1st model's HP until broken. Remove Visible models (or Priority 1→2→3 when Engaged) and immediately update the unit's <strong>Current Supply Value</strong>!</li>
            </ol>
          </div>
        ` : (tab === 'example' ? `
          <div class="guide-step">
            <h4>Worked Round-1 Example: Terran (Raynor) vs Zerg (Kerrigan)</h4>
            <p><strong>Mission:</strong> Supply Drop (5 Rounds · Starting Supply: 6 · +2 Supply/Round). Terran wins the 2D6 Roll-Off and holds the First Player Marker.</p>
            <ol class="guide-list">
              <li><strong>Phase 1 (Movement):</strong> Terran activates first and <strong>Deploys</strong> a 6-model Marine squad (1 Supply, 5 Available) from the Red Entry Edge toward Center Marker #5. Zerg responds by Deploying 12 Zerglings (1 Supply) and 2 Hydralisks (2 Supply) across the midfield. Terran runs out of units to deploy first and <strong>Passes</strong> → Terran keeps the First Player Marker for Phase 2!</li>
              <li><strong>Phase 2 (Assault):</strong> Terran activates Marines (10" away) and shoots <strong>C-14 Rifles</strong> (6 models × RoA 2 = 12D6 hitting on <code>3+</code> + Surge <code>D3</code> vs <em>Light</em>). 8 dice hit; Surge rolls a <code>2</code>, immediately bypassing Zergling Armour (<code>6+</code>) straight to Damage! Zerg rolls 6 Armour dice, saves 1, taking 2 + 5 = <strong>7 Damage</strong> → 7 Zerglings (1 HP each) die immediately! Their Supply drops from <strong>1 → 0</strong>!</li>
              <li><strong>Zerg Counter-Charge:</strong> The 5 surviving Zerglings activate and declare a <strong>Charge</strong> (SPD 4" + D6 roll of 5 = 9" + 1" ER = 10" — success!). Their passive <strong>Devastating Charge</strong> triggers <code>IMPACT (1) 5+</code> (5 dice, 2 hits → Marines save 1 on 5+ → 1 Damage Marker).</li>
              <li><strong>Phase 3 (Combat):</strong> Both squads are now Engaged! Zerglings strike with <strong>Claws</strong> (5 models × RoA 2 = 10D6 on 4+ + Surge D3 vs Light), slaying 2 Marines. Surviving 4 Marines strike back with <strong>Strike</strong>.</li>
              <li><strong>Phase 4 (Scoring &amp; Cleanup):</strong> Marines still have 4 models (Supply 1) within 3" of Marker #5 vs Zerglings' 5 models (Supply 0) — Terran claims Sticky Control of Marker #5 and scores VP! Exhausted cards flip Ready, and Zerg (trailing in VP) takes the <strong>First Player Marker</strong> for Round 2 (Supply Pool rises to 8)!</li>
            </ol>
            <div style="margin-top:8px;">
              <button type="button" id="btnLoadWorkedExample" class="btn btn-sm btn-primary">⚔️ Play This Exact Marines vs Zerglings Duel in the HD-2D Arena!</button>
            </div>
          </div>
        ` : `
          <div class="guide-step">
            <h4>🚀 Which Race Should I Pick First?</h4>
            <div class="race-picker-grid">
              <div class="race-guide-card faction-border-terran">
                <h5>🛡️ Terran <span class="tag-pill">⭐ Easiest First Race</span></h5>
                <p><strong>Playstyle:</strong> Versatile sci-fi gunline — durable Marines, Medics, and long-range Siege Tanks powered by <strong>Command Points</strong>.</p>
                <p class="muted" style="font-size:12px;">Great if you love shooting tactics, combined arms &amp; iconic heroes like Jim Raynor and Nova.</p>
                <div class="inline-controls" style="margin-top:6px;">
                  <button type="button" class="btn btn-xs btn-primary" data-pick-race-army="Terran">🛡️ Load Terran Starter</button>
                  <button type="button" class="btn btn-xs" data-pick-race-duel="marine|zergling">⚔️ Test in Arena</button>
                </div>
              </div>
              <div class="race-guide-card faction-border-zerg">
                <h5>🦠 Zerg <span class="tag-pill">⚡ Fast Swarm Rush</span></h5>
                <p><strong>Playstyle:</strong> Relentless melee swarms, acid shooters, underground Burrow ambushes &amp; Queen evolutions powered by <strong>Biomass</strong>.</p>
                <p class="muted" style="font-size:12px;">Great if you love overwhelming numbers, fast charges &amp; Sarah Kerrigan.</p>
                <div class="inline-controls" style="margin-top:6px;">
                  <button type="button" class="btn btn-xs btn-primary" data-pick-race-army="Zerg">🦠 Load Zerg Starter</button>
                  <button type="button" class="btn btn-xs" data-pick-race-duel="zergling|marine">⚔️ Test in Arena</button>
                </div>
              </div>
              <div class="race-guide-card faction-border-protoss">
                <h5>💠 Protoss <span class="tag-pill">💎 Elite &amp; Fewest Models</span></h5>
                <p><strong>Playstyle:</strong> High-tech warriors with rechargeable <strong>Plasma Shields</strong>, devastating Psi Blades &amp; Psionic Storms powered by <strong>Psionic Energy</strong>.</p>
                <p class="muted" style="font-size:12px;">Great if you want tough, forgiving units and fewer miniatures to build &amp; paint!</p>
                <div class="inline-controls" style="margin-top:6px;">
                  <button type="button" class="btn btn-xs btn-primary" data-pick-race-army="Protoss">💠 Load Protoss Starter</button>
                  <button type="button" class="btn btn-xs" data-pick-race-duel="zealot|hydralisk">⚔️ Test in Arena</button>
                </div>
              </div>
            </div>
          </div>
          <div class="guide-step">
            <h4>📋 1-Minute Stat &amp; Weapon Symbol Cheat Sheet</h4>
            <div class="cheat-grid">
              <div><code>SHLD</code> <strong>Shield:</strong> Extra Protoss HP buffer on the 1st model until broken.</div>
              <div><code>SPD</code> <strong>Speed:</strong> Move inches (e.g. <code>4/7</code> = 7" when 1 model is left).</div>
              <div><code>ARM</code> <strong>Armour:</strong> Roll this or higher on D6 to block hits (lower = tougher!).</div>
              <div><code>EVA</code> <strong>Evade:</strong> Bonus second save when granted by High Ground, Cover, or Abilities.</div>
              <div><code>HP</code> <strong>Hit Points:</strong> Damage needed to remove 1 model from the squad.</div>
              <div><code>SIZ</code> <strong>Size:</strong> Physical stature (1–5); Size 3+ grants High Ground cover.</div>
              <div><code>RoA</code> <strong>Rate of Attack:</strong> How many D6 dice each model rolls to hit.</div>
              <div><code>SURGE / S.DIE</code> <strong>Surge:</strong> Bonus dice that skip Armour when target matches the Surge Tag!</div>
              <div><code>Supply</code> <strong>Dynamic Supply:</strong> Determines Reserves deployment &amp; shrinks as models die!</div>
              <div><code>Base (mm)</code> <strong>Base Size:</strong> Official Archon Studio base diameter — all ranges are base-to-base!</div>
            </div>
          </div>
        `))))}
      `;

      body.querySelectorAll('[data-gd-tab]').forEach((b) => b.addEventListener('click', () => renderTab(b.dataset.gdTab)));
      const pNext = body.querySelector('#btnPracNext');
      if (pNext) pNext.addEventListener('click', () => {
        if (pState.step === 0) {
          pState.supplyAvail = 5;
          pState.step = 1;
          if (root.SCTMG_SFX && root.SCTMG_SFX.playWarpIn) root.SCTMG_SFX.playWarpIn();
        } else if (pState.step === 1) {
          pState.hitRolls = Array.from({ length: 12 }, () => Math.floor(Math.random() * 6) + 1);
          pState.hits = pState.hitRolls.filter((r) => r >= 3).length;
          if (pState.hits < 4) { pState.hitRolls[0] = 5; pState.hitRolls[1] = 4; pState.hitRolls[2] = 6; pState.hitRolls[3] = 3; pState.hits = pState.hitRolls.filter((r) => r >= 3).length; }
          pState.surgeRoll = Math.floor(Math.random() * 3) + 1;
          pState.step = 2;
          if (root.SCTMG_SFX) root.SCTMG_SFX.playWeaponVfx ? root.SCTMG_SFX.playWeaponVfx('gauss_burst', 'Terran', 'assault') : root.SCTMG_SFX.playDiceRoll();
        } else if (pState.step === 2) {
          const bypass = Math.min(pState.hits, pState.surgeRoll);
          const armPool = Math.max(0, pState.hits - bypass);
          pState.armRolls = Array.from({ length: armPool }, () => Math.floor(Math.random() * 6) + 1);
          const armFails = pState.armRolls.filter((r) => r < 6).length;
          pState.kills = Math.min(12, bypass + armFails);
          pState.step = 3;
          if (root.SCTMG_SFX) root.SCTMG_SFX.playSurge();
        } else if (pState.step === 3) {
          pState.claimed = true;
          pState.step = 4;
          if (root.SCTMG_SFX) root.SCTMG_SFX.playVictory();
        }
        renderTab('practice');
      });
      const pRestart = body.querySelector('#btnPracRestart');
      if (pRestart) pRestart.addEventListener('click', () => {
        pState = { step: 0, supplyAvail: 6, hitRolls: [], hits: 0, surgeRoll: 0, armRolls: [], kills: 0, claimed: false };
        renderTab('practice');
      });
      const pArena = body.querySelector('#btnPracFinishArena');
      if (pArena) pArena.addEventListener('click', () => {
        closeModal('guideModal');
        selectUnitForSide('A', 'marine');
        selectUnitForSide('B', 'zergling');
        appState.combatMode = 'duel';
        switchView('arena');
        recomputeAndRender(true);
      });
      const startTour = body.querySelector('#btnStartLiveTour');
      if (startTour) startTour.addEventListener('click', () => { closeModal('guideModal'); tourIdx = 0; renderTourStep(); });
      body.querySelectorAll('[data-pick-race-army]').forEach((b) => b.addEventListener('click', () => {
        const fac = b.dataset.pickRaceArmy;
        closeModal('guideModal');
        if (root.SCTMG_ARMY_BUILDER && root.SCTMG_ARMY_BUILDER.loadStarterByFaction) {
          root.SCTMG_ARMY_BUILDER.loadStarterByFaction(fac);
        }
        switchView('army');
      }));
      body.querySelectorAll('[data-pick-race-duel]').forEach((b) => b.addEventListener('click', () => {
        const [idA, idB] = b.dataset.pickRaceDuel.split('|');
        closeModal('guideModal');
        appState.unitAId = idA; appState.unitBId = idB; appState.combatMode = 'duel';
        appState.aOpts.modelsAlive = null; appState.bOpts.modelsAlive = null;
        switchView('arena');
        recomputeAndRender(true);
      }));
      const loadEx = body.querySelector('#btnLoadWorkedExample');
      if (loadEx) loadEx.addEventListener('click', () => {
        closeModal('guideModal');
        appState.unitAId = 'marine';
        appState.unitBId = 'zergling';
        appState.combatMode = 'duel';
        appState.distance = 10;
        appState.aOpts.size = 'small'; appState.aOpts.modelsAlive = 6;
        appState.bOpts.size = 'small'; appState.bOpts.modelsAlive = 12;
        switchView('arena');
        recomputeAndRender(true);
      });
    };
    renderTab(initialTab || 'setup');
    openModal('guideModal');
  }

  function switchView(viewName) {
    appState.view = viewName;
    document.querySelectorAll('.app-view-tab, .mob-nav-btn').forEach((b) => {
      const on = b.dataset.appView === viewName;
      b.classList.toggle('active', on);
      if (b.hasAttribute('aria-selected')) b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    document.querySelectorAll('.workspace-pane').forEach((p) => {
      p.classList.toggle('active', p.id === viewName + 'Workspace');
    });
    const arenaCmd = document.getElementById('arenaCommandRow');
    if (arenaCmd) arenaCmd.style.display = viewName === 'arena' ? '' : 'none';
    if (viewName === 'arena' && root.SCTMG_ARENA) setTimeout(() => root.SCTMG_ARENA.resize(), 40);
    if (viewName === 'map' && root.SCTMG_TACTICAL_MAP) root.SCTMG_TACTICAL_MAP.render();
  }

  let deferredPwaPrompt = null;
  let wakeLockSentinel = null;

  function wireGlobalEvents() {
    document.querySelectorAll('.app-view-tab, .mob-nav-btn').forEach((b) => b.addEventListener('click', () => {
      switchView(b.dataset.appView);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }));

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

    document.querySelectorAll('#arenaPhaseSwitcher .phase-btn').forEach((b) => b.addEventListener('click', () => {
      appState.combatMode = b.dataset.mode;
      document.querySelectorAll('#arenaPhaseSwitcher .phase-btn').forEach((x) => x.classList.toggle('active', x === b));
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
      renderActiveDeck(uA, uB, { ...appState.aOpts, modelsAlive: getUnitModelsForOpts(uA, appState.aOpts) }, { ...appState.bOpts, modelsAlive: getUnitModelsForOpts(uB, appState.bOpts) });
    }));

    document.querySelectorAll('#chartMetricTabs [data-metric]').forEach((b) => b.addEventListener('click', () => {
      appState.chartMetric = b.dataset.metric;
      document.querySelectorAll('#chartMetricTabs [data-metric]').forEach((x) => x.classList.toggle('active', x === b));
      drawProbChart();
    }));

    renderQuickDuelStrip();

    const on = (id, ev, fn) => { const el = document.getElementById(id); if (el) el.addEventListener(ev, fn); };
    on('btnRollDice', 'click', () => recomputeAndRender(true));
    on('btnSwapUnits', 'click', () => {
      const tmpId = appState.unitAId; appState.unitAId = appState.unitBId; appState.unitBId = tmpId;
      const tmpO = appState.aOpts; appState.aOpts = appState.bOpts; appState.bOpts = tmpO;
      recomputeAndRender(false);
    });
    on('btnArenaPlay', 'click', () => root.SCTMG_ARENA && root.SCTMG_ARENA.togglePlay());
    on('btnArenaStep', 'click', () => root.SCTMG_ARENA && root.SCTMG_ARENA.advanceStep());
    on('btnArenaReplay', 'click', () => root.SCTMG_ARENA && root.SCTMG_ARENA.replay());
    on('btnArenaSkip', 'click', () => root.SCTMG_ARENA && root.SCTMG_ARENA.skipToEnd());
    on('btnReverseFirst', 'click', () => {
      appState.firstStrike = appState.firstStrike === 'A' ? 'B' : 'A';
      document.getElementById('btnReverseFirst').textContent = `⚡ First: Unit ${appState.firstStrike}`;
      recomputeAndRender(false);
    });
    on('btnCopySummary', 'click', () => {
      if (!lastSim) return;
      const uA = findUnit(appState.unitAId), uB = findUnit(appState.unitBId);
      const bA = root.SCTMG_MODELS ? root.SCTMG_MODELS.getBaseSize(uA, appState.aOpts) : '32mm';
      const bB = root.SCTMG_MODELS ? root.SCTMG_MODELS.getBaseSize(uB, appState.bOpts) : '32mm';
      const txt = [
        `⚔️ StarCraft TMG Matchup: ${uA.name} (${uA.faction}, ${bA}) vs ${uB.name} (${uB.faction}, ${bB}) [${appState.combatMode} @ ${appState.distance}"]`,
        `• Expected Damage: ${lastSim.avgDamage} (Median ${lastSim.medianDamage}, P10–P90: ${lastSim.p10Damage}–${lastSim.p90Damage})`,
        `• Models Slain: ${lastSim.avgKills} | Wipe Odds: ${Math.round(lastSim.wipeProb * 100)}% | Surge/Crit Bypass: ${lastSim.funnel.avgSurgeBypass}`,
        lastWinRate ? `• Full Duel Win Rate: ${uA.name} ${Math.round(lastWinRate.winRateA * 100)}% vs ${uB.name} ${Math.round(lastWinRate.winRateB * 100)}%` : `• Mineral Efficiency: ${lastSim.mineralsEfficiency}×`,
        `🔗 https://sil3ntazn.github.io/starcraft-tmg-dice-calculator/?a=${encodeURIComponent(uA.id)}&b=${encodeURIComponent(uB.id)}&mode=${encodeURIComponent(appState.combatMode)}`,
      ].join('\n');
      if (navigator.clipboard) navigator.clipboard.writeText(txt).catch(() => {});
      toast('📋 Matchup summary copied for Discord/chat!');
    });
    on('selArenaBiome', 'change', (e) => root.SCTMG_ARENA && root.SCTMG_ARENA.setBiome(e.target.value));
    document.querySelectorAll('#arenaSpeedTabs [data-speed]').forEach((b) => b.addEventListener('click', () => {
      document.querySelectorAll('#arenaSpeedTabs [data-speed]').forEach((x) => x.classList.toggle('active', x === b));
      if (root.SCTMG_ARENA) root.SCTMG_ARENA.setSpeed(Number(b.dataset.speed));
    }));
    on('btnArenaSfxToggle', 'click', () => {
      if (!root.SCTMG_SFX) return;
      const next = !root.SCTMG_SFX.isEnabled();
      root.SCTMG_SFX.setEnabled(next);
      document.getElementById('btnArenaSfxToggle').textContent = next ? '🔊 SFX' : '🔇 Muted';
    });
    on('rngArenaSfxVol', 'input', (e) => root.SCTMG_SFX && root.SCTMG_SFX.setVolume(Number(e.target.value) / 100));
    on('rngCombatDist', 'input', (e) => {
      appState.distance = Number(e.target.value);
      document.getElementById('lblCombatDist').textContent = `${appState.distance}"`;
      recomputeAndRender(false);
    });

    on('btnRulesGlossary', 'click', () => openRulesModal(''));
    on('btnBaseGuide', 'click', () => openBaseGuideModal(''));
    on('btnNewcomerTour', 'click', openNewcomerModal);
    on('btnShareApp', 'click', () => openShareModal());
    on('btnColorblindToggle', 'click', () => {
      appState.colorblind = !appState.colorblind;
      document.documentElement.toggleAttribute('data-colorblind', appState.colorblind);
      toast(appState.colorblind ? '👁️ Colorblind-Safe Palette ON' : '👁️ Default Palette restored');
    });
    on('btnThemeToggle', 'click', () => {
      const order = ['dark', 'oled', 'light'];
      appState.theme = order[(order.indexOf(appState.theme) + 1) % order.length];
      document.documentElement.setAttribute('data-theme', appState.theme);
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
    document.querySelectorAll('.modal-backdrop').forEach((m) => m.addEventListener('click', (e) => { if (e.target === m) m.classList.remove('open'); }));

    // Keyboard shortcuts
    document.addEventListener('keydown', (e) => {
      if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
      if (e.code === 'Space' && appState.view === 'arena') { e.preventDefault(); root.SCTMG_ARENA && root.SCTMG_ARENA.togglePlay(); }
      else if (e.key === 'ArrowRight' && appState.view === 'arena') { root.SCTMG_ARENA && root.SCTMG_ARENA.advanceStep(); }
      else if (e.key.toLowerCase() === 'r' && appState.view === 'arena') { recomputeAndRender(true); }
      else if (e.key.toLowerCase() === 's' && appState.view === 'arena') { document.getElementById('btnReverseFirst').click(); }
    });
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
          recomputeAndRender(false);
          if (root.SCTMG_ARMY_BUILDER) root.SCTMG_ARMY_BUILDER.render();
          if (root.SCTMG_SCOREBOARD) root.SCTMG_SCOREBOARD.render();
        }
      });
    }

    loadPersistedSettings();

    if (root.SCTMG_ARENA) {
      root.SCTMG_ARENA.init(document.getElementById('arenaCanvas'), {
        onStepChange: (pb) => {
          const playBtn = document.getElementById('btnArenaPlay');
          if (playBtn) playBtn.textContent = pb.playing ? '⏸ Pause' : '▶ Play';
          root.SCTMG_ARENA.renderWoundsHud(document.getElementById('arenaWoundsHud'));
          root.SCTMG_ARENA.renderDiceConsole(document.getElementById('arenaDiceConsole'));
        },
        onDistanceChange: (newDist) => {
          appState.distance = Math.max(1, Math.min(24, Number(newDist) || 1));
          const sl = document.getElementById('rngCombatDist');
          const lbl = document.getElementById('lblCombatDist');
          if (sl) sl.value = String(appState.distance);
          if (lbl) lbl.textContent = `${appState.distance}"`;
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
          if (side === 'A') { appState.unitAId = unitId; appState.aOpts.size = size; appState.aOpts.modelsAlive = null; appState.aOpts.upgrades = [...upgrades]; }
          else { appState.unitBId = unitId; appState.bOpts.size = size; appState.bOpts.modelsAlive = null; appState.bOpts.upgrades = [...upgrades]; }
          switchView('arena');
          recomputeAndRender(true);
          toast(`⚔️ Loaded unit into Unit ${side} on Dice Arena!`);
        },
        onShareArmy: (army, seed) => {
          const url = `${window.location.origin}${window.location.pathname}?v=army&seed=${encodeURIComponent(seed)}`;
          openShareModal(`📱 Share "${army.name}" (Seed & QR)`, url, seed);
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
      });
    }

    if (root.SCTMG_SCOREBOARD) {
      root.SCTMG_SCOREBOARD.init(document.getElementById('scoreboardRoot'), {
        onToast: toast,
        onBadgeUpdate: (txt) => {
          const b = document.getElementById('scoreTabBadge');
          if (b) b.textContent = txt;
        },
      });
    }

    wireGlobalEvents();
    setUiMode(appState.uiMode, true);
    switchView(appState.view);
    recomputeAndRender(false);

    // Silent real-time version check on boot against sc.starcraft-tmg.com!
    if (root.SCTMG_LIVE_FEED) {
      setTimeout(() => root.SCTMG_LIVE_FEED.checkForLiveUpdates({ force: false }), 1200);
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

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', boot);
  }
}(typeof self !== 'undefined' ? self : this));
