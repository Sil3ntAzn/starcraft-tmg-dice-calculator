/**
 * StarCraft: Tabletop Miniatures Game — Official Three-Pool Combat & Math Engine (v1.0)
 * Implements Archon Studio's StarCraft TMG Core Rules (Parts 3, 5, 6, 7, 8, 10, 11):
 *   - Three-Pool Attack Resolution: Attack Pool -> Resolve Surge/Crit/Dodge -> Armour Pool/Tough -> Conditional Evade/Anti-Evade -> Damage/Shields/Casualties/Dynamic Supply
 *   - Exact D6 & D3 (ceil(D6/2)) modifiers strictly clamped [2+, 6+], natural 6 always succeeds, natural 1 always fails
 *   - All official weapon keywords: PIERCE [Tag] (X), CRITICAL HIT (X), PRECISION (X), DODGE (X), TOUGH (X),
 *     ANTI-EVADE (X), BURST FIRE Y" (X), CONCENTRATED FIRE (X), LONG RANGE (X), INDIRECT FIRE, LOCKED IN (X),
 *     SPECIALIST, SIDEARM, BULKY, PINPOINT, INSTANT, SIEGE MODE, Template Weapons (BT/FT), IMPACT (X) Y+
 *   - Protoss Shields (SHLD added to 1st model HP; Shielded status lost once Total Damage > SHLD or 1st model removed)
 *   - Dynamic Supply Profile erosion as models fall
 *   - 20,000-Trial Monte Carlo, 7-Mode Full Duel Simulator, Target Benchmark, Durability Matrix, Focus Fire, Split Fire, Attrition & Resource ROI
 * Classic UMD module — works in browsers, Service Worker PWA, and Node.js test runner.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.SCTMG_ENGINE = factory();
  }
}(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const DEFAULT_OVERRIDES = {
    evadeBlocksSurge: true,       // Official FAQ: eligible Evade removes dice from Damage Pool including Surge/Crit dice
    minTargetNumber: 2,           // Part 3.4: Target Numbers never modified below 2+
    maxTargetNumber: 6,           // Part 3.4: Target Numbers never modified above 6+
    highGroundGrantsEvade: true,  // Part 7.1.3: Non-Flying on High Ground gets Evade vs lower ranged attacks
    engagedRangedGrantsEvade: true, // Part 8.7.4: Engaged defender gets Evade vs Ranged Attacks
    indirectNoLosGrantsEvade: true, // Part 11: Indirect Fire without LoS grants target Evade
    hiddenImmuneToImpact: true,   // Part 11: HIDDEN units are immune to IMPACT
  };

  function clampTN(val, overrides) {
    const ov = overrides || DEFAULT_OVERRIDES;
    const lo = Number(ov.minTargetNumber) || 2;
    const hi = Number(ov.maxTargetNumber) || 6;
    return Math.max(lo, Math.min(hi, Math.round(val)));
  }

  function rollD6(random = Math.random) {
    return 1 + Math.floor(random() * 6);
  }

  function rollD3(random = Math.random) {
    return Math.ceil(rollD6(random) / 2);
  }

  function rollSurgeExpression(expr, templateHits, random = Math.random) {
    const s = String(expr || '-').trim().toUpperCase();
    if (!s || s === '-') return { rolled: 0, rawDie: null, expr: '-' };
    if (s === 'BT' || s === 'FT') {
      const hits = Math.max(1, Number(templateHits) || 3);
      return { rolled: hits, rawDie: hits, expr: s, isTemplate: true };
    }
    const m = s.match(/^(\d*)D(3|6)(?:\+(\d+))?$/);
    if (m) {
      const count = m[1] ? parseInt(m[1], 10) : 1;
      const sides = parseInt(m[2], 10);
      const bonus = m[3] ? parseInt(m[3], 10) : 0;
      let total = 0;
      for (let i = 0; i < count; i++) total += sides === 3 ? rollD3(random) : rollD6(random);
      return { rolled: total + bonus, rawDie: total, bonus, expr: s };
    }
    const flat = parseInt(s, 10);
    return { rolled: isNaN(flat) ? 0 : flat, rawDie: isNaN(flat) ? null : flat, expr: s };
  }

  function expectedSurgeValue(expr, templateHits) {
    const s = String(expr || '-').trim().toUpperCase();
    if (!s || s === '-') return 0;
    if (s === 'BT' || s === 'FT') return Math.max(1, Number(templateHits) || 3);
    const m = s.match(/^(\d*)D(3|6)(?:\+(\d+))?$/);
    if (m) {
      const count = m[1] ? parseInt(m[1], 10) : 1;
      const sides = parseInt(m[2], 10);
      const bonus = m[3] ? parseInt(m[3], 10) : 0;
      return count * ((sides + 1) / 2) + bonus;
    }
    const flat = parseInt(s, 10);
    return isNaN(flat) ? 0 : flat;
  }

  function surgeDistribution(expr, templateHits) {
    const s = String(expr || '-').trim().toUpperCase();
    if (!s || s === '-') return [{ val: 0, prob: 1 }];
    if (s === 'BT' || s === 'FT') return [{ val: Math.max(1, Number(templateHits) || 3), prob: 1 }];
    if (s === 'D3') return [1, 2, 3].map((v) => ({ val: v, prob: 1 / 3 }));
    if (s === 'D3+1') return [2, 3, 4].map((v) => ({ val: v, prob: 1 / 3 }));
    if (s === 'D6') return [1, 2, 3, 4, 5, 6].map((v) => ({ val: v, prob: 1 / 6 }));
    const flat = parseInt(s, 10);
    return [{ val: isNaN(flat) ? 0 : flat, prob: 1 }];
  }

  /**
   * Parse all official weapon effects/keywords from weapon.effects array or effectsRaw string.
   */
  function parseWeaponKeywords(weapon) {
    const rawList = Array.isArray(weapon.effects)
      ? weapon.effects
      : String(weapon.effectsRaw || '').split(/[•,;]+/).map((s) => s.trim()).filter(Boolean);
    const joined = rawList.join(' • ');
    const kw = {
      pierce: [],         // [{ tag: 'armoured', dmg: 2 }]
      criticalHit: 0,     // CRITICAL HIT (X)
      precision: 0,       // PRECISION (X)
      antiEvade: 0,       // ANTI-EVADE (X)
      burstFire: null,    // { range: 6, bonusRoa: 2 }
      concentratedFire: 0,// CONCENTRATED FIRE (X) max casualties
      longRange: 0,       // LONG RANGE (X")
      lockedIn: 0,        // LOCKED IN (X) bonus RoA vs Stationary
      indirectFire: false,
      sidearm: false,
      specialist: false,
      bulky: false,
      pinpoint: false,
      instant: false,
      siegeModeOnly: false,
      raw: rawList,
    };

    for (const tok of rawList) {
      const up = tok.toUpperCase();
      let m;
      if ((m = tok.match(/PIERCE\s+([A-Za-z]+)\s*\((\d+)\)/i))) {
        kw.pierce.push({ tag: m[1].toLowerCase(), dmg: parseInt(m[2], 10) });
      } else if ((m = tok.match(/PIERCE\s*\((\d+)\)/i))) {
        kw.pierce.push({ tag: 'all', dmg: parseInt(m[1], 10) });
      }
      if ((m = tok.match(/CRITICAL\s+HIT\s*\((\d+)\)/i))) {
        kw.criticalHit = Math.max(kw.criticalHit, parseInt(m[1], 10));
      }
      if ((m = tok.match(/PRECISION\s*\((\d+)\)/i))) {
        kw.precision = Math.max(kw.precision, parseInt(m[1], 10));
      }
      if ((m = tok.match(/ANTI-?EVADE\s*\((\d+)\)/i))) {
        kw.antiEvade = Math.max(kw.antiEvade, parseInt(m[1], 10));
      }
      if ((m = tok.match(/BURST\s+FIRE\s*(\d+)[""']?\s*\((\d+)\)/i))) {
        kw.burstFire = { range: parseInt(m[1], 10), bonusRoa: parseInt(m[2], 10) };
      }
      if ((m = tok.match(/CONCENTRATED\s+FIRE\s*\((\d+)\)/i))) {
        kw.concentratedFire = Math.max(kw.concentratedFire, parseInt(m[1], 10));
      }
      if ((m = tok.match(/LONG\s+RANGE\s*\((\d+)[""']?\)/i))) {
        kw.longRange = Math.max(kw.longRange, parseInt(m[1], 10));
      }
      if ((m = tok.match(/LOCKED\s+IN\s*\((\d+)\)/i))) {
        kw.lockedIn = Math.max(kw.lockedIn, parseInt(m[1], 10));
      }
      if (up.includes('INDIRECT FIRE')) kw.indirectFire = true;
      if (up.includes('SIDEARM')) kw.sidearm = true;
      if (up.includes('SPECIALIST')) kw.specialist = true;
      if (up.includes('BULKY')) kw.bulky = true;
      if (up.includes('PINPOINT')) kw.pinpoint = true;
      if (up.includes('INSTANT')) kw.instant = true;
      if (up.includes('SIEGE MODE')) kw.siegeModeOnly = true;
    }

    // Fallback check on joined string just in case multiple keywords lacked separator
    if (!kw.pierce.length && /PIERCE/i.test(joined)) {
      const m = joined.match(/PIERCE\s+([A-Za-z]+)\s*\((\d+)\)/i);
      if (m) kw.pierce.push({ tag: m[1].toLowerCase(), dmg: parseInt(m[2], 10) });
    }
    return kw;
  }

  /**
   * Extract passive combat traits from a unit's abilities & active upgrades
   * (IMPACT (X) Y+, TOUGH (X), DODGE (X), PRECISION (X), Charge 2D6, Leap +2", Titan Killers, Precognition, Heavy Plating, etc.)
   */
  function extractUnitPassiveTraits(unit, selectedUpgradeNames) {
    const activeSet = new Set((selectedUpgradeNames || []).map((s) => String(s).toLowerCase()));
    const allAbilities = [
      ...(unit.abilities || []),
      ...(unit.abilityUpgrades || []).filter((a) => activeSet.has(String(a.name || '').toLowerCase())),
    ];

    const traits = {
      impact: null,           // { dicePerModel: 3, hitTN: 4 }
      impactExtraDice: 0,     // Zealot My Life for Aiur (+1 IMPACT die)
      tough: 0,               // passive TOUGH (X)
      dodge: 0,               // passive DODGE (X)
      precision: 0,           // passive PRECISION (X)
      alwaysEvade: false,     // e.g. Precognition, Burrowed, Hidden
      lurkingStationaryEvade: false, // Hydralisk Lurking
      chargeRoll2D6High: false, // Zealot Charge
      chargeBonusInches: 0,   // Raptor Leap +2"
      titanKillers: false,    // Praetor Guard: Melee DMG 2 vs Size 3+
      fragGrenadesD6: false,  // Marine Grenades - Frag: S.DIE -> D6 within 8"
      slugthrowerAntiEvade: false, // Marine Slugthrower: ANTI-EVADE (1) within 8"
      guidanceAntiEvade2: false,   // Adept Guidance: Glaive Cannon ANTI-EVADE (2)
      forTheAncientsPrec: false,   // Immortal: PRECISION (1) when >8"
      kineticFoamHpBonus: 0,       // Marauder Kinetic Foam: +1 HP
      laserTargeting16: false,     // Marauder Laser Targeting Systems: LONG RANGE (16")
      groovedSpines16: false,      // Hydralisk Grooved Spines: LONG RANGE (16")
      hydriodicBile: false,        // Roach/Corpser/Vile: Acid Saliva Surge Light (D3+1)
      adrenalGlandsPrec2: false,   // Zergling/Raptor: Claws PRECISION (2)
      aresTargetingPrec1: false,   // Goliath/Infested Goliath: PRECISION (1)
      heavyPlating: false,         // Siege Tank: TOUGH (1) when NOT in Siege Mode
      aftershockRounds: false,     // Siege Tank: In Siege Mode, DMG = target Size (min 1)
      pointBlank: false,           // Siege Tank: Cannot shoot Engaged enemy while in Siege Mode
      indomitable: false,          // Immortal/Goliath/Tank/Reaver/Zagara/Bile: Shoot/be shot while Engaged (grants Evade)
      immuneToImpact: false,       // Bile Launcher Biological Structure: immune to IMPACT
      plaguedMunitions: false,     // Infested Marine/Trooper: +1 non-lethal damage after Infested C-14 hit
      debilitatingClaws: false,    // Vileling: DEBUFF Hit (1) after dealing damage
      potentBile: false,           // Ravager upgrade: Corrosive Bile applies DEBUFF Armour (1)
      ourMindsAsOne: false,        // High Templar: +1 to Psionic Storm roll at Supply 2
      stabilizerMedpacks: false,   // Medic upgrade: +1 effective model for Life Support
      explosiveSelfDestruct: false, // Scarab / Phasing / Solarite: remove from battlefield after melee detonation
      autoPassives: [],            // Human-readable pills of always-on combat passives active in sim
      activeAbilityNames: allAbilities.map((a) => a.name),
    };

    const addPassiveBadge = (name, summary) => {
      if (!traits.autoPassives.some((x) => x.name.toLowerCase() === String(name).toLowerCase())) {
        traits.autoPassives.push({ name, summary });
      }
    };

    for (const ab of allAbilities) {
      const nm = String(ab.name || '');
      const txt = `${nm} ${ab.text || ''}`;
      const isPassive = String(ab.state || 'Passive').toLowerCase() === 'passive';
      let m;
      if ((m = txt.match(/IMPACT\s*\((\d+)\)\s*(\d)\+/i))) {
        const dicePerModel = parseInt(m[1], 10);
        const hitTN = parseInt(m[2], 10);
        if (!traits.impact || dicePerModel > traits.impact.dicePerModel) {
          traits.impact = { dicePerModel, hitTN };
        }
        addPassiveBadge(nm || 'Devastating Charge', `IMPACT (${dicePerModel}) ${hitTN}+ on Charge`);
      }
      if (/1 additional IMPACT die/i.test(txt)) {
        traits.impactExtraDice += 1;
        addPassiveBadge(nm, '+1 IMPACT die/model');
      }
      if (isPassive && (m = txt.match(/TOUGH\s*\((\d+)\)/i)) && !/SIEGE MODE/i.test(txt)) {
        const tv = parseInt(m[1], 10);
        traits.tough = Math.max(traits.tough, tv);
        addPassiveBadge(nm, `TOUGH (${tv}) auto-saves`);
      }
      if (isPassive && (m = txt.match(/DODGE\s*\((\d+)\)/i))) {
        const dv = parseInt(m[1], 10);
        traits.dodge = Math.max(traits.dodge, dv);
        addPassiveBadge(nm, `DODGE (${dv}) blocks Surge`);
      }
      if (isPassive && (m = txt.match(/PRECISION\s*\((\d+)\)/i)) && !/friendly units targeting|more than 8|autocannon|claws|infestation|engaged with at least 1 other/i.test(txt)) {
        const pv = parseInt(m[1], 10);
        traits.precision = Math.max(traits.precision, pv);
        addPassiveBadge(nm, `PRECISION (${pv})`);
      }
      if (isPassive && (/eligible to make an Evade roll against all attacks/i.test(txt) || /always eligible to use Evade Rolls against Attacks/i.test(txt))) {
        traits.alwaysEvade = true;
        addPassiveBadge(nm, 'Always eligible for Evade');
      }
      if (/Lurking/i.test(nm)) {
        traits.lurkingStationaryEvade = true;
        addPassiveBadge(nm, 'Evade vs Ranged while Stationary');
      }
      if (/roll 2D6 instead of D6 and use the higher/i.test(txt)) {
        traits.chargeRoll2D6High = true;
        addPassiveBadge(nm, 'Charge rolls 2D6 keep highest');
      }
      if (/add 2 to the Charge Distance/i.test(txt)) {
        traits.chargeBonusInches = Math.max(traits.chargeBonusInches, 2);
        addPassiveBadge(nm, '+2" Charge Distance');
      }
      if (/Size 3 or larger.*Damage characteristic is treated as 2/i.test(txt)) {
        traits.titanKillers = true;
        addPassiveBadge(nm, 'Melee DMG 2 vs Size 3+');
      }
      if (/Grenades\s*-\s*Frag/i.test(nm) || /replaces.*S\.?\s*Dice.*D6/i.test(txt)) {
        traits.fragGrenadesD6 = true;
        addPassiveBadge(nm, 'C-14 Surge → D6 within 8"');
      }
      if (/Slugthrower/i.test(nm)) {
        traits.slugthrowerAntiEvade = true;
        addPassiveBadge(nm, 'C-14 ANTI-EVADE (1) within 8"');
      }
      if (/Guidance/i.test(nm) && /ANTI-EVADE\s*\(2\)/i.test(txt)) {
        traits.guidanceAntiEvade2 = true;
        addPassiveBadge(nm, 'Glaive Cannon ANTI-EVADE (2)');
      }
      if (/For the Ancients/i.test(nm)) {
        traits.forTheAncientsPrec = true;
        addPassiveBadge(nm, 'PRECISION (1) when >8"');
      }
      if (/Kinetic Foam/i.test(nm) || /Increase this Unit.*Hit Points.*by 1/i.test(txt)) {
        traits.kineticFoamHpBonus += 1;
        addPassiveBadge(nm, '+1 HP per model');
      }
      if (/Laser Targeting Systems/i.test(nm)) {
        traits.laserTargeting16 = true;
        addPassiveBadge(nm, 'Quad K12 LONG RANGE (16")');
      }
      if (/Grooved Spines/i.test(nm)) {
        traits.groovedSpines16 = true;
        addPassiveBadge(nm, 'Needle Spines LONG RANGE (16")');
      }
      if (/Hydriodic Bile/i.test(nm)) {
        traits.hydriodicBile = true;
        addPassiveBadge(nm, 'Acid Saliva Surge Light (D3+1)');
      }
      if (/Adrenal Glands/i.test(nm)) {
        traits.adrenalGlandsPrec2 = true;
        addPassiveBadge(nm, 'Claws PRECISION (2)');
      }
      if (/Ares-Class Targeting/i.test(nm)) {
        traits.aresTargetingPrec1 = true;
        addPassiveBadge(nm, 'Autocannon/MG PRECISION (1)');
      }
      if (/Heavy Plating/i.test(nm)) {
        traits.heavyPlating = true;
        addPassiveBadge(nm, 'TOUGH (1) outside Siege Mode');
      }
      if (/Aftershock Rounds/i.test(nm)) {
        traits.aftershockRounds = true;
        addPassiveBadge(nm, 'Siege Mode DMG = Target Size');
      }
      if (/Point Blank/i.test(nm)) traits.pointBlank = true;
      if (/Indomitable/i.test(nm)) {
        traits.indomitable = true;
        addPassiveBadge(nm, 'Shoots/shot while Engaged (Evade)');
      }
      if (/immune to the IMPACT keyword/i.test(txt)) {
        traits.immuneToImpact = true;
        addPassiveBadge(nm, 'Immune to Charge IMPACT');
      }
      if (/Plagued Munitions/i.test(nm)) {
        traits.plaguedMunitions = true;
        addPassiveBadge(nm, '+1 non-lethal DMG after C-14 hit');
      }
      if (/Debilitating Claws/i.test(nm)) {
        traits.debilitatingClaws = true;
        addPassiveBadge(nm, '-1 Enemy Hit after dealing DMG');
      }
      if (/Potent Bile/i.test(nm)) {
        traits.potentBile = true;
        addPassiveBadge(nm, 'Corrosive Bile: -1 Enemy ARM');
      }
      if (/Our Minds as One/i.test(nm)) {
        traits.ourMindsAsOne = true;
        addPassiveBadge(nm, '+1 to Psionic Storm roll at Sup 2');
      }
      if (/Stabilizer Medpacks/i.test(nm)) {
        traits.stabilizerMedpacks = true;
        addPassiveBadge(nm, '+1 model for Life Support');
      }
      if (/Explosive Charge/i.test(nm) || /remove this Unit from the battlefield/i.test(txt)) {
        if (/Close Combat Attack/i.test(txt)) {
          traits.explosiveSelfDestruct = true;
          addPassiveBadge(nm || 'Explosive Charge', 'Self-destructs after Close Combat');
        }
      }
    }
    return traits;
  }

  /**
   * Compute dynamic Current Supply Value from unit.squadProfile for a given remaining model count.
   */
  function getCurrentSupply(unit, modelsAlive) {
    const alive = Math.max(0, Math.floor(Number(modelsAlive) || 0));
    if (alive <= 0) return 0;
    const prof = unit && Array.isArray(unit.squadProfile) ? unit.squadProfile : [];
    for (const tier of prof) {
      if (alive >= tier.minModels && alive <= tier.maxModels) {
        return Number(tier.supply) || 0;
      }
    }
    if (prof.length) {
      if (alive > prof[prof.length - 1].maxModels) return Number(prof[prof.length - 1].supply) || 0;
      return Number(prof[0].supply) || 0;
    }
    return (unit && unit.small && unit.small.supply) || 0;
  }

  /**
   * Build the active weapon loadout for a unit given its selected weapon upgrades & Siege Mode status.
   */
  function getEffectiveWeapons(unit, selectedUpgrades, phase, stateOpts) {
    const opts = stateOpts || {};
    const sel = new Set((selectedUpgrades || []).map((s) => String(s).toLowerCase()));
    const baseWeapons = (unit.weapons || []).map((w) => ({ ...w }));
    const upgWeapons = (unit.weaponUpgrades || []).filter((w) => sel.has(String(w.name).toLowerCase()));

    // Apply weapon replacements (e.g. Shredding Claws replaces Claws; Bayonet replaces Strike; AGG-12 replaces 1 C-14 rifle)
    const active = [];
    const replacedNames = new Set();
    const specialistCounts = new Map();

    for (const uw of upgWeapons) {
      const kw = parseWeaponKeywords(uw);
      const rep = String(uw.replaces || '').trim().toLowerCase();
      if (rep && kw.specialist) {
        // SPECIALIST replaces only 1 model's base weapon!
        specialistCounts.set(rep, (specialistCounts.get(rep) || 0) + 1);
        active.push({ ...uw, _modelsUsing: 1, _isSpecialist: true });
      } else if (rep) {
        replacedNames.add(rep);
        active.push({ ...uw });
      } else {
        active.push({ ...uw, _modelsUsing: kw.specialist ? 1 : null, _isSpecialist: kw.specialist });
      }
    }

    for (const bw of baseWeapons) {
      const bn = String(bw.name || '').toLowerCase();
      if (replacedNames.has(bn)) continue;
      const deducted = specialistCounts.get(bn) || 0;
      active.push({ ...bw, _specialistDeducted: deducted });
    }

    // Filter by phase & Siege Mode
    const siegeMode = Boolean(opts.siegeMode);
    const filtered = [];
    for (const w of active) {
      if (phase && w.phase !== phase) continue;
      const kw = parseWeaponKeywords(w);
      if (siegeMode && !kw.siegeModeOnly && phase === 'assault') continue;
      if (!siegeMode && kw.siegeModeOnly) continue;
      filtered.push(w);
    }

    // Official Part 8.7.3: Each model uses ONE primary weapon per phase + any SIDEARM / SPECIALIST weapons.
    // If a unit has multiple non-SIDEARM, non-SPECIALIST weapons with the SAME target class in the same phase
    // (e.g. Artanis: Twilight Blades Strike vs Twilight Blades Sweep), keep only the chosen primary (default first)!
    const primaryByTarget = new Map();
    for (const w of filtered) {
      const kw = parseWeaponKeywords(w);
      if (kw.sidearm || kw.specialist || w._isSpecialist) continue;
      const tgtKey = String(w.target || 'All').toLowerCase();
      if (!primaryByTarget.has(tgtKey)) primaryByTarget.set(tgtKey, []);
      primaryByTarget.get(tgtKey).push(w);
    }

    const chosenName = opts.selectedPrimaryWeapon ? String(opts.selectedPrimaryWeapon).toLowerCase() : null;
    const dropSet = new Set();
    for (const [, list] of primaryByTarget.entries()) {
      if (list.length <= 1) continue;
      const picked = (chosenName && list.find((w) => String(w.name).toLowerCase() === chosenName)) || list[0];
      for (const w of list) {
        if (w !== picked) dropSet.add(w);
      }
    }
    return filtered.filter((w) => !dropSet.has(w));
  }

  function isFlyingUnit(unit) {
    return Boolean(unit && Array.isArray(unit.tags) && unit.tags.some((t) => String(t).toLowerCase() === 'flying'));
  }

  function getMultiProfileChoices(unit, phase, opts) {
    const all = (unit && unit.weapons || []).filter((w) => (!phase || w.phase === phase) && !parseWeaponKeywords(w).sidearm && !parseWeaponKeywords(w).siegeModeOnly);
    const byPhaseTgt = new Map();
    for (const w of all) {
      const k = `${w.phase || 'assault'}|${String(w.target || 'All').toLowerCase()}`;
      if (!byPhaseTgt.has(k)) byPhaseTgt.set(k, []);
      byPhaseTgt.get(k).push(w);
    }
    for (const [, list] of byPhaseTgt.entries()) {
      if (list.length >= 2) return list.map((w) => w.name);
    }
    return [];
  }

  function normalizeCombatTag(t) {
    const s = String(t || '').trim().toLowerCase();
    if (s === 'armored') return 'armoured';
    return s;
  }

  function targetTagMatches(weaponTarget, defenderTags) {
    const wt = normalizeCombatTag(weaponTarget || 'All');
    if (!wt || wt === 'all') return true;
    const dtags = (defenderTags || []).map(normalizeCombatTag);
    if (wt === 'ground') return dtags.includes('ground') || !dtags.includes('flying');
    if (wt === 'flying') return dtags.includes('flying');
    return dtags.includes(wt);
  }

  function surgeTagMatches(weaponSurgeTags, defenderTags) {
    const sTags = (weaponSurgeTags || []).map(normalizeCombatTag).filter((t) => t && t !== '-');
    if (!sTags.length) return false;
    const dTags = new Set((defenderTags || []).map(normalizeCombatTag));
    return sTags.some((t) => dTags.has(t));
  }

  /**
   * Returns all toggleable combat-relevant Abilities on a unit (Active, Reaction & Situational Passive,
   * from both base abilities and equipped upgrades) with parsed exact rulebook combat effects!
   */
  function getUnitCombatActiveAbilities(unit, selectedUpgrades) {
    if (!unit) return [];
    const selSet = new Set((selectedUpgrades || []).map((s) => String(s).toLowerCase()));
    const pool = [
      ...(unit.abilities || []),
      ...(unit.abilityUpgrades || []).filter((a) => selSet.has(String(a.name || '').toLowerCase())),
    ];
    const traits = extractUnitPassiveTraits(unit, selectedUpgrades);
    const results = [];
    const seen = new Set();

    for (const ab of pool) {
      const stateRaw = String(ab.state || 'Passive').trim();
      const stateL = stateRaw.toLowerCase();
      const name = String(ab.name || '').trim();
      if (!name || seen.has(name.toLowerCase())) continue;
      const txt = String(ab.text || '');
      const energy = String(ab.energy || (stateL === 'passive' ? 'Situational' : 'Free')).trim() || 'Free';
      const fx = {};
      const summaries = [];
      let side = 'offense';
      let m;

      // 1. Named Signature Reactions, Actives & Conditional Passives (all 3 races!)
      if (/^Improved Barrier$/i.test(name)) {
        fx.capDmgTo1IfShielded = true;
        side = 'defense';
        summaries.push('While Shielded: cap incoming weapon DMG to 1');
      } else if (/^Shield Overcharge$/i.test(name) && stateL === 'reaction') {
        fx.toughIfShielded = 2;
        side = 'defense';
        summaries.push('While Shielded: TOUGH (2) on Armour roll');
      } else if (/^Prophetic Vision$/i.test(name)) {
        fx.fixedEvade4 = true;
        side = 'defense';
        summaries.push('Unmodifiable 4+ Evade vs attack');
      } else if (/^Sacrifice$/i.test(name)) {
        fx.dmgReduction = 2;
        side = 'defense';
        summaries.push('Reduce incoming Damage by 2');
      } else if (/^Zealous Round$/i.test(name)) {
        fx.dmgReduction = 2;
        side = 'defense';
        summaries.push('Reduce incoming Damage by 2');
      } else if (/^Transfusion$/i.test(name)) {
        fx.dmgReduction = 2;
        side = 'defense';
        summaries.push('Reduce incoming Damage by 2');
      } else if (/^Life Support$/i.test(name)) {
        fx.dmgReductionPerModel = 1;
        side = 'defense';
        summaries.push(`Reduce incoming Damage by ${traits.stabilizerMedpacks ? 'models+1' : '1/model'}`);
      } else if (/^Guardian Shield$/i.test(name)) {
        fx.enemyRangedDicePenalty = 1;
        side = 'defense';
        summaries.push('-1 die to incoming Ranged Attack Pool');
      } else if (/^Point Defense Laser$/i.test(name)) {
        fx.enemyRangedDicePenalty = 2;
        fx.pddIgnoreInstant = true;
        side = 'defense';
        summaries.push('Remove 2 dice from incoming Ranged Attack');
      } else if (/^Hierarch.?s Stand$/i.test(name) || /^Hallucination$/i.test(name)) {
        fx.evadeRanged = true;
        side = 'defense';
        summaries.push('Gain Evade Roll vs Ranged Attack');
      } else if (/^Dark Swarm$/i.test(name)) {
        fx.evadeAll = true;
        fx.evadeSize1Bonus = 1;
        side = 'defense';
        summaries.push('Evade vs attacks (+1 if Size 1)');
      } else if (/^Debilitating Saliva$/i.test(name)) {
        fx.debuffEnemyRangedHit = 1;
        side = 'defense';
        summaries.push('-1 Hit to enemy Ranged within 8"');
      } else if (/^Optical Flare$/i.test(name)) {
        fx.debuffEnemyRange = 4;
        side = 'defense';
        summaries.push('-4" enemy Range & disable Long Range');
      } else if (/^Veteran of Tarsonis$/i.test(name)) {
        fx.armorBonus = 1;
        side = 'defense';
        summaries.push('+1 Armour within 3" of Mission Marker');
      } else if (/^Concussive Shells$/i.test(name)) {
        fx.debuffEnemyChargeSpeed = 2;
        side = 'defense';
        summaries.push('-2" Speed to charging enemy');
      } else if (/^Suppression Shells$/i.test(name)) {
        fx.debuffEnemyChargeSpeed = 3;
        side = 'defense';
        summaries.push('-3" Speed to charging enemy');
      } else if (/^Head Shot$/i.test(name)) {
        fx.headShotDmg3 = true;
        side = 'offense';
        summaries.push('C-20A Rifle DMG → 3 & CONCENTRATED (1)');
      } else if (/^Magrail Munitions$/i.test(name)) {
        fx.pierceArmoured3 = true;
        side = 'offense';
        summaries.push('Quad K12 gains PIERCE Armoured (3)');
      } else if (/^Shaped Blast$/i.test(name)) {
        fx.shapedBlast = true;
        side = 'offense';
        summaries.push('Siege Cannon: PINPOINT + LOCKED IN (4)');
      } else if (/^Smart Shells$/i.test(name)) {
        fx.smartShells = true;
        side = 'offense';
        summaries.push('Siege Cannon: INDIRECT FIRE + LONG RANGE 24"');
      } else if (/^Fire it Up$/i.test(name)) {
        fx.flamerTemplateMode = true;
        side = 'offense';
        summaries.push('Fire Perdition Flamer as FT Template');
      } else if (/^Corrode Armor$/i.test(name)) {
        fx.debuffEnemyArmor = 1;
        side = 'offense';
        summaries.push('Target suffers -1 Armour');
      } else if (/^Bloodshard Blink$/i.test(name)) {
        fx.roaBonus = 1;
        side = 'offense';
        summaries.push('+1 RoA after Blinking toward target');
      } else if (/^Fury Unyielding$/i.test(name)) {
        fx.critBonus = 1;
        fx.critAssaultOnly = true;
        side = 'offense';
        summaries.push('Ranged CRITICAL HIT (1) on Mission Marker');
      } else if (/^We Stand as One$/i.test(name)) {
        fx.precision = 2;
        fx.precisionCombatOnly = true;
        side = 'offense';
        summaries.push('Melee PRECISION (2) with friendly unit');
      } else if (/^Psionic Presence$/i.test(name) || /^Lethal Hologram$/i.test(name)) {
        fx.precision = 1;
        side = 'offense';
        summaries.push('PRECISION (1) within 4" of token');
      } else if (/^Live for the Swarm!?$/i.test(name)) {
        fx.precision = 2;
        side = 'offense';
        summaries.push('PRECISION (2) vs Infested / On Creep');
      } else if (/^Highlord of the Tal.darim$/i.test(name)) {
        fx.extraImpactDice = 3;
        side = 'offense';
        summaries.push('+3 IMPACT dice (2+ lost friendly Supply)');
      } else if (/^Glial Reconstitution$/i.test(name)) {
        fx.speedBonus = 2;
        side = 'charge';
        summaries.push('+2" Speed (On Creep / +1" base)');
      } else if (/^Creep Speed$/i.test(name)) {
        fx.speedBonus = 2;
        side = 'charge';
        summaries.push('+2" Speed while On Creep');
      } else if (/^Destruction Wave$/i.test(name)) {
        fx.bonusStrike = { kind: 'hits', name, phase: 'assault', maxRange: 8, count: 4, dmg: 1, armorDebuff: 0 };
        side = 'offense';
        summaries.push('Bonus HITS 4 (1) within 8"');
      } else if (/^Shadow Strike$/i.test(name)) {
        fx.bonusStrike = { kind: 'hits', name, phase: 'combat', maxRange: 1, count: 4, dmg: 1, armorDebuff: 0 };
        side = 'offense';
        summaries.push('Bonus HITS 4 (1) in Close Combat');
      } else if (/^Seeker Missile$/i.test(name)) {
        fx.bonusStrike = { kind: 'hits', name, phase: 'assault', maxRange: 12, count: 4, dmg: 2, armorDebuff: 0 };
        side = 'offense';
        summaries.push('Bonus HITS 4 (2) within 12"');
      } else if (/^Corrosive Bile$/i.test(name)) {
        const armDeb = traits.potentBile ? 1 : 0;
        fx.bonusStrike = { kind: 'hits', name, phase: 'assault', maxRange: 14, count: 5, perModel: true, dmg: 1, armorDebuff: armDeb };
        side = 'offense';
        summaries.push(`Bonus HITS 5 (1)/model within 14"${armDeb ? ' (-1 ARM)' : ''}`);
      } else if (/^Psionic Storm$/i.test(name)) {
        fx.bonusStrike = { kind: 'roll_dmg', name, phase: 'assault', maxRange: 10, baseDice: 3, tn: 5, ourMindsAsOne: Boolean(traits.ourMindsAsOne), dmg: 1, nonLethal: false };
        side = 'offense';
        summaries.push(`3+models D6 on ${traits.ourMindsAsOne ? '4+ (Sup 2) / 5+' : '5+'} → 1 direct DMG (10")`);
      } else if (/^Psionic Gale$/i.test(name)) {
        fx.bonusStrike = { kind: 'roll_dmg', name, phase: 'assault', maxRange: 10, baseDice: 3, tn: 4, dmg: 1, nonLethal: false };
        side = 'offense';
        summaries.push('3+models D6 on 4+ → 1 direct DMG (10")');
      } else if (/^Plague$/i.test(name)) {
        fx.bonusStrike = { kind: 'roll_dmg', name, phase: 'assault', maxRange: 10, baseDice: 2, tn: 4, dmg: 1, nonLethal: true };
        side = 'offense';
        summaries.push('2+models D6 on 4+ → non-lethal DMG (10")');
      } else if (/^Bio-Kill Switch$/i.test(name)) {
        fx.bonusStrike = { kind: 'direct_dmg', name, phase: 'assault', maxRange: 24, dmg: 2 };
        side = 'offense';
        summaries.push('2 direct Damage vs Infested target');
      } else if (stateL === 'active') {
        // 2. General Active-Ability Parser (preserves every existing Active ability!)
        if (/^Target Lock$/i.test(name) || /gains Surge Type:.*Light.*Armoured/i.test(txt)) {
          fx.targetLockSurge = true;
          summaries.push('Autocannon Surge Light/Armoured (D3+1)');
        }
        if (/^Combat Shield$/i.test(name)) {
          fx.evadeCombat = true;
          side = 'defense';
          summaries.push('Evade vs Melee');
        }
        if (/^Mutating Carapace$/i.test(name)) {
          fx.evadeAll = true;
          fx.evadeModBonus = 2;
          side = 'defense';
          summaries.push('Evade (+2) vs all attacks');
        } else if (/eligible to make an Evade Roll against any attacks/i.test(txt) || /^Farsight$/i.test(name)) {
          fx.evadeAll = true;
          side = 'defense';
          summaries.push('Evade vs all attacks');
        }
        if (/^Path of Shadows$/i.test(name) || /gains (?:the )?HIDDEN Status/i.test(txt)) {
          fx.hiddenGranted = true;
          side = 'defense';
          summaries.push('HIDDEN Status (untargetable >4", Evade)');
        }
        if (/Adrenal Overload/i.test(name) || /\+1 Modifier to all IMPACT Hit Rolls/i.test(txt)) {
          fx.impactHitBonus = 1;
          summaries.push('+1 IMPACT Hit');
        }
        if ((m = txt.match(/BUFF\s+RoA\s*\((\d+)\)/i))) {
          fx.roaBonus = parseInt(m[1], 10);
          if (/bane blades/i.test(txt)) fx.combatOnly = true;
          if (/glaive cannon/i.test(txt)) fx.assaultOnly = true;
          summaries.push(`+${fx.roaBonus} RoA`);
        }
        if ((m = txt.match(/BUFF\s+Hit\s*\((\d+)\)/i))) {
          fx.hitBonus = parseInt(m[1], 10);
          summaries.push(`+${fx.hitBonus} Hit`);
        }
        if ((m = txt.match(/PRECISION\s*\((\d+)\)/i))) {
          fx.precision = parseInt(m[1], 10);
          summaries.push(`PRECISION (${fx.precision})`);
        }
        if ((m = txt.match(/CRITICAL\s+HIT\s*\((\d+)\)/i))) {
          fx.critBonus = parseInt(m[1], 10);
          if (/Close Combat Attack/i.test(txt)) fx.critCombatOnly = true;
          summaries.push(`CRIT (${fx.critBonus})${fx.critCombatOnly ? ' Melee' : ''}`);
        }
        if ((m = txt.match(/DEBUFF\s+Armou?r\s*\((\d+)\)/i))) {
          fx.debuffEnemyArmor = parseInt(m[1], 10);
          summaries.push(`Enemy ARM -${fx.debuffEnemyArmor}`);
        }
        if ((m = txt.match(/BUFF\s+Armou?r\s*\((\d+)\)/i))) {
          fx.armorBonus = parseInt(m[1], 10);
          side = 'defense';
          summaries.push(`+${fx.armorBonus} ARM`);
        }
        if ((m = txt.match(/TOUGH\s*\((\d+)\)/i))) {
          fx.tough = parseInt(m[1], 10);
          side = 'defense';
          summaries.push(`TOUGH (${fx.tough})`);
        }
        if ((m = txt.match(/DODGE\s*\((\d+)\)/i))) {
          fx.dodge = parseInt(m[1], 10);
          side = 'defense';
          summaries.push(`DODGE (${fx.dodge})`);
        }
      }

      if (summaries.length > 0) {
        seen.add(name.toLowerCase());
        results.push({ name, state: stateL === 'passive' ? 'Situational' : stateRaw, side, energy, summary: summaries.join(' · '), text: txt, fx });
      }
    }
    return results;
  }

  function resolveActiveAbilityMods(unit, opts) {
    const out = {
      roaAll: 0, roaAssault: 0, roaCombat: 0, hitBonus: 0,
      precision: 0, precisionCombatOnly: 0,
      critBonus: 0, critAssaultOnly: 0, critCombatOnly: 0,
      debuffEnemyArmor: 0, armorBonus: 0, tough: 0, toughIfShielded: 0, dodge: 0,
      evadeAll: false, evadeRanged: false, evadeCombat: false, evadeModBonus: 0, evadeSize1Bonus: 0, fixedEvade4: false,
      hiddenGranted: false, impactHitBonus: 0, extraImpactDice: 0, targetLockSurge: false,
      capDmgTo1IfShielded: false, dmgReduction: 0, dmgReductionPerModel: 0,
      enemyRangedDicePenalty: 0, pddIgnoreInstant: false, debuffEnemyRangedHit: 0, debuffEnemyRange: 0,
      headShotDmg3: false, pierceArmoured3: false, shapedBlast: false, smartShells: false, flamerTemplateMode: false,
      speedBonus: 0, debuffEnemyChargeSpeed: 0, bonusStrikes: [],
    };
    const activeNames = (opts && Array.isArray(opts.activeAbilities)) ? opts.activeAbilities : [];
    if (!unit || !activeNames.length) return out;
    const activeSet = new Set(activeNames.map((s) => String(s).toLowerCase()));
    const list = getUnitCombatActiveAbilities(unit, opts.upgrades);
    for (const ab of list) {
      if (!activeSet.has(ab.name.toLowerCase())) continue;
      const fx = ab.fx || {};
      if (fx.roaBonus) {
        if (fx.combatOnly) out.roaCombat += fx.roaBonus;
        else if (fx.assaultOnly) out.roaAssault += fx.roaBonus;
        else out.roaAll += fx.roaBonus;
      }
      if (fx.hitBonus) out.hitBonus += fx.hitBonus;
      if (fx.precision) {
        if (fx.precisionCombatOnly) out.precisionCombatOnly = Math.max(out.precisionCombatOnly, fx.precision);
        else out.precision = Math.max(out.precision, fx.precision);
      }
      if (fx.critBonus) {
        if (fx.critCombatOnly) out.critCombatOnly += fx.critBonus;
        else if (fx.critAssaultOnly) out.critAssaultOnly += fx.critBonus;
        else out.critBonus += fx.critBonus;
      }
      if (fx.debuffEnemyArmor) out.debuffEnemyArmor += fx.debuffEnemyArmor;
      if (fx.armorBonus) out.armorBonus += fx.armorBonus;
      if (fx.tough) out.tough = Math.max(out.tough, fx.tough);
      if (fx.toughIfShielded) out.toughIfShielded = Math.max(out.toughIfShielded, fx.toughIfShielded);
      if (fx.dodge) out.dodge = Math.max(out.dodge, fx.dodge);
      if (fx.evadeAll) out.evadeAll = true;
      if (fx.evadeRanged) out.evadeRanged = true;
      if (fx.evadeCombat) out.evadeCombat = true;
      if (fx.evadeModBonus) out.evadeModBonus += fx.evadeModBonus;
      if (fx.evadeSize1Bonus) out.evadeSize1Bonus += fx.evadeSize1Bonus;
      if (fx.fixedEvade4) out.fixedEvade4 = true;
      if (fx.hiddenGranted) out.hiddenGranted = true;
      if (fx.impactHitBonus) out.impactHitBonus += fx.impactHitBonus;
      if (fx.extraImpactDice) out.extraImpactDice += fx.extraImpactDice;
      if (fx.targetLockSurge) out.targetLockSurge = true;
      if (fx.capDmgTo1IfShielded) out.capDmgTo1IfShielded = true;
      if (fx.dmgReduction) out.dmgReduction += fx.dmgReduction;
      if (fx.dmgReductionPerModel) out.dmgReductionPerModel += fx.dmgReductionPerModel;
      if (fx.enemyRangedDicePenalty) out.enemyRangedDicePenalty += fx.enemyRangedDicePenalty;
      if (fx.pddIgnoreInstant) out.pddIgnoreInstant = true;
      if (fx.debuffEnemyRangedHit) out.debuffEnemyRangedHit += fx.debuffEnemyRangedHit;
      if (fx.debuffEnemyRange) out.debuffEnemyRange += fx.debuffEnemyRange;
      if (fx.headShotDmg3) out.headShotDmg3 = true;
      if (fx.pierceArmoured3) out.pierceArmoured3 = true;
      if (fx.shapedBlast) out.shapedBlast = true;
      if (fx.smartShells) out.smartShells = true;
      if (fx.flamerTemplateMode) out.flamerTemplateMode = true;
      if (fx.speedBonus) out.speedBonus += fx.speedBonus;
      if (fx.debuffEnemyChargeSpeed) out.debuffEnemyChargeSpeed += fx.debuffEnemyChargeSpeed;
      if (fx.bonusStrike) out.bonusStrikes.push(fx.bonusStrike);
    }
    return out;
  }

  /**
   * Extracts combat-relevant official Faction & Tactical Card Boosts for a given faction
   * straight from SCTMG_CARDS so players can toggle cards live in the Dice Arena!
   */
  function getCombatCardBoosts(faction, cardsData) {
    const data = cardsData || (typeof globalThis !== 'undefined' && globalThis.SCTMG_CARDS) || (typeof self !== 'undefined' && self.SCTMG_CARDS) || null;
    if (!data) return [];
    const fac = String(faction || '').toLowerCase();
    const pool = [...(data.FACTION_CARDS || []), ...(data.TACTICAL_CARDS || [])].filter(
      (c) => c && String(c.faction || '').toLowerCase() === fac
    );
    const out = [];
    const seen = new Set();

    for (const card of pool) {
      for (const b of (card.boosts || [])) {
        const bName = String(b.name || '').trim();
        const desc = String(b.description || '').trim();
        if (!bName || !desc) continue;
        const fx = {};
        const tags = [];
        let m;

        if ((m = desc.match(/PRECISION\s*\((\d+)\)/i))) {
          fx.precision = parseInt(m[1], 10);
          if (/Close Combat/i.test(desc)) fx.combatOnly = true;
          else if (/Ranged Weapon/i.test(desc)) fx.assaultOnly = true;
          tags.push(`PRECISION (${fx.precision})${fx.combatOnly ? ' Melee' : fx.assaultOnly ? ' Ranged' : ''}`);
        }
        if ((m = desc.match(/CRITICAL\s+HIT\s*\((\d+)\)/i))) {
          fx.critBonus = parseInt(m[1], 10);
          if (/Close Combat/i.test(desc)) fx.critCombatOnly = true;
          else if (/Ranged Weapon/i.test(desc)) fx.critAssaultOnly = true;
          tags.push(`CRIT (${fx.critBonus})${fx.critAssaultOnly ? ' Ranged' : fx.critCombatOnly ? ' Melee' : ''}`);
        }
        if ((m = desc.match(/TOUGH\s*\((\d+)\)/i))) {
          fx.tough = parseInt(m[1], 10);
          tags.push(`TOUGH (${fx.tough})`);
        }
        if ((m = desc.match(/DODGE\s*\((\d+)\)/i))) {
          fx.dodge = parseInt(m[1], 10);
          tags.push(`DODGE (${fx.dodge})`);
        }
        if ((m = desc.match(/ANTI-EVADE\s*\((\d+)\)/i))) {
          fx.antiEvade = parseInt(m[1], 10);
          tags.push(`ANTI-EVADE (${fx.antiEvade})`);
        }
        if ((m = desc.match(/BUFF\s+Range\s*\((\d+)\)/i))) {
          fx.rangeBonus = parseInt(m[1], 10);
          tags.push(`+${fx.rangeBonus}" Range`);
        }
        if ((m = desc.match(/reduce\s+the\s+Total\s+Damage\s+by\s+(\d+)/i))) {
          fx.dmgReduction = parseInt(m[1], 10);
          fx.dmgReductionMin1 = /minimum\s+of\s+1/i.test(desc);
          tags.push(`-${fx.dmgReduction} DMG${fx.dmgReductionMin1 ? ' (min 1)' : ''}`);
        }
        if (/eligible\s+to\s+make\s+an\s+Evade\s+Roll\s+against\s+that\s+attack/i.test(desc) && /Close Combat/i.test(desc)) {
          fx.evadeCombat = true;
          tags.push('Evade vs Melee');
        }
        if ((m = desc.match(/Apply\s+a\s*\+(\d+)\s*Modifier\s+to\s+that\s+roll/i)) && /Evade\s+Roll/i.test(desc)) {
          fx.evadeModBonus = parseInt(m[1], 10);
          tags.push(`+${fx.evadeModBonus} Evade`);
        }
        if ((m = desc.match(/\+(\d+)\s*Modifier\s+to\s+.*IMPACT\s+Hit\s+Rolls/i))) {
          fx.impactHitBonus = parseInt(m[1], 10);
          tags.push(`+${fx.impactHitBonus} Impact Hit`);
        }
        if ((m = desc.match(/IMPACT\s*\((\d+)\)\s*(\d)\+/i))) {
          fx.grantImpact = { dicePerModel: parseInt(m[1], 10), hitTN: parseInt(m[2], 10) };
          tags.push(`IMPACT (${m[1]}) ${m[2]}+`);
        }

        if (!tags.length) continue;
        const dedupKey = `${bName.toLowerCase()}::${tags.join('|')}`;
        if (seen.has(dedupKey)) continue;
        seen.add(dedupKey);
        const id = `${card.id}::${bName}`;
        const role = (fx.tough || fx.dodge || fx.dmgReduction || fx.evadeCombat || fx.evadeModBonus)
          ? ((fx.precision || fx.critBonus || fx.antiEvade || fx.rangeBonus || fx.impactHitBonus || fx.grantImpact) ? 'both' : 'defense')
          : 'offense';
        const requiredTags = [];
        if (/\bMechanical\b/i.test(desc)) requiredTags.push('Mechanical');
        if (/\bBiological\b/i.test(desc)) requiredTags.push('Biological');
        if (/\bGround\s+Unit/i.test(desc)) requiredTags.push('Ground');
        out.push({
          id,
          cardId: card.id,
          cardName: card.name,
          isFactionCard: Boolean(card.isFactionCard),
          cost: Number(card.cost) || 0,
          resource: Number(card.resource) || 0,
          name: bName,
          summary: tags.join(' · '),
          description: desc,
          role,
          requiredTags,
          fx,
        });
      }
    }
    return out;
  }

  function resolveCardBoostMods(unit, opts, cardsData) {
    const out = {
      precisionAll: 0, precisionAssault: 0, precisionCombat: 0,
      critAll: 0, critAssault: 0, critCombat: 0,
      tough: 0, dodge: 0, antiEvade: 0, rangeBonus: 0,
      dmgReduction: 0, dmgReductionMin1: false,
      evadeCombat: false, evadeModBonus: 0,
      impactHitBonus: 0, grantImpact: null,
    };
    const picked = (opts && Array.isArray(opts.cardBoosts)) ? opts.cardBoosts : [];
    if (!unit || !picked.length) return out;
    const pickedSet = new Set(picked.map((s) => String(s).toLowerCase()));
    const list = getCombatCardBoosts(unit.faction, cardsData);
    for (const cb of list) {
      if (!pickedSet.has(cb.id.toLowerCase()) && !pickedSet.has(cb.name.toLowerCase())) continue;
      if (!unitMatchesCardBoost(unit, cb)) continue;
      const fx = cb.fx || {};
      if (fx.precision) {
        if (fx.combatOnly) out.precisionCombat = Math.max(out.precisionCombat, fx.precision);
        else if (fx.assaultOnly) out.precisionAssault = Math.max(out.precisionAssault, fx.precision);
        else out.precisionAll = Math.max(out.precisionAll, fx.precision);
      }
      if (fx.critBonus) {
        if (fx.critCombatOnly) out.critCombat += fx.critBonus;
        else if (fx.critAssaultOnly) out.critAssault += fx.critBonus;
        else out.critAll += fx.critBonus;
      }
      if (fx.tough) out.tough = Math.max(out.tough, fx.tough);
      if (fx.dodge) out.dodge = Math.max(out.dodge, fx.dodge);
      if (fx.antiEvade) out.antiEvade = Math.max(out.antiEvade, fx.antiEvade);
      if (fx.rangeBonus) out.rangeBonus += fx.rangeBonus;
      if (fx.dmgReduction) {
        out.dmgReduction += fx.dmgReduction;
        if (fx.dmgReductionMin1) out.dmgReductionMin1 = true;
      }
      if (fx.evadeCombat) out.evadeCombat = true;
      if (fx.evadeModBonus) out.evadeModBonus += fx.evadeModBonus;
      if (fx.impactHitBonus) out.impactHitBonus += fx.impactHitBonus;
      if (fx.grantImpact) out.grantImpact = fx.grantImpact;
    }
    return out;
  }

  function isEvadeEligible(defender, phase, weaponKw, atkOpts, defOpts, overrides) {
    const ov = overrides || DEFAULT_OVERRIDES;
    if (!defender || !defender.stats || defender.stats.evade == null) return { eligible: false, reason: 'No EVA stat' };
    const dTags = (defender.tags || []).map((t) => String(t).toLowerCase());
    const isFlying = dTags.includes('flying');
    const traits = extractUnitPassiveTraits(defender, defOpts && defOpts.upgrades);
    const actMods = resolveActiveAbilityMods(defender, defOpts);
    const cardMods = resolveCardBoostMods(defender, defOpts);

    if (defOpts && defOpts.evadeGranted) return { eligible: true, reason: 'Ability / Upgrade Evade' };
    if (actMods.fixedEvade4) return { eligible: true, reason: 'Prophetic Vision (Unmodifiable 4+ Evade)' };
    if (traits.alwaysEvade) return { eligible: true, reason: 'Passive Ability (All Attacks)' };
    if (actMods.evadeAll) return { eligible: true, reason: 'Active Ability Evade' };
    if (phase === 'assault' && actMods.evadeRanged) return { eligible: true, reason: 'Reaction / Ability Evade vs Ranged' };
    if (phase === 'combat' && (actMods.evadeCombat || cardMods.evadeCombat)) return { eligible: true, reason: 'Combat Shield / Card Evade' };
    if ((defOpts && defOpts.hidden) || actMods.hiddenGranted) return { eligible: true, reason: 'HIDDEN Status' };
    if (defOpts && defOpts.burrowed) return { eligible: true, reason: 'BURROWED Status' };
    if (phase === 'assault') {
      if (traits.lurkingStationaryEvade && defOpts && defOpts.stationary) {
        return { eligible: true, reason: 'Lurking (Stationary Evade)' };
      }
      if (ov.highGroundGrantsEvade && defOpts && defOpts.highGround && !isFlying && !(atkOpts && atkOpts.highGround)) {
        return { eligible: true, reason: 'HIGH GROUND Cover (§7.1.3)' };
      }
      if (ov.engagedRangedGrantsEvade && defOpts && defOpts.engaged) {
        return { eligible: true, reason: 'Engaged vs Ranged (§8.7.4)' };
      }
      if (atkOpts && atkOpts.engaged && (traits.indomitable || (atkOpts && atkOpts._atkIndomitable))) {
        return { eligible: true, reason: 'Indomitable (Engaged Shoot Evade)' };
      }
      if (ov.indirectNoLosGrantsEvade && weaponKw && weaponKw.indirectFire && atkOpts && atkOpts.noLos) {
        return { eligible: true, reason: 'INDIRECT FIRE (No LoS)' };
      }
    }
    return { eligible: false, reason: 'Not triggered' };
  }

  /**
   * Resolves effective parameters for a single weapon batch against a defender.
   */
  function computeWeaponContext(attacker, weapon, defender, opts) {
    const o = opts || {};
    const ov = o.overrides || DEFAULT_OVERRIDES;
    const atkOpts = o.attackerOpts || {};
    const defOpts = o.defenderOpts || {};
    const kw = parseWeaponKeywords(weapon);
    const atkTraits = extractUnitPassiveTraits(attacker, atkOpts.upgrades);
    const defTraits = extractUnitPassiveTraits(defender, defOpts.upgrades);
    const atkAct = resolveActiveAbilityMods(attacker, atkOpts);
    const defAct = resolveActiveAbilityMods(defender, defOpts);
    const atkCards = resolveCardBoostMods(attacker, atkOpts);
    const defCards = resolveCardBoostMods(defender, defOpts);
    const phase = weapon.phase || 'assault';
    const modelsAlive = Math.max(0, Number(atkOpts.modelsAlive != null ? atkOpts.modelsAlive : (attacker.small ? attacker.small.models : 1)));
    const distance = o.distance != null ? Number(o.distance) : null;

    // Eligibility checks
    const reasons = [];
    if (modelsAlive <= 0) reasons.push('No models alive');
    if (phase === 'combat' && (isFlyingUnit(attacker) || isFlyingUnit(defender))) {
      reasons.push('Flying units cannot engage in Combat (§11)');
    }
    if (!targetTagMatches(weapon.target, defender.tags)) {
      reasons.push(`Target requires ${weapon.target}`);
    }
    const effPinpoint = kw.pinpoint || (atkAct.shapedBlast && atkOpts.siegeMode && phase === 'assault');
    const effIndirect = kw.indirectFire || (atkAct.smartShells && atkOpts.siegeMode && phase === 'assault');
    const canIndomitableShoot = (atkTraits.indomitable || defTraits.indomitable) && !(atkTraits.pointBlank && atkOpts.siegeMode);
    if (phase === 'assault' && kw.bulky && atkOpts.engaged && !canIndomitableShoot) {
      reasons.push('BULKY cannot shoot while Engaged');
    }
    if (phase === 'assault' && defOpts.engaged && !effPinpoint && !o.allowShootingEngaged && !canIndomitableShoot) {
      reasons.push('Target is Engaged (needs PINPOINT)');
    }
    if (phase === 'assault' && (defOpts.hidden || defAct.hiddenGranted) && distance != null && distance > 4) {
      reasons.push('Target HIDDEN (>4")');
    }

    // Range & Long Range modifier (incl. Laser Targeting Systems, Grooved Spines, Smart Shells, Optical Flare & Cards)
    let rangeHitMod = 0;
    const baseRangeRaw = (Number(weapon.rangeInches) || 12) + (phase === 'assault' ? (atkCards.rangeBonus || 0) : 0);
    const baseRange = (phase === 'assault' && defAct.debuffEnemyRange > 0) ? Math.max(2, baseRangeRaw - defAct.debuffEnemyRange) : baseRangeRaw;
    let effLongRange = kw.longRange ? (kw.longRange + (phase === 'assault' ? (atkCards.rangeBonus || 0) : 0)) : 0;
    if (atkTraits.laserTargeting16 && /quad k12/i.test(weapon.name || '')) effLongRange = Math.max(effLongRange, 16 + (atkCards.rangeBonus || 0));
    if (atkTraits.groovedSpines16 && /needle spines/i.test(weapon.name || '')) effLongRange = Math.max(effLongRange, 16 + (atkCards.rangeBonus || 0));
    if (atkAct.smartShells && atkOpts.siegeMode && phase === 'assault') effLongRange = Math.max(effLongRange, 24);
    if (phase === 'assault' && defAct.debuffEnemyRange > 0) effLongRange = 0; // Optical Flare disables LONG RANGE!
    const maxRange = Math.max(baseRange, effLongRange);
    if (phase === 'assault' && distance != null) {
      if (distance > maxRange) {
        reasons.push(`Out of range (${distance}" > ${maxRange}")`);
      } else if (distance > baseRange && effLongRange > baseRange) {
        rangeHitMod = -1; // Long Range suffers -1 Hit modifier (TN + 1)
      }
    }

    // Attacking models count (Specialist = 1 model; base weapons deduct specialists)
    let firingModels = modelsAlive;
    if (weapon._modelsUsing != null) {
      firingModels = Math.min(modelsAlive, weapon._modelsUsing);
    } else if (kw.specialist) {
      firingModels = Math.min(modelsAlive, 1);
    } else if (weapon._specialistDeducted) {
      firingModels = Math.max(0, modelsAlive - weapon._specialistDeducted);
    }
    if (firingModels <= 0 && !reasons.length) reasons.push('0 models armed');

    // Rate of Attack (RoA)
    const defModelsAlive = Math.max(1, Number(defOpts.modelsAlive != null ? defOpts.modelsAlive : (defender.small ? defender.small.models : 1)));
    const templateHits = Math.min(defModelsAlive, Math.max(1, Number(o.templateHits) || 3));
    let roaPerModel = 1;
    const roaStr = String(weapon.roa || '1').trim().toUpperCase();
    let isTemplate = weapon.rangeType === 'blast' || weapon.rangeType === 'flamer' || String(weapon.surgeDice || '').toUpperCase() === 'BT';
    let fireItUpFtModels = 0;
    if (roaStr.includes('BT') || roaStr.includes('FT')) {
      isTemplate = true;
      const plusM = roaStr.match(/\+(\d+)/);
      roaPerModel = templateHits + (plusM ? parseInt(plusM[1], 10) : 0);
    } else if (atkAct.flamerTemplateMode && phase === 'assault' && /perdition flamethrower/i.test(weapon.name || '')) {
      isTemplate = true;
      roaPerModel = Math.max(1, parseInt(roaStr, 10) || 1);
      // Official Fire it Up: 1 model uses FT (up to 2 models if Current Supply Value is 2), remaining models roll regular RoA!
      fireItUpFtModels = Math.min(firingModels, getCurrentSupply(attacker, modelsAlive) >= 2 ? 2 : 1);
    } else {
      roaPerModel = Math.max(1, parseInt(roaStr, 10) || 1);
    }

    // BURST FIRE Y" (X)
    let burstBonus = 0;
    if (phase === 'assault' && kw.burstFire && (distance == null || distance <= kw.burstFire.range)) {
      if (distance != null && distance <= kw.burstFire.range) {
        burstBonus = kw.burstFire.bonusRoa;
      } else if (distance == null && atkOpts.inBurstRange) {
        burstBonus = kw.burstFire.bonusRoa;
      }
    }

    // LOCKED IN (X) vs Stationary (incl. Siege Tank Shaped Blast LOCKED IN 4)
    let lockedInBonus = 0;
    const effLockedIn = Math.max(kw.lockedIn || 0, (atkAct.shapedBlast && atkOpts.siegeMode && phase === 'assault') ? 4 : 0);
    if (phase === 'assault' && effLockedIn && defOpts.stationary) {
      lockedInBonus = effLockedIn;
    }

    const extraRoaMod = (Number(atkOpts.roaMod) || 0) + (atkAct.roaAll || 0) + (phase === 'assault' ? (atkAct.roaAssault || 0) : (atkAct.roaCombat || 0));
    const stimpackRoa = (atkOpts.stimpack && phase === 'assault') ? 1 : 0;
    const attackDiceBeforePenalty = fireItUpFtModels > 0
      ? Math.max(0, fireItUpFtModels * templateHits + Math.max(0, firingModels - fireItUpFtModels) * Math.max(1, roaPerModel + burstBonus + lockedInBonus + extraRoaMod + stimpackRoa))
      : Math.max(0, firingModels * Math.max(1, roaPerModel + burstBonus + lockedInBonus + extraRoaMod + stimpackRoa));
    // Guardian Shield (-1 die) / Point Defense Laser (-2 dice vs non-INSTANT ranged attacks)
    const totalDice = (phase === 'assault' && attackDiceBeforePenalty > 0 && defAct.enemyRangedDicePenalty > 0 && !(defAct.pddIgnoreInstant && kw.instant))
      ? Math.max(1, attackDiceBeforePenalty - defAct.enemyRangedDicePenalty)
      : attackDiceBeforePenalty;

    // Effective Hit TN (+X modifier reduces TN; -X modifier increases TN; incl. Debilitating Saliva -1 Hit within 8")
    const defHitPenalty = (phase === 'assault' && defAct.debuffEnemyRangedHit > 0 && (distance == null || distance <= 8)) ? defAct.debuffEnemyRangedHit : 0;
    const hitMod = (Number(atkOpts.hitMod) || 0) + (atkAct.hitBonus || 0) + rangeHitMod - defHitPenalty;
    const effHitTN = clampTN((Number(weapon.hit) || 4) - hitMod, ov);

    // Effective Surge (incl. Grenades - Frag, Hydriodic Bile, Fire it Up FT & Goliath Target Lock)
    const effectiveSurgeTags = [...(weapon.surge || [])];
    let effSurgeDice = String(weapon.surgeDice || '-').trim();
    if (atkAct.flamerTemplateMode && phase === 'assault' && /perdition flamethrower/i.test(weapon.name || '')) effSurgeDice = 'BT';
    if (atkTraits.hydriodicBile && /acid saliva/i.test(weapon.name || '')) {
      if (!effectiveSurgeTags.some((t) => t.toLowerCase() === 'light')) effectiveSurgeTags.push('Light');
      effSurgeDice = 'D3+1';
    }
    if (atkAct.targetLockSurge && /autocannon/i.test(weapon.name || '')) {
      if (!effectiveSurgeTags.some((t) => t.toLowerCase() === 'light')) effectiveSurgeTags.push('Light');
      if (!effectiveSurgeTags.some((t) => t.toLowerCase() === 'armoured')) effectiveSurgeTags.push('Armoured');
      effSurgeDice = 'D3+1';
    }
    const surgeMatches = surgeTagMatches(effectiveSurgeTags, defender.tags);
    if (atkTraits.fragGrenadesD6 && phase === 'assault' && /c-14/i.test(weapon.name || '') && (distance == null || distance <= 8) && effSurgeDice !== '-') {
      effSurgeDice = 'D6';
    }
    if (atkOpts.overrideSurgeDice) effSurgeDice = atkOpts.overrideSurgeDice;

    // Effective Precision, Crit, Dodge, Tough (incl. Passive Upgrades + Active Abilities + Faction/Tactical Cards)
    let upgradePrec = 0;
    if (atkTraits.adrenalGlandsPrec2 && /claws/i.test(weapon.name || '')) upgradePrec = Math.max(upgradePrec, 2);
    if (atkTraits.aresTargetingPrec1 && /autocannon|underbelly/i.test(weapon.name || '')) upgradePrec = Math.max(upgradePrec, 1);
    if (atkTraits.forTheAncientsPrec && phase === 'assault' && (distance == null || distance > 8)) upgradePrec = Math.max(upgradePrec, 1);
    const cardPrec = Math.max(atkCards.precisionAll, phase === 'assault' ? atkCards.precisionAssault : atkCards.precisionCombat);
    const actPrec = Math.max(atkAct.precision || 0, phase === 'combat' ? (atkAct.precisionCombatOnly || 0) : 0);
    const effPrecision = Math.max(kw.precision, atkTraits.precision, upgradePrec, actPrec, cardPrec, Number(atkOpts.precision) || 0);
    const cardCrit = (atkCards.critAll || 0) + (phase === 'assault' ? (atkCards.critAssault || 0) : (atkCards.critCombat || 0));
    const actCrit = (atkAct.critBonus || 0) + (phase === 'assault' ? (atkAct.critAssaultOnly || 0) : (atkAct.critCombatOnly || 0));
    const effCrit = kw.criticalHit + (Number(atkOpts.critBonus) || 0) + actCrit + cardCrit;
    const effDodge = Math.max(defTraits.dodge, defAct.dodge || 0, defCards.dodge || 0, Number(defOpts.dodge) || 0);
    const defenderHasShielded = Boolean((defender.stats && defender.stats.shield > 0) && !defOpts.shieldBroken && (o.defState ? o.defState.shielded : true));
    const heavyPlatingTough = (defTraits.heavyPlating && !defOpts.siegeMode) ? 1 : 0;
    const baseTough = Math.max(defTraits.tough, heavyPlatingTough, defAct.tough || 0, defCards.tough || 0, Number(defOpts.tough) || 0);
    const shieldOverchargeTough = (defAct.toughIfShielded > 0 && defenderHasShielded) ? defAct.toughIfShielded : 0;
    const effTough = Math.max(baseTough, shieldOverchargeTough);

    // Effective Armour TN (incl. Anti-Armour Missile / Corrode Armor debuff & Veteran of Tarsonis ARM buff)
    const armMod = (Number(defOpts.armorMod) || 0) + (defAct.armorBonus || 0) - (atkAct.debuffEnemyArmor || 0);
    const effArmorTN = clampTN((Number(defender.stats.armor) || 6) - armMod, ov);

    // Effective Evade (incl. Guidance ANTI-EVADE (2), Slugthrower, Prophetic Vision 4+ unmodifiable, Dark Swarm Size 1 +1 & Mutating Carapace +2)
    let upgradeAntiEvade = 0;
    if (atkTraits.guidanceAntiEvade2 && /glaive cannon/i.test(weapon.name || '')) upgradeAntiEvade = Math.max(upgradeAntiEvade, 2);
    if (atkTraits.slugthrowerAntiEvade && /c-14/i.test(weapon.name || '') && (distance == null || distance <= 8)) upgradeAntiEvade = Math.max(upgradeAntiEvade, 1);
    const evadeCheck = isEvadeEligible(defender, phase, { ...kw, indirectFire: effIndirect }, { ...atkOpts, _atkIndomitable: atkTraits.indomitable }, defOpts, ov);
    const darkSwarmBonus = (defAct.evadeSize1Bonus > 0 && (Number(defender.stats && defender.stats.size) || 2) === 1) ? defAct.evadeSize1Bonus : 0;
    const evadeMod = (Number(defOpts.evadeMod) || 0) + (defAct.evadeModBonus || 0) + darkSwarmBonus + (defCards.evadeModBonus || 0) - Math.max(kw.antiEvade, upgradeAntiEvade, atkCards.antiEvade || 0);
    let effEvadeTN = null;
    if (evadeCheck.eligible) {
      if (defAct.fixedEvade4) effEvadeTN = 4; // Prophetic Vision: exact 4+, cannot be modified!
      else if (defender.stats.evade != null) effEvadeTN = clampTN(Number(defender.stats.evade) - evadeMod, ov);
    }

    // Effective Damage (PIERCE [TAG] (X) + Aftershock Rounds + Head Shot + Magrail Munitions + Titan Killers + Improved Barrier cap!)
    let effDmg = Math.max(1, Number(weapon.dmg) || 1);
    let effConcentratedCap = kw.concentratedFire || 0;
    const dTagSet = new Set((defender.tags || []).map(normalizeCombatTag));
    let pierceTriggered = null;
    for (const p of kw.pierce) {
      const pTag = normalizeCombatTag(p.tag);
      if (pTag === 'all' || dTagSet.has(pTag)) {
        if (p.dmg > effDmg) {
          effDmg = p.dmg;
          pierceTriggered = `${pTag.toUpperCase()} → DMG ${p.dmg}`;
        }
      }
    }
    if (atkAct.pierceArmoured3 && /quad k12/i.test(weapon.name || '') && dTagSet.has('armoured') && 3 > effDmg) {
      effDmg = 3;
      pierceTriggered = 'MAGRAIL ARMOURED → DMG 3';
    }
    if (atkTraits.aftershockRounds && atkOpts.siegeMode && phase === 'assault') {
      const tSize = Math.max(1, Number(defender.stats && defender.stats.size) || 1);
      if (tSize > effDmg) {
        effDmg = tSize;
        pierceTriggered = `AFTERSHOCK (Size ${tSize}) → DMG ${tSize}`;
      }
    }
    if (atkAct.headShotDmg3 && phase === 'assault' && /c-20a|canister/i.test(weapon.name || '') && !atkOpts.engaged) {
      effDmg = Math.max(effDmg, 3);
      effConcentratedCap = 1;
      pierceTriggered = 'HEAD SHOT → DMG 3 (CONC. 1)';
    }
    if (phase === 'combat' && atkTraits.titanKillers && (Number(defender.stats.size) || 0) >= 3) {
      effDmg = Math.max(effDmg, 2);
      if (!pierceTriggered) pierceTriggered = 'TITAN KILLERS → DMG 2';
    }
    if (atkOpts.dmgBonus) effDmg += Number(atkOpts.dmgBonus);
    const rawEffDmg = effDmg;
    // Immortal Improved Barrier (0 PE Reaction): while Shielded, incoming weapon DMG is capped to max 1!
    let barrierCapped = false;
    if (defAct.capDmgTo1IfShielded && defenderHasShielded && effDmg > 1) {
      effDmg = 1;
      barrierCapped = true;
      pierceTriggered = 'IMPROVED BARRIER → CAPPED DMG 1';
    }
    const plaguedBonus = Boolean(atkTraits.plaguedMunitions && phase === 'assault' && /infested c-14/i.test(weapon.name || ''));

    return {
      eligible: reasons.length === 0 && totalDice > 0,
      reasons,
      weapon,
      kw,
      phase,
      distance,
      baseRange,
      maxRange,
      rangeHitMod,
      firingModels,
      totalDice,
      burstBonus,
      lockedInBonus,
      stimpackRoa,
      extraRoaMod,
      diceLost: attackDiceBeforePenalty - totalDice,
      isTemplate,
      templateHits,
      effHitTN,
      hitMod,
      surgeMatches,
      surgeTags: effectiveSurgeTags,
      effSurgeDice,
      effPrecision,
      effCrit,
      effDodge,
      effArmorTN,
      effTough,
      baseTough,
      toughIfShielded: defAct.toughIfShielded || 0,
      evadeEligible: evadeCheck.eligible,
      evadeReason: evadeCheck.reason,
      effEvadeTN,
      effDmg,
      rawEffDmg,
      capDmgTo1IfShielded: Boolean(defAct.capDmgTo1IfShielded),
      pierceTriggered,
      barrierCapped,
      plaguedBonus,
      concentratedCap: effConcentratedCap,
      overrides: ov,
    };
  }

  /**
   * Apply a total damage amount against defender squad state (mutates a clone and returns detailed result).
   */
  function applyDamageToSquad(defender, state, incomingDamage, concentratedCap) {
    const hp = Math.max(1, Number(state.hpPerModel || (defender.stats && defender.stats.hp)) || 1);
    let modelsAlive = Math.max(0, Number(state.modelsAlive));
    let remainingShield = Math.max(0, Number(state.remainingShield) || 0);
    let damageMarker = Math.max(0, Number(state.damageMarker) || 0);
    let shielded = Boolean(state.shielded && remainingShield > 0);
    const dmgReduction = Math.max(0, Number(state.dmgReduction) || 0);

    const netDamage = incomingDamage > 0
      ? (state.dmgReductionMin1 ? Math.max(1, incomingDamage - dmgReduction) : Math.max(0, incomingDamage - dmgReduction))
      : 0;
    const dmgReductionUsed = incomingDamage > 0 ? Math.max(0, incomingDamage - netDamage) : 0;
    const dmgReductionRemaining = Math.max(0, dmgReduction - dmgReductionUsed);
    let totalPool = damageMarker + netDamage;
    let kills = 0;
    let shieldBroken = false;
    const initialShield = remainingShield;

    while (modelsAlive > 0) {
      if (concentratedCap > 0 && kills >= concentratedCap) {
        totalPool = 0; // Concentrated Fire discards remaining damage!
        break;
      }
      const firstModelThreshold = hp + remainingShield;
      if (totalPool >= firstModelThreshold) {
        totalPool -= firstModelThreshold;
        modelsAlive -= 1;
        kills += 1;
        if (remainingShield > 0) {
          remainingShield = 0;
          shielded = false;
          shieldBroken = true;
        }
      } else {
        // Check if Shielded Status broke even without killing the 1st model
        if (remainingShield > 0 && totalPool > remainingShield) {
          shielded = false;
          shieldBroken = true;
        }
        break;
      }
    }

    if (modelsAlive <= 0) {
      totalPool = 0;
      remainingShield = 0;
      shielded = false;
    }

    const supplyBefore = getCurrentSupply(defender, state.modelsAlive);
    const supplyAfter = getCurrentSupply(defender, modelsAlive);

    return {
      modelsAlive,
      kills,
      damageDealt: netDamage,
      dmgReductionRemaining,
      damageMarker: totalPool,
      remainingShield,
      shielded,
      shieldBroken: shieldBroken || (initialShield > 0 && !shielded),
      supplyBefore,
      supplyAfter,
      supplyLost: Math.max(0, supplyBefore - supplyAfter),
      wiped: modelsAlive <= 0,
    };
  }

  function resolveAttackPool(ctx, naturalHits, surge) {
    const precisionSaved = Math.min(ctx.effPrecision, ctx.totalDice - naturalHits);
    const hits = naturalHits + precisionSaved;
    const rawBypass = surge + ctx.effCrit;
    const dodgeBlocked = Math.min(rawBypass, ctx.effDodge);
    const bypassCount = Math.min(hits, rawBypass - dodgeBlocked);
    return { precisionSaved, hits, dodgeBlocked, bypassCount, armorPool: hits - bypassCount };
  }

  function resolveArmourPool(ctx, attack, armorSaved) {
    const failed = attack.armorPool - armorSaved;
    const toughSaved = Math.min(failed, ctx.effTough);
    const armorFailed = failed - toughSaved;
    const damagePoolBeforeEvade = attack.bypassCount + armorFailed;
    const evadePool = ctx.evadeEligible && ctx.effEvadeTN != null
      ? (ctx.overrides.evadeBlocksSurge ? damagePoolBeforeEvade : armorFailed)
      : 0;
    return { toughSaved, armorFailed, damagePoolBeforeEvade, evadePool };
  }

  function resolveWeaponDamage(defender, defState, ctx, finalDamageDice) {
    const rawDamage = finalDamageDice * ctx.effDmg;
    let outcome = applyDamageToSquad(defender, defState, rawDamage, ctx.concentratedCap);
    if (ctx.plaguedBonus && outcome.damageDealt > 0 && outcome.modelsAlive > 0) {
      const hp = Math.max(1, Number(defState.hpPerModel || defender.stats?.hp) || 1);
      if (outcome.damageMarker + 1 < hp + outcome.remainingShield) {
        outcome = { ...outcome, damageDealt: outcome.damageDealt + 1, damageMarker: outcome.damageMarker + 1 };
      }
    }
    return { rawDamage, outcome };
  }

  function getPhysicalSurgeProfile(ctx) {
    const expr = String(ctx.effSurgeDice || '-').trim();
    if (!ctx.surgeMatches || !expr || expr === '-') return { value: 0 };
    if (ctx.isTemplate) return { value: ctx.templateHits };
    const dice = expr.match(/^(\d*)D(3|6)(?:\+(\d+))?$/i);
    if (!dice) return { value: Number.parseInt(expr, 10) || 0 };
    const count = Number(dice[1]) || 1;
    return { min: count, max: count * Number(dice[2]), bonus: Number(dice[3]) || 0 };
  }

  function resolvePhysicalWeaponBatch(defender, defState, ctx, rolls = {}) {
    const bounded = (value, max) => Math.max(0, Math.min(max, Math.trunc(Number(value) || 0)));
    const surgeProfile = getPhysicalSurgeProfile(ctx);
    const surgeValue = surgeProfile.value ?? (Math.max(surgeProfile.min, bounded(rolls.surge, surgeProfile.max)) + surgeProfile.bonus);
    const attack = resolveAttackPool(ctx, bounded(rolls.hits, ctx.totalDice), surgeValue);
    const armorSaved = bounded(rolls.armor, attack.armorPool);
    const armour = resolveArmourPool(ctx, attack, armorSaved);
    const evadeSaved = bounded(rolls.evade, armour.evadePool);
    const finalDamageDice = armour.damagePoolBeforeEvade - evadeSaved;
    return {
      ...attack, ...armour, armorSaved, evadeSaved, finalDamageDice, surgeValue,
      ...resolveWeaponDamage(defender, defState, ctx, finalDamageDice),
    };
  }

  /**
   * Execute one Three-Pool weapon batch for the Arena and simulator.
   */
  function rollSingleWeaponBatch(attacker, weapon, defender, defState, opts) {
    const random = opts?.random || Math.random;
    const ctx = computeWeaponContext(attacker, weapon, defender, { ...(opts || {}), defState });
    if (!ctx.eligible) {
      return {
        ctx,
        skipped: true,
        reasons: ctx.reasons,
        hitRolls: [],
        hits: 0,
        precisionSaved: 0,
        surgeRoll: null,
        bypassCount: 0,
        armorRolls: [],
        armorSaved: 0,
        toughSaved: 0,
        damagePoolBeforeEvade: 0,
        evadeRolls: [],
        evadeSaved: 0,
        finalDamageDice: 0,
        rawDamage: 0,
        outcome: { ...defState, kills: 0, damageDealt: 0, supplyLost: 0, shieldBroken: false, wiped: defState.modelsAlive <= 0 },
      };
    }

    // Step 1: Attack Pool
    const hitRolls = [];
    let naturalHits = 0;
    for (let i = 0; i < ctx.totalDice; i++) {
      const r = rollD6(random);
      const ok = r === 6 || (r !== 1 && r >= ctx.effHitTN);
      hitRolls.push({ val: r, ok, salvaged: false });
      if (ok) naturalHits++;
    }

    // Step 2: Resolve Surge + Critical Hit - Dodge
    let surgeRoll = null;
    let surgeVal = 0;
    if (ctx.effSurgeDice && ctx.effSurgeDice !== '-') {
      if (ctx.isTemplate) {
        surgeRoll = { rolled: ctx.surgeMatches ? ctx.templateHits : 0, rawDie: ctx.templateHits, expr: 'BT', matched: ctx.surgeMatches };
        surgeVal = ctx.surgeMatches ? ctx.templateHits : 0;
      } else {
        const sr = rollSurgeExpression(ctx.effSurgeDice, ctx.templateHits, random);
        surgeRoll = { ...sr, matched: ctx.surgeMatches };
        surgeVal = ctx.surgeMatches ? sr.rolled : 0;
      }
    }
    const { precisionSaved, hits, bypassCount, dodgeBlocked, armorPool } = resolveAttackPool(ctx, naturalHits, surgeVal);
    let remainingPrecision = precisionSaved;
    for (const roll of hitRolls) {
      if (remainingPrecision === 0) break;
      if (!roll.ok) {
        roll.ok = true;
        roll.salvaged = true;
        remainingPrecision--;
      }
    }

    // Step 3: Armour Pool + TOUGH (X)
    const armorRolls = [];
    let armorSaved = 0;
    for (let i = 0; i < armorPool; i++) {
      const r = rollD6(random);
      const saved = r === 6 || (r !== 1 && r >= ctx.effArmorTN);
      armorRolls.push({ val: r, saved, toughSaved: false });
      if (saved) armorSaved++;
    }
    const { toughSaved, damagePoolBeforeEvade, evadePool } = resolveArmourPool(ctx, { armorPool, bypassCount }, armorSaved);
    let remainingTough = toughSaved;
    for (const roll of armorRolls) {
      if (remainingTough === 0) break;
      if (!roll.saved) {
        roll.toughSaved = true;
        roll.saved = true;
        remainingTough--;
      }
    }

    // Step 4: Conditional Evade Roll (Official FAQ: Evade can cancel Surge/Crit dice too unless overridden)
    const evadeRolls = [];
    let evadeSaved = 0;
    for (let i = 0; i < evadePool; i++) {
      const r = rollD6(random);
      const saved = r === 6 || (r !== 1 && r >= ctx.effEvadeTN);
      evadeRolls.push({ val: r, saved });
      if (saved) evadeSaved++;
    }
    const finalDamageDice = damagePoolBeforeEvade - evadeSaved;

    return {
      ctx,
      skipped: false,
      hitRolls,
      hits,
      precisionSaved,
      surgeRoll,
      bypassCount,
      dodgeBlocked,
      armorRolls,
      armorSaved,
      toughSaved,
      damagePoolBeforeEvade,
      evadeRolls,
      evadeSaved,
      finalDamageDice,
      ...resolveWeaponDamage(defender, defState, ctx, finalDamageDice),
    };
  }

  /**
   * Resolve IMPACT (X) Y+ charge hits (no Surge, DMG 1, HIDDEN immune).
   */
  function rollImpactHits(attacker, defender, defState, opts) {
    const random = opts?.random || Math.random;
    const o = opts || {};
    const ov = o.overrides || DEFAULT_OVERRIDES;
    const atkOpts = o.attackerOpts || {};
    const defOpts = o.defenderOpts || {};
    if (isFlyingUnit(attacker) || isFlyingUnit(defender)) return null; // Part 11 FLYING: cannot Charge or be Charged
    const traits = extractUnitPassiveTraits(attacker, atkOpts.upgrades);
    const atkAct = resolveActiveAbilityMods(attacker, atkOpts);
    const defAct = resolveActiveAbilityMods(defender, defOpts);
    const atkCards = resolveCardBoostMods(attacker, atkOpts);
    const defCards = resolveCardBoostMods(defender, defOpts);
    const defTraits = extractUnitPassiveTraits(defender, defOpts.upgrades);
    if (defTraits.immuneToImpact) return null; // Biological Structure (e.g. Bile Launcher) is immune to IMPACT
    const effImpact = traits.impact || atkCards.grantImpact;
    if (!effImpact) return null;
    if (ov.hiddenImmuneToImpact && (defOpts.hidden || defAct.hiddenGranted)) return null;
    const modelsAlive = Math.max(0, Number(atkOpts.modelsAlive != null ? atkOpts.modelsAlive : (attacker.small ? attacker.small.models : 1)));
    if (modelsAlive <= 0) return null;

    const dicePerModel = effImpact.dicePerModel + (traits.impactExtraDice || 0);
    const totalDice = modelsAlive * dicePerModel + (atkAct.extraImpactDice || 0);
    const effHitTN = clampTN(effImpact.hitTN - (Number(atkOpts.impactHitMod) || 0) - (atkAct.impactHitBonus || 0) - (atkCards.impactHitBonus || 0), ov);
    const hitRolls = [];
    let hits = 0;
    for (let i = 0; i < totalDice; i++) {
      const r = rollD6(random);
      const ok = r === 6 || (r !== 1 && r >= effHitTN);
      hitRolls.push({ val: r, ok });
      if (ok) hits++;
    }

    const effArmorTN = clampTN((Number(defender.stats.armor) || 6) - (Number(defOpts.armorMod) || 0) - (defAct.armorBonus || 0), ov);
    const hpTough = (defTraits.heavyPlating && !defOpts.siegeMode) ? 1 : 0;
    const shTough = (defAct.toughIfShielded > 0 && defState && defState.shielded) ? defAct.toughIfShielded : 0;
    const effTough = Math.max(defTraits.tough, hpTough, defAct.tough || 0, shTough, defCards.tough || 0, Number(defOpts.tough) || 0);
    const armorRolls = [];
    let armorFailed = 0;
    let toughSaved = 0;
    for (let i = 0; i < hits; i++) {
      const r = rollD6(random);
      const saved = r === 6 || (r !== 1 && r >= effArmorTN);
      armorRolls.push({ val: r, saved, toughSaved: false });
      if (!saved) armorFailed++;
    }
    for (let i = 0; i < armorRolls.length && toughSaved < effTough; i++) {
      if (!armorRolls[i].saved) {
        armorRolls[i].toughSaved = true;
        armorRolls[i].saved = true;
        toughSaved++;
        armorFailed--;
      }
    }

    const evadeCheck = isEvadeEligible(defender, 'combat', null, atkOpts, defOpts, ov);
    const evadeRolls = [];
    let evadeSaved = 0;
    let finalDice = armorFailed;
    if (evadeCheck.eligible && (defAct.fixedEvade4 || defender.stats.evade != null) && armorFailed > 0) {
      const effEvadeTN = defAct.fixedEvade4 ? 4 : clampTN(Number(defender.stats.evade) - (Number(defOpts.evadeMod) || 0) - (defAct.evadeModBonus || 0), ov);
      finalDice = 0;
      for (let i = 0; i < armorFailed; i++) {
        const r = rollD6(random);
        const saved = r === 6 || (r !== 1 && r >= effEvadeTN);
        evadeRolls.push({ val: r, saved });
        if (saved) evadeSaved++;
        else finalDice++;
      }
    }

    const outcome = applyDamageToSquad(defender, defState, finalDice, 0);
    return {
      isImpact: true,
      label: `IMPACT (${dicePerModel}) ${effHitTN}+`,
      totalDice,
      hitRolls,
      hits,
      armorRolls,
      toughSaved,
      evadeRolls,
      evadeSaved,
      finalDamageDice: finalDice,
      rawDamage: finalDice,
      outcome,
    };
  }

  function createInitialSquadState(unit, opts) {
    const o = opts || {};
    const size = o.size === 'large' && unit.large ? unit.large : (unit.small || { models: 1, cost: 0, supply: 0 });
    const models = Math.max(1, Number(o.modelsAlive != null ? o.modelsAlive : size.models) || 1);
    const shield = Math.max(0, Number(unit.stats && unit.stats.shield) || 0);
    const traits = extractUnitPassiveTraits(unit, o.upgrades);
    const actMods = resolveActiveAbilityMods(unit, o);
    const cardMods = resolveCardBoostMods(unit, o);
    const hpPerModel = Math.max(1, (Number(unit.stats && unit.stats.hp) || 1) + (traits.kineticFoamHpBonus || 0));
    const perModelRed = actMods.dmgReductionPerModel > 0
      ? actMods.dmgReductionPerModel * (models + (traits.stabilizerMedpacks ? 1 : 0))
      : 0;
    return {
      modelsMax: models,
      modelsAlive: models,
      hpPerModel,
      remainingShield: o.shieldBroken ? 0 : shield,
      shieldMax: shield,
      shielded: shield > 0 && !o.shieldBroken,
      damageMarker: Math.max(0, Number(o.damageMarker) || 0),
      dmgReduction: Math.max(0, (Number(o.dmgReduction) || 0) + (actMods.dmgReduction || 0) + perModelRed + (cardMods.dmgReduction || 0)),
      dmgReductionMin1: Boolean(o.dmgReductionMin1 || cardMods.dmgReductionMin1),
      supplyMax: getCurrentSupply(unit, models),
      supplyCurrent: getCurrentSupply(unit, models),
    };
  }

  /**
   * Executes a toggled direct-damage or HITS X (Y) Active Combat Ability
   * (Psionic Storm, Psionic Gale, Corrosive Bile, Seeker Missile, Destruction Wave, Shadow Strike, Plague, Bio-Kill Switch).
   */
  function rollBonusAbilityBatch(attacker, strike, defender, defState, opts) {
    const random = opts?.random || Math.random;
    if (!strike || !defender || !defState || defState.modelsAlive <= 0) return null;
    const o = opts || {};
    const ov = o.overrides || DEFAULT_OVERRIDES;
    const atkOpts = o.attackerOpts || {};
    const defOpts = o.defenderOpts || {};
    const dist = o.distance != null ? Number(o.distance) : 10;
    if (strike.phase === 'assault' && strike.maxRange != null && dist > strike.maxRange) return null;

    const atkModels = Math.max(1, Number(atkOpts.modelsAlive != null ? atkOpts.modelsAlive : (attacker.small ? attacker.small.models : 1)));
    const templateHits = Math.min(defState.modelsAlive, Math.max(1, Number(o.templateHits) || 3));
    const defTraits = extractUnitPassiveTraits(defender, defOpts.upgrades);
    const defAct = resolveActiveAbilityMods(defender, defOpts);
    const defCards = resolveCardBoostMods(defender, defOpts);

    let hitRolls = [];
    let armorRolls = [];
    let evadeRolls = [];
    let hits = 0;
    let armorSaved = 0;
    let toughSaved = 0;
    let evadeSaved = 0;
    let finalDamageDice = 0;
    let rawDamage = 0;

    if (strike.kind === 'hits') {
      hits = strike.perModel ? (atkModels * strike.count) : strike.count;
      const effArmorTN = clampTN((Number(defender.stats.armor) || 6) - (Number(defOpts.armorMod) || 0) - (defAct.armorBonus || 0) + (strike.armorDebuff || 0), ov);
      const hpTough = (defTraits.heavyPlating && !defOpts.siegeMode) ? 1 : 0;
      const shTough = (defAct.toughIfShielded > 0 && defState.shielded) ? defAct.toughIfShielded : 0;
      const effTough = Math.max(defTraits.tough, hpTough, defAct.tough || 0, shTough, defCards.tough || 0, Number(defOpts.tough) || 0);
      let armFail = 0;
      for (let i = 0; i < hits; i++) {
        const r = rollD6(random);
        const saved = r === 6 || (r !== 1 && r >= effArmorTN);
        armorRolls.push({ val: r, saved, toughSaved: false });
        if (saved) armorSaved++;
        else armFail++;
      }
      for (let i = 0; i < armorRolls.length && toughSaved < effTough; i++) {
        if (!armorRolls[i].saved) { armorRolls[i].toughSaved = true; armorRolls[i].saved = true; toughSaved++; armFail--; }
      }
      const evChk = isEvadeEligible(defender, strike.phase || 'assault', null, atkOpts, defOpts, ov);
      finalDamageDice = armFail;
      if (evChk.eligible && (defAct.fixedEvade4 || defender.stats.evade != null) && armFail > 0) {
        const eTN = defAct.fixedEvade4 ? 4 : clampTN(Number(defender.stats.evade) - (Number(defOpts.evadeMod) || 0) - (defAct.evadeModBonus || 0), ov);
        finalDamageDice = 0;
        for (let i = 0; i < armFail; i++) {
          const r = rollD6(random);
          const saved = r === 6 || (r !== 1 && r >= eTN);
          evadeRolls.push({ val: r, saved });
          if (saved) evadeSaved++;
          else finalDamageDice++;
        }
      }
      const effDmg = (defAct.capDmgTo1IfShielded && defState.shielded) ? Math.min(1, strike.dmg || 1) : (strike.dmg || 1);
      rawDamage = finalDamageDice * effDmg;
    } else if (strike.kind === 'roll_dmg') {
      const diceCnt = (strike.baseDice || 3) + templateHits;
      const effTn = (strike.ourMindsAsOne && getCurrentSupply(attacker, atkModels) >= 2) ? 4 : (strike.tn || 5);
      for (let i = 0; i < diceCnt; i++) {
        const r = rollD6(random);
        const ok = r >= effTn;
        hitRolls.push({ val: r, ok, salvaged: false });
        if (ok) hits++;
      }
      finalDamageDice = hits;
      // Nimble / Always Evade applies vs Special Abilities!
      if ((defTraits.alwaysEvade || defAct.fixedEvade4) && (defAct.fixedEvade4 || defender.stats.evade != null) && hits > 0) {
        const eTN = defAct.fixedEvade4 ? 4 : clampTN(Number(defender.stats.evade) - (Number(defOpts.evadeMod) || 0), ov);
        finalDamageDice = 0;
        for (let i = 0; i < hits; i++) {
          const r = rollD6(random);
          const saved = r === 6 || (r !== 1 && r >= eTN);
          evadeRolls.push({ val: r, saved });
          if (saved) evadeSaved++;
          else finalDamageDice++;
        }
      }
      rawDamage = finalDamageDice * (strike.dmg || 1);
    } else if (strike.kind === 'direct_dmg') {
      hits = strike.dmg || 2;
      finalDamageDice = hits;
      rawDamage = hits;
    }

    if (strike.nonLethal && rawDamage > 0) {
      const hpM = Math.max(1, Number(defState.hpPerModel || (defender.stats && defender.stats.hp)) || 1);
      const maxNonLethal = Math.max(0, (defState.modelsAlive * (hpM - 1)) + defState.remainingShield - defState.damageMarker);
      rawDamage = Math.min(rawDamage, maxNonLethal);
    }

    const outcome = applyDamageToSquad(defender, defState, rawDamage, 0);
    return {
      isAbilityStrike: true,
      label: strike.name,
      ctx: { weapon: { name: strike.name, phase: strike.phase || 'assault' }, effDmg: strike.dmg || 1, evadeEligible: evadeRolls.length > 0 },
      skipped: false,
      hitRolls,
      hits,
      precisionSaved: 0,
      surgeRoll: null,
      bypassCount: strike.kind === 'hits' ? 0 : finalDamageDice,
      armorRolls,
      armorSaved,
      toughSaved,
      damagePoolBeforeEvade: hits - armorSaved - toughSaved,
      evadeRolls,
      evadeSaved,
      finalDamageDice,
      rawDamage,
      outcome,
    };
  }

  /**
   * Simulate a complete single attack sequence (shooting, fighting, or assault->charge->combat)
   * with full step-by-step traces.
   */
  function rollAttackSequence(attacker, defender, mode, opts) {
    const o = opts || {};
    const atkOpts = o.attackerOpts || {};
    const defOpts = o.defenderOpts || {};
    let defState = o.defState ? { ...o.defState } : createInitialSquadState(defender, defOpts);
    const startModels = defState.modelsAlive;
    const startSupply = getCurrentSupply(defender, startModels);
    const batches = [];

    const runPhase = (phaseName, phaseDefOpts) => {
      const weapons = getEffectiveWeapons(attacker, atkOpts.upgrades, phaseName, atkOpts);
      for (const w of weapons) {
        if (defState.modelsAlive <= 0) break;
        const res = rollSingleWeaponBatch(attacker, w, defender, defState, {
          ...o,
          defenderOpts: { ...defOpts, ...phaseDefOpts, modelsAlive: defState.modelsAlive },
        });
        batches.push(res);
        if (!res.skipped) {
          defState = {
            ...defState,
            modelsAlive: res.outcome.modelsAlive,
            remainingShield: res.outcome.remainingShield,
            shielded: res.outcome.shielded,
            damageMarker: res.outcome.damageMarker,
            dmgReduction: res.outcome.dmgReductionRemaining != null ? res.outcome.dmgReductionRemaining : defState.dmgReduction,
            supplyCurrent: res.outcome.supplyAfter,
          };
        }
      }
      // Execute toggled direct-damage / HITS X (Y) combat abilities matching this phase!
      const atkActSeq = resolveActiveAbilityMods(attacker, atkOpts);
      for (const stSpec of (atkActSeq.bonusStrikes || [])) {
        if (defState.modelsAlive <= 0) break;
        if ((stSpec.phase || 'assault') !== phaseName) continue;
        const abRes = rollBonusAbilityBatch(attacker, stSpec, defender, defState, {
          ...o,
          defenderOpts: { ...defOpts, ...phaseDefOpts, modelsAlive: defState.modelsAlive },
        });
        if (abRes) {
          batches.push(abRes);
          defState = {
            ...defState,
            modelsAlive: abRes.outcome.modelsAlive,
            remainingShield: abRes.outcome.remainingShield,
            shielded: abRes.outcome.shielded,
            damageMarker: abRes.outcome.damageMarker,
            dmgReduction: abRes.outcome.dmgReductionRemaining != null ? abRes.outcome.dmgReductionRemaining : defState.dmgReduction,
            supplyCurrent: abRes.outcome.supplyAfter,
          };
        }
      }
    };

    if (mode === 'shooting' || mode === 'assault') {
      runPhase('assault', {});
    } else if (mode === 'fighting' || mode === 'combat') {
      runPhase('combat', {});
    } else if (mode === 'both') {
      runPhase('assault', {});
      if (defState.modelsAlive > 0) {
        const imp = rollImpactHits(attacker, defender, defState, o);
        if (imp) {
          batches.push(imp);
          defState = {
            ...defState,
            modelsAlive: imp.outcome.modelsAlive,
            remainingShield: imp.outcome.remainingShield,
            shielded: imp.outcome.shielded,
            damageMarker: imp.outcome.damageMarker,
            supplyCurrent: imp.outcome.supplyAfter,
          };
        }
        if (defState.modelsAlive > 0) {
          runPhase('combat', { engaged: true });
        }
      }
    }

    const totalDamage = batches.reduce((acc, b) => acc + (b.outcome ? b.outcome.damageDealt : 0), 0);
    const totalKills = startModels - defState.modelsAlive;
    return {
      batches,
      finalState: defState,
      totalDamage,
      totalKills,
      supplyLost: Math.max(0, startSupply - getCurrentSupply(defender, defState.modelsAlive)),
      wiped: defState.modelsAlive <= 0,
    };
  }

  /**
   * Fast 20,000-Trial Monte Carlo Simulator (computes exact distributions, wipe %, median, P10/P90, Supply drop, efficiency).
   */
  function runMonteCarlo(attacker, defender, mode, opts, trials) {
    const random = opts?.random || Math.random;
    const N = Math.max(200, Math.min(50000, Number(trials) || 10000));
    const o = opts || {};
    const atkOpts = o.attackerOpts || {};
    const defOpts = o.defenderOpts || {};
    const initDef = createInitialSquadState(defender, defOpts);
    const maxModels = initDef.modelsMax;
    const startSupply = initDef.supplyMax;

    // Precompute weapon contexts once for speed!
    const phasesToRun = mode === 'both'
      ? ['assault', 'impact', 'combat']
      : (mode === 'fighting' || mode === 'combat' ? ['combat'] : ['assault']);

    const assaultCtxs = phasesToRun.includes('assault')
      ? getEffectiveWeapons(attacker, atkOpts.upgrades, 'assault', atkOpts).map((w) => computeWeaponContext(attacker, w, defender, o)).filter((c) => c.eligible)
      : [];
    const combatCtxs = phasesToRun.includes('combat')
      ? getEffectiveWeapons(attacker, atkOpts.upgrades, 'combat', atkOpts).map((w) => computeWeaponContext(attacker, w, defender, { ...o, defenderOpts: { ...defOpts, engaged: true } })).filter((c) => c.eligible)
      : [];
    const atkTraits = extractUnitPassiveTraits(attacker, atkOpts.upgrades);
    const defTraits = extractUnitPassiveTraits(defender, defOpts.upgrades);
    const atkActMc = resolveActiveAbilityMods(attacker, atkOpts);
    const defActMc = resolveActiveAbilityMods(defender, defOpts);
    const ov = o.overrides || DEFAULT_OVERRIDES;
    const hasImpact = phasesToRun.includes('impact') && atkTraits.impact && !defTraits.immuneToImpact && !(ov.hiddenImmuneToImpact && (defOpts.hidden || defActMc.hiddenGranted)) && !isFlyingUnit(attacker) && !isFlyingUnit(defender);
    const atkModels = Math.max(1, Number(atkOpts.modelsAlive != null ? atkOpts.modelsAlive : (attacker.small ? attacker.small.models : 1)));
    const assaultAbilityStrikes = phasesToRun.includes('assault') ? (atkActMc.bonusStrikes || []).filter((s) => (s.phase || 'assault') === 'assault') : [];
    const combatAbilityStrikes = phasesToRun.includes('combat') ? (atkActMc.bonusStrikes || []).filter((s) => s.phase === 'combat') : [];

    const killsHist = new Array(maxModels + 1).fill(0);
    const dmgHist = new Map();
    const supplyHist = new Map();
    let sumKills = 0;
    let sumDmg = 0;
    let sumShootDmg = 0;
    let sumFightDmg = 0;
    let sumSupplyLost = 0;
    let wipes = 0;
    let shieldBreaks = 0;
    let sumHits = 0;
    let sumBypass = 0;
    let sumPostArmor = 0;
    let sumPostEvade = 0;
    let totalAttackDice = 0;

    for (const c of [...assaultCtxs, ...combatCtxs]) totalAttackDice += c.totalDice;
    const mcDist = o.distance != null ? Number(o.distance) : 10;
    const mcTplHits = Math.min(maxModels, Math.max(1, Number(o.templateHits) || 3));
    for (const abS of [...assaultAbilityStrikes, ...combatAbilityStrikes]) {
      if (abS.phase === 'assault' && abS.maxRange != null && mcDist > abS.maxRange) continue;
      if (abS.kind === 'hits') totalAttackDice += abS.perModel ? (atkModels * abS.count) : abS.count;
      else if (abS.kind === 'roll_dmg') totalAttackDice += (abS.baseDice || 3) + mcTplHits;
      else if (abS.kind === 'direct_dmg') totalAttackDice += (abS.dmg || 2);
    }

    const simCtxFast = (ctx, st) => {
      if (st.modelsAlive <= 0) return { dmg: 0, hits: 0, bypass: 0, postArmor: 0, postEvade: 0 };
      let hits = 0;
      let misses = 0;
      const hTN = ctx.effHitTN;
      for (let i = 0; i < ctx.totalDice; i++) {
        const r = 1 + ((random() * 6) | 0);
        if (r === 6 || (r !== 1 && r >= hTN)) hits++;
        else misses++;
      }
      if (ctx.effPrecision > 0 && misses > 0) {
        hits += misses < ctx.effPrecision ? misses : ctx.effPrecision;
      }

      let surgeVal = 0;
      if (ctx.surgeMatches && ctx.effSurgeDice && ctx.effSurgeDice !== '-') {
        if (ctx.isTemplate) {
          surgeVal = Math.min(st.modelsAlive, ctx.templateHits);
        } else {
          const sd = ctx.effSurgeDice.toUpperCase();
          if (sd === 'D3') surgeVal = 1 + ((random() * 3) | 0);
          else if (sd === 'D3+1') surgeVal = 2 + ((random() * 3) | 0);
          else if (sd === 'D6') surgeVal = 1 + ((random() * 6) | 0);
          else surgeVal = rollSurgeExpression(sd, ctx.templateHits, random).rolled;
        }
      }
      const afterDodge = Math.max(0, surgeVal + ctx.effCrit - ctx.effDodge);
      const bypass = hits < afterDodge ? hits : afterDodge;
      const armRollCount = hits - bypass;

      let armFail = 0;
      const aTN = ctx.effArmorTN;
      for (let i = 0; i < armRollCount; i++) {
        const r = 1 + ((random() * 6) | 0);
        if (!(r === 6 || (r !== 1 && r >= aTN))) armFail++;
      }
      // Live dynamic Shield Overcharge check per batch (turns off automatically if Shield broke earlier in trial!)
      const liveTough = Math.max(ctx.baseTough != null ? ctx.baseTough : ctx.effTough, (ctx.toughIfShielded > 0 && st.shielded) ? ctx.toughIfShielded : 0);
      if (liveTough > 0 && armFail > 0) {
        armFail -= armFail < liveTough ? armFail : liveTough;
      }

      const preEvade = bypass + armFail;
      let finalDice = preEvade;
      if (ctx.evadeEligible && ctx.effEvadeTN != null && preEvade > 0) {
        const evCount = ov.evadeBlocksSurge ? preEvade : armFail;
        const lockedDice = preEvade - evCount;
        const eTN = ctx.effEvadeTN;
        let evFail = 0;
        for (let i = 0; i < evCount; i++) {
          const r = 1 + ((random() * 6) | 0);
          if (!(r === 6 || (r !== 1 && r >= eTN))) evFail++;
        }
        finalDice = lockedDice + evFail;
      }

      // Live dynamic Improved Barrier check (caps DMG to 1 ONLY while st.shielded is still intact!)
      const liveEffDmg = (ctx.capDmgTo1IfShielded && st.shielded)
        ? Math.min(1, ctx.rawEffDmg != null ? ctx.rawEffDmg : ctx.effDmg)
        : (ctx.rawEffDmg != null ? ctx.rawEffDmg : ctx.effDmg);
      const rawDmg = finalDice * liveEffDmg;
      const out = applyDamageToSquad(defender, st, rawDmg, ctx.concentratedCap);
      let dealt = out.damageDealt;
      let dm = out.damageMarker;
      if (ctx.plaguedBonus && dealt > 0 && out.modelsAlive > 0 && (dm + 1 < st.hpPerModel + out.remainingShield)) {
        dealt += 1;
        dm += 1;
      }
      st.modelsAlive = out.modelsAlive;
      st.remainingShield = out.remainingShield;
      st.shielded = out.shielded;
      st.damageMarker = dm;
      if (out.dmgReductionRemaining != null) st.dmgReduction = out.dmgReductionRemaining;
      return { dmg: dealt, hits, bypass, postArmor: preEvade, postEvade: finalDice };
    };

    const impactHitTN = hasImpact ? clampTN(atkTraits.impact.hitTN - (Number(atkOpts.impactHitMod) || 0) - (atkActMc.impactHitBonus || 0), ov) : 6;
    const impactDice = hasImpact ? (atkModels * (atkTraits.impact.dicePerModel + (atkTraits.impactExtraDice || 0)) + (atkActMc.extraImpactDice || 0)) : 0;
    const impactArmTN = clampTN((Number(defender.stats.armor) || 6) - (Number(defOpts.armorMod) || 0) - (defActMc.armorBonus || 0), ov);
    const impactTough = Math.max(defTraits.tough, (defTraits.heavyPlating && !defOpts.siegeMode) ? 1 : 0, defActMc.tough || 0, (defActMc.toughIfShielded > 0 && initDef.shielded) ? defActMc.toughIfShielded : 0, Number(defOpts.tough) || 0);
    const impactEvadeCheck = isEvadeEligible(defender, 'combat', null, atkOpts, defOpts, ov);
    const impactEvTN = impactEvadeCheck.eligible && (defActMc.fixedEvade4 || defender.stats.evade != null)
      ? (defActMc.fixedEvade4 ? 4 : clampTN(Number(defender.stats.evade) - (Number(defOpts.evadeMod) || 0) - (defActMc.evadeModBonus || 0), ov))
      : null;

    for (let t = 0; t < N; t++) {
      const st = { ...initDef };
      let trialDmg = 0;
      let sDmg = 0;
      let fDmg = 0;

      for (let i = 0; i < assaultCtxs.length; i++) {
        const r = simCtxFast(assaultCtxs[i], st);
        trialDmg += r.dmg;
        sDmg += r.dmg;
        sumHits += r.hits;
        sumBypass += r.bypass;
        sumPostArmor += r.postArmor;
        sumPostEvade += r.postEvade;
      }
      for (let i = 0; i < assaultAbilityStrikes.length; i++) {
        if (st.modelsAlive <= 0) break;
        const abR = rollBonusAbilityBatch(attacker, assaultAbilityStrikes[i], defender, st, o);
        if (abR) {
          st.modelsAlive = abR.outcome.modelsAlive;
          st.remainingShield = abR.outcome.remainingShield;
          st.shielded = abR.outcome.shielded;
          st.damageMarker = abR.outcome.damageMarker;
          trialDmg += abR.outcome.damageDealt;
          sDmg += abR.outcome.damageDealt;
          sumHits += abR.hits;
          sumBypass += abR.bypassCount;
        }
      }

      if (hasImpact && st.modelsAlive > 0) {
        let ih = 0;
        for (let i = 0; i < impactDice; i++) {
          const r = 1 + ((random() * 6) | 0);
          if (r === 6 || (r !== 1 && r >= impactHitTN)) ih++;
        }
        let af = 0;
        for (let i = 0; i < ih; i++) {
          const r = 1 + ((random() * 6) | 0);
          if (!(r === 6 || (r !== 1 && r >= impactArmTN))) af++;
        }
        if (impactTough > 0 && af > 0) af -= Math.min(af, impactTough);
        let fd = af;
        if (impactEvTN != null && af > 0) {
          fd = 0;
          for (let i = 0; i < af; i++) {
            const r = 1 + ((random() * 6) | 0);
            if (!(r === 6 || (r !== 1 && r >= impactEvTN))) fd++;
          }
        }
        const out = applyDamageToSquad(defender, st, fd, 0);
        st.modelsAlive = out.modelsAlive;
        st.remainingShield = out.remainingShield;
        st.shielded = out.shielded;
        st.damageMarker = out.damageMarker;
        trialDmg += out.damageDealt;
        fDmg += out.damageDealt;
      }

      for (let i = 0; i < combatCtxs.length; i++) {
        const r = simCtxFast(combatCtxs[i], st);
        trialDmg += r.dmg;
        fDmg += r.dmg;
        sumHits += r.hits;
        sumBypass += r.bypass;
        sumPostArmor += r.postArmor;
        sumPostEvade += r.postEvade;
      }
      for (let i = 0; i < combatAbilityStrikes.length; i++) {
        if (st.modelsAlive <= 0) break;
        const abR = rollBonusAbilityBatch(attacker, combatAbilityStrikes[i], defender, st, { ...o, defenderOpts: { ...defOpts, engaged: true } });
        if (abR) {
          st.modelsAlive = abR.outcome.modelsAlive;
          st.remainingShield = abR.outcome.remainingShield;
          st.shielded = abR.outcome.shielded;
          st.damageMarker = abR.outcome.damageMarker;
          trialDmg += abR.outcome.damageDealt;
          fDmg += abR.outcome.damageDealt;
          sumHits += abR.hits;
          sumBypass += abR.bypassCount;
        }
      }

      const kills = maxModels - st.modelsAlive;
      const supLost = Math.max(0, startSupply - getCurrentSupply(defender, st.modelsAlive));
      killsHist[kills]++;
      dmgHist.set(trialDmg, (dmgHist.get(trialDmg) || 0) + 1);
      supplyHist.set(supLost, (supplyHist.get(supLost) || 0) + 1);

      sumKills += kills;
      sumDmg += trialDmg;
      sumShootDmg += sDmg;
      sumFightDmg += fDmg;
      sumSupplyLost += supLost;
      if (st.modelsAlive <= 0) wipes++;
      if (initDef.shieldMax > 0 && !st.shielded) shieldBreaks++;
    }

    const dmgDist = Array.from(dmgHist.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([val, count]) => ({ val, count, prob: count / N }));

    const killsDist = killsHist.map((count, val) => ({ val, count, prob: count / N }));

    // Percentiles on Damage
    const percentile = (dist, p) => {
      let acc = 0;
      for (const row of dist) {
        acc += row.prob;
        if (acc >= p) return row.val;
      }
      return dist.length ? dist[dist.length - 1].val : 0;
    };

    const atkCost = (atkOpts.size === 'large' && attacker.large ? attacker.large.cost : (attacker.small ? attacker.small.cost : 0)) || 1;
    const defCost = (defOpts.size === 'large' && defender.large ? defender.large.cost : (defender.small ? defender.small.cost : 0)) || 0;
    const avgKills = sumKills / N;
    const avgDmg = sumDmg / N;
    const expectedMineralsKilled = maxModels > 0 ? (avgKills / maxModels) * defCost : 0;

    return {
      trials: N,
      mode,
      avgDamage: +avgDmg.toFixed(2),
      avgShootDamage: +(sumShootDmg / N).toFixed(2),
      avgFightDamage: +(sumFightDmg / N).toFixed(2),
      avgKills: +avgKills.toFixed(2),
      avgSupplyLost: +(sumSupplyLost / N).toFixed(2),
      wipeProb: +(wipes / N).toFixed(4),
      shieldBreakProb: initDef.shieldMax > 0 ? +(shieldBreaks / N).toFixed(4) : 0,
      medianDamage: percentile(dmgDist, 0.5),
      p10Damage: percentile(dmgDist, 0.1),
      p90Damage: percentile(dmgDist, 0.9),
      medianKills: percentile(killsDist, 0.5),
      mineralsEfficiency: +(expectedMineralsKilled / atkCost).toFixed(2),
      expectedMineralsKilled: Math.round(expectedMineralsKilled),
      killsDist,
      dmgDist,
      funnel: {
        attackDice: totalAttackDice + (hasImpact ? impactDice : 0),
        avgHits: +(sumHits / N).toFixed(2),
        avgSurgeBypass: +(sumBypass / N).toFixed(2),
        avgPostArmor: +(sumPostArmor / N).toFixed(2),
        avgPostEvade: +(sumPostEvade / N).toFixed(2),
        avgDamage: +avgDmg.toFixed(2),
      },
      contexts: [...assaultCtxs, ...combatCtxs],
    };
  }

  function getEffectiveSpeed(unit, opts, modelsAlive) {
    if (!unit || !unit.stats) return 0;
    const o = opts || {};
    if (o.siegeMode) return 0; // Deployed Siege Mode units are immobile and cannot Charge
    if (String(unit.stats.speedRaw || '').trim() === '-' || Number(unit.stats.speed) <= 0) return 0;
    const mAlive = modelsAlive != null ? modelsAlive : (o.modelsAlive != null ? o.modelsAlive : (unit.small ? unit.small.models : 1));
    let spd = (mAlive === 1 && unit.stats.speedSingle && unit.stats.speedSingle > 0)
      ? Number(unit.stats.speedSingle)
      : Number(unit.stats.speed);
    if (unit.id === 'zergling' && o.metabolicBoost) spd += 2;
    const actSpd = resolveActiveAbilityMods(unit, o).speedBonus || 0;
    spd += actSpd;
    return Math.max(0, spd);
  }

  /**
   * 7-Mode Full Duel Engine (Round-by-round animated timeline for the HD-2D Arena!)
   * Modes: 'duel' | 'shoot-duel' | 'melee-duel' | 'both' | 'shoot-wipe' | 'shooting' | 'fighting'
   * Honors `firstStrike: 'A' | 'B'` in ALL 7 modes AND emits explicit `phase: 'charge'` steps
   * with real Charge Rolls (SPD + D6 + 1" ER, 2D6 keep highest for Zealot, Leap bonuses) & live distance!
   */
  function runFullDuel(unitA, unitB, mode, opts) {
    const random = opts?.random || Math.random;
    const o = opts || {};
    const aOpts = o.aOpts || {};
    const bOpts = o.bOpts || {};
    const first = o.firstStrike === 'B' ? 'B' : 'A';
    const maxRounds = Math.min(12, Math.max(1, Number(o.maxRounds) || 8));

    let stA = createInitialSquadState(unitA, aOpts);
    let stB = createInitialSquadState(unitB, bOpts);
    const initDmgRedA = stA.dmgReduction || 0;
    const initDmgRedB = stB.dmgReduction || 0;
    let hitDebuffA = 0;
    let hitDebuffB = 0;
    const steps = [];
    let round = 1;
    let curDist = Math.max(1, Number(o.distance != null ? o.distance : 10));
    const anyFlying = isFlyingUnit(unitA) || isFlyingUnit(unitB);
    let engaged = (!anyFlying && (mode === 'fighting' || curDist <= 1));
    if (engaged && mode === 'fighting') curDist = 1;

    const unitCanMelee = (u, uOpts) => {
      if (!u || anyFlying) return false;
      const combW = getEffectiveWeapons(u, (uOpts || {}).upgrades, 'combat', uOpts);
      const tr = extractUnitPassiveTraits(u, (uOpts || {}).upgrades);
      return combW.length > 0 || Boolean(tr.impact);
    };

    const doChargeStep = (side, roundNum, forceEngage) => {
      if (engaged || anyFlying) return engaged;
      const isA = side === 'A';
      const atk = isA ? unitA : unitB;
      const def = isA ? unitB : unitA;
      const curAtkSt = isA ? stA : stB;
      const curDefSt = isA ? stB : stA;
      if (curAtkSt.modelsAlive <= 0 || curDefSt.modelsAlive <= 0) return engaged;
      const curHitDebuff = isA ? hitDebuffA : hitDebuffB;
      const baseAtkOpts = isA ? aOpts : bOpts;
      const curAtkOpts = { ...baseAtkOpts, modelsAlive: curAtkSt.modelsAlive, hitMod: (Number(baseAtkOpts.hitMod) || 0) - curHitDebuff };
      const curDefOpts = { ...(isA ? bOpts : aOpts), modelsAlive: curDefSt.modelsAlive };
      // Refresh defender per-activation Reaction Damage Reduction once at start of this activation
      if (isA) stB.dmgReduction = initDmgRedB; else stA.dmgReduction = initDmgRedA;
      const atkTraitsDuel = extractUnitPassiveTraits(atk, curAtkOpts.upgrades);
      if (!unitCanMelee(atk, curAtkOpts)) return false;

      const baseSpd = getEffectiveSpeed(atk, curAtkOpts, curAtkSt.modelsAlive);
      if (baseSpd <= 0) return false;
      const chargeSlow = resolveActiveAbilityMods(def, curDefOpts).debuffEnemyChargeSpeed || 0;
      const spd = Math.max(1, baseSpd - chargeSlow);

      const traits = extractUnitPassiveTraits(atk, curAtkOpts.upgrades);
      const d1 = rollD6(random);
      const d2 = traits.chargeRoll2D6High ? rollD6(random) : null;
      const dieUsed = d2 != null ? Math.max(d1, d2) : d1;
      const bonus = traits.chargeBonusInches || 0;
      const totalReach = spd + dieUsed + bonus + 1; // +1" Engagement Range
      const startDist = curDist;
      const naturalSuccess = totalReach >= startDist;
      const succeeded = naturalSuccess || Boolean(forceEngage);
      const assistedAdvance = Boolean(forceEngage && !naturalSuccess);
      const moveAmt = succeeded ? Math.max(0, startDist - 1) : Math.max(spd, Math.min(startDist - 1, spd + dieUsed + bonus));
      const endDist = succeeded ? 1 : Math.max(2, +(startDist - moveAmt).toFixed(1));
      curDist = endDist;
      if (succeeded) engaged = true;

      steps.push({
        round: roundNum,
        attackerSide: side,
        defenderSide: isA ? 'B' : 'A',
        phase: 'charge',
        weaponName: succeeded ? 'Charge Rush (Engaged!)' : `Charge Advance (→ ${endDist}")`,
        engaged,
        distanceAfter: endDist,
        chargeInfo: {
          startDist,
          endDist,
          speed: spd,
          diceRolled: d2 != null ? [d1, d2] : [d1],
          dieUsed,
          is2D6High: Boolean(traits.chargeRoll2D6High),
          bonus,
          totalReach,
          succeeded,
          assistedAdvance,
        },
        batch: {
          isCharge: true,
          hitRolls: [],
          armorRolls: [],
          evadeRolls: [],
          hits: 0,
          bypassCount: 0,
          finalDamageDice: 0,
          rawDamage: 0,
          outcome: {
            damageDealt: 0,
            kills: 0,
            supplyLost: 0,
            modelsAlive: curDefSt.modelsAlive,
            remainingShield: curDefSt.remainingShield,
            shielded: curDefSt.shielded,
            shieldBroken: false,
            damageMarker: curDefSt.damageMarker,
            supplyAfter: curDefSt.supplyCurrent,
            wiped: false,
          },
        },
        stateA: { ...stA },
        stateB: { ...stB },
      });
      return engaged;
    };

    const doStrike = (side, phaseMode, roundNum, isCharge) => {
      const isA = side === 'A';
      const atk = isA ? unitA : unitB;
      const def = isA ? unitB : unitA;
      const curAtkSt = isA ? stA : stB;
      const curDefSt = isA ? stB : stA;
      if (curAtkSt.modelsAlive <= 0 || curDefSt.modelsAlive <= 0) return;

      const curHitDebuff = isA ? hitDebuffA : hitDebuffB;
      const baseAtkOpts = isA ? aOpts : bOpts;
      const curAtkOpts = { ...baseAtkOpts, modelsAlive: curAtkSt.modelsAlive, hitMod: (Number(baseAtkOpts.hitMod) || 0) - curHitDebuff };
      const curDefOpts = { ...(isA ? bOpts : aOpts), modelsAlive: curDefSt.modelsAlive };
      // Refresh defender per-activation Reaction Damage Reduction once at start of this activation
      if (isA) stB.dmgReduction = initDmgRedB; else stA.dmgReduction = initDmgRedA;
      const atkTraitsDuel = extractUnitPassiveTraits(atk, curAtkOpts.upgrades);

      if (isCharge && engaged) {
        const imp = rollImpactHits(atk, def, curDefSt, { attackerOpts: curAtkOpts, defenderOpts: curDefOpts, overrides: o.overrides, random });
        if (imp) {
          const nextSt = {
            ...curDefSt,
            modelsAlive: imp.outcome.modelsAlive,
            remainingShield: imp.outcome.remainingShield,
            shielded: imp.outcome.shielded,
            damageMarker: imp.outcome.damageMarker,
            supplyCurrent: imp.outcome.supplyAfter,
          };
          if (isA) stB = nextSt; else stA = nextSt;
          steps.push({
            round: roundNum,
            attackerSide: side,
            defenderSide: isA ? 'B' : 'A',
            phase: 'impact',
            weaponName: imp.label,
            engaged,
            distanceAfter: curDist,
            batch: imp,
            stateA: { ...stA },
            stateB: { ...stB },
          });
        }
      }

      const targetNow = isA ? stB : stA;
      if (targetNow.modelsAlive <= 0) return;

      const weapons = getEffectiveWeapons(atk, curAtkOpts.upgrades, phaseMode, curAtkOpts);
      for (const w of weapons) {
        const defLive = isA ? stB : stA;
        if (defLive.modelsAlive <= 0) break;
        const batch = rollSingleWeaponBatch(atk, w, def, defLive, {
          attackerOpts: curAtkOpts,
          defenderOpts: { ...curDefOpts, engaged: phaseMode === 'combat' ? true : (engaged || curDefOpts.engaged), modelsAlive: defLive.modelsAlive },
          distance: curDist,
          templateHits: o.templateHits,
          overrides: o.overrides,
          random,
        });
        if (batch.skipped) continue;
        const nextSt = {
          ...defLive,
          modelsAlive: batch.outcome.modelsAlive,
          remainingShield: batch.outcome.remainingShield,
          shielded: batch.outcome.shielded,
          damageMarker: batch.outcome.damageMarker,
          dmgReduction: batch.outcome.dmgReductionRemaining != null ? batch.outcome.dmgReductionRemaining : defLive.dmgReduction,
          supplyCurrent: batch.outcome.supplyAfter,
        };
        if (atkTraitsDuel.debilitatingClaws && batch.outcome.damageDealt > 0) {
          if (isA) hitDebuffB = Math.max(hitDebuffB, 1); else hitDebuffA = Math.max(hitDebuffA, 1);
        }
        if (isA) stB = nextSt; else stA = nextSt;
        // Explosive Charge (Scarab / Phasing / Solarite): remove attacking unit from battlefield immediately after melee detonation!
        if (phaseMode === 'combat' && atkTraitsDuel.explosiveSelfDestruct) {
          const selfDead = { ...(isA ? stA : stB), modelsAlive: 0, remainingShield: 0, shielded: false, damageMarker: 0, supplyCurrent: 0 };
          if (isA) stA = selfDead; else stB = selfDead;
        }
        steps.push({
          round: roundNum,
          attackerSide: side,
          defenderSide: isA ? 'B' : 'A',
          phase: phaseMode,
          weaponName: w.name,
          engaged,
          distanceAfter: curDist,
          defenderBefore: { ...defLive },
          batch,
          stateA: { ...stA },
          stateB: { ...stB },
        });
        if (phaseMode === 'combat' && atkTraitsDuel.explosiveSelfDestruct) break;
      }

      // Trigger any active direct-damage / HITS X (Y) combat abilities for this phase (Psionic Storm, Corrosive Bile, Seeker Missile, Shadow Strike, Destruction Wave!)
      const atkActDuel = resolveActiveAbilityMods(atk, curAtkOpts);
      for (const stSpec of (atkActDuel.bonusStrikes || [])) {
        const defLive = isA ? stB : stA;
        if (defLive.modelsAlive <= 0) break;
        if ((stSpec.phase || 'assault') !== phaseMode) continue;
        const abBatch = rollBonusAbilityBatch(atk, stSpec, def, defLive, {
          attackerOpts: curAtkOpts,
          defenderOpts: { ...curDefOpts, engaged: phaseMode === 'combat' ? true : (engaged || curDefOpts.engaged), modelsAlive: defLive.modelsAlive },
          distance: curDist,
          templateHits: o.templateHits,
          overrides: o.overrides,
          random,
        });
        if (!abBatch) continue;
        const nextSt = {
          ...defLive,
          modelsAlive: abBatch.outcome.modelsAlive,
          remainingShield: abBatch.outcome.remainingShield,
          shielded: abBatch.outcome.shielded,
          damageMarker: abBatch.outcome.damageMarker,
          dmgReduction: abBatch.outcome.dmgReductionRemaining != null ? abBatch.outcome.dmgReductionRemaining : defLive.dmgReduction,
          supplyCurrent: abBatch.outcome.supplyAfter,
        };
        if (isA) stB = nextSt; else stA = nextSt;
        steps.push({
          round: roundNum,
          attackerSide: side,
          defenderSide: isA ? 'B' : 'A',
          phase: phaseMode,
          weaponName: stSpec.name,
          engaged,
          distanceAfter: curDist,
          batch: abBatch,
          stateA: { ...stA },
          stateB: { ...stB },
        });
      }
    };

    const order = first === 'A' ? ['A', 'B'] : ['B', 'A'];

    if (mode === 'shooting') {
      doStrike(first, 'assault', 1, false);
    } else if (mode === 'fighting') {
      if (!anyFlying) doStrike(first, 'combat', 1, false);
    } else if (mode === 'both') {
      doStrike(first, 'assault', 1, false);
      if (!anyFlying) {
        const didEngage = engaged || doChargeStep(first, 1, true);
        if (didEngage) doStrike(first, 'combat', 1, true);
      }
    } else if (mode === 'shoot-wipe') {
      for (round = 1; round <= maxRounds && (first === 'A' ? stB.modelsAlive : stA.modelsAlive) > 0; round++) {
        const before = steps.length;
        doStrike(first, 'assault', round, false);
        if (steps.length === before) break;
      }
    } else {
      for (round = 1; round <= maxRounds && stA.modelsAlive > 0 && stB.modelsAlive > 0; round++) {
        const before = steps.length;
        if (mode === 'melee-duel') {
          if (!anyFlying) {
            if (!engaged) doChargeStep(first, round, true);
            for (const s of order) {
              if (engaged) doStrike(s, 'combat', round, round === 1);
            }
          }
        } else if (mode === 'shoot-duel' || anyFlying) {
          for (const s of order) doStrike(s, 'assault', round, false);
        } else {
          // 'duel' — Assault while unengaged, then Charge Rush -> IMPACT -> Combat once Engaged!
          if (!engaged) {
            for (const s of order) doStrike(s, 'assault', round, false);
            for (const s of order) {
              if (!engaged && stA.modelsAlive > 0 && stB.modelsAlive > 0) {
                const chargedIn = doChargeStep(s, round, false);
                if (chargedIn) {
                  doStrike(s, 'combat', round, true);
                  const other = s === 'A' ? 'B' : 'A';
                  doStrike(other, 'combat', round, false);
                  break;
                }
              }
            }
          } else {
            for (const s of order) doStrike(s, 'combat', round, false);
            if (steps.length === before) {
              for (const s of order) doStrike(s, 'assault', round, false);
            }
          }
        }
        if (steps.length === before) break;
      }
    }

    const winner = stA.modelsAlive > 0 && stB.modelsAlive <= 0
      ? 'A'
      : (stB.modelsAlive > 0 && stA.modelsAlive <= 0 ? 'B' : 'DRAW');

    return {
      mode,
      firstStrike: first,
      roundsPlayed: steps.length ? steps[steps.length - 1].round : 1,
      winner,
      initialA: createInitialSquadState(unitA, aOpts),
      initialB: createInitialSquadState(unitB, bOpts),
      finalA: stA,
      finalB: stB,
      steps,
    };
  }

  /**
   * Simulate 2,000 full multi-round duels for true Head-to-Head Win Rate %!
   */
  function runDuelWinRate(unitA, unitB, mode, opts, trials) {
    const N = Math.max(100, Math.min(4000, Number(trials) || 1000));
    let winsA = 0;
    let winsB = 0;
    let draws = 0;
    let sumRounds = 0;
    let sumRemA = 0;
    let sumRemB = 0;
    for (let i = 0; i < N; i++) {
      const d = runFullDuel(unitA, unitB, mode, opts);
      if (d.winner === 'A') winsA++;
      else if (d.winner === 'B') winsB++;
      else draws++;
      sumRounds += d.roundsPlayed;
      sumRemA += d.finalA.modelsAlive;
      sumRemB += d.finalB.modelsAlive;
    }
    return {
      trials: N,
      winRateA: +(winsA / N).toFixed(4),
      winRateB: +(winsB / N).toFixed(4),
      drawRate: +(draws / N).toFixed(4),
      avgRounds: +(sumRounds / N).toFixed(2),
      avgSurvivingA: +(sumRemA / N).toFixed(2),
      avgSurvivingB: +(sumRemB / N).toFixed(2),
    };
  }

  /**
   * Exact analytical D6 face-by-face breakdown strips (Hit, Surge, Armour, Evade) per weapon!
   */
  function computeD6ProbStrips(attacker, defender, mode, opts) {
    const o = opts || {};
    const atkOpts = o.attackerOpts || {};
    const phases = mode === 'both' ? ['assault', 'combat'] : (mode === 'fighting' || mode === 'combat' ? ['combat'] : ['assault']);
    const strips = [];
    const makeFaces = (tn, successType) => [1, 2, 3, 4, 5, 6].map((face) => {
      const ok = face === 6 || (face !== 1 && face >= tn);
      return { face, ok, kind: ok ? successType : 'fail' };
    });

    for (const ph of phases) {
      const weapons = getEffectiveWeapons(attacker, atkOpts.upgrades, ph, atkOpts);
      for (const w of weapons) {
        const ctx = computeWeaponContext(attacker, w, defender, {
          ...o,
          defenderOpts: { ...(o.defenderOpts || {}), engaged: ph === 'combat' ? true : (o.defenderOpts && o.defenderOpts.engaged) },
        });

        strips.push({
          weaponName: w.name,
          phase: ph,
          eligible: ctx.eligible,
          reasons: ctx.reasons,
          totalDice: ctx.totalDice,
          effDmg: ctx.effDmg,
          pierceTriggered: ctx.pierceTriggered,
          effHitTN: ctx.effHitTN,
          hitFaces: makeFaces(ctx.effHitTN, 'hit'),
          hitProb: (7 - ctx.effHitTN) / 6,
          surgeMatches: ctx.surgeMatches,
          effSurgeDice: ctx.effSurgeDice,
          surgeDist: ctx.surgeMatches ? surgeDistribution(ctx.effSurgeDice, ctx.templateHits) : [],
          expectedSurge: ctx.surgeMatches ? expectedSurgeValue(ctx.effSurgeDice, ctx.templateHits) : 0,
          effCrit: ctx.effCrit,
          effDodge: ctx.effDodge,
          effPrecision: ctx.effPrecision,
          effArmorTN: ctx.effArmorTN,
          armorFaces: makeFaces(ctx.effArmorTN, 'save'),
          armorSaveProb: (7 - ctx.effArmorTN) / 6,
          effTough: ctx.effTough,
          evadeEligible: ctx.evadeEligible,
          evadeReason: ctx.evadeReason,
          effEvadeTN: ctx.effEvadeTN,
          evadeFaces: ctx.effEvadeTN != null ? makeFaces(ctx.effEvadeTN, 'evade') : [],
        });
      }

      // Include toggled bonus ability strikes (Psionic Storm, Corrosive Bile, Seeker Missile, Destruction Wave, Shadow Strike, Plague, Bio-Kill Switch!)
      const atkActStrips = resolveActiveAbilityMods(attacker, atkOpts);
      const defActStrips = resolveActiveAbilityMods(defender, o.defenderOpts || {});
      const defTraitsStrips = extractUnitPassiveTraits(defender, (o.defenderOpts || {}).upgrades);
      const atkModelsStrips = Math.max(1, Number(atkOpts.modelsAlive != null ? atkOpts.modelsAlive : (attacker.small ? attacker.small.models : 1)));
      const defModelsStrips = Math.max(1, Number((o.defenderOpts && o.defenderOpts.modelsAlive != null) ? o.defenderOpts.modelsAlive : (defender.small ? defender.small.models : 1)));
      const tplHitsStrips = Math.min(defModelsStrips, Math.max(1, Number(o.templateHits) || 3));
      const distStrips = o.distance != null ? Number(o.distance) : 10;
      const ovStrips = o.overrides || DEFAULT_OVERRIDES;
      for (const stSpec of (atkActStrips.bonusStrikes || [])) {
        if ((stSpec.phase || 'assault') !== ph) continue;
        const inRange = ph !== 'assault' || stSpec.maxRange == null || distStrips <= stSpec.maxRange;
        const effArm = clampTN((Number(defender.stats && defender.stats.armor) || 6) - (Number((o.defenderOpts || {}).armorMod) || 0) - (defActStrips.armorBonus || 0) + (stSpec.armorDebuff || 0), ovStrips);
        if (stSpec.kind === 'hits') {
          const cnt = stSpec.perModel ? (atkModelsStrips * stSpec.count) : stSpec.count;
          const evChk = isEvadeEligible(defender, ph, null, atkOpts, o.defenderOpts || {}, ovStrips);
          const evTN = evChk.eligible && (defActStrips.fixedEvade4 || defender.stats.evade != null) ? (defActStrips.fixedEvade4 ? 4 : clampTN(Number(defender.stats.evade), ovStrips)) : null;
          strips.push({
            weaponName: `✨ ${stSpec.name} (Auto-Hits Ability)`,
            phase: ph,
            isAbilityStrike: true,
            autoHitsLabel: `${cnt} Auto Hits (No Attack Roll)`,
            eligible: inRange,
            reasons: inRange ? [] : [`Out of ability range (${distStrips}" > ${stSpec.maxRange}")`],
            totalDice: cnt,
            effDmg: stSpec.dmg || 1,
            pierceTriggered: stSpec.armorDebuff ? `POTENT BILE (-${stSpec.armorDebuff} ARM)` : null,
            effHitTN: 2,
            hitFaces: [],
            hitProb: 1,
            surgeMatches: false,
            effSurgeDice: '-',
            surgeDist: [],
            expectedSurge: 0,
            effCrit: 0,
            effDodge: 0,
            effPrecision: 0,
            effArmorTN: effArm,
            armorFaces: makeFaces(effArm, 'save'),
            armorSaveProb: (7 - effArm) / 6,
            effTough: Math.max(defTraitsStrips.tough, defActStrips.tough || 0),
            evadeEligible: evChk.eligible,
            evadeReason: evChk.reason,
            effEvadeTN: evTN,
            evadeFaces: evTN != null ? makeFaces(evTN, 'evade') : [],
          });
        } else if (stSpec.kind === 'roll_dmg') {
          const effTn = (stSpec.ourMindsAsOne && getCurrentSupply(attacker, atkModelsStrips) >= 2) ? 4 : (stSpec.tn || 5);
          const cnt = (stSpec.baseDice || 3) + tplHitsStrips;
          const nimEv = (defTraitsStrips.alwaysEvade || defActStrips.fixedEvade4) && (defActStrips.fixedEvade4 || defender.stats.evade != null);
          const evTN = nimEv ? (defActStrips.fixedEvade4 ? 4 : clampTN(Number(defender.stats.evade), ovStrips)) : null;
          strips.push({
            weaponName: `✨ ${stSpec.name} (Direct Ability)`,
            phase: ph,
            isAbilityStrike: true,
            eligible: inRange,
            reasons: inRange ? [] : [`Out of ability range (${distStrips}" > ${stSpec.maxRange}")`],
            totalDice: cnt,
            effDmg: stSpec.dmg || 1,
            pierceTriggered: stSpec.nonLethal ? 'NON-LETHAL DIRECT DMG' : 'DIRECT DMG (SKIPS ARMOUR)',
            effHitTN: effTn,
            hitFaces: makeFaces(effTn, 'hit'),
            hitProb: (7 - effTn) / 6,
            surgeMatches: false,
            effSurgeDice: '-',
            surgeDist: [],
            expectedSurge: 0,
            effCrit: 0,
            effDodge: 0,
            effPrecision: 0,
            effArmorTN: 7,
            armorFaces: [],
            armorSaveProb: 0,
            effTough: 0,
            evadeEligible: nimEv,
            evadeReason: nimEv ? 'Nimble / Prophetic Vision' : 'Direct Ability (No Armour)',
            effEvadeTN: evTN,
            evadeFaces: evTN != null ? makeFaces(evTN, 'evade') : [],
          });
        } else if (stSpec.kind === 'direct_dmg') {
          strips.push({
            weaponName: `✨ ${stSpec.name} (Direct Ability)`,
            phase: ph,
            isAbilityStrike: true,
            autoHitsLabel: `${stSpec.dmg || 2} Direct Damage (No Saves)`,
            eligible: inRange,
            reasons: inRange ? [] : [`Out of ability range (${distStrips}" > ${stSpec.maxRange}")`],
            totalDice: stSpec.dmg || 2,
            effDmg: 1,
            pierceTriggered: 'DIRECT DAMAGE',
            effHitTN: 2,
            hitFaces: [],
            hitProb: 1,
            surgeMatches: false,
            effSurgeDice: '-',
            surgeDist: [],
            expectedSurge: 0,
            effCrit: 0,
            effDodge: 0,
            effPrecision: 0,
            effArmorTN: 7,
            armorFaces: [],
            armorSaveProb: 0,
            effTough: 0,
            evadeEligible: false,
            evadeReason: 'Direct Damage',
            effEvadeTN: null,
            evadeFaces: [],
          });
        }
      }
    }
    return strips;
  }

  /**
   * Canonical StarCraft TMG Target Benchmark Profiles (Light Swarm -> Heavy Armoured Protoss/Mech)
   */
  const CANONICAL_TARGETS = [
    { id: 'bench-zergling', label: 'Zergling Swarm (6× Light)', faction: 'Zerg', tags: ['Biological', 'Light', 'Ground'], stats: { shield: 0, armor: 6, evade: 4, hp: 1, size: 1 }, small: { models: 6, cost: 150, supply: 0 }, squadProfile: [{ minModels: 1, maxModels: 6, supply: 0 }] },
    { id: 'bench-marine', label: 'Marine Squad (6× Light)', faction: 'Terran', tags: ['Biological', 'Light', 'Ground'], stats: { shield: 0, armor: 5, evade: 5, hp: 2, size: 2 }, small: { models: 6, cost: 170, supply: 1 }, squadProfile: [{ minModels: 1, maxModels: 3, supply: 0 }, { minModels: 4, maxModels: 6, supply: 1 }] },
    { id: 'bench-zealot', label: 'Zealot Trio (3× Light + Shld)', faction: 'Protoss', tags: ['Biological', 'Light', 'Ground'], stats: { shield: 3, armor: 5, evade: 5, hp: 4, size: 2 }, small: { models: 3, cost: 170, supply: 2 }, squadProfile: [{ minModels: 1, maxModels: 1, supply: 1 }, { minModels: 2, maxModels: 3, supply: 2 }] },
    { id: 'bench-hydralisk', label: 'Hydralisk Brood (2× Light)', faction: 'Zerg', tags: ['Biological', 'Light', 'Ground'], stats: { shield: 0, armor: 5, evade: 5, hp: 4, size: 2 }, small: { models: 2, cost: 140, supply: 2 }, squadProfile: [{ minModels: 1, maxModels: 1, supply: 1 }, { minModels: 2, maxModels: 2, supply: 2 }] },
    { id: 'bench-stalker', label: 'Stalker Pair (2× Armoured + Shld)', faction: 'Protoss', tags: ['Armoured', 'Mechanical', 'Ground'], stats: { shield: 3, armor: 4, evade: 6, hp: 6, size: 3 }, small: { models: 2, cost: 270, supply: 2 }, squadProfile: [{ minModels: 1, maxModels: 1, supply: 1 }, { minModels: 2, maxModels: 2, supply: 2 }] },
    { id: 'bench-tank', label: 'Siege Tank (Armoured 14HP)', faction: 'Terran', tags: ['Armoured', 'Mechanical', 'Ground'], stats: { shield: 0, armor: 5, evade: null, hp: 14, size: 2 }, small: { models: 1, cost: 220, supply: 2 }, squadProfile: [{ minModels: 1, maxModels: 1, supply: 2 }] },
    { id: 'bench-immortal', label: 'Immortal (Armoured + Heavy Shld)', faction: 'Protoss', tags: ['Armoured', 'Mechanical', 'Ground'], stats: { shield: 6, armor: 4, evade: null, hp: 12, size: 3 }, small: { models: 1, cost: 280, supply: 2 }, squadProfile: [{ minModels: 1, maxModels: 1, supply: 2 }] },
  ];

  function runTargetBenchmark(attacker, mode, opts) {
    return CANONICAL_TARGETS.map((target) => {
      const sim = runMonteCarlo(attacker, target, mode, {
        ...(opts || {}),
        defenderOpts: { ...(opts && opts.defenderOpts ? opts.defenderOpts : {}), size: 'small', modelsAlive: target.small.models },
      }, 2500);
      return {
        target,
        avgDamage: sim.avgDamage,
        avgKills: sim.avgKills,
        wipeProb: sim.wipeProb,
        avgSupplyLost: sim.avgSupplyLost,
        mineralsEfficiency: sim.mineralsEfficiency,
      };
    });
  }

  /**
   * Focus Fire (2–3 Attackers sequentially firing into 1 Defender)
   */
  function runFocusFire(attackers, defender, mode, opts, trials) {
    const N = Math.max(500, Math.min(8000, Number(trials) || 2500));
    const o = opts || {};
    const defOpts = o.defenderOpts || {};
    const initDef = createInitialSquadState(defender, defOpts);
    const maxModels = initDef.modelsMax;
    const perAttackerDmg = attackers.map(() => 0);
    let wipes = 0;
    let totalKills = 0;
    let totalDmg = 0;

    for (let t = 0; t < N; t++) {
      let st = { ...initDef };
      for (let a = 0; a < attackers.length; a++) {
        if (st.modelsAlive <= 0) break;
        const entry = attackers[a];
        const seq = rollAttackSequence(entry.unit, defender, entry.mode || mode, {
          attackerOpts: entry.opts || {},
          defenderOpts: { ...defOpts, modelsAlive: st.modelsAlive },
          defState: st,
          distance: o.distance,
          overrides: o.overrides,
        });
        st = seq.finalState;
        perAttackerDmg[a] += seq.totalDamage;
        totalDmg += seq.totalDamage;
      }
      totalKills += maxModels - st.modelsAlive;
      if (st.modelsAlive <= 0) wipes++;
    }

    return {
      trials: N,
      wipeProb: +(wipes / N).toFixed(4),
      avgKills: +(totalKills / N).toFixed(2),
      avgTotalDamage: +(totalDmg / N).toFixed(2),
      perAttackerAvgDamage: perAttackerDmg.map((d) => +(d / N).toFixed(2)),
    };
  }

  /**
   * Multi-Round Attrition Forecast (Rounds 1 -> 2 -> 3)
   */
  function runAttritionForecast(attacker, defender, mode, opts, rounds) {
    const R = Math.max(1, Math.min(5, Number(rounds) || 3));
    const N = 2000;
    const o = opts || {};
    const initDef = createInitialSquadState(defender, o.defenderOpts);
    const roundStats = Array.from({ length: R }, (_, i) => ({
      round: i + 1,
      wipes: 0,
      sumAlive: 0,
      sumSupply: 0,
      sumDmg: 0,
    }));

    for (let t = 0; t < N; t++) {
      let st = { ...initDef };
      let cumDmg = 0;
      for (let r = 0; r < R; r++) {
        if (st.modelsAlive > 0) {
          const seq = rollAttackSequence(attacker, defender, mode, {
            ...o,
            defState: st,
            defenderOpts: { ...(o.defenderOpts || {}), modelsAlive: st.modelsAlive },
          });
          st = seq.finalState;
          cumDmg += seq.totalDamage;
        }
        roundStats[r].sumAlive += st.modelsAlive;
        roundStats[r].sumSupply += getCurrentSupply(defender, st.modelsAlive);
        roundStats[r].sumDmg += cumDmg;
        if (st.modelsAlive <= 0) roundStats[r].wipes++;
      }
    }

    return roundStats.map((rs) => ({
      round: rs.round,
      wipeProb: +(rs.wipes / N).toFixed(4),
      avgModelsRemaining: +(rs.sumAlive / N).toFixed(2),
      avgSupplyRemaining: +(rs.sumSupply / N).toFixed(2),
      avgCumulativeDamage: +(rs.sumDmg / N).toFixed(2),
    }));
  }

  /**
   * Resource & Buff ROI Matrix ("Is it worth spending 1 CP / Biomass / Psionic Energy?")
   */
  function runResourceRoi(attacker, defender, mode, opts) {
    const base = runMonteCarlo(attacker, defender, mode, opts, 2500);
    const o = opts || {};
    const aO = o.attackerOpts || {};
    const dO = o.defenderOpts || {};

    const scenarios = [
      { id: 'hit+1', side: 'offense', label: 'BUFF Hit (+1)', cost: '1 Res', mod: { attackerOpts: { ...aO, hitMod: (aO.hitMod || 0) + 1 }, defenderOpts: dO } },
      { id: 'roa+1', side: 'offense', label: 'Stimpack / +1 RoA', cost: '1 Res', mod: { attackerOpts: { ...aO, roaMod: (aO.roaMod || 0) + 1 }, defenderOpts: dO } },
      { id: 'prec2', side: 'offense', label: 'PRECISION (2)', cost: 'Ability', mod: { attackerOpts: { ...aO, precision: (aO.precision || 0) + 2 }, defenderOpts: dO } },
      { id: 'surgeD6', side: 'offense', label: 'Upgrade Surge → D6', cost: 'Upgrade', mod: { attackerOpts: { ...aO, overrideSurgeDice: 'D6' }, defenderOpts: dO } },
      { id: 'crit2', side: 'offense', label: 'CRITICAL HIT (+2)', cost: 'Ability', mod: { attackerOpts: { ...aO, critBonus: (aO.critBonus || 0) + 2 }, defenderOpts: dO } },
      { id: 'evade', side: 'defense', label: 'Grant Evade (Shield/High Ground)', cost: '1 Res', mod: { attackerOpts: aO, defenderOpts: { ...dO, evadeGranted: true } } },
      { id: 'arm+1', side: 'defense', label: 'BUFF Armour (+1)', cost: '1 Res', mod: { attackerOpts: aO, defenderOpts: { ...dO, armorMod: (dO.armorMod || 0) + 1 } } },
      { id: 'tough2', side: 'defense', label: 'TOUGH (2) Armour Save', cost: 'Ability', mod: { attackerOpts: aO, defenderOpts: { ...dO, tough: (dO.tough || 0) + 2 } } },
      { id: 'dodge2', side: 'defense', label: 'DODGE (2) vs Surge', cost: 'Ability', mod: { attackerOpts: aO, defenderOpts: { ...dO, dodge: (dO.dodge || 0) + 2 } } },
    ];

    return {
      baseline: base,
      rows: scenarios.map((sc) => {
        const sim = runMonteCarlo(attacker, defender, mode, { ...o, ...sc.mod }, 2500);
        const deltaDmg = +(sim.avgDamage - base.avgDamage).toFixed(2);
        const deltaKills = +(sim.avgKills - base.avgKills).toFixed(2);
        const deltaWipe = +((sim.wipeProb - base.wipeProb) * 100).toFixed(1);
        return {
          ...sc,
          avgDamage: sim.avgDamage,
          avgKills: sim.avgKills,
          wipeProb: sim.wipeProb,
          deltaDmg,
          deltaKills,
          deltaWipe,
        };
      }),
    };
  }

  /**
   * Exact StarCraft TMG Charge Distance Odds (Speed + 1D6, Speed + 2D6 high [Zealot Charge], Speed + D6 + 2" [Raptor Leap])
   */
  function computeChargeOdds(speed, targetDistance, chargeMode) {
    const spd = Math.max(0, Number(speed) || 4);
    const dist = Math.max(0, Number(targetDistance) || 8);
    // Engagement Range is 1", so total reach needed is dist - 1" (or exact dist depending on measurement; rules: Leading Model moves up to Speed + roll to end Within 1")
    const neededRoll = Math.max(0, Math.ceil(dist - 1 - spd));
    const bonus = chargeMode === 'leap' ? 2 : 0;
    const effNeed = neededRoll - bonus;

    if (chargeMode === '2d6-high') {
      let ok = 0;
      for (let a = 1; a <= 6; a++) {
        for (let b = 1; b <= 6; b++) {
          if (Math.max(a, b) >= effNeed) ok++;
        }
      }
      return {
        prob: +(ok / 36).toFixed(4),
        neededRoll: effNeed,
        avgReach: +(spd + 4.47 + 1).toFixed(2),
        maxReach: spd + 6 + 1,
        label: `Speed ${spd}" + 2D6 (keep highest) + 1" ER`,
      };
    }

    let ok = 0;
    for (let d = 1; d <= 6; d++) {
      if (d >= effNeed) ok++;
    }
    return {
      prob: +(ok / 6).toFixed(4),
      neededRoll: effNeed,
      avgReach: +(spd + bonus + 3.5 + 1).toFixed(2),
      maxReach: spd + bonus + 6 + 1,
      label: bonus > 0 ? `Speed ${spd}" + D6 + ${bonus}" Leap + 1" ER` : `Speed ${spd}" + D6 + 1" ER`,
    };
  }

  /**
   * "What Counters This?" Finder — ranks every attacking unit in the chosen faction(s)
   * against a target unit by Mineral Efficiency, Expected Damage, Wipe % & Shield Break %.
   */
  function findBestCounters(targetUnit, candidateUnits, mode, opts, limit) {
    if (!targetUnit || !Array.isArray(candidateUnits)) return [];
    const o = opts || {};
    const rows = [];
    for (const u of candidateUnits) {
      if (!u || !(u.weapons && u.weapons.length)) continue;
      const cost = (u.small && Number(u.small.cost)) || 0;
      const sim = runMonteCarlo(u, targetUnit, mode || 'both', {
        ...o,
        attackerOpts: { size: 'small', modelsAlive: (u.small && u.small.models) || 1, upgrades: [], activeAbilities: [] },
      }, 600);
      if (sim.avgDamage <= 0) continue;
      const dmgPer100Min = cost > 0 ? +((sim.avgDamage / cost) * 100).toFixed(2) : sim.avgDamage;
      rows.push({
        unit: u,
        minerals: cost,
        avgDamage: sim.avgDamage,
        avgKills: sim.avgKills,
        wipeProb: sim.wipeProb,
        shieldBreakProb: sim.shieldBreakProb,
        mineralsEfficiency: sim.mineralsEfficiency,
        dmgPer100Min,
        surgeBypass: sim.funnel.avgSurgeBypass,
      });
    }
    rows.sort((a, b) => (b.dmgPer100Min - a.dmgPer100Min) || (b.avgDamage - a.avgDamage));
    return rows.slice(0, Math.max(1, Number(limit) || 10));
  }

  /**
   * Multi-Unit Army vs Army Skirmish Clash Simulator!
   * Simulates N multi-round tabletop battles between two full StarCraft TMG armies,
   * tracking alternating activations, dynamic Supply, Protoss Shields, MVP damage & survival %.
   * rosterA / rosterB: [{ unit, opts }]
   */
  function runArmyClash(rosterA, rosterB, opts, trials) {
    const N = Math.max(50, Math.min(1000, Number(trials) || 250));
    const o = opts || {};
    const dist = o.distance != null ? Number(o.distance) : 10;
    const maxRounds = Math.max(1, Math.min(6, Number(o.maxRounds) || 5));

    const listA = (rosterA || []).filter((x) => x && x.unit);
    const listB = (rosterB || []).filter((x) => x && x.unit);
    if (!listA.length || !listB.length) {
      return {
        trials: 0, winRateA: 0, winRateB: 0, drawRate: 1, avgRounds: 0,
        avgModelsSurvivingA: 0, avgModelsSurvivingB: 0,
        avgSupplySurvivingA: 0, avgSupplySurvivingB: 0,
        perUnitA: [], perUnitB: [], mvpA: null, mvpB: null,
      };
    }

    let winsA = 0, winsB = 0, draws = 0;
    let sumRounds = 0, sumModA = 0, sumModB = 0, sumSupA = 0, sumSupB = 0;
    const dmgA = new Array(listA.length).fill(0);
    const dmgB = new Array(listB.length).fill(0);
    const survA = new Array(listA.length).fill(0);
    const survB = new Array(listB.length).fill(0);

    for (let t = 0; t < N; t++) {
      const stA = listA.map((item) => createInitialSquadState(item.unit, item.opts));
      const stB = listB.map((item) => createInitialSquadState(item.unit, item.opts));
      let roundsPlayed = 0;

      for (let rd = 1; rd <= maxRounds; rd++) {
        const aliveIdxA = [];
        const aliveIdxB = [];
        for (let i = 0; i < stA.length; i++) if (stA[i].modelsAlive > 0) aliveIdxA.push(i);
        for (let i = 0; i < stB.length; i++) if (stB[i].modelsAlive > 0) aliveIdxB.push(i);
        if (!aliveIdxA.length || !aliveIdxB.length) break;
        roundsPlayed = rd;

        const phaseMode = rd === 1 ? 'both' : 'both';
        const maxAct = Math.max(aliveIdxA.length, aliveIdxB.length);
        for (let k = 0; k < maxAct; k++) {
          // Side A activates unit k
          if (k < aliveIdxA.length) {
            const ia = aliveIdxA[k];
            if (stA[ia].modelsAlive > 0) {
              const liveTargetsB = [];
              for (let j = 0; j < stB.length; j++) if (stB[j].modelsAlive > 0) liveTargetsB.push(j);
              if (liveTargetsB.length) {
                // Focus fire the lowest-HP surviving enemy squad (smart tactical AI)
                liveTargetsB.sort((x, y) => (stB[x].modelsAlive * (listB[x].unit.stats.hp || 1)) - (stB[y].modelsAlive * (listB[y].unit.stats.hp || 1)));
                const jb = liveTargetsB[0];
                const atk = listA[ia], def = listB[jb];
                const seq = rollAttackSequence(atk.unit, def.unit, phaseMode, {
                  distance: rd === 1 ? dist : Math.min(dist, 6),
                  attackerOpts: { ...(atk.opts || {}), modelsAlive: stA[ia].modelsAlive },
                  defenderOpts: { ...(def.opts || {}), modelsAlive: stB[jb].modelsAlive },
                  defState: stB[jb],
                  overrides: o.overrides,
                });
                stB[jb] = seq.finalState;
                dmgA[ia] += seq.totalDamage;
              }
            }
          }
          // Side B activates unit k
          if (k < aliveIdxB.length) {
            const ib = aliveIdxB[k];
            if (stB[ib].modelsAlive > 0) {
              const liveTargetsA = [];
              for (let j = 0; j < stA.length; j++) if (stA[j].modelsAlive > 0) liveTargetsA.push(j);
              if (liveTargetsA.length) {
                liveTargetsA.sort((x, y) => (stA[x].modelsAlive * (listA[x].unit.stats.hp || 1)) - (stA[y].modelsAlive * (listA[y].unit.stats.hp || 1)));
                const ja = liveTargetsA[0];
                const atk = listB[ib], def = listA[ja];
                const seq = rollAttackSequence(atk.unit, def.unit, phaseMode, {
                  distance: rd === 1 ? dist : Math.min(dist, 6),
                  attackerOpts: { ...(atk.opts || {}), modelsAlive: stB[ib].modelsAlive },
                  defenderOpts: { ...(def.opts || {}), modelsAlive: stA[ja].modelsAlive },
                  defState: stA[ja],
                  overrides: o.overrides,
                });
                stA[ja] = seq.finalState;
                dmgB[ib] += seq.totalDamage;
              }
            }
          }
        }
      }

      const remModA = stA.reduce((acc, s) => acc + s.modelsAlive, 0);
      const remModB = stB.reduce((acc, s) => acc + s.modelsAlive, 0);
      const remSupA = stA.reduce((acc, s, i) => acc + getCurrentSupply(listA[i].unit, s.modelsAlive), 0);
      const remSupB = stB.reduce((acc, s, i) => acc + getCurrentSupply(listB[i].unit, s.modelsAlive), 0);
      stA.forEach((s, i) => { if (s.modelsAlive > 0) survA[i]++; });
      stB.forEach((s, i) => { if (s.modelsAlive > 0) survB[i]++; });
      sumRounds += roundsPlayed;
      sumModA += remModA; sumModB += remModB;
      sumSupA += remSupA; sumSupB += remSupB;

      if (remModA > 0 && remModB <= 0) winsA++;
      else if (remModB > 0 && remModA <= 0) winsB++;
      else if (remSupA > remSupB) winsA++;
      else if (remSupB > remSupA) winsB++;
      else if (remModA > remModB) winsA++;
      else if (remModB > remModA) winsB++;
      else draws++;
    }

    const perUnitA = listA.map((item, i) => ({
      unitId: item.unit.id,
      name: item.unit.name,
      faction: item.unit.faction,
      avgDamage: +(dmgA[i] / N).toFixed(2),
      survivalPct: Math.round((survA[i] / N) * 100),
    }));
    const perUnitB = listB.map((item, i) => ({
      unitId: item.unit.id,
      name: item.unit.name,
      faction: item.unit.faction,
      avgDamage: +(dmgB[i] / N).toFixed(2),
      survivalPct: Math.round((survB[i] / N) * 100),
    }));

    const mvpA = [...perUnitA].sort((a, b) => b.avgDamage - a.avgDamage)[0] || null;
    const mvpB = [...perUnitB].sort((a, b) => b.avgDamage - a.avgDamage)[0] || null;

    return {
      trials: N,
      winRateA: +(winsA / N).toFixed(4),
      winRateB: +(winsB / N).toFixed(4),
      drawRate: +(draws / N).toFixed(4),
      avgRounds: +(sumRounds / N).toFixed(2),
      avgModelsSurvivingA: +(sumModA / N).toFixed(1),
      avgModelsSurvivingB: +(sumModB / N).toFixed(1),
      avgSupplySurvivingA: +(sumSupA / N).toFixed(1),
      avgSupplySurvivingB: +(sumSupB / N).toFixed(1),
      perUnitA,
      perUnitB,
      mvpA,
      mvpB,
    };
  }

  /**
   * Computes exact tabletop range brackets for a unit (used by the interactive Draggable Arena Tape Measure!).
   */
  function getUnitRangeProfile(unit, opts) {
    if (!unit) return { speed: 4, chargeAvg: 8.5, chargeMax: 11, baseRange: 0, longRange: 0, burstRange: 0, hasMelee: false, hasRanged: false };
    const o = opts || {};
    const traits = extractUnitPassiveTraits(unit, o.upgrades);
    const cardMods = resolveCardBoostMods(unit, o);
    const speed = getEffectiveSpeed(unit, o);
    const leap = traits.chargeBonusInches || 0;
    const avgChargeDie = traits.chargeRoll2D6High ? 5.47 : 4.5;
    const flying = isFlyingUnit(unit);
    const rWeapons = getEffectiveWeapons(unit, o.upgrades, 'assault', o);
    const mWeapons = getEffectiveWeapons(unit, o.upgrades, 'combat', o);

    let baseRange = 0;
    let longRange = 0;
    let burstRange = 0;
    for (const w of rWeapons) {
      const kw = parseWeaponKeywords(w);
      const b = (Number(w.rangeInches) || 12) + (cardMods.rangeBonus || 0);
      let l = kw.longRange ? (kw.longRange + (cardMods.rangeBonus || 0)) : b;
      if (traits.laserTargeting16 && /quad k12/i.test(w.name || '')) l = Math.max(l, 16 + (cardMods.rangeBonus || 0));
      if (traits.groovedSpines16 && /needle spines/i.test(w.name || '')) l = Math.max(l, 16 + (cardMods.rangeBonus || 0));
      baseRange = Math.max(baseRange, b);
      longRange = Math.max(longRange, l);
      if (kw.burstFire && kw.burstFire.range) burstRange = Math.max(burstRange, kw.burstFire.range);
    }

    const canCharge = !flying && speed > 0 && mWeapons.length > 0;
    return {
      speed,
      flying,
      chargeAvg: canCharge ? +(speed + leap + avgChargeDie).toFixed(1) : 0,
      chargeMax: canCharge ? speed + leap + 7 : 0,
      baseRange,
      longRange: Math.max(baseRange, longRange),
      burstRange,
      hasMelee: mWeapons.length > 0 && !flying,
      hasRanged: rWeapons.length > 0,
    };
  }

  /**
   * Kill-Curve Probability Histogram + Supply Drop / Shield Break Breakpoints across Distances & Terrain!
   */
  function computeKillCurve(attacker, defender, mode, opts, trials) {
    const N = Math.max(200, Math.min(4000, Number(trials) || 1200));
    const o = opts || {};
    const initDef = createInitialSquadState(defender, o.defenderOpts);
    const maxModels = initDef.modelsMax;
    const supplyBefore = initDef.supplyCurrent;
    const hasShield = initDef.shieldMax > 0;
    const counts = new Array(maxModels + 1).fill(0);
    let supplyDrops = 0;
    let shieldBreaks = 0;
    let wipes = 0;
    let sumDmg = 0;
    let sumKills = 0;
    let halfOrMore = 0;
    const halfThreshold = Math.ceil(maxModels / 2);

    for (let t = 0; t < N; t++) {
      const seq = rollAttackSequence(attacker, defender, mode || 'assault', o);
      const k = Math.max(0, Math.min(maxModels, seq.totalKills));
      counts[k]++;
      sumDmg += seq.totalDamage;
      sumKills += k;
      if (seq.supplyLost > 0) supplyDrops++;
      if (hasShield && !seq.finalState.shielded) shieldBreaks++;
      if (seq.wiped) wipes++;
      if (k >= halfThreshold) halfOrMore++;
    }

    let runningGe = N;
    const bins = [];
    for (let k = 0; k <= maxModels; k++) {
      const c = counts[k];
      const rem = maxModels - k;
      const supAfter = getCurrentSupply(defender, rem);
      bins.push({
        kills: k,
        probPct: +((c / N) * 100).toFixed(1),
        cumAtLeastPct: +((runningGe / N) * 100).toFixed(1),
        causesSupplyDrop: supAfter < supplyBefore,
        supplyAfter: supAfter,
        wipesSquad: rem <= 0,
      });
      runningGe -= c;
    }

    // Tactical Range & Terrain Breakpoints Comparison (400 trials each for instant crisp rendering)
    const bpScenarios = [
      { label: 'Close (6")', distance: 6, defPatch: {} },
      { label: 'Mid (10")', distance: 10, defPatch: {} },
      { label: 'Long (16")', distance: 16, defPatch: {} },
      { label: 'High Ground (10")', distance: 10, defPatch: { highGround: true } },
      { label: 'Evade / Burrow (4")', distance: 4, defPatch: { evadeGranted: true } },
    ];
    const breakpoints = bpScenarios.map((sc) => {
      const bn = 350;
      let bdmg = 0, bk = 0, bsup = 0, bw = 0;
      const bo = {
        ...o,
        distance: sc.distance,
        defenderOpts: { ...(o.defenderOpts || {}), ...sc.defPatch },
      };
      for (let i = 0; i < bn; i++) {
        const s = rollAttackSequence(attacker, defender, mode || 'assault', bo);
        bdmg += s.totalDamage;
        bk += s.totalKills;
        if (s.supplyLost > 0) bsup++;
        if (s.wiped) bw++;
      }
      return {
        label: sc.label,
        dist: sc.distance,
        avgDamage: +(bdmg / bn).toFixed(2),
        avgKills: +(bk / bn).toFixed(2),
        pSupplyDropPct: +((bsup / bn) * 100).toFixed(1),
        pWipePct: +((bw / bn) * 100).toFixed(1),
      };
    });

    return {
      trials: N,
      maxModels,
      supplyBefore,
      hasShield,
      avgDamage: +(sumDmg / N).toFixed(2),
      avgKills: +(sumKills / N).toFixed(2),
      pSupplyDropPct: +((supplyDrops / N) * 100).toFixed(1),
      pShieldBreakPct: hasShield ? +((shieldBreaks / N) * 100).toFixed(1) : null,
      pWipePct: +((wipes / N) * 100).toFixed(1),
      pHalfOrMorePct: +((halfOrMore / N) * 100).toFixed(1),
      bins,
      breakpoints,
    };
  }

  /**
   * Multi-Squad Focus Fire Planner (2v1 / 3v1 / 4v1 Volley Simulator!)
   * Simulates multiple distinct attacking squads firing sequentially into ONE shared defender squad,
   * tracking per-squad damage contribution, Protoss Shield break, Supply drop, wipe %, & overkill wasted!
   * attackersSpec: [{ unit, mode, opts }]
   */
  function runMultiSquadFocusFire(attackersSpec, defender, defOpts, opts, trials) {
    const list = (attackersSpec || []).filter((x) => x && x.unit);
    const N = Math.max(200, Math.min(3000, Number(trials) || 1000));
    const o = opts || {};
    const initDef = createInitialSquadState(defender, defOpts);
    const maxModels = initDef.modelsMax;
    const totalDefHpPool = initDef.modelsMax * initDef.hpPerModel + initDef.shieldMax;

    if (!list.length || !defender) {
      return {
        trials: 0, maxModels: 0, avgTotalDamage: 0, avgEffectiveDamage: 0, avgOverkill: 0,
        avgTotalKills: 0, wipeProbPct: 0, supplyDropProbPct: 0, shieldBreakProbPct: null, perSquad: [],
      };
    }

    const sqDmg = new Array(list.length).fill(0);
    const sqKills = new Array(list.length).fill(0);
    const sqOverkill = new Array(list.length).fill(0);
    const sqWipedTarget = new Array(list.length).fill(0);
    let sumRawDmg = 0, sumEffDmg = 0, sumOverkill = 0, sumKills = 0;
    let wipes = 0, supDrops = 0, shldBreaks = 0;

    for (let t = 0; t < N; t++) {
      let curState = createInitialSquadState(defender, defOpts);
      const startSup = curState.supplyCurrent;
      let trialRaw = 0;
      let trialKills = 0;
      let trialOverkill = 0;

      for (let i = 0; i < list.length; i++) {
        const spec = list[i];
        const hpBefore = curState.modelsAlive > 0
          ? Math.max(0, curState.modelsAlive * curState.hpPerModel + curState.remainingShield - curState.damageMarker)
          : 0;
        if (curState.modelsAlive <= 0) {
          // Target already dead before this squad fires — measure wasted fire if it had fired on a fresh target? No, 0 effective damage & count as spared activation!
          continue;
        }
        const seq = rollAttackSequence(spec.unit, defender, spec.mode || 'assault', {
          distance: spec.distance != null ? spec.distance : (o.distance != null ? o.distance : 10),
          templateHits: o.templateHits,
          overrides: o.overrides,
          attackerOpts: spec.opts || {},
          defenderOpts: { ...(defOpts || {}), modelsAlive: curState.modelsAlive },
          defState: curState,
        });
        const effApplied = Math.min(hpBefore, seq.totalDamage);
        const over = Math.max(0, seq.totalDamage - hpBefore);
        sqDmg[i] += seq.totalDamage;
        sqKills[i] += seq.totalKills;
        sqOverkill[i] += over;
        if (seq.wiped && curState.modelsAlive > 0) sqWipedTarget[i]++;
        trialRaw += seq.totalDamage;
        trialKills += seq.totalKills;
        trialOverkill += over;
        curState = seq.finalState;
      }

      sumRawDmg += trialRaw;
      sumEffDmg += Math.min(totalDefHpPool, trialRaw - trialOverkill);
      sumOverkill += trialOverkill;
      sumKills += trialKills;
      if (curState.modelsAlive <= 0) wipes++;
      if (getCurrentSupply(defender, curState.modelsAlive) < startSup) supDrops++;
      if (initDef.shieldMax > 0 && !curState.shielded) shldBreaks++;
    }

    const totalRawMean = sumRawDmg / N;
    const perSquad = list.map((spec, i) => {
      const meanDmg = sqDmg[i] / N;
      const u = spec.unit;
      const sz = (spec.opts && spec.opts.size === 'large' && u.large) ? u.large : (u.small || { cost: 0, models: 1 });
      return {
        unitId: u.id,
        name: u.name,
        faction: u.faction,
        mode: spec.mode || 'assault',
        minerals: Number(sz.cost) || 0,
        avgDamage: +meanDmg.toFixed(2),
        avgKills: +(sqKills[i] / N).toFixed(2),
        avgOverkill: +(sqOverkill[i] / N).toFixed(2),
        finishPct: +((sqWipedTarget[i] / N) * 100).toFixed(1),
        sharePct: totalRawMean > 0 ? +((meanDmg / totalRawMean) * 100).toFixed(1) : 0,
      };
    });

    return {
      trials: N,
      maxModels,
      totalDefHpPool,
      avgTotalDamage: +totalRawMean.toFixed(2),
      avgEffectiveDamage: +(sumEffDmg / N).toFixed(2),
      avgOverkill: +(sumOverkill / N).toFixed(2),
      avgTotalKills: +(sumKills / N).toFixed(2),
      wipeProbPct: +((wipes / N) * 100).toFixed(1),
      supplyDropProbPct: +((supDrops / N) * 100).toFixed(1),
      shieldBreakProbPct: initDef.shieldMax > 0 ? +((shldBreaks / N) * 100).toFixed(1) : null,
      totalMinerals: perSquad.reduce((a, b) => a + b.minerals, 0),
      perSquad,
    };
  }

  function unitMatchesCardBoost(unit, cb) {
    if (!unit || !cb || !Array.isArray(cb.requiredTags) || !cb.requiredTags.length) return true;
    const uTags = new Set((unit.tags || []).map(normalizeCombatTag));
    return cb.requiredTags.every((req) => uTags.has(normalizeCombatTag(req)));
  }

  /**
   * "Best Play Right Now" Live Tactical Combat Advisor
   * Evaluates Hold & Shoot vs Deploy Siege Mode vs Advance & Shoot vs Charge+Melee (+IMPACT)
   * vs Shoot+Charge and ranks the #1 highest-impact legal Ability or Tactical Card spend!
   */
  function computeBestPlayAdvisor(attacker, defender, opts, trials) {
    if (!attacker || !defender) return null;
    const o = opts || {};
    const N = Math.max(200, Math.min(1200, Number(trials) || 400));
    const aO = o.attackerOpts || {};
    const dO = o.defenderOpts || {};
    const dist = Math.max(1, Number(o.distance) || 10);
    const modelsA = aO.modelsAlive != null ? aO.modelsAlive : (attacker.small ? attacker.small.models : 1);
    const speed = getEffectiveSpeed(attacker, aO, modelsA);
    const canMove = speed > 0;
    const atkFlying = isFlyingUnit(attacker);
    const defFlying = isFlyingUnit(defender);
    const hasSiegeWeapons = (attacker.weapons || []).some((w) => (w.effectsRaw || '').toUpperCase().includes('SIEGE MODE'));

    const rangedWeps = getEffectiveWeapons(attacker, aO.upgrades, 'assault', aO);
    const meleeWeps = getEffectiveWeapons(attacker, aO.upgrades, 'combat', aO);
    const actions = [];

    // 1. Hold & Shoot at current distance
    let shootNowSim = null;
    if (rangedWeps.length) {
      shootNowSim = runMonteCarlo(attacker, defender, 'shooting', { ...o, distance: dist }, N);
      if (shootNowSim.avgDamage > 0) {
        actions.push({
          id: 'shoot_now',
          kind: 'shooting',
          applyDist: dist,
          applyMode: 'shooting',
          label: `🎯 Hold & Shoot (${dist}")`,
          effectiveDmg: shootNowSim.avgDamage,
          rawDmg: shootNowSim.avgDamage,
          avgKills: shootNowSim.avgKills,
          wipePct: Math.round(shootNowSim.wipeProb * 100),
          note: shootNowSim.funnel.avgSurgeBypass > 0
            ? `Avg ${shootNowSim.avgDamage} DMG (${shootNowSim.funnel.avgSurgeBypass} Surge bypass)`
            : `Avg ${shootNowSim.avgDamage} DMG · ${Math.round(shootNowSim.wipeProb * 100)}% wipe`,
        });
      }
    }

    // 1b. Deploy Siege Mode (when Siege Tank is undeployed and Siege Cannon outperforms Tank Mode!)
    if (hasSiegeWeapons && !aO.siegeMode) {
      const siegeSim = runMonteCarlo(attacker, defender, 'shooting', {
        ...o,
        distance: dist,
        attackerOpts: { ...aO, siegeMode: true },
      }, N);
      const baseDmg = shootNowSim ? shootNowSim.avgDamage : 0;
      if (siegeSim.avgDamage >= baseDmg + 0.4) {
        actions.push({
          id: 'deploy_siege',
          kind: 'shooting',
          applyDist: dist,
          applyMode: 'shooting',
          applySiege: true,
          label: `💣 Deploy Siege Mode (${dist}")`,
          effectiveDmg: siegeSim.avgDamage,
          rawDmg: siegeSim.avgDamage,
          avgKills: siegeSim.avgKills,
          wipePct: Math.round(siegeSim.wipeProb * 100),
          note: `Avg ${siegeSim.avgDamage} DMG with Shock Cannon · ${Math.round(siegeSim.wipeProb * 100)}% wipe`,
        });
      }
    }

    // 2. Advance & Shoot (close distance by unit Speed to clear Long Range or unlock Burst Fire / Short Range!)
    const closerDist = Math.max(2, Math.round(dist - speed));
    if (rangedWeps.length && canMove && closerDist < dist) {
      const advSim = runMonteCarlo(attacker, defender, 'shooting', { ...o, distance: closerDist }, N);
      const baseDmg = shootNowSim ? shootNowSim.avgDamage : 0;
      if (advSim.avgDamage >= baseDmg + 0.35) {
        const gain = +(advSim.avgDamage - baseDmg).toFixed(2);
        actions.push({
          id: 'advance_shoot',
          kind: 'shooting',
          applyDist: closerDist,
          applyMode: 'shooting',
          label: `🏃 Advance to ${closerDist}" & Shoot`,
          effectiveDmg: advSim.avgDamage,
          rawDmg: advSim.avgDamage,
          avgKills: advSim.avgKills,
          wipePct: Math.round(advSim.wipeProb * 100),
          note: `+${gain} DMG vs holding at ${dist}" (unlocks closer range / Burst Fire)`,
        });
      }
    }

    // 3. Charge + Melee (+IMPACT) — strictly prohibited if either unit is FLYING or attacker cannot move (Siege Mode / Immobile)!
    if (meleeWeps.length && !atkFlying && !defFlying && (dist <= 1 || canMove)) {
      const uNameL = String(attacker.name || '').toLowerCase();
      const chMode = uNameL.includes('zealot') ? '2d6-high' : (uNameL.includes('raptor') ? 'leap' : 'd6');
      const chOdds = dist <= 1 ? { prob: 1, neededRoll: 0 } : computeChargeOdds(speed, dist, chMode);
      if (chOdds.prob > 0) {
        const meleeSim = runMonteCarlo(attacker, defender, 'fighting', { ...o, distance: 1 }, N);
        const effMeleeDmg = +(meleeSim.avgDamage * chOdds.prob).toFixed(2);
        const effWipePct = Math.round(meleeSim.wipeProb * chOdds.prob * 100);
        if (meleeSim.avgDamage > 0) {
          actions.push({
            id: 'charge_melee',
            kind: 'fighting',
            applyDist: 1,
            applyMode: 'fighting',
            label: dist <= 1 ? '🗡️ Fight in Melee (Engaged)' : `⚡ Charge (${Math.round(chOdds.prob * 100)}% odds) + Melee`,
            effectiveDmg: effMeleeDmg,
            rawDmg: meleeSim.avgDamage,
            avgKills: +(meleeSim.avgKills * chOdds.prob).toFixed(2),
            wipePct: effWipePct,
            chargeProbPct: Math.round(chOdds.prob * 100),
            note: dist <= 1
              ? `Avg ${meleeSim.avgDamage} melee DMG · ${Math.round(meleeSim.wipeProb * 100)}% wipe`
              : `${Math.round(chOdds.prob * 100)}% charge (need ${Math.max(1, chOdds.neededRoll)}+) → ${meleeSim.avgDamage} DMG on impact`,
          });

          // 4. Combined Shoot + Charge if unit has BOTH ranged & melee
          if (shootNowSim && shootNowSim.avgDamage > 0 && dist > 1) {
            const bothSim = runMonteCarlo(attacker, defender, 'both', { ...o, distance: dist }, N);
            const expectedCombo = +(shootNowSim.avgDamage + Math.max(0, bothSim.avgDamage - shootNowSim.avgDamage) * chOdds.prob).toFixed(2);
            actions.push({
              id: 'shoot_charge',
              kind: 'both',
              applyDist: dist,
              applyMode: 'both',
              label: `🎯→🗡️ Shoot then Charge (${Math.round(chOdds.prob * 100)}%)`,
              effectiveDmg: expectedCombo,
              rawDmg: bothSim.avgDamage,
              avgKills: bothSim.avgKills,
              wipePct: Math.round(bothSim.wipeProb * chOdds.prob * 100),
              chargeProbPct: Math.round(chOdds.prob * 100),
              note: `Expected ${expectedCombo} DMG (${bothSim.avgDamage} if charge lands)`,
            });
          }
        }
      }
    }

    actions.sort((a, b) => (b.effectiveDmg - a.effectiveDmg) || (b.wipePct - a.wipePct));
    const maxRangedReach = rangedWeps.reduce((mx, w) => Math.max(mx, Number(w.rangeInches) || 0), 0);
    const targetReachDist = (maxRangedReach > 0 && maxRangedReach < dist) ? Math.min(closerDist, maxRangedReach) : closerDist;
    const hasAnyWeapons = rangedWeps.length > 0 || meleeWeps.length > 0;
    const topAction = actions[0] || {
      id: 'reposition',
      kind: 'move',
      applyDist: canMove ? targetReachDist : null,
      applyMode: rangedWeps.length ? 'shooting' : 'fighting',
      label: !hasAnyWeapons
        ? '🏗️ Support / Utility Role (No Weapons)'
        : (canMove
          ? (maxRangedReach > 0 ? `🏃 Advance into ${maxRangedReach}" Range (${dist}" → ${targetReachDist}")` : `🏃 Move / Run closer (${dist}" → ${closerDist}")`)
          : '🛡️ Hold Position / Contest Objective'),
      effectiveDmg: 0,
      rawDmg: 0,
      avgKills: 0,
      wipePct: 0,
      note: !hasAnyWeapons
        ? 'Provides passive aura, warp-in, or tactical utility rather than direct attacks.'
        : (maxRangedReach > 0
          ? `Out of ${maxRangedReach}" weapon range — advance closer to engage.`
          : 'Out of effective weapon & charge range right now — advance toward cover or Mission Marker.'),
    };

    // Evaluate #1 Highest-ROI Offensive Resource Spend (Unit Active Ability or TAG-MATCHED Faction/Tactical Card Boost!)
    const baseMode = topAction.applyMode === 'fighting' ? 'fighting' : (topAction.applyMode === 'both' ? 'both' : 'shooting');
    const baseDist = topAction.applyDist || dist;
    const evalAtkOpts = topAction.applySiege ? { ...aO, siegeMode: true } : aO;
    const baseEval = runMonteCarlo(attacker, defender, baseMode, { ...o, distance: baseDist, attackerOpts: evalAtkOpts }, Math.min(350, N));
    const candidates = [];

    const unitActives = getUnitCombatActiveAbilities(attacker, aO.upgrades || []);
    const activeSet = new Set((aO.activeAbilities || []).map((s) => String(s).toLowerCase()));
    for (const ab of unitActives) {
      if (ab.side === 'defense' || activeSet.has(ab.name.toLowerCase())) continue;
      const nextAct = [...(aO.activeAbilities || []), ab.name];
      const sim = runMonteCarlo(attacker, defender, baseMode, {
        ...o, distance: baseDist, attackerOpts: { ...evalAtkOpts, activeAbilities: nextAct },
      }, Math.min(300, N));
      const dDmg = +(sim.avgDamage - baseEval.avgDamage).toFixed(2);
      const dWipe = Math.round((sim.wipeProb - baseEval.wipeProb) * 100);
      if (dDmg >= 0.25 || dWipe >= 3) {
        candidates.push({
          kind: 'ability',
          key: ab.name,
          label: `${ab.name}${ab.energy ? ` (${ab.energy})` : ''}`,
          deltaDmg: dDmg,
          deltaWipe: dWipe,
        });
      }
    }

    const cardBoosts = getCombatCardBoosts(attacker.faction);
    const cardSet = new Set(aO.cardBoosts || []);
    for (const cb of cardBoosts) {
      if (cb.role === 'defense' || cardSet.has(cb.id) || !unitMatchesCardBoost(attacker, cb)) continue;
      const nextCards = [...(aO.cardBoosts || []), cb.id];
      const sim = runMonteCarlo(attacker, defender, baseMode, {
        ...o, distance: baseDist, attackerOpts: { ...evalAtkOpts, cardBoosts: nextCards },
      }, Math.min(300, N));
      const dDmg = +(sim.avgDamage - baseEval.avgDamage).toFixed(2);
      const dWipe = Math.round((sim.wipeProb - baseEval.wipeProb) * 100);
      if (dDmg >= 0.35 || dWipe >= 4) {
        candidates.push({
          kind: 'card',
          key: cb.id,
          label: `${cb.cardName}: ${cb.name}`,
          deltaDmg: dDmg,
          deltaWipe: dWipe,
        });
      }
    }

    candidates.sort((a, b) => (b.deltaDmg - a.deltaDmg) || (b.deltaWipe - a.deltaWipe));
    const bestSpend = candidates[0] || null;

    return {
      distance: dist,
      speed,
      topAction,
      actions: actions.slice(0, 3),
      bestSpend,
    };
  }

  /**
   * v5.0.0: Sticky Objective Flip Calculator (Official Part 8.9.1 Sticky Mission Marker Rules!)
   * Simulates 1–4 attacking squads in sequence against a defending squad holding a Mission Marker,
   * calculating exact % chance to erode defender Dynamic Supply below `attackerBoardSupply` and STEAL!
   */
  function computeObjectiveFlipOdds(attackersSpec, defender, defenderOpts, opts, trials) {
    const N = Math.max(200, Math.min(4000, Number(trials) || 900));
    const o = opts || {};
    const defOpts = defenderOpts || {};
    const initDef = createInitialSquadState(defender, defOpts);
    const defSupBefore = getCurrentSupply(defender, initDef.modelsAlive);
    const rawAttSup = Number(o.attackerBoardSupply);
    const attackerBoardSupply = (o.attackerBoardSupply != null && Number.isFinite(rawAttSup))
      ? Math.max(0, Math.round(rawAttSup))
      : 1;
    const defenderControls = o.defenderControls !== false; // Sticky by default
    const specs = (attackersSpec || []).filter((s) => s && s.unit);

    let steals = 0;
    let wipes = 0;
    let drops = 0;
    let sumDefSupAfter = 0;
    let sumKills = 0;
    const supAfterHist = new Map();

    for (let t = 0; t < N; t++) {
      let st = { ...initDef };
      for (const sp of specs) {
        if (st.modelsAlive <= 0) break;
        const seq = rollAttackSequence(sp.unit, defender, sp.mode || 'assault', {
          ...o,
          attackerOpts: sp.opts || {},
          defenderOpts: { ...defOpts, modelsAlive: st.modelsAlive, shielded: st.shielded, damageMarker: st.damageMarker },
        });
        st = { ...seq.finalState };
      }
      const defSupAfter = getCurrentSupply(defender, st.modelsAlive);
      supAfterHist.set(defSupAfter, (supAfterHist.get(defSupAfter) || 0) + 1);
      sumDefSupAfter += defSupAfter;
      sumKills += Math.max(0, initDef.modelsMax - st.modelsAlive);
      if (st.modelsAlive <= 0) wipes++;
      if (defSupAfter < defSupBefore) drops++;
      // Part 8.9.1 Sticky Control: if Enemy holds Sticky Marker, ties stay Enemy (need strictly more Supply);
      // if You already hold Sticky Marker (defenderControls === false), ties stay Yours (>=)!
      const flipped = defenderControls
        ? (attackerBoardSupply > 0 && attackerBoardSupply > defSupAfter)
        : (attackerBoardSupply >= defSupAfter);
      if (flipped) steals++;
    }

    // Compute minimum Supply you must move within 3" of the Marker for >=75% flip/hold probability!
    let minSupplyFor75 = defenderControls ? 1 : 0;
    const startSup = defenderControls ? 1 : 0;
    for (let s = startSup; s <= 12; s++) {
      let ok = 0;
      for (const [remSup, cnt] of supAfterHist.entries()) {
        if (defenderControls ? (s > remSup) : (s >= remSup)) ok += cnt;
      }
      if ((ok / N) >= 0.75) { minSupplyFor75 = s; break; }
      minSupplyFor75 = s + 1;
    }

    return {
      trials: N,
      defenderName: defender.name,
      defenderControls,
      attackerBoardSupply,
      defSupBefore,
      avgDefSupAfter: +(sumDefSupAfter / N).toFixed(2),
      avgSupplyEroded: +Math.max(0, defSupBefore - (sumDefSupAfter / N)).toFixed(2),
      avgKills: +(sumKills / N).toFixed(2),
      stealProbPct: Math.round((steals / N) * 100),
      supplyDropProbPct: Math.round((drops / N) * 100),
      wipeProbPct: Math.round((wipes / N) * 100),
      minSupplyFor75,
    };
  }

  /**
   * v5.0.0: 59-Unit Meta Efficiency Leaderboard
   * Evaluates every official unit across Anti-Armoured DMG/100 Min, Anti-Light Clear/100 Min,
   * Objective Tankiness/100 Min, and Combat Power per real ThriftHammer $1!
   */
  function computeMetaLeaderboard(unitsList, pricesMod) {
    const units = Array.isArray(unitsList) ? unitsList : ((root.SCTMG_UNITS && root.SCTMG_UNITS.OFFICIAL_UNITS) || []);
    const P = pricesMod || root.SCTMG_PRICES || null;
    const tLight = CANONICAL_TARGETS.find((t) => /zergling|marine/i.test(t.label)) || CANONICAL_TARGETS[0];
    const tArm = CANONICAL_TARGETS.find((t) => /immortal|marauder|stalker/i.test(t.label)) || CANONICAL_TARGETS[CANONICAL_TARGETS.length - 1];

    const rows = [];
    for (const u of units) {
      if (!u || !u.small) continue;
      const cost = Math.max(1, Number(u.small.cost) || 0);
      const models = Math.max(1, Number(u.small.models) || 1);
      const supply = Number(u.small.supply) || 0;
      const hasRanged = (u.weapons || []).some((w) => w.phase === 'assault');
      const hasMelee = (u.weapons || []).some((w) => w.phase === 'combat');
      const evalMode = (hasRanged && hasMelee) ? 'both' : (hasRanged ? 'shooting' : (hasMelee ? 'fighting' : 'shooting'));

      const simArm = (hasRanged || hasMelee)
        ? runMonteCarlo(u, tArm, evalMode, { attackerOpts: { size: 'small', modelsAlive: models }, distance: hasRanged ? 10 : 1 }, 240)
        : { avgDamage: 0, avgKills: 0, wipeProb: 0 };
      const simLight = (hasRanged || hasMelee)
        ? runMonteCarlo(u, tLight, evalMode, { attackerOpts: { size: 'small', modelsAlive: models }, distance: hasRanged ? 10 : 1 }, 240)
        : { avgDamage: 0, avgKills: 0, wipeProb: 0 };

      const armTN = clampTN(Number(u.stats && u.stats.armor) || 6);
      const saveProb = Math.min(0.833, Math.max(0.167, (7 - armTN) / 6));
      const rawWounds = models * (Number(u.stats && u.stats.hp) || 1) + (Number(u.stats && u.stats.shield) || 0);
      const effTankiness = +(rawWounds / Math.max(0.17, 1 - saveProb)).toFixed(1);

      const antiArmPer100 = +((simArm.avgDamage / cost) * 100).toFixed(2);
      const antiLightPer100 = +((simLight.avgDamage / cost) * 100).toFixed(2);
      const tankPer100 = +((effTankiness / cost) * 100).toFixed(1);
      const combinedScore = +(antiArmPer100 * 1.15 + antiLightPer100 * 1.0 + tankPer100 * 0.14 + supply * 0.8).toFixed(2);

      const pr = (P && P.getUnitPrice) ? P.getUnitPrice(u.id, models) : null;
      const streetPrice = pr && pr.totalPrice > 0 ? pr.totalPrice : null;
      const powerPerDollar = streetPrice ? +((combinedScore / streetPrice) * 10).toFixed(2) : 0;

      rows.push({
        id: u.id,
        name: u.name,
        faction: u.faction,
        unitType: u.unitType,
        cost,
        models,
        supply,
        avgDmgArm: simArm.avgDamage,
        avgDmgLight: simLight.avgDamage,
        antiArmPer100,
        antiLightPer100,
        effTankiness,
        tankPer100,
        combinedScore,
        streetPrice,
        powerPerDollar,
        boxName: pr ? pr.boxName : '',
      });
    }
    return rows;
  }

  return {
    DEFAULT_OVERRIDES,
    CANONICAL_TARGETS,
    clampTN,
    rollD6,
    rollD3,
    rollSurgeExpression,
    expectedSurgeValue,
    surgeDistribution,
    parseWeaponKeywords,
    extractUnitPassiveTraits,
    getUnitCombatActiveAbilities,
    resolveActiveAbilityMods,
    getCombatCardBoosts,
    resolveCardBoostMods,
    getCurrentSupply,
    getEffectiveSpeed,
    getEffectiveWeapons,
    getMultiProfileChoices,
    getUnitRangeProfile,
    isFlyingUnit,
    targetTagMatches,
    surgeTagMatches,
    isEvadeEligible,
    computeWeaponContext,
    applyDamageToSquad,
    createInitialSquadState,
    getPhysicalSurgeProfile,
    resolvePhysicalWeaponBatch,
    rollSingleWeaponBatch,
    rollImpactHits,
    rollAttackSequence,
    runMonteCarlo,
    runFullDuel,
    runDuelWinRate,
    computeD6ProbStrips,
    computeKillCurve,
    runMultiSquadFocusFire,
    computeObjectiveFlipOdds,
    computeMetaLeaderboard,
    runTargetBenchmark,
    runFocusFire,
    runAttritionForecast,
    runResourceRoi,
    computeChargeOdds,
    findBestCounters,
    runArmyClash,
    computeBestPlayAdvisor,
    unitMatchesCardBoost,
  };
}));
