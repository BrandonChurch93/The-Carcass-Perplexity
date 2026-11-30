"""Bake the offshore fronts, their top relief, and stationary coastal weather."""

import argparse
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates, zoom


X0, Z0, WIDE, TALL = -3000.0, -2600.0, 12000.0, 6750.0
KM = 0.8566
W, H = 3200, 1800
SHORE_W, SHORE_H = 1280, 720
MAP_X, MAP_Z, MAP_W = 2983.67, 1727.13, 5295.59
STORM_X, STORM_Z = (5557.0 - 2976.0) * KM, (3007.0 - 1674.0) * KM


def smooth(a, b, v):
    t = np.clip((v - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def place(width, height):
    z, x = np.ogrid[:height, :width]
    x = ((X0 + WIDE * (x + 0.5) / width) * KM).astype('f')
    z = ((Z0 + TALL * (z + 0.5) / height) * KM).astype('f')
    return x, z


def pressure(rng, width, height, cells):
    fine = rng.standard_normal((int(round(cells * height / width)), cells)).astype('f')
    fine = gaussian_filter(fine, 0.64, mode='reflect')
    fine = zoom(fine, (height / fine.shape[0], width / fine.shape[1]), order=3, mode='reflect')
    return (fine - fine.mean()) / max(fine.std(), 1e-4)


def wind(x, z):
    dx, dz = x - STORM_X, z - STORM_Z
    r = np.hypot(dx, dz)
    # A smooth inward turn outside the protected storm. The mapping has no angular seam.
    swirl = -1.67 * np.exp(-((r + 90.0) / 2020.0) ** 1.35)
    c, s = np.cos(swirl), np.sin(swirl)
    xx, zz = c * dx - s * dz + STORM_X, s * dx + c * dz + STORM_Z
    return r, swirl, xx, zz


def sea_wind(land, slow):
    px, pz = place(SHORE_W, SHORE_H)
    x, z = px - 2976.0 * KM, pz - 1674.0 * KM
    _, swirl, _, _ = wind(x, z)
    shore = np.asarray(Image.open(land / 'shore-a.png').convert('L'), dtype='f') / 255.0
    relief = np.asarray(Image.open(land / 'relief-a.png').convert('RGB'), dtype='f')[..., 2] / 255.0
    rw = MAP_W * KM
    rh = rw * 9.0 / 16.0
    u = np.broadcast_to((px - MAP_X * KM) / rw + 0.5, (SHORE_H, SHORE_W))
    v = np.broadcast_to((pz - MAP_Z * KM) / rh + 0.5, (SHORE_H, SHORE_W))

    def ground(pic):
        return map_coordinates(pic, [v * pic.shape[0] - 0.5, u * pic.shape[1] - 0.5], order=1, mode='constant')

    dry = ground(smooth(0.43, 0.59, shore))
    up = dry * (0.12 + 0.88 * smooth(0.31, 0.66, ground(relief)))
    # Moist air meets a slope ahead; downwind, the same heights shelter lanes and open lee pools.
    wind_x, wind_z = np.cos(-0.35 - swirl * 0.85), np.sin(-0.35 - swirl * 0.85)
    cell_km = WIDE * KM / SHORE_W
    j, i = np.mgrid[:SHORE_H, :SHORE_W].astype('f')
    pile = np.zeros_like(up)
    wake = np.zeros_like(up)
    for distance, windward, leeward in ((30.0, 0.40, 0.21), (73.0, 0.30, 0.30), (145.0, 0.15, 0.29), (275.0, 0.04, 0.16)):
        km = distance / cell_km
        blurred = gaussian_filter(up, max(1.6, km * 0.14), mode='nearest')
        pile += windward * map_coordinates(blurred, [j + wind_z * km, i + wind_x * km], order=1, mode='nearest')
        wake += leeward * map_coordinates(blurred, [j - wind_z * km, i - wind_x * km], order=1, mode='nearest')
    open_water = 1.0 - smooth(0.12, 0.68, gaussian_filter(dry, 2.0))
    pile = np.maximum(pile - 0.38 * wake, 0.0)
    wake = np.maximum(wake - 0.28 * pile, 0.0)
    slow_small = zoom(slow, (SHORE_H / H, SHORE_W / W), order=1, mode='nearest')
    encoded = np.stack((smooth(0.017, 0.25, pile) * open_water,
                        smooth(0.025, 0.27, wake) * open_water,
                        0.04 + 0.93 * slow_small), axis=-1)
    return np.uint8(2.0 * np.rint(127.0 * encoded))


def bake(root, output):
    assets = root / 'public/assets/reveal'
    mat = assets / 'mat'
    px, pz = place(W, H)
    x, z = px - 2976.0 * KM, pz - 1674.0 * KM
    rng = np.random.default_rng(90433)
    synoptic = pressure(rng, W, H, 17)
    turning = pressure(rng, W, H, 26)
    local = pressure(rng, W, H, 44)
    finer = pressure(rng, W, H, 92)
    r, _, xx, zz = wind(x, z)
    a = 0.94 * xx - 0.342 * zz + 96.0 * turning + 13.0 * local
    b = 0.342 * xx + 0.94 * zz + 116.0 * synoptic + 41.0 * turning + 14.0 * local
    # Where the offshore front meets the colder air north of the island chain, the strands tear obliquely into patches.
    north_sea = 1.0 - smooth(0.16, 1.0, ((x - 1020.0) / 680.0) ** 2 + ((z + 930.0) / 520.0) ** 2)
    stagger = north_sea * (0.32 + 0.68 * smooth(-0.64, 0.65, 0.69 * local + 0.31 * finer))
    a += stagger * (48.0 * local + 25.0 * synoptic)
    b += stagger * (97.0 * turning + 20.0 * finer)
    # Three air masses: narrow streaming fronts, slow cellular fields, and clear dry pools between them.
    inflow = (1.0 - smooth(1380.0, 2920.0, r)) * smooth(1010.0, 1490.0, r)
    active = smooth(-0.92, 0.66, 0.54 * synoptic + 0.29 * turning + 0.17 * local + 0.48 * inflow)
    clear = smooth(-0.77, -0.20, 0.70 * turning + 0.23 * local + 0.07 * finer)
    slow = smooth(-0.25, 0.70, 0.59 * synoptic - 0.54 * turning + 0.15 * finer - 0.50 * inflow)
    south_sea = np.exp(-(((x + 1450.0) / 1160.0) ** 2 + ((z - 1250.0) / 950.0) ** 2))
    slow = 1.0 - (1.0 - slow) * (1.0 - 0.68 * south_sea)
    slow = 1.0 - (1.0 - slow) * (1.0 - 0.48 * stagger)

    def photo(name, u, v):
        luminance = np.asarray(Image.open(mat / name).convert('L'), dtype='f') / 255.0
        height, width = luminance.shape
        return map_coordinates(luminance, [v * height - 0.5, u * width - 0.5], order=1, mode='grid-wrap')

    lead = photo('streaks.jpg', a / 1515.0 + 0.22, b / 638.0 + 0.57)
    loose = photo('veil.jpg', (a - 0.18 * b) / 1010.0 + 0.78, (b + 0.19 * a) / 746.0 + 0.12)
    threads = photo('streaks.jpg', (a + 0.28 * b) / 870.0 + 0.11, (b - 0.18 * a) / 478.0 + 0.29)
    cells = photo('popcorn.jpg', (0.62 * a + 0.78 * b) / 940.0 + 0.32, (-0.78 * a + 0.62 * b) / 860.0 + 0.68)
    knots = photo('popcorn.jpg', (0.87 * a - 0.50 * b) / 425.0 + 0.55, (0.50 * a + 0.87 * b) / 438.0 + 0.25)
    fronts = (0.48 * lead + 0.33 * loose + 0.19 * threads) * (1.0 - 0.58 * stagger)
    fronts += (0.54 * loose + 0.18 * threads + 0.28 * cells) * (0.58 * stagger)
    bank = gaussian_filter(0.71 * fronts + 0.29 * cells, 7.4, mode='nearest')
    strand = np.maximum(fronts - 0.285, 0.0) ** 1.57
    stratiform = np.maximum(bank - 0.237, 0.0) ** 1.2
    branch = (3.22 * strand + 1.93 * stratiform) * smooth(0.06, 0.62, active)
    tops = 0.71 * cells + 0.16 * knots + 0.13 * loose
    cluster = smooth(0.27, 0.46, gaussian_filter(tops, 8.1, mode='nearest') + 0.028 * local)
    cellular = np.maximum(tops - 0.254, 0.0) ** 1.29 * (1.72 + 3.12 * cluster) * smooth(0.10, 0.77, active)
    optical = ((1.0 - slow) * branch + slow * cellular) * (0.035 + 0.965 * clear)
    optical *= 0.70 + 0.35 * inflow
    alpha = 1.0 - np.exp(-optical)
    top = 15.0 * gaussian_filter(alpha ** 0.79, 1.05, mode='nearest')
    dz, dx = np.gradient(top, KM * WIDE / W, KM * WIDE / W)
    den = np.sqrt(1.0 + dx * dx + dz * dz)
    encoded = np.stack((0.5 - 0.5 * dx / den, 0.5 - 0.5 * dz / den, alpha), axis=-1)
    # A lossless envelope holds broad relief; rendering resolves the edges from a native photographic field.
    picture = Image.fromarray(np.uint8(np.rint(255.0 * encoded))).resize((2048, 1152), Image.Resampling.LANCZOS)
    packed = np.asarray(picture, dtype='f')
    for channel, quantum in enumerate((4.0, 4.0, 2.0)):
        packed[..., channel] = np.minimum(256.0 - quantum, quantum * np.rint(packed[..., channel] / quantum))
    coastal = sea_wind(assets / 'land', slow)
    # Both pads carry the same data edge through the mips, and the two fields use only one sampler on the land transition.
    atlas = np.zeros((2048, 2048, 3), dtype=np.uint8)
    atlas[:1152] = packed
    atlas[1152:1184] = atlas[1151]
    atlas[1184:1200, :SHORE_W] = coastal[:1]
    atlas[1200:1920, :SHORE_W] = coastal
    atlas[1920:, :SHORE_W] = coastal[-1:]
    atlas[1184:, SHORE_W:SHORE_W + 32] = atlas[1184:, SHORE_W - 1:SHORE_W]
    Image.fromarray(atlas).save(output, lossless=True, quality=100, method=6)
    print(output, output.stat().st_size, 'alpha quantiles', np.quantile(alpha, [.2, .4, .6, .8, .9, .95, .99]))


if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    cli.add_argument('--output', type=Path, default=Path('public/assets/reveal/sky/trade-deck.webp'))
    bake(Path.cwd(), cli.parse_args().output)
