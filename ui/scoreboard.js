/**
 * StarCraft TMG — Live Game-Day Tabletop Scoreboard, Phone-to-Phone QR Sync,
 * Hidden Simultaneous Roster Reveal (Priority Check), 4-Phase Alternating-Activation Tracker,
 * Dynamic Supply Pool Meter, Sticky Mission Markers, Chess Clocks, Career Match History,
 * Live Fast Roller, Global Ranking Leaderboard & UNN Official Patch Changelogs!
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(typeof globalThis !== 'undefined' ? globalThis : root);
  } else {
    root.SCTMG_SCOREBOARD = factory(root);
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (root) {
  'use strict';

  const STATE_KEY = 'sctmg_scoreboard_v1';
  const CLOCK_SAMPLE_KEY = 'sctmg_scoreboard_clock_v1';
  const HISTORY_KEY = 'sctmg_match_history_v1';
  const HOST_ROOM_KEY = 'sctmg_live_host_v1';
  const VIEWER_DISPLAY_KEY = 'sctmg_viewer_large_v1';
  const VIEWER_FULLSCREEN_KEY = 'sctmg_viewer_fullscreen_v1';
  const VIEWER_RECENT_KEY = 'sctmg_viewer_recent_attacks_v1';
  const VIEWER_CATCHUP_KEY = 'sctmg_viewer_catchup_v1';
  const PHASES = ['1. Movement', '2. Assault', '3. Combat', '4. Scoring & Cleanup'];
  const RES_LABELS = { Terran: 'Command Points (CP)', Zerg: 'Biomass (BM)', Protoss: 'Psionic Energy (PE)' };

  let container = null;
  let callbacks = {};
  let subTab = 'match'; // match | tournament | roller | community | history
  let syncSession = null;
  let roomRole = 'local';
  let watchBackup = null;
  let viewerReady = false;
  let viewerLarge = false;
  let viewerExpanded = false;
  let viewerDetails = false;
  let viewerRecentOpen = false;
  let viewerCatchup = [];
  let viewerCatchupFrom = null;
  let wakeRequested = false;
  let wakePending = false;
  let wakeLock = null;
  let wakeStatus = '';
  let clockTimer = null;
  let undoStack = [];
  let history = [];
  let lastSavedMatch = null;

  const STATUS_DEFS = [
    { key: 'stationary', icon: '⚓', label: 'Stationary', title: 'Did not move this round (resets ON each new Round)' },
    { key: 'hidden', icon: '👁️', label: 'Hidden', title: 'Stealth / cannot be targeted beyond 4" & immune to Impact' },
    { key: 'burrowed', icon: '🕳️', label: 'Burrowed', title: 'Underground Zerg ambush status (grants Evade)' },
    { key: 'shieldBroken', icon: '💠', label: 'No Shield', title: 'Plasma Shield depleted (Shielded status broken)' },
    { key: 'onCreep', icon: '🦠', label: 'On Creep', title: 'Standing within 6" of Creep Tumor / Creep bonus' },
  ];

  function defaultUnitStatuses() {
    return { stationary: true, hidden: false, burrowed: false, shieldBroken: false, onCreep: false };
  }

  let state = {
    mode: '1v1', // '1v1' | '2v2'
    round: 1,
    maxRounds: 5,
    phaseIdx: 0,
    firstPlayer: 'P1',
    activeSide: 'P1',
    handoffRollId: null,
    missionId: '',
    missionName: 'Standard Skirmish',
    deploymentName: 'GAUNTLET',
    startingSupply: 6,
    extraSupplyPerRound: 2,
    markers: [
      { id: 1, label: 'M1 (P1 Side)', owner: 'P1', activated: true },
      { id: 2, label: 'M2 (P2 Side)', owner: 'P2', activated: true },
      { id: 3, label: 'M3 (P1 Flank)', owner: 'P1', activated: true },
      { id: 4, label: 'M4 (P2 Flank)', owner: 'P2', activated: true },
      { id: 5, label: 'M5 (Center)', owner: 'Neutral', activated: true },
    ],
    p1: { name: 'Player 1', faction: 'Terran', vp: 0, resource: 2, supplyOnBoard: 0, clockSec: 5400, secretGas: 100, secretMinerals: 1000, secretReady: false, rosterUnits: [], cards: [] },
    p2: { name: 'Player 2', faction: 'Zerg', vp: 0, resource: 2, supplyOnBoard: 0, clockSec: 5400, secretGas: 100, secretMinerals: 1000, secretReady: false, rosterUnits: [], cards: [] },
    p3: { name: 'Player 3 (Ally)', faction: 'Protoss', resource: 2, supplyOnBoard: 0 },
    p4: { name: 'Player 4 (Ally)', faction: 'Terran', resource: 2, supplyOnBoard: 0 },
    activeClock: null, // 'P1' | 'P2' | null
    clockHandoff: false,
    clockHandoffRollId: null,
    clockRevision: null,
    priorityResult: null,
    timeline: [], // [{ round, phase, text, score }]
    tableRollReceipts: [],
    lastTableRollId: null,
    pinnedAttackId: null,
    latestAttack: null,
    recentAttacks: [],
    undoneAttack: null,
    activeSquad: null,
  };
  let gameNightMode = false;
  let voiceCues = false;

  function logTimeline(text, rollId) {
    if (!Array.isArray(state.timeline)) state.timeline = [];
    state.timeline.unshift({
      round: state.round,
      phase: PHASES[state.phaseIdx] || PHASES[0],
      score: `${state.p1.vp}–${state.p2.vp}`,
      text: String(text || ''),
      ...(rollId ? { rollId } : {}),
    });
    if (state.timeline.length > 40) state.timeline.length = 40;
  }

  function speakMatchCue(phrase, faction, eventKey) {
    if (!voiceCues) return;
    if (root.SCTMG_SFX && root.SCTMG_SFX.speakRaceVoice && eventKey) {
      root.SCTMG_SFX.speakRaceVoice(faction || state.p1.faction, eventKey, true);
      return;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window && phrase) {
      try {
        window.speechSynthesis.cancel();
        const u = new SpeechSynthesisUtterance(phrase);
        u.rate = 1.04;
        u.pitch = faction === 'Zerg' ? 0.72 : (faction === 'Protoss' ? 0.88 : 1.02);
        window.speechSynthesis.speak(u);
      } catch { /* ignore */ }
    }
  }

  function buildBattleReportMarkdown(st) {
    const s = st || state;
    const is2v2 = s.mode === '2v2';
    const sideA = is2v2 ? `${s.p1.name} & ${s.p3.name} (${s.p1.faction}+${s.p3.faction})` : `${s.p1.name} (${s.p1.faction})`;
    const sideB = is2v2 ? `${s.p2.name} & ${s.p4.name} (${s.p2.faction}+${s.p4.faction})` : `${s.p2.name} (${s.p2.faction})`;
    const mP1 = (s.markers || []).filter((m) => m.owner === 'P1').map((m) => `M${m.id}`).join(', ') || 'None';
    const mP2 = (s.markers || []).filter((m) => m.owner === 'P2').map((m) => `M${m.id}`).join(', ') || 'None';
    const tl = (s.timeline || []).slice(0, 8).reverse().map((ev) => `• [Rd ${ev.round} · ${ev.score}] ${ev.text}`);
    return [
      `🏆 **StarCraft: TMG ${is2v2 ? '2v2 Team ' : ''}Battle Report**`,
      `📜 Mission: **${s.missionName}** (${s.deploymentName}) · Round ${s.round}/${s.maxRounds}`,
      `⚔️ **${sideA}** \`${s.p1.vp}\` — \`${s.p2.vp}\` **${sideB}**`,
      `🎯 Sticky Markers: P1 [${mP1}] · P2 [${mP2}]`,
      s.mvpUnit ? `⭐ Match MVP: **${s.mvpUnit}**` : '',
      tl.length ? `\n**Match Timeline:**\n${tl.join('\n')}` : '',
    ].filter(Boolean).join('\n');
  }

  function exportBattleReportPng(st) {
    if (typeof document === 'undefined') return false;
    const s = st || state;
    const W = 1200, H = 675;
    const cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    const c = cv.getContext('2d');
    const bg = c.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, '#070d1b'); bg.addColorStop(1, '#111d36');
    c.fillStyle = bg; c.fillRect(0, 0, W, H);

    c.strokeStyle = 'rgba(56,189,248,0.6)'; c.lineWidth = 3;
    c.strokeRect(18, 18, W - 36, H - 36);
    c.fillStyle = '#38bdf8'; c.font = '800 18px system-ui, sans-serif'; c.textAlign = 'center';
    c.fillText('STARCRAFT: TABLETOP MINIATURES GAME · OFFICIAL BATTLE REPORT', W / 2, 62);
    c.fillStyle = '#cbd5e1'; c.font = '700 20px system-ui, sans-serif';
    c.fillText(`${s.missionName} · ${s.deploymentName} · Round ${s.round}/${s.maxRounds}`, W / 2, 96);

    const is2v2 = s.mode === '2v2';
    const facA = is2v2 && s.p3 ? `${s.p1.faction} + ${s.p3.faction}` : s.p1.faction;
    const facB = is2v2 && s.p4 ? `${s.p2.faction} + ${s.p4.faction}` : s.p2.faction;
    const nameA = is2v2 && s.p3 ? `${s.p1.name || 'P1'} & ${s.p3.name || 'P3'}` : (s.p1.name || 'Player 1');
    const nameB = is2v2 && s.p4 ? `${s.p2.name || 'P2'} & ${s.p4.name || 'P4'}` : (s.p2.name || 'Player 2');

    const facColor = (f) => f === 'Zerg' ? '#c084fc' : (f === 'Protoss' ? '#facc15' : '#38bdf8');
    c.fillStyle = 'rgba(15,23,42,0.88)'; c.strokeStyle = facColor(s.p1.faction); c.lineWidth = 2.5;
    c.beginPath(); c.roundRect(52, 126, 470, 178, 14); c.fill(); c.stroke();
    c.fillStyle = facColor(s.p1.faction); c.font = '800 17px system-ui, sans-serif'; c.textAlign = 'left';
    c.fillText(String(facA).toUpperCase(), 78, 162, 340);
    c.fillStyle = '#f8fafc'; c.font = '800 26px system-ui, sans-serif';
    c.fillText(String(nameA).slice(0, 26), 78, 200, 340);
    c.fillStyle = '#38bdf8'; c.font = '900 72px monospace'; c.textAlign = 'right';
    c.fillText(String(s.p1.vp), 498, 242);

    c.fillStyle = '#facc15'; c.font = '900 32px system-ui, sans-serif'; c.textAlign = 'center';
    c.fillText('VS', W / 2, 225);

    c.fillStyle = 'rgba(15,23,42,0.88)'; c.strokeStyle = facColor(s.p2.faction); c.lineWidth = 2.5;
    c.beginPath(); c.roundRect(W - 522, 126, 470, 178, 14); c.fill(); c.stroke();
    c.fillStyle = facColor(s.p2.faction); c.font = '800 17px system-ui, sans-serif'; c.textAlign = 'right';
    c.fillText(String(facB).toUpperCase(), W - 78, 162, 340);
    c.fillStyle = '#f8fafc'; c.font = '800 26px system-ui, sans-serif';
    c.fillText(String(nameB).slice(0, 26), W - 78, 200, 340);
    c.fillStyle = '#f43f5e'; c.font = '900 72px monospace'; c.textAlign = 'left';
    c.fillText(String(s.p2.vp), W - 498, 242);

    c.fillStyle = '#94a3b8'; c.font = '700 15px system-ui, sans-serif'; c.textAlign = 'center';
    c.fillText('STICKY MISSION MARKERS', W / 2, 344);
    (s.markers || []).forEach((mk, idx) => {
      const mx = W / 2 - 220 + idx * 110;
      c.fillStyle = mk.owner === 'P1' ? 'rgba(56,189,248,0.28)' : (mk.owner === 'P2' ? 'rgba(244,63,94,0.28)' : 'rgba(148,163,184,0.16)');
      c.strokeStyle = mk.owner === 'P1' ? '#38bdf8' : (mk.owner === 'P2' ? '#f43f5e' : '#64748b');
      c.lineWidth = 2;
      c.beginPath(); c.roundRect(mx - 42, 356, 84, 42, 8); c.fill(); c.stroke();
      c.fillStyle = '#f8fafc'; c.font = '800 16px monospace';
      c.fillText(`M${mk.id}: ${mk.owner === 'Neutral' ? '—' : mk.owner}`, mx, 383);
    });

    c.fillStyle = 'rgba(15,23,42,0.72)'; c.strokeStyle = 'rgba(148,163,184,0.3)'; c.lineWidth = 1.5;
    c.beginPath(); c.roundRect(52, 420, W - 104, 185, 12); c.fill(); c.stroke();
    c.fillStyle = '#facc15'; c.font = '800 16px system-ui, sans-serif'; c.textAlign = 'left';
    c.fillText(`📜 MATCH TIMELINE${s.mvpUnit ? `   ·   ⭐ MATCH MVP: ${s.mvpUnit}` : ''}`, 76, 452);
    const evs = (s.timeline || []).slice(0, 5).reverse();
    c.fillStyle = '#e2e8f0'; c.font = '600 15px system-ui, sans-serif';
    if (evs.length) {
      evs.forEach((ev, i) => {
        c.fillText(`[Rd ${ev.round} · ${ev.score}] ${ev.text}`.slice(0, 96), 76, 484 + i * 24);
      });
    } else {
      c.fillStyle = '#94a3b8';
      c.fillText('Live Koprulu Sector match tracked with StarCraft TMG Dice Arena & Command Center.', 76, 490);
    }

    c.fillStyle = '#64748b'; c.font = '700 13px monospace'; c.textAlign = 'center';
    c.fillText('STARCRAFT TMG DICE ARENA · SIL3NTAZN.GITHUB.IO/STARCRAFT-TMG-DICE-CALCULATOR', W / 2, H - 34);

    const a = document.createElement('a');
    a.href = cv.toDataURL('image/png');
    a.download = `sctmg-battle-report-${new Date().toISOString().slice(0, 10)}.png`;
    a.click();
    return true;
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function findUnitDef(unitId) {
    const all = (root.SCTMG_UNITS && root.SCTMG_UNITS.OFFICIAL_UNITS) || [];
    return all.find((u) => u.id === unitId) || null;
  }

  function unitCurrentSupply(entry) {
    if (!entry || entry.status !== 'deployed' || entry.modelsAlive <= 0) return 0;
    const def = findUnitDef(entry.unitId);
    if (def && root.SCTMG_ENGINE && root.SCTMG_ENGINE.getCurrentSupply) {
      return root.SCTMG_ENGINE.getCurrentSupply(def, entry.modelsAlive);
    }
    return 1;
  }

  function recalcSupplyFromRoster(playerKey) {
    const p = state[playerKey];
    if (!p || !Array.isArray(p.rosterUnits) || !p.rosterUnits.length) return;
    p.supplyOnBoard = p.rosterUnits.reduce((sum, u) => sum + unitCurrentSupply(u), 0);
  }

  function tableTarget(playerKey, unit, match = state) {
    const def = findUnitDef(unit.unitId);
    if (!def) return null;
    const initial = root.SCTMG_ENGINE.createInitialSquadState(def, { size: unit.size, upgrades: unit.upgrades });
    const shieldMax = initial.shieldMax;
    const shielded = unit.modelsAlive > 0 && shieldMax > 0 && !unit.statuses?.shieldBroken;
    const position = match[playerKey].rosterUnits.indexOf(unit) + 1;
    return {
      playerKey, uid: unit.uid, unitId: unit.unitId, name: unit.name, position,
      label: `${playerKey.toUpperCase()} · ${position}. ${unit.name} (${unit.modelsAlive}/${unit.modelsMax})`,
      roomCode: syncSession?.roomCode || '', instance: unit.tableInstance || '',
      revision: unit.tableRevision || 0,
      status: unit.status, modelsAlive: unit.modelsAlive, modelsMax: unit.modelsMax,
      hpPerModel: initial.hpPerModel, shieldMax, shielded, damageMarker: unit.tableDamageMarker || 0,
      size: unit.size, upgrades: unit.upgrades || [], statuses: { ...unit.statuses },
    };
  }

  function getTableTargets() {
    if (roomRole === 'viewer' || !loadLatestTableState()) return [];
    return ['p1', 'p2'].flatMap((key) => (state[key]?.rosterUnits || [])
      .filter((unit) => unit.status === 'deployed' && unit.modelsAlive > 0)
      .map((unit) => tableTarget(key, unit)).filter(Boolean));
  }

  function targetStamp(target) {
    return target ? JSON.stringify([
      target.playerKey, target.uid, target.roomCode, target.instance, target.unitId,
      target.status, target.modelsAlive, target.modelsMax, target.hpPerModel,
      target.shieldMax, target.shielded, target.damageMarker,
      ...(target.revision ? [target.revision] : []),
    ]) : '';
  }

  function findTableTarget(expected, match = state) {
    const unit = match[expected.playerKey]?.rosterUnits?.find((row) => row.uid === expected.uid);
    return unit ? { unit, target: tableTarget(expected.playerKey, unit, match) } : {};
  }

  function sameTableSquad(a, b) {
    return sameRosterInstance(a, b) && a.roomCode === b.roomCode;
  }

  function sameRosterInstance(a, b) {
    return Boolean(a && b && a.playerKey === b.playerKey && a.uid === b.uid
      && a.instance === b.instance && a.unitId === b.unitId);
  }

  function recordedTargetStamp(target, original) {
    return sameRosterInstance(target, original) ? targetStamp({ ...target, roomCode: original.roomCode }) : '';
  }

  function sameCombatCondition(actual, expected) {
    return targetStamp(actual) === targetStamp(expected)
      && ['stationary', 'hidden', 'burrowed', 'onCreep'].every((key) => Boolean(actual?.statuses?.[key]) === Boolean(expected?.statuses?.[key]));
  }

  function setTableCondition(unit, target, nextState, revision) {
    unit.modelsAlive = nextState.modelsAlive;
    unit.status = unit.modelsAlive ? 'deployed' : 'destroyed';
    unit.tableDamageMarker = nextState.damageMarker;
    unit.tableRevision = revision;
    unit.statuses = { ...defaultUnitStatuses(), ...unit.statuses, shieldBroken: target.shieldMax > 0 && !nextState.shielded };
  }

  function tableRollText(entry, target) {
    const weapon = entry.attacker ? `${entry.attacker} · ${entry.weapon}` : entry.weapon;
    return `${weapon} → ${target.name}: ${entry.damage} damage, ${entry.kills} lost, Supply ${entry.supplyBefore} → ${entry.supplyAfter} · ${target.playerKey.toUpperCase()} squad ${target.position}`;
  }

  function attackReceipt() {
    const receipt = state.tableRollReceipts.find((row) => row.id === state.pinnedAttackId) || state.tableRollReceipts.at(-1);
    if (!receipt || receipt.entry) return receipt;
    const entry = receiptEntry(receipt, root.SCTMG_TABLE_ROLL_LOG.read().entries);
    return entry ? { ...receipt, entry } : state.tableRollReceipts.findLast((row) => row.entry);
  }

  function receiptEntry(receipt, entries) {
    return receipt.entry || entries.find((entry) => entry.id === receipt.id && !entry.undone);
  }

  function publicAttack(receipt) {
    if (!receipt?.entry) return null;
    const { attacker, defender, weapon, damage, kills } = receipt.entry;
    return { id: receipt.entry.id || receipt.id || null, attacker, defender, weapon, damage, kills,
      previous: receipt.previousResult || null, passedTo: receipt.handoff?.to || null };
  }

  function rememberAttack(receipt, undone = false) {
    const attack = publicAttack(receipt);
    if (!attack?.id) return;
    state.recentAttacks = [{ ...attack, undone }, ...state.recentAttacks.filter((row) => row.id !== attack.id)].slice(0, 4);
  }

  function publicRecentAttacks() {
    const seen = new Set();
    return [...state.recentAttacks, ...state.tableRollReceipts.slice(-4).reverse().map(publicAttack)].filter((attack) => {
      if (!attack?.id || seen.has(attack.id)) return false;
      seen.add(attack.id);
      return true;
    }).slice(0, 4);
  }

  function recentAttackSetup(attacker) {
    const receipt = state.tableRollReceipts.findLast(({ entry }) =>
      entry?.liveAttack?.attack?.ctx?.weapon && sameTableSquad(entry.liveAttack.attacker, attacker));
    const attack = receipt?.entry.liveAttack.attack;
    if (!attack) return null;
    return {
      id: receipt.id,
      mode: attack.ctx.phase === 'combat' ? 'fighting' : 'shooting',
      weapon: attack.ctx.weapon.name,
      distance: attack.distance,
      cover: Boolean(attack.rollOpts?.defenderOpts?.evadeGranted),
      target: receipt.entry.live,
      siege: Boolean(attack.rollOpts?.attackerOpts?.siegeMode),
    };
  }

  function recentAttackTargets(attacker, defenders) {
    const recent = new Set();
    for (const { entry } of state.tableRollReceipts.slice().reverse()) {
      if (!sameTableSquad(entry?.liveAttack?.attacker || entry?.liveAttacker, attacker)) continue;
      const target = defenders.find((row) => sameTableSquad(row, entry.live));
      if (target) recent.add(target);
      if (recent.size === 2) break;
    }
    return [...recent];
  }

  function readSavedScoreboard() {
    try { return localStorage.getItem(STATE_KEY); } catch { return null; }
  }

  function loadLatestTableState() {
    const saved = readSavedScoreboard();
    if (!saved || saved === lastSavedMatch) return true;
    try {
      const match = JSON.parse(saved);
      if (match.tableRoomCode != null && match.tableRoomCode !== (syncSession?.roomCode || '')) return false;
      restoreMatch(match);
      restoreClockSample();
      lastSavedMatch = saved;
      undoStack = [];
    } catch { /* Keep the current match when the saved copy cannot be read. */ }
    return true;
  }

  function attackActivationPhase(attacker) {
    const phase = activationPhase();
    const unit = deployedAttackSquad(attacker);
    return unit && unit.activatedFor !== phase ? phase : null;
  }

  function attackCanPass(attacker) {
    return state.phaseIdx < 3 && attacker?.playerKey === (state.activeSide || state.firstPlayer).toLowerCase()
      && Boolean(attackActivationPhase(attacker));
  }

  function getNextSquads() {
    return getTableTargets().filter(attackCanPass);
  }

  function passClockTarget(attacker) {
    const to = attacker.playerKey === 'p1' ? 'P2' : 'P1';
    return state.clockHandoff && state.activeClock && state.activeClock !== to
      && state[to.toLowerCase()].clockSec > 0 ? to : null;
  }

  function setRunningClock(clock, owner = null, joinUndo = false) {
    state.activeClock = clock;
    state.clockHandoffRollId = owner;
    state.clockRevision = root.SCTMG_TABLE_ROLL_LOG.newId();
    if (joinUndo && undoStack.length) undoStack.at(-1).clockRevisionAfter = state.clockRevision;
  }

  function finishSquad(attacker, phase, clockTo) {
    if (roomRole === 'viewer' || !loadLatestTableState() || phase !== activationPhase()
      || !getNextSquads().some((row) => sameTableSquad(row, attacker))) {
      return { error: 'The active squad changed. Reopen the picker to see the current squads.' };
    }
    if (clockTo !== passClockTarget(attacker)) return { error: 'The match clock changed. Review the updated clock before passing.' };
    const actor = deployedAttackSquad(attacker);
    pushUndo();
    actor.activatedFor = activationPhase();
    delete actor.tableActivationRollId;
    state.activeSide = attacker.playerKey === 'p1' ? 'P2' : 'P1';
    state.handoffRollId = null;
    if (clockTo) setRunningClock(clockTo, null, true);
    logTimeline(`${actor.name} marked activated · Passed to ${state.activeSide}`);
    saveState(true);
    render();
    return {};
  }

  function applyTableRoll(entry, { activateAt, pass = false, clockTo = null } = {}) {
    const expected = entry.live;
    if (roomRole === 'viewer') return { error: 'This is a read-only view. Ask the scorekeeper to record the roll.' };
    if (!loadLatestTableState()) return { error: 'The Live room changed. Reopen the intended room in Live.' };
    const receipts = state.tableRollReceipts || [];
    if (receipts.some((receipt) => receipt.id === entry.id)) return { error: 'This roll is already recorded in Live.' };
    const stale = { error: 'The Live squad changed. Refresh it and review the result before applying.' };
    const { unit, target } = findTableTarget(expected);
    if (target?.status !== 'deployed' || targetStamp(target) !== targetStamp(expected)) return stale;
    const attacker = entry.liveAttack?.attacker || entry.liveAttacker;
    if ((entry.liveAttack && !sameCombatCondition(target, expected))
      || (attacker && !sameCombatCondition(findTableTarget(attacker).target, attacker))) {
      return { error: 'A squad’s attack conditions changed. Return to Attack setup and review both squads.' };
    }
    if (activateAt && (activateAt !== activationPhase() || !attacker || attacker.playerKey === expected.playerKey)) {
      return { error: 'The activation phase changed. Review the squad or apply the result on its own.' };
    }
    if (pass && (!activateAt || !attackCanPass(attacker))) {
      return { error: 'The active side or squad changed. Review the match or apply the result on its own.' };
    }
    if (pass && clockTo !== passClockTarget(attacker)) {
      return { error: 'The match clock changed. Review Attack setup or apply the result on its own.' };
    }
    const previousRollId = state.lastTableRollId;
    pushUndo(entry.id);
    let activation;
    if (activateAt && attackActivationPhase(attacker)) {
      const { unit: actor } = findTableTarget(attacker);
      activation = { previous: actor.activatedFor || null, previousRollId: actor.tableActivationRollId || null, phase: activateAt };
      actor.activatedFor = activateAt;
      actor.tableActivationRollId = entry.id;
    }
    const handoff = pass ? { side: state.activeSide || state.firstPlayer, to: attacker.playerKey === 'p1' ? 'P2' : 'P1',
      previousRollId: state.handoffRollId } : null;
    if (handoff) {
      state.activeSide = handoff.to;
      state.handoffRollId = entry.id;
    }
    const clockPass = pass && clockTo ? { previous: state.activeClock, previousRollId: state.clockHandoffRollId } : null;
    if (clockPass) setRunningClock(clockTo, entry.id, true);
    setTableCondition(unit, target, entry.nextState, (unit.tableRevision || 0) + 1);
    recalcSupplyFromRoster(expected.playerKey);
    const after = tableTarget(expected.playerKey, unit);
    state.tableRollReceipts = [...receipts, {
      id: entry.id, after: targetStamp(after), previousRollId, phase: activationPhase(), entry, activation, handoff, clockPass,
    }].slice(-100);
    state.pinnedAttackId = entry.id;
    state.undoneAttack = null;
    rememberAttack(state.tableRollReceipts.at(-1));
    logTimeline(recordedAttackText(entry, target, handoff), entry.id);
    saveState(true);
    render();
    return { target: after };
  }

  function recordedAttackText(entry, target, handoff) {
    return tableRollText(entry, target) + (handoff ? ` · Passed to ${handoff.to}` : '');
  }

  function undoAttackHandoff(receipt) {
    if (!receipt.handoff) return;
    const later = state.tableRollReceipts.find((row) => row.handoff?.previousRollId === receipt.id);
    if (later) Object.assign(later.handoff, { side: receipt.handoff.side, previousRollId: receipt.handoff.previousRollId });
    if (state.handoffRollId !== receipt.id) return;
    state.activeSide = receipt.handoff.side;
    state.handoffRollId = receipt.handoff.previousRollId;
  }

  function undoClockPass(receipt, joinUndo = false) {
    if (!receipt.clockPass) return;
    const later = state.tableRollReceipts.find((row) => row.clockPass?.previousRollId === receipt.id);
    if (later) later.clockPass = receipt.clockPass;
    if (state.clockHandoffRollId !== receipt.id) return;
    setRunningClock(receipt.clockPass.previous, receipt.clockPass.previousRollId, joinUndo);
  }

  function undoAttackActivation(receipt, entry) {
    if (!receipt.activation) return;
    const attacker = entry.liveAttack?.attacker || entry.liveAttacker;
    if (!attacker) return;
    const { unit, target } = findTableTarget(attacker);
    if (!sameRosterInstance(target, attacker)) return;
    const { previous, previousRollId, phase } = receipt.activation;
    const later = state.tableRollReceipts.find((row) => row.activation?.previousRollId === entry.id);
    if (later) Object.assign(later.activation, { previous, previousRollId });
    if (unit.tableActivationRollId !== entry.id) return;
    delete unit.tableActivationRollId;
    if (unit.activatedFor !== phase) return;
    unit.activatedFor = previous;
    if (previousRollId) unit.tableActivationRollId = previousRollId;
  }

  function undoTableRoll(entry) {
    const expected = entry.live;
    if (roomRole === 'viewer') return { error: 'This is a read-only view. Ask the scorekeeper to undo the roll.' };
    if (!loadLatestTableState()) return { error: 'The Live room changed. Reopen the intended room in Live.' };
    const receipts = state.tableRollReceipts || [];
    const receipt = receipts.find((row) => row.id === entry.id);
    const { unit, target } = findTableTarget(expected);
    const stale = { error: 'Live changed after this roll. Review the squad and use Undo in Live to step back.' };
    if (!receipt && recordedTargetStamp(target, expected) === targetStamp(expected)) return {};
    if (state.lastTableRollId !== entry.id || !receipt || recordedTargetStamp(target, expected) !== receipt.after) return stale;
    undoAttackActivation(receipt, receipt.entry || entry);
    undoAttackHandoff(receipt);
    undoClockPass(receipt);
    state.undoneAttack = publicAttack(receipt.entry ? receipt : { entry });
    rememberAttack(receipt.entry ? receipt : { entry }, true);
    unit.modelsAlive = expected.modelsAlive;
    unit.status = expected.status;
    unit.tableDamageMarker = expected.damageMarker;
    unit.tableRevision = expected.revision || 0;
    unit.statuses.shieldBroken = expected.shieldMax > 0 && !expected.shielded;
    state.tableRollReceipts = receipts.filter((row) => row !== receipt);
    if (state.pinnedAttackId === entry.id) state.pinnedAttackId = null;
    state.timeline = state.timeline.filter((row) => row.rollId !== entry.id);
    state.lastTableRollId = receipt.previousRollId || null;
    if (undoStack.at(-1)?.rollId === entry.id) undoStack.pop();
    recalcSupplyFromRoster(expected.playerKey);
    saveState(true);
    render();
    return {};
  }

  function resolveCorrection(id) {
    if (roomRole === 'viewer') return { error: 'Only the scorekeeper can correct this attack.' };
    if (!loadLatestTableState()) return { error: 'Open the match where this attack was recorded.' };
    const receipts = state.tableRollReceipts || [];
    const index = receipts.findIndex((row) => row.id === id);
    const receipt = receipts[index];
    const journal = root.SCTMG_TABLE_ROLL_LOG.read().entries;
    const getEntry = (row) => receiptEntry(row, journal);
    const entry = receipt && getEntry(receipt);
    if (!entry) return { error: 'The original dice for this attack are unavailable.' };
    const dependent = receipts.slice(index + 1).find((row) => {
      const later = getEntry(row);
      return sameRosterInstance(later?.live, entry.live)
        || sameRosterInstance(later?.liveAttack?.attacker || later?.liveAttacker, entry.live);
    });
    if (dependent) {
      const later = getEntry(dependent);
      return { blockerId: dependent.id, error: `Resolve the later ${later.weapon} attack against ${later.defender} first. It used this squad’s condition.` };
    }
    const { unit, target } = findTableTarget(entry.live);
    if (recordedTargetStamp(target, entry.live) !== receipt.after) return { error: 'The squad changed after this attack. Review its current condition before correcting the record.' };
    return { receipt, entry, unit, target, version: correctionVersion(receipt) };
  }

  function correctionVersion(receipt) {
    return receipt.editVersion || receipt.after;
  }

  function getTableRollCorrection(id) {
    const { entry, version, error, blockerId } = resolveCorrection(id);
    return { entry, version, error, blockerId };
  }

  function updateRecordedAttack(id, version, replacement) {
    const resolved = resolveCorrection(id);
    if (resolved.error) return resolved;
    const { receipt, entry, unit, target } = resolved;
    if (version !== resolved.version) return { error: 'This attack was updated. Reopen it to review the latest dice.' };
    pushUndo(null, entry);
    const supplyBefore = unitCurrentSupply(unit);
    setTableCondition(unit, target, replacement?.nextState || entry.live,
      replacement ? (unit.tableRevision || 0) + 1 : (entry.live.revision || 0));
    const player = state[target.playerKey];
    player.supplyOnBoard = Math.max(0, player.supplyOnBoard + unitCurrentSupply(unit) - supplyBefore);
    if (replacement) {
      state.undoneAttack = null;
      receipt.previousResult = { damage: entry.damage, kills: entry.kills };
      receipt.entry = { ...replacement, at: entry.at };
      receipt.after = recordedTargetStamp(tableTarget(target.playerKey, unit), entry.live);
      // An undo followed by a different edit can produce the same squad condition.
      receipt.editVersion = root.SCTMG_TABLE_ROLL_LOG.newId();
      state.pinnedAttackId = id;
      rememberAttack(receipt);
      const event = state.timeline.find((row) => row.rollId === id);
      if (event) event.text = recordedAttackText(replacement, target, receipt.handoff) + ' · Corrected';
    } else {
      undoAttackActivation(receipt, entry);
      undoAttackHandoff(receipt);
      undoClockPass(receipt, true);
      state.undoneAttack = publicAttack({ entry });
      rememberAttack({ ...receipt, entry }, true);
      state.tableRollReceipts = state.tableRollReceipts.filter((row) => row.id !== id);
      if (state.pinnedAttackId === id) state.pinnedAttackId = null;
      state.timeline = state.timeline.filter((row) => row.rollId !== id);
    }
    saveState(true);
    render();
    return {};
  }

  function correctTableRoll(entry, version) {
    return updateRecordedAttack(entry.id, version, entry);
  }

  function retractTableRoll(id, version) {
    return updateRecordedAttack(id, version, null);
  }

  function attackActivationTarget(receipt) {
    if (receipt?.phase !== activationPhase()) return null;
    return deployedAttackSquad(receipt.entry?.liveAttack?.attacker || receipt.entry?.liveAttacker);
  }

  function deployedAttackSquad(attacker) {
    if (!attacker) return null;
    const { unit, target } = findTableTarget(attacker);
    return unit?.status === 'deployed' && sameRosterInstance(target, attacker) ? unit : null;
  }

  function setActivation(unit, activated) {
    pushUndo();
    unit.activatedFor = activated ? activationPhase() : null;
    delete unit.tableActivationRollId;
    saveState(true);
    render();
  }

  function buildCardHandForArmy(army) {
    const cardsMod = root.SCTMG_CARDS;
    if (!cardsMod || !army) return [];
    const out = [];
    const fc = (cardsMod.FACTION_CARDS || []).find((c) => c.id === army.factionCardId)
      || (cardsMod.FACTION_CARDS || []).find((c) => c.faction === army.faction);
    if (fc) {
      out.push({
        id: fc.id,
        name: fc.name,
        isFactionCard: true,
        cost: 0,
        exhausted: false,
        summary: (fc.boosts || []).map((b) => `${b.name}: ${b.description}`).join(' | '),
      });
    }
    for (const tid of (army.tacticalCardIds || [])) {
      const tc = (cardsMod.TACTICAL_CARDS || []).find((c) => c.id === tid);
      if (tc) {
        out.push({
          id: tc.id,
          name: tc.name,
          isFactionCard: false,
          cost: Number(tc.cost) || 0,
          exhausted: false,
          summary: (tc.boosts || []).map((b) => `${b.name}: ${b.description}`).join(' | '),
        });
      }
    }
    return out;
  }

  function refreshRoundCardsAndStatuses(st) {
    if (!st) return st;
    for (const pk of ['p1', 'p2']) {
      const p = st[pk];
      if (!p) continue;
      if (Array.isArray(p.cards)) {
        for (const c of p.cards) c.exhausted = false;
      }
      if (Array.isArray(p.rosterUnits)) {
        for (const ru of p.rosterUnits) {
          ru.statuses = { ...defaultUnitStatuses(), ...(ru.statuses || {}) };
          if (ru.status === 'deployed') ru.statuses.stationary = true;
        }
      }
    }
    return st;
  }

  function loadArmyIntoPlayer(playerKey) {
    const ab = root.SCTMG_ARMY_BUILDER;
    const army = ab && ab.getActiveArmy ? ab.getActiveArmy() : null;
    if (!army || !army.units || !army.units.length) {
      if (callbacks.onToast) callbacks.onToast('⚠️ Build or load a Starter Army in Army Builder first!');
      return;
    }
    pushUndo();
    const p = state[playerKey];
    p.faction = army.faction || p.faction;
    p.name = army.name || p.name;
    p.cards = buildCardHandForArmy(army);
    p.rosterUnits = army.units.map((row, idx) => {
      const def = findUnitDef(row.unitId);
      const tier = def ? ((row.size === 'large' && def.large) ? def.large : def.small) : { models: 1, supply: 1 };
      return {
        uid: row.uid || `sb-${idx}-${Date.now()}`,
        unitId: row.unitId,
        name: def ? def.name : row.unitId,
        size: row.size || 'small',
        upgrades: row.upgrades || [],
        modelsMax: Number(tier.models) || 1,
        modelsAlive: Number(tier.models) || 1,
        status: 'reserves', // reserves | deployed | destroyed
        statuses: defaultUnitStatuses(),
        tableInstance: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      };
    });
    recalcSupplyFromRoster(playerKey);
    saveState(true);
    render();
    if (root.SCTMG_SFX && root.SCTMG_SFX.playWarpIn) root.SCTMG_SFX.playWarpIn();
    if (callbacks.onToast) callbacks.onToast(`📥 Loaded "${army.name}" (${p.rosterUnits.length} units + ${p.cards.length} cards) into ${playerKey.toUpperCase()}!`);
  }

  function restoreMatch(parsed) {
    const restorePlayer = (key) => ({
      ...state[key],
      ...parsed[key],
      rosterUnits: Array.isArray(parsed[key]?.rosterUnits)
        ? parsed[key].rosterUnits.map((unit) => ({ ...unit, statuses: { ...defaultUnitStatuses(), ...unit.statuses } }))
        : [],
      cards: Array.isArray(parsed[key]?.cards) ? parsed[key].cards : [],
    });
    state = {
      ...state,
      ...parsed,
      markers: Array.isArray(parsed.markers) ? parsed.markers.map((marker) => {
        const legacyMap = { 'M1 (Red)': 'M1 (P1 Side)', 'M2 (Blue)': 'M2 (P2 Side)', 'M3 (Red)': 'M3 (P1 Flank)', 'M4 (Blue)': 'M4 (P2 Flank)' };
        return legacyMap[marker.label] ? { ...marker, label: legacyMap[marker.label] } : marker;
      }) : state.markers,
      p1: restorePlayer('p1'),
      p2: restorePlayer('p2'),
      p3: { ...state.p3, ...parsed.p3 },
      p4: { ...state.p4, ...parsed.p4 },
      mode: parsed.mode === '2v2' ? '2v2' : '1v1',
      activeSide: (parsed.activeSide || parsed.firstPlayer) === 'P2' ? 'P2' : 'P1',
      handoffRollId: parsed.handoffRollId || null,
      clockHandoff: Boolean(parsed.clockHandoff),
      clockHandoffRollId: parsed.clockHandoffRollId || null,
      clockRevision: parsed.clockRevision || null,
      timeline: Array.isArray(parsed.timeline) ? parsed.timeline : [],
      tableRollReceipts: Array.isArray(parsed.tableRollReceipts) ? parsed.tableRollReceipts : [],
      pinnedAttackId: parsed.pinnedAttackId || null,
      latestAttack: parsed.latestAttack || null,
      recentAttacks: Array.isArray(parsed.recentAttacks) ? parsed.recentAttacks.slice(0, 4) : [],
      undoneAttack: parsed.undoneAttack || null,
      activeSquad: parsed.activeSquad || null,
    };
  }

  function loadStorage() {
    try {
      const raw = readSavedScoreboard();
      if (raw) {
        restoreMatch(JSON.parse(raw));
        restoreClockSample();
        lastSavedMatch = raw;
      }
    } catch { /* ignore */ }
    try {
      const h = localStorage.getItem(HISTORY_KEY);
      if (h) history = JSON.parse(h);
    } catch { history = []; }
  }

  function readClockSample() {
    try { return JSON.parse(localStorage.getItem(CLOCK_SAMPLE_KEY) || 'null'); } catch { return null; }
  }

  function matchesClockSample(sample) {
    return Boolean(state.clockRevision && sample?.revision === state.clockRevision && sample.room === (state.tableRoomCode || ''));
  }

  function restoreClockSample(sample = readClockSample()) {
    if (!matchesClockSample(sample)) return;
    for (const side of ['p1', 'p2']) {
      const remaining = sample[side];
      if (Number.isFinite(remaining) && remaining >= 0) state[side].clockSec = Math.min(state[side].clockSec, remaining);
    }
  }

  function saveClockSample(replace = false) {
    if (roomRole === 'viewer' || !state.clockRevision) return;
    const sample = readClockSample();
    if (!replace && !matchesClockSample(sample)) return;
    restoreClockSample(sample);
    try {
      localStorage.setItem(CLOCK_SAMPLE_KEY, JSON.stringify({
        revision: state.clockRevision, room: state.tableRoomCode || '', p1: state.p1.clockSec, p2: state.p2.clockSec,
      }));
    } catch { /* The running clock still works within this page. */ }
  }

  function saveState(broadcast) {
    if (roomRole === 'viewer') return;
    state.tableRoomCode = syncSession?.roomCode || '';
    saveClockSample(true);
    try {
      const saved = JSON.stringify(state);
      localStorage.setItem(STATE_KEY, saved);
      lastSavedMatch = saved;
    } catch { /* ignore */ }
    if (broadcast !== false && syncSession) {
      syncSession.update();
    }
    notifyMatchChange();
  }

  function notifyMatchChange() {
    if (callbacks.onBadgeUpdate) {
      callbacks.onBadgeUpdate(`Rd ${state.round} · ${state.p1.vp}–${state.p2.vp}`);
    }
    if (callbacks.onStateChange) callbacks.onStateChange();
  }

  function pushUndo(rollId = null, restoredRoll = null) {
    undoStack.push({ state: JSON.stringify(state), rollId, restoredRoll });
    state.lastTableRollId = rollId;
    if (undoStack.length > 15) undoStack.shift();
  }

  function getEffectiveSupplyPool(st) {
    const s = st || state;
    const roundNum = Number(s.round) || 1;
    const maxR = Number(s.maxRounds) || 5;
    if (roundNum >= maxR) return Infinity; // Final Round: Unlimited Supply!
    const base = (Number(s.startingSupply) || 6) + (Math.max(1, roundNum) - 1) * (Number(s.extraSupplyPerRound) || 2);
    return s.mode === '2v2' ? base * 2 : base;
  }

  function getSupplyPoolForRound(roundNum) {
    return getEffectiveSupplyPool({ ...state, round: roundNum });
  }

  function getTeamSupply(st, sideTag) {
    const s = st || state;
    const isP1 = sideTag === 'P1' || sideTag === 'p1' || sideTag === 'p3';
    const lead = Number((isP1 ? s.p1 : s.p2)?.supplyOnBoard) || 0;
    if (s.mode !== '2v2') return lead;
    const ally = Number((isP1 ? s.p3 : s.p4)?.supplyOnBoard) || 0;
    return lead + ally;
  }

  function formatClock(sec) {
    const s = Math.max(0, Math.floor(sec));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const r = s % 60;
    return `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  function startClockLoop() {
    if (clockTimer) clearInterval(clockTimer);
    clockTimer = setInterval(() => {
      if (!state.activeClock || (roomRole === 'viewer' && !syncSession?.viewerIsCurrent())) return;
      const key = state.activeClock === 'P1' ? 'p1' : 'p2';
      if (state[key].clockSec > 0) {
        state[key].clockSec--;
        saveClockSample();
        const el = container && container.querySelector(`#sbClock${state.activeClock}`);
        if (el) el.textContent = formatClock(state[key].clockSec);
        if (voiceCues && [600, 300, 60].includes(state[key].clockSec)) {
          const mins = Math.round(state[key].clockSec / 60);
          speakMatchCue(`${state[key].name}, ${mins} minute${mins > 1 ? 's' : ''} remaining on chess clock.`, state[key].faction);
        }
        if (callbacks.onStateChange) callbacks.onStateChange();
      }
    }, 1000);
  }

  function loadMission(mission) {
    if (!mission || roomRole === 'viewer') return;
    pushUndo();
    state.missionId = mission.id || '';
    state.missionName = mission.name || 'Mission';
    state.maxRounds = Number(mission.gameLength) || 5;
    state.startingSupply = Number(mission.startingSupply) || 6;
    const exM = String(mission.extraSupply || '2').match(/(\d+)/);
    state.extraSupplyPerRound = exM ? parseInt(exM[1], 10) : 2;
    saveState(true);
    render();
  }

  function rollRandomMatch() {
    const ms = (root.SCTMG_MISSIONS_MAPS && root.SCTMG_MISSIONS_MAPS.OFFICIAL_MISSIONS) || [];
    const ds = (root.SCTMG_MISSIONS_MAPS && root.SCTMG_MISSIONS_MAPS.OFFICIAL_DEPLOYMENTS) || [];
    pushUndo();
    if (ms.length) {
      const m = ms[Math.floor(Math.random() * ms.length)];
      loadMission(m);
    }
    if (ds.length) {
      const d = ds[Math.floor(Math.random() * ds.length)];
      state.deploymentName = d.name;
    }
    saveState(true);
    render();
    if (callbacks.onToast) callbacks.onToast(`🎲 Rolled Match: ${state.missionName} on ${state.deploymentName}!`);
  }

  function publicMatchSnapshot() {
    const publicPlayer = (player) => ({
      name: player.name, faction: player.faction, vp: player.vp,
      supplyOnBoard: player.supplyOnBoard, clockSec: player.clockSec,
      rosterUnits: (player.rosterUnits || []).map((row) => ({
        name: row.name, modelsAlive: row.modelsAlive, modelsMax: row.modelsMax, status: row.status,
        activatedFor: row.activatedFor, tableDamageMarker: row.tableDamageMarker,
        statuses: { shieldBroken: Boolean(row.statuses?.shieldBroken) },
      })),
    });
    return {
      mode: state.mode, round: state.round, maxRounds: state.maxRounds, phaseIdx: state.phaseIdx,
      firstPlayer: state.firstPlayer, activeSide: state.activeSide, activeClock: state.activeClock,
      missionName: state.missionName, deploymentName: state.deploymentName, startingSupply: state.startingSupply,
      extraSupplyPerRound: state.extraSupplyPerRound, markers: state.markers, timeline: state.timeline.slice(0, 14),
      latestAttack: publicAttack(attackReceipt()),
      recentAttacks: publicRecentAttacks(),
      undoneAttack: state.undoneAttack,
      activeSquad: publicActiveSquad(),
      p1: publicPlayer(state.p1), p2: publicPlayer(state.p2), p3: publicPlayer(state.p3), p4: publicPlayer(state.p4),
    };
  }

  function roomFeedback() {
    return syncSession ? syncSession.statusText() : 'Local match';
  }

  function syncFeedback() {
    const stale = roomRole === 'viewer' && !syncSession?.viewerIsCurrent();
    container?.querySelectorAll('[data-sb-sync-status]').forEach((el) => {
      const message = roomFeedback();
      if (el.textContent !== message) el.textContent = message;
      el.toggleAttribute('data-sb-stale', stale);
    });
    const relay = container?.querySelector('[data-sb-relay]');
    if (relay) relay.textContent = syncSession?.connectionStatus() || 'local';
    if (roomRole === 'viewer') {
      for (const clock of container.querySelectorAll('[data-sb-viewer-clock]')) {
        const running = !stale && clock.dataset.sbViewerClock === state.activeClock;
        clock.toggleAttribute('data-running', running);
        if (running) clock.setAttribute('aria-description', 'Running clock');
        else clock.removeAttribute('aria-description');
      }
    }
  }

  function disconnectRoom() {
    if (roomRole === 'viewer') rememberViewerFullscreen(false);
    if (roomRole === 'viewer') rememberViewerRecent(false);
    stopViewerWakeLock();
    if (roomRole === 'viewer') clearViewerCatchup();
    syncSession?.disconnect();
    syncSession = null;
    if (roomRole === 'viewer' && watchBackup) {
      state = watchBackup;
      watchBackup = null;
      loadStorage();
    }
    roomRole = 'local';
    viewerReady = false;
    viewerExpanded = viewerDetails = false;
    viewerRecentOpen = false;
    container?.classList.remove('sb-viewer-expanded');
    try { sessionStorage.removeItem(HOST_ROOM_KEY); } catch { /* Browser storage may be unavailable. */ }
  }

  function connectRoom(roomCode, hosted = null) {
    if (!root.SCTMG_LIVE_ROOM) return;
    const normalized = roomCode ? root.SCTMG_LIVE_SYNC.normalizeRoomCode(roomCode) : '';
    if (roomCode && !normalized) {
      callbacks.onToast?.('Enter a valid Live room code or viewer link.');
      return;
    }
    if (syncSession) disconnectRoom();
    const code = normalized || root.SCTMG_LIVE_SYNC.generateRoomCode();
    const viewer = Boolean(roomCode && !hosted);
    roomRole = viewer ? 'viewer' : 'scorekeeper';
    if (viewer) watchBackup = state;
    if (viewer) {
      try { viewerLarge = localStorage.getItem(VIEWER_DISPLAY_KEY) === '1'; } catch { viewerLarge = false; }
      try { viewerExpanded = sessionStorage.getItem(VIEWER_FULLSCREEN_KEY) === code; } catch { viewerExpanded = false; }
      try { viewerRecentOpen = sessionStorage.getItem(VIEWER_RECENT_KEY) === code; } catch { viewerRecentOpen = false; }
      container?.classList.toggle('sb-viewer-expanded', viewerExpanded);
    }
    const host = hosted || { code, hostId: root.SCTMG_TABLE_ROLL_LOG.newId(), revision: 0 };
    const cached = viewer ? root.SCTMG_LIVE_ROOM.getCachedSnapshot(code) : null;
    if (cached) {
      restoreMatch(cached.state);
      viewerReady = true;
      try {
        const saved = JSON.parse(sessionStorage.getItem(VIEWER_CATCHUP_KEY) || 'null');
        if (saved?.code === code && saved.host === cached.host) viewerCatchupFrom = saved.from;
      } catch { /* The viewer can still catch up within the current page. */ }
      if (viewerCatchupFrom) viewerCatchup = describeViewerChanges(viewerCatchupFrom, viewerSummary(state));
    }
    syncSession = root.SCTMG_LIVE_ROOM.connect(code, {
      viewer, hostId: host.hostId, revision: host.revision, cached,
      readSnapshot: publicMatchSnapshot,
      onRevision: (revision) => {
        try { sessionStorage.setItem(HOST_ROOM_KEY, JSON.stringify({ code, hostId: host.hostId, revision })); } catch { /* Keep the room usable without session storage. */ }
      },
      onDelivery: syncFeedback,
      onSnapshot: (snapshot, missed, hostId) => {
        if (missed && viewerReady && !viewerCatchupFrom) {
          viewerCatchupFrom = viewerSummary(state);
          try {
            sessionStorage.setItem(VIEWER_CATCHUP_KEY, JSON.stringify({ code, host: hostId, from: viewerCatchupFrom }));
          } catch { /* The viewer can still catch up within the current page. */ }
        }
        restoreMatch(snapshot);
        if (viewerCatchupFrom) {
          viewerCatchup = describeViewerChanges(viewerCatchupFrom, viewerSummary(state));
          if (!viewerCatchup.length) clearViewerCatchup();
        }
        viewerReady = true;
        notifyMatchChange();
        render();
      },
      onClockSample: (snapshot) => {
        state.activeClock = snapshot.activeClock;
        for (const key of ['p1', 'p2']) {
          const seconds = snapshot[key].clockSec;
          if (!Number.isFinite(seconds)) continue;
          state[key].clockSec = seconds;
          const el = container?.querySelector(`#sbClock${key.toUpperCase()}`);
          if (el) el.textContent = formatClock(seconds);
        }
        notifyMatchChange();
      },
    });
    if (!viewer) saveState(false);
    syncSession.update();
    render();
  }

  function clearViewerCatchup() {
    viewerCatchup = [];
    viewerCatchupFrom = null;
    try { sessionStorage.removeItem(VIEWER_CATCHUP_KEY); } catch { /* The current page can still dismiss the summary. */ }
  }

  function viewerSummary(match) {
    return { score: `${match.p1.vp}–${match.p2.vp}`, active: match.activeSide || match.firstPlayer,
      latestAttack: match.latestAttack, undoneAttack: match.undoneAttack };
  }

  function describeViewerChanges(before, after) {
    const attack = after.latestAttack;
    const undone = after.undoneAttack;
    return [
      before.score !== after.score && `Score ${before.score} → ${after.score}`,
      before.active !== after.active && `${after.active} is now active`,
      undone && JSON.stringify(undone) !== JSON.stringify(before.undoneAttack)
        && `Attack undone · ${undone.weapon} → ${undone.defender}`,
      attack && JSON.stringify(attack) !== JSON.stringify(before.latestAttack)
        && `${attack.previous ? 'Corrected attack' : 'Latest attack'} · ${attack.weapon} → ${attack.defender} · ${attack.damage} damage`,
    ].filter(Boolean);
  }

  const PHASE_GUIDANCE = [
    'Phase 1 (Movement): All Units start STATIONARY. Alternate activating 1 Unit at a time (Deploy from Reserves using Available Supply, Move Leading Model + 3" Coherency, Disengage, or Hold). First player to Pass takes First Player Marker for Phase 2!',
    'Phase 2 (Assault): Alternate activating 1 Unit (Ranged Attack, Charge = Speed + D6 + 1" ER → IMPACT, Run, or Hold). First player to Pass takes First Player Marker for Phase 3!',
    'Phase 3 (Combat): Mandatory for ALL Engaged Ground Units! Alternate activating: optional 3" Close Ranks → Fighting Rank (1") + Supporting Rank (B2B) strike with Combat Phase weapons.',
    'Phase 4 (Scoring & Cleanup): Compare Total Supply within 3" of each Mission Marker (Sticky Control — ties never flip!) → Score Mission VP → Refresh Exhausted Cards → Fewer VP takes First Player Marker for next Round!',
  ];

  function activationPhase() {
    return `${state.round}:${state.phaseIdx}`;
  }

  function publicActiveSquad() {
    const side = (state.activeSide || state.firstPlayer).toLowerCase();
    const receipt = state.tableRollReceipts.findLast((row) => {
      const attacker = row.entry?.liveAttack?.attacker || row.entry?.liveAttacker;
      return attacker?.playerKey === side && attackActivationTarget(row);
    });
    const attacker = receipt?.entry.liveAttack?.attacker || receipt?.entry.liveAttacker;
    const unit = attackActivationTarget(receipt);
    return unit ? { name: attacker.name, position: attacker.position, activated: unit.activatedFor === activationPhase() } : null;
  }

  function matchNow(readOnly = false) {
    const activeKey = (state.activeSide || state.firstPlayer).toLowerCase();
    const deployed = (state[activeKey].rosterUnits || []).filter((row) => row.status === 'deployed');
    const activated = deployed.filter((row) => row.activatedFor === activationPhase()).length;
    return `<section class="card sb-match-now" id="sbMatchNow" aria-label="Match at a glance" tabindex="-1">
      <div class="sb-now-status">
        <strong>Round ${state.round}/${state.maxRounds} · ${esc((PHASES[state.phaseIdx] || PHASES[0]).slice(3))}</strong>
        <span>${esc(state.p1.name)} ${esc(state.p1.vp)}–${esc(state.p2.vp)} ${esc(state.p2.name)}</span>
      </div>
      <div class="sb-now-activation">
        <span>Active: <strong>${activeKey.toUpperCase()}</strong> · ${activated}/${deployed.length} activated</span>
        ${readOnly ? '' : `<div class="inline-controls" aria-label="Active side">${['p1', 'p2'].map((key) =>
          `<button type="button" class="btn btn-xs ${key === activeKey ? 'btn-primary' : ''}" data-sb-active-side="${key}"
            aria-label="Set ${key.toUpperCase()} active" aria-pressed="${key === activeKey}">${key.toUpperCase()}</button>`).join('')}</div>`}
      </div>
      ${syncSession ? `<span class="sb-sync-note" data-sb-sync-status ${readOnly && !syncSession.viewerIsCurrent() ? 'data-sb-stale' : ''} role="status">${esc(roomFeedback())}</span>` : ''}
      ${readOnly ? '' : `<div class="inline-controls sb-now-links">
        <button type="button" class="btn btn-xs btn-primary" id="btnSbStartAttack" ${deployed.length ? '' : 'disabled'}>Start attack</button>
        <button type="button" class="btn btn-xs" id="btnSbNextSquad" ${state.phaseIdx < 3 && activated < deployed.length ? '' : 'disabled'}>Next squad</button>
        <button type="button" class="btn btn-xs sb-resume-attack" id="btnSbResumeAttack" hidden></button>
        <button type="button" class="btn btn-xs" data-sb-jump="sbRoster-${activeKey}">Squads</button>
        <button type="button" class="btn btn-xs" data-sb-jump="sbObjectives">Objectives</button>
        <button type="button" class="btn btn-xs" data-sb-jump="sbSupply-${activeKey}">Supply</button>
        <button type="button" class="btn btn-xs" data-sb-jump="sbTimelineHeading">Timeline</button>
        ${gameNightMode ? '<button type="button" class="btn btn-xs" id="btnSbExitGameNight">Exit Game Night</button>' : ''}
      </div>`}
    </section>`;
  }

  function latestAttackCard(attack, receipt, notice = '') {
    if (!attack) return '';
    const previous = attack.previous;
    const correction = previous ? [
      previous.damage !== attack.damage ? `Damage ${previous.damage} → ${attack.damage}` : '',
      previous.kills !== attack.kills ? `Models lost ${previous.kills} → ${attack.kills}` : '',
    ].filter(Boolean).join(' · ') : '';
    const activation = attackActivationTarget(receipt);
    return `<section class="card sb-latest-attack" id="sbLatestAttack" aria-labelledby="sbLatestAttackHeading" tabindex="-1">
      <div class="sb-latest-attack-result">
        <h3 id="sbLatestAttackHeading">Latest attack</h3>
        <div><strong>${attack.attacker ? `${esc(attack.attacker)} · ` : ''}${esc(attack.weapon)} → ${esc(attack.defender)}</strong></div>
        <div>${esc(attack.damage)} damage · ${esc(attack.kills)} ${attack.kills === 1 ? 'model' : 'models'} lost
          ${receipt ? ` · Supply ${esc(receipt.entry.supplyBefore)} → ${esc(receipt.entry.supplyAfter)}` : ''}</div>
        ${previous ? `<div class="sb-attack-correction">Corrected${correction ? ` · ${esc(correction)}` : ''}</div>` : ''}
        ${attack.passedTo ? `<div>Passed to ${esc(attack.passedTo)}</div>` : ''}
        ${notice}
      </div>
      ${receipt ? `<div class="inline-controls sb-latest-attack-actions" aria-label="Latest attack actions">
        <button type="button" class="btn btn-sm" id="btnSbCorrectLatest" data-sb-correct="${esc(receipt.id)}" data-sb-quick-correct>Correct roll</button>
        <button type="button" class="btn btn-sm" id="btnSbUndoAttack" data-sb-undo-attack="${esc(receipt.id)}">Undo attack</button>
        ${activation && activation.activatedFor !== activationPhase() ? `<button type="button" class="btn btn-sm btn-primary" data-sb-activate-attack="${esc(receipt.id)}">Mark squad activated</button>` : ''}
        ${activation?.activatedFor === activationPhase() ? '<span class="tag-pill">Squad activated</span>' : ''}
      </div>` : ''}
    </section>`;
  }

  function viewerAttack() {
    const undone = state.undoneAttack;
    const detail = undone ? `${esc(undone.weapon)} → ${esc(undone.defender)}` : '';
    if (state.latestAttack) {
      return latestAttackCard(state.latestAttack, null, undone
        ? `<div class="sb-attack-correction">Attack undone · ${detail}</div>` : '');
    }
    return undone ? `<section class="card sb-latest-attack" aria-label="Attack undone">
      <div class="sb-latest-attack-result">
        <h3>Attack undone</h3>
        <div>${detail}</div>
      </div>
    </section>` : '';
  }

  function viewerRecentAttacks() {
    const featured = state.latestAttack?.id || state.undoneAttack?.id;
    const attacks = state.recentAttacks.filter((row) => row?.id && row.id !== featured).slice(0, 2);
    if (!attacks.length) return '';
    return `<details class="card sb-viewer-recent" id="sbViewerRecent" ${viewerRecentOpen ? 'open' : ''}>
      <summary id="sbViewerRecentToggle">Recent attacks</summary>
      <ul>${attacks.map((attack) => `<li>
        <strong>${esc(attack.weapon)} → ${esc(attack.defender)}</strong>
        <span>${attack.undone ? 'Undone' : `${esc(attack.damage)} damage · ${esc(attack.kills)} lost${attack.previous ? ' · Corrected' : ''}`}</span>
      </li>`).join('')}</ul>
    </details>`;
  }

  function rememberViewerRecent(open) {
    viewerRecentOpen = open;
    try {
      if (open && syncSession) sessionStorage.setItem(VIEWER_RECENT_KEY, syncSession.roomCode);
      else sessionStorage.removeItem(VIEWER_RECENT_KEY);
    } catch { /* The current view can still open its recent attacks. */ }
  }

  function largeViewerScore() {
    const active = (state.activeSide || state.firstPlayer).toLowerCase();
    const side = (key) => `<div class="sb-large-team" ${key === active ? 'data-active-side' : ''}>
      <strong>${esc(state[key].name)}</strong>
      <span id="sbClock${key.toUpperCase()}" data-sb-viewer-clock="${key.toUpperCase()}"
        ${syncSession.viewerIsCurrent() && state.activeClock === key.toUpperCase() ? 'data-running' : ''}>${formatClock(state[key].clockSec)}</span>
    </div>`;
    const squad = state.activeSquad;
    return `<section class="card sb-large-score" id="sbMatchNow" aria-label="Match at a glance" tabindex="-1">
      <div class="sb-large-score-meta">
        <strong>Round ${esc(state.round)}/${esc(state.maxRounds)} · ${esc((PHASES[state.phaseIdx] || PHASES[0]).slice(3))}</strong>
        <span class="sb-sync-note" data-sb-sync-status ${syncSession.viewerIsCurrent() ? '' : 'data-sb-stale'} role="status">${esc(roomFeedback())}</span>
      </div>
      <div class="sb-large-score-line">
        ${side('p1')}
        <strong class="sb-large-score-value" aria-label="Victory points ${esc(state.p1.vp)} to ${esc(state.p2.vp)}">${esc(state.p1.vp)}–${esc(state.p2.vp)}</strong>
        ${side('p2')}
      </div>
      <div class="sb-viewer-active">Active side <strong>${active.toUpperCase()}</strong>
        ${squad ? ` · ${squad.activated ? 'Last activated' : 'Attacking squad'} <strong>${esc(squad.name)}${squad.position ? ` · squad ${esc(squad.position)}` : ''}</strong>` : ''}
      </div>
    </section>`;
  }

  function viewerIsExpanded() {
    return viewerExpanded || document.fullscreenElement === container;
  }

  function renderWakeStatus() {
    const button = container?.querySelector('#btnSbWakeLock');
    if (button) button.setAttribute('aria-pressed', String(wakeRequested));
    const status = container?.querySelector('[data-sb-wake-status]');
    if (status) {
      status.textContent = wakeStatus;
      status.hidden = !wakeStatus;
    }
  }

  function stopViewerWakeLock() {
    wakeRequested = false;
    wakeStatus = '';
    const lock = wakeLock;
    wakeLock = null;
    lock?.release().catch(() => {});
    renderWakeStatus();
  }

  async function keepViewerAwake() {
    if (!wakeRequested || wakeLock || wakePending || document.visibilityState !== 'visible') return;
    wakePending = true;
    try {
      const lock = await navigator.wakeLock.request('screen');
      if (!wakeRequested || roomRole !== 'viewer' || !viewerIsExpanded()) {
        await lock.release();
        return;
      }
      wakeLock = lock;
      wakeStatus = 'Screen will stay awake';
      lock.addEventListener('release', () => {
        if (wakeLock !== lock) return;
        wakeLock = null;
        wakeStatus = wakeRequested ? 'Screen awake paused' : '';
        renderWakeStatus();
      }, { once: true });
    } catch {
      if (wakeRequested) {
        wakeRequested = false;
        wakeStatus = 'Screen awake unavailable';
      }
    } finally {
      wakePending = false;
      renderWakeStatus();
    }
  }

  function rememberViewerFullscreen(expanded) {
    try {
      if (expanded && syncSession) sessionStorage.setItem(VIEWER_FULLSCREEN_KEY, syncSession.roomCode);
      else sessionStorage.removeItem(VIEWER_FULLSCREEN_KEY);
    } catch { /* The current view still works. */ }
  }

  function revealViewerSection(section) {
    if (!section) return;
    const edge = container.querySelector('.sb-viewer-toolbar').getBoundingClientRect().bottom + 8;
    const box = section.getBoundingClientRect();
    if (box.top < edge || box.bottom > container.getBoundingClientRect().bottom - 8) {
      container.scrollTop += box.top - edge;
    }
  }

  async function toggleViewerFullscreen() {
    if (document.fullscreenElement === container) {
      await document.exitFullscreen();
      return;
    }
    if (!viewerExpanded && document.fullscreenEnabled && container.requestFullscreen) {
      try {
        await container.requestFullscreen();
        return;
      } catch { /* Use the expanded view when browser fullscreen is unavailable. */ }
    }
    if (roomRole !== 'viewer') return;
    viewerExpanded = !viewerExpanded;
    if (!viewerExpanded) stopViewerWakeLock();
    viewerDetails = false;
    container.classList.toggle('sb-viewer-expanded', viewerExpanded);
    rememberViewerFullscreen(viewerExpanded);
    render();
  }

  function renderViewer() {
    const expanded = viewerIsExpanded();
    const large = viewerLarge || expanded;
    return `
      <div class="card sb-viewer-toolbar">
        <div class="card-head">
          <h2 class="card-title">Read-only Live match · ${esc(syncSession?.roomCode)}</h2>
          <div class="inline-controls">
            ${expanded ? `<button type="button" class="btn btn-sm" id="btnSbViewerDetails" aria-expanded="${viewerDetails}" aria-controls="sbViewerDetails">${viewerDetails ? 'Hide timeline' : 'Show timeline'}</button>`
              : `<button type="button" class="btn btn-sm ${viewerLarge ? 'btn-primary' : ''}" id="btnSbLargeViewer" aria-pressed="${viewerLarge}">Large text</button>`}
            ${viewerReady || expanded ? `<button type="button" class="btn btn-sm" id="btnSbFullscreen">${expanded ? 'Exit fullscreen' : 'Fullscreen'}</button>` : ''}
            ${expanded && viewerCatchup.length ? '<button type="button" class="btn btn-sm btn-primary" id="btnSbJumpCatchup" aria-controls="sbViewerCatchup">Catch-up</button>' : ''}
            ${expanded && navigator.wakeLock ? `<button type="button" class="btn btn-sm" id="btnSbWakeLock" aria-pressed="${wakeRequested}">Keep screen awake</button>` : ''}
            ${expanded ? '' : '<button type="button" class="btn btn-sm" id="btnSbLeaveViewer">Leave viewer</button>'}
          </div>
        </div>
        <p class="sb-viewer-wake-status sb-sync-note" data-sb-wake-status role="status" ${wakeStatus ? '' : 'hidden'}>${esc(wakeStatus)}</p>
        ${expanded && viewerDetails && viewerReady ? `<p class="sb-viewer-timeline-status sb-sync-note" data-sb-sync-status
          ${syncSession.viewerIsCurrent() ? '' : 'data-sb-stale'} aria-hidden="true">${esc(roomFeedback())}</p>` : ''}
        ${viewerReady ? '' : `<p class="card-body" data-sb-sync-status role="status">${esc(roomFeedback())}</p>`}
      </div>
      ${viewerReady ? `
        <div class="sb-spectator${large ? ' sb-spectator-large' : ''}">
        <div class="sb-viewer-overview">
          ${large ? largeViewerScore() : matchNow(true)}
          ${viewerAttack()}
          ${expanded ? viewerRecentAttacks() : ''}
        </div>
        ${viewerCatchup.length ? `<section class="card sb-viewer-catchup" id="sbViewerCatchup" aria-label="While you were away" tabindex="-1">
          <div role="status"><strong>While you were away</strong><div>${viewerCatchup.map(esc).join(' · ')}</div></div>
          <button class="btn btn-sm" id="btnSbDismissCatchup" type="button">Dismiss</button>
        </section>` : ''}
        <div class="sb-viewer-layout" id="sbViewerDetails" ${expanded && !viewerDetails ? 'hidden' : ''}>
          <div class="sb-viewer-summary">
            <div class="sb-players-grid sb-viewer-players">${['p1', 'p2'].map((key) => {
              const player = state[key];
              return `<section class="card">
                <div class="card-head"><h3 class="card-title">${key.toUpperCase()} · ${esc(player.name)}</h3></div>
                <div class="card-body">
                  <p class="sb-viewer-score">${large ? '' : `<strong>${esc(player.vp)} VP</strong>`} <span>Supply ${getTeamSupply(state, key)}</span>
                    ${large ? '' : `<span class="sb-viewer-clock" id="sbClock${key.toUpperCase()}">${formatClock(player.clockSec)}</span>`}</p>
                  <ul class="sb-viewer-squads">${player.rosterUnits.filter((row) => row.status === 'deployed').map((row) =>
                    `<li>${esc(row.name)} · ${row.modelsAlive}/${row.modelsMax}${row.activatedFor === activationPhase() ? ' · Activated' : ''}</li>`).join('')}</ul>
                </div>
              </section>`;
            }).join('')}</div>
            <section class="card">
              <div class="card-head"><h3 class="card-title">Objectives</h3></div>
              <div class="card-body sb-viewer-markers">${state.markers.map((marker) => `<span>${esc(marker.label)} · ${esc(marker.owner)}</span>`).join('')}</div>
            </section>
          </div>
          <section class="card" id="sbViewerTimelineCard">
            <div class="card-head">
              <h3 class="card-title" id="sbViewerTimelineHeading">Match timeline</h3>
              ${state.timeline.length ? '<button type="button" class="btn btn-sm" id="btnSbViewerLatest">Jump to latest</button>' : ''}
            </div>
            <div class="card-body sb-timeline-list" id="sbViewerTimeline" role="region" aria-labelledby="sbViewerTimelineHeading" tabindex="0">
              ${state.timeline.map((event) => `<div class="sb-tl-row" data-event="${esc(event.rollId || JSON.stringify([event.round, event.phase, event.score, event.text]))}">
                <span>Rd ${event.round} · ${esc(event.score)}</span><span>${esc(event.text)}</span>
              </div>`).join('')}
            </div>
          </section>
        </div></div>` : ''}
    `;
  }

  function renderMatchTab() {
    const is2v2 = state.mode === '2v2';
    const pool = getEffectiveSupplyPool(state);
    const poolLabel = pool === Infinity ? '∞ (Final Round Unlimited)' : (is2v2 ? `${pool} (2× Team Pool)` : String(pool));
    const teamAlphaSup = state.p1.supplyOnBoard + (is2v2 ? (Number(state.p3.supplyOnBoard) || 0) : 0);
    const teamBravoSup = state.p2.supplyOnBoard + (is2v2 ? (Number(state.p4.supplyOnBoard) || 0) : 0);
    const p1Avail = pool === Infinity ? '∞' : Math.max(0, pool - teamAlphaSup);
    const p2Avail = pool === Infinity ? '∞' : Math.max(0, pool - teamBravoSup);
    const canFirstPass = state.phaseIdx === 0 || state.phaseIdx === 1;
    const latest = attackReceipt();
    const mvpCandidates = (state.p1.rosterUnits && state.p1.rosterUnits.length)
      ? state.p1.rosterUnits.map((u) => u.name)
      : ((root.SCTMG_UNITS && root.SCTMG_UNITS.OFFICIAL_UNITS) || [])
          .filter((u) => u.faction === state.p1.faction)
          .slice(0, 14)
          .map((u) => u.name);
    const selectedMvp = state.mvpUnit || mvpCandidates[0] || '';

    const renderPlayer = (key, tag) => {
      const p = state[key];
      const partnerKey = tag === 'P1' ? 'p3' : 'p4';
      const canStartAttack = tag === state.activeSide && state[tag === 'P1' ? 'p2' : 'p1'].rosterUnits
        .some((row) => row.status === 'deployed' && row.modelsAlive > 0);
      const partner = state[partnerKey];
      const teamLabel = tag === 'P1' ? 'Team Alpha' : 'Team Bravo';
      const teamSupply = tag === 'P1' ? teamAlphaSup : teamBravoSup;
      const avail = tag === 'P1' ? p1Avail : p2Avail;
      return `
        <div class="sb-player-card faction-border-${p.faction.toLowerCase()}">
          ${is2v2 ? `
            <div class="sb-team-banner">
              <strong>👥 ${teamLabel} (${esc(p.faction)} + ${esc(partner.faction)})</strong>
              <span class="tag-pill ${pool !== Infinity && teamSupply > pool ? 'txt-danger' : ''}">Team Supply: <strong>${teamSupply}/${pool === Infinity ? '∞' : pool}</strong></span>
            </div>` : ''}
          <div class="sb-player-head">
            <input type="text" class="input-sm sb-name-inp" data-sb-field="${key}.name" value="${esc(p.name)}" aria-label="${tag} name" />
            <select class="input-sm" data-sb-field="${key}.faction" aria-label="${tag} faction">
              ${['Terran', 'Zerg', 'Protoss'].map((f) => `<option value="${f}" ${p.faction === f ? 'selected' : ''}>${f}</option>`).join('')}
            </select>
            ${state.firstPlayer === tag ? `<span class="unique-pill">⭐ ${is2v2 ? `${teamLabel.toUpperCase()} 1ST` : 'FIRST PLAYER'}</span>` : `<button type="button" class="btn btn-xs" data-sb-first="${tag}">Take 1st</button>`}
            ${canFirstPass ? `<button type="button" class="btn btn-xs" data-sb-pass="${tag}" title="Official First-to-Pass rule: first side to Pass in Phase 1 or 2 claims First Player Marker for next Phase!">🏳️ Pass 1st</button>` : ''}
          </div>

          <div class="sb-big-counters">
            <div class="sb-counter">
              <span>🏆 ${is2v2 ? `${teamLabel} Shared VP` : 'Victory Points'}</span>
              <div class="sb-step-row">
                <button type="button" class="btn btn-sm" data-sb-delta="${key}.vp|-1" aria-label="Subtract a victory point for ${tag}">−</button>
                <strong class="sb-val-big">${p.vp}</strong>
                <button type="button" class="btn btn-sm btn-primary" data-sb-delta="${key}.vp|1" aria-label="Add a victory point for ${tag}">+</button>
              </div>
            </div>
            <div class="sb-counter">
              <span>⚡ ${RES_LABELS[p.faction] || 'Resource'}</span>
              <div class="sb-step-row">
                <button type="button" class="btn btn-sm" data-sb-delta="${key}.resource|-1" aria-label="Subtract a resource for ${tag}">−</button>
                <strong class="sb-val-big">${p.resource}</strong>
                <button type="button" class="btn btn-sm btn-primary" data-sb-delta="${key}.resource|1" aria-label="Add a resource for ${tag}">+</button>
              </div>
            </div>
            <div id="sbSupply-${key}" tabindex="-1" class="sb-counter ${pool !== Infinity && teamSupply > pool ? 'sb-over-supply' : ''}">
              <span>📦 ${is2v2 ? `${tag} Supply` : 'Supply On Board'} (${is2v2 ? 'Team' : 'Avail'}: <b>${avail}</b>)${pool !== Infinity && teamSupply > pool ? ' <strong class="txt-danger">OVER!</strong>' : ''}</span>
              <div class="sb-step-row">
                <button type="button" class="btn btn-sm" data-sb-delta="${key}.supplyOnBoard|-1" aria-label="Subtract a supply on board for ${tag}">−</button>
                <strong class="sb-val-big">${p.supplyOnBoard}</strong>
                <button type="button" class="btn btn-sm btn-primary" data-sb-delta="${key}.supplyOnBoard|1" aria-label="Add a supply on board for ${tag}">+</button>
              </div>
            </div>
          </div>

          ${is2v2 ? `
            <div class="sb-team-partner-box faction-border-${partner.faction.toLowerCase()}">
              <div class="sb-player-head" style="margin-bottom:8px;">
                <span class="tag-pill">🤝 Ally (${partnerKey.toUpperCase()})</span>
                <input type="text" class="input-sm sb-name-inp" data-sb-field="${partnerKey}.name" value="${esc(partner.name)}" />
                <select class="input-sm" data-sb-field="${partnerKey}.faction">
                  ${['Terran', 'Zerg', 'Protoss'].map((f) => `<option value="${f}" ${partner.faction === f ? 'selected' : ''}>${f}</option>`).join('')}
                </select>
              </div>
              <div class="sb-partner-counters">
                <div class="sb-counter">
                  <span>⚡ ${RES_LABELS[partner.faction] || 'Resource'}</span>
                  <div class="sb-step-row">
                    <button type="button" class="btn btn-xs" data-sb-delta="${partnerKey}.resource|-1">−</button>
                    <strong>${partner.resource}</strong>
                    <button type="button" class="btn btn-xs btn-primary" data-sb-delta="${partnerKey}.resource|1">+</button>
                  </div>
                </div>
                <div class="sb-counter">
                  <span>📦 ${esc(partner.name)} Supply</span>
                  <div class="sb-step-row">
                    <button type="button" class="btn btn-xs" data-sb-delta="${partnerKey}.supplyOnBoard|-1">−</button>
                    <strong>${partner.supplyOnBoard}</strong>
                    <button type="button" class="btn btn-xs btn-primary" data-sb-delta="${partnerKey}.supplyOnBoard|1">+</button>
                  </div>
                </div>
              </div>
            </div>` : ''}

          <div class="sb-clock-row">
            <span class="sb-clock-readout ${state.activeClock === tag ? 'clock-running' : ''}" id="sbClock${tag}">⏱️ ${formatClock(p.clockSec)}</span>
            <div class="inline-controls">
              <button type="button" class="btn btn-xs" data-sb-load-army="${key}" title="Pull your active Army Builder force &amp; Faction/Tactical Cards into Reserves so Deploy, Cards &amp; Casualties auto-track!">📥 Load Army &amp; Cards</button>
              <button type="button" class="btn btn-xs ${state.activeClock === tag ? 'btn-primary' : ''}" data-sb-clock="${tag}">${state.activeClock === tag ? '⏸ Pause' : '▶ Start Clock'}</button>
            </div>
          </div>

          <!-- LIVE GAME-NIGHT CARD HAND (READY <-> EXHAUSTED, AUTO-REFRESHES ON NEXT ROUND) -->
          <div class="sb-cards-hand">
            <div class="sb-roster-deck-head">
              <strong>🃏 Active Card Hand (${(p.cards || []).filter((c) => !c.exhausted).length}/${(p.cards || []).length} Ready)</strong>
              <div class="inline-controls">
                ${!(p.cards && p.cards.length) ? `<button type="button" class="btn btn-xs" data-sb-load-fac-cards="${key}" title="Load default ${esc(p.faction)} Faction + 2 starter Tactical Cards">+ Starter Hand</button>` : `<button type="button" class="btn btn-xs" data-sb-refresh-cards="${key}" title="Refresh all exhausted cards to Ready">↺ Refresh</button><button type="button" class="btn btn-xs" data-sb-clear-cards="${key}" title="Clear card hand">✕</button>`}
              </div>
            </div>
            ${(p.cards && p.cards.length) ? `
              <div class="sb-card-chips">
                ${p.cards.map((c, idx) => `
                  <button type="button" class="sb-card-chip ${c.exhausted ? 'sb-card-exhausted' : 'sb-card-ready'}" data-sb-toggle-card="${key}|${idx}" title="${esc(c.summary || 'Tap to flip Ready ↔ Exhausted')}">
                    <span>${c.exhausted ? '🔴' : (c.isFactionCard ? '👑' : '🟢')} ${esc(c.name)}</span>
                    <small>${c.exhausted ? 'EXHAUSTED' : 'READY'}</small>
                  </button>
                `).join('')}
              </div>` : `<div class="muted" style="font-size:11px;">Tap <strong>📥 Load Army &amp; Cards</strong> or <strong>+ Starter Hand</strong> to track Ready ↔ Exhausted Faction &amp; Tactical Cards (auto-refreshes each Round!).</div>`}
          </div>

          ${(p.rosterUnits && p.rosterUnits.length) ? `
            <div class="sb-roster-deck" id="sbRoster-${key}" tabindex="-1">
              <div class="sb-roster-deck-head">
                <strong>🚀 Forces Tracker &amp; Status Tokens (Auto-Dynamic Supply)</strong>
                <button type="button" class="btn btn-xs" data-sb-clear-roster="${key}" title="Clear loaded roster">✕</button>
              </div>
              <div class="sb-roster-list" data-sb-roster="${key}">
                ${p.rosterUnits.map((ru) => {
                  const def = findUnitDef(ru.unitId);
                  const spr = (def && root.SCTMG_MODELS) ? root.SCTMG_MODELS.getSpritePath(def) : '';
                  const baseStr = (def && root.SCTMG_MODELS) ? root.SCTMG_MODELS.getBaseSize(def) : '';
                  const curSup = def && root.SCTMG_ENGINE ? root.SCTMG_ENGINE.getCurrentSupply(def, ru.modelsAlive) : 1;
                  const stMap = ru.statuses || defaultUnitStatuses();
                  const hasShield = def && def.stats && Number(def.stats.shield) > 0;
                  const isZerg = p.faction === 'Zerg' || (def && def.faction === 'Zerg');
                  return `
                    <div class="sb-unit-row sb-st-${ru.status}">
                      ${spr ? `<img src="${esc(spr)}" alt="${esc(ru.name)}" class="sb-unit-spr" />` : ''}
                      <div class="sb-unit-info">
                        <strong>${esc(ru.name)}</strong> ${baseStr ? `<span class="base-size-pill">⭕ ${esc(baseStr)}</span>` : ''}
                        <div class="muted" style="font-size:11px;">
                          ${ru.status === 'reserves' ? `📦 In Reserves (${curSup} Sup)` : (ru.status === 'destroyed' ? '☠️ Destroyed (0 Sup)' : `⚔️ On Board · <strong>${curSup} Sup</strong>`)}
                          ${ru.status === 'deployed' && ru.tableDamageMarker > 0 ? ` · ${esc(ru.tableDamageMarker)} ${hasShield && !stMap.shieldBroken ? 'shield' : 'hull'} damage marked` : ''}
                        </div>
                        ${ru.status === 'deployed' ? `
                          <div class="sb-status-tokens">
                            <button type="button" class="sb-tok-btn ${ru.activatedFor === activationPhase() ? 'active' : ''}"
                              aria-pressed="${ru.activatedFor === activationPhase()}" data-sb-activated="${key}|${esc(ru.uid)}"
                              aria-label="Toggle activation for ${esc(ru.name)}">${ru.activatedFor === activationPhase() ? 'Activated' : 'Mark activated'}</button>
                            ${STATUS_DEFS.filter((sd) => {
                              if (sd.key === 'shieldBroken' && !hasShield) return false;
                              if ((sd.key === 'burrowed' || sd.key === 'onCreep') && !isZerg) return false;
                              return true;
                            }).map((sd) => `
                              <button type="button" class="sb-tok-btn ${stMap[sd.key] ? 'active' : ''}" data-sb-status="${key}|${esc(ru.uid)}|${sd.key}" title="${esc(sd.title)}">${sd.icon} ${sd.label}</button>
                            `).join('')}
                          </div>` : ''}
                      </div>
                      <div class="inline-controls">
                        ${ru.status === 'reserves' ? `<button type="button" class="btn btn-xs btn-primary" data-sb-deploy="${key}|${esc(ru.uid)}">🚀 Deploy</button>` : `
                          <button type="button" class="btn btn-xs" data-sb-casualty="${key}|${esc(ru.uid)}|-1" title="Remove 1 slain model (auto-updates Dynamic Supply!)">−1m</button>
                          <strong style="font-family:var(--font-mono);font-size:12px;">${ru.modelsAlive}/${ru.modelsMax}</strong>
                          <button type="button" class="btn btn-xs" data-sb-casualty="${key}|${esc(ru.uid)}|1">+</button>
                          <button type="button" class="btn btn-xs" data-sb-recall="${key}|${esc(ru.uid)}" title="Return to Reserves">↩</button>
                          ${ru.status === 'deployed' && canStartAttack
                            ? `<button type="button" class="btn btn-xs btn-primary" data-sb-start-from="${key}|${esc(ru.uid)}">Attack from squad</button>` : ''}
                          ${ru.status === 'deployed' ? `<button type="button" class="btn btn-xs btn-primary" data-sb-attack="${key}|${esc(ru.uid)}">Resolve attack</button>` : ''}
                          ${ru.status === 'deployed' && callbacks.onTableTarget ? `<button type="button" class="btn btn-xs" data-sb-table="${key}|${esc(ru.uid)}">Roll against squad</button>` : ''}
                        `}
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>
            </div>` : ''}
        </div>
      `;
    };

    const joinUrl = syncSession && typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?v=scoreboard&watch=1&room=${encodeURIComponent(syncSession.roomCode)}`
      : '';

    return `
      ${matchNow()}
      ${latestAttackCard(publicAttack(latest), latest)}
      <div class="card sb-top-card">
        <div class="sb-round-bar">
          <div>
            <strong>Round ${state.round} / ${state.maxRounds}</strong> · Supply Pool: <strong class="txt-accent">${poolLabel}</strong>
            <div class="muted" style="font-size:12px;">Mission: <strong>${esc(state.missionName)}</strong> · Deployment: <strong>${esc(state.deploymentName)}</strong></div>
          </div>
          <div class="tab-strip">
            ${PHASES.map((ph, idx) => `<button type="button" class="tab-btn ${state.phaseIdx === idx ? 'active' : ''}" data-sb-phase="${idx}">${ph}</button>`).join('')}
          </div>
          <div class="tab-strip" title="Switch between standard 1v1 duels and 4-player 2v2 Team Battles (shared Team VP &amp; 2× Team Supply Pool)">
            <button type="button" class="tab-btn ${!is2v2 ? 'active' : ''}" data-sb-mode="1v1">⚔️ 1v1</button>
            <button type="button" class="tab-btn ${is2v2 ? 'active' : ''}" data-sb-mode="2v2">👥 2v2 Teams</button>
          </div>
          <div class="inline-controls">
            <button type="button" id="btnSbFullscreen" class="btn btn-sm ${gameNightMode ? 'btn-primary' : ''}" title="Toggle oversized Game-Night Fullscreen touch layout for tablets &amp; phones beside the tabletop!">${gameNightMode ? '✕ Exit Game Night' : '🖥️ Game-Night Mode'}</button>
            <button type="button" id="btnSbVoiceCues" class="btn btn-sm ${voiceCues ? 'btn-primary' : ''}" title="Speak StarCraft phase changes, Supply Limit warnings, Final Round Unlimited Supply &amp; 10m/5m/1m clock callouts!">🎙️ Cues: ${voiceCues ? 'ON' : 'OFF'}</button>
            <label class="chk-inline sb-clock-handoff"><input type="checkbox" id="sbClockHandoff" ${state.clockHandoff ? 'checked' : ''}> Switch running clock on pass</label>
            <button type="button" id="btnSbNextRound" class="btn btn-sm btn-primary">Next Round →</button>
            <button type="button" id="btnSbRollMatch" class="btn btn-sm">🎲 Roll Match</button>
            <button type="button" id="btnSbUndo" class="btn btn-sm" ${undoStack.length ? '' : 'disabled'}>↶ Undo</button>
            <select id="sbMvpSelect" class="input-sm" title="Tag your MVP unit before logging the battle report" aria-label="Match MVP Unit">
              <option value="">⭐ MVP Unit...</option>
              ${mvpCandidates.map((nm) => `<option value="${esc(nm)}" ${selectedMvp === nm ? 'selected' : ''}>⭐ ${esc(nm)}</option>`).join('')}
            </select>
            <button type="button" id="btnSbFinishMatch" class="btn btn-sm">📝 Log Battle Report</button>
            <button type="button" id="btnSbExportPng" class="btn btn-sm" title="Download a shareable 1200×675 Battle Report Card PNG with score, markers &amp; timeline!">🖼️ Report PNG</button>
            <button type="button" id="btnSbCopyRecap" class="btn btn-sm" title="Copy formatted Discord/Reddit Markdown Battle Report with Turn-by-Turn Timeline!">📋 Recap</button>
            <button type="button" id="btnSbReset" class="btn btn-sm">↺ Reset</button>
          </div>
        </div>
        <div class="sb-phase-guide-strip">🧭 <strong>Official Step Guide:</strong> ${esc(PHASE_GUIDANCE[state.phaseIdx] || PHASE_GUIDANCE[0])}</div>
        <div class="sb-beginner-reminders">
          <span>🌱 <strong>First-Game Reminders:</strong></span>
          <span>• All units start OFF the table in Reserves</span>
          <span>• Tap <strong>📥 Load Army</strong> → <strong>🚀 Deploy</strong> → <strong>−1m</strong> to auto-track Dynamic Supply</span>
          <span>• 1st to Pass in Phase 1/2 takes 1st Player next phase</span>
          <span>• Objectives stay Sticky on ties (Final Round = ∞ Supply!)</span>
        </div>
      </div>

      <div class="sb-players-grid" id="sbPlayers" tabindex="-1">
        ${renderPlayer('p1', 'P1')}
        ${renderPlayer('p2', 'P2')}
      </div>

      <!-- STICKY MISSION MARKERS & HIDDEN SIMULTANEOUS ROSTER PRIORITY -->
      <div class="ab-two-col" style="margin-top:14px;">
        <div class="card" id="sbObjectives" tabindex="-1">
          <div class="card-head"><h3 class="card-title">🎯 Sticky Mission Markers (Control within 3" by Supply)</h3></div>
          <div class="card-body">
            <div class="markers-row">
              ${state.markers.map((mk) => {
                const ownerDisplay = is2v2
                  ? (mk.owner === 'P1' ? 'Team Alpha' : (mk.owner === 'P2' ? 'Team Bravo' : 'Neutral'))
                  : mk.owner;
                return `
                  <button type="button" class="marker-btn owner-${mk.owner.toLowerCase()}" data-sb-marker="${mk.id}">
                    <strong>${esc(mk.label)}</strong>
                    <span>${esc(ownerDisplay)}</span>
                  </button>
                `;
              }).join('')}
            </div>
            <p class="muted" style="font-size:11.5px;margin-bottom:0;">Click any Mission Marker to cycle Sticky Control: <strong>${is2v2 ? 'Neutral → Team Alpha → Team Bravo' : 'Neutral → P1 → P2'}</strong> (ties never transfer control per Part 8.9.1).</p>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <h3 class="card-title">📡 Live Phone-to-Phone Sync &amp; Organised Play Priority</h3>
            <span class="tag-pill" data-sb-relay>${esc(syncSession?.connectionStatus() || 'local')}</span>
          </div>
          <div class="card-body">
            <div class="inline-controls" style="margin-bottom:10px;">
              ${syncSession ? '' : `<button type="button" id="btnSbCreateRoom" class="btn btn-sm btn-primary">📡 Host Live Room</button>
              <input type="text" id="sbJoinInput" class="input-sm" aria-label="Room code" placeholder="Room code (e.g. ABCD-12)" />
              <button type="button" id="btnSbJoinRoom" class="btn btn-sm">Join as viewer</button>`}
              <button type="button" id="btnSbOpenOverlay" class="btn btn-sm" title="Launch transparent / chroma-key broadcast HUD for OBS, Twitch &amp; YouTube Battle Reports">📺 OBS Overlay</button>
              ${syncSession ? '<button type="button" id="btnSbCopyOverlayUrl" class="btn btn-xs">📋 Overlay URL</button><button type="button" id="btnSbLeaveRoom" class="btn btn-xs btn-danger">Disconnect</button>' : ''}
            </div>
            ${syncSession && root.SCTMG_QR ? `
              <div class="sync-qr-box">
                <div class="qr-thumb">${root.SCTMG_QR.renderSvg(joinUrl, 110)}</div>
                <div>
                  <div><strong>Scorekeeper · Room <code id="sbLiveRoomCode">${esc(syncSession.roomCode)}</code></strong></div>
                  <p class="muted" data-sb-sync-status>${esc(roomFeedback())}</p>
                  <div class="inline-controls">
                    <input type="text" id="sbViewerLink" class="input-sm" aria-label="Read-only viewer link" readonly value="${esc(joinUrl)}">
                    <button type="button" id="btnSbCopyViewerLink" class="btn btn-xs">Copy viewer link</button>
                  </div>
                </div>
              </div>` : ''}

            <div class="priority-box" style="margin-top:10px;">
              <div style="font-weight:700;font-size:12.5px;margin-bottom:6px;">🕵️ Organised Play Priority Tiebreaker (Lowest Gas → Lowest Minerals)</div>
              <div class="inline-controls">
                <label class="tiny-lbl">P1 Gas <input type="number" class="input-xs" data-sb-field="p1.secretGas" value="${state.p1.secretGas}" /></label>
                <label class="tiny-lbl">P1 Min <input type="number" class="input-xs" data-sb-field="p1.secretMinerals" value="${state.p1.secretMinerals}" /></label>
                <label class="tiny-lbl">P2 Gas <input type="number" class="input-xs" data-sb-field="p2.secretGas" value="${state.p2.secretGas}" /></label>
                <label class="tiny-lbl">P2 Min <input type="number" class="input-xs" data-sb-field="p2.secretMinerals" value="${state.p2.secretMinerals}" /></label>
                <button type="button" id="btnSbResolvePriority" class="btn btn-xs btn-primary">⚖️ Resolve Priority</button>
              </div>
              ${state.priorityResult ? `<div class="priority-result">⭐ <strong>${esc(state.priorityResult.winner)}</strong> — ${esc(state.priorityResult.reason)}</div>` : ''}
            </div>
          </div>
        </div>
      </div>

      <!-- v5.0.0: TURN-BY-TURN MATCH TIMELINE -->
      <div class="card" style="margin-top:14px;">
        <div class="card-head">
          <h3 class="card-title" id="sbTimelineHeading" tabindex="-1">📜 Turn-by-Turn Match Timeline (${(state.timeline || []).length} events)</h3>
          ${(state.timeline && state.timeline.length) ? '<button type="button" id="btnSbClearTimeline" class="btn btn-xs">🧹 Clear Log</button>' : ''}
        </div>
        <div class="card-body">
          ${(state.timeline && state.timeline.length) ? `
            <div class="sb-timeline-list">
              ${state.timeline.map((ev) => `
                <div class="sb-tl-row"${ev.rollId ? ` id="sb-roll-${esc(ev.rollId)}" tabindex="-1"` : ''}>
                  <span class="tag-pill">Rd ${ev.round} · ${esc(ev.score)}</span>
                  <span${ev.rollId ? ` id="sb-roll-${esc(ev.rollId)}-label"` : ''}>${esc(ev.text)}</span>
                  ${ev.rollId && state.tableRollReceipts.some((row) => row.id === ev.rollId)
                    ? `<div class="sb-timeline-actions">
                        <button type="button" class="btn btn-xs" data-sb-correct="${esc(ev.rollId)}" aria-describedby="sb-roll-${esc(ev.rollId)}-label">Correct attack</button>
                        <button type="button" class="btn btn-xs" data-sb-attack-details="${esc(ev.rollId)}" aria-describedby="sb-roll-${esc(ev.rollId)}-label" hidden>Attack details</button>
                      </div>` : ''}
                </div>
              `).join('')}
            </div>` : '<p class="muted" style="margin:0;font-size:12px;">Events automatically log here as you score VP, flip Sticky Mission Markers, deploy squads, and advance Rounds — ready for your Battle Report PNG or Discord recap!</p>'}
        </div>
      </div>
    `;
  }

  function renderCommunityTab() {
    const comm = root.SCTMG_COMMUNITY || {};
    const ranks = comm.GLOBAL_RANKING || [];
    const logs = comm.UNN_CHANGELOGS || [];
    const diffs = comm.ERRATA_DIFF || [];
    return `
      <div class="ab-two-col">
        <div class="card">
          <div class="card-head">
            <h3 class="card-title">🌍 Official Global Ranking (sc.starcraft-tmg.com)</h3>
            <span class="muted">Synced ${esc(comm.LAST_UPDATED || '')}</span>
          </div>
          <div class="card-body table-scroll">
            <table class="audit-table">
              <thead><tr><th>#</th><th>Player</th><th>W-D-L</th><th>Skill</th><th>Season XP</th></tr></thead>
              <tbody>
                ${ranks.slice(0, 30).map((r, i) => `
                  <tr>
                    <td><strong>${i + 1}</strong></td>
                    <td>${esc(r.name)}</td>
                    <td>${r.wins}-${r.draws}-${r.losses}</td>
                    <td><strong>${r.skill != null ? `${r.skill}P` : '—'}</strong></td>
                    <td>${r.xp} XP</td>
                  </tr>
                `).join('') || '<tr><td colspan="5" class="muted">No ranking data loaded</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>

        <div class="card">
          <div class="card-head">
            <h3 class="card-title">📡 Universal News Network (UNN) &amp; Live Errata Feed</h3>
            <span class="tag-pill">Units v${comm.VERSIONS ? comm.VERSIONS.unitsVersion : '?'} · Cards v${comm.VERSIONS ? comm.VERSIONS.cardsVersion : '?'}</span>
          </div>
          <div class="card-body">
            ${diffs.length ? `
              <div class="errata-box">
                <strong>⚡ Auto-Detected Unit Balance Changes (${diffs.length})</strong>
                ${diffs.map((d) => `<div>• <strong>${esc(d.unitName)}</strong> (${esc(d.faction)}): ${esc(d.summary)}</div>`).join('')}
              </div>` : ''}
            <div class="unn-log-list">
              ${logs.slice(0, 25).map((lg) => `
                <div class="unn-item">
                  <div class="unn-item-head">
                    <strong>${esc(lg.targetName || lg.label || lg.action)}</strong>
                    <span class="muted">${esc((lg.timestamp || '').slice(0, 10))}</span>
                  </div>
                  ${lg.description ? `<div class="muted" style="font-size:12px;">${esc(lg.description)}</div>` : ''}
                </div>
              `).join('') || '<p class="muted">No changelog entries loaded.</p>'}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function computeCareerAnalytics(matchList) {
    const rawList = Array.isArray(matchList) ? matchList : history;
    const list = (rawList || []).filter((h) => h && typeof h === 'object');
    const total = list.length;
    const wins = list.filter((h) => h.result === 'Victory').length;
    const losses = list.filter((h) => h.result === 'Defeat').length;
    const draws = list.filter((h) => h.result === 'Draw').length;
    const winRatePct = total ? Math.round((wins / total) * 100) : 0;
    const avgVp = total ? +(list.reduce((a, h) => a + (Number(h.p1Vp) || 0), 0) / total).toFixed(1) : 0;
    const avgDiff = total ? +(list.reduce((a, h) => a + ((Number(h.p1Vp) || 0) - (Number(h.p2Vp) || 0)), 0) / total).toFixed(1) : 0;

    const byFaction = ['Terran', 'Zerg', 'Protoss'].map((fac) => {
      const sub = list.filter((h) => h.p1Faction === fac);
      const fw = sub.filter((h) => h.result === 'Victory').length;
      const fl = sub.filter((h) => h.result === 'Defeat').length;
      const fd = sub.filter((h) => h.result === 'Draw').length;
      return {
        faction: fac,
        games: sub.length,
        wins: fw,
        losses: fl,
        draws: fd,
        winRatePct: sub.length ? Math.round((fw / sub.length) * 100) : 0,
        avgVp: sub.length ? +(sub.reduce((a, h) => a + (Number(h.p1Vp) || 0), 0) / sub.length).toFixed(1) : 0,
      };
    });

    const mvpCounts = {};
    for (const h of list) {
      if (h.mvpUnit) mvpCounts[h.mvpUnit] = (mvpCounts[h.mvpUnit] || 0) + 1;
    }
    const topMvps = Object.entries(mvpCounts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5);

    return { total, wins, losses, draws, winRatePct, avgVp, avgDiff, byFaction, topMvps };
  }

  function renderHistoryTab() {
    const stats = computeCareerAnalytics(history);
    return `
      <div class="card">
        <div class="card-head">
          <h3 class="card-title">📈 Career Analytics &amp; Post-Game Battle Reports (${stats.total} Game${stats.total === 1 ? '' : 's'} · ${stats.winRatePct}% Win Rate)</h3>
          ${history.length ? '<button type="button" id="btnSbClearHistory" class="btn btn-xs">Clear History</button>' : ''}
        </div>
        <div class="card-body">
          ${!history.length ? '<p class="muted">No matches logged yet. Pick an optional <strong>⭐ MVP Unit</strong> and click <strong>📝 Log Battle Report</strong> on the Live Match tab after finishing a game!</p>' : `
            <div class="kpi-strip" style="margin-bottom:14px;">
              <div class="kpi-tile"><span>Record (W–L–D)</span><strong>${stats.wins}–${stats.losses}–${stats.draws}</strong></div>
              <div class="kpi-tile"><span>Win Rate</span><strong class="${stats.winRatePct >= 50 ? 'txt-good' : ''}">${stats.winRatePct}%</strong></div>
              <div class="kpi-tile"><span>Avg VP Scored</span><strong>${stats.avgVp} VP</strong></div>
              <div class="kpi-tile"><span>Avg VP Differential</span><strong class="${stats.avgDiff >= 0 ? 'txt-good' : 'txt-danger'}">${stats.avgDiff >= 0 ? '+' : ''}${stats.avgDiff}</strong></div>
              <div class="kpi-tile"><span>⭐ Career MVP</span><strong>${stats.topMvps[0] ? `${esc(stats.topMvps[0].name)} (${stats.topMvps[0].count}×)` : '—'}</strong></div>
            </div>

            <div class="sb-analytics-grid" style="margin-bottom:14px;">
              <div class="roster-mini-card">
                <div class="roster-sec-title" style="margin-top:0;">Faction Win-Rate Breakdown</div>
                ${stats.byFaction.map((f) => `
                  <div class="sb-fac-bar-row">
                    <span class="faction-pill faction-${f.faction.toLowerCase()}" style="min-width:68px;text-align:center;">${f.faction}</span>
                    <div class="funnel-track"><div class="funnel-fill" style="width:${f.games ? f.winRatePct : 0}%;background:${f.faction === 'Terran' ? '#38bdf8' : (f.faction === 'Zerg' ? '#c084fc' : '#facc15')}"></div></div>
                    <span class="muted" style="font-size:11.5px;min-width:130px;text-align:right;">${f.games ? `<strong>${f.winRatePct}%</strong> (${f.wins}W-${f.losses}L · ${f.avgVp} VP)` : '0 games'}</span>
                  </div>
                `).join('')}
              </div>
              <div class="roster-mini-card">
                <div class="roster-sec-title" style="margin-top:0;">⭐ Top MVP Units</div>
                ${stats.topMvps.length ? stats.topMvps.map((m, i) => `
                  <div style="display:flex;justify-content:space-between;font-size:12.5px;padding:3px 0;border-bottom:1px solid var(--border);">
                    <span>#${i + 1} <strong>${esc(m.name)}</strong></span>
                    <span class="tag-pill">${m.count} MVP${m.count === 1 ? '' : 's'}</span>
                  </div>
                `).join('') : '<p class="muted" style="font-size:12px;margin:4px 0;">Tag an MVP unit before clicking Log Battle Report to track your deadliest squad!</p>'}
              </div>
            </div>

            <div class="table-scroll">
              <table class="audit-table">
                <thead><tr><th>Date</th><th>Mission</th><th>Matchup</th><th>MVP</th><th>Score (VP)</th><th>Result</th><th>Share</th></tr></thead>
                <tbody>
                  ${history.map((h) => `
                    <tr>
                      <td>${esc(h.date)}</td>
                      <td>${esc(h.mission)}${h.mode === '2v2' ? ' <span class="tag-pill">2v2</span>' : ''}</td>
                      <td><strong>${esc(h.p1Faction)}${h.p3Faction ? `+${esc(h.p3Faction)}` : ''}</strong> · ${esc(h.p1Name)}${h.p3Name ? ` &amp; ${esc(h.p3Name)}` : ''} <span class="muted">vs</span> <strong>${esc(h.p2Faction)}${h.p4Faction ? `+${esc(h.p4Faction)}` : ''}</strong> · ${esc(h.p2Name)}${h.p4Name ? ` &amp; ${esc(h.p4Name)}` : ''}</td>
                      <td>${h.mvpUnit ? `<span class="tag-pill">⭐ ${esc(h.mvpUnit)}</span>` : '<span class="muted">—</span>'}</td>
                      <td><strong>${h.p1Vp} – ${h.p2Vp}</strong></td>
                      <td><span class="tag-pill">${esc(h.result)}</span></td>
                      <td><button type="button" class="btn btn-xs" data-sb-copy-report="${esc(h.id)}">📋 Copy</button></td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            </div>`}
        </div>
      </div>
    `;
  }

  function render() {
    if (!container) return;
    if (roomRole === 'viewer') {
      const recent = container.querySelector('#sbViewerRecent');
      if (recent && recent.open !== viewerRecentOpen) rememberViewerRecent(recent.open);
      const expandedScroll = container.scrollTop;
      const timeline = container.querySelector('#sbViewerTimeline');
      const scrollTop = timeline?.scrollTop || 0;
      const top = timeline?.getBoundingClientRect().top;
      const anchor = scrollTop && Array.from(timeline.children).find((row) => row.getBoundingClientRect().bottom > top);
      const anchorOffset = anchor && anchor.getBoundingClientRect().top - top;
      const focused = document.activeElement?.id;
      container.innerHTML = renderViewer();
      const updatedRecent = container.querySelector('#sbViewerRecent');
      updatedRecent?.addEventListener('toggle', () => {
        if (updatedRecent.isConnected && updatedRecent.open !== viewerRecentOpen) rememberViewerRecent(updatedRecent.open);
      });
      if (viewerIsExpanded()) container.scrollTop = expandedScroll;
      const updatedTimeline = container.querySelector('#sbViewerTimeline');
      if (updatedTimeline && scrollTop) {
        const row = anchor && Array.from(updatedTimeline.children).find((item) => item.dataset.event === anchor.dataset.event);
        updatedTimeline.scrollTop = row ? row.getBoundingClientRect().top - updatedTimeline.getBoundingClientRect().top - anchorOffset : scrollTop;
      }
      if (['btnSbLeaveViewer', 'btnSbLargeViewer', 'btnSbFullscreen', 'btnSbViewerDetails', 'btnSbViewerLatest', 'btnSbWakeLock',
        'btnSbJumpCatchup', 'btnSbDismissCatchup', 'sbViewerCatchup', 'sbViewerTimeline', 'sbViewerRecentToggle'].includes(focused)) {
        container.querySelector(`#${focused}`)?.focus({ preventScroll: true });
      }
      container.querySelector('#btnSbLargeViewer')?.addEventListener('click', () => {
        viewerLarge = !viewerLarge;
        try { localStorage.setItem(VIEWER_DISPLAY_KEY, viewerLarge ? '1' : '0'); } catch { /* The current view still works. */ }
        render();
        if (viewerLarge) container.scrollIntoView({ block: 'start', behavior: 'instant' });
      });
      container.querySelector('#btnSbFullscreen')?.addEventListener('click', toggleViewerFullscreen);
      container.querySelector('#btnSbWakeLock')?.addEventListener('click', () => {
        if (wakeRequested) stopViewerWakeLock();
        else {
          wakeRequested = true;
          renderWakeStatus();
          keepViewerAwake();
        }
      });
      container.querySelector('#btnSbDismissCatchup')?.addEventListener('click', () => {
        const expanded = viewerIsExpanded();
        clearViewerCatchup();
        if (expanded) viewerDetails = false;
        render();
        if (expanded) container.scrollTop = 0;
        container.querySelector(expanded ? '#btnSbViewerDetails' : '#sbMatchNow')?.focus({ preventScroll: true });
      });
      container.querySelector('#btnSbJumpCatchup')?.addEventListener('click', () => {
        const catchup = container.querySelector('#sbViewerCatchup');
        revealViewerSection(catchup);
        catchup?.focus({ preventScroll: true });
      });
      container.querySelector('#btnSbViewerDetails')?.addEventListener('click', () => {
        viewerDetails = !viewerDetails;
        render();
        if (viewerDetails) revealViewerSection(container.querySelector('#sbViewerTimelineCard .card-head'));
        else container.scrollTop = 0;
      });
      container.querySelector('#btnSbViewerLatest')?.addEventListener('click', () => {
        updatedTimeline.scrollTop = 0;
        updatedTimeline.focus({ preventScroll: true });
        if (viewerIsExpanded()) revealViewerSection(container.querySelector('#sbViewerTimelineCard .card-head'));
        else updatedTimeline.scrollIntoView({ block: 'nearest' });
      });
      container.querySelector('#btnSbLeaveViewer')?.addEventListener('click', () => {
        disconnectRoom();
        const url = new URL(window.location.href);
        url.searchParams.delete('room');
        url.searchParams.delete('watch');
        window.history.replaceState(null, '', url);
        render();
        notifyMatchChange();
      });
      return;
    }
    const rosterScroll = Array.from(container.querySelectorAll('[data-sb-roster]'), (list) => [list.dataset.sbRoster, list.scrollTop]);
    const timelineScroll = container.querySelector('.sb-timeline-list:not(#sbViewerTimeline)')?.scrollTop || 0;
    container.innerHTML = `
      <div class="card ab-header-bar">
        <div class="ab-subnav">
          <div class="tab-strip">
            <button type="button" class="tab-btn ${subTab === 'match' ? 'active' : ''}" data-sb-tab="match">🏆 Live Match Scoreboard</button>
            <button type="button" class="tab-btn ${subTab === 'tournament' ? 'active' : ''}" data-sb-tab="tournament">🏅 Swiss Tournament</button>
            <button type="button" class="tab-btn ${subTab === 'roller' ? 'active' : ''}" data-sb-tab="roller">🎲 Three-Pool Dice Tray</button>
            <button type="button" class="tab-btn ${subTab === 'community' ? 'active' : ''}" data-sb-tab="community">🌍 Global Ranking &amp; UNN Feed</button>
            <button type="button" class="tab-btn ${subTab === 'history' ? 'active' : ''}" data-sb-tab="history">📈 Battle Reports (${history.length})</button>
          </div>
          <span class="muted">StarCraft TMG Official 4-Phase Game Companion</span>
        </div>
      </div>
      ${subTab === 'match' ? renderMatchTab() : (
        subTab === 'tournament' ? '<div id="scTournamentHost"></div>' : (
          subTab === 'roller' ? '<div id="scFastRollerHost"></div>' : (
            subTab === 'community' ? renderCommunityTab() : renderHistoryTab()
          )))}
    `;

    bindEvents();
    for (const [key, top] of rosterScroll) {
      const list = container.querySelector(`[data-sb-roster="${key}"]`);
      if (list) list.scrollTop = top;
    }
    const timeline = container.querySelector('.sb-timeline-list');
    if (timeline && timelineScroll) timeline.scrollTop = timelineScroll;
    if (subTab === 'roller' && root.SCTMG_FAST_ROLLER) {
      root.SCTMG_FAST_ROLLER.init(container.querySelector('#scFastRollerHost'));
    } else if (subTab === 'tournament' && root.SCTMG_TOURNAMENT) {
      root.SCTMG_TOURNAMENT.init(container.querySelector('#scTournamentHost'), { onToast: callbacks.onToast });
    }
  }

  function refreshAttackActions() {
    if (!container || roomRole === 'viewer' || !root.SCTMG_LIVE_ATTACK) return;
    const { attacks, corrections } = root.SCTMG_LIVE_ATTACK.getDrafts();
    const resumeAttack = container.querySelector('#btnSbResumeAttack');
    if (resumeAttack) {
      const choices = attacks.length ? root.SCTMG_LIVE_ATTACK.resumeChoices(getTableTargets(), attacks) : [];
      const active = (state.activeSide || state.firstPlayer).toLowerCase();
      const choice = choices.find(({ attacker }) => attacker?.playerKey === active) || choices[0];
      resumeAttack.hidden = !choice;
      if (choice) {
        resumeAttack.dataset.draftId = choice.draft.id;
        resumeAttack.textContent = `Resume ${choice.attacker?.name || 'manual attack'} → ${choice.defender.name} · ${choice.stage}`;
        resumeAttack.title = `${choice.attacker?.label || 'Manual attack'} → ${choice.defender.label}`;
      } else delete resumeAttack.dataset.draftId;
    }
    const roomCode = syncSession?.roomCode || '';
    container.querySelectorAll('[data-sb-attack]').forEach((button) => {
      const [playerKey, uid] = button.dataset.sbAttack.split('|');
      const unit = state[playerKey].rosterUnits.find((row) => row.uid === uid);
      const target = { playerKey, uid, unitId: unit?.unitId, roomCode, instance: unit?.tableInstance || '' };
      const resume = attacks.some((draft) => sameTableSquad(draft.target, target));
      button.toggleAttribute('data-sb-resume', resume);
      button.textContent = resume ? 'Resume attack' : 'Resolve attack';
    });
    container.querySelectorAll('[data-sb-correct]').forEach((button) => {
      const receipt = state.tableRollReceipts.find((row) => row.id === button.dataset.sbCorrect);
      const resume = Boolean(receipt && corrections.some((draft) => draft.id === receipt.id && draft.version === correctionVersion(receipt)));
      button.toggleAttribute('data-sb-resume', resume);
      if (button.hasAttribute('data-sb-quick-correct')) button.textContent = resume ? 'Resume roll edit' : 'Correct roll';
      else button.textContent = resume ? 'Resume correction' : 'Correct attack';
      const details = button.parentElement.querySelector('[data-sb-attack-details]');
      if (details) details.hidden = !resume;
    });
  }

  function bindEvents() {
    if (!container) return;
    refreshAttackActions();
    container.querySelectorAll('[data-sb-jump]').forEach((button) => button.addEventListener('click', () => {
      const target = document.getElementById(button.dataset.sbJump) || document.getElementById('sbPlayers');
      target?.focus({ preventScroll: true });
      target?.scrollIntoView({ block: 'start' });
    }));
    container.querySelectorAll('[data-sb-active-side]').forEach((button) => button.addEventListener('click', () => {
      const key = button.dataset.sbActiveSide;
      if (state.activeSide === key.toUpperCase()) return;
      pushUndo();
      state.activeSide = key.toUpperCase();
      state.handoffRollId = null;
      saveState(true);
      render();
      container.querySelector(`[data-sb-active-side="${key}"]`)?.focus({ preventScroll: true });
    }));
    container.querySelectorAll('[data-sb-activated]').forEach((button) => button.addEventListener('click', () => {
      const [key, uid] = button.dataset.sbActivated.split('|');
      const row = state[key].rosterUnits.find((unit) => unit.uid === uid);
      if (!row || row.status !== 'deployed') return;
      setActivation(row, row.activatedFor !== activationPhase());
      const toggle = Array.from(container.querySelectorAll('[data-sb-activated]')).find((el) => el.dataset.sbActivated === button.dataset.sbActivated);
      toggle?.focus({ preventScroll: true });
    }));
    container.querySelector('#btnSbStartAttack')?.addEventListener('click', () => {
      if (loadLatestTableState()) root.SCTMG_LIVE_ATTACK.openFrom(state.activeSide.toLowerCase());
    });
    container.querySelector('#btnSbNextSquad')?.addEventListener('click', () => root.SCTMG_LIVE_ATTACK.openNextSquad());
    container.querySelector('#btnSbResumeAttack')?.addEventListener('click', (event) =>
      root.SCTMG_LIVE_ATTACK.resumeFromMatch(event.currentTarget.dataset.draftId));
    container.querySelectorAll('[data-sb-start-from]').forEach((button) => button.addEventListener('click', () => {
      const key = button.dataset.sbStartFrom;
      root.SCTMG_LIVE_ATTACK.openFrom(key.split('|')[0], key);
    }));
    container.querySelectorAll('[data-sb-attack]').forEach((button) => button.addEventListener('click', () => {
      const target = getTableTargets().find((row) => `${row.playerKey}|${row.uid}` === button.dataset.sbAttack);
      if (target) root.SCTMG_LIVE_ATTACK.open(target, button.hasAttribute('data-sb-resume'));
    }));
    container.querySelectorAll('[data-sb-correct]').forEach((button) => button.addEventListener('click', () => {
      root.SCTMG_LIVE_ATTACK.openCorrection(button.dataset.sbCorrect, {
        edit: button.hasAttribute('data-sb-quick-correct') || button.hasAttribute('data-sb-resume'),
        fromResult: button.hasAttribute('data-sb-quick-correct'),
      });
    }));
    container.querySelectorAll('[data-sb-attack-details]').forEach((button) => button.addEventListener('click', () => {
      root.SCTMG_LIVE_ATTACK.openCorrection(button.dataset.sbAttackDetails);
    }));
    container.querySelector('#btnSbUndoAttack')?.addEventListener('click', (event) => {
      if (root.SCTMG_LIVE_ATTACK.undo(event.currentTarget.dataset.sbUndoAttack)) {
        (document.getElementById('sbLatestAttack') || document.getElementById('sbMatchNow'))?.focus({ preventScroll: true });
        callbacks.onToast?.('Attack undone.');
      }
    });
    container.querySelector('[data-sb-activate-attack]')?.addEventListener('click', (event) => {
      if (!loadLatestTableState()) return;
      const receipt = state.tableRollReceipts.find((row) => row.id === event.currentTarget.dataset.sbActivateAttack);
      const attacker = attackActivationTarget(receipt);
      if (!attacker || attacker.activatedFor === activationPhase()) return;
      setActivation(attacker, true);
      document.getElementById('sbLatestAttack')?.focus({ preventScroll: true });
    });
    container.querySelectorAll('[data-sb-table]').forEach((button) => button.addEventListener('click', () => {
      const target = getTableTargets().find((row) => `${row.playerKey}|${row.uid}` === button.dataset.sbTable);
      if (target) callbacks.onTableTarget(target);
    }));
    container.querySelectorAll('[data-sb-tab]').forEach((b) => b.addEventListener('click', () => { subTab = b.dataset.sbTab; render(); }));
    container.querySelectorAll('[data-sb-mode]').forEach((b) => b.addEventListener('click', () => {
      const next = b.dataset.sbMode === '2v2' ? '2v2' : '1v1';
      if (state.mode === next) return;
      pushUndo();
      state.mode = next;
      saveState(true);
      render();
      if (callbacks.onToast) callbacks.onToast(next === '2v2' ? '👥 Switched to 2v2 Team Battle Mode (2× Team Supply Pool & Shared Team VP)!' : '⚔️ Switched to Standard 1v1 Match Mode!');
    }));
    container.querySelectorAll('[data-sb-phase]').forEach((b) => b.addEventListener('click', () => {
      pushUndo();
      state.phaseIdx = Number(b.dataset.sbPhase);
      state.activeSide = state.firstPlayer;
      state.handoffRollId = null;
      speakMatchCue(`Round ${state.round}, ${PHASES[state.phaseIdx]} Phase.`, state.firstPlayer === 'P2' ? state.p2.faction : state.p1.faction);
      saveState(true);
      render();
    }));
    container.querySelectorAll('[data-sb-first]').forEach((b) => b.addEventListener('click', () => {
      pushUndo();
      state.firstPlayer = b.dataset.sbFirst;
      saveState(true);
      render();
    }));
    container.querySelectorAll('[data-sb-pass]').forEach((b) => b.addEventListener('click', () => {
      pushUndo();
      const tag = b.dataset.sbPass;
      state.firstPlayer = tag;
      state.phaseIdx = Math.min(3, state.phaseIdx + 1);
      state.activeSide = tag;
      state.handoffRollId = null;
      logTimeline(`${tag} passed first → ${PHASES[state.phaseIdx]}`);
      speakMatchCue(`${tag} takes first player. Entering ${PHASES[state.phaseIdx]} Phase.`, tag === 'P2' ? state.p2.faction : state.p1.faction);
      saveState(true);
      render();
      if (callbacks.onToast) callbacks.onToast(`🏳️ ${tag} passed first → claimed First Player Marker & advanced to ${PHASES[state.phaseIdx]}!`);
    }));
    container.querySelectorAll('[data-sb-delta]').forEach((b) => b.addEventListener('click', () => {
      const [path, deltaStr] = b.dataset.sbDelta.split('|');
      const [pk, field] = path.split('.');
      const delta = Number(deltaStr);
      const prevTeamSup = field === 'supplyOnBoard' ? getTeamSupply(state, pk) : 0;
      pushUndo();
      state[pk][field] = Math.max(0, (Number(state[pk][field]) || 0) + delta);
      if (field === 'vp') logTimeline(`${state[pk].name} ${delta > 0 ? `+${delta}` : delta} VP`);
      saveState(true);
      render();
      if (field === 'supplyOnBoard' && delta > 0) {
        const pool = getEffectiveSupplyPool(state);
        const curTeamSup = getTeamSupply(state, pk);
        if (pool !== Infinity && prevTeamSup <= pool && curTeamSup > pool) {
          if (root.SCTMG_SFX && root.SCTMG_SFX.playTacticalAlert) root.SCTMG_SFX.playTacticalAlert(state[pk].faction, 'over_supply');
          speakMatchCue(`Supply limit reached for ${state[pk].name}!`, state[pk].faction, 'supply_drop');
          if (callbacks.onToast) callbacks.onToast(`⚠️ Supply Warning: ${state.mode === '2v2' ? (pk === 'p1' || pk === 'p3' ? 'Team Alpha' : 'Team Bravo') : state[pk].name} is at ${curTeamSup}/${pool} Supply!`);
        }
      }
    }));
    container.querySelectorAll('[data-sb-field]').forEach((el) => el.addEventListener('change', () => {
      const [pk, field] = el.dataset.sbField.split('.');
      state[pk][field] = el.type === 'number' ? Number(el.value) || 0 : el.value;
      saveState(true);
      if (field === 'faction') render();
    }));
    container.querySelectorAll('[data-sb-clock]').forEach((b) => b.addEventListener('click', () => {
      const tag = b.dataset.sbClock;
      if (!loadLatestTableState()) return;
      setRunningClock(state.activeClock === tag ? null : tag);
      saveState(true);
      render();
    }));
    container.querySelector('#sbClockHandoff')?.addEventListener('change', (event) => {
      if (!loadLatestTableState()) return;
      state.clockHandoff = event.target.checked;
      saveState(true);
      render();
      container.querySelector('#sbClockHandoff')?.focus({ preventScroll: true });
    });
    container.querySelectorAll('[data-sb-marker]').forEach((b) => b.addEventListener('click', () => {
      const id = Number(b.dataset.sbMarker);
      const mk = state.markers.find((m) => m.id === id);
      if (!mk) return;
      pushUndo();
      const order = ['Neutral', 'P1', 'P2'];
      mk.owner = order[(order.indexOf(mk.owner) + 1) % order.length];
      logTimeline(`Marker M${mk.id} flipped to ${mk.owner}`);
      saveState(true);
      render();
    }));

    const on = (id, fn) => { const el = container.querySelector('#' + id); if (el) el.addEventListener('click', fn); };
    on('btnSbVoiceCues', () => {
      voiceCues = !voiceCues;
      render();
      if (voiceCues) speakMatchCue(`Tactical voice cues online. Round ${state.round}, ${PHASES[state.phaseIdx]}.`, state.p1.faction);
      if (callbacks.onToast) callbacks.onToast(voiceCues ? '🎙️ Scoreboard Voice Cues ON (Phases, Supply & Clock alerts)!' : '🎙️ Scoreboard Voice Cues OFF');
    });
    on('btnSbExportPng', () => {
      if (exportBattleReportPng(state) && callbacks.onToast) callbacks.onToast('🖼️ Downloaded 1200×675 Battle Report Card PNG!');
    });
    on('btnSbCopyRecap', () => {
      const md = buildBattleReportMarkdown(state);
      if (navigator.clipboard) navigator.clipboard.writeText(md).catch(() => {});
      if (callbacks.onToast) callbacks.onToast('📋 Copied Discord Battle Report Recap + Timeline!');
    });
    on('btnSbClearTimeline', () => {
      state.timeline = [];
      saveState(true);
      render();
    });
    const toggleGameNight = () => {
      gameNightMode = !gameNightMode;
      if (typeof document !== 'undefined') document.body.classList.toggle('sb-game-night-mode', gameNightMode);
      render();
      if (callbacks.onToast) callbacks.onToast(gameNightMode ? '🖥️ Game-Night Fullscreen Mode ON — oversized touch counters!' : '🖥️ Exited Game-Night Mode');
    };
    on('btnSbFullscreen', toggleGameNight);
    on('btnSbExitGameNight', toggleGameNight);
    container.querySelectorAll('[data-sb-load-army]').forEach((b) => b.addEventListener('click', () => {
      loadArmyIntoPlayer(b.dataset.sbLoadArmy);
    }));
    container.querySelectorAll('[data-sb-load-fac-cards]').forEach((b) => b.addEventListener('click', () => {
      const pk = b.dataset.sbLoadFacCards;
      const p = state[pk];
      const cm = root.SCTMG_CARDS;
      if (!cm) return;
      pushUndo();
      const fc = (cm.FACTION_CARDS || []).find((c) => c.faction === p.faction);
      const tcs = (cm.TACTICAL_CARDS || []).filter((c) => c.faction === p.faction).slice(0, 2);
      p.cards = buildCardHandForArmy({ faction: p.faction, factionCardId: fc ? fc.id : '', tacticalCardIds: tcs.map((x) => x.id) });
      saveState(true);
      render();
      if (callbacks.onToast) callbacks.onToast(`🃏 Loaded ${p.cards.length} starter ${p.faction} cards!`);
    }));
    container.querySelectorAll('[data-sb-refresh-cards]').forEach((b) => b.addEventListener('click', () => {
      const pk = b.dataset.sbRefreshCards;
      pushUndo();
      for (const c of (state[pk].cards || [])) c.exhausted = false;
      saveState(true);
      render();
      if (callbacks.onToast) callbacks.onToast(`↺ Refreshed all cards for ${state[pk].name}!`);
    }));
    container.querySelectorAll('[data-sb-clear-cards]').forEach((b) => b.addEventListener('click', () => {
      const pk = b.dataset.sbClearCards;
      pushUndo();
      state[pk].cards = [];
      saveState(true);
      render();
    }));
    container.querySelectorAll('[data-sb-toggle-card]').forEach((b) => b.addEventListener('click', () => {
      const [pk, idxStr] = b.dataset.sbToggleCard.split('|');
      const card = (state[pk].cards || [])[Number(idxStr)];
      if (!card) return;
      pushUndo();
      card.exhausted = !card.exhausted;
      saveState(true);
      render();
    }));
    container.querySelectorAll('[data-sb-status]').forEach((b) => b.addEventListener('click', () => {
      const [pk, uidStr, sKey] = b.dataset.sbStatus.split('|');
      const u = (state[pk].rosterUnits || []).find((x) => x.uid === uidStr);
      if (!u) return;
      pushUndo();
      u.statuses = { ...defaultUnitStatuses(), ...(u.statuses || {}) };
      u.statuses[sKey] = !u.statuses[sKey];
      if (sKey === 'shieldBroken' && u.statuses.shieldBroken) {
        u.tableDamageMarker = Math.max(0, (u.tableDamageMarker || 0) - (Number(findUnitDef(u.unitId)?.stats.shield) || 0));
      }
      if (sKey === 'shieldBroken') u.tableRevision = (u.tableRevision || 0) + 1;
      saveState(true);
      render();
    }));
    container.querySelectorAll('[data-sb-clear-roster]').forEach((b) => b.addEventListener('click', () => {
      const pk = b.dataset.sbClearRoster;
      pushUndo();
      state[pk].rosterUnits = [];
      saveState(true);
      render();
    }));
    container.querySelectorAll('[data-sb-deploy]').forEach((b) => b.addEventListener('click', () => {
      const [pk, uidStr] = b.dataset.sbDeploy.split('|');
      const u = (state[pk].rosterUnits || []).find((x) => x.uid === uidStr);
      if (!u) return;
      pushUndo();
      u.status = 'deployed';
      u.statuses = { ...defaultUnitStatuses(), stationary: false };
      u.activatedFor = null;
      delete u.tableActivationRollId;
      u.tableDamageMarker = 0;
      u.tableRevision = (u.tableRevision || 0) + 1;
      if (u.modelsAlive <= 0) u.modelsAlive = u.modelsMax;
      recalcSupplyFromRoster(pk);
      saveState(true);
      render();
      if (root.SCTMG_SFX && root.SCTMG_SFX.playWarpIn) root.SCTMG_SFX.playWarpIn();
      const pool = getEffectiveSupplyPool(state);
      const teamSup = getTeamSupply(state, pk);
      if (pool !== Infinity && teamSup > pool) {
        if (root.SCTMG_SFX && root.SCTMG_SFX.playTacticalAlert) root.SCTMG_SFX.playTacticalAlert(state[pk].faction, 'over_supply');
        const label = state.mode === '2v2' ? (pk === 'p1' ? 'Team Alpha' : 'Team Bravo') : state[pk].name;
        if (callbacks.onToast) callbacks.onToast(`⚠️ Supply Warning: ${label} is now at ${teamSup}/${pool} Supply!`);
      } else if (root.SCTMG_SFX && root.SCTMG_SFX.speakRaceVoice) {
        root.SCTMG_SFX.speakRaceVoice(state[pk].faction, 'deploy', false);
      }
    }));
    container.querySelectorAll('[data-sb-casualty]').forEach((b) => b.addEventListener('click', () => {
      const [pk, uidStr, dStr] = b.dataset.sbCasualty.split('|');
      const u = (state[pk].rosterUnits || []).find((x) => x.uid === uidStr);
      if (!u) return;
      pushUndo();
      const prevAlive = u.modelsAlive;
      u.modelsAlive = Math.max(0, Math.min(u.modelsMax, u.modelsAlive + Number(dStr)));
      if (u.modelsAlive !== prevAlive) u.tableRevision = (u.tableRevision || 0) + 1;
      if (u.modelsAlive < prevAlive) {
        u.tableDamageMarker = 0;
        if (findUnitDef(u.unitId)?.stats.shield > 0) u.statuses = { ...u.statuses, shieldBroken: true };
      }
      u.status = u.modelsAlive <= 0 ? 'destroyed' : 'deployed';
      recalcSupplyFromRoster(pk);
      saveState(true);
      render();
      if (prevAlive > 0 && u.modelsAlive <= 0 && root.SCTMG_SFX && root.SCTMG_SFX.playTacticalAlert) {
        root.SCTMG_SFX.playTacticalAlert(state[pk].faction, 'unit_wiped');
      }
    }));
    container.querySelectorAll('[data-sb-recall]').forEach((b) => b.addEventListener('click', () => {
      const [pk, uidStr] = b.dataset.sbRecall.split('|');
      const u = (state[pk].rosterUnits || []).find((x) => x.uid === uidStr);
      if (!u) return;
      pushUndo();
      u.status = 'reserves';
      u.modelsAlive = u.modelsMax;
      u.tableDamageMarker = 0;
      u.tableRevision = (u.tableRevision || 0) + 1;
      recalcSupplyFromRoster(pk);
      saveState(true);
      render();
    }));
    on('btnSbNextRound', () => {
      pushUndo();
      state.round = Math.min(state.maxRounds, state.round + 1);
      state.phaseIdx = 0;
      refreshRoundCardsAndStatuses(state);
      // Part 8.9.6 Initiative: Fewer VP gets First Player Marker
      if (state.p1.vp < state.p2.vp) state.firstPlayer = 'P1';
      else if (state.p2.vp < state.p1.vp) state.firstPlayer = 'P2';
      state.activeSide = state.firstPlayer;
      state.handoffRollId = null;
      const isFinal = state.round >= state.maxRounds;
      logTimeline(`Round ${state.round} started (${isFinal ? 'FINAL ROUND · Unlimited Supply!' : `Supply Pool ${getEffectiveSupplyPool(state)}`})`);
      speakMatchCue(isFinal ? `Final Round! Supply Pool is now Unlimited!` : `Round ${state.round}. Movement Phase.`, state.firstPlayer === 'P2' ? state.p2.faction : state.p1.faction);
      saveState(true);
      render();
      if (callbacks.onToast) callbacks.onToast(`🔄 Round ${state.round} started — exhausted cards refreshed & deployed units reset to Stationary!`);
    });
    on('btnSbRollMatch', rollRandomMatch);
    on('btnSbUndo', () => {
      if (!loadLatestTableState() || !undoStack.length) {
        callbacks.onToast?.('Live changed in another tab. Review the current match before undoing.');
        render();
        return;
      }
      try {
        const { state: previous, rollId, restoredRoll, clockRevisionAfter } = undoStack.pop();
        const prev = JSON.parse(previous);
        if (prev && typeof prev === 'object') {
          const undoneReceipt = rollId && state.tableRollReceipts.find((row) => row.id === rollId);
          const undoneAttack = publicAttack(undoneReceipt);
          for (const side of ['p1', 'p2']) prev[side].clockSec = state[side].clockSec;
          if (!clockRevisionAfter || clockRevisionAfter !== state.clockRevision) {
            for (const key of ['activeClock', 'clockHandoffRollId', 'clockRevision']) prev[key] = state[key];
          }
          prev.clockHandoff = state.clockHandoff;
          state = prev;
          if (undoneAttack) {
            state.undoneAttack = undoneAttack;
            rememberAttack(undoneReceipt, true);
          }
          saveState(true);
          if (rollId) {
            const log = root.SCTMG_TABLE_ROLL_LOG;
            const entry = log?.read().entries.find((row) => row.id === rollId);
            log?.markUndone(rollId);
            root.SCTMG_FAST_ROLLER?.restoreUndo(entry);
          }
          if (restoredRoll) root.SCTMG_TABLE_ROLL_LOG.replace(restoredRoll);
          render();
        }
      } catch { /* ignore corrupted undo entry */ }
    });
    on('btnSbReset', () => {
      pushUndo();
      state.undoneAttack = null;
      state.recentAttacks = [];
      state.round = 1;
      state.phaseIdx = 0;
      state.activeSide = state.firstPlayer;
      state.handoffRollId = null;
      state.p1.vp = 0; state.p2.vp = 0;
      state.p1.resource = 2; state.p2.resource = 2;
      state.p1.supplyOnBoard = 0; state.p2.supplyOnBoard = 0;
      if (state.p3) { state.p3.supplyOnBoard = 0; state.p3.resource = 2; }
      if (state.p4) { state.p4.supplyOnBoard = 0; state.p4.resource = 2; }
      state.priorityResult = null;
      state.timeline = [];
      state.tableRollReceipts = [];
      state.pinnedAttackId = null;
      state.mvpUnit = '';
      for (const p of [state.p1, state.p2]) {
        for (const ru of (p.rosterUnits || [])) {
          ru.status = 'reserves';
          ru.modelsAlive = ru.modelsMax;
          ru.statuses = defaultUnitStatuses();
          ru.activatedFor = null;
          delete ru.tableActivationRollId;
          ru.tableDamageMarker = 0;
          ru.tableRevision = (ru.tableRevision || 0) + 1;
          ru.tableInstance = root.SCTMG_TABLE_ROLL_LOG.newId();
        }
      }
      for (const c of (state.p1.cards || [])) c.exhausted = false;
      for (const c of (state.p2.cards || [])) c.exhausted = false;
      setRunningClock(null, null, true);
      state.markers.forEach((m) => { m.owner = m.id === 5 ? 'Neutral' : (m.id % 2 === 1 ? 'P1' : 'P2'); });
      saveState(true);
      render();
    });
    const mvpSel = container.querySelector('#sbMvpSelect');
    if (mvpSel) {
      mvpSel.addEventListener('change', () => {
        state.mvpUnit = mvpSel.value;
        saveState(false);
      });
    }
    on('btnSbFinishMatch', () => {
      const res = state.p1.vp > state.p2.vp ? 'Victory' : (state.p1.vp < state.p2.vp ? 'Defeat' : 'Draw');
      const mvpVal = (container.querySelector('#sbMvpSelect') && container.querySelector('#sbMvpSelect').value) || state.mvpUnit || '';
      history.unshift({
        id: 'm-' + Date.now(),
        date: new Date().toISOString().slice(0, 10),
        mode: state.mode || '1v1',
        mission: state.missionName,
        p1Name: state.p1.name,
        p1Faction: state.p1.faction,
        p3Name: state.mode === '2v2' ? state.p3.name : '',
        p3Faction: state.mode === '2v2' ? state.p3.faction : '',
        p1Vp: state.p1.vp,
        p2Name: state.p2.name,
        p2Faction: state.p2.faction,
        p4Name: state.mode === '2v2' ? state.p4.name : '',
        p4Faction: state.mode === '2v2' ? state.p4.faction : '',
        p2Vp: state.p2.vp,
        mvpUnit: mvpVal,
        result: res,
      });
      try { localStorage.setItem(HISTORY_KEY, JSON.stringify(history)); } catch { /* ignore */ }
      if (root.SCTMG_SFX && root.SCTMG_SFX.playTacticalAlert) {
        root.SCTMG_SFX.playTacticalAlert(state.p1.faction, res === 'Victory' ? 'victory' : 'supply_drop');
      }
      if (callbacks.onToast) callbacks.onToast(`📝 Match logged (${state.p1.vp}–${state.p2.vp} · ${res}${mvpVal ? ` · ⭐ ${mvpVal}` : ''})!`);
      render();
    });
    container.querySelectorAll('[data-sb-copy-report]').forEach((b) => b.addEventListener('click', () => {
      const rec = history.find((h) => h.id === b.dataset.sbCopyReport);
      if (!rec) return;
      const cardTxt = [
        `🏆 StarCraft TMG ${rec.mode === '2v2' ? '2v2 Team ' : ''}Battle Report (${rec.date})`,
        `Mission: ${rec.mission}`,
        `${rec.p1Faction}${rec.p3Faction ? '+' + rec.p3Faction : ''} (${rec.p1Name}${rec.p3Name ? ' & ' + rec.p3Name : ''}) ${rec.p1Vp} – ${rec.p2Vp} ${rec.p2Faction}${rec.p4Faction ? '+' + rec.p4Faction : ''} (${rec.p2Name}${rec.p4Name ? ' & ' + rec.p4Name : ''}) → ${rec.result.toUpperCase()}`,
        rec.mvpUnit ? `⭐ Match MVP: ${rec.mvpUnit}` : '',
        `Tracked with StarCraft TMG Dice Arena`,
      ].filter(Boolean).join('\n');
      if (navigator.clipboard) navigator.clipboard.writeText(cardTxt).catch(() => {});
      if (callbacks.onToast) callbacks.onToast('📋 Battle Report Card copied for Discord/chat!');
    }));
    on('btnSbClearHistory', () => {
      history = [];
      try { localStorage.setItem(HISTORY_KEY, '[]'); } catch { /* ignore */ }
      render();
    });
    on('btnSbCreateRoom', () => connectRoom(''));
    on('btnSbJoinRoom', () => {
      const inp = container.querySelector('#sbJoinInput');
      const code = root.SCTMG_LIVE_SYNC.normalizeRoomCode(inp?.value);
      if (code) connectRoom(code);
      else callbacks.onToast?.('Enter a valid Live room code or viewer link.');
    });
    on('btnSbLeaveRoom', () => {
      disconnectRoom();
      saveState(false);
      render();
    });
    on('btnSbCopyViewerLink', async () => {
      const field = container.querySelector('#sbViewerLink');
      if (!field) return;
      try {
        await navigator.clipboard.writeText(field.value);
        callbacks.onToast?.('Read-only viewer link copied.');
      } catch {
        field.focus();
        field.select();
      }
    });
    on('btnSbOpenOverlay', () => {
      if (!syncSession) connectRoom('');
      if (callbacks.onOpenOverlay) callbacks.onOpenOverlay(syncSession ? syncSession.roomCode : '');
    });
    on('btnSbCopyOverlayUrl', () => {
      const rm = syncSession ? syncSession.roomCode : '';
      const url = typeof window !== 'undefined'
        ? `${window.location.origin}${window.location.pathname}?v=overlay${rm ? `&room=${encodeURIComponent(rm)}` : ''}`
        : '';
      if (navigator.clipboard && url) navigator.clipboard.writeText(url).catch(() => {});
      if (callbacks.onToast) callbacks.onToast(`📺 Copied OBS Browser Source URL${rm ? ` (Room ${rm})` : ''}!`);
    });
    on('btnSbResolvePriority', () => {
      if (!root.SCTMG_LIVE_SYNC) return;
      state.priorityResult = root.SCTMG_LIVE_SYNC.resolvePriority(
        { gas: state.p1.secretGas, minerals: state.p1.secretMinerals },
        { gas: state.p2.secretGas, minerals: state.p2.secretMinerals }
      );
      if (state.priorityResult.winner === 'P1' || state.priorityResult.winner === 'P2') {
        state.firstPlayer = state.priorityResult.winner;
      }
      saveState(true);
      render();
    });
  }

  function init(el, cbs) {
    container = el;
    root.addEventListener('storage', (event) => {
      if (event.key === root.SCTMG_TABLE_ROLL_LOG?.storageKey) refreshAttackActions();
    });
    document.addEventListener('visibilitychange', () => {
      if (roomRole === 'viewer' && viewerIsExpanded()) keepViewerAwake();
    });
    document.addEventListener('fullscreenchange', () => {
      if (roomRole !== 'viewer') return;
      viewerDetails = false;
      if (!viewerIsExpanded()) stopViewerWakeLock();
      rememberViewerFullscreen(viewerIsExpanded());
      render();
      container.querySelector('#btnSbFullscreen')?.focus({ preventScroll: true });
    });
    container.addEventListener('keydown', (event) => {
      if (viewerExpanded && event.key === 'Escape') {
        toggleViewerFullscreen();
        container.querySelector('#btnSbFullscreen')?.focus({ preventScroll: true });
      }
    });
    callbacks = cbs || {};
    loadStorage();
    startClockLoop();
    // A shared link always opens a viewer. Restore a scorekeeper only in its original session.
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const rm = params.get('room');
      if (rm) connectRoom(rm);
      else {
        try {
          const host = JSON.parse(sessionStorage.getItem(HOST_ROOM_KEY) || 'null');
          if (host?.code && host.code === state.tableRoomCode) connectRoom(host.code, host);
        } catch { /* Start with the local match when no hosted room can be restored. */ }
      }
    }
    saveState(false);
    render();
  }

  /**
   * v4.0.0: Live OBS / Twitch / YouTube Stream Broadcast Overlay Renderer
   * Renders a clean transparent / chroma-green / dark lower-third broadcast HUD
   * synced in real time to the active Scoreboard & MQTT room!
   */
  function renderStreamOverlay(targetEl, bgMode, onExit, onChangeBg) {
    if (!targetEl) return;
    if (roomRole === 'viewer' && !viewerReady) {
      targetEl.innerHTML = '<div class="obs-overlay-toolbar"><span class="tag-pill" role="status">Waiting for the scorekeeper</span><button type="button" class="btn btn-sm">Back to app</button></div>';
      targetEl.querySelector('button').addEventListener('click', () => onExit?.());
      return;
    }
    const is2v2 = state.mode === '2v2';
    const pool = getEffectiveSupplyPool(state);
    const poolLabel = pool === Infinity ? '∞' : String(pool);
    const supA = getTeamSupply(state, 'P1');
    const supB = getTeamSupply(state, 'P2');
    const sideALabel = is2v2 ? `Team Alpha (${state.p1.faction}+${state.p3.faction})` : `${state.p1.name} (${state.p1.faction})`;
    const sideBLabel = is2v2 ? `Team Bravo (${state.p2.faction}+${state.p4.faction})` : `${state.p2.name} (${state.p2.faction})`;
    const bgCls = bgMode === 'chroma' ? 'overlay-bg-chroma' : (bgMode === 'transparent' ? 'overlay-bg-transparent' : 'overlay-bg-dark');
    const rmCode = syncSession ? syncSession.roomCode : '';

    targetEl.className = `obs-overlay-stage ${bgCls}`;
    targetEl.innerHTML = `
      <div class="obs-overlay-toolbar">
        <span class="tag-pill">📺 OBS / Twitch Live Scoreboard Overlay${rmCode ? ` · Room ${esc(rmCode)}` : ' · Local Sync'}</span>
        <div class="inline-controls">
          <button type="button" class="btn btn-xs ${bgMode === 'transparent' ? 'btn-primary' : ''}" data-ov-bg="transparent">Transparent</button>
          <button type="button" class="btn btn-xs ${bgMode === 'chroma' ? 'btn-primary' : ''}" data-ov-bg="chroma">Chroma Green</button>
          <button type="button" class="btn btn-xs ${bgMode === 'dark' ? 'btn-primary' : ''}" data-ov-bg="dark">Dark Studio</button>
          <button type="button" class="btn btn-xs btn-danger" id="btnObsExitOverlay">✕ Exit Overlay</button>
        </div>
      </div>
      <div class="obs-hud-bar">
        <div class="obs-team-block obs-team-a faction-border-${state.p1.faction.toLowerCase()}">
          <div class="obs-team-meta">
            <strong>${esc(sideALabel)}</strong>
            <span class="obs-sub">📦 ${supA}/${poolLabel} Sup · ⏱️ ${formatClock(state.p1.clockSec)}</span>
          </div>
          <div class="obs-vp-pill">${state.p1.vp}</div>
        </div>
        <div class="obs-center-block">
          <div class="obs-round-line">ROUND <strong>${state.round}/${state.maxRounds}</strong> · ${esc(PHASES[state.phaseIdx] || PHASES[0])}</div>
          <div class="obs-mission-line">${esc(state.missionName)}</div>
          <div class="obs-markers-strip">
            ${state.markers.map((mk) => `
              <span class="obs-mk obs-mk-${mk.owner === 'P1' ? 'a' : (mk.owner === 'P2' ? 'b' : 'n')}">${esc(mk.id)}</span>
            `).join('')}
          </div>
        </div>
        <div class="obs-team-block obs-team-b faction-border-${state.p2.faction.toLowerCase()}">
          <div class="obs-vp-pill">${state.p2.vp}</div>
          <div class="obs-team-meta" style="text-align:right;">
            <strong>${esc(sideBLabel)}</strong>
            <span class="obs-sub">📦 ${supB}/${poolLabel} Sup · ⏱️ ${formatClock(state.p2.clockSec)}</span>
          </div>
        </div>
      </div>
    `;

    targetEl.querySelectorAll('[data-ov-bg]').forEach((b) => b.addEventListener('click', () => {
      if (onChangeBg) onChangeBg(b.dataset.ovBg);
    }));
    const ex = targetEl.querySelector('#btnObsExitOverlay');
    if (ex) ex.addEventListener('click', () => { if (onExit) onExit(); });
  }

  function openSubTab(tabName) {
    if (roomRole !== 'viewer' && ['match', 'tournament', 'roller', 'community', 'history'].includes(tabName)) {
      subTab = tabName;
      render();
    }
  }

  function getStateSnapshot() {
    return { ...state, roomCode: syncSession ? syncSession.roomCode : '' };
  }

  return { init, render, loadMission, connectRoom, computeCareerAnalytics, refreshRoundCardsAndStatuses, getEffectiveSupplyPool, getTeamSupply, openSubTab, renderStreamOverlay, getStateSnapshot, buildBattleReportMarkdown, exportBattleReportPng, getTableTargets, sameTableSquad, applyTableRoll, undoTableRoll, getTableRollCorrection, correctTableRoll, retractTableRoll, recentAttackSetup, recentAttackTargets, attackActivationPhase, attackCanPass, getNextSquads, finishSquad, passClockTarget, refreshAttackActions };
}));
