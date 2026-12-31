/**
 * StarCraft TMG — Solo Tabletop Skirmish Sandbox (Practice Mode vs AI)
 * Interactive 36"x36" top-down skirmish board powered by official SCTMG_UNITS,
 * HD-2D SCTMG_MODELS sprites, SCTMG_ENGINE dice rolls, and Part 7.1 2D LoS / High Ground!
 * Learn Reserves, Dynamic Supply, Move, Shoot/Charge, and 5 Sticky Mission Markers solo!
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(typeof globalThis !== 'undefined' ? globalThis : root);
  } else {
    root.SCTMG_SKIRMISH = factory(root);
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (root) {
  'use strict';

  const BOARD_W = 36;
  const BOARD_H = 36;
  const WINS_KEY = 'sctmg_skirmish_wins_v1';
  const STARTER_PACKS = {
    Terran: ['jim_raynor', 'marine', 'marauder'],
    Zerg: ['kerrigan', 'zergling', 'roach'],
    Protoss: ['artanis', 'zealot', 'stalker'],
  };

  let container = null;
  let callbacks = {};
  let match = null;
  let spriteCache = new Map();
  let lastBeam = null;
  let beamTimer = null;

  function getCareerWins() {
    try { return Number(typeof localStorage !== 'undefined' && localStorage.getItem(WINS_KEY)) || 0; } catch { return 0; }
  }
  function incrementCareerWins() {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(WINS_KEY, String(getCareerWins() + 1));
    } catch { /* ignore */ }
  }

  function getSignatureAbility(def) {
    if (!def) return { id: 'surge', label: '⚡ Tactical Surge', desc: '+1 Hit on next attack' };
    const id = String(def.id || '').toLowerCase();
    if (id === 'siege_tank' || id === 'infested_siege_tank') return { id: 'siege', label: '💣 Toggle Siege Mode', desc: 'Swap Tank ↔ Deployed Shock Cannon' };
    if (id === 'stalker' || id === 'slayer__stalker_') return { id: 'blink', label: '⚡ Blink (+6")', desc: 'Teleport 6" toward center/nearest objective' };
    if (id.includes('templar') || id === 'tassadar') return { id: 'psistorm', label: '⚡ Psionic Storm', desc: 'Deal 2–4 direct Psionic dmg within 12"' };
    if (id === 'ravager' || id === 'bile_launcher') return { id: 'bile', label: '🟠 Corrosive Bile', desc: 'Deal 2–4 acid mortar dmg within 12"' };
    if (def.faction === 'Terran') return { id: 'stimpack', label: '💉 Stimpack', desc: '+1 RoA & +1 Hit on next attack this round' };
    if (def.faction === 'Zerg') return { id: 'swarm_rush', label: '🦠 Metabolic Rush', desc: '+2" Speed & +1 Hit this round' };
    return { id: 'khala_shield', label: '💠 Plasma Barrier', desc: 'Recharge +2 Shield & +1 Hit this round' };
  }

  function triggerBeam(ax, ay, bx, by, color) {
    lastBeam = { ax, ay, bx, by, color, ts: Date.now() };
    if (beamTimer) clearTimeout(beamTimer);
    if (typeof setTimeout === 'function') {
      beamTimer = setTimeout(() => {
        lastBeam = null;
        drawCanvas();
      }, 950);
    }
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function findUnit(id) {
    const all = (root.SCTMG_UNITS && root.SCTMG_UNITS.OFFICIAL_UNITS) || [];
    return all.find((u) => u.id === id) || all[0] || null;
  }

  function getSupplyPool(roundNum, maxRounds) {
    if (roundNum >= maxRounds) return Infinity;
    return 6 + (Math.max(1, roundNum) - 1) * 2;
  }

  function buildSquadObj(def, side, idx, size, upgrades) {
    const useLarge = size === 'large' && def && def.large;
    const tier = def ? (useLarge ? def.large : def.small) : { models: 3, supply: 1 };
    const weapons = (def && def.weapons) || [];
    const maxRng = weapons.reduce((m, w) => Math.max(m, Number(w.rangeInches) || 0), 1);
    const rawSpd = (def && def.stats && String(def.stats.speedRaw || '').trim() === '-')
      ? 0
      : Number(def && def.stats && def.stats.speed);
    const spd = Number.isFinite(rawSpd) ? Math.max(0, rawSpd) : 4;
    const sig = getSignatureAbility(def);
    return {
      uid: `${side}-${idx}-${def ? def.id : 'unit'}`,
      side,
      unitId: def ? def.id : 'marine',
      name: def ? def.name : 'Unit',
      faction: def ? def.faction : 'Terran',
      size: useLarge ? 'large' : 'small',
      upgrades: Array.isArray(upgrades) ? [...upgrades] : [],
      modelsMax: Number(tier.models) || 1,
      modelsAlive: Number(tier.models) || 1,
      woundsOnCurrent: 0,
      shieldRemaining: Number(def && def.stats && def.stats.shield) || 0,
      supplyBase: Number(tier.supply) || 1,
      speed: spd,
      maxRange: maxRng,
      status: 'reserves', // reserves | deployed | destroyed
      moved: false,
      attacked: false,
      abilityUsed: false,
      siegeMode: false,
      buffHit: 0,
      buffStim: false,
      signature: sig,
      x: side === 'P1' ? 3 : 33,
      y: 6 + (idx % 5) * 6,
    };
  }

  function makeSquads(faction, side) {
    const ids = STARTER_PACKS[faction] || STARTER_PACKS.Terran;
    return ids.map((uid, idx) => buildSquadObj(findUnit(uid), side, idx, 'small', []));
  }

  function createMatchState(p1Faction, aiFaction, opts) {
    const f1 = p1Faction || 'Terran';
    const f2 = aiFaction || (f1 === 'Zerg' ? 'Protoss' : 'Zerg');
    const difficulty = (opts && opts.difficulty) || 'veteran';
    const customArmy = opts && opts.customArmy;
    let p1Squads = makeSquads(f1, 'P1');
    let customName = '';
    if (customArmy && Array.isArray(customArmy.units) && customArmy.units.length) {
      p1Squads = customArmy.units.slice(0, 6).map((row, idx) => {
        const def = findUnit(row.unitId);
        return buildSquadObj(def, 'P1', idx, row.size, row.upgrades);
      });
      customName = customArmy.name || `${f1} Custom Force`;
    }
    const aiSquads = makeSquads(f2, 'AI');
    // Match AI squad count slightly when playing a larger custom army
    if (p1Squads.length >= 4) {
      const extraId = f2 === 'Terran' ? 'siege_tank' : (f2 === 'Zerg' ? 'hydralisk' : 'immortal');
      aiSquads.push(buildSquadObj(findUnit(extraId), 'AI', aiSquads.length, 'small', []));
    }
    return {
      round: 1,
      maxRounds: 4,
      difficulty,
      customArmyName: customName,
      p1Faction: f1,
      aiFaction: f2,
      p1Vp: 0,
      aiVp: 0,
      selectedUid: null,
      winner: null,
      terrain: [
        { id: 'sk-hg1', kind: 'highground', label: 'High Ground (S3)', x: 18, y: 8, w: 8, h: 5, rot: 0 },
        { id: 'sk-hg2', kind: 'highground', label: 'High Ground (S3)', x: 18, y: 28, w: 8, h: 5, rot: 0 },
        { id: 'sk-w1', kind: 'blocking', label: 'Wall (S2)', x: 12, y: 18, w: 3, h: 6, rot: 0 },
        { id: 'sk-w2', kind: 'blocking', label: 'Wall (S2)', x: 24, y: 18, w: 3, h: 6, rot: 0 },
      ],
      markers: [
        { id: 1, label: 'M1', x: 9, y: 9, owner: 'Neutral' },
        { id: 2, label: 'M2', x: 27, y: 27, owner: 'Neutral' },
        { id: 3, label: 'M3', x: 9, y: 27, owner: 'Neutral' },
        { id: 4, label: 'M4', x: 27, y: 9, owner: 'Neutral' },
        { id: 5, label: 'M5', x: 18, y: 18, owner: 'Neutral' },
      ],
      squads: [...p1Squads, ...aiSquads],
      log: [
        `🧭 Round 1 Started (${difficulty.toUpperCase()} AI · Supply Pool: 6${customName ? ` · Custom Force: ${customName}` : ''}). Deploy your ${f1} squads from Reserves into the Blue 6" zone (left edge), trigger ⚡ Abilities, move toward Sticky Markers, then attack or End Turn!`,
      ],
    };
  }

  function createMatchFromArmy(army, aiFaction, difficulty) {
    if (!army || !army.units || !army.units.length) return createMatchState('Terran', aiFaction || 'Zerg', { difficulty });
    const f1 = army.faction || 'Terran';
    const f2 = aiFaction || (f1 === 'Zerg' ? 'Protoss' : 'Zerg');
    return createMatchState(f1, f2, { customArmy: army, difficulty: difficulty || 'veteran' });
  }

  function useSquadAbility(st, sq) {
    if (!st || !sq || sq.status !== 'deployed' || sq.abilityUsed || st.winner) return { ok: false };
    const sig = sq.signature || getSignatureAbility(findUnit(sq.unitId));
    sq.abilityUsed = true;

    if (sig.id === 'siege') {
      sq.siegeMode = !sq.siegeMode;
      sq.maxRange = sq.siegeMode ? 24 : 12;
      sq.moved = true;
      st.log.unshift(`💣 ${sq.name} ${sq.siegeMode ? 'DEPLOYED SIEGE MODE (24" Shock Cannon!)' : 'packed into Tank Mode'}!`);
      if (root.SCTMG_SFX && root.SCTMG_SFX.playWeaponVfx) root.SCTMG_SFX.playWeaponVfx('artillery_blast', sq.faction, 'assault');
      return { ok: true, kind: 'siege' };
    }
    if (sig.id === 'blink') {
      const targetX = sq.side === 'P1' ? Math.min(BOARD_W - 2, sq.x + 6) : Math.max(2, sq.x - 6);
      const targetY = +(sq.y + (18 - sq.y) * 0.25).toFixed(1);
      triggerBeam(sq.x, sq.y, targetX, targetY, '#38bdf8');
      sq.x = +targetX.toFixed(1);
      sq.y = Math.max(2, Math.min(BOARD_H - 2, targetY));
      st.log.unshift(`⚡ ${sq.name} activated BLINK and teleported 6" to (${sq.x}", ${sq.y}")!`);
      if (root.SCTMG_SFX && root.SCTMG_SFX.playWarpIn) root.SCTMG_SFX.playWarpIn();
      return { ok: true, kind: 'blink' };
    }
    if (sig.id === 'psistorm' || sig.id === 'bile') {
      const enemies = st.squads.filter((s) => s.side !== sq.side && s.status === 'deployed' && s.modelsAlive > 0);
      const target = enemies.sort((a, b) => Math.hypot(a.x - sq.x, a.y - sq.y) - Math.hypot(b.x - sq.x, b.y - sq.y))[0];
      if (!target || Math.hypot(target.x - sq.x, target.y - sq.y) > 16) {
        sq.abilityUsed = false;
        st.log.unshift(`ℹ️ ${sq.name} needs an enemy within 16" to cast ${sig.label}!`);
        return { ok: false };
      }
      const dmg = 2 + Math.floor(Math.random() * 3);
      const defB = findUnit(target.unitId);
      const E = root.SCTMG_ENGINE;
      let slain = 0;
      if (E && defB) {
        const sqState = E.createInitialSquadState(defB, { size: target.size || 'small', modelsAlive: target.modelsAlive });
        sqState.damageMarker = Number(target.woundsOnCurrent) || 0;
        sqState.remainingShield = Number(target.shieldRemaining) || 0;
        sqState.shielded = sqState.remainingShield > 0;
        const out = E.applyDamageToSquad(defB, sqState, dmg, 0);
        target.modelsAlive = out.modelsAlive;
        target.woundsOnCurrent = out.damageMarker;
        target.shieldRemaining = out.remainingShield;
        slain = out.kills;
        if (target.modelsAlive <= 0) target.status = 'destroyed';
      }
      triggerBeam(sq.x, sq.y, target.x, target.y, sig.id === 'psistorm' ? '#38bdf8' : '#f97316');
      st.log.unshift(`${sig.id === 'psistorm' ? '⚡' : '🟠'} ${sq.name} unleashed ${sig.label} on ${target.name} → ${dmg} direct DMG (${slain} slain)!`);
      if (root.SCTMG_SFX && root.SCTMG_SFX.playWeaponVfx) root.SCTMG_SFX.playWeaponVfx(sig.id === 'psistorm' ? 'psionic_storm' : 'acid_spit', sq.faction, 'assault');
      return { ok: true, kind: sig.id, damageDealt: dmg, modelsSlain: slain };
    }
    if (sig.id === 'stimpack') {
      sq.buffStim = true;
      sq.buffHit = 1;
      st.log.unshift(`💉 ${sq.name} triggered STIMPACK (+1 RoA & +1 Hit this round)!`);
      return { ok: true, kind: 'stimpack' };
    }
    if (sig.id === 'swarm_rush') {
      sq.speed += 2;
      sq.buffHit = 1;
      st.log.unshift(`🦠 ${sq.name} triggered METABOLIC RUSH (+2" Speed & +1 Hit this round)!`);
      return { ok: true, kind: 'swarm_rush' };
    }
    sq.shieldRemaining += 2;
    sq.buffHit = 1;
    st.log.unshift(`💠 ${sq.name} activated PLASMA BARRIER (+2 Shield & +1 Hit this round)!`);
    return { ok: true, kind: 'khala_shield' };
  }

  function squadSupply(sq) {
    if (!sq || sq.status !== 'deployed' || sq.modelsAlive <= 0) return 0;
    const def = findUnit(sq.unitId);
    if (def && root.SCTMG_ENGINE && root.SCTMG_ENGINE.getCurrentSupply) {
      return root.SCTMG_ENGINE.getCurrentSupply(def, sq.modelsAlive);
    }
    return sq.supplyBase || 1;
  }

  function sideSupplyOnBoard(st, side) {
    return st.squads.filter((s) => s.side === side).reduce((a, s) => a + squadSupply(s), 0);
  }

  function canDeploySquad(st, sq) {
    if (!sq || sq.status !== 'reserves') return false;
    const pool = getSupplyPool(st.round, st.maxRounds);
    if (pool === Infinity) return true;
    const def = findUnit(sq.unitId);
    const need = (def && root.SCTMG_ENGINE) ? root.SCTMG_ENGINE.getCurrentSupply(def, sq.modelsAlive) : sq.supplyBase;
    return sideSupplyOnBoard(st, sq.side) + need <= pool;
  }

  function deploySquad(st, sq, x, y) {
    if (!canDeploySquad(st, sq)) return false;
    sq.status = 'deployed';
    sq.x = Math.max(1.5, Math.min(BOARD_W - 1.5, +x.toFixed(1)));
    sq.y = Math.max(2, Math.min(BOARD_H - 2, +y.toFixed(1)));
    sq.moved = true; // deployed this round
    sq.attacked = false;
    st.log.unshift(`🚀 ${sq.side === 'P1' ? 'You' : 'AI'} deployed ${sq.name} (${sq.modelsAlive}m) at (${sq.x}", ${sq.y}")!`);
    return true;
  }

  function executeSquadAttack(st, attacker, defender) {
    const E = root.SCTMG_ENGINE;
    const defA = findUnit(attacker.unitId);
    const defB = findUnit(defender.unitId);
    if (!E || !defA || !defB) return null;
    const dist = Math.max(1, Math.round(Math.hypot(defender.x - attacker.x, defender.y - attacker.y)));

    // Check High Ground & 2D LoS via Tactical Map evaluator when available!
    let highGroundEvade = false;
    let losBlocked = false;
    if (root.SCTMG_TACTICAL_MAP && root.SCTMG_TACTICAL_MAP.evaluate2dLos && dist > 1) {
      const los = root.SCTMG_TACTICAL_MAP.evaluate2dLos(
        { x: attacker.x, y: attacker.y, size: defA.stats.size || 2, flying: E.isFlyingUnit(defA) },
        { x: defender.x, y: defender.y, size: defB.stats.size || 2, flying: E.isFlyingUnit(defB) },
        st.terrain
      );
      highGroundEvade = los.targetHighGroundEvade;
      losBlocked = los.blocked;
    }

    const phase = dist <= 1 ? 'combat' : 'assault';
    if (phase === 'assault' && losBlocked) {
      st.log.unshift(`🧱 ${attacker.name} has NO Line of Sight to ${defender.name} (blocked by terrain)!`);
      return { blocked: true, damageDealt: 0, modelsSlain: 0 };
    }

    const atkOpts = {
      size: attacker.size || 'small',
      modelsAlive: attacker.modelsAlive,
      upgrades: attacker.upgrades || [],
      siegeMode: Boolean(attacker.siegeMode),
      stimpack: Boolean(attacker.buffStim),
      hitMod: Number(attacker.buffHit) || 0,
    };
    const weps = E.getEffectiveWeapons(defA, atkOpts.upgrades, phase, atkOpts);
    const eligible = weps.find((w) => {
      const ctx = E.computeWeaponContext(defA, w, defB, {
        distance: dist,
        attackerOpts: atkOpts,
        defenderOpts: { size: defender.size || 'small', modelsAlive: defender.modelsAlive, highGround: highGroundEvade },
      });
      return ctx.eligible;
    });
    if (!eligible) {
      // Allow Charge if mobile, undeployed, within Speed + 4" and melee weapon exists (Part 11: FLYING units never Charge or get Charged!)
      const meleeW = E.getEffectiveWeapons(defA, atkOpts.upgrades, 'combat', atkOpts)[0];
      if (meleeW && !attacker.siegeMode && attacker.speed > 0 && dist <= attacker.speed + 4 && !E.isFlyingUnit(defA) && !E.isFlyingUnit(defB)) {
        const angle = Math.atan2(defender.y - attacker.y, defender.x - attacker.x);
        attacker.x = Math.max(1, Math.min(BOARD_W - 1, +(defender.x - Math.cos(angle) * 1.0).toFixed(1)));
        attacker.y = Math.max(1, Math.min(BOARD_H - 1, +(defender.y - Math.sin(angle) * 1.0).toFixed(1)));
        const sqState = E.createInitialSquadState(defB, { size: defender.size || 'small', modelsAlive: defender.modelsAlive });
        sqState.damageMarker = Number(defender.woundsOnCurrent) || 0;
        sqState.remainingShield = Number(defender.shieldRemaining) || 0;
        sqState.shielded = sqState.remainingShield > 0;
        const roll = E.rollSingleWeaponBatch(defA, meleeW, defB, sqState, {
          distance: 1,
          attackerOpts: atkOpts,
          defenderOpts: { size: defender.size || 'small', modelsAlive: defender.modelsAlive, engaged: true },
        });
        const out = (roll && roll.outcome) || {};
        const dmg = Number(out.damageDealt) || 0;
        const slain = Number(out.kills) || 0;
        defender.modelsAlive = out.modelsAlive != null ? out.modelsAlive : defender.modelsAlive;
        defender.woundsOnCurrent = Number(out.damageMarker) || 0;
        defender.shieldRemaining = Number(out.remainingShield) || 0;
        if (defender.modelsAlive <= 0) defender.status = 'destroyed';
        attacker.attacked = true;
        triggerBeam(attacker.x, attacker.y, defender.x, defender.y, '#facc15');
        st.log.unshift(`⚡ ${attacker.name} CHARGED ${defender.name} with ${meleeW.name} → ${dmg} DMG (${slain} slain)!`);
        if (root.SCTMG_SFX && root.SCTMG_SFX.playWeaponVfx) root.SCTMG_SFX.playWeaponVfx('impact_charge', attacker.faction, 'combat');
        return { ...roll, damageDealt: dmg, modelsSlain: slain };
      }
      st.log.unshift(`ℹ️ ${attacker.name} is out of weapon range (${dist}") to attack ${defender.name}.`);
      return null;
    }

    const sqState = E.createInitialSquadState(defB, { size: defender.size || 'small', modelsAlive: defender.modelsAlive });
    sqState.damageMarker = Number(defender.woundsOnCurrent) || 0;
    sqState.remainingShield = Number(defender.shieldRemaining) || 0;
    sqState.shielded = sqState.remainingShield > 0;
    const roll = E.rollSingleWeaponBatch(defA, eligible, defB, sqState, {
      distance: dist,
      attackerOpts: atkOpts,
      defenderOpts: { size: defender.size || 'small', modelsAlive: defender.modelsAlive, highGround: highGroundEvade, engaged: phase === 'combat' },
    });
    const out = (roll && roll.outcome) || {};
    const dmg = Number(out.damageDealt) || 0;
    const slain = Number(out.kills) || 0;
    defender.modelsAlive = out.modelsAlive != null ? out.modelsAlive : defender.modelsAlive;
    defender.woundsOnCurrent = Number(out.damageMarker) || 0;
    defender.shieldRemaining = Number(out.remainingShield) || 0;
    if (defender.modelsAlive <= 0) defender.status = 'destroyed';
    attacker.attacked = true;
    triggerBeam(attacker.x, attacker.y, defender.x, defender.y, attacker.side === 'P1' ? '#38bdf8' : '#c084fc');
    st.log.unshift(`🎯 ${attacker.name} fired ${eligible.name} at ${defender.name} (${dist}"${highGroundEvade ? ', High Ground Evade' : ''}) → ${dmg} DMG, ${slain} slain!`);
    if (root.SCTMG_SFX && root.SCTMG_SFX.playWeaponVfx) {
      root.SCTMG_SFX.playWeaponVfx(phase === 'combat' ? 'psi_blade_melee' : 'gauss_burst', attacker.faction, phase);
    }
    return { ...roll, damageDealt: dmg, modelsSlain: slain };
  }

  function scoreStickyMarkers(st) {
    let p1Gain = 0;
    let aiGain = 0;
    for (const mk of st.markers) {
      let supP1 = 0;
      let supAI = 0;
      for (const sq of st.squads) {
        if (sq.status !== 'deployed' || sq.modelsAlive <= 0) continue;
        if (Math.hypot(sq.x - mk.x, sq.y - mk.y) <= 3.5) {
          if (sq.side === 'P1') supP1 += squadSupply(sq);
          else supAI += squadSupply(sq);
        }
      }
      // Sticky Control: ties NEVER flip ownership!
      if (supP1 > supAI) mk.owner = 'P1';
      else if (supAI > supP1) mk.owner = 'AI';
      if (mk.owner === 'P1') p1Gain += 1;
      else if (mk.owner === 'AI') aiGain += 1;
    }
    st.p1Vp += p1Gain;
    st.aiVp += aiGain;
    st.log.unshift(`🏆 End of Round ${st.round} Sticky Scoring: You +${p1Gain} VP (${st.p1Vp}) · AI +${aiGain} VP (${st.aiVp})!`);
    return { p1Gain, aiGain };
  }

  /**
   * Executes one full AI Opponent turn + Round Cleanup & Sticky Objective Scoring.
   */
  function stepAiTurn(st) {
    if (!st || st.winner) return st;

    // 1. AI deploys affordable reserves along Blue 6" right edge
    const aiReserves = st.squads.filter((s) => s.side === 'AI' && s.status === 'reserves');
    aiReserves.forEach((sq, idx) => {
      if (canDeploySquad(st, sq)) {
        deploySquad(st, sq, 32.5, 9 + idx * 9);
      }
    });

    // 2. AI moves deployed squads toward tactical goals (scaled by Difficulty: rookie | veteran | brutal)
    const diff = st.difficulty || 'veteran';
    const aiActive = st.squads.filter((s) => s.side === 'AI' && s.status === 'deployed' && s.modelsAlive > 0);
    for (const sq of aiActive) {
      if (diff === 'brutal' && !sq.abilityUsed) {
        useSquadAbility(st, sq);
      }
      const targetMarkers = st.markers.filter((m) => m.owner !== 'AI');
      const liveP1 = st.squads.filter((s) => s.side === 'P1' && s.status === 'deployed' && s.modelsAlive > 0);
      let goal = null;
      if (diff !== 'rookie' && sq.maxRange >= 12 && st.round <= 2) {
        // Veteran & Brutal AI ranged squads prioritize High Ground plateaus!
        const hgs = st.terrain.filter((t) => t.kind === 'highground');
        if (hgs.length) goal = hgs.sort((a, b) => Math.hypot(a.x - sq.x, a.y - sq.y) - Math.hypot(b.x - sq.x, b.y - sq.y))[0];
      }
      if (!goal && targetMarkers.length) {
        goal = targetMarkers.sort((a, b) => Math.hypot(a.x - sq.x, a.y - sq.y) - Math.hypot(b.x - sq.x, b.y - sq.y))[0];
      } else if (!goal && liveP1.length) {
        goal = liveP1.sort((a, b) => Math.hypot(a.x - sq.x, a.y - sq.y) - Math.hypot(b.x - sq.x, b.y - sq.y))[0];
      }
      if (goal && !sq.moved && !sq.siegeMode && sq.speed > 0) {
        const d = Math.hypot(goal.x - sq.x, goal.y - sq.y);
        if (d > 1.5) {
          const step = Math.min(sq.speed, d - 1.0);
          sq.x = Math.max(1.5, Math.min(BOARD_W - 1.5, +(sq.x + ((goal.x - sq.x) / d) * step).toFixed(1)));
          sq.y = Math.max(1.5, Math.min(BOARD_H - 1.5, +(sq.y + ((goal.y - sq.y) / d) * step).toFixed(1)));
          sq.moved = true;
        }
      }

      const liveEnemies = st.squads.filter((s) => s.side === 'P1' && s.status === 'deployed' && s.modelsAlive > 0);
      if (liveEnemies.length && !sq.attacked) {
        const inRange = liveEnemies.filter((e) => Math.hypot(e.x - sq.x, e.y - sq.y) <= Math.max(sq.maxRange, sq.speed + 4));
        if (inRange.length) {
          // Brutal & Veteran AI focus-fire wounded squads to erase Supply!
          const target = diff === 'rookie'
            ? inRange[0]
            : inRange.sort((a, b) => (a.modelsAlive - b.modelsAlive) || (Math.hypot(a.x - sq.x, a.y - sq.y) - Math.hypot(b.x - sq.x, b.y - sq.y)))[0];
          executeSquadAttack(st, sq, target);
        }
      }
    }

    // 3. Score Sticky Objectives & advance Round
    scoreStickyMarkers(st);

    const p1Alive = st.squads.some((s) => s.side === 'P1' && s.status !== 'destroyed');
    const aiAlive = st.squads.some((s) => s.side === 'AI' && s.status !== 'destroyed');
    if (!p1Alive || !aiAlive || st.round >= st.maxRounds) {
      if (!aiAlive && p1Alive) st.winner = 'P1';
      else if (!p1Alive && aiAlive) st.winner = 'AI';
      else st.winner = st.p1Vp > st.aiVp ? 'P1' : (st.aiVp > st.p1Vp ? 'AI' : 'DRAW');
      if (st.winner === 'P1') {
        incrementCareerWins();
        if (root.SCTMG_SFX && root.SCTMG_SFX.playTacticalAlert) root.SCTMG_SFX.playTacticalAlert(st.p1Faction, 'victory');
      }
      st.log.unshift(st.winner === 'P1'
        ? `🎉 VICTORY! Your ${st.p1Faction} force won ${st.p1Vp}–${st.aiVp}!`
        : (st.winner === 'AI' ? `☠️ DEFEAT! AI ${st.aiFaction} won ${st.aiVp}–${st.p1Vp}.` : `⚖️ DRAW! Tied ${st.p1Vp}–${st.aiVp}!`));
    } else {
      st.round += 1;
      for (const s of st.squads) {
        s.moved = false; s.attacked = false; s.abilityUsed = false; s.buffHit = 0; s.buffStim = false;
        const d0 = findUnit(s.unitId);
        if (d0 && d0.stats) s.speed = String(d0.stats.speedRaw || '').trim() === '-' ? 0 : Math.max(0, Number(d0.stats.speed) || 0);
      }
      const nextPool = getSupplyPool(st.round, st.maxRounds);
      st.log.unshift(`🧭 Round ${st.round}/${st.maxRounds} — Supply Pool expanded to ${nextPool === Infinity ? '∞ (Final Round!)' : nextPool}!`);
    }

    if (st.log.length > 30) st.log = st.log.slice(0, 30);
    return st;
  }

  function getSpriteImg(unitId, siegeMode) {
    if (typeof Image === 'undefined') return null;
    const key = `${unitId}:${siegeMode ? 'siege' : 'base'}`;
    const def = findUnit(unitId);
    const src = (def && root.SCTMG_MODELS) ? root.SCTMG_MODELS.getSpritePath(def, { siegeMode: Boolean(siegeMode) }) : '';
    if (!src) return null;
    const entry = spriteCache.get(key);
    if (entry?.src === src) return entry.img;
    const img = new Image();
    img.onload = () => drawCanvas();
    img.src = src;
    spriteCache.set(key, { src, img });
    return img;
  }

  function drawCanvas() {
    if (!container || !match) return;
    const canvas = container.querySelector('#skirmishCanvas');
    if (!canvas) return;
    const c = canvas.getContext('2d');
    const W = canvas.width;
    const H = canvas.height;
    const pad = 22;
    const scale = Math.min((W - pad * 2) / BOARD_W, (H - pad * 2) / BOARD_H);
    const ox = (W - BOARD_W * scale) * 0.5;
    const oy = (H - BOARD_H * scale) * 0.5;
    const toPx = (ix, iy) => ({ x: ox + ix * scale, y: oy + iy * scale });

    c.fillStyle = '#090e1a';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#182232';
    c.fillRect(ox, oy, BOARD_W * scale, BOARD_H * scale);

    // 6" Entry Zones
    c.fillStyle = 'rgba(56, 189, 248, 0.13)';
    c.fillRect(ox, oy, 6 * scale, BOARD_H * scale);
    c.fillStyle = 'rgba(239, 68, 68, 0.13)';
    c.fillRect(ox + (BOARD_W - 6) * scale, oy, 6 * scale, BOARD_H * scale);

    // Grid
    for (let g = 0; g <= BOARD_W; g += 6) {
      c.strokeStyle = 'rgba(148,163,184,0.16)';
      c.lineWidth = 1;
      c.beginPath(); c.moveTo(ox + g * scale, oy); c.lineTo(ox + g * scale, oy + BOARD_H * scale); c.stroke();
      c.beginPath(); c.moveTo(ox, oy + g * scale); c.lineTo(ox + BOARD_W * scale, oy + g * scale); c.stroke();
    }
    c.strokeStyle = '#38bdf8';
    c.lineWidth = 2;
    c.strokeRect(ox, oy, BOARD_W * scale, BOARD_H * scale);

    // Terrain
    for (const t of match.terrain) {
      const pt = toPx(t.x, t.y);
      const pw = t.w * scale;
      const ph = t.h * scale;
      c.fillStyle = t.kind === 'highground' ? 'rgba(245,158,11,0.24)' : 'rgba(100,116,139,0.45)';
      c.strokeStyle = t.kind === 'highground' ? '#f59e0b' : '#94a3b8';
      c.lineWidth = 1.6;
      c.beginPath();
      c.roundRect(pt.x - pw * 0.5, pt.y - ph * 0.5, pw, ph, 5);
      c.fill();
      c.stroke();
      c.fillStyle = '#e2e8f0';
      c.font = '700 9.5px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'top';
      c.fillText(t.label, pt.x, pt.y - ph * 0.5 + 5);
    }

    // Sticky Mission Markers (3" rings)
    for (const mk of match.markers) {
      const pt = toPx(mk.x, mk.y);
      const col = mk.owner === 'P1' ? '#38bdf8' : (mk.owner === 'AI' ? '#f43f5e' : '#facc15');
      c.strokeStyle = col;
      c.globalAlpha = 0.35;
      c.setLineDash([4, 3]);
      c.lineWidth = 1.4;
      c.beginPath();
      c.arc(pt.x, pt.y, 3.2 * scale, 0, Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
      c.globalAlpha = 1;
      c.fillStyle = col;
      c.beginPath();
      c.arc(pt.x, pt.y, 9, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#090e1a';
      c.font = '800 9.5px sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(mk.label, pt.x, pt.y);
    }

    // Selected squad Movement & Range rings
    const sel = match.squads.find((s) => s.uid === match.selectedUid && s.status === 'deployed');
    if (sel) {
      const pt = toPx(sel.x, sel.y);
      if (!sel.moved) {
        c.strokeStyle = 'rgba(56,189,248,0.65)';
        c.setLineDash([5, 4]);
        c.lineWidth = 1.8;
        c.beginPath();
        c.arc(pt.x, pt.y, sel.speed * scale, 0, Math.PI * 2);
        c.stroke();
        c.setLineDash([]);
      }
      if (!sel.attacked && sel.maxRange > 1) {
        c.strokeStyle = 'rgba(250,204,21,0.38)';
        c.setLineDash([3, 5]);
        c.lineWidth = 1.3;
        c.beginPath();
        c.arc(pt.x, pt.y, sel.maxRange * scale, 0, Math.PI * 2);
        c.stroke();
        c.setLineDash([]);
      }
    }

    // Attack beam flash
    if (lastBeam && (Date.now() - lastBeam.ts) < 2500) {
      const a = toPx(lastBeam.ax, lastBeam.ay);
      const b = toPx(lastBeam.bx, lastBeam.by);
      c.strokeStyle = lastBeam.color;
      c.lineWidth = 3.5;
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    }

    // Deployed Squads with real HD-2D Sprites!
    for (const sq of match.squads) {
      if (sq.status !== 'deployed' || sq.modelsAlive <= 0) continue;
      const pt = toPx(sq.x, sq.y);
      const isSel = sq.uid === match.selectedUid;
      const col = sq.side === 'P1' ? '#38bdf8' : '#f43f5e';
      c.fillStyle = isSel ? 'rgba(250,204,21,0.32)' : (sq.side === 'P1' ? 'rgba(56,189,248,0.22)' : 'rgba(244,63,94,0.22)');
      c.strokeStyle = isSel ? '#facc15' : col;
      c.lineWidth = isSel ? 3 : 2;
      c.beginPath();
      c.arc(pt.x, pt.y, 18, 0, Math.PI * 2);
      c.fill();
      c.stroke();

      const img = getSpriteImg(sq.unitId, sq.siegeMode);
      if (img && img.complete && img.naturalWidth > 0) {
        const fit = Math.min(34 / img.naturalHeight, 44 / img.naturalWidth);
        const w = img.naturalWidth * fit;
        const h = img.naturalHeight * fit;
        c.drawImage(img, pt.x - w * 0.5, pt.y - h * 0.55, w, h);
      }

      // Squad badge
      c.fillStyle = '#090e1a';
      c.beginPath();
      c.roundRect(pt.x - 24, pt.y + 14, 48, 14, 4);
      c.fill();
      c.fillStyle = '#f8fafc';
      c.font = '800 9px monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(`${sq.modelsAlive}/${sq.modelsMax}m`, pt.x, pt.y + 21);
    }
  }

  function render() {
    if (!container) return;
    if (!match) match = createMatchState('Terran', 'Zerg');
    const pool = getSupplyPool(match.round, match.maxRounds);
    const p1Sup = sideSupplyOnBoard(match, 'P1');
    const aiSup = sideSupplyOnBoard(match, 'AI');
    const p1Squads = match.squads.filter((s) => s.side === 'P1');
    const aiSquads = match.squads.filter((s) => s.side === 'AI');
    const sel = match.squads.find((s) => s.uid === match.selectedUid);

    container.innerHTML = `
      <div class="card">
        <div class="card-head">
          <div>
            <h3 class="card-title">🤖 Solo Tabletop Skirmish Sandbox (Practice Mode vs AI · 36"×36")</h3>
            <div class="muted" style="font-size:12px;">Round <strong>${match.round}/${match.maxRounds}</strong> · Supply Pool: <strong class="txt-accent">${pool === Infinity ? '∞' : pool}</strong> · Score: <strong class="txt-info">You ${match.p1Vp} VP</strong> vs <strong class="txt-danger">AI ${match.aiVp} VP</strong> · 🏆 Career Wins: <strong>${getCareerWins()}</strong></div>
          </div>
          <div class="inline-controls">
            <button type="button" id="btnSkLoadArmy" class="btn btn-xs btn-primary" title="Playtest your active Army Builder force (up to 6 squads) against the AI!">📥 Load My Army</button>
            <select id="skDiffSel" class="input-sm sk-fac-sel" aria-label="AI Difficulty">
              <option value="rookie" ${match.difficulty === 'rookie' ? 'selected' : ''}>🌱 AI: Rookie</option>
              <option value="veteran" ${match.difficulty === 'veteran' ? 'selected' : ''}>⚔️ AI: Veteran</option>
              <option value="brutal" ${match.difficulty === 'brutal' ? 'selected' : ''}>🔥 AI: Brutal</option>
            </select>
            <select id="skFacP1" class="input-sm sk-fac-sel" aria-label="Your Race">
              ${['Terran', 'Zerg', 'Protoss'].map((f) => `<option value="${f}" ${match.p1Faction === f ? 'selected' : ''}>You: ${f}</option>`).join('')}
            </select>
            <select id="skFacAI" class="input-sm sk-fac-sel" aria-label="AI Race">
              ${['Terran', 'Zerg', 'Protoss'].map((f) => `<option value="${f}" ${match.aiFaction === f ? 'selected' : ''}>AI: ${f}</option>`).join('')}
            </select>
            <button type="button" id="btnSkEndTurn" class="btn btn-sm btn-primary" ${match.winner ? 'disabled' : ''}>⏭ End Turn (AI Moves &amp; Score)</button>
            <button type="button" id="btnSkRestart" class="btn btn-sm">↺ New Skirmish</button>
          </div>
        </div>
        <div class="card-body">
          ${match.winner ? `<div class="los-verdict-banner ${match.winner === 'P1' ? 'los-clear' : 'los-blocked'}" style="margin-bottom:10px;"><strong>${match.winner === 'P1' ? '🏆 VICTORY!' : (match.winner === 'AI' ? '☠️ AI VICTORY!' : '⚖️ DRAW!')} Final Score: You ${match.p1Vp} – ${match.aiVp} AI</strong></div>` : ''}
          <div class="skirmish-layout">
            <div class="skirmish-board-col">
              <div class="map-canvas-wrap">
                <canvas id="skirmishCanvas" width="560" height="560"></canvas>
              </div>
              <div class="muted" style="font-size:11.5px;margin-top:6px;">
                ${sel && sel.status === 'deployed'
                  ? `🔵 Selected <strong>${esc(sel.name)}</strong> (${sel.modelsAlive}/${sel.modelsMax}m): ${!sel.moved ? `Click inside the dashed blue circle to <b>Move up to ${sel.speed}"</b>.` : 'Deployed/moved this round.'} ${!sel.attacked ? 'Click an enemy token on the board (or tap Attack on the right) to <b>Shoot/Charge</b>!' : 'Already attacked this round.'}`
                  : '👆 Click <strong>🚀 Deploy</strong> on a Reserve squad on the right to enter the Blue 6" zone, then click your squad to Move &amp; Attack!'}
              </div>
            </div>
            <div class="skirmish-side-col">
              <div class="roster-sec-title" style="margin-top:0;">🔵 Your ${esc(match.p1Faction)} Force (Supply: ${p1Sup}/${pool === Infinity ? '∞' : pool})</div>
              <div class="sb-roster-list" style="margin-bottom:10px;">
                ${p1Squads.map((sq) => {
                  const def = findUnit(sq.unitId);
                  const spr = (def && root.SCTMG_MODELS) ? root.SCTMG_MODELS.getSpritePath(def) : '';
                  const canDep = canDeploySquad(match, sq);
                  return `
                    <div class="sb-unit-row ${sq.uid === match.selectedUid ? 'sk-selected-row' : ''} sb-st-${sq.status}">
                      ${spr ? `<img src="${esc(spr)}" alt="${esc(sq.name)}" class="sb-unit-spr" />` : ''}
                      <div class="sb-unit-info">
                        <strong>${esc(sq.name)}</strong>
                        <div class="muted" style="font-size:11px;">${sq.status === 'reserves' ? `📦 Reserves (${sq.supplyBase} Sup)` : (sq.status === 'destroyed' ? '☠️ Destroyed' : `${sq.modelsAlive}/${sq.modelsMax}m · SPD ${sq.speed}" · RNG ${sq.maxRange}"`)}</div>
                      </div>
                      <div class="inline-controls">
                        ${sq.status === 'reserves' ? `<button type="button" class="btn btn-xs btn-primary" data-sk-deploy="${esc(sq.uid)}" ${canDep && !match.winner ? '' : 'disabled'}>🚀 Deploy</button>` : (
                          sq.status === 'deployed' ? `
                            <button type="button" class="btn btn-xs ${sq.abilityUsed ? '' : 'btn-guide'}" data-sk-abil="${esc(sq.uid)}" ${sq.abilityUsed || match.winner ? 'disabled' : ''} title="${esc(sq.signature ? sq.signature.desc : '')}">${esc(sq.signature ? sq.signature.label : '⚡ Ability')}</button>
                            <button type="button" class="btn btn-xs ${sq.uid === match.selectedUid ? 'btn-primary' : ''}" data-sk-sel="${esc(sq.uid)}">${sq.uid === match.selectedUid ? '✓ Active' : 'Select'}</button>
                          ` : ''
                        )}
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>

              <div class="roster-sec-title">🔴 AI ${esc(match.aiFaction)} Force (Supply: ${aiSup}/${pool === Infinity ? '∞' : pool})</div>
              <div class="sb-roster-list" style="margin-bottom:10px;">
                ${aiSquads.map((sq) => {
                  const def = findUnit(sq.unitId);
                  const spr = (def && root.SCTMG_MODELS) ? root.SCTMG_MODELS.getSpritePath(def) : '';
                  const canAtk = sel && sel.status === 'deployed' && !sel.attacked && sq.status === 'deployed' && !match.winner;
                  return `
                    <div class="sb-unit-row sb-st-${sq.status}">
                      ${spr ? `<img src="${esc(spr)}" alt="${esc(sq.name)}" class="sb-unit-spr" />` : ''}
                      <div class="sb-unit-info">
                        <strong>${esc(sq.name)}</strong>
                        <div class="muted" style="font-size:11px;">${sq.status === 'reserves' ? '📦 Reserves' : (sq.status === 'destroyed' ? '☠️ Destroyed' : `${sq.modelsAlive}/${sq.modelsMax}m`)}</div>
                      </div>
                      ${canAtk ? `<button type="button" class="btn btn-xs btn-danger" data-sk-attack="${esc(sq.uid)}">⚔️ Attack</button>` : ''}
                    </div>
                  `;
                }).join('')}
              </div>

              <div class="roster-sec-title">📜 Live Combat Log</div>
              <div class="skirmish-log">
                ${match.log.slice(0, 10).map((line) => `<div class="sk-log-line">${esc(line)}</div>`).join('')}
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    bindEvents();
    drawCanvas();
  }

  function bindEvents() {
    if (!container || !match) return;
    const on = (id, ev, fn) => { const el = container.querySelector('#' + id); if (el) el.addEventListener(ev, fn); };

    on('btnSkRestart', 'click', () => {
      const f1 = (container.querySelector('#skFacP1') && container.querySelector('#skFacP1').value) || match.p1Faction;
      const f2 = (container.querySelector('#skFacAI') && container.querySelector('#skFacAI').value) || match.aiFaction;
      const diff = (container.querySelector('#skDiffSel') && container.querySelector('#skDiffSel').value) || match.difficulty;
      match = createMatchState(f1, f2, { difficulty: diff });
      lastBeam = null;
      render();
    });
    on('btnSkLoadArmy', 'click', () => {
      const ab = root.SCTMG_ARMY_BUILDER;
      const army = ab && ab.getActiveArmy ? ab.getActiveArmy() : null;
      if (!army || !army.units || !army.units.length) {
        if (callbacks.onToast) callbacks.onToast('⚠️ Build or load an army in Army Builder first!');
        return;
      }
      match = createMatchFromArmy(army, match.aiFaction, match.difficulty);
      lastBeam = null;
      render();
      if (callbacks.onToast) callbacks.onToast(`📥 Loaded "${army.name}" (${match.squads.filter((s) => s.side === 'P1').length} squads) into Solo Skirmish!`);
    });
    on('skDiffSel', 'change', (e) => { match.difficulty = e.target.value; render(); });
    on('skFacP1', 'change', (e) => { match = createMatchState(e.target.value, match.aiFaction, { difficulty: match.difficulty }); render(); });
    on('skFacAI', 'change', (e) => { match = createMatchState(match.p1Faction, e.target.value, { difficulty: match.difficulty }); render(); });
    on('btnSkEndTurn', 'click', () => {
      stepAiTurn(match);
      render();
      if (callbacks.onToast) callbacks.onToast(`🤖 AI finished Round ${Math.max(1, match.round - (match.winner ? 0 : 1))}!`);
    });
    container.querySelectorAll('[data-sk-abil]').forEach((b) => b.addEventListener('click', () => {
      const sq = match.squads.find((s) => s.uid === b.dataset.skAbil);
      if (!sq) return;
      const res = useSquadAbility(match, sq);
      render();
      if (res.ok && callbacks.onToast) callbacks.onToast(`⚡ ${sq.name} used ${sq.signature.label}!`);
    }));

    container.querySelectorAll('[data-sk-deploy]').forEach((b) => b.addEventListener('click', () => {
      const sq = match.squads.find((s) => s.uid === b.dataset.skDeploy);
      if (!sq) return;
      const depCount = match.squads.filter((s) => s.side === 'P1' && s.status === 'deployed').length;
      if (deploySquad(match, sq, 3.5, 9 + depCount * 9)) {
        match.selectedUid = sq.uid;
        if (root.SCTMG_SFX && root.SCTMG_SFX.playWarpIn) root.SCTMG_SFX.playWarpIn();
        render();
      } else if (callbacks.onToast) {
        callbacks.onToast('⚠️ Not enough Available Supply this Round — End Turn to expand Supply Pool!');
      }
    }));

    container.querySelectorAll('[data-sk-sel]').forEach((b) => b.addEventListener('click', () => {
      match.selectedUid = b.dataset.skSel;
      render();
    }));

    container.querySelectorAll('[data-sk-attack]').forEach((b) => b.addEventListener('click', () => {
      const att = match.squads.find((s) => s.uid === match.selectedUid && s.status === 'deployed');
      const def = match.squads.find((s) => s.uid === b.dataset.skAttack && s.status === 'deployed');
      if (att && def && !att.attacked) {
        executeSquadAttack(match, att, def);
        render();
      }
    }));

    const canvas = container.querySelector('#skirmishCanvas');
    if (canvas) {
      canvas.addEventListener('pointerdown', (e) => {
        if (match.winner) return;
        const rect = canvas.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const px = (e.clientX - rect.left) * (canvas.width / rect.width);
        const py = (e.clientY - rect.top) * (canvas.height / rect.height);
        const pad = 22;
        const scale = Math.min((canvas.width - pad * 2) / BOARD_W, (canvas.height - pad * 2) / BOARD_H);
        const ox = (canvas.width - BOARD_W * scale) * 0.5;
        const oy = (canvas.height - BOARD_H * scale) * 0.5;
        const ix = Math.max(1, Math.min(BOARD_W - 1, (px - ox) / scale));
        const iy = Math.max(1, Math.min(BOARD_H - 1, (py - oy) / scale));

        // 1. Clicked on a friendly deployed squad -> select it
        const hitP1 = match.squads.find((s) => s.side === 'P1' && s.status === 'deployed' && Math.hypot(s.x - ix, s.y - iy) <= 2.4);
        if (hitP1) {
          match.selectedUid = hitP1.uid;
          render();
          return;
        }

        const sel = match.squads.find((s) => s.uid === match.selectedUid && s.side === 'P1' && s.status === 'deployed');
        if (!sel) return;

        // 2. Clicked on an enemy squad -> attack it!
        const hitAI = match.squads.find((s) => s.side === 'AI' && s.status === 'deployed' && Math.hypot(s.x - ix, s.y - iy) <= 2.6);
        if (hitAI && !sel.attacked) {
          executeSquadAttack(match, sel, hitAI);
          render();
          return;
        }

        // 3. Clicked open board -> move selected squad up to its SPD (blocked if Siege Mode or Immobile)!
        if (!sel.moved && !sel.siegeMode && sel.speed > 0) {
          const d = Math.hypot(ix - sel.x, iy - sel.y);
          const distMove = Math.min(sel.speed, d);
          if (d > 0.3) {
            sel.x = +(sel.x + ((ix - sel.x) / d) * distMove).toFixed(1);
            sel.y = +(sel.y + ((iy - sel.y) / d) * distMove).toFixed(1);
            sel.moved = true;
            match.log.unshift(`🏃 ${sel.name} moved ${distMove.toFixed(1)}" to (${sel.x}", ${sel.y}").`);
            render();
          }
        }
      });
    }
  }

  function init(el, cbs) {
    container = el;
    callbacks = cbs || {};
    if (!match) match = createMatchState('Terran', 'Zerg');
    render();
  }

  return { init, render, createMatchState, createMatchFromArmy, deploySquad, useSquadAbility, executeSquadAttack, stepAiTurn, scoreStickyMarkers };
}));
