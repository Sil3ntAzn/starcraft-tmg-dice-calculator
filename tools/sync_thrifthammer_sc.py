#!/usr/bin/env python3
"""
StarCraft: Tabletop Miniatures Game — Live ThriftHammer Retail Pricing Auto-Sync
Fetches live US best street prices, official Archon Studio MSRP, discount %,
SKU codes, and per-retailer stock/price tables from public ThriftHammer pages:
  - https://thrifthammer.com/products/?category=starcraft
  - https://thrifthammer.com/products/<slug>/ (individual SKU detail pages)

Maps all 25+ StarCraft TMG retail kits (including Starter Sets & Expansion Sets)
to every official unit in data/sc-units.js, computes smart Starter-Set bundle
coverage, and writes data/sc-prices-thrifthammer.js.
"""

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
from datetime import datetime, timezone
import html
import json
from pathlib import Path
import re
import sys
import urllib.request

ROOT = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT / "data"
OUT_JS = DATA_DIR / "sc-prices-thrifthammer.js"
SW_JS = ROOT / "sw.js"

BASE_URL = "https://thrifthammer.com"
CAT_URL = f"{BASE_URL}/products/?category=starcraft"
UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) StarCraftTMGDiceArena/1.0"

# Official Archon Studio StarCraft TMG box model counts & multi-unit box contents
# (Single-unit expansions + Faction Starter Sets)
BOX_CONTENTS = {
    "starcraft-marine": {"models": {"marine": 9}, "unitModels": 9, "faction": "Terran", "kind": "unit"},
    "starcraft-marauder": {"models": {"marauder": 4}, "unitModels": 4, "faction": "Terran", "kind": "unit"},
    "starcraft-medic": {"models": {"medic": 3}, "unitModels": 3, "faction": "Terran", "kind": "unit"},
    "starcraft-goliath": {"models": {"goliath": 1}, "unitModels": 1, "faction": "Terran", "kind": "unit"},
    "starcraft-siege-tank-terran-expansion-set": {"models": {"siege_tank": 1}, "unitModels": 1, "faction": "Terran", "kind": "unit"},
    "starcraft-jim-raynor-point-defense-drone": {"models": {"jim_raynor": 1, "point_defense_drone": 1}, "unitModels": 1, "faction": "Terran", "kind": "hero"},
    "starcraft-firebat": {"models": {"firebat": 6}, "unitModels": 6, "faction": "Terran", "kind": "unit"},
    "starcraft-raven": {"models": {"raven": 1, "auto_turret": 2, "point_defense_drone": 1}, "unitModels": 1, "faction": "Terran", "kind": "unit"},
    "starcraft-nova": {"models": {"nova_assault_mode": 1, "nova_stealth_mode": 1, "holo_decoy": 1}, "unitModels": 1, "faction": "Terran", "kind": "hero"},

    "starcraft-zergling": {"models": {"zergling": 18}, "unitModels": 18, "faction": "Zerg", "kind": "unit"},
    "starcraft-roach": {"models": {"roach": 6}, "unitModels": 6, "faction": "Zerg", "kind": "unit"},
    "starcraft-hydralisk": {"models": {"hydralisk": 4}, "unitModels": 4, "faction": "Zerg", "kind": "unit"},
    "starcraft-queen": {"models": {"queen": 1}, "unitModels": 1, "faction": "Zerg", "kind": "unit"},
    "starcraft-ravager-zerg-expansion-set": {"models": {"ravager": 2}, "unitModels": 2, "faction": "Zerg", "kind": "unit"},
    "starcraft-kerrigan-omega-worm": {"models": {"kerrigan": 1, "omega_worm": 1}, "unitModels": 1, "faction": "Zerg", "kind": "hero"},
    "starcraft-zagara": {"models": {"zagara": 1}, "unitModels": 1, "faction": "Zerg", "kind": "hero"},

    "starcraft-zealot": {"models": {"zealot": 3}, "unitModels": 3, "faction": "Protoss", "kind": "unit"},
    "starcraft-adept": {"models": {"adept": 4}, "unitModels": 4, "faction": "Protoss", "kind": "unit"},
    "starcraft-stalker": {"models": {"stalker": 2}, "unitModels": 2, "faction": "Protoss", "kind": "unit"},
    "starcraft-sentry": {"models": {"sentry": 2}, "unitModels": 2, "faction": "Protoss", "kind": "unit"},
    "starcraft-immortal-protoss-expansion-set": {"models": {"immortal": 1}, "unitModels": 1, "faction": "Protoss", "kind": "unit"},
    "starcraft-artanis-pylon": {"models": {"artanis": 1, "pylon": 1}, "unitModels": 1, "faction": "Protoss", "kind": "hero"},
    "starcraft-zeratul-protoss-hero-expansion-set": {"models": {"zeratul": 1}, "unitModels": 1, "faction": "Protoss", "kind": "hero"},
    "starcraft-high-templar": {"models": {"high_templar": 4}, "unitModels": 4, "faction": "Protoss", "kind": "unit"},
    "starcraft-reaver": {"models": {"reaver": 1, "scarab": 2}, "unitModels": 1, "faction": "Protoss", "kind": "unit"},

    # Faction Starter Sets (used by the Smart Starter-Set Bundle Optimizer!)
    "starcraft-terran-starter-set": {
        "faction": "Terran",
        "kind": "starter",
        "models": {"jim_raynor": 1, "point_defense_drone": 1, "marine": 9, "marauder": 4, "medic": 3, "goliath": 1},
    },
    "starcraft-zerg-starter-set": {
        "faction": "Zerg",
        "kind": "starter",
        "models": {"kerrigan": 1, "omega_worm": 1, "zergling": 18, "roach": 6, "hydralisk": 4, "queen": 1},
    },
    "starcraft-protoss-starter-set": {
        "faction": "Protoss",
        "kind": "starter",
        "models": {"artanis": 1, "pylon": 1, "zealot": 3, "adept": 4, "stalker": 2, "sentry": 2},
    },
    "starcraft-lost-temple": {"faction": "Terrain", "kind": "terrain", "models": {}},
    "starcraft-lost-temple-ramp-terrain-expansion-set": {"faction": "Terrain", "kind": "terrain", "models": {}},
    "starcraft-rulebook": {"faction": "Core", "kind": "rulebook", "models": {}},
}

