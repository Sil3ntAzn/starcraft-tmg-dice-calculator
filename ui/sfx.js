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
  let voiceEnabled = false;
  let lastVoiceTs = 0;

  const VOICE_PREF_KEY = 'sctmg_voice_enabled_v1';
  const VOICE_NAMES_KEY = 'sctmg_voice_names_v1';
  const IDB_NAME = 'sctmg_custom_audio_db';
  const IDB_STORE = 'clips';
  const customClipUrls = new Map();
  const customClipMeta = new Map();
  let preferredVoices = {};
  let idbLoaded = false;
  let activeRecorder = null;
  let activeRecSlot = null;

  try {
    if (typeof localStorage !== 'undefined') {
      const vn = localStorage.getItem(VOICE_NAMES_KEY);
      if (vn) preferredVoices = JSON.parse(vn) || {};
    }
  } catch { preferredVoices = {}; }

  function getAvailableSystemVoices() {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return [];
    try {
      const all = window.speechSynthesis.getVoices() || [];
      return all.filter((v) => /^en/i.test(v.lang || 'en')).length
        ? all.filter((v) => /^en/i.test(v.lang || 'en'))
        : all;
    } catch { return []; }
  }

  function pickFactionSystemVoice(faction) {
    const voices = getAvailableSystemVoices();
    if (!voices.length) return null;
    const saved = preferredVoices[faction];
    if (saved) {
      const exact = voices.find((v) => v.name === saved);
      if (exact) return exact;
    }
    const f = String(faction || 'Terran').toLowerCase();
    if (f === 'terran') {
      return voices.find((v) => /zira|samantha|aria|jenny|google us english|female|victoria|karen/i.test(v.name)) || voices[0];
    }
    if (f === 'zerg') {
      return voices.find((v) => /mark|david|guy|daniel|alex|male|george|james/i.test(v.name)) || voices[voices.length - 1] || voices[0];
    }
    // Protoss stately executor
    return voices.find((v) => /daniel|george|david|arthur|alex|uk english male|guy/i.test(v.name)) || voices[0];
  }

  function setPreferredVoice(faction, voiceName) {
    if (!voiceName) delete preferredVoices[faction];
    else preferredVoices[faction] = voiceName;
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(VOICE_NAMES_KEY, JSON.stringify(preferredVoices));
    } catch { /* ignore */ }
  }

  function getPreferredVoice(faction) {
    return preferredVoices[faction] || '';
  }

  function playRaceCommIntro(faction) {
    const f = String(faction || 'Terran').toLowerCase();
    if (f === 'terran') {
      // Tactical Terran Adjutant radio squelch-open chirp + brief static burst
      playNoise(0.045, 3600, 0.14, 0);
      playTone(1320, 1760, 0.055, 'sine', 0.12, 0.02);
      playTone(1760, 1760, 0.045, 'square', 0.07, 0.08);
    } else if (f === 'zerg') {
      // Deep resonant Overmind sub-bass bio-drone + wet organic chitter
      playTone(74, 48, 0.42, 'sawtooth', 0.22, 0);
      playTone(112, 62, 0.36, 'triangle', 0.18, 0.04);
      playNoise(0.18, 620, 0.15, 0.02);
    } else {
      // Crystalline Protoss Khala psionic harmonic shimmer
      playTone(528, 528, 0.32, 'sine', 0.14, 0);
      playTone(792, 792, 0.30, 'triangle', 0.11, 0.045);
      playTone(1056, 1320, 0.26, 'sine', 0.09, 0.09);
    }
  }

  function playRaceCommOutro(faction) {
    const f = String(faction || 'Terran').toLowerCase();
    if (f === 'terran') {
      playNoise(0.038, 3200, 0.11, 0);
      playTone(1180, 880, 0.05, 'sine', 0.09, 0.02);
    } else if (f === 'protoss') {
      playTone(792, 528, 0.2, 'sine', 0.09, 0);
    } else {
      playTone(68, 42, 0.22, 'sawtooth', 0.14, 0);
    }
  }

  function canRecordAudio() {
    return typeof navigator !== 'undefined'
      && Boolean(navigator.mediaDevices && navigator.mediaDevices.getUserMedia)
      && typeof MediaRecorder !== 'undefined';
  }

  function isRecordingSlot(faction, eventKey) {
    if (!activeRecSlot) return false;
    if (!faction) return true;
    return activeRecSlot === slotKey(faction, eventKey);
  }

  async function startRecordingSlot(faction, eventKey, onDone) {
    if (!canRecordAudio()) return { ok: false, reason: 'Microphone recording is not supported in this browser.' };
    if (activeRecorder) stopRecordingSlot();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks = [];
      const rec = new MediaRecorder(stream);
      const sk = slotKey(faction, eventKey);
      activeRecorder = rec;
      activeRecSlot = sk;
      rec.ondataavailable = (e) => { if (e.data && e.data.size > 0) chunks.push(e.data); };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const mime = rec.mimeType || 'audio/webm';
        const blob = new Blob(chunks, { type: mime });
        blob.name = `${faction}_${eventKey}_recorded.webm`;
        activeRecorder = null;
        activeRecSlot = null;
        if (blob.size > 200) {
          await saveCustomVoiceClip(faction, eventKey, blob);
          setVoiceEnabled(true);
          if (onDone) onDone({ ok: true, slot: sk, size: blob.size });
        } else if (onDone) {
          onDone({ ok: false, reason: 'Recording too short.' });
        }
      };
      rec.start();
      // Auto-stop after 8 seconds so clips stay snappy
      setTimeout(() => { if (activeRecorder === rec && rec.state === 'recording') rec.stop(); }, 8000);
      return { ok: true, slot: sk };
    } catch (err) {
      activeRecorder = null;
      activeRecSlot = null;
      return { ok: false, reason: (err && err.message) || 'Microphone permission denied.' };
    }
  }

  function stopRecordingSlot() {
    if (activeRecorder && activeRecorder.state === 'recording') {
      try { activeRecorder.stop(); } catch { /* ignore */ }
    }
  }

  const VOICE_EVENTS = [
    { key: 'battle_start', label: 'Battle Start / Ready', icon: '⚔️' },
    { key: 'deploy', label: 'Deploy / Warp-In', icon: '🚀' },
    { key: 'shield_break', label: 'Shields Depleted', icon: '💠' },
    { key: 'over_supply', label: 'Supply Limit / Pylons / Overlords', icon: '📦' },
    { key: 'unit_wiped', label: 'Squad Eliminated', icon: '☠️' },
    { key: 'victory', label: 'Victory Achieved', icon: '🏆' },
  ];

  const VOICE_LINES = {
    Terran: {
      voiceName: 'Terran Adjutant',
      pitch: 1.15,
      rate: 1.06,
      lines: {
        battle_start: 'Weapons hot. Engaging hostile forces.',
        deploy: 'Unit ready.',
        shield_break: 'Target shields neutralized.',
        over_supply: 'Additional supply depots required.',
        unit_wiped: 'Unit lost.',
        victory: 'Mission accomplished, Commander.',
      },
    },
    Zerg: {
      voiceName: 'Zerg Overmind',
      pitch: 0.52,
      rate: 0.86,
      lines: {
        battle_start: 'Awaken the Swarm. Consume all.',
        deploy: 'Evolution complete.',
        shield_break: 'Their barriers shatter.',
        over_supply: 'Spawn more Overlords.',
        unit_wiped: 'Our forces are under attack.',
        victory: 'The Swarm is victorious.',
      },
    },
    Protoss: {
      voiceName: 'Protoss Executor',
      pitch: 0.82,
      rate: 0.93,
      lines: {
        battle_start: 'En Taro Adun. Engage the enemy.',
        deploy: 'Warp in complete.',
        shield_break: 'Plasma shields depleted.',
        over_supply: 'You must construct additional Pylons.',
        unit_wiped: 'A warrior has fallen.',
        victory: 'Victory for Aiur.',
      },
    },
  };

  try {
    if (typeof localStorage !== 'undefined' && localStorage.getItem(VOICE_PREF_KEY) === '1') {
      voiceEnabled = true;
    }
  } catch { /* ignore */ }

  function slotKey(faction, eventKey) {
    const f = ['Terran', 'Zerg', 'Protoss'].find((x) => x.toLowerCase() === String(faction || '').toLowerCase()) || 'Terran';
    return `${f}::${String(eventKey || 'battle_start').toLowerCase()}`;
  }

  function matchFilenameToSlot(filename) {
    const s = String(filename || '').toLowerCase();
    let fac = null;
    if (/terran|adjutant|marine|depot|raynor|scv|siege/.test(s)) fac = 'Terran';
    else if (/zerg|overmind|overlord|kerrigan|swarm|creep|evo/.test(s)) fac = 'Zerg';
    else if (/protoss|executor|aldaris|pylon|zealot|aiur|warp|shield|artanis/.test(s)) fac = 'Protoss';

    let ev = null;
    if (/pylon|overlord|depot|supply/.test(s)) ev = 'over_supply';
    else if (/shield|barrier/.test(s)) ev = 'shield_break';
    else if (/vict|win|accomplish|glory/.test(s)) ev = 'victory';
    else if (/wiped|lost|death|die|fallen|attack|under/.test(s)) ev = 'unit_wiped';
    else if (/deploy|ready|warp|evo|complete|birth/.test(s)) ev = 'deploy';
    else if (/start|engage|battle|launch|awaken|hot/.test(s)) ev = 'battle_start';

    if (!fac && ev === 'over_supply') {
      if (/pylon/.test(s)) fac = 'Protoss';
      else if (/overlord/.test(s)) fac = 'Zerg';
      else fac = 'Terran';
    }
    return (fac && ev) ? { faction: fac, eventKey: ev, slot: `${fac}::${ev}` } : null;
  }

  function openAudioDb() {
    return new Promise((resolve, reject) => {
      if (typeof indexedDB === 'undefined') { resolve(null); return; }
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) db.createObjectStore(IDB_STORE, { keyPath: 'slot' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function loadCustomVoicePack() {
    if (idbLoaded) return listCustomVoiceSlots();
    try {
      const db = await openAudioDb();
      if (!db) return [];
      const rows = await new Promise((resolve) => {
        const tx = db.transaction(IDB_STORE, 'readonly');
        const req = tx.objectStore(IDB_STORE).getAll();
        req.onsuccess = () => resolve(req.result || []);
        req.onerror = () => resolve([]);
      });
      for (const row of rows) {
        if (row && row.slot && row.blob) {
          if (typeof URL !== 'undefined' && URL.createObjectURL) {
            customClipUrls.set(row.slot, URL.createObjectURL(row.blob));
          }
          customClipMeta.set(row.slot, { fileName: row.fileName || 'custom.audio', size: row.size || 0 });
        }
      }
      idbLoaded = true;
    } catch { /* ignore */ }
    return listCustomVoiceSlots();
  }

  async function saveCustomVoiceClip(faction, eventKey, file) {
    if (!file) return null;
    const sk = slotKey(faction, eventKey);
    const meta = { fileName: file.name || 'clip.mp3', size: file.size || 0 };
    try {
      const db = await openAudioDb();
      if (db) {
        await new Promise((resolve, reject) => {
          const tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).put({ slot: sk, fileName: meta.fileName, size: meta.size, blob: file });
          tx.oncomplete = () => resolve();
          tx.onerror = () => reject(tx.error);
        });
      }
      const prev = customClipUrls.get(sk);
      if (prev && typeof URL !== 'undefined' && URL.revokeObjectURL) URL.revokeObjectURL(prev);
      if (typeof URL !== 'undefined' && URL.createObjectURL) {
        customClipUrls.set(sk, URL.createObjectURL(file));
      }
      customClipMeta.set(sk, meta);
      return { slot: sk, ...meta };
    } catch {
      return null;
    }
  }

  async function deleteCustomVoiceClip(faction, eventKey) {
    const sk = slotKey(faction, eventKey);
    try {
      const db = await openAudioDb();
      if (db) {
        await new Promise((resolve) => {
          const tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).delete(sk);
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
      }
    } catch { /* ignore */ }
    const prev = customClipUrls.get(sk);
    if (prev && typeof URL !== 'undefined' && URL.revokeObjectURL) URL.revokeObjectURL(prev);
    customClipUrls.delete(sk);
    customClipMeta.delete(sk);
  }

  async function clearCustomVoicePack() {
    for (const url of customClipUrls.values()) {
      if (typeof URL !== 'undefined' && URL.revokeObjectURL) URL.revokeObjectURL(url);
    }
    customClipUrls.clear();
    customClipMeta.clear();
    try {
      const db = await openAudioDb();
      if (db) {
        await new Promise((resolve) => {
          const tx = db.transaction(IDB_STORE, 'readwrite');
          tx.objectStore(IDB_STORE).clear();
          tx.oncomplete = () => resolve();
          tx.onerror = () => resolve();
        });
      }
    } catch { /* ignore */ }
  }

  function listCustomVoiceSlots() {
    const out = {};
    for (const [k, v] of customClipMeta.entries()) out[k] = { ...v };
    return out;
  }

  function speakRaceVoice(faction, eventKey, forcePlay) {
    if (!forcePlay && (!enabled || !voiceEnabled)) return false;
    const now = Date.now();
    if (!forcePlay && (now - lastVoiceTs) < 1300) return false;
    lastVoiceTs = now;

    const sk = slotKey(faction, eventKey);
    const customUrl = customClipUrls.get(sk);
    if (customUrl && typeof Audio !== 'undefined') {
      try {
        const audio = new Audio(customUrl);
        audio.volume = Math.max(0.05, Math.min(1, volume));
        audio.play().catch(() => {});
        return true;
      } catch { /* fall through */ }
    }

    // Built-in offline Web Speech API Race Announcer with sci-fi faction comms backdrop!
    const facKey = sk.split('::')[0];
    const evKey = sk.split('::')[1];
    const profile = VOICE_LINES[facKey] || VOICE_LINES.Terran;
    const line = (profile.lines && profile.lines[evKey]) || profile.lines.battle_start;
    playRaceCommIntro(facKey);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && typeof SpeechSynthesisUtterance !== 'undefined') {
      try {
        window.speechSynthesis.cancel();
        const utt = new SpeechSynthesisUtterance(line);
        const sysVoice = pickFactionSystemVoice(facKey);
        if (sysVoice) utt.voice = sysVoice;
        utt.pitch = profile.pitch;
        utt.rate = profile.rate;
        utt.volume = Math.max(0.1, Math.min(1, volume));
        utt.onend = () => playRaceCommOutro(facKey);
        window.speechSynthesis.speak(utt);
        return true;
      } catch { /* ignore */ }
    }
    return false;
  }

  function setVoiceEnabled(v) {
    voiceEnabled = Boolean(v);
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(VOICE_PREF_KEY, voiceEnabled ? '1' : '0'); } catch { /* ignore */ }
  }
  function isVoiceEnabled() { return voiceEnabled; }

  if (typeof window !== 'undefined') {
    setTimeout(() => { loadCustomVoicePack().catch(() => {}); }, 250);
  }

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
    const mappedVoiceEv = ev === 'supply_drop' ? 'over_supply' : ev;
    if (voiceEnabled) {
      const spoke = speakRaceVoice(faction, mappedVoiceEv, false);
      if (spoke && customClipUrls.has(slotKey(faction, mappedVoiceEv))) return;
    }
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
    VOICE_EVENTS,
    VOICE_LINES,
    slotKey,
    matchFilenameToSlot,
    loadCustomVoicePack,
    saveCustomVoiceClip,
    deleteCustomVoiceClip,
    clearCustomVoicePack,
    listCustomVoiceSlots,
    speakRaceVoice,
    playRaceCommIntro,
    playRaceCommOutro,
    getAvailableSystemVoices,
    setPreferredVoice,
    getPreferredVoice,
    canRecordAudio,
    isRecordingSlot,
    startRecordingSlot,
    stopRecordingSlot,
    setVoiceEnabled,
    isVoiceEnabled,
  };
}));
