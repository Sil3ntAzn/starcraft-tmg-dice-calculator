#!/usr/bin/env node
/**
 * StarCraft: Tabletop Miniatures Game — Automated Verification Suite
 * Verifies official synced datasets (sc.starcraft-tmg.com + thrifthammer.com),
 * Three-Pool combat mechanics, all official keywords, Protoss Shields, Dynamic Supply,
 * Army Builder validation & Seed Codec, ThriftHammer Starter-Set Optimizer, Live Sync & QR!
 */
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const UNITS_MOD = require('../data/sc-units.js');
const CARDS_MOD = require('../data/sc-cards.js');
const RULES_MOD = require('../data/sc-rules.js');
const MAPS_MOD = require('../data/sc-missions-maps.js');
const COMM_MOD = require('../data/sc-community.js');
const PRICES_MOD = require('../data/sc-prices-thrifthammer.js');
const MODELS_MOD = require('../data/sc-unit-models.js');
const ENGINE = require('../engine/sc-dice-engine.js');
const ARENA = require('../ui/arena.js');
const SFX = require('../ui/sfx.js');
const LIVE_SYNC = require('../ui/live-sync.js');
const QR = require('../ui/qr.js');
const ARMY = require('../ui/army-builder.js');
const CMD_HUB = require('../ui/command-hub.js');
const FAST_ROLLER = require('../ui/fast-roller.js');
const SCOREBOARD = require('../ui/scoreboard.js');

// Wire globals for modules that cross-reference SCTMG_*
globalThis.SCTMG_UNITS = UNITS_MOD;
globalThis.SCTMG_CARDS = CARDS_MOD;
globalThis.SCTMG_RULES = RULES_MOD;
globalThis.SCTMG_MISSIONS_MAPS = MAPS_MOD;
globalThis.SCTMG_COMMUNITY = COMM_MOD;
globalThis.SCTMG_PRICES = PRICES_MOD;
globalThis.SCTMG_MODELS = MODELS_MOD;
globalThis.SCTMG_ENGINE = ENGINE;

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`  ✓ ${name}`);
}

console.log('\n=== StarCraft TMG Visual Dice Arena & Command Center Test Suite ===\n');

// 1. Live Official Data Integrity (sc.starcraft-tmg.com)
test('Synced all 59 official StarCraft TMG units across Terran, Zerg, Protoss', () => {
  assert.ok(UNITS_MOD.OFFICIAL_UNITS.length >= 59, `Expected >= 59 units, got ${UNITS_MOD.OFFICIAL_UNITS.length}`);
  const facs = new Set(UNITS_MOD.OFFICIAL_UNITS.map((u) => u.faction));
  assert.deepEqual([...facs].sort(), ['Protoss', 'Terran', 'Zerg']);
  assert.ok(UNITS_MOD.UNITS_VERSION >= 100);
});

test('Synced all 12 Faction Cards & 47 Tactical Cards + Starter Lists', () => {
  assert.ok(CARDS_MOD.FACTION_CARDS.length >= 12);
  assert.ok(CARDS_MOD.TACTICAL_CARDS.length >= 47);
  assert.ok(CARDS_MOD.STARTER_LISTS.length >= 4);
});

test('Synced Official 15-Part Rulebook & 76-Keyword Glossary', () => {
  assert.ok(RULES_MOD.RULE_SECTIONS.length >= 15);
  assert.ok(RULES_MOD.KEYWORDS_GLOSSARY.length >= 70, `Got ${RULES_MOD.KEYWORDS_GLOSSARY.length} keywords`);
  const terms = new Set(RULES_MOD.KEYWORDS_GLOSSARY.map((k) => k.term.toUpperCase()));
  assert.ok([...terms].some((t) => t.includes('PIERCE')));
  assert.ok([...terms].some((t) => t.includes('SHIELDED')));
  assert.ok([...terms].some((t) => t.includes('TOUGH')));
});

test('Synced Official Missions, Deployments, Maps, Rankings & UNN Changelogs', () => {
  assert.ok(MAPS_MOD.OFFICIAL_MISSIONS.length >= 14);
  assert.ok(MAPS_MOD.OFFICIAL_DEPLOYMENTS.length >= 14);
  assert.ok(MAPS_MOD.BATTLEFIELD_MAPS.length >= 50);
  assert.ok(COMM_MOD.GLOBAL_RANKING.length >= 20);
  assert.ok(COMM_MOD.UNN_CHANGELOGS.length >= 20);
});

// 2. Live ThriftHammer Pricing Integrity
test('Synced all 25 ThriftHammer StarCraft TMG SKUs with full multi-retailer tables', () => {
  assert.ok(PRICES_MOD.CATALOG.length >= 25);
  assert.ok(PRICES_MOD.MATCHED_UNITS >= 30);
  const withRetailers = PRICES_MOD.CATALOG.filter((c) => c.retailers && c.retailers.length > 0);
  assert.equal(withRetailers.length, PRICES_MOD.CATALOG.length, 'Every SKU should have retailer comparison rows');
  const marinePrice = PRICES_MOD.getUnitPrice('marine', 9);
  assert.ok(marinePrice && marinePrice.price > 0 && marinePrice.msrp >= marinePrice.price);
  assert.equal(marinePrice.boxes, 1, '9 Marines fit inside 1 Marine box (9 models/box)');
  const marineDouble = PRICES_MOD.getUnitPrice('marine', 12);
  assert.equal(marineDouble.boxes, 2, '12 Marines require 2 Marine boxes');
});

test('Smart ThriftHammer Starter-Set Bundle Optimizer recommends Starter Set when cheaper', () => {
  const res = PRICES_MOD.calculateArmyCost([
    { unitId: 'jim_raynor', faction: 'Terran', models: 1, minerals: 280 },
    { unitId: 'marine', faction: 'Terran', models: 6, minerals: 170 },
    { unitId: 'marauder', faction: 'Terran', models: 4, minerals: 290 },
    { unitId: 'medic', faction: 'Terran', models: 3, minerals: 120 },
    { unitId: 'goliath', faction: 'Terran', models: 1, minerals: 180 },
  ]);
  assert.ok(res.totalPrice > 140, `Expected single boxes > $140, got $${res.totalPrice}`);
  assert.ok(res.starterRecommendation, 'Should recommend Terran Starter Set');
  assert.ok(res.starterRecommendation.extraSavingsVsSingleBoxes > 30, `Expected > $30 savings, got $${res.starterRecommendation.extraSavingsVsSingleBoxes}`);
  assert.ok(res.bestTotalPrice < res.totalPrice);
});

// 3. Official StarCraft TMG Core Dice & Keyword Rules
test('Target Number clamping strictly enforces [2+, 6+] per Part 3.4', () => {
  assert.equal(ENGINE.clampTN(0), 2);
  assert.equal(ENGINE.clampTN(1), 2);
  assert.equal(ENGINE.clampTN(4), 4);
  assert.equal(ENGINE.clampTN(9), 6);
});

test('PIERCE [TAG] (X) upgrades Damage to X only when target has matching Combat Tag', () => {
  const tank = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'siege_tank');
  const stalker = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'stalker'); // Armoured
  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');   // Light
  const twinCannon = tank.weapons.find((w) => /twin cannon/i.test(w.name));
  assert.ok(twinCannon, 'Siege Tank must have Twin Cannon');

  const ctxVsArmoured = ENGINE.computeWeaponContext(tank, twinCannon, stalker, { distance: 10 });
  const ctxVsLight = ENGINE.computeWeaponContext(tank, twinCannon, marine, { distance: 10 });
  assert.equal(ctxVsArmoured.effDmg, 2, 'Twin Cannon PIERCE Armoured (2) should set DMG=2 vs Stalker');
  assert.equal(ctxVsLight.effDmg, 1, 'Twin Cannon should stay DMG=1 vs Light Marine');
  assert.equal(ctxVsArmoured.surgeMatches, true, 'Twin Cannon Surge Armoured matches Stalker');
  assert.equal(ctxVsLight.surgeMatches, false, 'Twin Cannon Surge Armoured does NOT match Light Marine');
});

test('Protoss SHLD adds to 1st model HP & breaks Shielded status when exceeded', () => {
  const zealot = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'zealot');
  const st0 = ENGINE.createInitialSquadState(zealot, { size: 'small' });
  assert.equal(st0.remainingShield, 3);
  assert.equal(st0.shielded, true);

  // Deal 4 damage: exceeds Shield (3) -> Shielded status lost, 1st model (4 HP + 3 SHLD = 7) still alive with 4 dmg marker
  const out1 = ENGINE.applyDamageToSquad(zealot, st0, 4, 0);
  assert.equal(out1.kills, 0);
  assert.equal(out1.shielded, false);
  assert.equal(out1.shieldBroken, true);
  assert.equal(out1.damageMarker, 4);

  // Deal 3 more damage: total 7 >= 4 HP + 3 SHLD -> kills 1st Zealot cleanly, remainingShield drops to 0!
  const out2 = ENGINE.applyDamageToSquad(zealot, out1, 3, 0);
  assert.equal(out2.kills, 1);
  assert.equal(out2.modelsAlive, st0.modelsMax - 1);
  assert.equal(out2.remainingShield, 0);
  assert.equal(out2.damageMarker, 0);
});

test('CONCENTRATED FIRE (X) caps casualties to X and discards excess damage', () => {
  const zergling = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'zergling');
  const st0 = ENGINE.createInitialSquadState(zergling, { size: 'small', modelsAlive: 6 });
  const out = ENGINE.applyDamageToSquad(zergling, st0, 10, 1);
  assert.equal(out.kills, 1, 'CONCENTRATED FIRE (1) must remove at most 1 model');
  assert.equal(out.modelsAlive, 5);
  assert.equal(out.damageMarker, 0, 'CONCENTRATED FIRE discards leftover damage');
});

test('Dynamic Supply Profile drops immediately as models are slain (Marine 9 -> 6 -> 3)', () => {
  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  assert.equal(ENGINE.getCurrentSupply(marine, 9), 2);
  assert.equal(ENGINE.getCurrentSupply(marine, 6), 1);
  assert.equal(ENGINE.getCurrentSupply(marine, 3), 0);
  assert.equal(ENGINE.getCurrentSupply(marine, 0), 0);
});

test('HIGH GROUND grants Evade vs lower ranged attacks (non-Flying only)', () => {
  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  const raven = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'raven'); // Flying
  const rifle = marine.weapons.find((w) => /c-14/i.test(w.name));
  const kw = ENGINE.parseWeaponKeywords(rifle);

  const groundHG = ENGINE.isEvadeEligible(marine, 'assault', kw, { highGround: false }, { highGround: true });
  const flyingHG = ENGINE.isEvadeEligible(raven, 'assault', kw, { highGround: false }, { highGround: true });
  assert.equal(groundHG.eligible, true);
  assert.equal(flyingHG.eligible, false, 'Flying units never gain High Ground Evade (§7.1.3)');
});

test('LONG RANGE applies -1 Hit modifier beyond base range and enforces max range', () => {
  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  const agg12 = marine.weaponUpgrades.find((w) => /agg-12/i.test(w.name));
  const stalker = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'stalker');
  assert.ok(agg12, 'Marine should have AGG-12 upgrade with LONG RANGE (18")');

  const closeCtx = ENGINE.computeWeaponContext(marine, agg12, stalker, { distance: 12, attackerOpts: { modelsAlive: 6 } });
  const farCtx = ENGINE.computeWeaponContext(marine, agg12, stalker, { distance: 16, attackerOpts: { modelsAlive: 6 } });
  const oobCtx = ENGINE.computeWeaponContext(marine, agg12, stalker, { distance: 20, attackerOpts: { modelsAlive: 6 } });

  assert.equal(closeCtx.eligible, true);
  assert.equal(closeCtx.firingModels, 1, 'AGG-12 has SPECIALIST -> only 1 model fires');
  assert.equal(farCtx.eligible, true);
  assert.equal(farCtx.effHitTN, closeCtx.effHitTN + 1, 'Long Range adds +1 to Hit TN (-1 modifier)');
  assert.equal(oobCtx.eligible, false, 'Beyond 18" is out of range');
});

test('SIEGE MODE gates Shock Cannon vs Twin Cannon cleanly', () => {
  const tank = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'siege_tank');
  const mobileWeapons = ENGINE.getEffectiveWeapons(tank, [], 'assault', { siegeMode: false });
  const siegeWeapons = ENGINE.getEffectiveWeapons(tank, [], 'assault', { siegeMode: true });
  assert.ok(mobileWeapons.some((w) => /twin cannon/i.test(w.name)));
  assert.ok(!mobileWeapons.some((w) => /shock cannon/i.test(w.name)));
  assert.ok(siegeWeapons.some((w) => /shock cannon/i.test(w.name)));
  assert.ok(!siegeWeapons.some((w) => /twin cannon/i.test(w.name)));
});

test('Monte Carlo, Full Duel, Benchmark, Focus Fire, Attrition, ROI & Charge Odds all execute cleanly', () => {
  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  const zergling = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'zergling');
  const zealot = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'zealot');

  const mc = ENGINE.runMonteCarlo(marine, zergling, 'shooting', { distance: 10 }, 2000);
  assert.ok(mc.avgDamage > 4 && mc.avgKills > 3, `Expected Marines to shred Zerglings, got ${mc.avgDamage} dmg`);

  const duel = ENGINE.runFullDuel(marine, zergling, 'duel', { distance: 10 });
  assert.ok(duel.steps.length > 0);
  assert.ok(['A', 'B', 'DRAW'].includes(duel.winner));

  const bench = ENGINE.runTargetBenchmark(marine, 'shooting', { distance: 10 });
  assert.equal(bench.length, 7);

  const ff = ENGINE.runFocusFire([{ unit: marine, opts: {} }, { unit: zealot, opts: {} }], zergling, 'both', {}, 500);
  assert.ok(ff.wipeProb >= 0.8);

  const att = ENGINE.runAttritionForecast(marine, zealot, 'shooting', {}, 3);
  assert.equal(att.length, 3);
  assert.ok(att[2].wipeProb >= att[0].wipeProb);

  const roi = ENGINE.runResourceRoi(marine, zealot, 'shooting', {});
  assert.ok(roi.rows.length >= 8);

  const chStd = ENGINE.computeChargeOdds(4, 8, 'd6');
  const chZealot = ENGINE.computeChargeOdds(4, 8, '2d6-high');
  assert.ok(chZealot.prob > chStd.prob, 'Zealot 2D6-keep-highest must beat standard D6 charge odds');
});

// 4. Army Builder Validation, Seed Codec, Live Sync & QR
test('Army Builder validates Minerals, Gas, Slots, Unique & round-trips Seed Codes', () => {
  const fc = CARDS_MOD.FACTION_CARDS.find((c) => c.faction === 'Terran');
  const army = {
    name: 'Test Raiders',
    faction: 'Terran',
    mineralLimit: 1000,
    gasLimit: 100,
    factionCardId: fc.id,
    tacticalCardIds: [],
    units: [
      { uid: 'u1', unitId: 'marine', size: 'small', upgrades: ['Combat Shield'] },
      { uid: 'u2', unitId: 'jim_raynor', size: 'small', upgrades: [] },
    ],
  };
  const val = ARMY.validateArmy(army);
  assert.ok(val.mineralsSpent > 400);
  assert.ok(val.costSummary && val.costSummary.totalPrice > 0);

  const seed = ARMY.encodeSeed(army);
  assert.ok(seed.startsWith('SC1-'));
  const decoded = ARMY.decodeSeed(seed);
  assert.equal(decoded.name, 'Test Raiders');
  assert.equal(decoded.units.length, 2);
  assert.deepEqual(decoded.units[0].upgrades, ['Combat Shield']);
});

test('All 4 Starter Lists pass strict StarCraft TMG legal mustering validation (Minerals, Gas & 5 Army Slots)', () => {
  for (const st of CARDS_MOD.STARTER_LISTS) {
    const fc = CARDS_MOD.FACTION_CARDS.find((c) => c.faction === st.faction && c.name.toLowerCase() === st.factionCardName.toLowerCase());
    assert.ok(fc, `Missing Faction Card ${st.factionCardName}`);
    const tcIds = st.tacticalCards.map((tn) => {
      const tc = CARDS_MOD.TACTICAL_CARDS.find((c) => c.faction === st.faction && c.name.toLowerCase() === tn.toLowerCase());
      assert.ok(tc, `Missing Tactical Card ${tn} for ${st.name}`);
      return tc.id;
    });
    const units = st.units.map((us, i) => {
      const u = UNITS_MOD.OFFICIAL_UNITS.find((x) => x.name.toLowerCase() === us.name.toLowerCase());
      assert.ok(u, `Missing unit ${us.name} for ${st.name}`);
      return { uid: `u${i}`, unitId: u.id, size: us.size, upgrades: [] };
    });
    const res = ARMY.validateArmy({
      name: st.name,
      faction: st.faction,
      mineralLimit: st.mineralLimit,
      gasLimit: st.gasLimit,
      factionCardId: fc.id,
      tacticalCardIds: tcIds,
      units,
    });
    assert.equal(res.valid, true, `${st.name} failed validation: ${res.errors.join('; ')}`);
  }
});

test('Live Sync MQTT codec, Room Codes & Organised Play Priority Tiebreaker work accurately', () => {
  const code = LIVE_SYNC.generateRoomCode();
  assert.match(code, /^[A-Z0-9]{4}-[A-Z0-9]{2}$/);
  const pub = LIVE_SYNC.mqttPubPkt('sctmg/sb/test', '{"vp":5}');
  const dec = LIVE_SYNC.mqttDecode(pub);
  assert.equal(dec.packets.length, 1);
  assert.equal(dec.packets[0].payload, '{"vp":5}');

  // Priority: Lowest Gas -> Lowest Minerals -> Roll-Off
  assert.equal(LIVE_SYNC.resolvePriority({ gas: 80, minerals: 1000 }, { gas: 100, minerals: 900 }).winner, 'P1');
  assert.equal(LIVE_SYNC.resolvePriority({ gas: 100, minerals: 990 }, { gas: 100, minerals: 970 }).winner, 'P2');
  assert.equal(LIVE_SYNC.resolvePriority({ gas: 100, minerals: 990 }, { gas: 100, minerals: 990 }).winner, 'ROLLOFF');
});

test('Offline ISO QR Code generator renders valid SVG matrix', () => {
  const svg = QR.renderSvg('https://sc.starcraft-tmg.com/?room=KOPR-42', 180);
  assert.ok(svg.startsWith('<svg') && svg.includes('<rect') && svg.endsWith('</svg>'));
});

