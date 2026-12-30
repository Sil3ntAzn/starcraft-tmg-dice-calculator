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
import path from 'node:path';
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
const LIVE_SYNC = require('../ui/live-sync.js');
const QR = require('../ui/qr.js');
const ARMY = require('../ui/army-builder.js');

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

test('All 59 official units (+ Siege Mode = 60 sprites) have unique HD-2D PNGs (0 duplicates) & official Base Sizes', () => {
  const rootDir = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Z]:)/i, '$1')), '..');
  const hashes = new Set();
  for (const u of UNITS_MOD.OFFICIAL_UNITS) {
    const meta = MODELS_MOD.getModelMeta(u);
    assert.ok(meta && meta.sprite && meta.baseMm, `Missing model meta / base size for ${u.id}`);
    const abs = path.join(rootDir, meta.sprite);
    assert.ok(fs.existsSync(abs), `Missing HD-2D sprite PNG on disk: ${meta.sprite}`);
    const buf = fs.readFileSync(abs);
    assert.ok(buf.length > 5000, `Sprite too small: ${meta.sprite}`);
    // Verify PNG header & uniform 256px height
    assert.equal(buf.readUInt32BE(20), 256, `Sprite ${meta.sprite} height must be 256px`);
    hashes.add(crypto.createHash('md5').update(buf).digest('hex'));
  }
  // Verify Siege Tank Deployed Siege Mode swap sprite
  const siegeMeta = MODELS_MOD.getModelMeta({ id: 'siege_tank' }, { siegeMode: true });
  assert.equal(siegeMeta.sprite, 'assets/sprites/siege_tank_siege_mode.png');
  const siegeBuf = fs.readFileSync(path.join(rootDir, siegeMeta.sprite));
  hashes.add(crypto.createHash('md5').update(siegeBuf).digest('hex'));
  assert.equal(hashes.size, 60, `Expected 60 unique MD5 sprite hashes (0 duplicates), got ${hashes.size}`);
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

console.log(`\n✅ ALL ${passed} AUTOMATED STARCRAFT TMG VERIFICATION TESTS PASSED!\n`);
