/**
 * StarCraft TMG — 60 FPS HD-2D Koprulu Battlefield Arena + Segmented HP/Shield/Supply HUD + Three-Pool Dice Console
 * Features:
 *   - Renders all 60 bespoke hand-inked transparent 256px HD-2D PNG sprites (zero duplicates, auto Siege Mode swap!)
 *   - Accurate 32mm-scale miniature sizing (`heightMm`) & proportional official base rings (`32mm` -> `150mm` / `40x100mm Oval`)
 *   - 12 Weapon & Ability-Matched Combat Animations:
 *       Gauss Bursts, Perdition Flamethrower Cone, Siege/Bile Blast Artillery + Crater Shockwave,
 *       Hellfire/Rocket Missiles, Nova/Pinpoint Sniper Beam, Psionic Storm Sky-Lightning,
 *       Psi Blade / Warp Blade Melee Slash Arcs (Cyan/Emerald/Crimson), Plasma Disruptor / Glaive Discs,
 *       Reaver Scarab Run + Plasma Detonation, Acid Spit Splash, Hydralisk Needle Spines,
 *       Zerg Claw-Pounce Rake, IMPACT Charge Lunge, Surge Golden Arc & Protoss Shield Hex-Ripple / Shatter!
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(typeof globalThis !== 'undefined' ? globalThis : root);
  } else {
    root.SCTMG_ARENA = factory(root);
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (root) {
  'use strict';

  const BIOMES = {
    marsara: {
      name: '🏜️ Mar Sara Badlands',
      skyTop: '#161b2a',
      skyBot: '#35261e',
      groundTop: '#4a3525',
      groundBot: '#291c14',
      grid: 'rgba(245, 158, 11, 0.12)',
      accent: '#38bdf8',
      crystals: '#38bdf8',
    },
    char: {
      name: '🌋 Char Volcanic Wastes',
      skyTop: '#140b18',
      skyBot: '#3d1414',
      groundTop: '#2c1721',
      groundBot: '#180c12',
      grid: 'rgba(249, 115, 22, 0.16)',
      accent: '#c084fc',
      crystals: '#f97316',
    },
    aiur: {
      name: '💠 Aiur Golden Ruins',
      skyTop: '#0b192c',
      skyBot: '#1e3547',
      groundTop: '#2a3a46',
      groundBot: '#17232d',
      grid: 'rgba(250, 204, 21, 0.13)',
      accent: '#facc15',
      crystals: '#38bdf8',
    },
    korhal: {
      name: '🛰️ Korhal Orbital Deck',
      skyTop: '#070d19',
      skyBot: '#16253b',
      groundTop: '#1e293b',
      groundBot: '#0f172a',
      grid: 'rgba(56, 189, 248, 0.15)',
      accent: '#60a5fa',
      crystals: '#22d3ee',
    },
  };

  const FACTION_COLORS = {
    Terran: { main: '#38bdf8', dark: '#0369a1', glow: 'rgba(56,189,248,0.55)', bolt: '#fbbf24' },
    Zerg: { main: '#c084fc', dark: '#6b21a8', glow: 'rgba(192,132,252,0.55)', bolt: '#a3e635' },
    Protoss: { main: '#facc15', dark: '#a16207', glow: 'rgba(250,204,21,0.55)', bolt: '#38bdf8' },
  };

  let canvas = null;
  let ctx = null;
  let rafId = null;
  let biomeKey = 'marsara';
  let unitA = null;
  let unitB = null;
  let aOpts = {};
  let bOpts = {};
  let duel = null;
  let stepIdx = -1;
  let playing = false;
  let speed = 1;
  let stepTimer = 0;
  let particles = [];
  let projectiles = [];
  let beams = [];
  let shockwaves = [];
  let slashes = [];
  let floatTexts = [];
  let lungeA = 0;
  let lungeB = 0;
  let recoilA = 0;
  let recoilB = 0;
  let shake = 0;
  let flashAlpha = 0;
  let photoCache = {};
  const spriteCache = new Map();
  let onStepChange = null;
  let lastTs = 0;

  function getSpriteImage(path) {
    if (!path || typeof Image === 'undefined') return null;
    if (spriteCache.has(path)) return spriteCache.get(path);
    const img = new Image();
    img.src = path;
    spriteCache.set(path, img);
    return img;
  }

  function setCustomPhotos(map) {
    photoCache = {};
    for (const [uid, dataUrl] of Object.entries(map || {})) {
      if (!dataUrl || typeof Image === 'undefined') continue;
      const img = new Image();
      img.src = dataUrl;
      photoCache[uid] = img;
    }
  }

  function init(canvasEl, callbacks) {
    canvas = canvasEl;
    if (!canvas) return;
    ctx = canvas.getContext('2d');
    onStepChange = callbacks && callbacks.onStepChange;
    resize();
    if (typeof window !== 'undefined') {
      window.addEventListener('resize', resize);
    }
    if (!rafId && typeof requestAnimationFrame === 'function') {
      lastTs = performance.now();
      rafId = requestAnimationFrame(loop);
    }
  }

  function resize() {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    const w = Math.max(320, Math.round(rect.width || 900));
    const h = Math.max(240, Math.round(rect.height || 310));
    if (canvas.width !== w * dpr || canvas.height !== h * dpr) {
      canvas.width = w * dpr;
      canvas.height = h * dpr;
    }
  }

  function setBiome(key) { if (BIOMES[key]) biomeKey = key; }
  function setSpeed(sp) { speed = Math.max(1, Math.min(4, Number(sp) || 1)); }

  function loadDuel(uA, uB, duelResult, optsA, optsB, autoPlay) {
    unitA = uA;
    unitB = uB;
    aOpts = optsA || {};
    bOpts = optsB || {};
    duel = duelResult;
    stepIdx = -1;
    stepTimer = 0;
    particles = [];
    projectiles = [];
    beams = [];
    shockwaves = [];
    slashes = [];
    floatTexts = [];
    lungeA = 0; lungeB = 0; recoilA = 0; recoilB = 0;
    playing = Boolean(autoPlay);
    if (root.SCTMG_MODELS) {
      if (uA) getSpriteImage(root.SCTMG_MODELS.getSpritePath(uA, aOpts));
      if (uB) getSpriteImage(root.SCTMG_MODELS.getSpritePath(uB, bOpts));
    }
    if (onStepChange) onStepChange(getPlaybackState());
  }

  function getCurrentStates() {
    if (!duel) return { stateA: null, stateB: null, activeStep: null };
    if (stepIdx < 0) return { stateA: duel.initialA, stateB: duel.initialB, activeStep: null };
    const idx = Math.min(stepIdx, duel.steps.length - 1);
    const st = duel.steps[idx];
    return { stateA: st ? st.stateA : duel.finalA, stateB: st ? st.stateB : duel.finalB, activeStep: st || null };
  }

  function getPlaybackState() {
    const cur = getCurrentStates();
    return {
      playing,
      stepIdx,
      totalSteps: duel ? duel.steps.length : 0,
      finished: duel ? stepIdx >= duel.steps.length - 1 : true,
      ...cur,
      duel,
    };
  }

  /**
   * Maps EVERY official StarCraft TMG weapon & ability to its signature animation style!
   */
  function classifyWeaponVfx(step, atkUnit) {
    const wName = String((step && step.weaponName) || '').toLowerCase();
    const uId = String((atkUnit && atkUnit.id) || '').toLowerCase();
    const fac = String((atkUnit && atkUnit.faction) || 'Terran').toLowerCase();
    const phase = (step && step.phase) || 'assault';
    const wObj = step && step.batch && step.batch.ctx && step.batch.ctx.weapon;
    const effRaw = String((wObj && wObj.effectsRaw) || '').toLowerCase();
    const rType = (wObj && wObj.rangeType) || '';

    if (phase === 'impact' || wName.includes('impact')) return { kind: 'impact_charge', color: '#facc15', label: 'IMPACT CHARGE' };
    if (rType === 'flamer' || /flame|perdition|incinerat|fire/i.test(wName) || uId === 'firebat') return { kind: 'flamethrower', color: '#f97316', label: 'FLAMETHROWER' };
    if (/shock cannon|twin cannon|bile|corrosive|mortar|artillery|arclite|crucio/i.test(wName) || rType === 'blast' || uId === 'bile_launcher' || uId === 'ravager') {
      const isAcid = fac === 'zerg';
      return { kind: 'artillery_blast', color: isAcid ? '#a3e635' : '#fb923c', label: isAcid ? 'CORROSIVE BILE' : 'ARTILLERY BLAST' };
    }
    if (/rocket|missile|hellfire|punisher|grenade|scatter/i.test(wName) || uId === 'infested_missile_turret') return { kind: 'missiles', color: '#fb923c', label: 'MISSILE SALVO' };
    if (/scarab/i.test(wName) || /scarab|reaver/.test(uId)) {
      const col = uId.includes('solarite') ? '#f59e0b' : (uId.includes('phasing') ? '#67e8f9' : '#38bdf8');
      return { kind: 'scarab_strike', color: col, label: 'SCARAB STRIKE' };
    }
    if (/storm|psionic|lightning|psi blast|feedback|mind|plague|dark swarm/i.test(wName) || /templar|tassadar/.test(uId)) {
      const col = uId.includes('twilight') ? '#2dd4bf' : (uId === 'defiler' ? '#f97316' : '#38bdf8');
      return { kind: 'psionic_storm', color: col, label: 'PSIONIC STORM' };
    }
    if (/sniper|canister|agg-12|rail|beam|laser/i.test(wName) || effRaw.includes('pinpoint') || uId.includes('nova')) {
      return { kind: 'sniper_beam', color: '#38bdf8', label: 'SNIPER BEAM' };
    }
    if (phase === 'combat') {
      if (fac === 'protoss') {
        const col = uId === 'alarak' ? '#ef4444' : (uId === 'zeratul' ? '#22c55e' : '#38bdf8');
        return { kind: 'psi_blade_melee', color: col, label: uId === 'zeratul' ? 'WARP BLADE' : 'PSI BLADES' };
      }
      if (fac === 'zerg') {
        const col = uId.includes('vile') ? '#a3e635' : '#fb7185';
        return { kind: 'claw_pounce', color: col, label: 'CLAW REND' };
      }
      return { kind: 'melee_strike', color: '#e2e8f0', label: 'CLOSE COMBAT' };
    }
    if (fac === 'protoss') {
      const col = uId === 'slayer__stalker_' || uId === 'alarak' ? '#f97316' : (uId.includes('nerazim') ? '#2dd4bf' : '#38bdf8');
      return { kind: 'plasma_disruptor', color: col, label: /glaive/i.test(wName) ? 'GLAIVE VOLLEY' : 'PLASMA DISRUPTOR' };
    }
    if (fac === 'zerg') {
      if (/spine|needle|barb/i.test(wName) || uId === 'hydralisk') return { kind: 'needle_spines', color: '#e2e8f0', label: 'NEEDLE SPINES' };
      if (/acid|saliva|spit|vile|bile|spore/i.test(wName) || /roach|vile|corpser/.test(uId)) {
        const col = uId === 'vile__roach_' ? '#38bdf8' : '#a3e635';
        return { kind: 'acid_spit', color: col, label: uId === 'vile__roach_' ? 'FROST ACID' : 'ACID SALIVA' };
      }
    }
    return { kind: 'gauss_burst', color: '#fde047', label: 'GAUSS BURST' };
  }

  function triggerStepVfx(step) {
    if (!canvas || !step) return;
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    const W = canvas.width / dpr;
    const H = canvas.height / dpr;
    const isA = step.attackerSide === 'A';
    const sx = isA ? W * 0.25 : W * 0.75;
    const tx = isA ? W * 0.75 : W * 0.25;
    const sy = H * 0.62;
    const ty = H * 0.62;
    const atkUnit = isA ? unitA : unitB;
    const fac = (atkUnit && atkUnit.faction) || 'Terran';
    const vfx = classifyWeaponVfx(step, atkUnit);
    const isHeavy = vfx.kind === 'artillery_blast' || vfx.kind === 'missiles' || vfx.kind === 'scarab_strike';

    if (root.SCTMG_SFX) {
      if (root.SCTMG_SFX.playWeaponVfx) root.SCTMG_SFX.playWeaponVfx(vfx.kind, fac, step.phase);
      else root.SCTMG_SFX.playAttack(fac, step.phase, isHeavy);
      if (step.batch && step.batch.bypassCount > 0) root.SCTMG_SFX.playSurge();
      if (step.batch && step.batch.outcome && step.batch.outcome.shieldBroken) root.SCTMG_SFX.playShieldBreak();
    }

    // Attacker animation recoil / melee lunge
    if (['psi_blade_melee', 'claw_pounce', 'melee_strike', 'impact_charge'].includes(vfx.kind)) {
      if (isA) lungeA = 1.0; else lungeB = 1.0;
    } else {
      if (isA) recoilA = 1.0; else recoilB = 1.0;
    }

    const hitScale = Math.min(14, Math.max(3, Math.ceil(((step.batch && step.batch.hits) || 2) / 1.8)));

    if (vfx.kind === 'flamethrower') {
      for (let i = 0; i < 34; i++) {
        const tDelay = (i / 34) * 0.45;
        projectiles.push({
          kind: 'flame', x: sx + (isA ? 16 : -16), y: sy - 6 + (Math.random() - 0.5) * 14,
          tx: tx + (Math.random() - 0.5) * 58, ty: ty + (Math.random() - 0.5) * 46,
          progress: -tDelay, speedMul: 2.2,
          color: i % 3 === 0 ? '#fef08a' : (i % 3 === 1 ? '#f97316' : '#ef4444'),
          radius: 5 + Math.random() * 9,
        });
      }
    } else if (vfx.kind === 'artillery_blast') {
      for (let i = 0; i < Math.min(4, Math.max(1, Math.ceil(hitScale / 3))); i++) {
        projectiles.push({
          kind: 'shell', x: sx, y: sy - 22,
          tx: tx + (Math.random() - 0.5) * 44, ty: ty + (Math.random() - 0.5) * 24,
          progress: -i * 0.16, speedMul: 1.7, arcHeight: 92, color: vfx.color, radius: 6,
        });
      }
      shockwaves.push({ x: tx, y: ty, radius: 8, maxRadius: 74, color: vfx.color, life: 0.72, maxLife: 0.72, delay: 0.35 });
    } else if (vfx.kind === 'missiles') {
      for (let i = 0; i < Math.min(8, Math.max(3, hitScale)); i++) {
        projectiles.push({
          kind: 'missile', x: sx, y: sy - 16 + (Math.random() - 0.5) * 18,
          tx: tx + (Math.random() - 0.5) * 50, ty: ty + (Math.random() - 0.5) * 32,
          progress: -i * 0.08, speedMul: 2.3, arcHeight: 35 + Math.random() * 45, color: vfx.color, radius: 3.5,
        });
      }
      shockwaves.push({ x: tx, y: ty, radius: 6, maxRadius: 48, color: '#fb923c', life: 0.55, maxLife: 0.55, delay: 0.25 });
    } else if (vfx.kind === 'sniper_beam') {
      beams.push({ x1: sx + (isA ? 18 : -18), y1: sy - 12, x2: tx, y2: ty - 8, color: '#38bdf8', width: 3.5, life: 0.65, maxLife: 0.65, reticle: true });
      shockwaves.push({ x: tx, y: ty - 8, radius: 18, maxRadius: 4, color: '#38bdf8', life: 0.45, maxLife: 0.45, delay: 0 });
    } else if (vfx.kind === 'psionic_storm') {
      for (let i = 0; i < 6; i++) {
        const bx = tx + (Math.random() - 0.5) * 70;
        beams.push({ x1: bx + (Math.random() - 0.5) * 20, y1: 14, x2: bx, y2: ty + (Math.random() - 0.5) * 28, color: vfx.color, width: 2.8, life: 0.72, maxLife: 0.72, jagged: true, delay: i * 0.07 });
      }
      shockwaves.push({ x: tx, y: ty, radius: 10, maxRadius: 68, color: vfx.color, life: 0.78, maxLife: 0.78, delay: 0.08 });
    } else if (vfx.kind === 'psi_blade_melee' || vfx.kind === 'claw_pounce' || vfx.kind === 'melee_strike') {
      const cnt = vfx.kind === 'claw_pounce' ? 3 : 2;
      for (let i = 0; i < cnt; i++) {
        slashes.push({
          x: tx + (Math.random() - 0.5) * 36, y: ty - 6 + (Math.random() - 0.5) * 24,
          color: vfx.color, isClaw: vfx.kind === 'claw_pounce',
          angle: (isA ? -0.5 : 0.5) + (i - 1) * 0.25, radius: 34 + i * 5, life: 0.52, maxLife: 0.52, delay: i * 0.08,
        });
      }
    } else if (vfx.kind === 'impact_charge') {
      shockwaves.push({ x: tx, y: ty, radius: 10, maxRadius: 64, color: '#facc15', life: 0.6, maxLife: 0.6, delay: 0.05 });
      slashes.push({ x: tx, y: ty, color: '#facc15', isClaw: false, angle: 0, radius: 42, life: 0.48, maxLife: 0.48, delay: 0.05 });
    } else if (vfx.kind === 'scarab_strike') {
      projectiles.push({ kind: 'scarab', x: sx, y: sy + 8, tx, ty: ty + 4, progress: 0, speedMul: 2.1, arcHeight: 6, color: vfx.color, radius: 6.5 });
      shockwaves.push({ x: tx, y: ty, radius: 8, maxRadius: 72, color: vfx.color, life: 0.72, maxLife: 0.72, delay: 0.35 });
    } else if (vfx.kind === 'acid_spit') {
      for (let i = 0; i < hitScale; i++) {
        projectiles.push({
          kind: 'acid', x: sx, y: sy - 6,
          tx: tx + (Math.random() - 0.5) * 48, ty: ty + (Math.random() - 0.5) * 32,
          progress: -i * 0.07, speedMul: 2.4, arcHeight: 38, color: vfx.color, radius: 4.5,
        });
      }
    } else if (vfx.kind === 'needle_spines') {
      for (let i = 0; i < hitScale + 4; i++) {
        projectiles.push({
          kind: 'spine', x: sx + (Math.random() - 0.5) * 20, y: sy - 10 + (Math.random() - 0.5) * 24,
          tx: tx + (Math.random() - 0.5) * 44, ty: ty + (Math.random() - 0.5) * 30,
          progress: -i * 0.05, speedMul: 3.5, arcHeight: 6, color: '#e2e8f0', radius: 2,
        });
      }
    } else if (vfx.kind === 'plasma_disruptor') {
      for (let i = 0; i < hitScale; i++) {
        projectiles.push({
          kind: 'plasma', x: sx + (Math.random() - 0.5) * 20, y: sy - 8 + (Math.random() - 0.5) * 24,
          tx: tx + (Math.random() - 0.5) * 44, ty: ty + (Math.random() - 0.5) * 30,
          progress: -i * 0.08, speedMul: 2.8, arcHeight: 10, color: vfx.color, radius: 4.5,
        });
      }
    } else {
      // Gauss Rifle / Auto-Turret rapid kinetic tracers!
      for (let i = 0; i < hitScale + 5; i++) {
        projectiles.push({
          kind: 'tracer', x: sx + (Math.random() - 0.5) * 28, y: sy - 8 + (Math.random() - 0.5) * 28,
          tx: tx + (Math.random() - 0.5) * 48, ty: ty + (Math.random() - 0.5) * 32,
          progress: -i * 0.045, speedMul: 3.8, arcHeight: 4, color: '#fde047', radius: 2,
        });
      }
    }

    // Golden Surge / Critical Hit lightning arc across the battlefield!
    if (step.batch && step.batch.bypassCount > 0) {
      beams.push({ x1: sx, y1: sy - 16, x2: tx, y2: ty - 14, color: '#facc15', width: 2.4, life: 0.58, maxLife: 0.58, jagged: true, delay: 0.05 });
    }

    // Protoss Shield impact ripple!
    const defSt = isA ? step.stateB : step.stateA;
    if (defSt && (defSt.shielded || (step.batch && step.batch.outcome && step.batch.outcome.shieldBroken))) {
      shockwaves.push({ x: tx, y: ty - 8, radius: 14, maxRadius: 46, color: '#38bdf8', life: 0.55, maxLife: 0.55, delay: 0.12 });
    }

    const dmg = (step.batch && step.batch.outcome && step.batch.outcome.damageDealt) || 0;
    const kills = (step.batch && step.batch.outcome && step.batch.outcome.kills) || 0;
    if (dmg > 0) {
      shake = Math.min(11, 3 + dmg * 0.55 + (isHeavy ? 3 : 0));
      const pCount = Math.min(34, 10 + dmg * 2);
      for (let i = 0; i < pCount; i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 45 + Math.random() * 150;
        particles.push({
          x: tx + (Math.random() - 0.5) * 32, y: ty + (Math.random() - 0.5) * 26,
          vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd - 45,
          life: 0.65 + Math.random() * 0.45, maxLife: 1.1,
          color: step.batch.outcome.shieldBroken ? '#38bdf8' : (kills > 0 ? '#fb7185' : vfx.color),
          size: 2.5 + Math.random() * 3.8,
        });
      }
      floatTexts.push({
        x: tx, y: ty - 42,
        text: kills > 0 ? `-${dmg} DMG · ${kills} SLAIN!` : `-${dmg} DMG`,
        color: kills > 0 ? '#fb7185' : '#fbbf24',
        life: 1.4,
      });
      if (step.batch.bypassCount > 0) {
        floatTexts.push({ x: (sx + tx) * 0.5, y: sy - 64, text: `⚡ ${vfx.label} · SURGE ×${step.batch.bypassCount}`, color: '#facc15', life: 1.3 });
      } else {
        floatTexts.push({ x: (sx + tx) * 0.5, y: sy - 60, text: `${vfx.label}`, color: vfx.color, life: 1.0 });
      }
      if (step.batch.outcome.shieldBroken) {
        floatTexts.push({ x: tx, y: ty - 68, text: '💠 SHIELD SHATTERED!', color: '#38bdf8', life: 1.35 });
      }
    } else {
      floatTexts.push({ x: tx, y: ty - 38, text: 'SAVED / EVADED', color: '#60a5fa', life: 1.05 });
    }
    flashAlpha = isHeavy ? 0.22 : 0.12;
  }

  function advanceStep() {
    if (!duel || !duel.steps.length) { playing = false; return; }
    if (stepIdx < duel.steps.length - 1) {
      stepIdx++;
      triggerStepVfx(duel.steps[stepIdx]);
      if (stepIdx === duel.steps.length - 1) {
        playing = false;
        if (root.SCTMG_SFX) root.SCTMG_SFX.playVictory();
      }
      if (onStepChange) onStepChange(getPlaybackState());
    } else {
      playing = false;
      if (onStepChange) onStepChange(getPlaybackState());
    }
  }

  function togglePlay() {
    if (!duel || !duel.steps.length) return;
    if (stepIdx >= duel.steps.length - 1) { stepIdx = -1; stepTimer = 0; }
    playing = !playing;
    if (playing && stepIdx < 0) advanceStep();
    if (onStepChange) onStepChange(getPlaybackState());
  }

  function replay() {
    if (!duel) return;
    stepIdx = -1; stepTimer = 0; playing = true;
    advanceStep();
  }

  function skipToEnd() {
    if (!duel) return;
    playing = false;
    stepIdx = duel.steps.length - 1;
    if (stepIdx >= 0) triggerStepVfx(duel.steps[stepIdx]);
    if (onStepChange) onStepChange(getPlaybackState());
  }

  function drawUnitModel(c, x, y, unit, side, isFirstModel, shielded, opts, time, squadCount) {
    const fc = FACTION_COLORS[(unit && unit.faction) || 'Terran'] || FACTION_COLORS.Terran;
    const meta = root.SCTMG_MODELS ? root.SCTMG_MODELS.getModelMeta(unit, opts) : { sprite: null, heightMm: 38, baseWidthMm: 32, baseMm: '32mm' };
    const isFlying = Boolean(meta.flying) || (unit && unit.tags || []).some((t) => /flying/i.test(t));
    const dir = side === 'A' ? 1 : -1;

    // Scale HD-2D sprite height cleanly by true 32mm physical heightMm & squad crowding
    const crowdScale = squadCount >= 12 ? 0.64 : (squadCount >= 6 ? 0.78 : (squadCount >= 3 ? 0.92 : 1.15));
    const drawH = Math.max(36, Math.min(138, (meta.heightMm || 38) * 1.55 * crowdScale));
    const baseRx = Math.max(12, Math.min(48, (meta.baseWidthMm || 32) * 0.34 * crowdScale));
    const baseRy = Math.max(5, baseRx * 0.34);

    // Subtle idle breathing / flying hover + lunge / recoil
    const hoverY = isFlying ? -14 + Math.sin(time * 4.2 + x * 0.05) * 4.5 : Math.sin(time * 2.8 + x * 0.07) * 1.0;
    const lungePx = (side === 'A' ? lungeA : lungeB) * 65 * dir;
    const recoilPx = -(side === 'A' ? recoilA : recoilB) * 8 * dir;
    const px = x + lungePx + recoilPx;
    const py = y;

    c.save();
    c.translate(px, py);

    // High Ground elevated platform glow
    if (opts && opts.highGround) {
      c.fillStyle = 'rgba(56,189,248,0.16)';
      c.strokeStyle = 'rgba(56,189,248,0.6)';
      c.lineWidth = 1.5;
      c.beginPath();
      c.ellipse(0, 6, baseRx * 1.25, baseRy * 1.25, 0, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }

    // Proportional Tabletop Miniature Ground Base Disc (32mm -> 150mm!)
    c.fillStyle = 'rgba(2, 6, 23, 0.58)';
    c.beginPath();
    c.ellipse(0, 4, baseRx, baseRy, 0, 0, Math.PI * 2);
    c.fill();
    c.strokeStyle = fc.main;
    c.lineWidth = unit && unit.unitType === 'Hero' ? 2.2 : 1.4;
    c.beginPath();
    c.ellipse(0, 3, baseRx * 0.94, baseRy * 0.9, 0, 0, Math.PI * 2);
    c.stroke();

    if (opts && (opts.hidden || opts.burrowed)) {
      c.globalAlpha = 0.45;
    }

    // Prefer custom user-uploaded painted mini photo -> Bespoke HD-2D transparent PNG sprite -> clean fallback
    const customImg = unit && photoCache[unit.id];
    const spriteUrl = root.SCTMG_MODELS ? root.SCTMG_MODELS.getSpritePath(unit, opts) : meta.sprite;
    const spriteImg = spriteUrl ? getSpriteImage(spriteUrl) : null;

    if (customImg && customImg.complete && customImg.naturalWidth > 0) {
      const sz = drawH * 0.88;
      c.save();
      c.beginPath();
      c.arc(0, -sz * 0.5 + hoverY, sz * 0.5, 0, Math.PI * 2);
      c.clip();
      c.drawImage(customImg, -sz * 0.5, -sz + hoverY, sz, sz);
      c.restore();
      c.strokeStyle = fc.main;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(0, -sz * 0.5 + hoverY, sz * 0.5, 0, Math.PI * 2);
      c.stroke();
    } else if (spriteImg && spriteImg.complete && spriteImg.naturalWidth > 0) {
      const aspect = spriteImg.naturalWidth / Math.max(1, spriteImg.naturalHeight);
      const drawW = drawH * aspect;
      c.save();
      if (dir < 0) c.scale(-1, 1);
      // Feet are normalized at y = 248/256 inside the sprite, so align cleanly onto the base disc!
      c.drawImage(spriteImg, -drawW * 0.5, -drawH + 6 + hoverY, drawW, drawH);
      c.restore();
    } else {
      // Lightweight fallback while PNG loads on first frame
      c.fillStyle = fc.dark;
      c.strokeStyle = fc.main;
      c.lineWidth = 2;
      c.beginPath();
      c.roundRect(-baseRx * 0.5, -drawH * 0.8 + hoverY, baseRx, drawH * 0.8, 6);
      c.fill();
      c.stroke();
    }

    // Glowing Protoss Plasma Shield Dome around 1st model while Shielded!
    if (isFirstModel && shielded) {
      const sr = Math.max(baseRx * 1.1, drawH * 0.56);
      const pulse = 0.72 + Math.sin(time * 3.4) * 0.18;
      c.save();
      c.strokeStyle = `rgba(56, 189, 248, ${pulse.toFixed(2)})`;
      c.fillStyle = 'rgba(56, 189, 248, 0.13)';
      c.shadowColor = '#38bdf8';
      c.shadowBlur = 10;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(0, -drawH * 0.45 + hoverY, sr, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      c.restore();
    }

    c.restore();
  }

  function drawSquad(c, cx, cy, unit, state, side, opts, time) {
    if (!unit || !state) return;
    const alive = Math.max(0, state.modelsAlive || 0);
    const maxM = Math.max(1, state.modelsMax || 1);
    const dead = Math.max(0, maxM - alive);
    const cols = maxM <= 2 ? maxM : (maxM <= 6 ? 3 : (maxM <= 12 ? 4 : 6));
    const spacingX = maxM >= 12 ? 28 : (maxM >= 6 ? 40 : (maxM >= 3 ? 52 : 68));
    const spacingY = maxM >= 12 ? 22 : (maxM >= 6 ? 28 : 34);

    // Draw back-to-front by row for proper HD-2D depth overlap!
    for (let i = 0; i < maxM; i++) {
      const row = Math.floor(i / cols);
      const col = i % cols;
      const ox = (col - (cols - 1) / 2) * spacingX;
      const oy = (row - Math.floor((maxM - 1) / cols) / 2) * spacingY;
      const mx = cx + ox;
      const my = cy + oy;
      if (i < dead) {
        c.save();
        c.strokeStyle = 'rgba(248,113,113,0.6)';
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(mx - 7, my - 4); c.lineTo(mx + 7, my + 4);
        c.moveTo(mx + 7, my - 4); c.lineTo(mx - 7, my + 4);
        c.stroke();
        c.restore();
      } else {
        const isFirstAlive = i === dead;
        drawUnitModel(c, mx, my, unit, side, isFirstAlive, isFirstAlive && state.shielded, opts, time, maxM);
      }
    }
  }

  function renderFrame(dt, timeSec) {
    if (!canvas || !ctx) return;
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    const W = canvas.width / dpr;
    const H = canvas.height / dpr;
    const bm = BIOMES[biomeKey] || BIOMES.marsara;

    lungeA = Math.max(0, lungeA - dt * 3.2 * speed);
    lungeB = Math.max(0, lungeB - dt * 3.2 * speed);
    recoilA = Math.max(0, recoilA - dt * 5.0 * speed);
    recoilB = Math.max(0, recoilB - dt * 5.0 * speed);

    ctx.save();
    ctx.scale(dpr, dpr);

    if (shake > 0.1) {
      ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      shake *= Math.pow(0.04, dt);
    }

    // Sky & Koprulu Sector Atmosphere
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.46);
    sky.addColorStop(0, bm.skyTop);
    sky.addColorStop(1, bm.skyBot);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H * 0.46);

    // Distant Koprulu Planet / Moon & Horizon Nebula Glow
    const planetCfg = biomeKey === 'char'
      ? { x: W * 0.78, y: H * 0.19, r: 34, c1: 'rgba(249,115,22,0.55)', c2: 'rgba(124,45,18,0.12)', glow: 'rgba(239,68,68,0.2)' }
      : (biomeKey === 'aiur'
        ? { x: W * 0.76, y: H * 0.18, r: 38, c1: 'rgba(56,189,248,0.5)', c2: 'rgba(250,204,21,0.12)', glow: 'rgba(56,189,248,0.22)' }
        : (biomeKey === 'korhal'
          ? { x: W * 0.8, y: H * 0.22, r: 42, c1: 'rgba(148,163,184,0.42)', c2: 'rgba(30,41,59,0.12)', glow: 'rgba(56,189,248,0.18)' }
          : { x: W * 0.78, y: H * 0.19, r: 32, c1: 'rgba(251,191,36,0.45)', c2: 'rgba(120,53,15,0.1)', glow: 'rgba(251,191,36,0.16)' }));

    const neb = ctx.createRadialGradient(W * 0.5, H * 0.44, 10, W * 0.5, H * 0.44, W * 0.55);
    neb.addColorStop(0, planetCfg.glow);
    neb.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = neb;
    ctx.fillRect(0, 0, W, H * 0.48);

    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    for (let i = 0; i < 34; i++) {
      const sx = ((i * 173 + 19) % Math.max(1, W));
      const sy = ((i * 47 + 7) % Math.max(1, H * 0.36));
      ctx.globalAlpha = 0.25 + ((i % 4) * 0.16);
      ctx.fillRect(sx, sy, (i % 5 === 0) ? 2 : 1.3, (i % 5 === 0) ? 2 : 1.3);
    }
    ctx.globalAlpha = 1;

    const pGrd = ctx.createRadialGradient(planetCfg.x - planetCfg.r * 0.35, planetCfg.y - planetCfg.r * 0.3, 4, planetCfg.x, planetCfg.y, planetCfg.r);
    pGrd.addColorStop(0, planetCfg.c1);
    pGrd.addColorStop(1, planetCfg.c2);
    ctx.fillStyle = pGrd;
    ctx.beginPath();
    ctx.arc(planetCfg.x, planetCfg.y, planetCfg.r, 0, Math.PI * 2);
    ctx.fill();

    // Battlefield Ground & Perspective Tactical Grid
    const grd = ctx.createLinearGradient(0, H * 0.42, 0, H);
    grd.addColorStop(0, bm.groundTop);
    grd.addColorStop(1, bm.groundBot);
    ctx.fillStyle = grd;
    ctx.fillRect(0, H * 0.42, W, H * 0.58);

    // Subtle Horizon Glow Seam
    ctx.strokeStyle = 'rgba(56,189,248,0.28)';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, H * 0.44); ctx.lineTo(W, H * 0.44); ctx.stroke();

    ctx.strokeStyle = bm.grid;
    ctx.lineWidth = 1;
    for (let y = H * 0.44; y < H; y += 26) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke();
    }
    for (let x = 0; x <= W; x += 64) {
      ctx.beginPath(); ctx.moveTo(x, H * 0.44); ctx.lineTo(W * 0.5 + (x - W * 0.5) * 1.45, H); ctx.stroke();
    }

    // Subtle Center Tactical Engagement Vector Line
    ctx.save();
    ctx.strokeStyle = 'rgba(56,189,248,0.16)';
    ctx.setLineDash([5, 6]);
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(W * 0.32, H * 0.78);
    ctx.lineTo(W * 0.68, H * 0.78);
    ctx.stroke();
    ctx.restore();

    // Mineral Crystal Patches
    const drawCrystal = (cx, cy, col) => {
      ctx.save();
      ctx.fillStyle = col;
      ctx.shadowColor = col;
      ctx.shadowBlur = 10;
      ctx.globalAlpha = 0.48;
      ctx.beginPath(); ctx.moveTo(cx, cy - 24); ctx.lineTo(cx + 9, cy); ctx.lineTo(cx - 9, cy); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(cx + 12, cy - 15); ctx.lineTo(cx + 19, cy + 2); ctx.lineTo(cx + 4, cy + 2); ctx.closePath(); ctx.fill();
      ctx.restore();
    };
    drawCrystal(42, H * 0.46, bm.crystals);
    drawCrystal(W - 54, H * 0.46, bm.crystals);

    // Draw Squads (HD-2D Sprites!)
    const cur = getCurrentStates();
    if (unitA && cur.stateA) drawSquad(ctx, W * 0.25, H * 0.74, unitA, cur.stateA, 'A', aOpts, timeSec);
    if (unitB && cur.stateB) drawSquad(ctx, W * 0.75, H * 0.74, unitB, cur.stateB, 'B', bOpts, timeSec);

    // Tactical Viewport HUD Corner Brackets
    ctx.save();
    ctx.strokeStyle = 'rgba(56,189,248,0.42)';
    ctx.lineWidth = 1.8;
    const br = 14;
    const padB = 8;
    const drawCorner = (x, y, dx, dy) => {
      ctx.beginPath();
      ctx.moveTo(x, y + dy * br);
      ctx.lineTo(x, y);
      ctx.lineTo(x + dx * br, y);
      ctx.stroke();
    };
    drawCorner(padB, padB, 1, 1);
    drawCorner(W - padB, padB, -1, 1);
    drawCorner(padB, H - padB, 1, -1);
    drawCorner(W - padB, H - padB, -1, -1);
    ctx.restore();

    // Chamfered StarCraft Tactical Top-Center Banner
    ctx.save();
    const bw = Math.min(W - 60, 326);
    const bx = W * 0.5 - bw * 0.5;
    const by = 9;
    const bh = 28;
    const ch = 9;
    ctx.fillStyle = 'rgba(7, 13, 26, 0.88)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.58)';
    ctx.lineWidth = 1.25;
    ctx.beginPath();
    ctx.moveTo(bx + ch, by);
    ctx.lineTo(bx + bw - ch, by);
    ctx.lineTo(bx + bw, by + ch);
    ctx.lineTo(bx + bw, by + bh - ch);
    ctx.lineTo(bx + bw - ch, by + bh);
    ctx.lineTo(bx + ch, by + bh);
    ctx.lineTo(bx, by + bh - ch);
    ctx.lineTo(bx, by + ch);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e0f2fe';
    ctx.font = '700 11.5px Bahnschrift, "Segoe UI", system-ui, sans-serif';
    ctx.textAlign = 'center';
    const bannerTxt = cur.activeStep
      ? `RD ${cur.activeStep.round} · ${cur.activeStep.phase.toUpperCase()} · ${cur.activeStep.weaponName}`
      : (duel ? `KOPRULU HD-2D ARENA · ${duel.steps.length} VOLLEYS READY` : 'KOPRULU HD-2D ARENA');
    ctx.fillText(bannerTxt.slice(0, 48), W * 0.5, by + 18);
    ctx.restore();

    // Shockwave rings (Blast Template / Psionic Storm / Impact / Shield Ripple)
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      if (sw.delay > 0) { sw.delay -= dt * speed; continue; }
      sw.life -= dt * speed;
      if (sw.life <= 0) { shockwaves.splice(i, 1); continue; }
      const p = 1 - sw.life / sw.maxLife;
      const rad = sw.radius + (sw.maxRadius - sw.radius) * p;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - p);
      ctx.strokeStyle = sw.color;
      ctx.lineWidth = 3 * (1 - p * 0.6);
      ctx.beginPath();
      ctx.ellipse(sw.x, sw.y, rad, rad * 0.55, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Beams (Sniper Laser / Psionic Storm Sky-Lightning / Surge Lightning Arc)
    for (let i = beams.length - 1; i >= 0; i--) {
      const bmItem = beams[i];
      if (bmItem.delay > 0) { bmItem.delay -= dt * speed; continue; }
      bmItem.life -= dt * speed;
      if (bmItem.life <= 0) { beams.splice(i, 1); continue; }
      const a = Math.max(0, bmItem.life / bmItem.maxLife);
      ctx.save();
      ctx.globalAlpha = a;
      ctx.strokeStyle = bmItem.color;
      ctx.shadowColor = bmItem.color;
      ctx.shadowBlur = 12;
      ctx.lineWidth = bmItem.width;
      ctx.beginPath();
      ctx.moveTo(bmItem.x1, bmItem.y1);
      if (bmItem.jagged) {
        const segs = 7;
        for (let s = 1; s < segs; s++) {
          const t = s / segs;
          ctx.lineTo(bmItem.x1 + (bmItem.x2 - bmItem.x1) * t + (Math.random() - 0.5) * 18, bmItem.y1 + (bmItem.y2 - bmItem.y1) * t + (Math.random() - 0.5) * 12);
        }
      }
      ctx.lineTo(bmItem.x2, bmItem.y2);
      ctx.stroke();
      if (bmItem.reticle) {
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(bmItem.x2, bmItem.y2, 12, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.restore();
    }

    // Projectiles (Flamethrower, Shells, Missiles, Scarabs, Acid, Spines, Plasma, Gauss Tracers)
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.progress += dt * (p.speedMul || 2.8) * speed;
      if (p.progress > 1.05) { projectiles.splice(i, 1); continue; }
      if (p.progress < 0) continue;
      const t = Math.min(1, p.progress);
      const arc = p.arcHeight || 12;
      const px = p.x + (p.tx - p.x) * t;
      const py = p.y + (p.ty - p.y) * t - Math.sin(t * Math.PI) * arc;
      const prevT = Math.max(0, t - 0.14);
      const ox = p.x + (p.tx - p.x) * prevT;
      const oy = p.y + (p.ty - p.y) * prevT - Math.sin(prevT * Math.PI) * arc;

      ctx.save();
      if (p.kind === 'flame') {
        ctx.globalAlpha = Math.max(0, 1 - t * 0.75);
        ctx.fillStyle = p.color;
        ctx.shadowColor = '#f97316';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(px, py, (p.radius || 7) * (0.6 + t * 1.1), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'shell' || p.kind === 'acid' || p.kind === 'plasma' || p.kind === 'scarab') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.kind === 'shell' ? 4 : 2.8;
        ctx.globalAlpha = 0.55;
        ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(px, py); ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(px, py, p.radius || 4.5, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'missile') {
        ctx.strokeStyle = 'rgba(226,232,240,0.45)';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(px, py); ctx.stroke();
        ctx.fillStyle = '#fb923c';
        ctx.beginPath(); ctx.arc(px, py, 3.5, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.kind === 'spine' ? 2.6 : 2.2;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 6;
        ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(px, py); ctx.stroke();
      }
      ctx.restore();
    }

    // Melee Slashes (Psi Blades / Warp Blade / Zerg Claw Rakes)
    for (let i = slashes.length - 1; i >= 0; i--) {
      const sl = slashes[i];
      if (sl.delay > 0) { sl.delay -= dt * speed; continue; }
      sl.life -= dt * speed;
      if (sl.life <= 0) { slashes.splice(i, 1); continue; }
      const a = Math.max(0, sl.life / sl.maxLife);
      ctx.save();
      ctx.translate(sl.x, sl.y);
      ctx.rotate(sl.angle);
      ctx.globalAlpha = a;
      ctx.strokeStyle = sl.color;
      ctx.shadowColor = sl.color;
      ctx.shadowBlur = 12;
      if (sl.isClaw) {
        ctx.lineWidth = 3;
        for (let k = -1; k <= 1; k++) {
          ctx.beginPath();
          ctx.moveTo(-24, k * 8 - 10);
          ctx.quadraticCurveTo(0, k * 8 + 4, 26, k * 8 + 14);
          ctx.stroke();
        }
      } else {
        ctx.lineWidth = 5 * a + 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, sl.radius, -1.0, 1.0);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.life -= dt;
      if (pt.life <= 0) { particles.splice(i, 1); continue; }
      pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.vy += 220 * dt;
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x, pt.y, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    // Floating combat numbers
    for (let i = floatTexts.length - 1; i >= 0; i--) {
      const ft = floatTexts[i];
      ft.life -= dt;
      if (ft.life <= 0) { floatTexts.splice(i, 1); continue; }
      ft.y -= 24 * dt;
      ctx.globalAlpha = Math.min(1, ft.life * 1.4);
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#020617';
      ctx.fillText(ft.text, ft.x + 1, ft.y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, ft.x, ft.y);
    }
    ctx.globalAlpha = 1;

    if (flashAlpha > 0.01) {
      ctx.fillStyle = `rgba(255,255,255,${flashAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, W, H);
      flashAlpha *= Math.pow(0.02, dt);
    }

    ctx.restore();
  }

  function loop(ts) {
    const dt = Math.min(0.08, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;
    if (playing && duel && duel.steps.length) {
      stepTimer += dt * speed;
      if (stepTimer >= 1.25) {
        stepTimer = 0;
        advanceStep();
      }
    }
    renderFrame(dt, ts / 1000);
    rafId = requestAnimationFrame(loop);
  }

  function renderWoundsHud(containerEl) {
    if (!containerEl || !unitA || !unitB || !duel) return;
    const { stateA, stateB } = getCurrentStates();
    const renderSide = (u, st, opts, sideLabel, cls) => {
      const hpPer = st.hpPerModel || (u.stats && u.stats.hp) || 1;
      const totalHpMax = st.modelsMax * hpPer + (st.shieldMax || 0);
      const curHp = st.modelsAlive > 0 ? Math.max(0, st.modelsAlive * hpPer + (st.remainingShield || 0) - (st.damageMarker || 0)) : 0;
      const hpPct = totalHpMax > 0 ? Math.round((curHp / totalHpMax) * 100) : 0;
      const hpStateCls = hpPct <= 30 ? 'hp-critical' : (hpPct <= 60 ? 'hp-wounded' : 'hp-healthy');
      const liveShield = (st.modelsAlive > 0 && st.shielded) ? Math.max(0, (st.remainingShield || 0) - (st.damageMarker || 0)) : 0;
      const shPct = st.shieldMax > 0 ? Math.round((liveShield / st.shieldMax) * 100) : 0;
      const baseStr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getBaseSize(u, opts) : '32mm';
      const sprPath = (photoCache[u.id] && photoCache[u.id].src) || (root.SCTMG_MODELS ? root.SCTMG_MODELS.getSpritePath(u, opts) : '');
      const facCls = `hud-faction-${String(u.faction || 'Terran').toLowerCase()}`;

      return `
        <div class="hud-unit-box ${cls} ${facCls} ${st.modelsAlive <= 0 ? 'hud-eliminated' : ''}">
          <div class="hud-console-grid">
            ${sprPath ? `<div class="hud-portrait-frame ${facCls}" title="${u.name} (${baseStr} Base)"><img src="${sprPath}" alt="${u.name}" class="hud-portrait-img" /></div>` : ''}
            <div class="hud-console-main">
              <div class="hud-unit-top">
                <div class="hud-title-cluster">
                  <span class="hud-side-tag">${sideLabel}</span>
                  <strong class="hud-unit-name">${u.name}</strong>
                  <span class="faction-pill faction-${u.faction.toLowerCase()}">${u.faction}</span>
                  <span class="base-size-pill" title="Official Archon Studio Base Size">⭕ ${baseStr}</span>
                </div>
                <div class="hud-stats-right">
                  <span class="hud-telemetry-chip">MODELS <strong>${st.modelsAlive}/${st.modelsMax}</strong></span>
                  <span class="hud-telemetry-chip">SUPPLY <strong>${st.supplyCurrent}/${st.supplyMax}</strong></span>
                </div>
              </div>
              <div class="hud-bar-track hud-bar-segmented"><div class="hud-bar-fill hp-fill ${hpStateCls}" style="width:${hpPct}%"></div></div>
              ${st.shieldMax > 0 ? `<div class="hud-bar-track shield-track" title="Protoss Plasma Shields (${liveShield}/${st.shieldMax})"><div class="hud-bar-fill shield-fill" style="width:${shPct}%"></div></div>` : ''}
              <div class="hud-sub-meta">
                <span>HP <strong>${curHp}/${totalHpMax}</strong>${st.damageMarker > 0 ? ` <em class="txt-danger">(${st.damageMarker} Dmg)</em>` : ''}</span>
                ${st.shieldMax > 0 ? `<span class="shield-badge">${st.shielded ? `💠 Shielded (${liveShield}/${st.shieldMax})` : '💠 Shield Broken'}</span>` : ''}
                <span class="hud-def-chips">ARM <b>${u.stats.armorRaw}</b> · EVA <b>${u.stats.evadeRaw}</b> · SIZ <b>${u.stats.sizeRaw}</b></span>
              </div>
            </div>
          </div>
        </div>
      `;
    };
    containerEl.innerHTML = renderSide(unitA, stateA, aOpts, 'UNIT A', 'hud-a') + renderSide(unitB, stateB, bOpts, 'UNIT B', 'hud-b');
  }

  function renderDiceConsole(containerEl) {
    if (!containerEl || !duel) return;
    const { activeStep } = getCurrentStates();
    if (!activeStep) {
      containerEl.innerHTML = `
        <div class="dice-console-empty">
          👆 Press <strong>▶ Play</strong> above to watch the battle animate, or press <strong>⏭ Step</strong> to walk through each StarCraft TMG dice roll one step at a time (Attack → Surge → Armour → Evade → Damage).
        </div>
      `;
      return;
    }
    const b = activeStep.batch;
    const atkUnit = activeStep.attackerSide === 'A' ? unitA : unitB;
    const defUnit = activeStep.defenderSide === 'A' ? unitA : unitB;
    const atkName = atkUnit.name;
    const defName = defUnit.name;
    const vfx = classifyWeaponVfx(activeStep, atkUnit);

    const renderDie = (val, cls, title) => `<span class="die-pip ${cls}" title="${title || ''}">${val}</span>`;
    const hitHtml = (b.hitRolls || []).slice(0, 36).map((r) => renderDie(r.val, r.salvaged ? 'die-prec' : (r.ok ? 'die-hit' : 'die-miss'), r.salvaged ? 'Precision Salvage' : (r.ok ? 'Hit' : 'Miss'))).join('');
    const armHtml = (b.armorRolls || []).slice(0, 36).map((r) => renderDie(r.val, r.toughSaved ? 'die-tough' : (r.saved ? 'die-save' : 'die-fail'), r.toughSaved ? 'Tough Save' : (r.saved ? 'Armour Save' : 'Failed Save'))).join('');
    const evaHtml = (b.evadeRolls || []).slice(0, 36).map((r) => renderDie(r.val, r.saved ? 'die-evade' : 'die-fail', r.saved ? 'Evaded' : 'Failed Evade')).join('');

    const surgeBadge = b.surgeRoll
      ? `<span class="surge-pill ${b.surgeRoll.matched ? 'surge-active' : 'surge-inactive'}">⚡ Surge ${b.surgeRoll.expr}: ${b.surgeRoll.matched ? `Rolled ${b.surgeRoll.rolled} → ${b.bypassCount} bypassed Armour!` : 'Tag Mismatch (Ignored)'}</span>`
      : (b.bypassCount > 0 ? `<span class="surge-pill surge-active">⚡ CRIT HIT → ${b.bypassCount} bypassed Armour!</span>` : '');

    // Plain-English play-by-play narration so beginners understand every step at a glance!
    const totalRolled = (b.hitRolls || []).length;
    const armSaved = (b.armorRolls || []).filter((r) => r.saved || r.toughSaved).length;
    const evaSaved = (b.evadeRolls || []).filter((r) => r.saved).length;
    const actionVerb = b.isImpact ? 'slams in on the Charge with' : (activeStep.phase === 'combat' ? 'strikes in melee with' : 'shoots');
    const surgePhrase = b.bypassCount > 0
      ? ` ⚡ <strong>${b.bypassCount}</strong> ${b.bypassCount === 1 ? 'hit skips' : 'hits skip'} Armour automatically!`
      : '';
    const defPhrase = armSaved > 0 || evaSaved > 0
      ? ` ${defName} blocks ${armSaved > 0 ? `<strong>${armSaved}</strong> Armour` : ''}${armSaved > 0 && evaSaved > 0 ? ' + ' : ''}${evaSaved > 0 ? `<strong>${evaSaved}</strong> Evade` : ''}.`
      : '';
    const dmgPhrase = b.outcome.damageDealt > 0
      ? ` → <strong>${b.outcome.damageDealt} damage</strong>${b.outcome.kills > 0 ? ` knocks out <strong>${b.outcome.kills} ${b.outcome.kills === 1 ? 'model' : 'models'}</strong>!` : (b.outcome.shieldBroken ? ` shatters ${defName}'s Plasma Shields!` : ' marks damage on the squad.')}`
      : ` → <strong>0 damage</strong> gets through!`;
    const plainNarration = `💬 <strong>${atkName}</strong> ${actionVerb} <em>${activeStep.weaponName}</em> (${totalRolled} dice → <strong>${b.hits}</strong> ${b.hits === 1 ? 'hit' : 'hits'}).${surgePhrase}${defPhrase}${dmgPhrase}`;

    containerEl.innerHTML = `
      <div class="dice-console-head">
        <span><strong>Step ${stepIdx + 1}/${duel.steps.length}</strong> · Rd ${activeStep.round} · <strong>${atkName}</strong> → <em>${activeStep.weaponName}</em> <span class="tag-pill">${vfx.label}</span> → <strong>${defName}</strong></span>
        <span class="console-outcome-pill">${b.outcome.damageDealt} DMG · ${b.outcome.kills} Slain${b.outcome.supplyLost > 0 ? ` · -${b.outcome.supplyLost} Supply` : ''}</span>
      </div>
      <div class="dice-plain-narration"><span class="adjutant-tag">📡 TACTICAL FEED</span> <span>${plainNarration}</span></div>
      <div class="three-pool-row">
        <div class="pool-box">
          <div class="pool-title">1. Attack Pool (${b.hits}/${totalRolled} Hits${b.precisionSaved ? ` · +${b.precisionSaved} Precision` : ''})</div>
          <div class="dice-strip">${hitHtml || '<span class="muted">—</span>'}</div>
          ${surgeBadge}
        </div>
        <div class="pool-box">
          <div class="pool-title">2. Armour Pool (${(b.armorRolls || []).length} Rolled${b.toughSaved ? ` · ${b.toughSaved} Tough` : ''})</div>
          <div class="dice-strip">${armHtml || '<span class="muted">All bypassed or 0 hits</span>'}</div>
        </div>
        <div class="pool-box">
          <div class="pool-title">3. Damage &amp; Evade (${b.finalDamageDice} Dice × ${b.ctx ? b.ctx.effDmg : 1} DMG = ${b.rawDamage})</div>
          <div class="dice-strip">${evaHtml || `<span class="muted">${b.ctx && b.ctx.evadeEligible ? '0 dice reached Evade' : 'Evade not triggered'}</span>`}</div>
        </div>
      </div>
    `;
  }

  return {
    BIOMES,
    classifyWeaponVfx,
    init,
    resize,
    setBiome,
    setSpeed,
    setCustomPhotos,
    loadDuel,
    togglePlay,
    advanceStep,
    replay,
    skipToEnd,
    getPlaybackState,
    renderWoundsHud,
    renderDiceConsole,
  };
}));