test('HD-2D portraits use exact unit IDs and valid mode variants, with no substitute art for newly synced units', () => {
  const hashes = new Set();
  // 1. Every bespoke registered sprite in MODEL_META must exist on disk, be 256px tall, and have a unique MD5 hash
  const registeredKeys = Object.keys(MODELS_MOD.MODEL_META);
  assert.equal(registeredKeys.length, UNITS_MOD.OFFICIAL_UNITS.length + 3);
  for (const key of registeredKeys) {
    const meta = MODELS_MOD.MODEL_META[key];
    assert.ok(meta && meta.sprite && meta.baseMm, `Missing model meta / base size for ${key}`);
    const file = new URL(`../${meta.sprite}`, import.meta.url);
    assert.ok(fs.existsSync(file), `Missing HD-2D sprite PNG on disk: ${meta.sprite}`);
    const buf = fs.readFileSync(file);
    assert.ok(buf.length > 5000, `Sprite too small: ${meta.sprite}`);
    assert.equal(buf.readUInt32BE(20), 256, `Sprite ${meta.sprite} height must be 256px`);
    hashes.add(crypto.createHash('md5').update(buf).digest('hex'));
  }
  assert.equal(hashes.size, registeredKeys.length, `Expected ${registeredKeys.length} unique MD5 sprite hashes (0 duplicates), got ${hashes.size}`);

  // The checked-in roster pairs every name with art keyed by its exact unit ID.
  for (const u of UNITS_MOD.OFFICIAL_UNITS) {
    const meta = MODELS_MOD.getModelMeta(u);
    assert.equal(meta.sprite, `assets/sprites/${u.id}.png`, `Wrong portrait for ${u.name}`);
    assert.ok(meta.baseMm, `Missing base size for ${u.name}`);
  }
  // Display variants follow the mode toggles used by the engine.
  assert.equal(MODELS_MOD.getModelMeta({ id: 'siege_tank' }, { siegeMode: true }).sprite, 'assets/sprites/siege_tank_siege_mode.png');
  const infestedSiege = MODELS_MOD.getModelMeta('infested_siege_tank', { siegeMode: true });
  assert.equal(infestedSiege.sprite, 'assets/sprites/infested_siege_tank_siege_mode.png');
  assert.equal(infestedSiege.variantLabel, 'Siege Mode');
  assert.equal(MODELS_MOD.getBundledSpritePath('infested_siege_tank', { siegeMode: true }), `${infestedSiege.sprite}?v=9`);
  for (const id of ['nova_assault_mode', 'raven', 'holo_decoy']) {
    assert.equal(MODELS_MOD.getBundledSpritePath(id), `assets/sprites/${id}.png?v=9`);
  }
  assert.equal(MODELS_MOD.getModelMeta({ id: 'zergling' }, { metabolicBoost: true }).sprite, 'assets/sprites/zergling_speedling.png');
  assert.equal(MODELS_MOD.getModelMeta('zergling', { upgrades: ['Adrenal Glands'] }).sprite, 'assets/sprites/zergling.png');
  assert.equal(MODELS_MOD.getBaseSize('defiler'), '40mm');
  assert.equal(MODELS_MOD.getBaseSize('firebat'), '40mm');

  // A new unit with only stats can still display its estimated base size.
  const futureUnit = { id: 'future_ultralisk', faction: 'Zerg', unitType: 'Elite', stats: { size: 5 }, tags: ['Ground', 'Armoured'] };
  const futureUltra = MODELS_MOD.getModelMeta(futureUnit);
  assert.equal(futureUltra.isFallback, true);
  assert.equal(futureUltra.baseMm, '150mm');
  assert.equal(MODELS_MOD.getSpritePath(futureUnit), null);
  assert.equal(MODELS_MOD.getSpritePath('constructor'), null);
  const futureMuta = MODELS_MOD.getModelMeta({ id: 'future_mutalisk', faction: 'Zerg', unitType: 'Air', stats: { size: 2 }, tags: ['Flying', 'Light'] });
  assert.equal(futureMuta.flying, true);
  assert.ok(futureMuta.baseMm.includes('Flight'));
});

test('Weapon & Ability VFX classifier matches animations to guns, blades, storms, flames & artillery', () => {
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Perdition Flamethrower', phase: 'assault' }, { id: 'firebat', faction: 'Terran' }).kind, 'flamethrower');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Shock Cannon', phase: 'assault' }, { id: 'siege_tank', faction: 'Terran' }).kind, 'artillery_blast');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Psi Blades', phase: 'combat' }, { id: 'zealot', faction: 'Protoss' }).kind, 'psi_blade_melee');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Warp Blade', phase: 'combat' }, { id: 'zeratul', faction: 'Protoss' }).color, '#22c55e');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Psi Blades', phase: 'combat' }, { id: 'alarak', faction: 'Protoss' }).color, '#ef4444');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Psionic Storm', phase: 'assault' }, { id: 'high_templar', faction: 'Protoss' }).kind, 'psionic_storm');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Needle Spines', phase: 'assault' }, { id: 'hydralisk', faction: 'Zerg' }).kind, 'needle_spines');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Acid Saliva', phase: 'assault' }, { id: 'roach', faction: 'Zerg' }).kind, 'acid_spit');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Claws', phase: 'combat' }, { id: 'zergling', faction: 'Zerg' }).kind, 'claw_pounce');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'IMPACT (3) 4+', phase: 'impact' }, { id: 'zealot', faction: 'Protoss' }).kind, 'impact_charge');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'C-14 rifle', phase: 'assault' }, { id: 'marine', faction: 'Terran' }).kind, 'gauss_burst');
});

// 5. Regression Tests for Engine Polish, Multi-Profile Melee, Flying Restrictions, Passive Upgrades & Sub-Faction Rules
test('Artanis multi-profile melee picks ONLY 1 of Strike/Sweep per Part 8.7.3 (and other 58 units never mix phases)', () => {
  const artanis = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'artanis');
  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  const choices = ENGINE.getMultiProfileChoices(artanis, null, {});
  assert.deepEqual(choices, ['Twilight Blades Strike', 'Twilight Blades Sweep']);
  assert.deepEqual(ENGINE.getMultiProfileChoices(marine, null, {}), [], 'Marine must NOT show multi-profile switcher across Assault/Combat');

  const defW = ENGINE.getEffectiveWeapons(artanis, [], 'combat', {});
  assert.equal(defW.length, 1, 'Artanis must attack with only ONE Twilight Blades profile by default');
  assert.equal(defW[0].name, 'Twilight Blades Strike');

  const sweepW = ENGINE.getEffectiveWeapons(artanis, [], 'combat', { selectedPrimaryWeapon: 'Twilight Blades Sweep' });
  assert.equal(sweepW.length, 1);
  assert.equal(sweepW[0].name, 'Twilight Blades Sweep');
});

test('Flying units (Raven / Point Defense Drone) cannot Charge, suffer Impact, or engage in Combat', () => {
  const raven = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'raven');
  const zealot = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'zealot');
  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  assert.equal(ENGINE.isFlyingUnit(raven), true);
  assert.equal(ENGINE.isFlyingUnit(zealot), false);

  const stRaven = ENGINE.createInitialSquadState(raven, { size: 'small' });
  assert.equal(ENGINE.rollImpactHits(zealot, raven, stRaven, {}), null, 'Zealot cannot roll Impact hits against Flying Raven');

  const psiBlade = zealot.weapons.find((w) => w.phase === 'combat');
  const ctx = ENGINE.computeWeaponContext(zealot, psiBlade, raven, {});
  assert.equal(ctx.eligible, false, 'Melee weapon must be ineligible vs Flying unit');

  const meleeDuel = ENGINE.runFullDuel(zealot, raven, 'melee-duel', { distance: 6 });
  assert.equal(meleeDuel.steps.length, 0, 'Melee-only duel involving Flying unit produces 0 melee steps');

  const fullDuel = ENGINE.runFullDuel(marine, raven, 'duel', { distance: 10 });
  assert.ok(fullDuel.steps.every((s) => s.phase === 'assault'), 'Full duel with Flying unit stays strictly in Assault phase');
});

test('Official Passive Ability Upgrades auto-wire into stats, range, surge, precision, anti-evade & impact', () => {
  const marauder = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marauder');
  const roach = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'roach');
  const zergling = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'zergling');
  const adept = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'adept');
  const hydralisk = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'hydralisk');
  const zealot = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'zealot');
  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  const stalker = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'stalker');

  // Marauder Kinetic Foam (+1 HP/model) & Laser Targeting Systems (LONG RANGE 16")
  const mStateBase = ENGINE.createInitialSquadState(marauder, { size: 'small', upgrades: [] });
  const mStateFoam = ENGINE.createInitialSquadState(marauder, { size: 'small', upgrades: ['Kinetic Foam'] });
  assert.equal(mStateFoam.hpPerModel, mStateBase.hpPerModel + 1, 'Kinetic Foam adds +1 HP per Marauder');
  const quadK12 = marauder.weapons.find((w) => /quad k12/i.test(w.name));
  assert.equal(ENGINE.computeWeaponContext(marauder, quadK12, stalker, { distance: 15, attackerOpts: { upgrades: [] } }).eligible, false);
  assert.equal(ENGINE.computeWeaponContext(marauder, quadK12, stalker, { distance: 15, attackerOpts: { upgrades: ['Laser Targeting Systems'] } }).eligible, true);

  // Roach Hydriodic Bile (Surge Light + D3+1 on Acid Saliva)
  const acid = roach.weapons.find((w) => /acid saliva/i.test(w.name));
  const rCtx = ENGINE.computeWeaponContext(roach, acid, marine, { distance: 8, attackerOpts: { upgrades: ['Hydriodic Bile'] } });
  assert.equal(rCtx.surgeMatches, true, 'Hydriodic Bile triggers Surge vs Light Marine');
  assert.equal(rCtx.effSurgeDice, 'D3+1');

  // Zergling Adrenal Glands (PRECISION 2 on Claws)
  const claws = zergling.weapons.find((w) => /claws/i.test(w.name));
  const zCtx = ENGINE.computeWeaponContext(zergling, claws, marine, { attackerOpts: { upgrades: ['Adrenal Glands'] } });
  assert.ok(zCtx.effPrecision >= 2, 'Adrenal Glands grants PRECISION (2)');

  // Adept Guidance (ANTI-EVADE 2 on Glaive Cannon, which natively has ANTI-EVADE 1 -> vs Zergling Evade 4+: 5+ -> 6+)
  const glaive = adept.weapons.find((w) => /glaive cannon/i.test(w.name));
  const aBase = ENGINE.computeWeaponContext(adept, glaive, zergling, { distance: 8, defenderOpts: { highGround: true } });
  const aGuid = ENGINE.computeWeaponContext(adept, glaive, zergling, { distance: 8, attackerOpts: { upgrades: ['Guidance'] }, defenderOpts: { highGround: true } });
  assert.equal(aBase.effEvadeTN, 5, 'Base Glaive Cannon ANTI-EVADE (1) pushes Zergling 4+ Evade to 5+');
  assert.equal(aGuid.effEvadeTN, 6, 'Guidance upgrades Glaive Cannon to ANTI-EVADE (2), pushing Zergling Evade to 6+');

  // Hydralisk Grooved Spines (LONG RANGE 16") & Lurking (Stationary Evade)
  const spines = hydralisk.weapons.find((w) => /needle spines/i.test(w.name));
  assert.equal(ENGINE.computeWeaponContext(hydralisk, spines, marine, { distance: 15, attackerOpts: { upgrades: ['Grooved Spines'] } }).eligible, true);
  const hEv = ENGINE.isEvadeEligible(hydralisk, 'assault', ENGINE.parseWeaponKeywords(glaive), {}, { stationary: true, upgrades: ['Lurking'] });
  assert.equal(hEv.eligible, true, 'Hydralisk Lurking grants Evade when Stationary vs Assault');

  // Zealot My Life for Aiur (+1 IMPACT die/model)
  const zSt = ENGINE.createInitialSquadState(marine, { size: 'small' });
  const impBase = ENGINE.rollImpactHits(zealot, marine, zSt, { attackerOpts: { modelsAlive: 3, upgrades: [] } });
  const impUp = ENGINE.rollImpactHits(zealot, marine, zSt, { attackerOpts: { modelsAlive: 3, upgrades: ['My Life for Aiur'] } });
  assert.equal(impUp.totalDice, impBase.totalDice + 3, 'My Life for Aiur adds +1 IMPACT die per Zealot model');
});

test('Army Builder enforces sub-faction restrictedTo and mutual exclusion (excludes)', () => {
  const novaFc = CARDS_MOD.FACTION_CARDS.find((c) => /nova/i.test(c.name));
  const raynorMarine = UNITS_MOD.OFFICIAL_UNITS.find((u) => Array.isArray(u.restrictedTo) && u.restrictedTo.length > 0 && u.faction === 'Terran');
  assert.ok(novaFc && raynorMarine, 'Need Nova Faction Card and a sub-faction restricted Terran unit');

  const wrongSub = ARMY.validateArmy({
    name: 'Invalid Sub-Faction Test',
    faction: 'Terran',
    mineralLimit: 1000,
    gasLimit: 100,
    factionCardId: novaFc.id,
    tacticalCardIds: [],
    units: [{ uid: 'u1', unitId: raynorMarine.id, size: 'small', upgrades: [] }],
  });
  assert.equal(wrongSub.valid, false);
  assert.ok(wrongSub.errors.some((e) => /requires Faction Card/i.test(e)), `Expected sub-faction error, got: ${wrongSub.errors.join('; ')}`);

  const novaA = UNITS_MOD.OFFICIAL_UNITS.find((u) => Array.isArray(u.excludes) && u.excludes.length > 0);
  assert.ok(novaA, 'Need a unit with mutual exclusion');
  const novaB = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.name.toLowerCase() === novaA.excludes[0].toLowerCase());
  assert.ok(novaB, 'Need excluded counterpart unit');

  const exclRes = ARMY.validateArmy({
    name: 'Mutual Exclusion Test',
    faction: novaA.faction,
    mineralLimit: 1000,
    gasLimit: 100,
    factionCardId: novaFc.id,
    tacticalCardIds: [],
    units: [
      { uid: 'n1', unitId: novaA.id, size: 'small', upgrades: [] },
      { uid: 'n2', unitId: novaB.id, size: 'small', upgrades: [] },
    ],
  });
  assert.equal(exclRes.valid, false);
  assert.ok(exclRes.errors.some((e) => /cannot be fielded in the same army/i.test(e)), `Expected exclusion error, got: ${exclRes.errors.join('; ')}`);
});

test('Crash-free stress audit: all 59 official units run Assault, Combat & Full Duel without throwing', () => {
  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  const stalker = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'stalker');
  for (const u of UNITS_MOD.OFFICIAL_UNITS) {
    const mc = ENGINE.runMonteCarlo(u, stalker, 'both', { distance: 10 }, 200);
    assert.ok(Number.isFinite(mc.avgDamage) && Number.isFinite(mc.avgKills), `NaN Monte Carlo for ${u.id}`);
    const duel = ENGINE.runFullDuel(u, marine, 'duel', { distance: 10 });
    assert.ok(['A', 'B', 'DRAW'].includes(duel.winner), `Invalid duel winner for ${u.id}`);
  }
  assert.equal(typeof ARMY.loadStarterByFaction, 'function', 'Army Builder must expose 1-click loadStarterByFaction for beginners');
});

test('Arena Commander HUD & Dice Console render cleanly without ReferenceError (portraits, shields & narration)', () => {
  const zealot = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'zealot');
  const hydralisk = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'hydralisk');
  const duel = ENGINE.runFullDuel(zealot, hydralisk, 'duel', { distance: 10 });
  ARENA.loadDuel(zealot, hydralisk, duel, { size: 'small', modelsAlive: 3 }, { size: 'small', modelsAlive: 2 }, false);
  const hudMock = { innerHTML: '' };
  const consoleMock = { innerHTML: '' };
  ARENA.renderWoundsHud(hudMock);
  assert.ok(hudMock.innerHTML.includes('hud-portrait-frame'), 'Commander HUD must render miniature portrait medallions');
  assert.ok(hudMock.innerHTML.includes('hud-faction-protoss') && hudMock.innerHTML.includes('hud-faction-zerg'), 'Commander HUD must apply faction styling');
  assert.ok(hudMock.innerHTML.includes('shield-fill'), 'Protoss Commander HUD must render Plasma Shield bar');

  ARENA.advanceStep();
  ARENA.renderDiceConsole(consoleMock);
  assert.ok(consoleMock.innerHTML.includes('dice-plain-narration'), 'Dice Console must render plain-English play-by-play narration');
  assert.ok(consoleMock.innerHTML.includes('TACTICAL FEED'), 'Dice Console must include Adjutant Tactical Feed tag');
});

// 6. v1.2.0 Feature Suite Verification (Active Abilities, Counter Finder, Owned Boxes, Weapon SFX)
test('Active Combat Abilities (CP / BM / PE) parse and modify Hit/RoA/Precision/Crit/Armour/Evade accurately', () => {
  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  const adept = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'adept');
  const zeratul = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'zeratul');
  const raven = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'raven');
  const kerrigan = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'kerrigan');
  const stalker = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'stalker');

  // Marine Stimpack -> PRECISION (3)
  const mAct = ENGINE.getUnitCombatActiveAbilities(marine, []);
  assert.ok(mAct.some((a) => a.name === 'Stimpack'), 'Marine must expose Stimpack active ability');
  const rifle = marine.weapons.find((w) => /c-14/i.test(w.name));
  const mCtx = ENGINE.computeWeaponContext(marine, rifle, stalker, { distance: 10, attackerOpts: { activeAbilities: ['Stimpack'] } });
  assert.equal(mCtx.effPrecision, 3, 'Toggled Marine Stimpack must apply PRECISION (3)');

  // Adept Resonating Glaives upgrade -> BUFF RoA (1)
  const glaive = adept.weapons.find((w) => /glaive/i.test(w.name));
  const aBase = ENGINE.computeWeaponContext(adept, glaive, marine, { distance: 8, attackerOpts: { modelsAlive: 4, upgrades: ['Resonating Glaives'], activeAbilities: [] } });
  const aBuff = ENGINE.computeWeaponContext(adept, glaive, marine, { distance: 8, attackerOpts: { modelsAlive: 4, upgrades: ['Resonating Glaives'], activeAbilities: ['Resonating Glaives'] } });
  assert.equal(aBuff.totalDice, aBase.totalDice + 4, 'Resonating Glaives adds +1 RoA per model (+4 dice for 4 Adepts)');

  // Zeratul Sentenced to Death -> CRITICAL HIT (2) in Melee
  const blade = zeratul.weapons.find((w) => w.phase === 'combat');
  const zBase = ENGINE.computeWeaponContext(zeratul, blade, stalker, { attackerOpts: { activeAbilities: [] } });
  const zBuff = ENGINE.computeWeaponContext(zeratul, blade, stalker, { attackerOpts: { activeAbilities: ['Sentenced to Death'] } });
  assert.equal(zBuff.effCrit, zBase.effCrit + 2, 'Sentenced to Death grants CRITICAL HIT (2) in Melee');

  // Raven Anti-Armour Missile -> DEBUFF Armour (1)
  const rBase = ENGINE.computeWeaponContext(raven, rifle, stalker, { distance: 10, attackerOpts: { activeAbilities: [] } });
  const rDeb = ENGINE.computeWeaponContext(raven, rifle, stalker, { distance: 10, attackerOpts: { activeAbilities: ['Anti-Armour Missile'] } });
  assert.equal(rDeb.effArmorTN, rBase.effArmorTN + 1, 'Anti-Armour Missile worsens target Armour TN by 1');

  // Kerrigan Mutating Carapace -> Evade eligible with +2 bonus
  const kBase = ENGINE.computeWeaponContext(marine, rifle, kerrigan, { distance: 10, defenderOpts: { activeAbilities: [] } });
  const kBuf = ENGINE.computeWeaponContext(marine, rifle, kerrigan, { distance: 10, defenderOpts: { activeAbilities: ['Mutating Carapace'] } });
  assert.equal(kBase.evadeEligible, false);
  assert.equal(kBuf.evadeEligible, true, 'Mutating Carapace grants Evade');
  assert.equal(kBuf.effEvadeTN, ENGINE.clampTN(kerrigan.stats.evade - 2), 'Mutating Carapace +2 Evade improves Kerrigan Evade TN by 2 (6+ -> 4+)');
});

