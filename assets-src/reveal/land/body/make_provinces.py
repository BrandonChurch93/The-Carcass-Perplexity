#!/usr/bin/env python3
"""Bake contiguous volcanic and carbonate facies from the orbital elevation and shore.

R is deposited basalt, G the younger flow fronts, B the limestone shelves of the
Breath. Kernels and paths are in world kilometres. No gloss or light is baked.
"""

import argparse
import heapq
import json
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates


# Master-pixel footprint used by the Reveal land shader.
RECT = (1480.0, 1000.0, 1190.0, 830.0)
SIZE = (1024, 714)
NEIGHBOURS = (
    (-1, 0, 1.0), (1, 0, 1.0), (0, -1, 1.0), (0, 1, 1.0),
    (-1, -1, 1.4142), (-1, 1, 1.4142), (1, -1, 1.4142), (1, 1, 1.4142),
)


def smooth(low, high, v):
    t = np.clip((v - low) / (high - low), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def world_grid(rect, size):
    x, y, w, h = rect
    cols, rows = size
    return np.meshgrid(x + (0.5 + np.arange(cols)) * w / cols,
                       y + (0.5 + np.arange(rows)) * h / rows)


def from_wide(filename, xy, wide, channel):
    pic = np.asarray(Image.open(filename).convert("RGB"), dtype=np.float32)[..., channel] / 255.0
    x, y = xy
    cx, cy, w = (wide[k] for k in ("cx", "cy", "width"))
    h = w * 9.0 / 16.0
    coords = [
        (0.5 + (y - cy) / h) * pic.shape[0] - 0.5,
        (0.5 + (x - cx) / w) * pic.shape[1] - 0.5,
    ]
    return map_coordinates(pic, coords, order=1, mode="nearest")


def noise(shape, rng, scale):
    y, x = np.mgrid[:shape[0], :shape[1]] / scale
    knots = rng.random((int(y.max()) + 4, int(x.max()) + 4)).astype(np.float32)
    return map_coordinates(knots, [y + 1, x + 1], order=3, mode="nearest")


def advancing_front(height, land, lith, sources, km_per_px):
    """Propagate vent fronts over dry terrain, favouring gently downhill routes.

    Uphill routes have a high but finite entry cost, so a front ponds and spills
    through a pass rather than painting the convex side of every rib.
    """
    rows, cols = height.shape
    best = np.full(height.shape, np.inf, dtype=np.float64)
    queue = []
    for y, x, cooling in sources:
        best[y, x] = cooling
        heapq.heappush(queue, (cooling, y, x))
    while queue:
        cost, y, x = heapq.heappop(queue)
        if cost != best[y, x]:
            continue
        origin = height[y, x]
        for dy, dx, run in NEIGHBOURS:
            yy = y + dy
            xx = x + dx
            if not (0 <= yy < rows and 0 <= xx < cols and land[yy, xx]):
                continue
            rise = height[yy, xx] - origin
            impediment = 1.15 + 7.0 * max(rise - 0.015, 0.0) - 0.75 * min(max(-rise, 0.0), 0.38)
            reaches = cost + run * km_per_px * impediment * (0.64 + 0.72 * lith[yy, xx])
            if reaches < best[yy, xx] and reaches < 220.0:
                best[yy, xx] = reaches
                heapq.heappush(queue, (reaches, yy, xx))
    return np.minimum(best, 220.0)


def bake(root):
    land_dir = root / "public/assets/reveal/land"
    wide = json.loads((land_dir.parent / "maps/maps.json").read_text())["maps"][0]["masterRect"]
    pullback = json.loads((root / "references/approved/7-reveal/pullback.json").read_text())
    km = pullback["scale_STATED"]["km_per_master_px"]
    frame = pullback["frames"]["4"]["window_in_master_px"]
    x, z = world_grid(RECT, SIZE)
    km_per_px = km * RECT[2] / SIZE[0]

    def anchor(a, b):
        return frame["x0"] + a * frame["w"], frame["y0"] + b * frame["h"]

    def cell(ax, az):
        return (int((az - RECT[1]) * SIZE[1] / RECT[3]),
                int((ax - RECT[0]) * SIZE[0] / RECT[2]))

    b = from_wide(land_dir / "body-relief.jpg", (x, z), wide, 2)
    shore = from_wide(land_dir / "shore-a.png", (x, z), wide, 0)
    dry = shore > 0.5
    e = np.clip((b - 0.3) / 0.7, 0.0, 1.0)
    body = gaussian_filter(e, 2.2)
    height = 16.0 * body
    broad = gaussian_filter(body, 12.0)
    hollow = broad - body
    gz, gx = np.gradient(height)
    slope = np.hypot(gx, gz) / km_per_px
    rng = np.random.default_rng(149)
    beds = 0.6 * noise(e.shape, rng, 28.0) + 0.4 * noise(e.shape, rng, 9.0)
    grit = noise(e.shape, rng, 4.0)

    hx, hz = anchor(0.3745, 0.3875)
    vents = [(0, 0, 0.0), (-42, -98, 48.0), (76, -33, 68.0),
             (170, -66, 116.0), (124, 24, 88.0), (-52, 50, 65.0), (43, 79, 62.0)]
    vents = [(*cell(hx + dx / km, hz + dz / km), cool) for dx, dz, cool in vents]
    cost = advancing_front(height, dry, beds, vents, km_per_px)
    country = 1.0 - smooth(0.27, 0.56, broad)
    filled = 0.35 + 0.65 * smooth(-0.025, 0.030, hollow + 0.047 * (beds - 0.5))
    flow_height = (0.36 + 0.64 * filled) * country
    broken_front = cost + 30.0 * (beds - 0.5) + 9.0 * (grit - 0.5)
    basalt = (1.0 - smooth(105.0, 181.0, broken_front)) * flow_height * dry
    younger = (1.0 - smooth(48.0, 99.0, broken_front)) * smooth(0.32, 0.74, filled)
    younger *= (0.26 + 0.74 * smooth(0.28, 0.69, grit)) * country * dry

    tx, tz = anchor(0.286, 0.422)
    tx = (x - tx) * km
    tz = (z - tz) * km
    reach = np.hypot((tx + 19.0 + 32.0 * (beds - 0.5)) / 111.0,
                     (tz - 5.0 + 23.0 * (grit - 0.5)) / 88.0)
    # The throat lies well above sea level at orbit scale. Use locally
    # concave benches and shelves, not absolute elevation, to expose its lime.
    inside_bench = smooth(-0.063, 0.024, hollow + 0.035 * (beds - 0.5))
    platform = (0.22 + 0.78 * inside_bench) * (0.24 + 0.76 * (1.0 - smooth(0.06, 0.29, slope)))
    # Porous bedrock benches retain lime in level pockets. The wet channels
    # remain bare, and dissolved limestone pales in broken edges at their foot.
    dry_shelf = smooth(0.503, 0.55, shore)
    chalk = smooth(0.31, 0.61, 0.64 * beds + 0.36 * grit + 0.58 * hollow)
    shelf = (1.0 - smooth(0.63, 1.22, reach)) * platform * dry_shelf * (0.28 + 0.72 * chalk)

    paths = np.stack([basalt, younger, shelf], axis=-1)
    return Image.fromarray(np.rint(255.0 * np.clip(paths, 0.0, 1.0)).astype(np.uint8))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[4])
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    output = args.output or args.root / "public/assets/reveal/land/provinces.png"
    bake(args.root).save(output, optimize=True)


if __name__ == "__main__":
    main()
