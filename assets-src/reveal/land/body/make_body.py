#!/usr/bin/env python3
"""The body as land, for the view from orbit: a computed terrain of the widest level, and what the land sheet reads of it.

The coast is not moved: land and water are those of land/shore-a.png and maps/map-a-h.png. Inside that outline the height is
computed anew. The bright bands of map-a-h.png (the bones) are taken as lines of uplift, the rest of the land as slow uplift, and
the surface is cut by rivers until uplift and cutting balance (stream power, solved implicitly cell by cell in order of height,
after Braun and Willett 2013). What comes out is ranges with a crest line, spurs and valleys of unlike length that fork.

It writes, under public/assets/reveal/land/:
  body-relief.jpg  red, green: the slope (0.5 level); blue: over 0.3 the height of the land, under 0.25 the old map's shallows.
                   The encoding of relief-a.jpg (make_relief.py).
  body-light.jpg   red: the horizon toward the day's sun as sqrt(tan / 2); green: how open to the sky; blue: the shut waters of
                   light-a.jpg. The encoding of light-a.jpg (make_bake.py).
  body-colour.jpg  the colour of the country with no light in it, computed cell by cell from height, slope, how much land drains
                   through the cell, how far the sea is, and the province the cell lies in.
  body-watersheds.jpg  registered day terrain and material, regenerated with STAGE=watersheds from the three existing map layers.
West and south of the skull, where the land sheet drowns the low islands by their height, the old height is kept.

Run: F=1 python3 assets-src/reveal/land/body/make_body.py   (Python 3 with numpy, scipy, Pillow and numba; F=2 works at half size)
"""
import heapq
import math
import os
import sys
import numpy as np
import numba as nb
from PIL import Image
from scipy import ndimage

Image.MAX_IMAGE_PIXELS = None
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.normpath(os.path.join(HERE, '..', '..', '..', '..'))
MAPS = os.path.join(ROOT, 'public', 'assets', 'reveal', 'maps')
LAND = os.path.join(ROOT, 'public', 'assets', 'reveal', 'land')
WORK = os.environ.get('BODYWORK', os.path.join(ROOT, 'out', 'work', 'body'))
os.makedirs(WORK, exist_ok=True)
F = int(os.environ.get('F', '1'))
SHORE = 22 / 255.0
# Px of the master to px of map-a.
MASTER = {'cx': 2983.67, 'cy': 1727.13, 'width': 5295.59}
KM_PER_MASTER_PX = 4536.0 / 5295.59
RELIEF_KM = float(os.environ.get('RELIEF_KM', '16'))
# How much of a bone's whole body is pale, beside its crest line: the width of bone against country.
BODYW = float(os.environ.get('BODYW', '1.0'))
RIBFLAT = float(os.environ.get('RIBFLAT', '0.7'))
LESSFLAT = float(os.environ.get('LESSFLAT', '0.75'))
SHELF = float(os.environ.get('SHELF', '60'))
ONLY = os.environ.get('ONLY', '')
TURN = math.atan2(-0.2, 0.78) - math.radians(3.0)
SUN = (math.sin(TURN), -math.cos(TURN))
ITERS = int(os.environ.get('ITERS', '70'))
SEED = 30


def fbm(shape, rng, base, octaves=5, fall=0.5):
    """Smooth noise in 0 to 1: random grids enlarged, base px the largest feature."""
    H, W = shape
    out = np.zeros(shape, np.float32)
    amp = 1.0
    total = 0.0
    size = float(base)
    for _ in range(octaves):
        gh, gw = max(2, int(H / size) + 2), max(2, int(W / size) + 2)
        g = rng.random((gh, gw)).astype(np.float32)
        z = ndimage.zoom(g, (H / (gh - 1) * 1.02, W / (gw - 1) * 1.02), order=3)[:H, :W]
        out += amp * z
        total += amp
        amp *= fall
        size = max(size / 2.0, 1.5)
    return out / total