test('Best Counters Finder ranks top faction counters by Damage per 100 Minerals', () => {
  const immortal = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'immortal');
  const terranUnits = UNITS_MOD.OFFICIAL_UNITS.filter((u) => u.faction === 'Terran');
  const counters = ENGINE.findBestCounters(immortal, terranUnits, 'both', { distance: 10 }, 5);
  assert.equal(counters.length, 5, 'Should return top 5 Terran counters vs Immortal');
  assert.ok(counters[0].dmgPer100Min >= counters[1].dmgPer100Min, 'Counters must be sorted descending by Damage/100 Min');
  assert.ok(counters[0].avgDamage > 0);
});

test('Owned Boxes Collection deducts owned Starter Set contents down to $0.00 remaining cost', () => {
  const entries = [
    { unitId: 'jim_raynor', faction: 'Terran', models: 1, minerals: 280 },
    { unitId: 'marine', faction: 'Terran', models: 6, minerals: 170 },
    { unitId: 'marauder', faction: 'Terran', models: 4, minerals: 290 },
    { unitId: 'medic', faction: 'Terran', models: 3, minerals: 120 },
    { unitId: 'goliath', faction: 'Terran', models: 1, minerals: 180 },
  ];
  const withOwned = PRICES_MOD.calculateArmyCost(entries, { 'starcraft-terran-starter-set': 1 });
  assert.equal(withOwned.ownedBoxesTotal, 1);
  assert.equal(withOwned.remainingPrice, 0, 'Owning Terran Starter Set covers all 5 starter units ($0 remaining)');
  assert.equal(withOwned.remainingBoxes, 0);
  assert.ok(withOwned.boxBreakdown.every((b) => b.fullyOwned), 'Every box row should be marked fullyOwned');

  // Add Siege Tank -> only Siege Tank remains to buy!
  const withTank = PRICES_MOD.calculateArmyCost(
    [...entries, { unitId: 'siege_tank', faction: 'Terran', models: 1, minerals: 240 }],
    { 'starcraft-terran-starter-set': 1 }
  );
  assert.equal(withTank.remainingBoxes, 1, 'Only 1 Siege Tank box remains unowned');
  assert.ok(withTank.remainingPrice > 50 && withTank.remainingPrice < 80);
});

test('Weapon-matched procedural SFX exposes playWeaponVfx & playWarpIn safely', () => {
  assert.equal(typeof SFX.playWeaponVfx, 'function');
  assert.equal(typeof SFX.playWarpIn, 'function');
  // Calling without window/AudioContext in Node must be a clean no-op
  SFX.playWeaponVfx('psi_blade_melee', 'Protoss', 'combat');
  SFX.playWeaponVfx('artillery_blast', 'Terran', 'assault');
  SFX.playWarpIn();
});

// 7. v1.3.0 Verification (Army vs Army Clash Simulator, Base Size Registry & 59-Card Vault)
test('Army vs Army Skirmish Clash Simulator runs Terran Starter vs Zerg Starter cleanly', () => {
  const mkRoster = (starterId) => {
    const st = CARDS_MOD.STARTER_LISTS.find((s) => s.id === starterId);
    assert.ok(st, `Missing starter ${starterId}`);
    return st.units.map((us) => {
      const u = UNITS_MOD.OFFICIAL_UNITS.find((x) => x.name.toLowerCase() === us.name.toLowerCase());
      const tier = (us.size === 'large' && u.large) ? u.large : u.small;
      return { unit: u, opts: { size: us.size, modelsAlive: tier.models, upgrades: [] } };
    });
  };
  const res = ENGINE.runArmyClash(mkRoster('terran-starter-1000'), mkRoster('zerg-starter-1000'), { distance: 10 }, 120);
  assert.equal(res.trials, 120);
  assert.ok(Math.abs((res.winRateA + res.winRateB + res.drawRate) - 1) < 0.02, 'Win/Loss/Draw probabilities must sum to ~1');
  assert.ok(res.mvpA && res.mvpA.avgDamage > 0, 'Must compute MVP unit for Army A');
  assert.ok(res.mvpB && res.mvpB.avgDamage > 0, 'Must compute MVP unit for Army B');
  assert.equal(res.perUnitA.length, 5);
  assert.equal(res.perUnitB.length, 5);
});

test('Base Size Guide covers official units across Archon Studio base sizes & Card Vault stays future-proof', () => {
  const baseSizes = new Set(UNITS_MOD.OFFICIAL_UNITS.map((u) => MODELS_MOD.getBaseSize(u)));
  assert.ok(baseSizes.has('32mm') && baseSizes.has('40mm') && baseSizes.has('80mm') && baseSizes.has('150mm') && baseSizes.has('40×100mm Oval'));
  assert.ok(CARDS_MOD.FACTION_CARDS.length + CARDS_MOD.TACTICAL_CARDS.length >= 59, 'Card Vault contains >= 59 official cards');
});

// 8. v1.5.0 Verification (Kill-Curve, Card Buffs, 2v1/3v1 Focus Fire, Range Profile, Budget Builder, SFX Alerts & Analytics)
test('Official Faction & Tactical Card Combat Buffs parse and modify combat math accurately', () => {
  globalThis.SCTMG_CARDS = CARDS_MOD;
  const tCards = ENGINE.getCombatCardBoosts('Terran', CARDS_MOD);
  const pCards = ENGINE.getCombatCardBoosts('Protoss', CARDS_MOD);
  const zCards = ENGINE.getCombatCardBoosts('Zerg', CARDS_MOD);
  assert.ok(tCards.length >= 6 && pCards.length >= 6 && zCards.length >= 6, 'Each race must have >= 6 combat card boosts');

  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  const stalker = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'stalker');
  const c14 = marine.weapons[0];
  const baseCtx = ENGINE.computeWeaponContext(marine, c14, stalker, { distance: 10, attackerOpts: { modelsAlive: 6 }, defenderOpts: { modelsAlive: 2 } });
  const buffedCtx = ENGINE.computeWeaponContext(marine, c14, stalker, {
    distance: 10,
    attackerOpts: { modelsAlive: 6, cardBoosts: ['nova_covert_ops::Mark for Death'] },
    defenderOpts: { modelsAlive: 2, cardBoosts: ['forge::Ground Armor', 'power_field::Guardian Shell'] },
  });
  assert.ok(buffedCtx.effCrit >= baseCtx.effCrit + 1, 'Mark for Death must add CRITICAL HIT (1)');
  assert.ok(buffedCtx.effPrecision >= 1, 'Mark for Death must add PRECISION (1)');
  assert.ok(buffedCtx.effTough >= 1, 'Forge Ground Armor must add TOUGH (1)');
  assert.ok(buffedCtx.effDodge >= 2, 'Power Field Guardian Shell must add DODGE (2)');

  // Verify Daelaam Dae'Uhl damage reduction (min 1)
  const dState = ENGINE.createInitialSquadState(stalker, { size: 'small', cardBoosts: ['daelaam::Dae’Uhl'] });
  assert.equal(dState.dmgReduction, 2);
  assert.equal(dState.dmgReductionMin1, true);
  const res = ENGINE.applyDamageToSquad(stalker, dState, 2, 0);
  assert.equal(res.damageDealt, 1, 'Dae\'Uhl reduces damage by 2 to a minimum of 1');
});

test('Kill-Curve Probability Histogram & Range/Terrain Breakpoints compute cleanly', () => {
  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  const stalker = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'stalker');
  const kc = ENGINE.computeKillCurve(marine, stalker, 'assault', {
    distance: 10, attackerOpts: { size: 'small', modelsAlive: 6 }, defenderOpts: { size: 'small', modelsAlive: 2 },
  }, 500);
  assert.equal(kc.maxModels, 2);
  assert.equal(kc.bins.length, 3);
  const sumPct = kc.bins.reduce((a, b) => a + b.probPct, 0);
  assert.ok(Math.abs(sumPct - 100) < 1.5, `Kill-curve probabilities must sum to ~100%, got ${sumPct}`);
  assert.ok(kc.pShieldBreakPct != null && kc.pShieldBreakPct >= 0 && kc.pShieldBreakPct <= 100);
  assert.equal(kc.breakpoints.length, 5, 'Must compute 5 tactical range/terrain breakpoints');
});

test('Multi-Squad Focus Fire (2v1 / 3v1) tracks per-squad contribution, combined wipe % & overkill waste', () => {
  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  const siege = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'siege_tank');
  const immortal = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'immortal');
  const ff = ENGINE.runMultiSquadFocusFire([
    { unit: marine, mode: 'assault', opts: { size: 'small', modelsAlive: 6 } },
    { unit: siege, mode: 'assault', opts: { size: 'small', modelsAlive: 1, siegeMode: true } },
  ], immortal, { size: 'small', modelsAlive: 1 }, { distance: 10 }, 500);
  assert.equal(ff.perSquad.length, 2);
  assert.ok(ff.avgTotalDamage > 0 && ff.avgEffectiveDamage <= ff.avgTotalDamage);
  assert.ok(ff.avgOverkill >= 0);
  assert.ok(ff.shieldBreakProbPct != null);
  const shareSum = ff.perSquad.reduce((a, b) => a + b.sharePct, 0);
  assert.ok(Math.abs(shareSum - 100) < 1.5, `Per-squad share must sum to ~100%, got ${shareSum}`);
});

test('Unit Range Profile returns accurate tabletop tape-measure brackets', () => {
  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  const rp = ENGINE.getUnitRangeProfile(marine, {});
  assert.ok(rp.hasRanged && rp.baseRange >= 8 && rp.longRange >= rp.baseRange && rp.chargeMax > rp.speed);
});

test('ThriftHammer Smart Budget Builder builds optimal under-budget shopping cart & respects Owned Boxes', () => {
  const plan150 = ARMY.buildBudgetShoppingPlan('Terran', 150, {});
  assert.ok(plan150 && plan150.spentUsd <= 150, 'Spent USD must stay within $150 budget');
  assert.ok(plan150.boxesToBuy.some((b) => b.slug === 'starcraft-terran-starter-set'), 'Should include Terran Starter Set inside $150 budget');
  assert.ok(plan150.totalMinerals >= 900, `Expected >=900 playable Minerals, got ${plan150.totalMinerals}`);

  // When Starter Set is already owned, $150 budget should buy expansion boxes instead of another Starter Set!
  const planOwned = ARMY.buildBudgetShoppingPlan('Terran', 150, { 'starcraft-terran-starter-set': 1 });
  assert.ok(!planOwned.boxesToBuy.some((b) => b.slug === 'starcraft-terran-starter-set'), 'Must NOT re-buy owned Starter Set');
  assert.ok(planOwned.totalMinerals > plan150.totalMinerals, 'Owned Starter + $150 expansions should yield larger playable army');
});

test('Faction Tactical Alert SFX & Scoreboard Career Analytics compute cleanly', () => {
  assert.equal(typeof SFX.playTacticalAlert, 'function');
  SFX.playTacticalAlert('Terran', 'supply_drop');
  SFX.playTacticalAlert('Protoss', 'shield_break');
  SFX.playTacticalAlert('Zerg', 'unit_wiped');

  const SCOREBOARD = require('../ui/scoreboard.js');
  const stats = SCOREBOARD.computeCareerAnalytics([
    { p1Faction: 'Terran', p1Vp: 14, p2Vp: 9, result: 'Victory', mvpUnit: 'Siege Tank' },
    { p1Faction: 'Terran', p1Vp: 12, p2Vp: 10, result: 'Victory', mvpUnit: 'Siege Tank' },
    { p1Faction: 'Zerg', p1Vp: 7, p2Vp: 13, result: 'Defeat', mvpUnit: 'Zergling' },
  ]);
  assert.equal(stats.total, 3);
  assert.equal(stats.wins, 2);
  assert.equal(stats.winRatePct, 67);
  assert.equal(stats.topMvps[0].name, 'Siege Tank');
  assert.equal(stats.topMvps[0].count, 2);
});

test('Beginner Academy (How to Play) exposes all 9 chapters (incl. Judge Quiz), 18 plain-English keywords, 10 rookie mistakes & renders cleanly', () => {
  const HTP = require('../ui/how-to-play.js');
  assert.equal(HTP.TABS.length, 9, 'Beginner Academy must provide all 9 guided chapters including Judge Quiz');
  assert.equal(HTP.TOP_KEYWORDS.length, 18, 'Must explain top 18 essential keywords in plain English');
  assert.ok(HTP.ROOKIE_MISTAKES.length >= 10, 'Must cover top 10 rookie mistakes');
  assert.equal(HTP.JUDGE_QUIZ.length, 10, 'Tabletop Judge Quiz must include 10 official scenario questions');
  for (const q of HTP.JUDGE_QUIZ) {
    assert.ok(q.q && q.ruleRef && q.explain, 'Each quiz question needs prompt, rule citation, and explanation');
    assert.equal(q.options.length, 4, 'Each quiz question must offer 4 choices');
    assert.ok(q.answerIdx >= 0 && q.answerIdx < 4, 'answerIdx must be 0..3');
  }
  const stubEl = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
  for (const t of HTP.TABS) {
    HTP.renderInto(stubEl, t.id, {});
    assert.ok(stubEl.innerHTML.length > 400, `Chapter ${t.id} must render substantial beginner content`);
  }
  HTP.renderInto(stubEl, 'setup', {});
  assert.ok(stubEl.innerHTML.includes('<svg') && stubEl.innerHTML.includes('M5'), 'Setup chapter must include SVG tabletop map');
  HTP.renderInto(stubEl, 'terrain', {});
  assert.ok(stubEl.innerHTML.includes('<svg') && stubEl.innerHTML.includes('HIGH GROUND'), 'Terrain chapter must include 2D LoS SVG diagram');
  HTP.renderInto(stubEl, 'quiz', {});
  assert.ok(stubEl.innerHTML.includes('Tabletop Judge') && stubEl.innerHTML.includes('Q10'), 'Quiz chapter must render all 10 Judge Quiz cards');
});

// 9. v2.0.0 Full Suite Verification (Live Sync Multi-Collection, Card Hand/Statuses, 2D LoS, List Doctor, Magnets, Solo Skirmish AI, Swiss Tournament, Profile Transfer)
test('Live Feed normalizes official Cards, Rulebook Sections & detects Weapon stat diffs', () => {
  const LIVE_FEED = require('../ui/live-feed.js');
  const normCard = LIVE_FEED.normalizeLiveCard({
    _id: 'test_card', name: 'Orbital Strike', faction: 'Terran', isFactionCard: false, cost: 30, resource: 1,
    slots: { Elite: 2 }, boosts: [{ name: 'Drop Pod', description: '<p>Deploy anywhere</p>' }],
  });
  assert.equal(normCard.name, 'Orbital Strike');
  assert.equal(normCard.cost, 30);
  assert.equal(normCard.slots.Elite, 2);
  assert.equal(normCard.boosts[0].description, 'Deploy anywhere');

  const normRule = LIVE_FEED.normalizeLiveRuleSection({
    _id: 'part_16', order: 16, title: 'Part 16: Errata',
    items: [{ title: '16.1 Update', text: '<b>Updated</b> rule', subItems: [] }],
  });
  assert.equal(normRule.order, 16);
  assert.equal(normRule.items[0].text, 'Updated rule');

  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  const buffedMarine = JSON.parse(JSON.stringify(marine));
  buffedMarine.weapons[0].dmg = 2;
  const diffs = LIVE_FEED.computeDiffs([marine], [buffedMarine]);
  assert.equal(diffs.length, 1);
  assert.ok(diffs[0].summary.includes('D2'), `Expected weapon DMG diff, got: ${diffs[0].summary}`);
});

test('Scoreboard refreshRoundCardsAndStatuses flips exhausted cards Ready & resets deployed units Stationary', () => {
  const SCOREBOARD = require('../ui/scoreboard.js');
  const st = {
    p1: {
      cards: [{ id: 'c1', name: 'Raiders', exhausted: true }],
      rosterUnits: [{ uid: 'u1', status: 'deployed', statuses: { stationary: false, hidden: true } }],
    },
    p2: {
      cards: [{ id: 'c2', name: 'Swarm', exhausted: true }],
      rosterUnits: [{ uid: 'u2', status: 'reserves', statuses: { stationary: false } }],
    },
  };
  SCOREBOARD.refreshRoundCardsAndStatuses(st);
  assert.equal(st.p1.cards[0].exhausted, false);
  assert.equal(st.p2.cards[0].exhausted, false);
  assert.equal(st.p1.rosterUnits[0].statuses.stationary, true, 'Deployed unit resets Stationary at start of new Round');
  assert.equal(st.p1.rosterUnits[0].statuses.hidden, true, 'Other status tokens remain intact');
});

test('Interactive 2D Line-of-Sight & Cover Evaluator verifies Part 7.1 Full Cover, Direct Cover, High Ground Evade & Flying', () => {
  const TMAP = require('../ui/tactical-map.js');
  const wallS2 = { id: 'w1', kind: 'blocking', label: 'Wall (S2)', x: 18, y: 18, w: 6, h: 4, rot: 0 };
  const cliffS3 = { id: 'hg1', kind: 'highground', label: 'High Ground (S3)', x: 27, y: 8, w: 10, h: 6, rot: 0 };

  // 1. Full Cover: two Size 2 ground units with Size 2 wall between -> BLOCKED
  const fullCov = TMAP.evaluate2dLos({ x: 10, y: 18, size: 2, flying: false }, { x: 26, y: 18, size: 2, flying: false }, [wallS2]);
  assert.equal(fullCov.blocked, true);
  assert.equal(fullCov.reason, 'FULL_COVER');

  // 2. Flying unit ignores Full Cover wall -> VISIBLE
  const flyVis = TMAP.evaluate2dLos({ x: 10, y: 18, size: 2, flying: true }, { x: 26, y: 18, size: 2, flying: false }, [wallS2]);
  assert.equal(flyVis.visible, true);
  assert.equal(flyVis.flyingIgnoredTerrain, true);

  // 3. Direct Cover: Size 3 unit shoots Size 2 target within 1" of Size 2 wall -> BLOCKED (Direct Cover)
  const dirCov = TMAP.evaluate2dLos({ x: 10, y: 18, size: 3, flying: false }, { x: 21.6, y: 18, size: 2, flying: false }, [wallS2]);
  assert.equal(dirCov.blocked, true);
  assert.equal(dirCov.reason, 'DIRECT_COVER');

  // 4. High Ground Evade: Ground target standing on Size 3 High Ground shot from low ground -> VISIBLE + HIGH GROUND EVADE
  const hgRes = TMAP.evaluate2dLos({ x: 16, y: 18, size: 2, flying: false }, { x: 27, y: 8, size: 2, flying: false }, [cliffS3]);
  assert.equal(hgRes.visible, true);
  assert.equal(hgRes.targetHighGroundEvade, true);
  assert.equal(hgRes.effSizeB, 5, 'Size 2 model on Size 3 cliff has Effective Size 5');
});

