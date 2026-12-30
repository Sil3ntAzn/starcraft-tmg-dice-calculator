#!/usr/bin/env python3
"""
StarCraft: Tabletop Miniatures Game — Live Command Center Auto-Sync
Fetches live public guest data from https://sc.starcraft-tmg.com/ (Archon Studio's
official StarCraft TMG Command Center public Firestore database):
  - system_metadata/versions (live version stamps for units, cards, rules)
  - army_units (all official Terran, Zerg & Protoss unit cards, stats, weapons, upgrades)
  - tactical_cards (all official Faction Cards & Tactical Cards)
  - rules_sections (complete 15-part official Rulebook & 76-keyword Glossary)
  - faction_cards (official Missions & Deployment Maps)
  - saved_maps (approved official & community battlefield maps)
  - publicRanking/current (Global Competitive Ranking)
  - system_changelogs (official UNN patch notes & updates)

Generates offline-ready UMD JS data modules in data/ and computes an automatic
Errata Diff Log whenever official unit stats, weapons, or point costs change!
"""

import argparse
from datetime import datetime, timezone
import html
import json
from pathlib import Path
import re
import sys
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
SW_JS = ROOT / "sw.js"

FS_PROJECT = "starcrafttmgbeta"
FS_DATABASE = "starcrafttmgbeta"
FS_BASE = f"https://firestore.googleapis.com/v1/projects/{FS_PROJECT}/databases/{FS_DATABASE}/documents"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) StarCraftTMGDiceArena/1.0"


def fetch_json(url, payload=None, timeout=30):
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"User-Agent": UA, "Accept": "application/json"}
    if data is not None:
        headers["Content-Type"] = "application/json"
    req = urllib.request.Request(url, data=data, headers=headers, method="POST" if data is not None else "GET")
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return json.loads(resp.read().decode("utf-8"))


def fs_val(v):
    if not isinstance(v, dict):
        return v
    if "stringValue" in v:
        return v["stringValue"]
    if "integerValue" in v:
        return int(v["integerValue"])
    if "doubleValue" in v:
        return float(v["doubleValue"])
    if "booleanValue" in v:
        return bool(v["booleanValue"])
    if "nullValue" in v:
        return None
    if "timestampValue" in v:
        return v["timestampValue"]
    if "arrayValue" in v:
        return [fs_val(x) for x in v["arrayValue"].get("values", [])]
    if "mapValue" in v:
        return {k: fs_val(val) for k, val in v["mapValue"].get("fields", {}).items()}
    return v


def unpack_doc(doc):
    out = {k: fs_val(v) for k, v in doc.get("fields", {}).items()}
    out["_id"] = doc.get("name", "").split("/")[-1]
    out["_updateTime"] = doc.get("updateTime", "")
    return out


def fetch_collection(coll_name, page_size=200, max_pages=5):
    docs = []
    token = None
    for _ in range(max_pages):
        url = f"{FS_BASE}/{coll_name}?pageSize={page_size}"
        if token:
            url += f"&pageToken={token}"
        res = fetch_json(url)
        for d in res.get("documents", []):
            docs.append(unpack_doc(d))
        token = res.get("nextPageToken")
        if not token:
            break
    return docs


def run_query(structured_query):
    rows = fetch_json(f"{FS_BASE}:runQuery", payload={"structuredQuery": structured_query})
    out = []
    for row in rows:
        if "document" in row:
            out.append(unpack_doc(row["document"]))
    return out