def smooth(a, b, x):
    t = np.clip((x - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


@nb.njit(cache=True)
def erode(h, dom, U, K, order, iters, dt, m):
    H, W = h.shape
    n = H * W
    rcv = np.empty(n, np.int64)
    dist = np.ones(n, np.float32)
    area = np.empty(n, np.float32)
    hf = h.ravel()
    Uf = U.ravel()
    Kf = K.ravel()
    domf = dom.ravel()
    count = order.shape[0]
    seq = np.empty(count, np.int64)
    done = np.zeros(n, np.bool_)
    for it in range(iters):
        # Fill the hollows from the sea inward (priority flood, with a small fall kept toward the outlet), so every cell drains.
        heap = [(np.float32(0.0), np.int64(0))]
        heap.pop()
        for i in range(n):
            done[i] = False
        for k in range(count):
            i = order[k]
            y = i // W
            x = i - y * W
            edge = False
            for dy in range(-1, 2):
                for dx in range(-1, 2):
                    yy = y + dy
                    xx = x + dx
                    if yy < 0 or yy >= H or xx < 0 or xx >= W or not domf[yy * W + xx]:
                        edge = True
            if edge:
                heapq.heappush(heap, (hf[i], i))
                done[i] = True
        got = 0
        while len(heap) > 0:
            z, i = heapq.heappop(heap)
            seq[got] = i
            got += 1
            y = i // W
            x = i - y * W
            for dy in range(-1, 2):
                for dx in range(-1, 2):
                    yy = y + dy
                    xx = x + dx
                    if yy < 0 or yy >= H or xx < 0 or xx >= W:
                        continue
                    j = yy * W + xx
                    if done[j] or not domf[j]:
                        continue
                    done[j] = True
                    if hf[j] <= z:
                        hf[j] = z + np.float32(0.002)
                    heapq.heappush(heap, (hf[j], j))
        # Where each cell drains: the steepest of its eight neighbours (the sea beside the land is the lowest of all).
        for k in range(got):
            i = seq[k]
            y = i // W
            x = i - y * W
            best = 0.0
            rcv[i] = i
            for dy in range(-1, 2):
                for dx in range(-1, 2):
                    if dy == 0 and dx == 0:
                        continue
                    yy = y + dy
                    xx = x + dx
                    if yy < 0 or yy >= H or xx < 0 or xx >= W:
                        continue
                    d = 1.41421356 if (dy != 0 and dx != 0) else 1.0
                    j = yy * W + xx
                    hj = hf[j] if domf[j] else -1.0
                    s = (hf[i] - hj) / d
                    if s > best:
                        best = s
                        rcv[i] = j
                        dist[i] = d
            area[i] = 1.0
        for k in range(got - 1, -1, -1):
            i = seq[k]
            r = rcv[i]
            if r != i and domf[r]:
                area[r] += area[i]
        for k in range(got):
            i = seq[k]
            r = rcv[i]
            base = hf[r] if domf[r] else 0.0
            f = Kf[i] * dt * area[i] ** m / dist[i]
            hf[i] = (hf[i] + dt * Uf[i] + f * base) / (1.0 + f)
    return area


KM_MASTER = 4536.0 / 5295.59
PAN = (2658.2, 1069.6, 205.0, 165.0)      # the salt pan of the hips: centre and half axes, px of map-a
HEART = (1502.6, 841.3)
THROAT = (1100.6, 929.5)


def pan_reach(W, H):
    """How far each cell lies from the middle of the pan of the hips, in its radius, the radius uneven round it: the floor of the
    pan is a basin with a broken shore, headlands of the ranges standing into it, and no disc."""
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    r = np.hypot((x * F - PAN[0]) / PAN[2], (y * F - PAN[1]) / PAN[3])
    return r + 1.1 * (fbm((H, W), np.random.default_rng(SEED + 7), 110.0 / F, 4) - 0.5)


def lesser_ranges(W, H):
    """1 on the ranges of the chest that are not the six a side nearest the shoulders, in px of the full map."""
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    fx, fy = x * F, y * F
    upper = smooth(1790.0, 1850.0, fx - 0.33 * (900.0 - fy)) * smooth(45.0, 80.0, 1010.0 - fy) * (1.0 - smooth(2300.0, 2400.0, fx))
    lower = smooth(1740.0, 1800.0, fx - 0.4 * (fy - 1050.0)) * smooth(45.0, 80.0, fy - 1010.0) * (1.0 - smooth(2300.0, 2400.0, fx - 0.4 * (fy - 1050.0)))
    return np.clip(upper + lower, 0.0, 1.0)


def zone(W, H, at, inner, outer):
    """1 inside an ellipse given in px of the full map, falling to 0 between inner and outer of its radius."""
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    r = np.hypot((x * F - at[0]) / at[2], (y * F - at[1]) / at[3])
    return 1.0 - smooth(inner, outer, r)


def west_sea(W, H):
    """The land sheet's drowned country west and south of the skull (shared/weather.ts, westSea), widened by its own bend."""
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    mx = x * F / 0.77347 + 335.87
    my = y * F / 0.77347 + 237.6
    r = np.hypot((mx - 1350.0) / 330.0, (my - 1566.0) / 270.0)
    limit = 1700.0 + 0.6 * np.maximum(my - 1700.0, 0.0)
    w = smooth(1.08, 1.6, r) * (1.0 - smooth(limit - 150.0, limit + 150.0, mx))
    w = ndimage.maximum_filter(w, size=int(360 / F) | 1)
    return smooth(0.0, 0.3, ndimage.gaussian_filter(w, 40.0 / F))


def srgb(*c):
    return np.array(c, np.float32) / 255.0


def mixc(a, b, t):
    return a + (b - a) * t[..., None]


def outputs():
    rng = np.random.default_rng(SEED + 1)
    h = np.load(os.path.join(WORK, f'h-{F}.npy'))
    area = np.load(os.path.join(WORK, f'area-{F}.npy')) * F * F
    H, W = h.shape
    px = 1.0 / F
    old = Image.open(os.path.join(MAPS, 'map-a-h.png')).convert('L')
    h_old = np.asarray(old.resize((W, H), Image.BOX), dtype=np.float32) / 255.0
    shore = np.asarray(Image.open(os.path.join(LAND, 'shore-a.png')).convert('L').resize((W, H), Image.BOX), dtype=np.float32) / 255.0
    old_colour = np.asarray(Image.open(os.path.join(MAPS, 'map-a.jpg')).convert('RGB').resize((W, H), Image.BOX), dtype=np.float32) / 255.0
    land_map = ndimage.binary_opening(h_old > SHORE, iterations=1)
    dry = shore > 0.5
    dom = land_map | dry
    d_shore = np.sign(shore - 0.5) * (2.0 * (shore - 0.5)) ** 2 * 160.0
    top = float(np.percentile(h[dom], 99.8))
    e = np.clip(h / top, 0.0, 1.0)
    low_o = float(np.percentile(h_old[land_map], 2))
    top_o = float(np.percentile(h_old[land_map], 99.8))
    e_old = np.clip((h_old - low_o) / (top_o - low_o), 0.0, 1.0)
    keep = west_sea(W, H)
    e = np.where(dom, e * (1.0 - keep) + e_old * keep, 0.0).astype(np.float32)
    e = ndimage.gaussian_filter(e, 0.45 * px) * dom

    # ---- relief: the encoding of relief-a.jpg ----
    gx = ndimage.sobel(e, axis=1) / 8.0 / px
    gy = ndimage.sobel(e, axis=0) / 8.0 / px
    # (One range a rib: lit as it stands, the two flanks of a bone read from orbit as two pale lines with the crest's shade
    # between them. So the light is given a land on which the broad form of each bone is lower than it is, a pale tableland
    # ridged by its spurs and gullies, which keep their whole height: the bone is one band, and every ridge on it still casts.)
    body = smooth(float(os.environ.get('BODY0', '0.36')), float(os.environ.get('BODY1', '0.68')), ndimage.gaussian_filter(h_old, 5.0 * px))
    e_lit = e - RIBFLAT * np.clip(body * 1.5, 0.0, 1.0) * (ndimage.gaussian_filter(e, 6.0 * px) - ndimage.gaussian_filter(e, 22.0 * px))
    # (And the lesser ranges of the chest, toward the belly, stand lower in the light than they are, so their crests do not
    # count as ribs.)
    e_lit = e_lit - LESSFLAT * lesser_ranges(W, H) * (e - ndimage.gaussian_filter(e, 22.0 * px))
    gx_lit = ndimage.sobel(e_lit, axis=1) / 8.0 / px
    gy_lit = ndimage.sobel(e_lit, axis=0) / 8.0 / px
    relief_old = np.asarray(Image.open(os.path.join(LAND, 'relief-a.jpg')).convert('RGB').resize((W, H), Image.LANCZOS), dtype=np.float32) / 255.0
    r = 0.5 + 0.5 * np.tanh(gx_lit * 17.0)
    g = 0.5 + 0.5 * np.tanh(gy_lit * 17.0)
    # (The shelves: off low shores the bed stays shallow a long way out and then falls away, off high ground it falls at once; the
    # width is unlike from reach to reach and the shelf is barred. The old map's shallows stay where they are deeper in than these.)
    low_near = ndimage.gaussian_filter(e * dom, 24.0 * px) / (ndimage.gaussian_filter(dom.astype(np.float32), 24.0 * px) + 1e-3)
    shelf_w = 8.0 + SHELF * (1.0 - smooth(0.05, 0.2, low_near)) * smooth(0.3, 0.7, fbm((H, W), np.random.default_rng(SEED + 13), 150 * px, 3))
    d_sea = ndimage.gaussian_filter(np.maximum(-d_shore, 0.0), 1.5 * px)
    bars = 0.55 + 0.9 * fbm((H, W), np.random.default_rng(SEED + 14), 28 * px, 4)
    # (No shelf is one sheet of one depth: lanes of deeper water cross it at a larger size than its bars.)
    lanes = 0.5 + 0.5 * smooth(0.3, 0.7, fbm((H, W), np.random.default_rng(SEED + 15), 80 * px, 3))
    shelf = (1.0 - smooth(0.55 * shelf_w, shelf_w, d_sea)) * (1.0 - 0.5 * d_sea / shelf_w) * bars * lanes * (1.0 - keep)
    b = np.where(dom, 0.3 + 0.7 * (0.07 + 0.93 * e), np.minimum(np.maximum(relief_old[..., 2], 0.21 * np.clip(shelf, 0.0, 1.0)), 0.25))
    # (The strait of the Ribs: the land sheet lets the sea into the low ground there by this height. Its water stays where the
    # old relief had it, so the coast of the strait does not move.)
    yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
    sx = ((xx * F / 0.77347 + 335.87) - (79.14 + 0.402 * 5872.86)) * KM_MASTER / 200.0
    sy = ((yy * F / 0.77347 + 237.6) - (44.52 + 0.464 * 3305.24)) * KM_MASTER / 85.0
    strait = np.exp(-(sx * sx + sy * sy))
    light_g = np.asarray(Image.open(os.path.join(LAND, 'light-a.jpg')).convert('RGB').resize((W, H), Image.LANCZOS), dtype=np.float32)[..., 1] / 255.0
    stood = (relief_old[..., 2] - 0.36 - 0.09 * strait) * 260.0 + (light_g - 0.45) * 12.0
    in_strait = smooth(0.04, 0.2, strait)
    dry_there = smooth(-1.0, 3.0, stood)
    b = np.where(dom, b + in_strait * (dry_there * (0.47 + 0.09 * strait - np.minimum(b, 0.47 + 0.09 * strait)) - (1.0 - dry_there) * np.maximum(b - 0.33, 0.0)), b)
    relief = np.stack([r, g, b], axis=-1)
    if ONLY != 'colour':
        Image.fromarray((relief * 255.0 + 0.5).astype(np.uint8), 'RGB').resize((3072, 1728), Image.LANCZOS).save(os.path.join(LAND, 'body-relief.jpg'), quality=80, subsampling=0)

    # ---- light: the encoding of light-a.jpg ----
    if ONLY != 'colour':
        up = 0.07 + 0.93 * e_lit
        up = up * dom
        if F == 1:
            half = np.asarray(Image.fromarray(up).resize((W // 2, H // 2), Image.BOX), dtype=np.float32)
        else:
            half = up
        km_px = 4536.0 / half.shape[1]
        t = np.zeros_like(half)
        d = 1.0
        while d * km_px < 260.0 and d < 320.0:
            soft = ndimage.gaussian_filter(half, 0.25 * d) if d > 2 else half
            there = ndimage.shift(soft, (-SUN[1] * d, -SUN[0] * d), order=1, mode='nearest')
            t = np.maximum(t, (there - half) * RELIEF_KM / (d * km_px))
            d *= 1.25
        lr = np.sqrt(np.clip(t / 2.0, 0.0, 1.0))
        open_ = np.zeros_like(half)
        for sigma, gain in ((1.0, 2.2), (3.0, 1.6), (9.0, 1.2)):
            open_ += gain * (half - ndimage.gaussian_filter(half, sigma))
        lg = np.clip(0.5 + open_, 0.0, 1.0)
        light_old = np.asarray(Image.open(os.path.join(LAND, 'light-a.jpg')).convert('RGB').resize((half.shape[1], half.shape[0]), Image.LANCZOS), dtype=np.float32) / 255.0
        light = np.stack([lr, lg, light_old[..., 2]], axis=-1)
        Image.fromarray(np.round(light * 255.0).astype(np.uint8), 'RGB').resize((2048, 1152), Image.LANCZOS).save(os.path.join(LAND, 'body-light.jpg'), quality=78, subsampling=0)

    # ---- colour: the country, with no light in it ----
    slope = np.hypot(gx, gy) * top * 0.5  # about the true fall, cell for cell
    # (The bones themselves, as the old map has them: a range that is a bone is pale in its whole body, stained, its valleys dark.)
    ridge = e - ndimage.gaussian_filter(e, 5.0 * px)
    broad = ndimage.gaussian_filter(e, 14.0 * px)
    wet = np.log10(np.maximum(area, 1.0))
    p1 = fbm((H, W), rng, 520 * px, 4)
    p2 = fbm((H, W), rng, 380 * px, 4)
    p3 = fbm((H, W), rng, 460 * px, 4)
    mott = fbm((H, W), rng, 36 * px, 4)
    grain = fbm((H, W), rng, 3 * px, 2)
    y, x = np.mgrid[0:H, 0:W].astype(np.float32)
    fx, fy = x * F, y * F
    # Provinces of the low country.
    near_heart = np.exp(-(((fx - HEART[0]) / 330.0) ** 2 + ((fy - HEART[1]) / 250.0) ** 2))
    near_throat = np.exp(-(((fx - THROAT[0] + 50.0) / 220.0) ** 2 + ((fy - THROAT[1] + 25.0) / 260.0) ** 2))
    east_hips = np.exp(-(((fx - PAN[0] - 420.0) / 520.0) ** 2 + ((fy - PAN[1] - 60.0) / 210.0) ** 2))
    # (A lava plain is a flood: it stands to a level, fills the low ground of its province and laps up the valleys of the ranges
    # round it, so its edge is a contour of the land, sharp, with bays and islands, and no soft patch. A dune field lies in a
    # basin the same way, its edge against the rock sharp and its edge on the plain soft.)
    e_low = ndimage.gaussian_filter(e, 1.2 * px)
    s_lava = np.clip(smooth(0.5, 0.7, p1) + 0.95 * smooth(0.25, 0.6, near_heart * (0.6 + 0.8 * mott)), 0.0, 1.0)
    w_lava = smooth(-0.03, 0.03, 0.015 + 0.15 * s_lava + 0.03 * (mott - 0.5) - e_low) * smooth(0.0, 0.12, s_lava)
    w_rust = np.clip(0.6 * smooth(0.5, 0.68, p3) * (1.0 - smooth(2400.0, 2900.0, fx)) + smooth(0.3, 0.7, near_throat) + 0.22 * smooth(0.3, 0.7, east_hips * (0.5 + mott)), 0.0, 1.0) * (1.0 - w_lava)
    s_dune = smooth(0.5, 0.7, p2)
    w_dune = smooth(-0.03, 0.03, 0.01 + 0.1 * s_dune + 0.03 * (mott - 0.5) - e_low) * smooth(0.0, 0.25, s_dune) * (1.0 - w_lava) * (1.0 - 0.7 * w_rust)
    w_olive = smooth(0.5, 0.64, 1.0 - p1) * (1.0 - w_dune) * (1.0 - w_rust)
    lava = srgb(40, 36, 37)
    rust = srgb(88, 52, 40)
    dune = srgb(100, 82, 58)
    olive = srgb(60, 63, 45)
    fan = srgb(84, 60, 46)
    growth = srgb(30, 44, 35)
    slate = srgb(60, 58, 57)
    salt = srgb(206, 201, 190)
    bone = srgb(205, 192, 166)
    stained = srgb(96, 76, 61)
    dull = srgb(70, 57, 48)
    scree = srgb(62, 58, 56)
    sand = srgb(202, 186, 152)
    cliff = srgb(64, 58, 54)
    if os.environ.get('PAL', 'a') == 'b':
        # (The second palette of the low country, for the choice: green and slate in place of brown and rust.)
        rust = srgb(74, 52, 44)
        dune = srgb(84, 80, 60)
        olive = srgb(50, 64, 44)
        fan = srgb(62, 64, 52)
        growth = srgb(24, 48, 38)
        slate = srgb(54, 60, 64)
        dull = srgb(58, 58, 52)
    country = np.broadcast_to(fan, (H, W, 3)).copy()
    # (The low country is dark: growth where the ground is low and wet, olive plain, ochre dry ground, slate toward the ranges.
    # Pale is the bone's alone.)
    damp = np.clip(ndimage.gaussian_filter(smooth(2.2, 3.4, wet) * (1.0 - smooth(0.2, 0.4, e)), 7.0 * px) * 3.0, 0.0, 1.0)
    country = mixc(country, slate, smooth(0.1, 0.24, broad) * smooth(0.45, 0.6, p2 + 0.3 * (mott - 0.5)) * 0.7)
    country = mixc(country, olive, w_olive)
    country = mixc(country, growth, 0.75 * damp * (1.0 - smooth(0.06, 0.2, e_low)) * (1.0 - 0.6 * w_rust))
    country = mixc(country, dune, w_dune)
    country = mixc(country, rust, w_rust)
    country = mixc(country, lava, w_lava)
    # (Dunes lie in long ridges across the wind; a lava plain is mottled, flow on flow.)
    wave = np.sin((fx * 0.35 + fy * 0.9) / 2.3 + 9.0 * mott + 4.0 * p3)
    country *= (1.0 + 0.05 * wave * w_dune)[..., None]
    country *= (0.82 + 0.36 * mott)[..., None]
    # Fans at the foot of the ranges: pale aprons where the valleys open on the plain.
    apron = smooth(0.1, 0.22, broad) * (1.0 - smooth(0.22, 0.4, broad)) * (1.0 - smooth(0.06, 0.2, slope)) * (1.0 - w_lava)
    country = mixc(country, fan * 1.22, 0.5 * apron * smooth(0.4, 0.6, mott))
    # Salt pans in the lowest closed ground of the dry provinces.
    pan = (1.0 - smooth(0.03, 0.07, e)) * smooth(0.6, 0.72, fbm((H, W), rng, 70 * px, 3)) * (w_dune + w_rust + 0.4 * (1.0 - w_olive)) * (1.0 - w_lava) * smooth(6.0, 14.0, d_shore)
    country = mixc(country, salt * 0.6, 0.45 * np.clip(pan, 0.0, 1.0))
    # Rivers: where much land drains through a cell the valley floor is damp and dark, or a pale dry wash in the dry provinces.
    channel = smooth(2.6, 3.8, wet) * (1.0 - smooth(0.25, 0.5, e))
    dryness = np.clip(w_dune + w_rust, 0.0, 1.0)
    country = mixc(country, mixc(np.broadcast_to(growth, (H, W, 3)), np.broadcast_to(sand * 0.55, (H, W, 3)), dryness), 0.7 * channel * (1.0 - 0.7 * w_lava))
    # The ranges: stained rock on the flanks, dark where steep, pale bone on the crest lines, old snow on the highest only.
    # (Stained pale rock is the bones' own; the hill country that is no bone is dull dark rock, so the figure is the palest thing on the land.)
    rock = mixc(np.broadcast_to(dull, (H, W, 3)).copy(), stained, np.clip(body * 1.3, 0.0, 1.0))
    rock = mixc(rock, scree, smooth(0.35, 0.8, slope) * 0.7)
    rock *= (0.8 + 0.4 * mott)[..., None]
    crest = smooth(0.012, 0.08, ridge) * smooth(0.3, 0.6, e)
    # (Of the ranges of the chest, the six a side nearest the shoulders are the great ones and carry the pale; those toward the
    # belly are lesser ranges of dark rock, so each side reads five or six ribs from orbit.)
    lesser = lesser_ranges(W, H)
    # (A bone keeps its mass: its whole body is pale, as broad as the old map has it, ridged by the relief, and stained where
    # water gathers in its gullies and where the rock is rotten.)
    gully = smooth(2.3, 3.3, wet) * (1.0 - smooth(0.5, 0.8, e))
    rot = smooth(0.52, 0.7, fbm((H, W), rng, 22 * px, 4)) * (1.0 - smooth(0.35, 0.7, e))
    mass = BODYW * body * (0.8 + 0.4 * mott) * (1.0 - 0.6 * gully) * (1.0 - 0.45 * rot) * (1.0 - 0.3 * smooth(0.0, 0.05, -ridge))
    paleness = np.clip(np.maximum(0.85 * crest + 0.5 * smooth(0.6, 0.95, e), mass), 0.0, 1.0) * (1.0 - 0.9 * lesser)
    rock = mixc(rock, bone, paleness)
    rock = mixc(rock, srgb(232, 232, 228), smooth(0.88, 0.98, e) * smooth(0.0, 0.05, ridge) * (1.0 - lesser))
    colour = mixc(country, rock, np.maximum(smooth(0.13, 0.36, e + 0.25 * np.maximum(ridge, 0.0) * 4.0), np.clip(BODYW * 1.2 * body, 0.0, 1.0) * (1.0 - 0.9 * lesser)))
    # The coast: a pale hairline of beach on low shores, dark rock where the land meets the sea steep.
    low_shore = (1.0 - smooth(0.02, 0.07, ndimage.gaussian_filter(e, 2.0 * px))) * smooth(0.5, 0.62, fbm((H, W), rng, 120 * px, 3))
    # The coastal plain: dark wet growth and grey flats behind the beach, deep in one reach and a strip in the next, so no low
    # shore runs to the water as one fill.
    reach = 8.0 + 40.0 * fbm((H, W), np.random.default_rng(SEED + 11), 90 * px, 3)
    coastal = (1.0 - smooth(0.3 * reach, reach, d_shore)) * (1.0 - smooth(0.05, 0.14, e_low)) * dom
    tide = smooth(0.42, 0.6, fbm((H, W), np.random.default_rng(SEED + 12), 26 * px, 4))
    colour = mixc(colour, srgb(38, 50, 40), 0.7 * coastal * tide)
    colour = mixc(colour, srgb(74, 68, 60), 0.5 * coastal * (1.0 - tide))
    # (A beach lies on the land's side of the water only: the bed of a river is not sand from bank to bank, it is dark with silt.)
    beach = (1.0 - smooth(0.6, 2.2, d_shore)) * smooth(-1.2, -0.2, d_shore) * low_shore * dom
    colour = mixc(colour, srgb(34, 42, 40), 0.7 * (1.0 - smooth(-1.6, -0.4, d_shore)) * dom)
    colour = mixc(colour, sand, 0.7 * beach)
    steep_shore = (1.0 - smooth(1.0, 5.0, d_shore)) * smooth(0.05, 0.14, ndimage.gaussian_filter(e, 2.0 * px))
    colour = mixc(colour, cliff, 0.7 * steep_shore * dom)
    colour *= (0.93 + 0.14 * grain)[..., None]
    # The pan of the hips keeps the old map's own salt and brine.
    pan_zone = 1.0 - smooth(0.62, 0.86, pan_reach(W, H))
    colour = mixc(colour, old_colour, pan_zone)
    # Where there is no land the old map stands, so the water's own reading of it is not moved.
    colour = np.where(dom[..., None], colour, old_colour)
    Image.fromarray((np.clip(colour, 0.0, 1.0) * 255.0 + 0.5).astype(np.uint8), 'RGB').resize((3072, 1728), Image.LANCZOS).save(os.path.join(LAND, 'body-colour.jpg'), quality=int(os.environ.get('Q', '84')))
    for name in ('body-relief.jpg', 'body-light.jpg', 'body-colour.jpg'):
        print(name, os.path.getsize(os.path.join(LAND, name)) // 1024, 'KB')


def main():
    stage = os.environ.get('STAGE', 'all')
    if stage == 'watersheds':
        watersheds()
    if stage in ('all', 'terrain'):
        terrain()
    if stage in ('all', 'outputs'):
        outputs()


@nb.njit(cache=True)
def discharge(height, dry):
    """Fill depressions to their spill and partition flow across the two sides of the steepest facet."""
    rows, cols = height.shape
    z = height.ravel().copy()
    land = dry.ravel()
    order = np.flatnonzero(land)
    seen = np.zeros(land.size, np.bool_)
    seq = np.empty(order.size, np.int32)
    heap = [(np.float32(0.0), np.int32(0))]
    heap.pop()
    dx = np.array([1, 1, 0, -1, -1, -1, 0, 1])
    dy = np.array([0, 1, 1, 1, 0, -1, -1, -1])
    for ix in order:
        y, x = ix // cols, ix % cols
        if y == 0 or x == 0 or y == rows - 1 or x == cols - 1:
            seen[ix] = True
        else:
            for k in range(8):
                if not land[ix + dy[k] * cols + dx[k]]:
                    seen[ix] = True
        if seen[ix]:
            heapq.heappush(heap, (z[ix], np.int32(ix)))
    count = 0
    while heap:
        h, ix = heapq.heappop(heap)
        seq[count] = ix
        count += 1
        y, x = ix // cols, ix % cols
        for k in range(8):
            yy, xx = y + dy[k], x + dx[k]
            if 0 <= yy < rows and 0 <= xx < cols:
                to = yy * cols + xx
                if land[to] and not seen[to]:
                    seen[to] = True
                    z[to] = max(z[to], h + np.float32(0.000013))
                    heapq.heappush(heap, (z[to], np.int32(to)))
    area = land.astype(np.float32)
    slope = np.empty(8, np.float32)
    for q in range(count - 1, -1, -1):
        ix = seq[q]
        y, x = ix // cols, ix % cols
        main = -1
        best = 0.0
        coast = False
        for k in range(8):
            yy, xx = y + dy[k], x + dx[k]
            slope[k] = 0.0
            if yy < 0 or yy >= rows or xx < 0 or xx >= cols:
                coast = True
                continue
            to = yy * cols + xx
            if not land[to]:
                coast = True
                continue
            gradient = (z[ix] - z[to]) * (1.0 if k % 2 == 0 else 0.70710678)
            slope[k] = max(0.0, gradient)
            if gradient > best:
                main, best = k, gradient
        if main < 0 or coast:
            continue
        left, right = (main + 7) % 8, (main + 1) % 8
        side = right if slope[right] > slope[left] else left
        share = 0.45 * (slope[side] / best) ** 2.0
        area[ix + dy[main] * cols + dx[main]] += area[ix] * (1.0 - share)
        if share > 0.0:
            area[ix + dy[side] * cols + dx[side]] += area[ix] * share
    return area.reshape(rows, cols)


def watersheds():
    """Day relief and facies at the current body's exact registration, without redrawing the coast or the night body."""
    width, height = 2032, 1143
    dims = (width, height)
    km = 4536.0 / width
    raw = np.asarray(Image.open(os.path.join(LAND, 'body-relief.jpg')).resize(dims, Image.LANCZOS), dtype=np.float32) / 255.0
    base = np.asarray(Image.open(os.path.join(LAND, 'body-colour.jpg')).resize(dims, Image.LANCZOS), dtype=np.float32) / 255.0
    shore = np.asarray(Image.open(os.path.join(LAND, 'shore-a.png')).convert('L').resize(dims, Image.BILINEAR), dtype=np.float32) / 255.0
    dry = (shore > 0.5) & (raw[..., 2] > 0.305)
    h = np.maximum(0.0, (raw[..., 2] - 0.30) / 0.7) * dry
    nearest = ndimage.distance_transform_edt(~dry, return_distances=False, return_indices=True)
    h = h[tuple(nearest)]
    interior = ndimage.distance_transform_edt(dry) * km
    rng = np.random.default_rng(5193)
    lithology = fbm(h.shape, rng, 118, 4, 0.48)
    weathering = fbm(h.shape, rng, 36, 4, 0.53)

    fine = ndimage.gaussian_filter(h, 1.15)
    middle = ndimage.gaussian_filter(h, 3.4)
    major = ndimage.gaussian_filter(h, 8.4)
    regional = ndimage.gaussian_filter(h, 20.0)
    # Silts retain the wide shoulders of their valley; massive limestone and shale hold smaller spurs.
    hard = smooth(0.31, 0.72, lithology + 0.17 * (weathering - 0.5))
    field = middle + (fine - middle) * (0.19 + 0.64 * hard) + (major - middle) * (0.37 - 0.27 * hard)
    dy, dx = np.gradient(fine)
    coherent = np.hypot(ndimage.gaussian_filter(dx, 4.8), ndimage.gaussian_filter(dy, 4.8))
    coherent /= np.maximum(ndimage.gaussian_filter(np.hypot(dx, dy), 4.8), 1e-5)
    terrace = smooth(0.52, 0.85, coherent) * smooth(0.002, 0.023, np.hypot(dx, dy))
    field += (fine - major) * 0.21 * terrace
    log_area = np.log10(np.maximum(discharge(ndimage.gaussian_filter(h, 0.65), dry), 1.0))
    valley = smooth(0.001, 0.043, major - fine)
    # Confined reaches are narrow and pale. Downstream the incision spreads with contributing area; the floodplain is wider still.
    small = ndimage.gaussian_filter(smooth(2.65, 3.70, log_area) * dry, 0.77)
    main = ndimage.gaussian_filter(smooth(3.38, 4.42, log_area) * dry, 1.43)
    floor = ndimage.gaussian_filter(smooth(3.11, 4.37, log_area) * dry, 4.6)
    field -= (0.013 * small * valley + 0.060 * main + 0.045 * floor) * smooth(4.0, 15.0, interior)
    field = np.where(dry, field, 0.0).astype(np.float32)
    field_filled = field[tuple(nearest)]
    gz, gx = np.gradient(field_filled, km)
    nx, nz = gx * 16.0, gz * 16.0
    # Support a blocker over the width of the spur and over neighbouring sun rays, not the highest single sample in a fine gully.
    tangent = np.zeros_like(h)
    for offset, weight in [(-0.06, 0.25), (0.0, 0.5), (0.06, 0.25)]:
        ray = np.zeros_like(h)
        az = math.atan2(SUN[0], -SUN[1]) + offset
        for reach in (8, 13, 21, 34, 55, 91, 148, 236):
            soft = ndimage.gaussian_filter(field, 0.55 + 0.033 * reach / km)
            hit = ndimage.shift(soft, (math.cos(az) * reach / km, -math.sin(az) * reach / km), order=1, mode='nearest')
            ray = np.maximum(ray, (hit - soft) * RELIEF_KM / reach)
        tangent += weight * ray
    horizon = np.sqrt(np.clip(tangent / 2.0, 0.0, 1.0))

    # In the broad alluvial country the variable-width valley floor follows routed water, not a lighter edge painted either side.
    bank = 0.45 * ndimage.gaussian_filter(smooth(2.0, 3.34, log_area) * dry, 1.3)
    bank += 0.9 * ndimage.gaussian_filter(smooth(2.67, 3.80, log_area) * dry, 2.55)
    bank += 1.15 * floor
    incline = np.hypot(nx, nz)
    bed = np.clip(bank * (0.55 + 0.70 * valley) * (1.0 - 0.7 * smooth(0.17, 0.54, incline)), 0.0, 1.0)
    channels = np.clip(0.71 * small * (0.58 + 0.42 * valley) + 1.85 * main, 0.0, 1.0)
    outfall = ndimage.gaussian_filter(smooth(2.8, 4.0, log_area) * (1.0 - smooth(4.0, 26.0, interior)) * dry, 3.4)
    fan = np.clip(outfall * 4.8 + bed * (1.0 - smooth(0.10, 0.33, incline)) * (1.0 - smooth(0.22, 0.44, regional)), 0.0, 1.0)

    pale = smooth(0.33, 0.68, base @ np.array([0.30, 0.55, 0.15], np.float32))
    spur = fine - (0.55 * major + 0.45 * regional)
    exposure = smooth(-0.015 + 0.11 * hard, 0.10 + 0.19 * hard, spur + 0.08 * (weathering - 0.45))
    old_stone = base * mixc(srgb(150, 153, 146), srgb(222, 190, 152), hard)
    # Keep a broad rock mass in each range, with distinct eroded lengths along its crest, not a binary bone stencil.
    colour = mixc(base, old_stone, pale * (1.0 - exposure) * (0.58 + 0.36 * valley))
    cliffs = smooth(0.06, 0.29, incline) * smooth(0.16, 0.46, regional)
    colour = mixc(colour, base * srgb(242, 228, 214), cliffs * smooth(0.3, 0.7, 1.0 - hard) * 0.28)
    province = fbm(h.shape, rng, 206, 4, 0.45)
    low = (1.0 - smooth(0.17, 0.39, regional)) * (1.0 - 0.67 * pale)
    wet_clay = mixc(srgb(59, 79, 78), srgb(103, 110, 91), hard)
    dry_stone = mixc(srgb(108, 77, 63), srgb(138, 114, 88), weathering)
    iron = smooth(0.32, 0.70, province + 0.22 * hard + 0.12 * (1.0 - valley) - 0.37 * floor)
    flats = mixc(wet_clay, dry_stone, iron)
    flats *= (0.85 + 0.28 * weathering + 0.12 * np.clip(spur * 3.0, -0.5, 0.5))[..., None]
    colour = mixc(colour, flats, low * (0.37 + 0.46 * np.abs(iron * 2.0 - 1.0)))
    alluvium = mixc(srgb(91, 112, 102), srgb(151, 118, 80), iron)
    colour = mixc(colour, alluvium, np.clip(0.47 * fan + 0.31 * bed, 0.0, 0.69) * (1.0 - 0.63 * pale))
    # Silts settle as fine even grain on the floor; gravel and scree show coarser beds only on exposed shoulders.
    grit = fbm(h.shape, rng, 13, 4, 0.53)
    silt = grit - ndimage.gaussian_filter(grit, 2.4)
    rubble = weathering - ndimage.gaussian_filter(weathering, 5.3)
    gravel = np.clip((fine - middle) * 10.0, -0.46, 0.46)
    grain = 0.18 * silt + np.clip(0.22 + 0.65 * hard + 0.21 * terrace - 0.62 * fan, 0.0, 1.0) * (0.53 * rubble + 0.16 * gravel)
    colour *= (1.0 + grain)[..., None]
    water = mixc(srgb(30, 66, 75), srgb(63, 77, 70), iron)
    stream = channels * (1.0 - smooth(0.18, 0.46, incline)) * (1.0 - 0.76 * pale)
    colour = mixc(colour, water, 0.84 * stream)
    colour = mixc(base, colour, smooth(1.5, 8.5, interior) * dry)
    nx *= dry
    nz *= dry
    atlas = np.concatenate([
        np.pad(np.stack([0.5 + nx * 0.32, 0.5 + nz * 0.32, horizon], axis=-1), ((0, 0), (8, 8), (0, 0)), mode='edge'),
        np.pad(colour, ((0, 0), (8, 8), (0, 0)), mode='edge'),
    ], axis=1)
    dest = os.environ.get('WATERSHEDS_OUT', os.path.join(LAND, 'body-watersheds.jpg'))
    Image.fromarray(np.round(np.clip(atlas, 0.0, 1.0) * 255.0).astype(np.uint8)).save(dest, quality=83, subsampling=0)
    print(dest, os.path.getsize(dest), 'bytes')



def terrain():
    rng = np.random.default_rng(SEED)
    old = Image.open(os.path.join(MAPS, 'map-a-h.png')).convert('L')
    W0, H0 = old.size
    W, H = W0 // F, H0 // F
    h_old = np.asarray(old.resize((W, H), Image.BOX), dtype=np.float32) / 255.0
    shore = np.asarray(Image.open(os.path.join(LAND, 'shore-a.png')).convert('L').resize((W, H), Image.BOX), dtype=np.float32) / 255.0
    px = 1.0 / F  # one px of the full map, in cells
    land_map = ndimage.binary_opening(h_old > SHORE, iterations=1)
    dry = shore > 0.5
    dom = land_map | dry
    river = land_map & ~dry
    d_shore = np.sign(shore - 0.5) * (2.0 * (shore - 0.5)) ** 2 * 160.0  # texels of the full map, over 0 on land

    # ---- the uplift: the bones as lines, the land round them slow ----
    hs = ndimage.gaussian_filter(h_old, 1.5 * px)
    mid = ndimage.gaussian_filter(h_old, 14.0 * px)
    band = hs > 0.6
    D = ndimage.distance_transform_edt(band)
    peak = ndimage.maximum_filter(D, size=max(3, int(round(11 * px)) | 1))
    line = ((D >= peak - 0.35) & (D > 1.2 * px)).astype(np.float32)
    line = ndimage.gaussian_filter(line, 1.3 * px)
    line = np.clip(line / max(float(np.percentile(line[line > 0], 90)), 1e-3), 0.0, 1.0)
    bone = smooth(0.4, 0.74, ndimage.gaussian_filter(h_old, 4.0 * px))
    lith = fbm((H, W), rng, 90 * px, 4)
    # (The low country is not one plain: hill country in one province, level ground in the next.)
    hills = smooth(0.42, 0.62, fbm((H, W), rng, 260 * px, 3))
    U = 0.035 + 0.16 * hills + 0.2 * smooth(0.3, 0.62, mid) + 0.85 * bone ** 1.5 + 1.5 * line * smooth(0.5, 0.7, hs)
    U *= 0.75 + 0.5 * lith
    # (The pan of the hips is a pan: level ground, its salt and brine those of the old map.)
    U *= 1.0 - 0.92 * (1.0 - smooth(0.72, 0.95, pan_reach(W, H)))
    U = np.where(dom, U, 0.0).astype(np.float32)
    K = (0.5 + 1.0 * fbm((H, W), rng, 60 * px, 4)).astype(np.float32)
    K = np.where(river, 40.0, K).astype(np.float32)
    # The start: a low land that climbs from the coast, rough at every size, so the rivers find crooked ways.
    inland = ndimage.distance_transform_edt(dom).astype(np.float32)
    h = 0.02 * inland / px + 6.0 * fbm((H, W), rng, 70 * px, 6, 0.55) + 1.5 * rng.random((H, W)).astype(np.float32)
    h = np.where(dom, h, 0.0).astype(np.float32)
    order = np.flatnonzero(dom.ravel()).astype(np.int64)
    scale = 1.0 / F
    area = erode(h, dom, U, K, order, ITERS, 2.0, 0.45)
    # (Lengths are in cells: a half size run stands half as high for the same slope.)
    h *= F
    h = np.where(dom, h, 0.0)
    np.save(os.path.join(WORK, f'h-{F}.npy'), h)
    np.save(os.path.join(WORK, f'area-{F}.npy'), area.reshape(H, W))
    np.save(os.path.join(WORK, f'uplift-{F}.npy'), U)
    print('eroded', h.shape, 'max %.2f p99.8 %.2f' % (float(h.max()), float(np.percentile(h[dom], 99.8))))


if __name__ == '__main__':
    main()