test('Army List Doctor & 5x2mm Magnet Calculator diagnose gaps and count Archon Studio magnets accurately', () => {
  const weakArmy = {
    name: 'All Marines Test',
    faction: 'Terran',
    mineralLimit: 1000,
    gasLimit: 100,
    factionCardId: CARDS_MOD.FACTION_CARDS.find((c) => c.faction === 'Terran').id,
    tacticalCardIds: [],
    units: [
      { uid: 'a1', unitId: 'marine', size: 'small', upgrades: [] },
      { uid: 'a2', unitId: 'siege_tank', size: 'small', upgrades: [] },
    ],
  };
  const doc = ARMY.analyzeArmyWeaknesses(weakArmy);
  assert.ok(doc.score >= 0 && doc.score <= 100 && ['S', 'A', 'B', 'C', 'D'].includes(doc.grade));
  assert.ok(doc.alerts.some((a) => /Unspent Minerals/i.test(a.title)), 'Should flag unspent Minerals');

  const mag = ARMY.calculateBaseAndMagnetList(weakArmy);
  // 6 Marines (32mm = 1 magnet each -> 6) + 1 Siege Tank (150mm = 4 magnets) = 10 total 5x2mm magnets!
  assert.equal(mag.totalModels, 7);
  assert.equal(mag.totalMagnets, 10, '6x 32mm (1) + 1x 150mm (4) = 10 magnets');
  assert.ok(ARMY.PAINT_RECIPES.length >= 6);
});

test('Solo Tabletop Skirmish Sandbox deploys squads, runs AI turn & scores Sticky Mission Markers', () => {
  const SKIRMISH = require('../ui/skirmish-sandbox.js');
  const st = SKIRMISH.createMatchState('Terran', 'Zerg');
  assert.equal(st.round, 1);
  assert.equal(st.squads.length, 6);
  // Deploy Player 1's first squad onto M1
  const p1First = st.squads.find((s) => s.side === 'P1');
  assert.equal(SKIRMISH.deploySquad(st, p1First, 9, 9), true);
  // Run AI turn -> AI deploys, moves, and round scores Sticky Markers
  SKIRMISH.stepAiTurn(st);
  assert.equal(st.round, 2, 'Should advance to Round 2 after AI turn');
  assert.ok(st.squads.some((s) => s.side === 'AI' && s.status === 'deployed'), 'AI must deploy squads from Reserves');
  assert.ok(st.p1Vp >= 1, 'Player holding M1 at end of Round 1 must score at least 1 VP');

  // Verify Solo Skirmish attack logs numeric DMG/slain (never undefined!) and applies outcome cleanly
  const aiFirst = st.squads.find((s) => s.side === 'AI' && s.status === 'deployed');
  assert.ok(aiFirst, 'AI must have a deployed squad');
  p1First.x = aiFirst.x - 8;
  p1First.y = aiFirst.y;
  p1First.attacked = false;
  const atkRes = SKIRMISH.executeSquadAttack(st, p1First, aiFirst);
  assert.ok(atkRes && Number.isFinite(atkRes.damageDealt) && Number.isFinite(atkRes.modelsSlain), 'Skirmish attack must return finite damageDealt & modelsSlain');
  assert.ok(!st.log[0].includes('undefined'), `Skirmish combat log must never contain undefined: ${st.log[0]}`);
});

test('v2.2.0 Regressions: Map Editor clamps LoS/pieces on mode shrink, Swiss Table 1 stays first & Owned Boxes keeps Min/$ > 0', () => {
  const TMAP = require('../ui/tactical-map.js');
  const clamped = TMAP.clampEntitiesToBoard('Skirmish', {
    mode: 'Skirmish',
    losA: { x: 10, y: 18 },
    losB: { x: 51, y: 18 },
    pieces: [{ id: 'm2', x: 48, y: 30, w: 2, h: 2 }],
  });
  assert.ok(clamped.losB.x <= 34.5 && clamped.pieces[0].x <= 34.5, 'Skirmish 36x36 must clamp all LoS tokens & pieces inside board');

  const TOURNEY = require('../ui/tournament.js');
  const p4 = [
    { id: 'a', name: 'A', faction: 'Terran' },
    { id: 'b', name: 'B', faction: 'Zerg' },
    { id: 'c', name: 'C', faction: 'Protoss' },
    { id: 'd', name: 'D', faction: 'Terran' },
  ];
  const r1 = TOURNEY.generateSwissPairings(p4, []);
  assert.equal(r1[0].p1Id, 'a', 'Table 1 must stay first in Swiss pairings (ascending order)');

  const ownedCost = PRICES_MOD.calculateArmyCost([
    { unitId: 'jim_raynor', faction: 'Terran', models: 1, minerals: 280 },
    { unitId: 'marine', faction: 'Terran', models: 6, minerals: 170 },
  ], { 'starcraft-terran-starter-set': 1 });
  assert.equal(ownedCost.remainingPrice, 0);
  assert.ok(ownedCost.mineralsPerDollar > 0, 'Value efficiency Min/$ must remain > 0 even when 100% owned');
});

test('Swiss Tournament Runner generates zero-rematch pairings, handles odd-player Bye & computes Standings', () => {
  const TOURNEY = require('../ui/tournament.js');
  const players = [
    { id: 'p1', name: 'Raynor', faction: 'Terran' },
    { id: 'p2', name: 'Kerrigan', faction: 'Zerg' },
    { id: 'p3', name: 'Artanis', faction: 'Protoss' },
    { id: 'p4', name: 'Nova', faction: 'Terran' },
    { id: 'p5', name: 'Zagara', faction: 'Zerg' },
  ];
  const r1 = TOURNEY.generateSwissPairings(players, []);
  assert.equal(r1.length, 3, '5 players should generate 2 matches + 1 Bye');
  assert.equal(r1.filter((m) => m.isBye).length, 1);
  // Complete Round 1
  for (const m of r1) { if (!m.isBye) { m.vp1 = 12; m.vp2 = 6; m.completed = true; } }
  const rounds = [{ roundNum: 1, matches: r1 }];
  const r2 = TOURNEY.generateSwissPairings(players, rounds);
  // Verify zero rematches vs Round 1!
  const r1Pairs = new Set(r1.filter((m) => !m.isBye).flatMap((m) => [`${m.p1Id}|${m.p2Id}`, `${m.p2Id}|${m.p1Id}`]));
  for (const m of r2) {
    if (!m.isBye) assert.ok(!r1Pairs.has(`${m.p1Id}|${m.p2Id}`), 'Round 2 Swiss pairings must avoid Round 1 rematches');
  }
  const standings = TOURNEY.computeStandings(players, rounds);
  assert.equal(standings.length, 5);
  assert.equal(standings[0].points, 3);
});

test('Full Profile Backup & PC-to-Phone Transfer Code round-trips all sctmg_* stores cleanly', () => {
  const BACKUP = require('../ui/app.js');
  const makeMockStore = (init) => {
    const m = new Map(Object.entries(init || {}));
    return {
      get length() { return m.size; },
      key(i) { return Array.from(m.keys())[i] || null; },
      getItem(k) { return m.has(k) ? m.get(k) : null; },
      setItem(k, v) { m.set(k, String(v)); },
    };
  };
  const srcStore = makeMockStore({
    sctmg_saved_armies_v1: '[{"id":"a1","name":"Raiders"}]',
    sctmg_owned_boxes_v1: '{"starcraft-terran-starter-set":1}',
    sctmg_theme_v1: 'oled',
    sctmg_custom_photos_v1: '{"marine":"data:image/jpeg;base64,HUGE"}',
    unrelated_key: 'ignore-me',
  });
  const compactDump = BACKUP.exportProfileBackup(srcStore, { excludePhotos: true });
  assert.equal(compactDump.keyCount, 3, 'Compact transfer code excludes photos & unrelated keys');
  const code = BACKUP.encodeTransferCode(compactDump);
  assert.ok(code.startsWith('SCTMG-BK1-'));

  const dstStore = makeMockStore({});
  const imp = BACKUP.importProfileBackup(code, dstStore);
  assert.equal(imp.ok, true);
  assert.equal(imp.restoredKeys, 3);
  assert.equal(dstStore.getItem('sctmg_theme_v1'), 'oled');
  assert.equal(dstStore.getItem('unrelated_key'), null);
});

// 10. v3.0.0 Full Suite Verification (Voice Pack Importer, Custom Army Skirmish + Abilities + AI Diff, Map Templates, Upgrade Optimizer, 12-Threat Matrix, Cart Splitter, Token Pack)
test('Race Voice Announcer exposes 3-race personas, 6 tactical events & auto-matches imported StarCraft audio filenames', () => {
  assert.equal(SFX.VOICE_EVENTS.length, 6);
  assert.ok(SFX.VOICE_LINES.Terran && SFX.VOICE_LINES.Zerg && SFX.VOICE_LINES.Protoss);
  assert.equal(SFX.matchFilenameToSlot('Protoss_Additional_Pylons.mp3').slot, 'Protoss::over_supply');
  assert.equal(SFX.matchFilenameToSlot('Zerg_Overlords_Spawn.ogg').slot, 'Zerg::over_supply');
  assert.equal(SFX.matchFilenameToSlot('Terran_Adjutant_Victory.wav').slot, 'Terran::victory');
  SFX.setVoiceEnabled(true);
  assert.equal(SFX.isVoiceEnabled(), true);
  SFX.setPreferredVoice('Protoss', 'Test Voice');
  assert.equal(SFX.getPreferredVoice('Protoss'), 'Test Voice');
  SFX.setPreferredVoice('Protoss', '');
  SFX.playRaceCommIntro('Terran');
  SFX.playRaceCommIntro('Zerg');
  SFX.playRaceCommIntro('Protoss');
  SFX.playRaceCommOutro('Terran');
  assert.equal(typeof SFX.canRecordAudio, 'function');
  assert.equal(typeof SFX.startRecordingSlot, 'function');
  SFX.speakRaceVoice('Terran', 'battle_start', true);
  SFX.setVoiceEnabled(false);
});

test('Solo Skirmish imports Custom Army lists, supports Brutal AI & activates signature squad abilities', () => {
  const SKIRMISH = require('../ui/skirmish-sandbox.js');
  const customArmy = {
    name: 'Siege Push',
    faction: 'Terran',
    units: [
      { uid: 'c1', unitId: 'siege_tank', size: 'small', upgrades: [] },
      { uid: 'c2', unitId: 'marine', size: 'large', upgrades: ['Stimpack'] },
      { uid: 'c3', unitId: 'marauder', size: 'small', upgrades: [] },
      { uid: 'c4', unitId: 'jim_raynor', size: 'small', upgrades: [] },
    ],
  };
  const st = SKIRMISH.createMatchFromArmy(customArmy, 'Protoss', 'brutal');
  assert.equal(st.difficulty, 'brutal');
  assert.equal(st.squads.filter((s) => s.side === 'P1').length, 4);
  const tank = st.squads.find((s) => s.unitId === 'siege_tank');
  SKIRMISH.deploySquad(st, tank, 4, 18);
  const abRes = SKIRMISH.useSquadAbility(st, tank);
  assert.equal(abRes.ok, true);
  assert.equal(tank.siegeMode, true, 'Siege Tank ability toggles Siege Mode & extends range to 24"');
  assert.equal(tank.maxRange, 24);
  SKIRMISH.stepAiTurn(st);
  assert.equal(st.round, 2);
});

test('Map Editor True-Scale Blast (BT) & Flamer (FT) Template Hit Counters compute exact bases touched', () => {
  const TMAP = require('../ui/tactical-map.js');
  const placed = [
    { id: 'u1', kind: 'unit', x: 20, y: 18, radiusIn: 0.63 },
    { id: 'u2', kind: 'unit', x: 21.5, y: 18.5, radiusIn: 0.63 },
    { id: 'u3', kind: 'unit', x: 30, y: 18, radiusIn: 0.63 },
  ];
  const bt = TMAP.countUnitsInBlastTemplate({ x: 20.5, y: 18, radius: 2.0 }, placed);
  assert.equal(bt.count, 2, 'Blast template radius 2" hits 2 clustered Marines and misses distant 3rd');

  const ft = TMAP.countUnitsInFlamerTemplate({ x: 15, y: 18, length: 8.0, halfAngleDeg: 20, rot: 0 }, placed);
  assert.equal(ft.count, 2, '8" Flamer cone aimed east hits both Marines at x=20..21.5 and misses x=30');
});

test('Smart Upgrade Optimizer, 12-Threat Tournament Matchup Matrix, Cheapest-Store Cart Splitter & Token Print Pack', () => {
  const army = {
    name: 'Optimizer Test',
    faction: 'Terran',
    mineralLimit: 1000,
    gasLimit: 100,
    factionCardId: CARDS_MOD.FACTION_CARDS.find((c) => c.faction === 'Terran').id,
    tacticalCardIds: [],
    units: [
      { uid: 'r1', unitId: 'marine', size: 'small', upgrades: [] },
      { uid: 'r2', unitId: 'marauder', size: 'small', upgrades: [] },
      { uid: 'r3', unitId: 'siege_tank', size: 'small', upgrades: [] },
    ],
  };
  const val = ARMY.validateArmy(army);
  const opt = ARMY.optimizeSpareMinerals(army, val);
  assert.ok(opt.spareMinerals > 100 && opt.recommendations.length >= 1, 'Optimizer must recommend affordable card upgrades');
  assert.ok(opt.recommendations.every((r) => r.cost <= opt.spareMinerals), 'All upgrade recs must fit spare Minerals');

  const mtx = ARMY.computeMetaMatchupMatrix(army);
  assert.equal(mtx.threats.length, 12, 'Tournament Matchup Matrix must test all 12 Terran/Zerg/Protoss staples');
  assert.equal(mtx.rows.length, 3);
  assert.equal(mtx.byFaction.length, 3);

  const cart = PRICES_MOD.calculateStoreCartComparison(val.costSummary.boxBreakdown);
  assert.ok(cart.boxesNeeded >= 3 && cart.splitLowestTotal > 0 && cart.stores.length >= 1, 'Cart splitter must compare US retailers');

  const tokHtml = ARMY.renderTokenCheatSheetPack();
  assert.ok(tokHtml.includes('STATIONARY') && tokHtml.includes('MARKER M5') && tokHtml.includes('Four Official Round Phases'));
});

// 11. v3.2.0 Verification (2v2 Team Battle Scoreboard & Shareable 1200x630 Battle Odds PNG Card Spec)
test('Scoreboard 2v2 Team Battle Mode doubles Supply Pool across Rounds 1-4, sums team supply & keeps Final Round Unlimited', () => {
  const SCOREBOARD = require('../ui/scoreboard.js');
  assert.equal(SCOREBOARD.getEffectiveSupplyPool({ mode: '1v1', round: 1, maxRounds: 5, startingSupply: 6, extraSupplyPerRound: 2 }), 6);
  assert.equal(SCOREBOARD.getEffectiveSupplyPool({ mode: '2v2', round: 1, maxRounds: 5, startingSupply: 6, extraSupplyPerRound: 2 }), 12);
  assert.equal(SCOREBOARD.getEffectiveSupplyPool({ mode: '2v2', round: 3, maxRounds: 5, startingSupply: 6, extraSupplyPerRound: 2 }), 20);
  assert.equal(SCOREBOARD.getEffectiveSupplyPool({ mode: '2v2', round: 5, maxRounds: 5, startingSupply: 6, extraSupplyPerRound: 2 }), Infinity);
  assert.equal(SCOREBOARD.getTeamSupply({ mode: '1v1', p1: { supplyOnBoard: 4 }, p3: { supplyOnBoard: 3 } }, 'p1'), 4);
  assert.equal(SCOREBOARD.getTeamSupply({ mode: '2v2', p1: { supplyOnBoard: 4 }, p3: { supplyOnBoard: 3 } }, 'p1'), 7);
  assert.equal(SCOREBOARD.getTeamSupply({ mode: '2v2', p2: { supplyOnBoard: 2 }, p4: { supplyOnBoard: 5 } }, 'p4'), 7);
});

test('Shareable Battle Odds PNG Card Spec builds complete 1200x630 telemetry with sprites, base sizes, statuses, prices & Kill-Curve', () => {
  const APP_EXPORTS = require('../ui/app.js');
  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  const zergling = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'zergling');
  const sim = ENGINE.runMonteCarlo(marine, zergling, 'shooting', {
    attackerOpts: { size: 'small', modelsAlive: 6, upgrades: [] },
    defenderOpts: { size: 'small', modelsAlive: 12, upgrades: [] },
    distance: 10,
  }, 500);
  const spec = APP_EXPORTS.buildMatchupCardSpec(
    marine, zergling,
    { size: 'small', modelsAlive: 6, upgrades: ['Stimpack'], highGround: true },
    { size: 'small', modelsAlive: 12, upgrades: [], burrowed: true },
    sim, { winRateA: 0.68, winRateB: 0.32 }, 10, 'duel'
  );
  assert.equal(spec.width, 1200);
  assert.equal(spec.height, 630);
  assert.equal(spec.attacker.baseSize, '32mm');
  assert.equal(spec.defender.baseSize, '32mm');
  assert.ok(spec.attacker.statuses.includes('HIGH GROUND') && spec.defender.statuses.includes('BURROWED'));
  assert.ok(spec.attacker.spritePath.includes('marine.png') && spec.defender.spritePath.includes('zergling.png'));
  assert.ok(spec.kpis.avgDamage > 0 && spec.kpis.winRateAPct === 68 && spec.killsBins.length >= 2);
});

test('v3.2.1 Regression: Solo Skirmish prevents Flying units from Charging & Army Builder uses zero window.prompt()', () => {
  const SKIRMISH = require('../ui/skirmish-sandbox.js');
  const st = SKIRMISH.createMatchState('Terran', 'Zerg');
  const p1 = st.squads.find((s) => s.side === 'P1');
  const ai = st.squads.find((s) => s.side === 'AI');
  p1.unitId = 'raven'; // FLYING unit
  p1.status = 'deployed'; p1.x = 12; p1.y = 18;
  ai.status = 'deployed'; ai.x = 16; ai.y = 18;
  const res = SKIRMISH.executeSquadAttack(st, p1, ai);
  assert.equal(p1.x, 12, 'Flying Raven must NEVER charge into melee position');
  assert.ok(!res || !st.log[0].includes('CHARGED'), 'Flying Raven must never log a Charge');

  const abSrc = fs.readFileSync(new URL('../ui/army-builder.js', import.meta.url), 'utf8');
  assert.ok(!abSrc.includes('window.prompt('), 'Army Builder must use inline UI instead of window.prompt() for PWA compatibility');
});

