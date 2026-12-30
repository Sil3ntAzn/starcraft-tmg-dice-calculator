/**
 * StarCraft TMG — Real-Time In-Browser Command Center Live Feed (sc.starcraft-tmg.com)
 * Connects directly to the official public Firestore REST read API used by Guest mode on
 * https://sc.starcraft-tmg.com/ to detect new unitsVersion / cardsVersion / rulesVersion
 * in real time, live-patch unit cards/weapons/costs/rules without refreshing, compute an
 * automatic Errata Diff Log, and optionally auto-poll every 60s when Live Watch is toggled ON.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(typeof globalThis !== 'undefined' ? globalThis : root);
  } else {
    root.SCTMG_LIVE_FEED = factory(root);
  }
}(typeof globalThis !== 'undefined' ? globalThis : (typeof self !== 'undefined' ? self : this), function (root) {
  'use strict';

  const FS_BASE = 'https://firestore.googleapis.com/v1/projects/starcrafttmgbeta/databases/starcrafttmgbeta/documents';
  const STORAGE_KEY = 'sctmg_live_cache_v1';

  let watchTimer = null;
  let lastStatus = {
    state: 'idle', // idle | checking | synced | updated | offline | error
    checkedAt: null,
    remoteVersions: null,
    diffs: [],
    watching: false,
    message: 'Using synced official snapshot',
  };
  const listeners = new Set();

  function emit() {
    for (const fn of listeners) {
      try { fn({ ...lastStatus }); } catch { /* ignore */ }
    }
  }

  function fsVal(v) {
    if (!v || typeof v !== 'object') return v;
    if ('stringValue' in v) return v.stringValue;
    if ('integerValue' in v) return parseInt(v.integerValue, 10);
    if ('doubleValue' in v) return Number(v.doubleValue);
    if ('booleanValue' in v) return Boolean(v.booleanValue);
    if ('nullValue' in v) return null;
    if ('timestampValue' in v) return v.timestampValue;
    if ('arrayValue' in v) return (v.arrayValue.values || []).map(fsVal);
    if ('mapValue' in v) {
      const out = {};
      for (const [k, val] of Object.entries(v.mapValue.fields || {})) out[k] = fsVal(val);
      return out;
    }
    return v;
  }

  function unpackDoc(doc) {
    const out = {};
    for (const [k, val] of Object.entries((doc && doc.fields) || {})) out[k] = fsVal(val);
    out._id = String((doc && doc.name) || '').split('/').pop();
    out._updateTime = (doc && doc.updateTime) || '';
    return out;
  }

  function parseIntSafe(v, def) {
    const m = String(v == null ? '' : v).match(/-?\d+/);
    return m ? parseInt(m[0], 10) : def;
  }

  function parseTarget(v) {
    const s = String(v == null ? '' : v).trim();
    if (!s || s === '-') return null;
    const m = s.match(/(\d+)/);
    return m ? parseInt(m[1], 10) : null;
  }

  function parseTags(raw) {
    const norm = (x) => {
      const t = String(x || '').trim();
      return /^armored$/i.test(t) ? 'Armoured' : t;
    };
    if (Array.isArray(raw)) return raw.map(norm).filter(Boolean);
    return String(raw || '').split(/[,•|]+/).map(norm).filter((x) => x && x !== '-');
  }

  function cleanHtml(s) {
    return String(s || '')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/p>|<\/div>|<\/li>/gi, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/[ \t]+/g, ' ')
      .trim();
  }

  function normalizeLiveWeapon(w, isUpg) {
    const phaseRaw = String(w.phase || 'Assault Phase').trim();
    const rRaw = String(w.range || '-').trim();
    const rUp = rRaw.toUpperCase();
    const rType = rUp === 'E' ? 'engagement' : (rUp === 'FT' ? 'flamer' : (rUp === 'BT' ? 'blast' : 'ranged'));
    const rIn = rType === 'engagement' ? 1 : (rType === 'flamer' ? 8 : (rType === 'blast' ? 12 : parseIntSafe(rRaw, 12)));
    const phase = (phaseRaw.toLowerCase().includes('combat') || rType === 'engagement') ? 'combat' : 'assault';
    const effs = String(w.effects || w.keywords || '').split(/[•,;]+/).map((x) => x.trim()).filter((x) => x && x !== '-');
    const surgeTags = parseTags(w.surge);
    const cS = parseIntSafe(w.costS, 0);
    const cL = parseIntSafe(w.costL, 0);
    const rep = String(w.replaces || '').trim();
    return {
      name: String(w.name || 'Weapon').trim(),
      phase,
      phaseLabel: phaseRaw,
      range: rRaw,
      rangeInches: rIn,
      rangeType: rType,
      target: String(w.target || 'Ground').trim(),
      roa: String(w.roa || '1').trim(),
      hit: parseTarget(w.hit) || 4,
      hitRaw: String(w.hit || '4+').trim(),
      surge: surgeTags,
      surgeRaw: surgeTags.length ? surgeTags.join(', ') : '-',
      surgeDice: String(w.surgeDice || '-').trim() || '-',
      dmg: parseIntSafe(w.dmg, 1),
      effects: effs,
      effectsRaw: effs.length ? effs.join(' • ') : '-',
      replaces: rep,
      costS: cS,
      costL: cL,
      isUpgrade: Boolean(isUpg || cS > 0 || cL > 0 || rep),
    };
  }

  function normalizeLiveUnit(doc) {
    const st = doc.stats || {};
    const small = doc.small || {};
    const large = doc.large || {};
    const spdRaw = String(st.speed || '-').trim();
    const spdParts = spdRaw.split('/').map((x) => parseIntSafe(x, 0)).filter((n) => n > 0);
    const shldRaw = String(st.shield || '-').trim();
    const weapons = [];
    const weaponUpgrades = [];
    for (const w of (doc.weapons || [])) {
      const nw = normalizeLiveWeapon(w, false);
      if (nw.isUpgrade) weaponUpgrades.push(nw);
      else weapons.push(nw);
    }
    const abilities = [];
    const abilityUpgrades = [];
    for (const ab of (doc.abilities || [])) {
      const cS = parseIntSafe(ab.costS, 0);
      const cL = parseIntSafe(ab.costL, 0);
      const entry = {
        name: String(ab.name || '').trim(),
        phase: String(ab.phase || 'Any Phase').trim(),
        state: String(ab.state || 'Passive').trim(),
        energy: String(ab.energy || '').trim(),
        text: cleanHtml(ab.text || ''),
        costS: cS,
        costL: cL,
        isUpgrade: cS > 0 || cL > 0,
      };
      if (entry.isUpgrade) abilityUpgrades.push(entry);
      else abilities.push(entry);
    }
    const squadProfile = (doc.squadProfile || []).map((r, i) => {
      const mc = String(r.modelCount || '-').trim();
      if (!mc || mc === '-') return null;
      const m = mc.match(/(\d+)\s*-\s*(\d+)/);
      const lo = m ? parseInt(m[1], 10) : parseIntSafe(mc, 1);
      const hi = m ? parseInt(m[2], 10) : lo;
      return { tier: parseIntSafe(r.tier, i + 1), minModels: lo, maxModels: hi, label: mc, supply: parseIntSafe(r.supply, 0) };
    }).filter(Boolean).sort((a, b) => a.minModels - b.minModels);

    const lModels = parseIntSafe(large.models, 0);
    return {
      id: String(doc.id || doc._id || '').trim(),
      name: String(doc.name || doc._id || '').trim(),
      faction: String(doc.faction || 'Terran').trim(),
      unitType: String(doc.unitType || 'Core').trim(),
      unique: Boolean(doc.unique),
      tags: parseTags(doc.tags),
      factionTags: parseTags(doc.keywords),
      restrictedTo: parseTags(doc.restrictedTo),
      grantedBy: parseTags(doc.grantedBy),
      summonedBy: parseTags(doc.summonedBy),
      excludes: parseTags(doc.excludes),
      combatRange: parseIntSafe(doc.combatRange, 1),
      stats: {
        shield: shldRaw !== '-' ? parseIntSafe(shldRaw, 0) : 0,
        shieldRaw: shldRaw || '-',
        speed: spdParts[0] || 0,
        speedSingle: spdParts[1] || spdParts[0] || 0,
        speedRaw: spdRaw || '-',
        evade: parseTarget(st.evade),
        evadeRaw: String(st.evade || '-').trim() || '-',
        armor: parseTarget(st.armor) || 6,
        armorRaw: String(st.armor || '6+').trim() || '6+',
        hp: Math.max(1, parseIntSafe(st.hp, 1)),
        size: String(st.size || '-').trim() === '-' ? 0 : parseIntSafe(st.size, 1),
        sizeRaw: String(st.size || '-').trim() || '-',
      },
      small: { models: Math.max(1, parseIntSafe(small.models, 1)), cost: parseIntSafe(small.cost, 0), supply: parseIntSafe(small.supply, 0) },
      large: lModels > 0 ? { models: lModels, cost: parseIntSafe(large.cost, 0), supply: parseIntSafe(large.supply, 0) } : null,
      squadProfile,
      weapons,
      weaponUpgrades,
      abilities,
      abilityUpgrades,
      updatedAt: doc._updateTime || '',
    };
  }

  function normalizeLiveCard(doc) {
    const rawSlots = doc.slots || {};
    const boosts = Array.isArray(doc.boosts)
      ? doc.boosts.map((b) => ({ name: String((b && b.name) || '').trim(), description: cleanHtml((b && b.description) || '') })).filter((b) => b.name || b.description)
      : [];
    return {
      id: String(doc.id || doc._id || '').trim(),
      name: String(doc.name || doc._id || '').trim(),
      faction: String(doc.faction || 'Terran').trim(),
      isFactionCard: Boolean(doc.isFactionCard),
      isUnique: Boolean(doc.isUnique),
      cost: parseIntSafe(doc.cost, 0),
      resource: parseIntSafe(doc.resource, 0),
      factionTags: parseTags(doc.factionTags || doc.keywords),
      tags: parseTags(doc.tags || doc.factionTags),
      slots: {
        Hero: parseIntSafe(rawSlots.Hero, 0),
        Core: parseIntSafe(rawSlots.Core, 0),
        Elite: parseIntSafe(rawSlots.Elite, 0),
        Support: parseIntSafe(rawSlots.Support, 0),
        Air: parseIntSafe(rawSlots.Air, 0),
      },
      boosts,
      updatedAt: doc._updateTime || '',
    };
  }

  function flattenRuleBlocks(content) {
    if (typeof content === 'string') return cleanHtml(content);
    if (Array.isArray(content)) {
      const parts = [];
      for (const blk of content) {
        if (blk && typeof blk === 'object') {
          if (blk.type === 'table' && Array.isArray(blk.rows)) {
            const rowsTxt = blk.rows
              .filter((r) => Array.isArray(r))
              .map((r) => r.map((cell) => cleanHtml(cell)).join(' | '));
            if (rowsTxt.length) parts.push(rowsTxt.join('\n'));
          } else {
            const val = blk.value || blk.text || blk.title || '';
            if (typeof val === 'string') {
              const t = cleanHtml(val);
              if (t) parts.push(t);
            } else if (Array.isArray(val)) {
              const t = flattenRuleBlocks(val);
              if (t) parts.push(t);
            }
          }
        } else if (typeof blk === 'string') {
          const t = cleanHtml(blk);
          if (t) parts.push(t);
        }
      }
      return parts.join('\n');
    }
    return '';
  }

  function normalizeLiveRuleSection(doc) {
    const rawItems = Array.isArray(doc.items) ? doc.items : [];
    const normItem = (it) => ({
      title: String((it && it.title) || '').trim(),
      text: flattenRuleBlocks((it && (it.content != null ? it.content : it.text)) || ''),
      subItems: Array.isArray(it && it.subItems) ? it.subItems.map(normItem) : [],
    });
    return {
      id: String(doc.id || doc._id || '').trim(),
      order: parseIntSafe(doc.order, 99),
      title: String(doc.title || doc._id || '').trim(),
      items: rawItems.map(normItem),
    };
  }

  function extractKeywordsFromSections(sections) {
    const out = [];
    for (const sec of (sections || [])) {
      if (!/KEYWORD/i.test(String(sec.title || ''))) continue;
      for (const it of (sec.items || [])) {
        for (const sub of (it.subItems || [])) {
          if (sub.title) out.push({ term: sub.title, definition: sub.text || '' });
        }
      }
    }
    return out.sort((a, b) => a.term.toLowerCase().localeCompare(b.term.toLowerCase()));
  }

  function computeDiffs(oldUnits, newUnits) {
    const oldMap = new Map((oldUnits || []).map((u) => [u.id, u]));
    const diffs = [];
    for (const u of (newUnits || [])) {
      const old = oldMap.get(u.id);
      if (!old) {
        diffs.push({ unitId: u.id, unitName: u.name, faction: u.faction, type: 'added', summary: `New official unit (${u.small.cost} Min)` });
        continue;
      }
      const ch = [];
      if (old.small.cost !== u.small.cost) ch.push(`Cost ${old.small.cost} → ${u.small.cost}`);
      if ((old.large && old.large.cost) !== (u.large && u.large.cost)) ch.push(`Large ${old.large ? old.large.cost : 0} → ${u.large ? u.large.cost : 0}`);
      for (const k of ['shield', 'armorRaw', 'evadeRaw', 'hp', 'speedRaw']) {
        if (old.stats[k] !== u.stats[k]) ch.push(`${k}: ${old.stats[k]} → ${u.stats[k]}`);
      }
      // Also detect weapon RoA / Hit / DMG / Surge / Keyword changes!
      const oldWMap = new Map((old.weapons || []).map((w) => [w.name, w]));
      for (const nw of (u.weapons || [])) {
        const ow = oldWMap.get(nw.name);
        if (!ow) { ch.push(`+Weapon ${nw.name}`); continue; }
        if (ow.roa !== nw.roa || ow.hitRaw !== nw.hitRaw || ow.dmg !== nw.dmg || ow.surgeDice !== nw.surgeDice) {
          ch.push(`${nw.name} (${ow.roa}/${ow.hitRaw}/D${ow.dmg} → ${nw.roa}/${nw.hitRaw}/D${nw.dmg})`);
        }
      }
      if (ch.length) diffs.push({ unitId: u.id, unitName: u.name, faction: u.faction, type: 'changed', summary: ch.join('; ') });
    }
    return diffs;
  }

  function applyCachedOverlayIfNewer() {
    if (typeof localStorage === 'undefined' || !root.SCTMG_UNITS) return false;
    let applied = false;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return false;
      const cache = JSON.parse(raw);
      if (cache && cache.unitsVersion > (root.SCTMG_UNITS.UNITS_VERSION || 0) && Array.isArray(cache.units) && cache.units.length > 30) {
        root.SCTMG_UNITS.OFFICIAL_UNITS.splice(0, root.SCTMG_UNITS.OFFICIAL_UNITS.length, ...cache.units);
        root.SCTMG_UNITS.UNITS_VERSION = cache.unitsVersion;
        root.SCTMG_UNITS.LAST_UPDATED = cache.syncedAt || root.SCTMG_UNITS.LAST_UPDATED;
        applied = true;
      }
      if (cache && root.SCTMG_CARDS && cache.cardsVersion > (root.SCTMG_CARDS.CARDS_VERSION || 0)) {
        if (Array.isArray(cache.factionCards) && cache.factionCards.length >= 9) {
          root.SCTMG_CARDS.FACTION_CARDS.splice(0, root.SCTMG_CARDS.FACTION_CARDS.length, ...cache.factionCards);
          applied = true;
        }
        if (Array.isArray(cache.tacticalCards) && cache.tacticalCards.length >= 25) {
          root.SCTMG_CARDS.TACTICAL_CARDS.splice(0, root.SCTMG_CARDS.TACTICAL_CARDS.length, ...cache.tacticalCards);
          applied = true;
        }
        root.SCTMG_CARDS.CARDS_VERSION = cache.cardsVersion;
        root.SCTMG_CARDS.LAST_UPDATED = cache.syncedAt || root.SCTMG_CARDS.LAST_UPDATED;
      }
      if (cache && root.SCTMG_RULES && cache.rulesVersion > (root.SCTMG_RULES.RULES_VERSION || 0) && Array.isArray(cache.ruleSections) && cache.ruleSections.length >= 10) {
        root.SCTMG_RULES.RULE_SECTIONS.splice(0, root.SCTMG_RULES.RULE_SECTIONS.length, ...cache.ruleSections);
        const kws = extractKeywordsFromSections(cache.ruleSections);
        if (kws.length >= 30 && Array.isArray(root.SCTMG_RULES.KEYWORDS_GLOSSARY)) {
          root.SCTMG_RULES.KEYWORDS_GLOSSARY.splice(0, root.SCTMG_RULES.KEYWORDS_GLOSSARY.length, ...kws);
        }
        root.SCTMG_RULES.RULES_VERSION = cache.rulesVersion;
        root.SCTMG_RULES.LAST_UPDATED = cache.syncedAt || root.SCTMG_RULES.LAST_UPDATED;
        applied = true;
      }
      if (applied && cache.diffs && root.SCTMG_COMMUNITY) {
        root.SCTMG_COMMUNITY.ERRATA_DIFF = cache.diffs;
      }
    } catch { /* ignore */ }
    return applied;
  }

  async function checkForLiveUpdates(opts) {
    const forcePull = Boolean(opts && opts.force);
    if (typeof fetch !== 'function') return { ...lastStatus };
    lastStatus = { ...lastStatus, state: 'checking', message: 'Checking sc.starcraft-tmg.com live versions...' };
    emit();

    try {
      const vResp = await fetch(`${FS_BASE}/system_metadata/versions`, { cache: 'no-store' });
      if (!vResp.ok) throw new Error(`HTTP ${vResp.status}`);
      const vDoc = unpackDoc(await vResp.json());
      const remote = {
        unitsVersion: Number(vDoc.unitsVersion) || 0,
        cardsVersion: Number(vDoc.cardsVersion) || 0,
        rulesVersion: Number(vDoc.rulesVersion) || 0,
        updateTime: vDoc._updateTime || '',
      };

      const localUnitsVer = (root.SCTMG_UNITS && root.SCTMG_UNITS.UNITS_VERSION) || 0;
      const localCardsVer = (root.SCTMG_CARDS && root.SCTMG_CARDS.CARDS_VERSION) || 0;
      const localRulesVer = (root.SCTMG_RULES && root.SCTMG_RULES.RULES_VERSION) || 0;
      const nowStr = new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC';
      const pullUnits = forcePull || remote.unitsVersion > localUnitsVer;
      const pullCards = forcePull || remote.cardsVersion > localCardsVer;
      const pullRules = forcePull || remote.rulesVersion > localRulesVer;
      const needsPull = pullUnits || pullCards || pullRules;

      let diffs = [];
      let didUpdate = false;
      let freshUnits = null;
      let freshFactionCards = null;
      let freshTacticalCards = null;
      let freshRuleSections = null;

      if (needsPull) {
        const [uRes, cRes, ruRes, rkRes, clRes] = await Promise.all([
          pullUnits && root.SCTMG_UNITS ? fetch(`${FS_BASE}/army_units?pageSize=200`, { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).catch(() => null) : Promise.resolve(null),
          pullCards && root.SCTMG_CARDS ? fetch(`${FS_BASE}/tactical_cards?pageSize=200`, { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).catch(() => null) : Promise.resolve(null),
          pullRules && root.SCTMG_RULES ? fetch(`${FS_BASE}/rules_sections?pageSize=50`, { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).catch(() => null) : Promise.resolve(null),
          fetch(`${FS_BASE}/publicRanking/current`, { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).catch(() => null),
          fetch(`${FS_BASE}/system_changelogs?pageSize=50`, { cache: 'no-store' }).then((r) => r.ok ? r.json() : null).catch(() => null),
        ]);

        if (uRes && Array.isArray(uRes.documents) && uRes.documents.length > 0 && root.SCTMG_UNITS) {
          freshUnits = uRes.documents.map(unpackDoc).map(normalizeLiveUnit);
          freshUnits.sort((a, b) => a.faction.localeCompare(b.faction) || a.name.localeCompare(b.name));
          diffs = computeDiffs(root.SCTMG_UNITS.OFFICIAL_UNITS, freshUnits);
          root.SCTMG_UNITS.OFFICIAL_UNITS.splice(0, root.SCTMG_UNITS.OFFICIAL_UNITS.length, ...freshUnits);
          root.SCTMG_UNITS.UNITS_VERSION = remote.unitsVersion;
          root.SCTMG_UNITS.LAST_UPDATED = nowStr;
          didUpdate = true;
        }

        if (cRes && Array.isArray(cRes.documents) && cRes.documents.length > 0 && root.SCTMG_CARDS) {
          const allCards = cRes.documents.map(unpackDoc).map(normalizeLiveCard);
          freshFactionCards = allCards.filter((c) => c.isFactionCard).sort((a, b) => a.faction.localeCompare(b.faction) || a.name.localeCompare(b.name));
          freshTacticalCards = allCards.filter((c) => !c.isFactionCard).sort((a, b) => a.faction.localeCompare(b.faction) || a.name.localeCompare(b.name));
          if (freshFactionCards.length >= 9) {
            root.SCTMG_CARDS.FACTION_CARDS.splice(0, root.SCTMG_CARDS.FACTION_CARDS.length, ...freshFactionCards);
          }
          if (freshTacticalCards.length >= 25) {
            root.SCTMG_CARDS.TACTICAL_CARDS.splice(0, root.SCTMG_CARDS.TACTICAL_CARDS.length, ...freshTacticalCards);
          }
          root.SCTMG_CARDS.CARDS_VERSION = remote.cardsVersion;
          root.SCTMG_CARDS.LAST_UPDATED = nowStr;
          didUpdate = true;
        }

        if (ruRes && Array.isArray(ruRes.documents) && ruRes.documents.length >= 10 && root.SCTMG_RULES) {
          freshRuleSections = ruRes.documents.map(unpackDoc).map(normalizeLiveRuleSection).sort((a, b) => a.order - b.order);
          root.SCTMG_RULES.RULE_SECTIONS.splice(0, root.SCTMG_RULES.RULE_SECTIONS.length, ...freshRuleSections);
          const freshKws = extractKeywordsFromSections(freshRuleSections);
          if (freshKws.length >= 30 && Array.isArray(root.SCTMG_RULES.KEYWORDS_GLOSSARY)) {
            root.SCTMG_RULES.KEYWORDS_GLOSSARY.splice(0, root.SCTMG_RULES.KEYWORDS_GLOSSARY.length, ...freshKws);
          }
          root.SCTMG_RULES.RULES_VERSION = remote.rulesVersion;
          root.SCTMG_RULES.LAST_UPDATED = nowStr;
          didUpdate = true;
        }

        if (didUpdate) {
          try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify({
              unitsVersion: remote.unitsVersion,
              cardsVersion: remote.cardsVersion,
              rulesVersion: remote.rulesVersion,
              syncedAt: nowStr,
              units: freshUnits || (root.SCTMG_UNITS ? root.SCTMG_UNITS.OFFICIAL_UNITS : []),
              factionCards: freshFactionCards || (root.SCTMG_CARDS ? root.SCTMG_CARDS.FACTION_CARDS : []),
              tacticalCards: freshTacticalCards || (root.SCTMG_CARDS ? root.SCTMG_CARDS.TACTICAL_CARDS : []),
              ruleSections: freshRuleSections || (root.SCTMG_RULES ? root.SCTMG_RULES.RULE_SECTIONS : []),
              diffs,
            }));
          } catch { /* quota */ }
        }

        if (rkRes && root.SCTMG_COMMUNITY) {
          const rkDoc = unpackDoc(rkRes);
          if (Array.isArray(rkDoc.rows)) {
            root.SCTMG_COMMUNITY.GLOBAL_RANKING = rkDoc.rows.map((r) => ({
              name: String(r.n || 'Commander'),
              wins: parseIntSafe(r.w, 0),
              draws: parseIntSafe(r.d, 0),
              losses: parseIntSafe(r.l, 0),
              skill: r.s != null ? r.s : null,
              xp: parseIntSafe(r.x, 0),
              casualWins: parseIntSafe(r.cw, 0),
              casualLosses: parseIntSafe(r.cl, 0),
              casualDraws: parseIntSafe(r.cd, 0),
              region: r.r || 'Global',
            })).sort((a, b) => (b.skill || 0) - (a.skill || 0) || b.xp - a.xp);
          }
        }

        if (clRes && Array.isArray(clRes.documents) && root.SCTMG_COMMUNITY) {
          root.SCTMG_COMMUNITY.UNN_CHANGELOGS = clRes.documents.map(unpackDoc).map((lg) => ({
            id: lg._id,
            timestamp: String(lg.timestamp || lg._updateTime || ''),
            action: String(lg.action || 'update'),
            label: String(lg.label || ''),
            targetName: String(lg.targetName || ''),
            description: cleanHtml(lg.description || ''),
          })).sort((a, b) => b.timestamp.localeCompare(a.timestamp));
        }

        if (root.SCTMG_COMMUNITY) {
          root.SCTMG_COMMUNITY.LAST_UPDATED = nowStr;
          root.SCTMG_COMMUNITY.VERSIONS = remote;
          if (diffs.length) root.SCTMG_COMMUNITY.ERRATA_DIFF = diffs;
        }
      }

      lastStatus = {
        state: didUpdate ? 'updated' : 'synced',
        checkedAt: nowStr,
        remoteVersions: remote,
        diffs,
        watching: Boolean(watchTimer),
        message: didUpdate
          ? `Live synced with sc.starcraft-tmg.com (Units v${remote.unitsVersion} · Cards v${remote.cardsVersion} · Rules v${remote.rulesVersion} · ${diffs.length} unit diffs)`
          : `Up to date with sc.starcraft-tmg.com (Units v${remote.unitsVersion} · Cards v${remote.cardsVersion} · Rules v${remote.rulesVersion})`,
      };
      emit();
      return { ...lastStatus };
    } catch (err) {
      lastStatus = {
        ...lastStatus,
        state: 'offline',
        checkedAt: new Date().toISOString().replace('T', ' ').slice(0, 16) + ' UTC',
        watching: Boolean(watchTimer),
        message: `Offline snapshot active (${err && err.message ? err.message : 'network unavailable'})`,
      };
      emit();
      return { ...lastStatus };
    }
  }

  function setLiveWatch(enabled, intervalMs) {
    if (watchTimer) {
      clearInterval(watchTimer);
      watchTimer = null;
    }
    if (enabled) {
      const ms = Math.max(20000, Number(intervalMs) || 60000);
      watchTimer = setInterval(() => { checkForLiveUpdates({ force: false }); }, ms);
    }
    lastStatus = { ...lastStatus, watching: Boolean(watchTimer) };
    emit();
  }

  function subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function getStatus() {
    return { ...lastStatus };
  }

  return {
    FS_BASE,
    applyCachedOverlayIfNewer,
    checkForLiveUpdates,
    setLiveWatch,
    subscribe,
    getStatus,
    normalizeLiveUnit,
    normalizeLiveCard,
    normalizeLiveRuleSection,
    computeDiffs,
  };
}));
