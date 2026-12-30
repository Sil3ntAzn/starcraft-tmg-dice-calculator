/**
 * StarCraft TMG — Zero-Dependency Procedural Web Audio Combat SFX
 * Synthesizes authentic Koprulu Sector weapon & tactical feedback sounds:
 * Terran Gauss Rifle / Siege Tank Cannon, Protoss Psi Blades / Disruptors / Plasma Shields,
 * Zerg Claws / Needle Spines / Acid Impact, Surge Lightning, Dice Clatter & Victory Fanfare.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SCTMG_SFX = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  let ctx = null;
  let enabled = true;
  let volume = 0.55;

  function ensureCtx() {
    if (!enabled || typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!ctx) ctx = new AudioCtx();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    return ctx;
  }

  function playTone(freqStart, freqEnd, dur, type, gainScale, delay) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime + (delay || 0);
    const osc = c.createOscillator();
    const g = c.createGain();
    osc.type = type || 'sawtooth';
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), now + dur);
    }
    const peak = Math.max(0.001, volume * (gainScale || 0.2));
    g.gain.setValueAtTime(peak, now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    osc.connect(g);
    g.connect(c.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  function playNoise(dur, filterFreq, gainScale, delay) {
    const c = ensureCtx();
    if (!c) return;
    const now = c.currentTime + (delay || 0);
    const bufLen = Math.max(1, Math.floor(c.sampleRate * dur));
    const buf = c.createBuffer(1, bufLen, c.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) data[i] = Math.random() * 2 - 1;
    const src = c.createBufferSource();
    src.buffer = buf;
    const flt = c.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(filterFreq || 1200, now);
    const g = c.createGain();
    g.gain.setValueAtTime(Math.max(0.001, volume * (gainScale || 0.18)), now);
    g.gain.exponentialRampToValueAtTime(0.0008, now + dur);
    src.connect(flt);
    flt.connect(g);
    g.connect(c.destination);
    src.start(now);
  }

  function playWeaponVfx(vfxKind, faction, phase) {
    const k = String(vfxKind || '').toLowerCase();
    if (k === 'impact_charge') {
      playNoise(0.2, 380, 0.34, 0);
      playTone(170, 42, 0.24, 'triangle', 0.32, 0);
      playTone(95, 36, 0.22, 'sawtooth', 0.22, 0.04);
      return;
    }
    if (k === 'flamethrower') {
      // Roaring Perdition Flamethrower whoosh + crackle
      playNoise(0.42, 680, 0.28, 0);
      playNoise(0.32, 1650, 0.16, 0.06);
      playTone(135, 78, 0.35, 'sawtooth', 0.14, 0.02);
      return;
    }
    if (k === 'artillery_blast') {
      // Heavy Siege Tank Shock Cannon thump + shockwave rumble
      playTone(165, 32, 0.42, 'sawtooth', 0.38, 0);
      playNoise(0.4, 290, 0.36, 0.03);
      playTone(88, 28, 0.45, 'triangle', 0.28, 0.12);
      return;
    }
    if (k === 'missiles') {
      // Staggered Hellfire rocket launches + blasts
      for (let i = 0; i < 3; i++) {
        playNoise(0.14, 1900 - i * 220, 0.16, i * 0.07);
        playTone(420, 140, 0.13, 'sawtooth', 0.14, i * 0.07 + 0.05);
      }
      playNoise(0.24, 380, 0.26, 0.22);
      return;
    }
    if (k === 'sniper_beam') {
      // High-tech Nova/Ghost lock chirp + crisp electromagnetic rail crack
      playTone(1680, 2240, 0.06, 'sine', 0.14, 0);
      playTone(1120, 190, 0.18, 'sawtooth', 0.26, 0.07);
      playNoise(0.12, 3400, 0.22, 0.07);
      return;
    }
    if (k === 'psionic_storm') {
      // Crackling Khala storm lightning bolts
      for (let i = 0; i < 4; i++) {
        playNoise(0.12, 2600 + i * 380, 0.2, i * 0.075);
        playTone(920 + i * 160, 260, 0.15, 'sawtooth', 0.16, i * 0.075);
      }
      return;
    }
    if (k === 'psi_blade_melee') {
      // Iconic harmonic twin-tone Protoss Psi Blade slash
      playTone(960, 310, 0.17, 'sine', 0.24, 0);
      playTone(1440, 480, 0.16, 'triangle', 0.16, 0.015);
      playTone(640, 240, 0.14, 'sine', 0.16, 0.08);
      return;
    }
    if (k === 'scarab_strike') {
      // Whirring Reaver scarab hum + plasma detonation
      playTone(320, 740, 0.18, 'triangle', 0.16, 0);
      playTone(180, 42, 0.34, 'sawtooth', 0.34, 0.19);
      playNoise(0.32, 460, 0.3, 0.19);
      return;
    }
    if (k === 'plasma_disruptor') {
      // Resonant Stalker / Adept plasma pulse
      playTone(760, 210, 0.2, 'sawtooth', 0.2, 0);
      playTone(1520, 410, 0.18, 'sine', 0.15, 0.025);
      return;
    }
    if (k === 'acid_spit') {
      // Roach bubbling acid splash + sizzle
      playTone(280, 520, 0.11, 'sine', 0.18, 0);
      playNoise(0.24, 3100, 0.2, 0.09);
      playTone(460, 150, 0.14, 'triangle', 0.14, 0.09);
      return;
    }
    if (k === 'needle_spines') {
      // Hydralisk rapid organic spine whip-cracks
      for (let i = 0; i < 3; i++) {
        playNoise(0.06, 2900 - i * 240, 0.17, i * 0.055);
        playTone(540, 190, 0.07, 'triangle', 0.15, i * 0.055);
      }
      return;
    }
    if (k === 'claw_pounce') {
      // Zergling savage claw rake
      playNoise(0.14, 1650, 0.25, 0);
      playTone(360, 92, 0.16, 'sawtooth', 0.2, 0.02);
      playNoise(0.1, 2100, 0.18, 0.09);
      return;
    }
    if (k === 'gauss_burst') {
      // Crisp 4-round Terran C-14 Impaler Gauss burst
      for (let i = 0; i < 4; i++) {
        playNoise(0.048, 2350, 0.18, i * 0.052);
        playTone(560 - i * 32, 125, 0.046, 'square', 0.12, i * 0.052);
      }
      return;
    }
    playAttack(faction, phase, false);
  }

  function playWarpIn() {
    playTone(330, 660, 0.16, 'sine', 0.14, 0);
    playTone(660, 990, 0.18, 'triangle', 0.12, 0.06);
  }

  function playAttack(faction, phase, isHeavy) {
    const f = String(faction || 'Terran').toLowerCase();
    if (phase === 'impact') {
      playNoise(0.18, 420, 0.3, 0);
      playTone(160, 45, 0.22, 'triangle', 0.28, 0);
      return;
    }
    if (f === 'terran') {
      if (isHeavy) {
        playTone(140, 38, 0.34, 'sawtooth', 0.35, 0);
        playNoise(0.32, 340, 0.35, 0.02);
      } else if (phase === 'combat') {
        playNoise(0.11, 900, 0.22, 0);
        playTone(220, 90, 0.12, 'square', 0.16, 0);
      } else {
        // C-14 Gauss rifle burst
        for (let i = 0; i < 3; i++) {
          playNoise(0.055, 2200, 0.18, i * 0.06);
          playTone(540 - i * 40, 120, 0.05, 'square', 0.12, i * 0.06);
        }
      }
    } else if (f === 'protoss') {
      if (phase === 'combat') {
        // Psi Blade slash
        playTone(880, 260, 0.16, 'sine', 0.22, 0);
        playTone(1320, 440, 0.14, 'triangle', 0.14, 0.02);
      } else {
        // Particle Disruptor / Psionic lance
        playTone(720, 180, 0.24, 'sawtooth', 0.2, 0);
        playTone(1440, 360, 0.2, 'sine', 0.15, 0.03);
      }
    } else {
      // Zerg spines / claws
      if (phase === 'combat') {
        playNoise(0.14, 1500, 0.24, 0);
        playTone(340, 95, 0.15, 'sawtooth', 0.18, 0.02);
      } else {
        playNoise(0.08, 2800, 0.18, 0);
        playTone(460, 180, 0.12, 'triangle', 0.16, 0.04);
        playNoise(0.08, 2400, 0.15, 0.08);
      }
    }
  }

  function playSurge() {
    playTone(520, 1180, 0.14, 'sawtooth', 0.16, 0);
    playTone(780, 1560, 0.16, 'sine', 0.14, 0.05);
  }

  function playShieldBreak() {
    playTone(980, 210, 0.26, 'sine', 0.22, 0);
    playNoise(0.18, 3200, 0.18, 0.04);
  }

  function playDiceRoll() {
    for (let i = 0; i < 4; i++) {
      playNoise(0.03, 1800 + i * 350, 0.11, i * 0.035);
    }
  }

  function playVictory() {
    const notes = [392, 493.88, 587.33, 783.99];
    notes.forEach((n, i) => playTone(n, n, 0.24, 'triangle', 0.18, i * 0.09));
  }

  /**
   * Faction-flavored Koprulu HUD tactical alert cues:
   * - Terran: crisp Adjutant comms chirp
   * - Protoss: crystalline Executor harmonic triad
   * - Zerg: low resonant Overmind organic bio-thrum
   * eventType: 'shield_break' | 'supply_drop' | 'unit_wiped' | 'victory'
   */
  function playTacticalAlert(faction, eventType) {
    const f = String(faction || 'Terran').toLowerCase();
    const ev = String(eventType || 'supply_drop').toLowerCase();
    if (f === 'protoss') {
      if (ev === 'shield_break') {
        playTone(1320, 660, 0.22, 'sine', 0.18, 0.04);
        playTone(990, 440, 0.26, 'triangle', 0.14, 0.08);
      } else if (ev === 'unit_wiped') {
        playTone(784, 392, 0.28, 'sine', 0.18, 0);
        playTone(587.33, 293.66, 0.34, 'triangle', 0.16, 0.12);
      } else {
        playTone(659.25, 987.77, 0.16, 'sine', 0.14, 0);
        playTone(987.77, 1318.5, 0.2, 'triangle', 0.12, 0.08);
      }
      return;
    }
    if (f === 'zerg') {
      if (ev === 'unit_wiped') {
        playTone(128, 52, 0.34, 'sawtooth', 0.22, 0);
        playNoise(0.22, 520, 0.16, 0.04);
      } else {
        playTone(155, 86, 0.22, 'sawtooth', 0.16, 0);
        playTone(230, 112, 0.2, 'triangle', 0.12, 0.07);
      }
      return;
    }
    // Terran Adjutant tactical telemetry chirp
    if (ev === 'unit_wiped') {
      playTone(1046.5, 1046.5, 0.07, 'square', 0.11, 0);
      playTone(783.99, 783.99, 0.07, 'square', 0.11, 0.09);
      playTone(523.25, 523.25, 0.16, 'square', 0.13, 0.18);
    } else {
      playTone(880, 880, 0.06, 'sine', 0.13, 0);
      playTone(1174.66, 1174.66, 0.09, 'sine', 0.13, 0.075);
    }
  }

  function setEnabled(v) { enabled = Boolean(v); }
  function isEnabled() { return enabled; }
  function setVolume(v) { volume = Math.max(0, Math.min(1, Number(v) || 0)); }
  function getVolume() { return volume; }

  return {
    playAttack,
    playWeaponVfx,
    playWarpIn,
    playSurge,
    playShieldBreak,
    playTacticalAlert,
    playDiceRoll,
    playVictory,
    setEnabled,
    isEnabled,
    setVolume,
    getVolume,
  };
}));