// 12. v3.3.0 Verification (Live Combat Advisor, Target-Price Alerts & Complete Tournament Packet Cover Sheet)
test('v3.3.0 Live Combat Advisor compares Shoot vs Advance vs Charge (+IMPACT) and respects Flying restrictions', () => {
  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  const zergling = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'zergling');
  const raven = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'raven');

  const adv = ENGINE.computeBestPlayAdvisor(marine, zergling, {
    attackerOpts: { size: 'small', modelsAlive: 6, upgrades: [], activeAbilities: ['Stimpack'] },
    defenderOpts: { size: 'small', modelsAlive: 12, upgrades: [] },
    distance: 10,
  }, 300);
  assert.ok(adv && adv.topAction && adv.topAction.effectiveDmg > 0, 'Advisor must rank a positive-damage action for Marines vs Zerglings');
  assert.ok(adv.actions.length >= 1);
  if (adv.bestSpend) {
    assert.ok(!String(adv.bestSpend.label).includes('undefined'), `Advisor bestSpend label must never include undefined, got: ${adv.bestSpend.label}`);
    assert.ok(!/Vehicle Weapons|Pound 'em Flat/i.test(adv.bestSpend.label), `Advisor must never recommend Mechanical-only cards for Biological Marines, got: ${adv.bestSpend.label}`);
  }

  // Siege Tank at 16" evaluates BOTH Advance+Twin Cannon AND Deploy Siege Mode (18" Shock Cannon) and filters out Biological-only cards!
  const tank = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'siege_tank');
  const stalker = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'stalker');
  const tankAdv16 = ENGINE.computeBestPlayAdvisor(tank, stalker, {
    attackerOpts: { size: 'small', modelsAlive: 1, upgrades: [], siegeMode: false },
    defenderOpts: { size: 'small', modelsAlive: 2, upgrades: [] },
    distance: 16,
  }, 300);
  assert.ok(tankAdv16.actions.some((a) => a.id === 'deploy_siege' && a.applySiege === true), 'Siege Tank at 16" must evaluate Deploy Siege Mode (18" Shock Cannon)');
  assert.ok(tankAdv16.topAction.effectiveDmg > 0);
  if (tankAdv16.bestSpend) {
    assert.ok(!/Infantry Weapons|Let's Have a Blast/i.test(tankAdv16.bestSpend.label), `Advisor must never recommend Biological-only cards for Mechanical Siege Tank, got: ${tankAdv16.bestSpend.label}`);
  }
  // At 20" (beyond both 12" Twin & 18" Shock Cannon), Apply dist must snap inside 12" Twin Cannon range (not 13" out of range!)
  const tankAdv20 = ENGINE.computeBestPlayAdvisor(tank, stalker, {
    attackerOpts: { size: 'small', modelsAlive: 1, upgrades: [], siegeMode: false },
    defenderOpts: { size: 'small', modelsAlive: 2, upgrades: [] },
    distance: 20,
  }, 200);
  assert.equal(tankAdv20.topAction.applyDist, 12, 'Siege Tank at 20" Apply distance should reach 12" Twin Cannon range');

  // Immobile zero-weapon structure (Pylon) must NEVER suggest moving (applyDist === null) and must describe Support role
  const pylon = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'pylon');
  const pylonAdv = ENGINE.computeBestPlayAdvisor(pylon, marine, {
    attackerOpts: { size: 'small', modelsAlive: 1, upgrades: [] },
    defenderOpts: { size: 'small', modelsAlive: 6, upgrades: [] },
    distance: 10,
  }, 100);
  assert.equal(pylonAdv.topAction.applyDist, null, 'Immobile Pylon must not offer an Apply distance move button');
  assert.ok(pylonAdv.topAction.label.includes('Support'), `Expected Support role label, got: ${pylonAdv.topAction.label}`);

  // Combat Tag card matcher cleanly separates Mechanical vs Biological boosts
  const tCards = ENGINE.getCombatCardBoosts('Terran', CARDS_MOD);
  const vehWep = tCards.find((c) => /Vehicle Weapons/i.test(c.name));
  const infWep = tCards.find((c) => /Infantry Weapons/i.test(c.name));
  assert.equal(ENGINE.unitMatchesCardBoost(marine, vehWep), false);
  assert.equal(ENGINE.unitMatchesCardBoost(marine, infWep), true);
  assert.equal(ENGINE.unitMatchesCardBoost(tank, vehWep), true);
  assert.equal(ENGINE.unitMatchesCardBoost(tank, infWep), false);

  const flyAdv = ENGINE.computeBestPlayAdvisor(zergling, raven, {
    attackerOpts: { size: 'small', modelsAlive: 12, upgrades: [] },
    defenderOpts: { size: 'small', modelsAlive: 1, upgrades: [] },
    distance: 6,
  }, 200);
  assert.ok(!flyAdv.actions.some((a) => a.id === 'charge_melee'), 'Advisor must never recommend Charging a FLYING target');
});

test('v3.3.0 ThriftHammer Target-Price Alerts & Official Tournament Cover Sheet render accurately', () => {
  const alertRes = ARMY.evaluateTargetPriceAlerts(PRICES_MOD.CATALOG, {
    'starcraft-terran-starter-set': 105, // current ~$99.95 -> HIT!
    'starcraft-siege-tank-terran-expansion-set': 40, // current ~$66.99 -> not hit yet
  });
  assert.equal(alertRes.trackedCount, 2);
  assert.equal(alertRes.hitCount, 1, 'Terran Starter Set under $105 target must trigger HIT');
  assert.equal(alertRes.alerts[0].hit, true, 'Hit alerts must sort first');

  const army = {
    name: 'Koprulu GT Force',
    faction: 'Terran',
    mineralLimit: 1000,
    gasLimit: 100,
    factionCardId: CARDS_MOD.FACTION_CARDS.find((c) => c.faction === 'Terran').id,
    tacticalCardIds: [],
    units: [
      { uid: 't1', unitId: 'jim_raynor', size: 'small', upgrades: [] },
      { uid: 't2', unitId: 'marine', size: 'large', upgrades: [] },
    ],
  };
  const val = ARMY.validateArmy(army);
  const coverHtml = ARMY.renderTournamentCoverSheet(army, val, { playerName: 'Commander Raynor', eventName: 'Koprulu GT' });
  assert.ok(coverHtml.includes('Tournament Roster Cover Sheet') && coverHtml.includes('Commander Raynor') && coverHtml.includes('Koprulu GT'));
  assert.ok(coverHtml.includes('Vespene Gas (Priority #1)'), 'Cover sheet must highlight Organised Play Priority tiebreaker');
});

test('v3.4.1 Full 114-Weapon VFX Audit: Combat & Assault weapons map accurately without flame/sniper/gauss misfires', () => {
  const byId = (id) => UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === id);
  // Melee weapons must never misfire ranged VFX
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Crawl Over', phase: 'combat' }, byId('reaver')).kind, 'melee_strike');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Claws', phase: 'combat' }, byId('ravager')).kind, 'claw_pounce');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Monomolecular Blade', phase: 'combat' }, byId('nova_assault_mode')).kind, 'psi_blade_melee');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Combat Knife', phase: 'combat' }, byId('nova_stealth_mode')).kind, 'melee_strike');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Strike', phase: 'combat' }, byId('high_templar')).kind, 'psi_blade_melee');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Scarab Detonation', phase: 'combat' }, byId('scarab')).kind, 'scarab_strike');

  // Assault weapons must not misfire Flamethrower on Hellfire/Firefly Missiles or Sniper Beam on non-snipers
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Hellfire Missiles', phase: 'assault' }, byId('goliath')).kind, 'missiles');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Firefly Missiles', phase: 'assault' }, byId('infested_missile_turret')).kind, 'missiles');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Quad K12', phase: 'assault' }, byId('marauder')).kind, 'missiles');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Hellfire Shotgun', phase: 'assault' }, byId('nova_assault_mode')).kind, 'gauss_burst');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Glaive Cannon', phase: 'assault' }, byId('nerazim_watchers__adept_')).kind, 'plasma_disruptor');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Underbelly Machine Gun', phase: 'assault' }, byId('goliath')).kind, 'gauss_burst');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Gauss Cannon', phase: 'assault' }, byId('auto_turret')).kind, 'gauss_burst');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Energy Blast', phase: 'assault' }, byId('kerrigan')).kind, 'psionic_storm');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: "Zagara's Talons", phase: 'assault' }, byId('zagara')).kind, 'needle_spines');
  assert.equal(ARENA.classifyWeaponVfx({ weaponName: 'Overcharged Pylon', phase: 'assault' }, byId('tal_darim_pylon')).color, '#ef4444');
});

test('v3.4.2 Regressions: Armored/Armoured normalization (Pylon PIERCE+SURGE), cardBoost tag guard, multi-box PNG price & Saved Armies dedupe', () => {
  const byId = (id) => UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === id);
  const pylon = byId('pylon');
  const marauder = byId('marauder');
  const marine = byId('marine');
  const zealot = byId('zealot');

  // 1. Pylon matches Armoured even when US-spelled "Armored" arrives from live feed
  assert.equal(ENGINE.targetTagMatches('Armoured', ['Armored', 'Ground']), true);
  assert.equal(ENGINE.surgeTagMatches(['Armoured'], ['Armored', 'Ground']), true);
  const mWep = marauder.weapons.find((w) => /quad k12/i.test(w.name));
  const mCtx = ENGINE.computeWeaponContext(marauder, mWep, { ...pylon, tags: ['Armored', 'Ground'] }, {
    distance: 8, attackerOpts: { size: 'small', modelsAlive: 2 }, defenderOpts: { size: 'small', modelsAlive: 1 },
  });
  assert.ok(mCtx.pierceTriggered && /ARMOURED/i.test(mCtx.pierceTriggered), 'PIERCE Armoured must trigger against US-spelled Armored Pylon');
  assert.equal(mCtx.surgeMatches, true, 'SURGE Armoured must trigger against Armored Pylon');

  // 2. resolveCardBoostMods must enforce unitMatchesCardBoost (Mechanical-only Vehicle Weapons must not buff Marine)
  const tCards = ENGINE.getCombatCardBoosts('Terran', CARDS_MOD);
  const vehWep = tCards.find((c) => /Vehicle Weapons/i.test(c.name));
  const marineCardMods = ENGINE.resolveCardBoostMods(marine, { cardBoosts: [vehWep.id] }, CARDS_MOD);
  assert.equal(marineCardMods.critAssault, 0, 'Mechanical-only Vehicle Weapons must never buff Biological Marine');

  // 3. Matchup Card PNG spec must reflect multi-box totalPrice for Large Zealot (6 models -> 2 boxes)
  const APP_MOD = require('../ui/app.js');
  const spec = APP_MOD.buildMatchupCardSpec(zealot, marine, { size: 'large', modelsAlive: 6 }, { size: 'small', modelsAlive: 3 }, null, null, 8, 'duel');
  assert.ok(spec.attacker.boxPriceText.startsWith('2× $53.96'), `Expected 2x box totalPrice, got: ${spec.attacker.boxPriceText}`);

  // 4. Saved Armies deduper collapses duplicate Terran Starter entries cleanly
  const deduped = ARMY.dedupeSavedArmies([
    { id: '1', faction: 'Terran', name: 'Terran Starter (1,000 Minerals)' },
    { id: '2', faction: 'Terran', name: 'Terran Starter (1,000 Minerals)' },
    { id: '3', faction: 'Zerg', name: 'Zerg Swarm Starter (1,000 Minerals)' },
  ]);
  assert.equal(deduped.length, 2, 'Duplicate same-faction same-name lists must be collapsed');
});

test('v3.4.3 Edge-Case Stress Regressions: Immobile speed=0 chargeMax, $0/$15 Budget Plan & 0-step Duel console', () => {
  const byId = (id) => UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === id);
  const pylon = byId('pylon');
  const worm = byId('omega_worm');

  // 1. Immobile speed=0 structures must report speed=0 & chargeMax=0 (not speed=4 / chargeMax=11!)
  const rpPylon = ENGINE.getUnitRangeProfile(pylon, { size: 'small', upgrades: [] });
  assert.equal(rpPylon.speed, 0, 'Pylon speed must stay 0');
  assert.equal(rpPylon.chargeMax, 0, 'Immobile 0-weapon Pylon chargeMax must be 0');
  assert.equal(rpPylon.hasRanged, false);
  assert.equal(rpPylon.hasMelee, false);

  // 2. Smart Budget Builder must respect $0 and $15 strictly (never silently default to $150 or overspend)
  const b0 = ARMY.buildBudgetShoppingPlan('Terran', 0, {});
  assert.equal(b0.budgetUsd, 0);
  assert.equal(b0.spentUsd, 0);
  assert.equal(b0.boxesToBuy.length, 0);
  const b15 = ARMY.buildBudgetShoppingPlan('Protoss', 15, {});
  assert.equal(b15.budgetUsd, 15);
  assert.equal(b15.spentUsd, 0, 'Budget $15 must never overspend on $19.95 kit');

  // 3. Zero-step duel (Pylon vs Omega Worm) renders diagnostic message rather than "Press Play"
  const zeroDuel = ENGINE.runFullDuel(pylon, worm, 'duel', { distance: 10, aOpts: { size: 'small', modelsAlive: 1 }, bOpts: { size: 'small', modelsAlive: 1 } });
  assert.equal(zeroDuel.steps.length, 0);
  const mockEl = { innerHTML: '' };
  ARENA.loadDuel(pylon, worm, zeroDuel, { size: 'small', modelsAlive: 1 }, { size: 'small', modelsAlive: 1 }, false);
  ARENA.renderDiceConsole(mockEl);
  assert.ok(mockEl.innerHTML.includes('No Attacks to Animate'), `Expected diagnostic console message, got: ${mockEl.innerHTML}`);

  // 4. Arena Wounds HUD separates pure hull HP (8/8) from Protoss Shield (2/2) cleanly
  const mockHud = { innerHTML: '' };
  ARENA.renderWoundsHud(mockHud);
  assert.ok(mockHud.innerHTML.includes('HP <strong>8/8</strong>') && mockHud.innerHTML.includes('Shielded (2/2)'), `Expected pure hull HP 8/8 + Shielded (2/2), got: ${mockHud.innerHTML}`);
});

test('v4.0.0 Universal Command Palette (Ctrl+K) parses matchups, units, keywords, cards, prices & quick actions', () => {
  const empty = CMD_HUB.searchAll('');
  assert.ok(empty.length >= 5 && empty.some((r) => r.id === 'act_proxies') && empty.some((r) => r.id === 'act_puzzles'));

  const vsRes = CMD_HUB.searchAll('Siege Tank vs Immortal');
  assert.equal(vsRes[0].kind, 'matchup', 'Exact "A vs B" must rank #1 as matchup');
  assert.equal(vsRes[0].unitAId, 'siege_tank');
  assert.equal(vsRes[0].unitBId, 'immortal');

  const kwRes = CMD_HUB.searchAll('Pierce');
  assert.ok(kwRes.some((r) => r.kind === 'keyword'), 'Rules keywords must appear in search');

  const priceRes = CMD_HUB.searchAll('$30');
  assert.ok(priceRes.some((r) => r.kind === 'price'), 'Price threshold "$30" must find ThriftHammer deals');
});

test('v4.0.0 True-Scale 1:1 Proxy Miniature & Template Printer renders exact mm circles, ovals & calibration bar', () => {
  const d32 = CMD_HUB.parseBaseDimensionsMm('32mm');
  assert.equal(d32.wMm, 32);
  assert.equal(d32.oval, false);
  const dOval = CMD_HUB.parseBaseDimensionsMm('40x100mm Oval');
  assert.equal(dOval.wMm, 40);
  assert.equal(dOval.hMm, 100);
  assert.equal(dOval.oval, true);

  const html = CMD_HUB.renderProxyPrintSheet([
    { unitId: 'reaver', qty: 1 },
    { unitId: 'siege_tank', qty: 1 },
    { unitId: 'marine', qty: 3 },
  ], true);
  assert.ok(html.includes('width:150mm;height:150mm'), 'Reaver must render exact 150mm base');
  assert.ok(html.includes('width:50mm;'), '50mm printer calibration bar must render');
  assert.ok(html.includes('76.2mm') && html.includes('203.2mm') && html.includes('152.4mm'), 'BT (76.2mm), FT (203.2mm), and 6" Ruler (152.4mm) must render at exact mm');
});

test('v4.0.0 StarCraft Commander Tactical Puzzles validate all 6 scenarios, answers & Commander Rank progression', () => {
  assert.equal(CMD_HUB.PUZZLES.length, 6);
  for (const p of CMD_HUB.PUZZLES) {
    const okRes = CMD_HUB.evaluatePuzzleChoice(p.id, p.correctIdx);
    assert.equal(okRes.correct, true, `Puzzle ${p.id} correct answer failed`);
    const badRes = CMD_HUB.evaluatePuzzleChoice(p.id, (p.correctIdx + 1) % p.options.length);
    assert.equal(badRes.correct, false, `Puzzle ${p.id} wrong answer must return false`);
    assert.ok(p.arenaReplay && p.arenaReplay.unitAId && p.arenaReplay.unitBId);
  }
  assert.equal(CMD_HUB.getCommanderRank(0).title, 'Recruit');
  assert.equal(CMD_HUB.getCommanderRank(6).title, 'Grand Admiral');
});

test('v4.0.0 "What Should I Buy Next?" Roadmap ranks unowned expansions by Doctor Gain, Minerals/$ & discount', () => {
  const terranBase = {
    id: 't_small', name: 'Starter Terran', faction: 'Terran', mineralLimit: 1000, gasLimit: 100,
    factionCardId: CARDS_MOD.FACTION_CARDS.find((c) => c.faction === 'Terran').id,
    tacticalCardIds: [],
    units: [{ uid: 'm1', unitId: 'marine', size: 'small', upgrades: [] }],
  };
  const recs = ARMY.computeNextBuyRoadmap(terranBase, { 'starcraft-marine': 1 });
  assert.ok(recs.length >= 3, 'Should recommend at least 3 unowned Terran boxes');
  assert.ok(!recs.some((r) => r.slug === 'starcraft-marine'), 'Already-owned box must be excluded from next-buy roadmap');
  assert.ok(recs[0].boxMinerals > 0 && recs[0].minPerDollar > 0 && recs[0].compositeScore >= recs[1].compositeScore);
});

test('v4.0.0 Army List A/B Tester compares List Doctor, ThriftHammer $ delta, 12-Threat Matrix & 300-Game Clash', () => {
  const stT = CARDS_MOD.STARTER_LISTS.find((s) => s.faction === 'Terran');
  const stZ = CARDS_MOD.STARTER_LISTS.find((s) => s.faction === 'Zerg');
  const makeArm = (st, pfx) => ({
    id: st.id, name: st.name, faction: st.faction, mineralLimit: 1000, gasLimit: 100,
    factionCardId: st.factionCardId, tacticalCardIds: st.tacticalCardIds || [],
    units: (st.units || []).map((u, i) => {
      const def = UNITS_MOD.OFFICIAL_UNITS.find((x) => x.id === u.unitId || x.name.toLowerCase() === String(u.name || '').toLowerCase());
      return { uid: pfx + i, unitId: def ? def.id : u.unitId, size: u.size || 'small', upgrades: u.upgrades || [] };
    }),
  });
  const diff = ARMY.compareTwoArmyLists(makeArm(stT, 'a'), makeArm(stZ, 'b'), 80);
  assert.ok(diff && diff.doctorScoreA > 0 && diff.doctorScoreB > 0);
  assert.equal(diff.threatDiffs.length, 12, 'A/B diff must compare all 12 tournament threats');
  for (const td of diff.threatDiffs) {
    assert.ok(Number.isFinite(td.pctA) && Number.isFinite(td.pctB) && Number.isFinite(td.delta), `Threat ${td.threatName} must have finite percentages, got ${JSON.stringify(td)}`);
  }
  assert.ok(diff.threatDiffs.some((td) => td.pctA > 0 && td.pctB > 0), 'At least one threat must have positive kill % for both armies');
  assert.ok(diff.clashWinPctA >= 0 && diff.clashWinPctB >= 0 && (diff.clashWinPctA + diff.clashWinPctB) <= 101);
  assert.ok(Number.isFinite(diff.costDelta));
});

