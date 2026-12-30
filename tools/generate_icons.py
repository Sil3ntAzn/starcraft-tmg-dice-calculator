#!/usr/bin/env python3
"""Generates StarCraft TMG PWA icons (192, 512, 180) and 1200x630 Open Graph share preview card."""
from pathlib import Path
import struct
import zlib
import math

ROOT = Path(__file__).resolve().parent.parent
ICONS = ROOT / "assets" / "icons"
ICONS.mkdir(parents=True, exist_ok=True)


def write_png(path, width, height, rgba_bytes):
    def chunk(ctype, data):
        c = ctype + data
        return struct.pack(">I", len(data)) + c + struct.pack(">I", zlib.crc32(c) & 0xFFFFFFFF)

    raw = bytearray()
    stride = width * 4
    for y in range(height):
        raw.append(0)
        raw.extend(rgba_bytes[y * stride : (y + 1) * stride])
    ihdr = struct.pack(">IIBBBBB", width, height, 8, 6, 0, 0, 0)
    png = b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", zlib.compress(bytes(raw), 9)) + chunk(b"IEND", b"")
    path.write_bytes(png)


def render_icon(size):
    buf = bytearray(size * size * 4)
    cx = cy = size * 0.5
    r_max = size * 0.45
    for y in range(size):
        for x in range(size):
            dx = (x - cx) / r_max
            dy = (y - cy) / r_max
            dist = math.hypot(dx, dy)
            ang = math.atan2(dy, dx)

            r, g, b, a = 10, 16, 30, 255
            if dist < 1.05:
                glow = max(0.0, 1.0 - dist * 0.85)
                r = int(12 + 18 * glow)
                g = int(24 + 46 * glow)
                b = int(46 + 82 * glow)

            hex_d = max(abs(dx) * 0.866025 + abs(dy) * 0.5, abs(dy))
            if 0.78 <= hex_d <= 0.87:
                if ang < -math.pi / 3 or ang >= math.pi:
                    r, g, b = 56, 189, 248
                elif ang < math.pi / 3:
                    r, g, b = 250, 204, 21
                else:
                    r, g, b = 192, 132, 252

            if abs(dx) < 0.34 and abs(dy) < 0.34:
                edge = max(abs(dx), abs(dy))
                if edge > 0.29:
                    r, g, b = 56, 189, 248
                else:
                    r, g, b = 18, 36, 62
                    pips = [(-0.15, -0.15), (0.15, -0.15), (-0.15, 0.15), (0.15, 0.15), (0.0, 0.0)]
                    for px, py in pips:
                        pd = math.hypot(dx - px, dy - py)
                        if pd < (0.075 if (px == 0 and py == 0) else 0.055):
                            if px == 0 and py == 0:
                                r, g, b = 250, 204, 21
                            else:
                                r, g, b = 125, 211, 252

            if (abs(dx) < 0.025 and 0.44 < abs(dy) < 0.68) or (abs(dy) < 0.025 and 0.44 < abs(dx) < 0.68):
                r, g, b = 56, 189, 248

            idx = (y * size + x) * 4
            buf[idx], buf[idx + 1], buf[idx + 2], buf[idx + 3] = r, g, b, a
    return buf


def render_og_card(w=1200, h=630):
    buf = bytearray(w * h * 4)
    for y in range(h):
        ny = y / h
        for x in range(w):
            nx = x / w
            # Tri-faction Koprulu nebula gradient (Terran blue left, Protoss gold center, Zerg purple right)
            r = int(8 + 26 * max(0.0, 1.0 - math.hypot(nx - 0.85, ny - 0.25) * 1.4) + 22 * max(0.0, 1.0 - math.hypot(nx - 0.5, ny - 0.5) * 1.6))
            g = int(14 + 34 * max(0.0, 1.0 - math.hypot(nx - 0.18, ny - 0.3) * 1.3) + 18 * max(0.0, 1.0 - math.hypot(nx - 0.5, ny - 0.5) * 1.6))
            b = int(28 + 56 * max(0.0, 1.0 - math.hypot(nx - 0.18, ny - 0.3) * 1.3) + 46 * max(0.0, 1.0 - math.hypot(nx - 0.85, ny - 0.25) * 1.4))

            # Subtle tactical grid
            if x % 48 == 0 or y % 48 == 0:
                r = min(255, r + 8)
                g = min(255, g + 14)
                b = min(255, b + 20)

            # Top & bottom glowing command bar stripes
            if y < 8 or y >= h - 8:
                if nx < 0.33:
                    r, g, b = 56, 189, 248
                elif nx < 0.66:
                    r, g, b = 250, 204, 21
                else:
                    r, g, b = 192, 132, 252

            # Center emblem hexagon + glowing D6 reticle
            dx = (x - w * 0.5) / 180.0
            dy = (y - h * 0.5) / 180.0
            hex_d = max(abs(dx) * 0.866025 + abs(dy) * 0.5, abs(dy))
            if 0.84 <= hex_d <= 0.94:
                ang = math.atan2(dy, dx)
                if ang < -math.pi / 3 or ang >= math.pi:
                    r, g, b = 56, 189, 248
                elif ang < math.pi / 3:
                    r, g, b = 250, 204, 21
                else:
                    r, g, b = 192, 132, 252
            elif abs(dx) < 0.38 and abs(dy) < 0.38:
                edge = max(abs(dx), abs(dy))
                if edge > 0.33:
                    r, g, b = 56, 189, 248
                else:
                    r, g, b = 14, 28, 52
                    for px, py in [(-0.17, -0.17), (0.17, -0.17), (-0.17, 0.17), (0.17, 0.17), (0.0, 0.0)]:
                        if math.hypot(dx - px, dy - py) < (0.08 if (px == 0 and py == 0) else 0.06):
                            r, g, b = (250, 204, 21) if (px == 0 and py == 0) else (125, 211, 252)

            idx = (y * w + x) * 4
            buf[idx], buf[idx + 1], buf[idx + 2], buf[idx + 3] = min(255, r), min(255, g), min(255, b), 255
    return buf


for fname, sz in [("icon-192.png", 192), ("icon-512.png", 512), ("apple-touch-icon.png", 180)]:
    write_png(ICONS / fname, sz, sz, render_icon(sz))
    print(f"Generated {ICONS / fname} ({sz}x{sz})")

write_png(ICONS / "share-preview.png", 1200, 630, render_og_card())
print(f"Generated {ICONS / 'share-preview.png'} (1200x630)")
