/**
 * StarCraft TMG — Tools of War:
 *   1. Official Missions Browser (14 official missions) + Custom Mission Creator
 *   2. Official Deployments Browser (14 official deployments)
 *   3. Official & Community Battlefield Maps Browser (59 approved maps)
 *   4. Interactive Battlefield Map & Deployment Editor (36"x36" Skirmish / 54"x36" Standard / 72"x36" Grand Offensive)
 *      with Terrain Size 1/2/3+ High Ground, Grass, Creep Tumors, Mission Markers (3" Control Ring),
 *      6" Zone of Influence overlays, Interactive Inch Measure Ruler, Seed Code & PNG Export!
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(typeof globalThis !== 'undefined' ? globalThis : root);
  } else {
    root.SCTMG_TACTICAL_MAP = factory(root);
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (root) {
  'use strict';

  const CUSTOM_MISSIONS_KEY = 'sctmg_custom_missions_v1';
  const BOARD_SIZES = {
    Skirmish: { w: 36, h: 36, label: 'Skirmish (36" × 36")' },
    Standard: { w: 54, h: 36, label: 'Standard (54" × 36")' },
    'Grand Offensive': { w: 72, h: 36, label: 'Grand Offensive (72" × 36")' },
  };

  let container = null;
  let callbacks = {};
  let subTab = 'editor'; // editor | missions | deployments | maps | creator
  let formatFilter = 'All';
  let customMissions = [];

  // Interactive Map Editor State
  let mapState = {
    name: 'Lost Temple Tactical Grid',
    mode: 'Standard',
    tool: 'select', // select | ruler | highground | blocking | grass | creep | marker
    showZoi: true,
    showControlRings: true,
    pieces: [
      { id: 'm1', kind: 'marker', label: '1', x: 14, y: 10, color: '#ef4444' },
      { id: 'm2', kind: 'marker', label: '2', x: 40, y: 26, color: '#38bdf8' },
      { id: 'm3', kind: 'marker', label: '3', x: 14, y: 26, color: '#ef4444' },
      { id: 'm4', kind: 'marker', label: '4', x: 40, y: 10, color: '#38bdf8' },
      { id: 'm5', kind: 'marker', label: '5', x: 27, y: 18, color: '#facc15' },
      { id: 't1', kind: 'highground', label: 'High Ground (S3)', x: 27, y: 7, w: 10, h: 6, rot: 0 },
      { id: 't2', kind: 'highground', label: 'High Ground (S3)', x: 27, y: 29, w: 10, h: 6, rot: 0 },
      { id: 't3', kind: 'blocking', label: 'Bunker Wall (S2)', x: 18, y: 18, w: 6, h: 4, rot: 0 },
      { id: 't4', kind: 'blocking', label: 'Bunker Wall (S2)', x: 36, y: 18, w: 6, h: 4, rot: 0 },
      { id: 't5', kind: 'grass', label: 'Grass (S2)', x: 22, y: 12, w: 5, h: 3, rot: 15 },
      { id: 't6', kind: 'grass', label: 'Grass (S2)', x: 32, y: 24, w: 5, h: 3, rot: -15 },
    ],
    selectedId: null,
    rulerA: null,
    rulerB: null,
  };
  let dragId = null;

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function loadCustom() {
    try {
      const raw = localStorage.getItem(CUSTOM_MISSIONS_KEY);
      if (raw) customMissions = JSON.parse(raw);
    } catch { customMissions = []; }
  }

  function saveCustom() {
    try { localStorage.setItem(CUSTOM_MISSIONS_KEY, JSON.stringify(customMissions)); } catch { /* ignore */ }
  }

  function getMissions() {
    const off = (root.SCTMG_MISSIONS_MAPS && root.SCTMG_MISSIONS_MAPS.OFFICIAL_MISSIONS) || [];
    return [...off, ...customMissions];
  }

  function getDeployments() {
    return (root.SCTMG_MISSIONS_MAPS && root.SCTMG_MISSIONS_MAPS.OFFICIAL_DEPLOYMENTS) || [];
  }

  function getMaps() {
    return (root.SCTMG_MISSIONS_MAPS && root.SCTMG_MISSIONS_MAPS.BATTLEFIELD_MAPS) || [];
  }

  function drawMapCanvas() {
    if (!container) return;
    const canvas = container.querySelector('#scMapCanvas');
    if (!canvas) return;
    const c = canvas.getContext('2d');
    const sz = BOARD_SIZES[mapState.mode] || BOARD_SIZES.Standard;
    const pad = 26;
    const W = canvas.width;
    const H = canvas.height;
    const scale = Math.min((W - pad * 2) / sz.w, (H - pad * 2) / sz.h);
    const ox = (W - sz.w * scale) * 0.5;
    const oy = (H - sz.h * scale) * 0.5;

    const toPx = (ix, iy) => ({ x: ox + ix * scale, y: oy + iy * scale });

    // Outer frame
    c.fillStyle = '#090e1a';
    c.fillRect(0, 0, W, H);

    // Playmat
    c.fillStyle = '#1b2434';
    c.fillRect(ox, oy, sz.w * scale, sz.h * scale);

    // 6" Zone of Influence bands (Red left/bottom, Blue right/top — Standard Entry Edges)
    if (mapState.showZoi) {
      c.fillStyle = 'rgba(239, 68, 68, 0.14)';
      c.fillRect(ox, oy, 6 * scale, sz.h * scale);
      c.fillStyle = 'rgba(56, 189, 248, 0.14)';
      c.fillRect(ox + (sz.w - 6) * scale, oy, 6 * scale, sz.h * scale);
      c.fillStyle = '#fca5a5';
      c.font = '700 10px system-ui, sans-serif';
      c.fillText('RED 6" ZoI', ox + 4, oy + 14);
      c.fillStyle = '#7dd3fc';
      c.textAlign = 'right';
      c.fillText('BLUE 6" ZoI', ox + sz.w * scale - 4, oy + 14);
      c.textAlign = 'left';
    }

    // 3" & 6" Tactical Grid
    for (let x = 0; x <= sz.w; x += 3) {
      c.strokeStyle = x % 6 === 0 ? 'rgba(148, 163, 184, 0.22)' : 'rgba(148, 163, 184, 0.08)';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(ox + x * scale, oy);
      c.lineTo(ox + x * scale, oy + sz.h * scale);
      c.stroke();
    }
    for (let y = 0; y <= sz.h; y += 3) {
      c.strokeStyle = y % 6 === 0 ? 'rgba(148, 163, 184, 0.22)' : 'rgba(148, 163, 184, 0.08)';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(ox, oy + y * scale);
      c.lineTo(ox + sz.w * scale, oy + y * scale);
      c.stroke();
    }

    // Border & Inch Labels
    c.strokeStyle = '#38bdf8';
    c.lineWidth = 2;
    c.strokeRect(ox, oy, sz.w * scale, sz.h * scale);
    c.fillStyle = '#94a3b8';
    c.font = '600 11px monospace';
    c.textAlign = 'center';
    c.fillText(`${sz.w}" × ${sz.h}" (${mapState.mode}) — ${mapState.name}`, W * 0.5, oy - 8);

    // Draw Pieces
    for (const p of mapState.pieces) {
      const pt = toPx(p.x, p.y);
      c.save();
      c.translate(pt.x, pt.y);
      if (p.rot) c.rotate((p.rot * Math.PI) / 180);

      if (p.kind === 'marker') {
        if (mapState.showControlRings) {
          c.strokeStyle = 'rgba(250, 204, 21, 0.35)';
          c.setLineDash([4, 4]);
          c.lineWidth = 1.2;
          c.beginPath();
          c.arc(0, 0, 3 * scale, 0, Math.PI * 2);
          c.stroke();
          c.setLineDash([]);
        }
        c.fillStyle = p.color || '#facc15';
        c.strokeStyle = p.id === mapState.selectedId ? '#ffffff' : '#0f172a';
        c.lineWidth = p.id === mapState.selectedId ? 3 : 2;
        c.beginPath();
        c.arc(0, 0, Math.max(9, 0.65 * scale), 0, Math.PI * 2);
        c.fill();
        c.stroke();
        c.fillStyle = '#090e1a';
        c.font = '800 11px sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(p.label || 'M', 0, 0);
      } else if (p.kind === 'creep') {
        c.fillStyle = 'rgba(168, 85, 247, 0.22)';
        c.strokeStyle = 'rgba(192, 132, 252, 0.7)';
        c.setLineDash([5, 3]);
        c.lineWidth = 1.5;
        c.beginPath();
        c.arc(0, 0, 6 * scale, 0, Math.PI * 2);
        c.fill();
        c.stroke();
        c.setLineDash([]);
        c.fillStyle = '#d8b4fe';
        c.beginPath();
        c.arc(0, 0, 6, 0, Math.PI * 2);
        c.fill();
      } else {
        const pw = (p.w || 6) * scale;
        const ph = (p.h || 4) * scale;
        if (p.kind === 'highground') {
          c.fillStyle = 'rgba(245, 158, 11, 0.26)';
          c.strokeStyle = p.id === mapState.selectedId ? '#ffffff' : '#f59e0b';
        } else if (p.kind === 'grass') {
          c.fillStyle = 'rgba(34, 197, 94, 0.24)';
          c.strokeStyle = p.id === mapState.selectedId ? '#ffffff' : '#22c55e';
        } else {
          c.fillStyle = 'rgba(100, 116, 139, 0.45)';
          c.strokeStyle = p.id === mapState.selectedId ? '#ffffff' : '#94a3b8';
        }
        c.lineWidth = p.id === mapState.selectedId ? 3 : 1.8;
        c.beginPath();
        c.roundRect(-pw * 0.5, -ph * 0.5, pw, ph, 5);
        c.fill();
        c.stroke();
        c.fillStyle = '#f8fafc';
        c.font = '700 10px sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(p.label || p.kind, 0, 0);
      }
      c.restore();
    }

    // Interactive Inch Ruler
    if (mapState.rulerA && mapState.rulerB) {
      const a = toPx(mapState.rulerA.x, mapState.rulerA.y);
      const b = toPx(mapState.rulerB.x, mapState.rulerB.y);
      const distIn = Math.hypot(mapState.rulerB.x - mapState.rulerA.x, mapState.rulerB.y - mapState.rulerA.y);
      c.strokeStyle = '#22d3ee';
      c.lineWidth = 2.5;
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.stroke();
      c.fillStyle = '#0f172a';
      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      c.beginPath();
      c.roundRect(mx - 34, my - 12, 68, 22, 6);
      c.fill();
      c.strokeStyle = '#22d3ee';
      c.lineWidth = 1.2;
      c.stroke();
      c.fillStyle = '#67e8f9';
      c.font = '800 12px monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(`${distIn.toFixed(1)}"`, mx, my - 1);
    }
  }

  const MAP_PRESETS = {
    lost_temple: {
      name: 'Lost Temple Tactical Grid',
      mode: 'Standard',
      pieces: [
        { id: 'm1', kind: 'marker', label: '1', x: 14, y: 10, color: '#ef4444' },
        { id: 'm2', kind: 'marker', label: '2', x: 40, y: 26, color: '#38bdf8' },
        { id: 'm3', kind: 'marker', label: '3', x: 14, y: 26, color: '#ef4444' },
        { id: 'm4', kind: 'marker', label: '4', x: 40, y: 10, color: '#38bdf8' },
        { id: 'm5', kind: 'marker', label: '5', x: 27, y: 18, color: '#facc15' },
        { id: 't1', kind: 'highground', label: 'High Ground (S3)', x: 27, y: 7, w: 10, h: 6, rot: 0 },
        { id: 't2', kind: 'highground', label: 'High Ground (S3)', x: 27, y: 29, w: 10, h: 6, rot: 0 },
        { id: 't3', kind: 'blocking', label: 'Bunker Wall (S2)', x: 18, y: 18, w: 6, h: 4, rot: 0 },
        { id: 't4', kind: 'blocking', label: 'Bunker Wall (S2)', x: 36, y: 18, w: 6, h: 4, rot: 0 },
        { id: 't5', kind: 'grass', label: 'Grass (S2)', x: 22, y: 12, w: 5, h: 3, rot: 15 },
        { id: 't6', kind: 'grass', label: 'Grass (S2)', x: 32, y: 24, w: 5, h: 3, rot: -15 },
      ],
    },
    skirmish_crossfire: {
      name: 'Mar Sara Skirmish Crossfire',
      mode: 'Skirmish',
      pieces: [
        { id: 'm1', kind: 'marker', label: '1', x: 10, y: 10, color: '#ef4444' },
        { id: 'm2', kind: 'marker', label: '2', x: 26, y: 26, color: '#38bdf8' },
        { id: 'm3', kind: 'marker', label: '3', x: 10, y: 26, color: '#ef4444' },
        { id: 'm4', kind: 'marker', label: '4', x: 26, y: 10, color: '#38bdf8' },
        { id: 'm5', kind: 'marker', label: '5', x: 18, y: 18, color: '#facc15' },
        { id: 't1', kind: 'highground', label: 'High Ground (S3)', x: 18, y: 8, w: 8, h: 5, rot: 0 },
        { id: 't2', kind: 'highground', label: 'High Ground (S3)', x: 18, y: 28, w: 8, h: 5, rot: 0 },
        { id: 't3', kind: 'blocking', label: 'Mineral Ridge (S2)', x: 12, y: 18, w: 4, h: 6, rot: 0 },
        { id: 't4', kind: 'blocking', label: 'Mineral Ridge (S2)', x: 24, y: 18, w: 4, h: 6, rot: 0 },
      ],
    },
    canyon_ridge: {
      name: 'Char Volcanic Canyon',
      mode: 'Standard',
      pieces: [
        { id: 'm1', kind: 'marker', label: '1', x: 12, y: 18, color: '#ef4444' },
        { id: 'm2', kind: 'marker', label: '2', x: 42, y: 18, color: '#38bdf8' },
        { id: 'm3', kind: 'marker', label: '3', x: 27, y: 8, color: '#ef4444' },
        { id: 'm4', kind: 'marker', label: '4', x: 27, y: 28, color: '#38bdf8' },
        { id: 'm5', kind: 'marker', label: '5', x: 27, y: 18, color: '#facc15' },
        { id: 't1', kind: 'highground', label: 'Volcanic Mesa (S3)', x: 18, y: 10, w: 9, h: 5, rot: 15 },
        { id: 't2', kind: 'highground', label: 'Volcanic Mesa (S3)', x: 36, y: 26, w: 9, h: 5, rot: 15 },
        { id: 't3', kind: 'creep', label: 'Creep', x: 27, y: 18 },
      ],
    },
  };

  function renderEditor() {
    const sel = mapState.pieces.find((p) => p.id === mapState.selectedId);
    return `
      <div class="card">
        <div class="card-head">
          <h3 class="card-title">🗺️ Interactive StarCraft TMG Battlefield &amp; Deployment Editor</h3>
          <div class="inline-controls">
            <select id="mapPresetSel" class="input-sm" aria-label="Load Tabletop Preset">
              <option value="">⚡ Load Tabletop Preset...</option>
              <option value="lost_temple">🏜️ Lost Temple (Standard 54×36)</option>
              <option value="skirmish_crossfire">⚔️ Mar Sara Crossfire (Skirmish 36×36)</option>
              <option value="canyon_ridge">🌋 Char Volcanic Canyon (Standard 54×36)</option>
              <option value="clear">🧹 Clear All Terrain</option>
            </select>
            <select id="mapModeSel" class="input-sm">
              ${Object.entries(BOARD_SIZES).map(([k, v]) => `<option value="${k}" ${mapState.mode === k ? 'selected' : ''}>${v.label}</option>`).join('')}
            </select>
            <button type="button" id="btnMapPng" class="btn btn-sm btn-primary">📸 Download PNG</button>
          </div>
        </div>
        <div class="card-body">
          <div class="map-toolbar">
            ${[
              ['select', '👆 Select / Drag'],
              ['ruler', '📏 Inch Ruler'],
              ['highground', '⛰️ +High Ground (S3)'],
              ['blocking', '🧱 +Blocking (S2)'],
              ['grass', '🌿 +Grass (S2)'],
              ['creep', '🧬 +Creep Tumor (6")'],
              ['marker', '🎯 +Mission Marker'],
            ].map(([k, lbl]) => `<button type="button" class="btn btn-xs ${mapState.tool === k ? 'btn-primary' : ''}" data-map-tool="${k}">${lbl}</button>`).join('')}
            <label class="chk-inline"><input type="checkbox" id="chkMapZoi" ${mapState.showZoi ? 'checked' : ''} /> 6" ZoI</label>
            <label class="chk-inline"><input type="checkbox" id="chkMapRings" ${mapState.showControlRings ? 'checked' : ''} /> 3" Control Rings</label>
            ${sel ? `
              <button type="button" id="btnMapRotate" class="btn btn-xs">↻ Rotate 15°</button>
              <button type="button" id="btnMapMirror" class="btn btn-xs btn-primary" title="Duplicate selected piece mirrored 180° across center for fair tournament symmetry!">🪞 Mirror</button>
              <button type="button" id="btnMapDelPiece" class="btn btn-xs btn-danger">🗑️ Delete</button>
            ` : ''}
          </div>
          <div class="map-canvas-wrap">
            <canvas id="scMapCanvas" width="900" height="560"></canvas>
          </div>
          <div class="muted" style="font-size:12px;margin-top:6px;">
            Tip: Click terrain/markers in <strong>Select</strong> mode to drag them across the board, switch to <strong>📏 Inch Ruler</strong> to measure exact Shooting/Charge distances, or click anywhere with a terrain tool to drop High Ground (grants Evade!), Blocking Walls, Grass, or Creep Tumors (6" radius)!
          </div>
        </div>
      </div>
    `;
  }

  function renderMissions() {
    const list = getMissions().filter((m) => formatFilter === 'All' || m.format.toLowerCase() === formatFilter.toLowerCase());
    return `
      <div class="card">
        <div class="card-head">
          <h3 class="card-title">📜 Official &amp; Custom Mission Cards (${list.length})</h3>
          <div class="tab-strip">
            ${['All', 'Skirmish', 'Standard', 'Grand Offensive'].map((f) => `<button type="button" class="tab-btn ${formatFilter === f ? 'active' : ''}" data-map-fmt="${f}">${f}</button>`).join('')}
          </div>
        </div>
        <div class="card-body">
          <div class="missions-grid">
            ${list.map((m) => `
              <div class="mission-card">
                <div class="mission-head">
                  <strong>${m.refId ? `#${esc(m.refId)} · ` : ''}${esc(m.name)}</strong>
                  <span class="tag-pill">${esc(m.format)}</span>
                </div>
                <div class="mission-stats">
                  <span>⏱️ ${m.gameLength} Rounds</span>
                  <span>📦 Start Supply: ${m.startingSupply}</span>
                  <span>➕ ${esc(m.extraSupply)}</span>
                </div>
                ${m.missionParams ? `<div class="mission-block"><strong>Parameters:</strong> ${esc(m.missionParams)}</div>` : ''}
                ${m.scoringConditions ? `<div class="mission-block"><strong>Scoring:</strong> ${esc(m.scoringConditions).replace(/\n/g, '<br/>')}</div>` : ''}
                <div style="margin-top:8px;">
                  <button type="button" class="btn btn-xs btn-primary" data-send-mission-sb="${esc(m.id)}">🏆 Load in Scoreboard</button>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function renderDeployments() {
    const list = getDeployments().filter((d) => formatFilter === 'All' || d.gameSize.toLowerCase() === formatFilter.toLowerCase());
    return `
      <div class="card">
        <div class="card-head">
          <h3 class="card-title">📐 Official Deployment Maps (${list.length})</h3>
          <div class="tab-strip">
            ${['All', 'Skirmish', 'Standard', 'Grand Offensive'].map((f) => `<button type="button" class="tab-btn ${formatFilter === f ? 'active' : ''}" data-map-fmt="${f}">${f}</button>`).join('')}
          </div>
        </div>
        <div class="card-body">
          <div class="deploy-grid">
            ${list.map((d) => `
              <div class="deploy-card">
                <div class="mission-head"><strong>${esc(d.name)}</strong><span class="tag-pill">${esc(d.gameSize)}</span></div>
                ${d.frontUrl ? `<img src="${esc(d.frontUrl)}" alt="${esc(d.name)} deployment map" loading="lazy" class="deploy-img" />` : '<div class="muted">No preview image</div>'}
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function renderBrowseMaps() {
    const list = getMaps().filter((m) => formatFilter === 'All' || m.mode.toLowerCase() === formatFilter.toLowerCase());
    return `
      <div class="card">
        <div class="card-head">
          <h3 class="card-title">🌍 Approved Official &amp; Community Maps (${list.length})</h3>
          <div class="tab-strip">
            ${['All', 'Skirmish', 'Standard', 'Grand Offensive'].map((f) => `<button type="button" class="tab-btn ${formatFilter === f ? 'active' : ''}" data-map-fmt="${f}">${f}</button>`).join('')}
          </div>
        </div>
        <div class="card-body">
          <div class="deploy-grid">
            ${list.slice(0, 30).map((mp) => `
              <div class="deploy-card">
                <div class="mission-head">
                  <strong>${esc(mp.name)}</strong>
                  <span>${mp.isOfficial ? '<span class="unique-pill">OFFICIAL</span> ' : ''}<span class="tag-pill">${esc(mp.mode)}</span></span>
                </div>
                <div class="muted" style="font-size:11.5px;margin-bottom:6px;">Seed: <code>${esc(mp.id)}</code> · By ${esc(mp.author)} · ${mp.itemsCount} terrain pieces · ▲ ${mp.upvotes}</div>
                ${mp.thumbnailUrl ? `<img src="${esc(mp.thumbnailUrl)}" alt="${esc(mp.name)}" loading="lazy" class="deploy-img" />` : ''}
              </div>
            `).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function renderMissionCreator() {
    return `
      <div class="card">
        <div class="card-head"><h3 class="card-title">✍️ Custom Mission Creator</h3></div>
        <div class="card-body">
          <form id="scMissionCreatorForm" class="creator-form">
            <div class="form-row-2">
              <div><label class="field-lbl">Mission Name *</label><input required name="name" class="input-full" placeholder="e.g. Koprulu Relay Hold" /></div>
              <div><label class="field-lbl">Format</label><select name="format" class="input-full"><option>Skirmish</option><option selected>Standard</option><option>Grand Offensive</option></select></div>
            </div>
            <div class="form-row-3">
              <div><label class="field-lbl">Game Length (Rounds)</label><input type="number" name="gameLength" class="input-full" value="5" min="3" max="8" /></div>
              <div><label class="field-lbl">Starting Supply</label><input type="number" name="startingSupply" class="input-full" value="6" min="2" max="20" /></div>
              <div><label class="field-lbl">Extra Supply / Round</label><input name="extraSupply" class="input-full" value="2 per round" /></div>
            </div>
            <div><label class="field-lbl">Mission Parameters *</label><textarea required name="missionParams" rows="3" class="input-full" placeholder="Describe Mission Marker activation, special terrain rules..."></textarea></div>
            <div><label class="field-lbl">Scoring Conditions *</label><textarea required name="scoringConditions" rows="3" class="input-full" placeholder="Describe how VP are scored each round and at end of game..."></textarea></div>
            <button type="submit" class="btn btn-primary">💾 Save Custom Mission</button>
          </form>
        </div>
      </div>
    `;
  }

  function render() {
    if (!container) return;
    container.innerHTML = `
      <div class="card ab-header-bar">
        <div class="ab-subnav">
          <div class="tab-strip">
            <button type="button" class="tab-btn ${subTab === 'editor' ? 'active' : ''}" data-tw-tab="editor">🗺️ Interactive Map Editor</button>
            <button type="button" class="tab-btn ${subTab === 'missions' ? 'active' : ''}" data-tw-tab="missions">📜 Missions (${getMissions().length})</button>
            <button type="button" class="tab-btn ${subTab === 'deployments' ? 'active' : ''}" data-tw-tab="deployments">📐 Deployments (${getDeployments().length})</button>
            <button type="button" class="tab-btn ${subTab === 'maps' ? 'active' : ''}" data-tw-tab="maps">🌍 Browse Maps (${getMaps().length})</button>
            <button type="button" class="tab-btn ${subTab === 'creator' ? 'active' : ''}" data-tw-tab="creator">✍️ Mission Creator</button>
          </div>
          <span class="muted">Synced from sc.starcraft-tmg.com Tools of War</span>
        </div>
        <div class="beginner-helper-strip" style="margin:8px 0 0;">
          🌱 <strong>Table Setup Tip:</strong> New players should start on a <strong>Skirmish (36"×36")</strong> table! Pick any official <strong>Mission</strong> and click <em>Send to Live Scoreboard</em> to auto-configure Rounds &amp; Supply Pool.
        </div>
      </div>
      ${subTab === 'editor' ? renderEditor() : (
        subTab === 'missions' ? renderMissions() : (
          subTab === 'deployments' ? renderDeployments() : (
            subTab === 'maps' ? renderBrowseMaps() : renderMissionCreator()
          )))}
    `;
    bindEvents();
    if (subTab === 'editor') drawMapCanvas();
  }

  function getBoardCoords(canvas, clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    const px = (clientX - rect.left) * (canvas.width / rect.width);
    const py = (clientY - rect.top) * (canvas.height / rect.height);
    const sz = BOARD_SIZES[mapState.mode] || BOARD_SIZES.Standard;
    const pad = 26;
    const scale = Math.min((canvas.width - pad * 2) / sz.w, (canvas.height - pad * 2) / sz.h);
    const ox = (canvas.width - sz.w * scale) * 0.5;
    const oy = (canvas.height - sz.h * scale) * 0.5;
    return {
      x: Math.max(0, Math.min(sz.w, (px - ox) / scale)),
      y: Math.max(0, Math.min(sz.h, (py - oy) / scale)),
    };
  }

  function bindEvents() {
    if (!container) return;
    container.querySelectorAll('[data-tw-tab]').forEach((b) => b.addEventListener('click', () => { subTab = b.dataset.twTab; render(); }));
    container.querySelectorAll('[data-map-fmt]').forEach((b) => b.addEventListener('click', () => { formatFilter = b.dataset.mapFmt; render(); }));
    container.querySelectorAll('[data-map-tool]').forEach((b) => b.addEventListener('click', () => { mapState.tool = b.dataset.mapTool; render(); }));
    container.querySelectorAll('[data-send-mission-sb]').forEach((b) => b.addEventListener('click', () => {
      const m = getMissions().find((x) => x.id === b.dataset.sendMissionSb);
      if (m && callbacks.onSelectMission) callbacks.onSelectMission(m);
    }));

    const presetSel = container.querySelector('#mapPresetSel');
    if (presetSel) presetSel.addEventListener('change', (e) => {
      const key = e.target.value;
      if (!key) return;
      if (key === 'clear') {
        mapState.pieces = [];
        mapState.selectedId = null;
      } else if (MAP_PRESETS[key]) {
        const pr = MAP_PRESETS[key];
        mapState.name = pr.name;
        mapState.mode = pr.mode;
        mapState.pieces = pr.pieces.map((p) => ({ ...p }));
        mapState.selectedId = null;
      }
      render();
      if (callbacks.onToast) callbacks.onToast(`🗺️ Loaded tabletop layout: ${key === 'clear' ? 'Blank Table' : mapState.name}`);
    });
    const modeSel = container.querySelector('#mapModeSel');
    if (modeSel) modeSel.addEventListener('change', (e) => { mapState.mode = e.target.value; drawMapCanvas(); });
    const chkZoi = container.querySelector('#chkMapZoi');
    if (chkZoi) chkZoi.addEventListener('change', (e) => { mapState.showZoi = e.target.checked; drawMapCanvas(); });
    const chkRings = container.querySelector('#chkMapRings');
    if (chkRings) chkRings.addEventListener('change', (e) => { mapState.showControlRings = e.target.checked; drawMapCanvas(); });
    const btnRot = container.querySelector('#btnMapRotate');
    if (btnRot) btnRot.addEventListener('click', () => {
      const p = mapState.pieces.find((x) => x.id === mapState.selectedId);
      if (p) { p.rot = ((p.rot || 0) + 15) % 360; drawMapCanvas(); }
    });
    const btnMirror = container.querySelector('#btnMapMirror');
    if (btnMirror) btnMirror.addEventListener('click', () => {
      const p = mapState.pieces.find((x) => x.id === mapState.selectedId);
      if (!p) return;
      const sz = BOARD_SIZES[mapState.mode] || BOARD_SIZES.Standard;
      const copy = {
        ...p,
        id: 'mir-' + Date.now(),
        x: Math.max(1, Math.min(sz.w - 1, +(sz.w - p.x).toFixed(1))),
        y: Math.max(1, Math.min(sz.h - 1, +(sz.h - p.y).toFixed(1))),
        rot: p.rot ? (360 - p.rot) % 360 : 0,
      };
      mapState.pieces.push(copy);
      mapState.selectedId = copy.id;
      render();
      if (callbacks.onToast) callbacks.onToast('🪞 Mirrored terrain piece symmetrically across center!');
    });
    const btnDel = container.querySelector('#btnMapDelPiece');
    if (btnDel) btnDel.addEventListener('click', () => {
      mapState.pieces = mapState.pieces.filter((x) => x.id !== mapState.selectedId);
      mapState.selectedId = null;
      render();
    });
    const btnPng = container.querySelector('#btnMapPng');
    if (btnPng) btnPng.addEventListener('click', () => {
      const canvas = container.querySelector('#scMapCanvas');
      if (!canvas) return;
      const a = document.createElement('a');
      a.download = `starcraft-tmg-map-${mapState.mode.toLowerCase()}.png`;
      a.href = canvas.toDataURL('image/png');
      a.click();
    });

    const canvas = container.querySelector('#scMapCanvas');
    if (canvas) {
      canvas.addEventListener('pointerdown', (e) => {
        const pt = getBoardCoords(canvas, e.clientX, e.clientY);
        if (mapState.tool === 'ruler') {
          mapState.rulerA = pt;
          mapState.rulerB = pt;
          dragId = '__ruler__';
          drawMapCanvas();
          return;
        }
        if (mapState.tool !== 'select') {
          const id = 'p-' + Math.random().toString(36).slice(2, 7);
          const defaults = {
            highground: { label: 'High Ground (S3)', w: 9, h: 6 },
            blocking: { label: 'Blocking (S2)', w: 6, h: 4 },
            grass: { label: 'Grass (S2)', w: 5, h: 3 },
            creep: { label: 'Creep', w: 2, h: 2 },
            marker: { label: String(mapState.pieces.filter((x) => x.kind === 'marker').length + 1), color: '#facc15' },
          }[mapState.tool];
          mapState.pieces.push({ id, kind: mapState.tool, x: +pt.x.toFixed(1), y: +pt.y.toFixed(1), rot: 0, ...defaults });
          mapState.selectedId = id;
          mapState.tool = 'select';
          render();
          return;
        }
        const hit = [...mapState.pieces].reverse().find((p) => {
          const r = p.kind === 'marker' ? 2.2 : Math.max(p.w || 4, p.h || 4) * 0.55;
          return Math.hypot(p.x - pt.x, p.y - pt.y) <= r;
        });
        mapState.selectedId = hit ? hit.id : null;
        dragId = hit ? hit.id : null;
        render();
      });
      canvas.addEventListener('pointermove', (e) => {
        if (!dragId) return;
        const pt = getBoardCoords(canvas, e.clientX, e.clientY);
        if (dragId === '__ruler__') {
          mapState.rulerB = pt;
          drawMapCanvas();
          return;
        }
        const p = mapState.pieces.find((x) => x.id === dragId);
        if (p) {
          p.x = Math.round(pt.x * 2) / 2;
          p.y = Math.round(pt.y * 2) / 2;
          drawMapCanvas();
        }
      });
    }

    const form = container.querySelector('#scMissionCreatorForm');
    if (form) {
      form.addEventListener('submit', (e) => {
        e.preventDefault();
        const fd = new FormData(form);
        customMissions.push({
          id: 'custom-' + Date.now(),
          refId: 'Custom',
          name: String(fd.get('name') || 'Custom Mission').trim(),
          format: String(fd.get('format') || 'Standard'),
          gameLength: Number(fd.get('gameLength')) || 5,
          startingSupply: Number(fd.get('startingSupply')) || 6,
          extraSupply: String(fd.get('extraSupply') || '2 per round'),
          missionParams: String(fd.get('missionParams') || ''),
          scoringConditions: String(fd.get('scoringConditions') || ''),
        });
        saveCustom();
        subTab = 'missions';
        render();
        if (callbacks.onToast) callbacks.onToast('✅ Custom Mission saved!');
      });
    }
  }

  let globalPointerBound = false;

  function init(el, cbs) {
    container = el;
    callbacks = cbs || {};
    loadCustom();
    if (!globalPointerBound && typeof window !== 'undefined') {
      globalPointerBound = true;
      window.addEventListener('pointerup', () => { dragId = null; });
    }
    render();
  }

  return { init, render };
}));