test('v4.0.0 Hobby Collection Portfolio computes owned value, MSRP savings, Pile of Shame & Brand Paint Shopping List', () => {
  const fakeArmies = [{
    id: 'a1', faction: 'Terran',
    units: [
      { uid: 'u1', unitId: 'marine', size: 'small' },
      { uid: 'u2', unitId: 'marauder', size: 'small' },
      { uid: 'u3', unitId: 'goliath', size: 'small' },
    ],
  }];
  const port = ARMY.computeHobbyPortfolio(
    { 'starcraft-terran-starter-set': 1 },
    { u1: 'Battle Ready', u2: 'Primed' },
    fakeArmies,
    'vallejo'
  );
  assert.equal(port.boxesOwned, 1);
  assert.ok(port.ownedModels >= 18, `Expected >=18 starter models, got ${port.ownedModels}`);
  assert.ok(port.totalStreetValue > 90 && port.totalSavedVsMsrp > 10);
  assert.equal(port.battleReadySquads, 1);
  assert.equal(port.pileOfShameSquads, 2);
  assert.equal(port.pctPainted, 33);
  assert.ok(port.paintShoppingList.length >= 4 && port.brand === 'vallejo');
});

test('v4.0.0 Physical Tabletop Real-Roll Helper computes exact Shields Broken, Casualties & Supply Drop', () => {
  const stalker = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'stalker');
  // Stalker: HP 6, SHLD 3 (9 wounds for 1st model; 2 models = 2 Supply -> 1 model = 1 Supply).
  // 11 hits, 3 bypass, 2 armour saved -> 8 armour pool -> 6 failed + 3 bypass = 9 unsaved × 1 DMG = 9 DMG!
  const out = FAST_ROLLER.computePhysicalRollOutcome(stalker, {
    modelsAlive: 2, shielded: true, damageMarker: 0,
    hits: 11, bypass: 3, armorSaved: 2, evadeSaved: 0, dmgPerHit: 1,
  });
  assert.equal(out.armorPool, 8);
  assert.equal(out.unsavedDice, 9);
  assert.equal(out.totalIncomingDmg, 9);
  assert.equal(out.shieldBroken, true, '9 damage must break Stalker 3-point Plasma Shield');
  assert.equal(out.kills, 1, '9 damage (6 HP + 3 SHLD) must slay exactly 1 Stalker');
  assert.equal(out.modelsAfter, 1);
  assert.equal(out.supplyBefore, 2);
  assert.equal(out.supplyAfter, 1);
  assert.equal(out.supplyLost, 1, 'Losing 1 of 2 Stalkers must drop Dynamic Supply from 2 -> 1');
});

test('Physical Roll Helper carries only hull damage after shields break', () => {
  const stalker = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'stalker');
  const atThreshold = FAST_ROLLER.computePhysicalRollOutcome(stalker, { modelsAlive: 1, shielded: true, hits: 3 });
  assert.equal(atThreshold.shieldAfter, 0);
  assert.equal(atThreshold.nextState.shielded, true);
  const shieldBreak = FAST_ROLLER.computePhysicalRollOutcome(stalker, { ...atThreshold.nextState, hits: 1 });
  assert.deepEqual(shieldBreak.nextState, { modelsAlive: 1, shielded: false, damageMarker: 1 });
  const nextVolley = FAST_ROLLER.computePhysicalRollOutcome(stalker, { ...shieldBreak.nextState, hits: 2 });
  assert.equal(nextVolley.kills, 0);
  assert.equal(nextVolley.damageMarkerAfter, 3);
});

test('v4.0.0 OBS Stream Overlay renders broadcast HUD & Arena WebM Replay exposes safe video capture API', () => {
  const mockHost = { className: '', innerHTML: '', querySelectorAll: () => [], querySelector: () => null };
  SCOREBOARD.renderStreamOverlay(mockHost, 'chroma');
  assert.ok(mockHost.className.includes('overlay-bg-chroma'));
  assert.ok(mockHost.innerHTML.includes('obs-hud-bar') && mockHost.innerHTML.includes('obs-vp-pill') && mockHost.innerHTML.includes('obs-markers-strip'));
  assert.equal(typeof ARENA.canRecordReplayVideo, 'function');
  assert.equal(typeof ARENA.recordReplayVideo, 'function');
  assert.equal(ARENA.canRecordReplayVideo(), false, 'Headless Node has no canvas/MediaRecorder');
});

test('v4.0.2 Commander Puzzles match exact official sc-units.js stats & engine combat outcomes', () => {
  const byId = (id) => UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === id);
  const p1 = CMD_HUB.PUZZLES[0];
  assert.equal(p1.arenaReplay.unitAId, 'hydralisk');
  assert.equal(p1.arenaReplay.unitBId, 'immortal');
  assert.equal(byId('immortal').stats.shield, 6);
  assert.equal(byId('immortal').stats.hp, 8);
  assert.ok(byId('hydralisk').weapons[0].surge.includes('Armoured') && byId('hydralisk').weapons[0].dmg === 2);

  const p2 = CMD_HUB.PUZZLES[1];
  assert.equal(p2.arenaReplay.unitAId, 'siege_tank');
  assert.equal(p2.arenaReplay.unitBId, 'zergling');
  assert.equal(byId('zergling').stats.evade, 4);
  assert.equal(byId('zergling').stats.size, 1);

  const p4 = CMD_HUB.PUZZLES[3];
  assert.ok(p4.scenario.includes('ARM 5+') && p4.scenario.includes('HP 8'), 'Raven puzzle must cite official ARM 5+, HP 8');
  assert.equal(byId('raven').stats.armor, 5);
  assert.equal(byId('raven').stats.hp, 8);

  const p5 = CMD_HUB.PUZZLES[4];
  assert.ok(p5.scenario.includes('12-model Zergling') && p5.scenario.includes('SHLD 6, HP 8'), 'Marauder puzzle must cite 12-model Zerglings & Immortal SHLD 6, HP 8');
  assert.equal(byId('zergling').small.models, 12);
});

test('v4.0.4 Part 7.1.1 Elevation Dead Zone & Close Quarters, Swiss dropped-player exclusion & Beginner Academy stats', () => {
  const TMAP = require('../ui/tactical-map.js');
  const TOURN = require('../ui/tournament.js');
  const HTP = require('../ui/how-to-play.js');

  // 1. Elevation Dead Zone (High Ground S3 -> Ground model within 1" of cliff base, >3" away => BLOCKED)
  const cliff = { id: 'hg1', kind: 'highground', label: 'Cliff', x: 10, y: 10, w: 8, h: 8, rot: 0, size: 3 };
  const dzBlocked = TMAP.evaluate2dLos({ x: 8, y: 10, size: 2, flying: false }, { x: 14.5, y: 10, size: 1, flying: false }, [cliff]);
  assert.equal(dzBlocked.blocked, true, 'Ground model within 1" of cliff base (>3" away) must be blocked by Elevation Dead Zone');
  assert.equal(dzBlocked.reason, 'ELEVATION_DEAD_ZONE');

  // 2. Close Quarters override (High Ground S3 -> Ground model within 1" of cliff base AND <=3" away => VISIBLE)
  const cqVisible = TMAP.evaluate2dLos({ x: 13.0, y: 10, size: 2, flying: false }, { x: 14.5, y: 10, size: 1, flying: false }, [cliff]);
  assert.equal(cqVisible.visible, true, 'Close Quarters (<=3" apart) must override Elevation Dead Zone');
  assert.equal(cqVisible.closeQuarters, true);

  // 3. Swiss Tournament excludes dropped players from new pairings
  const pList = [
    { id: 'p1', name: 'Raynor', faction: 'Terran', dropped: false },
    { id: 'p2', name: 'DroppedPlayer', faction: 'Zerg', dropped: true },
    { id: 'p3', name: 'Artanis', faction: 'Protoss', dropped: false },
  ];
  const r1 = TOURN.generateSwissPairings(pList, []);
  assert.equal(r1.length, 1, 'With 2 active + 1 dropped player, only 1 match should be generated (no BYE for dropped player)');
  assert.ok(!r1.some((m) => m.p1Id === 'p2' || m.p2Id === 'p2'), 'Dropped player must never be paired');

  // 4. Beginner Academy official Zealot/Marauder/Immortal stat alignment
  const q6 = HTP.JUDGE_QUIZ[5];
  assert.ok(q6.q.includes('HP 4, SHLD 3'), 'Judge Quiz Q6 must cite official Zealot HP 4, SHLD 3');
  const stubEl = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
  HTP.renderInto(stubEl, 'combat', {});
  assert.ok(stubEl.innerHTML.includes('8 HP + 6 SHLD'), 'Chapter 3 Protoss Shields quickie must cite Immortal 8 HP + 6 SHLD');
});

test('v4.0.5 Limit-Test Regressions: ISO QR V20 + Format Copy 2, MQTT bounds, Proxy dim clamp & Career null safety', () => {
  const QR = require('../ui/qr.js');
  const LIVE = require('../ui/live-sync.js');
  const SCORE = require('../ui/scoreboard.js');

  // 1. ISO/IEC 18004 Format Info Copy 2 bottom-left strip runs bottom-up (size-1,8)=bit14 .. (size-7,8)=bit8
  const q1 = QR.makeMatrix('https://sil3ntazn.github.io/starcraft-tmg-dice-calculator/');
  const fmt = 0x77c4;
  for (let i = 0; i < 7; i++) {
    assert.equal(q1.matrix[q1.size - 1 - i][8], (fmt >>> (14 - i)) & 1, `QR Format Copy 2 bit ${14 - i} mismatch`);
  }

  // 2. QR Version 20 supports 2,000-Min GT URLs (up to 858 bytes) & exceedsCapacity flags >858 bytes cleanly
  assert.equal(QR.MAX_BYTES, 858);
  assert.equal(QR.exceedsCapacity('A'.repeat(858)), false);
  assert.equal(QR.exceedsCapacity('A'.repeat(859)), true);
  const q20 = QR.makeMatrix('A'.repeat(858));
  assert.equal(q20.version, 20);
  assert.equal(q20.size, 97);
  assert.equal(q20.truncated, false);

  // 3. MQTT malformed PUBLISH with tLen > body.length is ignored safely without bogus packet
  const badPub = new Uint8Array([0x30, 0x04, 0x00, 0xFF, 0x41, 0x42]);
  const decBad = LIVE.mqttDecode(badPub);
  assert.equal(decBad.packets.length, 0, 'Malformed PUBLISH with topic length > body must be dropped');

  // 4. Proxy dimension parser clamps 0mm / absurd dimensions safely
  const dZero = CMD_HUB.parseBaseDimensionsMm('0mm');
  assert.equal(dZero.wMm, 32, '0mm base must safely default to 32mm');
  const dGiant = CMD_HUB.parseBaseDimensionsMm('9999x9999mm Oval');
  assert.ok(dGiant.wMm <= 250 && dGiant.hMm <= 250, 'Absurd base sizes must clamp <= 250mm');

  // 5. Career Analytics tolerates null/corrupt history entries without throwing
  const ca = SCORE.computeCareerAnalytics([null, undefined, {}, { result: 'Victory', p1Vp: 12, p2Vp: 7, p1Faction: 'Terran' }]);
  assert.equal(ca.total, 2);
  assert.equal(ca.wins, 1);
  assert.ok(Number.isFinite(ca.avgVp) && Number.isFinite(ca.winRatePct));
});

test('v5.0.0 Visual Charge Step emits official Charge Roll, closes distance to 1" & blocks Flying/Immobile charges', () => {
  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  const zealot = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'zealot');
  const raven = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'raven');
  const pylon = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'pylon');

  const dBoth = ENGINE.runFullDuel(zealot, marine, 'both', { distance: 10 });
  const chg = dBoth.steps.find((s) => s.phase === 'charge');
  assert.ok(chg && chg.chargeInfo, 'Assault+Charge must emit explicit phase="charge" step with chargeInfo');
  assert.equal(chg.chargeInfo.startDist, 10);
  assert.equal(chg.chargeInfo.endDist, 1);
  assert.equal(chg.chargeInfo.is2D6High, true, 'Zealot Charge must roll 2D6 keep highest');
  assert.equal(chg.chargeInfo.diceRolled.length, 2);
  assert.equal(ARENA.classifyWeaponVfx(chg, zealot).kind, 'charge_rush');

  const dFly = ENGINE.runFullDuel(raven, marine, 'both', { distance: 10 });
  assert.ok(!dFly.steps.some((s) => s.phase === 'charge'), 'Flying units must NEVER emit a Charge step');
  const dImm = ENGINE.runFullDuel(pylon, marine, 'both', { distance: 10 });
  assert.ok(!dImm.steps.some((s) => s.phase === 'charge'), 'Immobile structures must NEVER emit a Charge step');
});

test('v5.0.0 Unit B Active Attacker executes Unit B attacks across ALL single-sided combat modes', () => {
  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  const stalker = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'stalker');
  for (const mode of ['shooting', 'fighting', 'both', 'shoot-wipe']) {
    const d = ENGINE.runFullDuel(marine, stalker, mode, { firstStrike: 'B', distance: mode === 'fighting' ? 1 : 10 });
    assert.ok(d.steps.length > 0, `Mode ${mode} with Unit B attacking must produce steps`);
    assert.ok(d.steps.every((s) => s.attackerSide === 'B' && s.defenderSide === 'A'), `Mode ${mode} with firstStrike='B' must ONLY attack from Unit B -> Unit A`);
  }
});

test('v5.0.0 Sticky Objective Flip Calculator computes steal %, Supply erosion & 75% Supply threshold', () => {
  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  const marauder = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marauder');
  const immortal = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'immortal');
  const flip = ENGINE.computeObjectiveFlipOdds(
    [{ unit: marine, mode: 'assault', opts: { size: 'small', modelsAlive: 6 } }, { unit: marauder, mode: 'assault', opts: { size: 'small', modelsAlive: 2 } }],
    immortal,
    { size: 'small', modelsAlive: 1 },
    { distance: 10, attackerBoardSupply: 1, defenderControls: true },
    400
  );
  assert.equal(flip.defSupBefore, 2);
  assert.ok(flip.stealProbPct >= 0 && flip.stealProbPct <= 100);
  assert.ok(flip.minSupplyFor75 >= 1 && flip.minSupplyFor75 <= 13);
  const flipZeroSup = ENGINE.computeObjectiveFlipOdds(
    [{ unit: marauder, mode: 'assault', opts: { size: 'small', modelsAlive: 2 } }],
    immortal, { size: 'small', modelsAlive: 1 },
    { distance: 10, attackerBoardSupply: 0, defenderControls: true }, 200
  );
  assert.equal(flipZeroSup.stealProbPct, 0, 'With 0 attacker Supply within 3", you cannot steal a Sticky Marker');
});

