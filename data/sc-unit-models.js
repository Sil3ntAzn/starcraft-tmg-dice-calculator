/**
 * StarCraft: Tabletop Miniatures Game — HD-2D Bespoke Miniature Sprite, Base Size & Scale Registry
 * Maps the 59 roster units and three visual variants
 * to transparent 256px-tall hand-inked HD-2D RGBA sprites (`assets/sprites/<id>.png`),
 * official Archon Studio base sizes (`baseMm`, `baseWidthMm`), and 32mm tabletop heights (`heightMm`).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(typeof globalThis !== 'undefined' ? globalThis : root);
  } else {
    root.SCTMG_MODELS = factory(root);
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  // Projectile origins use fractions of the bundled sprite's width and height.
  const MODEL_META = {
    // ==================== TERRAN (16 units + Siege Mode = 17 sprites) ====================
    jim_raynor: { sprite: 'assets/sprites/jim_raynor.png', heightMm: 42, baseMm: '40mm', baseWidthMm: 40 },
    nova_assault_mode: { sprite: 'assets/sprites/nova_assault_mode.png', spriteVersion: '9', heightMm: 40, baseMm: '40mm', baseWidthMm: 40, muzzles: [[0.94, 0.33]] },
    nova_stealth_mode: { sprite: 'assets/sprites/nova_stealth_mode.png', heightMm: 38, baseMm: '40mm', baseWidthMm: 40 },
    marine: { sprite: 'assets/sprites/marine.png', heightMm: 35, baseMm: '32mm', baseWidthMm: 32 },
    raynor_s_raider__marine_: { sprite: 'assets/sprites/raynor_s_raider__marine_.png', spriteVersion: '9', heightMm: 36, baseMm: '32mm', baseWidthMm: 32, muzzles: [[0.94, 0.43]] },
    firebat: { sprite: 'assets/sprites/firebat.png', heightMm: 41, baseMm: '40mm', baseWidthMm: 40 },
    marauder: { sprite: 'assets/sprites/marauder.png', heightMm: 44, baseMm: '50mm', baseWidthMm: 50 },
    spec_ops_marauder__marauder_: { sprite: 'assets/sprites/spec_ops_marauder__marauder_.png', heightMm: 44, baseMm: '50mm', baseWidthMm: 50 },
    medic: { sprite: 'assets/sprites/medic.png', heightMm: 35, baseMm: '32mm', baseWidthMm: 32 },
    goliath: { sprite: 'assets/sprites/goliath.png', heightMm: 64, baseMm: '80mm', baseWidthMm: 80 },
    siege_tank: { sprite: 'assets/sprites/siege_tank.png', spriteVersion: '8', heightMm: 62, baseMm: '150mm', baseWidthMm: 150, muzzles: [[0.86, 0.34], [0.80, 0.40]] },
    siege_tank_siege_mode: { sprite: 'assets/sprites/siege_tank_siege_mode.png', spriteVersion: '8', heightMm: 70, baseMm: '150mm', baseWidthMm: 150, variantLabel: 'Siege Mode', muzzles: [[0.84, 0.07]] },
    raven: { sprite: 'assets/sprites/raven.png', spriteVersion: '9', heightMm: 54, baseMm: '50mm Flight', baseWidthMm: 50, flying: true, muzzles: [[0.55, 0.83], [0.82, 0.63]] },
    auto_turret: { sprite: 'assets/sprites/auto_turret.png', heightMm: 34, baseMm: '32mm', baseWidthMm: 32 },
    point_defense_drone: { sprite: 'assets/sprites/point_defense_drone.png', heightMm: 30, baseMm: '25mm Flight', baseWidthMm: 25, flying: true },
    sabotage_drone: { sprite: 'assets/sprites/sabotage_drone.png', heightMm: 26, baseMm: '25mm', baseWidthMm: 25 },
    holo_decoy: { sprite: 'assets/sprites/holo_decoy.png', spriteVersion: '9', heightMm: 38, baseMm: '40mm', baseWidthMm: 40 },

    // ==================== PROTOSS (20 units = 20 sprites) ====================
    artanis: { sprite: 'assets/sprites/artanis.png', heightMm: 46, baseMm: '40mm', baseWidthMm: 40 },
    alarak: { sprite: 'assets/sprites/alarak.png', heightMm: 48, baseMm: '40mm', baseWidthMm: 40 },
    tassadar: { sprite: 'assets/sprites/tassadar.png', spriteVersion: '9', heightMm: 46, baseMm: '40mm', baseWidthMm: 40 },
    zeratul: { sprite: 'assets/sprites/zeratul.png', heightMm: 43, baseMm: '40mm', baseWidthMm: 40 },
    zealot: { sprite: 'assets/sprites/zealot.png', heightMm: 40, baseMm: '40mm', baseWidthMm: 40 },
    praetor_guard__zealot_: { sprite: 'assets/sprites/praetor_guard__zealot_.png', heightMm: 43, baseMm: '40mm', baseWidthMm: 40 },
    adept: { sprite: 'assets/sprites/adept.png', heightMm: 39, baseMm: '40mm', baseWidthMm: 40 },
    nerazim_watchers__adept_: { sprite: 'assets/sprites/nerazim_watchers__adept_.png', heightMm: 39, baseMm: '40mm', baseWidthMm: 40 },
    high_templar: { sprite: 'assets/sprites/high_templar.png', heightMm: 42, baseMm: '40mm', baseWidthMm: 40 },
    twilight_templar__high_templar_: { sprite: 'assets/sprites/twilight_templar__high_templar_.png', spriteVersion: '9', heightMm: 43, baseMm: '40mm', baseWidthMm: 40 },
    immortal: { sprite: 'assets/sprites/immortal.png', heightMm: 64, baseMm: '100mm', baseWidthMm: 100 },
    reaver: { sprite: 'assets/sprites/reaver.png', heightMm: 66, baseMm: '150mm', baseWidthMm: 150 },
    stalker: { sprite: 'assets/sprites/stalker.png', heightMm: 56, baseMm: '80mm', baseWidthMm: 80 },
    slayer__stalker_: { sprite: 'assets/sprites/slayer__stalker_.png', heightMm: 58, baseMm: '80mm', baseWidthMm: 80 },
    sentry: { sprite: 'assets/sprites/sentry.png', heightMm: 34, baseMm: '50mm Flight', baseWidthMm: 50, flying: true },
    pylon: { sprite: 'assets/sprites/pylon.png', heightMm: 54, baseMm: '80mm', baseWidthMm: 80 },
    tal_darim_pylon: { sprite: 'assets/sprites/tal_darim_pylon.png', heightMm: 56, baseMm: '80mm', baseWidthMm: 80 },
    scarab: { sprite: 'assets/sprites/scarab.png', spriteVersion: '9', heightMm: 22, baseMm: '25mm', baseWidthMm: 25 },
    phasing_scarab: { sprite: 'assets/sprites/phasing_scarab.png', heightMm: 22, baseMm: '25mm', baseWidthMm: 25 },
    solarite_scarab: { sprite: 'assets/sprites/solarite_scarab.png', heightMm: 22, baseMm: '25mm', baseWidthMm: 25 },

    // ==================== ZERG (with Speedling and Siege Mode variants) ====================
    kerrigan: { sprite: 'assets/sprites/kerrigan.png', heightMm: 46, baseMm: '40mm', baseWidthMm: 40 },
    stukov: { sprite: 'assets/sprites/stukov.png', heightMm: 44, baseMm: '40mm', baseWidthMm: 40 },
    zagara: { sprite: 'assets/sprites/zagara.png', heightMm: 58, baseMm: '80mm', baseWidthMm: 80 },
    queen: { sprite: 'assets/sprites/queen.png', heightMm: 58, baseMm: '80mm', baseWidthMm: 80 },
    defiler: { sprite: 'assets/sprites/defiler.png', spriteVersion: '9', heightMm: 44, baseMm: '40mm', baseWidthMm: 40 },
    hydralisk: { sprite: 'assets/sprites/hydralisk.png', heightMm: 50, baseMm: '40×100mm Oval', baseWidthMm: 75 },
    omega_worm: { sprite: 'assets/sprites/omega_worm.png', heightMm: 74, baseMm: '80mm', baseWidthMm: 80 },
    bile_launcher: { sprite: 'assets/sprites/bile_launcher.png', spriteVersion: '9', heightMm: 58, baseMm: '80mm', baseWidthMm: 80, muzzles: [[0.89, 0.13]] },
    zergling: { sprite: 'assets/sprites/zergling.png', heightMm: 25, baseMm: '32mm', baseWidthMm: 32 },
    zergling_speedling: { sprite: 'assets/sprites/zergling_speedling.png', heightMm: 27, baseMm: '32mm', baseWidthMm: 32, variantLabel: 'Winged Speedling' },
    swarmling__zergling_: { sprite: 'assets/sprites/swarmling__zergling_.png', spriteVersion: '9', heightMm: 23, baseMm: '32mm', baseWidthMm: 32 },
    raptor__zergling_: { sprite: 'assets/sprites/raptor__zergling_.png', heightMm: 28, baseMm: '32mm', baseWidthMm: 32 },
    kerrigan_swarm_raptor__zergling_: { sprite: 'assets/sprites/kerrigan_swarm_raptor__zergling_.png', heightMm: 30, baseMm: '32mm', baseWidthMm: 32 },
    vileling__zergling_: { sprite: 'assets/sprites/vileling__zergling_.png', spriteVersion: '9', heightMm: 26, baseMm: '32mm', baseWidthMm: 32 },
    roach: { sprite: 'assets/sprites/roach.png', heightMm: 38, baseMm: '50mm', baseWidthMm: 50 },
    corpser__roach_: { sprite: 'assets/sprites/corpser__roach_.png', heightMm: 40, baseMm: '50mm', baseWidthMm: 50 },
    vile__roach_: { sprite: 'assets/sprites/vile__roach_.png', spriteVersion: '9', heightMm: 39, baseMm: '50mm', baseWidthMm: 50 },
    ravager: { sprite: 'assets/sprites/ravager.png', heightMm: 54, baseMm: '80mm', baseWidthMm: 80 },
    roachling: { sprite: 'assets/sprites/roachling.png', heightMm: 20, baseMm: '25mm', baseWidthMm: 25 },
    infested_marine: { sprite: 'assets/sprites/infested_marine.png', spriteVersion: '9', heightMm: 36, baseMm: '32mm', baseWidthMm: 32 },
    infested_trooper: { sprite: 'assets/sprites/infested_trooper.png', spriteVersion: '9', heightMm: 33, baseMm: '32mm', baseWidthMm: 32 },
    infested_goliath: { sprite: 'assets/sprites/infested_goliath.png', heightMm: 64, baseMm: '80mm', baseWidthMm: 80 },
    infested_siege_tank: { sprite: 'assets/sprites/infested_siege_tank.png', spriteVersion: '9', heightMm: 62, baseMm: '150mm', baseWidthMm: 150, muzzles: [[0.87, 0.32], [0.82, 0.33]] },
    infested_siege_tank_siege_mode: { sprite: 'assets/sprites/infested_siege_tank_siege_mode.png', spriteVersion: '9', heightMm: 70, baseMm: '150mm', baseWidthMm: 150, variantLabel: 'Siege Mode', muzzles: [[0.74, 0.11]] },
    infested_missile_turret: { sprite: 'assets/sprites/infested_missile_turret.png', heightMm: 50, baseMm: '50mm', baseWidthMm: 50 },
  };

  function getModelMeta(unitOrId, opts) {
    const id = typeof unitOrId === 'string' ? unitOrId : (unitOrId && unitOrId.id);
    if (opts && opts.siegeMode) {
      if (id === 'siege_tank') return MODEL_META.siege_tank_siege_mode;
      if (id === 'infested_siege_tank') return MODEL_META.infested_siege_tank_siege_mode;
    }
    if (id === 'zergling' && opts && opts.metabolicBoost) return MODEL_META.zergling_speedling;
    if (Object.hasOwn(MODEL_META, id)) return MODEL_META[id];

    // Newly synced units can have stats before their own art is available.
    const uObj = typeof unitOrId === 'object' ? unitOrId : null;
    const role = String((uObj && uObj.unitType) || 'Core').toLowerCase();
    const sz = Number(uObj && uObj.stats && uObj.stats.size) || 2;
    const isFly = Boolean(uObj && (uObj.tags || []).some((t) => /flying/i.test(String(t))));
    const baseWidthMm = sz >= 5 ? 150 : (sz === 4 ? 100 : (sz === 3 ? 80 : (role === 'hero' ? 40 : (sz <= 1 ? 32 : 40))));
    const baseMm = isFly ? `${baseWidthMm}mm Flight` : `${baseWidthMm}mm`;
    return {
      sprite: null,
      heightMm: Math.max(24, Math.min(72, 22 + sz * 12)),
      baseMm,
      baseWidthMm,
      flying: isFly,
      isFallback: true,
    };
  }

  const SPRITE_VERSION = '7';
  let customPortraits = new Map();

  function getBundledSpritePath(unitOrId, opts) {
    const { sprite, spriteVersion = SPRITE_VERSION } = getModelMeta(unitOrId, opts);
    return sprite ? `${sprite}?v=${spriteVersion}` : sprite;
  }

  function getSpritePath(unitOrId, opts) {
    const id = typeof unitOrId === 'string' ? unitOrId : unitOrId?.id;
    return customPortraits.get(id) || getBundledSpritePath(unitOrId, opts);
  }

  function setCustomPortraits(photos) {
    customPortraits = new Map(Object.entries(photos || {}).filter(([, src]) =>
      typeof src === 'string' && src.length <= 1024 * 1024
        && /^data:image\/(?:webp|png|jpeg);base64,[a-z0-9+/]+=*$/i.test(src)));
  }

  function getBaseSize(unitOrId, opts) {
    return getModelMeta(unitOrId, opts).baseMm || '32mm';
  }

  return {
    MODEL_META,
    SPRITE_VERSION,
    TOTAL_SPRITES: Object.keys(MODEL_META).length,
    getModelMeta,
    getBundledSpritePath,
    getSpritePath,
    setCustomPortraits,
    getBaseSize,
  };
}));
