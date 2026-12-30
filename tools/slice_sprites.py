#!/usr/bin/env python3
"""
StarCraft: Tabletop Miniatures Game — HD-2D Sprite Sheet Slicer & Chroma-Key Defringer
Slices the 7 generated HD-2D StarCraft sprite sheets into 60 crisp, transparent,
bottom-anchored 256px-tall RGBA PNG sprites in assets/sprites/<unit-id>.png, plus
a labeled contact sheet for visual QA.
"""
from collections import defaultdict
import glob
import os
from pathlib import Path
import sys
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT_DIR = ROOT / "assets" / "sprites"

# Each entry: (key_name, filename_pattern, rows, cols, key_color, slot_ids_row_major)
SHEETS = [
    (
        "sheet1",
        "sc_v2_sheet1_terran_infantry*.*",
        3, 3, "green",
        [
            "jim_raynor", "nova_assault_mode", "nova_stealth_mode",
            "marine", "raynor_s_raider__marine_", "firebat",
            "marauder", "spec_ops_marauder__marauder_", "medic",
        ],
    ),
    (
        "sheet2",
        "sc_v2_sheet2_terran_mech_artanis*.*",
        3, 3, "magenta",
        [
            "goliath", "siege_tank", "siege_tank_siege_mode",
            "raven", "auto_turret", "point_defense_drone",
            "sabotage_drone", "holo_decoy", "artanis",
        ],
    ),
    (
        "sheet3",
        "sc_v2_sheet3_protoss_warriors*.*",
        3, 3, "magenta",
        [
            "alarak", "tassadar", "zeratul",
            "zealot", "praetor_guard__zealot_", "adept",
            "nerazim_watchers__adept_", "high_templar", "twilight_templar__high_templar_",
        ],
    ),
    (
        "sheet4",
        "sc_v2_sheet4_protoss_mechs*.*",
        3, 3, "magenta",
        [
            "immortal", "reaver", "stalker",
            "slayer__stalker_", "sentry", "pylon",
            "tal_darim_pylon", "scarab", "phasing_scarab",
        ],
    ),
    (
        "sheet5",
        "sc_v2_sheet5_zerg_heroes*.*",
        3, 3, "white",
        [
            "solarite_scarab", "kerrigan", "stukov",
            "zagara", "queen", "defiler",
            "hydralisk", "omega_worm", "bile_launcher",
        ],
    ),
    (
        "sheet6",
        "sc_v2_sheet6_zerg_swarm*.*",
        3, 3, "white",
        [
            "zergling", "swarmling__zergling_", "raptor__zergling_",
            "kerrigan_swarm_raptor__zergling_", "vileling__zergling_", "roach",
            "corpser__roach_", "vile__roach_", "ravager",
        ],
    ),
    (
        "sheet7",
        "sc_v2_sheet7_zerg_infested*.*",
        2, 3, "white",
        [
            "roachling", "infested_marine", "infested_trooper",
            "infested_goliath", "infested_siege_tank", "infested_missile_turret",
        ],
    ),
]

# Optional v3 authentic-anatomy patch sheets (overwrites only targeted slots when present)
PATCH_SHEETS = [
    (
        "patch_zerg_royalty",
        "sc_v3_patch_zerg_queens_hydralisk*.*",
        2, 2, "white",
        [
            "zagara", "queen",
            "defiler", "hydralisk",
        ],
    ),
    (
        "patch_zerglings",
        "sc_v3_patch_zerglings*.*",
        2, 3, "white",
        [
            "zergling", "swarmling__zergling_", "raptor__zergling_",
            "kerrigan_swarm_raptor__zergling_", "vileling__zergling_", "roachling",
        ],
    ),
    (
        "patch_roaches_ravager",
        "sc_v3_patch_roaches_ravager*.*",
        2, 2, "white",
        [
            "roach", "corpser__roach_",
            "vile__roach_", "ravager",
        ],
    ),
    (
        "patch_protoss_adept_stalker",
        "sc_v3_patch_protoss_adept_stalker*.*",
        2, 2, "magenta",
        [
            "adept", "nerazim_watchers__adept_",
            "stalker", "slayer__stalker_",
        ],
    ),
    (
        "patch_zerglings_v4",
        "sc_v4_patch_zerglings*.*",
        2, 3, "white",
        [
            "zergling", "swarmling__zergling_", "raptor__zergling_",
            "kerrigan_swarm_raptor__zergling_", "vileling__zergling_", "zergling_speedling",
        ],
    ),
]