test('v5.0.0 What-If Balance Lab patches, compares Before vs After & cleanly restores official stats', () => {
  const LAB = require('../ui/balance-lab.js');
  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  const immortal = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'immortal');
  const origDmg = marine.weapons[0].dmg;
  const buffed = LAB.buildPatchedUnit(marine, { dmg: origDmg + 2, hit: 2, surgeTags: ['Light', 'Armoured'] });
  const diff = LAB.evaluateBalancePatch(marine, buffed, immortal, 'shooting', 10, 400);
  assert.ok(diff.deltaDmg > 2, `Buffing Marine DMG +2 & Hit 2+ + Surge Armoured must increase avg DMG significantly, got ${diff.deltaDmg}`);
  assert.equal(LAB.applyLivePatchToUnit('marine', buffed), true);
  assert.equal(UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine').weapons[0].dmg, origDmg + 2);
  assert.equal(LAB.resetAllLivePatches(), 1);
  assert.equal(UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine').weapons[0].dmg, origDmg, 'Reset must restore exact official DMG');
});

test('v5.0.0 59-Unit Meta Efficiency Leaderboard scores all official units cleanly', () => {
  const rows = ENGINE.computeMetaLeaderboard(UNITS_MOD.OFFICIAL_UNITS, PRICES_MOD);
  assert.equal(rows.length, UNITS_MOD.OFFICIAL_UNITS.length);
  for (const r of rows) {
    assert.ok(Number.isFinite(r.antiArmPer100) && Number.isFinite(r.antiLightPer100) && Number.isFinite(r.tankPer100) && Number.isFinite(r.combinedScore));
  }
  assert.ok(rows.filter((r) => r.streetPrice && r.powerPerDollar > 0).length >= 20, 'At least 20 retail units must compute Power / ThriftHammer $');
});

test('v5.0.0 Fair Symmetrical Tournament Map Generator enforces 180-deg symmetry, >=3" clearance & Setup Blueprint', () => {
  const TMAP = require('../ui/tactical-map.js');
  const gen = TMAP.generateSymmetricalTournamentMap('Standard', 20261230);
  assert.equal(gen.boardWidth, 54);
  assert.equal(gen.boardHeight, 36);
  const markers = gen.pieces.filter((p) => p.kind === 'marker');
  assert.equal(markers.length, 5, 'Must place all 5 official Mission Markers');
  assert.ok(gen.terrainPairs >= 3, `Expected >=3 symmetric terrain pairs, got ${gen.terrainPairs}`);
  const terrs = gen.pieces.filter((p) => p.kind !== 'marker');
  // Verify every pair is 180-deg symmetric and every two terrain pieces respect >=3" clearance
  for (let i = 0; i < terrs.length; i += 2) {
    const a = terrs[i], b = terrs[i + 1];
    assert.ok(Math.abs((a.x + b.x) - 54) < 0.25 && Math.abs((a.y + b.y) - 36) < 0.25, 'Terrain pair must be 180° symmetrical');
  }
  for (let i = 0; i < terrs.length; i++) {
    for (let j = i + 1; j < terrs.length; j++) {
      const a = terrs[i], b = terrs[j];
      const dx = Math.abs(a.x - b.x) - (a.w * 0.5 + b.w * 0.5);
      const dy = Math.abs(a.y - b.y) - (a.h * 0.5 + b.h * 0.5);
      assert.ok(Math.hypot(Math.max(0, dx), Math.max(0, dy)) >= 2.95, `Terrain ${a.id} and ${b.id} violated 3" spacing`);
    }
  }
  const bpHtml = TMAP.renderSetupBlueprintHtml({ mode: 'Standard', pieces: gen.pieces });
  assert.ok(bpHtml.includes('Mission Marker M5') && bpHtml.includes('Center X"'));
});

test('v5.0.0 1-Page Printable Cheat Sheet & Daily Koprulu Tactical Puzzle work deterministically', () => {
  const cs = CMD_HUB.renderQuickRefCheatSheet();
  assert.ok(cs.includes('4-Phase Round Loop') && cs.includes('Three-Pool Dice') && cs.includes('Elevation Dead Zone') && cs.includes('Essential Combat Keywords'));

  const d1 = CMD_HUB.generateDailyPuzzle('2026-12-30');
  const d2 = CMD_HUB.generateDailyPuzzle('2026-12-30');
  assert.ok(d1 && d2 && d1.id === 'daily_2026-12-30');
  assert.equal(d1.options.length, 4);
  assert.equal(d1.options.join('|'), d2.options.join('|'), 'Daily puzzle must be deterministic for the same date');
  assert.ok(d1.breakdown[0].avgDamage >= d1.breakdown[1].avgDamage, 'Winning option must have highest avgDamage');
});

test('v5.0.0 Scoreboard Match Timeline, Battle Report Markdown & PNG Export API work cleanly', () => {
  const md = SCOREBOARD.buildBattleReportMarkdown({
    mode: '1v1', round: 4, maxRounds: 5, missionName: 'Supply Drop', deploymentName: 'GAUNTLET',
    mvpUnit: 'Siege Tank',
    p1: { name: 'Raynor', faction: 'Terran', vp: 14 },
    p2: { name: 'Kerrigan', faction: 'Zerg', vp: 11 },
    markers: [{ id: 1, owner: 'P1' }, { id: 5, owner: 'P1' }, { id: 2, owner: 'P2' }],
    timeline: [{ round: 4, score: '14–11', text: 'Marker M5 flipped to P1' }],
  });
  assert.ok(md.includes('Supply Drop') && md.includes('Siege Tank') && md.includes('Marker M5 flipped to P1'));
  assert.equal(typeof SCOREBOARD.exportBattleReportPng, 'function');
});

test('v5.0.1 Stress Hardening: Sieged Tank immobility, Objective Flip NaN guard, Balance Lab RoA clamp & Daily Puzzle separation', () => {
  const LAB = require('../ui/balance-lab.js');
  const tank = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'siege_tank');
  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  const immortal = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'immortal');

  // 1. Deployed Siege Tank must have 0 Speed and NEVER emit a charge step
  assert.equal(ENGINE.getEffectiveSpeed(tank, { siegeMode: true }, 1), 0, 'Sieged Tank must be immobile (Speed 0)');
  const siegeDuel = ENGINE.runFullDuel(tank, marine, 'both', { distance: 10, aOpts: { siegeMode: true }, firstStrike: 'A' });
  assert.equal(siegeDuel.steps.some((s) => s.attackerSide === 'A' && s.phase === 'charge'), false, 'Sieged Tank must NEVER charge');

  // 2. Sticky Objective Flip must survive NaN / negative attackerBoardSupply cleanly
  const nanFlip = ENGINE.computeObjectiveFlipOdds(
    [{ unit: marine, mode: 'assault', opts: { size: 'small', modelsAlive: 6 } }],
    immortal, { size: 'small', modelsAlive: 1 },
    { distance: 10, attackerBoardSupply: Number.NaN }, 250
  );
  assert.equal(nanFlip.attackerBoardSupply, 1, 'NaN attackerBoardSupply must fall back safely to 1');
  assert.ok(Number.isFinite(nanFlip.stealProbPct) && Number.isFinite(nanFlip.avgDefSupAfter));

  // 3. Balance Lab must clamp extreme RoA ("999" -> "24") and reject garbage ("abc" -> fallback)
  const clamped = LAB.buildPatchedUnit(marine, { roa: '999' });
  assert.equal(clamped.weapons[0].roa, '24', 'Numeric RoA must clamp strictly to 24');
  const rejected = LAB.buildPatchedUnit(marine, { roa: 'not-a-number' });
  assert.equal(rejected.weapons[0].roa, marine.weapons[0].roa, 'Garbage RoA must preserve weapon fallback');
  const tplClamped = LAB.buildPatchedUnit(marine, { roa: 'BT+99' });
  assert.equal(tplClamped.weapons[0].roa, 'BT+12', 'Template bonus must clamp to BT+12');

  // 4. 30 consecutive Daily Koprulu Puzzles must be deterministic, non-zero & clearly separated
  for (let day = 1; day <= 30; day++) {
    const ds = `2026-07-${String(day).padStart(2, '0')}`;
    const p1 = CMD_HUB.generateDailyPuzzle(ds);
    const p2 = CMD_HUB.generateDailyPuzzle(ds);
    assert.ok(p1 && p2, `Daily puzzle failed for ${ds}`);
    assert.equal(p1.options.join('|'), p2.options.join('|'), `Daily puzzle options must be deterministic on ${ds}`);
    assert.ok(p1.breakdown[0].avgDamage >= 1.0, `Daily puzzle winner had low damage (${p1.breakdown[0].avgDamage}) on ${ds}`);
  }
});

test('v5.0.2 Solo Skirmish Sandbox deals real rollSingleWeaponBatch damage & blocks Immobile/Sieged movement', () => {
  const SKIRM = require('../ui/skirmish-sandbox.js');
  // 1. Deployed squads executing ranged attacks must deal positive damage across repeated trials (was 0 due to rollAttackSequence mismatch!)
  const st = SKIRM.createMatchState('Terran', 'Zerg', { difficulty: 'brutal' });
  const marines = st.squads.find((s) => s.side === 'P1' && s.unitId === 'marine');
  const zerglings = st.squads.find((s) => s.side === 'AI' && s.unitId === 'zergling');
  SKIRM.deploySquad(st, marines, 10, 18);
  SKIRM.deploySquad(st, zerglings, 18, 18);
  let totalDmg = 0;
  for (let i = 0; i < 6; i++) {
    marines.attacked = false;
    zerglings.modelsAlive = zerglings.modelsMax;
    zerglings.status = 'deployed';
    const res = SKIRM.executeSquadAttack(st, marines, zerglings);
    totalDmg += (res && res.damageDealt) || 0;
  }
  assert.ok(totalDmg > 0, `Solo Skirmish Marine volleys must deal real damage, got ${totalDmg}`);

  // 2. Immobile custom structures must stay at speed 0 & Sieged Siege Tank must never charge
  const custom = SKIRM.createMatchFromArmy({
    name: 'Fortress', faction: 'Terran',
    units: [
      { uid: 't1', unitId: 'auto_turret', size: 'small', upgrades: [] },
      { uid: 't2', unitId: 'siege_tank', size: 'small', upgrades: [] },
    ],
  }, 'Zerg', 'veteran');
  const turret = custom.squads.find((s) => s.unitId === 'auto_turret');
  const stank = custom.squads.find((s) => s.unitId === 'siege_tank');
  assert.equal(turret.speed, 0, 'Immobile Auto-Turret must have speed 0 in Solo Skirmish');
  SKIRM.deploySquad(custom, stank, 10, 18);
  SKIRM.useSquadAbility(custom, stank);
  assert.equal(stank.siegeMode, true);
});

test('v5.0.2 Range Profile, Best Play Advisor & Sticky Objective Flip tie-handling regressions', () => {
  const tank = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'siege_tank');
  const kRaptor = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'kerrigan_swarm_raptor__zergling_');
  const zealot = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'zealot');
  const zergling = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'zergling');
  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  const immortal = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'immortal');

  // 1. Sieged Siege Tank has 0 chargeMax/chargeAvg in Range Profile & never gets Charge/Advance advice
  const rpSiege = ENGINE.getUnitRangeProfile(tank, { siegeMode: true });
  assert.equal(rpSiege.chargeMax, 0, 'Sieged Siege Tank range profile must have chargeMax 0');
  const advSiege = ENGINE.computeBestPlayAdvisor(tank, marine, { distance: 10, attackerOpts: { siegeMode: true } }, 150);
  assert.equal(advSiege.actions.some((a) => a.id === 'charge_melee' || a.id === 'shoot_charge' || a.id === 'advance_shoot'), false, 'Sieged Tank advisor must never recommend Charge or Advance');

  // 2. Kerrigan Swarm Raptor Leap (+2"), Zealot 2D6-high avg reach & Zergling Metabolic Boost (+2") all register in Range Profile
  const rpRaptor = ENGINE.getUnitRangeProfile(kRaptor, {});
  assert.equal(rpRaptor.chargeMax, kRaptor.stats.speed + 2 + 7, 'Kerrigan Swarm Raptor Leap (+2") must add to chargeMax');
  const rpZealot = ENGINE.getUnitRangeProfile(zealot, {});
  assert.equal(rpZealot.chargeAvg, +(zealot.stats.speed + 5.47).toFixed(1), 'Zealot 2D6-high Charge must increase avg reach to SPD + 5.47');
  const rpZergMeta = ENGINE.getUnitRangeProfile(zergling, { metabolicBoost: true });
  assert.equal(rpZergMeta.speed, zergling.stats.speed + 2, 'Zergling Metabolic Boost must add +2" to Range Profile speed');

  // 3. Sticky Objective Flip honors defenderControls (true = ties stay Enemy, false = ties stay Yours!)
  const enemySticky = ENGINE.computeObjectiveFlipOdds([], immortal, { size: 'small', modelsAlive: 1 }, { attackerBoardSupply: 2, defenderControls: true }, 200);
  const yourSticky = ENGINE.computeObjectiveFlipOdds([], immortal, { size: 'small', modelsAlive: 1 }, { attackerBoardSupply: 2, defenderControls: false }, 200);
  assert.equal(enemySticky.stealProbPct, 0, '2 vs 2 Supply tie must NEVER steal an Enemy Sticky Marker');
  assert.equal(yourSticky.stealProbPct, 100, '2 vs 2 Supply tie must ALWAYS hold Your Sticky Marker');

  // 4. Tactical Map evaluate2dLos tolerates NaN coordinates safely
  const TMAP = require('../ui/tactical-map.js');
  const safeLos = TMAP.evaluate2dLos({ x: NaN, y: 10, size: 2 }, { x: 20, y: 10, size: 2 }, []);
  assert.ok(Number.isFinite(safeLos.distanceInches), 'evaluate2dLos must guard NaN coordinates');
});

test('v5.1.0 Beginner Mechanics Guides cover Charge+IMPACT, SURGE vs PIERCE, Elevation Dead Zone & Dice Color Legend', () => {
  const HTP = require('../ui/how-to-play.js');
  const stub = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
  HTP.renderInto(stub, 'overview', {});
  assert.ok(['Dice Arena', 'Table View', 'Army Builder', 'Tools of War', 'Practice a round'].every((label) => stub.innerHTML.includes(label)),
    'Overview must explain the workspaces and offer the worked round');
  HTP.renderInto(stub, 'phases', {});
  assert.ok(stub.innerHTML.includes('How Charging, IMPACT &amp; Melee Work') && stub.innerHTML.includes('keep the higher result'), 'Phases must include Charge & IMPACT deep-dive');
  HTP.renderInto(stub, 'combat', {});
  assert.ok(stub.innerHTML.includes('SURGE vs PIERCE vs CRITICAL HIT vs PRECISION'), 'Combat chapter must include SURGE vs PIERCE comparison table');
  HTP.renderInto(stub, 'terrain', {});
  assert.ok(stub.innerHTML.includes('Elevation Dead Zone') && stub.innerHTML.includes('Close Quarters'), 'Terrain chapter must explain Elevation Dead Zone & Close Quarters');
  assert.ok(HTP.ROOKIE_MISTAKES.some((m) => /Siege Mode/i.test(m.wrong)) && HTP.ROOKIE_MISTAKES.some((m) => /SURGE/i.test(m.wrong)), 'Rookie Mistakes must include Siege Mode & SURGE/PIERCE pitfalls');
  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  const zergling = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'zergling');
  const duel = ENGINE.runFullDuel(marine, zergling, 'shooting', { distance: 10 });
  ARENA.loadDuel(marine, zergling, duel, { size: 'small', modelsAlive: 6 }, { size: 'small', modelsAlive: 12 }, false);
  const consoleStub = { innerHTML: '' };
  ARENA.renderDiceConsole(consoleStub);
  assert.ok(consoleStub.innerHTML.includes('dice-legend-bar') && consoleStub.innerHTML.includes('Armour Save'), 'Idle Arena Dice Console must display plain-English Dice Color Legend');
  ARENA.advanceStep();
  ARENA.renderDiceConsole(consoleStub);
  assert.ok(consoleStub.innerHTML.includes('dice-legend-bar') && consoleStub.innerHTML.includes('TACTICAL FEED'), 'Active Arena Dice Console step must display Tactical Feed & Dice Color Legend');
});

test('v5.2.0 Official Combat Abilities (Passives, Reactions & Bonus Strikes) accurately drive dice math & Arena steps', () => {
  const byId = (id) => UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === id);
  const tank = byId('siege_tank');
  const immortal = byId('immortal');
  const marine = byId('marine');
  const novaS = byId('nova_stealth_mode');
  const specMar = byId('spec_ops_marauder__marauder_');
  const zeratul = byId('zeratul');
  const adept = byId('adept');
  const scarab = byId('scarab');
  const bile = byId('bile_launcher');
  const zealot = byId('zealot');
  const ht = byId('high_templar');
  const ravager = byId('ravager');
  const raven = byId('raven');
  const marauder = byId('marauder');

  // 1. Siege Tank Aftershock Rounds (DMG = Target Size in Siege Mode) + Heavy Plating (TOUGH 1 outside Siege Mode)
  const shock = tank.weapons.find((w) => /shock cannon/i.test(w.name));
  const ctxSiegeVsImm = ENGINE.computeWeaponContext(tank, shock, immortal, { distance: 12, attackerOpts: { siegeMode: true } });
  assert.equal(ctxSiegeVsImm.effDmg, 3, 'Aftershock Rounds must set Siege Shock Cannon DMG to Size 3 vs Immortal');
  const ctxSiegeVsMar = ENGINE.computeWeaponContext(tank, shock, marine, { distance: 12, attackerOpts: { siegeMode: true } });
  assert.equal(ctxSiegeVsMar.effDmg, 2, 'Aftershock Rounds must set Siege Shock Cannon DMG to Size 2 vs Marine');
  const ctxHeavyPlating = ENGINE.computeWeaponContext(marine, marine.weapons[0], tank, { distance: 10, defenderOpts: { siegeMode: false } });
  assert.equal(ctxHeavyPlating.effTough, 1, 'Tank-mode Siege Tank must receive Heavy Plating TOUGH (1)');
  const ctxSiegedNoPlating = ENGINE.computeWeaponContext(marine, marine.weapons[0], tank, { distance: 10, defenderOpts: { siegeMode: true } });
  assert.equal(ctxSiegedNoPlating.effTough, 0, 'Deployed Siege Tank must lose Heavy Plating TOUGH (1)');

  // 2. Immortal Improved Barrier (0 PE Reaction) caps incoming weapon DMG to 1 while Shielded & Shield Overcharge adds TOUGH (2)
  const ctxBarrier = ENGINE.computeWeaponContext(tank, shock, immortal, {
    distance: 12, attackerOpts: { siegeMode: true },
    defenderOpts: { upgrades: ['Shield Overcharge'], activeAbilities: ['Improved Barrier', 'Shield Overcharge'] },
  });
  assert.equal(ctxBarrier.effDmg, 1, 'Improved Barrier must cap Size-3 Aftershock Rounds down to DMG 1 while Shielded');
  assert.equal(ctxBarrier.effTough, 2, 'Shield Overcharge Reaction must grant TOUGH (2) while Shielded');

  // 3. Nova Stealth Mode Head Shot (DMG 3, CONCENTRATED 1) & Spec Ops Marauder Magrail Munitions (PIERCE Armoured 3)
  const c20a = novaS.weapons.find((w) => /c-20a/i.test(w.name));
  const ctxHeadshot = ENGINE.computeWeaponContext(novaS, c20a, immortal, { distance: 12, attackerOpts: { activeAbilities: ['Head Shot'] } });
  assert.equal(ctxHeadshot.effDmg, 3);
  assert.equal(ctxHeadshot.concentratedCap, 1);
  const quad = specMar.weapons.find((w) => /quad k12/i.test(w.name));
  const ctxMagrail = ENGINE.computeWeaponContext(specMar, quad, immortal, { distance: 10, attackerOpts: { activeAbilities: ['Magrail Munitions'] } });
  assert.equal(ctxMagrail.effDmg, 3, 'Magrail Munitions must upgrade Quad K12 to PIERCE Armoured (3)');

  // 4. Zeratul Prophetic Vision locks unmodified 4+ Evade even against Adept Guidance ANTI-EVADE (2)
  const ctxProphetic = ENGINE.computeWeaponContext(adept, adept.weapons[0], zeratul, {
    distance: 10, attackerOpts: { upgrades: ['Guidance'] }, defenderOpts: { activeAbilities: ['Prophetic Vision'] },
  });
  assert.equal(ctxProphetic.evadeEligible, true);
  assert.equal(ctxProphetic.effEvadeTN, 4, 'Prophetic Vision must lock Evade at unmodified 4+ vs ANTI-EVADE (2)');

  // 5. Scarab Nimble auto-Evade & Bile Launcher Biological Structure immune to IMPACT
  const ctxScarab = ENGINE.computeWeaponContext(marine, marine.weapons[0], scarab, { distance: 8 });
  assert.equal(ctxScarab.evadeEligible, true, 'Scarab Nimble must always grant Evade');
  const bileImp = ENGINE.rollImpactHits(zealot, bile, ENGINE.createInitialSquadState(bile, {}), { attackerOpts: { modelsAlive: 3 } });
  assert.equal(bileImp, null, 'Bile Launcher Biological Structure must be immune to IMPACT');

  // 6. Active Bonus Strikes (Psionic Storm, Corrosive Bile, Seeker Missile) execute in BOTH Monte Carlo & Full Duel
  const stormSim = ENGINE.runMonteCarlo(ht, marine, 'shooting', { distance: 8, attackerOpts: { upgrades: ['Psionic Storm'], activeAbilities: ['Psionic Storm'] } }, 350);
  const baseHtSim = ENGINE.runMonteCarlo(ht, marine, 'shooting', { distance: 8, attackerOpts: {} }, 350);
  assert.ok(stormSim.avgDamage > baseHtSim.avgDamage + 1.0, `Psionic Storm must add significant damage (${stormSim.avgDamage} vs ${baseHtSim.avgDamage})`);
  const stormDuel = ENGINE.runFullDuel(ht, marine, 'shooting', { distance: 8, aOpts: { upgrades: ['Psionic Storm'], activeAbilities: ['Psionic Storm'] } });
  assert.ok(stormDuel.steps.some((s) => /Psionic Storm/i.test(s.weaponName)), 'Full Duel must emit animated Psionic Storm step');

  const bileDuel = ENGINE.runFullDuel(ravager, marine, 'shooting', { distance: 10, aOpts: { upgrades: ['Potent Bile'], activeAbilities: ['Corrosive Bile'] } });
  assert.ok(bileDuel.steps.some((s) => /Corrosive Bile/i.test(s.weaponName)), 'Full Duel must emit animated Corrosive Bile step');
  const seekerDuel = ENGINE.runFullDuel(raven, marine, 'shooting', { distance: 10, aOpts: { upgrades: ['Seeker Missile'], activeAbilities: ['Seeker Missile'] } });
  assert.ok(seekerDuel.steps.some((s) => /Seeker Missile/i.test(s.weaponName)), 'Full Duel must emit animated Seeker Missile step');

  // 7. Marauder Concussive Shells reduces incoming Charger Speed by 2" in Full Duel
  const slowDuel = ENGINE.runFullDuel(zealot, marauder, 'both', { distance: 10, bOpts: { activeAbilities: ['Concussive Shells'] }, firstStrike: 'A' });
  const chStep = slowDuel.steps.find((s) => s.phase === 'charge');
  assert.ok(chStep && chStep.chargeInfo.speed === zealot.stats.speed - 2, `Concussive Shells must slow Zealot Charge Speed from ${zealot.stats.speed} to ${zealot.stats.speed - 2}, got ${chStep && chStep.chargeInfo.speed}`);

  // 8. Broad roster coverage: >= 35 units expose parsed toggleable combat abilities & autoPassives populate cleanly
  let coveredUnits = 0;
  for (const u of UNITS_MOD.OFFICIAL_UNITS) {
    const upgs = (u.abilityUpgrades || []).map((a) => a.name);
    const acts = ENGINE.getUnitCombatActiveAbilities(u, upgs);
    const pass = ENGINE.extractUnitPassiveTraits(u, upgs).autoPassives || [];
    if (acts.length > 0 || pass.length > 0) coveredUnits++;
  }
  assert.ok(coveredUnits >= 45, `Expected >=45 official units with active/passive combat abilities wired into sim, got ${coveredUnits}`);
});

