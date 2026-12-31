/**
 * StarCraft TMG — 60 FPS HD-2D Koprulu Battlefield Arena + Segmented HP/Shield/Supply HUD + Three-Pool Dice Console
 * Features:
 *   - Renders 256px transparent HD-2D sprites with visual swaps for Siege Mode and Winged Speedling
 *   - Accurate 32mm-scale miniature sizing (`heightMm`) & proportional official base rings (`32mm` -> `150mm` / `40x100mm Oval`)
 *   - 12 Weapon & Ability-Matched Combat Animations:
   *       Gauss Bursts, Perdition Flamethrower Cone, Siege/Bile Artillery and impact rings,
   *       Hellfire/Rocket Missiles, Nova's precision rifle and shotgun, Psionic Storm,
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

  function escHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  const BIOMES = {
    marsara: {
      name: '🏜️ Mar Sara Badlands',
      backdrop: 'assets/arena/frontier-refinery.webp',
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
  let chargeProgressA = 0; // 0 = at starting tabletop distance, 1 = dashed right up to Unit B (1" Engaged)
  let chargeProgressB = 0;
  let chargeAnim = null;   // { side: 'A'|'B', fromFrac, toFrac, t, duration, color, dustAcc, impacted, succeeded }
  let pendingScene = null;
  let impactCue = null;
  let liveDist = 10;
  let shake = 0;
  let backdropImage = null;
  let motionPreference = null;
  let canvasObserver = null;
  const spriteCache = new Map();
  let onStepChange = null;
  let onImpact = null;
  let onDistanceChange = null;
  let onRestoreBattle = null;
  let duelContext = null;
  let showAllHistorySteps = false;
  let historyDrawerOpen = true;
  let recentDuels = []; // Up to 8 completed battles in this session for instant re-inspection
  let distanceInches = 10;
  let dragSide = null;
  let dragOffset = 0;
  let hoverSide = null;
  let lastTs = 0;

  function getBattlefieldLayout(width) {
    const scale = Math.min(1, width / 560);
    const minHalf = width * 0.08;
    const maxHalf = Math.max(minHalf, Math.min(width * 0.36, width / 2 - 110 * scale - 8));
    return { scale, minHalf, maxHalf };
  }

  function getSquadPositions(W) {
    // Map starting tabletop distance (0" melee .. 24" extreme) across the Koprulu Arena floor,
    // then apply live physical Charge Sprint offsets so charging squads visibly rush across into 1" Engagement!
    const startClamped = Math.max(0, Math.min(24, Number(distanceInches) || 0));
    const t = startClamped / 24;
    const { scale, minHalf, maxHalf } = getBattlefieldLayout(W);
    const baseHalf = minHalf + t * (maxHalf - minHalf);
    const engagedGap = Math.max(76, Math.min(118, W * 0.13));
    const closeableSpan = Math.max(0, baseHalf * 2 - engagedGap);

    const baseXA = W * 0.5 - baseHalf;
    const baseXB = W * 0.5 + baseHalf;
    const advA = Math.max(0, Math.min(1, chargeProgressA));
    const advB = Math.max(0, Math.min(1, chargeProgressB));
    const totalAdv = Math.min(1, advA + advB);
    const shiftA = totalAdv > 0 ? closeableSpan * (advA / Math.max(1, advA + advB)) : 0;
    const shiftB = totalAdv > 0 ? closeableSpan * (advB / Math.max(1, advA + advB)) : 0;

    const xA = Math.round(baseXA + shiftA);
    const xB = Math.round(baseXB - shiftB);
    const effectiveDist = dragSide
      ? startClamped
      : Math.max(0, Math.min(24, Number(liveDist != null ? liveDist : startClamped)));
    return {
      xA,
      xB,
      baseXA: Math.round(baseXA),
      baseXB: Math.round(baseXB),
      halfSpan: Math.max(38, (xB - xA) * 0.5),
      clamped: effectiveDist,
      engagedNow: effectiveDist <= 1,
      scale,
    };
  }

  function setDistance(d) {
    const val = Math.max(0, Math.min(24, Number(d) || 0));
    const changed = val !== distanceInches;
    distanceInches = val;
    if (stepIdx < 0 || changed) {
      liveDist = val;
      chargeProgressA = 0;
      chargeProgressB = 0;
      chargeAnim = null;
    }
  }

  function getCanvasLogicalPoint(ev) {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return null;
    return {
      x: ev.clientX - rect.left,
      y: ev.clientY - rect.top,
      W: rect.width,
      H: rect.height,
    };
  }

  function bindInteractiveDrag() {
    if (!canvas || canvas._scDragBound) return;
    canvas._scDragBound = true;
    canvas.style.touchAction = 'pan-y';

    canvas.addEventListener('pointerdown', (ev) => {
      if (ev.button !== 0 || !ev.isPrimary) return;
      const pt = getCanvasLogicalPoint(ev);
      if (!pt) return;
      const pos = getSquadPositions(pt.W);
      const distA = Math.abs(pt.x - pos.xA);
      const distB = Math.abs(pt.x - pos.xB);
      if (pt.y > pt.H * 0.34 && Math.min(distA, distB) <= Math.max(68, pt.W * 0.14)) {
        dragSide = distA <= distB ? 'A' : 'B';
        dragOffset = pt.x - (dragSide === 'A' ? pos.xA : pos.xB);
        try { canvas.setPointerCapture(ev.pointerId); } catch { /* ignore */ }
        canvas.style.cursor = 'grabbing';
      }
    });

    canvas.addEventListener('pointermove', (ev) => {
      if (!ev.isPrimary) return;
      const pt = getCanvasLogicalPoint(ev);
      if (!pt) return;
      if (dragSide) {
        const halfPx = (pt.x - dragOffset - pt.W * 0.5) * (dragSide === 'A' ? -1 : 1);
        const { minHalf, maxHalf } = getBattlefieldLayout(pt.W);
        const frac = Math.max(0, Math.min(1, (halfPx - minHalf) / Math.max(1, maxHalf - minHalf)));
        const nextDist = Math.max(1, Math.round(frac * 24));
        if (nextDist !== distanceInches) {
          distanceInches = nextDist;
          liveDist = nextDist;
          chargeProgressA = 0;
          chargeProgressB = 0;
          chargeAnim = null;
          if (onDistanceChange) onDistanceChange(nextDist);
        }
        return;
      }
      const pos = getSquadPositions(pt.W);
      const near = pt.y > pt.H * 0.36 && (Math.abs(pt.x - pos.xA) <= 68 || Math.abs(pt.x - pos.xB) <= 68);
      hoverSide = near ? (Math.abs(pt.x - pos.xA) <= Math.abs(pt.x - pos.xB) ? 'A' : 'B') : null;
      canvas.style.cursor = near ? 'ew-resize' : 'default';
    });

    const endDrag = (ev) => {
      if (!dragSide || !ev.isPrimary) return;
      dragSide = null;
      try { if (ev && ev.pointerId != null) canvas.releasePointerCapture(ev.pointerId); } catch { /* ignore */ }
      canvas.style.cursor = hoverSide ? 'ew-resize' : 'default';
    };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('lostpointercapture', endDrag);
    canvas.addEventListener('pointerleave', () => { if (!dragSide) { hoverSide = null; canvas.style.cursor = 'default'; } });
  }

  function getSpriteImage(path) {
    if (!path || typeof Image === 'undefined') return null;
    if (spriteCache.has(path)) return spriteCache.get(path);
    const img = new Image();
    img.src = path;
    spriteCache.set(path, img);
    return img;
  }

  function setCustomPhotos(map) {
    root.SCTMG_MODELS?.setCustomPortraits(map);
    spriteCache.clear();
  }

  function init(canvasEl, callbacks) {
    canvas = canvasEl;
    if (!canvas) return;
    ctx = canvas.getContext('2d');
    onStepChange = callbacks && callbacks.onStepChange;
    onImpact = callbacks && callbacks.onImpact;
    onDistanceChange = callbacks && callbacks.onDistanceChange;
    onRestoreBattle = callbacks && callbacks.onRestoreBattle;
    backdropImage = getSpriteImage(BIOMES.marsara.backdrop);
    motionPreference = root.matchMedia?.('(prefers-reduced-motion: reduce)');
    resize();
    bindInteractiveDrag();
    if (root.ResizeObserver) {
      canvasObserver?.disconnect();
      canvasObserver = new root.ResizeObserver(resize);
      canvasObserver.observe(canvas);
    }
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
    if (!rect.width || !rect.height) return;
    const w = Math.round(rect.width * dpr);
    const h = Math.round(rect.height * dpr);
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
  }

  function setBiome(key) { if (BIOMES[key]) biomeKey = key; }
  function setSpeed(sp) { speed = Math.max(1, Math.min(4, Number(sp) || 1)); }

  function clearBattleEffects() {
    particles = [];
    projectiles = [];
    beams = [];
    shockwaves = [];
    slashes = [];
    floatTexts = [];
    lungeA = 0; lungeB = 0; recoilA = 0; recoilB = 0;
    chargeAnim = null;
    impactCue = null;
    pendingScene = null;
    shake = 0;
  }

  function loadDuel(uA, uB, duelResult, optsA, optsB, autoPlay, context = null) {
    unitA = uA;
    unitB = uB;
    aOpts = optsA || {};
    bOpts = optsB || {};
    duel = duelResult;
    duelContext = context;
    stepIdx = -1;
    stepTimer = 0;
    clearBattleEffects();
    chargeProgressA = (duelResult && duelResult.mode === 'fighting') ? 0.5 : 0;
    chargeProgressB = (duelResult && duelResult.mode === 'fighting') ? 0.5 : 0;
    liveDist = (duelResult && duelResult.mode === 'fighting') ? 1 : distanceInches;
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
      unitNames: { A: unitA?.name, B: unitB?.name },
      ...cur,
      duel,
    };
  }

  /**
   * Select the effect for the weapon fired in this step.
   */
  function classifyWeaponVfx(step, atkUnit) {
    const wName = String((step && step.weaponName) || '').toLowerCase();
    const uId = String((atkUnit && atkUnit.id) || '').toLowerCase();
    const fac = String((atkUnit && atkUnit.faction) || 'Terran').toLowerCase();
    const phase = (step && step.phase) || 'assault';
    const wObj = step && step.batch && step.batch.ctx && step.batch.ctx.weapon;
    const rType = (wObj && wObj.rangeType) || '';

    if (phase === 'charge') {
      const col = fac === 'protoss' ? '#38bdf8' : (fac === 'zerg' ? '#c084fc' : '#facc15');
      return { kind: 'charge_rush', color: col, label: 'CHARGE RUSH' };
    }
    if (phase === 'impact' || wName.includes('impact')) return { kind: 'impact_charge', color: '#facc15', label: 'IMPACT CHARGE' };

    // Handle Combat Phase (melee) BEFORE ranged unit-ID fallbacks so Reaver Crawl Over,
    // Ravager Claws, Nova Blades, and Templar Strike never fire ranged missiles/storms/beams!
    if (phase === 'combat') {
      if (uId.includes('scarab') || /scarab detonation|phase blast|solarite blast/i.test(wName)) {
        const col = uId.includes('solarite') ? '#f59e0b' : (uId.includes('phasing') ? '#67e8f9' : '#38bdf8');
        return { kind: 'scarab_strike', color: col, label: 'SCARAB DETONATION' };
      }
      if (/flame|perdition|incinerat/i.test(wName)) return { kind: 'flamethrower', color: '#f97316', label: 'FLAME STRIKE' };
      if (/monomolecular/i.test(wName)) return { kind: 'psi_blade_melee', color: '#38bdf8', label: 'ENERGY BLADE' };
      if (/crawl over|rolling over|stomp/i.test(wName)) return { kind: 'melee_strike', color: '#fbbf24', label: 'HEAVY CRUSH' };
      if (uId === 'sentry' && /beam/i.test(wName)) return { kind: 'sniper_beam', color: '#38bdf8', label: 'DISRUPTION BEAM' };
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

    // Check missiles/grenades BEFORE flamethrowers so "Hellfire Missiles" & "Firefly Missiles" never trigger flame VFX!
    if (/rocket|missile|punisher|grenade|scatter|haywire|quad k12/i.test(wName) || uId === 'infested_missile_turret') {
      const isGrenade = /quad k12|punisher|grenade/i.test(wName);
      const col = fac === 'zerg' ? '#a3e635' : '#fb923c';
      return { kind: 'missiles', color: col, trajectory: isGrenade ? 'grenade' : 'missile', label: isGrenade ? 'GRENADE SALVO' : 'MISSILE SALVO' };
    }
    if (rType === 'flamer' || /flamethrower|perdition|incinerat|flame/i.test(wName) || uId === 'firebat') {
      return { kind: 'flamethrower', color: '#f97316', label: 'FLAMETHROWER' };
    }
    if (/corrosive blast/i.test(wName)) return { kind: 'acid_spit', color: '#a3e635', label: 'CORROSIVE BLAST' };
    if (/plasma discharge/i.test(wName)) return { kind: 'plasma_disruptor', trajectory: 'plasma', color: '#ffb134', label: 'PLASMA DISCHARGE' };
    if (/shock cannon|twin cannon|bile|mortar|artillery|arclite|crucio/i.test(wName) || rType === 'blast') {
      const isAcid = fac === 'zerg';
      const trajectory = /twin cannon/.test(wName) ? 'twin' : (isAcid ? 'bile' : 'shell');
      const lbl = trajectory === 'twin' ? 'TWIN CANNON'
        : (/shock cannon/.test(wName) ? 'SHOCK CANNON' : (isAcid ? 'CORROSIVE BILE' : 'ARTILLERY BLAST'));
      return { kind: 'artillery_blast', trajectory, color: isAcid ? '#a3e635' : '#fb923c', label: lbl };
    }
    if (/scarab/i.test(wName) || /scarab|reaver/.test(uId)) {
      const col = uId.includes('solarite') ? '#f59e0b' : (uId.includes('phasing') ? '#67e8f9' : '#38bdf8');
      return { kind: 'scarab_strike', color: col, label: 'SCARAB STRIKE' };
    }
    if (/overcharged pylon/i.test(wName)) return { kind: 'sniper_beam', color: '#ef4444', label: 'PYLON OVERCHARGE' };
    if (/disruption beam/i.test(wName)) return { kind: 'sniper_beam', color: '#38bdf8', label: 'DISRUPTION BEAM' };
    if (/resonance beam/i.test(wName)) return { kind: 'sniper_beam', color: '#38bdf8', label: 'RESONANCE BEAM' };
    if (/laser/i.test(wName)) return { kind: 'sniper_beam', color: '#38bdf8', label: 'LASER BURST' };
    if (/sniper|canister|c[- ]?20|agg[- ]?12/i.test(wName)) return { kind: 'gauss_burst', trajectory: 'precision', color: '#fce6a6', label: 'PRECISION SHOT' };
    if (/railgun/i.test(wName)) return { kind: 'gauss_burst', trajectory: 'railgun', color: '#e0ebff', label: 'RAILGUN SHOT' };
    if (/destruction wave/i.test(wName)) return { kind: 'psionic_storm', color: '#ef4444', label: 'DESTRUCTION WAVE' };
    if (/bio-kill switch/i.test(wName)) return { kind: 'psionic_storm', color: '#a3e635', label: 'BIO-KILL SWITCH' };
    if (/storm|psionic|lightning|psi blast|energy blast|feedback|mind|plague|dark swarm/i.test(wName) || /templar|tassadar/.test(uId)) {
      const isKerrigan = uId === 'kerrigan';
      const col = isKerrigan ? '#c084fc' : (uId.includes('twilight') ? '#2dd4bf' : (uId === 'defiler' ? '#f97316' : '#38bdf8'));
      return { kind: 'psionic_storm', color: col, label: isKerrigan ? 'PSIONIC BLAST' : 'PSIONIC STORM' };
    }
    if (fac === 'protoss') {
      const col = uId === 'slayer__stalker_' || uId === 'alarak' ? '#f97316' : (uId.includes('nerazim') ? '#2dd4bf' : '#38bdf8');
      const isGlaive = /glaive/i.test(wName);
      return { kind: 'plasma_disruptor', trajectory: isGlaive ? 'glaive' : 'plasma', color: col, label: isGlaive ? 'GLAIVE VOLLEY' : 'PLASMA DISRUPTOR' };
    }
    if (fac === 'zerg') {
      if (/spine|needle|barb|talon/i.test(wName) || uId === 'hydralisk') {
        return { kind: 'needle_spines', color: '#e2e8f0', label: /talon/i.test(wName) ? 'BARBED TALONS' : 'NEEDLE SPINES' };
      }
      if (/acid|saliva|spit|vile|bile|spore/i.test(wName) || /roach|vile|corpser/.test(uId)) {
        const col = uId === 'vile__roach_' ? '#38bdf8' : '#a3e635';
        return { kind: 'acid_spit', color: col, label: uId === 'vile__roach_' ? 'FROST ACID' : 'ACID SALIVA' };
      }
    }
    if (/shotgun/i.test(wName)) return { kind: 'gauss_burst', trajectory: 'spread', color: '#fb923c', label: 'SHOTGUN BLAST' };
    if (/revolver/i.test(wName)) return { kind: 'gauss_burst', color: '#fde047', label: 'REVOLVER SHOT' };
    if (/machine gun/i.test(wName)) return { kind: 'gauss_burst', color: '#fde047', label: 'MACHINE GUN' };
    if (/autocannon/i.test(wName)) return { kind: 'gauss_burst', color: '#fde047', label: 'AUTOCANNON' };
    if (/gauss cannon/i.test(wName)) return { kind: 'gauss_burst', color: '#fde047', label: 'GAUSS CANNON' };
    return { kind: 'gauss_burst', color: '#fde047', label: 'GAUSS BURST' };
  }

  function previousSquadStates() {
    const prior = stepIdx > 0 ? duel?.steps[stepIdx - 1] : null;
    return { A: prior?.stateA || duel?.initialA, B: prior?.stateB || duel?.initialB };
  }

  function squadLayout(size) {
    const cols = size <= 2 ? size : (size <= 6 ? 3 : (size <= 12 ? 4 : 6));
    return {
      cols,
      rows: Math.ceil(size / cols),
      spacingX: size >= 12 ? 28 : (size >= 6 ? 40 : (size >= 3 ? 52 : 68)),
      spacingY: size >= 12 ? 22 : (size >= 6 ? 28 : 34),
    };
  }

  function standOffset(i, layout) {
    return {
      x: (i % layout.cols - (layout.cols - 1) / 2) * layout.spacingX,
      y: (Math.floor(i / layout.cols) - (layout.rows - 1) / 2) * layout.spacingY,
    };
  }

  function modelDrawHeight(heightMm, size) {
    const crowdScale = size >= 12 ? 0.64 : (size >= 6 ? 0.78 : (size >= 3 ? 0.92 : 1.15));
    return Math.max(36, Math.min(138, heightMm * 1.55 * crowdScale));
  }

  function getFiringStands(unit, opts, state, groundY, dir, scale) {
    const size = Math.max(1, state?.modelsMax || 1);
    const alive = Math.max(1, state?.modelsAlive || 1);
    const layout = squadLayout(size);
    const stands = Array.from({ length: alive }, (_, i) => {
      const { x, y } = standOffset(Math.max(0, size - alive) + i, layout);
      return { x: x * scale, y: y * scale };
    });
    stands.sort((a, b) => (b.x - a.x) * dir || Math.abs(a.y) - Math.abs(b.y));
    const meta = root.SCTMG_MODELS?.getModelMeta(unit, opts);
    const height = modelDrawHeight(meta?.heightMm || 38, size) * scale;
    const flying = meta?.flying || unit?.tags?.some((tag) => /flying/i.test(tag));
    const base = groundY - ((opts.highGround ? 22 : 0) + (flying ? 14 : 0)) * scale;
    return { stands, height, base, muzzles: meta?.muzzles };
  }

  function findMuzzles(unit, opts, state, centerX, groundY, dir, scale) {
    const { stands, height, base, muzzles } = getFiringStands(unit, opts, state, groundY, dir, scale);
    const model = root.SCTMG_MODELS?.getSpritePath(unit, opts);
    const sprite = muzzles && model === root.SCTMG_MODELS?.getBundledSpritePath(unit, opts)
      ? getSpriteImage(model) : null;
    if (sprite?.naturalHeight) {
      const aspect = sprite.naturalWidth / sprite.naturalHeight;
      const width = height * Math.min(2.5, aspect);
      const spriteHeight = width / aspect;
      return stands.slice(0, 4).flatMap((stand) => muzzles.map(([x, y]) => ({
        x: centerX + stand.x + (x - 0.5) * width * dir,
        y: base + stand.y + 6 * scale - spriteHeight * (1 - y),
      })));
    }
    return stands.slice(0, 4).map(({ x, y }) => ({
      x: centerX + x + dir * Math.min(26 * scale, height * 0.28),
      y: base + y - height * 0.52,
    }));
  }

  function triggerStepVfx(step) {
    if (!canvas || !step) return;
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    const W = canvas.width / dpr;
    const H = canvas.height / dpr;
    const isA = step.attackerSide === 'A';
    const atkUnit = isA ? unitA : unitB;
    const defUnit = isA ? unitB : unitA;
    const atkOpts = isA ? aOpts : bOpts;
    const defOpts = isA ? bOpts : aOpts;
    const fac = atkUnit?.faction || 'Terran';
    const defFac = defUnit?.faction || 'Terran';
    const vfx = classifyWeaponVfx(step, atkUnit);
    const batch = step.batch || {};
    const outcome = batch.outcome || {};
    const dir = isA ? 1 : -1;

    if (step.phase === 'charge') {
      const charge = step.chargeInfo || {};
      const start = Math.max(1, Number(distanceInches) || 10);
      const current = Math.max(1, charge.startDist ?? liveDist ?? start);
      const end = Math.max(1, charge.endDist ?? step.distanceAfter ?? current);
      const delta = Math.max(0, (current - end) / Math.max(1, start - 1));
      const other = isA ? chargeProgressB : chargeProgressA;
      const from = isA ? chargeProgressA : chargeProgressB;
      chargeAnim = {
        side: step.attackerSide, fromFrac: from,
        toFrac: Math.max(from, charge.succeeded ? 1 - other : Math.min(1 - other, from + delta)),
        t: 0, duration: 0.58, color: vfx.color, dustAcc: 0, impacted: false,
        succeeded: Boolean(charge.succeeded), endDist: end, startDist: current,
      };
      root.SCTMG_SFX?.playWeaponVfx?.(vfx.kind, fac, step.phase);
      floatTexts.push({ x: W / 2, y: H * 0.35, text: charge.succeeded ? 'Charge connects' : `Charge falls short · ${end}" left`, color: vfx.color, life: 1.05 });
      return;
    }

    if (step.engaged) {
      liveDist = 1;
      if (chargeProgressA + chargeProgressB < 0.95) {
        if (isA) chargeProgressA = 1 - chargeProgressB;
        else chargeProgressB = 1 - chargeProgressA;
      }
    } else if (step.distanceAfter != null) {
      liveDist = step.distanceAfter;
    }

    const pos = getSquadPositions(W);
    const previous = previousSquadStates();
    const firing = findMuzzles(atkUnit, atkOpts, previous[step.attackerSide], isA ? pos.xA : pos.xB, H * 0.72, dir, pos.scale);
    const origin = firing[0];
    const defender = getFiringStands(defUnit, defOpts, previous[step.defenderSide], H * 0.72, -dir, pos.scale);
    const stand = defender.stands[0];
    const damage = Number(outcome.damageDealt) || 0;
    const kills = Number(outcome.kills) || 0;
    const hits = Number(batch.hits) || 0;
    const missed = hits === 0 && damage === 0;
    const targetCenter = (isA ? pos.xB : pos.xA) + stand.x;
    const tx = Math.max(16, Math.min(W - 16, targetCenter + (missed ? dir * 30 : 0)));
    const ty = defender.base + stand.y - (missed ? 0 : defender.height * 0.42);
    const intensity = Math.min(8, Math.max(2, Math.ceil(hits / 2)));
    const scatter = (span) => (Math.random() - 0.5) * span;
    let arrival = Infinity;
    let blast = 0;
    let spray = false;

    const fire = (kind, spec = {}) => {
      const i = spec.source ?? 0;
      const point = firing[i % firing.length];
      const delay = spec.delay ?? 0;
      const speedMul = spec.speed ?? 3;
      projectiles.push({
        kind, x: point.x, y: point.y,
        tx: tx + scatter(spec.spread ?? 18), ty: ty + scatter(spec.spread ?? 12),
        progress: -delay * speedMul, speedMul,
        arcHeight: spec.arc ?? 0, color: spec.color || vfx.color,
        radius: spec.radius ?? 2.5, flash: spec.flash ?? false,
      });
      arrival = Math.min(arrival, delay + 1 / speedMul);
    };

    if (vfx.kind === 'flamethrower') {
      spray = true;
      for (let i = 0; i < 24; i++) {
        fire('flame', { source: i % firing.length, delay: i * 0.018, speed: 3.8, spread: 38, radius: 4 + Math.random() * 6, color: i % 3 === 0 ? '#ffe69c' : '#f87334' });
      }
    } else if (vfx.kind === 'artillery_blast') {
      const twin = vfx.trajectory === 'twin';
      const bile = vfx.trajectory === 'bile';
      blast = twin ? 36 : 67;
      for (let i = 0; i < (twin ? 2 : 1); i++) {
        fire(bile ? 'acid' : 'shell', { source: i, delay: i * 0.09, speed: twin ? 3.8 : 1.95, arc: twin ? 2 : (bile ? 70 : 86), radius: bile ? 8 : (twin ? 4 : 6), flash: !bile });
      }
    } else if (vfx.kind === 'missiles') {
      const grenade = vfx.trajectory === 'grenade';
      blast = grenade ? 32 : 48;
      for (let i = 0; i < Math.min(6, intensity + 1); i++) {
        fire(grenade ? 'shell' : 'missile', { source: i, delay: i * 0.055, speed: grenade ? 2.6 : 2.9, arc: 24 + Math.random() * 24, radius: grenade ? 3 : 4, flash: grenade });
      }
    } else if (vfx.kind === 'sniper_beam') {
      arrival = 0.08;
      beams.push({ x1: origin.x, y1: origin.y, x2: tx, y2: ty, color: vfx.color, width: 3, life: 0.30, maxLife: 0.30 });
    } else if (vfx.kind === 'psionic_storm') {
      arrival = 0.21;
      blast = 48;
      for (let i = 0; i < 5; i++) {
        const x = tx + scatter(44);
        beams.push({ x1: x + scatter(17), y1: H * 0.12, x2: x, y2: ty + scatter(18), color: vfx.color, width: 2.2, life: 0.32, maxLife: 0.32, jagged: true, delay: arrival + i * 0.06 });
      }
    } else if (['psi_blade_melee', 'claw_pounce', 'melee_strike', 'impact_charge'].includes(vfx.kind)) {
      arrival = 0.12;
      if (isA) lungeA = 0.65; else lungeB = 0.65;
      if (vfx.kind === 'impact_charge' || vfx.label === 'HEAVY CRUSH') {
        blast = 43;
      } else {
        slashes.push({ x: tx, y: ty, color: vfx.color, isClaw: vfx.kind === 'claw_pounce', angle: dir * -0.4, radius: 29, life: 0.33, maxLife: 0.33, delay: arrival });
      }
    } else if (vfx.kind === 'scarab_strike') {
      blast = 62;
      if (step.phase === 'combat') arrival = 0.10;
      else fire('scarab', { speed: 2.4, arc: 4, radius: 6 });
    } else if (vfx.kind === 'acid_spit') {
      for (let i = 0; i < intensity; i++) fire('acid', { source: i, delay: i * 0.055, speed: 2.8, arc: 32, radius: 5 });
    } else if (vfx.kind === 'needle_spines') {
      for (let i = 0; i < intensity + 2; i++) fire('spine', { source: i, delay: i * 0.042, speed: 4.8, arc: 5, radius: 2 });
    } else if (vfx.kind === 'plasma_disruptor') {
      for (let i = 0; i < intensity; i++) fire(vfx.trajectory === 'glaive' ? 'glaive' : 'plasma', { source: i, delay: i * 0.075, speed: 3.1, arc: 6, radius: 5 });
    } else {
      const railgun = vfx.trajectory === 'railgun';
      const precision = vfx.trajectory === 'precision' || railgun;
      const spread = vfx.trajectory === 'spread';
      const count = precision ? (railgun ? Math.min(2, firing.length) : 1) : (spread ? 12 : intensity + 3);
      for (let i = 0; i < count; i++) {
        fire('tracer', { source: spread ? 0 : i, delay: i * (spread ? 0.003 : 0.055), speed: precision ? 7.5 : (spread ? 5.5 : 4.6), radius: spread ? 1.4 : 2, spread: spread ? 44 : 12, flash: !spread || i === 0 });
      }
    }

    if (!['psi_blade_melee', 'claw_pounce', 'melee_strike', 'impact_charge'].includes(vfx.kind)) {
      if (isA) recoilA = blast ? 0.85 : 0.35;
      else recoilB = blast ? 0.85 : 0.35;
    }

    if (!Number.isFinite(arrival)) arrival = 0.12;
    if (root.SCTMG_SFX?.playWeaponVfx) root.SCTMG_SFX.playWeaponVfx(vfx.kind, fac, step.phase);
    else root.SCTMG_SFX?.playAttack(fac, step.phase, vfx.kind === 'artillery_blast');
    const color = outcome.shieldBroken ? '#85d9ff' : vfx.color;
    const shielded = previous[step.defenderSide]?.shielded && damage > 0;
    if (blast || shielded) {
      shockwaves.push({ x: tx, y: ty + (blast ? 10 : 0), radius: 6, maxRadius: blast || 46, color: shielded ? '#85d9ff' : color, life: 0.43, maxLife: 0.43, delay: arrival });
    }
    if (damage > 0 || blast) {
      const count = Math.min(24, (blast ? 12 : 6) + damage);
      for (let i = 0; i < count; i++) {
        const angle = Math.random() * Math.PI * 2;
        const force = (blast ? 62 : 38) + Math.random() * 85;
        particles.push({
          x: tx + scatter(16), y: ty + scatter(14), vx: Math.cos(angle) * force,
          vy: Math.sin(angle) * force - 34, life: 0.38 + Math.random() * 0.25, maxLife: 0.64,
          color: spray ? '#fcb052' : color, size: 1.5 + Math.random() * 2.8, delay: arrival,
        });
      }
    }
    const result = damage > 0 ? `${damage} damage${kills ? ` · ${kills} lost` : ''}` : (missed ? 'Missed' : 'Saved or evaded');
    floatTexts.push({ x: tx, y: Math.max(88, ty - 24), text: result, color: damage > 0 ? '#ffd596' : '#b7d0e3', life: 1.05, delay: arrival });
    if (outcome.shieldBroken || batch.bypassCount > 0) {
      floatTexts.push({
        x: tx, y: Math.max(69, ty - 47), text: outcome.shieldBroken ? 'Shield broken' : `Surge ×${batch.bypassCount}`,
        color: outcome.shieldBroken ? '#85d9ff' : '#ffd596', life: 1.05, delay: arrival,
      });
    }

    pendingScene = { stateA: previous.A, stateB: previous.B, delay: arrival };
    impactCue = { delay: arrival, magnitude: damage > 0 ? Math.min(5, damage * 0.22 + (blast ? 2.1 : 0.6)) : 0, batch, defFac };
  }

  function recordCompletedDuel() {
    if (!duel || !duel.steps || !duel.steps.length || !unitA || !unitB) return;
    if (recentDuels.some((record) => record.duel === duel)) return;
    const winName = duel.winner === 'A' ? unitA.name : (duel.winner === 'B' ? unitB.name : 'Draw / Unfinished');
    recentDuels.unshift({
      id: 'd-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5),
      time: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      unitA,
      unitB,
      aOpts: JSON.parse(JSON.stringify(aOpts || {})),
      bOpts: JSON.parse(JSON.stringify(bOpts || {})),
      context: duelContext ? structuredClone(duelContext) : null,
      distance: distanceInches,
      duel,
      summary: `${unitA.name} vs ${unitB.name} (${distanceInches}" · ${duel.steps.length} steps → ${winName})`,
    });
    if (recentDuels.length > 8) recentDuels.length = 8;
  }

  function goToStep(targetIdx, notify = true) {
    if (!duel || !duel.steps || !duel.steps.length) return;
    const raw = Number(targetIdx);
    if (!Number.isFinite(raw)) return;
    const idx = Math.max(-1, Math.min(duel.steps.length - 1, Math.floor(raw)));
    playing = false;
    stepIdx = idx;
    stepTimer = 0;
    clearBattleEffects();
    // Reconstruct physical battlefield distance & charge offset up to targetIdx
    chargeProgressA = duel.mode === 'fighting' ? 0.5 : 0;
    chargeProgressB = duel.mode === 'fighting' ? 0.5 : 0;
    liveDist = duel.mode === 'fighting' ? 1 : distanceInches;
    const startD = Math.max(1, Number(distanceInches) || 10);
    for (let i = 0; i <= idx; i++) {
      const s = duel.steps[i];
      if (!s) continue;
      if (s.phase === 'charge' && s.chargeInfo) {
        const ci = s.chargeInfo;
        const stepStartD = Math.max(1, Number(ci.startDist != null ? ci.startDist : liveDist));
        const endD = Math.max(1, Number(ci.endDist != null ? ci.endDist : (s.distanceAfter || 1)));
        const deltaFrac = startD > 1 ? Math.max(0, Math.min(1, (stepStartD - endD) / Math.max(1, startD - 1))) : 1;
        if (s.attackerSide === 'A') {
          chargeProgressA = ci.succeeded ? Math.max(chargeProgressA, 1 - chargeProgressB) : Math.min(1 - chargeProgressB, chargeProgressA + deltaFrac);
        } else {
          chargeProgressB = ci.succeeded ? Math.max(chargeProgressB, 1 - chargeProgressA) : Math.min(1 - chargeProgressA, chargeProgressB + deltaFrac);
        }
        liveDist = endD;
      } else if (s.engaged) {
        liveDist = 1;
        if (chargeProgressA + chargeProgressB < 0.95) {
          if (s.attackerSide === 'B') chargeProgressB = 1 - chargeProgressA;
          else chargeProgressA = 1 - chargeProgressB;
        }
      } else if (s.distanceAfter != null) {
        liveDist = s.distanceAfter;
      }
    }
    if (notify && onStepChange) onStepChange(getPlaybackState());
  }

  function advanceStep() {
    if (!duel || !duel.steps.length) { playing = false; return; }
    if (stepIdx < duel.steps.length - 1) {
      stepIdx++;
      triggerStepVfx(duel.steps[stepIdx]);
      if (stepIdx === duel.steps.length - 1) {
        playing = false;
        recordCompletedDuel();
        playVictoryAfterImpact();
      }
      if (onStepChange) onStepChange(getPlaybackState());
    } else {
      playing = false;
      if (onStepChange) onStepChange(getPlaybackState());
    }
  }

  function stepOnce() {
    if (!duel || stepIdx >= duel.steps.length - 1) return;
    goToStep(stepIdx, false);
    advanceStep();
  }

  function togglePlay() {
    if (!duel || !duel.steps.length) return;
    if (stepIdx >= duel.steps.length - 1) { replay(); return; }
    playing = !playing;
    if (playing && stepIdx < 0) { advanceStep(); return; }
    if (onStepChange) onStepChange(getPlaybackState());
  }

  function replay() {
    if (!duel) return;
    stepIdx = -1; stepTimer = 0; playing = true;
    clearBattleEffects();
    chargeProgressA = duel.mode === 'fighting' ? 0.5 : 0;
    chargeProgressB = duel.mode === 'fighting' ? 0.5 : 0;
    liveDist = duel.mode === 'fighting' ? 1 : distanceInches;
    advanceStep();
  }

  function skipToEnd() {
    if (!duel) return;
    playing = false;
    recordCompletedDuel();
    if (duel.steps && duel.steps.length > 0) {
      goToStep(duel.steps.length - 1);
    } else {
      stepIdx = -1;
      if (onStepChange) onStepChange(getPlaybackState());
    }
  }

  function drawUnitModel(c, x, y, unit, side, isFirstModel, shielded, opts, time, squadCount) {
    const fc = FACTION_COLORS[(unit && unit.faction) || 'Terran'] || FACTION_COLORS.Terran;
    const meta = root.SCTMG_MODELS ? root.SCTMG_MODELS.getModelMeta(unit, opts) : { sprite: null, heightMm: 38, baseWidthMm: 32, baseMm: '32mm' };
    const isFlying = Boolean(meta.flying) || unit?.tags?.some((t) => /flying/i.test(t));
    const dir = side === 'A' ? 1 : -1;

    // Scale HD-2D sprite height cleanly by true 32mm physical heightMm & squad crowding
    const crowdScale = squadCount >= 12 ? 0.64 : (squadCount >= 6 ? 0.78 : (squadCount >= 3 ? 0.92 : 1.15));
    const drawH = modelDrawHeight(meta.heightMm || 38, squadCount);
    const baseRx = Math.max(12, Math.min(48, (meta.baseWidthMm || 32) * 0.34 * crowdScale));
    const baseRy = Math.max(5, baseRx * 0.34);

    // Subtle idle breathing / flying hover + lunge / recoil + active Charge Sprint lean & afterimage!
    const isChargingNow = Boolean(chargeAnim && chargeAnim.side === side && chargeAnim.t < chargeAnim.duration);
    const sprintFactor = isChargingNow ? Math.sin(Math.min(1, chargeAnim.t / chargeAnim.duration) * Math.PI) : 0;
    const sprintBob = isChargingNow ? -Math.abs(Math.sin(time * 26)) * 7 : 0;
    const hoverY = (isFlying ? -14 + Math.sin(time * 4.2 + x * 0.05) * 4.5 : Math.sin(time * 2.8 + x * 0.07) * 1.0) + sprintBob;
    const lungePx = (side === 'A' ? lungeA : lungeB) * (chargeProgressA + chargeProgressB > 0.85 ? 28 : 65) * dir;
    const recoilPx = -(side === 'A' ? recoilA : recoilB) * 8 * dir;
    const px = x + lungePx + recoilPx;
    const py = y;

    c.save();
    c.translate(px, py);
    if (sprintFactor > 0.05) {
      // Glowing charge speed streaks behind sprinting miniatures!
      c.save();
      c.strokeStyle = chargeAnim.color || fc.main;
      c.lineWidth = 2.2;
      for (let st = 0; st < 3; st++) {
        c.globalAlpha = 0.45 * sprintFactor;
        const sy = -drawH * (0.25 + st * 0.24);
        c.beginPath();
        c.moveTo(-dir * 12, sy);
        c.lineTo(-dir * (38 + st * 14) * sprintFactor, sy);
        c.stroke();
      }
      c.restore();
      c.rotate(dir * 0.14 * sprintFactor);
    }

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

    if (opts && opts.burrowed) {
      // Subterranean Zerg Burrow Mound with protruding dorsal chitin ridges!
      c.save();
      c.fillStyle = 'rgba(139, 92, 246, 0.24)';
      c.beginPath();
      c.ellipse(0, 4, baseRx * 1.15, baseRy * 1.3, 0, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#3b2431';
      c.strokeStyle = '#a855f7';
      c.lineWidth = 1.5;
      c.beginPath();
      c.ellipse(0, 2, baseRx * 0.96, baseRy * 1.05, 0, Math.PI, 0);
      c.closePath();
      c.fill();
      c.stroke();
      // Protruding chitin spines peeking from burrow mound
      c.fillStyle = '#d6b48c';
      for (let sp = -1; sp <= 1; sp++) {
        c.beginPath();
        c.moveTo(sp * 7 - 3, 0);
        c.lineTo(sp * 7, -10 - (sp === 0 ? 4 : 0));
        c.lineTo(sp * 7 + 3, 0);
        c.closePath();
        c.fill();
      }
      c.restore();
      c.globalAlpha = 0.32;
    } else if (opts && opts.hidden) {
      c.globalAlpha = 0.48 + Math.sin(time * 6) * 0.08;
    }

    // The shared portrait library also supplies custom transparent artwork.
    const spriteUrl = root.SCTMG_MODELS ? root.SCTMG_MODELS.getSpritePath(unit, opts) : meta.sprite;
    const spriteImg = spriteUrl ? getSpriteImage(spriteUrl) : null;

    if (spriteImg && spriteImg.complete && spriteImg.naturalWidth > 0) {
      const aspect = spriteImg.naturalWidth / Math.max(1, spriteImg.naturalHeight);
      const drawW = Math.min(drawH * aspect, drawH * 2.5);
      const spriteHeight = drawW / aspect;
      c.save();
      if (dir < 0) c.scale(-1, 1);
      // Feet are normalized at y = 248/256 inside the sprite, so align cleanly onto the base disc!
      c.drawImage(spriteImg, -drawW * 0.5, -spriteHeight + 6 + hoverY, drawW, spriteHeight);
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

  function drawTerrainProps(c, cx, cy, side, opts, time, squadHalfW, squadHalfH) {
    if (!opts) return;
    const dir = side === 'A' ? 1 : -1;
    const halfW = Math.max(46, Number(squadHalfW) || 52);
    const halfH = Math.max(14, Number(squadHalfH) || 18);
    // 1. Elevated Koprulu High Ground Cliff Plateau
    if (opts.highGround) {
      c.save();
      const pw = Math.max(82, halfW + 30);
      const ph = Math.max(22, halfH + 10);
      const topY = cy + 6;
      const wallBottom = topY + ph + 14;
      // Cliff side wall
      c.fillStyle = '#1e293b';
      c.strokeStyle = 'rgba(56, 189, 248, 0.55)';
      c.lineWidth = 1.5;
      c.beginPath();
      c.moveTo(cx - pw, topY);
      c.lineTo(cx + pw, topY);
      c.lineTo(cx + pw + 10, wallBottom);
      c.lineTo(cx - pw - 10, wallBottom);
      c.closePath();
      c.fill();
      c.stroke();
      // Plateau top deck
      c.fillStyle = 'rgba(30, 58, 95, 0.72)';
      c.beginPath();
      c.ellipse(cx, topY, pw, ph, 0, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      // Telemetry label clearly below front boots on cliff front face!
      c.fillStyle = '#7dd3fc';
      c.font = '800 9.5px Bahnschrift, system-ui, sans-serif';
      c.textAlign = 'center';
      c.fillText('▲ HIGH GROUND', cx, wallBottom - 3);
      c.restore();
    }

    // 2. Tactical Cover Barricade positioned cleanly in front of squad edge (never overlaps models!)
    if (opts.evadeGranted) {
      c.save();
      const bx = cx + dir * Math.max(66, halfW + 26);
      const by = cy + 4;
      c.fillStyle = 'rgba(15, 23, 42, 0.88)';
      c.strokeStyle = '#38bdf8';
      c.lineWidth = 1.6;
      c.beginPath();
      c.moveTo(bx - 10, by + 10);
      c.lineTo(bx - 6, by - 14);
      c.lineTo(bx + 8, by - 14);
      c.lineTo(bx + 12, by + 10);
      c.closePath();
      c.fill();
      c.stroke();
      // Glowing hazard/shield slit
      c.strokeStyle = '#facc15';
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(bx - 3, by - 7);
      c.lineTo(bx + 5, by - 7);
      c.stroke();
      c.fillStyle = '#bae6fd';
      c.font = '800 8.5px system-ui, sans-serif';
      c.textAlign = 'center';
      c.fillText('COVER', bx, by + 20);
      c.restore();
    }
  }

  function drawRangeTapeMeasure(c, W, H, pos, time) {
    const yLine = H - 18;
    const x1 = pos.xA;
    const x2 = pos.xB;
    const span = Math.max(12, x2 - x1);
    const dist = pos.clamped;
    const eng = root.SCTMG_ENGINE;
    const isBAtk = Boolean(duel && duel.firstStrike === 'B');
    const atkUnit = isBAtk ? unitB : unitA;
    const atkOpts = isBAtk ? bOpts : aOpts;
    const rp = (eng && eng.getUnitRangeProfile && atkUnit) ? eng.getUnitRangeProfile(atkUnit, atkOpts) : null;

    // Classify current tactical range state for active attacker -> defender (mode-aware!)
    let statusTxt = `${dist}"`;
    let statusCol = '#38bdf8';
    const dMode = (duel && duel.mode) || 'duel';
    const isMeleeOnlyMode = dMode === 'fighting' || dMode === 'melee-duel';
    const isShootOnlyMode = dMode === 'shooting' || dMode === 'shoot-duel' || dMode === 'shoot-wipe';
    const anyFlying = Boolean(eng && eng.isFlyingUnit && (eng.isFlyingUnit(unitA) || (unitB && eng.isFlyingUnit(unitB))));

    if (pos.engagedNow && !anyFlying && !isShootOnlyMode) {
      statusTxt = `⚡ 1" · ENGAGED (CLOSE COMBAT)`;
      statusCol = '#f43f5e';
    } else if (rp && !rp.hasRanged && !rp.hasMelee) {
      statusTxt = `📏 ${dist}" · 🏗️ SUPPORT / NO WEAPONS`;
      statusCol = '#94a3b8';
    } else if (isMeleeOnlyMode) {
      if (anyFlying) {
        statusTxt = `📏 ${dist}" · ✈️ FLYING CANNOT FIGHT IN MELEE`;
        statusCol = '#f43f5e';
      } else if (rp && !rp.hasMelee) {
        statusTxt = `📏 ${dist}" · ⛔ NO MELEE WEAPONS`;
        statusCol = '#ef4444';
      } else if (rp && rp.chargeMax > 0 && dist <= rp.chargeMax) {
        statusTxt = `📏 ${dist}" · ⚡ CHARGE RANGE (MAX ${rp.chargeMax}")`;
        statusCol = '#facc15';
      } else {
        statusTxt = `📏 ${dist}" · ⛔ OUT OF CHARGE RANGE${rp && rp.chargeMax > 0 ? ` (MAX ${rp.chargeMax}")` : ''}`;
        statusCol = '#ef4444';
      }
    } else if (isShootOnlyMode && rp && !rp.hasRanged) {
      statusTxt = `📏 ${dist}" · ⛔ NO RANGED WEAPONS`;
      statusCol = '#ef4444';
    } else if (rp) {
      if (rp.hasRanged && dist <= rp.baseRange) {
        statusTxt = `📏 ${dist}" · 🎯 OPTIMAL${rp.burstRange && dist <= rp.burstRange ? ' + BURST' : ''}${!isShootOnlyMode && rp.hasMelee && !anyFlying && dist <= rp.chargeMax ? ' · ⚡ CHARGEABLE' : ''}`;
        statusCol = '#22c55e';
      } else if (rp.hasRanged && dist <= rp.longRange) {
        statusTxt = `📏 ${dist}" · 🔭 LONG RANGE (-1 HIT)`;
        statusCol = '#f59e0b';
      } else if (!isShootOnlyMode && rp.hasMelee && !anyFlying && rp.chargeMax > 0 && dist <= rp.chargeMax) {
        statusTxt = `📏 ${dist}" · ⚡ IN CHARGE THREAT (MAX ${rp.chargeMax}")`;
        statusCol = '#facc15';
      } else {
        const maxReach = isShootOnlyMode ? rp.longRange : Math.max(rp.longRange, anyFlying ? 0 : rp.chargeMax);
        statusTxt = `📏 ${dist}" · ⛔ OUT OF RANGE${maxReach > 0 ? ` (MAX ${maxReach}")` : ''}`;
        statusCol = '#ef4444';
      }
    }

    c.save();
    // Tape measure rail
    c.strokeStyle = dragSide ? '#38bdf8' : 'rgba(56, 189, 248, 0.45)';
    c.lineWidth = dragSide ? 2.4 : 1.5;
    c.beginPath();
    c.moveTo(x1, yLine);
    c.lineTo(x2, yLine);
    c.stroke();

    // End caps + inch tick marks
    c.beginPath();
    c.moveTo(x1, yLine - 6); c.lineTo(x1, yLine + 6);
    c.moveTo(x2, yLine - 6); c.lineTo(x2, yLine + 6);
    const ticks = Math.min(12, Math.max(2, Math.floor(dist / 2)));
    for (let i = 1; i < ticks; i++) {
      const tx = x1 + (span * i) / ticks;
      c.moveTo(tx, yLine - 3); c.lineTo(tx, yLine + 3);
    }
    c.stroke();

    // Active attacker range bracket markers along bottom floor (Charge / Base / Long)
    if (rp && dist > 0) {
      const pxPerInch = span / dist;
      const drawBracketDot = (inchVal, col, tag) => {
        if (!inchVal || inchVal <= 0 || inchVal > dist + 3) return;
        const rawBx = isBAtk ? (x2 - inchVal * pxPerInch) : (x1 + inchVal * pxPerInch);
        const bx = Math.max(22, Math.min(W - 22, rawBx));
        c.fillStyle = col;
        c.beginPath();
        c.arc(bx, yLine, 3.2, 0, Math.PI * 2);
        c.fill();
        c.font = '700 8.5px system-ui, sans-serif';
        c.textAlign = 'center';
        c.fillText(tag, bx, yLine - 7);
      };
      if (rp.hasMelee && rp.chargeAvg > 0 && rp.chargeAvg < dist + 2) {
        drawBracketDot(rp.chargeAvg, '#facc15', `⚡${Math.round(rp.chargeAvg)}"`);
      }
      if (rp.hasRanged && rp.baseRange > 0 && rp.baseRange < dist + 2) {
        drawBracketDot(rp.baseRange, '#22c55e', `🎯${rp.baseRange}"`);
      }
      if (rp.hasRanged && rp.longRange > rp.baseRange && rp.longRange < dist + 2) {
        drawBracketDot(rp.longRange, '#f59e0b', `🔭${rp.longRange}"`);
      }
    }

    // Center Distance & Status Pill
    c.font = '800 10.5px Bahnschrift, "Segoe UI", system-ui, sans-serif';
    const tw = Math.min(W - 40, c.measureText(statusTxt).width + 20);
    const px = W * 0.5 - tw * 0.5;
    const py = yLine - 22;
    c.fillStyle = 'rgba(7, 13, 26, 0.9)';
    c.strokeStyle = statusCol;
    c.lineWidth = 1.2;
    c.beginPath();
    c.roundRect(px, py, tw, 17, 6);
    c.fill();
    c.stroke();
    c.fillStyle = statusCol;
    c.textAlign = 'center';
    c.fillText(statusTxt, W * 0.5, py + 12, tw - 12);

    // Subtle interactive drag cue
    c.fillStyle = 'rgba(148, 163, 184, 0.72)';
    c.font = '700 9px system-ui, sans-serif';
    c.textAlign = 'left';
    c.fillText(dragSide ? '⇄ Dragging Distance...' : '⇄ Drag squads to adjust range', 14, H - 7);
    c.restore();
  }

  function drawSquad(c, cx, cy, unit, state, side, opts, time, scale) {
    if (!unit || !state) return;
    c.save();
    c.translate(cx * (1 - scale), cy * (1 - scale));
    c.scale(scale, scale);
    const elevY = (opts && opts.highGround) ? -22 : 0;
    const squadY = cy + elevY;

    const alive = Math.max(0, state.modelsAlive || 0);
    const maxM = Math.max(1, state.modelsMax || 1);
    const dead = Math.max(0, maxM - alive);
    const layout = squadLayout(maxM);
    const { cols, rows, spacingX, spacingY } = layout;
    const squadHalfW = ((cols - 1) * spacingX) * 0.5 + 16;
    const squadHalfH = ((rows - 1) * spacingY) * 0.5 + 8;

    drawTerrainProps(c, cx, squadY, side, opts, time, squadHalfW, squadHalfH);

    // Draw back-to-front by row for proper HD-2D depth overlap!
    for (let i = 0; i < maxM; i++) {
      const { x: ox, y: oy } = standOffset(i, layout);
      const mx = cx + ox;
      const my = squadY + oy;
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

    // Subtle status badges above dragged/hovered or cloaked squads
    if (hoverSide === side || dragSide === side) {
      c.save();
      c.strokeStyle = 'rgba(56, 189, 248, 0.72)';
      c.setLineDash([4, 4]);
      c.lineWidth = 1.5;
      c.beginPath();
      c.ellipse(cx, squadY + 12, 54, 18, 0, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }
    c.restore();
  }

  function celebrateWinner(side) {
    const faction = (side === 'A' ? unitA : unitB)?.faction;
    root.SCTMG_SFX?.playVictory?.();
    if (faction) root.SCTMG_SFX?.speakRaceVoice?.(faction, 'victory', false);
  }

  function playVictoryAfterImpact() {
    const winner = duel?.winner;
    if (winner !== 'A' && winner !== 'B') return;
    if (impactCue) impactCue.winner = winner;
    else celebrateWinner(winner);
  }

  function updateImpact(elapsed, reducedMotion) {
    if (pendingScene && (pendingScene.delay -= elapsed) <= 0) {
      pendingScene = null;
      onImpact?.();
    }
    if (!impactCue || (impactCue.delay -= elapsed) > 0) return;
    const { magnitude, batch, defFac, winner } = impactCue;
    impactCue = null;
    if (!reducedMotion) shake = Math.max(shake, magnitude);
    const sfx = root.SCTMG_SFX;
    const outcome = batch.outcome || {};
    if (batch.bypassCount > 0) sfx?.playSurge?.();
    if (outcome.shieldBroken) {
      sfx?.playShieldBreak?.();
      sfx?.playTacticalAlert?.(defFac, 'shield_break');
    } else if (outcome.wiped) {
      sfx?.playTacticalAlert?.(defFac, 'unit_wiped');
    } else if (outcome.supplyLost > 0) {
      sfx?.playTacticalAlert?.(defFac, 'supply_drop');
    }
    if (winner) celebrateWinner(winner);
  }

  function drawArenaTerrain(W, H, bm) {
    if (bm.backdrop && backdropImage?.naturalWidth) {
      const scale = Math.max(W / backdropImage.naturalWidth, H / backdropImage.naturalHeight);
      const width = backdropImage.naturalWidth * scale;
      const height = backdropImage.naturalHeight * scale;
      ctx.drawImage(backdropImage, (W - width) / 2, (H - height) * 0.43, width, height);
      return;
    }

    // Sky and ground for the remaining battlegrounds and as the image loads.
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.46);
    sky.addColorStop(0, bm.skyTop);
    sky.addColorStop(1, bm.skyBot);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H * 0.46);
    drawProceduralTerrain(W, H, bm);
  }

  function renderFrame(dt, timeSec) {
    if (!canvas || !ctx) return;
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    const W = canvas.width / dpr;
    const H = canvas.height / dpr;
    const bm = BIOMES[biomeKey] || BIOMES.marsara;
    const reducedMotion = Boolean(motionPreference?.matches);
    const elapsed = dt * speed;
    updateImpact(elapsed, reducedMotion);

    lungeA = Math.max(0, lungeA - dt * 3.2 * speed);
    lungeB = Math.max(0, lungeB - dt * 3.2 * speed);
    recoilA = Math.max(0, recoilA - dt * 5.0 * speed);
    recoilB = Math.max(0, recoilB - dt * 5.0 * speed);

    // Advance physical Charge Sprint animation (gliding squad across battlefield with dust & impact shockwave!)
    if (chargeAnim) {
      chargeAnim.t += dt * speed;
      const rawP = Math.min(1, chargeAnim.t / Math.max(0.15, chargeAnim.duration));
      // Ease-out cubic sprint curve
      const ease = 1 - Math.pow(1 - rawP, 3);
      const curFrac = chargeAnim.fromFrac + (chargeAnim.toFrac - chargeAnim.fromFrac) * ease;
      if (chargeAnim.side === 'A') chargeProgressA = curFrac;
      else chargeProgressB = curFrac;
      liveDist = chargeAnim.startDist + (chargeAnim.endDist - chargeAnim.startDist) * ease;

      // Spawn dust/energy footstep particles while sprinting across the floor
      chargeAnim.dustAcc += dt * speed;
      if (!reducedMotion && rawP < 0.92 && chargeAnim.dustAcc >= 0.03) {
        chargeAnim.dustAcc = 0;
        const pNow = getSquadPositions(W);
        const cx = chargeAnim.side === 'A' ? pNow.xA : pNow.xB;
        const dir = chargeAnim.side === 'A' ? 1 : -1;
        for (let k = 0; k < 3; k++) {
          particles.push({
            x: cx - dir * (12 + Math.random() * 24),
            y: H * 0.72 + (Math.random() - 0.5) * 26,
            vx: -dir * (40 + Math.random() * 90),
            vy: -25 - Math.random() * 45,
            life: 0.42 + Math.random() * 0.25,
            maxLife: 0.67,
            color: k === 0 ? chargeAnim.color : '#cbd5e1',
            size: 2.5 + Math.random() * 3,
          });
        }
      }
      if (rawP >= 0.92 && !chargeAnim.impacted) {
        chargeAnim.impacted = true;
        if (chargeAnim.succeeded) {
          const pNow = getSquadPositions(W);
          const ix = chargeAnim.side === 'A' ? (pNow.xA + pNow.xB) * 0.5 + 14 : (pNow.xA + pNow.xB) * 0.5 - 14;
          shockwaves.push({ x: ix, y: H * 0.72, radius: 10, maxRadius: 68, color: chargeAnim.color, life: 0.55, maxLife: 0.55, delay: 0 });
          if (!reducedMotion) shake = Math.max(shake, 4);
        }
      }
      if (rawP >= 1) {
        if (chargeAnim.side === 'A') chargeProgressA = chargeAnim.toFrac;
        else chargeProgressB = chargeAnim.toFrac;
        liveDist = chargeAnim.endDist;
        chargeAnim = null;
      }
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    drawArenaTerrain(W, H, bm);

    if (!reducedMotion && shake > 0.1) {
      ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      shake *= Math.pow(0.04, dt);
    }

    drawArenaBattle(W, H, reducedMotion ? 0 : timeSec, elapsed);
    ctx.restore();
  }

  function drawProceduralTerrain(W, H, bm) {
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
  }

  function drawArenaBattle(W, H, timeSec, elapsed) {
    // Draw Squads (HD-2D Sprites dynamically positioned by tabletop range!)
    const pos = getSquadPositions(W);
    const cur = getCurrentStates();
    const scene = pendingScene || cur;
    if (unitA && scene.stateA) drawSquad(ctx, pos.xA, H * 0.72, unitA, scene.stateA, 'A', aOpts, timeSec, pos.scale);
    if (unitB && scene.stateB) drawSquad(ctx, pos.xB, H * 0.72, unitB, scene.stateB, 'B', bOpts, timeSec, pos.scale);

    // Interactive Tabletop Range Tape-Measure & Bracket Overlay
    drawRangeTapeMeasure(ctx, W, H, pos, timeSec);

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

    // The on-screen caption is HTML. A canvas-only export needs its own caption.
    if (activeVideoRecorder && cur.activeStep) {
      const width = Math.min(W - 24, 330);
      ctx.save();
      ctx.fillStyle = '#0d1520';
      ctx.fillRect((W - width) / 2, 8, width, 25);
      ctx.fillStyle = '#f1f5fb';
      ctx.font = '700 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(`Round ${cur.activeStep.round} · ${cur.activeStep.weaponName}`, W * 0.5, 25, width - 12);
      ctx.restore();
    }

    // Shockwave rings (Blast Template / Psionic Storm / Impact / Shield Ripple)
    for (let i = shockwaves.length - 1; i >= 0; i--) {
      const sw = shockwaves[i];
      if (sw.delay > 0 && (sw.delay -= elapsed) > 0) continue;
      sw.life -= elapsed;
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
      if (bmItem.delay > 0 && (bmItem.delay -= elapsed) > 0) continue;
      bmItem.life -= elapsed;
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
      p.progress += elapsed * p.speedMul;
      if (p.progress > 1.05) { projectiles.splice(i, 1); continue; }
      if (p.progress < 0) continue;
      const t = Math.min(1, p.progress);
      const arc = p.arcHeight;
      const px = p.x + (p.tx - p.x) * t;
      const py = p.y + (p.ty - p.y) * t - Math.sin(t * Math.PI) * arc;
      const prevT = Math.max(0, t - 0.14);
      const ox = p.x + (p.tx - p.x) * prevT;
      const oy = p.y + (p.ty - p.y) * prevT - Math.sin(prevT * Math.PI) * arc;

      ctx.save();
      if (p.flash && t < 0.16) {
        const theta = Math.atan2(p.ty - p.y - arc * Math.PI, p.tx - p.x);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(theta);
        ctx.globalAlpha = 1 - t / 0.16;
        ctx.fillStyle = '#fff1c4';
        ctx.beginPath();
        ctx.moveTo(-3, 0);
        ctx.lineTo(5, -5);
        ctx.lineTo(19, 0);
        ctx.lineTo(5, 5);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      if (p.kind === 'flame') {
        ctx.globalAlpha = Math.max(0, 1 - t * 0.75);
        ctx.fillStyle = p.color;
        ctx.shadowColor = '#f97316';
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(px, py, (p.radius || 7) * (0.6 + t * 1.1), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'glaive') {
        ctx.translate(px, py);
        ctx.rotate(t * Math.PI * 3);
        ctx.strokeStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 7;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(0, 0, p.radius, -2.5, 1.9);
        ctx.stroke();
      } else if (p.kind === 'shell' || p.kind === 'missile' || p.kind === 'scarab') {
        const scarab = p.kind === 'scarab';
        const missile = p.kind === 'missile';
        if (!scarab) {
          ctx.strokeStyle = missile ? '#a6b0b8' : p.color;
          ctx.globalAlpha = 0.5;
          ctx.lineWidth = missile ? 3 : p.radius * 0.65;
          ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(px, py); ctx.stroke();
          ctx.globalAlpha = 1;
        }
        const heading = Math.atan2(p.ty - p.y - Math.PI * Math.cos(t * Math.PI) * arc, p.tx - p.x);
        ctx.translate(px, py);
        ctx.rotate(heading);
        ctx.fillStyle = scarab ? p.color : '#fff0bf';
        ctx.beginPath();
        ctx.ellipse(0, 0, p.radius * 1.45, p.radius * 0.66, 0, 0, Math.PI * 2);
        ctx.fill();
        if (missile) {
          ctx.fillStyle = p.color;
          ctx.fillRect(-p.radius * 2.6, -1.6, p.radius * 1.5, 3.2);
        }
      } else if (p.kind === 'acid' || p.kind === 'plasma') {
        const plasma = p.kind === 'plasma';
        ctx.strokeStyle = p.color;
        ctx.lineWidth = plasma ? 2 : 3;
        ctx.globalAlpha = 0.42;
        ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(px, py); ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = plasma ? 11 : 4;
        ctx.beginPath();
        ctx.ellipse(px, py, p.radius, p.radius * (plasma ? 1 : 0.68), 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = p.radius;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 6;
        ctx.beginPath(); ctx.moveTo(ox, oy); ctx.lineTo(px, py); ctx.stroke();
      }
      ctx.restore();
    }

    // Melee Slashes (Psi Blades / Warp Blade / Zerg Claw Rakes)
    for (let i = slashes.length - 1; i >= 0; i--) {
      const sl = slashes[i];
      if (sl.delay > 0 && (sl.delay -= elapsed) > 0) continue;
      sl.life -= elapsed;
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
      if (pt.delay > 0 && (pt.delay -= elapsed) > 0) continue;
      pt.life -= elapsed;
      if (pt.life <= 0) { particles.splice(i, 1); continue; }
      pt.x += pt.vx * elapsed; pt.y += pt.vy * elapsed; pt.vy += 220 * elapsed;
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x, pt.y, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    // Floating combat numbers
    for (let i = floatTexts.length - 1; i >= 0; i--) {
      const ft = floatTexts[i];
      if (ft.delay > 0 && (ft.delay -= elapsed) > 0) continue;
      ft.life -= elapsed;
      if (ft.life <= 0) { floatTexts.splice(i, 1); continue; }
      ft.y = Math.max(59, ft.y - 24 * elapsed);
      ctx.globalAlpha = Math.min(1, ft.life * 1.4);
      ctx.font = '800 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      const maxTw = Math.max(80, W - 20);
      const halfTw = Math.min(maxTw * 0.5, ctx.measureText(ft.text).width * 0.5);
      const drawX = Math.max(halfTw + 10, Math.min(W - halfTw - 10, ft.x));
      ctx.fillStyle = '#020617';
      ctx.fillText(ft.text, drawX + 1, ft.y + 1, maxTw);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, drawX, ft.y, maxTw);
    }
    ctx.globalAlpha = 1;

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
    const current = getCurrentStates();
    const { stateA, stateB } = pendingScene || current;
    const { activeStep } = current;
    const firingSide = activeStep?.attackerSide || duel.firstStrike || 'A';
    const focusButton = typeof document !== 'undefined' && containerEl.contains?.(document.activeElement)
      ? document.activeElement : null;
    const focusAttr = ['data-hud-unit', 'data-hud-siege', 'data-hud-inspect'].find((attr) => focusButton?.hasAttribute(attr));
    const focusSide = focusAttr ? focusButton.getAttribute(focusAttr) : null;

    const renderSide = (unit, state, opts, side) => {
      const hpPer = state.hpPerModel || unit.stats?.hp || 1;
      const maxHP = state.modelsMax * hpPer;
      const shield = state.remainingShield || 0;
      const damage = state.damageMarker || 0;
      const remainingShield = state.modelsAlive > 0 && state.shielded ? Math.max(0, shield - damage) : 0;
      const hull = state.modelsAlive > 0 ? Math.max(0, state.modelsAlive * hpPer - Math.max(0, damage - shield)) : 0;
      const hpPct = maxHP ? Math.min(100, Math.round(hull / maxHP * 100)) : 0;
      const shieldPct = state.shieldMax ? Math.min(100, Math.round(remainingShield / state.shieldMax * 100)) : 0;
      const hpColor = hpPct <= 30 ? 'hp-critical' : (hpPct <= 60 ? 'hp-wounded' : 'hp-healthy');
      const art = root.SCTMG_MODELS?.getSpritePath(unit, opts);
      const meta = root.SCTMG_MODELS?.getModelMeta(unit, opts);
      const tank = unit.id === 'siege_tank' || unit.id === 'infested_siege_tank';
      const variant = meta?.variantLabel || (tank ? 'Tank Mode' : '');
      const faction = unit.faction || 'Terran';
      const facClass = `hud-faction-${escHtml(faction.toLowerCase())}`;
      const active = firingSide === side;
      const role = state.modelsAlive <= 0 ? 'Eliminated' : (active ? 'Attacker' : 'Defender');
      const safeName = escHtml(unit.name);

      return `
        <article class="hud-unit-box hud-${side.toLowerCase()} ${facClass} ${active ? 'hud-current' : ''} ${state.modelsAlive <= 0 ? 'hud-eliminated' : ''}" aria-label="Unit ${side}, ${safeName}">
          <div class="hud-console-grid">
            <button type="button" class="hud-portrait-frame ${facClass}" data-hud-unit="${side}" aria-label="Choose Unit ${side}. Current unit is ${safeName}." title="Choose Unit ${side}">
              ${art ? `<img src="${escHtml(art)}" alt="" class="hud-portrait-img" />` : '<span aria-hidden="true">+</span>'}
            </button>
            <div class="hud-console-main">
              <p class="hud-side-tag"><span>${side}</span> ${escHtml(faction)} <span class="hud-role">${role}</span></p>
              <button type="button" class="hud-unit-name hud-inspect-button" data-hud-inspect="${side}" aria-label="Inspect ${safeName}">${safeName}</button>
              ${variant ? `<span class="hud-variant">${escHtml(variant)}</span>` : ''}
              <div class="hud-stats-right">
                <span class="hud-telemetry-chip">Models <strong>${state.modelsAlive}/${state.modelsMax}</strong></span>
                <span class="hud-telemetry-chip">Supply <strong>${state.supplyCurrent}/${state.supplyMax}</strong></span>
              </div>
            </div>
          </div>
          <div class="hud-meter">
            <span class="hud-meter-label">HP <strong>${hull}/${maxHP}</strong></span>
            <div class="hud-bar-track hud-bar-segmented" role="progressbar" aria-label="${safeName} health" aria-valuenow="${hull}" aria-valuemax="${maxHP}">
              <div class="hud-bar-fill hp-fill ${hpColor}" style="width:${hpPct}%"></div>
            </div>
          </div>
          ${state.shieldMax > 0 ? `
            <div class="hud-meter">
              <span class="hud-meter-label">${state.shielded ? `Shielded (${remainingShield}/${state.shieldMax})` : 'Shields broken'}</span>
              <div class="hud-bar-track shield-track" role="progressbar" aria-label="${safeName} shields" aria-valuenow="${remainingShield}" aria-valuemax="${state.shieldMax}">
                <div class="hud-bar-fill shield-fill" style="width:${shieldPct}%"></div>
              </div>
            </div>` : ''}
          ${tank ? `<button type="button" class="btn btn-xs hud-siege-toggle" data-hud-siege="${side}" aria-pressed="${Boolean(opts.siegeMode)}">${opts.siegeMode ? 'Return to tank mode' : 'Deploy siege mode'}</button>` : ''}
        </article>
      `;
    };

    const total = duel.steps.length;
    const count = activeStep ? stepIdx + 1 : 0;
    const round = activeStep?.round || (total ? 1 : 0);
    containerEl.innerHTML = renderSide(unitA, stateA, aOpts, 'A') + `
      <div class="hud-round">
        <span>${round ? 'Round' : 'Battle'}</span>
        <strong>${round || '—'}</strong>
        <span class="hud-step">${total ? `${count}/${total} steps` : 'No actions'}</span>
        <div class="hud-round-bar" aria-hidden="true"><span style="width:${total ? count / total * 100 : 0}%"></span></div>
      </div>
    ` + renderSide(unitB, stateB, bOpts, 'B');
    if (focusSide) containerEl.querySelector(`[${focusAttr}="${focusSide}"]`)?.focus({ preventScroll: true });
  }

  function renderDiceConsole(containerEl) {
    if (!containerEl || !duel) return;
    const { activeStep } = getCurrentStates();
    if (!activeStep) {
      if (!duel.steps || duel.steps.length === 0) {
        const eng = root.SCTMG_ENGINE;
        const aHasW = unitA && ((unitA.weapons && unitA.weapons.length > 0) || (unitA.weaponUpgrades && unitA.weaponUpgrades.length > 0));
        const bHasW = unitB && ((unitB.weapons && unitB.weapons.length > 0) || (unitB.weaponUpgrades && unitB.weaponUpgrades.length > 0));
        const isMelee = duel.mode === 'fighting' || duel.mode === 'melee-duel';
        const anyFly = Boolean(eng && eng.isFlyingUnit && (eng.isFlyingUnit(unitA) || eng.isFlyingUnit(unitB)));
        let emptyMsg = `⛔ <strong>0 Eligible Volleys at ${distanceInches}" (${escHtml(duel.mode || 'duel')}):</strong> Weapons are out of range or restricted in this mode — drag the range slider closer or switch Combat Mode above.`;
        if (!aHasW && !bHasW) {
          emptyMsg = `🏗️ <strong>No Attacks to Animate:</strong> Neither ${escHtml(unitA.name)} nor ${escHtml(unitB.name)} has weapons (support/utility structures) — swap either unit to roll dice!`;
        } else if (isMelee && anyFly) {
          emptyMsg = `✈️ <strong>Flying Units Cannot Fight in Close Combat (Part 11):</strong> Switch to <strong>🎯 Shoot Only</strong> or <strong>⚔️ Full Duel</strong> to animate attacks.`;
        }
        containerEl.innerHTML = `<div class="dice-console-empty">${emptyMsg}</div>`;
        return;
      }
      containerEl.innerHTML = `
        <div class="dice-console-empty">
          👆 Press <strong>▶ Play</strong> above to watch the battle animate, or press <strong>⏭ Step</strong> to walk through each StarCraft TMG dice roll one step at a time (Attack → Surge → Armour → Evade → Damage).
          <div class="dice-legend-bar" style="margin-top:6px;">
            <span><i class="die-dot dot-hit"></i>Hit</span>
            <span><i class="die-dot dot-prec"></i>Precision</span>
            <span><i class="die-dot dot-save"></i>Armour Save</span>
            <span><i class="die-dot dot-tough"></i>Tough Save</span>
            <span><i class="die-dot dot-evade"></i>Evade Save</span>
            <span><i class="die-dot dot-fail"></i>Miss / Fail</span>
          </div>
        </div>
      `;
      return;
    }
    const b = activeStep.batch;
    const atkUnit = activeStep.attackerSide === 'A' ? unitA : unitB;
    const defUnit = activeStep.defenderSide === 'A' ? unitA : unitB;
    const atkName = escHtml(atkUnit.name);
    const defName = escHtml(defUnit.name);
    const vfx = classifyWeaponVfx(activeStep, atkUnit);

    // Dedicated visual Charge Rush readout in the Dice Console!
    if (activeStep.phase === 'charge' && activeStep.chargeInfo) {
      const ci = activeStep.chargeInfo;
      const diceHtml = (ci.diceRolled || []).map((v) => `<span class="die-pip ${v === ci.dieUsed ? 'die-hit' : 'die-miss'}">${v}</span>`).join('');
      const narration = ci.succeeded
        ? `⚡ <strong>${atkName}</strong> declares a <strong>Charge</strong> across ${ci.startDist}"! Speed <strong>${ci.speed}"</strong> + ${ci.is2D6High ? `2D6 keep highest (<strong>${ci.dieUsed}"</strong>)` : `1D6 (<strong>${ci.dieUsed}"</strong>)`}${ci.bonus ? ` + ${ci.bonus}" Leap` : ''} + 1" Engagement Range = <strong>${ci.totalReach}"</strong>${ci.assistedAdvance ? ' (auto-closed for Assault+Charge showcase)' : ''} → <strong>SLAMMED INTO CLOSE COMBAT (1")!</strong>`
        : `💨 <strong>${atkName}</strong> charges across ${ci.startDist}"! Speed <strong>${ci.speed}"</strong> + Roll <strong>${ci.dieUsed}"</strong> + 1" Engagement Range = <strong>${ci.totalReach}"</strong> — short of engagement, dashing forward to <strong>${ci.endDist}"</strong>!`;
      containerEl.innerHTML = `
        <div class="dice-console-head">
          <span><strong>Step ${stepIdx + 1}/${duel.steps.length}</strong> · Rd ${activeStep.round} · <strong>${atkName}</strong> → <em>${escHtml(activeStep.weaponName)}</em> <span class="tag-pill">${vfx.label}</span> → <strong>${defName}</strong></span>
          <span class="console-outcome-pill">${ci.succeeded ? '⚡ ENGAGED (1")' : `💨 CLOSED → ${ci.endDist}"`}</span>
        </div>
        <div class="dice-plain-narration"><span class="adjutant-tag">📡 TACTICAL FEED</span> <span>${narration}</span></div>
        <div class="three-pool-row">
          <div class="pool-box">
            <div class="pool-title">1. Charge Roll (${ci.is2D6High ? '2D6 Keep Highest' : '1D6'})</div>
            <div class="dice-strip">${diceHtml}</div>
          </div>
          <div class="pool-box">
            <div class="pool-title">2. Total Charge Reach</div>
            <div class="dice-strip"><span class="surge-pill ${ci.succeeded ? 'surge-active' : 'surge-inactive'}">SPD ${ci.speed}" + ${ci.dieUsed}"${ci.bonus ? ` + ${ci.bonus}"` : ''} + 1" ER = <strong>${ci.totalReach}"</strong></span></div>
          </div>
          <div class="pool-box">
            <div class="pool-title">3. Tabletop Distance</div>
            <div class="dice-strip"><strong>${ci.startDist}" → ${ci.endDist}"</strong> ${ci.succeeded ? '(In Close Combat!)' : '(Advancing...)'}</div>
          </div>
        </div>
        ${root.SCTMG_ATTACK_WORKFLOW?.renderVolleyExplanation(activeStep) || ''}
      `;
      return;
    }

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
    const actionVerb = b.isImpact
      ? 'slams in on the Charge with'
      : (b.isAbilityStrike
        ? 'unleashes special ability'
        : (activeStep.phase === 'combat' ? 'strikes in melee with' : 'shoots'));
    const surgePhrase = b.bypassCount > 0
      ? ` ⚡ <strong>${b.bypassCount}</strong> ${b.bypassCount === 1 ? 'hit skips' : 'hits skip'} Armour automatically!`
      : '';
    const rollCountSummary = b.isAbilityStrike && totalRolled === 0
      ? `<strong>${b.hits}</strong> auto ${b.hits === 1 ? 'hit' : 'hits'}`
      : `${totalRolled} dice → <strong>${b.hits}</strong> ${b.hits === 1 ? 'hit' : 'hits'}`;
    const defPhrase = armSaved > 0 || evaSaved > 0
      ? ` ${defName} blocks ${armSaved > 0 ? `<strong>${armSaved}</strong> Armour` : ''}${armSaved > 0 && evaSaved > 0 ? ' + ' : ''}${evaSaved > 0 ? `<strong>${evaSaved}</strong> Evade` : ''}.`
      : '';
    const dmgPhrase = b.outcome.damageDealt > 0
      ? ` → <strong>${b.outcome.damageDealt} damage</strong>${b.outcome.kills > 0 ? ` knocks out <strong>${b.outcome.kills} ${b.outcome.kills === 1 ? 'model' : 'models'}</strong>!` : (b.outcome.shieldBroken ? ` shatters ${defName}'s Plasma Shields!` : ' marks damage on the squad.')}`
      : ` → <strong>0 damage</strong> gets through!`;
    const safeWep = escHtml(activeStep.weaponName);
    const plainNarration = `💬 <strong>${atkName}</strong> ${actionVerb} <em>${safeWep}</em> (${rollCountSummary}).${surgePhrase}${defPhrase}${dmgPhrase}`;

    containerEl.innerHTML = `
      <div class="dice-console-head">
        <span><strong>Step ${stepIdx + 1}/${duel.steps.length}</strong> · Rd ${activeStep.round} · <strong>${atkName}</strong> → <em>${safeWep}</em> <span class="tag-pill">${vfx.label}</span> → <strong>${defName}</strong></span>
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
          <div class="dice-strip">${evaHtml || `<span class="muted">${b.ctx && b.ctx.evadeEligible ? '0 dice reached Evade' : 'Not triggered (Evade only rolls in High Ground, Cover, Hidden, Burrowed, or Ability)'}</span>`}</div>
        </div>
      </div>
      <div class="dice-legend-bar">
        <span><i class="die-dot dot-hit"></i>Hit</span>
        <span><i class="die-dot dot-prec"></i>Precision</span>
        <span><i class="die-dot dot-save"></i>Armour Save</span>
        <span><i class="die-dot dot-tough"></i>Tough</span>
        <span><i class="die-dot dot-evade"></i>Evade</span>
        <span><i class="die-dot dot-fail"></i>Miss / Fail</span>
      </div>
      ${root.SCTMG_ATTACK_WORKFLOW?.renderVolleyExplanation(activeStep) || ''}
    `;
  }

  function ordinalLabel(n) {
    const num = Number(n) || 1;
    const mod100 = num % 100;
    if (mod100 >= 11 && mod100 <= 13) return `${num}th`;
    const mod10 = num % 10;
    if (mod10 === 1) return `${num}st`;
    if (mod10 === 2) return `${num}nd`;
    if (mod10 === 3) return `${num}rd`;
    return `${num}th`;
  }

  function describeStepPhase(step) {
    if (!step) return { icon: '⚔️', label: 'Combat', cls: 'bh-ph-combat' };
    if (step.phase === 'charge') return { icon: '⚡', label: 'Charge Roll', cls: 'bh-ph-charge' };
    if (step.phase === 'impact' || (step.batch && step.batch.isImpact)) return { icon: '💥', label: 'Charge IMPACT', cls: 'bh-ph-impact' };
    if (step.batch && step.batch.isAbilityStrike) return { icon: '✨', label: 'Special Ability', cls: 'bh-ph-ability' };
    if (step.phase === 'combat') return { icon: '🗡️', label: 'Close Combat', cls: 'bh-ph-combat' };
    return { icon: '🎯', label: 'Ranged Assault', cls: 'bh-ph-assault' };
  }

  function formatRollHistoryText(duelObj, uA, uB) {
    const d = duelObj || duel;
    const aU = uA || unitA;
    const bU = uB || unitB;
    if (!d || !Array.isArray(d.steps) || !aU || !bU) return '';
    const lines = [
      `📜 StarCraft TMG Battle & Dice Roll History`,
      `Matchup: ${aU.name} (Unit A) vs ${bU.name} (Unit B) · Mode: ${d.mode || 'duel'} · Start Dist: ${distanceInches}" · First Attacker: Unit ${d.firstStrike || 'A'}`,
      `Turn Sequence: 1st Ranged Assault -> 2nd Charge Roll -> 3rd Charge IMPACT -> 4th Close Combat Melee -> Special Abilities`,
      '',
    ];
    d.steps.forEach((s, idx) => {
      const atk = s.attackerSide === 'A' ? aU.name : bU.name;
      const def = s.defenderSide === 'A' ? aU.name : bU.name;
      const ph = describeStepPhase(s);
      const ord = ordinalLabel(idx + 1);
      if (s.phase === 'charge' && s.chargeInfo) {
        const ci = s.chargeInfo;
        const dTxt = ci.is2D6High ? `2D6[${(ci.diceRolled || []).join(',')}]->${ci.dieUsed}` : `1D6[${ci.dieUsed}]`;
        lines.push(`${ord} [Rd ${s.round} · ${ph.label}] ${atk} -> ${s.weaponName}: SPD ${ci.speed}" + ${dTxt}${ci.bonus ? ` + ${ci.bonus}" Leap` : ''} + 1" ER = ${ci.totalReach}" (${ci.startDist}" -> ${ci.endDist}"${ci.succeeded ? ' ENGAGED!' : ''})`);
        return;
      }
      const b = s.batch || {};
      const out = b.outcome || {};
      const hRolls = (b.hitRolls || []).map((r) => r.val).join(',');
      const aRolls = (b.armorRolls || []).map((r) => r.val).join(',');
      const eRolls = (b.evadeRolls || []).map((r) => r.val).join(',');
      const parts = [];
      if (hRolls) parts.push(`Hit[${hRolls}] -> ${b.hits} hits${b.precisionSaved ? ` (+${b.precisionSaved} Prec)` : ''}`);
      else if (b.hits > 0) parts.push(`${b.hits} auto hits`);
      if (b.bypassCount > 0) parts.push(`Surge/Crit bypassed ${b.bypassCount}`);
      if (aRolls) parts.push(`Armour[${aRolls}] -> ${b.armorSaved || 0} saved${b.toughSaved ? ` (+${b.toughSaved} Tough)` : ''}`);
      if (eRolls) parts.push(`Evade[${eRolls}] -> ${b.evadeSaved || 0} evaded`);
      parts.push(`Result: ${out.damageDealt || 0} DMG, ${out.kills || 0} slain${out.shieldBroken ? ', Shield Broken' : ''}${out.supplyLost > 0 ? `, -${out.supplyLost} Supply` : ''}`);
      lines.push(`${ord} [Rd ${s.round} · ${ph.label}] ${atk} used ${s.weaponName} vs ${def}: ${parts.join(' | ')} (Remaining: ${aU.name} ${s.stateA.modelsAlive}/${s.stateA.modelsMax}m, ${bU.name} ${s.stateB.modelsAlive}/${s.stateB.modelsMax}m)`);
    });
    const winTxt = d.winner === 'A' ? `${aU.name} (Unit A)` : (d.winner === 'B' ? `${bU.name} (Unit B)` : 'Unresolved / Both Surviving');
    lines.push('', `🏆 Outcome: ${winTxt}`);
    return lines.join('\n');
  }

  /**
   * Renders the chronological Step-by-Step Battle Sequence & Dice Roll History Log
   * so beginners clearly see what happened FIRST, what weapon/ability was used, and every die rolled!
   */
  function renderBattleHistory(containerEl, onToast) {
    if (!containerEl || !duel || !unitA || !unitB) return;
    const previousScroll = containerEl.querySelector('.bh-list')?.scrollTop || 0;
    const focusButton = typeof document !== 'undefined' && containerEl.contains?.(document.activeElement)
      ? document.activeElement : null;
    const steps = Array.isArray(duel.steps) ? duel.steps : [];
    const total = steps.length;
    const finished = stepIdx >= total - 1 && total > 0;
    const showingAll = showAllHistorySteps || finished;
    const visibleSteps = showingAll ? steps : (stepIdx >= 0 ? steps.slice(0, stepIdx + 1) : []);

    const fmtCompactDice = (rolls, kind) => {
      if (!rolls || !rolls.length) return '';
      const slice = rolls.slice(0, 14);
      const more = rolls.length > 14 ? `<span class="muted">+${rolls.length - 14}</span>` : '';
      return slice.map((r) => {
        let cls = 'bh-die-miss';
        if (kind === 'hit') cls = r.salvaged ? 'bh-die-prec' : (r.ok ? 'bh-die-hit' : 'bh-die-miss');
        else if (kind === 'armor') cls = r.toughSaved ? 'bh-die-tough' : (r.saved ? 'bh-die-save' : 'bh-die-fail');
        else if (kind === 'evade') cls = r.saved ? 'bh-die-evade' : 'bh-die-fail';
        return `<span class="bh-die ${cls}">${r.val}</span>`;
      }).join('') + more;
    };

    const renderRow = (s, idx) => {
      const atk = s.attackerSide === 'A' ? unitA : unitB;
      const def = s.defenderSide === 'A' ? unitA : unitB;
      const ph = describeStepPhase(s);
      const isCur = idx === stepIdx;
      const isPending = idx > stepIdx;
      const ord = ordinalLabel(idx + 1);

      let rollDetailsHtml = '';
      let outcomeBadge = '';
      if (s.phase === 'charge' && s.chargeInfo) {
        const ci = s.chargeInfo;
        const dieStr = ci.is2D6High
          ? `2D6[${(ci.diceRolled || []).join(',')}]→<strong>${ci.dieUsed}</strong>`
          : `1D6[<strong>${ci.dieUsed}</strong>]`;
        rollDetailsHtml = `
          <span class="bh-chip">🎲 SPD ${ci.speed}" + ${dieStr}${ci.bonus ? ` + ${ci.bonus}" Leap` : ''} + 1" ER = <strong>${ci.totalReach}"</strong></span>
          <span class="bh-chip">📏 ${ci.startDist}" → <strong>${ci.endDist}"</strong></span>
        `;
        outcomeBadge = ci.succeeded
          ? `<span class="bh-outcome bh-out-charge">⚡ ENGAGED (1")</span>`
          : `<span class="bh-outcome bh-out-neutral">💨 Closed to ${ci.endDist}"</span>`;
      } else {
        const b = s.batch || {};
        const out = b.outcome || {};
        const chips = [];
        if (b.hitRolls && b.hitRolls.length) {
          chips.push(`<span class="bh-chip"><strong>1. Hit:</strong> ${fmtCompactDice(b.hitRolls, 'hit')} <em>(${b.hits}/${b.hitRolls.length}${b.precisionSaved ? ` · +${b.precisionSaved} Prec` : ''})</em></span>`);
        } else if (b.hits > 0) {
          chips.push(`<span class="bh-chip"><strong>1. Auto Hits:</strong> <strong>${b.hits}</strong></span>`);
        }
        if (b.bypassCount > 0) {
          const sLbl = b.surgeRoll && b.surgeRoll.matched ? `Surge ${b.surgeRoll.expr}=${b.surgeRoll.rolled}` : 'Crit/Ability';
          chips.push(`<span class="bh-chip bh-chip-surge">⚡ ${escHtml(sLbl)} → <strong>${b.bypassCount}</strong> skip Armour</span>`);
        }
        if (b.armorRolls && b.armorRolls.length) {
          chips.push(`<span class="bh-chip"><strong>2. Armour:</strong> ${fmtCompactDice(b.armorRolls, 'armor')} <em>(${b.armorSaved || 0} saved${b.toughSaved ? ` · +${b.toughSaved} Tough` : ''})</em></span>`);
        }
        if (b.evadeRolls && b.evadeRolls.length) {
          chips.push(`<span class="bh-chip"><strong>3. Evade:</strong> ${fmtCompactDice(b.evadeRolls, 'evade')} <em>(${b.evadeSaved || 0} evaded)</em></span>`);
        }
        rollDetailsHtml = chips.join('');
        outcomeBadge = out.damageDealt > 0
          ? `<span class="bh-outcome ${out.wiped ? 'bh-out-wipe' : 'bh-out-dmg'}">${out.damageDealt} DMG${out.kills > 0 ? ` · ${out.kills} Slain` : ''}${out.shieldBroken ? ' · 💠 Shld Break' : ''}${out.supplyLost > 0 ? ` · -${out.supplyLost} Sup` : ''}${out.wiped ? ' · ☠️ WIPED' : ''}</span>`
          : `<span class="bh-outcome bh-out-neutral">0 DMG (Blocked)</span>`;
      }

      return `
        <button type="button" class="bh-row ${isCur ? 'bh-row-active' : ''} ${isPending ? 'bh-row-pending' : ''}" data-bh-step="${idx}" title="Click to inspect Step ${idx + 1} in the Dice Console &amp; Arena">
          <div class="bh-row-top">
            <div class="bh-row-left">
              <span class="bh-ord">${ord}</span>
              <span class="bh-round">Rd ${s.round}</span>
              <span class="bh-phase-pill ${ph.cls}">${ph.icon} ${ph.label}</span>
              <span class="bh-who"><strong>${escHtml(atk.name)}</strong> <span class="muted">(${s.attackerSide})</span> used <em class="txt-accent">${escHtml(s.weaponName)}</em> → <strong>${escHtml(def.name)}</strong></span>
            </div>
            <div class="bh-row-right">
              ${outcomeBadge}
              <span class="bh-state-mini">${escHtml(unitA.name.split(' ')[0])} ${s.stateA.modelsAlive}/${s.stateA.modelsMax}m · ${escHtml(unitB.name.split(' ')[0])} ${s.stateB.modelsAlive}/${s.stateB.modelsMax}m</span>
            </div>
          </div>
          ${rollDetailsHtml ? `<div class="bh-dice-row">${rollDetailsHtml}</div>` : ''}
        </button>
      `;
    };

    const orderBanner = `
      <div class="bh-order-bar">
        <strong>🧭 What Happens First:</strong>
        <span><b>1st</b> 🎯 Ranged Assault</span> →
        <span><b>2nd</b> ⚡ Charge Roll</span> →
        <span><b>3rd</b> 💥 IMPACT Hits</span> →
        <span><b>4th</b> 🗡️ Close Combat Melee</span> →
        <span><b>5th</b> ✨ Special Abilities</span>
      </div>
    `;

    containerEl.innerHTML = `
      <details class="bh-drawer" ${historyDrawerOpen ? 'open' : ''}>
        <summary class="bh-summary-bar">
          <div class="bh-sum-left">
            <strong>📜 Battle Sequence &amp; Dice Roll History</strong>
            <span class="tag-pill">${stepIdx >= 0 ? `Revealed ${Math.min(total, stepIdx + 1)} / ${total}` : `${total} Ready Step${total === 1 ? '' : 's'}`}</span>
            <span class="muted" style="font-size:11.5px;">Click any step to inspect its exact dice &amp; battlefield position</span>
          </div>
          <div class="inline-controls bh-sum-actions">
            ${total > 0 ? `<button type="button" class="btn btn-xs ${showingAll ? 'btn-primary' : ''}" id="btnBhToggleAll">${showingAll ? `👁️ Showing All ${total}` : `👁️ Show All ${total} Steps`}</button>` : ''}
            ${total > 0 ? `<button type="button" class="btn btn-xs" id="btnBhCopyLog" title="Copy the complete chronological weapon &amp; dice roll log">📋 Copy Roll Log</button>` : ''}
          </div>
        </summary>
        ${orderBanner}
        ${visibleSteps.length ? `
          <div class="bh-list" id="bhStepsList">
            ${visibleSteps.map((s, idx) => renderRow(s, idx)).join('')}
          </div>
        ` : `
          <div class="bh-empty muted">
            ${total > 0
              ? `Press <strong>▶ Play</strong> or <strong>⏭ Step</strong> above to roll step-by-step in order — or tap <strong>👁️ Show All ${total} Steps</strong> to preview the complete chronological sequence &amp; weapons used.`
              : 'No attacks occurred at this distance/mode. Move units closer or change Combat Mode to generate a roll history.'}
          </div>
        `}
        ${recentDuels.length ? `
          <div class="bh-recent-bar">
            <span class="muted" style="font-size:11px;font-weight:700;">🕘 Recent Battles (${recentDuels.length}):</span>
            ${recentDuels.map((rec, i) => `<button type="button" class="btn btn-xs bh-recent-pill ${rec.duel === duel ? 'active' : ''}" data-bh-recent="${i}" title="Reload this completed battle's full step-by-step dice history">${escHtml(rec.time)} · ${escHtml(rec.summary)}</button>`).join('')}
            <button type="button" class="btn btn-xs" id="btnBhClearRecent" title="Clear recent battles history">✕ Clear</button>
          </div>
        ` : ''}
      </details>
    `;

    // Bind interactive history controls
    const drawerEl = containerEl.querySelector('.bh-drawer');
    if (drawerEl) drawerEl.addEventListener('toggle', () => { historyDrawerOpen = Boolean(drawerEl.open); });
    const list = containerEl.querySelector('.bh-list');
    if (list) {
      list.scrollTop = previousScroll;
      const activeRow = list.querySelector('.bh-row-active');
      if (activeRow && drawerEl?.open) {
        const view = list.getBoundingClientRect();
        const row = activeRow.getBoundingClientRect();
        list.scrollTop += row.top < view.top ? row.top - view.top : Math.max(0, row.bottom - view.bottom);
      }
    }
    if (focusButton?.dataset.bhStep != null) {
      containerEl.querySelector(`[data-bh-step="${focusButton.dataset.bhStep}"]`)?.focus({ preventScroll: true });
    } else if (focusButton?.id === 'btnBhToggleAll') {
      containerEl.querySelector('#btnBhToggleAll')?.focus({ preventScroll: true });
    }
    const stopProp = (fn) => (ev) => { ev.preventDefault(); ev.stopPropagation(); fn(); };
    const tgl = containerEl.querySelector('#btnBhToggleAll');
    if (tgl) tgl.addEventListener('click', stopProp(() => {
      showAllHistorySteps = !showAllHistorySteps;
      renderBattleHistory(containerEl, onToast);
    }));
    const cp = containerEl.querySelector('#btnBhCopyLog');
    if (cp) cp.addEventListener('click', stopProp(async () => {
      try {
        await navigator.clipboard.writeText(formatRollHistoryText(duel, unitA, unitB));
        onToast?.('Battle log copied.');
      } catch {
        onToast?.('Could not copy the battle log. Check your browser’s clipboard permission.');
      }
    }));
    containerEl.querySelectorAll('[data-bh-step]').forEach((btn) => btn.addEventListener('click', () => {
      goToStep(Number(btn.dataset.bhStep));
    }));
    containerEl.querySelectorAll('[data-bh-recent]').forEach((btn) => btn.addEventListener('click', () => {
      const rec = recentDuels[Number(btn.dataset.bhRecent)];
      if (!rec) return;
      showAllHistorySteps = true;
      if (onRestoreBattle) {
        onRestoreBattle(rec);
      } else {
        setDistance(rec.distance);
        loadDuel(rec.unitA, rec.unitB, rec.duel, rec.aOpts, rec.bOpts, false, rec.context);
      }
      goToStep(rec.duel.steps.length - 1);
      containerEl.querySelector('.bh-recent-pill.active')?.focus({ preventScroll: true });
      if (onToast) onToast(`🕘 Reloaded battle log: ${rec.unitA.name} vs ${rec.unitB.name}`);
    }));
    const clr = containerEl.querySelector('#btnBhClearRecent');
    if (clr) clr.addEventListener('click', () => {
      recentDuels = [];
      renderBattleHistory(containerEl, onToast);
    });
  }

  let activeVideoRecorder = null;

  function canRecordReplayVideo() {
    return Boolean(
      canvas
      && typeof canvas.captureStream === 'function'
      && typeof MediaRecorder !== 'undefined'
    );
  }

  /**
   * v4.0.0: Captures an animated 30fps WebM video clip of the active HD-2D Arena duel!
   */
  function recordReplayVideo(onStatus, retryEmpty = true) {
    return new Promise((resolve) => {
      if (!canRecordReplayVideo()) {
        resolve({ ok: false, reason: 'Video capture is not supported in this browser — use 🖼️ Card PNG instead.' });
        return;
      }
      if (!duel || !duel.steps || !duel.steps.length) {
        resolve({ ok: false, reason: 'No combat volleys to record in this matchup.' });
        return;
      }
      if (activeVideoRecorder) {
        resolve({ ok: false, reason: 'A battle replay recording is already in progress.' });
        return;
      }
      const mimes = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm'];
      const mimeType = mimes.find((m) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(m)) || '';
      const chunks = [];
      let stream;
      try {
        stream = canvas.captureStream(30);
        activeVideoRecorder = mimeType ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 2500000 }) : new MediaRecorder(stream);
      } catch (err) {
        activeVideoRecorder = null;
        stream?.getTracks().forEach((track) => track.stop());
        resolve({ ok: false, reason: (err && err.message) || 'Could not start canvas video recorder.' });
        return;
      }

      const prevSpeed = speed;
      const recSpeed = duel.steps.length > 8 ? 2 : Math.max(1.5, prevSpeed);
      speed = recSpeed;
      let settled = false;
      let poll = null;
      let tailTimer = null;
      const cleanup = () => {
        if (poll) { clearInterval(poll); poll = null; }
        if (tailTimer) { clearTimeout(tailTimer); tailTimer = null; }
        speed = prevSpeed;
        activeVideoRecorder = null;
        if (stream) stream.getTracks().forEach((t) => { try { t.stop(); } catch { /* ignore */ } });
      };

      activeVideoRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) chunks.push(e.data);
      };
      activeVideoRecorder.onerror = (ev) => {
        if (settled) return;
        settled = true;
        cleanup();
        resolve({ ok: false, reason: (ev && ev.error && ev.error.message) || 'Video recording failed.' });
      };
      activeVideoRecorder.onstop = () => {
        if (settled) return;
        settled = true;
        cleanup();
        const blob = new Blob(chunks, { type: mimeType || 'video/webm' });
        if (!blob.size) {
          // Retry once after the browser has initialized canvas capture.
          resolve(retryEmpty ? recordReplayVideo(onStatus, false) : {
            ok: false, reason: 'The browser did not capture any replay frames.',
          });
          return;
        }
        const safeA = String((unitA && unitA.id) || 'unit_a').replace(/[^a-z0-9_-]/gi, '_');
        const safeB = String((unitB && unitB.id) || 'unit_b').replace(/[^a-z0-9_-]/gi, '_');
        resolve({ ok: true, blob, filename: `sctmg-${safeA}-vs-${safeB}-replay.webm`, size: blob.size });
      };

      if (onStatus) onStatus('recording');
      try {
        activeVideoRecorder.start(100);
      } catch (err) {
        settled = true;
        cleanup();
        resolve({ ok: false, reason: (err && err.message) || 'Could not start canvas video recorder.' });
        return;
      }
      replay();

      // Watch for duel finish (with 14s safety cap) then hold 750ms tail frame
      const startedAt = Date.now();
      poll = setInterval(() => {
        if (settled) { clearInterval(poll); poll = null; return; }
        const done = !playing || !duel || stepIdx >= duel.steps.length - 1 || (Date.now() - startedAt) > 14000;
        if (done) {
          clearInterval(poll);
          poll = null;
          tailTimer = setTimeout(() => {
            if (activeVideoRecorder && activeVideoRecorder.state !== 'inactive') {
              try { activeVideoRecorder.stop(); } catch { /* ignore */ }
            }
          }, 750);
        }
      }, 150);
    });
  }

  return {
    BIOMES,
    classifyWeaponVfx,
    init,
    resize,
    setBiome,
    setSpeed,
    setDistance,
    setCustomPhotos,
    loadDuel,
    togglePlay,
    advanceStep,
    stepOnce,
    goToStep,
    replay,
    skipToEnd,
    getPlaybackState,
    renderWoundsHud,
    renderDiceConsole,
    renderBattleHistory,
    formatRollHistoryText,
    getRecentDuels: () => recentDuels.slice(),
    canRecordReplayVideo,
    recordReplayVideo,
  };
}));
