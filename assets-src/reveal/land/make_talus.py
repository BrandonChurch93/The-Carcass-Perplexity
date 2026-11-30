#!/usr/bin/env python3
"""Bake lower-flank talus normals and runoff, independent of the photographed ridge comb.

Run from any directory with Python, numpy, SciPy, Pillow and numba installed.
RGB: east/south height gradients (neutral = 0.5), and prefiltered runoff.
The stock maps still own the elevations, silhouette and shore classification.
"""
import json
import os
from pathlib import Path

import numpy as np
from numba import njit
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, grey_closing, zoom

ROOT = Path(__file__).resolve().parents[3]
MAPS = ROOT / "public/assets/reveal/maps"
OUTPUT = ROOT / "public/assets/reveal/land"
KM = 0.8566
WIDTH = 2048
WATER = 22 / 255


@njit(cache=True)
def route(height, dry):
    """Distribute downslope runoff to up to eight neighbours, not just one D8 line."""
    rows, cols = height.shape
    order = np.argsort(height.ravel())
    runoff = np.ones((rows, cols), dtype=np.float32)
    weights = np.zeros(8, dtype=np.float32)
    directions = ((-1, -1), (-1, 0), (-1, 1), (0, -1), (0, 1), (1, -1), (1, 0), (1, 1))
    for index in order[::-1]:
        y, x = index // cols, index % cols
        if not dry[y, x] or x < 1 or y < 1 or x >= cols - 1 or y >= rows - 1:
            continue
        z = height[y, x]
        total = 0.0
        for i, (dy, dx) in enumerate(directions):
            drop = max(z - height[y + dy, x + dx], 0.0) * (0.7071 if dy and dx else 1.0)
            weights[i] = drop ** 2.35
            total += weights[i]
        if total > 0:
            for i, (dy, dx) in enumerate(directions):
                runoff[y + dy, x + dx] += runoff[y, x] * weights[i] / total
    return runoff


def crust(rng, rows, cols, width):
    h = max(4, round(rows / cols * width))
    sample = rng.standard_normal((h, width), dtype=np.float32)
    result = zoom(sample, (rows / h, cols / width), order=3)
    return np.clip(result, -2.4, 2.4)


def bake(level, master_width, pixels_only=False):
    rows = WIDTH * 9 // 16
    size = WIDTH, rows
    texel = master_width * KM / WIDTH
    im = Image.open(MAPS / f"map-{level}-h.png").convert("F").resize(size, Image.Resampling.BICUBIC)
    height = np.asarray(im, dtype=np.float32) / 255
    dry = height > WATER
    # Pad the shore with the nearest land height to prevent an artificial coastal cliff.
    _, (iy, ix) = distance_transform_edt(~dry, return_indices=True)
    padded = height[iy, ix]
    fine = gaussian_filter(padded, 1.6)
    # Work at each photograph's physical scale: a broad softened flank remains beneath the new rills.
    soft = gaussian_filter(padded, 4.9)
    mass = gaussian_filter(padded, 21.0)
    rng = np.random.default_rng(4700 + ord(level))
    erodible = np.clip(0.54 + 0.22 * crust(rng, rows, WIDTH, 43), 0.12, 0.94)
    crags = np.clip((fine - mass - 0.027) / 0.090, 0.0, 1.0)
    displaced = 0.0052 * crust(rng, rows, WIDTH, 184) + 0.014 * crust(rng, rows, WIDTH, 61)
    working = soft + displaced * (0.38 + 0.62 * erodible)
    runoff = route(np.where(dry, working, WATER - 0.02).astype(np.float32), dry)
    channel = np.clip(np.log2(np.maximum(runoff, 1.0) / 7.0) / 6.9, 0.0, 1.0) ** 1.48
    channel *= dry
    run = 0.62 * gaussian_filter(channel, 1.1) + 0.38 * gaussian_filter(channel, 3.0)
    slope_y, slope_x = np.gradient(soft)
    steep = np.clip(np.hypot(slope_y, slope_x) * 78.0, 0.0, 1.0)
    banks = 0.032 * run * (0.25 + 0.75 * erodible) * (0.28 + 0.72 * steep)
    debris = working + (fine - soft) * (0.12 + 0.58 * crags) - banks
    slope_y, slope_x = np.gradient(gaussian_filter(debris, 0.65))
    # The amplitude is expressed in km of relief, then encoded for interpolation.
    gain = 11.0 / max(texel, 0.055) ** 0.65
    rgba = np.stack((0.5 + 0.49 * np.tanh(gain * slope_x),
                     0.5 + 0.49 * np.tanh(gain * slope_y),
                     run), axis=-1)
    if pixels_only:
        return rgba
    path = OUTPUT / f"talus-{level}.jpg"
    Image.fromarray(np.round(rgba * 255).astype(np.uint8)).save(path, quality=89, subsampling=0, optimize=True)
    print(f"{path.name}: {path.stat().st_size:,} bytes at {texel:.3f} km/px")