test('v5.3.0 Battle Sequence & Dice Roll History tracks step order, weapons, dice pips, goToStep & Recent Battles', () => {
  const zealot = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'zealot');
  const marine = UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === 'marine');
  const duel = ENGINE.runFullDuel(marine, zealot, 'both', { distance: 10.5, firstStrike: 'A' });
  assert.ok(duel.steps.length >= 2, 'Marine Assault+Charge+Melee should emit multiple chronological steps');

  const context = { seed: 1234, templateHits: 3, overrides: { ...ENGINE.DEFAULT_OVERRIDES }, versions: { units: 12 } };
  ARENA.setDistance(10.5);
  ARENA.loadDuel(marine, zealot, duel, { size: 'small', modelsAlive: 6 }, { size: 'small', modelsAlive: 3 }, false, context);
  ARENA.skipToEnd();
  context.versions.units = 13;
  const recorded = ARENA.getRecentDuels()[0];
  assert.equal(recorded.distance, 10.5);
  assert.equal(recorded.context.versions.units, 12);
  assert.equal(recorded.context.seed, 1234);
  ARENA.skipToEnd();
  assert.equal(ARENA.getRecentDuels().filter((entry) => entry.duel === duel).length, 1);

  const histStub = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
  ARENA.renderBattleHistory(histStub);
  assert.ok(histStub.innerHTML.includes('What Happens First'), 'History must include What Happens First turn sequence guide');
  assert.ok(histStub.innerHTML.includes('1st') && histStub.innerHTML.includes('2nd'), 'History must label chronological step order (1st, 2nd, ...)');
  const rifleName = marine.weapons[0].name;
  assert.ok(histStub.innerHTML.includes(rifleName) && histStub.innerHTML.includes('Charge'), `History must show exact weapon (${rifleName}) & charge step used`);
  assert.ok(histStub.innerHTML.includes('Recent Battles'), 'Completed duel must appear in Recent Battles history');

  // Verify goToStep jumps playback to exact earlier step & updates console
  ARENA.goToStep(0);
  assert.equal(ARENA.getPlaybackState().stepIdx, 0, 'goToStep(0) must jump back to Step 1');
  ARENA.stepOnce();
  assert.equal(ARENA.getPlaybackState().stepIdx, 1);
  assert.equal(ARENA.getPlaybackState().playing, false);
  const logTxt = ARENA.formatRollHistoryText(duel, marine, zealot);
  assert.ok(logTxt.includes('1st [Rd 1') && logTxt.includes(rifleName) && logTxt.includes('Turn Sequence:'), 'Copyable roll history log must include full step order & weapons');
});

test('v5.3.1 Deep-Dive Regressions: Vileling Hit debuff, 1x dmgReduction, HT Supply-2 Storm, Firebat FT, D6 Ability Strips & XSS/Deep-Clone', () => {
  const byId = (id) => UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === id);
  const vileling = byId('vileling__zergling_');
  const marine = byId('marine');
  const goliath = byId('goliath');
  const zealot = byId('zealot');
  const ht = byId('high_templar');
  const firebat = byId('firebat');

  // 1. Vileling Debilitating Claws applies -1 Hit debuff to opponent in Full Duel after dealing damage
  let observedDebuff = false;
  for (let i = 0; i < 12 && !observedDebuff; i++) {
    const vd = ENGINE.runFullDuel(vileling, marine, 'melee-duel', { distance: 1, firstStrike: 'A' });
    const aHit = vd.steps.find((s) => s.attackerSide === 'A' && s.batch && s.batch.outcome && s.batch.outcome.damageDealt > 0);
    const bAfter = aHit ? vd.steps.find((s, idx) => idx > vd.steps.indexOf(aHit) && s.attackerSide === 'B' && s.batch && s.batch.ctx) : null;
    if (bAfter && bAfter.batch.ctx.effHitTN > marine.weapons.find((w) => w.phase === 'combat').hit) observedDebuff = true;
  }
  assert.equal(observedDebuff, true, 'Vileling Debilitating Claws must worsen enemy Hit TN after dealing damage');

  // 2. Zealous Round (-2 DMG Reaction) consumes its 2-DMG reduction ONCE across multi-weapon activations (never -4 or -6!)
  for (let t = 0; t < 20; t++) {
    const seq = ENGINE.rollAttackSequence(goliath, zealot, 'assault', {
      distance: 8, defenderOpts: { upgrades: ['Zealous Round'], activeAbilities: ['Zealous Round'] },
    });
    const rawSum = seq.batches.reduce((s, b) => s + (b.rawDamage || 0), 0);
    const dealtSum = seq.batches.reduce((s, b) => s + ((b.outcome && b.outcome.damageDealt) || 0), 0);
    assert.ok((rawSum - dealtSum) <= 2, `Zealous Round must reduce at most 2 DMG per activation, got ${rawSum - dealtSum}`);
  }

  // 3. High Templar Psionic Storm uses 4+ at Supply 2 (Large 3-4 models) and 5+ at Supply 1 (Small 2 models) AND appears in computeD6ProbStrips
  const stripsLarge = ENGINE.computeD6ProbStrips(ht, marine, 'shooting', { distance: 8, attackerOpts: { size: 'large', modelsAlive: 4, upgrades: ['Psionic Storm'], activeAbilities: ['Psionic Storm'] } });
  const stripsSmall = ENGINE.computeD6ProbStrips(ht, marine, 'shooting', { distance: 8, attackerOpts: { size: 'small', modelsAlive: 2, upgrades: ['Psionic Storm'], activeAbilities: ['Psionic Storm'] } });
  const ps2 = stripsLarge.find((s) => /Psionic Storm/i.test(s.weaponName));
  const ps1 = stripsSmall.find((s) => /Psionic Storm/i.test(s.weaponName));
  assert.ok(ps2 && ps2.effHitTN === 4, 'High Templar at Supply 2 (3-4 models) must roll Psionic Storm on 4+ via Our Minds as One');
  assert.ok(ps1 && ps1.effHitTN === 5, 'High Templar at Supply 1 (2 models) must roll Psionic Storm on 5+');

  // 4. Firebat Fire it Up replaces ONLY 1 model (Supply 1) with FT (templateHits=3) + 2 regular models (2*2=4) = 7 dice (not 9!)
  const flamerW = firebat.weapons.find((w) => /perdition/i.test(w.name));
  const fbCtx = ENGINE.computeWeaponContext(firebat, flamerW, marine, { distance: 6, templateHits: 3, attackerOpts: { modelsAlive: 3, activeAbilities: ['Fire it Up'] } });
  assert.equal(fbCtx.totalDice, 7, `Firebat Fire it Up (3m, Sup 1, tplHits=3) must roll 1*3 + 2*2 = 7 dice, got ${fbCtx.totalDice}`);

  // 5. Arena recentDuels deep-clones opts & renderDiceConsole escapes HTML in weaponName
  const mOpts = { size: 'small', modelsAlive: 6, upgrades: ['Slugthrower'] };
  const d = ENGINE.runFullDuel(marine, zealot, 'shooting', { distance: 10, aOpts: mOpts });
  ARENA.loadDuel(marine, zealot, d, mOpts, { size: 'small', modelsAlive: 3 }, false);
  ARENA.skipToEnd();
  mOpts.upgrades.push('SHOULD_NOT_MUTATE');
  assert.equal(ARENA.getRecentDuels()[0].aOpts.upgrades.includes('SHOULD_NOT_MUTATE'), false, 'recentDuels must deep-clone opts');
  const xssDuel = { ...d, steps: [{ ...d.steps[0], weaponName: '<img src=x onerror=1>' }] };
  ARENA.loadDuel(marine, zealot, xssDuel, {}, {}, false);
  ARENA.goToStep(0);
  const dcStub = { innerHTML: '' };
  ARENA.renderDiceConsole(dcStub);
  assert.equal(dcStub.innerHTML.includes('<img src=x'), false, 'renderDiceConsole must HTML-escape weaponName');
});

test('v5.3.2 Deep Invariants: Scarab Explosive Charge self-destruct & 59-unit Monte Carlo Funnel/Quantile conservation', () => {
  const byId = (id) => UNITS_MOD.OFFICIAL_UNITS.find((u) => u.id === id);
  const immortal = byId('immortal');

  // 1. All 3 Scarabs self-destruct immediately after 1 Close Combat Explosive Charge attack in runFullDuel
  for (const scId of ['scarab', 'phasing_scarab', 'solarite_scarab']) {
    const sc = byId(scId);
    const d = ENGINE.runFullDuel(sc, immortal, 'melee-duel', { distance: 6, firstStrike: 'A' });
    const meleeAttacks = d.steps.filter((s) => s.attackerSide === 'A' && s.phase === 'combat');
    assert.equal(meleeAttacks.length, 1, `${scId} must detonate exactly once via Explosive Charge, got ${meleeAttacks.length}`);
    assert.equal(d.finalA.modelsAlive, 0, `${scId} must be removed from the battlefield after Explosive Charge`);
  }

  // 2. Across ALL 59 units with ALL combat abilities active: funnel.avgHits <= attackDice & p10 <= median <= p90
  for (const u of UNITS_MOD.OFFICIAL_UNITS) {
    const upgs = (u.abilityUpgrades || []).map((a) => a.name);
    const acts = ENGINE.getUnitCombatActiveAbilities(u, upgs).map((a) => a.name);
    for (const mode of ['shooting', 'fighting', 'both']) {
      const mc = ENGINE.runMonteCarlo(u, immortal, mode, { distance: 8, attackerOpts: { upgrades: upgs, activeAbilities: acts } }, 200);
      assert.ok(mc.funnel.avgHits <= mc.funnel.attackDice + 0.05, `${u.id} (${mode}) funnel avgHits (${mc.funnel.avgHits}) exceeded attackDice (${mc.funnel.attackDice})`);
      assert.ok(mc.p10Damage <= mc.medianDamage && mc.medianDamage <= mc.p90Damage, `${u.id} (${mode}) quantile inversion`);
    }
  }
});

test('Shared matchup inputs round-trip and seed every Arena dice path', () => {
  const SHARE = require('../ui/matchup-share.js');
  const { OFFICIAL_UNITS: units } = UNITS_MOD;
  const defaults = { size: 'small', modelsAlive: null, upgrades: [], activeAbilities: [], cardBoosts: [], highGround: false, dodge: 0 };
  const start = {
    rollSeed: 0,
    unitAId: 'marine',
    unitBId: 'high_templar',
    combatMode: 'duel',
    firstStrike: 'B',
    distance: 7.5,
    templateHits: 4,
    aOpts: { ...defaults, size: 'large', modelsAlive: 8, highGround: true, dodge: 1, upgrades: ['Combat Shield'] },
    bOpts: { ...defaults, modelsAlive: 2, activeAbilities: ['Psionic Storm'] },
    overrides: { ...ENGINE.DEFAULT_OVERRIDES, evadeBlocksSurge: false },
    customPhotos: { marine: 'private art must stay out of the link' },
  };
  const versions = { units: 100, cards: 88, rules: 50 };
  const code = SHARE.encode(start, defaults, ENGINE.DEFAULT_OVERRIDES, versions);
  const recovered = SHARE.decode(code, units, defaults, ENGINE.DEFAULT_OVERRIDES);
  const { versions: actualVersions, sim, ...actualInputs } = recovered;
  const { customPhotos, ...expectedInputs } = start;
  assert.deepEqual(actualInputs, expectedInputs);
  assert.deepEqual(actualVersions, versions);
  assert.equal(sim, SHARE.SIMULATOR_VERSION);
  assert.equal(SHARE.decode('malformed', units, defaults, ENGINE.DEFAULT_OVERRIDES), null);

  const unitA = units.find((u) => u.id === start.unitAId);
  const unitB = units.find((u) => u.id === start.unitBId);
  const nativeRandom = Math.random;
  try {
    Math.random = () => { throw new Error('Seeded simulation touched global randomness'); };
    const duel = () => ENGINE.runFullDuel(unitA, unitB, recovered.combatMode, {
      ...recovered, random: SHARE.createRandom(recovered.rollSeed),
    });
    assert.ok(duel().steps.length);
    assert.deepEqual(duel(), duel());
    const mc = () => ENGINE.runMonteCarlo(unitB, unitA, 'both', {
      attackerOpts: recovered.bOpts, defenderOpts: recovered.aOpts, distance: recovered.distance,
      random: SHARE.createRandom(recovered.rollSeed),
    }, 300);
    assert.deepEqual(mc(), mc());
    const winRate = () => ENGINE.runDuelWinRate(unitA, unitB, recovered.combatMode, {
      ...recovered, random: SHARE.createRandom(recovered.rollSeed),
    }, 100);
    assert.deepEqual(winRate(), winRate());
  } finally {
    Math.random = nativeRandom;
  }
});

test('Shared portraits retain bundled offline URLs and every roster unit has an official card reference', () => {
  const REFS = require('../data/sc-unit-references.js');
  for (const unit of UNITS_MOD.OFFICIAL_UNITS) {
    const refs = REFS.getUnitReferences(unit);
    assert.ok(refs.length && refs.every(({ url }) => url.startsWith('https://')), unit.id);
  }
  const picture = 'data:image/png;base64,AA==';
  try {
    MODELS_MOD.setCustomPortraits({ siege_tank: picture, marine: 'https://example.com/external.png' });
    assert.equal(MODELS_MOD.getSpritePath('siege_tank', { siegeMode: true }), picture);
    assert.match(MODELS_MOD.getBundledSpritePath('siege_tank', { siegeMode: true }), /siege_tank_siege_mode\.png/);
    assert.match(MODELS_MOD.getSpritePath('marine'), /marine\.png/);
  } finally {
    MODELS_MOD.setCustomPortraits({});
  }
});

test('Siege Tank modes use distinct cached art and the active weapon drives its projectile', () => {
  const tank = UNITS_MOD.OFFICIAL_UNITS.find((unit) => unit.id === 'siege_tank');
  assert.equal(MODELS_MOD.getBundledSpritePath(tank), 'assets/sprites/siege_tank.png?v=8');
  assert.equal(MODELS_MOD.getBundledSpritePath(tank, { siegeMode: true }), 'assets/sprites/siege_tank_siege_mode.png?v=8');
  assert.equal(MODELS_MOD.getBundledSpritePath('siege_tank_siege_mode'), MODELS_MOD.getBundledSpritePath(tank, { siegeMode: true }));
  const effect = (weaponName, id = 'siege_tank') => ARENA.classifyWeaponVfx(
    { weaponName, phase: 'assault' },
    UNITS_MOD.OFFICIAL_UNITS.find((unit) => unit.id === id),
  );
  assert.equal(effect('Twin Cannon').trajectory, 'twin');
  assert.equal(effect('Shock Cannon').trajectory, 'shell');
  assert.equal(effect('C-20A Canister Rifle', 'nova_stealth_mode').trajectory, 'precision');
  assert.equal(effect('Hellfire Shotgun', 'nova_assault_mode').trajectory, 'spread');
  assert.equal(effect('Railguns', 'raven').kind, 'gauss_burst');
  assert.equal(effect('Plasma Discharge', 'ravager').trajectory, 'plasma');
  assert.equal(effect('Bile Bomb', 'bile_launcher').trajectory, 'bile');
});

test('Guided physical attack results match seeded weapon batches', () => {
  const { createRandom } = require('../ui/matchup-share.js');
  const unit = (id) => UNITS_MOD.OFFICIAL_UNITS.find((entry) => entry.id === id);
  const cases = [
    { attacker: 'marine', defender: 'zergling', defense: { evadeGranted: true, tough: 1, dodge: 1 }, evadeBlocksSurge: false },
    { attacker: 'marine', defender: 'stalker', attack: { precision: 2 }, defense: { highGround: true }, evadeBlocksSurge: true },
    { attacker: 'siege_tank', defender: 'zealot', attack: { siegeMode: true }, defense: { dmgReduction: 2, dmgReductionMin1: true } },
    { attacker: 'infested_marine', defender: 'zealot', attack: { upgrades: ['Plagued Munitions'] } },
  ];
  for (const fixture of cases) {
    const attacker = unit(fixture.attacker);
    const defender = unit(fixture.defender);
    const attackerOpts = fixture.attack || {};
    const defenderOpts = fixture.defense || {};
    const weapon = ENGINE.getEffectiveWeapons(attacker, attackerOpts.upgrades, 'assault', attackerOpts)[0];
    const startingState = ENGINE.createInitialSquadState(defender, defenderOpts);
    for (let seed = 1; seed <= 20; seed++) {
      const batch = ENGINE.rollSingleWeaponBatch(attacker, weapon, defender, startingState, {
        attackerOpts, defenderOpts, distance: 10, templateHits: 3,
        overrides: { ...ENGINE.DEFAULT_OVERRIDES, evadeBlocksSurge: fixture.evadeBlocksSurge ?? true },
        random: createRandom(seed),
      });
      assert.equal(batch.skipped, false);
      const result = ENGINE.resolvePhysicalWeaponBatch(defender, startingState, batch.ctx, {
        hits: batch.hits - batch.precisionSaved,
        surge: batch.surgeRoll?.rawDie,
        armor: batch.armorSaved,
        evade: batch.evadeSaved,
      });
      assert.equal(result.armorPool, batch.armorRolls.length);
      assert.equal(result.evadePool, batch.evadeRolls.length);
      assert.equal(result.finalDamageDice, batch.finalDamageDice);
      assert.equal(result.rawDamage, batch.rawDamage);
      assert.deepEqual(result.outcome, batch.outcome);
    }
  }
});

console.log(`\n✅ ALL ${passed} AUTOMATED STARCRAFT TMG VERIFICATION TESTS PASSED!\n`);