def clean_html_text(s):
    if not s:
        return ""
    text = html.unescape(str(s))
    text = re.sub(r"<br\s*/?>", "\n", text, flags=re.I)
    text = re.sub(r"</p>|</div>|</li>", "\n", text, flags=re.I)
    text = re.sub(r"<[^>]+>", "", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def flatten_rule_blocks(content):
    if isinstance(content, str):
        return clean_html_text(content)
    if isinstance(content, list):
        parts = []
        for blk in content:
            if isinstance(blk, dict):
                btype = blk.get("type", "text")
                if btype == "table" and isinstance(blk.get("rows"), list):
                    rows_txt = []
                    for r in blk["rows"]:
                        if isinstance(r, list):
                            rows_txt.append(" | ".join(clean_html_text(c) for c in r))
                    if rows_txt:
                        parts.append("\n".join(rows_txt))
                else:
                    val = blk.get("value") or blk.get("text") or blk.get("title") or ""
                    if isinstance(val, str):
                        t = clean_html_text(val)
                        if t:
                            parts.append(t)
                    elif isinstance(val, list):
                        t = flatten_rule_blocks(val)
                        if t:
                            parts.append(t)
            elif isinstance(blk, str):
                t = clean_html_text(blk)
                if t:
                    parts.append(t)
        return "\n".join(parts)
    return ""


def parse_int(val, default=0):
    if val is None:
        return default
    m = re.search(r"-?\d+", str(val))
    return int(m.group(0)) if m else default


def parse_target_num(val):
    if val is None:
        return None
    s = str(val).strip()
    if not s or s == "-":
        return None
    m = re.search(r"(\d+)", s)
    return int(m.group(1)) if m else None


def parse_tags_list(raw):
    def norm_tag(x):
        t = str(x).strip()
        return "Armoured" if t.lower() == "armored" else t
    if isinstance(raw, list):
        return [norm_tag(x) for x in raw if str(x).strip()]
    if not raw:
        return []
    return [norm_tag(t) for t in re.split(r"[,•|]+", str(raw)) if t.strip() and t.strip() != "-"]


def parse_range_val(raw):
    s = str(raw or "").strip()
    if not s or s == "-":
        return {"raw": "-", "type": "none", "inches": 0}
    up = s.upper()
    if up == "E":
        return {"raw": "E", "type": "engagement", "inches": 1}
    if up in ("FT", "FLAMER", "FLAME"):
        return {"raw": "FT", "type": "flamer", "inches": 8}
    if up in ("BT", "BLAST"):
        return {"raw": "BT", "type": "blast", "inches": 12}
    m = re.search(r"(\d+)", s)
    return {"raw": s, "type": "ranged", "inches": int(m.group(1)) if m else 12}


def normalize_weapon(w, is_upgrade=False):
    phase_raw = str(w.get("phase") or "Assault Phase").strip()
    phase = "combat" if "combat" in phase_raw.lower() else "assault"
    rng_info = parse_range_val(w.get("range"))
    if rng_info["type"] == "engagement":
        phase = "combat"
    effects_raw = str(w.get("effects") or w.get("keywords") or "").strip()
    effects_list = [e.strip() for e in re.split(r"[•,;]+", effects_raw) if e.strip() and e.strip() != "-"]
    surge_tags = parse_tags_list(w.get("surge"))
    sdie_raw = str(w.get("surgeDice") or w.get("sDie") or "-").strip()
    if not sdie_raw:
        sdie_raw = "-"
    cost_s = parse_int(w.get("costS"), 0)
    cost_l = parse_int(w.get("costL"), 0)
    replaces = str(w.get("replaces") or "").strip()
    upg = is_upgrade or bool(cost_s > 0 or cost_l > 0 or replaces)
    return {
        "name": str(w.get("name") or "Weapon").strip(),
        "phase": phase,
        "phaseLabel": phase_raw,
        "range": rng_info["raw"],
        "rangeInches": rng_info["inches"],
        "rangeType": rng_info["type"],
        "target": str(w.get("target") or "Ground").strip(),
        "roa": str(w.get("roa") or "1").strip(),
        "hit": parse_target_num(w.get("hit")) or 4,
        "hitRaw": str(w.get("hit") or "4+").strip(),
        "surge": surge_tags,
        "surgeRaw": ", ".join(surge_tags) if surge_tags else "-",
        "surgeDice": sdie_raw,
        "dmg": parse_int(w.get("dmg"), 1),
        "effects": effects_list,
        "effectsRaw": " • ".join(effects_list) if effects_list else "-",
        "replaces": replaces,
        "costS": cost_s,
        "costL": cost_l,
        "isUpgrade": upg,
    }


def parse_legacy_upgrade_weapon(u_item):
    """Some units (e.g. older upgrade descriptions) embed weapon profiles inside upgrades[]."""
    desc = str(u_item.get("description") or "")
    if "RoA:" not in desc or "HIT:" not in desc:
        return None
    rng = re.search(r"RANGE:\s*([^|\n]+)", desc, re.I)
    tgt = re.search(r"TARGET:\s*([^|\n]+)", desc, re.I)
    roa = re.search(r"RoA:\s*([^|\n]+)", desc, re.I)
    hit = re.search(r"HIT:\s*([^|\n]+)", desc, re.I)
    dmg = re.search(r"DMG:\s*([^|\n]+)", desc, re.I)
    srg = re.search(r"SURGE:\s*([^\n(]+)(?:\(([^)]+)\))?", desc, re.I)
    kw = re.search(r"(?:KEYWORDS?|EFFECTS?):\s*([^\n]+)", desc, re.I)
    return normalize_weapon({
        "name": u_item.get("name", "Weapon"),
        "phase": u_item.get("phase", "Assault Phase"),
        "range": rng.group(1).strip() if rng else "E",
        "target": tgt.group(1).strip() if tgt else "Ground",
        "roa": roa.group(1).strip() if roa else "1",
        "hit": hit.group(1).strip() if hit else "4+",
        "dmg": dmg.group(1).strip() if dmg else "1",
        "surge": srg.group(1).strip() if srg else "-",
        "surgeDice": srg.group(2).strip() if (srg and srg.group(2)) else "-",
        "effects": kw.group(1).strip() if kw else "-",
        "replaces": u_item.get("linkedTo", ""),
        "costS": u_item.get("costS", 0),
        "costL": u_item.get("costL", 0),
    }, is_upgrade=(parse_int(u_item.get("costS"), 0) > 0 or parse_int(u_item.get("costL"), 0) > 0))


def parse_squad_profile(raw_profile):
    tiers = []
    for row in (raw_profile or []):
        mc = str(row.get("modelCount") or "-").strip()
        if not mc or mc == "-":
            continue
        m = re.match(r"(\d+)\s*-\s*(\d+)", mc)
        if m:
            lo, hi = int(m.group(1)), int(m.group(2))
        else:
            n = parse_int(mc, 1)
            lo, hi = n, n
        tiers.append({
            "tier": parse_int(row.get("tier"), len(tiers) + 1),
            "minModels": lo,
            "maxModels": hi,
            "label": mc,
            "supply": parse_int(row.get("supply"), 0),
        })
    tiers.sort(key=lambda t: t["minModels"])
    return tiers


def normalize_unit(doc):
    stats = doc.get("stats") or {}
    small = doc.get("small") or {}
    large = doc.get("large") or {}

    spd_raw = str(stats.get("speed") or "-").strip()
    spd_parts = [parse_int(p, 0) for p in spd_raw.split("/") if re.search(r"\d+", p)]
    speed_base = spd_parts[0] if spd_parts else 0
    speed_single = spd_parts[1] if len(spd_parts) > 1 else speed_base

    shld_raw = str(stats.get("shield") or "-").strip()
    shield = parse_int(shld_raw, 0) if shld_raw and shld_raw != "-" else 0

    weapons = []
    weapon_upgrades = []
    for w in (doc.get("weapons") or []):
        nw = normalize_weapon(w)
        if nw["isUpgrade"]:
            weapon_upgrades.append(nw)
        else:
            weapons.append(nw)

    abilities = []
    ability_upgrades = []
    for ab in (doc.get("abilities") or []):
        c_s = parse_int(ab.get("costS"), 0)
        c_l = parse_int(ab.get("costL"), 0)
        entry = {
            "name": str(ab.get("name") or "").strip(),
            "phase": str(ab.get("phase") or "Any Phase").strip(),
            "state": str(ab.get("state") or "Passive").strip(),
            "energy": str(ab.get("energy") or "").strip(),
            "text": clean_html_text(ab.get("text") or ""),
            "costS": c_s,
            "costL": c_l,
            "isUpgrade": bool(c_s > 0 or c_l > 0),
        }
        if entry["isUpgrade"]:
            ability_upgrades.append(entry)
        else:
            abilities.append(entry)

    # Handle legacy upgrades[] array if present (e.g. Praetor Guard style or extra upgrades)
    existing_w_names = {w["name"].lower() for w in weapons + weapon_upgrades}
    existing_a_names = {a["name"].lower() for a in abilities + ability_upgrades}
    for u_item in (doc.get("upgrades") or []):
        w_parsed = parse_legacy_upgrade_weapon(u_item)
        if w_parsed:
            if w_parsed["name"].lower() not in existing_w_names:
                existing_w_names.add(w_parsed["name"].lower())
                if w_parsed["isUpgrade"]:
                    weapon_upgrades.append(w_parsed)
                else:
                    weapons.append(w_parsed)
        else:
            nm = str(u_item.get("name") or "").strip()
            if nm and nm.lower() not in existing_a_names:
                existing_a_names.add(nm.lower())
                c_s = parse_int(u_item.get("costS"), 0)
                c_l = parse_int(u_item.get("costL"), 0)
                act = str(u_item.get("activation") or "")
                state = "Active" if "active" in act.lower() else ("Reaction" if "reaction" in act.lower() else "Passive")
                em = re.search(r"\(([^)]+)\)", act)
                entry = {
                    "name": nm,
                    "phase": str(u_item.get("phase") or "Any Phase").strip(),
                    "state": state,
                    "energy": em.group(1).strip() if em else "",
                    "text": clean_html_text(u_item.get("description") or ""),
                    "costS": c_s,
                    "costL": c_l,
                    "isUpgrade": bool(c_s > 0 or c_l > 0),
                }
                if entry["isUpgrade"]:
                    ability_upgrades.append(entry)
                else:
                    abilities.append(entry)

    s_models = parse_int(small.get("models"), 1)
    s_cost = parse_int(small.get("cost"), 0)
    s_supply = parse_int(small.get("supply"), 0)
    l_models = parse_int(large.get("models"), 0)
    l_cost = parse_int(large.get("cost"), 0)
    l_supply = parse_int(large.get("supply"), 0)

    uid = str(doc.get("id") or doc.get("_id") or "").strip()
    return {
        "id": uid,
        "name": str(doc.get("name") or uid).strip(),
        "faction": str(doc.get("faction") or "Terran").strip(),
        "unitType": str(doc.get("unitType") or "Core").strip(),
        "unique": bool(doc.get("unique", False)),
        "tags": parse_tags_list(doc.get("tags")),
        "factionTags": parse_tags_list(doc.get("keywords")),
        "restrictedTo": parse_tags_list(doc.get("restrictedTo")),
        "grantedBy": parse_tags_list(doc.get("grantedBy")),
        "summonedBy": parse_tags_list(doc.get("summonedBy")),
        "excludes": parse_tags_list(doc.get("excludes")),
        "combatRange": parse_int(doc.get("combatRange"), 1),
        "stats": {
            "shield": shield,
            "shieldRaw": shld_raw or "-",
            "speed": speed_base,
            "speedSingle": speed_single,
            "speedRaw": spd_raw or "-",
            "evade": parse_target_num(stats.get("evade")),
            "evadeRaw": str(stats.get("evade") or "-").strip() or "-",
            "armor": parse_target_num(stats.get("armor")) or 6,
            "armorRaw": str(stats.get("armor") or "6+").strip() or "6+",
            "hp": max(1, parse_int(stats.get("hp"), 1)),
            "size": parse_int(stats.get("size"), 1) if str(stats.get("size") or "-").strip() != "-" else 0,
            "sizeRaw": str(stats.get("size") or "-").strip() or "-",
        },
        "small": {"models": max(1, s_models), "cost": s_cost, "supply": s_supply},
        "large": {"models": l_models, "cost": l_cost, "supply": l_supply} if l_models > 0 else None,
        "squadProfile": parse_squad_profile(doc.get("squadProfile")),
        "weapons": weapons,
        "weaponUpgrades": weapon_upgrades,
        "abilities": abilities,
        "abilityUpgrades": ability_upgrades,
        "updatedAt": doc.get("_updateTime", ""),
    }


def normalize_card(doc):
    slots_raw = doc.get("slots") or {}
    boosts = []
    for b in (doc.get("boosts") or []):
        if isinstance(b, dict):
            boosts.append({
                "name": str(b.get("name") or "").strip(),
                "description": clean_html_text(b.get("description") or b.get("text") or ""),
            })
    return {
        "id": str(doc.get("id") or doc.get("_id") or "").strip(),
        "name": str(doc.get("name") or "").strip(),
        "faction": str(doc.get("faction") or "Terran").strip(),
        "isFactionCard": bool(doc.get("isFactionCard", False)),
        "isUnique": bool(doc.get("isUnique", False)),
        "cost": parse_int(doc.get("cost"), 0),
        "resource": parse_int(doc.get("resource"), 0),
        "factionTags": parse_tags_list(doc.get("factionTags")),
        "tags": parse_tags_list(doc.get("tags")),
        "slots": {
            "Hero": parse_int(slots_raw.get("Hero"), 0),
            "Core": parse_int(slots_raw.get("Core"), 0),
            "Elite": parse_int(slots_raw.get("Elite"), 0),
            "Support": parse_int(slots_raw.get("Support"), 0),
            "Air": parse_int(slots_raw.get("Air"), 0),
        },
        "boosts": boosts,
        "updatedAt": doc.get("_updateTime", ""),
    }


def compute_errata_diff(prev_units, new_units):
    if not prev_units:
        return []
    prev_map = {u["id"]: u for u in prev_units}
    diffs = []
    for u in new_units:
        old = prev_map.get(u["id"])
        if not old:
            diffs.append({
                "unitId": u["id"],
                "unitName": u["name"],
                "faction": u["faction"],
                "type": "added",
                "summary": f"New unit added ({u['small']['cost']} Minerals)",
            })
            continue
        changes = []
        if old["small"]["cost"] != u["small"]["cost"]:
            changes.append(f"Small cost {old['small']['cost']} → {u['small']['cost']}")
        if (old.get("large") or {}).get("cost") != (u.get("large") or {}).get("cost"):
            changes.append(f"Large cost {(old.get('large') or {}).get('cost', 0)} → {(u.get('large') or {}).get('cost', 0)}")
        for k in ("shield", "speedRaw", "evadeRaw", "armorRaw", "hp", "sizeRaw"):
            if old["stats"].get(k) != u["stats"].get(k):
                changes.append(f"{k}: {old['stats'].get(k)} → {u['stats'].get(k)}")
        if len(old.get("weapons", [])) != len(u.get("weapons", [])):
            changes.append(f"Weapons count {len(old.get('weapons', []))} → {len(u.get('weapons', []))}")
        else:
            for ow, nw in zip(old.get("weapons", []), u.get("weapons", [])):
                for wk in ("range", "roa", "hitRaw", "surgeRaw", "surgeDice", "dmg", "effectsRaw"):
                    if ow.get(wk) != nw.get(wk):
                        changes.append(f"{nw['name']} {wk}: {ow.get(wk)} → {nw.get(wk)}")
        if changes:
            diffs.append({
                "unitId": u["id"],
                "unitName": u["name"],
                "faction": u["faction"],
                "type": "changed",
                "summary": "; ".join(changes[:6]),
            })
    return diffs


def load_previous_units():
    p = DATA_DIR / "sc-units.js"
    if not p.exists():
        return []
    try:
        txt = p.read_text(encoding="utf-8")
        m = re.search(r"const OFFICIAL_UNITS = (\[.*?\]);", txt, re.S)
        if m:
            return json.loads(m.group(1))
    except Exception:
        pass
    return []


def bump_service_worker():
    if not SW_JS.exists():
        return
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M")
    txt = SW_JS.read_text(encoding="utf-8")
    new_txt = re.sub(r"const CACHE_NAME = '[^']+';", f"const CACHE_NAME = 'sctmg-arena-v1-{stamp}';", txt)
    if new_txt != txt:
        SW_JS.write_text(new_txt, encoding="utf-8")
        print(f"  [sw.js] Bumped CACHE_NAME -> sctmg-arena-v1-{stamp}")


def write_umd(path, global_name, header_comment, body_js):
    content = f"""/**
 * {header_comment}
 */
(function (root, factory) {{
  if (typeof module === 'object' && module.exports) {{
    module.exports = factory();
  }} else {{
    root.{global_name} = factory();
  }}
}}(typeof self !== 'undefined' ? self : this, function () {{
  'use strict';
{body_js}
}}));
"""
    path.write_text(content, encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description="Sync live StarCraft TMG Command Center data")
    parser.add_argument("--if-changed", action="store_true", help="Skip rebuild if remote versions match sync-meta.json")
    parser.add_argument("--force", action="store_true", help="Always rebuild all data files")
    parser.add_argument("--bump-sw", action="store_true", help="Bump sw.js cache version after sync")
    args = parser.parse_args()

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    meta_path = DATA_DIR / "sync-meta.json"
    old_meta = json.loads(meta_path.read_text(encoding="utf-8")) if meta_path.exists() else {}

    print("Checking sc.starcraft-tmg.com live system_metadata/versions...")
    versions_doc = unpack_doc(fetch_json(f"{FS_BASE}/system_metadata/versions"))
    remote_versions = {
        "unitsVersion": versions_doc.get("unitsVersion", 0),
        "cardsVersion": versions_doc.get("cardsVersion", 0),
        "rulesVersion": versions_doc.get("rulesVersion", 0),
        "updateTime": versions_doc.get("_updateTime", ""),
    }
    print(f"  Remote versions: units={remote_versions['unitsVersion']}, cards={remote_versions['cardsVersion']}, rules={remote_versions['rulesVersion']}")

    if args.if_changed and not args.force:
        if (
            old_meta.get("unitsVersion") == remote_versions["unitsVersion"]
            and old_meta.get("cardsVersion") == remote_versions["cardsVersion"]
            and old_meta.get("rulesVersion") == remote_versions["rulesVersion"]
        ):
            print("  Versions match local sync-meta.json. No update needed.")
            return 0

    now_utc = datetime.now(timezone.utc)
    now_iso = now_utc.strftime("%Y-%m-%d %H:%M UTC")
    now_date = now_utc.strftime("%Y-%m-%d")

    prev_units = load_previous_units()

    # 1. Units
    print("Fetching army_units...")
    raw_units = fetch_collection("army_units")
    units = [normalize_unit(d) for d in raw_units]
    units.sort(key=lambda u: (u["faction"], {"Hero": 0, "Core": 1, "Elite": 2, "Support": 3, "Air": 4, "Other": 5}.get(u["unitType"], 9), u["name"]))
    print(f"  Normalized {len(units)} official StarCraft TMG units")

    errata_diffs = compute_errata_diff(prev_units, units)

    # 2. Faction Cards & Tactical Cards
    print("Fetching tactical_cards (Faction + Tactical Cards)...")
    raw_cards = fetch_collection("tactical_cards")
    cards = [normalize_card(d) for d in raw_cards]
    cards.sort(key=lambda c: (c["faction"], 0 if c["isFactionCard"] else 1, c["name"]))
    faction_cards = [c for c in cards if c["isFactionCard"]]
    tactical_cards = [c for c in cards if not c["isFactionCard"]]
    print(f"  Normalized {len(faction_cards)} Faction Cards + {len(tactical_cards)} Tactical Cards")

    # 3. Official Rules & 76-Keyword Glossary
    print("Fetching rules_sections...")
    raw_rules = fetch_collection("rules_sections")
    raw_rules.sort(key=lambda x: x.get("order", 999))
    rule_sections = []
    keywords_glossary = []
    for sec in raw_rules:
        sec_items = []
        is_kw_sec = "KEYWORD" in str(sec.get("title") or "").upper()
        for it in (sec.get("items") or []):
            sub_list = []
            for sub in (it.get("subItems") or []):
                st = str(sub.get("title") or "").strip()
                sc = flatten_rule_blocks(sub.get("content"))
                if is_kw_sec and st:
                    keywords_glossary.append({"term": st, "definition": sc})
                sub_list.append({"title": st, "text": sc})
            sec_items.append({
                "title": str(it.get("title") or "").strip(),
                "text": flatten_rule_blocks(it.get("content")),
                "subItems": sub_list,
            })
        rule_sections.append({
            "id": sec.get("_id", ""),
            "order": sec.get("order", 0),
            "title": str(sec.get("title") or "").strip(),
            "items": sec_items,
        })
    keywords_glossary.sort(key=lambda k: k["term"].lower())
    print(f"  Normalized {len(rule_sections)} Rulebook sections & {len(keywords_glossary)} official Keywords")

    # 4. Missions, Deployments & Approved Battlefield Maps
    print("Fetching official Missions, Deployments & Battlefield Maps...")
    missions_raw = run_query({
        "from": [{"collectionId": "faction_cards"}],
        "where": {"compositeFilter": {"op": "AND", "filters": [
            {"fieldFilter": {"field": {"fieldPath": "faction"}, "op": "EQUAL", "value": {"stringValue": "the_game"}}},
            {"fieldFilter": {"field": {"fieldPath": "type"}, "op": "EQUAL", "value": {"stringValue": "mission"}}},
        ]}},
    })
    missions = [{
        "id": str(m.get("id") or m.get("_id")),
        "refId": str(m.get("refId") or ""),
        "name": str(m.get("name") or "").strip(),
        "format": str(m.get("format") or "Standard").strip(),
        "gameLength": parse_int(m.get("gameLength"), 5),
        "startingSupply": parse_int(m.get("startingSupply"), 6),
        "extraSupply": str(m.get("extraSupply") or "2 per round").strip(),
        "missionParams": clean_html_text(m.get("missionParams") or ""),
        "scoringConditions": clean_html_text(m.get("scoringConditions") or ""),
        "additionalConditions": clean_html_text(m.get("additionalConditions") or ""),
    } for m in missions_raw]
    missions.sort(key=lambda x: (parse_int(x["refId"], 999), x["name"]))

    deploys_raw = run_query({
        "from": [{"collectionId": "faction_cards"}],
        "where": {"compositeFilter": {"op": "AND", "filters": [
            {"fieldFilter": {"field": {"fieldPath": "faction"}, "op": "EQUAL", "value": {"stringValue": "the_game"}}},
            {"fieldFilter": {"field": {"fieldPath": "type"}, "op": "EQUAL", "value": {"stringValue": "deployment"}}},
        ]}},
    })
    deployments = [{
        "id": str(d.get("_id")),
        "name": str(d.get("name") or "").strip(),
        "gameSize": str(d.get("gameSize") or "Standard").strip(),
        "frontUrl": str(d.get("frontUrl") or ""),
    } for d in deploys_raw]
    deployments.sort(key=lambda x: (x["gameSize"], x["name"]))

    maps_raw = run_query({
        "from": [{"collectionId": "saved_maps"}],
        "where": {"fieldFilter": {"field": {"fieldPath": "status"}, "op": "EQUAL", "value": {"stringValue": "approved"}}},
    })
    battlefield_maps = []
    for mp in maps_raw:
        st = mp.get("state") or {}
        battlefield_maps.append({
            "id": str(mp.get("id") or mp.get("_id")),
            "name": str(st.get("name") or mp.get("id") or "Battlefield").strip(),
            "mode": str(st.get("mode") or "Standard").strip(),
            "author": str(mp.get("authorName") or "Archon Studio").strip(),
            "isOfficial": bool(mp.get("isOfficial", False)),
            "upvotes": parse_int(mp.get("upvotes"), 0),
            "thumbnailUrl": str(mp.get("thumbnailUrl") or ""),
            "backgroundUrl": str(st.get("backgroundUrl") or ""),
            "itemsCount": len(st.get("items") or []),
            "items": st.get("items") or [],
        })
    battlefield_maps.sort(key=lambda x: (0 if x["isOfficial"] else 1, -x["upvotes"], x["name"]))
    print(f"  Synced {len(missions)} Missions, {len(deployments)} Deployments, {len(battlefield_maps)} Maps")

    # 5. Global Ranking & UNN Changelogs
    print("Fetching Global Ranking & UNN Changelogs...")
    ranking_rows = []
    try:
        rk_doc = unpack_doc(fetch_json(f"{FS_BASE}/publicRanking/current"))
        for r in (rk_doc.get("rows") or []):
            ranking_rows.append({
                "name": str(r.get("n") or "Commander"),
                "wins": parse_int(r.get("w"), 0),
                "draws": parse_int(r.get("d"), 0),
                "losses": parse_int(r.get("l"), 0),
                "skill": r.get("s"),
                "xp": parse_int(r.get("x"), 0),
                "casualWins": parse_int(r.get("cw"), 0),
                "casualLosses": parse_int(r.get("cl"), 0),
                "casualDraws": parse_int(r.get("cd"), 0),
                "region": r.get("r") or "Global",
            })
        ranking_rows.sort(key=lambda r: (-(r["skill"] or 0), -r["xp"], r["name"]))
    except Exception as exc:
        print(f"  warn: ranking fetch failed: {exc}", file=sys.stderr)

    changelogs = []
    try:
        raw_logs = fetch_collection("system_changelogs", page_size=100, max_pages=1)
        for lg in raw_logs:
            changelogs.append({
                "id": lg.get("_id", ""),
                "timestamp": str(lg.get("timestamp") or lg.get("_updateTime") or ""),
                "action": str(lg.get("action") or "update"),
                "label": str(lg.get("label") or ""),
                "targetName": str(lg.get("targetName") or ""),
                "description": clean_html_text(lg.get("description") or ""),
            })
        changelogs.sort(key=lambda x: x["timestamp"], reverse=True)
        changelogs = changelogs[:60]
    except Exception as exc:
        print(f"  warn: changelogs fetch failed: {exc}", file=sys.stderr)
    print(f"  Synced {len(ranking_rows)} Global Ranking players & {len(changelogs)} UNN Changelog entries")

    # Write data/sc-units.js
    faction_meta = {
        "Terran": {
            "id": "Terran",
            "color": "#38bdf8",
            "accent": "#0284c7",
            "resource": "Command Points",
            "resourceShort": "CP",
            "icon": "🛡️",
            "tagline": "Adaptive combined-arms firebases, Stimpack bursts & Siege Mode artillery.",
        },
        "Zerg": {
            "id": "Zerg",
            "color": "#c084fc",
            "accent": "#9333ea",
            "resource": "Biomass",
            "resourceShort": "BM",
            "icon": "🧬",
            "tagline": "Relentless swarm pressure, Creep mobility, Burrow ambushes & Impact charges.",
        },
        "Protoss": {
            "id": "Protoss",
            "color": "#facc15",
            "accent": "#ca8a04",
            "resource": "Psionic Energy",
            "resourceShort": "PE",
            "icon": "💠",
            "tagline": "Elite plasma shields, Warp/Blink repositioning & devastating psionic strikes.",
        },
    }

    write_umd(
        DATA_DIR / "sc-units.js",
        "SCTMG_UNITS",
        f"StarCraft TMG — Official Unit Database (Auto-synced {now_iso} from sc.starcraft-tmg.com, unitsVersion={remote_versions['unitsVersion']})",
        f"""  const SOURCE_URL = 'https://sc.starcraft-tmg.com/';
  const LAST_UPDATED = {json.dumps(now_iso)};
  const LAST_UPDATED_DATE = {json.dumps(now_date)};
  const UNITS_VERSION = {json.dumps(remote_versions['unitsVersion'])};
  const FACTION_META = {json.dumps(faction_meta, ensure_ascii=False)};
  const OFFICIAL_UNITS = {json.dumps(units, ensure_ascii=False)};
  return {{
    SOURCE_URL, LAST_UPDATED, LAST_UPDATED_DATE, UNITS_VERSION, FACTION_META, OFFICIAL_UNITS
  }};""",
    )

    # Official starter presets matching Command Center (100% legal Minerals/Gas/Slots!)
    starter_lists = [
        {
            "id": "terran-starter-1000",
            "name": "Terran Starter (1,000 Minerals)",
            "faction": "Terran",
            "mineralLimit": 1000,
            "gasLimit": 100,
            "factionCardName": "Raynor's Raiders",
            "units": [
                {"name": "Jim Raynor", "size": "small"},
                {"name": "Marine", "size": "small"},
                {"name": "Marauder", "size": "small"},
                {"name": "Medic", "size": "small"},
                {"name": "Goliath", "size": "small"},
            ],
            "tacticalCards": ["Factory", "Barracks", "Engineering Bay"],
        },
        {
            "id": "zerg-starter-1000",
            "name": "Zerg Swarm Starter (1,000 Minerals)",
            "faction": "Zerg",
            "mineralLimit": 1000,
            "gasLimit": 100,
            "factionCardName": "Kerrigan's Swarm",
            "units": [
                {"name": "Kerrigan", "size": "small"},
                {"name": "Zergling", "size": "small"},
                {"name": "Roach", "size": "small"},
                {"name": "Hydralisk", "size": "small"},
                {"name": "Queen", "size": "small"},
            ],
            "tacticalCards": ["Hatchery", "Spawning Pool", "Roach Warren"],
        },
        {
            "id": "protoss-starter-1000",
            "name": "Khalai Starter (1,000 Minerals)",
            "faction": "Protoss",
            "mineralLimit": 1000,
            "gasLimit": 100,
            "factionCardName": "Khalai",
            "units": [
                {"name": "Artanis", "size": "small"},
                {"name": "Zealot", "size": "small"},
                {"name": "Adept", "size": "small"},
                {"name": "Stalker", "size": "small"},
                {"name": "Sentry", "size": "small"},
            ],
            "tacticalCards": ["Twilight Council", "Gateway", "Forge"],
        },
        {
            "id": "terran-standard-2000",
            "name": "Raynor's Raiders Standard (2,000 Minerals)",
            "faction": "Terran",
            "mineralLimit": 2000,
            "gasLimit": 200,
            "factionCardName": "Raynor's Raiders",
            "units": [
                {"name": "Jim Raynor", "size": "small"},
                {"name": "Raynor's Raider (Marine)", "size": "small"},
                {"name": "Marine", "size": "large"},
                {"name": "Marauder", "size": "large"},
                {"name": "Medic", "size": "small"},
                {"name": "Firebat", "size": "small"},
                {"name": "Siege Tank", "size": "small"},
                {"name": "Siege Tank", "size": "small"},
                {"name": "Goliath", "size": "small"},
            ],
            "tacticalCards": ["Factory", "Factory (Tech Lab)", "Armory", "Barracks (Reactor)", "Barracks (Tech Lab)"],
        },
    ]

    write_umd(
        DATA_DIR / "sc-cards.js",
        "SCTMG_CARDS",
        f"StarCraft TMG — Official Faction Cards & Tactical Cards (Auto-synced {now_iso}, cardsVersion={remote_versions['cardsVersion']})",
        f"""  const LAST_UPDATED = {json.dumps(now_iso)};
  const CARDS_VERSION = {json.dumps(remote_versions['cardsVersion'])};
  const FACTION_CARDS = {json.dumps(faction_cards, ensure_ascii=False)};
  const TACTICAL_CARDS = {json.dumps(tactical_cards, ensure_ascii=False)};
  const STARTER_LISTS = {json.dumps(starter_lists, ensure_ascii=False)};
  return {{
    LAST_UPDATED, CARDS_VERSION, FACTION_CARDS, TACTICAL_CARDS, STARTER_LISTS
  }};""",
    )

    write_umd(
        DATA_DIR / "sc-rules.js",
        "SCTMG_RULES",
        f"StarCraft TMG — Official 15-Part Rulebook & 76-Keyword Glossary (Auto-synced {now_iso}, rulesVersion={remote_versions['rulesVersion']})",
        f"""  const LAST_UPDATED = {json.dumps(now_iso)};
  const RULES_VERSION = {json.dumps(remote_versions['rulesVersion'])};
  const RULE_SECTIONS = {json.dumps(rule_sections, ensure_ascii=False)};
  const KEYWORDS_GLOSSARY = {json.dumps(keywords_glossary, ensure_ascii=False)};
  return {{
    LAST_UPDATED, RULES_VERSION, RULE_SECTIONS, KEYWORDS_GLOSSARY
  }};""",
    )

    write_umd(
        DATA_DIR / "sc-missions-maps.js",
        "SCTMG_MISSIONS_MAPS",
        f"StarCraft TMG — Official Missions, Deployments & Battlefield Maps (Auto-synced {now_iso})",
        f"""  const LAST_UPDATED = {json.dumps(now_iso)};
  const OFFICIAL_MISSIONS = {json.dumps(missions, ensure_ascii=False)};
  const OFFICIAL_DEPLOYMENTS = {json.dumps(deployments, ensure_ascii=False)};
  const BATTLEFIELD_MAPS = {json.dumps(battlefield_maps, ensure_ascii=False)};
  return {{
    LAST_UPDATED, OFFICIAL_MISSIONS, OFFICIAL_DEPLOYMENTS, BATTLEFIELD_MAPS
  }};""",
    )

    write_umd(
        DATA_DIR / "sc-community.js",
        "SCTMG_COMMUNITY",
        f"StarCraft TMG — Global Competitive Ranking, UNN Changelogs & Live Errata Diff (Auto-synced {now_iso})",
        f"""  const LAST_UPDATED = {json.dumps(now_iso)};
  const LAST_UPDATED_DATE = {json.dumps(now_date)};
  const VERSIONS = {json.dumps(remote_versions, ensure_ascii=False)};
  const GLOBAL_RANKING = {json.dumps(ranking_rows, ensure_ascii=False)};
  const UNN_CHANGELOGS = {json.dumps(changelogs, ensure_ascii=False)};
  const ERRATA_DIFF = {json.dumps(errata_diffs, ensure_ascii=False)};
  return {{
    LAST_UPDATED, LAST_UPDATED_DATE, VERSIONS, GLOBAL_RANKING, UNN_CHANGELOGS, ERRATA_DIFF
  }};""",
    )

    sync_meta = {
        "source": "https://sc.starcraft-tmg.com/",
        "syncedAt": now_iso,
        "syncedDate": now_date,
        "unitsVersion": remote_versions["unitsVersion"],
        "cardsVersion": remote_versions["cardsVersion"],
        "rulesVersion": remote_versions["rulesVersion"],
        "remoteUpdateTime": remote_versions["updateTime"],
        "unitCount": len(units),
        "factionCardCount": len(faction_cards),
        "tacticalCardCount": len(tactical_cards),
        "keywordCount": len(keywords_glossary),
        "missionCount": len(missions),
        "deploymentCount": len(deployments),
        "mapCount": len(battlefield_maps),
        "rankingCount": len(ranking_rows),
        "errataDiffCount": len(errata_diffs),
    }
    meta_path.write_text(json.dumps(sync_meta, indent=2) + "\n", encoding="utf-8")

    if args.bump_sw:
        bump_service_worker()

    print(f"[OK] StarCraft TMG Command Center sync complete -> {DATA_DIR}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