def dilate_bool(mask, radius=1):
    out = mask.copy()
    for _ in range(radius):
        p = np.pad(out, 1, mode="constant", constant_values=False)
        out = (
            p[1:-1, 1:-1] | p[:-2, 1:-1] | p[2:, 1:-1]
            | p[1:-1, :-2] | p[1:-1, 2:]
            | p[:-2, :-2] | p[:-2, 2:] | p[2:, :-2] | p[2:, 2:]
        )
    return out


def label_runs(mask):
    h, w = mask.shape
    runs = []
    row_run_ranges = []
    padded = np.zeros(w + 2, dtype=np.int8)
    for y in range(h):
        row = mask[y]
        padded[0] = 0
        padded[1:-1] = row.view(np.int8)
        padded[-1] = 0
        diff = np.diff(padded)
        starts = np.flatnonzero(diff == 1)
        ends = np.flatnonzero(diff == -1)
        r0 = len(runs)
        for s, e in zip(starts.tolist(), ends.tolist()):
            runs.append((y, s, e))
        row_run_ranges.append((r0, len(runs)))

    n = len(runs)
    parent = list(range(n))

    def find(a):
        while parent[a] != a:
            parent[a] = parent[parent[a]]
            a = parent[a]
        return a

    def union(a, b):
        ra, rb = find(a), find(b)
        if ra != rb:
            if ra < rb:
                parent[rb] = ra
            else:
                parent[ra] = rb

    for y in range(1, h):
        p0, p1 = row_run_ranges[y - 1]
        c0, c1 = row_run_ranges[y]
        if p0 == p1 or c0 == c1:
            continue
        i, j = p0, c0
        while i < p1 and j < c1:
            _, ps, pe = runs[i]
            _, cs, ce = runs[j]
            if ps - 1 < ce and cs - 1 < pe:
                union(i, j)
            if pe < ce:
                i += 1
            else:
                j += 1

    groups = defaultdict(list)
    for idx in range(n):
        groups[find(idx)].append(idx)

    comps = []
    for root, idxs in groups.items():
        area = 0
        minx, miny, maxx, maxy = w, h, 0, 0
        sumx, sumy = 0.0, 0.0
        touches_border = False
        for idx in idxs:
            y, s, e = runs[idx]
            ln = e - s
            area += ln
            if s < minx: minx = s
            if e > maxx: maxx = e
            if y < miny: miny = y
            if y + 1 > maxy: maxy = y + 1
            sumx += ln * (s + e - 1) * 0.5
            sumy += ln * y
            if y == 0 or y == h - 1 or s == 0 or e == w:
                touches_border = True
        comps.append({
            "root": root,
            "runs": [runs[i] for i in idxs],
            "area": area,
            "bbox": (minx, miny, maxx, maxy),
            "cx": sumx / area,
            "cy": sumy / area,
            "touches_border": touches_border,
        })
    return comps


