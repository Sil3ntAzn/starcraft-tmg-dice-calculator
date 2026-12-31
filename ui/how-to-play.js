/**
 * StarCraft: Tabletop Miniatures Game — Interactive Beginner Academy & How-to-Play Guide
 * 100% verified against Archon Studio's official 15-Part Rulebook (data/sc-rules.js).
 * Designed for brand-new tabletop players (zero prior wargaming jargon required!)
 * AND Warhammer 40k veterans transitioning to StarCraft TMG's Alternating Activations,
 * Reserves/Supply System, Three-Pool Surge Dice, 2D Top-Down LoS, and Sticky Objectives.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(typeof globalThis !== 'undefined' ? globalThis : root);
  } else {
    root.SCTMG_HOW_TO_PLAY = factory(root);
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (root) {
  'use strict';

  const TABS = [
    { id: 'overview', label: 'Start Here' },
    { id: 'practice', label: 'Practice a Round' },
    { id: 'setup', label: 'Set Up' },
    { id: 'phases', label: 'Round Order' },
    { id: 'combat', label: 'Roll Dice' },
    { id: 'terrain', label: 'Terrain & Cover' },
    { id: 'mistakes', label: 'Rules Tips' },
    { id: 'races', label: 'Pick a Faction' },
    { id: 'quiz', label: 'Rules Quiz' },
  ];

  const RULEBOOK = 'https://archon-studio.com/files/manuals/sc/StarCraft-TMG_EN.pdf';
  const PRACTICE_HIT_ROLLS = [6, 5, 3, 2, 4, 1, 5, 2, 4, 1, 3, 2];
  const PRACTICE_ARMOUR_ROLLS = [6, 2, 4, 3, 5];
  const ROLL_DRILLS = [
    { id: 'surge', title: 'Surge against a Light squad', defender: 'zergling' },
    { id: 'cover', title: 'Shooting into cover', defender: 'zergling', cover: true },
    { id: 'shields', title: 'Breaking Plasma Shields', defender: 'stalker' },
  ];

  function getRollDrill(id) {
    const drill = ROLL_DRILLS.find((option) => option.id === id);
    const units = root.SCTMG_UNITS?.OFFICIAL_UNITS;
    const E = root.SCTMG_ENGINE;
    if (!drill || !units || !E || !root.SCTMG_ATTACK_WORKFLOW) return null;
    const attacker = units.find((unit) => unit.id === 'marine');
    const defender = units.find((unit) => unit.id === drill.defender);
    const defenderOpts = { size: 'small', evadeGranted: Boolean(drill.cover) };
    const { attacks } = root.SCTMG_ATTACK_WORKFLOW.inspectOpening({
      attacker, defender, attackerOpts: { size: 'small' }, defenderOpts, mode: 'shooting',
      distance: 10, overrides: E.DEFAULT_OVERRIDES,
    });
    const attack = attacks[0];
    if (!attack) return null;
    const { ctx, defenderBefore } = attack;
    const attacksFaces = Array.from({ length: ctx.totalDice }, (_, i) => [6, 5, 4, 3, 2, 1][i] ?? 1);
    const passes = (faces, tn) => faces.filter((die) => die === 6 || (die > 1 && die >= tn)).length;
    const hits = passes(attacksFaces, ctx.effHitTN);
    const profile = E.getPhysicalSurgeProfile(ctx);
    const surge = profile.min != null ? Math.min(profile.max, profile.min + 1) : null;
    const resolve = (extra) => E.resolvePhysicalWeaponBatch(defender, defenderBefore, ctx, { hits, surge, ...extra });
    const attackResult = resolve({});
    const faceRolls = (size, successful) => Array.from({ length: size }, (_, i) => i < successful ? 6 : (i % 2 ? 2 : 1));
    const armourFaces = faceRolls(attackResult.armorPool, drill.id === 'shields' ? 0 : 1);
    const armour = passes(armourFaces, ctx.effArmorTN);
    const afterArmour = resolve({ armor: armour });
    const evadeFaces = faceRolls(afterArmour.evadePool, 1);
    const evade = passes(evadeFaces, ctx.effEvadeTN);
    const { outcome } = resolve({ armor: armour, evade });
    const hull = Math.max(0, outcome.damageMarker - outcome.remainingShield);
    const questions = [
      { label: 'Natural hits', value: hits, hint: `Count the Attack dice reaching ${ctx.effHitTN}+.` },
      ...(surge == null ? [] : [{ label: 'Hits that skip Armour', value: attackResult.bypassCount, hint: 'The Surge die moves existing hits past Armour.' }]),
      { label: 'Armour saves passed', value: armour, hint: `Count the Armour dice reaching ${ctx.effArmorTN}+.` },
      ...(evadeFaces.length ? [{ label: 'Evade saves passed', value: evade, hint: `Cover grants Evade on ${ctx.effEvadeTN}+. Count the successful Evade dice.` }] : []),
      (drill.id === 'shields' ? { label: 'Hull damage after shields', value: hull, hint: `The first ${defenderBefore.shieldMax} damage goes into shields.` }
        : { label: 'Damage dealt', value: outcome.damageDealt, hint: `Subtract the successful saves and multiply each unsaved hit by ${ctx.effDmg}.` }),
    ];
    return { defender, ctx, attacksFaces, surge, armourFaces, evadeFaces, questions, outcome, hull };
  }

  const JUDGE_QUIZ = [
    {
      q: 'Marines (Size 2) try to shoot Hydralisks (Size 2) across a Size 2 Bunker Wall in the middle of the board. Can the Marines draw Line of Sight?',
      options: [
        'Yes — you can always see over walls in 2D LoS',
        'No — Full Cover blocks LoS because the wall Size (2) ≥ both units’ Effective Size (2)',
        'Yes, but Hydralisks get an Evade Save',
        'Only if the Marines have the PINPOINT keyword',
      ],
      answerIdx: 1,
      ruleRef: 'Part 7.1.1 (Full Cover)',
      explain: 'Full Cover blocks Line of Sight whenever a terrain piece’s Effective Size is equal to or greater than BOTH the attacker’s and target’s Effective Size.',
    },
    {
      q: 'A Marine on Size 3 High Ground shoots at a Zergling at Ground Level standing within 1" of the cliff base — and they are 2.5" apart horizontally. Is LoS blocked by Elevation Dead Zone?',
      options: [
        'Yes — Elevation Dead Zone always blocks shots within 1" of a cliff',
        'No — Close Quarters overrides Elevation Dead Zone when both models are within 1" of the terrain and within 3" of each other',
        'Only the Zergling can see the Marine',
        'Yes, unless the Marine is Stationary',
      ],
      answerIdx: 1,
      ruleRef: 'Part 7.1.1 (Close Quarters)',
      explain: 'Close Quarters explicitly cancels Direct Cover and Elevation Dead Zone when both models are within 1" of the same terrain piece and within 3" of each other.',
    },
    {
      q: 'A Terran Raven (FLYING) hovers above a Size 3 High Ground cliff. Does it gain High Ground Evade, and can an enemy Zergling Charge it?',
      options: [
        'It gets High Ground Evade, and cannot be Charged',
        'It does not get High Ground Evade, but can be Charged',
        'Neither — Flying units NEVER get High Ground Evade and can NEVER Charge or be Charged',
        'Both — it gets High Ground Evade and can be Charged by Leap units',
      ],
      answerIdx: 2,
      ruleRef: 'Part 7.1 & Part 11 (FLYING)',
      explain: 'FLYING units ignore terrain movement and Full Cover, never gain High Ground Evade, cannot Control Mission Markers, and can never Charge or be Charged.',
    },
    {
      q: 'Marines roll 6 Hits and roll a 3 on their Surge (Light) D3 against Zerglings standing on High Ground. What happens to those 3 Surge dice?',
      options: [
        'They automatically kill 3 Zerglings with zero saves allowed',
        'They skip Armour Saves completely — going straight to Evade (if eligible, like High Ground) or Damage',
        'They add +3 extra Hit dice to roll again',
        'They double the weapon’s Damage stat from 1 to 2',
      ],
      answerIdx: 1,
      ruleRef: 'Part 8.7.4 (Three-Pool Surge Dice)',
      explain: 'When the target has the matching Combat Tag, Surge dice bypass Armour completely! Eligible Evade saves (such as High Ground) can still attempt to block them.',
    },
    {
      q: 'You controlled Mission Marker M5 last round. In Phase 4 Scoring, both you and your opponent have exactly 2 Supply within 3" of M5. Who controls M5 now?',
      options: [
        'It flips back to Neutral on any tie',
        'Roll off 2D6 to decide control',
        'You keep M5 — Mission Markers are Sticky and never change hands on a tie',
        'The player with more models (ignoring Supply) takes it',
      ],
      answerIdx: 2,
      ruleRef: 'Part 8.9.1 (Sticky Mission Markers)',
      explain: 'Objectives in StarCraft TMG are Sticky! An opponent must have strictly MORE Supply within 3" to steal control from you.',
    },
    {
      q: 'A fresh Protoss Zealot squad (HP 4, SHLD 3) suffers 5 total unsaved Damage from one attack. What is the result?',
      options: [
        '1 Zealot dies and 1 damage carries over to the next model',
        'First Zealot absorbs 3 Shield + 2 HP (stays alive with 2 HP left) and the unit loses Shielded Status',
        'The 3 Shield blocks the entire attack and resets next round',
        'Shields only work against Ranged attacks, so 1 Zealot dies',
      ],
      answerIdx: 1,
      ruleRef: 'Part 5.1 (Shields & Shielded Status)',
      explain: 'Shields add directly onto the 1st model’s HP pool (4+3 = 7 effective HP). Once cumulative damage exceeds SHLD (5 > 3), the squad loses its Shielded Status (cannot be restored by HEAL).',
    },
    {
      q: 'Your 9-Marine squad (2 Supply) loses 3 models mid-round, dropping to 6 models (1 Supply). When does your Available Supply Pool update?',
      options: [
        'Only at the end of the Round during Cleanup',
        'Never — Supply is locked at list-building',
        'Immediately! Your squad drops to 1 Supply on the spot, freeing 1 Available Supply for Reserves',
        'Only if the entire squad is completely wiped out',
      ],
      answerIdx: 2,
      ruleRef: 'Part 6.1 & 6.2 (Dynamic Supply)',
      explain: 'Supply is dynamic in real time! Dropping to a lower model bracket immediately frees Available Supply so you can warp in reinforcements from Reserves.',
    },
    {
      q: 'In Phase 1 (Movement), Player 2 finishes deploying/moving and Passes before Player 1 finishes activating. Who gets the First Player Marker for Phase 2 (Assault)?',
      options: [
        'Player 1 keeps it for the whole Round',
        'Player 2 — the first player to Pass in Phase 1 or Phase 2 takes First Player for the next Phase',
        'Roll 2D6 at the start of every Phase',
        'Whoever has fewer models on the table',
      ],
      answerIdx: 1,
      ruleRef: 'Part 8.1 (First-to-Pass Initiative)',
      explain: 'Passing first in Movement (Phase 1) or Assault (Phase 2) steals the First Player Marker for the next Phase — a signature tactical decision!',
    },
    {
      q: 'A Marine (Hit 3+) stacks +3 worth of Hit modifiers. What is their final Target Number, and what happens if they roll a natural 1?',
      options: [
        'Auto-hits on 1+ — cannot miss',
        'Target Number clamps at 2+ and a natural 1 always fails',
        'Target Number becomes 2+ and natural 1s can be re-rolled free',
        'Modifiers do not stack in StarCraft TMG',
      ],
      answerIdx: 1,
      ruleRef: 'Part 3.4 & 3.6 (Modifiers & Auto Results)',
      explain: 'Modifiers from different named sources stack, but Target Numbers are strictly clamped between 2+ and 6+. Natural 6 always succeeds; natural 1 always fails.',
    },
    {
      q: 'Enemy Hydralisks shoot your Marines. Can you trigger BOTH Infantry Armor (on the Marines) AND Life Support (on a nearby Medic) during that same enemy activation?',
      options: [
        'Yes — different units can always react together',
        'Yes, as long as you have enough Command Points',
        'No — each player may resolve at most ONE Reaction Ability per enemy Activation',
        'Only during the Combat Phase, not Assault',
      ],
      answerIdx: 2,
      ruleRef: 'Part 2.7.3 (Reaction Abilities)',
      explain: 'Official Example in Part 2.7.3: Each player may resolve only ONE Reaction per Activation. If Marines use Infantry Armor, the Medic behind them cannot also trigger Life Support in that same activation.',
    },
  ];

  const TOP_KEYWORDS = [
    { kw: 'SURGE', tag: 'Core Dice', plain: 'If your target has the matching Combat Tag (like Light or Armoured), roll the colored Surge Die — that many hits skip the Armour Save completely!', ex: 'Marine C-14 Rifle has Surge: Light (D3) → melts Zerglings.' },
    { kw: 'PRECISION (X)', tag: 'Offense', plain: 'Turn up to X missed Attack dice directly into Hits! Huge reliability booster.', ex: 'Nova Sniper & Spawning Pool Feral Rage (PRECISION 2).' },
    { kw: 'CRITICAL HIT (X)', tag: 'Offense', plain: 'Automatically push X hits past Armour straight into Damage (stacks with Surge — even without a tag match!).', ex: 'Engineering Bay Infantry Weapons adds CRITICAL HIT (1).' },
    { kw: 'PIERCE [Tag] (X)', tag: 'Offense', plain: 'If the target has [Tag], upgrade this weapon’s DMG stat to X for every unsaved die!', ex: 'Marauder Punisher Grenades: PIERCE Armoured (2).' },
    { kw: 'TOUGH (X)', tag: 'Defense', plain: 'Automatically turn up to X failed Armour Saves into successes every time you’re attacked.', ex: 'Evolution Chamber Carapace & Forge Ground Armor.' },
    { kw: 'DODGE (X)', tag: 'Defense', plain: 'Cancels up to X incoming Surge / Critical Hit bypasses, forcing those hits back onto your Armour Save!', ex: 'Power Field Guardian Shell grants DODGE (2).' },
    { kw: 'ANTI-EVADE (X)', tag: 'Offense', plain: 'Makes the target’s Evade Roll worse by X (e.g., 4+ becomes 6+ with ANTI-EVADE 2).', ex: 'Adept Resonating Glaives & Barracks Tech Lab.' },
    { kw: 'BURST FIRE Y" (X)', tag: 'Offense', plain: 'If the target is within Y inches, add +X extra Attack dice (RoA) per model!', ex: 'Close-range rapid fire bonuses when moving up.' },
    { kw: 'LONG RANGE (X")', tag: 'Range', plain: 'You can shoot beyond base range up to X", but take a -1 Hit penalty (e.g., 3+ becomes 4+).', ex: 'Hydralisk Grooved Spines extends shooting to 16".' },
    { kw: 'PINPOINT', tag: 'Offense', plain: 'Lets you shoot into an Engaged melee fight without hitting your own troops!', ex: 'Nova & Ghost sniper rifles.' },
    { kw: 'IMPACT (X) Y+', tag: 'Charge', plain: 'Right after a successful Charge, roll X dice per model hitting on Y+ for instant DMG 1 hits BEFORE melee even starts!', ex: 'Zealot & Zergling Devastating Charge.' },
    { kw: 'CONCENTRATED FIRE (X)', tag: 'Cap', plain: 'Maximum X enemy models can be killed by this weapon’s attack — leftover damage is discarded.', ex: 'Heavy single-target cannons won’t wipe 12 Zerglings.' },
    { kw: 'BULKY', tag: 'Restriction', plain: 'Heavy weapon cannot be fired if your unit is currently Engaged (within 1" of an enemy).', ex: 'Siege Tank & heavy support weapons.' },
    { kw: 'INSTANT', tag: 'Timing', plain: 'Your attacks resolve immediately and remove slain enemies BEFORE they get to strike back.', ex: 'Lair Predation & Nexus Ancient Pride.' },
    { kw: 'HIDDEN', tag: 'Stealth', plain: 'Enemies beyond 4" cannot shoot you, you’re immune to IMPACT hits, AND you get an Evade Roll!', ex: 'Nova Stealth Mode & Nerazim Dark Templar.' },
    { kw: 'BURROWED', tag: 'Zerg', plain: 'Zerg models hide underground — grants Evade Save and sets up surprise ambushes.', ex: 'Roach Tunneling Claws & Hatchery Lie in Wait.' },
    { kw: 'FLYING', tag: 'Air', plain: 'Ignores terrain movement & Full Cover, NEVER gets High Ground Evade, and can NEVER Charge or be Charged.', ex: 'Terran Raven & Point Defense Drone.' },
    { kw: 'SHIELDED', tag: 'Protoss', plain: 'Protoss SHLD adds extra HP onto the 1st model. Once cumulative damage exceeds SHLD, Shielded status breaks!', ex: 'Zealot, Stalker, Adept & Immortal.' },
  ];

  const ROOKIE_MISTAKES = [
    { wrong: 'Setting up your whole army on the table before Round 1', right: 'Start units in reserves unless a rule says otherwise. Deploy to your Entry Edge within the Supply limit printed on the mission.' },
    { wrong: 'Rolling Evade Saves on every single attack', right: 'Evade is CONDITIONAL! Only roll EVA when standing on High Ground (Size 3+), Engaged vs Ranged, Hidden, Burrowed, Indirect Fire (no LoS), or explicitly granted by an Ability/Card.' },
    { wrong: 'Measuring from gun barrels or diagonally up hills', right: 'Always measure horizontally (top-down 2D) from base edge to base edge — ignore overhanging rifles, scythes, wings, and vertical cliff height! Pre-measuring is always legal.' },
    { wrong: 'Flipping a Mission Marker on a Supply tie', right: 'Objectives are STICKY! If you controlled Marker #5 last round and tie in Supply this round, YOU KEEP IT. An enemy must strictly have MORE Supply within 3" to steal it.' },
    { wrong: 'Forgetting to drop a squad’s Supply when models die', right: 'Supply is DYNAMIC! The instant a 9-Marine squad drops to 6 models, its Supply falls from 2 → 1 (and at 3 models → 0). Bonus: that frees up Available Supply so you can deploy a new unit from Reserves!' },
    { wrong: 'Shooting into a close-combat melee fight', right: 'Normal ranged weapons CANNOT shoot Engaged enemies unless the weapon specifically has the PINPOINT keyword.' },
    { wrong: 'Charging a Flying unit (or Charging with one)', right: 'FLYING units (like Raven or PDD) can NEVER declare a Charge, can NEVER be Charged, and can NEVER suffer IMPACT hits.' },
    { wrong: 'Attacking with BOTH melee profiles on a Hero (like Artanis)', right: 'When a unit has two melee profiles (e.g., Twilight Blades Strike vs Sweep), pick ONLY ONE per activation — never roll both together!' },
    { wrong: 'Trying to move or Charge a Siege Tank while deployed in Siege Mode', right: 'Deployed Siege Tanks are locked in place (Speed 0") to fire their huge 18" Blast Shock Cannon — pack back into Tank Mode first if you need to move or Charge!' },
    { wrong: 'Mixing up SURGE (skips Armour) with PIERCE (boosts Damage)', right: 'SURGE [Tag] skips the enemy Armour roll using your colored Surge Die; PIERCE [Tag] (X) increases the Damage dealt by EVERY unsaved hit to X!' },
  ];

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function sprPath(id, opts) {
    if (root.SCTMG_MODELS && root.SCTMG_MODELS.getSpritePath) {
      return root.SCTMG_MODELS.getSpritePath({ id }, opts || {});
    }
    return `assets/sprites/${id}.png`;
  }

  function getStarterPriceLine(faction) {
    const P = root.SCTMG_PRICES;
    if (!P || !Array.isArray(P.STARTER_SETS)) return '';
    const st = P.STARTER_SETS.find((s) => String(s.faction || '').toLowerCase() === String(faction || '').toLowerCase());
    if (!st) return '';
    return `Starter Box: <strong>$${st.price.toFixed(2)}</strong> <span class="muted">(MSRP $${st.msrp.toFixed(2)}${st.pctOff > 0 ? ` · -${st.pctOff}%` : ''} at ${esc(st.bestRetailer)})</span>`;
  }

  function renderBattlefieldSetupSvg() {
    return `
      <svg class="htp-svg" viewBox="0 0 640 240" role="img" aria-label="StarCraft TMG Tabletop Setup Diagram">
        <defs>
          <linearGradient id="htpBoard" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stop-color="#0f172a"/>
            <stop offset="100%" stop-color="#1e293b"/>
          </linearGradient>
        </defs>
        <rect x="8" y="8" width="624" height="224" rx="12" fill="url(#htpBoard)" stroke="#38bdf8" stroke-opacity="0.45" stroke-width="2"/>
        <!-- Red Entry Edge & 6" ZoI -->
        <rect x="10" y="10" width="94" height="220" rx="8" fill="#ef4444" fill-opacity="0.16" stroke="#f87171" stroke-dasharray="5 4"/>
        <text x="57" y="34" fill="#fca5a5" font-size="11" font-weight="800" text-anchor="middle">RED ENTRY</text>
        <text x="57" y="49" fill="#fca5a5" font-size="9.5" text-anchor="middle">6" Zone of</text>
        <text x="57" y="61" fill="#fca5a5" font-size="9.5" text-anchor="middle">Influence</text>
        <text x="57" y="126" fill="#fecaca" font-size="10" font-weight="700" text-anchor="middle">Deploy Waves</text>
        <text x="57" y="140" fill="#fecaca" font-size="9.5" text-anchor="middle">from Reserves →</text>

        <!-- Blue Entry Edge & 6" ZoI -->
        <rect x="536" y="10" width="94" height="220" rx="8" fill="#3b82f6" fill-opacity="0.16" stroke="#60a5fa" stroke-dasharray="5 4"/>
        <text x="583" y="34" fill="#93c5fd" font-size="11" font-weight="800" text-anchor="middle">BLUE ENTRY</text>
        <text x="583" y="49" fill="#93c5fd" font-size="9.5" text-anchor="middle">6" Zone of</text>
        <text x="583" y="61" fill="#93c5fd" font-size="9.5" text-anchor="middle">Influence</text>
        <text x="583" y="126" fill="#bfdbfe" font-size="10" font-weight="700" text-anchor="middle">← Deploy Waves</text>
        <text x="583" y="140" fill="#bfdbfe" font-size="9.5" text-anchor="middle">from Reserves</text>

        <!-- Terrain Pieces -->
        <rect x="198" y="32" width="76" height="40" rx="6" fill="#334155" stroke="#94a3b8" stroke-width="1.5"/>
        <text x="236" y="50" fill="#e2e8f0" font-size="9.5" font-weight="700" text-anchor="middle">HIGH GROUND</text>
        <text x="236" y="62" fill="#7dd3fc" font-size="9" text-anchor="middle">(Size 3+ Terrain)</text>

        <rect x="366" y="166" width="76" height="40" rx="6" fill="#334155" stroke="#94a3b8" stroke-width="1.5"/>
        <text x="404" y="184" fill="#e2e8f0" font-size="9.5" font-weight="700" text-anchor="middle">HIGH GROUND</text>
        <text x="404" y="196" fill="#7dd3fc" font-size="9" text-anchor="middle">(Size 3+ Terrain)</text>

        <rect x="210" y="158" width="54" height="30" rx="4" fill="#475569" stroke="#64748b"/>
        <text x="237" y="177" fill="#cbd5e1" font-size="9" text-anchor="middle">Wall (Sz 2)</text>
        <rect x="376" y="44" width="54" height="30" rx="4" fill="#475569" stroke="#64748b"/>
        <text x="403" y="63" fill="#cbd5e1" font-size="9" text-anchor="middle">Wall (Sz 2)</text>

        <!-- 5 Mission Markers (3" Control Rings) -->
        <g>
          <circle cx="155" cy="70" r="24" fill="#ef4444" fill-opacity="0.14" stroke="#f87171" stroke-dasharray="3 3"/>
          <circle cx="155" cy="70" r="11" fill="#ef4444"/><text x="155" y="74" fill="#fff" font-size="10" font-weight="800" text-anchor="middle">M1</text>

          <circle cx="155" cy="172" r="24" fill="#ef4444" fill-opacity="0.14" stroke="#f87171" stroke-dasharray="3 3"/>
          <circle cx="155" cy="172" r="11" fill="#ef4444"/><text x="155" y="176" fill="#fff" font-size="10" font-weight="800" text-anchor="middle">M3</text>

          <circle cx="320" cy="120" r="28" fill="#facc15" fill-opacity="0.16" stroke="#facc15" stroke-dasharray="3 3"/>
          <circle cx="320" cy="120" r="13" fill="#eab308"/><text x="320" y="124" fill="#0f172a" font-size="10.5" font-weight="900" text-anchor="middle">M5</text>
          <text x="320" y="160" fill="#fde047" font-size="9.5" font-weight="700" text-anchor="middle">3" Control Ring (Sticky!)</text>

          <circle cx="485" cy="70" r="24" fill="#3b82f6" fill-opacity="0.14" stroke="#60a5fa" stroke-dasharray="3 3"/>
          <circle cx="485" cy="70" r="11" fill="#3b82f6"/><text x="485" y="74" fill="#fff" font-size="10" font-weight="800" text-anchor="middle">M2</text>

          <circle cx="485" cy="172" r="24" fill="#3b82f6" fill-opacity="0.14" stroke="#60a5fa" stroke-dasharray="3 3"/>
          <circle cx="485" cy="172" r="11" fill="#3b82f6"/><text x="485" y="176" fill="#fff" font-size="10" font-weight="800" text-anchor="middle">M4</text>
        </g>

        <text x="320" y="224" fill="#94a3b8" font-size="10" text-anchor="middle">Skirmish: 36" × 36" · Standard: 54" × 36" · Keep ≥3" between major terrain pieces</text>
      </svg>
    `;
  }

  function renderTerrainLosSvg() {
    return `
      <svg class="htp-svg" viewBox="0 0 640 228" role="img" aria-label="2D Line of Sight and High Ground Diagram">
        <rect x="6" y="6" width="628" height="216" rx="12" fill="#0b1222" stroke="#38bdf8" stroke-opacity="0.4"/>
        <!-- Ground floor -->
        <line x1="26" y1="158" x2="614" y2="158" stroke="#64748b" stroke-width="2"/>

        <!-- High Ground Cliff (Size 3) on Left -->
        <rect x="38" y="96" width="136" height="62" rx="6" fill="#1e3a5f" stroke="#38bdf8" stroke-width="2"/>
        <text x="106" y="124" fill="#bae6fd" font-size="12" font-weight="800" text-anchor="middle">HIGH GROUND</text>
        <text x="106" y="141" fill="#7dd3fc" font-size="10.5" text-anchor="middle">Terrain Size 3</text>

        <!-- Marine on High Ground -->
        <rect x="74" y="56" width="64" height="40" rx="6" fill="#0284c7" stroke="#7dd3fc" stroke-width="1.6"/>
        <text x="106" y="73" fill="#fff" font-size="11.5" font-weight="800" text-anchor="middle">Marine</text>
        <text x="106" y="88" fill="#e0f2fe" font-size="10" font-weight="700" text-anchor="middle">Sz 2+3 = 5</text>

        <!-- Mid Wall (Size 3) -->
        <rect x="272" y="102" width="62" height="56" rx="5" fill="#475569" stroke="#cbd5e1" stroke-width="1.6"/>
        <text x="303" y="127" fill="#f1f5f9" font-size="11.5" font-weight="800" text-anchor="middle">WALL</text>
        <text x="303" y="143" fill="#cbd5e1" font-size="10.5" text-anchor="middle">Size 3</text>

        <!-- Ground Zergling on Right -->
        <rect x="464" y="120" width="96" height="38" rx="6" fill="#7e22ce" stroke="#d8b4fe" stroke-width="1.6"/>
        <text x="512" y="137" fill="#fff" font-size="11.5" font-weight="800" text-anchor="middle">Zergling</text>
        <text x="512" y="151" fill="#f3e8ff" font-size="10" text-anchor="middle">Size 1 (Ground)</text>

        <!-- Clear Line of Sight over Wall (Effective Size 5 > Wall Size 3) -->
        <line x1="138" y1="76" x2="464" y2="136" stroke="#22c55e" stroke-width="2.5" stroke-dasharray="7 4"/>
        <rect x="196" y="22" width="248" height="44" rx="8" fill="#052e16" stroke="#22c55e" stroke-width="1.5"/>
        <text x="320" y="40" fill="#86efac" font-size="11.5" font-weight="800" text-anchor="middle">✔ VISIBLE! Marine Eff. Size 5 &gt; Wall 3</text>
        <text x="320" y="56" fill="#bbf7d0" font-size="10.5" text-anchor="middle">AND Marine gets EVADE vs lower shots!</text>

        <!-- Flat Horizontal Measurement Rail (cleanly separated from text below!) -->
        <line x1="138" y1="174" x2="464" y2="174" stroke="#facc15" stroke-width="2.2"/>
        <line x1="138" y1="168" x2="138" y2="180" stroke="#facc15" stroke-width="2"/>
        <line x1="464" y1="168" x2="464" y2="180" stroke="#facc15" stroke-width="2"/>
        <text x="301" y="195" fill="#fde047" font-size="11.5" font-weight="800" text-anchor="middle">◄ Measure flat horizontal base-to-base distance only ►</text>
        <text x="320" y="213" fill="#94a3b8" font-size="10" text-anchor="middle">Never measure diagonally up cliffs · Pre-measuring is always allowed!</text>
      </svg>
    `;
  }

  /**
   * Renders the full 8-chapter Beginner Academy inside `bodyEl`.
   * callbacks: { onClose, onStartTour, onLoadStarter(fac), onLaunchDuel(a,b,mode,dist), onOpenBaseGuide, onOpenRules(kw) }
   */
  function renderInto(bodyEl, initialTab, callbacks) {
    if (!bodyEl) return;
    const cb = callbacks || {};
    const visited = new Set([initialTab || 'overview']);

    // Interactive 7-step First Turn Practice state
    let practiceStep = 0;
    let drillId = 'surge';
    let drillAnswers = [];
    let drillChecked = false;

    // Interactive Tab 3 Surge Mini-Sandbox state
    let diceDemo = { targetKind: 'light', hits: 7, surge: 3, armRolls: [2, 6, 4, 1], bypassed: 3, saved: 1, dmg: 6 };
    let kwSearch = '';
    const checklistDone = new Set();
    let quizAnswers = {};

    function runSurgeDemo(targetKind) {
      const rolls = Array.from({ length: 12 }, () => Math.floor(Math.random() * 6) + 1);
      const hits = rolls.filter((r) => r >= 3).length;
      const surge = Math.floor(Math.random() * 3) + 1;
      const matches = targetKind === 'light';
      const bypassed = matches ? Math.min(hits, surge) : 0;
      const armTN = targetKind === 'light' ? 6 : 4;
      const armCount = Math.max(0, hits - bypassed);
      const armRolls = Array.from({ length: armCount }, () => Math.floor(Math.random() * 6) + 1);
      const saved = armRolls.filter((r) => r >= armTN).length;
      const dmg = bypassed + (armCount - saved);
      diceDemo = { targetKind, rolls, hits, surge, matches, bypassed, armTN, armRolls, saved, dmg };
    }
    runSurgeDemo('light');

    function render(tab, keepScroll) {
      const activeTab = TABS.some((t) => t.id === tab) ? tab : 'overview';
      visited.add(activeTab);
      if (!keepScroll && typeof bodyEl.scrollTop === 'number') bodyEl.scrollTop = 0;

      bodyEl.innerHTML = `
        <div class="guide-resources">
          <a class="btn btn-sm" href="${RULEBOOK}" target="_blank" rel="noopener noreferrer">Official rulebook</a>
          <button type="button" id="btnStartLiveTour" class="btn btn-sm">App tour</button>
        </div>

        <label class="guide-chapter-select">Chapter
          <select id="guideChapterSelect" class="input-sm">${TABS.map((t) =>
            `<option value="${t.id}" ${activeTab === t.id ? 'selected' : ''}>${t.label}</option>`).join('')}</select>
        </label>

        <div class="htp-tab-bar" role="tablist" aria-label="Guide chapters">
          ${TABS.map((t) => `
            <button type="button" class="htp-tab-btn ${activeTab === t.id ? 'active' : ''} ${visited.has(t.id) ? 'visited' : ''}" data-gd-tab="${t.id}" role="tab" aria-selected="${activeTab === t.id}" aria-controls="guideChapter" tabindex="${activeTab === t.id ? '0' : '-1'}">
              <span>${t.label}</span>
            </button>
          `).join('')}
        </div>

        <div class="htp-content" role="tabpanel" aria-label="${TABS.find((t) => t.id === activeTab).label}" id="guideChapter" tabindex="-1">
          ${renderChapterHtml(activeTab)}
        </div>

        <div class="htp-footer-nav">
          ${(() => {
            const idx = TABS.findIndex((t) => t.id === activeTab);
            const prev = idx > 0 ? TABS[idx - 1] : null;
            const next = idx < TABS.length - 1 ? TABS[idx + 1] : null;
            return `
              <div>${prev ? `<button type="button" class="btn btn-sm" data-gd-tab="${prev.id}">← Previous: ${prev.label}</button>` : ''}</div>
              <span class="muted" style="font-size:11.5px;">Chapter ${idx + 1} of ${TABS.length}</span>
              <div>${next ? `<button type="button" class="btn btn-sm btn-primary" data-gd-tab="${next.id}">Next: ${next.label} →</button>` : `<button type="button" class="btn btn-sm btn-primary" id="btnHtpDonePlay">⚔️ Start Rolling in the Arena!</button>`}</div>
            `;
          })()}
        </div>
      `;

      bindHandlers(activeTab);
    }

    function renderDrill() {
      const drill = getRollDrill(drillId);
      if (!drill) return '';
      const showDice = (label, dice) => dice.length ? `<div class="pool-title">${label}</div>
        <div class="dice-strip">${dice.map((value) => `<span class="die-pip">${value}</span>`).join('')}</div>` : '';
      const correct = drillChecked && drill.questions.every((question, index) => drillAnswers[index] === question.value);
      return `<section class="guide-step roll-drill" aria-labelledby="rollDrillTitle">
        <h4 id="rollDrillTitle">Try the dice yourself</h4>
        <label>Exercise <select id="rollDrillSelect" class="input-sm">
          ${ROLL_DRILLS.map((item) => `<option value="${item.id}" ${item.id === drillId ? 'selected' : ''}>${item.title}</option>`).join('')}
        </select></label>
        <p>A Marine squad fires its ${esc(drill.ctx.weapon.name)} at ${esc(drill.defender.name)} from 10″. Enter the counts from the dice shown below.</p>
        ${showDice(`Attack dice · ${drill.ctx.effHitTN}+ hits`, drill.attacksFaces)}
        ${drill.surge == null ? '' : `<p>Surge die · ${drill.surge}</p>`}
        ${showDice(`Armour dice · ${drill.ctx.effArmorTN}+ saves`, drill.armourFaces)}
        ${showDice(`Evade dice · ${drill.ctx.effEvadeTN}+ saves`, drill.evadeFaces)}
        <form id="rollDrillForm">
          <div class="roll-drill-counts">
          ${drill.questions.map((question, index) => `<label>${question.label}
            <input class="input-sm" type="number" inputmode="numeric" min="0" step="1" required name="answer${index}" value="${drillAnswers[index] ?? ''}" />
            ${drillChecked ? `<small>${drillAnswers[index] === question.value ? 'Correct' : esc(question.hint)}</small>` : ''}
          </label>`).join('')}
          </div>
          <button type="submit" class="btn btn-sm btn-primary">Check my roll</button>
        </form>
        ${drillChecked ? `<p id="rollDrillFeedback" role="status" tabindex="-1">${correct ? `Correct. ${drill.outcome.damageDealt} damage dealt${drillId === 'shields' ? `, with ${drill.hull} reaching the hull` : ''}.` : 'Check the hints beside the counts and try again.'}</p>` : ''}
      </section>`;
    }

    function renderChapterHtml(tab) {
      if (tab === 'overview') {
        return `
          <section class="guide-step beginner-start">
            <h4>Play your first round</h4>
            <p>You lead an army of miniatures. During the round, you and your opponent activate one unit at a time. The mission tells you how to score victory points and win.</p>
            <div class="inline-controls">
              <button type="button" class="btn btn-sm btn-primary" data-gd-tab="practice">Practice a round</button>
              <button type="button" class="btn btn-sm" data-gd-tab="setup">Set up a tabletop game</button>
              <a href="${RULEBOOK}#page=7" class="btn btn-sm" target="_blank" rel="noopener noreferrer">Read the official worked example</a>
            </div>
          </section>

          <section class="guide-step">
            <h4>What happens in a round</h4>
            <ol class="guide-list beginner-round-list">
              <li><strong>Movement.</strong> Deploy units from reserves or move units you already have on the table.</li>
              <li><strong>Assault.</strong> Choose a ranged attack, charge, run, or hold for each eligible unit.</li>
              <li><strong>Combat.</strong> Resolve close combat between engaged units.</li>
              <li><strong>Scoring and cleanup.</strong> Check who controls each marker, score according to the mission, and refresh for the next round.</li>
            </ol>
            <p>In Movement and Assault, the first player to pass goes first in the next phase. Passing means giving up any activations you have left in that phase.</p>
          </section>

          <section class="guide-step">
            <h4>Two terms to learn first</h4>
            <p><strong>Supply</strong> limits what you can deploy and helps determine who controls a marker. Use the unit’s current model count to look up its current Supply on the card.</p>
            <p><strong>Rate of Attack</strong> tells you how many dice each eligible model contributes. Six Marines in range with a rate of 2 roll 12 dice. A target of 3+ means a 3, 4, 5, or 6 is a hit.</p>
            <button type="button" class="btn btn-sm" data-gd-tab="combat">Walk through the dice</button>
          </section>

          <section class="guide-step">
            <h4>Which app screen should I use?</h4>
            <ul class="guide-list">
              <li><strong>Dice Arena.</strong> Try an attack and watch the dice resolve. A Full Battle is a matchup simulation.</li>
              <li><strong>Table View.</strong> Look up units and enter physical dice rolls during a tabletop game.</li>
              <li><strong>Army Builder.</strong> Choose a faction, load a starter list, and check unit and card limits.</li>
              <li><strong>Tools of War and Live.</strong> Set up a map, then track mission points and rounds.</li>
            </ul>
          </section>
        `;
      }

      if (tab === 'practice') {
        const hits = PRACTICE_HIT_ROLLS.filter((die) => die >= 3).length;
        const surge = 2;
        const saves = PRACTICE_ARMOUR_ROLLS.filter((die) => die >= 6).length;
        const lost = hits - saves;
        const steps = [
          {
            title: 'Deploy a squad',
            body: 'Start with six Marines in reserves. In this example your mission gives you 6 available Supply. Deploy the Marines along your entry edge. They use 1 of the 6 Supply.',
            action: 'Deploy the Marines',
          },
          {
            title: 'Finish the Movement phase',
            body: 'The opponent deploys 12 Zerglings. You pass first in this exercise, so you act first in Assault. The squads are 10 inches apart, with a clear line of sight.',
            action: 'Pass and start Assault',
          },
          {
            title: 'Build the Attack Pool',
            body: 'The C-14 rifle reaches 12 inches. All six Marines are in range and can see a target model. Each contributes 2 dice, and rolls of 3 or more hit. Roll one separate D3 for Surge.',
            action: 'Reveal the attack dice',
          },
          {
            title: 'Apply Surge',
            body: `The attack rolled ${hits} hits. The Zerglings have the Light tag, so the result of ${surge} on the Surge die moves ${surge} of those hits past Armour. The remaining ${hits - surge} hits go into the Armour Pool.`,
            dice: PRACTICE_HIT_ROLLS,
            target: 3,
            dieLabel: 'Attack dice',
            action: 'Reveal the Armour rolls',
          },
          {
            title: 'Calculate damage and casualties',
            body: `The Zerglings save on a 6, so ${saves} hit is saved. They have no Evade roll in this example. ${lost} hits deal 1 damage each, removing ${lost} one-HP models. The six survivors now have 0 Supply.`,
            dice: PRACTICE_ARMOUR_ROLLS,
            target: 6,
            dieLabel: 'Armour dice',
            action: 'See the counter-charge',
          },
          {
            title: 'Check Charge and Combat',
            body: 'The Zerglings declare a Charge without spending Biomass on Metabolic Boost. Their Speed of 4 inches plus a roll of 4 moves only up to 8 inches. They need 9 inches to get within 1 inch from 10 inches away. The Charge fails and they stay put. Neither squad is engaged, so they do not fight in Combat.',
            action: 'Score the round',
          },
          {
            title: 'Check an objective and refresh',
            body: 'The Marines are on the marker’s level and have a model within 3 inches with line of sight. They control the unopposed marker. When playing Frontlines, markers begin awarding points in Round 2. Check the mission card for what scores this round, then refresh cards and determine who goes first next round.',
          },
        ];
        const current = steps[practiceStep];
        return `
          <section class="guide-step practice-sim-box">
            <p class="muted beginner-practice-status">Worked example · Step ${practiceStep + 1} of ${steps.length}</p>
            <h4 id="practiceHeading" tabindex="-1">${current.title}</h4>
            <div class="practice-units" aria-label="Practice squads">
              <div><img src="${esc(sprPath('marine'))}" alt="" /><span><strong>Marines</strong><small>6 models · ${practiceStep === 0 ? 'In reserves' : 'Supply 1'}</small></span></div>
              <div><img src="${esc(sprPath('zergling'))}" alt="" /><span><strong>Zerglings</strong><small>${practiceStep >= 4 ? '6 models · Supply 0' : '12 models · Supply 1'}</small></span></div>
            </div>
            <p>${current.body}</p>
            ${current.dice ? `<div class="pool-title">${current.dieLabel} · ${current.target}+ succeeds</div>
              <div class="dice-strip">${current.dice.map((die) => `<span class="die-pip ${die >= current.target ? 'die-hit' : 'die-miss'}">${die}</span>`).join('')}</div>` : ''}
            <div class="inline-controls practice-actions">
              ${practiceStep > 0 ? '<button type="button" class="btn btn-sm" id="btnPracBack">Previous step</button>' : ''}
              ${current.action ? `<button type="button" class="btn btn-sm btn-primary" id="btnPracNext">${current.action}</button>` : `
                <button type="button" class="btn btn-sm btn-primary" id="btnPracFinishArena">Try this shot in the Arena</button>
                <button type="button" class="btn btn-sm" id="btnPracRestart">Restart example</button>`}
            </div>
          </section>
          ${renderDrill()}
        `;
      }

      if (tab === 'setup') {
        return `
          <div class="guide-step">
            <h4>Step 1 — Pick Your Game Size &amp; Build Your Army (Part 9.1)</h4>
            <p class="muted" style="margin-top:0;">For a first game, use a starter list and a small table. Agree on your mission and deployment before placing any models.</p>
            <div class="table-scroll">
              <table class="audit-table">
                <thead><tr><th>Engagement Scale</th><th>Mineral Limit (Units)</th><th>Vespene Gas (Cards)</th><th>Table Size</th><th>Best For</th></tr></thead>
                <tbody>
                  <tr><td><strong>Skirmish</strong> <span class="tag-pill">⭐ Start Here</span></td><td>Up to <strong>1,000 Min</strong></td><td><strong>100 Gas</strong> (10%)</td><td>36" × 36"</td><td>1 Starter Box · First Games</td></tr>
                  <tr><td><strong>Standard</strong></td><td>Up to <strong>2,000 Min</strong></td><td><strong>200 Gas</strong> (10%)</td><td>54" × 36"</td><td>Official Tournament Format</td></tr>
                  <tr><td><strong>Grand Offensive</strong></td><td><strong>2,001+ Min</strong></td><td>10% of Minerals</td><td>72" × 36"</td><td>Epic Multi-Tank / Hero Clashes</td></tr>
                </tbody>
              </table>
            </div>
            <ul class="guide-list" style="margin-top:10px;">
              <li><strong>Pick 1 Race &amp; 1 Faction Card:</strong> Terran (<em>Command Points</em>), Zerg (<em>Biomass</em>), or Protoss (<em>Psionic Energy</em>). Your Faction Card gives your starting Army Slots (Hero, Core, Elite, Support, Air) and free resource income.</li>
              <li><strong>Spend Vespene Gas on Tactical Cards:</strong> Tactical Cards unlock extra Army Slots (like adding a <em>Factory</em> for Siege Tanks!) AND grant powerful once-per-round abilities.</li>
              <li><strong>Spend Minerals on Units &amp; Upgrades:</strong> Choose Small or Large squad size. Each unit's starting <strong>Supply Value</strong> fills that many Army Slots of its role.</li>
            </ul>
          </div>

          <div class="guide-step">
            <h4>Step 2 — Pre-Game Board Setup (Visual Map)</h4>
            ${renderBattlefieldSetupSvg()}
            <ul class="guide-list" style="margin-top:8px;">
              <li><strong>Draft 1 Mission + 1 Deployment Card:</strong> The Mission sets Round count, Starting Supply (usually 6), Supply growth (+2/Round), and VP scoring. The Deployment Card places the 5 numbered 32mm Mission Markers.</li>
              <li><strong>6" Zone of Influence (ZoI):</strong> Your Entry Edge creates a 6" safe buffer — enemies can NEVER deploy from Reserves inside your 6" ZoI.</li>
              <li><strong>Start in reserves.</strong> Unless a setup rule says otherwise, leave the squads off the table before Round 1. Roll off for the First Player Marker.</li>
            </ul>
          </div>

          <div class="guide-step">
            <h4>📦 Step 3 — How the Dynamic Supply System Works (Part 6)</h4>
            <p><strong>Available Supply = Mission Supply Pool − Total Current Supply of your models on the board.</strong></p>
            <div class="htp-supply-ladder">
              <div class="htp-sup-box"><span>Round 1</span><strong>6 Supply</strong><small>Opening scouts</small></div>
              <div class="htp-sup-box"><span>Round 2</span><strong>8 Supply</strong><small>Core wave</small></div>
              <div class="htp-sup-box"><span>Round 3</span><strong>10 Supply</strong><small>Heavy hitters</small></div>
              <div class="htp-sup-box"><span>Round 4</span><strong>12 Supply</strong><small>Full assault</small></div>
              <div class="htp-sup-box htp-sup-inf"><span>Final Round</span><strong>∞ Unlimited!</strong><small>All-out clash</small></div>
            </div>
            <p class="muted" style="font-size:12px;margin-top:8px;margin-bottom:0;">
              💡 <strong>Beginner Lightbulb Moment:</strong> When your squad loses models and its Supply drops (e.g., 9 Marines <code>2 Sup</code> → 6 Marines <code>1 Sup</code> → 3 Marines <code>0 Sup</code>), it contests objectives less — <strong>but it immediately frees up Available Supply</strong> so you can reinforce fresh troops from Reserves!
            </p>
          </div>
        `;
      }

      if (tab === 'phases') {
        return `
          <div class="guide-step">
            <h4>The four phases of a round</h4>
            <div class="htp-phase-flow">
              <div class="htp-pf-step"><strong>Start of Round</strong><span>All on-board units gain <code>STATIONARY</code> · Supply Pool grows!</span></div>
              <div class="htp-pf-arrow">→</div>
              <div class="htp-pf-step"><strong>Phase 1: Movement</strong><span>Deploy, Move, Disengage, or Hold (1 unit at a time)</span></div>
              <div class="htp-pf-arrow">→</div>
              <div class="htp-pf-step"><strong>Phase 2: Assault</strong><span>Shoot, Charge (+ IMPACT), Run, or Hold</span></div>
              <div class="htp-pf-arrow">→</div>
              <div class="htp-pf-step"><strong>Phase 3: Combat</strong><span>All Engaged Ground units fight in melee!</span></div>
              <div class="htp-pf-arrow">→</div>
              <div class="htp-pf-step"><strong>Phase 4: Scoring</strong><span>Sticky Markers → VP → Refresh → Underdog 1st Player</span></div>
            </div>
            <div class="htp-callout-tip" style="margin-top:10px;">
              <strong>Passing.</strong> In Movement and Assault, alternate activating one unit at a time. The first player to pass takes initiative for the next phase. The other player can finish their eligible activations.
            </div>
          </div>

          <div class="guide-step">
            <h4>Phase 1 — Movement (Pick 1 Action per Unit)</h4>
            <ul class="guide-list">
              <li><strong>🚀 Deploy (from Reserves):</strong> Place the squad touching your Entry Edge (needs Available Supply ≥ unit's Supply; cannot enter enemy's 6" ZoI).</li>
              <li><strong>🏃 Move (Fast &amp; Easy Leading-Model Rule!):</strong> Pick ONE model as the <strong>Leading Model</strong>, move it up to its <code>SPD</code> (use the 2nd number like <code>4/7</code> if only 1 model is left!), then simply place the rest of the squad within <strong>3" Coherency</strong>! No tedious measuring of 12 individual Zerglings!</li>
              <li><strong>↩️ Disengage:</strong> Move out of 1" Engagement Range. Penalty: you cannot Shoot or Charge in Phase 2 <em>unless</em> your Supply &gt; Combined Enemy Supply (<strong>Tactical Mass</strong>).</li>
              <li><strong>⚓ Hold:</strong> Do nothing — keeps your <code>STATIONARY</code> status (triggers Stationary abilities like Lurking or Pound 'em Flat!).</li>
            </ul>
          </div>

          <div class="guide-step">
            <h4>Phase 2 — Assault (Pick 1 Action per Unit)</h4>
            <ul class="guide-list">
              <li><strong>🎯 Ranged Attack:</strong> Shoot an Unengaged Enemy (unless weapon has <code>PINPOINT</code>) within Range &amp; 2D LoS whose Combat Tag matches <code>TGT</code>.</li>
              <li><strong>⚡ Charge (Ground Units Only):</strong> Declare a target (NO LoS needed!), roll <strong>1D6 + SPD</strong>. If that reaches within <strong>1" Engagement Range</strong>, move in and immediately resolve any <code>IMPACT (X) Y+</code> hits! <em>(Flying units can never Charge or be Charged.)</em></li>
              <li><strong>💨 Run / Hold:</strong> Perform an extra Move action (no shooting/charging) or Hold.</li>
            </ul>
          </div>

          <div class="guide-step">
            <h4>⚡ Deep-Dive: How Charging, IMPACT &amp; Melee Work</h4>
            <p class="muted" style="margin-top:0;font-size:12.5px;">Charging is how melee units sprint across the battlefield and slam into close combat:</p>
            <div class="htp-diff-grid">
              <div><strong>📏 Charge Formula:</strong> <code>Unit Speed + 1D6 + 1" Engagement Range</code> (no Line of Sight needed!). If total reach ≥ distance, you slam into melee!</div>
              <div><strong>Special charge rules.</strong> Some abilities change the roll. For example, Zerglings can spend Biomass on Metabolic Boost to roll two dice and keep the higher result.</div>
              <div><strong>💥 IMPACT (X) Y+ Bonus:</strong> Immediately on a successful Charge, roll X dice per model hitting on Y+ for instant DMG-1 hits <em>before</em> regular melee attacks!</div>
              <div><strong>🚫 Who Cannot Charge:</strong> <strong>FLYING</strong> units (Part 11), deployed <strong>SIEGE MODE</strong> tanks (Speed 0"), and <strong>Immobile</strong> structures (<code>-</code> Speed) can never Charge.</div>
            </div>
          </div>

          <div class="guide-step">
            <h4>Phase 3 — Combat &amp; Phase 4 — Scoring &amp; Cleanup</h4>
            <ul class="guide-list">
              <li><strong>⚔️ Phase 3 (Combat — Mandatory!):</strong> Alternate activating every Engaged Ground Unit. First, you may <strong>Close Ranks</strong> up to 3" closer. Then models in the <strong>Fighting Rank</strong> (within 1" of an enemy) + <strong>Supporting Rank</strong> (base-to-base with a friendly Fighting Rank model) attack with Combat weapons!</li>
              <li><strong>Scoring and cleanup.</strong> Compare the current Supply of contesting units at each mission marker. To contest, a unit must be in coherency with an eligible model within 3 inches, on the same elevation, and with line of sight. A tie preserves existing control. A ground unit at 0 Supply can control an unopposed marker. Score using the mission card, refresh cards, then give next-round initiative to the player with fewer points. Roll off if tied.</li>
            </ul>
          </div>
        `;
      }

      if (tab === 'combat') {
        return `
          <div class="guide-step">
            <h4>🎲 The Three-Pool Dice System (Step-by-Step)</h4>
            <p class="muted" style="margin-top:0;">StarCraft TMG has <strong>NO Wound Roll</strong> — attacks flow cleanly through 3 fast dice pools:</p>
            <ol class="guide-list">
              <li><strong>Pool 1 — Attack Roll (Hit + Colored Surge Die):</strong> Roll <code>RoA</code> D6 per attacking model PLUS <strong>1 colored Surge Die</strong> (<code>D3</code>, <code>D3+1</code>, or <code>D6</code>). Target Numbers are strictly clamped <strong>2+ to 6+</strong> (natural <code>6</code> ALWAYS succeeds; natural <code>1</code> ALWAYS fails). Hits move to the Armour Pool. <em>(<code>PRECISION (X)</code> salvages up to X misses!)</em></li>
              <li><strong>⚡ Surge &amp; Critical Hit Bypass:</strong> If the defender has a matching <strong>Combat Tag</strong> (e.g., <em>Light</em> or <em>Armoured</em>), pluck up to the Surge Die result (+ <code>CRITICAL HIT (X)</code>, − defender <code>DODGE (X)</code>) straight out of the Armour Pool into Damage — <strong>skipping Armour completely!</strong></li>
              <li><strong>Pool 2 — Armour Roll:</strong> Defender rolls all remaining dice vs their <strong>ARM</strong> stat. Passing dice are blocked; failed dice move to Damage. <em>(<code>TOUGH (X)</code> auto-saves up to X fails!)</em></li>
              <li><strong>Pool 3 — Conditional Evade Roll:</strong> Rolled ONLY if granted Evade by <strong>High Ground (Size 3+)</strong>, <strong>Engaged vs Ranged</strong>, <strong>Hidden</strong>, <strong>Burrowed</strong>, <strong>Indirect Fire (No LoS)</strong>, or an explicit Ability/Card. <code>ANTI-EVADE (X)</code> makes Evade harder by X!</li>
              <li><strong>Apply Damage, Shields &amp; Casualties:</strong> Multiply unsaved dice by <strong>DMG</strong> (upgrade DMG first if <code>PIERCE [Tag] (X)</code> matches!). Protoss <strong>SHLD</strong> absorbs hits on the 1st model until broken. Remove slain models (Priority 1→2→3 when Engaged) and drop Supply immediately!</li>
            </ol>
          </div>

          <div class="guide-step htp-sandbox-box">
            <div class="inline-controls" style="justify-content:space-between;margin-bottom:8px;flex-wrap:wrap;">
              <h4 style="margin:0;">🧪 Try It Live: See Why Surge Tag Matching Matters!</h4>
              <div class="inline-controls">
                <button type="button" class="btn btn-xs ${diceDemo.targetKind === 'light' ? 'btn-primary' : ''}" id="btnDemoLight">🦠 Shoot Light Zerglings (Surge Matches!)</button>
                <button type="button" class="btn btn-xs ${diceDemo.targetKind === 'armoured' ? 'btn-primary' : ''}" id="btnDemoArmoured">🛡️ Shoot Armoured Marauders (No Match)</button>
              </div>
            </div>
            <p style="font-size:12.5px;margin:0 0 8px;">6 Terran Marines fire C-14 Rifles (<strong>12D6 hitting on 3+</strong> · <code>Surge: Light (D3)</code>) into <strong>${diceDemo.targetKind === 'light' ? 'Light Zerglings (ARM 6+)' : 'Armoured Marauders (ARM 4+)'}</strong>:</p>
            <div class="htp-demo-pools">
              <div>
                <div class="pool-title">1. Attack (${diceDemo.hits}/12 Hits · Surge D3 = ${diceDemo.surge})</div>
                <div class="dice-strip">${(diceDemo.rolls || []).map((r) => `<span class="die-pip ${r >= 3 ? 'die-hit' : 'die-miss'}">${r}</span>`).join('')}</div>
              </div>
              <div>
                <div class="pool-title">2. Surge Result</div>
                ${diceDemo.matches
                  ? `<span class="surge-pill surge-active">⚡ MATCH! ${diceDemo.bypassed} hits SKIP Armour!</span>`
                  : `<span class="surge-pill surge-inactive">✖ Mismatch (Marauders aren't Light) → 0 skipped</span>`}
              </div>
              <div>
                <div class="pool-title">3. Armour (${diceDemo.armTN}+ · ${diceDemo.saved} Saved)</div>
                <div class="dice-strip">${(diceDemo.armRolls || []).map((r) => `<span class="die-pip ${r >= diceDemo.armTN ? 'die-save' : 'die-fail'}">${r}</span>`).join('') || '<span class="muted">—</span>'}</div>
              </div>
            </div>
            <div style="margin-top:8px;font-size:13px;">
              🎯 <strong>Total Damage Dealt: <span class="txt-accent">${diceDemo.dmg} DMG</span></strong> — notice how matching your weapon's Surge Tag to the right target swings damage massively!
            </div>
          </div>

          <div class="guide-step">
            <h4>🎯 Never Mix These Up: SURGE vs PIERCE vs CRITICAL HIT vs PRECISION</h4>
            <p class="muted" style="margin-top:0;font-size:12.5px;">These 4 offensive keywords do completely different jobs — here is the plain-English cheat table:</p>
            <div class="table-scroll">
              <table class="audit-table">
                <thead><tr><th>Keyword</th><th>Which Pool?</th><th>Needs Tag Match?</th><th>What It Actually Does in Plain English</th></tr></thead>
                <tbody>
                  <tr><td><strong class="txt-accent">PRECISION (X)</strong></td><td>1. Attack</td><td>No</td><td>Flips up to <strong>X missed Attack dice</strong> into Hits before Armour!</td></tr>
                  <tr><td><strong class="txt-accent">SURGE [Tag]</strong></td><td>1 → 3 Bypass</td><td><strong>Yes</strong> (e.g. Light)</td><td>Roll your colored Surge Die — that many Hits <strong>skip Armour completely</strong>!</td></tr>
                  <tr><td><strong class="txt-accent">CRITICAL HIT (X)</strong></td><td>1 → 3 Bypass</td><td>No</td><td>Pushes <strong>X Hits straight past Armour</strong> (even without a Surge Tag match!).</td></tr>
                  <tr><td><strong class="txt-accent">PIERCE [Tag] (X)</strong></td><td>3. Damage</td><td><strong>Yes</strong> (e.g. Armoured)</td><td>Upgrades your weapon’s <strong>DMG stat to X</strong> on every unsaved hit!</td></tr>
                </tbody>
              </table>
            </div>
          </div>

          <div class="guide-step">
            <h4>💠 Special Case Quickies: Protoss Shields &amp; Templates</h4>
            <ul class="guide-list">
              <li><strong>Protoss Plasma Shields (<code>SHLD</code>):</strong> Add <code>SHLD</code> onto the 1st model's HP (e.g., an Immortal with 8 HP + 6 SHLD takes 14 damage to kill!). The moment cumulative damage exceeds <code>SHLD</code> (7+ dmg), its <strong>Shielded</strong> status breaks.</li>
              <li><strong>Blast (<code>BT</code>) &amp; Flamer (<code>FT</code>) Templates:</strong> Never roll a Surge Die — the Surge bypass equals the number of models covered under the template in the Main Target unit!</li>
            </ul>
          </div>
        `;
      }

      if (tab === 'terrain') {
        return `
          <div class="guide-step">
            <h4>👁️ 2D Top-Down Line of Sight &amp; Effective Size (Part 7.1)</h4>
            <p style="font-size:13px;">Forget arguing over "can my miniature's antenna see their elbow?" — StarCraft TMG uses clean <strong>2D top-down Line of Sight</strong>! Trace a straight line from any part of your base to any part of their base from directly above, and compare <strong>Effective Size = Model Size + Terrain Size</strong>.</p>
            ${renderTerrainLosSvg()}
            <div class="htp-diff-grid" style="margin-top:10px;">
              <div><strong>🧱 Full Cover (Blocks LoS):</strong> Terrain Effective Size ≥ Effective Size of <em>BOTH</em> attacker AND target → neither can see over it!</div>
              <div><strong>🛡️ Direct Cover (Hiding Behind):</strong> Attacker or target is within 1" of terrain ≥ their own Effective Size → blocks LoS <em>unless</em> both models are within 1" of the same wall &amp; within 3" (Close Quarters!).</div>
              <div><strong>⛰️ High Ground Cover (Size 3+):</strong> If all models stand on Size 3+ terrain, they gain an <strong>Evade Roll</strong> against all lower ranged attacks!</div>
              <div><strong>🕶️ Elevation Dead Zone &amp; Close Quarters (Part 7.1.1):</strong> A Ground model hugging within <strong>1" of a Size 3+ cliff base</strong> hides in the cliff's Dead Zone (blocks shots from atop the cliff!) — <em>EXCEPT</em> when both models are within 1" of the terrain AND within <strong>3"</strong> of each other (<strong>Close Quarters</strong> overrides Dead Zone &amp; Direct Cover!).</div>
              <div><strong>✈️ Flying Units:</strong> Ignore Full Cover &amp; terrain movement — treat their Effective Size as taller than all terrain, and they NEVER receive High Ground Evade.</div>
            </div>
          </div>

          <div class="guide-step">
            <h4>📏 Terrain Size Quick Table (Part 7 &amp; 12)</h4>
            <div class="table-scroll">
              <table class="audit-table">
                <thead><tr><th>Terrain Size</th><th>Blocks LoS?</th><th>Walk Through?</th><th>Elevation Level</th></tr></thead>
                <tbody>
                  <tr><td><strong>Size 0</strong> (Rubble / Creep)</td><td>✖ No</td><td>✔ Pass Freely</td><td>Ground Level</td></tr>
                  <tr><td><strong>Size 1</strong> (Low Barricade)</td><td>✔ Blocking</td><td>✔ Pass Freely</td><td>Mid Ground</td></tr>
                  <tr><td><strong>Size 2 — Grass</strong></td><td>✔ Blocking</td><td>◆ Pass (Destroys Grass)</td><td>Ground / Mid</td></tr>
                  <tr><td><strong>Size 2</strong> (Walls / Crates)</td><td>✔ Blocking</td><td>✖ Cannot Pass</td><td>Mid Ground</td></tr>
                  <tr><td><strong>Size 3+</strong> (Cliffs / Bunkers)</td><td>✔ Blocking</td><td>✖ Use Access Ramp</td><td><strong>HIGH GROUND (Grants Evade!)</strong></td></tr>
                </tbody>
              </table>
            </div>
            <div class="inline-controls" style="margin-top:10px;">
              <button type="button" class="btn btn-sm btn-primary" id="btnHtpOpenBases2">⭕ Open Official Base Sizes (25mm–150mm) &amp; Magnet Guide</button>
            </div>
          </div>
        `;
      }

      if (tab === 'mistakes') {
        const q = kwSearch.trim().toLowerCase();
        const filteredKws = TOP_KEYWORDS.filter((k) => !q || k.kw.toLowerCase().includes(q) || k.plain.toLowerCase().includes(q) || k.ex.toLowerCase().includes(q));
        return `
          <div class="guide-step">
            <h4>⚠️ Top ${ROOKIE_MISTAKES.length} Rookie Mistakes (Read Once — Save Hours at the Table!)</h4>
            <div class="htp-mistakes-grid">
              ${ROOKIE_MISTAKES.map((m, i) => `
                <div class="htp-mistake-card">
                  <div class="htp-mistake-no">❌ #${i + 1}: ${esc(m.wrong)}</div>
                  <div class="htp-mistake-yes">✅ <strong>Actually:</strong> ${esc(m.right)}</div>
                </div>
              `).join('')}
            </div>
            <div class="htp-callout-tip" style="margin-top:10px;">
              ⚖️ <strong>Official Friendly Dispute Rule (Part 12.9):</strong> Stuck on a rule mid-game? Don’t stop for 20 minutes — both players roll <strong>2D6</strong>, higher total decides for this turn, keep playing, and check the full Rulebook afterwards!
            </div>
          </div>

          <div class="guide-step">
            <div class="inline-controls" style="justify-content:space-between;margin-bottom:8px;flex-wrap:wrap;">
              <h4 style="margin:0;">🔑 Top 18 Must-Know Keywords in Plain English</h4>
              <div class="inline-controls">
                <input type="search" id="htpKwSearch" class="input-sm" placeholder="Filter keywords (e.g. Surge, Pierce)..." value="${esc(kwSearch)}" />
                <button type="button" class="btn btn-xs" id="btnHtpAll76">📖 Search All 76 Official Keywords</button>
              </div>
            </div>
            <div class="htp-kw-grid">
              ${filteredKws.map((k) => `
                <div class="htp-kw-card">
                  <div class="inline-controls" style="justify-content:space-between;">
                    <strong class="txt-accent">${esc(k.kw)}</strong>
                    <span class="tag-pill">${esc(k.tag)}</span>
                  </div>
                  <p style="margin:4px 0;font-size:12px;line-height:1.4;">${esc(k.plain)}</p>
                  <div class="muted" style="font-size:11px;"><em>Ex: ${esc(k.ex)}</em></div>
                </div>
              `).join('') || '<p class="muted">No keyword matches that filter.</p>'}
            </div>
          </div>
        `;
      }

      if (tab === 'quiz') {
        const answeredCount = Object.keys(quizAnswers).length;
        const correctCount = JUDGE_QUIZ.reduce((acc, q, idx) => acc + (quizAnswers[idx] === q.answerIdx ? 1 : 0), 0);
        const rank = answeredCount === 0
          ? '📋 Ready for Certification'
          : (correctCount >= 9 ? '👑 Koprulu Tournament Judge' : (correctCount >= 7 ? '⭐ Veteran Tactician' : (correctCount >= 4 ? '🛡️ Squad Commander' : '🌱 Academy Cadet')));
        return `
          <div class="guide-step htp-quiz-hero">
            <div class="inline-controls" style="justify-content:space-between;flex-wrap:wrap;gap:10px;">
              <div>
                <h4 style="margin:0 0 4px;">🎓 "Tabletop Judge" 10-Question Official Rules Quiz</h4>
                <div class="muted" style="font-size:12.5px;">Test your real-table StarCraft TMG rulings (2D LoS, Surge, Sticky Markers, Dynamic Supply &amp; Reactions) with instant Rulebook citations!</div>
              </div>
              <div class="inline-controls">
                <span class="tag-pill">Answered: <strong>${answeredCount} / ${JUDGE_QUIZ.length}</strong></span>
                <span class="tag-pill ${correctCount >= 7 ? 'txt-good' : ''}">Score: <strong>${correctCount} / ${JUDGE_QUIZ.length}</strong></span>
                <span class="unique-pill">${rank}</span>
                ${answeredCount > 0 ? '<button type="button" id="btnQuizReset" class="btn btn-xs">↺ Retake Quiz</button>' : ''}
              </div>
            </div>
          </div>

          <div class="htp-quiz-list">
            ${JUDGE_QUIZ.map((item, qIdx) => {
              const picked = quizAnswers[qIdx];
              const isAnswered = picked !== undefined;
              const isCorrect = isAnswered && picked === item.answerIdx;
              return `
                <div class="htp-quiz-card ${isAnswered ? (isCorrect ? 'quiz-correct' : 'quiz-wrong') : ''}">
                  <div class="htp-quiz-qhead">
                    <span class="tag-pill">Q${qIdx + 1}</span>
                    <strong>${esc(item.q)}</strong>
                  </div>
                  <div class="htp-quiz-options">
                    ${item.options.map((opt, oIdx) => {
                      let cls = 'htp-quiz-opt';
                      if (isAnswered) {
                        if (oIdx === item.answerIdx) cls += ' opt-correct';
                        else if (oIdx === picked) cls += ' opt-wrong';
                      }
                      const letter = String.fromCharCode(65 + oIdx);
                      return `
                        <button type="button" class="${cls}" data-quiz-pick="${qIdx}|${oIdx}" ${isAnswered ? 'disabled' : ''}>
                          <span class="opt-letter">${letter}</span>
                          <span>${esc(opt)}</span>
                        </button>
                      `;
                    }).join('')}
                  </div>
                  ${isAnswered ? `
                    <div class="htp-quiz-feedback ${isCorrect ? 'fb-ok' : 'fb-bad'}">
                      <strong>${isCorrect ? '✅ Correct Ruling!' : '❌ Missed — Official Ruling:'}</strong>
                      <span class="tag-pill">${esc(item.ruleRef)}</span>
                      <div style="margin-top:4px;">${esc(item.explain)}</div>
                    </div>` : ''}
                </div>
              `;
            }).join('')}
          </div>
        `;
      }

      // tab === 'races'
      return `
        <div class="guide-step">
          <h4>🚀 Which Race Should I Play First?</h4>
          <div class="race-picker-grid">
            <div class="race-guide-card faction-border-terran">
              <div class="inline-controls" style="margin-bottom:6px;">
                <img src="${esc(sprPath('marine'))}" alt="Terran Marine" class="htp-race-spr" />
                <div>
                  <h5 style="margin:0;">🛡️ Terran <span class="tag-pill">⭐ Easiest First Race</span></h5>
                  <small class="muted">Resource: Command Points (CP) · ~18 Models in Starter</small>
                </div>
              </div>
              <p style="font-size:12.5px;"><strong>Vibe:</strong> Tactical sci-fi gunline — adaptable Marines, healing Medics, heavy Marauders, Goliath walkers &amp; Siege Tanks.</p>
              <div style="font-size:11.5px;margin-bottom:8px;">${getStarterPriceLine('Terran')}</div>
              <div class="inline-controls">
                <button type="button" class="btn btn-xs btn-primary" data-pick-race-army="Terran">🛡️ Load Starter Army</button>
                <button type="button" class="btn btn-xs" data-pick-race-duel="marine|zergling">⚔️ Test in Arena</button>
              </div>
            </div>

            <div class="race-guide-card faction-border-zerg">
              <div class="inline-controls" style="margin-bottom:6px;">
                <img src="${esc(sprPath('zergling'))}" alt="Zerg Zergling" class="htp-race-spr" />
                <div>
                  <h5 style="margin:0;">🦠 Zerg <span class="tag-pill">⚡ Fast Swarm Rush</span></h5>
                  <small class="muted">Resource: Biomass (BM) · ~31 Models in Starter</small>
                </div>
              </div>
              <p style="font-size:12.5px;"><strong>Vibe:</strong> Relentless melee swarms, acid-spitting Roaches, Cobra-hood Hydralisks, Burrow ambushes &amp; Queen evolutions.</p>
              <div style="font-size:11.5px;margin-bottom:8px;">${getStarterPriceLine('Zerg')}</div>
              <div class="inline-controls">
                <button type="button" class="btn btn-xs btn-primary" data-pick-race-army="Zerg">🦠 Load Starter Army</button>
                <button type="button" class="btn btn-xs" data-pick-race-duel="zergling|marine">⚔️ Test in Arena</button>
              </div>
            </div>

            <div class="race-guide-card faction-border-protoss">
              <div class="inline-controls" style="margin-bottom:6px;">
                <img src="${esc(sprPath('zealot'))}" alt="Protoss Zealot" class="htp-race-spr" />
                <div>
                  <h5 style="margin:0;">💠 Protoss <span class="tag-pill">💎 Fewest Models to Paint</span></h5>
                  <small class="muted">Resource: Psionic Energy (PE) · ~13 Models in Starter</small>
                </div>
              </div>
              <p style="font-size:12.5px;"><strong>Vibe:</strong> Elite golden warriors with forgiving <strong>Plasma Shields</strong>, devastating Psi Blades, Blink Stalkers &amp; Pylon Warp-Ins.</p>
              <div style="font-size:11.5px;margin-bottom:8px;">${getStarterPriceLine('Protoss')}</div>
              <div class="inline-controls">
                <button type="button" class="btn btn-xs btn-primary" data-pick-race-army="Protoss">💠 Load Starter Army</button>
                <button type="button" class="btn btn-xs" data-pick-race-duel="zealot|hydralisk">⚔️ Test in Arena</button>
              </div>
            </div>
          </div>
        </div>

        <div class="guide-step">
          <h4>✅ Your First Game-Night 5-Step Checklist (Tap to Check Off!)</h4>
          <div class="htp-checklist">
            ${[
              ['chk1', 'Build a 1,000-Mineral Skirmish list (or load a Starter List in Army Builder) & print your Datacards!'],
              ['chk2', 'Use the Deployment Card for table size, entry edges, and marker positions. Agree on terrain before deploying.'],
              ['chk3', 'Keep ALL units OFF the table in Reserves; roll 2D6 to decide Round 1 First Player.'],
              ['chk4', 'Open Scoreboard & Live on your phone/tablet to track Phases, Available Supply, Sticky Markers & VP.'],
              ['chk5', 'Play alternating activations: remember First-to-Pass steals initiative, and Surge skips Armour on matching tags!'],
            ].map(([id, text]) => `
              <label class="htp-chk-row ${checklistDone.has(id) ? 'done' : ''}">
                <input type="checkbox" data-htp-chk="${id}" ${checklistDone.has(id) ? 'checked' : ''} />
                <span>${esc(text)}</span>
              </label>
            `).join('')}
          </div>
        </div>

        <div class="guide-step">
          <h4>📋 1-Minute Stat &amp; Symbol Cheat Sheet</h4>
          <div class="cheat-grid">
            <div><code>SHLD</code> <strong>Shield:</strong> Extra Protoss HP cushion on 1st model until broken.</div>
            <div><code>SPD</code> <strong>Speed:</strong> Move inches (<code>4/7</code> = 7" when 1 lone model remains).</div>
            <div><code>ARM</code> <strong>Armour:</strong> D6 save target (lower = tougher!).</div>
            <div><code>EVA</code> <strong>Evade:</strong> Conditional 2nd save (High Ground / Cover / Hidden / Ability).</div>
            <div><code>HP</code> <strong>Hit Points:</strong> Damage needed to remove 1 miniature.</div>
            <div><code>SIZ</code> <strong>Size:</strong> Stature (1–5); Effective Size = Model Size + Terrain Size.</div>
            <div><code>RoA</code> <strong>Rate of Attack:</strong> D6 rolled per attacking model.</div>
            <div><code>SURGE / S.DIE</code> <strong>Surge:</strong> Dice skipping Armour when target has matching Combat Tag.</div>
            <div><code>Supply</code> <strong>Dynamic Supply:</strong> Shrinks as models die; frees Reserves capacity!</div>
            <div><code>Base (mm)</code> <strong>Base Size:</strong> All measuring &amp; 2D LoS are strictly base-to-base!</div>
          </div>
        </div>
      `;
    }

    function bindHandlers(activeTab) {
      bodyEl.querySelectorAll('[data-gd-tab]').forEach((b) => b.addEventListener('click', () => {
        const srcIsTab = b.getAttribute('role') === 'tab';
        render(b.dataset.gdTab);
        bodyEl.querySelector(srcIsTab ? `.htp-tab-btn[data-gd-tab="${b.dataset.gdTab}"]` : '#guideChapter')?.focus({ preventScroll: true });
      }));
      const chapterSelect = bodyEl.querySelector('#guideChapterSelect');
      chapterSelect?.addEventListener('change', () => {
        render(chapterSelect.value);
        bodyEl.querySelector('#guideChapterSelect')?.focus({ preventScroll: true });
      });
      bodyEl.querySelector('.htp-tab-bar')?.addEventListener('keydown', (event) => {
        const index = TABS.findIndex((tab) => tab.id === activeTab);
        const offsets = { ArrowLeft: -1, ArrowRight: 1 };
        if (!Object.hasOwn(offsets, event.key)) return;
        event.preventDefault();
        const tab = TABS[(index + offsets[event.key] + TABS.length) % TABS.length];
        render(tab.id);
        bodyEl.querySelector(`.htp-tab-btn[data-gd-tab="${tab.id}"]`)?.focus({ preventScroll: true });
      });

      const startTour = bodyEl.querySelector('#btnStartLiveTour');
      if (startTour) startTour.addEventListener('click', () => { if (cb.onStartTour) cb.onStartTour(); });

      const openBases = (btn) => { if (btn) btn.addEventListener('click', () => { if (cb.onOpenBaseGuide) cb.onOpenBaseGuide(); }); };
      openBases(bodyEl.querySelector('#btnHtpOpenBases'));
      openBases(bodyEl.querySelector('#btnHtpOpenBases2'));

      const openGloss = (btn) => { if (btn) btn.addEventListener('click', () => { if (cb.onOpenRules) cb.onOpenRules(''); }); };
      openGloss(bodyEl.querySelector('#btnHtpOpenGlossary'));
      openGloss(bodyEl.querySelector('#btnHtpAll76'));

      const donePlay = bodyEl.querySelector('#btnHtpDonePlay');
      if (donePlay) donePlay.addEventListener('click', () => { if (cb.onClose) cb.onClose(); });

      const setPracticeStep = (step) => {
        practiceStep = step;
        render('practice', true);
        bodyEl.querySelector('#practiceHeading')?.focus({ preventScroll: true });
      };
      bodyEl.querySelector('#btnPracNext')?.addEventListener('click', () => setPracticeStep(practiceStep + 1));
      bodyEl.querySelector('#btnPracBack')?.addEventListener('click', () => setPracticeStep(practiceStep - 1));
      bodyEl.querySelector('#btnPracRestart')?.addEventListener('click', () => setPracticeStep(0));
      bodyEl.querySelector('#btnPracFinishArena')?.addEventListener('click', () => cb.onLaunchDuel?.('marine', 'zergling', 'shooting', 10));
      bodyEl.querySelector('#rollDrillSelect')?.addEventListener('change', (event) => {
        drillId = event.target.value;
        drillAnswers = [];
        drillChecked = false;
        render('practice', true);
        bodyEl.querySelector('#rollDrillSelect')?.focus();
      });
      bodyEl.querySelector('#rollDrillForm')?.addEventListener('submit', (event) => {
        event.preventDefault();
        drillAnswers = [...new FormData(event.target).values()].map(Number);
        drillChecked = true;
        render('practice', true);
        bodyEl.querySelector('#rollDrillFeedback')?.focus();
      });

      // Surge Sandbox buttons
      const dLight = bodyEl.querySelector('#btnDemoLight');
      const dArm = bodyEl.querySelector('#btnDemoArmoured');
      if (dLight) dLight.addEventListener('click', () => { runSurgeDemo('light'); if (root.SCTMG_SFX) root.SCTMG_SFX.playSurge(); render('combat'); });
      if (dArm) dArm.addEventListener('click', () => { runSurgeDemo('armoured'); if (root.SCTMG_SFX) root.SCTMG_SFX.playDiceRoll(); render('combat'); });

      // Keyword search
      const kwInp = bodyEl.querySelector('#htpKwSearch');
      if (kwInp) kwInp.addEventListener('input', () => {
        kwSearch = kwInp.value;
        render('mistakes', true);
        const nextInp = bodyEl.querySelector('#htpKwSearch');
        if (nextInp) { nextInp.focus(); nextInp.selectionStart = nextInp.selectionEnd = nextInp.value.length; }
      });

      // Race picker buttons
      bodyEl.querySelectorAll('[data-pick-race-army]').forEach((b) => b.addEventListener('click', () => {
        if (cb.onLoadStarter) cb.onLoadStarter(b.dataset.pickRaceArmy);
      }));
      bodyEl.querySelectorAll('[data-pick-race-duel]').forEach((b) => b.addEventListener('click', () => {
        const [a, d] = b.dataset.pickRaceDuel.split('|');
        if (cb.onLaunchDuel) cb.onLaunchDuel(a, d, 'duel', 10);
      }));

      // Checklist toggles
      bodyEl.querySelectorAll('[data-htp-chk]').forEach((inp) => inp.addEventListener('change', () => {
        if (inp.checked) checklistDone.add(inp.dataset.htpChk);
        else checklistDone.delete(inp.dataset.htpChk);
        render(activeTab, true);
      }));

      // Judge Quiz answers & reset
      bodyEl.querySelectorAll('[data-quiz-pick]').forEach((b) => b.addEventListener('click', () => {
        const [qStr, oStr] = b.dataset.quizPick.split('|');
        const qIdx = Number(qStr);
        const oIdx = Number(oStr);
        if (quizAnswers[qIdx] !== undefined) return;
        quizAnswers[qIdx] = oIdx;
        if (root.SCTMG_SFX) {
          if (JUDGE_QUIZ[qIdx] && oIdx === JUDGE_QUIZ[qIdx].answerIdx) root.SCTMG_SFX.playSurge();
          else root.SCTMG_SFX.playDiceRoll();
        }
        render('quiz', true);
      }));
      const qReset = bodyEl.querySelector('#btnQuizReset');
      if (qReset) qReset.addEventListener('click', () => {
        quizAnswers = {};
        render('quiz');
      });
    }

    render(initialTab || 'overview');
  }

  return {
    TABS,
    TOP_KEYWORDS,
    ROOKIE_MISTAKES,
    JUDGE_QUIZ,
    renderInto,
  };
}));