# Variant / sub-faction units that build from the same base Archon Studio plastic miniature box
UNIT_TO_BASE_KIT = {
    "raynor_s_raider__marine_": "marine",
    "spec_ops_marauder__marauder_": "marauder",
    "praetor_guard__zealot_": "zealot",
    "nerazim_watchers__adept_": "adept",
    "slayer__stalker_": "stalker",
    "twilight_templar__high_templar_": "high_templar",
    "kerrigan_swarm_raptor__zergling_": "zergling",
    "corpser__roach_": "roach",
    "hunter_killer__hydralisk_": "hydralisk",
    "impaler__hydralisk_": "hydralisk",
    "tal_darim_pylon": "pylon",
    "phasing_scarab": "scarab",
    "solarite_scarab": "scarab",
}


def fetch_html(url, timeout=25, retries=3):
    import time
    last_err = None
    for attempt in range(retries):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": UA, "Accept": "text/html,application/xhtml+xml"})
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                return resp.read().decode("utf-8", errors="replace")
        except Exception as exc:
            last_err = exc
            if attempt < retries - 1:
                time.sleep(0.5 * (attempt + 1))
    raise last_err


def parse_category_cards(page_html):
    items = []
    for m in re.finditer(r'<a\s+href="(/products/[^"]+)"\s+class="product-card[^"]*">(.*?)</a>', page_html, flags=re.S):
        rel_url, inner = m.group(1), m.group(2)
        slug = rel_url.strip("/").split("/")[-1]
        nm_m = re.search(r'class="product-card-name"[^>]*>(.*?)</div>', inner, flags=re.S)
        pr_m = re.search(r'class="product-card-price"[^>]*>\s*\$([\d,]+\.\d{2})', inner)
        if not nm_m or not pr_m:
            continue
        name = html.unescape(re.sub(r"<[^>]+>", "", nm_m.group(1))).strip()
        price = float(pr_m.group(1).replace(",", ""))
        msrp_m = re.search(r'class="product-card-msrp"[^>]*>[^$]*\$([\d,]+\.\d{2})', inner)
        msrp = float(msrp_m.group(1).replace(",", "")) if msrp_m else price
        pct_off = round((1.0 - price / msrp) * 100) if msrp > price > 0 else 0
        items.append({
            "slug": slug,
            "name": name,
            "price": round(price, 2),
            "msrp": round(msrp, 2),
            "pctOff": max(0, int(pct_off)),
            "url": BASE_URL + rel_url,
        })
    return items