def chroma_key_sheet(img_rgb, key_color):
    arr = np.asarray(img_rgb, dtype=np.float32)
    R, G, B = arr[:, :, 0], arr[:, :, 1], arr[:, :, 2]

    if key_color == "green":
        score = G - np.maximum(R, B)
        # Include darker green cast-shadows on green screen cleanly (Terran sheet has zero green armor!)
        pure_bg = (score > 46.0) & (G > 90.0)
    elif key_color == "magenta":
        score = np.minimum(R, B) - G
        pure_bg = (score > 78.0) & (R > 140.0) & (B > 140.0)
    elif key_color == "white":
        min_c = np.minimum(np.minimum(R, G), B)
        max_c = np.maximum(np.maximum(R, G), B)
        sat = max_c - min_c
        score = np.maximum(0.0, min_c - 180.0 - sat * 2.5)
        pure_bg = (min_c > 238.0) & (sat < 16.0)
    else:
        raise ValueError(f"Unknown key_color: {key_color}")

    bg_comps = label_runs(pure_bg)
    h, w = pure_bg.shape
    bg_mask = np.zeros((h, w), dtype=bool)
    min_hole_area = 28 if key_color == "white" else 16
    for c in bg_comps:
        if c["touches_border"]:
            for y, s, e in c["runs"]:
                bg_mask[y, s:e] = True
        elif c["area"] >= min_hole_area:
            if key_color == "white":
                vals_min = np.concatenate([min_c[y, s:e] for y, s, e in c["runs"]])
                vals_sat = np.concatenate([sat[y, s:e] for y, s, e in c["runs"]])
                if float(np.percentile(vals_min, 70)) >= 246.0 and float(np.median(vals_sat)) <= 8.0:
                    for y, s, e in c["runs"]:
                        bg_mask[y, s:e] = True
            else:
                for y, s, e in c["runs"]:
                    bg_mask[y, s:e] = True

    ring1 = dilate_bool(bg_mask, 1) & (~bg_mask)
    ring2 = dilate_bool(bg_mask, 2) & (~bg_mask)
    ring3 = dilate_bool(bg_mask, 3) & (~bg_mask)

    alpha = np.full((h, w), 255.0, dtype=np.float32)
    alpha[bg_mask] = 0.0

    if key_color == "white":
        feathered_hard = ring1 & (score > 44.0)
        alpha[feathered_hard] = 0.0
        bg_mask |= feathered_hard
        feathered_soft = ring2 & (~bg_mask) & (score > 18.0)
        alpha[feathered_soft] = np.clip(255.0 * (1.0 - (score[feathered_soft] - 18.0) / 36.0), 0.0, 255.0)
        # Also cleanly alpha-feather exterior translucent white-blended mist/flame smoke
        # (connected to border background, outside dark ink outlines: very bright low-contrast wisps)
        wisp_cand = (~bg_mask) & (min_c > 202.0) & (max_c > 228.0)
        wisp_comps = label_runs(wisp_cand | bg_mask)
        ext_wisp = np.zeros((h, w), dtype=bool)
        for c in wisp_comps:
            if c["touches_border"]:
                for y, s, e in c["runs"]:
                    ext_wisp[y, s:e] = True
        ext_wisp &= wisp_cand
        if np.any(ext_wisp):
            # Convert white-matted smoke/flame into true semi-transparent colored glow
            w_alpha = np.clip((250.0 - min_c[ext_wisp]) / 48.0, 0.0, 1.0)
            # Suppress ultra-faint JPEG haze cleanly
            w_alpha = np.where(w_alpha < 0.14, 0.0, w_alpha)
            alpha[ext_wisp] = np.minimum(alpha[ext_wisp], w_alpha * 255.0)
    else:
        feathered_hard = ring1 & (score > 48.0)
        alpha[feathered_hard] = 0.0
        bg_mask |= feathered_hard
        feathered_soft = ring2 & (~bg_mask) & (score > 14.0)
        alpha[feathered_soft] = np.clip(255.0 * (1.0 - (score[feathered_soft] - 14.0) / 42.0), 0.0, 255.0)

    out_r, out_g, out_b = R.copy(), G.copy(), B.copy()
    if key_color == "white":
        # Un-matte translucent exterior smoke/edge pixels from white so dark backgrounds show zero white fringe
        semi = (alpha > 4.0) & (alpha < 252.0)
        if np.any(semi):
            a_norm = np.maximum(alpha[semi] / 255.0, 0.12)
            out_r[semi] = np.clip((R[semi] - 255.0 * (1.0 - a_norm)) / a_norm, 0.0, 255.0)
            out_g[semi] = np.clip((G[semi] - 255.0 * (1.0 - a_norm)) / a_norm, 0.0, 255.0)
            out_b[semi] = np.clip((B[semi] - 255.0 * (1.0 - a_norm)) / a_norm, 0.0, 255.0)
    despill_zone = ring3 & (~bg_mask) & (score > 6.0)
    if key_color == "green":
        cap = np.maximum(R, B) + 4.0
        out_g[despill_zone] = np.minimum(out_g[despill_zone], cap[despill_zone])
    elif key_color == "magenta":
        cap = G + 4.0
        excess = np.maximum(0.0, np.minimum(R, B) - cap)
        out_r[despill_zone] = np.maximum(0.0, out_r[despill_zone] - excess[despill_zone])
        out_b[despill_zone] = np.maximum(0.0, out_b[despill_zone] - excess[despill_zone])

    return np.stack([
        np.clip(out_r, 0, 255),
        np.clip(out_g, 0, 255),
        np.clip(out_b, 0, 255),
        np.clip(alpha, 0, 255),
    ], axis=-1).astype(np.uint8)


