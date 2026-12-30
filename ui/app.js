/**
 * StarCraft TMG — Command Center & HD-2D Visual Dice Arena Main App Orchestrator (v1.0)
 */
(function (root) {
  'use strict';

  const PHOTOS_KEY = 'sctmg_custom_photos_v1';
  const OVERRIDES_KEY = 'sctmg_rule_overrides_v1';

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
    aOpts: { size: 'small', modelsAlive: null, upgrades: [], hitMod: 0, roaMod: 0, armorMod: 0, evadeMod: 0, precision: 0, tough: 0, dodge: 0, siegeMode: false, stimpack: false, highGround: false, engaged: false, hidden: false, burrowed: false, stationary: false, evadeGranted: false, noLos: false },
    bOpts: { size: 'small', modelsAlive: null, upgrades: [], hitMod: 0, roaMod: 0, armorMod: 0, evadeMod: 0, precision: 0, tough: 0, dodge: 0, siegeMode: false, stimpack: false, highGround: false, engaged: false, hidden: false, burrowed: false, stationary: false, evadeGranted: false, noLos: false },
    focusExtraIds: ['marauder', ''],
    pinnedBuild: null,
    chargeDist: 8,
    chargeMode: 'd6',
    overrides: { ...(root.SCTMG_ENGINE ? root.SCTMG_ENGINE.DEFAULT_OVERRIDES : {}) },
    customPhotos: {},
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
      root.SCTMG_ARENA.setCustomPhotos(appState.customPhotos);
      root.SCTMG_ARENA.loadDuel(uA, uB, lastDuel, aO, bO, autoPlayDuel);
      root.SCTMG_ARENA.renderWoundsHud(document.getElementById('arenaWoundsHud'));
      root.SCTMG_ARENA.renderDiceConsole(document.getElementById('arenaDiceConsole'));
    }

    renderBeginnerBanner(uA, uB, aO, bO);
    renderKpiStrip(uA, uB, aO, bO);
    renderUnitCard('A', uA, aO, document.getElementById('attackerPanel'));
    renderUnitCard('B', uB, bO, document.getElementById('defenderPanel'));
    renderActiveDeck(uA, uB, aO, bO);
    updateCatalogHeader();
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
      <div class="insight-main"><strong>${verdict}</strong></div>
      <div class="insight-sub">${surgeHint} ${lastWinRate ? ` · Full Duel Win Rate: <strong>${uA.name} ${Math.round(lastWinRate.winRateA * 100)}%</strong> vs <strong>${uB.name} ${Math.round(lastWinRate.winRateB * 100)}%</strong>` : ''}</div>
    `;
  }

  function renderKpiStrip(uA, uB, aO, bO) {
    const el = document.getElementById('kpiStrip');
    if (!el || !lastSim) return;
    const prA = root.SCTMG_PRICES ? root.SCTMG_PRICES.getUnitPrice(uA.id, aO.modelsAlive) : null;
    const prB = root.SCTMG_PRICES ? root.SCTMG_PRICES.getUnitPrice(uB.id, bO.modelsAlive) : null;
    const costA = getUnitMineralsForOpts(uA, aO);
    const costB = getUnitMineralsForOpts(uB, bO);
    el.innerHTML = `
      <div class="kpi-tile">
        <span>Expected Damage</span>
        <strong>${lastSim.avgDamage}</strong>
        <small>Median ${lastSim.medianDamage} · P10–P90: ${lastSim.p10Damage}–${lastSim.p90Damage}</small>
      </div>
      <div class="kpi-tile">
        <span>Models Slain / Wipe %</span>
        <strong>${lastSim.avgKills} / ${bO.modelsAlive}</strong>
        <small>${Math.round(lastSim.wipeProb * 100)}% Full Wipe${lastSim.shieldBreakProb > 0 ? ` · ${Math.round(lastSim.shieldBreakProb * 100)}% Shield Break` : ''}</small>
      </div>
      <div class="kpi-tile">
        <span>Supply Eroded</span>
        <strong>-${lastSim.avgSupplyLost} Sup</strong>
        <small>Surge/Crit Bypass: ${lastSim.funnel.avgSurgeBypass} dice</small>
      </div>
      <div class="kpi-tile">
        <span>${lastWinRate ? 'Full Duel Win Rate' : 'Mineral Efficiency'}</span>
        <strong>${lastWinRate ? `${Math.round(lastWinRate.winRateA * 100)}%` : `${lastSim.mineralsEfficiency}×`}</strong>
        <small>${lastWinRate ? `vs ${Math.round(lastWinRate.winRateB * 100)}% (${lastWinRate.avgRounds} rds)` : `Kills ~${lastSim.expectedMineralsKilled} of ${costB} Min (${costA} Min atk)`}</small>
      </div>
      <div class="kpi-tile kpi-price">
        <span>💰 ThriftHammer Box Cost</span>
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
    const hasSiege = (unit.weapons || []).some((w) => (w.effectsRaw || '').toUpperCase().includes('SIEGE MODE'));

    host.innerHTML = `
      <div class="unit-selector-row">
        <select class="input-full unit-sel" data-side-unit="${side}" aria-label="Select Unit ${side}">
          ${Object.entries(byFac).map(([fac, list]) => `
            <optgroup label="${fac} (${list.length})">
              ${list.map((u) => `<option value="${esc(u.id)}" ${u.id === unit.id ? 'selected' : ''}>${esc(u.name)} (${u.unitType} · ${u.small.cost} Min)</option>`).join('')}
            </optgroup>
          `).join('')}
        </select>
        ${unit.large ? `
          <div class="tab-strip">
            <button type="button" class="tab-btn ${opts.size === 'small' ? 'active' : ''}" data-side-size="${side}|small">S (${unit.small.models})</button>
            <button type="button" class="tab-btn ${opts.size === 'large' ? 'active' : ''}" data-side-size="${side}|large">L (${unit.large.models})</button>
          </div>` : ''}
      </div>

      <div class="unit-meta-row">
        <span class="faction-pill faction-${unit.faction.toLowerCase()}">${esc(unit.faction)}</span>
        <span class="tag-pill">${esc(unit.unitType)}</span>
        <span>Models: <input type="number" class="input-xs" data-side-models="${side}" min="1" max="${tier.models}" value="${opts.modelsAlive}" />/${tier.models}</span>
        <span>💎 <strong>${curMin}</strong> Min</span>
        <span>📦 <strong>${curSup}</strong> Sup</span>
        <label class="btn btn-xs photo-upload-lbl" title="Upload photo of your painted miniature to show in the HD-2D Arena!">
          📸 Photo <input type="file" accept="image/*" data-side-photo="${side}" hidden />
        </label>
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
        <div><span>SHLD</span><strong>${esc(unit.stats.shieldRaw)}</strong></div>
        <div><span>SPD</span><strong>${esc(unit.stats.speedRaw)}</strong></div>
        <div><span>EVA</span><strong>${esc(unit.stats.evadeRaw)}</strong></div>
        <div><span>ARM</span><strong>${esc(unit.stats.armorRaw)}</strong></div>
        <div><span>HP</span><strong>${unit.stats.hp}</strong></div>
        <div><span>SIZ</span><strong>${esc(unit.stats.sizeRaw)}</strong></div>
      </div>

      <div class="tags-row">
        ${(unit.tags || []).map((t) => `<span class="combat-tag-pill">${esc(t)}</span>`).join('')}
      </div>

      <!-- WEAPONS TABLE -->
      <div class="table-scroll" style="margin-top:8px;">
        <table class="weapon-table">
          <thead><tr><th>Weapon</th><th>Ph</th><th>RNG</th><th>TGT</th><th>RoA</th><th>HIT</th><th>SURGE</th><th>S.DIE</th><th>DMG</th><th>Keywords</th></tr></thead>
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
                <td>${(w.effects || []).map((ef) => `<button type="button" class="kw-pill" data-kw-lookup="${esc(ef)}">${esc(ef)}</button>`).join(' ') || '—'}</td>
              </tr>
            `).join('') || '<tr><td colspan="10" class="muted">No direct weapons (Utility / Summon unit)</td></tr>'}
          </tbody>
        </table>
      </div>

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

      <!-- TACTICAL CONDITIONS & BUFFS -->
      <div class="unit-subsec">
        <div class="subsec-lbl">Tactical Statuses &amp; Combat Buffs</div>
        <div class="status-chips">
          ${hasSiege ? `<button type="button" class="status-chip ${opts.siegeMode ? 'active' : ''}" data-side-bool="${side}|siegeMode">💣 Siege Mode</button>` : ''}
          ${isA ? `<button type="button" class="status-chip ${opts.stimpack ? 'active' : ''}" data-side-bool="${side}|stimpack">💉 Stimpack (+1 RoA)</button>` : ''}
          <button type="button" class="status-chip ${opts.highGround ? 'active' : ''}" data-side-bool="${side}|highGround">⛰️ High Ground</button>
          <button type="button" class="status-chip ${opts.evadeGranted ? 'active' : ''}" data-side-bool="${side}|evadeGranted">🛡️ Evade Granted</button>
          <button type="button" class="status-chip ${opts.engaged ? 'active' : ''}" data-side-bool="${side}|engaged">⚔️ Engaged</button>
          <button type="button" class="status-chip ${opts.hidden ? 'active' : ''}" data-side-bool="${side}|hidden">👁️ Hidden</button>
          <button type="button" class="status-chip ${opts.burrowed ? 'active' : ''}" data-side-bool="${side}|burrowed">🕳️ Burrowed</button>
          <button type="button" class="status-chip ${opts.stationary ? 'active' : ''}" data-side-bool="${side}|stationary">⚓ Stationary</button>
        </div>
        <div class="mods-mini-grid">
          <label>Hit Mod <select class="input-xs" data-side-num="${side}|hitMod">${[-2, -1, 0, 1, 2].map((v) => `<option value="${v}" ${opts.hitMod === v ? 'selected' : ''}>${v >= 0 ? '+' + v : v}</option>`).join('')}</select></label>
          <label>Arm Mod <select class="input-xs" data-side-num="${side}|armorMod">${[-2, -1, 0, 1, 2].map((v) => `<option value="${v}" ${opts.armorMod === v ? 'selected' : ''}>${v >= 0 ? '+' + v : v}</option>`).join('')}</select></label>
          <label>Precision <input type="number" class="input-xs" min="0" max="10" data-side-num="${side}|precision" value="${opts.precision}" /></label>
          <label>Tough <input type="number" class="input-xs" min="0" max="10" data-side-num="${side}|tough" value="${opts.tough}" /></label>
          <label>Dodge <input type="number" class="input-xs" min="0" max="10" data-side-num="${side}|dodge" value="${opts.dodge}" /></label>
        </div>
      </div>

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

  function bindUnitCardEvents(host) {
    host.querySelectorAll('[data-side-unit]').forEach((sel) => sel.addEventListener('change', () => {
      const side = sel.dataset.sideUnit;
      if (side === 'A') { appState.unitAId = sel.value; appState.aOpts.modelsAlive = null; appState.aOpts.upgrades = []; appState.aOpts.size = 'small'; }
      else { appState.unitBId = sel.value; appState.bOpts.modelsAlive = null; appState.bOpts.upgrades = []; appState.bOpts.size = 'small'; }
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
      drawProbChart();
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
      const extra1 = appState.focusExtraIds[0] ? findUnit(appState.focusExtraIds[0]) : null;
      const extra2 = appState.focusExtraIds[1] ? findUnit(appState.focusExtraIds[1]) : null;
      const atkList = [{ unit: uA, opts: aO }];
      if (extra1) atkList.push({ unit: extra1, opts: { size: 'small', modelsAlive: extra1.small.models, upgrades: [] } });
      if (extra2) atkList.push({ unit: extra2, opts: { size: 'small', modelsAlive: extra2.small.models, upgrades: [] } });
      const ff = E.runFocusFire(atkList, uB, simMode, opts, 2000);
      const rootEl = document.getElementById('focusFireRoot');
      rootEl.innerHTML = `
        <div class="inline-controls" style="margin-bottom:10px;flex-wrap:wrap;">
          <span><strong>Attacker 1:</strong> ${esc(uA.name)}</span>
          <label>Attacker 2: <select id="ffSel1" class="input-sm"><option value="">None</option>${allU.map((u) => `<option value="${esc(u.id)}" ${appState.focusExtraIds[0] === u.id ? 'selected' : ''}>${esc(u.name)} (${u.faction})</option>`).join('')}</select></label>
          <label>Attacker 3: <select id="ffSel2" class="input-sm"><option value="">None</option>${allU.map((u) => `<option value="${esc(u.id)}" ${appState.focusExtraIds[1] === u.id ? 'selected' : ''}>${esc(u.name)} (${u.faction})</option>`).join('')}</select></label>
        </div>
        <div class="kpi-strip">
          <div class="kpi-tile"><span>Combined Wipe %</span><strong>${Math.round(ff.wipeProb * 100)}%</strong></div>
          <div class="kpi-tile"><span>Combined Avg DMG</span><strong>${ff.avgTotalDamage}</strong></div>
          <div class="kpi-tile"><span>Avg Models Slain</span><strong>${ff.avgKills} / ${bO.modelsAlive}</strong></div>
        </div>
        <div class="muted" style="margin-top:8px;">Per-unit contribution: ${atkList.map((a, i) => `<strong>${esc(a.unit.name)}</strong>: ${ff.perAttackerAvgDamage[i]} dmg`).join(' · ')}</div>
      `;
      rootEl.querySelector('#ffSel1').addEventListener('change', (e) => { appState.focusExtraIds[0] = e.target.value; renderActiveDeck(uA, uB, aO, bO); });
      rootEl.querySelector('#ffSel2').addEventListener('change', (e) => { appState.focusExtraIds[1] = e.target.value; renderActiveDeck(uA, uB, aO, bO); });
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
      const spd = uA.stats.speed || 4;
      const res = E.computeChargeOdds(spd, appState.chargeDist, appState.chargeMode);
      const table = [5, 6, 7, 8, 9, 10, 11, 12, 13].map((d) => ({ d, r: E.computeChargeOdds(spd, d, appState.chargeMode) }));
      rootEl.innerHTML = `
        <div class="inline-controls" style="margin-bottom:10px;flex-wrap:wrap;">
          <span><strong>${esc(uA.name)}</strong> Speed: <strong>${esc(uA.stats.speedRaw)}"</strong></span>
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

  function drawProbChart() {
    const canvas = document.getElementById('probChartCanvas');
    if (!canvas || !lastSim) return;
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
    const padL = 36, padB = 28, padT = 18, padR = 12;
    const bw = Math.max(8, (W - padL - padR) / Math.max(1, trimmed.length) - 4);

    trimmed.forEach((row, i) => {
      const x = padL + i * ((W - padL - padR) / Math.max(1, trimmed.length)) + 2;
      const bh = (row.prob / maxP) * (H - padT - padB);
      const y = H - padB - bh;
      c.fillStyle = appState.chartMetric === 'damage' ? '#38bdf8' : '#facc15';
      c.beginPath();
      c.roundRect(x, y, bw, bh, [4, 4, 0, 0]);
      c.fill();
      c.fillStyle = '#94a3b8';
      c.font = '600 10px monospace';
      c.textAlign = 'center';
      c.fillText(String(row.val), x + bw * 0.5, H - 10);
      if (row.prob >= 0.06) {
        c.fillStyle = '#e2e8f0';
        c.fillText(`${Math.round(row.prob * 100)}%`, x + bw * 0.5, y - 4);
      }
    });

    const pills = document.getElementById('thresholdPills');
    if (pills) {
      const p1Plus = lastSim.killsDist.filter((d) => d.val >= 1).reduce((a, b) => a + b.prob, 0);
      pills.innerHTML = `
        <span class="tag-pill">P(≥1 Slain): <strong>${Math.round(p1Plus * 100)}%</strong></span>
        <span class="tag-pill">P(Full Wipe): <strong>${Math.round(lastSim.wipeProb * 100)}%</strong></span>
        <span class="tag-pill">Median DMG: <strong>${lastSim.medianDamage}</strong></span>
        <span class="tag-pill">P90 High Roll: <strong>${lastSim.p90Damage} DMG</strong></span>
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

  function openNewcomerModal() {
    document.getElementById('guideModalBody').innerHTML = `
      <div class="guide-cards">
        <div class="guide-step">
          <h4>1️⃣ How StarCraft TMG Combat Works (Three-Pool Dice System)</h4>
          <p>Every attack moves standard D6 dice through three pools: <strong>Attack Pool</strong> (Roll RoA dice ≥ Hit, plus a colored <strong>Surge Die</strong>) → <strong>Armour Pool</strong> (if target's Combat Tag matches weapon Surge, Surge Die dice immediately bypass Armour straight to Damage!) → <strong>Damage Pool</strong> (only eligible defenders roll <strong>Evade</strong>, such as High Ground, Burrowed, Hidden, or Engaged vs Ranged).</p>
        </div>
        <div class="guide-step">
          <h4>2️⃣ Dynamic Supply, Shields &amp; Alternating Activations</h4>
          <p>Units begin in Reserves and deploy using <strong>Available Supply</strong>. As models die, a unit's <strong>Current Supply Value</strong> drops immediately, freeing Supply and changing Mission Marker control! Protoss <strong>SHLD</strong> adds directly to the first model's HP until broken.</p>
        </div>
        <div class="guide-step">
          <h4>3️⃣ Real-Time Command Center Sync + Live ThriftHammer Model Costs</h4>
          <p>Click <strong>📡 Live Sync</strong> in the top bar anytime to pull live unit/card/rule updates straight from <strong>sc.starcraft-tmg.com</strong>, or open <strong>🛡️ Army Builder &amp; Prices</strong> to build legal Mineral/Gas/Slot rosters with live US street prices &amp; Starter-Set savings from <strong>ThriftHammer.com</strong>!</p>
        </div>
      </div>
    `;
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
      appState.uiMode = b.dataset.uiMode;
      document.querySelectorAll('.vm-btn').forEach((x) => x.classList.toggle('active', x === b));
      recomputeAndRender(false);
    }));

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

    const quickHost = document.getElementById('quickDuelPills');
    if (quickHost) {
      quickHost.innerHTML = QUICK_DUELS.map((q, i) => `<button type="button" class="preset-pill" data-qd="${i}">${q.label}</button>`).join('')
        + '<button type="button" id="btnRandomDuel" class="preset-pill preset-random">🎲 Random Duel</button>';
      quickHost.querySelectorAll('[data-qd]').forEach((b) => b.addEventListener('click', () => {
        const q = QUICK_DUELS[Number(b.dataset.qd)];
        appState.unitAId = q.a; appState.unitBId = q.b; appState.combatMode = q.mode;
        appState.aOpts.modelsAlive = null; appState.bOpts.modelsAlive = null;
        appState.aOpts.upgrades = []; appState.bOpts.upgrades = [];
        document.querySelectorAll('#arenaPhaseSwitcher .phase-btn').forEach((x) => x.classList.toggle('active', x.dataset.mode === q.mode));
        recomputeAndRender(true);
      }));
      quickHost.querySelector('#btnRandomDuel').addEventListener('click', () => {
        const fighters = getUnits().filter((u) => (u.weapons || []).length > 0);
        const a = fighters[Math.floor(Math.random() * fighters.length)];
        const b = fighters[Math.floor(Math.random() * fighters.length)];
        appState.unitAId = a.id; appState.unitBId = b.id;
        appState.aOpts.modelsAlive = null; appState.bOpts.modelsAlive = null;
        recomputeAndRender(true);
      });
    }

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
    switchView(appState.view);
    recomputeAndRender(false);

    // Silent real-time version check on boot against sc.starcraft-tmg.com!
    if (root.SCTMG_LIVE_FEED) {
      setTimeout(() => root.SCTMG_LIVE_FEED.checkForLiveUpdates({ force: false }), 1200);
    }

    // Register offline PWA Service Worker
    if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
      navigator.serviceWorker.register('sw.js').catch(() => {});
    }
  }

  if (typeof document !== 'undefined') {
    document.addEventListener('DOMContentLoaded', boot);
  }
}(typeof self !== 'undefined' ? self : this));
