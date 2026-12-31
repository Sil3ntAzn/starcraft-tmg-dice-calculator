/**
 * StarCraft TMG — Command Center Army Builder, Live ThriftHammer Cost Calculator,
 * Smart Starter-Set Optimizer, Seed Code/QR Share, Roster View & Whole-Army Auditor.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(typeof globalThis !== 'undefined' ? globalThis : root);
  } else {
    root.SCTMG_ARMY_BUILDER = factory(root);
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (root) {
  'use strict';

  const STORAGE_KEY = 'sctmg_saved_armies_v1';
  const PAINT_KEY = 'sctmg_paint_progress_v1';
  const OWNED_KEY = 'sctmg_owned_boxes_v1';
  const WISHLIST_KEY = 'sctmg_wishlist_v1';
  const TARGET_PRICES_KEY = 'sctmg_target_prices_v1';
  const SHOP_CHECKED_KEY = 'sctmg_shop_checked_v1';
  const PLAYER_META_KEY = 'sctmg_player_meta_v1';
  const PAINT_STAGES = ['Unbuilt', 'Built', 'Primed', 'Battle Ready'];

  let container = null;
  let callbacks = {};
  let subTab = 'builder'; // builder | roster | compare | hobby | prices | cards | catalog | audit
  let roleFilter = 'All';
  let cardTypeFilter = 'All'; // All | faction | tactical
  let budgetFaction = 'Terran';
  let budgetAmount = 150;
  let clashOpponentId = 'zerg-starter-1000';
  let clashOppUserPicked = false;
  let lastClashResult = null;
  let abCompareId = 'zerg-starter-1000';
  let abCompareUserPicked = false;
  let lastAbDiff = null;
  let compareIds = ['marine', 'hydralisk', 'zealot'];
  let hobbyRecipeFilter = 'All';
  let hobbyPaintBrand = 'citadel'; // citadel | vallejo | ap
  let priceWishlistOnly = false;
  let showTokenPack = false;
  let showCoverSheet = true;
  let showSeedImportBar = false;
  let searchQuery = '';
  let savedArmies = [];
  let paintProgress = {};
  let ownedBoxes = {};
  let wishlistSlugs = {};
  let targetPrices = {};
  let shopChecked = {};
  let playerMeta = { playerName: '', eventName: '' };
  let activeArmy = null;

  const PAINT_RECIPES = [
    {
      id: 'terran-raiders',
      faction: 'Terran',
      scheme: "Raynor's Raiders (Cobalt & Gunmetal)",
      swatches: ['#1d4ed8', '#38bdf8', '#475569', '#facc15'],
      steps: [
        { part: 'CMC Armour Plates', citadel: 'Macragge Blue → Nuln Oil → Calgar Blue', vallejo: 'Ultramarine Blue → Black Wash → Magic Blue', ap: 'Ultramarine Blue → Dark Tone → Crystal Blue' },
        { part: 'Undersuit & Rifle', citadel: 'Leadbelcher → Nuln Oil → Stormhost Silver', vallejo: 'Gunmetal → Black Wash → Silver', ap: 'Gun Metal → Dark Tone → Shining Silver' },
        { part: 'Visor & Squad Markings', citadel: 'Averland Sunset → Casandora Yellow → Flash Gitz', vallejo: 'Gold Yellow → Sepia → Moon Yellow', ap: 'Daemonic Yellow → Soft Tone → Moon Dust' },
      ],
    },
    {
      id: 'terran-dominion',
      faction: 'Terran',
      scheme: 'Terran Dominion (Crimson & Charcoal)',
      swatches: ['#b91c1c', '#ef4444', '#334155', '#fbbf24'],
      steps: [
        { part: 'Dominion Armour', citadel: 'Mephiston Red → Agrax Earthshade → Evil Sunz Scarlet', vallejo: 'Bloody Red → Umber Wash → Hot Orange', ap: 'Pure Red → Strong Tone → Dragon Red' },
        { part: 'Pauldrons & Frame', citadel: 'Corvus Black → Eshin Grey → Dawnstone', vallejo: 'Charcoal → Sombre Grey → Wolf Grey', ap: 'Matt Black → Uniform Grey → Ash Grey' },
        { part: 'Gold Trim & Visor', citadel: 'Retributor Armour → Reikland Fleshshade', vallejo: 'Glorious Gold → Flesh Wash', ap: 'Greedy Gold → Flesh Wash' },
      ],
    },
    {
      id: 'zerg-koprulu',
      faction: 'Zerg',
      scheme: 'Koprulu Swarm (Violet Carapace & Bone)',
      swatches: ['#581c87', '#a855f7', '#d6c7a9', '#84cc16'],
      steps: [
        { part: 'Chitin Carapace', citadel: 'Naggaroth Night → Druchii Violet → Genestealer Purple', vallejo: 'Hexed Lichen → Violet Wash → Alien Purple', ap: 'Alien Purple → Purple Tone → Oozing Purple' },
        { part: 'Flesh & Muscle', citadel: 'Rakarth Flesh → Carroburg Crimson → Pallid Wych', vallejo: 'Bonewhite → Red Wash → Off-White', ap: 'Skeleton Bone → Red Tone → Brainmatter Beige' },
        { part: 'Claws, Tusks & Acid', citadel: 'Ushabti Bone + Moot Green glow sacs', vallejo: 'Khaki + Escorpena Green', ap: 'Boney Spikes + Jungle Green' },
      ],
    },
    {
      id: 'protoss-daelaam',
      faction: 'Protoss',
      scheme: 'Daelaam / Golden Armada (Aiur Gold & Cyan)',
      swatches: ['#ca8a04', '#fde047', '#0284c7', '#38bdf8'],
      steps: [
        { part: 'Templar Gold Armour', citadel: 'Retributor Armour → Reikland Fleshshade → Liberator Gold', vallejo: 'Polished Gold → Sepia Wash → Bright Brass', ap: 'Greedy Gold → Soft Tone → Bright Gold' },
        { part: 'Psi Blades & Warp Glow', citadel: 'Aethermatic Blue over White Scar → Baharroth Blue', vallejo: 'Electric Blue → Glacier Blue → White', ap: 'Hydra Turquoise → Plasma Coil Glow' },
        { part: 'Tabards & Cloth', citadel: 'Kantor Blue → Nuln Oil → Teclis Blue', vallejo: 'Imperial Blue → Black Wash → Magic Blue', ap: 'Deep Blue → Dark Tone → Viking Blue' },
      ],
    },
    {
      id: 'protoss-nerazim',
      faction: 'Protoss',
      scheme: 'Nerazim Shadow Tribe (Obsidian & Void Green)',
      swatches: ['#1e293b', '#64748b', '#16a34a', '#4ade80'],
      steps: [
        { part: 'Dark Steel Plates', citadel: 'Iron Warriors → Nuln Oil → Ironbreaker', vallejo: 'Dark Gunmetal → Black Wash → Chainmail', ap: 'Rough Iron → Dark Tone → Plate Mail' },
        { part: 'Warp Blades & Runes', citadel: 'Hexwraith Flame → Moot Green → Gauss Blaster Green', vallejo: 'Escorpena Green → Livery Green → White', ap: 'Greenskin → Venom Wyrm → Gauss Green' },
        { part: 'Shadow Cloaks', citadel: 'Incubi Darkness → Coelia Greenshade → Kabalite Green', vallejo: 'Dark Sea Blue → Blue-Green Wash → Jade Green', ap: 'Deep Ocean → Dark Tone → Scaly Hide' },
      ],
    },
    {
      id: 'protoss-taldarim',
      faction: 'Protoss',
      scheme: "Tal'darim Death Fleet (Black Steel & Crimson)",
      swatches: ['#0f172a', '#991b1b', '#ef4444', '#fca5a5'],
      steps: [
        { part: 'Obsidian Plate', citadel: 'Abaddon Black → Dark Reaper → Fenrisian Grey', vallejo: 'Black → Dark Sea Blue → Sombre Grey', ap: 'Matt Black → Crow Hue → Wolf Grey' },
        { part: 'Crimson Trim & Psi', citadel: 'Khorne Red → Flesh Tearers → Wild Rider Red → White core', vallejo: 'Gory Red → Bloody Red → Orange Fire', ap: 'Chaotic Red → Pure Red → Lava Orange' },
      ],
    },
  ];

  /**
   * Army List Doctor — audits an army for competitive tabletop readiness:
   * Anti-Armour, Anti-Light, Long-Range >=12", Anti-Air reach, Supply density & unspent Gas/Minerals!
   */
  function analyzeArmyWeaknesses(army, val) {
    const a = army || createDefaultArmy('Terran');
    const v = val || validateArmy(a);
    const fac = a.faction || 'Terran';
    const alerts = [];
    let score = 100;

    if (!a.units || !a.units.length) {
      return { score: 0, grade: '—', alerts: [{ severity: 'warn', title: 'Empty Roster', detail: 'Add units or load a 1-click Starter List to run the List Doctor.', suggestedUnitId: '' }] };
    }

    let hasAntiArmour = false;
    let hasAntiLight = false;
    let hasLongRange = false;
    let hasAntiAir = false;
    let maxRange = 0;

    for (const row of a.units) {
      const u = findUnit(row.unitId);
      if (!u) continue;
      const eq = new Set((row.upgrades || []).map((s) => String(s).toLowerCase()));
      const weps = [
        ...(u.weapons || []),
        ...(u.weaponUpgrades || []).filter((w) => eq.has(w.name.toLowerCase())),
      ];
      const traits = (root.SCTMG_ENGINE && root.SCTMG_ENGINE.extractUnitPassiveTraits)
        ? root.SCTMG_ENGINE.extractUnitPassiveTraits(u, row.upgrades || [])
        : null;
      if (traits && traits.extraLongRange >= 12) hasLongRange = true;
      for (const w of weps) {
        const sTags = (w.surge || []).map((t) => String(t).toLowerCase());
        const effStr = String(w.effectsRaw || '').toLowerCase();
        if (sTags.includes('armoured') || /pierce.*armoured|armour breaker/i.test(effStr) || Number(w.dmg) >= 2) hasAntiArmour = true;
        if (sTags.includes('light') || /pierce.*light/i.test(effStr) || /\b(bt|ft)\b/i.test(String(w.roa || '')) || parseInt(w.roa, 10) >= 3) hasAntiLight = true;
        const rng = Number(w.rangeInches) || 0;
        if (rng > maxRange) maxRange = rng;
        if (rng >= 12 || /long range\s*\((\d+)/i.test(effStr)) hasLongRange = true;
        const tgt = String(w.target || '').toLowerCase();
        if (tgt === 'all' || tgt === 'flying') hasAntiAir = true;
      }
      if ((u.tags || []).some((t) => /flying/i.test(t))) hasAntiAir = true;
    }

    const suggest = (role) => {
      const map = {
        aa: { Terran: 'marauder', Zerg: 'ravager', Protoss: 'immortal' },
        al: { Terran: 'firebat', Zerg: 'zergling', Protoss: 'zealot' },
        rng: { Terran: 'siege_tank', Zerg: 'hydralisk', Protoss: 'stalker' },
        air: { Terran: 'goliath', Zerg: 'hydralisk', Protoss: 'stalker' },
      };
      const id = (map[role] && map[role][fac]) || '';
      return findUnit(id) ? id : '';
    };

    if (!hasAntiArmour) {
      score -= 22;
      const sid = suggest('aa');
      const su = findUnit(sid);
      alerts.push({
        severity: 'danger',
        title: 'Weak vs Armoured Targets',
        detail: `No dedicated Anti-Armour (Surge Armoured / Pierce Armoured / 2+ DMG). Heavy tanks & Immortals will wall you.${su ? ` Try adding ${su.name}!` : ''}`,
        suggestedUnitId: sid,
      });
    } else {
      alerts.push({ severity: 'good', title: 'Anti-Armour Covered', detail: 'Army carries Armoured Surge, Pierce, or high-DMG punch.', suggestedUnitId: '' });
    }

    if (!hasAntiLight) {
      score -= 18;
      const sid = suggest('al');
      const su = findUnit(sid);
      alerts.push({
        severity: 'warn',
        title: 'Thin vs Light Swarm Hordes',
        detail: `Low volume of Anti-Light Surge or high-RoA clearing fire — Zerglings & Marines may swarm markers.${su ? ` Consider ${su.name}!` : ''}`,
        suggestedUnitId: sid,
      });
    } else {
      alerts.push({ severity: 'good', title: 'Swarm Clearing Ready', detail: 'Strong volume or Anti-Light Surge/Template tools.', suggestedUnitId: '' });
    }

    if (!hasLongRange) {
      score -= 14;
      const sid = suggest('rng');
      const su = findUnit(sid);
      alerts.push({
        severity: 'warn',
        title: `Short Ranged Reach (Max ${maxRange}")`,
        detail: `No 12"+ ranged threat — enemy High Ground gunlines can poke safely.${su ? ` Add ${su.name} for board reach!` : ''}`,
        suggestedUnitId: sid,
      });
    } else {
      alerts.push({ severity: 'good', title: `Long-Range Threat (${Math.max(12, maxRange)}"+)`, detail: 'Can pressure distant High Ground & center markers.', suggestedUnitId: '' });
    }

    if (!hasAntiAir) {
      score -= 15;
      const sid = suggest('air');
      const su = findUnit(sid);
      alerts.push({
        severity: 'danger',
        title: 'Zero Anti-Air Coverage',
        detail: `No weapon targeting Flying/All — enemy Ravens or Sentries can operate uncontested.${su ? ` Add ${su.name}!` : ''}`,
        suggestedUnitId: sid,
      });
    }

    const minSupTarget = a.mineralLimit >= 2000 ? 12 : 7;
    if (v.totalSupply < minSupTarget) {
      score -= 12;
      alerts.push({
        severity: 'warn',
        title: `Low Objective Supply (${v.totalSupply} Sup)`,
        detail: `For 5-marker missions (${a.mineralLimit || 1000} Min), aim for ${minSupTarget}+ total Supply to hold Sticky Markers.`,
        suggestedUnitId: '',
      });
    }

    if (a.mineralLimit > 0 && (a.mineralLimit - v.mineralsSpent) >= 120) {
      score -= 8;
      alerts.push({
        severity: 'warn',
        title: `${a.mineralLimit - v.mineralsSpent} Unspent Minerals`,
        detail: 'You have enough unspent Minerals left for another squad or key card upgrades!',
        suggestedUnitId: '',
      });
    }
    if (a.gasLimit > 0 && (a.gasLimit - v.gasSpent) >= 30) {
      score -= 6;
      alerts.push({
        severity: 'warn',
        title: `${a.gasLimit - v.gasSpent} Unspent Vespene Gas`,
        detail: 'Spend spare Gas on Tactical Cards for extra Army Slots and per-round abilities!',
        suggestedUnitId: '',
      });
    }
    if (!v.valid) score -= 20;

    score = Math.max(0, Math.min(100, score));
    const grade = score >= 90 ? 'S' : (score >= 80 ? 'A' : (score >= 65 ? 'B' : (score >= 50 ? 'C' : 'D')));
    return { score, grade, alerts };
  }

  /**
   * Computes exact Archon Studio base counts & 5x2mm N52 Neodymium magnet requirements for an army!
   */
  function calculateBaseAndMagnetList(army) {
    const a = army || activeArmy;
    const M = root.SCTMG_MODELS;
    const map = new Map();
    let totalModels = 0;
    let totalMagnets = 0;

    const magnetsForBase = (baseStr) => {
      const s = String(baseStr || '32mm');
      if (s.includes('150')) return 4;
      if (s.includes('100') && !s.includes('40×')) return 3;
      if (s.includes('80') || s.includes('50') || s.includes('Oval')) return 2;
      return 1; // 25mm, 32mm, 40mm
    };

    for (const row of ((a && a.units) || [])) {
      const u = findUnit(row.unitId);
      if (!u) continue;
      const tier = (row.size === 'large' && u.large) ? u.large : u.small;
      const models = Number(tier.models) || 1;
      const base = M ? M.getBaseSize(u, { upgrades: row.upgrades || [] }) : '32mm';
      const magPer = magnetsForBase(base);
      const cur = map.get(base) || { base, models: 0, magnetsPerModel: magPer, totalMagnets: 0, unitNames: new Set() };
      cur.models += models;
      cur.totalMagnets += models * magPer;
      cur.unitNames.add(u.name);
      map.set(base, cur);
      totalModels += models;
      totalMagnets += models * magPer;
    }

    const byBase = Array.from(map.values()).map((x) => ({ ...x, unitNames: Array.from(x.unitNames) }))
      .sort((a1, b1) => b1.models - a1.models);
    return { totalModels, totalMagnets, byBase };
  }

  function uid() {
    return 'arm-' + Math.random().toString(36).slice(2, 9);
  }

  function getAllUnits() {
    return (root.SCTMG_UNITS && root.SCTMG_UNITS.OFFICIAL_UNITS) || [];
  }

  function getFactionCards() {
    return (root.SCTMG_CARDS && root.SCTMG_CARDS.FACTION_CARDS) || [];
  }

  function getTacticalCards() {
    return (root.SCTMG_CARDS && root.SCTMG_CARDS.TACTICAL_CARDS) || [];
  }

  function getStarterLists() {
    return (root.SCTMG_CARDS && root.SCTMG_CARDS.STARTER_LISTS) || [];
  }

  function findUnit(idOrName) {
    const q = String(idOrName || '').toLowerCase();
    return getAllUnits().find((u) => u.id.toLowerCase() === q || u.name.toLowerCase() === q) || null;
  }

  function createDefaultArmy(faction) {
    const fac = faction || 'Terran';
    const fCards = getFactionCards().filter((c) => c.faction === fac);
    const defaultFc = fCards[0] || null;
    return {
      id: uid(),
      name: `${fac} Strike Force`,
      faction: fac,
      mineralLimit: 1000,
      gasLimit: 100,
      factionCardId: defaultFc ? defaultFc.id : '',
      tacticalCardIds: [],
      units: [], // [{ uid, unitId, size: 'small'|'large', upgrades: [] }]
      missions: [],
      deployments: [],
    };
  }

  function dedupeSavedArmies(list) {
    const seen = new Set();
    return (Array.isArray(list) ? list : []).filter((a) => {
      if (!a) return false;
      const normName = String(a.name || '').trim().toLowerCase();
      const normFac = String(a.faction || '').trim().toLowerCase();
      const key = `${normFac}|${normName}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  function loadStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) savedArmies = JSON.parse(raw);
    } catch { savedArmies = []; }
    try {
      const pr = localStorage.getItem(PAINT_KEY);
      if (pr) paintProgress = JSON.parse(pr);
    } catch { paintProgress = {}; }
    try {
      const ob = localStorage.getItem(OWNED_KEY);
      if (ob) ownedBoxes = JSON.parse(ob);
    } catch { ownedBoxes = {}; }
    try {
      const wl = localStorage.getItem(WISHLIST_KEY);
      if (wl) wishlistSlugs = JSON.parse(wl);
    } catch { wishlistSlugs = {}; }
    try {
      const tp = localStorage.getItem(TARGET_PRICES_KEY);
      if (tp) targetPrices = JSON.parse(tp);
    } catch { targetPrices = {}; }
    try {
      const sc = localStorage.getItem(SHOP_CHECKED_KEY);
      if (sc) shopChecked = JSON.parse(sc);
    } catch { shopChecked = {}; }
    try {
      const pm = localStorage.getItem(PLAYER_META_KEY);
      if (pm) playerMeta = { playerName: '', eventName: '', ...JSON.parse(pm) };
    } catch { playerMeta = { playerName: '', eventName: '' }; }

    if (!Array.isArray(savedArmies) || !savedArmies.length) {
      const starter = buildFromStarter(getStarterLists()[0]);
      savedArmies = [starter || createDefaultArmy('Terran')];
    } else {
      // Auto-dedupe duplicate starter or same-named entries from earlier sessions
      savedArmies = dedupeSavedArmies(savedArmies);
      if (!savedArmies.length) {
        const starter = buildFromStarter(getStarterLists()[0]);
        savedArmies = [starter || createDefaultArmy('Terran')];
      }
    }
    activeArmy = savedArmies[0];
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(savedArmies));
      localStorage.setItem(PAINT_KEY, JSON.stringify(paintProgress));
      localStorage.setItem(OWNED_KEY, JSON.stringify(ownedBoxes));
      localStorage.setItem(WISHLIST_KEY, JSON.stringify(wishlistSlugs));
      localStorage.setItem(TARGET_PRICES_KEY, JSON.stringify(targetPrices));
      localStorage.setItem(SHOP_CHECKED_KEY, JSON.stringify(shopChecked));
      localStorage.setItem(PLAYER_META_KEY, JSON.stringify(playerMeta));
    } catch { /* ignore */ }
    if (callbacks.onArmyUpdated) callbacks.onArmyUpdated(activeArmy, validateArmy(activeArmy));
  }

  function buildFromStarter(starter) {
    if (!starter) return createDefaultArmy('Terran');
    const fc = getFactionCards().find((c) => c.faction === starter.faction && c.name.toLowerCase() === starter.factionCardName.toLowerCase())
      || getFactionCards().find((c) => c.faction === starter.faction);
    const tIds = [];
    for (const tn of (starter.tacticalCards || [])) {
      const tc = getTacticalCards().find((c) => c.faction === starter.faction && c.name.toLowerCase() === tn.toLowerCase());
      if (tc) tIds.push(tc.id);
    }
    const entries = [];
    for (const uSpec of (starter.units || [])) {
      const u = findUnit(uSpec.name);
      if (u) {
        entries.push({
          uid: uid(),
          unitId: u.id,
          size: (uSpec.size === 'large' && u.large) ? 'large' : 'small',
          upgrades: [],
        });
      }
    }
    return {
      id: uid(),
      name: starter.name,
      faction: starter.faction,
      mineralLimit: starter.mineralLimit || 1000,
      gasLimit: starter.gasLimit || 100,
      factionCardId: fc ? fc.id : '',
      tacticalCardIds: tIds,
      units: entries,
      missions: [],
      deployments: [],
    };
  }

  /**
   * Compute full StarCraft TMG legal mustering summary (Minerals, Vespene Gas, Resource Income,
   * 5 Army Slots used vs available, Unique checks, Faction Tag checks, and ThriftHammer Cost!)
   */
  function validateArmy(army) {
    const a = army || createDefaultArmy('Terran');
    const fc = getFactionCards().find((c) => c.id === a.factionCardId) || null;
    const tCards = (a.tacticalCardIds || []).map((id) => getTacticalCards().find((c) => c.id === id)).filter(Boolean);

    const slotsMax = { Hero: 0, Core: 0, Elite: 0, Support: 0, Air: 0 };
    const slotsUsed = { Hero: 0, Core: 0, Elite: 0, Support: 0, Air: 0 };
    let resourceIncome = 0;
    let gasSpent = 0;
    let mineralsSpent = 0;
    let totalSupply = 0;
    let totalModels = 0;
    const errors = [];
    const warnings = [];
    const costEntries = [];

    if (fc) {
      resourceIncome += Number(fc.resource) || 0;
      for (const k of Object.keys(slotsMax)) slotsMax[k] += Number((fc.slots && fc.slots[k]) || 0);
    } else {
      warnings.push('Select a Faction Card to unlock base Army Slots & Resource income.');
    }

    const tcCounts = new Map();
    for (const tc of tCards) {
      gasSpent += Number(tc.cost) || 0;
      resourceIncome += Number(tc.resource) || 0;
      for (const k of Object.keys(slotsMax)) slotsMax[k] += Number((tc.slots && tc.slots[k]) || 0);
      tcCounts.set(tc.id, (tcCounts.get(tc.id) || 0) + 1);
      if (tc.isUnique && tcCounts.get(tc.id) > 1) {
        errors.push(`Unique Tactical Card "${tc.name}" included more than once.`);
      }
    }

    const unitCounts = new Map();
    const presentUnitNames = new Set((a.units || []).map((r) => { const f = findUnit(r.unitId); return f ? f.name.toLowerCase() : ''; }).filter(Boolean));
    const fcNameLower = fc ? fc.name.toLowerCase() : '';

    for (const row of (a.units || [])) {
      const u = findUnit(row.unitId);
      if (!u) continue;
      const tier = (row.size === 'large' && u.large) ? u.large : u.small;
      const baseCost = Number(tier.cost) || 0;
      const models = Number(tier.models) || 1;
      const supply = Number(tier.supply) || 0;

      // Sub-faction restrictedTo check (Part 9.1.2)
      if (fc && Array.isArray(u.restrictedTo) && u.restrictedTo.length > 0) {
        const okSub = u.restrictedTo.some((r) => r.toLowerCase() === fcNameLower);
        if (!okSub) {
          errors.push(`"${u.name}" requires Faction Card: ${u.restrictedTo.join(' or ')} (current: ${fc.name}).`);
        }
      }
      // Mutual exclusion check (e.g., Nova Assault Mode vs Nova Stealth Mode)
      for (const exc of (u.excludes || [])) {
        if (presentUnitNames.has(exc.toLowerCase())) {
          errors.push(`"${u.name}" cannot be fielded in the same army as "${exc}".`);
        }
      }

      // Upgrade costs
      let upgCost = 0;
      const selSet = new Set((row.upgrades || []).map((s) => String(s).toLowerCase()));
      for (const w of (u.weaponUpgrades || [])) {
        if (selSet.has(w.name.toLowerCase())) {
          upgCost += (row.size === 'large' && w.costL > 0) ? w.costL : w.costS;
        }
      }
      for (const ab of (u.abilityUpgrades || [])) {
        if (selSet.has(ab.name.toLowerCase())) {
          upgCost += (row.size === 'large' && ab.costL > 0) ? ab.costL : ab.costS;
        }
      }

      mineralsSpent += baseCost + upgCost;
      totalSupply += supply;
      totalModels += models;
      if (slotsUsed[u.unitType] != null) slotsUsed[u.unitType] += supply;

      unitCounts.set(u.id, (unitCounts.get(u.id) || 0) + 1);
      if (u.unique && unitCounts.get(u.id) > 1) {
        errors.push(`UNIQUE unit "${u.name}" can only be taken once.`);
      }

      costEntries.push({
        unitId: u.id,
        faction: u.faction,
        models,
        minerals: baseCost + upgCost,
      });
    }

    if (a.mineralLimit > 0 && mineralsSpent > a.mineralLimit) {
      errors.push(`Minerals exceeded: ${mineralsSpent} / ${a.mineralLimit}`);
    }
    if (a.gasLimit > 0 && gasSpent > a.gasLimit) {
      errors.push(`Vespene Gas exceeded: ${gasSpent} / ${a.gasLimit}`);
    }
    for (const k of Object.keys(slotsMax)) {
      if (slotsUsed[k] > slotsMax[k]) {
        errors.push(`${k} Slots exceeded: ${slotsUsed[k]} / ${slotsMax[k]} (add a Tactical Card!)`);
      }
    }

    const totalSlotsMax = Object.values(slotsMax).reduce((x, y) => x + y, 0);
    const totalSlotsUsed = Object.values(slotsUsed).reduce((x, y) => x + y, 0);
    const costSummary = root.SCTMG_PRICES ? root.SCTMG_PRICES.calculateArmyCost(costEntries, ownedBoxes) : null;

    return {
      valid: errors.length === 0,
      errors,
      warnings,
      factionCard: fc,
      tacticalCards: tCards,
      mineralsSpent,
      mineralLimit: a.mineralLimit,
      gasSpent,
      gasLimit: a.gasLimit,
      resourceIncome,
      totalSupply,
      totalModels,
      slotsMax,
      slotsUsed,
      totalSlotsMax,
      totalSlotsUsed,
      costSummary,
    };
  }

  function encodeSeed(army) {
    const compact = {
      n: army.name,
      f: army.faction,
      ml: army.mineralLimit,
      gl: army.gasLimit,
      fc: army.factionCardId,
      tc: army.tacticalCardIds,
      u: army.units.map((x) => [x.unitId, x.size === 'large' ? 1 : 0, x.upgrades || []]),
    };
    const json = JSON.stringify(compact);
    try {
      return 'SC1-' + btoa(unescape(encodeURIComponent(json))).replace(/=+$/, '');
    } catch {
      return json;
    }
  }

  function decodeSeed(seedStr) {
    const s = String(seedStr || '').trim();
    if (!s) return null;
    try {
      const payload = s.startsWith('SC1-') ? decodeURIComponent(escape(atob(s.slice(4)))) : s;
      const obj = JSON.parse(payload);
      if (!obj || !obj.f) return null;
      return {
        id: uid(),
        name: obj.n || `${obj.f} Imported Force`,
        faction: obj.f,
        mineralLimit: Number(obj.ml) || 1000,
        gasLimit: Number(obj.gl) || 100,
        factionCardId: obj.fc || '',
        tacticalCardIds: Array.isArray(obj.tc) ? obj.tc : [],
        units: (obj.u || []).map((row) => ({
          uid: uid(),
          unitId: row[0],
          size: row[1] ? 'large' : 'small',
          upgrades: Array.isArray(row[2]) ? row[2] : [],
        })),
        missions: [],
        deployments: [],
      };
    } catch {
      return null;
    }
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function cleanBoostDescription(name, desc) {
    const nm = String(name || '').trim();
    const ds = String(desc || '').trim();
    if (!nm || !ds) return ds;
    const escapedNm = nm.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return ds.replace(new RegExp(`^${escapedNm}\\s*[:\\-–—]\\s*`, 'i'), '').trim();
  }

  function renderCostBanner(val) {
    const cs = val.costSummary;
    if (!cs) return '';
    const st = cs.starterRecommendation;
    const hasOwned = cs.ownedBoxesTotal > 0;
    const nextExpansions = (root.SCTMG_PRICES && root.SCTMG_PRICES.CATALOG || [])
      .filter((c) => c.faction === activeArmy.faction && (c.kind === 'unit' || c.kind === 'hero') && !(ownedBoxes[c.slug] > 0))
      .slice(0, 2);
    return `
      <div class="th-cost-banner">
        <div class="th-cost-head">
          <div>
            <strong>💰 Live ThriftHammer Army Buy Cost</strong>
            <span class="muted"> (Synced ${root.SCTMG_PRICES ? root.SCTMG_PRICES.LAST_UPDATED_DATE : ''} · 25 SKUs${hasOwned ? ` · 📦 ${cs.ownedBoxesTotal} Owned Boxes Applied` : ''})</span>
          </div>
          <div class="inline-controls">
            <button type="button" class="btn btn-xs" id="btnAbOpenCollection">📦 My Owned Boxes (${cs.ownedBoxesTotal})</button>
            <a href="https://thrifthammer.com/products/?category=starcraft" target="_blank" rel="noopener" class="btn btn-xs">🛒 ThriftHammer ↗</a>
          </div>
        </div>
        <div class="th-cost-kpis">
          ${hasOwned ? `
          <div class="th-kpi th-kpi-owned">
            <span>📦 Remaining to Buy</span>
            <strong>${cs.remainingPrice <= 0 ? '$0.00 🎉' : `$${cs.remainingPrice.toFixed(2)}`}</strong>
            <small>${cs.remainingPrice <= 0 ? '100% covered by your collection!' : `${cs.remainingBoxes} box${cs.remainingBoxes === 1 ? '' : 'es'} left · Saved $${cs.ownedSavings.toFixed(2)} owned`}</small>
          </div>` : ''}
          <div class="th-kpi">
            <span>Single-Box Street</span>
            <strong>$${cs.totalPrice.toFixed(2)}</strong>
            <small>MSRP $${cs.totalMsrp.toFixed(2)} (${cs.pctOffMsrp}% off)</small>
          </div>
          <div class="th-kpi th-kpi-save">
            <span>You Save vs MSRP</span>
            <strong>$${cs.savingsVsMsrp.toFixed(2)}</strong>
            <small>${cs.totalBoxes} box${cs.totalBoxes === 1 ? '' : 'es'}${cs.unpricedCount ? ` · ${cs.unpricedCount} upcoming Wave 3/4` : ''}</small>
          </div>
          <div class="th-kpi">
            <span>Value Efficiency</span>
            <strong>${cs.mineralsPerDollar} Min/$</strong>
            <small>Minerals per USD spent</small>
          </div>
          ${st ? `
          <div class="th-kpi th-kpi-starter">
            <span>🌟 Starter Set Optimizer</span>
            <strong>$${st.optimizedPrice.toFixed(2)}</strong>
            <small>Save an extra <strong>$${st.extraSavingsVsSingleBoxes.toFixed(2)}</strong> with <a href="${esc(st.starterUrl)}" target="_blank" rel="noopener">${esc(st.starterName)}</a>!</small>
          </div>` : ''}
        </div>
        ${cs.boxBreakdown.length ? `
          <div class="th-box-chips">
            ${cs.boxBreakdown.map((b) => `
              <a class="th-box-chip ${b.fullyOwned ? 'th-box-owned' : ''}" href="${esc(b.url)}" target="_blank" rel="noopener" title="${esc(b.bestRetailer)} · MSRP $${b.msrp.toFixed(2)}">
                <span>${b.fullyOwned ? '✓ ' : `${b.boxesToBuy || b.boxes}× `}${esc(b.boxName)}</span>
                <strong>${b.fullyOwned ? '$0 OWNED' : `$${(hasOwned ? b.remainingPrice : b.subPrice).toFixed(2)}`}</strong>
                ${!b.fullyOwned && b.pctOff > 0 ? `<em class="pct-off">-${b.pctOff}%</em>` : ''}
              </a>
            `).join('')}
          </div>` : ''}
        ${hasOwned && nextExpansions.length ? `
          <div class="muted" style="font-size:11.5px;margin-top:8px;">
            🚀 <strong>Next Expansion Ideas (${esc(activeArmy.faction)}):</strong>
            ${nextExpansions.map((x) => `<a href="${esc(x.url)}" target="_blank" rel="noopener">${esc(x.name)} ($${x.price.toFixed(2)})</a>`).join(' · ')}
          </div>` : ''}
      </div>
    `;
  }

  /**
   * Smart ThriftHammer Budget Builder: given a faction & USD budget (factoring in Owned Boxes),
   * selects the highest Minerals-per-Dollar legal box bundle and constructs a playable tabletop list!
   */
  function buildBudgetShoppingPlan(faction, budgetUsd, customOwned) {
    const P = root.SCTMG_PRICES;
    const fac = faction || 'Terran';
    const rawBudget = (budgetUsd === '' || budgetUsd == null) ? 150 : Number(budgetUsd);
    const budget = Number.isFinite(rawBudget) ? Math.max(0, Math.min(2000, rawBudget)) : 150;
    const ownedMap = customOwned && typeof customOwned === 'object' ? customOwned : ownedBoxes;
    if (!P) return null;

    const modelPool = {};
    let ownedCountUsed = 0;
    for (const [slug, qtyRaw] of Object.entries(ownedMap || {})) {
      const qty = Math.max(0, Math.floor(Number(qtyRaw) || 0));
      if (!qty) continue;
      const prod = P.getProductBySlug(slug);
      if (prod && prod.faction === fac && prod.contents) {
        ownedCountUsed += qty;
        for (const [uk, cnt] of Object.entries(prod.contents)) {
          modelPool[uk] = (modelPool[uk] || 0) + cnt * qty;
        }
      }
    }

    const cart = new Map();
    let spent = 0;
    let msrpTotal = 0;
    const addProductToCart = (prod) => {
      spent = +(spent + prod.price).toFixed(2);
      msrpTotal = +(msrpTotal + prod.msrp).toFixed(2);
      const cur = cart.get(prod.slug) || { ...prod, qty: 0 };
      cur.qty += 1;
      cart.set(prod.slug, cur);
      for (const [uk, cnt] of Object.entries(prod.contents || {})) {
        modelPool[uk] = (modelPool[uk] || 0) + cnt;
      }
    };

    // 1. Prefer Faction Starter Set first if not already owned and it fits in budget!
    const starter = (P.STARTER_SETS || []).find((s) => s.faction === fac);
    const alreadyOwnsStarter = starter && (Number(ownedMap[starter.slug]) || 0) > 0;
    if (starter && !alreadyOwnsStarter && starter.price <= budget) {
      addProductToCart(starter);
    }

    // 2. Greedily add highest Minerals/$ expansion kits that fit remaining budget (no duplicate unique heroes)
    const candidates = (P.CATALOG || [])
      .filter((c) => c.faction === fac && (c.kind === 'unit' || c.kind === 'hero') && c.price > 0 && c.contents && Object.keys(c.contents).length)
      .map((c) => {
        let mins = 0;
        let hasUniqueHero = false;
        for (const [uk, cnt] of Object.entries(c.contents)) {
          const u = findUnit(uk);
          if (!u || !u.small) continue;
          if (u.unique) hasUniqueHero = true;
          const useLarge = u.large && cnt >= u.large.models;
          mins += useLarge ? u.large.cost : u.small.cost;
        }
        return { ...c, boxMinerals: mins, hasUniqueHero, minPerDollar: mins > 0 ? +(mins / c.price).toFixed(2) : 0 };
      })
      .filter((c) => c.boxMinerals > 0)
      .sort((a, b) => (b.minPerDollar - a.minPerDollar) || (a.price - b.price));

    let guard = 0;
    while (guard++ < 12) {
      const rem = +(budget - spent).toFixed(2);
      const next = candidates.find((c) => {
        if (c.price > rem + 0.001) return false;
        if (c.hasUniqueHero) {
          // Don't buy a duplicate hero box if we already own/carted that hero
          for (const uk of Object.keys(c.contents)) {
            const u = findUnit(uk);
            if (u && u.unique && (modelPool[uk] || 0) >= 1) return false;
          }
        }
        // Keep variety: prefer kits not yet bought twice
        const inCart = cart.get(c.slug);
        if (inCart && inCart.qty >= 2) return false;
        return true;
      });
      if (!next) break;
      addProductToCart(next);
    }

    // 3. Build playable unit entries from combined modelPool (exclude 0-mineral summons from slot list)
    const playableUnits = [];
    let totalMinerals = 0;
    let totalModels = 0;
    for (const [uk, availRaw] of Object.entries(modelPool)) {
      const u = findUnit(uk);
      if (!u || !u.small || u.small.cost <= 0) continue;
      let avail = availRaw;
      if (u.unique) {
        if (avail >= u.small.models) {
          playableUnits.push({ unitId: u.id, name: u.name, unitType: u.unitType, size: 'small', models: u.small.models, cost: u.small.cost });
          totalMinerals += u.small.cost;
          totalModels += u.small.models;
        }
        continue;
      }
      while (avail >= u.small.models && playableUnits.length < 14) {
        if (u.large && avail >= u.large.models) {
          playableUnits.push({ unitId: u.id, name: u.name, unitType: u.unitType, size: 'large', models: u.large.models, cost: u.large.cost });
          totalMinerals += u.large.cost;
          totalModels += u.large.models;
          avail -= u.large.models;
        } else {
          playableUnits.push({ unitId: u.id, name: u.name, unitType: u.unitType, size: 'small', models: u.small.models, cost: u.small.cost });
          totalMinerals += u.small.cost;
          totalModels += u.small.models;
          avail -= u.small.models;
        }
      }
    }

    const boxesToBuy = Array.from(cart.values());
    return {
      faction: fac,
      budgetUsd: budget,
      spentUsd: +spent.toFixed(2),
      remainingUsd: +Math.max(0, budget - spent).toFixed(2),
      msrpTotal: +msrpTotal.toFixed(2),
      savingsUsd: +Math.max(0, msrpTotal - spent).toFixed(2),
      boxesToBuy,
      playableUnits,
      totalMinerals,
      totalModels,
      mineralsPerDollar: spent > 0 ? +(totalMinerals / spent).toFixed(1) : 0,
      ownedCountUsed,
    };
  }

  /**
   * Smart Upgrade Optimizer ("Spend My Spare Minerals"):
   * Evaluates every unequipped official card upgrade on every squad in the army that fits
   * within remaining spare Minerals, ranking them by Combat DMG + Survivability/Utility ROI per Mineral!
   */
  function optimizeSpareMinerals(army, val) {
    const a = army || activeArmy;
    const v = val || validateArmy(a);
    const E = root.SCTMG_ENGINE;
    if (!a || !a.units || !a.units.length || !E) return { spareMinerals: 0, recommendations: [] };

    const spareMinerals = a.mineralLimit > 0 ? Math.max(0, a.mineralLimit - v.mineralsSpent) : 9999;
    const targets = E.CANONICAL_TARGETS || [];
    const tLight = targets.find((t) => /zergling|marine/i.test(t.label)) || targets[0];
    const tArm = targets.find((t) => /stalker|marauder|immortal/i.test(t.label)) || targets[targets.length - 1];
    const recs = [];

    for (const row of a.units) {
      const u = findUnit(row.unitId);
      if (!u) continue;
      const tier = (row.size === 'large' && u.large) ? u.large : u.small;
      const eqSet = new Set((row.upgrades || []).map((s) => String(s).toLowerCase()));
      const allUpgs = [...(u.weaponUpgrades || []), ...(u.abilityUpgrades || [])];
      const candidates = allUpgs.filter((up) => {
        if (eqSet.has(String(up.name || '').toLowerCase())) return false;
        const c = (row.size === 'large' && up.costL > 0) ? up.costL : up.costS;
        return c > 0 && c <= spareMinerals;
      });
      if (!candidates.length) continue;

      const mode = (u.weapons || []).some((w) => w.phase === 'assault') ? 'both' : 'fighting';
      const baseLight = tLight ? E.runMonteCarlo(u, tLight, mode, { attackerOpts: { size: row.size, modelsAlive: tier.models, upgrades: row.upgrades || [] }, distance: 10 }, 250).avgDamage : 0;
      const baseArm = tArm ? E.runMonteCarlo(u, tArm, mode, { attackerOpts: { size: row.size, modelsAlive: tier.models, upgrades: row.upgrades || [] }, distance: 10 }, 250).avgDamage : 0;

      for (const up of candidates) {
        const cost = (row.size === 'large' && up.costL > 0) ? up.costL : up.costS;
        const nextUpgs = [...(row.upgrades || []), up.name];
        const upLight = tLight ? E.runMonteCarlo(u, tLight, mode, { attackerOpts: { size: row.size, modelsAlive: tier.models, upgrades: nextUpgs }, distance: 10 }, 250).avgDamage : 0;
        const upArm = tArm ? E.runMonteCarlo(u, tArm, mode, { attackerOpts: { size: row.size, modelsAlive: tier.models, upgrades: nextUpgs }, distance: 10 }, 250).avgDamage : 0;
        const deltaDmg = +(((upLight - baseLight) + (upArm - baseArm)) * 0.5).toFixed(2);
        const txt = String(up.text || up.effectsRaw || '');
        let utilityBonus = 0;
        const tags = [];
        if (/Hit Points.*by 1|Kinetic Foam/i.test(txt + up.name)) { utilityBonus += 2.2; tags.push('+1 HP/model'); }
        if (/LONG RANGE|Grooved Spines|Laser Targeting/i.test(txt + up.name)) { utilityBonus += 1.6; tags.push('16" Long Range'); }
        if (/Evade|Lurking|Burrow/i.test(txt + up.name)) { utilityBonus += 1.5; tags.push('Evade Defense'); }
        if (/IMPACT|My Life for Aiur|Charge/i.test(txt + up.name)) { utilityBonus += 1.4; tags.push('Charge Impact'); }
        if (deltaDmg > 0.15) tags.unshift(`+${deltaDmg} avg DMG`);
        const impactScore = +(Math.max(0.2, Math.max(0, deltaDmg) * 2.4 + utilityBonus)).toFixed(2);
        const roiPer10Min = +((impactScore / Math.max(10, cost)) * 10).toFixed(2);
        recs.push({
          rowUid: row.uid,
          unitId: u.id,
          unitName: u.name,
          upgradeName: up.name,
          cost,
          deltaDmg,
          impactScore,
          roiPer10Min,
          summary: tags.join(' · ') || 'Tactical card upgrade',
        });
      }
    }
    recs.sort((x, y) => (y.roiPer10Min - x.roiPer10Min) || (y.impactScore - x.impactScore));
    return { spareMinerals: a.mineralLimit > 0 ? spareMinerals : null, recommendations: recs.slice(0, 6) };
  }

  const META_THREAT_IDS = [
    'marine', 'marauder', 'goliath', 'siege_tank',
    'zergling', 'roach', 'hydralisk', 'ravager',
    'zealot', 'adept', 'stalker', 'immortal',
  ];

  /**
   * Computes a 12-Threat Tournament Matchup Heat Matrix for the active army vs
   * the top 4 Terran, 4 Zerg, and 4 Protoss competitive staples!
   */
  function computeMetaMatchupMatrix(army) {
    const a = army || activeArmy;
    const E = root.SCTMG_ENGINE;
    if (!a || !a.units || !a.units.length || !E) return null;
    const threats = META_THREAT_IDS.map((id) => findUnit(id)).filter(Boolean);
    const rows = a.units.map((entry) => {
      const u = findUnit(entry.unitId);
      if (!u) return null;
      const tier = (entry.size === 'large' && u.large) ? u.large : u.small;
      const mode = (u.weapons || []).some((w) => w.phase === 'assault') ? 'both' : 'fighting';
      const cells = threats.map((th) => {
        const thTier = th.small || { models: 1, cost: 100 };
        const sim = E.runMonteCarlo(u, th, mode, {
          attackerOpts: { size: entry.size, modelsAlive: tier.models, upgrades: entry.upgrades || [] },
          defenderOpts: { size: 'small', modelsAlive: thTier.models },
          distance: 10,
        }, 220);
        const effHp = thTier.models * (th.stats.hp || 1) + (th.stats.shield || 0);
        const pctPool = Math.min(100, Math.round((sim.avgDamage / Math.max(1, effHp)) * 100));
        return { threatId: th.id, threatFaction: th.faction, avgDamage: sim.avgDamage, wipePct: Math.round(sim.wipeProb * 100), pctPool };
      });
      return { unitId: u.id, name: u.name, models: tier.models, cost: tier.cost, cells };
    }).filter(Boolean);

    const byFaction = ['Terran', 'Zerg', 'Protoss'].map((fac) => {
      const idxs = threats.map((t, i) => (t.faction === fac ? i : -1)).filter((i) => i >= 0);
      let sumBest = 0;
      for (const ti of idxs) {
        const bestPct = Math.max(0, ...rows.map((r) => (r.cells[ti] ? r.cells[ti].pctPool : 0)));
        sumBest += bestPct;
      }
      const rating = idxs.length ? Math.round(sumBest / idxs.length) : 0;
      return { faction: fac, rating };
    });

    return { threats, rows, byFaction };
  }

  function evaluateTargetPriceAlerts(catalog, targetsMap) {
    const cat = Array.isArray(catalog) ? catalog : ((root.SCTMG_PRICES && root.SCTMG_PRICES.CATALOG) || []);
    const tMap = targetsMap || targetPrices || {};
    const alerts = [];
    for (const [slug, rawTarget] of Object.entries(tMap)) {
      const target = Number(rawTarget);
      if (!Number.isFinite(target) || target <= 0) continue;
      const item = cat.find((c) => c.slug === slug);
      if (!item) continue;
      const current = Number(item.price) || 0;
      const hit = current > 0 && current <= target;
      alerts.push({
        slug: item.slug,
        name: item.name,
        faction: item.faction,
        currentPrice: current,
        targetPrice: target,
        savingsBelowTarget: hit ? +(target - current).toFixed(2) : 0,
        deltaAboveTarget: hit ? 0 : +(current - target).toFixed(2),
        bestRetailer: item.bestRetailer || 'ThriftHammer',
        url: item.url,
        hit,
      });
    }
    alerts.sort((a, b) => (Number(b.hit) - Number(a.hit)) || (a.deltaAboveTarget - b.deltaAboveTarget));
    return {
      trackedCount: alerts.length,
      hitCount: alerts.filter((a) => a.hit).length,
      alerts,
    };
  }

  /**
   * v4.0.0: "What Should I Buy Next?" Expansion Roadmap (ThriftHammer Powered)
   * Simulates adding each unowned faction box to the active army and ranks the top 5
   * purchases by List Doctor improvement, playable Minerals/$1, and live US discount!
   */
  function computeNextBuyRoadmap(army, customOwned) {
    const P = root.SCTMG_PRICES;
    if (!P || !Array.isArray(P.CATALOG)) return [];
    const baseArmy = army || activeArmy || createDefaultArmy('Terran');
    const fac = baseArmy.faction || 'Terran';
    const ownedMap = customOwned && typeof customOwned === 'object' ? customOwned : ownedBoxes;
    const baseDoc = analyzeArmyWeaknesses(baseArmy);
    const baseScore = baseDoc ? baseDoc.score : 0;

    const candidates = P.CATALOG.filter((c) => (
      c.faction === fac
      && (c.kind === 'unit' || c.kind === 'hero' || c.kind === 'starter')
      && c.price > 0
      && c.contents && Object.keys(c.contents).length > 0
      && !(Number(ownedMap[c.slug]) > 0)
    ));

    const ranked = [];
    for (const box of candidates) {
      const addedUnits = [];
      let boxMinerals = 0;
      let totalBoxModels = 0;
      for (const [uk, cnt] of Object.entries(box.contents || {})) {
        const uDef = findUnit(uk);
        totalBoxModels += Number(cnt) || 0;
        if (!uDef || !uDef.small) continue;
        if (uDef.unique && (baseArmy.units || []).some((r) => r.unitId === uDef.id)) continue;
        const useLarge = Boolean(uDef.large && cnt >= uDef.large.models);
        const sz = useLarge ? 'large' : 'small';
        boxMinerals += useLarge ? uDef.large.cost : uDef.small.cost;
        addedUnits.push({ uid: `sim_${uDef.id}`, unitId: uDef.id, size: sz, upgrades: [] });
      }
      if (!addedUnits.length || boxMinerals <= 0) continue;

      const hypArmy = {
        ...baseArmy,
        units: [...(baseArmy.units || []), ...addedUnits],
      };
      const hypDoc = analyzeArmyWeaknesses(hypArmy);
      const doctorGain = hypDoc ? Math.max(0, hypDoc.score - baseScore) : 0;
      const resolvedGaps = (baseDoc && hypDoc)
        ? (baseDoc.findings || []).filter((f) => f.level !== 'ok' && !(hypDoc.findings || []).some((hf) => hf.level !== 'ok' && hf.title === f.title)).map((f) => f.title)
        : [];
      const minPerDollar = +(boxMinerals / box.price).toFixed(1);
      const pctOff = Number(box.pctOff) || 0;
      const compositeScore = +(minPerDollar * 4 + doctorGain * 2.2 + pctOff * 0.8 + (box.kind === 'starter' ? 14 : 0)).toFixed(1);

      ranked.push({
        slug: box.slug,
        name: box.name,
        kind: box.kind,
        price: box.price,
        msrp: box.msrp,
        pctOff,
        bestRetailer: box.bestRetailer,
        url: box.url,
        boxMinerals,
        totalBoxModels,
        minPerDollar,
        doctorGain,
        resolvedGaps,
        compositeScore,
        unitsSummary: addedUnits.map((a) => {
          const u = findUnit(a.unitId);
          return u ? `${u.name}${a.size === 'large' ? ' (L)' : ''}` : a.unitId;
        }),
      });
    }

    ranked.sort((a, b) => b.compositeScore - a.compositeScore);
    return ranked.slice(0, 5);
  }

  /**
   * v4.0.0: Side-by-Side Army List A/B Tester
   * Compares two army drafts across Minerals, Gas, List Doctor score, Real ThriftHammer $ cost,
   * 12-Threat Tournament Matrix diff, and Head-to-Head 300-game Skirmish Clash!
   */
  function compareTwoArmyLists(armyA, armyB, clashTrials) {
    if (!armyA || !armyB) return null;
    const valA = validateArmy(armyA);
    const valB = validateArmy(armyB);
    const docA = analyzeArmyWeaknesses(armyA);
    const docB = analyzeArmyWeaknesses(armyB);
    const costA = valA.costSummary ? valA.costSummary.bestTotalPrice : 0;
    const costB = valB.costSummary ? valB.costSummary.bestTotalPrice : 0;
    const mtxA = (armyA.units && armyA.units.length) ? computeMetaMatchupMatrix(armyA, 120) : null;
    const mtxB = (armyB.units && armyB.units.length) ? computeMetaMatchupMatrix(armyB, 120) : null;

    const threatDiffs = [];
    if (mtxA && mtxB) {
      for (let i = 0; i < mtxA.threats.length; i++) {
        const th = mtxA.threats[i];
        const bestA = Math.max(0, ...mtxA.rows.map((r) => (r.cells[i] ? (Number(r.cells[i].pctPool) || 0) : 0)));
        const bestB = Math.max(0, ...mtxB.rows.map((r) => (r.cells[i] ? (Number(r.cells[i].pctPool) || 0) : 0)));
        threatDiffs.push({
          threatName: th.name,
          faction: th.faction,
          pctA: bestA,
          pctB: bestB,
          delta: bestA - bestB,
        });
      }
    }

    let clash = null;
    const E = root.SCTMG_ENGINE;
    if (E && E.runArmyClash && armyA.units.length && armyB.units.length) {
      const toRoster = (arm) => arm.units.map((r) => {
        const u = findUnit(r.unitId);
        if (!u) return null;
        const tier = (r.size === 'large' && u.large) ? u.large : u.small;
        return { unit: u, opts: { size: r.size, modelsAlive: tier.models, upgrades: r.upgrades || [] } };
      }).filter(Boolean);
      clash = E.runArmyClash(toRoster(armyA), toRoster(armyB), { distance: 10 }, Math.max(60, Number(clashTrials) || 300));
    }

    return {
      nameA: armyA.name,
      nameB: armyB.name,
      factionA: armyA.faction,
      factionB: armyB.faction,
      mineralsA: valA.mineralsSpent,
      mineralsB: valB.mineralsSpent,
      gasA: valA.gasSpent,
      gasB: valB.gasSpent,
      supplyA: valA.totalSupply,
      supplyB: valB.totalSupply,
      squadsA: armyA.units.length,
      squadsB: armyB.units.length,
      doctorScoreA: docA ? docA.score : 0,
      doctorScoreB: docB ? docB.score : 0,
      doctorGradeA: docA ? docA.grade : '—',
      doctorGradeB: docB ? docB.grade : '—',
      costA: +costA.toFixed(2),
      costB: +costB.toFixed(2),
      costDelta: +(costA - costB).toFixed(2),
      clashWinPctA: clash ? Math.round((clash.winRateA || 0) * 100) : null,
      clashWinPctB: clash ? Math.round((clash.winRateB || 0) * 100) : null,
      threatDiffs,
      winsA: threatDiffs.filter((t) => t.delta >= 5).length,
      winsB: threatDiffs.filter((t) => t.delta <= -5).length,
    };
  }

  /**
   * v4.0.0: Collection Value, "Pile of Shame" Tracker & Consolidated Paint Shopping List
   */
  function computeHobbyPortfolio(customOwned, customPaint, customArmies, brandKey) {
    const P = root.SCTMG_PRICES;
    const ownedMap = customOwned && typeof customOwned === 'object' ? customOwned : ownedBoxes;
    const pMap = customPaint && typeof customPaint === 'object' ? customPaint : paintProgress;
    const armiesList = Array.isArray(customArmies) ? customArmies : savedArmies;
    const brand = ['citadel', 'vallejo', 'ap'].includes(brandKey) ? brandKey : 'citadel';

    let boxesOwned = 0;
    let totalStreetValue = 0;
    let totalMsrpValue = 0;
    let ownedModels = 0;
    const ownedFactions = new Set();

    if (P && P.getProductBySlug) {
      for (const [slug, qtyRaw] of Object.entries(ownedMap || {})) {
        const qty = Math.max(0, Math.floor(Number(qtyRaw) || 0));
        if (!qty) continue;
        const prod = P.getProductBySlug(slug);
        if (!prod) continue;
        boxesOwned += qty;
        totalStreetValue += qty * (Number(prod.price) || 0);
        totalMsrpValue += qty * (Number(prod.msrp) || 0);
        if (prod.faction && ['Terran', 'Zerg', 'Protoss'].includes(prod.faction)) ownedFactions.add(prod.faction);
        if (prod.contents) {
          for (const cnt of Object.values(prod.contents)) ownedModels += (Number(cnt) || 0) * qty;
        }
      }
    }

    const seenUids = new Set();
    let totalTrackedSquads = 0;
    let battleReadySquads = 0;
    let pileOfShameSquads = 0;
    for (const arm of armiesList) {
      if (arm && arm.faction) ownedFactions.add(arm.faction);
      for (const row of (arm && arm.units) || []) {
        if (!row || !row.uid || seenUids.has(row.uid)) continue;
        seenUids.add(row.uid);
        totalTrackedSquads++;
        const st = pMap[row.uid] || 'Unbuilt';
        if (st === 'Battle Ready') battleReadySquads++;
        else pileOfShameSquads++;
      }
    }
    const pctPainted = totalTrackedSquads > 0 ? Math.round((battleReadySquads / totalTrackedSquads) * 100) : 0;

    const paintSet = new Set();
    const targetFacs = ownedFactions.size ? ownedFactions : new Set([activeArmy ? activeArmy.faction : 'Terran']);
    for (const rec of PAINT_RECIPES) {
      if (!targetFacs.has(rec.faction)) continue;
      for (const st of (rec.steps || [])) {
        const raw = String(st[brand] || '');
        for (const piece of raw.split(/[→+,]+/)) {
          const clean = piece.replace(/\(.*?\)|glow sacs/gi, '').trim();
          if (clean.length >= 3) paintSet.add(clean);
        }
      }
    }

    return {
      boxesOwned,
      ownedModels,
      totalStreetValue: +totalStreetValue.toFixed(2),
      totalMsrpValue: +totalMsrpValue.toFixed(2),
      totalSavedVsMsrp: Math.max(0, +(totalMsrpValue - totalStreetValue).toFixed(2)),
      totalTrackedSquads,
      battleReadySquads,
      pileOfShameSquads,
      pctPainted,
      brand,
      paintShoppingList: [...paintSet].slice(0, 18),
    };
  }

  function renderPriceExplorer() {
    const P = root.SCTMG_PRICES;
    if (!P) return '<div class="card"><p>ThriftHammer pricing data not loaded.</p></div>';
    const q = searchQuery.toLowerCase();
    const list = (P.CATALOG || []).filter((c) => {
      if (priceWishlistOnly && !wishlistSlugs[c.slug] && !(Number(targetPrices[c.slug]) > 0)) return false;
      return !q || c.name.toLowerCase().includes(q) || c.faction.toLowerCase().includes(q) || (c.sku || '').toLowerCase().includes(q);
    });
    const wishlistCount = Object.values(wishlistSlugs || {}).filter(Boolean).length;
    const alertEval = evaluateTargetPriceAlerts(P.CATALOG || [], targetPrices);
    const activeVal = validateArmy(activeArmy);
    const cartComp = (P.calculateStoreCartComparison && activeVal && activeVal.costSummary)
      ? P.calculateStoreCartComparison(activeVal.costSummary.boxBreakdown)
      : null;
    const unownedBoxes = ((activeVal && activeVal.costSummary && activeVal.costSummary.boxBreakdown) || [])
      .map((b) => ({ ...b, qtyToBuy: b.boxesToBuy != null ? Number(b.boxesToBuy) : Number(b.boxes) || 0 }))
      .filter((b) => b.qtyToBuy > 0);
    const byCheapestStore = new Map();
    for (const bx of unownedBoxes) {
      const storeName = bx.bestRetailer || 'ThriftHammer';
      if (!byCheapestStore.has(storeName)) byCheapestStore.set(storeName, []);
      byCheapestStore.get(storeName).push(bx);
    }
    let ownedCount = 0;
    let ownedValue = 0;
    for (const item of (P.CATALOG || [])) {
      const qty = Number(ownedBoxes[item.slug]) || 0;
      if (qty > 0) { ownedCount += qty; ownedValue += qty * item.price; }
    }
    const plan = buildBudgetShoppingPlan(budgetFaction, budgetAmount);
    return `
      ${alertEval.hitCount > 0 ? `
        <div class="target-hit-banner" id="thTargetHitBanner">
          <div class="inline-controls" style="justify-content:space-between;flex-wrap:wrap;gap:8px;align-items:flex-start;">
            <div>
              <strong>🎯 TARGET PRICE ALERT! ${alertEval.hitCount} tracked box${alertEval.hitCount === 1 ? '' : 'es'} hit your buy target:</strong>
              <div class="th-box-chips" style="margin-top:6px;">
                ${alertEval.alerts.filter((a) => a.hit).map((a) => `
                  <a class="th-box-chip target-hit-chip" href="${esc(a.url)}" target="_blank" rel="noopener">
                    <span>🎯 ${esc(a.name.replace(/^StarCraft\s+/i, ''))}</span>
                    <strong>$${a.currentPrice.toFixed(2)}</strong>
                    <em>≤ $${a.targetPrice.toFixed(0)} at ${esc(a.bestRetailer)} ↗</em>
                  </a>
                `).join('')}
              </div>
            </div>
            <button type="button" id="btnClearTargets" class="btn btn-xs">✕ Clear Targets</button>
          </div>
        </div>` : ''}

      ${cartComp && cartComp.boxesNeeded > 0 && cartComp.stores.length ? `
        <!-- CHEAPEST-STORE CART SPLITTER (SAVE ON SHIPPING VS SPLIT LOWEST) -->
        <div class="card" style="margin-bottom:14px;">
          <div class="card-head">
            <h3 class="card-title">🏪 Smart Cheapest-Store Cart Splitter — ${esc(activeArmy.name)} (${cartComp.boxesNeeded} Unowned Box${cartComp.boxesNeeded === 1 ? '' : 'es'})</h3>
            <span class="tag-pill">Split-Store Floor: <strong>$${cartComp.splitLowestTotal.toFixed(2)}</strong></span>
          </div>
          <div class="card-body table-scroll">
            <p class="muted" style="font-size:12px;margin-top:0;">Compare buying all unowned boxes for your active army from <strong>one single US store</strong> (saving multiple shipping fees!) vs splitting across individual lowest-price retailers:</p>
            <table class="audit-table cart-splitter-table">
              <thead><tr><th>US Retailer</th><th>Coverage</th><th class="col-hide-mob">In Stock</th><th>Total</th><th>vs Split</th><th>Link</th></tr></thead>
              <tbody>
                ${cartComp.stores.map((st, idx) => `
                  <tr class="${idx === 0 && st.fullCoverage ? 'heat-high' : ''}">
                    <td><strong>${idx === 0 && st.fullCoverage ? '🏆 ' : ''}${esc(st.retailer)}</strong></td>
                    <td><span class="tag-pill">${st.coveredCount}/${st.totalNeeded}${st.fullCoverage ? ' ✓' : ''}</span></td>
                    <td class="col-hide-mob">${st.inStockCount}/${st.totalNeeded}</td>
                    <td><strong>$${st.combinedTotal.toFixed(2)}</strong></td>
                    <td class="${st.deltaVsSplit <= 5 ? 'txt-good' : 'muted'}">${st.deltaVsSplit <= 0.01 ? '🔥 Best' : `+$${st.deltaVsSplit.toFixed(2)}`}</td>
                    <td><a href="${esc(st.url)}" target="_blank" rel="noopener" class="btn btn-xs btn-primary">Shop ↗</a></td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
            ${unownedBoxes.length ? `
              <div class="shop-checklist-box" style="margin-top:12px;">
                <div class="inline-controls" style="justify-content:space-between;margin-bottom:6px;flex-wrap:wrap;">
                  <strong>🛒 Missing Boxes Shopping Checklist (${unownedBoxes.filter((b) => shopChecked[b.slug]).length}/${unownedBoxes.length} Checked Off)</strong>
                  <div class="inline-controls">
                    <span class="muted" style="font-size:11.5px;">Grouped by cheapest US store</span>
                    ${unownedBoxes.some((b) => shopChecked[b.slug]) ? '<button type="button" id="btnClearShopChecked" class="btn btn-xs">↺ Reset</button>' : ''}
                  </div>
                </div>
                <div class="shop-store-groups">
                  ${[...byCheapestStore.entries()].map(([store, items]) => `
                    <div class="shop-store-group">
                      <div class="shop-store-head"><strong>🏪 ${esc(store)}</strong> <span class="tag-pill">$${items.reduce((s, x) => s + x.price * x.qtyToBuy, 0).toFixed(2)}</span></div>
                      ${items.map((bx) => `
                        <div class="shop-chk-row ${shopChecked[bx.slug] ? 'shop-done' : ''}">
                          <label class="shop-chk-label">
                            <input type="checkbox" data-shop-chk="${esc(bx.slug)}" ${shopChecked[bx.slug] ? 'checked' : ''} />
                            <span><strong>${bx.qtyToBuy}×</strong> ${esc(bx.boxName.replace(/^StarCraft\s+/i, ''))} — <b>$${(bx.price * bx.qtyToBuy).toFixed(2)}</b></span>
                          </label>
                          <a href="${esc(bx.url)}" target="_blank" rel="noopener" class="btn btn-xs">Deal ↗</a>
                        </div>
                      `).join('')}
                    </div>
                  `).join('')}
                </div>
              </div>` : ''}
          </div>
        </div>` : ''}

      <!-- SMART THRIFTHAMMER BUDGET BUILDER -->
      <div class="card" style="margin-bottom:14px;">
        <div class="card-head">
          <h3 class="card-title">🛒 ThriftHammer Smart Budget Builder (Auto-Optimized US Shopping List)</h3>
          <div class="inline-controls">
            <div class="tab-strip">
              ${['Terran', 'Zerg', 'Protoss'].map((f) => `<button type="button" class="tab-btn ${budgetFaction === f ? 'active' : ''}" data-budget-fac="${f}">${f}</button>`).join('')}
            </div>
            <div class="tab-strip">
              ${[100, 150, 200, 250].map((amt) => `<button type="button" class="tab-btn ${budgetAmount === amt ? 'active' : ''}" data-budget-amt="${amt}">$${amt}</button>`).join('')}
            </div>
            <label style="font-size:12px;">Custom $ <input type="number" id="abBudgetCustom" class="input-xs" min="0" max="2000" step="10" value="${budgetAmount}" /></label>
          </div>
        </div>
        <div class="card-body">
          ${plan ? (() => {
            const cheapestKit = (P.CATALOG || [])
              .filter((c) => c.faction === budgetFaction && c.price > 0 && c.contents && Object.keys(c.contents).length)
              .sort((a, b) => a.price - b.price)[0];
            return `
            <div class="th-cost-kpis" style="margin-bottom:10px;">
              <div class="th-kpi">
                <span>New Cart Total</span>
                <strong>$${plan.spentUsd.toFixed(2)}</strong>
                <small>$${plan.remainingUsd.toFixed(2)} under $${plan.budgetUsd} budget${plan.ownedCountUsed ? ` · +${plan.ownedCountUsed} owned box(es)` : ''}</small>
              </div>
              <div class="th-kpi th-kpi-save">
                <span>Saved vs MSRP</span>
                <strong>$${plan.savingsUsd.toFixed(2)}</strong>
                <small>MSRP $${plan.msrpTotal.toFixed(2)}</small>
              </div>
              <div class="th-kpi th-kpi-starter">
                <span>Playable Army Size</span>
                <strong>${plan.totalMinerals} Min</strong>
                <small>${plan.playableUnits.length} squads · ${plan.totalModels} models (${plan.mineralsPerDollar} Min/$)</small>
              </div>
            </div>
            ${plan.boxesToBuy.length ? `
              <div class="th-box-chips" style="margin-bottom:10px;">
                ${plan.boxesToBuy.map((b) => `
                  <a class="th-box-chip" href="${esc(b.url)}" target="_blank" rel="noopener" title="Best: ${esc(b.bestRetailer)} · MSRP $${b.msrp.toFixed(2)}">
                    <span>${b.qty}× ${esc(b.name.replace(/^StarCraft\s+/i, ''))}</span>
                    <strong>$${(b.price * b.qty).toFixed(2)}</strong>
                    ${b.pctOff > 0 ? `<em class="pct-off">-${b.pctOff}%</em>` : ''}
                  </a>
                `).join('')}
              </div>` : `<p class="muted" style="margin:0 0 10px;">💡 No ${esc(budgetFaction)} boxes fit under a $${plan.budgetUsd} budget${cheapestKit ? ` (cheapest kit is <strong>${esc(cheapestKit.name.replace(/^StarCraft\s+/i, ''))}</strong> at <strong>$${cheapestKit.price.toFixed(2)}</strong>)` : ''} — raise your budget or check off Owned Boxes below!</p>`}
            <div class="inline-controls" style="justify-content:space-between;flex-wrap:wrap;">
              <div class="muted" style="font-size:12px;">
                <strong>Playable Units Included:</strong>
                ${plan.playableUnits.map((u) => `${esc(u.name)} (${u.size === 'large' ? 'L' : 'S'} · ${u.cost}m)`).join(' · ') || 'None yet'}
              </div>
              ${plan.playableUnits.length ? `<button type="button" id="btnLoadBudgetArmy" class="btn btn-sm btn-primary">⚡ Load This ${plan.totalMinerals}-Min List into Army Builder</button>` : ''}
            </div>
          `; })() : ''}
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h3 class="card-title">💰 ThriftHammer Prices, Hot Deals &amp; Wishlist (${list.length} SKUs)</h3>
          <div class="inline-controls">
            <button type="button" id="btnAbWishlistFilter" class="btn btn-sm ${priceWishlistOnly ? 'btn-primary' : ''}">⭐ Wishlist (${wishlistCount})</button>
            <input type="search" id="abPriceSearch" class="input-sm" placeholder="Filter StarCraft SKU, unit, faction..." value="${esc(searchQuery)}" />
            <a href="${esc(P.SOURCE_URL)}" target="_blank" rel="noopener" class="btn btn-sm btn-primary">Open ThriftHammer ↗</a>
          </div>
        </div>
        <div class="card-body">
          <div class="beginner-helper-strip" style="margin-bottom:12px;">
            <div>
              📦 <strong>My Collection:</strong> <strong>${ownedCount}</strong> box${ownedCount === 1 ? '' : 'es'} owned (est. street value <strong>$${ownedValue.toFixed(2)}</strong>) — check off boxes you already own and Army Builder automatically deducts them to show your exact remaining cost!
            </div>
            <div class="inline-controls">
              ${(P.STARTER_SETS || []).map((st) => {
                const has = (Number(ownedBoxes[st.slug]) || 0) > 0;
                return `<button type="button" class="btn btn-xs ${has ? 'btn-primary' : ''}" data-own-toggle="${esc(st.slug)}">${has ? '✓ Own ' : '+ Own '}${esc(st.faction)} Starter</button>`;
              }).join('')}
              ${ownedCount > 0 ? '<button type="button" class="btn btn-xs btn-danger" id="btnClearOwned">Clear Owned</button>' : ''}
            </div>
          </div>
          ${(() => {
            const roadmap = computeNextBuyRoadmap(activeArmy, ownedBoxes);
            if (!roadmap.length) return '';
            return `
              <div class="min-dollar-strip next-buy-roadmap">
                <div class="min-dollar-head">🚀 <strong>What Should I Buy Next? — Top ${roadmap.length} ${esc(activeArmy.faction)} Expansions (Doctor Gain + Minerals/$ + Live Street Deals):</strong></div>
                <div class="next-buy-grid">
                  ${roadmap.map((rk, i) => {
                    const isWish = Boolean(wishlistSlugs[rk.slug]);
                    return `
                      <div class="next-buy-card">
                        <div class="next-buy-head">
                          <span class="unique-pill">#${i + 1}</span>
                          <strong>${esc(rk.name.replace(/^StarCraft\s+/i, ''))}</strong>
                          <strong class="price-best" style="font-size:14px;">$${rk.price.toFixed(2)}</strong>
                        </div>
                        <div class="muted" style="font-size:11px;margin:4px 0;">
                          +${rk.boxMinerals} Min (${rk.minPerDollar} Min/$) · ${rk.pctOff > 0 ? `<em class="pct-off">-${rk.pctOff}%</em> · ` : ''}${esc(rk.bestRetailer)}
                          ${rk.doctorGain > 0 ? ` · <strong class="txt-good">+${rk.doctorGain} Doctor</strong>` : ''}
                        </div>
                        ${rk.resolvedGaps.length ? `<div style="font-size:11px;margin-bottom:5px;">✅ Fixes: <span class="txt-good">${esc(rk.resolvedGaps.slice(0, 2).join(', '))}</span></div>` : `<div class="muted" style="font-size:11px;margin-bottom:5px;">Includes: ${esc(rk.unitsSummary.slice(0, 3).join(', '))}</div>`}
                        <div class="inline-controls">
                          <button type="button" class="btn btn-xs ${isWish ? 'btn-primary' : ''}" data-wish-toggle="${esc(rk.slug)}">${isWish ? '★ Wishlisted' : '☆ Wishlist'}</button>
                          <a href="${esc(rk.url)}" target="_blank" rel="noopener" class="btn btn-xs btn-primary">Best Deal ↗</a>
                        </div>
                      </div>
                    `;
                  }).join('')}
                </div>
              </div>
            `;
          })()}
          <p class="muted" style="margin-top:0">Live US street prices vs official Archon Studio MSRP across eBay, Warpfire Minis, Miniature Market, Frontline Gaming, Noble Knight Games, and Archon Studio. Last synced: <strong>${esc(P.LAST_UPDATED)}</strong>.</p>
          <div class="price-grid">
            ${list.map((item) => {
              const qtyOwned = Number(ownedBoxes[item.slug]) || 0;
              const isWish = Boolean(wishlistSlugs[item.slug]);
              const isHotDeal = Number(item.pctOff) >= 20;
              const tgtPrice = Number(targetPrices[item.slug]) || 0;
              const hitTarget = tgtPrice > 0 && item.price <= tgtPrice;
              return `
              <div class="price-card ${qtyOwned > 0 ? 'price-card-owned' : ''} ${hitTarget ? 'price-card-target-hit' : ''}">
                <div class="price-card-top">
                  <div>
                    <span class="faction-pill faction-${item.faction.toLowerCase()}">${esc(item.faction)}</span>
                    ${item.sku ? `<span class="sku-pill">${esc(item.sku)}</span>` : ''}
                    ${qtyOwned > 0 ? `<span class="discount-badge">✓ OWNED ×${qtyOwned}</span>` : ''}
                    ${hitTarget ? `<span class="target-hit-pill">🎯 TARGET HIT!</span>` : ''}
                  </div>
                  <div class="inline-controls" style="gap:4px;">
                    ${isHotDeal ? `<span class="hot-deal-badge">🔥 HOT -${item.pctOff}%</span>` : (item.pctOff > 0 ? `<span class="discount-badge">-${item.pctOff}% vs MSRP</span>` : '')}
                    <button type="button" class="btn btn-xs ${isWish ? 'btn-primary' : ''}" data-wish-toggle="${esc(item.slug)}" title="Toggle personal Wishlist">${isWish ? '★' : '☆'}</button>
                  </div>
                </div>
                <h4 class="price-card-title">${esc(item.name)}</h4>
                <div class="price-hero-row">
                  <span class="price-best">$${item.price.toFixed(2)}</span>
                  <span class="price-msrp">MSRP $${item.msrp.toFixed(2)}</span>
                  <span class="price-retailer">Best: ${esc(item.bestRetailer)}</span>
                </div>
                ${(item.retailers && item.retailers.length) ? `
                  <table class="mini-retailer-table">
                    <thead><tr><th>Retailer</th><th>Price</th><th>Off</th><th>Stock</th></tr></thead>
                    <tbody>
                      ${item.retailers.slice(0, 5).map((r) => `
                        <tr>
                          <td>${esc(r.retailer)}</td>
                          <td><strong>$${r.price.toFixed(2)}</strong></td>
                          <td>${esc(r.discount)}</td>
                          <td class="${r.inStock ? 'stock-in' : 'stock-out'}">${esc(r.stockLabel)}</td>
                        </tr>
                      `).join('')}
                    </tbody>
                  </table>` : ''}
                <div style="margin-top:8px;display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap;">
                  <div class="inline-controls">
                    <span class="muted" style="font-size:11.5px;">📦 Owned:</span>
                    <button type="button" class="btn btn-xs" data-own-delta="${esc(item.slug)}|-1">−</button>
                    <strong style="min-width:18px;text-align:center;">${qtyOwned}</strong>
                    <button type="button" class="btn btn-xs btn-primary" data-own-delta="${esc(item.slug)}|1">+</button>
                  </div>
                  <label class="inline-controls" style="font-size:11.5px;" title="Set a Target Price alert — highlights when ThriftHammer drops at or below your price!">
                    🎯 <input type="number" class="input-xs th-target-inp" min="0" max="500" step="1" placeholder="Target $" data-th-target="${esc(item.slug)}" value="${tgtPrice > 0 ? tgtPrice : ''}" />
                  </label>
                  <a href="${esc(item.url)}" target="_blank" rel="noopener" class="btn btn-xs btn-primary">View Deal ↗</a>
                </div>
              </div>
            `;
            }).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function renderCardVault() {
    const fCards = getFactionCards();
    const tCards = getTacticalCards();
    const all = [...fCards, ...tCards];
    const q = searchQuery.toLowerCase();
    const filtered = all.filter((c) => {
      if (roleFilter !== 'All' && c.faction !== roleFilter) return false;
      if (cardTypeFilter === 'faction' && !c.isFactionCard) return false;
      if (cardTypeFilter === 'tactical' && c.isFactionCard) return false;
      if (!q) return true;
      return c.name.toLowerCase().includes(q)
        || (c.boosts || []).some((b) => (b.name || '').toLowerCase().includes(q) || (b.description || '').toLowerCase().includes(q));
    });
    const activeTcSet = new Set(activeArmy.tacticalCardIds || []);
    return `
      <div class="card">
        <div class="card-head">
          <h3 class="card-title">🃏 Official StarCraft TMG Card Vault (${filtered.length} / ${all.length} Cards)</h3>
          <div class="inline-controls">
            <div class="tab-strip">
              ${['All', 'Terran', 'Zerg', 'Protoss'].map((f) => `<button type="button" class="tab-btn ${roleFilter === f ? 'active' : ''}" data-ab-cat-filter="${f}">${f}</button>`).join('')}
            </div>
            <div class="tab-strip">
              <button type="button" class="tab-btn ${cardTypeFilter === 'All' ? 'active' : ''}" data-ab-ctype="All">All (${all.length})</button>
              <button type="button" class="tab-btn ${cardTypeFilter === 'faction' ? 'active' : ''}" data-ab-ctype="faction">Faction (${fCards.length})</button>
              <button type="button" class="tab-btn ${cardTypeFilter === 'tactical' ? 'active' : ''}" data-ab-ctype="tactical">Tactical (${tCards.length})</button>
            </div>
            <input type="search" id="abCardSearch" class="input-sm" placeholder="Search card name or ability..." value="${esc(searchQuery)}" />
          </div>
        </div>
        <div class="card-body">
          <div class="catalog-grid">
            ${filtered.map((c) => {
              const slotTxt = Object.entries(c.slots || {}).filter(([, v]) => v > 0).map(([k, v]) => `+${v} ${k}`).join(' · ') || 'No extra slots';
              const isEquip = c.isFactionCard ? activeArmy.factionCardId === c.id : activeTcSet.has(c.id);
              const sameFac = c.faction === activeArmy.faction;
              return `
                <div class="catalog-card faction-border-${c.faction.toLowerCase()} ${isEquip ? 'price-card-owned' : ''}">
                  <div class="catalog-card-head">
                    <div>
                      <span class="faction-pill faction-${c.faction.toLowerCase()}">${esc(c.faction)}</span>
                      <span class="tag-pill">${c.isFactionCard ? '👑 Faction Card' : `🧪 ${c.cost} Gas`}</span>
                      ${c.isUnique ? '<span class="unique-pill">UNIQUE</span>' : ''}
                    </div>
                    <span class="tag-pill">+${c.resource || 0} Res</span>
                  </div>
                  <h4 class="price-card-title">${esc(c.name)}</h4>
                  <div class="muted" style="font-size:11.5px;margin-bottom:6px;">Slots: <strong>${esc(slotTxt)}</strong></div>
                  <div class="abilities-mini">
                    ${(c.boosts || []).map((b) => `<div style="font-size:12px;line-height:1.45;">• ${esc(b.description || b.name)}</div>`).join('')}
                  </div>
                  ${sameFac ? `
                    <div class="catalog-actions">
                      <button type="button" class="btn btn-xs ${isEquip ? 'btn-primary' : ''}" data-vault-equip="${c.isFactionCard ? 'fc' : 'tc'}|${esc(c.id)}">
                        ${isEquip ? '✓ Equipped in Army' : (c.isFactionCard ? '👑 Set Faction Card' : '+ Add Tactical Card')}
                      </button>
                    </div>` : ''}
                </div>
              `;
            }).join('') || '<p class="muted">No matching cards.</p>'}
          </div>
        </div>
      </div>
    `;
  }

  function renderWholeArmyAudit() {
    if (!root.SCTMG_ENGINE || !activeArmy || !activeArmy.units.length) {
      return '<div class="card"><div class="card-body"><p class="muted">Add units to your army list first to run the Army vs Army Clash Simulator &amp; Whole-Army Lethality Auditor.</p></div></div>';
    }
    const starters = getStarterLists();
    const isSameStarter = (id) => {
      if (!id || !activeArmy) return true;
      if (id === 'saved:' + activeArmy.id) return true;
      const st = starters.find((s) => s.id === id);
      return Boolean(st && st.faction === activeArmy.faction && st.name === activeArmy.name);
    };
    const fallbackOpp = starters.find((s) => s.faction !== activeArmy.faction) || starters[0];
    if (fallbackOpp && !abCompareUserPicked && isSameStarter(abCompareId)) abCompareId = fallbackOpp.id;
    if (fallbackOpp && !clashOppUserPicked && isSameStarter(clashOpponentId)) clashOpponentId = fallbackOpp.id;
    const oppOptions = [
      ...starters.map((s) => ({ id: s.id, label: `⚡ ${s.name}` })),
      ...savedArmies.filter((a) => a.id !== activeArmy.id).map((a) => ({ id: 'saved:' + a.id, label: `🛡️ Saved: ${a.name} (${a.faction})` })),
    ];
    const cl = lastClashResult;
    const winPctA = cl ? Math.round(cl.winRateA * 100) : 50;
    const winPctB = cl ? Math.round(cl.winRateB * 100) : 50;

    const rows = activeArmy.units.map((entry) => {
      const u = findUnit(entry.unitId);
      if (!u) return null;
      const tier = (entry.size === 'large' && u.large) ? u.large : u.small;
      const mode = (u.weapons || []).some((w) => w.phase === 'assault') ? 'shooting' : 'fighting';
      const bench = root.SCTMG_ENGINE.runTargetBenchmark(u, mode, {
        attackerOpts: { size: entry.size, modelsAlive: tier.models, upgrades: entry.upgrades || [] },
      });
      return { u, entry, tier, mode, bench };
    }).filter(Boolean);

    const targets = root.SCTMG_ENGINE.CANONICAL_TARGETS;
    return `
      <!-- v4.0.0: SIDE-BY-SIDE ARMY LIST A/B TESTER -->
      <div class="card">
        <div class="card-head">
          <h3 class="card-title">⚖️ Army List A/B Tester (Compare Two Drafts Side-by-Side)</h3>
          <div class="inline-controls">
            <label style="font-size:12px;">Compare vs List B:
              <select id="abCompareListSel" class="input-sm">
                ${oppOptions.map((o) => `<option value="${esc(o.id)}" ${abCompareId === o.id ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
              </select>
            </label>
            <button type="button" id="btnAbRunDiff" class="btn btn-sm btn-primary">⚖️ Run A/B Diff</button>
          </div>
        </div>
        <div class="card-body">
          ${!lastAbDiff ? '<p class="muted" style="margin:0;">Compare your active list (<strong>' + esc(activeArmy.name) + '</strong>) against any other saved draft or Starter List across List Doctor score, real ThriftHammer $ cost delta, 300-game head-to-head Clash win rate, and 12-Threat Tournament Matrix swings!</p>' : `
            <div class="ab-metrics-grid" style="margin-bottom:10px;">
              <div class="metric-tile">
                <span>🩺 List Doctor Grade</span>
                <strong style="white-space:nowrap;">${lastAbDiff.doctorGradeA} (${lastAbDiff.doctorScoreA}) vs ${lastAbDiff.doctorGradeB} (${lastAbDiff.doctorScoreB})</strong>
                <div class="muted" style="font-size:11px;">List A delta: <strong class="${lastAbDiff.doctorScoreA >= lastAbDiff.doctorScoreB ? 'txt-good' : 'txt-danger'}">${lastAbDiff.doctorScoreA >= lastAbDiff.doctorScoreB ? '+' : ''}${lastAbDiff.doctorScoreA - lastAbDiff.doctorScoreB} pts</strong></div>
              </div>
              <div class="metric-tile">
                <span>💰 ThriftHammer Street Cost</span>
                <strong>$${lastAbDiff.costA.toFixed(2)} vs $${lastAbDiff.costB.toFixed(2)}</strong>
                <div class="muted" style="font-size:11px;">${lastAbDiff.costDelta <= 0 ? `<strong class="txt-good">List A saves $${Math.abs(lastAbDiff.costDelta).toFixed(2)}</strong>` : `<strong class="txt-danger">List A costs +$${lastAbDiff.costDelta.toFixed(2)}</strong>`}</div>
              </div>
              <div class="metric-tile">
                <span>⚔️ 300-Game Head-to-Head</span>
                <strong>${lastAbDiff.clashWinPctA != null ? `${lastAbDiff.clashWinPctA}% vs ${lastAbDiff.clashWinPctB}%` : '—'}</strong>
                <div class="muted" style="font-size:11px;">${esc(lastAbDiff.nameA)} vs ${esc(lastAbDiff.nameB)}</div>
              </div>
              <div class="metric-tile">
                <span>🎯 12-Threat Matrix Edge</span>
                <strong>A wins ${lastAbDiff.winsA} · B wins ${lastAbDiff.winsB}</strong>
                <div class="muted" style="font-size:11px;">${lastAbDiff.mineralsA}m/${lastAbDiff.supplyA} Sup vs ${lastAbDiff.mineralsB}m/${lastAbDiff.supplyB} Sup</div>
              </div>
            </div>
            <div class="table-scroll">
              <table class="audit-table">
                <thead><tr><th>Meta Threat</th><th>List A Best Kill %</th><th>List B Best Kill %</th><th>Swing (A − B)</th></tr></thead>
                <tbody>
                  ${lastAbDiff.threatDiffs.map((td) => `
                    <tr>
                      <td><span class="faction-pill faction-${td.faction.toLowerCase()}" style="font-size:9.5px;">${td.faction[0]}</span> <strong>${esc(td.threatName)}</strong></td>
                      <td>${td.pctA}%</td>
                      <td>${td.pctB}%</td>
                      <td class="${td.delta > 0 ? 'txt-good' : (td.delta < 0 ? 'txt-danger' : 'muted')}"><strong>${td.delta > 0 ? '+' : ''}${td.delta}%</strong></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>
          `}
        </div>
      </div>

      <!-- ARMY VS ARMY SKIRMISH CLASH SIMULATOR -->
      <div class="card">
        <div class="card-head">
          <h3 class="card-title">⚔️ Army vs Army Skirmish Clash Simulator (Full Roster Battle)</h3>
          <div class="inline-controls">
            <label style="font-size:12px;">Opponent:
              <select id="abClashOppSel" class="input-sm">
                ${oppOptions.map((o) => `<option value="${esc(o.id)}" ${clashOpponentId === o.id ? 'selected' : ''}>${esc(o.label)}</option>`).join('')}
              </select>
            </label>
            <button type="button" id="btnAbRunClash" class="btn btn-sm btn-primary">⚔️ Simulate 300-Game Clash</button>
          </div>
        </div>
        <div class="card-body">
          ${!cl ? '<p class="muted" style="margin:0;">Pit your entire active army (<strong>' + esc(activeArmy.name) + '</strong>) against any official Starter Army or Saved List across 300 simulated multi-round tabletop battles to see Win Rate %, MVP units &amp; survival odds!</p>' : `
            <div class="clash-bar-head">
              <strong>${esc(cl.nameA)} — <span class="txt-good">${winPctA}% Win</span></strong>
              <span class="muted">Avg ${cl.avgRounds} Rounds · ${cl.trials} Trials${cl.drawRate > 0 ? ` · ${Math.round(cl.drawRate * 100)}% Draw` : ''}</span>
              <strong><span class="txt-danger">${winPctB}% Win</span> — ${esc(cl.nameB)}</strong>
            </div>
            <div class="clash-win-bar">
              <div class="clash-fill-a" style="width:${winPctA}%"></div>
              <div class="clash-fill-b" style="width:${winPctB}%"></div>
            </div>
            <div class="ab-metrics-grid" style="margin-top:10px;">
              <div class="metric-tile"><span>Your Avg Survivors</span><strong>${cl.avgModelsSurvivingA} models</strong><div class="muted" style="font-size:11px;">Avg ${cl.avgSupplySurvivingA} Supply left</div></div>
              <div class="metric-tile"><span>Enemy Avg Survivors</span><strong>${cl.avgModelsSurvivingB} models</strong><div class="muted" style="font-size:11px;">Avg ${cl.avgSupplySurvivingB} Supply left</div></div>
              <div class="metric-tile"><span>⭐ Your MVP Unit</span><strong>${cl.mvpA ? esc(cl.mvpA.name) : '—'}</strong><div class="muted" style="font-size:11px;">${cl.mvpA ? `${cl.mvpA.avgDamage} avg DMG · ${cl.mvpA.survivalPct}% survives` : ''}</div></div>
              <div class="metric-tile"><span>⚠️ Enemy Top Threat</span><strong>${cl.mvpB ? esc(cl.mvpB.name) : '—'}</strong><div class="muted" style="font-size:11px;">${cl.mvpB ? `${cl.mvpB.avgDamage} avg DMG · ${cl.mvpB.survivalPct}% survives` : ''}</div></div>
            </div>
            <div class="ab-two-col" style="margin-top:8px;">
              <div class="table-scroll">
                <table class="audit-table">
                  <thead><tr><th>Your Unit</th><th>Avg DMG</th><th>Survival %</th><th>Arena</th></tr></thead>
                  <tbody>
                    ${cl.perUnitA.map((u) => `<tr><td><strong>${esc(u.name)}</strong></td><td>${u.avgDamage}</td><td>${u.survivalPct}%</td><td><button type="button" class="btn btn-xs" data-send-arena-a="${esc(u.unitId)}">⚔️ Test</button></td></tr>`).join('')}
                  </tbody>
                </table>
              </div>
              <div class="table-scroll">
                <table class="audit-table">
                  <thead><tr><th>Enemy Unit</th><th>Avg DMG</th><th>Survival %</th><th>Arena</th></tr></thead>
                  <tbody>
                    ${cl.perUnitB.map((u) => `<tr><td><strong>${esc(u.name)}</strong></td><td>${u.avgDamage}</td><td>${u.survivalPct}%</td><td><button type="button" class="btn btn-xs" data-send-arena-b="${esc(u.unitId)}">🛡️ Set B</button></td></tr>`).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          `}
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <h3 class="card-title">📊 Whole-Army Lethality Auditor (${esc(activeArmy.name)})</h3>
          <span class="muted">Average Damage (Wipe %) per Activation across all 7 StarCraft TMG target classes</span>
        </div>
        <div class="card-body table-scroll">
          <table class="audit-table">
            <thead>
              <tr>
                <th>Unit</th>
                <th>Mode</th>
                ${targets.map((t) => `<th>${esc(t.label.split('(')[0].trim())}</th>`).join('')}
              </tr>
            </thead>
            <tbody>
              ${rows.map((r) => `
                <tr>
                  <td><strong>${esc(r.u.name)}</strong> <small class="muted">(${r.tier.models}m · ${r.tier.cost} Min)</small></td>
                  <td><span class="tag-pill">${r.mode === 'shooting' ? '🎯 Assault' : '🗡️ Combat'}</span></td>
                  ${r.bench.map((b) => {
                    const wp = Math.round(b.wipeProb * 100);
                    const cls = wp >= 70 ? 'heat-high' : (wp >= 35 ? 'heat-mid' : 'heat-low');
                    return `<td class="${cls}"><strong>${b.avgDamage}</strong> dmg<br/><small>${wp}% wipe</small></td>`;
                  }).join('')}
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>

      ${(() => {
        const mtx = computeMetaMatchupMatrix(activeArmy);
        if (!mtx) return '';
        return `
        <!-- 12-THREAT TOURNAMENT MATCHUP HEAT MATRIX -->
        <div class="card">
          <div class="card-head">
            <div>
              <h3 class="card-title">🔥 12-Threat Tournament Matchup Heat Matrix</h3>
              <div class="muted" style="font-size:11.5px;">Color-coded lethality of every squad in your force against the 12 core Terran, Zerg &amp; Protoss tournament staples (@ 10")</div>
            </div>
            <div class="inline-controls">
              ${mtx.byFaction.map((bf) => `<span class="tag-pill">vs <strong>${bf.faction}</strong>: <b class="${bf.rating >= 65 ? 'txt-good' : (bf.rating >= 40 ? 'txt-accent' : 'txt-danger')}">${bf.rating}%</b></span>`).join('')}
            </div>
          </div>
          <div class="card-body table-scroll">
            <table class="audit-table">
              <thead>
                <tr>
                  <th>Your Squad</th>
                  ${mtx.threats.map((th) => `<th><span class="faction-pill faction-${th.faction.toLowerCase()}" style="font-size:9px;">${th.faction[0]}</span> ${esc(th.name)}</th>`).join('')}
                </tr>
              </thead>
              <tbody>
                ${mtx.rows.map((r) => `
                  <tr>
                    <td><strong>${esc(r.name)}</strong></td>
                    ${r.cells.map((c) => {
                      const cls = c.pctPool >= 65 ? 'heat-high' : (c.pctPool >= 35 ? 'heat-mid' : 'heat-low');
                      return `<td class="${cls}" title="Click to test ${esc(r.name)} vs ${esc(c.threatId)} in Dice Arena"><button type="button" class="mtx-cell-btn" data-mtx-duel="${esc(r.unitId)}|${esc(c.threatId)}"><strong>${c.avgDamage}</strong><small>${c.wipePct}%w</small></button></td>`;
                    }).join('')}
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>`;
      })()}
    `;
  }

  function renderTokenCheatSheetPack() {
    const tokens = [
      ...Array.from({ length: 6 }, () => ({ icon: '⚓', label: 'STATIONARY', cls: 'tok-blue' })),
      ...Array.from({ length: 4 }, () => ({ icon: '👁️', label: 'HIDDEN', cls: 'tok-purple' })),
      ...Array.from({ length: 4 }, () => ({ icon: '🕳️', label: 'BURROWED', cls: 'tok-purple' })),
      ...Array.from({ length: 4 }, () => ({ icon: '💠', label: 'NO SHIELD', cls: 'tok-amber' })),
      ...Array.from({ length: 4 }, () => ({ icon: '🔴', label: 'EXHAUSTED', cls: 'tok-red' })),
      { icon: '⭐', label: '1ST PLAYER', cls: 'tok-gold' },
      { icon: '🎯', label: 'MARKER M1', cls: 'tok-gold' },
      { icon: '🎯', label: 'MARKER M2', cls: 'tok-gold' },
      { icon: '🎯', label: 'MARKER M3', cls: 'tok-gold' },
      { icon: '🎯', label: 'MARKER M4', cls: 'tok-gold' },
      { icon: '🎯', label: 'MARKER M5', cls: 'tok-gold' },
    ];
    return `
      <div class="card token-cheat-pack" id="tokenCheatPackCard">
        <div class="card-head">
          <div>
            <h3 class="card-title">✂️ Cut-Out Game-Night Token Sheet &amp; 1-Page Pocket Cheat Sheet</h3>
            <div class="muted" style="font-size:11.5px;">Print on cardstock, cut along the dashed lines, and fold the 1-page StarCraft TMG reference beside your table!</div>
          </div>
          <button type="button" class="btn btn-sm btn-primary no-print" id="btnPrintTokenPackOnly">🖨️ Print Tokens &amp; Cheat Sheet</button>
        </div>
        <div class="card-body">
          <div class="roster-sec-title" style="margin-top:0;">✂️ Cut-Out Status, Initiative &amp; Sticky Mission Markers (28 Tokens)</div>
          <div class="cutout-token-grid">
            ${tokens.map((t) => `<div class="cutout-token ${t.cls}"><span>${t.icon}</span><strong>${t.label}</strong></div>`).join('')}
          </div>

          <div class="roster-sec-title" style="margin-top:14px;">📖 1-Page StarCraft TMG Quick-Reference Cheat Sheet</div>
          <div class="cheat-sheet-grid">
            <div class="cheat-box">
              <strong>1. Four Official Round Phases</strong>
              <ol>
                <li><b>Movement:</b> All units start Stationary. Alternate deploying from Reserves (≤ Supply Pool) or Moving (base-to-base, 3" coherency). 1st to Pass → 1st Player Phase 2!</li>
                <li><b>Assault:</b> Alternate Ranged Attacks, Charges (Speed + D6 + 1" ER → IMPACT), or Runs. 1st to Pass → 1st Player Phase 3!</li>
                <li><b>Combat:</b> Mandatory for all Engaged Ground units. 3" Close Ranks → Fighting Rank (1") + Supporting Rank (B2B) strike.</li>
                <li><b>Scoring &amp; Cleanup:</b> Compare Supply within 3" of M1–M5 (Sticky — ties never flip!) → Score VP → Refresh Exhausted Cards → Fewer VP takes 1st Player!</li>
              </ol>
            </div>
            <div class="cheat-box">
              <strong>2. Three-Pool Dice &amp; 2D Line of Sight</strong>
              <ul>
                <li><b>Attack Pool:</b> Roll RoA D6 vs Hit TN (1 always misses, 6 always hits; TN clamped 2+..6+). PRECISION salvages misses.</li>
                <li><b>Surge Bypass:</b> Matching Target Tag → roll Surge Die (D3/D3+1/D6) + CRIT − DODGE hits SKIP Armour!</li>
                <li><b>Armour &amp; Evade:</b> Remaining hits roll Armour (TOUGH salvages). Evade (High Ground S3+, Cover, Hidden, Burrowed) cancels both normal &amp; Surge hits!</li>
                <li><b>2D LoS (Part 7.1):</b> Effective Size = Model + Terrain. Full Cover blocks if Terrain ≥ max(EffA, EffB) (Flying ignores!). Direct Cover blocks within 1" (unless Close Quarters ≤ 3").</li>
              </ul>
            </div>
            <div class="cheat-box">
              <strong>3. Top 12 Essential Keywords</strong>
              <div class="cheat-kw-mini">
                <b>PIERCE [Tag] (X):</b> Sets DMG to X vs tag. · <b>BURST FIRE (X):</b> +1 RoA within X". · <b>LONG RANGE (X):</b> Shoot up to X" at -1 Hit. · <b>IMPACT (X) Y+:</b> Bonus Charge hits. · <b>PRECISION (X):</b> Flip X misses to hits. · <b>TOUGH (X):</b> Flip X failed Armour saves. · <b>DODGE (X):</b> Cancel X Surge/Crit bypasses. · <b>ANTI-EVADE (X):</b> Worsen target Evade by X. · <b>PINPOINT:</b> Shoot into Engagement. · <b>CONCENTRATED FIRE (X):</b> Max X slain. · <b>SHIELDED:</b> Protoss Shield HP on 1st model. · <b>FLYING:</b> Immune to Charge/Melee/Cover.
              </div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function renderTournamentCoverSheet(army, val, meta) {
    const a = army || activeArmy;
    const v = val || validateArmy(a);
    const m = meta || playerMeta || {};
    const facMeta = (root.SCTMG_UNITS && root.SCTMG_UNITS.FACTION_META[a.faction]) || { resource: 'Resource', resourceShort: 'RES' };
    const seedCode = encodeSeed(a);
    const shareUrl = (typeof window !== 'undefined' && window.location)
      ? `${window.location.origin}${window.location.pathname}?v=army&seed=${encodeURIComponent(seedCode)}`
      : seedCode;
    const qrSvg = (root.SCTMG_QR && root.SCTMG_QR.renderSvg) ? root.SCTMG_QR.renderSvg(shareUrl, 110) : '';
    const formatName = a.mineralLimit === 1000 ? 'Skirmish (1,000 Min / 100 Gas)'
      : (a.mineralLimit === 2000 ? 'Standard (2,000 Min / 200 Gas)'
        : (a.mineralLimit === 3000 ? 'Grand Offensive (3,000 Min / 300 Gas)' : 'Unlimited Sandbox'));
    const mag = calculateBaseAndMagnetList(a);

    return `
      <div class="card tournament-cover-sheet" id="tournamentCoverSheetCard">
        <div class="card-head">
          <div>
            <h3 class="card-title">🏆 Official StarCraft TMG Tournament Roster Cover Sheet</h3>
            <div class="muted" style="font-size:11.5px;">Organised Play Legality Check, Priority Tiebreaker Values &amp; Scannable Army Seed QR</div>
          </div>
          <span class="ab-validation-badge ${v.valid ? 'valid-ok' : 'valid-err'}">${v.valid ? '✅ LEGAL TOURNAMENT ROSTER' : `⚠️ ${v.errors.length} LEGALITY ISSUE${v.errors.length > 1 ? 'S' : ''}`}</span>
        </div>
        <div class="card-body">
          <div class="tcs-top-grid">
            <div class="tcs-meta-fields">
              <div class="tcs-meta-row no-print">
                <label class="tiny-lbl" style="flex:1;">Player Name <input type="text" id="abPlayerNameInp" class="input-sm" style="flex:1;" placeholder="Commander Name..." value="${esc(m.playerName || '')}" /></label>
                <label class="tiny-lbl" style="flex:1;">Event / Club <input type="text" id="abEventNameInp" class="input-sm" style="flex:1;" placeholder="e.g. Koprulu GT / Local League..." value="${esc(m.eventName || '')}" /></label>
              </div>
              <div class="tcs-print-meta">
                <div><strong>Commander:</strong> ${esc(m.playerName || '____________________')} &nbsp;·&nbsp; <strong>Event:</strong> ${esc(m.eventName || 'StarCraft TMG Organised Play')} &nbsp;·&nbsp; <strong>Date:</strong> ${new Date().toISOString().slice(0, 10)}</div>
                <div style="margin-top:4px;"><strong>Force:</strong> ${esc(a.name)} (${esc(a.faction)} · ${v.factionCard ? esc(v.factionCard.name) : 'No Faction Card'}) &nbsp;·&nbsp; <strong>Format:</strong> ${formatName}</div>
              </div>
              <div class="tcs-stats-strip">
                <div class="tcs-stat"><span>💎 Minerals</span><strong>${v.mineralsSpent} / ${v.mineralLimit || '∞'}</strong></div>
                <div class="tcs-stat"><span>🧪 Vespene Gas (Priority #1)</span><strong>${v.gasSpent} / ${v.gasLimit || '∞'}</strong></div>
                <div class="tcs-stat"><span>📦 Total Supply</span><strong>${v.totalSupply} Sup</strong></div>
                <div class="tcs-stat"><span>⚡ ${facMeta.resourceShort} / Rd</span><strong>+${v.resourceIncome}</strong></div>
                <div class="tcs-stat"><span>♟️ Models</span><strong>${v.totalModels}m (${mag.totalMagnets} magnets)</strong></div>
              </div>
              <div class="tcs-slots-line">
                <strong>Army Slots Used:</strong>
                ${['Hero', 'Core', 'Elite', 'Support', 'Air'].map((k) => `<span class="slot-pill ${v.slotsUsed[k] > v.slotsMax[k] ? 'slot-over' : ''}">${k}: ${v.slotsUsed[k]}/${v.slotsMax[k]}</span>`).join('')}
              </div>
            </div>
            ${qrSvg ? `<div class="tcs-qr-col"><div class="print-qr-box">${qrSvg}</div><div class="muted" style="font-size:10px;text-align:center;margin-top:4px;">Scan Seed QR</div></div>` : ''}
          </div>
          <div class="table-scroll" style="margin-top:10px;">
            <table class="audit-table tcs-squad-table">
              <thead><tr><th>Squad</th><th class="col-hide-mob">Role</th><th>Models &amp; Base</th><th>Sup</th><th>Upgrades</th><th>Min</th></tr></thead>
              <tbody>
                ${(a.units || []).map((row) => {
                  const u = findUnit(row.unitId);
                  if (!u) return '';
                  const tier = (row.size === 'large' && u.large) ? u.large : u.small;
                  const baseStr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getBaseSize(u) : '32mm';
                  let uCost = Number(tier.cost) || 0;
                  const eqSet = new Set((row.upgrades || []).map((s) => s.toLowerCase()));
                  for (const w of (u.weaponUpgrades || [])) if (eqSet.has(w.name.toLowerCase())) uCost += (row.size === 'large' && w.costL > 0) ? w.costL : w.costS;
                  for (const ab of (u.abilityUpgrades || [])) if (eqSet.has(ab.name.toLowerCase())) uCost += (row.size === 'large' && ab.costL > 0) ? ab.costL : ab.costS;
                  return `<tr><td><strong>${esc(u.name)}</strong></td><td class="col-hide-mob">${esc(u.unitType)}</td><td>${tier.models}m · ⭕ ${esc(baseStr)}</td><td>${tier.supply}</td><td>${row.upgrades && row.upgrades.length ? esc(row.upgrades.join(', ')) : '<span class="muted">—</span>'}</td><td><strong>${uCost}</strong></td></tr>`;
                }).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;
  }

  function renderRosterPrintView(val) {
    const facMeta = (root.SCTMG_UNITS && root.SCTMG_UNITS.FACTION_META[activeArmy.faction]) || { resource: 'Resource', resourceShort: 'RES' };
    const seedCode = encodeSeed(activeArmy);
    const shareUrl = (typeof window !== 'undefined' && window.location)
      ? `${window.location.origin}${window.location.pathname}?v=army&seed=${encodeURIComponent(seedCode)}`
      : seedCode;
    const qrSvg = (root.SCTMG_QR && root.SCTMG_QR.renderSvg) ? root.SCTMG_QR.renderSvg(shareUrl, 86) : '';
    return `
      ${showCoverSheet ? renderTournamentCoverSheet(activeArmy, val, playerMeta) : ''}
      <div class="card roster-sheet printable-datacards" style="margin-top:${showCoverSheet ? '14px' : '0'};">
        <div class="card-head">
          <div class="inline-controls" style="align-items:flex-start;">
            ${qrSvg ? `<div class="print-qr-box" title="Scan to import this StarCraft TMG army list on phone">${qrSvg}</div>` : ''}
            <div>
              <h3 class="card-title">📋 ${esc(activeArmy.name)} — Printable Game-Day Army Datacards</h3>
              <div class="muted">${esc(activeArmy.faction)} · ${val.factionCard ? esc(val.factionCard.name) : 'No Faction Card'} · <strong>${val.mineralsSpent}/${val.mineralLimit || '∞'} Minerals</strong> · <strong>${val.gasSpent}/${val.gasLimit || '∞'} Gas</strong> · +${val.resourceIncome} ${facMeta.resourceShort}/Rd · <strong>${val.totalSupply} Total Supply</strong></div>
              <div class="muted" style="font-size:11px;margin-top:2px;">Seed: <code>${esc(seedCode.slice(0, 42))}${seedCode.length > 42 ? '…' : ''}</code></div>
            </div>
          </div>
          <div class="inline-controls no-print" style="flex-wrap:wrap;">
            <button type="button" class="btn btn-sm ${showCoverSheet ? 'btn-primary' : ''}" id="btnAbToggleCover">📄 ${showCoverSheet ? 'Hide' : 'Show'} Cover Sheet</button>
            <button type="button" class="btn btn-sm ${showTokenPack ? 'btn-primary' : ''}" id="btnAbToggleTokenPack">✂️ ${showTokenPack ? 'Hide' : 'Show'} Tokens &amp; Cheat Sheet</button>
            <button type="button" class="btn btn-sm" id="btnAbCopyTextList">📋 Copy Text</button>
            <button type="button" class="btn btn-sm" id="btnAbCopySeed">🔑 Copy Seed</button>
            <button type="button" class="btn btn-sm" id="btnAbPrintRoster">🖨️ Print Datacards</button>
            <button type="button" class="btn btn-sm" id="btnAbOpenProxies" title="Print true-scale 1:1 millimeter cut-out proxy bases for this army + Blast/Flamer templates!">📐 Print 1:1 Proxies</button>
            <button type="button" class="btn btn-sm btn-primary" id="btnAbPrintFullPacket" title="Print Cover Sheet + Datacards + 28 Cut-Out Tokens + 1-Page Pocket Cheat Sheet as a complete PDF tournament packet!">🏆 Print Full Packet</button>
          </div>
        </div>
        <div class="card-body">
          ${val.factionCard ? `
            <div class="roster-sec-title">👑 Faction Card — ${esc(val.factionCard.name)}</div>
            <div class="roster-mini-card" style="margin-bottom:12px;">
              ${(val.factionCard.boosts || []).map((b) => `<div class="roster-ability"><strong>${esc(b.name)}:</strong> ${esc(cleanBoostDescription(b.name, b.description))}</div>`).join('')}
            </div>` : ''}

          ${val.tacticalCards.length ? `
            <div class="roster-sec-title">🃏 Tactical Cards (${val.tacticalCards.length} · ${val.gasSpent} Gas)</div>
            <div class="roster-card-grid">
              ${val.tacticalCards.map((tc) => `
                <div class="roster-mini-card">
                  <div class="roster-mini-head"><strong>${esc(tc.name)}</strong><span>${tc.cost} Gas · +${tc.resource} ${facMeta.resourceShort}</span></div>
                  ${(tc.boosts || []).map((b) => `<div class="roster-ability"><strong>${esc(b.name)}:</strong> ${esc(cleanBoostDescription(b.name, b.description))}</div>`).join('')}
                </div>
              `).join('')}
            </div>` : ''}

          <div class="roster-sec-title" style="margin-top:14px;">⚔️ Unit Datacards (${activeArmy.units.length} Squads · ${val.totalModels} Models)</div>
          <div class="roster-card-grid">
            ${activeArmy.units.map((row) => {
              const u = findUnit(row.unitId);
              if (!u) return '';
              const tier = (row.size === 'large' && u.large) ? u.large : u.small;
              const stage = paintProgress[row.uid] || 'Unbuilt';
              const price = root.SCTMG_PRICES ? root.SCTMG_PRICES.getUnitPrice(u.id, tier.models) : null;
              const spr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getSpritePath(u, { upgrades: row.upgrades || [] }) : '';
              const baseStr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getBaseSize(u) : '32mm';
              const shld = Number(u.stats && u.stats.shield) || 0;
              const hpPer = Number(u.stats && u.stats.hp) || 1;
              const eqUpgs = new Set((row.upgrades || []).map((s) => s.toLowerCase()));
              const activeWeps = [...(u.weapons || []), ...(u.weaponUpgrades || []).filter((w) => eqUpgs.has(w.name.toLowerCase()))];
              const activeAbils = [...(u.abilities || []), ...(u.abilityUpgrades || []).filter((a) => eqUpgs.has(a.name.toLowerCase()))];
              const boxesHtml = Array.from({ length: Math.min(20, tier.models) }, (_, i) =>
                `<label class="print-wound-chk"><input type="checkbox" /><span>M${i + 1}${hpPer > 1 ? ` (${hpPer}HP)` : ''}</span></label>`
              ).join('');
              return `
                <div class="roster-unit-card datacard-printable">
                  <div class="roster-mini-head">
                    <div class="inline-controls">
                      ${spr ? `<img src="${esc(spr)}" alt="${esc(u.name)}" class="datacard-sprite-img" loading="lazy" />` : ''}
                      <div>
                        <strong>${esc(u.name)}</strong>
                        <div style="margin-top:2px;"><span class="tag-pill">${esc(u.unitType)}</span> <span class="base-size-pill">⭕ ${esc(baseStr)}</span></div>
                      </div>
                    </div>
                    <div style="text-align:right;font-size:12px;">
                      <strong>${tier.models}m · ${tier.supply} Sup</strong>
                      <div class="muted">${tier.cost} Min${price ? ` · $${price.totalPrice.toFixed(2)}` : ''}</div>
                    </div>
                  </div>
                  <div class="stat-strip-6">
                    <span>SHLD <b>${esc(u.stats.shieldRaw)}</b></span>
                    <span>SPD <b>${esc(u.stats.speedRaw)}</b></span>
                    <span>EVA <b>${esc(u.stats.evadeRaw)}</b></span>
                    <span>ARM <b>${esc(u.stats.armorRaw)}</b></span>
                    <span>HP <b>${u.stats.hp}</b></span>
                    <span>SIZ <b>${esc(u.stats.sizeRaw)}</b></span>
                  </div>
                  <div class="muted" style="font-size:11px;margin:4px 0;">Tags: ${esc((u.tags || []).join(', '))} · Hobby: <strong>${esc(stage)}</strong></div>
                  ${activeWeps.map((w) => `
                    <div class="roster-weapon-line">
                      <strong>${esc(w.name)}</strong> (${esc(w.range)} / ${esc(w.target)}) · RoA <b>${esc(w.roa)}</b> · Hit <b>${esc(w.hitRaw)}</b> · Surge <b>${esc(w.surgeRaw)}</b> (${esc(w.surgeDice)}) · DMG <b>${w.dmg}</b>${w.effectsRaw !== '-' ? ` · <em>${esc(w.effectsRaw)}</em>` : ''}
                    </div>
                  `).join('')}
                  ${activeAbils.length ? `
                    <div class="datacard-abils">
                      ${activeAbils.slice(0, 4).map((a) => `<div class="roster-ability"><strong>${esc(a.name)}${a.energy ? ` (${esc(a.energy)})` : ''}:</strong> ${esc(a.text || '')}</div>`).join('')}
                    </div>` : ''}
                  ${(row.upgrades && row.upgrades.length) ? `<div class="roster-upg-line">Upgrades: <strong>${esc(row.upgrades.join(', '))}</strong></div>` : ''}
                  <div class="print-wound-track">
                    <span class="muted" style="font-size:10.5px;font-weight:700;">TRACKER:</span>
                    ${shld > 0 ? `<label class="print-wound-chk print-shld-chk"><input type="checkbox" /><span>💠 Shield (${shld})</span></label>` : ''}
                    ${boxesHtml}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
      ${showTokenPack ? renderTokenCheatSheetPack() : ''}
    `;
  }

  function renderFactionsCatalog() {
    const q = searchQuery.toLowerCase();
    const units = getAllUnits().filter((u) => {
      if (roleFilter !== 'All' && u.faction !== roleFilter && u.unitType !== roleFilter) return false;
      if (!q) return true;
      return u.name.toLowerCase().includes(q)
        || (u.tags || []).some((t) => t.toLowerCase().includes(q))
        || (u.weapons || []).some((w) => w.name.toLowerCase().includes(q) || w.effectsRaw.toLowerCase().includes(q))
        || (u.abilities || []).some((a) => a.name.toLowerCase().includes(q) || a.text.toLowerCase().includes(q));
    });
    return `
      <div class="card">
        <div class="card-head">
          <h3 class="card-title">🗂️ Official StarCraft TMG Factions &amp; Unit Cards (${units.length} / ${getAllUnits().length})</h3>
          <div class="inline-controls">
            <div class="tab-strip">
              ${['All', 'Terran', 'Zerg', 'Protoss'].map((f) => `<button type="button" class="tab-btn ${roleFilter === f ? 'active' : ''}" data-ab-cat-filter="${f}">${f}</button>`).join('')}
            </div>
            <input type="search" id="abCatSearch" class="input-sm" placeholder="Search unit, weapon, keyword..." value="${esc(searchQuery)}" />
          </div>
        </div>
        <div class="card-body">
          <div class="catalog-grid">
            ${units.map((u) => {
              const pr = root.SCTMG_PRICES ? root.SCTMG_PRICES.getUnitPrice(u.id, u.small.models) : null;
              const spr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getSpritePath(u) : '';
              const baseStr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getBaseSize(u) : '32mm';
              return `
                <div class="catalog-card">
                  <div class="catalog-card-head">
                    <div>
                      <span class="faction-pill faction-${u.faction.toLowerCase()}">${esc(u.faction)}</span>
                      <span class="tag-pill">${esc(u.unitType)}</span>
                      <span class="base-size-pill">⭕ ${esc(baseStr)}</span>
                      ${u.unique ? '<span class="unique-pill">UNIQUE</span>' : ''}
                    </div>
                    <strong class="mineral-cost">${u.small.cost}${u.large ? ` / ${u.large.cost}` : ''} Min</strong>
                  </div>
                  <div class="catalog-sprite-row">
                    ${spr ? `<img src="${esc(spr)}" alt="${esc(u.name)}" class="catalog-sprite-img" loading="lazy" />` : ''}
                    <div>
                      <h4 style="margin:4px 0;">${esc(u.name)}</h4>
                      <div class="muted" style="font-size:11.5px;">${esc((u.tags || []).join(' · '))}</div>
                    </div>
                  </div>
                  <div class="stat-strip-6">
                    <span>SHLD <b>${esc(u.stats.shieldRaw)}</b></span>
                    <span>SPD <b>${esc(u.stats.speedRaw)}</b></span>
                    <span>EVA <b>${esc(u.stats.evadeRaw)}</b></span>
                    <span>ARM <b>${esc(u.stats.armorRaw)}</b></span>
                    <span>HP <b>${u.stats.hp}</b></span>
                    <span>SIZ <b>${esc(u.stats.sizeRaw)}</b></span>
                  </div>
                  ${pr ? `<div class="th-inline-pill">💰 $${pr.price.toFixed(2)} <span class="muted">(MSRP $${pr.msrp.toFixed(2)}${pr.pctOff ? `, -${pr.pctOff}%` : ''})</span></div>` : '<div class="th-inline-pill muted">📦 Wave 3/4 Upcoming / Summon</div>'}
                  <div class="catalog-actions">
                    <button type="button" class="btn btn-xs" data-send-arena-a="${esc(u.id)}">⚔️ Load Unit A</button>
                    <button type="button" class="btn btn-xs" data-send-arena-b="${esc(u.id)}">🛡️ Load Unit B</button>
                    ${u.faction === activeArmy.faction ? `<button type="button" class="btn btn-xs btn-primary" data-ab-add-unit="${esc(u.id)}">+ Add to Army</button>` : ''}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function renderListDoctorCard(val) {
    if (!activeArmy || !activeArmy.units.length) return '';
    const doc = analyzeArmyWeaknesses(activeArmy, val);
    const opt = optimizeSpareMinerals(activeArmy, val);
    return `
      <div class="card doctor-card" style="margin-bottom:14px;">
        <div class="card-head">
          <div class="inline-controls">
            <span class="doctor-grade grade-${doc.grade.toLowerCase()}">${doc.grade}</span>
            <div>
              <h3 class="card-title">🩺 Army List Doctor (${doc.score}/100 Tabletop Readiness)</h3>
              <div class="muted" style="font-size:11.5px;">Automatic audit of Anti-Armour, Swarm Clear, 12"+ Reach, Anti-Air, Objective Supply &amp; Spare-Mineral Upgrade ROI</div>
            </div>
          </div>
          <span class="tag-pill">${doc.alerts.filter((a) => a.severity !== 'good').length === 0 ? '✅ Well-Rounded Force' : `${doc.alerts.filter((a) => a.severity !== 'good').length} Suggestions`}</span>
        </div>
        <div class="card-body">
          <div class="doctor-alerts-grid">
            ${doc.alerts.map((al) => {
              const su = al.suggestedUnitId ? findUnit(al.suggestedUnitId) : null;
              return `
                <div class="doctor-alert doc-${al.severity}">
                  <div class="doctor-alert-head">
                    <strong>${al.severity === 'good' ? '✅' : (al.severity === 'danger' ? '🚨' : '⚠️')} ${esc(al.title)}</strong>
                    ${su ? `<button type="button" class="btn btn-xs btn-primary" data-ab-add-unit="${esc(su.id)}">+ Add ${esc(su.name)}</button>` : ''}
                  </div>
                  <div class="muted" style="font-size:11.5px;">${esc(al.detail)}</div>
                </div>
              `;
            }).join('')}
          </div>
          ${opt.recommendations.length ? `
            <div class="upg-opt-strip" style="margin-top:10px;">
              <div style="font-size:12px;margin-bottom:6px;">⚡ <strong>Smart Upgrade Optimizer${opt.spareMinerals != null ? ` (${opt.spareMinerals} Spare Minerals Available)` : ''}:</strong> Top ROI card upgrades for your squads</div>
              <div class="upg-opt-chips">
                ${opt.recommendations.slice(0, 4).map((rec) => `
                  <button type="button" class="upg-opt-btn" data-ab-upg="${esc(rec.rowUid)}|${esc(rec.upgradeName)}" title="Click to equip ${esc(rec.upgradeName)} on ${esc(rec.unitName)}">
                    <span><strong>${esc(rec.unitName)}</strong> → + ${esc(rec.upgradeName)} <span class="tag-pill">${rec.cost} Min</span></span>
                    <small class="txt-good">${esc(rec.summary)}</small>
                  </button>
                `).join('')}
              </div>
            </div>` : ''}
        </div>
      </div>
    `;
  }

  function renderUnitComparator() {
    const all = getAllUnits();
    const E = root.SCTMG_ENGINE;
    const targets = E ? E.CANONICAL_TARGETS : [];
    const lightTarget = targets.find((t) => /zergling|marine/i.test(t.label)) || targets[0];
    const armTarget = targets.find((t) => /stalker|marauder|immortal/i.test(t.label)) || targets[targets.length - 1];

    const slots = [0, 1, 2].map((idx) => {
      const u = findUnit(compareIds[idx]) || all[idx] || all[0];
      const tier = u.small || { models: 1, cost: 100, supply: 1 };
      const mode = (u.weapons || []).some((w) => w.phase === 'assault') ? 'both' : 'fighting';
      const vsLight = (E && lightTarget) ? E.runMonteCarlo(u, lightTarget, mode, { attackerOpts: { size: 'small', modelsAlive: tier.models }, distance: 10 }, 500) : null;
      const vsArm = (E && armTarget) ? E.runMonteCarlo(u, armTarget, mode, { attackerOpts: { size: 'small', modelsAlive: tier.models }, distance: 10 }, 500) : null;
      const effHp = tier.models * (u.stats.hp || 1) + (u.stats.shield || 0);
      const cost = Math.max(1, Number(tier.cost) || 1);
      const pr = root.SCTMG_PRICES ? root.SCTMG_PRICES.getUnitPrice(u.id, tier.models) : null;
      const spr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getSpritePath(u) : '';
      const baseStr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getBaseSize(u) : '32mm';
      return {
        idx, u, tier, effHp, pr, spr, baseStr,
        dmgLightPer100: vsLight ? +((vsLight.avgDamage / cost) * 100).toFixed(2) : 0,
        dmgArmPer100: vsArm ? +((vsArm.avgDamage / cost) * 100).toFixed(2) : 0,
        avgLight: vsLight ? vsLight.avgDamage : 0,
        avgArm: vsArm ? vsArm.avgDamage : 0,
        dollarsPerModel: pr ? +(pr.totalPrice / Math.max(1, tier.models)).toFixed(2) : null,
      };
    });

    const maxLight = Math.max(0.1, ...slots.map((s) => s.dmgLightPer100));
    const maxArm = Math.max(0.1, ...slots.map((s) => s.dmgArmPer100));
    const maxHp = Math.max(1, ...slots.map((s) => s.effHp));

    return `
      <div class="card">
        <div class="card-head">
          <h3 class="card-title">⚖️ Side-by-Side Unit Comparator (Stats, Efficiency &amp; ThriftHammer $/Model)</h3>
          <button type="button" id="btnCmpLoadArmy" class="btn btn-xs btn-primary">📥 Compare Top 3 From Active Army</button>
        </div>
        <div class="card-body">
          <div class="cmp-grid-3">
            ${slots.map((s) => `
              <div class="cmp-unit-card faction-border-${s.u.faction.toLowerCase()}">
                <select class="input-full" data-cmp-slot="${s.idx}" aria-label="Compare Unit ${s.idx + 1}">
                  ${all.map((u) => `<option value="${esc(u.id)}" ${u.id === s.u.id ? 'selected' : ''}>${esc(u.name)} (${u.faction} · ${u.small.cost} Min)</option>`).join('')}
                </select>
                <div class="cmp-hero">
                  ${s.spr ? `<img src="${esc(s.spr)}" alt="${esc(s.u.name)}" class="cmp-sprite" />` : ''}
                  <div>
                    <h4 style="margin:0 0 4px;">${esc(s.u.name)}</h4>
                    <span class="faction-pill faction-${s.u.faction.toLowerCase()}">${esc(s.u.faction)}</span>
                    <span class="tag-pill">${esc(s.u.unitType)}</span>
                    <span class="base-size-pill">⭕ ${esc(s.baseStr)}</span>
                    <div class="muted" style="font-size:11.5px;margin-top:4px;">${s.tier.models}m · ${s.tier.supply} Sup · <strong>${s.tier.cost} Min</strong></div>
                  </div>
                </div>
                <div class="stat-strip-6" style="margin:8px 0;">
                  <span>SHLD <b>${esc(s.u.stats.shieldRaw)}</b></span>
                  <span>SPD <b>${esc(s.u.stats.speedRaw)}</b></span>
                  <span>EVA <b>${esc(s.u.stats.evadeRaw)}</b></span>
                  <span>ARM <b>${esc(s.u.stats.armorRaw)}</b></span>
                  <span>HP <b>${s.u.stats.hp}</b></span>
                  <span>SIZ <b>${esc(s.u.stats.sizeRaw)}</b></span>
                </div>
                <div class="cmp-bars">
                  <div class="cmp-bar-row"><span>Total Squad HP+Shield</span><strong>${s.effHp}</strong></div>
                  <div class="funnel-track"><div class="funnel-fill" style="width:${Math.round((s.effHp / maxHp) * 100)}%;background:#22c55e;"></div></div>

                  <div class="cmp-bar-row"><span>DMG / 100 Min vs Light</span><strong>${s.dmgLightPer100} <small class="muted">(${s.avgLight} avg)</small></strong></div>
                  <div class="funnel-track"><div class="funnel-fill" style="width:${Math.round((s.dmgLightPer100 / maxLight) * 100)}%;background:#38bdf8;"></div></div>

                  <div class="cmp-bar-row"><span>DMG / 100 Min vs Armoured</span><strong>${s.dmgArmPer100} <small class="muted">(${s.avgArm} avg)</small></strong></div>
                  <div class="funnel-track"><div class="funnel-fill" style="width:${Math.round((s.dmgArmPer100 / maxArm) * 100)}%;background:#facc15;"></div></div>
                </div>
                <div class="cmp-price-foot">
                  <span>💰 ${s.pr ? `<strong>$${s.pr.totalPrice.toFixed(2)}</strong> ($${s.dollarsPerModel}/model)` : '<span class="muted">Wave 3/4 Upcoming</span>'}</span>
                  <button type="button" class="btn btn-xs btn-primary" data-send-arena-a="${esc(s.u.id)}">⚔️ Arena</button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function renderHobbyStudio() {
    const mag = calculateBaseAndMagnetList(activeArmy);
    const portfolio = computeHobbyPortfolio(ownedBoxes, paintProgress, savedArmies, hobbyPaintBrand);
    const totalSquads = activeArmy.units.length;
    const stageCounts = { Unbuilt: 0, Built: 0, Primed: 0, 'Battle Ready': 0 };
    for (const r of activeArmy.units) {
      const st = paintProgress[r.uid] || 'Unbuilt';
      stageCounts[st] = (stageCounts[st] || 0) + 1;
    }
    const pctReady = totalSquads ? Math.round((stageCounts['Battle Ready'] / totalSquads) * 100) : 0;
    const recipes = PAINT_RECIPES.filter((r) => hobbyRecipeFilter === 'All' || r.faction === hobbyRecipeFilter);
    const brandLabel = hobbyPaintBrand === 'vallejo' ? 'Vallejo' : (hobbyPaintBrand === 'ap' ? 'Army Painter' : 'Citadel');

    return `
      <!-- v4.0.0: COLLECTION PORTFOLIO & "PILE OF SHAME" TRACKER -->
      <div class="card" style="margin-bottom:14px;">
        <div class="card-head">
          <h3 class="card-title">💼 Miniature Collection Value &amp; "Pile of Shame" Hobby Portfolio</h3>
          <div class="inline-controls">
            <button type="button" class="btn btn-xs btn-primary" id="btnHobbyOpenProxies">🖨️ Print 1:1 Proxy Bases &amp; Templates</button>
          </div>
        </div>
        <div class="card-body">
          <div class="ab-metrics-grid" style="margin-bottom:12px;">
            <div class="metric-tile">
              <span>💰 Owned Collection Value</span>
              <strong class="txt-good">$${portfolio.totalStreetValue.toFixed(2)}</strong>
              <div class="muted" style="font-size:11px;">${portfolio.boxesOwned} boxes · MSRP $${portfolio.totalMsrpValue.toFixed(2)} (Saved $${portfolio.totalSavedVsMsrp.toFixed(2)})</div>
            </div>
            <div class="metric-tile">
              <span>📦 Physical Miniatures Owned</span>
              <strong>${portfolio.ownedModels} Models</strong>
              <div class="muted" style="font-size:11px;">Tracked across My Owned Boxes</div>
            </div>
            <div class="metric-tile">
              <span>🎨 Overall Painted Progress</span>
              <strong class="${portfolio.pctPainted >= 75 ? 'txt-good' : ''}">${portfolio.pctPainted}% Ready</strong>
              <div class="muted" style="font-size:11px;">${portfolio.battleReadySquads} / ${portfolio.totalTrackedSquads} squads Battle Ready</div>
            </div>
            <div class="metric-tile">
              <span>😅 Pile of Shame Remaining</span>
              <strong class="${portfolio.pileOfShameSquads > 0 ? 'txt-danger' : 'txt-good'}">${portfolio.pileOfShameSquads} Squads</strong>
              <div class="muted" style="font-size:11px;">Unbuilt, Built, or Primed</div>
            </div>
          </div>

          <div class="hobby-paint-shop">
            <div class="inline-controls" style="justify-content:space-between;flex-wrap:wrap;margin-bottom:6px;">
              <strong style="font-size:12.5px;">🛒 Consolidated Hobby Paint Shopping List (${esc(brandLabel)}):</strong>
              <div class="tab-strip">
                <button type="button" class="tab-btn ${hobbyPaintBrand === 'citadel' ? 'active' : ''}" data-hobby-brand="citadel">Citadel</button>
                <button type="button" class="tab-btn ${hobbyPaintBrand === 'vallejo' ? 'active' : ''}" data-hobby-brand="vallejo">Vallejo</button>
                <button type="button" class="tab-btn ${hobbyPaintBrand === 'ap' ? 'active' : ''}" data-hobby-brand="ap">Army Painter</button>
              </div>
            </div>
            <div class="th-box-chips">
              ${portfolio.paintShoppingList.map((pName) => `<span class="tag-pill">🎨 ${esc(pName)}</span>`).join('') || '<span class="muted">Select a faction recipe below.</span>'}
            </div>
          </div>
        </div>
      </div>

      <div class="ab-two-col">
        <!-- PAINTING PROGRESS & CHECKLIST -->
        <div class="card">
          <div class="card-head">
            <h3 class="card-title">🎨 Hobby Painting Progress — ${esc(activeArmy.name)}</h3>
            <span class="tag-pill">${pctReady}% Battle Ready</span>
          </div>
          <div class="card-body">
            <div class="hobby-progress-bar">
              <div class="hobby-prog-fill" style="width:${pctReady}%"></div>
            </div>
            <div class="inline-controls" style="justify-content:space-between;margin:8px 0 12px;flex-wrap:wrap;">
              ${PAINT_STAGES.map((st) => `<span class="tag-pill">${st}: <strong>${stageCounts[st] || 0}</strong></span>`).join('')}
            </div>
            <div class="unit-picker-list">
              ${activeArmy.units.map((row) => {
                const u = findUnit(row.unitId);
                if (!u) return '';
                const stage = paintProgress[row.uid] || 'Unbuilt';
                const spr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getSpritePath(u) : '';
                const baseStr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getBaseSize(u) : '32mm';
                return `
                  <div class="unit-picker-row">
                    <div class="inline-controls">
                      ${spr ? `<img src="${esc(spr)}" alt="${esc(u.name)}" class="mini-sprite-icon" />` : ''}
                      <div><strong>${esc(u.name)}</strong> <span class="base-size-pill">⭕ ${esc(baseStr)}</span></div>
                    </div>
                    <button type="button" class="btn btn-xs ${stage === 'Battle Ready' ? 'btn-primary' : ''}" data-ab-paint="${esc(row.uid)}">🎨 ${esc(stage)} →</button>
                  </div>
                `;
              }).join('') || '<p class="muted">Add units to your army to track painting progress!</p>'}
            </div>
          </div>
        </div>

        <!-- BASE & 5x2mm NEODYMIUM MAGNET CALCULATOR -->
        <div class="card">
          <div class="card-head">
            <h3 class="card-title">🧲 Official Base &amp; 5×2mm Magnet Calculator</h3>
            <span class="tag-pill">${mag.totalMagnets} Magnets Needed</span>
          </div>
          <div class="card-body">
            <div class="ab-metrics-grid" style="grid-template-columns:repeat(3,1fr);margin-bottom:10px;">
              <div class="metric-tile"><span>Total Models</span><strong>${mag.totalModels}</strong></div>
              <div class="metric-tile"><span>5×2mm N52 Magnets</span><strong class="txt-good">${mag.totalMagnets}×</strong></div>
              <div class="metric-tile"><span>Recommended Pack</span><strong>${Math.ceil((mag.totalMagnets + 5) / 50) * 50} pcs</strong></div>
            </div>
            <p class="muted" style="font-size:12px;margin-top:0;">Official Archon Studio StarCraft TMG bases include pre-molded <strong>5×2mm magnet slots</strong> underneath (1× for 25–40mm, 2× for 50–80mm/Oval, 3× for 100mm, 4× for 150mm).</p>
            <table class="audit-table">
              <thead><tr><th>Base Size</th><th>Models</th><th>Magnets / Base</th><th>Total 5×2mm</th><th>Units</th></tr></thead>
              <tbody>
                ${mag.byBase.map((b) => `
                  <tr>
                    <td><span class="base-size-pill">⭕ ${esc(b.base)}</span></td>
                    <td><strong>${b.models}</strong></td>
                    <td>${b.magnetsPerModel}×</td>
                    <td class="txt-good"><strong>${b.totalMagnets}</strong></td>
                    <td><small class="muted">${esc(b.unitNames.join(', '))}</small></td>
                  </tr>
                `).join('') || '<tr><td colspan="5" class="muted">No units in active army.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <!-- OFFICIAL-STYLE FACTION PAINT RECIPES -->
      <div class="card" style="margin-top:14px;">
        <div class="card-head">
          <h3 class="card-title">🖌️ Koprulu Faction Paint Recipes (Citadel · Vallejo · Army Painter)</h3>
          <div class="tab-strip">
            ${['All', 'Terran', 'Zerg', 'Protoss'].map((f) => `<button type="button" class="tab-btn ${hobbyRecipeFilter === f ? 'active' : ''}" data-hobby-fac="${f}">${f}</button>`).join('')}
          </div>
        </div>
        <div class="card-body">
          <div class="catalog-grid">
            ${recipes.map((rec) => `
              <div class="catalog-card faction-border-${rec.faction.toLowerCase()}">
                <div class="catalog-card-head">
                  <span class="faction-pill faction-${rec.faction.toLowerCase()}">${esc(rec.faction)}</span>
                  <div class="paint-swatches">${rec.swatches.map((hex) => `<span class="paint-swatch" style="background:${hex}" title="${hex}"></span>`).join('')}</div>
                </div>
                <h4 style="margin:6px 0 8px;">${esc(rec.scheme)}</h4>
                <div class="recipe-steps">
                  ${rec.steps.map((st) => `
                    <div class="recipe-step-box">
                      <strong>${esc(st.part)}</strong>
                      <div><span class="tag-pill">Citadel</span> ${esc(st.citadel)}</div>
                      <div><span class="tag-pill">Vallejo</span> ${esc(st.vallejo)}</div>
                      <div><span class="tag-pill">Army Painter</span> ${esc(st.ap)}</div>
                    </div>
                  `).join('')}
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function render() {
    if (!container || !activeArmy) return;
    const val = validateArmy(activeArmy);
    const facMeta = (root.SCTMG_UNITS && root.SCTMG_UNITS.FACTION_META[activeArmy.faction]) || { resource: 'Resource', resourceShort: 'RES', icon: '⚡' };
    const fCards = getFactionCards().filter((c) => c.faction === activeArmy.faction);
    const tCards = getTacticalCards().filter((c) => c.faction === activeArmy.faction);
    const facUnits = getAllUnits().filter((u) => u.faction === activeArmy.faction && (roleFilter === 'All' || u.unitType === roleFilter) && (!searchQuery || u.name.toLowerCase().includes(searchQuery.toLowerCase())));

    const paintReadyCount = activeArmy.units.filter((r) => (paintProgress[r.uid] || 'Unbuilt') === 'Battle Ready').length;
    const listSettings = container.querySelector('.ab-list-settings');
    const compactScreen = root.matchMedia?.('(max-width: 720px), (orientation: landscape) and (max-height: 540px) and (any-pointer: coarse)');
    const listSettingsOpen = listSettings?.open ?? !compactScreen?.matches;

    container.innerHTML = `
      <div class="ab-header-bar card">
        <div class="ab-subnav">
          <div class="tab-strip">
            <button type="button" class="tab-btn ${subTab === 'builder' ? 'active' : ''}" data-ab-tab="builder">🛡️ Army Builder</button>
            <button type="button" class="tab-btn ${subTab === 'roster' ? 'active' : ''}" data-ab-tab="roster">📋 Roster &amp; Print</button>
            <button type="button" class="tab-btn ${subTab === 'compare' ? 'active' : ''}" data-ab-tab="compare">⚖️ Compare Units</button>
            <button type="button" class="tab-btn ${subTab === 'hobby' ? 'active' : ''}" data-ab-tab="hobby">🎨 Hobby &amp; Magnets</button>
            <button type="button" class="tab-btn ${subTab === 'prices' ? 'active' : ''}" data-ab-tab="prices">💰 Prices (${root.SCTMG_PRICES ? root.SCTMG_PRICES.TOTAL_KITS_SCANNED : 25})</button>
            <button type="button" class="tab-btn ${subTab === 'cards' ? 'active' : ''}" data-ab-tab="cards">🃏 Cards (${getFactionCards().length + getTacticalCards().length})</button>
            <button type="button" class="tab-btn ${subTab === 'catalog' ? 'active' : ''}" data-ab-tab="catalog">🗂️ Units (${getAllUnits().length})</button>
            <button type="button" class="tab-btn ${subTab === 'audit' ? 'active' : ''}" data-ab-tab="audit">⚔️ Clash &amp; Audit</button>
          </div>
          <div class="ab-validation-badge ${val.valid ? 'valid-ok' : 'valid-err'}">
            ${val.valid ? '✅ Valid StarCraft TMG List' : `⚠️ ${val.errors.length} Issue${val.errors.length > 1 ? 's' : ''}`}
          </div>
        </div>
        <details class="ab-list-settings" ${listSettingsOpen ? 'open' : ''}>
          <summary>Manage army lists <span class="muted" id="abCurrentListName">${esc(activeArmy.name)}</span></summary>
          <div class="ab-header-row">
            <div class="inline-controls">
              <select id="abSavedSelect" class="input-sm" aria-label="Saved Armies">
                ${savedArmies.map((a) => `<option value="${esc(a.id)}" ${a.id === activeArmy.id ? 'selected' : ''}>${esc(a.name)} (${esc(a.faction)})</option>`).join('')}
              </select>
              <input type="text" id="abArmyName" class="input-sm" value="${esc(activeArmy.name)}" aria-label="Army Name" />
              <select id="abFactionSelect" class="input-sm" aria-label="Race">
                ${['Terran', 'Zerg', 'Protoss'].map((f) => `<option value="${f}" ${activeArmy.faction === f ? 'selected' : ''}>${f}</option>`).join('')}
              </select>
              <select id="abFormatSelect" class="input-sm" aria-label="Format Limit">
                <option value="1000|100" ${activeArmy.mineralLimit === 1000 ? 'selected' : ''}>Skirmish (1,000 Min / 100 Gas)</option>
                <option value="2000|200" ${activeArmy.mineralLimit === 2000 ? 'selected' : ''}>Standard (2,000 Min / 200 Gas)</option>
                <option value="3000|300" ${activeArmy.mineralLimit === 3000 ? 'selected' : ''}>Grand Offensive (3,000 Min / 300 Gas)</option>
                <option value="0|0" ${activeArmy.mineralLimit === 0 ? 'selected' : ''}>Unlimited Sandbox</option>
              </select>
            </div>
            <div class="inline-controls">
              <select id="abStarterSelect" class="input-sm" aria-label="Load Official Starter">
                <option value="">⚡ Load Starter List...</option>
                ${getStarterLists().map((s) => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}
              </select>
              <button type="button" id="btnAbNewArmy" class="btn btn-sm">+ New List</button>
              ${savedArmies.length > 1 ? '<button type="button" id="btnAbDeleteArmy" class="btn btn-sm btn-danger" aria-label="Delete current saved army">🗑️</button>' : ''}
              <button type="button" id="btnAbImportSeed" class="btn btn-sm ${showSeedImportBar ? 'btn-primary' : ''}">🔑 Open Seed</button>
              <button type="button" id="btnAbShareSeed" class="btn btn-sm btn-primary">📱 Share / QR</button>
            </div>
          </div>
          ${showSeedImportBar ? `
            <div class="inline-controls" id="abSeedImportBar" style="margin-top:8px;padding-top:8px;border-top:1px solid var(--border);">
              <input type="text" id="abSeedImportInp" class="input-sm" placeholder="Paste an army seed (SC1-…)" aria-label="Army seed" />
              <button type="button" id="btnAbApplySeed" class="btn btn-sm btn-primary">📥 Load Seed</button>
              <button type="button" id="btnAbCancelSeed" class="btn btn-xs">✕</button>
            </div>` : ''}
        </details>
      </div>

      ${subTab === 'prices' ? renderPriceExplorer() : (
        subTab === 'cards' ? renderCardVault() : (
          subTab === 'catalog' ? renderFactionsCatalog() : (
            subTab === 'roster' ? renderRosterPrintView(val) : (
              subTab === 'compare' ? renderUnitComparator() : (
                subTab === 'hobby' ? renderHobbyStudio() : (
                  subTab === 'audit' ? renderWholeArmyAudit() : `
      <!-- BEGINNER 3-STEP ARMY GUIDE + 1-CLICK LEGAL STARTER LISTS -->
      <div class="beginner-helper-strip">
        <div class="beginner-helper-copy">
          🌱 <strong>New to Army Building?</strong> <b>1)</b> Pick a Race &amp; Faction Card → <b>2)</b> Spend <em>Vespene Gas</em> on Tactical Cards to unlock extra slots → <b>3)</b> Spend <em>Minerals</em> on Units &amp; see cheapest real box prices!
        </div>
        <div class="inline-controls">
          <button type="button" class="btn btn-xs btn-primary" data-ab-quick-starter="Terran">🛡️ Terran Starter</button>
          <button type="button" class="btn btn-xs btn-primary" data-ab-quick-starter="Zerg">🦠 Zerg Starter</button>
          <button type="button" class="btn btn-xs btn-primary" data-ab-quick-starter="Protoss">💠 Protoss Starter</button>
        </div>
      </div>

      <!-- RESOURCE & SLOT SUMMARY STRIP -->
      <div class="ab-metrics-grid">
        <div class="metric-tile" title="Spent on Units &amp; Card Upgrades (1,000 for Skirmish, 2,000 for Standard)">
          <span>💎 Minerals</span>
          <strong class="${val.mineralLimit && val.mineralsSpent > val.mineralLimit ? 'txt-danger' : ''}">${val.mineralsSpent}${val.mineralLimit ? ` / ${val.mineralLimit}` : ''}</strong>
        </div>
        <div class="metric-tile" title="10% of your Mineral Limit — spent on Tactical Cards that unlock extra Army Slots &amp; abilities">
          <span>🧪 Vespene Gas</span>
          <strong class="${val.gasLimit && val.gasSpent > val.gasLimit ? 'txt-danger' : ''}">${val.gasSpent}${val.gasLimit ? ` / ${val.gasLimit}` : ''}</strong>
        </div>
        <div class="metric-tile" title="Faction Resource gained per round to trigger active abilities &amp; cards">
          <span>${facMeta.icon} ${facMeta.resource}</span>
          <strong>+${val.resourceIncome} / Rd</strong>
        </div>
        <div class="metric-tile" title="Each Unit's Supply uses that many Slots of its role (Hero, Core, Elite, Support, Air)">
          <span>📦 Army Slots (${val.totalSlotsUsed}/${val.totalSlotsMax})</span>
          <div class="slot-pills">
            ${['Hero', 'Core', 'Elite', 'Support', 'Air'].map((k) => `<span class="slot-pill ${val.slotsUsed[k] > val.slotsMax[k] ? 'slot-over' : ''}">${k}: ${val.slotsUsed[k]}/${val.slotsMax[k]}</span>`).join('')}
          </div>
        </div>
        <div class="metric-tile" title="Track your physical miniature build &amp; painting progress!">
          <span>🎨 Battle Ready</span>
          <strong>${paintReadyCount} / ${activeArmy.units.length}</strong>
        </div>
      </div>

      ${val.errors.length ? `<div class="alert-danger-box">${val.errors.map((e) => `<div>⚠️ ${esc(e)}</div>`).join('')}</div>` : ''}

      ${renderCostBanner(val)}
      ${renderListDoctorCard(val)}

      <div class="ab-two-col">
        <!-- LEFT COLUMN: FACTION CARD, TACTICAL CARDS & UNIT CATALOG -->
        <div class="ab-col-left">
          <section class="card">
            <div class="card-head"><h3 class="card-title">1. Faction Card &amp; Tactical Cards</h3></div>
            <div class="card-body">
              <label class="field-lbl">Faction Card (${esc(activeArmy.faction)})</label>
              <select id="abFactionCardSel" class="input-full">
                ${fCards.map((c) => `<option value="${esc(c.id)}" ${activeArmy.factionCardId === c.id ? 'selected' : ''}>${esc(c.name)} (+${c.resource} ${facMeta.resourceShort} · Slots H:${c.slots.Hero} C:${c.slots.Core} E:${c.slots.Elite} S:${c.slots.Support} A:${c.slots.Air})</option>`).join('')}
              </select>
              ${val.factionCard && val.factionCard.boosts.length ? `
                <div class="fc-boosts">${val.factionCard.boosts.map((b) => `<div class="tiny-boost"><strong>${esc(b.name)}:</strong> ${esc(cleanBoostDescription(b.name, b.description))}</div>`).join('')}</div>` : ''}

              <label class="field-lbl" style="margin-top:12px;">Tactical Cards (Vespene Gas · Unlocks Extra Army Slots)</label>
              <div class="tactical-picker-list">
                ${tCards.map((tc) => {
                  const chosen = (activeArmy.tacticalCardIds || []).includes(tc.id);
                  const slotBonus = Object.entries(tc.slots || {}).filter(([, v]) => v > 0).map(([k, v]) => `+${v} ${k}`).join(', ');
                  return `
                    <label class="tactical-item ${chosen ? 'chosen' : ''}">
                      <input type="checkbox" data-ab-toggle-tc="${esc(tc.id)}" ${chosen ? 'checked' : ''} />
                      <div class="tactical-item-body">
                        <div class="tactical-item-top">
                          <strong>${esc(tc.name)}</strong>
                          <span>${tc.cost} Gas${tc.resource ? ` · +${tc.resource} ${facMeta.resourceShort}` : ''}${slotBonus ? ` · ${slotBonus}` : ''}</span>
                        </div>
                        ${(tc.boosts || []).slice(0, 1).map((b) => { const cd = cleanBoostDescription(b.name, b.description); return `<small class="muted">${esc(b.name)}: ${esc(cd.slice(0, 120))}${cd.length > 120 ? '…' : ''}</small>`; }).join('')}
                      </div>
                    </label>
                  `;
                }).join('')}
              </div>
            </div>
          </section>

          <section class="card" style="margin-top:14px;">
            <div class="card-head">
              <h3 class="card-title">2. Add ${esc(activeArmy.faction)} Units</h3>
              <input type="search" id="abUnitSearch" class="input-sm" placeholder="Filter units..." value="${esc(searchQuery)}" />
            </div>
            <div class="card-body">
              <div class="tab-strip" style="margin-bottom:10px;flex-wrap:wrap;">
                ${['All', 'Hero', 'Core', 'Elite', 'Support', 'Air', 'Other'].map((r) => `<button type="button" class="tab-btn ${roleFilter === r ? 'active' : ''}" data-ab-role="${r}">${r}</button>`).join('')}
              </div>
              <div class="unit-picker-list">
                ${facUnits.map((u) => {
                  const pr = root.SCTMG_PRICES ? root.SCTMG_PRICES.getUnitPrice(u.id, u.small.models) : null;
                  const spr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getSpritePath(u) : '';
                  const baseStr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getBaseSize(u) : '32mm';
                  return `
                    <div class="unit-picker-row">
                      <div class="inline-controls">
                        ${spr ? `<img src="${esc(spr)}" alt="${esc(u.name)}" class="mini-sprite-icon" loading="lazy" />` : ''}
                        <div class="unit-picker-info">
                          <strong>${esc(u.name)}</strong> <span class="tag-pill">${esc(u.unitType)}</span> <span class="base-size-pill">⭕ ${esc(baseStr)}</span>${u.unique ? ' <span class="unique-pill">UNIQUE</span>' : ''}${(u.restrictedTo && u.restrictedTo.length) ? ` <span class="tag-pill" title="Sub-faction restricted">🔒 ${esc(u.restrictedTo.join('/'))}</span>` : ''}${(u.summonedBy && u.summonedBy.length) ? ` <span class="tag-pill">✨ Summoned</span>` : ''}
                          <div class="muted" style="font-size:11.5px;">
                            Small: ${u.small.models}m / ${u.small.supply} Sup / <strong>${u.small.cost} Min</strong>
                            ${u.large ? ` · Large: ${u.large.models}m / ${u.large.supply} Sup / <strong>${u.large.cost} Min</strong>` : ''}
                            ${pr ? ` · 💰 $${pr.price.toFixed(2)}` : ''}
                          </div>
                        </div>
                      </div>
                      <button type="button" class="btn btn-xs btn-primary" data-ab-add-unit="${esc(u.id)}">+ Add</button>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>
          </section>
        </div>

        <!-- RIGHT COLUMN: ACTIVE ARMY ROSTER & UPGRADES -->
        <div class="ab-col-right">
          <section class="card">
            <div class="card-head">
              <h3 class="card-title">3. Your Mustered Army (${activeArmy.units.length} Units · ${val.totalModels} Models)</h3>
              <button type="button" id="btnAbClearUnits" class="btn btn-xs">Clear Units</button>
            </div>
            <div class="card-body">
              ${!activeArmy.units.length ? '<p class="muted">Click <strong>+ Add</strong> on any unit on the left or choose an Official Starter List above!</p>' : activeArmy.units.map((row) => {
                const u = findUnit(row.unitId);
                if (!u) return '';
                const tier = (row.size === 'large' && u.large) ? u.large : u.small;
                const allUpgrades = [...(u.weaponUpgrades || []), ...(u.abilityUpgrades || [])];
                const pr = root.SCTMG_PRICES ? root.SCTMG_PRICES.getUnitPrice(u.id, tier.models) : null;
                const spr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getSpritePath(u) : '';
                const baseStr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getBaseSize(u) : '32mm';
                const stage = paintProgress[row.uid] || 'Unbuilt';
                return `
                  <div class="roster-entry-card">
                    <div class="roster-entry-top">
                      <div class="inline-controls">
                        ${spr ? `<img src="${esc(spr)}" alt="${esc(u.name)}" class="mini-sprite-icon" loading="lazy" />` : ''}
                        <div>
                          <strong>${esc(u.name)}</strong> <span class="tag-pill">${esc(u.unitType)}</span> <span class="base-size-pill">⭕ ${esc(baseStr)}</span>
                          <span class="muted"> · ${tier.models}m · ${tier.supply} Sup · <strong>${tier.cost} Min</strong></span>
                          ${pr ? ` · <a class="th-link-mini" href="${esc(pr.url)}" target="_blank" rel="noopener">💰 $${pr.totalPrice.toFixed(2)} (${pr.boxes} box${pr.boxes > 1 ? 'es' : ''})</a>` : ''}
                        </div>
                      </div>
                      <div class="inline-controls">
                        ${u.large ? `
                          <button type="button" class="btn btn-xs ${row.size === 'small' ? 'btn-primary' : ''}" data-ab-size="${esc(row.uid)}|small">S (${u.small.models})</button>
                          <button type="button" class="btn btn-xs ${row.size === 'large' ? 'btn-primary' : ''}" data-ab-size="${esc(row.uid)}|large">L (${u.large.models})</button>
                        ` : ''}
                        <button type="button" class="btn btn-xs" data-ab-paint="${esc(row.uid)}" title="Cycle Hobby Painting Stage">🎨 ${esc(stage)}</button>
                        <button type="button" class="btn btn-xs" data-ab-test-arena="${esc(row.uid)}" title="Send this configured squad straight to the Dice Arena!">⚔️ Test</button>
                        <button type="button" class="btn btn-xs btn-danger" data-ab-remove="${esc(row.uid)}">✕</button>
                      </div>
                    </div>
                    ${allUpgrades.length ? `
                      <div class="roster-upgrades-strip">
                        ${allUpgrades.map((up) => {
                          const on = (row.upgrades || []).some((s) => s.toLowerCase() === up.name.toLowerCase());
                          const c = (row.size === 'large' && up.costL > 0) ? up.costL : up.costS;
                          return `<button type="button" class="upg-chip ${on ? 'active' : ''}" data-ab-upg="${esc(row.uid)}|${esc(up.name)}">${on ? '✓ ' : '+ '}${esc(up.name)} (${c})</button>`;
                        }).join('')}
                      </div>` : ''}
                  </div>
                `;
              }).join('')}
            </div>
          </section>
        </div>
      </div>
    `)))))) }
    `;

    bindEvents();
  }

  function bindEvents() {
    if (!container) return;
    const on = (id, ev, fn) => { const el = container.querySelector('#' + id); if (el) el.addEventListener(ev, fn); };

    on('abSavedSelect', 'change', (e) => {
      const found = savedArmies.find((a) => a.id === e.target.value);
      if (found) { activeArmy = found; abCompareUserPicked = false; clashOppUserPicked = false; lastAbDiff = null; lastClashResult = null; persist(); render(); }
    });
    on('abArmyName', 'input', (e) => {
      activeArmy.name = e.target.value;
      container.querySelector('#abCurrentListName').textContent = activeArmy.name;
      persist();
    });
    on('abFactionSelect', 'change', (e) => {
      const fac = e.target.value;
      const fc = getFactionCards().find((c) => c.faction === fac);
      activeArmy.faction = fac;
      activeArmy.factionCardId = fc ? fc.id : '';
      activeArmy.tacticalCardIds = [];
      activeArmy.units = [];
      persist();
      render();
    });
    on('abFormatSelect', 'change', (e) => {
      const [ml, gl] = e.target.value.split('|').map(Number);
      activeArmy.mineralLimit = ml;
      activeArmy.gasLimit = gl;
      persist();
      render();
    });
    on('abFactionCardSel', 'change', (e) => {
      activeArmy.factionCardId = e.target.value;
      persist();
      render();
    });
    on('btnAbNewArmy', 'click', () => {
      const na = createDefaultArmy(activeArmy.faction);
      const baseName = na.name;
      let idx = 2;
      while (savedArmies.some((a) => a.faction === na.faction && String(a.name || '').trim().toLowerCase() === na.name.toLowerCase())) {
        na.name = `${baseName} #${idx++}`;
      }
      savedArmies.unshift(na);
      activeArmy = na;
      persist();
      render();
    });
    on('btnAbDeleteArmy', 'click', () => {
      if (savedArmies.length <= 1) return;
      savedArmies = savedArmies.filter((a) => a.id !== activeArmy.id);
      activeArmy = savedArmies[0];
      persist();
      render();
      if (callbacks.onToast) callbacks.onToast('🗑️ Army list deleted.');
    });
    on('abStarterSelect', 'change', (e) => {
      const st = getStarterLists().find((s) => s.id === e.target.value);
      if (!st) return;
      const built = buildFromStarter(st);
      const existingIdx = savedArmies.findIndex((a) => a.name === built.name && a.faction === built.faction);
      if (existingIdx >= 0) {
        built.id = savedArmies[existingIdx].id;
        savedArmies[existingIdx] = built;
      } else {
        savedArmies.unshift(built);
      }
      activeArmy = built;
      abCompareUserPicked = false;
      clashOppUserPicked = false;
      lastAbDiff = null;
      lastClashResult = null;
      persist();
      render();
    });
    on('btnAbClearUnits', 'click', () => { activeArmy.units = []; persist(); render(); });
    on('abUnitSearch', 'input', (e) => { searchQuery = e.target.value; render(); const el = container.querySelector('#abUnitSearch'); if (el) { el.focus(); el.setSelectionRange(searchQuery.length, searchQuery.length); } });
    on('abCatSearch', 'input', (e) => { searchQuery = e.target.value; render(); const el = container.querySelector('#abCatSearch'); if (el) { el.focus(); el.setSelectionRange(searchQuery.length, searchQuery.length); } });
    on('abPriceSearch', 'input', (e) => { searchQuery = e.target.value; render(); const el = container.querySelector('#abPriceSearch'); if (el) { el.focus(); el.setSelectionRange(searchQuery.length, searchQuery.length); } });
    on('abCardSearch', 'input', (e) => { searchQuery = e.target.value; render(); const el = container.querySelector('#abCardSearch'); if (el) { el.focus(); el.setSelectionRange(searchQuery.length, searchQuery.length); } });
    container.querySelectorAll('[data-ab-ctype]').forEach((b) => b.addEventListener('click', () => { cardTypeFilter = b.dataset.abCtype; render(); }));
    container.querySelectorAll('[data-vault-equip]').forEach((b) => b.addEventListener('click', () => {
      const [kind, cid] = b.dataset.vaultEquip.split('|');
      if (kind === 'fc') {
        activeArmy.factionCardId = cid;
      } else {
        activeArmy.tacticalCardIds = activeArmy.tacticalCardIds || [];
        const idx = activeArmy.tacticalCardIds.indexOf(cid);
        if (idx >= 0) activeArmy.tacticalCardIds.splice(idx, 1);
        else activeArmy.tacticalCardIds.push(cid);
      }
      persist();
      render();
      if (callbacks.onToast) callbacks.onToast('🃏 Updated army card selection!');
    }));
    on('abClashOppSel', 'change', (e) => { clashOpponentId = e.target.value; clashOppUserPicked = true; lastClashResult = null; render(); });
    on('abCompareListSel', 'change', (e) => { abCompareId = e.target.value; abCompareUserPicked = true; lastAbDiff = null; render(); });
    on('btnAbRunDiff', 'click', () => {
      if (!activeArmy.units.length) {
        if (callbacks.onToast) callbacks.onToast('⚠️ Add units to your active army first!');
        return;
      }
      let listB = null;
      if (abCompareId.startsWith('saved:')) {
        listB = savedArmies.find((a) => a.id === abCompareId.slice(6));
      } else {
        const st = getStarterLists().find((s) => s.id === abCompareId) || getStarterLists()[0];
        if (st) listB = buildFromStarter(st);
      }
      if (!listB || !listB.units.length) return;
      lastAbDiff = compareTwoArmyLists(activeArmy, listB, 300);
      render();
      if (callbacks.onToast) callbacks.onToast(`⚖️ Compared "${activeArmy.name}" vs "${listB.name}"!`);
    });
    const launchProxiesForActive = () => {
      if (!root.SCTMG_COMMAND_HUB || !root.SCTMG_COMMAND_HUB.openProxyPrinterModal) return;
      const agg = new Map();
      for (const r of (activeArmy.units || [])) {
        const u = findUnit(r.unitId);
        if (!u) continue;
        const cnt = (r.size === 'large' && u.large) ? u.large.models : u.small.models;
        agg.set(u.id, (agg.get(u.id) || 0) + cnt);
      }
      const list = [...agg.entries()].map(([unitId, qty]) => ({ unitId, qty }));
      root.SCTMG_COMMAND_HUB.openProxyPrinterModal(list.length ? list : undefined);
    };
    on('btnAbOpenProxies', 'click', launchProxiesForActive);
    on('btnHobbyOpenProxies', 'click', launchProxiesForActive);
    container.querySelectorAll('[data-hobby-brand]').forEach((b) => b.addEventListener('click', () => {
      hobbyPaintBrand = b.dataset.hobbyBrand;
      render();
    }));
    on('btnAbRunClash', 'click', () => {
      const E = root.SCTMG_ENGINE;
      if (!E || !E.runArmyClash) return;
      if (!activeArmy.units.length) {
        if (callbacks.onToast) callbacks.onToast('⚠️ Add units to your army first!');
        return;
      }
      let oppArmy = null;
      if (clashOpponentId.startsWith('saved:')) {
        oppArmy = savedArmies.find((a) => a.id === clashOpponentId.slice(6));
      } else {
        const st = getStarterLists().find((s) => s.id === clashOpponentId) || getStarterLists()[0];
        if (st) oppArmy = buildFromStarter(st);
      }
      if (!oppArmy || !oppArmy.units.length) return;
      const toRoster = (arm) => arm.units.map((r) => {
        const u = findUnit(r.unitId);
        if (!u) return null;
        const tier = (r.size === 'large' && u.large) ? u.large : u.small;
        return { unit: u, opts: { size: r.size, modelsAlive: tier.models, upgrades: r.upgrades || [] } };
      }).filter(Boolean);
      const res = E.runArmyClash(toRoster(activeArmy), toRoster(oppArmy), { distance: 10 }, 300);
      lastClashResult = { ...res, nameA: activeArmy.name, nameB: oppArmy.name };
      render();
      if (callbacks.onToast) callbacks.onToast(`⚔️ Simulated 300 battles: ${activeArmy.name} ${Math.round(res.winRateA * 100)}% vs ${oppArmy.name} ${Math.round(res.winRateB * 100)}%!`);
    });

    on('btnAbCopyTextList', 'click', () => {
      const val = validateArmy(activeArmy);
      const lines = [
        `=== ${activeArmy.name} (${activeArmy.faction}) ===`,
        `Minerals: ${val.mineralsSpent}/${val.mineralLimit || '∞'} | Gas: ${val.gasSpent}/${val.gasLimit || '∞'} | Supply: ${val.totalSupply}`,
        `Faction Card: ${val.factionCard ? val.factionCard.name : 'None'}`,
        val.tacticalCards.length ? `Tactical Cards: ${val.tacticalCards.map((c) => c.name).join(', ')}` : '',
        '',
        ...activeArmy.units.map((r) => {
          const u = findUnit(r.unitId);
          if (!u) return '';
          const tier = (r.size === 'large' && u.large) ? u.large : u.small;
          const base = root.SCTMG_MODELS ? root.SCTMG_MODELS.getBaseSize(u) : '32mm';
          return `- ${u.name} (${r.size === 'large' ? 'Large' : 'Small'}, ${tier.models}m, ${base}, ${tier.cost} Min)${r.upgrades && r.upgrades.length ? ` [${r.upgrades.join(', ')}]` : ''}`;
        }),
        '',
        `Seed: ${encodeSeed(activeArmy)}`,
      ].filter(Boolean).join('\n');
      if (navigator.clipboard) navigator.clipboard.writeText(lines).catch(() => {});
      if (callbacks.onToast) callbacks.onToast('📋 Full plain-text StarCraft TMG list copied!');
    });
    on('btnAbCopySeed', 'click', () => {
      const seed = encodeSeed(activeArmy);
      if (navigator.clipboard) navigator.clipboard.writeText(seed).catch(() => {});
      if (callbacks.onToast) callbacks.onToast('🔑 Army Seed Code copied to clipboard!');
    });
    on('btnAbToggleCover', 'click', () => { showCoverSheet = !showCoverSheet; render(); });
    on('btnAbToggleTokenPack', 'click', () => { showTokenPack = !showTokenPack; render(); });
    on('abPlayerNameInp', 'change', (e) => { playerMeta.playerName = e.target.value; persist(); render(); });
    on('abEventNameInp', 'change', (e) => { playerMeta.eventName = e.target.value; persist(); render(); });
    on('btnPrintTokenPackOnly', 'click', () => {
      if (typeof document !== 'undefined') document.body.classList.add('print-tokens-only');
      window.print();
      setTimeout(() => { if (typeof document !== 'undefined') document.body.classList.remove('print-tokens-only'); }, 500);
    });
    on('btnAbPrintRoster', 'click', () => { window.print(); });
    on('btnAbPrintFullPacket', 'click', () => {
      const pInp = container.querySelector('#abPlayerNameInp');
      const eInp = container.querySelector('#abEventNameInp');
      if (pInp) playerMeta.playerName = pInp.value;
      if (eInp) playerMeta.eventName = eInp.value;
      persist();
      showCoverSheet = true;
      showTokenPack = true;
      render();
      if (typeof document !== 'undefined') document.body.classList.add('print-full-packet');
      setTimeout(() => {
        window.print();
        setTimeout(() => { if (typeof document !== 'undefined') document.body.classList.remove('print-full-packet'); }, 500);
      }, 120);
    });
    on('btnClearTargets', 'click', () => {
      targetPrices = {};
      persist();
      render();
      if (callbacks.onToast) callbacks.onToast('🎯 Cleared all Target Price alerts.');
    });
    on('btnClearShopChecked', 'click', () => {
      shopChecked = {};
      persist();
      render();
      if (callbacks.onToast) callbacks.onToast('↺ Reset shopping checklist.');
    });
    on('btnAbWishlistFilter', 'click', () => { priceWishlistOnly = !priceWishlistOnly; render(); });
    container.querySelectorAll('[data-th-target]').forEach((inp) => inp.addEventListener('change', () => {
      const slug = inp.dataset.thTarget;
      const val = Number(inp.value);
      if (Number.isFinite(val) && val > 0) {
        targetPrices[slug] = val;
        wishlistSlugs[slug] = true;
      } else {
        delete targetPrices[slug];
      }
      persist();
      render();
      if (callbacks.onToast) callbacks.onToast(val > 0 ? `🎯 Target Price set to $${val.toFixed(0)} — we’ll flag this box whenever ThriftHammer hits it!` : '🎯 Cleared Target Price');
    }));
    container.querySelectorAll('[data-shop-chk]').forEach((cb) => cb.addEventListener('change', () => {
      const slug = cb.dataset.shopChk;
      if (cb.checked) shopChecked[slug] = true; else delete shopChecked[slug];
      persist();
      render();
    }));
    container.querySelectorAll('[data-wish-toggle]').forEach((b) => b.addEventListener('click', () => {
      const slug = b.dataset.wishToggle;
      if (wishlistSlugs[slug]) delete wishlistSlugs[slug]; else wishlistSlugs[slug] = true;
      persist();
      render();
      if (callbacks.onToast) callbacks.onToast(wishlistSlugs[slug] ? '⭐ Added box to your Wishlist!' : '☆ Removed from Wishlist');
    }));
    container.querySelectorAll('[data-mtx-duel]').forEach((b) => b.addEventListener('click', () => {
      const [idA, idB] = b.dataset.mtxDuel.split('|');
      if (callbacks.onLaunchMatchup) callbacks.onLaunchMatchup(idA, idB, 10, null);
      else if (callbacks.onSendToArena) callbacks.onSendToArena('A', idA, 'small', []);
    }));
    container.querySelectorAll('[data-budget-fac]').forEach((b) => b.addEventListener('click', () => {
      budgetFaction = b.dataset.budgetFac;
      render();
    }));
    container.querySelectorAll('[data-budget-amt]').forEach((b) => b.addEventListener('click', () => {
      budgetAmount = Number(b.dataset.budgetAmt) || 150;
      render();
    }));
    on('abBudgetCustom', 'change', (e) => {
      const v = e.target.value === '' ? 150 : Number(e.target.value);
      budgetAmount = Number.isFinite(v) ? Math.max(0, Math.min(2000, v)) : 150;
      render();
    });
    on('btnLoadBudgetArmy', 'click', () => {
      const plan = buildBudgetShoppingPlan(budgetFaction, budgetAmount);
      if (!plan || !plan.playableUnits.length) return;
      const newArm = createDefaultArmy(budgetFaction);
      newArm.name = `${budgetFaction} $${budgetAmount} Budget Force`;
      newArm.mineralLimit = plan.totalMinerals > 1000 ? 2000 : 1000;
      newArm.gasLimit = newArm.mineralLimit === 2000 ? 200 : 100;
      newArm.units = plan.playableUnits.map((u) => ({ uid: uid(), unitId: u.unitId, size: u.size, upgrades: [] }));
      const dupIdx = savedArmies.findIndex((a) => a.faction === newArm.faction && String(a.name || '').trim().toLowerCase() === newArm.name.toLowerCase());
      if (dupIdx >= 0) {
        newArm.id = savedArmies[dupIdx].id;
        savedArmies[dupIdx] = newArm;
      } else {
        savedArmies.unshift(newArm);
      }
      activeArmy = newArm;
      subTab = 'builder';
      persist();
      render();
      if (callbacks.onToast) callbacks.onToast(`🛒 Loaded ${plan.totalMinerals}-Min ${budgetFaction} list ($${plan.spentUsd.toFixed(2)} cart)!`);
    });
    on('btnAbShareSeed', 'click', () => {
      if (callbacks.onShareArmy) callbacks.onShareArmy(activeArmy, encodeSeed(activeArmy));
    });
    on('btnAbImportSeed', 'click', () => {
      showSeedImportBar = !showSeedImportBar;
      render();
      if (showSeedImportBar) {
        const inp = container.querySelector('#abSeedImportInp');
        if (inp) inp.focus();
      }
    });
    on('btnAbCancelSeed', 'click', () => {
      showSeedImportBar = false;
      render();
    });
    on('btnAbApplySeed', 'click', () => {
      const inp = container.querySelector('#abSeedImportInp');
      const seed = inp ? inp.value.trim() : '';
      if (!seed) {
        if (callbacks.onToast) callbacks.onToast('⚠️ Paste an SC1-... Army Seed Code first.');
        return;
      }
      const imported = decodeSeed(seed);
      if (!imported) {
        if (callbacks.onToast) callbacks.onToast('⚠️ Invalid Army Seed Code.');
        return;
      }
      showSeedImportBar = false;
      const dupIdx = savedArmies.findIndex((a) => a.faction === imported.faction && String(a.name || '').trim().toLowerCase() === String(imported.name || '').trim().toLowerCase());
      if (dupIdx >= 0) {
        imported.id = savedArmies[dupIdx].id;
        savedArmies[dupIdx] = imported;
      } else {
        savedArmies.unshift(imported);
      }
      activeArmy = imported;
      persist();
      render();
      if (callbacks.onToast) callbacks.onToast(`✅ Imported "${imported.name}"!`);
    });

    container.querySelectorAll('[data-ab-tab]').forEach((b) => b.addEventListener('click', () => {
      subTab = b.dataset.abTab;
      searchQuery = '';
      render();
    }));
    container.querySelectorAll('[data-cmp-slot]').forEach((sel) => sel.addEventListener('change', () => {
      compareIds[Number(sel.dataset.cmpSlot)] = sel.value;
      render();
    }));
    on('btnCmpLoadArmy', 'click', () => {
      const uniq = [...new Set((activeArmy.units || []).map((r) => r.unitId))].slice(0, 3);
      if (uniq.length) {
        compareIds = [uniq[0] || compareIds[0], uniq[1] || compareIds[1], uniq[2] || compareIds[2]];
        render();
        if (callbacks.onToast) callbacks.onToast('⚖️ Loaded your active army units into Comparator!');
      }
    });
    container.querySelectorAll('[data-hobby-fac]').forEach((b) => b.addEventListener('click', () => {
      hobbyRecipeFilter = b.dataset.hobbyFac;
      render();
    }));
    container.querySelectorAll('[data-ab-quick-starter]').forEach((b) => b.addEventListener('click', () => {
      loadStarterByFaction(b.dataset.abQuickStarter);
    }));
    on('btnAbOpenCollection', 'click', () => { subTab = 'prices'; render(); });
    on('btnClearOwned', 'click', () => {
      ownedBoxes = {};
      persist();
      render();
      if (callbacks.onToast) callbacks.onToast('📦 Cleared Owned Boxes collection.');
    });
    container.querySelectorAll('[data-own-toggle]').forEach((b) => b.addEventListener('click', () => {
      const slug = b.dataset.ownToggle;
      ownedBoxes[slug] = (Number(ownedBoxes[slug]) || 0) > 0 ? 0 : 1;
      if (!ownedBoxes[slug]) delete ownedBoxes[slug];
      persist();
      render();
      if (callbacks.onToast) callbacks.onToast('📦 Updated My Owned Boxes collection!');
    }));
    container.querySelectorAll('[data-own-delta]').forEach((b) => b.addEventListener('click', () => {
      const [slug, d] = b.dataset.ownDelta.split('|');
      const next = Math.max(0, (Number(ownedBoxes[slug]) || 0) + Number(d));
      if (next > 0) ownedBoxes[slug] = next; else delete ownedBoxes[slug];
      persist();
      render();
    }));
    container.querySelectorAll('[data-ab-role]').forEach((b) => b.addEventListener('click', () => { roleFilter = b.dataset.abRole; render(); }));
    container.querySelectorAll('[data-ab-cat-filter]').forEach((b) => b.addEventListener('click', () => { roleFilter = b.dataset.abCatFilter; render(); }));

    container.querySelectorAll('[data-ab-toggle-tc]').forEach((cb) => cb.addEventListener('change', () => {
      const id = cb.dataset.abToggleTc;
      const list = new Set(activeArmy.tacticalCardIds || []);
      if (cb.checked) list.add(id); else list.delete(id);
      activeArmy.tacticalCardIds = Array.from(list);
      persist();
      render();
    }));

    container.querySelectorAll('[data-ab-add-unit]').forEach((b) => b.addEventListener('click', () => {
      const u = findUnit(b.dataset.abAddUnit);
      if (!u) return;
      activeArmy.units.push({ uid: uid(), unitId: u.id, size: 'small', upgrades: [] });
      persist();
      render();
    }));

    container.querySelectorAll('[data-ab-remove]').forEach((b) => b.addEventListener('click', () => {
      activeArmy.units = activeArmy.units.filter((r) => r.uid !== b.dataset.abRemove);
      persist();
      render();
    }));

    container.querySelectorAll('[data-ab-size]').forEach((b) => b.addEventListener('click', () => {
      const [rowUid, sz] = b.dataset.abSize.split('|');
      const row = activeArmy.units.find((r) => r.uid === rowUid);
      if (row) { row.size = sz; persist(); render(); }
    }));

    container.querySelectorAll('[data-ab-paint]').forEach((b) => b.addEventListener('click', () => {
      const rowUid = b.dataset.abPaint;
      const cur = paintProgress[rowUid] || 'Unbuilt';
      paintProgress[rowUid] = PAINT_STAGES[(PAINT_STAGES.indexOf(cur) + 1) % PAINT_STAGES.length];
      persist();
      render();
    }));

    container.querySelectorAll('[data-ab-upg]').forEach((b) => b.addEventListener('click', () => {
      const [rowUid, upgName] = b.dataset.abUpg.split('|');
      const row = activeArmy.units.find((r) => r.uid === rowUid);
      if (!row) return;
      row.upgrades = row.upgrades || [];
      const idx = row.upgrades.findIndex((x) => x.toLowerCase() === upgName.toLowerCase());
      if (idx >= 0) row.upgrades.splice(idx, 1);
      else row.upgrades.push(upgName);
      persist();
      render();
    }));

    container.querySelectorAll('[data-ab-test-arena]').forEach((b) => b.addEventListener('click', () => {
      const row = activeArmy.units.find((r) => r.uid === b.dataset.abTestArena);
      if (row && callbacks.onSendToArena) callbacks.onSendToArena('A', row.unitId, row.size, row.upgrades || []);
    }));

    container.querySelectorAll('[data-send-arena-a]').forEach((b) => b.addEventListener('click', () => {
      if (callbacks.onSendToArena) callbacks.onSendToArena('A', b.dataset.sendArenaA, 'small', []);
    }));
    container.querySelectorAll('[data-send-arena-b]').forEach((b) => b.addEventListener('click', () => {
      if (callbacks.onSendToArena) callbacks.onSendToArena('B', b.dataset.sendArenaB, 'small', []);
    }));
  }

  function init(el, cbs) {
    container = el;
    callbacks = cbs || {};
    loadStorage();
    render();
    if (callbacks.onArmyUpdated) callbacks.onArmyUpdated(activeArmy, validateArmy(activeArmy));
  }

  function getActiveArmy() { return activeArmy; }
  function getAllSavedArmies() { return savedArmies; }
  function importArmyObject(armyObj) {
    if (!armyObj || !armyObj.faction) return false;
    const dupIdx = savedArmies.findIndex((a) => a.faction === armyObj.faction && String(a.name || '').trim().toLowerCase() === String(armyObj.name || '').trim().toLowerCase());
    if (dupIdx >= 0) {
      armyObj.id = savedArmies[dupIdx].id;
      savedArmies[dupIdx] = armyObj;
    } else {
      savedArmies.unshift(armyObj);
    }
    activeArmy = armyObj;
    persist();
    render();
    return true;
  }

  function loadStarterByFaction(faction) {
    const st = getStarterLists().find((s) => String(s.faction || '').toLowerCase() === String(faction || '').toLowerCase());
    if (!st) return false;
    const built = buildFromStarter(st);
    const existingIdx = savedArmies.findIndex((a) => a.name === built.name && a.faction === built.faction);
    if (existingIdx >= 0) {
      built.id = savedArmies[existingIdx].id;
      savedArmies[existingIdx] = built;
    } else {
      savedArmies.unshift(built);
    }
    activeArmy = built;
    subTab = 'builder';
    abCompareUserPicked = false;
    clashOppUserPicked = false;
    lastAbDiff = null;
    lastClashResult = null;
    persist();
    render();
    if (callbacks.onToast) callbacks.onToast(`⚡ Loaded legal ${st.name} + ThriftHammer pricing!`);
    return true;
  }

  function openSubTab(tabName, q) {
    if (['builder', 'roster', 'compare', 'hobby', 'prices', 'cards', 'catalog', 'audit'].includes(tabName)) {
      subTab = tabName;
    }
    if (q != null) searchQuery = String(q);
    render();
  }

  return {
    init,
    render,
    openSubTab,
    validateArmy,
    analyzeArmyWeaknesses,
    optimizeSpareMinerals,
    computeMetaMatchupMatrix,
    computeNextBuyRoadmap,
    compareTwoArmyLists,
    computeHobbyPortfolio,
    renderTokenCheatSheetPack,
    renderTournamentCoverSheet,
    evaluateTargetPriceAlerts,
    calculateBaseAndMagnetList,
    dedupeSavedArmies,
    PAINT_RECIPES,
    buildBudgetShoppingPlan,
    encodeSeed,
    decodeSeed,
    getActiveArmy,
    getAllSavedArmies,
    importArmyObject,
    loadStarterByFaction,
  };
}));