def bbox_dist(b1, b2):
    dx = max(0, b1[0] - b2[2], b2[0] - b1[2])
    dy = max(0, b1[1] - b2[3], b2[1] - b1[3])
    return (dx * dx + dy * dy) ** 0.5


def extract_units_grid_assisted(rgba, rows, cols, expected_count):
    """
    Hybrid connected-component + grid-cell extraction so detached energy orbs,
    hovering crystals, or floating weapons stay cleanly paired with their own cell
    AND protruding blades never get clipped by rigid box boundaries!
    """
    h, w, _ = rgba.shape
    fg = rgba[:, :, 3] > 35
    comps = label_runs(fg)
    # Assign every foreground component >= 8px to its closest grid cell center
    cell_w = w / cols
    cell_h = h / rows
    cell_masks = [np.zeros((h, w), dtype=bool) for _ in range(rows * cols)]
    cell_bboxes = [[w, h, 0, 0] for _ in range(rows * cols)]
    cell_areas = [0 for _ in range(rows * cols)]

    for c in comps:
        if c["area"] < 8:
            continue
        col_i = min(cols - 1, max(0, int(c["cx"] / cell_w)))
        row_i = min(rows - 1, max(0, int(c["cy"] / cell_h)))
        slot = row_i * cols + col_i
        for y, s, e in c["runs"]:
            cell_masks[slot][y, s:e] = True
        b = cell_bboxes[slot]
        cb = c["bbox"]
        b[0] = min(b[0], cb[0])
        b[1] = min(b[1], cb[1])
        b[2] = max(b[2], cb[2])
        b[3] = max(b[3], cb[3])
        cell_areas[slot] += c["area"]

    items = []
    for slot in range(expected_count):
        if cell_areas[slot] <= 0:
            raise RuntimeError(f"Empty slot {slot} in {rows}x{cols} sheet!")
        items.append({
            "mask": cell_masks[slot],
            "bbox": cell_bboxes[slot],
            "area": cell_areas[slot],
        })
    return items


def normalize_sprite(rgba, mask, bbox, target_h=256):
    x0, y0, x1, y1 = bbox
    h, w, _ = rgba.shape
    x0 = max(0, x0 - 2)
    y0 = max(0, y0 - 2)
    x1 = min(w, x1 + 2)
    y1 = min(h, y1 + 2)

    sub_rgba = rgba[y0:y1, x0:x1].copy()
    sub_mask = dilate_bool(mask[y0:y1, x0:x1], 2)
    sub_rgba[~sub_mask, 3] = 0

    ys, xs = np.nonzero(sub_rgba[:, :, 3] > 10)
    if len(xs) == 0:
        raise RuntimeError("Empty sprite after masking!")
    tx0, tx1 = int(xs.min()), int(xs.max()) + 1
    ty0, ty1 = int(ys.min()), int(ys.max()) + 1
    cropped = Image.fromarray(sub_rgba[ty0:ty1, tx0:tx1], mode="RGBA")

    cw, ch = cropped.size
    pad_top, pad_bottom, pad_x = 8, 8, 8
    inner_h = target_h - pad_top - pad_bottom  # 240px
    scale = inner_h / ch
    nw = max(1, int(round(cw * scale)))
    nh = inner_h

    max_w = int(round(inner_h * 2.2))
    if nw > max_w:
        scale = max_w / cw
        nw = max_w
        nh = max(1, int(round(ch * scale)))

    resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
    canvas = Image.new("RGBA", (nw + pad_x * 2, target_h), (0, 0, 0, 0))
    py = target_h - pad_bottom - nh
    canvas.paste(resized, (pad_x, py), resized)
    return canvas


