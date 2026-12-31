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
  const MAP_TOOLS = [
    ['select', 'Select / Drag'],
    ['los', '2D LoS Tester'],
    ['ruler', 'Inch Ruler'],
    ['unit', 'Drop Unit Base'],
    ['blast', 'Add Blast (BT)'],
    ['flamer', 'Add Flamer (FT 8")'],
    ['highground', 'Add High Ground (S3)'],
    ['blocking', 'Add Blocking (S2)'],
    ['grass', 'Add Grass (S2)'],
    ['creep', 'Add Creep (6")'],
    ['marker', 'Add Marker'],
  ];

  let container = null;
  let callbacks = {};
  let subTab = 'editor'; // editor | skirmish | missions | deployments | maps | creator
  let formatFilter = 'All';
  let customMissions = [];

  // Interactive Map Editor State
  let mapState = {
    name: 'Lost Temple Tactical Grid',
    mode: 'Standard',
    tool: 'select', // select | los | ruler | unit | blast | flamer | highground | blocking | grass | creep | marker
    dropUnitId: 'marine',
    dropSide: 'A', // A | B
    showZoi: true,
    showControlRings: true,
    losA: { x: 11, y: 18, size: 2, flying: false, label: 'Shooter A' },
    losB: { x: 26, y: 18, size: 2, flying: false, label: 'Target B' },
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
  const mapSpriteCache = new Map();

  function getUnitBaseRadiusIn(unitId) {
    const mm = (root.SCTMG_MODELS && root.SCTMG_MODELS.getModelMeta)
      ? (root.SCTMG_MODELS.getModelMeta(unitId).baseWidthMm || 32)
      : 32;
    return +(mm / 25.4 / 2).toFixed(2);
  }

  function countUnitsInBlastTemplate(tpl, pieces) {
    const rTpl = Number(tpl && tpl.radius) || 2.0; // Official Blast Template (~4" diameter -> 2" radius)
    const hit = [];
    for (const p of (pieces || [])) {
      if (p.kind !== 'unit') continue;
      const rUnit = Number(p.radiusIn) || 0.63;
      if (Math.hypot(p.x - tpl.x, p.y - tpl.y) <= rTpl + rUnit) hit.push(p);
    }
    return { count: hit.length, hitIds: hit.map((x) => x.id) };
  }

  function countUnitsInFlamerTemplate(tpl, pieces) {
    const len = Number(tpl && tpl.length) || 8.0; // Official 8" Flamer teardrop cone
    const halfAngleRad = ((Number(tpl && tpl.halfAngleDeg) || 20) * Math.PI) / 180;
    const dirRad = ((Number(tpl && tpl.rot) || 0) * Math.PI) / 180;
    const dxDir = Math.cos(dirRad);
    const dyDir = Math.sin(dirRad);
    const hit = [];
    for (const p of (pieces || [])) {
      if (p.kind !== 'unit') continue;
      const vx = p.x - tpl.x;
      const vy = p.y - tpl.y;
      const d = Math.hypot(vx, vy);
      const rUnit = Number(p.radiusIn) || 0.63;
      if (d <= 0.01) { hit.push(p); continue; }
      if (d > len + rUnit) continue;
      const dot = (vx * dxDir + vy * dyDir) / d;
      const angle = Math.acos(Math.max(-1, Math.min(1, dot)));
      const angularPad = Math.asin(Math.min(1, rUnit / Math.max(rUnit, d)));
      if (angle <= halfAngleRad + angularPad) hit.push(p);
    }
    return { count: hit.length, hitIds: hit.map((x) => x.id) };
  }

  function getTemplateHitSummary(pieces) {
    const allHitIds = new Set();
    let maxHits = 0;
    let templateCount = 0;
    for (const p of (pieces || [])) {
      if (p.kind === 'blast') {
        templateCount++;
        const res = countUnitsInBlastTemplate(p, pieces);
        maxHits = Math.max(maxHits, res.count);
        res.hitIds.forEach((id) => allHitIds.add(id));
      } else if (p.kind === 'flamer') {
        templateCount++;
        const res = countUnitsInFlamerTemplate(p, pieces);
        maxHits = Math.max(maxHits, res.count);
        res.hitIds.forEach((id) => allHitIds.add(id));
      }
    }
    return { templateCount, maxHits, allHitIds };
  }

  // ==================== OFFICIAL PART 7.1 2D LINE-OF-SIGHT & COVER EVALUATOR ====================
  function getTerrainSize(piece) {
    if (!piece) return 0;
    if (piece.size != null) return Number(piece.size) || 0;
    if (piece.kind === 'highground') return 3;
    if (piece.kind === 'blocking' || piece.kind === 'grass') return 2;
    return 0;
  }

  function toPieceLocal(pt, piece) {
    const dx = pt.x - piece.x;
    const dy = pt.y - piece.y;
    const rad = -((piece.rot || 0) * Math.PI) / 180;
    const c = Math.cos(rad);
    const s = Math.sin(rad);
    return { x: dx * c - dy * s, y: dx * s + dy * c };
  }

  function distPointToPiece(pt, piece) {
    const lp = toPieceLocal(pt, piece);
    const hw = (piece.w || 6) * 0.5;
    const hh = (piece.h || 4) * 0.5;
    const ox = Math.max(0, Math.abs(lp.x) - hw);
    const oy = Math.max(0, Math.abs(lp.y) - hh);
    return Math.hypot(ox, oy);
  }

  function pointInPiece(pt, piece) {
    return distPointToPiece(pt, piece) <= 0.001;
  }

  function segmentIntersectsPiece(a, b, piece) {
    const p0 = toPieceLocal(a, piece);
    const p1 = toPieceLocal(b, piece);
    const hw = (piece.w || 6) * 0.5;
    const hh = (piece.h || 4) * 0.5;
    const dx = p1.x - p0.x;
    const dy = p1.y - p0.y;
    let t0 = 0;
    let t1 = 1;
    const clip = (p, q) => {
      if (Math.abs(p) < 1e-9) return q >= 0;
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
      return true;
    };
    if (!clip(-dx, p0.x + hw)) return false;
    if (!clip(dx, hw - p0.x)) return false;
    if (!clip(-dy, p0.y + hh)) return false;
    if (!clip(dy, hh - p0.y)) return false;
    return t0 <= t1;
  }

  /**
   * Evaluates official StarCraft TMG Part 7.1 2D Top-Down Line of Sight & Cover:
   *  - Effective Size = Model Size + Terrain Size (when Ground model stands on terrain)
   *  - Full Cover: ray passes through terrain with Size >= max(effSizeA, effSizeB) (ignored by Flying)
   *  - Direct Cover: ray passes through terrain within 1" of either model with terrain Size >= that model's effSize
   *    (EXCEPT Close Quarters: both models within 1" of same terrain AND within 3" of each other!)
   *  - High Ground Cover: Target on Size 3+ terrain gains EVADE vs ranged attacks from lower elevation (Flying never gets it)
   */
  function evaluate2dLos(modelA, modelB, pieces) {
    const aPt = {
      ...(modelA || {}),
      x: Number.isFinite(Number(modelA && modelA.x)) ? Number(modelA.x) : 0,
      y: Number.isFinite(Number(modelA && modelA.y)) ? Number(modelA.y) : 0,
    };
    const bPt = {
      ...(modelB || {}),
      x: Number.isFinite(Number(modelB && modelB.x)) ? Number(modelB.x) : 0,
      y: Number.isFinite(Number(modelB && modelB.y)) ? Number(modelB.y) : 0,
    };
    modelA = aPt;
    modelB = bPt;
    const terrain = (pieces || []).filter((p) => getTerrainSize(p) >= 1);
    const dist = +Math.hypot(modelB.x - modelA.x, modelB.y - modelA.y).toFixed(1);
    const flyA = Boolean(modelA.flying);
    const flyB = Boolean(modelB.flying);

    let standA = null;
    let standB = null;
    for (const p of terrain) {
      if (!flyA && pointInPiece(modelA, p) && (!standA || getTerrainSize(p) > getTerrainSize(standA))) standA = p;
      if (!flyB && pointInPiece(modelB, p) && (!standB || getTerrainSize(p) > getTerrainSize(standB))) standB = p;
    }

    const elevA = standA ? getTerrainSize(standA) : 0;
    const elevB = standB ? getTerrainSize(standB) : 0;
    const effSizeA = (Number(modelA.size) || 2) + elevA;
    const effSizeB = (Number(modelB.size) || 2) + elevB;
    const targetHighGroundEvade = !flyB && elevB >= 3 && elevB > elevA;

    let blocked = false;
    let reason = 'VISIBLE';
    let closeQuarters = false;
    let flyingIgnoredTerrain = false;
    const hitPieces = [];

    // Official Part 7.1.1 Elevation Dead Zone: High Ground (Size 3+) <-> Ground-Level model within 1" of same cliff base
    if (!flyA && !flyB) {
      const dz = (standA && elevA >= 3 && elevB === 0)
        ? { hg: standA, low: modelB }
        : ((standB && elevB >= 3 && elevA === 0) ? { hg: standB, low: modelA } : null);
      if (dz && distPointToPiece(dz.low, dz.hg) <= 1.0) {
        if (dist <= 3.0) {
          closeQuarters = true;
        } else {
          blocked = true;
          reason = 'ELEVATION_DEAD_ZONE';
          hitPieces.push({ id: dz.hg.id, label: dz.hg.label || dz.hg.kind, size: getTerrainSize(dz.hg) });
        }
      }
    }

    if (!blocked) {
      for (const p of terrain) {
        if (p === standA && p === standB) continue;
        if (!segmentIntersectsPiece(modelA, modelB, p)) continue;
        const tSize = getTerrainSize(p);
        hitPieces.push({ id: p.id, label: p.label || p.kind, size: tSize });

        if (flyA || flyB) {
          if (tSize >= Math.max(effSizeA, effSizeB)) flyingIgnoredTerrain = true;
          continue;
        }

        // Full Cover check (neither model standing on top of this obstacle)
        if (p !== standA && p !== standB && tSize >= Math.max(effSizeA, effSizeB)) {
          blocked = true;
          reason = 'FULL_COVER';
          break;
        }

        // Direct Cover check (within 1" of terrain whose Size >= that model's Effective Size)
        if (p !== standA && p !== standB) {
          const dA = distPointToPiece(modelA, p);
          const dB = distPointToPiece(modelB, p);
          if (dA <= 1.0 && dB <= 1.0 && dist <= 3.0) {
            closeQuarters = true;
            continue;
          }
          if ((dA <= 1.0 && tSize >= effSizeA) || (dB <= 1.0 && tSize >= effSizeB)) {
            blocked = true;
            reason = 'DIRECT_COVER';
            break;
          }
        }
      }
    }

    let summary = `✔ VISIBLE (${dist}") — Clear 2D Line of Sight`;
    if (blocked && reason === 'FULL_COVER') {
      summary = `✖ BLOCKED (Full Cover · ${dist}") — Terrain Size ≥ max Eff. Size (${Math.max(effSizeA, effSizeB)}) blocks LoS!`;
    } else if (blocked && reason === 'DIRECT_COVER') {
      summary = `✖ BLOCKED (Direct Cover · ${dist}") — Model within 1" behind terrain of Size ≥ Effective Size!`;
    } else if (blocked && reason === 'ELEVATION_DEAD_ZONE') {
      summary = `✖ BLOCKED (Elevation Dead Zone · ${dist}") — Ground model within 1" of High Ground cliff base (>3" away)!`;
    } else if (targetHighGroundEvade) {
      summary = `⛰️ VISIBLE + HIGH GROUND EVADE (${dist}") — Target on Size 3+ cliff gets EVADE vs lower ranged attacks!`;
    } else if (flyingIgnoredTerrain) {
      summary = `✈️ VISIBLE (${dist}") — Flying unit ignores Full & Direct Cover terrain!`;
    } else if (closeQuarters) {
      summary = `⚔️ VISIBLE (Close Quarters · ${dist}") — Both units within 1" of terrain & 3" of each other (ignores Direct Cover & Dead Zone)!`;
    }

    return {
      visible: !blocked,
      blocked,
      reason,
      distanceInches: dist,
      effSizeA,
      effSizeB,
      targetHighGroundEvade,
      closeQuarters,
      flyingIgnoredTerrain,
      hitPieces,
      summary,
    };
  }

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
    const markerScale = Math.max(1, W / ((canvas.clientWidth || W) * 1.2));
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

    // Precompute Blast / Flamer template hits so touched units glow orange!
    const tplSum = getTemplateHitSummary(mapState.pieces);

    // Draw Pieces (Terrain & Markers first, then Templates, then True-Scale Units on top!)
    const orderedPieces = [
      ...mapState.pieces.filter((p) => !['blast', 'flamer', 'unit'].includes(p.kind)),
      ...mapState.pieces.filter((p) => p.kind === 'blast' || p.kind === 'flamer'),
      ...mapState.pieces.filter((p) => p.kind === 'unit'),
    ];
    for (const p of orderedPieces) {
      const pt = toPx(p.x, p.y);
      c.save();
      c.translate(pt.x, pt.y);
      if (p.rot && p.kind !== 'unit') c.rotate((p.rot * Math.PI) / 180);

      if (p.kind === 'unit') {
        const rPx = Math.max(9, (p.radiusIn || 0.63) * scale);
        const isHit = tplSum.allHitIds.has(p.id);
        const col = isHit ? '#f97316' : (p.side === 'B' ? '#f43f5e' : '#38bdf8');
        c.fillStyle = isHit ? 'rgba(249, 115, 22, 0.34)' : (p.side === 'B' ? 'rgba(244, 63, 94, 0.22)' : 'rgba(56, 189, 248, 0.22)');
        c.strokeStyle = p.id === mapState.selectedId ? '#ffffff' : col;
        c.lineWidth = p.id === mapState.selectedId ? 3 : 2.2;
        c.beginPath();
        c.arc(0, 0, rPx, 0, Math.PI * 2);
        c.fill();
        c.stroke();

        // Draw real HD-2D sprite centered on true-scale base
        const sprSrc = (root.SCTMG_MODELS && root.SCTMG_MODELS.getSpritePath) ? root.SCTMG_MODELS.getSpritePath(p.unitId) : '';
        if (sprSrc && typeof Image !== 'undefined') {
          let entry = mapSpriteCache.get(p.unitId);
          if (entry?.src !== sprSrc) {
            const img = new Image();
            img.onload = () => drawMapCanvas();
            img.src = sprSrc;
            entry = { src: sprSrc, img };
            mapSpriteCache.set(p.unitId, entry);
          }
          const { img } = entry;
          if (img.complete && img.naturalWidth > 0) {
            const maxHeight = Math.max(24, rPx * 1.9);
            const fit = Math.min(maxHeight / img.naturalHeight, maxHeight * 1.4 / img.naturalWidth);
            const sw = img.naturalWidth * fit;
            const sh = img.naturalHeight * fit;
            c.drawImage(img, -sw * 0.5, -sh * 0.65, sw, sh);
          }
        }
        c.fillStyle = '#090e1a';
        c.beginPath();
        c.roundRect(-24, rPx + 2, 48, 13, 4);
        c.fill();
        c.fillStyle = isHit ? '#fdba74' : '#e2e8f0';
        c.font = '800 8.5px monospace';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(`${p.baseMm || '32mm'}${isHit ? ' 💥' : ''}`, 0, rPx + 8.5);
      } else if (p.kind === 'blast') {
        const rPx = (p.radius || 2.0) * scale;
        const cnt = countUnitsInBlastTemplate(p, mapState.pieces).count;
        c.fillStyle = 'rgba(249, 115, 22, 0.22)';
        c.strokeStyle = p.id === mapState.selectedId ? '#ffffff' : '#f97316';
        c.lineWidth = p.id === mapState.selectedId ? 3 : 2;
        c.setLineDash([5, 3]);
        c.beginPath();
        c.arc(0, 0, rPx, 0, Math.PI * 2);
        c.fill();
        c.stroke();
        c.setLineDash([]);
        c.fillStyle = '#fed7aa';
        c.font = '800 10.5px sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(`💥 BT (${cnt} hit)`, 0, 0);
      } else if (p.kind === 'flamer') {
        const lenPx = (p.length || 8.0) * scale;
        const halfRad = ((p.halfAngleDeg || 20) * Math.PI) / 180;
        const cnt = countUnitsInFlamerTemplate(p, mapState.pieces).count;
        c.fillStyle = 'rgba(239, 68, 68, 0.24)';
        c.strokeStyle = p.id === mapState.selectedId ? '#ffffff' : '#ef4444';
        c.lineWidth = p.id === mapState.selectedId ? 3 : 2;
        c.beginPath();
        c.moveTo(0, 0);
        c.arc(0, 0, lenPx, -halfRad, halfRad);
        c.closePath();
        c.fill();
        c.stroke();
        c.fillStyle = '#fecaca';
        c.font = '800 10.5px sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(`🔥 FT 8" (${cnt} hit)`, lenPx * 0.56, 0);
      } else if (p.kind === 'marker') {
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
        c.arc(0, 0, Math.max(9 * markerScale, 0.65 * scale), 0, Math.PI * 2);
        c.fill();
        c.stroke();
        c.fillStyle = '#090e1a';
        c.font = `800 ${11 * markerScale}px sans-serif`;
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

    // Interactive 2D Line-of-Sight & Cover Tester Overlay
    if (mapState.tool === 'los') {
      const los = evaluate2dLos(mapState.losA, mapState.losB, mapState.pieces);
      const a = toPx(mapState.losA.x, mapState.losA.y);
      const b = toPx(mapState.losB.x, mapState.losB.y);
      const rayCol = los.blocked ? '#ef4444' : (los.targetHighGroundEvade ? '#facc15' : '#22c55e');

      // Glow ray
      c.save();
      c.strokeStyle = rayCol;
      c.lineWidth = 3.2;
      if (los.blocked) c.setLineDash([7, 5]);
      c.beginPath();
      c.moveTo(a.x, a.y);
      c.lineTo(b.x, b.y);
      c.stroke();
      c.setLineDash([]);

      // Draw draggable Model A & Model B bases
      for (const [m, pt, col, tag] of [
        [mapState.losA, a, '#38bdf8', 'A'],
        [mapState.losB, b, '#fb923c', 'B'],
      ]) {
        const r = Math.max(12, (0.65 + (m.size || 2) * 0.16) * scale);
        c.fillStyle = col;
        c.globalAlpha = 0.28;
        c.beginPath();
        c.arc(pt.x, pt.y, r + 4, 0, Math.PI * 2);
        c.fill();
        c.globalAlpha = 1;
        c.fillStyle = '#090e1a';
        c.strokeStyle = col;
        c.lineWidth = 3;
        c.beginPath();
        c.arc(pt.x, pt.y, r, 0, Math.PI * 2);
        c.fill();
        c.stroke();
        c.fillStyle = '#f8fafc';
        c.font = '800 11px sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(`${tag}(S${m.size}${m.flying ? '✈' : ''})`, pt.x, pt.y);
      }

      // Midpoint distance badge
      const mx = (a.x + b.x) * 0.5;
      const my = (a.y + b.y) * 0.5;
      c.fillStyle = '#090e1a';
      c.beginPath();
      c.roundRect(mx - 48, my - 13, 96, 24, 6);
      c.fill();
      c.strokeStyle = rayCol;
      c.lineWidth = 1.6;
      c.stroke();
      c.fillStyle = rayCol;
      c.font = '800 11px monospace';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(`${los.blocked ? '✖' : '✔'} ${los.distanceInches}"`, mx, my - 1);
      c.restore();

      const verdictEl = container.querySelector('#losVerdictBanner');
      if (verdictEl) {
        verdictEl.className = `los-verdict-banner ${los.blocked ? 'los-blocked' : (los.targetHighGroundEvade ? 'los-hg' : 'los-clear')}`;
        verdictEl.innerHTML = `<strong>${esc(los.summary)}</strong> <span class="muted">· Eff. Size A: <b>${los.effSizeA}</b> vs B: <b>${los.effSizeB}</b></span>`;
      }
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

  /**
   * v5.0.0: Procedural 180°-Symmetrical Tournament Map Generator
   * Guarantees >=3.0" clearance between major terrain pieces (Archon Studio Part 7) & clear 6" Entry Edges!
   */
  function generateSymmetricalTournamentMap(modeName, seed) {
    const mode = BOARD_SIZES[modeName] ? modeName : 'Standard';
    const sz = BOARD_SIZES[mode];
    const cx = sz.w * 0.5;
    const cy = sz.h * 0.5;
    // Deterministic Mulberry32 PRNG when seed provided, else Math.random
    let st = (Number(seed) || Math.floor(Math.random() * 1e9)) >>> 0;
    const rand = () => {
      st = (st + 0x6D2B79F5) >>> 0;
      let t = Math.imul(st ^ (st >>> 15), 1 | st);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    const mX = Math.max(8, Math.round(sz.w * 0.26));
    const mY = Math.max(8, Math.round(sz.h * 0.28));
    const pieces = [
      { id: 'm1', kind: 'marker', label: '1', x: mX, y: mY, color: '#ef4444' },
      { id: 'm2', kind: 'marker', label: '2', x: sz.w - mX, y: sz.h - mY, color: '#38bdf8' },
      { id: 'm3', kind: 'marker', label: '3', x: mX, y: sz.h - mY, color: '#ef4444' },
      { id: 'm4', kind: 'marker', label: '4', x: sz.w - mX, y: mY, color: '#38bdf8' },
      { id: 'm5', kind: 'marker', label: '5', x: cx, y: cy, color: '#facc15' },
    ];

    const terrainSpecs = [
      { kind: 'highground', label: 'High Ground (S3)', w: mode === 'Skirmish' ? 7 : 9, h: 5 },
      { kind: 'blocking', label: 'Bunker Wall (S2)', w: 6, h: 3.5 },
      { kind: 'blocking', label: 'Barricade (S2)', w: 5, h: 3 },
      { kind: 'grass', label: 'Grass Cover (S2)', w: 5, h: 3 },
    ];

    const terrainPlaced = [];
    const clearsAll = (cand) => {
      const margin = 3.0;
      const hw = cand.w * 0.5;
      const hh = cand.h * 0.5;
      if (cand.x - hw < 6.5 || cand.x + hw > sz.w - 6.5 || cand.y - hh < 2.0 || cand.y + hh > sz.h - 2.0) return false;
      for (const ex of terrainPlaced) {
        const dx = Math.abs(cand.x - ex.x) - (hw + ex.w * 0.5);
        const dy = Math.abs(cand.y - ex.y) - (hh + ex.h * 0.5);
        const edgeDist = Math.hypot(Math.max(0, dx), Math.max(0, dy));
        if (edgeDist < margin) return false;
      }
      // Don't drop blocking walls straight on top of center marker M5
      if (cand.kind === 'blocking' && Math.hypot(cand.x - cx, cand.y - cy) < (Math.max(hw, hh) + 1.8)) return false;
      return true;
    };

    let idx = 1;
    for (const sp of terrainSpecs) {
      for (let attempt = 0; attempt < 60; attempt++) {
        const x1 = +(7.5 + rand() * (cx - 8.5)).toFixed(1);
        const y1 = +(3.5 + rand() * (sz.h - 7.0)).toFixed(1);
        const rot = Math.round((rand() - 0.5) * 2) * 15;
        const p1 = { id: `sym-${idx}a`, kind: sp.kind, label: sp.label, x: x1, y: y1, w: sp.w, h: sp.h, rot };
        const p2 = { id: `sym-${idx}b`, kind: sp.kind, label: sp.label, x: +(sz.w - x1).toFixed(1), y: +(sz.h - y1).toFixed(1), w: sp.w, h: sp.h, rot };
        if (!clearsAll(p1)) continue;
        // Also ensure pair does not collide with its own mirror within 3"
        const dxSelf = Math.abs(p1.x - p2.x) - sp.w;
        const dySelf = Math.abs(p1.y - p2.y) - sp.h;
        if (Math.hypot(Math.max(0, dxSelf), Math.max(0, dySelf)) < 3.0) continue;
        if (!clearsAll(p2)) continue;
        terrainPlaced.push(p1, p2);
        pieces.push(p1, p2);
        idx++;
        break;
      }
    }
    return { mode, boardWidth: sz.w, boardHeight: sz.h, terrainPairs: terrainPlaced.length / 2, pieces };
  }

  function renderSetupBlueprintHtml(st) {
    const s = st || mapState;
    const sz = BOARD_SIZES[s.mode] || BOARD_SIZES.Standard;
    const markers = (s.pieces || []).filter((p) => p.kind === 'marker');
    const terrs = (s.pieces || []).filter((p) => ['highground', 'blocking', 'grass', 'creep'].includes(p.kind));
    return `
      <div class="setup-blueprint-box" id="mapSetupBlueprint">
        <div class="inline-controls" style="justify-content:space-between;margin-bottom:8px;">
          <strong>📐 Physical Tabletop Setup Blueprint (${sz.label} · Measure from Bottom-Left Corner 0", 0")</strong>
          <button type="button" id="btnPrintMapBlueprint" class="btn btn-xs btn-primary">🖨️ Print Setup Sheet</button>
        </div>
        <div class="table-scroll">
          <table class="audit-table">
            <thead><tr><th>Piece</th><th>Type / Size</th><th>Center X" (from Left)</th><th>Center Y" (from Bottom)</th><th>Footprint / Rot</th></tr></thead>
            <tbody>
              ${markers.map((m) => `<tr><td><strong>Mission Marker M${esc(m.label)}</strong></td><td>32mm Marker (3" Ring)</td><td><strong>${m.x}"</strong></td><td><strong>${+(sz.h - m.y).toFixed(1)}"</strong></td><td>32mm</td></tr>`).join('')}
              ${terrs.map((t) => `<tr><td><strong>${esc(t.label)}</strong></td><td>Size ${getTerrainSize(t)} (${esc(t.kind)})</td><td><strong>${t.x}"</strong></td><td><strong>${+(sz.h - t.y).toFixed(1)}"</strong></td><td>${t.w || 4}" × ${t.h || 4}" (${t.rot || 0}°)</td></tr>`).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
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
    const allUnits = (root.SCTMG_UNITS && root.SCTMG_UNITS.OFFICIAL_UNITS) || [];
    const placedA = [...mapState.pieces].reverse().find((p) => p.kind === 'unit' && p.side === 'A');
    const placedB = [...mapState.pieces].reverse().find((p) => p.kind === 'unit' && p.side === 'B');
    const tplSum = getTemplateHitSummary(mapState.pieces);
    const measuredDist = (placedA && placedB)
      ? Math.max(1, Math.round(Math.hypot(placedB.x - placedA.x, placedB.y - placedA.y) - (placedA.radiusIn || 0.63) - (placedB.radiusIn || 0.63)))
      : null;
    const losEval = mapState.tool === 'los' ? evaluate2dLos(mapState.losA, mapState.losB, mapState.pieces) : null;
    const rulerDist = (mapState.tool === 'ruler' && mapState.rulerA && mapState.rulerB)
      ? Math.max(1, Math.min(24, Math.round(Math.hypot(mapState.rulerB.x - mapState.rulerA.x, mapState.rulerB.y - mapState.rulerA.y))))
      : null;
    const quickArenaDist = (placedA && placedB)
      ? measuredDist
      : (losEval ? Math.max(1, Math.min(24, Math.round(losEval.distanceInches))) : rulerDist);
    const quickArenaLabel = (placedA && placedB)
      ? `⚔️ Send to Arena (${measuredDist}"${tplSum.maxHits > 0 ? ` · ${tplSum.maxHits} hits` : ''})`
      : (quickArenaDist != null ? `⚔️ Send Measured Shot (${quickArenaDist}"${losEval && losEval.targetHighGroundEvade ? ' · High Ground' : ''})` : '');
    return `
      <div class="card map-editor">
        <div class="card-head">
          <h3 class="card-title">Battlefield editor</h3>
          <div class="inline-controls">
            <select id="mapPresetSel" class="input-sm" aria-label="Load Tabletop Preset">
              <option value="">⚡ Load Tabletop Preset...</option>
              <option value="lost_temple">🏜️ Lost Temple (Standard 54×36)</option>
              <option value="skirmish_crossfire">⚔️ Mar Sara Crossfire (Skirmish 36×36)</option>
              <option value="canyon_ridge">🌋 Char Volcanic Canyon (Standard 54×36)</option>
              <option value="clear">🧹 Clear All Terrain</option>
            </select>
            <select id="mapModeSel" class="input-sm" aria-label="Board size">
              ${Object.entries(BOARD_SIZES).map(([k, v]) => `<option value="${k}" ${mapState.mode === k ? 'selected' : ''}>${v.label}</option>`).join('')}
            </select>
            ${quickArenaLabel ? `<button type="button" id="btnMapSendArena" class="btn btn-sm btn-primary" title="Send measured tabletop shot to the HD-2D Dice Arena!">${quickArenaLabel}</button>` : ''}
            <button type="button" id="btnMapGenSym" class="btn btn-sm" title="Generate a fresh 180°-symmetrical fair tournament map with >=3&quot; terrain spacing!">🎲 Fair Map</button>
            <button type="button" id="btnMapBlueprintToggle" class="btn btn-sm ${mapState.showBlueprint ? 'btn-primary' : ''}" title="Show exact physical inch coordinates to set up this map on your table in 2 minutes!">📐 Setup Sheet</button>
            <button type="button" id="btnMapPng" class="btn btn-sm">📸 PNG</button>
          </div>
        </div>
        <div class="card-body">
          <details class="beginner-guide-pill" style="margin-bottom:8px;">
            <summary>How to use the map tools</summary>
            <div class="muted" style="font-size:12px;margin-top:6px;line-height:1.45;">
              <strong>• 2D Top-Down LoS:</strong> Pick <b>👁️ 2D LoS Tester</b> and drag the Blue (A) &amp; Red (B) tokens — terrain blocks LoS if its Size ≥ Effective Size (<em>Model Size + Terrain Size</em>).<br/>
              <strong>• High Ground &amp; Dead Zone:</strong> Standing atop Size 3+ High Ground grants an <b>Evade Roll</b> vs lower shooters — while hiding within 1" of the cliff base puts you in the <b>Elevation Dead Zone</b> (unless within 3" <em>Close Quarters</em>!).<br/>
              <strong>• Fair Maps &amp; Blueprints:</strong> Tap <b>🎲 Fair Map</b> to auto-generate a balanced 180°-symmetrical board (≥3" spacing between pieces), then tap <b>📐 Setup Sheet</b> to print exact inch coordinates for your real table!
            </div>
          </details>
          <div class="map-toolbar">
            <div class="map-tool-buttons">
              ${MAP_TOOLS.map(([key, label]) => `<button type="button" class="btn btn-xs ${mapState.tool === key ? 'btn-primary' : ''}" data-map-tool="${key}" aria-pressed="${mapState.tool === key}">${esc(label)}</button>`).join('')}
            </div>
            <label class="map-tool-select">Map tool
              <select id="mapToolSelect" class="input-sm">
                ${MAP_TOOLS.map(([key, label]) => `<option value="${key}" ${mapState.tool === key ? 'selected' : ''}>${esc(label)}</option>`).join('')}
              </select>
            </label>
            <label class="chk-inline"><input type="checkbox" id="chkMapZoi" ${mapState.showZoi ? 'checked' : ''} /> 6" ZoI</label>
            <label class="chk-inline"><input type="checkbox" id="chkMapRings" ${mapState.showControlRings ? 'checked' : ''} /> 3" Control Rings</label>
          </div>
          ${mapState.tool === 'unit' ? `
            <div class="los-controls-panel">
              <div class="inline-controls" style="flex-wrap:wrap;">
                <strong>Choose a unit, then tap the board to place its base.</strong>
                <select id="mapDropUnitSel" class="input-sm" aria-label="Unit to place">
                  ${allUnits.map((u) => {
                    const bm = (root.SCTMG_MODELS && root.SCTMG_MODELS.getBaseSize) ? root.SCTMG_MODELS.getBaseSize(u) : '32mm';
                    return `<option value="${esc(u.id)}" ${mapState.dropUnitId === u.id ? 'selected' : ''}>${esc(u.name)} (${u.faction} · ${esc(bm)})</option>`;
                  }).join('')}
                </select>
                <div class="tab-strip">
                  <button type="button" class="tab-btn ${mapState.dropSide === 'A' ? 'active' : ''}" data-map-side="A">🔵 Unit A</button>
                  <button type="button" class="tab-btn ${mapState.dropSide === 'B' ? 'active' : ''}" data-map-side="B">🔴 Unit B</button>
                </div>
              </div>
            </div>` : ''}
          ${mapState.tool === 'los' ? (() => {
            const los = evaluate2dLos(mapState.losA, mapState.losB, mapState.pieces);
            return `
              <div class="los-controls-panel">
                <div class="inline-controls" style="flex-wrap:wrap;justify-content:space-between;gap:10px;">
                  <div class="inline-controls">
                    <span class="tag-pill los-pill-a">🔵 Shooter A</span>
                    <label style="font-size:12px;">Size <select id="losSizeA" class="input-xs">${[1, 2, 3, 4, 5].map((s) => `<option value="${s}" ${mapState.losA.size === s ? 'selected' : ''}>S${s}</option>`).join('')}</select></label>
                    <label class="chk-inline"><input type="checkbox" id="losFlyA" ${mapState.losA.flying ? 'checked' : ''} /> ✈️ Flying</label>
                  </div>
                  <div class="inline-controls">
                    <span class="tag-pill los-pill-b">🟠 Target B</span>
                    <label style="font-size:12px;">Size <select id="losSizeB" class="input-xs">${[1, 2, 3, 4, 5].map((s) => `<option value="${s}" ${mapState.losB.size === s ? 'selected' : ''}>S${s}</option>`).join('')}</select></label>
                    <label class="chk-inline"><input type="checkbox" id="losFlyB" ${mapState.losB.flying ? 'checked' : ''} /> ✈️ Flying</label>
                  </div>
                  <div class="inline-controls">
                    <button type="button" class="btn btn-xs" id="btnLosDemoHg">⛰️ Test High Ground</button>
                    <button type="button" class="btn btn-xs" id="btnLosDemoDeadZone">📐 Test Dead Zone</button>
                    <button type="button" class="btn btn-xs" id="btnLosDemoBlock">🧱 Test Full Cover</button>
                  </div>
                </div>
                <div id="losVerdictBanner" class="los-verdict-banner ${los.blocked ? 'los-blocked' : (los.targetHighGroundEvade ? 'los-hg' : 'los-clear')}">
                  <strong>${esc(los.summary)}</strong> <span class="muted">· Eff. Size A: <b>${los.effSizeA}</b> vs B: <b>${los.effSizeB}</b></span>
                </div>
              </div>`;
          })() : ''}
          <div class="map-canvas-wrap">
            <canvas id="scMapCanvas" width="900" height="560" aria-label="Battlefield map"></canvas>
          </div>
          ${sel ? `
            <div class="map-selection" role="group" aria-label="Selected piece">
              <span>${esc(sel.kind === 'marker' ? `Marker M${sel.label}` : sel.label || sel.kind)}</span>
              <button type="button" id="btnMapRotate" class="btn btn-xs">↻ Rotate 15°</button>
              <button type="button" id="btnMapMirror" class="btn btn-xs btn-primary" title="Duplicate selected piece mirrored 180° across center for fair tournament symmetry!">🪞 Mirror</button>
              <button type="button" id="btnMapDelPiece" class="btn btn-xs btn-danger">🗑️ Delete</button>
            </div>
          ` : ''}
          <div class="muted" style="font-size:12px;margin-top:6px;">
            Tip: Switch to <strong>👁️ 2D LoS Tester</strong> to drag Shooter A &amp; Target B across Size 2 Walls &amp; Size 3 High Ground and verify official Part 7.1 Full Cover, Direct Cover (within 1"), Close Quarters &amp; High Ground Evade rules!
          </div>
          ${mapState.showBlueprint ? renderSetupBlueprintHtml(mapState) : ''}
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
            ${list.map((d) => {
              const cleanName = String(d.name || '').replace(/\bENGAGMENT\b/gi, 'ENGAGEMENT');
              const creatorMatch = cleanName.match(/^(.+?)\s+CREATED\s+BY\s+(.+)$/i);
              const titleTxt = creatorMatch ? creatorMatch[1].trim() : cleanName;
              const authorTxt = creatorMatch ? `Community Map by ${creatorMatch[2].trim()}` : `${d.gameSize} Format (${d.gameSize === 'Skirmish' ? '36"×36"' : (d.gameSize === 'Grand Offensive' ? '72"×36"' : '54"×36"')})`;
              return `
              <div class="deploy-card">
                <div class="mission-head">
                  <strong>${esc(titleTxt)}</strong>
                  <span class="tag-pill">${esc(d.gameSize)}</span>
                </div>
                <div class="muted" style="font-size:11.5px;margin:4px 0 6px;">${esc(authorTxt)}</div>
                ${d.frontUrl ? `
                  <img src="${esc(d.frontUrl)}" alt="${esc(titleTxt)} deployment map" loading="lazy" class="deploy-img" onerror="this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display='flex';" />
                  <div class="deploy-fallback" style="display:none;">
                    <span>📐 Official Deployment Map</span>
                    <a href="${esc(d.frontUrl)}" target="_blank" rel="noopener" class="btn btn-xs btn-primary">Open Official Card ↗</a>
                  </div>` : '<div class="deploy-fallback"><span>📐 Official Deployment Map</span></div>'}
              </div>
            `;
            }).join('')}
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
            <button type="button" class="tab-btn ${subTab === 'editor' ? 'active' : ''}" data-tw-tab="editor">🗺️ Map Editor &amp; 2D LoS</button>
            <button type="button" class="tab-btn ${subTab === 'skirmish' ? 'active' : ''}" data-tw-tab="skirmish">🤖 Solo Skirmish (vs AI)</button>
            <button type="button" class="tab-btn ${subTab === 'missions' ? 'active' : ''}" data-tw-tab="missions">📜 Missions (${getMissions().length})</button>
            <button type="button" class="tab-btn ${subTab === 'deployments' ? 'active' : ''}" data-tw-tab="deployments">📐 Deployments (${getDeployments().length})</button>
            <button type="button" class="tab-btn ${subTab === 'maps' ? 'active' : ''}" data-tw-tab="maps">🌍 Browse Maps (${getMaps().length})</button>
            <button type="button" class="tab-btn ${subTab === 'creator' ? 'active' : ''}" data-tw-tab="creator">✍️ Mission Creator</button>
          </div>
        </div>
      </div>
      ${subTab === 'editor' ? renderEditor() : (
        subTab === 'skirmish' ? '<div id="scSkirmishHost"></div>' : (
          subTab === 'missions' ? renderMissions() : (
            subTab === 'deployments' ? renderDeployments() : (
              subTab === 'maps' ? renderBrowseMaps() : renderMissionCreator()
            ))))}
    `;
    bindEvents();
    if (subTab === 'editor') drawMapCanvas();
    else if (subTab === 'skirmish' && root.SCTMG_SKIRMISH) {
      root.SCTMG_SKIRMISH.init(container.querySelector('#scSkirmishHost'), { onToast: callbacks.onToast });
    }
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
    const setTool = (tool) => {
      mapState.tool = tool;
      render();
    };
    container.querySelectorAll('[data-map-tool]').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.mapTool)));
    container.querySelector('#mapToolSelect')?.addEventListener('change', (event) => {
      setTool(event.target.value);
      container.querySelector('#mapToolSelect').focus({ preventScroll: true });
    });
    container.querySelectorAll('[data-send-mission-sb]').forEach((b) => b.addEventListener('click', () => {
      const m = getMissions().find((x) => x.id === b.dataset.sendMissionSb);
      if (m && callbacks.onSelectMission) callbacks.onSelectMission(m);
    }));

    const clampBoardEntities = (modeName, st) => {
      const target = st || mapState;
      const sz = BOARD_SIZES[modeName || target.mode] || BOARD_SIZES.Standard;
      const clampX = (v) => +Math.max(1.5, Math.min(sz.w - 1.5, Number(v) || 1.5)).toFixed(1);
      const clampY = (v) => +Math.max(1.5, Math.min(sz.h - 1.5, Number(v) || 1.5)).toFixed(1);
      if (target.losA) { target.losA.x = clampX(target.losA.x); target.losA.y = clampY(target.losA.y); }
      if (target.losB) { target.losB.x = clampX(target.losB.x); target.losB.y = clampY(target.losB.y); }
      for (const p of (target.pieces || [])) {
        const hw = Math.min(sz.w * 0.4, (Number(p.w) || 2) * 0.5);
        const hh = Math.min(sz.h * 0.4, (Number(p.h) || 2) * 0.5);
        p.x = +Math.max(hw + 0.5, Math.min(sz.w - hw - 0.5, Number(p.x) || 2)).toFixed(1);
        p.y = +Math.max(hh + 0.5, Math.min(sz.h - hh - 0.5, Number(p.y) || 2)).toFixed(1);
      }
      return target;
    };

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
      clampBoardEntities(mapState.mode, mapState);
      render();
      if (callbacks.onToast) callbacks.onToast(`🗺️ Loaded tabletop layout: ${key === 'clear' ? 'Blank Table' : mapState.name}`);
    });
    const modeSel = container.querySelector('#mapModeSel');
    if (modeSel) modeSel.addEventListener('change', (e) => {
      mapState.mode = e.target.value;
      clampBoardEntities(mapState.mode, mapState);
      render();
    });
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
    const btnGenSym = container.querySelector('#btnMapGenSym');
    if (btnGenSym) btnGenSym.addEventListener('click', () => {
      const gen = generateSymmetricalTournamentMap(mapState.mode);
      mapState.pieces = gen.pieces;
      mapState.selectedId = null;
      render();
      if (callbacks.onToast) callbacks.onToast(`🎲 Generated balanced 180°-symmetrical ${mapState.mode} map (${gen.terrainPairs} terrain pairs, ≥3" spacing)!`);
    });
    const btnBp = container.querySelector('#btnMapBlueprintToggle');
    if (btnBp) btnBp.addEventListener('click', () => {
      mapState.showBlueprint = !mapState.showBlueprint;
      render();
    });
    const btnPrintBp = container.querySelector('#btnPrintMapBlueprint');
    if (btnPrintBp) btnPrintBp.addEventListener('click', () => { window.print(); });
    const btnPng = container.querySelector('#btnMapPng');
    if (btnPng) btnPng.addEventListener('click', () => {
      const canvas = container.querySelector('#scMapCanvas');
      if (!canvas) return;
      const a = document.createElement('a');
      a.download = `starcraft-tmg-map-${mapState.mode.toLowerCase()}.png`;
      a.href = canvas.toDataURL('image/png');
      a.click();
    });

    const losSizeA = container.querySelector('#losSizeA');
    if (losSizeA) losSizeA.addEventListener('change', (e) => { mapState.losA.size = Number(e.target.value) || 2; drawMapCanvas(); });
    const losSizeB = container.querySelector('#losSizeB');
    if (losSizeB) losSizeB.addEventListener('change', (e) => { mapState.losB.size = Number(e.target.value) || 2; drawMapCanvas(); });
    const losFlyA = container.querySelector('#losFlyA');
    if (losFlyA) losFlyA.addEventListener('change', (e) => { mapState.losA.flying = e.target.checked; drawMapCanvas(); });
    const losFlyB = container.querySelector('#losFlyB');
    if (losFlyB) losFlyB.addEventListener('change', (e) => { mapState.losB.flying = e.target.checked; drawMapCanvas(); });
    const btnLosHg = container.querySelector('#btnLosDemoHg');
    if (btnLosHg) btnLosHg.addEventListener('click', () => {
      const hg = mapState.pieces.find((p) => p.kind === 'highground');
      mapState.losA = { x: hg ? Math.max(4, hg.x - 10) : 14, y: hg ? Math.min(32, hg.y + 8) : 18, size: 2, flying: false, label: 'Shooter A' };
      mapState.losB = { x: hg ? hg.x : 27, y: hg ? hg.y : 7, size: 2, flying: false, label: 'Target B' };
      render();
    });
    const btnLosBlk = container.querySelector('#btnLosDemoBlock');
    if (btnLosBlk) btnLosBlk.addEventListener('click', () => {
      const wall = mapState.pieces.find((p) => p.kind === 'blocking');
      mapState.losA = { x: wall ? Math.max(3, wall.x - 7) : 11, y: wall ? wall.y : 18, size: 2, flying: false, label: 'Shooter A' };
      mapState.losB = { x: wall ? Math.min(50, wall.x + 7) : 25, y: wall ? wall.y : 18, size: 2, flying: false, label: 'Target B' };
      render();
    });
    const btnDemoDz = container.querySelector('#btnLosDemoDeadZone');
    if (btnDemoDz) btnDemoDz.addEventListener('click', () => {
      const hg = mapState.pieces.find((p) => p.kind === 'highground');
      const hw = ((hg && hg.w) || 8) * 0.5;
      mapState.losA = { x: hg ? Math.max(2, hg.x - Math.min(2.5, hw * 0.6)) : 12, y: hg ? hg.y : 10, size: 2, flying: false, label: 'Shooter A' };
      mapState.losB = { x: hg ? Math.min(BOARD_SIZES[mapState.mode].w - 1, hg.x + hw + 0.6) : 17.6, y: hg ? hg.y : 10, size: 1, flying: false, label: 'Target B' };
      render();
    });

    const dropUnitSel = container.querySelector('#mapDropUnitSel');
    if (dropUnitSel) dropUnitSel.addEventListener('change', (e) => { mapState.dropUnitId = e.target.value; });
    container.querySelectorAll('[data-map-side]').forEach((b) => b.addEventListener('click', () => {
      mapState.dropSide = b.dataset.mapSide;
      render();
    }));
    const btnSendArena = container.querySelector('#btnMapSendArena');
    if (btnSendArena) btnSendArena.addEventListener('click', () => {
      const placedA = [...mapState.pieces].reverse().find((p) => p.kind === 'unit' && p.side === 'A');
      const placedB = [...mapState.pieces].reverse().find((p) => p.kind === 'unit' && p.side === 'B');
      const tplSum = getTemplateHitSummary(mapState.pieces);
      if (placedA && placedB) {
        const dist = Math.max(1, Math.min(24, Math.round(Math.hypot(placedB.x - placedA.x, placedB.y - placedA.y) - (placedA.radiusIn || 0.63) - (placedB.radiusIn || 0.63))));
        if (callbacks.onSendMeasuredToArena) {
          callbacks.onSendMeasuredToArena({
            unitAId: placedA.unitId,
            unitBId: placedB.unitId,
            distance: dist,
            templateHits: tplSum.maxHits > 0 ? tplSum.maxHits : null,
          });
        }
        return;
      }
      if (mapState.tool === 'los') {
        const los = evaluate2dLos(mapState.losA, mapState.losB, mapState.pieces);
        if (callbacks.onSendMeasuredToArena) {
          callbacks.onSendMeasuredToArena({
            distance: Math.max(1, Math.min(24, Math.round(los.distanceInches))),
            templateHits: tplSum.maxHits > 0 ? tplSum.maxHits : null,
            bHighGround: Boolean(los.targetHighGroundEvade),
          });
        }
        return;
      }
      if (mapState.tool === 'ruler' && mapState.rulerA && mapState.rulerB) {
        const dist = Math.max(1, Math.min(24, Math.round(Math.hypot(mapState.rulerB.x - mapState.rulerA.x, mapState.rulerB.y - mapState.rulerA.y))));
        if (callbacks.onSendMeasuredToArena) {
          callbacks.onSendMeasuredToArena({
            distance: dist,
            templateHits: tplSum.maxHits > 0 ? tplSum.maxHits : null,
          });
        }
      }
    });

    const canvas = container.querySelector('#scMapCanvas');
    if (canvas) {
      let dragId = null;
      let dragPointer = null;
      const startDrag = (event, id) => {
        dragId = id;
        dragPointer = event.pointerId;
        canvas.setPointerCapture(dragPointer);
        drawMapCanvas();
      };
      const finishDrag = (event) => {
        if (event.pointerId !== dragPointer) return;
        dragPointer = null;
        dragId = null;
        if (subTab === 'editor' && canvas.isConnected) render();
      };
      canvas.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || !e.isPrimary || dragPointer !== null) return;
        const pt = getBoardCoords(canvas, e.clientX, e.clientY);
        if (mapState.tool === 'los') {
          const dA = Math.hypot(pt.x - mapState.losA.x, pt.y - mapState.losA.y);
          const dB = Math.hypot(pt.x - mapState.losB.x, pt.y - mapState.losB.y);
          const token = dA <= dB ? mapState.losA : mapState.losB;
          if (Math.min(dA, dB) > 2.8) {
            token.x = +pt.x.toFixed(1);
            token.y = +pt.y.toFixed(1);
          }
          startDrag(e, dA <= dB ? '__losA__' : '__losB__');
          return;
        }
        if (mapState.tool === 'ruler') {
          mapState.rulerA = pt;
          mapState.rulerB = pt;
          startDrag(e, '__ruler__');
          return;
        }
        if (mapState.tool === 'unit') {
          const allUnits = (root.SCTMG_UNITS && root.SCTMG_UNITS.OFFICIAL_UNITS) || [];
          const uDef = allUnits.find((u) => u.id === mapState.dropUnitId) || allUnits[0];
          const baseMm = (uDef && root.SCTMG_MODELS) ? root.SCTMG_MODELS.getBaseSize(uDef) : '32mm';
          const id = 'u-' + Math.random().toString(36).slice(2, 7);
          mapState.pieces.push({
            id,
            kind: 'unit',
            unitId: uDef ? uDef.id : 'marine',
            label: uDef ? uDef.name : 'Marine',
            side: mapState.dropSide || 'A',
            baseMm,
            radiusIn: getUnitBaseRadiusIn(uDef || 'marine'),
            x: +pt.x.toFixed(1),
            y: +pt.y.toFixed(1),
            rot: 0,
          });
          mapState.selectedId = id;
          render();
          return;
        }
        if (mapState.tool === 'blast' || mapState.tool === 'flamer') {
          const id = 'tpl-' + Math.random().toString(36).slice(2, 7);
          const obj = mapState.tool === 'blast'
            ? { id, kind: 'blast', label: 'Blast Template', radius: 2.0, x: +pt.x.toFixed(1), y: +pt.y.toFixed(1), rot: 0 }
            : { id, kind: 'flamer', label: 'Flamer Template', length: 8.0, halfAngleDeg: 20, x: +pt.x.toFixed(1), y: +pt.y.toFixed(1), rot: 0 };
          mapState.pieces.push(obj);
          mapState.selectedId = id;
          mapState.tool = 'select';
          render();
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
          const r = p.kind === 'unit' ? Math.max(1.6, p.radiusIn || 1) : (p.kind === 'blast' ? (p.radius || 2.0) : (p.kind === 'flamer' ? 3.2 : (p.kind === 'marker' ? 2.2 : Math.max(p.w || 4, p.h || 4) * 0.55)));
          return Math.hypot(p.x - pt.x, p.y - pt.y) <= r;
        });
        mapState.selectedId = hit ? hit.id : null;
        if (hit) startDrag(e, hit.id);
        else render();
      });
      canvas.addEventListener('pointermove', (e) => {
        if (e.pointerId !== dragPointer) return;
        const pt = getBoardCoords(canvas, e.clientX, e.clientY);
        if (dragId === '__ruler__') {
          mapState.rulerB = pt;
          drawMapCanvas();
          return;
        }
        if (dragId === '__losA__') {
          mapState.losA.x = Math.round(pt.x * 2) / 2;
          mapState.losA.y = Math.round(pt.y * 2) / 2;
          drawMapCanvas();
          return;
        }
        if (dragId === '__losB__') {
          mapState.losB.x = Math.round(pt.x * 2) / 2;
          mapState.losB.y = Math.round(pt.y * 2) / 2;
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
      canvas.addEventListener('pointerup', finishDrag);
      canvas.addEventListener('pointercancel', finishDrag);
      canvas.addEventListener('lostpointercapture', finishDrag);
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

  function init(el, cbs) {
    container = el;
    callbacks = cbs || {};
    loadCustom();
    render();
  }

  function openSubTab(tabName) {
    if (['editor', 'skirmish', 'missions', 'deployments', 'maps', 'creator'].includes(tabName)) {
      subTab = tabName;
      render();
    }
  }

  function clampEntitiesToBoard(modeName, st) {
    const sz = BOARD_SIZES[modeName || (st && st.mode)] || BOARD_SIZES.Standard;
    const clampX = (v) => +Math.max(1.5, Math.min(sz.w - 1.5, Number(v) || 1.5)).toFixed(1);
    const clampY = (v) => +Math.max(1.5, Math.min(sz.h - 1.5, Number(v) || 1.5)).toFixed(1);
    if (st && st.losA) { st.losA.x = clampX(st.losA.x); st.losA.y = clampY(st.losA.y); }
    if (st && st.losB) { st.losB.x = clampX(st.losB.x); st.losB.y = clampY(st.losB.y); }
    for (const p of ((st && st.pieces) || [])) {
      const hw = Math.min(sz.w * 0.4, (Number(p.w) || 2) * 0.5);
      const hh = Math.min(sz.h * 0.4, (Number(p.h) || 2) * 0.5);
      p.x = +Math.max(hw + 0.5, Math.min(sz.w - hw - 0.5, Number(p.x) || 2)).toFixed(1);
      p.y = +Math.max(hh + 0.5, Math.min(sz.h - hh - 0.5, Number(p.y) || 2)).toFixed(1);
    }
    return st;
  }

  return {
    init,
    render,
    evaluate2dLos,
    clampEntitiesToBoard,
    countUnitsInBlastTemplate,
    countUnitsInFlamerTemplate,
    generateSymmetricalTournamentMap,
    renderSetupBlueprintHtml,
    openSubTab,
  };
}));
