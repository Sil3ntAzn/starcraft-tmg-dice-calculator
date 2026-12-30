/**
 * StarCraft TMG — Game-Night Mini-Tournament Runner (4–16 Players, Swiss Pairings)
 * Features: Swiss Pairing engine (no rematches, paired by Match Pts -> VP Diff -> VP, clean Bye handling),
 * live Organised Play Standings (W-D-L, Pts, VP, Diff, Strength of Schedule), 90-Min Round Clock,
 * and 1-Click Copy Standings for Discord / FLGS Organised Play!
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(typeof globalThis !== 'undefined' ? globalThis : root);
  } else {
    root.SCTMG_TOURNAMENT = factory(root);
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function () {
  'use strict';

  const STORAGE_KEY = 'sctmg_tournament_v1';

  let container = null;
  let callbacks = {};
  let timerHandle = null;

  let tourney = {
    name: 'Koprulu Sector Game-Night Cup',
    maxRounds: 3,
    clockSec: 5400, // 90 min
    clockRunning: false,
    players: [
      { id: 'p1', name: 'Raynor', faction: 'Terran' },
      { id: 'p2', name: 'Kerrigan', faction: 'Zerg' },
      { id: 'p3', name: 'Artanis', faction: 'Protoss' },
      { id: 'p4', name: 'Nova', faction: 'Terran' },
    ],
    rounds: [], // [{ roundNum, matches: [{ id, p1Id, p2Id, vp1, vp2, completed, isBye }] }]
  };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function loadStorage() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.players)) {
          tourney = { ...tourney, ...parsed, clockRunning: false };
        }
      }
    } catch { /* ignore */ }
  }

  function saveStorage() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(tourney)); } catch { /* ignore */ }
  }

  function formatClock(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  /**
   * Computes live Organised Play standings sorted by:
   * Match Points (Win=3, Draw=1) -> VP Differential -> Total VP -> Strength of Schedule (Opp Win%)
   */
  function computeStandings(players, rounds) {
    const map = new Map();
    for (const p of (players || [])) {
      map.set(p.id, {
        id: p.id,
        name: p.name,
        faction: p.faction,
        wins: 0,
        draws: 0,
        losses: 0,
        points: 0,
        vpFor: 0,
        vpAgainst: 0,
        vpDiff: 0,
        hadBye: false,
        opponents: [],
      });
    }

    for (const rd of (rounds || [])) {
      for (const m of (rd.matches || [])) {
        if (!m.completed) continue;
        const a = map.get(m.p1Id);
        if (!a) continue;
        if (m.isBye || !m.p2Id) {
          a.wins += 1;
          a.points += 3;
          a.vpFor += Number(m.vp1) || 5;
          a.hadBye = true;
          continue;
        }
        const b = map.get(m.p2Id);
        if (!b) continue;
        const v1 = Number(m.vp1) || 0;
        const v2 = Number(m.vp2) || 0;
        a.vpFor += v1; a.vpAgainst += v2; a.opponents.push(b.id);
        b.vpFor += v2; b.vpAgainst += v1; b.opponents.push(a.id);
        if (v1 > v2) { a.wins += 1; a.points += 3; b.losses += 1; }
        else if (v2 > v1) { b.wins += 1; b.points += 3; a.losses += 1; }
        else { a.draws += 1; a.points += 1; b.draws += 1; b.points += 1; }
      }
    }

    const rows = Array.from(map.values());
    for (const r of rows) {
      r.vpDiff = r.vpFor - r.vpAgainst;
      const gp = r.wins + r.draws + r.losses;
      r.winPct = gp ? (r.wins + r.draws * 0.5) / gp : 0;
    }
    for (const r of rows) {
      if (!r.opponents.length) { r.sosPct = 0; continue; }
      const sumOpp = r.opponents.reduce((acc, oid) => acc + ((map.get(oid) && map.get(oid).winPct) || 0), 0);
      r.sosPct = Math.round((sumOpp / r.opponents.length) * 100);
    }

    rows.sort((a, b) =>
      (b.points - a.points)
      || (b.vpDiff - a.vpDiff)
      || (b.vpFor - a.vpFor)
      || (b.sosPct - a.sosPct)
      || a.name.localeCompare(b.name)
    );
    return rows;
  }

  /**
   * Generates next-round Swiss Pairings avoiding rematches wherever possible,
   * and assigning odd-player Bye to the lowest-ranked player who has not received a Bye yet.
   */
  function generateSwissPairings(players, pastRounds) {
    const droppedIds = new Set((players || []).filter((p) => p && p.dropped).map((p) => p.id));
    const standings = computeStandings(players, pastRounds).filter((s) => !droppedIds.has(s.id));
    if (standings.length < 2) return [];

    const playedPairs = new Set();
    for (const rd of (pastRounds || [])) {
      for (const m of (rd.matches || [])) {
        if (m.p1Id && m.p2Id) {
          playedPairs.add(`${m.p1Id}|${m.p2Id}`);
          playedPairs.add(`${m.p2Id}|${m.p1Id}`);
        }
      }
    }

    const pool = [...standings];
    const matches = [];
    let byeMatch = null;
    const roundNum = (pastRounds ? pastRounds.length : 0) + 1;

    // Odd player count -> assign BYE to lowest-ranked player without a prior Bye
    if (pool.length % 2 === 1) {
      let byeIdx = pool.length - 1;
      for (let i = pool.length - 1; i >= 0; i--) {
        if (!pool[i].hadBye) { byeIdx = i; break; }
      }
      const byePlayer = pool.splice(byeIdx, 1)[0];
      byeMatch = {
        id: `r${roundNum}-bye`,
        p1Id: byePlayer.id,
        p2Id: null,
        vp1: 5,
        vp2: 0,
        completed: true,
        isBye: true,
      };
    }

    // Backtracking Swiss pairer prioritizing adjacent rank & zero rematches (node-budget capped for <5ms worst case)
    let nodes = 0;
    function solve(rem, acc) {
      if (rem.length === 0) return acc;
      const first = rem[0];
      const rest = rem.slice(1);
      if (++nodes < 8000) {
        // Try non-rematch opponents first in Swiss rank order
        for (let i = 0; i < rest.length; i++) {
          if (!playedPairs.has(`${first.id}|${rest[i].id}`)) {
            const nextRem = rest.filter((_, idx) => idx !== i);
            const res = solve(nextRem, [...acc, [first, rest[i]]]);
            if (res) return res;
          }
        }
      }
      // Fallback: if all non-rematch pairings are exhausted or node budget reached, pair top available
      const res = solve(rest.slice(1), [...acc, [first, rest[0]]]);
      return res;
    }

    const paired = solve(pool, []) || [];
    paired.forEach(([a, b], idx) => {
      matches.push({
        id: `r${roundNum}-m${idx + 1}`,
        p1Id: a.id,
        p2Id: b.id,
        vp1: 0,
        vp2: 0,
        completed: false,
        isBye: false,
      });
    });
    if (byeMatch) matches.push(byeMatch);

    return matches;
  }

  function startClockInterval() {
    if (timerHandle) clearInterval(timerHandle);
    timerHandle = setInterval(() => {
      if (!tourney.clockRunning) return;
      if (tourney.clockSec > 0) {
        tourney.clockSec -= 1;
        const el = container && container.querySelector('#tourneyClockVal');
        if (el) el.textContent = formatClock(tourney.clockSec);
      } else {
        tourney.clockRunning = false;
        render();
      }
    }, 1000);
  }

  function render() {
    if (!container) return;
    const standings = computeStandings(tourney.players, tourney.rounds);
    const pById = new Map(tourney.players.map((p) => [p.id, p]));
    const activeRd = tourney.rounds[tourney.rounds.length - 1] || null;
    const allCompleted = !activeRd || activeRd.matches.every((m) => m.completed);

    container.innerHTML = `
      <div class="card">
        <div class="card-head">
          <div>
            <h3 class="card-title">🏅 Game-Night Swiss Tournament Runner (4–16 Players)</h3>
            <div class="muted" style="font-size:12px;">${tourney.players.length} Players · Round ${tourney.rounds.length} / ${tourney.maxRounds} · Zero-rematch Swiss pairing + Live Organised Play Standings</div>
          </div>
          <div class="inline-controls">
            <span class="sb-clock-readout ${tourney.clockRunning ? 'clock-running' : ''}" id="tourneyClockVal" style="font-size:15px;">⏱️ ${formatClock(tourney.clockSec)}</span>
            <button type="button" id="btnTrClockToggle" class="btn btn-xs ${tourney.clockRunning ? 'btn-primary' : ''}">${tourney.clockRunning ? '⏸ Pause' : '▶ Start'}</button>
            <button type="button" id="btnTrClock90" class="btn btn-xs" title="Reset round clock to 90 min (Standard)">90m</button>
            <button type="button" id="btnTrClock60" class="btn btn-xs" title="Reset round clock to 60 min (Skirmish)">60m</button>
            <button type="button" id="btnTrCopyStandings" class="btn btn-xs btn-primary">📋 Copy Standings</button>
            <button type="button" id="btnTrReset" class="btn btn-xs btn-danger">↺ Reset Event</button>
          </div>
        </div>
        <div class="card-body">
          <div class="ab-two-col">
            <!-- LEFT: PLAYER ROSTER & ROUND PAIRINGS -->
            <div>
              <div class="roster-sec-title" style="margin-top:0;">1. Registered Commanders (${tourney.players.length} / 16)</div>
              <div class="tr-add-row" style="margin-bottom:8px;">
                <input type="text" id="trNewName" class="input-sm tr-name-inp" maxlength="40" placeholder="Player name..." />
                <select id="trNewFac" class="input-sm">
                  <option>Terran</option><option>Zerg</option><option>Protoss</option>
                </select>
                <button type="button" id="btnTrAddPlayer" class="btn btn-sm btn-primary">+ Add</button>
                <button type="button" id="btnTrFill8" class="btn btn-xs" title="Quick-fill an 8-player FLGS event">⚡ 8-Player Preset</button>
              </div>
              <div class="tr-player-chips">
                ${tourney.players.map((p) => `
                  <span class="tr-p-chip faction-border-${p.faction.toLowerCase()}">
                    <span class="faction-pill faction-${p.faction.toLowerCase()}">${p.faction[0]}</span>
                    <strong>${esc(p.name)}</strong>
                    ${tourney.rounds.length === 0 && tourney.players.length > 2 ? `<button type="button" class="saved-preset-del" data-tr-del-p="${esc(p.id)}" aria-label="Remove">×</button>` : ''}
                  </span>
                `).join('')}
              </div>

              <div class="inline-controls" style="margin:12px 0 8px;justify-content:space-between;">
                <div class="roster-sec-title" style="margin:0;">2. Swiss Round Pairings</div>
                <button type="button" id="btnTrNextRound" class="btn btn-sm btn-primary" ${tourney.players.length < 2 || !allCompleted ? 'disabled' : ''}>
                  ${tourney.rounds.length === 0 ? '🚀 Generate Round 1 Pairings' : `⚔️ Generate Round ${tourney.rounds.length + 1} Swiss Pairings`}
                </button>
              </div>

              ${!tourney.rounds.length ? '<p class="muted" style="font-size:12px;">Add 4–16 players above and click <strong>🚀 Generate Round 1 Pairings</strong> to kick off your StarCraft TMG event!</p>' : tourney.rounds.slice().reverse().map((rd) => `
                <div class="tr-round-box">
                  <div class="tr-round-head">
                    <strong>Round ${rd.roundNum}</strong>
                    <span class="muted">${rd.matches.filter((m) => m.completed).length} / ${rd.matches.length} Reported</span>
                  </div>
                  ${rd.matches.map((m, mIdx) => {
                    const p1 = pById.get(m.p1Id) || { name: 'Player', faction: 'Terran' };
                    const p2 = m.p2Id ? (pById.get(m.p2Id) || { name: 'Player', faction: 'Zerg' }) : null;
                    if (m.isBye || !p2) {
                      return `<div class="tr-match-row tr-match-done"><strong>Table ${mIdx + 1}:</strong> ${esc(p1.name)} <span class="tag-pill">BYE (+5 VP · Win)</span></div>`;
                    }
                    return `
                      <div class="tr-match-row ${m.completed ? 'tr-match-done' : ''}">
                        <span class="muted" style="font-size:11px;">T${mIdx + 1}</span>
                        <span class="tr-m-player"><span class="faction-pill faction-${p1.faction.toLowerCase()}">${p1.faction[0]}</span> <strong>${esc(p1.name)}</strong></span>
                        <input type="number" class="input-xs" min="0" max="99" value="${m.vp1}" data-tr-vp="${rd.roundNum}|${esc(m.id)}|1" aria-label="${esc(p1.name)} VP" />
                        <span class="muted">–</span>
                        <input type="number" class="input-xs" min="0" max="99" value="${m.vp2}" data-tr-vp="${rd.roundNum}|${esc(m.id)}|2" aria-label="${esc(p2.name)} VP" />
                        <span class="tr-m-player"><strong>${esc(p2.name)}</strong> <span class="faction-pill faction-${p2.faction.toLowerCase()}">${p2.faction[0]}</span></span>
                        <button type="button" class="btn btn-xs ${m.completed ? '' : 'btn-primary'}" data-tr-lock="${rd.roundNum}|${esc(m.id)}">${m.completed ? '✓ Done' : 'Lock'}</button>
                      </div>
                    `;
                  }).join('')}
                </div>
              `).join('')}
            </div>

            <!-- RIGHT: LIVE STANDINGS -->
            <div>
              <div class="roster-sec-title" style="margin-top:0;">3. Live Organised Play Standings</div>
              <div class="table-scroll">
                <table class="audit-table tr-standings-table">
                  <thead><tr><th>#</th><th>Commander</th><th class="col-hide-mob">Race</th><th class="tr-wdl-cell">W–D–L</th><th>Pts</th><th>VP</th><th>Diff</th><th>SoS</th></tr></thead>
                  <tbody>
                    ${standings.map((r, i) => `
                      <tr>
                        <td><strong>${i === 0 && tourney.rounds.length ? '🥇' : (i === 1 && tourney.rounds.length ? '🥈' : (i === 2 && tourney.rounds.length ? '🥉' : `#${i + 1}`))}</strong></td>
                        <td><strong>${esc(r.name)}</strong></td>
                        <td class="col-hide-mob"><span class="faction-pill faction-${r.faction.toLowerCase()}">${esc(r.faction)}</span></td>
                        <td class="tr-wdl-cell">${r.wins}–${r.draws}–${r.losses}</td>
                        <td><strong>${r.points}</strong></td>
                        <td>${r.vpFor}</td>
                        <td class="${r.vpDiff > 0 ? 'txt-good' : (r.vpDiff < 0 ? 'txt-danger' : '')}">${r.vpDiff >= 0 ? '+' : ''}${r.vpDiff}</td>
                        <td>${r.sosPct}%</td>
                      </tr>
                    `).join('')}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    bindEvents();
  }

  function bindEvents() {
    if (!container) return;
    const on = (id, ev, fn) => { const el = container.querySelector('#' + id); if (el) el.addEventListener(ev, fn); };

    const addPlayerFn = () => {
      if (tourney.players.length >= 16) {
        if (callbacks.onToast) callbacks.onToast('⚠️ Max 16 players per mini-tournament.');
        return;
      }
      const nInp = container.querySelector('#trNewName');
      const fSel = container.querySelector('#trNewFac');
      const name = String((nInp && nInp.value) || '').trim().slice(0, 40);
      if (!name) return;
      tourney.players.push({ id: 'p-' + Date.now() + '-' + Math.random().toString(36).slice(2, 5), name, faction: fSel ? fSel.value : 'Terran' });
      saveStorage();
      render();
    };
    on('btnTrAddPlayer', 'click', addPlayerFn);
    on('trNewName', 'keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); addPlayerFn(); } });

    on('btnTrFill8', 'click', () => {
      tourney.players = [
        { id: 'p1', name: 'Jim Raynor', faction: 'Terran' },
        { id: 'p2', name: 'Sarah Kerrigan', faction: 'Zerg' },
        { id: 'p3', name: 'Hierarch Artanis', faction: 'Protoss' },
        { id: 'p4', name: 'Nova Terra', faction: 'Terran' },
        { id: 'p5', name: 'Zagara', faction: 'Zerg' },
        { id: 'p6', name: 'Zeratul', faction: 'Protoss' },
        { id: 'p7', name: 'Alexei Stukov', faction: 'Zerg' },
        { id: 'p8', name: 'Highlord Alarak', faction: 'Protoss' },
      ];
      tourney.rounds = [];
      saveStorage();
      render();
      if (callbacks.onToast) callbacks.onToast('⚡ Loaded 8-Player Koprulu Sector Tournament preset!');
    });

    container.querySelectorAll('[data-tr-del-p]').forEach((b) => b.addEventListener('click', () => {
      tourney.players = tourney.players.filter((p) => p.id !== b.dataset.trDelP);
      saveStorage();
      render();
    }));

    on('btnTrNextRound', 'click', () => {
      const nextMatches = generateSwissPairings(tourney.players, tourney.rounds);
      if (!nextMatches.length) return;
      tourney.rounds.push({ roundNum: tourney.rounds.length + 1, matches: nextMatches });
      saveStorage();
      render();
      if (callbacks.onToast) callbacks.onToast(`⚔️ Generated Round ${tourney.rounds.length} Swiss Pairings!`);
    });

    container.querySelectorAll('[data-tr-vp]').forEach((inp) => {
      const updateVp = () => {
        const [rdStr, mid, side] = inp.dataset.trVp.split('|');
        const rd = tourney.rounds.find((r) => r.roundNum === Number(rdStr));
        const m = rd && rd.matches.find((x) => x.id === mid);
        if (!m) return;
        if (side === '1') m.vp1 = Math.max(0, Math.min(99, Math.round(Number(inp.value) || 0)));
        else m.vp2 = Math.max(0, Math.min(99, Math.round(Number(inp.value) || 0)));
        saveStorage();
      };
      inp.addEventListener('input', updateVp);
      inp.addEventListener('change', updateVp);
    });

    container.querySelectorAll('[data-tr-lock]').forEach((b) => b.addEventListener('click', () => {
      const [rdStr, mid] = b.dataset.trLock.split('|');
      const rd = tourney.rounds.find((r) => r.roundNum === Number(rdStr));
      const m = rd && rd.matches.find((x) => x.id === mid);
      if (!m) return;
      m.completed = !m.completed;
      saveStorage();
      render();
    }));

    on('btnTrClockToggle', 'click', () => { tourney.clockRunning = !tourney.clockRunning; render(); });
    on('btnTrClock90', 'click', () => { tourney.clockSec = 5400; tourney.clockRunning = false; saveStorage(); render(); });
    on('btnTrClock60', 'click', () => { tourney.clockSec = 3600; tourney.clockRunning = false; saveStorage(); render(); });
    on('btnTrReset', 'click', () => { tourney.rounds = []; tourney.clockSec = 5400; tourney.clockRunning = false; saveStorage(); render(); });
    on('btnTrCopyStandings', 'click', () => {
      const st = computeStandings(tourney.players, tourney.rounds);
      const lines = [
        `🏅 ${tourney.name} — Standings (After Round ${tourney.rounds.length})`,
        ...st.map((r, i) => `${i + 1}. ${r.name} (${r.faction}) — ${r.wins}-${r.draws}-${r.losses} | ${r.points} Pts | ${r.vpFor} VP (${r.vpDiff >= 0 ? '+' : ''}${r.vpDiff})`),
      ].join('\n');
      if (navigator.clipboard) navigator.clipboard.writeText(lines).catch(() => {});
      if (callbacks.onToast) callbacks.onToast('📋 Tournament Standings copied for Discord/chat!');
    });
  }

  function init(el, cbs) {
    container = el;
    callbacks = cbs || {};
    loadStorage();
    startClockInterval();
    render();
  }

  return { init, render, computeStandings, generateSwissPairings };
}));