def build_contact_sheet(saved_sprites, out_path):
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    cols = 10
    rows = (len(saved_sprites) + cols - 1) // cols
    cell_w, cell_h = 176, 176
    sheet = Image.new("RGBA", (cols * cell_w, rows * cell_h), (11, 18, 34, 255))
    draw = ImageDraw.Draw(sheet)

    for idx, (uid, path) in enumerate(saved_sprites):
        r, c = idx // cols, idx % cols
        ox, oy = c * cell_w, r * cell_h
        bg_col = (20, 30, 50, 255) if (r + c) % 2 == 0 else (27, 39, 62, 255)
        draw.rectangle([ox + 2, oy + 2, ox + cell_w - 3, oy + cell_h - 3], fill=bg_col, outline=(56, 189, 248, 95))
        draw.line([(ox + 12, oy + 146), (ox + cell_w - 12, oy + 146)], fill=(250, 204, 21, 130), width=1)
        spr = Image.open(path).convert("RGBA")
        sw, sh = spr.size
        fit = min(158 / sw, 136 / sh)
        tw, th = max(1, int(round(sw * fit))), max(1, int(round(sh * fit)))
        spr_fit = spr.resize((tw, th), Image.Resampling.LANCZOS)
        sheet.paste(spr_fit, (ox + (cell_w - tw) // 2, oy + 148 - th), spr_fit)
        short = uid if len(uid) <= 22 else uid[:21] + "…"
        draw.text((ox + 6, oy + 154), f"{idx+1:02d}. {short}", fill=(226, 232, 240, 255))

    sheet.convert("RGB").save(out_path, "PNG")
    print(f"\nSaved QA contact sheet ({len(saved_sprites)} sprites): {out_path}")


def main():
    args = [a for a in sys.argv[1:] if a != "--patch-only"]
    patch_only = "--patch-only" in sys.argv[1:]
    if len(args) < 1:
        print("Usage: slice_sprites.py [--patch-only] <source_dir_with_sheets> [contact_out.png]")
        return 1
    src_dir = Path(args[0])
    contact_out = Path(args[1]) if len(args) > 1 else (ROOT / "scratch_contact_sheet.png")
    OUT_DIR.mkdir(parents=True, exist_ok=True)

    # Canonical 60-unit order across SHEETS
    canonical_ids = [uid for _, _, _, _, _, slot_ids in SHEETS for uid in slot_ids if uid is not None]
    sheets_to_run = PATCH_SHEETS if patch_only else (SHEETS + PATCH_SHEETS)
    sliced_count = 0

    for key_name, pat, rows, cols, key_color, slot_ids in sheets_to_run:
        matches = sorted(glob.glob(str(src_dir / pat)))
        if not matches:
            matches = sorted(glob.glob(str(src_dir / "**" / pat), recursive=True))
        if not matches:
            if key_name.startswith("patch_") and not patch_only:
                continue
            print(f"ERROR: No file matched {pat} under {src_dir}", file=sys.stderr)
            return 1
        sheet_path = matches[-1]
        print(f"Slicing [{key_name}] {os.path.basename(sheet_path)} ({rows}x{cols}, key={key_color})...")
        img = Image.open(sheet_path).convert("RGB")
        rgba = chroma_key_sheet(img, key_color)
        active_ids = [u for u in slot_ids if u is not None]
        units = extract_units_grid_assisted(rgba, rows, cols, len(active_ids))
        for idx, uid in enumerate(active_ids):
            spr = normalize_sprite(rgba, units[idx]["mask"], units[idx]["bbox"], target_h=256)
            out_p = OUT_DIR / f"{uid}.png"
            spr.save(out_p, "PNG", optimize=True)
            sliced_count += 1
            print(f"  [{sliced_count:02d}] {uid}.png ({spr.size[0]}x{spr.size[1]})")

    saved_all = [(uid, str(OUT_DIR / f"{uid}.png")) for uid in canonical_ids if (OUT_DIR / f"{uid}.png").exists()]
    build_contact_sheet(saved_all, str(contact_out))
    print(f"\n[OK] Sliced {sliced_count} sprites; verified {len(saved_all)} total PNGs -> {OUT_DIR}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
