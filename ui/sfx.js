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

  function setEnabled(v) { enabled = Boolean(v); }
  function isEnabled() { return enabled; }
  function setVolume(v) { volume = Math.max(0, Math.min(1, Number(v) || 0)); }
  function getVolume() { return volume; }

  return {
    playAttack,
    playSurge,
    playShieldBreak,
    playDiceRoll,
    playVictory,
    setEnabled,
    isEnabled,
    setVolume,
    getVolume,
  };
}));