def enrich_product_detail(item):
    try:
        phtml = fetch_html(item["url"])
    except Exception as exc:
        item["retailers"] = []
        item["sku"] = ""
        item["bestRetailer"] = "ThriftHammer"
        item["inStock"] = True
        print(f"    warn: detail fetch failed for {item['slug']}: {exc}", file=sys.stderr)
        return item

    sku_m = re.search(r'SKU:\s*([A-Z0-9-]+)', phtml, re.I)
    item["sku"] = sku_m.group(1).strip() if sku_m else ""

    retailers = []
    for row in re.findall(r"<tr[^>]*>(.*?)</tr>", phtml, flags=re.S):
        cells = [html.unescape(re.sub(r"\s+", " ", re.sub(r"<[^>]+>", " ", c))).strip() for c in re.findall(r"<td[^>]*>(.*?)</td>", row, flags=re.S)]
        if len(cells) >= 4 and "$" in cells[1]:
            pr_m = re.search(r"\$([\d,]+\.\d{2})", cells[1])
            if not pr_m:
                continue
            r_price = float(pr_m.group(1).replace(",", ""))
            r_name = re.sub(r"\s*Best\s*$", "", cells[0], flags=re.I).strip()
            r_disc = cells[2]
            r_stock = cells[3]
            retailers.append({
                "retailer": r_name,
                "price": round(r_price, 2),
                "discount": r_disc,
                "inStock": "in stock" in r_stock.lower(),
                "stockLabel": r_stock,
            })

    retailers.sort(key=lambda r: (0 if r["inStock"] else 1, r["price"]))
    item["retailers"] = retailers
    if retailers:
        best = next((r for r in retailers if r["inStock"]), retailers[0])
        item["bestRetailer"] = best["retailer"]
        item["inStock"] = best["inStock"]
    else:
        item["bestRetailer"] = "Online Retailers"
        item["inStock"] = True
    return item


def norm_token(s):
    return re.sub(r"[^a-z0-9]+", "_", str(s or "").lower()).strip("_")


def load_sc_units():
    p = DATA_DIR / "sc-units.js"
    if not p.exists():
        return []
    txt = p.read_text(encoding="utf-8")
    m = re.search(r"const OFFICIAL_UNITS = (\[.*?\]);", txt, re.S)
    return json.loads(m.group(1)) if m else []


def bump_service_worker():
    if not SW_JS.exists():
        return
    stamp = datetime.now(timezone.utc).strftime("%Y%m%d%H%M")
    txt = SW_JS.read_text(encoding="utf-8")
    new_txt = re.sub(r"const CACHE_NAME = '[^']+';", f"const CACHE_NAME = 'sctmg-arena-v1-{stamp}';", txt)
    if new_txt != txt:
        SW_JS.write_text(new_txt, encoding="utf-8")