def bake_cradle(level, master_width):
    """Separate runoff from the painted intermediate ridge band on the two close maps."""
    width = 3072 if level == "d" else 2560
    resolution = width / 2560
    rows = width * 9 // 16
    texel = master_width * KM / width
    h = np.asarray(Image.open(MAPS / f"map-{level}-h.png").convert("F")
                   .resize((width, rows), Image.Resampling.BICUBIC), dtype=np.float32) / 255
    dry = h > WATER
    iy, ix = distance_transform_edt(~dry, return_distances=False, return_indices=True)
    padded = h[iy, ix]
    # A broad, slowly bending divide separates basins; only some resistant crests retain
    # the narrow source rock. Blending at height level keeps a coherent gradient.
    fine = gaussian_filter(padded, 2.3 * resolution)
    middle = gaussian_filter(padded, 8.6 * resolution)
    broad = gaussian_filter(padded, 23 * resolution)
    rng = np.random.default_rng(8437 + ord(level))
    beds = crust(rng, rows, width, 42)
    joints = crust(rng, rows, width, 116)
    splinters = crust(rng, rows, width, 328)
    erodible = np.clip(0.57 + 0.27 * beds + 0.10 * joints, 0.08, 0.98)
    ridge = np.clip((middle - broad - 0.018) / 0.083, 0.0, 1.0)
    resistant = ridge * np.clip(0.69 - 0.68 * erodible, 0.03, 0.63)
    divide = broad + (middle - broad) * (0.26 + 0.60 * (1.0 - erodible))
    divide += (fine - middle) * (0.04 + 0.34 * resistant)
    displaced = (0.021 * beds + 0.011 * joints + 0.0026 * splinters) * (0.48 + 0.52 * erodible)
    working = divide + displaced
    # Route headwaters and larger catchments on the same surface. A narrow grey closure
    # just reconnects single-texel pits; real lakes remain the drainage outlets.
    route_height = np.where(dry, working, WATER - 0.02)
    bridged = np.maximum(route_height, grey_closing(route_height, size=5) - 0.0006)
    runoff = route(np.where(dry, bridged, WATER - 0.02).astype(np.float32), dry)
    discharge = np.clip(np.log2(np.maximum(runoff, 1.0) / (3.6 * resolution ** 2)) / 8.9, 0.0, 1.0) * dry
    headwaters = gaussian_filter(discharge ** 1.20, 0.78 * resolution)
    gullies = gaussian_filter(discharge ** 2.10, 2.15 * resolution)
    ravines = gaussian_filter(discharge ** 3.4, 4.8 * resolution)
    dy, dx = np.gradient(divide)
    grade = np.clip(np.hypot(dx, dy) * 185 * resolution, 0.0, 1.0)
    foot = (1.0 - grade) * np.clip((broad - working + 0.014) / 0.064, 0.0, 1.0)
    run = 0.72 * headwaters + 0.34 * gullies + 0.15 * ravines
    threads = np.maximum(0.0, run - gaussian_filter(run, 3.0 * resolution))
    # A structure tensor distinguishes connected linear gullies from round pockets.
    # The broad field routes water and sets incision, but never paints the bare shelf.
    ty, tx = np.gradient(gaussian_filter(run, 0.62 * resolution))
    xx = gaussian_filter(tx * tx, 2.4 * resolution)
    xy = gaussian_filter(tx * ty, 2.4 * resolution)
    yy = gaussian_filter(ty * ty, 2.4 * resolution)
    linearity = np.hypot(xx - yy, 2.0 * xy) / (xx + yy + 1e-6)
    threads *= np.clip((linearity - 0.26) / 0.52, 0.0, 1.0)
    transport = np.clip(4.4 * threads - 0.035, 0.0, 1.0) * dry * (0.20 + 0.80 * grade)
    incision = (0.012 * headwaters + 0.034 * gullies + 0.023 * ravines) * (0.3 + 0.7 * erodible)
    incision *= 0.25 + 0.75 * grade
    fan = 0.023 * foot * ravines * (0.35 + 0.65 * erodible)
    worn = divide + 0.69 * displaced - incision + fan
    sy, sx = np.gradient(gaussian_filter(worn, 0.62 * resolution))
    gain = 13.5 * resolution / max(texel * resolution, 0.055) ** 0.65
    repaired = np.stack((0.5 + 0.49 * np.tanh(gain * sx),
                         0.5 + 0.49 * np.tanh(gain * sy)), axis=-1)
    # Existing relief still owns the escarpment. Pack only a partial normal correction
    # under the same narrow runoff used for the ground colour.
    original = bake(level, master_width, pixels_only=True)
    old = np.stack([np.asarray(Image.fromarray(original[:, :, channel].astype(np.float32))
                              .resize((width, rows), Image.Resampling.BICUBIC))
                    for channel in range(2)], axis=-1)
    mix = (np.clip((transport - 0.07) / 0.34, 0.0, 1.0) * 0.58)[..., None]
    gradients = old + (repaired - old) * mix
    rgba = np.dstack((np.clip(gradients, 0.0, 1.0), transport))
    path = OUTPUT / f"talus-{level}.jpg"
    Image.fromarray(np.round(rgba * 255).astype(np.uint8)).save(path, quality=89, subsampling=0, optimize=True)
    print(f"{path.name}: {path.stat().st_size:,} bytes at {texel:.3f} km/px")


if __name__ == "__main__":
    levels = json.loads((MAPS / "maps.json").read_text())["maps"]
    for level in levels:
        name = level["name"][-1]
        if name not in os.environ.get("LEVELS", "abcd"):
            continue
        baker = bake_cradle if name in "cd" else bake
        baker(name, level["masterRect"]["width"])
