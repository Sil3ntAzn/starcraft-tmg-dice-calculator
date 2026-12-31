(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SCTMG_UNIT_REFERENCES = factory();
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const DOWNLOADS = 'https://starcraft-tmg.com/files/downloads/';
  const COST_TABLE = `${DOWNLOADS}StarCraft-TMG-Cost-Table-11.2026_EN.pdf`;
  const SHOP = 'https://archon-studio.com/shop/products/starcraft-tabletop-miniatures-game/';
  const BLOG = 'https://archon-studio.com/blog/starcraft-tmg/';
  const ARCHON_ROSTER = 'https://sc.starcraft-tmg.com/';

  // Unit IDs from the synced roster. Published sheets collect several units per wave.
  const SHEETS = {
    Terran: [
      ['jim_raynor', 'marine', 'raynor_s_raider__marine_', 'medic', 'marauder', 'goliath'],
      ['siege_tank'],
      ['nova_assault_mode', 'nova_stealth_mode', 'raven', 'auto_turret', 'holo_decoy', 'sabotage_drone', 'spec_ops_marauder__marauder_'],
      ['firebat'],
    ],
    Protoss: [
      ['artanis', 'pylon', 'zeratul', 'zealot', 'praetor_guard__zealot_', 'adept', 'sentry', 'stalker'],
      ['immortal', 'nerazim_watchers__adept_'],
      ['tassadar', 'high_templar', 'twilight_templar__high_templar_'],
      ['alarak', 'tal_darim_pylon', 'slayer__stalker_', 'reaver', 'scarab', 'phasing_scarab', 'solarite_scarab'],
    ],
    Zerg: [
      ['kerrigan', 'omega_worm', 'zergling', 'swarmling__zergling_', 'raptor__zergling_', 'kerrigan_swarm_raptor__zergling_', 'roach', 'corpser__roach_', 'vile__roach_', 'roachling', 'queen', 'hydralisk'],
      ['ravager'],
      ['zagara', 'defiler', 'bile_launcher', 'vileling__zergling_'],
      ['stukov', 'infested_marine', 'infested_trooper', 'infested_goliath', 'infested_siege_tank', 'infested_missile_turret'],
    ],
  };

  const CARD_PAGES = {
    marine: 1, marauder: 2, medic: 3, jim_raynor: 4, goliath: 7, siege_tank: 1, holo_decoy: 3,
    adept: 1, artanis: 2, praetor_guard__zealot_: 3, pylon: 4, sentry: 5, stalker: 6, zealot: 7,
    immortal: 1, nerazim_watchers__adept_: 3, twilight_templar__high_templar_: 2,
    hydralisk: 1, kerrigan: 2, omega_worm: 3, queen: 5, zergling: 10, ravager: 1,
    defiler: 2, vileling__zergling_: 3, bile_launcher: 4,
  };

  const NOVA = `${SHOP}starcraft-nova-terra`;
  const RAVEN = `${SHOP}starcraft-raven`;
  const PURIFICATION = `${SHOP}starcraft-two-player-starter-set-purification`;
  const ZERG_WAVE_3 = `${BLOG}starcraft-tmg-wave-3-zerg-defiler-zagara-bile-launcher`;
  const TEMPLAR_WAVE_3 = 'https://starcraft-tmg.com/news/rules/protoss-tassadar-high-templar-wave-3';

  const FIGURES = {
    jim_raynor: `${COST_TABLE}#page=2`,
    marine: `${SHOP}starcraft-marine`,
    raynor_s_raider__marine_: `${COST_TABLE}#page=2`,
    medic: `${COST_TABLE}#page=2`,
    marauder: `${SHOP}starcraft-marauder`,
    goliath: `${SHOP}starcraft-goliath`,
    siege_tank: `${SHOP}starcraft-siege-tank-terran-expansion-set`,
    nova_assault_mode: NOVA,
    nova_stealth_mode: NOVA,
    holo_decoy: NOVA,
    sabotage_drone: NOVA,
    raven: RAVEN,
    auto_turret: RAVEN,
    spec_ops_marauder__marauder_: `${COST_TABLE}#page=3`,
    firebat: `${BLOG}everything-you-need-to-know-about-the-starcraft-wave-4-firebat-expansion-set`,
    artanis: `${SHOP}starcraft-artanis-pylon`,
    pylon: `${SHOP}starcraft-artanis-pylon`,
    zeratul: `${COST_TABLE}#page=7`,
    zealot: `${SHOP}starcraft-zealot`,
    praetor_guard__zealot_: `${COST_TABLE}#page=7`,
    adept: `${COST_TABLE}#page=7`,
    nerazim_watchers__adept_: `${COST_TABLE}#page=7`,
    sentry: `${SHOP}starcraft-sentry`,
    stalker: `${SHOP}starcraft-stalker`,
    immortal: `${COST_TABLE}#page=8`,
    tassadar: TEMPLAR_WAVE_3,
    high_templar: TEMPLAR_WAVE_3,
    twilight_templar__high_templar_: `${COST_TABLE}#page=8`,
    alarak: PURIFICATION,
    tal_darim_pylon: PURIFICATION,
    slayer__stalker_: `${COST_TABLE}#page=8`,
    reaver: PURIFICATION,
    scarab: PURIFICATION,
    phasing_scarab: `${BLOG}double-the-action-with-the-new-starcraft-tabletop-miniatures-game-2-player-starter-set`,
    solarite_scarab: `${BLOG}double-the-action-with-the-new-starcraft-tabletop-miniatures-game-2-player-starter-set`,
    kerrigan: `${SHOP}starcraft-kerrigan-omega-worm`,
    omega_worm: `${SHOP}starcraft-kerrigan-omega-worm`,
    zergling: `${COST_TABLE}#page=4`,
    swarmling__zergling_: `${COST_TABLE}#page=4`,
    raptor__zergling_: `${COST_TABLE}#page=4`,
    kerrigan_swarm_raptor__zergling_: `${COST_TABLE}#page=4`,
    roach: `${COST_TABLE}#page=4`,
    corpser__roach_: `${COST_TABLE}#page=4`,
    vile__roach_: `${COST_TABLE}#page=4`,
    roachling: `${DOWNLOADS}StarCraft-Zerg-P2P-Card-Sheets-A4_EN.pdf#page=7`,
    queen: `${COST_TABLE}#page=5`,
    hydralisk: `${SHOP}starcraft-r-hydralisk`,
    ravager: `${COST_TABLE}#page=5`,
    zagara: ZERG_WAVE_3,
    defiler: ZERG_WAVE_3,
    bile_launcher: ZERG_WAVE_3,
    vileling__zergling_: `${COST_TABLE}#page=5`,
    stukov: PURIFICATION,
    infested_marine: PURIFICATION,
    infested_trooper: `${COST_TABLE}#page=6`,
    infested_goliath: PURIFICATION,
    infested_siege_tank: `${BLOG}double-the-action-with-the-new-starcraft-tabletop-miniatures-game-2-player-starter-set`,
    infested_missile_turret: PURIFICATION,
  };

  function getUnitReferences(unit) {
    const { id, faction } = unit;
    const waveIndex = Object.hasOwn(SHEETS, faction) ? SHEETS[faction].findIndex((ids) => ids.includes(id)) : -1;
    const page = Object.hasOwn(CARD_PAGES, id) ? `#page=${CARD_PAGES[id]}` : '';
    const cardSheet = waveIndex >= 0
      ? `${DOWNLOADS}StarCraft-${faction}-P2P${waveIndex === 0 ? '' : `-W${waveIndex + 1}`}-Card-Sheets-A4_EN.pdf${page}`
      : ARCHON_ROSTER;
    const figure = Object.hasOwn(FIGURES, id) ? FIGURES[id] : null;
    return [
      { label: waveIndex >= 0 ? 'Official card sheet' : 'Official unit roster', url: cardSheet },
      ...(figure ? [{ label: 'Model reference', url: figure }] : []),
    ];
  }

  return { getUnitReferences };
}));
