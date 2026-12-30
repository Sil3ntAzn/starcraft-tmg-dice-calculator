/**
 * StarCraft TMG — 60 FPS HD-2D Koprulu Battlefield Arena + Segmented HP/Shield/Supply HUD + Three-Pool Dice Console
 * Renders animated tactical skirmishes across 4 Koprulu Biomes:
 *   - Mar Sara Badlands, Char Volcanic Wastes, Aiur Golden Ruins, Korhal Orbital Platform
 * Draws faction-distinct silhouettes & custom painted mini photos, glowing Protoss Shield domes,
 * Siege Mode artillery shells, Gauss rifle tracers, Psi Blade slashes, Zerg Spine volleys,
 * Surge lightning bypass arcs, and step-by-step Three-Pool dice roll playback!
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
    Terran: { main: '#38bdf8', dark: '#0369a1', glow: 'rgba(56,189,248,0.55)', bolt: '#7dd3fc' },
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
  let floatTexts = [];
  let shake = 0;
  let flashAlpha = 0;
  let photoCache = {};
  let onStepChange = null;
  let lastTs = 0;

  function setCustomPhotos(map) {
    photoCache = {};
    for (const [uid, dataUrl] of Object.entries(map || {})) {
      if (!dataUrl) continue;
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

  function setBiome(key) {
    if (BIOMES[key]) biomeKey = key;
  }

  function setSpeed(sp) {
    speed = Math.max(1, Math.min(4, Number(sp) || 1));
  }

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
    floatTexts = [];
    playing = Boolean(autoPlay);
    if (onStepChange) onStepChange(getPlaybackState());
  }

  function getCurrentStates() {
    if (!duel) return { stateA: null, stateB: null, activeStep: null };
    if (stepIdx < 0) return { stateA: duel.initialA, stateB: duel.initialB, activeStep: null };
    const idx = Math.min(stepIdx, duel.steps.length - 1);
    const st = duel.steps[idx];
    return {
      stateA: st ? st.stateA : duel.finalA,
      stateB: st ? st.stateB : duel.finalB,
      activeStep: st || null,
    };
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

  function triggerStepVfx(step) {
    if (!canvas || !step) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const W = canvas.width / dpr;
    const H = canvas.height / dpr;
    const isA = step.attackerSide === 'A';
    const sx = isA ? W * 0.24 : W * 0.76;
    const tx = isA ? W * 0.76 : W * 0.24;
    const sy = H * 0.62;
    const ty = H * 0.62;
    const atkUnit = isA ? unitA : unitB;
    const fac = (atkUnit && atkUnit.faction) || 'Terran';
    const fc = FACTION_COLORS[fac] || FACTION_COLORS.Terran;
    const isHeavy = (atkUnit && atkUnit.stats && atkUnit.stats.hp >= 10) || /cannon|tank|disruptor|mortar/i.test(step.weaponName || '');

    if (root.SCTMG_SFX) {
      root.SCTMG_SFX.playAttack(fac, step.phase, isHeavy);
      if (step.batch && step.batch.bypassCount > 0) root.SCTMG_SFX.playSurge();
      if (step.batch && step.batch.outcome && step.batch.outcome.shieldBroken) root.SCTMG_SFX.playShieldBreak();
    }

    const boltCount = Math.min(12, Math.max(2, Math.ceil((step.batch.hits || 2) / 2)));
    for (let i = 0; i < boltCount; i++) {
      projectiles.push({
        x: sx + (Math.random() - 0.5) * 35,
        y: sy + (Math.random() - 0.5) * 30,
        tx: tx + (Math.random() - 0.5) * 45,
        ty: ty + (Math.random() - 0.5) * 34,
        progress: -i * 0.08,
        color: step.batch.bypassCount > 0 && i === 0 ? '#facc15' : fc.bolt,
        isSurge: step.batch.bypassCount > 0 && i === 0,
        isMelee: step.phase === 'combat' || step.phase === 'impact',
      });
    }

    const dmg = (step.batch && step.batch.outcome && step.batch.outcome.damageDealt) || 0;
    const kills = (step.batch && step.batch.outcome && step.batch.outcome.kills) || 0;
    if (dmg > 0) {
      shake = Math.min(10, 3 + dmg * 0.5);
      for (let i = 0; i < Math.min(28, 8 + dmg * 2); i++) {
        const ang = Math.random() * Math.PI * 2;
        const spd = 40 + Math.random() * 140;
        particles.push({
          x: tx + (Math.random() - 0.5) * 30,
          y: ty + (Math.random() - 0.5) * 25,
          vx: Math.cos(ang) * spd,
          vy: Math.sin(ang) * spd - 40,
          life: 0.7 + Math.random() * 0.4,
          maxLife: 1.1,
          color: step.batch.outcome.shieldBroken ? '#38bdf8' : (kills > 0 ? '#fb7185' : '#facc15'),
          size: 2.5 + Math.random() * 3.5,
        });
      }
      floatTexts.push({
        x: tx,
        y: ty - 38,
        text: kills > 0 ? `-${dmg} DMG · ${kills} SLAIN!` : `-${dmg} DMG`,
        color: kills > 0 ? '#fb7185' : '#fbbf24',
        life: 1.35,
      });
      if (step.batch.bypassCount > 0) {
        floatTexts.push({
          x: (sx + tx) * 0.5,
          y: sy - 58,
          text: `⚡ SURGE/CRIT ×${step.batch.bypassCount}`,
          color: '#facc15',
          life: 1.25,
        });
      }
      if (step.batch.outcome.shieldBroken) {
        floatTexts.push({
          x: tx,
          y: ty - 62,
          text: '💠 SHIELD BROKEN!',
          color: '#38bdf8',
          life: 1.3,
        });
      }
    } else {
      floatTexts.push({
        x: tx,
        y: ty - 34,
        text: 'SAVED / EVADED',
        color: '#60a5fa',
        life: 1.0,
      });
    }
    flashAlpha = 0.16;
  }

  function advanceStep() {
    if (!duel || !duel.steps.length) {
      playing = false;
      return;
    }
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
    if (stepIdx >= duel.steps.length - 1) {
      stepIdx = -1;
      stepTimer = 0;
    }
    playing = !playing;
    if (playing && stepIdx < 0) advanceStep();
    if (onStepChange) onStepChange(getPlaybackState());
  }

  function replay() {
    if (!duel) return;
    stepIdx = -1;
    stepTimer = 0;
    playing = true;
    advanceStep();
  }

  function skipToEnd() {
    if (!duel) return;
    playing = false;
    stepIdx = duel.steps.length - 1;
    if (stepIdx >= 0) triggerStepVfx(duel.steps[stepIdx]);
    if (onStepChange) onStepChange(getPlaybackState());
  }

  function drawUnitModel(c, x, y, unit, side, isFirstModel, shielded, opts, time) {
    const fc = FACTION_COLORS[(unit && unit.faction) || 'Terran'] || FACTION_COLORS.Terran;
    const hp = (unit && unit.stats && unit.stats.hp) || 2;
    const sizeStat = (unit && unit.stats && unit.stats.size) || 2;
    const isMech = (unit && unit.tags || []).some((t) => /armoured|mechanical/i.test(t));
    const isFlying = (unit && unit.tags || []).some((t) => /flying/i.test(t));
    const isHero = unit && unit.unitType === 'Hero';
    const scale = Math.min(1.85, Math.max(0.75, 0.72 + (sizeStat * 0.18) + (hp >= 10 ? 0.45 : (hp >= 4 ? 0.18 : 0))));
    const hoverY = isFlying ? -16 + Math.sin(time * 4 + x) * 4 : 0;
    const py = y + hoverY;
    const dir = side === 'A' ? 1 : -1;

    c.save();
    c.translate(x, py);

    // High Ground pedestal indicator
    if (opts && opts.highGround) {
      c.fillStyle = 'rgba(56,189,248,0.18)';
      c.strokeStyle = 'rgba(56,189,248,0.55)';
      c.lineWidth = 1.5;
      c.beginPath();
      c.ellipse(0, 12 * scale, 18 * scale, 7 * scale, 0, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }

    // Shadow base
    c.fillStyle = 'rgba(0,0,0,0.48)';
    c.beginPath();
    c.ellipse(0, 10 * scale - hoverY, 13 * scale, 5 * scale, 0, 0, Math.PI * 2);
    c.fill();

    // Base ring
    c.strokeStyle = fc.main;
    c.lineWidth = isHero ? 2.2 : 1.4;
    c.beginPath();
    c.ellipse(0, 9 * scale - hoverY, 12 * scale, 4.5 * scale, 0, 0, Math.PI * 2);
    c.stroke();

    if (opts && (opts.hidden || opts.burrowed)) {
      c.globalAlpha = 0.45;
    }

    // Custom user-uploaded miniature photo if available!
    const customImg = unit && photoCache[unit.id];
    if (customImg && customImg.complete && customImg.naturalWidth > 0) {
      const sz = 36 * scale;
      c.save();
      c.beginPath();
      c.arc(0, -8 * scale, sz * 0.5, 0, Math.PI * 2);
      c.clip();
      c.drawImage(customImg, -sz * 0.5, -8 * scale - sz * 0.5, sz, sz);
      c.restore();
      c.strokeStyle = fc.main;
      c.lineWidth = 2;
      c.beginPath();
      c.arc(0, -8 * scale, sz * 0.5, 0, Math.PI * 2);
      c.stroke();
    } else if (isMech && hp >= 10) {
      // Heavy Tank / Immortal / Goliath Walker
      c.fillStyle = fc.dark;
      c.strokeStyle = fc.main;
      c.lineWidth = 2;
      c.beginPath();
      c.roundRect(-17 * scale, -10 * scale, 34 * scale, 16 * scale, 4);
      c.fill();
      c.stroke();
      // Turret + Cannon Barrel
      c.fillStyle = fc.main;
      c.beginPath();
      c.arc(0, -10 * scale, 9 * scale, 0, Math.PI * 2);
      c.fill();
      c.strokeStyle = '#e2e8f0';
      c.lineWidth = 3.2 * scale;
      c.beginPath();
      c.moveTo(0, -11 * scale);
      c.lineTo(dir * (opts && opts.siegeMode ? 26 : 19) * scale, (opts && opts.siegeMode ? -19 : -12) * scale);
      c.stroke();
    } else if ((unit && unit.faction) === 'Zerg') {
      // Zerg organic chitinous silhouette
      c.fillStyle = fc.dark;
      c.strokeStyle = fc.main;
      c.lineWidth = 1.6;
      c.beginPath();
      c.ellipse(0, -4 * scale, 10 * scale, 7 * scale, dir * -0.2, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      // Scything talons / crest
      c.strokeStyle = '#e9d5ff';
      c.lineWidth = 2 * scale;
      c.beginPath();
      c.moveTo(dir * 4 * scale, -6 * scale);
      c.lineTo(dir * 13 * scale, -14 * scale);
      c.lineTo(dir * 16 * scale, -4 * scale);
      c.stroke();
      // Glowing bio-eye
      c.fillStyle = '#a3e635';
      c.beginPath();
      c.arc(dir * 6 * scale, -6 * scale, 2 * scale, 0, Math.PI * 2);
      c.fill();
    } else if ((unit && unit.faction) === 'Protoss') {
      // Protoss golden-armored warrior + glowing psi blades
      c.fillStyle = fc.dark;
      c.strokeStyle = fc.main;
      c.lineWidth = 1.8;
      c.beginPath();
      c.moveTo(-7 * scale, 6 * scale);
      c.lineTo(-9 * scale, -10 * scale);
      c.lineTo(0, -18 * scale);
      c.lineTo(9 * scale, -10 * scale);
      c.lineTo(7 * scale, 6 * scale);
      c.closePath();
      c.fill();
      c.stroke();
      // Psi Blade / Disruptor glow
      c.strokeStyle = '#38bdf8';
      c.shadowColor = '#38bdf8';
      c.shadowBlur = 8;
      c.lineWidth = 2.4 * scale;
      c.beginPath();
      c.moveTo(dir * 6 * scale, -5 * scale);
      c.lineTo(dir * 17 * scale, -11 * scale);
      c.stroke();
      c.shadowBlur = 0;
    } else {
      // Terran CMC power armor marine / hero
      c.fillStyle = fc.dark;
      c.strokeStyle = fc.main;
      c.lineWidth = 1.8;
      c.beginPath();
      c.roundRect(-8 * scale, -14 * scale, 16 * scale, 18 * scale, 5);
      c.fill();
      c.stroke();
      // Visor
      c.fillStyle = '#fbbf24';
      c.fillRect(dir > 0 ? 1 * scale : -6 * scale, -11 * scale, 5 * scale, 3 * scale);
      // C-14 Gauss Rifle
      c.strokeStyle = '#cbd5e1';
      c.lineWidth = 2.6 * scale;
      c.beginPath();
      c.moveTo(dir * 2 * scale, -4 * scale);
      c.lineTo(dir * 16 * scale, -5 * scale);
      c.stroke();
    }

    // Hero crown marker
    if (isHero) {
      c.fillStyle = '#facc15';
      c.font = `700 ${Math.round(12 * scale)}px sans-serif`;
      c.textAlign = 'center';
      c.fillText('★', 0, -22 * scale);
    }

    // Protoss Plasma Shield Dome on 1st model when Shielded!
    if (isFirstModel && shielded) {
      c.strokeStyle = 'rgba(56, 189, 248, 0.85)';
      c.fillStyle = 'rgba(56, 189, 248, 0.14)';
      c.lineWidth = 2;
      c.beginPath();
      c.arc(0, -5 * scale, 19 * scale, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }

    c.restore();
  }

  function drawSquad(c, cx, cy, unit, state, side, opts, time) {
    if (!unit || !state) return;
    const alive = Math.max(0, state.modelsAlive || 0);
    const maxM = Math.max(1, state.modelsMax || 1);

    // Draw fallen markers
    const dead = Math.max(0, maxM - alive);
    const cols = maxM <= 2 ? maxM : (maxM <= 6 ? 3 : (maxM <= 12 ? 4 : 6));
    const spacingX = maxM >= 12 ? 22 : (maxM >= 6 ? 30 : 42);
    const spacingY = maxM >= 12 ? 20 : 28;

    for (let i = 0; i < maxM; i++) {
      const row = Math.floor(i / cols);
      const col = i % cols;
      const ox = (col - (cols - 1) / 2) * spacingX;
      const oy = (row - Math.floor((maxM - 1) / cols) / 2) * spacingY;
      const mx = cx + ox;
      const my = cy + oy;
      if (i < dead) {
        c.save();
        c.strokeStyle = 'rgba(248,113,113,0.55)';
        c.lineWidth = 2;
        c.beginPath();
        c.moveTo(mx - 6, my - 4);
        c.lineTo(mx + 6, my + 4);
        c.moveTo(mx + 6, my - 4);
        c.lineTo(mx - 6, my + 4);
        c.stroke();
        c.restore();
      } else {
        const isFirstAlive = i === dead;
        drawUnitModel(c, mx, my, unit, side, isFirstAlive, isFirstAlive && state.shielded, opts, time);
      }
    }
  }

  function renderFrame(dt, timeSec) {
    if (!canvas || !ctx) return;
    const dpr = Math.min(2, (typeof window !== 'undefined' && window.devicePixelRatio) || 1);
    const W = canvas.width / dpr;
    const H = canvas.height / dpr;
    const bm = BIOMES[biomeKey] || BIOMES.marsara;

    ctx.save();
    ctx.scale(dpr, dpr);

    if (shake > 0.1) {
      ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
      shake *= Math.pow(0.05, dt);
    }

    // Sky gradient
    const sky = ctx.createLinearGradient(0, 0, 0, H * 0.45);
    sky.addColorStop(0, bm.skyTop);
    sky.addColorStop(1, bm.skyBot);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H * 0.45);

    // Distant horizon stars / spires
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    for (let i = 0; i < 24; i++) {
      const sx = ((i * 173) % Math.max(1, W));
      const sy = ((i * 47) % Math.max(1, H * 0.34));
      ctx.fillRect(sx, sy, 1.5, 1.5);
    }

    // Battlefield Ground plane
    const grd = ctx.createLinearGradient(0, H * 0.42, 0, H);
    grd.addColorStop(0, bm.groundTop);
    grd.addColorStop(1, bm.groundBot);
    ctx.fillStyle = grd;
    ctx.fillRect(0, H * 0.42, W, H * 0.58);

    // Tactical Perspective Grid
    ctx.strokeStyle = bm.grid;
    ctx.lineWidth = 1;
    for (let y = H * 0.44; y < H; y += 26) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }
    for (let x = 0; x <= W; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, H * 0.44);
      ctx.lineTo(W * 0.5 + (x - W * 0.5) * 1.45, H);
      ctx.stroke();
    }

    // Mineral Crystal Patches (Left & Right decorative StarCraft backdrop)
    const drawCrystal = (cx, cy, col) => {
      ctx.save();
      ctx.fillStyle = col;
      ctx.globalAlpha = 0.35;
      ctx.beginPath();
      ctx.moveTo(cx, cy - 22);
      ctx.lineTo(cx + 9, cy);
      ctx.lineTo(cx - 9, cy);
      ctx.closePath();
      ctx.fill();
      ctx.beginPath();
      ctx.moveTo(cx + 11, cy - 14);
      ctx.lineTo(cx + 18, cy + 2);
      ctx.lineTo(cx + 4, cy + 2);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    drawCrystal(42, H * 0.46, bm.crystals);
    drawCrystal(W - 54, H * 0.46, bm.crystals);

    // Squads
    const cur = getCurrentStates();
    if (unitA && cur.stateA) {
      drawSquad(ctx, W * 0.24, H * 0.68, unitA, cur.stateA, 'A', aOpts, timeSec);
    }
    if (unitB && cur.stateB) {
      drawSquad(ctx, W * 0.76, H * 0.68, unitB, cur.stateB, 'B', bOpts, timeSec);
    }

    // VS / Round Banner at top center
    ctx.fillStyle = 'rgba(10,16,28,0.78)';
    ctx.strokeStyle = 'rgba(56,189,248,0.35)';
    ctx.lineWidth = 1;
    const bw = 240;
    ctx.beginPath();
    ctx.roundRect(W * 0.5 - bw * 0.5, 10, bw, 28, 14);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#e2e8f0';
    ctx.font = '700 12px system-ui, sans-serif';
    ctx.textAlign = 'center';
    const bannerTxt = cur.activeStep
      ? `ROUND ${cur.activeStep.round} · ${cur.activeStep.phase.toUpperCase()} · ${cur.activeStep.weaponName}`
      : (duel ? `READY · ${duel.steps.length} COMBAT VOLLEYS` : 'KOPRULU TACTICAL ARENA');
    ctx.fillText(bannerTxt.slice(0, 38), W * 0.5, 28);

    // Projectiles
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.progress += dt * (2.6 * speed);
      if (p.progress > 1.05) {
        projectiles.splice(i, 1);
        continue;
      }
      if (p.progress < 0) continue;
      const t = Math.min(1, p.progress);
      const px = p.x + (p.tx - p.x) * t;
      const py = p.y + (p.ty - p.y) * t - Math.sin(t * Math.PI) * (p.isMelee ? 10 : 22);
      const prevT = Math.max(0, t - 0.14);
      const ox = p.x + (p.tx - p.x) * prevT;
      const oy = p.y + (p.ty - p.y) * prevT - Math.sin(prevT * Math.PI) * (p.isMelee ? 10 : 22);

      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.isSurge ? 3.5 : 2.2;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = p.isSurge ? 12 : 6;
      ctx.beginPath();
      ctx.moveTo(ox, oy);
      ctx.lineTo(px, py);
      ctx.stroke();
      ctx.shadowBlur = 0;
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.life -= dt;
      if (pt.life <= 0) {
        particles.splice(i, 1);
        continue;
      }
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 220 * dt;
      ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
      ctx.fillStyle = pt.color;
      ctx.fillRect(pt.x, pt.y, pt.size, pt.size);
    }
    ctx.globalAlpha = 1;

    // Floating combat numbers
    for (let i = floatTexts.length - 1; i >= 0; i--) {
      const ft = floatTexts[i];
      ft.life -= dt;
      if (ft.life <= 0) {
        floatTexts.splice(i, 1);
        continue;
      }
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

  /**
   * Render Segmented HP + Protoss Shield + Dynamic Supply HUD for both squads
   */
  function renderWoundsHud(containerEl) {
    if (!containerEl || !unitA || !unitB || !duel) return;
    const { stateA, stateB } = getCurrentStates();
    const renderSide = (u, st, sideLabel, cls) => {
      const hpPer = (u.stats && u.stats.hp) || 1;
      const totalHpMax = st.modelsMax * hpPer + (st.shieldMax || 0);
      const curHp = st.modelsAlive > 0
        ? Math.max(0, st.modelsAlive * hpPer + (st.remainingShield || 0) - (st.damageMarker || 0))
        : 0;
      const hpPct = totalHpMax > 0 ? Math.round((curHp / totalHpMax) * 100) : 0;
      const shPct = st.shieldMax > 0 ? Math.round(((st.remainingShield || 0) / st.shieldMax) * 100) : 0;

      return `
        <div class="hud-unit-box ${cls}">
          <div class="hud-unit-top">
            <div>
              <span class="hud-side-tag">${sideLabel}</span>
              <strong>${u.name}</strong>
              <span class="faction-pill faction-${u.faction.toLowerCase()}">${u.faction}</span>
            </div>
            <div class="hud-stats-right">
              <span>Models: <strong>${st.modelsAlive}/${st.modelsMax}</strong></span>
              <span>Supply: <strong>${st.supplyCurrent}/${st.supplyMax}</strong></span>
            </div>
          </div>
          <div class="hud-bar-track">
            <div class="hud-bar-fill hp-fill" style="width:${hpPct}%"></div>
          </div>
          ${st.shieldMax > 0 ? `
          <div class="hud-bar-track shield-track" title="Protoss Plasma Shields">
            <div class="hud-bar-fill shield-fill" style="width:${shPct}%"></div>
          </div>` : ''}
          <div class="hud-sub-meta">
            <span>HP: <strong>${curHp}/${totalHpMax}</strong>${st.damageMarker > 0 ? ` (${st.damageMarker} Dmg Marker)` : ''}</span>
            ${st.shieldMax > 0 ? `<span class="shield-badge">${st.shielded ? `💠 Shielded (${st.remainingShield})` : '💠 Shield Broken'}</span>` : ''}
            <span>ARM ${u.stats.armorRaw} · EVA ${u.stats.evadeRaw} · SIZ ${u.stats.sizeRaw}</span>
          </div>
        </div>
      `;
    };
    containerEl.innerHTML = renderSide(unitA, stateA, 'UNIT A', 'hud-a') + renderSide(unitB, stateB, 'UNIT B', 'hud-b');
  }

  /**
   * Render Live Three-Pool Dice Console (Attack Pool -> Surge/Crit -> Armour Pool -> Evade Pool -> Damage/Casualties)
   */
  function renderDiceConsole(containerEl) {
    if (!containerEl || !duel) return;
    const { activeStep } = getCurrentStates();
    if (!activeStep) {
      containerEl.innerHTML = `
        <div class="dice-console-empty">
          Press <strong>▶ Play</strong> or <strong>⏭ Step</strong> to animate the Three-Pool StarCraft TMG combat sequence (Attack Pool → Surge/Crit → Armour Pool → Evade → Damage &amp; Supply Drop).
        </div>
      `;
      return;
    }
    const b = activeStep.batch;
    const atkName = activeStep.attackerSide === 'A' ? unitA.name : unitB.name;
    const defName = activeStep.defenderSide === 'A' ? unitA.name : unitB.name;

    const renderDie = (val, cls, title) => `<span class="die-pip ${cls}" title="${title || ''}">${val}</span>`;
    const hitHtml = (b.hitRolls || []).slice(0, 36).map((r) => renderDie(r.val, r.salvaged ? 'die-prec' : (r.ok ? 'die-hit' : 'die-miss'), r.salvaged ? 'Precision Salvage' : (r.ok ? 'Hit' : 'Miss'))).join('');
    const armHtml = (b.armorRolls || []).slice(0, 36).map((r) => renderDie(r.val, r.toughSaved ? 'die-tough' : (r.saved ? 'die-save' : 'die-fail'), r.toughSaved ? 'Tough Save' : (r.saved ? 'Armour Save' : 'Failed Save'))).join('');
    const evaHtml = (b.evadeRolls || []).slice(0, 36).map((r) => renderDie(r.val, r.saved ? 'die-evade' : 'die-fail', r.saved ? 'Evaded' : 'Failed Evade')).join('');

    const surgeBadge = b.surgeRoll
      ? `<span class="surge-pill ${b.surgeRoll.matched ? 'surge-active' : 'surge-inactive'}">⚡ Surge ${b.surgeRoll.expr}: ${b.surgeRoll.matched ? `Rolled ${b.surgeRoll.rolled} → ${b.bypassCount} bypassed Armour!` : 'Tag Mismatch (Ignored)'}</span>`
      : (b.bypassCount > 0 ? `<span class="surge-pill surge-active">⚡ CRIT HIT → ${b.bypassCount} bypassed Armour!</span>` : '');

    containerEl.innerHTML = `
      <div class="dice-console-head">
        <span><strong>Step ${stepIdx + 1}/${duel.steps.length}</strong> · Rd ${activeStep.round} · <strong>${atkName}</strong> → <em>${activeStep.weaponName}</em> → <strong>${defName}</strong></span>
        <span class="console-outcome-pill">${b.outcome.damageDealt} DMG · ${b.outcome.kills} Slain${b.outcome.supplyLost > 0 ? ` · -${b.outcome.supplyLost} Supply` : ''}</span>
      </div>
      <div class="three-pool-row">
        <div class="pool-box">
          <div class="pool-title">1. Attack Pool (${b.hits}/${(b.hitRolls || []).length} Hits${b.precisionSaved ? ` · +${b.precisionSaved} Precision` : ''})</div>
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
