(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SCTMG_MATCHUP_SHARE = factory();
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const FORMAT = 1;
  const SIMULATOR_VERSION = 1;
  const MODES = ['duel', 'shooting', 'fighting', 'shoot-duel', 'melee-duel', 'both', 'shoot-wipe'];
  const MAX_LINK_DATA = 12000;

  function newSeed() {
    return Math.floor(Math.random() * 0x100000000);
  }

  // Mulberry32. Keep this stream stable for links produced by this simulation version.
  function createRandom(seed) {
    let state = seed >>> 0;
    return () => {
      state = (state + 0x6D2B79F5) >>> 0;
      let draw = Math.imul(state ^ (state >>> 15), 1 | state);
      draw ^= draw + Math.imul(draw ^ (draw >>> 7), 61 | draw);
      return ((draw ^ (draw >>> 14)) >>> 0) / 0x100000000;
    };
  }

  function nonDefaults(values, defaults) {
    return Object.fromEntries(Object.keys(defaults)
      .filter((key) => values[key] !== undefined && JSON.stringify(values[key]) !== JSON.stringify(defaults[key]))
      .map((key) => [key, values[key]]));
  }

  function encode(state, defaults, defaultRules, dataVersions) {
    const record = {
      v: FORMAT,
      sim: SIMULATOR_VERSION,
      versions: dataVersions,
      seed: state.rollSeed,
      a: state.unitAId,
      b: state.unitBId,
      mode: state.combatMode,
      distance: state.distance,
      first: state.firstStrike,
      templateHits: state.templateHits,
      aOpts: nonDefaults(state.aOpts, defaults),
      bOpts: nonDefaults(state.bOpts, defaults),
      overrides: nonDefaults(state.overrides, defaultRules),
    };
    const bytes = new TextEncoder().encode(JSON.stringify(record));
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }

  function decode(code, units, defaults, defaultRules) {
    if (!code || code.length > MAX_LINK_DATA || !/^[\w-]+$/.test(code)) return null;
    let record;
    try {
      const bytes = Uint8Array.from(atob(code.replace(/-/g, '+').replace(/_/g, '/')), (char) => char.charCodeAt(0));
      record = JSON.parse(new TextDecoder().decode(bytes));
    } catch {
      return null;
    }
    if (!record || record.v !== FORMAT || !Number.isInteger(record.sim)
        || !MODES.includes(record.mode) || !Number.isInteger(record.seed)
        || record.seed < 0 || record.seed > 0xffffffff
        || !Number.isFinite(record.distance) || record.distance < 1 || record.distance > 24
        || !Number.isInteger(record.templateHits) || record.templateHits < 1 || record.templateHits > 18
        || !['A', 'B'].includes(record.first)) return null;

    const unitA = units.find((unit) => unit.id === record.a);
    const unitB = units.find((unit) => unit.id === record.b);
    if (!unitA || !unitB) return null;

    const sanitizeOptions = (values, unit) => {
      const safe = { ...defaults };
      if (!values || typeof values !== 'object') return safe;
      for (const [key, def] of Object.entries(defaults)) {
        const val = values[key];
        if (typeof def === 'boolean' && typeof val === 'boolean') safe[key] = val;
        if (typeof def === 'number' && Number.isInteger(val) && Math.abs(val) <= 36) safe[key] = val;
        if (Array.isArray(def) && Array.isArray(val)) {
          safe[key] = val.filter((item) => typeof item === 'string' && item.length <= 200).slice(0, 60);
        }
      }
      if (values.size === 'large' && unit.large) safe.size = 'large';
      if (typeof values.selectedPrimaryWeapon === 'string' && values.selectedPrimaryWeapon.length <= 200) {
        safe.selectedPrimaryWeapon = values.selectedPrimaryWeapon;
      }
      const max = (safe.size === 'large' ? unit.large : unit.small)?.models || 1;
      if (Number.isInteger(values.modelsAlive) && values.modelsAlive >= 1 && values.modelsAlive <= max) {
        safe.modelsAlive = values.modelsAlive;
      }
      return safe;
    };

    const overrides = { ...defaultRules };
    for (const [key, def] of Object.entries(defaultRules)) {
      const val = record.overrides?.[key];
      if (typeof def === 'boolean' && typeof val === 'boolean') overrides[key] = val;
      if (typeof def === 'number' && Number.isInteger(val) && val >= 2 && val <= 6) overrides[key] = val;
    }
    if (overrides.minTargetNumber > overrides.maxTargetNumber) {
      overrides.minTargetNumber = defaultRules.minTargetNumber;
      overrides.maxTargetNumber = defaultRules.maxTargetNumber;
    }

    return {
      sim: record.sim,
      versions: record.versions,
      rollSeed: record.seed,
      unitAId: unitA.id,
      unitBId: unitB.id,
      combatMode: record.mode,
      distance: record.distance,
      firstStrike: record.first,
      templateHits: record.templateHits,
      aOpts: sanitizeOptions(record.aOpts, unitA),
      bOpts: sanitizeOptions(record.bOpts, unitB),
      overrides,
    };
  }

  return { SIMULATOR_VERSION, newSeed, createRandom, encode, decode };
}));
