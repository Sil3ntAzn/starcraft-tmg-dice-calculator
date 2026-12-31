/**
 * StarCraft TMG v4.0.0 — Unified Command Hub:
 *   1. Universal Ctrl+K Quick Command Palette (Units, Matchups "A vs B", Keywords, Cards, Prices, Missions & Actions)
 *   2. True-Scale 1:1 Proxy Miniature & Template Print Studio (exact mm bases 32mm–150mm + 40x100mm Oval + BT/FT/3"/6" Templates)
 *   3. Interactive StarCraft Commander Tactical Puzzles (6 official-rules scenarios + Commander Rank + Live Arena Replay!)
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(typeof globalThis !== 'undefined' ? globalThis : root);
  } else {
    root.SCTMG_COMMAND_HUB = factory(root);
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (root) {
  'use strict';

  const PUZZLE_STORE_KEY = 'sctmg_puzzles_solved_v1';
  let callbacks = {};

  function showDialog(modal, initialFocus, opener) {
    if (callbacks.onOpenDialog) callbacks.onOpenDialog(modal.id, initialFocus, opener);
    else {
      modal.classList.add('open');
      initialFocus?.focus();
    }
  }

  function hideDialog(modal) {
    if (callbacks.onCloseDialog) callbacks.onCloseDialog(modal.id);
    else modal.classList.remove('open');
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function getUnits() {
    return (root.SCTMG_UNITS && root.SCTMG_UNITS.OFFICIAL_UNITS) || [];
  }

  function parseBaseDimensionsMm(baseStr) {
    const s = String(baseStr || '32mm').toLowerCase();
    const clampMm = (n) => (Number.isFinite(n) && n > 0 ? Math.max(15, Math.min(250, n)) : 32);
    const oval = s.match(/(\d+)\s*[x×]\s*(\d+)/);
    if (oval) {
      const w = clampMm(parseInt(oval[1], 10));
      const h = clampMm(parseInt(oval[2], 10));
      return { wMm: w, hMm: h, oval: true, label: `${w}×${h}mm Oval` };
    }
    const circ = s.match(/(\d+)/);
    const d = circ ? clampMm(parseInt(circ[1], 10)) : 32;
    return { wMm: d, hMm: d, oval: false, label: `${d}mm` };
  }

  // ==================== 1. UNIVERSAL CTRL+K COMMAND PALETTE ====================

  function searchAll(rawQuery) {
    const q = String(rawQuery || '').trim();
    const ql = q.toLowerCase();
    const units = getUnits();
    const results = [];

    // 0. Quick Actions (shown first when query is empty or matches action keywords)
    const quickActions = [
      { kind: 'action', id: 'act_lab', icon: '🧪', title: 'What-If Balance & Homebrew Unit Lab', sub: 'Tweak HP, ARM, DMG, Surge & compare live Before vs After combat odds', keywords: 'balance lab homebrew patch tweak stats nerf buff' },
      { kind: 'action', id: 'act_meta', icon: '📊', title: '59-Unit Meta Efficiency Leaderboard', sub: 'Rank Anti-Armoured, Anti-Light, Tankiness & Combat Power per ThriftHammer $1', keywords: 'meta tier list leaderboard best units efficiency rank' },
      { kind: 'action', id: 'act_cheatsheet', icon: '📄', title: 'Print 1-Page Rules & Keyword Cheat Sheet', sub: 'Laminated-style playmat reference: 4 Phases, Supply, 3-Pool Surge & 2D LoS', keywords: 'cheat sheet rules reference print summary laminated' },
      { kind: 'action', id: 'act_proxies', icon: '🖨️', title: 'Print 1:1 Proxy Miniatures & Templates', sub: 'Exact mm Archon Studio bases (32–150mm), Wave 3/4 proxies, Blast & Flamer templates', keywords: 'print proxy base template pdf wave 3 4' },
      { kind: 'action', id: 'act_puzzles', icon: '🧩', title: 'Commander Tactical Puzzles & Daily Challenge', sub: 'Daily live-sim challenge + 6 official StarCraft TMG scenarios & Grand Admiral rank', keywords: 'puzzle daily challenge quiz tactics learn scenario' },
      { kind: 'action', id: 'act_overlay', icon: '📺', title: 'Launch OBS / Twitch Stream Overlay', sub: 'Broadcast-ready transparent / chroma scoreboard HUD synced to your room', keywords: 'obs stream twitch youtube overlay broadcast hud' },
      { kind: 'action', id: 'act_backup', icon: '☁️', title: 'Full Profile Backup & PC ↔ Phone Transfer', sub: 'Export JSON or copy compact SCTMG-BK1 transfer code', keywords: 'backup export import transfer phone sync save' },
      { kind: 'action', id: 'act_bases', icon: '⭕', title: 'Base Size Scale Chart & 5×2mm Magnet Guide', sub: 'Compare all official 25mm–150mm Archon Studio bases', keywords: 'base size magnet scale mm chart' },
      { kind: 'action', id: 'act_random', icon: '🎲', title: 'Launch Random HD-2D Arena Duel', sub: 'Pit two random official StarCraft units head-to-head', keywords: 'random duel arena fight battle' },
      { kind: 'action', id: 'act_theme', icon: '🎨', title: 'Cycle Visual Theme (Dark / OLED / Light)', sub: 'Switch command HUD contrast theme instantly', keywords: 'theme dark light oled color' },
    ];

    if (!ql) {
      return quickActions.map((a) => ({ ...a, score: 100 }));
    }

    // 1. Instant "Unit A vs Unit B" Matchup Parser!
    const vsMatch = ql.match(/^(.+?)\s+(?:vs\.?|versus|v)\s+(.+)$/i);
    if (vsMatch) {
      const qA = vsMatch[1].trim();
      const qB = vsMatch[2].trim();
      const uA = units.find((u) => u.name.toLowerCase() === qA || u.id === qA)
        || units.find((u) => u.name.toLowerCase().includes(qA) || u.id.includes(qA));
      const uB = units.find((u) => u.name.toLowerCase() === qB || u.id === qB)
        || units.find((u) => u.name.toLowerCase().includes(qB) || u.id.includes(qB));
      if (uA && uB) {
        results.push({
          kind: 'matchup',
          id: `${uA.id}|${uB.id}`,
          icon: '⚔️',
          title: `Launch Matchup: ${uA.name} vs ${uB.name}`,
          sub: `${uA.faction} (${uA.small.cost}m) vs ${uB.faction} (${uB.small.cost}m) · Open straight in HD-2D Dice Arena`,
          unitAId: uA.id,
          unitBId: uB.id,
          score: 200,
        });
      }
    }

    // 2. Match Quick Actions
    for (const a of quickActions) {
      if (a.title.toLowerCase().includes(ql) || a.keywords.includes(ql)) {
        results.push({ ...a, score: 130 });
      }
    }

    // 3. Match 59 Official Units
    for (const u of units) {
      const nm = u.name.toLowerCase();
      const hitName = nm.includes(ql) || u.id.includes(ql);
      const hitTag = (u.tags || []).some((t) => t.toLowerCase().includes(ql)) || u.faction.toLowerCase() === ql;
      const hitWep = (u.weapons || []).some((w) => (w.name || '').toLowerCase().includes(ql));
      if (hitName || hitTag || hitWep) {
        const baseStr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getBaseSize(u) : '32mm';
        const spr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getSpritePath(u) : '';
        results.push({
          kind: 'unit',
          id: u.id,
          icon: u.faction === 'Terran' ? '🛡️' : (u.faction === 'Zerg' ? '🦠' : '💠'),
          sprite: spr,
          title: u.name,
          sub: `${u.faction} ${u.unitType} · ${u.small.cost} Min · ⭕ ${baseStr} · ARM ${u.stats.armorRaw} · HP ${u.stats.hp}`,
          unitId: u.id,
          score: nm === ql ? 180 : (nm.startsWith(ql) ? 160 : (hitName ? 140 : 95)),
        });
      }
    }

    // 4. Match 76 Rules Keywords
    const kwList = (root.SCTMG_RULES && (root.SCTMG_RULES.KEYWORDS_GLOSSARY || root.SCTMG_RULES.KEYWORDS)) || [];
    for (const kw of kwList) {
      const kTitle = String(kw.term || kw.name || '').trim();
      const kDef = String(kw.definition || kw.text || kw.description || '').trim();
      const kn = kTitle.toLowerCase();
      const kd = kDef.toLowerCase();
      if (kn.includes(ql) || kd.includes(ql)) {
        results.push({
          kind: 'keyword',
          id: kTitle,
          icon: '📖',
          title: `Rule Keyword: ${kTitle}`,
          sub: kDef.slice(0, 110),
          query: kTitle,
          score: kn === ql ? 175 : (kn.startsWith(ql) ? 145 : 90),
        });
      }
    }

    // 5. Match 59 Faction & Tactical Cards
    const allCards = [
      ...((root.SCTMG_CARDS && root.SCTMG_CARDS.FACTION_CARDS) || []),
      ...((root.SCTMG_CARDS && root.SCTMG_CARDS.TACTICAL_CARDS) || []),
    ];
    for (const c of allCards) {
      const cn = String(c.name || '').toLowerCase();
      if (cn.includes(ql) || (c.boosts || []).some((b) => String(b.name || '').toLowerCase().includes(ql))) {
        results.push({
          kind: 'card',
          id: c.id,
          icon: '🃏',
          title: `${c.name} (${c.faction})`,
          sub: `${c.isFactionCard ? 'Faction Card' : `Tactical Card · ${c.cost} Gas`} · ${(c.boosts || []).map((b) => b.name).join(', ').slice(0, 75)}`,
          cardName: c.name,
          score: cn === ql ? 165 : (cn.startsWith(ql) ? 135 : 88),
        });
      }
    }

    // 6. Match 25 ThriftHammer SKUs
    const skus = (root.SCTMG_PRICES && root.SCTMG_PRICES.CATALOG) || [];
    for (const s of skus) {
      const sn = String(s.name || '').toLowerCase();
      if (sn.includes(ql) || String(s.sku || '').toLowerCase().includes(ql) || (ql.startsWith('$') && s.price <= (Number(ql.slice(1)) || 0))) {
        results.push({
          kind: 'price',
          id: s.slug,
          icon: '💰',
          title: `${s.name} — $${s.price.toFixed(2)}`,
          sub: `Best at ${s.bestRetailer} (${s.pctOff > 0 ? `-${s.pctOff}% off ` : ''}MSRP $${s.msrp.toFixed(2)}) · ${s.sku}`,
          slug: s.slug,
          score: sn.includes(ql) ? 125 : 85,
        });
      }
    }

    // 7. Match 14 Official Missions
    const missions = (root.SCTMG_MISSIONS_MAPS && root.SCTMG_MISSIONS_MAPS.OFFICIAL_MISSIONS) || [];
    for (const m of missions) {
      if (String(m.name || '').toLowerCase().includes(ql)) {
        results.push({
          kind: 'mission',
          id: m.id,
          icon: '📜',
          title: `Mission: ${m.name} (${m.format})`,
          sub: `${m.gameLength} Rounds · Start Supply ${m.startingSupply} · Load straight into Live Scoreboard`,
          mission: m,
          score: 120,
        });
      }
    }

    results.sort((a, b) => b.score - a.score);
    return results.slice(0, 16);
  }

  let paletteActiveIdx = 0;

  function openCommandPalette(opener) {
    if (typeof document === 'undefined') return;
    const modal = document.getElementById('commandPaletteModal');
    const body = document.getElementById('commandPaletteBody');
    if (!modal || !body) return;
    paletteActiveIdx = 0;

    body.innerHTML = `
      <div class="cmd-pal-wrap">
        <input type="search" id="cmdPalInput" class="input-full cmd-pal-input" aria-label="Search units, rules, cards, and tools" placeholder="Search units, rules, cards, and tools" autocomplete="off" />
        <div id="cmdPalList" class="cmd-pal-list"></div>
        <div class="cmd-pal-foot muted">
          <span>↑↓ Navigate</span> · <span>Enter Select</span> · <span>Esc Close</span> · <span>Tip: try <code>Siege Tank vs Immortal</code> or <code>Proxy</code></span>
        </div>
      </div>
    `;

    const inp = body.querySelector('#cmdPalInput');
    const listEl = body.querySelector('#cmdPalList');
    let curItems = [];

    const executeItem = (item, secondarySideB) => {
      if (!item) return;
      hideDialog(modal);
      if (item.kind === 'matchup' && callbacks.onLaunchMatchup) {
        callbacks.onLaunchMatchup(item.unitAId, item.unitBId, 10, 'duel');
      } else if (item.kind === 'unit' && callbacks.onSelectUnit) {
        callbacks.onSelectUnit(secondarySideB ? 'B' : 'A', item.unitId);
      } else if (item.kind === 'keyword' && callbacks.onOpenRules) {
        callbacks.onOpenRules(item.query);
      } else if (item.kind === 'card' && callbacks.onOpenCardVault) {
        callbacks.onOpenCardVault(item.cardName);
      } else if (item.kind === 'price' && callbacks.onOpenPrice) {
        callbacks.onOpenPrice(item.slug);
      } else if (item.kind === 'mission' && callbacks.onLoadMission) {
        callbacks.onLoadMission(item.mission);
      } else if (item.kind === 'action') {
        if (item.id === 'act_lab' && root.SCTMG_BALANCE_LAB) root.SCTMG_BALANCE_LAB.openModal('lab');
        else if (item.id === 'act_meta' && root.SCTMG_BALANCE_LAB) root.SCTMG_BALANCE_LAB.openModal('meta');
        else if (item.id === 'act_cheatsheet') openProxyPrinterModal(null, 'cheatsheet');
        else if (item.id === 'act_proxies') openProxyPrinterModal();
        else if (item.id === 'act_puzzles') openPuzzlesModal();
        else if (item.id === 'act_overlay' && callbacks.onOpenOverlay) callbacks.onOpenOverlay();
        else if (item.id === 'act_backup' && callbacks.onOpenShare) callbacks.onOpenShare();
        else if (item.id === 'act_bases' && callbacks.onOpenBases) callbacks.onOpenBases();
        else if (item.id === 'act_random' && callbacks.onRandomDuel) callbacks.onRandomDuel();
        else if (item.id === 'act_theme' && callbacks.onCycleTheme) callbacks.onCycleTheme();
      }
    };

    const renderList = (q) => {
      curItems = searchAll(q);
      if (paletteActiveIdx >= curItems.length) paletteActiveIdx = 0;
      if (!curItems.length) {
        listEl.innerHTML = `<div class="muted" style="padding:18px;text-align:center;">No matches for "${esc(q)}" — try a unit name, keyword, or "Marine vs Zergling".</div>`;
        return;
      }
      listEl.innerHTML = curItems.map((it, idx) => `
        <div class="cmd-pal-item ${idx === paletteActiveIdx ? 'active' : ''}" data-pal-idx="${idx}" role="button" tabindex="0">
          ${it.sprite ? `<img src="${esc(it.sprite)}" alt="" class="cmd-pal-spr" />` : `<span class="cmd-pal-ico">${it.icon}</span>`}
          <div class="cmd-pal-copy">
            <strong>${esc(it.title)}</strong>
            <small class="muted">${esc(it.sub)}</small>
          </div>
          <div class="cmd-pal-actions">
            ${it.kind === 'unit' ? `<button type="button" class="btn btn-xs" data-pal-sideb="${idx}" title="Load as Unit B Defender">Unit B</button>` : ''}
            <span class="tag-pill">${esc(it.kind)}</span>
          </div>
        </div>
      `).join('');

      listEl.querySelectorAll('[data-pal-idx]').forEach((row) => {
        const idx = Number(row.dataset.palIdx);
        row.addEventListener('click', (e) => {
          const sbBtn = e.target.closest('[data-pal-sideb]');
          executeItem(curItems[idx], Boolean(sbBtn));
        });
        row.addEventListener('keydown', (e) => {
          if (e.target !== row || (e.key !== 'Enter' && e.key !== ' ')) return;
          e.preventDefault();
          executeItem(curItems[idx], e.shiftKey);
        });
      });
    };

    inp.addEventListener('input', () => { paletteActiveIdx = 0; renderList(inp.value); });
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!curItems.length) return;
        const delta = e.key === 'ArrowDown' ? 1 : -1;
        paletteActiveIdx = (paletteActiveIdx + delta + curItems.length) % curItems.length;
        renderList(inp.value);
        listEl.querySelector('.cmd-pal-item.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (curItems[paletteActiveIdx]) executeItem(curItems[paletteActiveIdx], e.shiftKey);
      }
    });

    renderList('');
    showDialog(modal, inp, opener);
  }

  // ==================== 2. TRUE-SCALE 1:1 PROXY MINIATURE & TEMPLATE PRINTER ====================

  const WAVE34_PROXY_PRESET = [
    { unitId: 'reaver', qty: 1 },
    { unitId: 'scarab', qty: 2 },
    { unitId: 'high_templar', qty: 2 },
    { unitId: 'nova_assault_mode', qty: 1 },
    { unitId: 'raven', qty: 1 },
    { unitId: 'firebat', qty: 3 },
    { unitId: 'stukov', qty: 1 },
    { unitId: 'zagara', qty: 1 },
    { unitId: 'defiler', qty: 1 },
    { unitId: 'bile_launcher', qty: 1 },
  ];

  let proxyCart = WAVE34_PROXY_PRESET.map((x) => ({ ...x }));
  let proxyIncludeTemplates = true;

  function renderProxyPrintSheet(entries, includeTemplates) {
    const units = getUnits();
    const list = Array.isArray(entries) ? entries : [];
    const tokens = [];

    for (const row of list) {
      const u = units.find((x) => x.id === row.unitId);
      if (!u) continue;
      const qty = Math.max(1, Math.min(24, Math.floor(Number(row.qty) || 1)));
      const baseStr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getBaseSize(u) : '32mm';
      const dim = parseBaseDimensionsMm(baseStr);
      const spr = root.SCTMG_MODELS ? root.SCTMG_MODELS.getSpritePath(u) : '';
      const rim = u.faction === 'Terran' ? '#0284c7' : (u.faction === 'Zerg' ? '#9333ea' : '#d97706');
      for (let i = 0; i < qty; i++) {
        tokens.push({ u, dim, spr, rim, num: qty > 1 ? `#${i + 1}` : '' });
      }
    }

    const totalTokens = tokens.length;

    const templatesHtml = includeTemplates ? `
      <div class="proxy-templates-block">
        <div class="proxy-section-head">📐 True-Scale Tabletop Templates &amp; Measuring Gauges (Print at 100% / "Actual Size" — No Fit-to-Page!)</div>
        <div class="proxy-calib-bar">
          <div class="proxy-calib-rule" style="width:50mm;">
            <span>50mm (1.97") Calibration Bar — Verify with a physical ruler!</span>
          </div>
        </div>
        <div class="proxy-templates-flex">
          <!-- Exact 3" (76.2mm) Blast Template (BT) -->
          <div class="proxy-tpl-circle" style="width:76.2mm;height:76.2mm;border-color:#ea580c;">
            <div class="proxy-cross-h"></div>
            <div class="proxy-cross-v"></div>
            <div class="proxy-tpl-lbl"><strong>💥 BLAST TEMPLATE (BT)</strong><span>3" / 76.2mm Exact</span></div>
          </div>

          <!-- Exact 3" (76.2mm) Mission Marker Control Ring with 32mm center -->
          <div class="proxy-tpl-circle" style="width:76.2mm;height:76.2mm;border-color:#0284c7;">
            <div class="proxy-marker-center" style="width:32mm;height:32mm;"><strong>M</strong><small>32mm</small></div>
            <div class="proxy-tpl-lbl" style="margin-top:auto;padding-bottom:3mm;"><strong>🏁 3" CONTROL RING</strong><span>Sticky Mission Marker</span></div>
          </div>

          <!-- Exact 6" (152.4mm) Combat Range / ZoI Measuring Ruler -->
          <div class="proxy-ruler-widget" style="width:152.4mm;height:18mm;">
            <div class="proxy-ruler-seg" style="width:25.4mm;">1" (Eng)</div>
            <div class="proxy-ruler-seg" style="width:25.4mm;">2"</div>
            <div class="proxy-ruler-seg" style="width:25.4mm;">3" (Ctrl)</div>
            <div class="proxy-ruler-seg" style="width:25.4mm;">4" (Hid)</div>
            <div class="proxy-ruler-seg" style="width:50.8mm;">6" Zone of Influence (152.4mm)</div>
          </div>

          <!-- Exact 8" (203.2mm) x 3" (76.2mm) Flamer Teardrop Template (FT) -->
          <div class="proxy-flamer-wrap" style="width:203.2mm;height:76.2mm;">
            <svg viewBox="0 0 203.2 76.2" width="203.2mm" height="76.2mm" aria-label="8-inch Flamer Template">
              <path d="M 4 38.1 L 166 5 A 34 34 0 1 1 166 71.2 Z" fill="rgba(249,115,22,0.12)" stroke="#ea580c" stroke-width="1.2" stroke-dasharray="3 2" />
              <circle cx="4" cy="38.1" r="2.2" fill="#ea580c" />
              <text x="115" y="35" text-anchor="middle" font-size="7" font-weight="800" fill="#9a3412">🔥 FLAMER TEMPLATE (FT)</text>
              <text x="115" y="45" text-anchor="middle" font-size="5.5" font-weight="700" fill="#9a3412">8" (203.2mm) × 3" (76.2mm) Exact Cut-Out</text>
            </svg>
          </div>
        </div>
      </div>
    ` : '';

    return `
      <div class="proxy-print-sheet" id="proxyPrintSheetArea">
        <div class="proxy-sheet-meta">
          <strong>🖨️ StarCraft TMG · True-Scale 1:1 Archon Studio Proxy &amp; Template Sheet</strong>
          <span>${totalTokens} true-mm cut-out bases${includeTemplates ? ' + BT / FT / 3" Marker / 6" Ruler' : ''} · Print at 100% ("Actual Size")</span>
        </div>
        ${totalTokens ? `
          <div class="proxy-tokens-flow">
            ${tokens.map((t) => {
              const imgPct = t.dim.wMm >= 80 ? '64%' : '58%';
              const fontPx = t.dim.wMm <= 32 ? '6.5px' : (t.dim.wMm <= 50 ? '8px' : '11px');
              return `
                <div class="proxy-base-token ${t.dim.oval ? 'proxy-oval' : ''}" style="width:${t.dim.wMm}mm;height:${t.dim.hMm}mm;border-color:${t.rim};">
                  ${t.spr ? `<img src="${esc(t.spr)}" alt="${esc(t.u.name)}" class="proxy-base-img" style="max-width:${imgPct};max-height:${imgPct};" />` : ''}
                  <div class="proxy-base-lbl" style="font-size:${fontPx};">
                    <strong>${esc(t.u.name.replace(/\s*\([^)]*\)/g, ''))}${t.num ? ` ${t.num}` : ''}</strong>
                    <span>${esc(t.dim.label)}</span>
                  </div>
                </div>
              `;
            }).join('')}
          </div>` : '<p class="muted">Add units above to generate exact millimeter cut-out proxy bases!</p>'}
        ${templatesHtml}
      </div>
    `;
  }

  /**
   * v5.0.0: 1-Page Printable Rules & Keyword Quick-Reference Cheat Sheet
   */
  function renderQuickRefCheatSheet() {
    const kws = [
      ['SURGE [Tag]', 'Matched tag → roll Surge Die; that many hits skip Armour!'],
      ['PIERCE [Tag] (X)', 'Matched tag → upgrade Weapon DMG to X!'],
      ['PRECISION (X)', 'Turn up to X missed Attack dice directly into Hits.'],
      ['CRITICAL HIT (X)', 'Push X hits straight past Armour (even without Surge match).'],
      ['TOUGH (X)', 'Auto-pass up to X failed Armour Saves.'],
      ['DODGE (X)', 'Cancel up to X Surge/Crit bypasses back onto Armour.'],
      ['ANTI-EVADE (X)', 'Worsen target Evade Save by X (clamped 2+..6+).'],
      ['BURST FIRE Y" (X)', '+X Attack dice per model when within Y inches.'],
      ['LONG RANGE (X")', 'Shoot up to X" away with -1 Hit modifier.'],
      ['IMPACT (X) Y+', 'On Charge into 1" ER, roll X dice/model hitting on Y+ (DMG 1).'],
      ['CONCENTRATED (X)', 'Max X models slain per weapon attack; discard excess.'],
      ['PINPOINT', 'May shoot into Engaged enemies without hitting friendlies.'],
      ['HIDDEN', 'Cannot be shot beyond 4"; immune to IMPACT; grants Evade.'],
      ['FLYING', 'Ignores Full Cover & terrain; never gets High Ground Evade or Charges.'],
    ];
    return `
      <div class="proxy-sheet-root cheatsheet-root" id="quickRefCheatSheet">
        <div class="proxy-section-head" style="text-align:center;font-size:13.5px;">📄 STARCRAFT: TABLETOP MINIATURES GAME — 1-PAGE PLAYMAT CHEAT SHEET</div>
        <div class="cheatsheet-grid">
          <div class="cs-box">
            <h4>🔁 4-Phase Round Loop</h4>
            <ol>
              <li><strong>Start of Round:</strong> On-board units gain <code>STATIONARY</code> · Supply Pool grows (+2/Rd, Final Round = <strong>∞ Unlimited</strong>).</li>
              <li><strong>Phase 1 — Movement:</strong> Alternate 1 unit: <em>Deploy</em> (Reserves → Entry Edge), <em>Move</em> (Lead model + 3" Coherency), <em>Disengage</em>, or <em>Hold</em>. <strong>1st to Pass = Phase 2 First Player!</strong></li>
              <li><strong>Phase 2 — Assault:</strong> Alternate 1 unit: <em>Shoot</em> (Unengaged target in LoS), <em>Charge</em> (SPD + D6 + 1" ER → IMPACT), <em>Run</em>, or <em>Hold</em>. <strong>1st to Pass = Phase 3 First Player!</strong></li>
              <li><strong>Phase 3 — Combat:</strong> All Engaged Ground units fight (3" Close Ranks → Fighting + Supporting Rank).</li>
              <li><strong>Phase 4 — Scoring &amp; Cleanup:</strong> Compare Supply within <strong>3"</strong> of 5 Markers (<strong>Sticky</strong> — ties never flip!). Refresh cards → <strong>Fewer VP = Next Round 1st Player!</strong></li>
            </ol>
          </div>
          <div class="cs-box">
            <h4>🎲 Three-Pool Dice + Surge Flow</h4>
            <ol>
              <li><strong>Pool 1 (Attack):</strong> Roll <code>RoA</code> D6/model + 1 colored <code>Surge Die</code>. Target Numbers strictly clamp <strong>[2+, 6+]</strong> (nat 6 always passes, nat 1 always fails). Apply <code>PRECISION</code>.</li>
              <li><strong>⚡ Surge Bypass:</strong> Tag match → move Surge result (+ <code>CRIT</code> − <code>DODGE</code>) straight past Armour!</li>
              <li><strong>Pool 2 (Armour):</strong> Roll remaining hits vs <code>ARM</code>. Apply <code>TOUGH</code>.</li>
              <li><strong>Pool 3 (Conditional Evade):</strong> Roll <code>EVA</code> ONLY if granted by <em>High Ground (S3+)</em>, <em>Engaged vs Ranged</em>, <em>Hidden</em>, <em>Burrowed</em>, <em>Indirect (No LoS)</em>, or Card/Ability.</li>
              <li><strong>Damage &amp; Supply:</strong> Unsaved × <code>DMG</code> (upgrade via <code>PIERCE</code>). Protoss <code>SHLD</code> absorbs on 1st model; breaks when total DMG &gt; SHLD. Drop Dynamic Supply immediately as models fall!</li>
            </ol>
          </div>
          <div class="cs-box">
            <h4>👁️ 2D Top-Down LoS &amp; Cover (Part 7.1)</h4>
            <ul>
              <li><strong>Effective Size</strong> = Model Size + Terrain Size (when standing on it). Measure strictly flat 2D base-to-base!</li>
              <li><strong>Full Cover (✖ Blocked):</strong> Intervening terrain Size ≥ Eff. Size of <em>both</em> shooter &amp; target (ignored by Flying).</li>
              <li><strong>Direct Cover (✖ Blocked):</strong> Model within 1" of terrain ≥ its own Eff. Size.</li>
              <li><strong>Elevation Dead Zone (✖ Blocked):</strong> High Ground (S3+) ↔ Ground-Level model within 1" of same cliff base (&gt;3" apart).</li>
              <li><strong>Close Quarters (✔ Visible):</strong> Both models within 1" of same terrain &amp; within 3" of each other → cancels Direct Cover &amp; Dead Zone!</li>
              <li><strong>High Ground Evade:</strong> Wholly on S3+ vs lower ranged attack → grants <strong>EVADE</strong> (never for Flying).</li>
            </ul>
          </div>
          <div class="cs-box">
            <h4>🔑 Essential Combat Keywords</h4>
            <div class="cs-kw-list">
              ${kws.map(([k, v]) => `<div><strong>${esc(k)}:</strong> ${esc(v)}</div>`).join('')}
            </div>
          </div>
        </div>
      </div>
    `;
  }

  function openProxyPrinterModal(initialEntries, initialTab) {
    if (typeof document === 'undefined') return;
    if (Array.isArray(initialEntries) && initialEntries.length) {
      proxyCart = initialEntries.map((x) => ({ unitId: x.unitId, qty: Math.max(1, Number(x.qty) || 1) }));
    }
    const modal = document.getElementById('proxyPrinterModal');
    const body = document.getElementById('proxyPrinterBody');
    if (!modal || !body) return;
    let printTab = initialTab === 'cheatsheet' ? 'cheatsheet' : 'proxies';

    const units = getUnits();
    const renderBody = () => {
      body.innerHTML = `
        <div class="proxy-studio-controls no-print">
          <div class="inline-controls" style="justify-content:space-between;flex-wrap:wrap;margin-bottom:8px;">
            <div class="tab-strip">
              <button type="button" class="tab-btn ${printTab === 'proxies' ? 'active' : ''}" data-ps-tab="proxies">🖨️ 1:1 Proxy Bases &amp; Templates</button>
              <button type="button" class="tab-btn ${printTab === 'cheatsheet' ? 'active' : ''}" data-ps-tab="cheatsheet">📄 1-Page Rules Cheat Sheet</button>
            </div>
            <button type="button" class="btn btn-sm btn-primary" id="btnProxyPrintNow">🖨️ Print ${printTab === 'cheatsheet' ? '1-Page Cheat Sheet' : '1:1 Scale PDF'}</button>
          </div>
          ${printTab === 'proxies' ? `
          <div class="inline-controls" style="justify-content:space-between;flex-wrap:wrap;margin-bottom:8px;">
            <div class="inline-controls">
              <button type="button" class="btn btn-xs btn-primary" id="btnProxyWave34">🚀 Wave 3/4 Unreleased Pack</button>
              <button type="button" class="btn btn-xs" id="btnProxyActiveArmy">🛡️ Load My Active Army</button>
              <button type="button" class="btn btn-xs" id="btnProxyClear">✕ Clear Bases</button>
            </div>
            <div class="inline-controls">
              <label class="chk-inline"><input type="checkbox" id="chkProxyTemplates" ${proxyIncludeTemplates ? 'checked' : ''} /> Include BT / FT / 3" / 6" Templates</label>
            </div>
          </div>
          <div class="inline-controls" style="margin-bottom:8px;">
            <select id="selProxyAddUnit" class="input-sm" style="flex:1;min-width:200px;" aria-label="Add proxy unit">
              ${units.map((u) => {
                const bs = root.SCTMG_MODELS ? root.SCTMG_MODELS.getBaseSize(u) : '32mm';
                return `<option value="${esc(u.id)}">${esc(u.name)} (${esc(u.faction)} · ⭕ ${esc(bs)})</option>`;
              }).join('')}
            </select>
            <input type="number" id="inpProxyAddQty" class="input-xs" min="1" max="18" value="1" aria-label="Proxy count" />
            <button type="button" class="btn btn-sm" id="btnProxyAddUnit">+ Add Base</button>
          </div>
          ${proxyCart.length ? `
            <div class="proxy-cart-chips" style="margin-bottom:10px;">
              ${proxyCart.map((row, idx) => {
                const u = units.find((x) => x.id === row.unitId);
                if (!u) return '';
                const bs = root.SCTMG_MODELS ? root.SCTMG_MODELS.getBaseSize(u) : '32mm';
                return `<span class="tag-pill proxy-chip">${row.qty}× ${esc(u.name)} (${esc(bs)}) <button type="button" class="proxy-chip-del" data-proxy-del="${idx}" aria-label="Remove">×</button></span>`;
              }).join('')}
            </div>` : ''}
          <div class="muted" style="font-size:11.5px;margin-bottom:10px;">
            💡 <strong>Printer Tip:</strong> In your browser's Print dialog, set <strong>Scale = 100% (Actual Size)</strong> and enable <strong>Background Graphics</strong>. Verify the <strong>50mm Calibration Bar</strong> with a ruler before cutting!
          </div>` : `<div class="muted" style="font-size:11.5px;margin-bottom:10px;">💡 Prints cleanly on <strong>1 single page</strong> for tabletop playmats &amp; laminating!</div>`}
        </div>
        <div class="proxy-preview-scroll">
          ${printTab === 'cheatsheet' ? renderQuickRefCheatSheet() : renderProxyPrintSheet(proxyCart, proxyIncludeTemplates)}
        </div>
      `;

      body.querySelectorAll('[data-ps-tab]').forEach((b) => b.addEventListener('click', () => {
        printTab = b.dataset.psTab;
        renderBody();
      }));
      const bW = body.querySelector('#btnProxyWave34');
      if (bW) bW.addEventListener('click', () => { proxyCart = WAVE34_PROXY_PRESET.map((x) => ({ ...x })); renderBody(); });
      const bA = body.querySelector('#btnProxyActiveArmy');
      if (bA) bA.addEventListener('click', () => {
        const arm = root.SCTMG_ARMY_BUILDER && root.SCTMG_ARMY_BUILDER.getActiveArmy ? root.SCTMG_ARMY_BUILDER.getActiveArmy() : null;
        if (!arm || !arm.units || !arm.units.length) {
          if (callbacks.onToast) callbacks.onToast('⚠️ Add units to your Army Builder list first!');
          return;
        }
        const agg = new Map();
        for (const r of arm.units) {
          const u = units.find((x) => x.id === r.unitId);
          if (!u) continue;
          const cnt = (r.size === 'large' && u.large) ? u.large.models : u.small.models;
          agg.set(u.id, (agg.get(u.id) || 0) + cnt);
        }
        proxyCart = [...agg.entries()].map(([unitId, qty]) => ({ unitId, qty }));
        renderBody();
        if (callbacks.onToast) callbacks.onToast(`🛡️ Loaded ${proxyCart.reduce((a, b) => a + b.qty, 0)} exact-mm proxy bases from "${arm.name}"!`);
      });
      const bC = body.querySelector('#btnProxyClear');
      if (bC) bC.addEventListener('click', () => { proxyCart = []; renderBody(); });
      const cT = body.querySelector('#chkProxyTemplates');
      if (cT) cT.addEventListener('change', (e) => { proxyIncludeTemplates = e.target.checked; renderBody(); });
      const bAdd = body.querySelector('#btnProxyAddUnit');
      if (bAdd) bAdd.addEventListener('click', () => {
        const uid = body.querySelector('#selProxyAddUnit').value;
        const qty = Math.max(1, Math.min(18, parseInt(body.querySelector('#inpProxyAddQty').value, 10) || 1));
        const existing = proxyCart.find((x) => x.unitId === uid);
        if (existing) existing.qty = Math.min(24, existing.qty + qty);
        else proxyCart.push({ unitId: uid, qty });
        renderBody();
      });
      body.querySelectorAll('[data-proxy-del]').forEach((b) => b.addEventListener('click', () => {
        proxyCart.splice(Number(b.dataset.proxyDel), 1);
        renderBody();
      }));
      body.querySelector('#btnProxyPrintNow').addEventListener('click', () => {
        document.body.classList.add('print-proxy-sheet');
        const cleanup = () => {
          document.body.classList.remove('print-proxy-sheet');
          window.removeEventListener('afterprint', cleanup);
        };
        window.addEventListener('afterprint', cleanup);
        setTimeout(cleanup, 4000);
        window.print();
      });
    };

    renderBody();
    showDialog(modal);
  }

  // ==================== 3. INTERACTIVE STARCRAFT COMMANDER TACTICAL PUZZLES ====================

  const PUZZLES = [
    {
      id: 'puz_immortal_shield',
      title: '1. Crack the Immortal’s 6-Shield Fortress',
      faction: 'Zerg',
      difficulty: 'Rookie',
      scenario: 'A Protoss Immortal (Armour 4+, HP 8, SHLD 6, Tags: Armoured, Mechanical, Ground) is holding a central Mission Marker at 10". Which Zerg squad strips its 6-point Plasma Shield and punches through its 4+ Armour fastest in a single Assault activation?',
      options: [
        'Small Zergling pack (12×) trying to shoot from 10" away',
        'Hydralisk Brood (2×) firing Needle Spines (12", RoA 3, Hit 3+, Surge: Light/Armoured D3+1, DMG 2)',
        'Ravager (1×) firing Plasma Discharge (12", RoA 4, Hit 3+, Surge: Light, DMG 1)',
        'Queen firing Talons (6" range) from 10" away',
      ],
      correctIdx: 1,
      ruleRef: 'Part 8.7 (SURGE Armoured D3+1 + 2 DMG vs Plasma Shields)',
      explain: 'Hydralisk Needle Spines trigger Surge Armoured (D3+1 hits skip the Immortal’s 4+ Armour completely!) and deal 2 DMG per unsaved hit — averaging ~7.0 DMG to crack its 6-point Plasma Shield in one volley! Zerglings have no ranged attack, Queen Talons are out of range at 10" (6" max), and Ravager Plasma Discharge only has Surge Light at 1 DMG.',
      arenaReplay: { unitAId: 'hydralisk', unitBId: 'immortal', distance: 10, mode: 'shooting' },
    },
    {
      id: 'puz_siege_tank_survival',
      title: '2. Survive a Sieged Tank Barrage',
      faction: 'Zerg',
      difficulty: 'Tactician',
      scenario: 'An enemy Siege Tank (Size 2) is deployed in SIEGE MODE (Shock Cannon 18", RoA BT+4, Surge Light/Armoured) aiming at your Zergling pack (Size 1, ARM 6+, EVA 4+, HP 1, Speed 4/8) at 14". What tabletop positioning cuts the Shock Cannon’s casualties in half?',
      options: [
        'Stand in open ground at 14" and rely solely on Armour 6+',
        'Move onto Size 3+ High Ground (above the Siege Tank) to unlock your 4+ Evade Roll against ranged fire',
        'Stand 1" behind a Size 1 Low Wall so Full Cover blocks the Size 2 Tank’s LoS',
        'Charge straight in from 14" away (Zergling Speed 4 + D6 + 1" ER)',
      ],
      correctIdx: 1,
      ruleRef: 'Part 7.1.3 (High Ground Evade vs Lower Ranged Attacks)',
      explain: 'Standing on Size 3+ High Ground above a lower-elevation shooter grants non-Flying defenders an Evade Roll — Zerglings’ 4+ Evade cuts incoming unsaved Shock Cannon damage by 50% (even against Surge hits!). A Size 1 wall never blocks LoS from a Size 2 Tank, and 14" exceeds Zerglings’ 11" max charge range.',
      arenaReplay: { unitAId: 'siege_tank', unitBId: 'zergling', distance: 14, mode: 'shooting', aOpts: { siegeMode: true }, bOpts: { highGround: true } },
    },
    {
      id: 'puz_hidden_medic',
      title: '3. Snipe the Hidden Medic',
      faction: 'Terran',
      difficulty: 'Tactician',
      scenario: 'An enemy Terran Medic squad gains HIDDEN status at 10" away while healing injured Marauders. Your Marines want to shoot the Medics before they heal again. What MUST you do under official rules?',
      options: [
        'Fire from 10" with an AGG-12 sniper upgrade — PINPOINT ignores HIDDEN range limits',
        'Advance within 4" of the HIDDEN Medics first so they can be targeted by Ranged Attacks (expecting their 5+ Evade Roll)',
        'Use High Ground at 12" — elevation removes HIDDEN status automatically',
        'Activate Stimpack to extend visibility range past 4"',
      ],
      correctIdx: 1,
      ruleRef: 'Part 10 (HIDDEN Status — 4" Ranged Target Limit)',
      explain: 'HIDDEN units CANNOT be targeted by Ranged Attacks from more than 4" away (even by PINPOINT or High Ground!). Advancing within 4" lets your Marines legally target the Medics with their C-14 Rifles — though remember HIDDEN still grants the Medics their 5+ Evade Roll.',
      arenaReplay: { unitAId: 'marine', unitBId: 'medic', distance: 4, mode: 'shooting', bOpts: { hidden: true } },
    },
    {
      id: 'puz_raven_counter',
      title: '4. Ground the Terran Raven',
      faction: 'Zerg',
      difficulty: 'Commander',
      scenario: 'A Terran Raven (FLYING, ARM 5+, EVA 6+, HP 8) is strafing your Zerg force with Railguns from 8" away. Your Zergling pack is 5" away and your Hydralisks are 10" away. What is the ONLY legal counter-play?',
      options: [
        'Charge the Raven with Zerglings (5" is easy!) to trigger Devastating Charge IMPACT',
        'Hide Hydralisks behind a Size 3 Wall — Full Cover blocks Flying units’ Line of Sight',
        'Shoot the Raven with Hydralisk Needle Spines (Target: All, 12" range) — Flying units are immune to Charge & Melee',
        'Run the Zerglings into 1" Engagement Range to lock the Raven in melee',
      ],
      correctIdx: 2,
      ruleRef: 'Part 11 (FLYING Keyword — Melee Immunity & Target: All)',
      explain: 'Per Part 11, FLYING units can NEVER be Charged, suffer IMPACT hits, or be Engaged in Close Combat — AND they ignore Ground terrain for Line of Sight! Only Ranged Weapons with Target: All (or Flying), such as Hydralisk Needle Spines, can shoot down a Raven.',
      arenaReplay: { unitAId: 'hydralisk', unitBId: 'raven', distance: 10, mode: 'shooting' },
    },
    {
      id: 'puz_marauder_pierce',
      title: '5. Optimal Target Priority: Quad K12',
      faction: 'Terran',
      difficulty: 'Commander',
      scenario: 'Your Marauders (Quad K12: RoA 3, Hit 3+, DMG 1, PIERCE Armoured (2), Surge Armoured D3) are at 10" with clear shots on BOTH a 12-model Zergling pack (Light) and an Immortal (Armoured, SHLD 6, HP 8). Why is shooting the Immortal vastly superior?',
      options: [
        'Quad K12 triggers BOTH Surge Armoured (skipping Armour) AND PIERCE Armoured (doubling DMG from 1 → 2) against the Immortal',
        'Zerglings are immune to Marauder weapons at 10"',
        'Immortal Plasma Shields double incoming Terran grenade damage',
        'Marauders get +2 Hit against Protoss Mechanical units automatically',
      ],
      correctIdx: 0,
      ruleRef: 'Part 8.7 (PIERCE [TAG] + SURGE [TAG] Stacking)',
      explain: 'Against Light Zerglings, Quad K12 only deals 1 DMG per unsaved hit with ZERO Surge dice. Against the Armoured Immortal, EVERY unsaved hit jumps to 2 DMG via PIERCE Armoured (2) AND Surge Armoured (D3) skips Armour completely — nearly tripling effective damage output!',
      arenaReplay: { unitAId: 'marauder', unitBId: 'immortal', distance: 10, mode: 'shooting' },
    },
    {
      id: 'puz_sticky_final_round',
      title: '6. Final-Round Sticky Objective Mastery',
      faction: 'Protoss',
      difficulty: 'Grand Admiral',
      scenario: 'It is the Final Round (Round 5). You ALREADY controlled Mission Marker M3 last round (Sticky). You have 1 Zealot model alive on M3 (Supply 1), and your opponent moves 1 Marine squad (Supply 1) onto M3 while you still have 2 squads waiting in Reserves. Who scores M3 in Phase 4, and can you deploy your remaining Reserves?',
      options: [
        'Nobody scores M3 because Supply is tied 1–1; Reserves cannot deploy over the Round 4 Supply cap',
        'YOU keep & score M3 (ties never transfer Sticky control!), AND Final Round Supply Pool is Unlimited so all remaining Reserves can deploy',
        'Opponent steals M3 if they were First Player; Final Round Supply caps at +2',
        'Roll 2D6 to settle the tie on M3 before Scoring',
      ],
      correctIdx: 1,
      ruleRef: 'Part 8.9.1 (Sticky Control on Ties) & Part 5 (Final Round Unlimited Supply)',
      explain: 'Two tournament-winning StarCraft TMG rules in one play: (1) Mission Markers are STICKY and ties NEVER transfer control — keeping Supply 1–1 holds M3 for you! (2) On the Final Round of every official mission, the Supply Pool becomes UNLIMITED so you can warp in your remaining Reserves!',
      arenaReplay: { unitAId: 'zealot', unitBId: 'marine', distance: 2, mode: 'fighting' },
    },
  ];

  function loadSolvedPuzzles() {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(PUZZLE_STORE_KEY) : null;
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
  }

  function saveSolvedPuzzles(set) {
    try {
      if (typeof localStorage !== 'undefined') localStorage.setItem(PUZZLE_STORE_KEY, JSON.stringify([...set]));
    } catch { /* ignore */ }
  }

  function getCommanderRank(solvedCount) {
    const ranks = [
      { min: 0, title: 'Recruit', badge: '🎖️' },
      { min: 1, title: 'Corporal', badge: '🥉' },
      { min: 2, title: 'Sergeant', badge: '⚔️' },
      { min: 3, title: 'Captain', badge: '🛡️' },
      { min: 4, title: 'Praetor', badge: '💠' },
      { min: 5, title: 'Executor', badge: '⚡' },
      { min: 6, title: 'Grand Admiral', badge: '👑' },
    ];
    let out = ranks[0];
    for (const r of ranks) if (solvedCount >= r.min) out = r;
    return out;
  }

  function evaluatePuzzleChoice(puzzleId, choiceIdx) {
    const p = PUZZLES.find((x) => x.id === puzzleId);
    if (!p) return null;
    const correct = Number(choiceIdx) === p.correctIdx;
    return {
      puzzleId: p.id,
      correct,
      correctIdx: p.correctIdx,
      ruleRef: p.ruleRef,
      explain: p.explain,
      arenaReplay: p.arenaReplay,
    };
  }

  const DAILY_STREAK_KEY = 'sctmg_daily_puzzle_streak_v1';

  function loadDailyStreak() {
    try {
      const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(DAILY_STREAK_KEY) : null;
      const p = raw ? JSON.parse(raw) : null;
      if (p && typeof p === 'object') return { streak: Number(p.streak) || 0, lastSolvedDate: String(p.lastSolvedDate || '') };
    } catch { /* ignore */ }
    return { streak: 0, lastSolvedDate: '' };
  }

  function recordDailySolved(dateStr) {
    const cur = loadDailyStreak();
    if (cur.lastSolvedDate === dateStr) return cur;
    const dt = new Date(dateStr + 'T12:00:00Z');
    dt.setUTCDate(dt.getUTCDate() - 1);
    const yest = dt.toISOString().slice(0, 10);
    const next = {
      streak: cur.lastSolvedDate === yest ? cur.streak + 1 : 1,
      lastSolvedDate: dateStr,
    };
    try { if (typeof localStorage !== 'undefined') localStorage.setItem(DAILY_STREAK_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    return next;
  }

  /**
   * v5.0.0: Deterministic Calendar-Seeded Daily Koprulu Tactical Puzzle
   * Generated live from all synced StarCraft TMG units using SCTMG_ENGINE Monte Carlo math!
   */
  function generateDailyPuzzle(dateStr) {
    const dayKey = String(dateStr || new Date().toISOString().slice(0, 10));
    const units = getUnits();
    const E = root.SCTMG_ENGINE;
    if (!units.length || !E) return null;

    let seed = 2166136261;
    for (let i = 0; i < dayKey.length; i++) {
      seed ^= dayKey.charCodeAt(i);
      seed = Math.imul(seed, 16777619) >>> 0;
    }
    const nextRand = () => {
      seed = (seed + 0x6D2B79F5) >>> 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    const defPool = units.filter((u) => {
      if (!u.small || u.small.cost <= 0) return false;
      if (E.isFlyingUnit && E.isFlyingUnit(u)) return false;
      const totalHpPool = (Number(u.small.models) || 1) * (Number(u.stats && u.stats.hp) || 1) + (Number(u.stats && u.stats.shield) || 0);
      return totalHpPool >= 8;
    });
    if (!defPool.length) return null;

    const defender = defPool[Math.floor(nextRand() * defPool.length)];
    const dist = [8, 10, 12][Math.floor(nextRand() * 3)];

    const estimateExpectedVolleyDmg = (u) => {
      const strips = E.computeD6ProbStrips ? E.computeD6ProbStrips(u, defender, 'shooting', { distance: dist }) : [];
      const defPoolHp = (Number(defender.small && defender.small.models) || 1) * (Number(defender.stats && defender.stats.hp) || 1) + (Number(defender.stats && defender.stats.shield) || 0);
      let totalExp = 0;
      for (const s of strips) {
        if (!s.eligible || s.totalDice <= 0) continue;
        const rawHits = s.totalDice * s.hitProb;
        const expHits = Math.min(s.totalDice, rawHits + Math.min(s.totalDice - rawHits, s.effPrecision || 0));
        const rawBypass = (s.expectedSurge || 0) + (s.effCrit || 0);
        const bypass = Math.min(expHits, Math.max(0, rawBypass - (s.effDodge || 0)));
        const armPool = Math.max(0, expHits - bypass);
        const armFail = Math.max(0, armPool * (1 - s.armorSaveProb) - (s.effTough || 0));
        let unsaved = bypass + armFail;
        if (s.evadeEligible && s.effEvadeTN != null) {
          unsaved *= (1 - (7 - s.effEvadeTN) / 6);
        }
        totalExp += unsaved * s.effDmg;
      }
      return Math.min(defPoolHp, totalExp);
    };

    const eligible = units
      .filter((u) => u.id !== defender.id && u.small && u.small.cost > 0)
      .map((u) => ({ unit: u, estDmg: estimateExpectedVolleyDmg(u) }))
      .filter((x) => x.estDmg >= 0.4);
    if (eligible.length < 4) return null;

    // Deterministic Fisher-Yates draws (zero Math.random()) to pick 4 distinct options with a clear unambiguous #1 winner!
    let bestPicks = null;
    let bestMargin = -1;
    for (let attempt = 0; attempt < 60; attempt++) {
      const pool = eligible.slice();
      for (let i = pool.length - 1; i > 0; i--) {
        const j = Math.floor(nextRand() * (i + 1));
        const tmp = pool[i]; pool[i] = pool[j]; pool[j] = tmp;
      }
      const cand = pool.slice(0, 4);
      const sortedEst = cand.slice().sort((a, b) => b.estDmg - a.estDmg);
      const margin = sortedEst[0].estDmg - sortedEst[1].estDmg;
      const ratio = sortedEst[0].estDmg / Math.max(0.1, sortedEst[1].estDmg);
      if (sortedEst[0].estDmg >= 2.0 && margin > bestMargin) {
        bestMargin = margin;
        bestPicks = cand.map((x) => x.unit);
      }
      if (sortedEst[0].estDmg >= 2.5 && margin >= 2.0 && ratio >= 1.30) break;
    }
    const picks = bestPicks || eligible.slice(0, 4).map((x) => x.unit);

    const scored = picks.map((u, idx) => {
      const sim = E.runMonteCarlo(u, defender, 'shooting', { distance: dist }, 750);
      return { idx, unit: u, avgDamage: sim.avgDamage, avgKills: sim.avgKills, wipePct: Math.round(sim.wipeProb * 100) };
    });
    scored.sort((a, b) => (b.avgDamage - a.avgDamage) || (b.avgKills - a.avgKills));
    const winner = scored[0];
    const runnerUp = scored[1];

    return {
      id: `daily_${dayKey}`,
      dateStr: dayKey,
      title: `📅 Daily Koprulu Challenge (${dayKey})`,
      faction: winner.unit.faction,
      difficulty: 'Daily Live Sim',
      scenario: `A fresh ${defender.name} (${defender.faction} · ARM ${defender.stats.armorRaw}, HP ${defender.stats.hp}${defender.stats.shield > 0 ? `, SHLD ${defender.stats.shield}` : ''}, Tags: ${(defender.tags || []).join(', ')}) holds the center objective at ${dist}". Which of these 4 squads deals the HIGHEST expected Assault-phase damage in 1 volley?`,
      options: picks.map((u) => `${u.name} (${u.faction} · ${u.small.models}m · ${u.small.cost} Min)`),
      correctIdx: winner.idx,
      ruleRef: 'Live Engine Monte Carlo Verification',
      explain: `${winner.unit.name} leads with ${winner.avgDamage} avg DMG (${winner.avgKills} slain, ${winner.wipePct}% wipe) vs ${runnerUp.unit.name} at ${runnerUp.avgDamage} avg DMG! Matchup generated fresh from all ${units.length} synced units.`,
      arenaReplay: { unitAId: winner.unit.id, unitBId: defender.id, distance: dist, mode: 'shooting' },
      breakdown: scored,
    };
  }

  let puzzlePicks = {};

  function openPuzzlesModal() {
    if (typeof document === 'undefined') return;
    const modal = document.getElementById('puzzlesModal');
    const body = document.getElementById('puzzlesModalBody');
    if (!modal || !body) return;
    const daily = generateDailyPuzzle();

    const renderBody = () => {
      const solved = loadSolvedPuzzles();
      const streakInfo = loadDailyStreak();
      const rank = getCommanderRank(solved.size);
      const allCards = daily ? [daily, ...PUZZLES] : PUZZLES;
      body.innerHTML = `
        <div class="puzzle-rank-bar">
          <div>
            <span class="unique-pill">${rank.badge} RANK: ${esc(rank.title.toUpperCase())}</span>
            <strong style="margin-left:8px;">${solved.size} / ${PUZZLES.length} Scenarios Mastered</strong>
            <span class="tag-pill" style="margin-left:6px;">🔥 Daily Streak: <strong>${streakInfo.streak}</strong>${daily && streakInfo.lastSolvedDate === daily.dateStr ? ' (✓ Today Done!)' : ''}</span>
          </div>
          ${solved.size > 0 ? '<button type="button" class="btn btn-xs" id="btnResetPuzzles">↺ Reset Progress</button>' : ''}
        </div>
        <div class="htp-quiz-list" style="margin-top:10px;">
          ${allCards.map((p) => {
            const isDaily = daily && p.id === daily.id;
            const pick = puzzlePicks[p.id];
            const isSolved = isDaily ? (streakInfo.lastSolvedDate === daily.dateStr) : solved.has(p.id);
            const answered = pick != null;
            const ok = answered && pick === p.correctIdx;
            return `
              <div class="htp-quiz-card ${isDaily ? 'daily-puzzle-card' : ''} ${isSolved || ok ? 'quiz-correct' : (answered ? 'quiz-wrong' : '')}">
                <div class="htp-quiz-qhead" style="justify-content:space-between;flex-wrap:wrap;">
                  <div>
                    <span class="faction-pill faction-${p.faction.toLowerCase()}">${esc(p.faction)}</span>
                    <span class="tag-pill">${esc(p.difficulty)}</span>
                    <strong style="margin-left:6px;">${esc(p.title)}</strong>
                  </div>
                  ${isSolved ? '<span class="valid-ok" style="padding:2px 8px;border-radius:999px;font-size:11px;font-weight:800;">✓ SOLVED</span>' : ''}
                </div>
                <p style="margin:6px 0 10px;font-size:13px;line-height:1.45;">${esc(p.scenario)}</p>
                <div class="htp-quiz-options">
                  ${p.options.map((opt, oi) => {
                    const cls = answered
                      ? (oi === p.correctIdx ? 'opt-correct' : (oi === pick ? 'opt-wrong' : ''))
                      : '';
                    return `<button type="button" class="htp-quiz-opt ${cls}" data-puz-pick="${esc(p.id)}|${oi}"><span class="opt-letter">${String.fromCharCode(65 + oi)}</span><span>${esc(opt)}</span></button>`;
                  }).join('')}
                </div>
                ${answered || isSolved ? `
                  <div class="htp-quiz-feedback ${ok || (!answered && isSolved) ? 'fb-ok' : 'fb-bad'}">
                    <div><strong>${ok || (!answered && isSolved) ? '✅ Commander-Grade Call!' : '❌ Not Optimal — Official Rule:'}</strong> (${esc(p.ruleRef)})</div>
                    <div style="margin-top:4px;">${esc(p.explain)}</div>
                    <div style="margin-top:8px;">
                      <button type="button" class="btn btn-xs btn-primary" data-puz-arena="${esc(p.id)}">▶ Watch This Exact Scenario Live in HD-2D Arena</button>
                    </div>
                  </div>` : ''}
              </div>
            `;
          }).join('')}
        </div>
      `;

      body.querySelectorAll('[data-puz-pick]').forEach((b) => b.addEventListener('click', () => {
        const [pid, oi] = b.dataset.puzPick.split('|');
        const idx = Number(oi);
        puzzlePicks[pid] = idx;
        if (daily && pid === daily.id) {
          if (idx === daily.correctIdx) recordDailySolved(daily.dateStr);
        } else {
          const res = evaluatePuzzleChoice(pid, idx);
          if (res && res.correct) {
            const s = loadSolvedPuzzles();
            s.add(pid);
            saveSolvedPuzzles(s);
          }
        }
        renderBody();
      }));

      body.querySelectorAll('[data-puz-arena]').forEach((b) => b.addEventListener('click', () => {
        const p = allCards.find((x) => x.id === b.dataset.puzArena);
        if (!p || !p.arenaReplay) return;
        hideDialog(modal);
        if (callbacks.onLaunchPuzzleArena) callbacks.onLaunchPuzzleArena(p.arenaReplay, p.title);
      }));

      const rst = body.querySelector('#btnResetPuzzles');
      if (rst) rst.addEventListener('click', () => {
        puzzlePicks = {};
        saveSolvedPuzzles(new Set());
        renderBody();
      });
    };

    renderBody();
    showDialog(modal);
  }

  function init(cbs) {
    callbacks = cbs || {};
  }

  return {
    init,
    searchAll,
    openCommandPalette,
    parseBaseDimensionsMm,
    WAVE34_PROXY_PRESET,
    renderProxyPrintSheet,
    renderQuickRefCheatSheet,
    openProxyPrinterModal,
    PUZZLES,
    generateDailyPuzzle,
    evaluatePuzzleChoice,
    getCommanderRank,
    openPuzzlesModal,
  };
}));