def main():
    parser = argparse.ArgumentParser(description="Sync live StarCraft TMG model prices from ThriftHammer")
    parser.add_argument("--force", action="store_true", help="Force refresh")
    parser.add_argument("--bump-sw", action="store_true", help="Bump sw.js cache key")
    args = parser.parse_args()

    DATA_DIR.mkdir(parents=True, exist_ok=True)
    print(f"Fetching live StarCraft TMG catalog from {CAT_URL}...")
    cat_html = fetch_html(CAT_URL)
    catalog = parse_category_cards(cat_html)
    print(f"  Found {len(catalog)} StarCraft TMG products on ThriftHammer. Fetching per-SKU retailer tables...")

    with ThreadPoolExecutor(max_workers=2) as ex:
        futs = [ex.submit(enrich_product_detail, item) for item in catalog]
        for f in as_completed(futs):
            f.result()

    # Attach box metadata & build slug lookup
    by_slug = {}
    for item in catalog:
        meta = BOX_CONTENTS.get(item["slug"], {})
        item["kind"] = meta.get("kind", "starter" if "starter" in item["slug"] else ("terrain" if "terrain" in item["slug"] or "temple" in item["slug"] else ("rulebook" if "rulebook" in item["slug"] else "unit")))
        item["faction"] = meta.get("faction", "Terran" if "terran" in item["slug"] else ("Zerg" if "zerg" in item["slug"] else ("Protoss" if "protoss" in item["slug"] else "Core")))
        item["contents"] = meta.get("models", {})
        item["unitModels"] = meta.get("unitModels", 1)
        by_slug[item["slug"]] = item

    catalog.sort(key=lambda x: ({"starter": 0, "hero": 1, "unit": 2, "terrain": 3, "rulebook": 4}.get(x["kind"], 9), x["faction"], x["name"]))

    # Map all 59 official StarCraft TMG units -> best matching ThriftHammer box
    units = load_sc_units()
    unit_prices = {}

    # Index single-unit/hero boxes by unit key
    unit_key_to_box = {}
    for item in catalog:
        if item["kind"] in ("unit", "hero"):
            for ukey, cnt in item["contents"].items():
                unit_key_to_box[ukey] = (item, cnt)

    # Fallback name-based matching for any newly released boxes on ThriftHammer!
    for u in units:
        uid = u["id"]
        ukey = norm_token(uid)
        uname_key = norm_token(u["name"])
        base_key = UNIT_TO_BASE_KIT.get(ukey)

        # Also extract parenthetical base unit e.g. "Raynor's Raider (Marine)" -> "marine"
        if not base_key:
            pm = re.search(r"\(([^)]+)\)", u["name"])
            if pm:
                base_key = norm_token(pm.group(1))

        matched = None
        models_per_box = 1

        for candidate in (ukey, uname_key, base_key):
            if candidate and candidate in unit_key_to_box:
                matched, models_per_box = unit_key_to_box[candidate]
                break

        # Dynamic slug substring fallback for future Wave 4/5 releases added to ThriftHammer
        if not matched:
            for item in catalog:
                if item["kind"] not in ("unit", "hero"):
                    continue
                slug_norm = norm_token(item["slug"].replace("starcraft-", ""))
                if ukey and (ukey in slug_norm or slug_norm.startswith(ukey)):
                    matched = item
                    models_per_box = (u.get("large") or u.get("small") or {}).get("models", 1) or 1
                    break

        if matched:
            unit_prices[uid] = {
                "slug": matched["slug"],
                "sku": matched.get("sku", ""),
                "boxName": matched["name"],
                "price": matched["price"],
                "msrp": matched["msrp"],
                "pctOff": matched["pctOff"],
                "bestRetailer": matched.get("bestRetailer", "Online Retailers"),
                "inStock": matched.get("inStock", True),
                "retailerCount": len(matched.get("retailers") or []),
                "modelsPerBox": max(1, int(models_per_box)),
                "url": matched["url"],
                "isVariantKit": bool(base_key and base_key != ukey),
                "isSummoned": bool(u.get("summonedBy") or (u.get("small", {}).get("cost", 0) == 0)),
            }

    starter_sets = [item for item in catalog if item["kind"] == "starter"]
    now_utc = datetime.now(timezone.utc)
    now_iso = now_utc.strftime("%Y-%m-%d %H:%M UTC")
    now_date = now_utc.strftime("%Y-%m-%d")

    js_body = f"""/**
 * StarCraft: Tabletop Miniatures Game — Live ThriftHammer Retail Prices & Army Cost Engine
 * Auto-synced from {CAT_URL} ({now_iso}).
 * Scanned {len(catalog)} live StarCraft TMG SKUs; matched {len(unit_prices)} / {len(units)} official units.
 */
(function (root, factory) {{
  if (typeof module === 'object' && module.exports) {{
    module.exports = factory();
  }} else {{
    root.SCTMG_PRICES = factory();
  }}
}}(typeof self !== 'undefined' ? self : this, function () {{
  'use strict';
  const SOURCE_URL = {json.dumps(CAT_URL)};
  const LAST_UPDATED = {json.dumps(now_iso)};
  const LAST_UPDATED_DATE = {json.dumps(now_date)};
  const TOTAL_KITS_SCANNED = {len(catalog)};
  const MATCHED_UNITS = {len(unit_prices)};
  const CATALOG = {json.dumps(catalog, ensure_ascii=False)};
  const STARTER_SETS = {json.dumps(starter_sets, ensure_ascii=False)};
  const UNIT_PRICES = {json.dumps(unit_prices, ensure_ascii=False)};

  function getUnitPrice(unitOrId, modelCount) {{
    const id = typeof unitOrId === 'string' ? unitOrId : (unitOrId && unitOrId.id);
    const info = UNIT_PRICES[id];
    if (!info) return null;
    const count = Math.max(1, Number(modelCount) || 1);
    const boxes = Math.max(1, Math.ceil(count / (info.modelsPerBox || 1)));
    const totalPrice = +(info.price * boxes).toFixed(2);
    const totalMsrp = +(info.msrp * boxes).toFixed(2);
    const savings = Math.max(0, +(totalMsrp - totalPrice).toFixed(2));
    return {{
      ...info,
      boxes,
      totalPrice,
      totalMsrp,
      savings,
      pricePerModel: +(totalPrice / count).toFixed(2),
    }};
  }}

  function getProductBySlug(slug) {{
    return CATALOG.find((c) => c.slug === slug) || null;
  }}

  /**
   * Computes exact Army Buy Cost (individual boxes vs Smart Starter-Set Optimizer + Owned Boxes Collection!).
   * entries: [{{ unitId, faction, models, minerals }}]
   * ownedBoxes: optional {{ [slug]: qty }} map of physical boxes already owned by the player.
   */
  function calculateArmyCost(entries, ownedBoxes) {{
    const ownedMap = ownedBoxes && typeof ownedBoxes === 'object' ? ownedBoxes : {{}};
    const ownedModelsByKey = {{}};
    let ownedBoxesTotal = 0;
    for (const [slug, qtyRaw] of Object.entries(ownedMap)) {{
      const qty = Math.max(0, Math.floor(Number(qtyRaw) || 0));
      if (!qty) continue;
      ownedBoxesTotal += qty;
      const prod = getProductBySlug(slug);
      if (prod && prod.contents) {{
        for (const [uk, cnt] of Object.entries(prod.contents)) {{
          ownedModelsByKey[uk] = (ownedModelsByKey[uk] || 0) + cnt * qty;
        }}
      }}
    }}

    const byBox = new Map();
    const unpriced = [];
    let totalMinerals = 0;

    for (const e of (entries || [])) {{
      totalMinerals += Number(e.minerals) || 0;
      const info = UNIT_PRICES[e.unitId];
      if (!info) {{
        unpriced.push(e);
        continue;
      }}
      const key = info.slug;
      const cur = byBox.get(key) || {{
        slug: info.slug,
        boxName: info.boxName,
        sku: info.sku,
        price: info.price,
        msrp: info.msrp,
        pctOff: info.pctOff,
        bestRetailer: info.bestRetailer,
        url: info.url,
        modelsPerBox: info.modelsPerBox || 1,
        neededModels: 0,
        unitIds: [],
      }};
      cur.neededModels += Math.max(1, Number(e.models) || 1);
      if (!cur.unitIds.includes(e.unitId)) cur.unitIds.push(e.unitId);
      byBox.set(key, cur);
    }}

    let alaCartePrice = 0;
    let alaCarteMsrp = 0;
    let remainingPrice = 0;
    let remainingBoxes = 0;
    let totalBoxes = 0;
    const boxBreakdown = [];
    for (const b of byBox.values()) {{
      const boxes = Math.max(1, Math.ceil(b.neededModels / b.modelsPerBox));
      const subPrice = +(boxes * b.price).toFixed(2);
      const subMsrp = +(boxes * b.msrp).toFixed(2);
      let ownedModels = 0;
      const prod = getProductBySlug(b.slug);
      if (prod && prod.contents) {{
        for (const uk of Object.keys(prod.contents)) {{
          ownedModels += ownedModelsByKey[uk] || 0;
        }}
      }}
      const missingModels = Math.max(0, b.neededModels - ownedModels);
      const boxesToBuy = missingModels > 0 ? Math.ceil(missingModels / b.modelsPerBox) : 0;
      const remSubPrice = +(boxesToBuy * b.price).toFixed(2);
      alaCartePrice += subPrice;
      alaCarteMsrp += subMsrp;
      remainingPrice += remSubPrice;
      remainingBoxes += boxesToBuy;
      totalBoxes += boxes;
      boxBreakdown.push({{ ...b, boxes, subPrice, subMsrp, ownedModels, missingModels, boxesToBuy, remainingPrice: remSubPrice, fullyOwned: boxesToBuy === 0 }});
    }}
    alaCartePrice = +alaCartePrice.toFixed(2);
    alaCarteMsrp = +alaCarteMsrp.toFixed(2);
    remainingPrice = +remainingPrice.toFixed(2);

    const targetBaseline = ownedBoxesTotal > 0 ? remainingPrice : alaCartePrice;
    let bestStarterOption = null;
    for (const starter of STARTER_SETS) {{
      if (!starter.contents) continue;
      let remPrice = starter.price;
      let remMsrp = starter.msrp;
      let coveredAny = false;
      const coveredUnits = [];
      for (const b of boxBreakdown) {{
        const needCount = ownedBoxesTotal > 0 ? b.missingModels : b.neededModels;
        if (needCount <= 0) continue;
        let coveredModels = 0;
        const prod = getProductBySlug(b.slug);
        if (prod && prod.contents) {{
          for (const [k] of Object.entries(prod.contents)) {{
            if (starter.contents[k]) {{
              coveredModels += starter.contents[k];
              coveredAny = true;
              coveredUnits.push(b.boxName);
            }}
          }}
        }}
        const leftover = Math.max(0, needCount - coveredModels);
        if (leftover > 0) {{
          const extraBoxes = Math.ceil(leftover / b.modelsPerBox);
          remPrice += extraBoxes * b.price;
          remMsrp += extraBoxes * b.msrp;
        }}
      }}
      remPrice = +remPrice.toFixed(2);
      remMsrp = +remMsrp.toFixed(2);
      if (coveredAny && remPrice < targetBaseline) {{
        const extraSave = +(targetBaseline - remPrice).toFixed(2);
        if (!bestStarterOption || remPrice < bestStarterOption.optimizedPrice) {{
          bestStarterOption = {{
            starterName: starter.name,
            starterSlug: starter.slug,
            starterPrice: starter.price,
            starterMsrp: starter.msrp,
            starterUrl: starter.url,
            optimizedPrice: remPrice,
            optimizedMsrp: remMsrp,
            extraSavingsVsSingleBoxes: extraSave,
            coveredBoxes: [...new Set(coveredUnits)],
          }};
        }}
      }}
    }}

    const bestTotalPrice = bestStarterOption ? bestStarterOption.optimizedPrice : targetBaseline;
    const effDivisor = bestTotalPrice > 0 ? bestTotalPrice : alaCartePrice;
    return {{
      totalPrice: alaCartePrice,
      totalMsrp: alaCarteMsrp,
      savingsVsMsrp: Math.max(0, +(alaCarteMsrp - alaCartePrice).toFixed(2)),
      pctOffMsrp: alaCarteMsrp > 0 ? Math.round((1 - alaCartePrice / alaCarteMsrp) * 100) : 0,
      mineralsPerDollar: effDivisor > 0 ? +(totalMinerals / effDivisor).toFixed(1) : 0,
      totalBoxes,
      boxBreakdown,
      unpricedCount: unpriced.length,
      starterRecommendation: bestStarterOption,
      bestTotalPrice,
      ownedBoxesTotal,
      remainingPrice,
      remainingBoxes,
      ownedSavings: Math.max(0, +(alaCartePrice - remainingPrice).toFixed(2)),
    }};
  }}

  /**
   * Smart Multi-Store Cart Splitter:
   * Compares buying all unowned army boxes split across individual cheapest retailers vs
   * consolidating into ONE single US store (to save shipping costs)!
   */
  function calculateStoreCartComparison(boxBreakdown) {{
    const toBuy = (boxBreakdown || []).filter((b) => (b.boxesToBuy != null ? b.boxesToBuy : b.boxes) > 0);
    if (!toBuy.length) return {{ boxesNeeded: 0, splitLowestTotal: 0, stores: [] }};

    const splitLowestTotal = +toBuy.reduce((acc, b) => {{
      const qty = b.boxesToBuy != null ? b.boxesToBuy : b.boxes;
      return acc + qty * b.price;
    }}, 0).toFixed(2);
    const totalBoxesNeeded = toBuy.reduce((a, b) => a + (b.boxesToBuy != null ? b.boxesToBuy : b.boxes), 0);

    const retailerNames = new Set();
    const boxCatalogMap = new Map();
    for (const b of toBuy) {{
      const prod = getProductBySlug(b.slug);
      boxCatalogMap.set(b.slug, prod);
      if (prod && Array.isArray(prod.retailers)) {{
        for (const r of prod.retailers) if (r.retailer) retailerNames.add(r.retailer);
      }}
    }}

    const stores = [];
    for (const rName of retailerNames) {{
      let coveredCount = 0;
      let inStockCount = 0;
      let storeSubtotal = 0;
      let missingFallbackTotal = 0;
      let firstUrl = SOURCE_URL;

      for (const b of toBuy) {{
        const qty = b.boxesToBuy != null ? b.boxesToBuy : b.boxes;
        const prod = boxCatalogMap.get(b.slug);
        const match = prod && Array.isArray(prod.retailers)
          ? prod.retailers.find((r) => r.retailer === rName)
          : null;
        if (match) {{
          coveredCount += qty;
          if (match.inStock) inStockCount += qty;
          storeSubtotal += qty * Number(match.price || b.price);
          if (firstUrl === SOURCE_URL && prod.url) firstUrl = prod.url;
        }} else {{
          missingFallbackTotal += qty * b.price;
        }}
      }}
      const combinedTotal = +(storeSubtotal + missingFallbackTotal).toFixed(2);
      stores.push({{
        retailer: rName,
        coveredCount,
        totalNeeded: totalBoxesNeeded,
        fullCoverage: coveredCount >= totalBoxesNeeded,
        inStockCount,
        storeOnlyTotal: +storeSubtotal.toFixed(2),
        combinedTotal,
        deltaVsSplit: +(combinedTotal - splitLowestTotal).toFixed(2),
        url: firstUrl,
      }});
    }}

    stores.sort((a, b) =>
      (b.fullCoverage - a.fullCoverage)
      || (b.inStockCount - a.inStockCount)
      || (a.combinedTotal - b.combinedTotal)
    );
    return {{ boxesNeeded: totalBoxesNeeded, splitLowestTotal, stores: stores.slice(0, 6) }};
  }}

  return {{
    SOURCE_URL,
    LAST_UPDATED,
    LAST_UPDATED_DATE,
    TOTAL_KITS_SCANNED,
    MATCHED_UNITS,
    CATALOG,
    STARTER_SETS,
    UNIT_PRICES,
    getUnitPrice,
    getProductBySlug,
    calculateArmyCost,
    calculateStoreCartComparison,
  }};
}}));
"""
    OUT_JS.write_text(js_body, encoding="utf-8")
    if args.bump_sw:
        bump_service_worker()

    print(f"[OK] Matched {len(unit_prices)} / {len(units)} StarCraft TMG units across {len(catalog)} live ThriftHammer SKUs -> {OUT_JS}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
