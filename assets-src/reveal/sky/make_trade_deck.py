"""Bake a wind-stretched optical depth and top slope field from the Reveal cloud materials."""

import argparse
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates


X0, Z0, WIDE, TALL = -3000.0, -2600.0, 12000.0, 6750.0
KM = 0.8566
W, H = 3200, 1800


def smooth(a, b, v):
    t = np.clip((v - a) / (b - a), 0.0, 1.0)
    return t * t * (3.0 - 2.0 * t)


def bake(root, output):
    mat = root / 'public/assets/reveal/mat'
    z, x = np.ogrid[:H, :W]
    x = ((X0 - 2976.0 + WIDE * (x + 0.5) / W) * KM).astype('f')
    z = ((Z0 - 1674.0 + TALL * (z + 0.5) / H) * KM).astype('f')
    # One curved synoptic flow, with no coordinate seam in view. The same field is read for shadow and visible cloud.
    a = 0.94 * x - 0.342 * z + 61.0 * np.sin(z / 410.0 - 0.4) + 17.0 * np.sin(x / 165.0 + z / 254.0)
    b = 0.342 * x + 0.94 * z + 143.0 * np.sin(a / 750.0 + 0.55) + 55.0 * np.sin(a / 333.0 + z / 750.0) + 31.0 * np.sin(a / 158.0 - z / 335.0)

    def photo(name, u, v):
        luminance = np.asarray(Image.open(mat / name).convert('L'), dtype='f') / 255.0
        height, width = luminance.shape
        return map_coordinates(luminance, [v * height - 0.5, u * width - 0.5], order=1, mode='grid-wrap')

    stroke = photo('streaks.jpg', a / 1260.0 + 0.30, b / 595.0 + 0.54)
    crossing = photo('streaks.jpg', (0.98 * a + 0.16 * b) / 642.0 + 0.70, (b - 0.08 * a) / 360.0 + 0.49)
    ribbon = photo('veil.jpg', (a - 0.14 * b) / 1940.0 + 0.18, b / 850.0 + 0.84)
    knot = photo('popcorn.jpg', (-0.35 * a + 0.94 * b) / 810.0 + 0.23, (0.94 * a + 0.35 * b) / 780.0 + 0.52)
    lane = gaussian_filter(stroke, 6.0, mode='nearest')
    wide = gaussian_filter(ribbon, 14.0, mode='nearest')
    air_mass = photo('veil.jpg', x / 5430.0 + z / 5730.0 + 0.45, z / 4640.0 + 0.67 + np.zeros_like(x))
    air_mass = gaussian_filter(air_mass, 31.0, mode='nearest')
    gathering = smooth(0.21, 0.43, 0.57 * lane + 0.43 * wide)
    front = smooth(0.25, 0.47, wide) * smooth(0.33, 0.48, lane)
    # Coherent banks have a broad body. Wisps detach from the body rather than dotting every lane with separate spheres.
    filaments = np.maximum(0.62 * stroke + 0.38 * crossing - 0.27, 0.0)
    veil = np.maximum(ribbon - 0.21, 0.0)
    bank = 0.61 * lane + 0.25 * stroke + 0.14 * knot
    optical = filaments ** 1.66 * (2.1 + 2.8 * gathering) + 0.48 * veil ** 1.3
    optical *= 0.19 + 1.06 * smooth(0.21, 0.45, air_mass)
    optical += np.maximum(bank - 0.25, 0.0) * front * smooth(0.25, 0.43, air_mass) * 6.8
    alpha = 1.0 - np.exp(-optical)
    top = 13.0 * gaussian_filter(alpha ** 0.8, 0.86, mode='nearest')
    dz, dx = np.gradient(top, KM * WIDE / W, KM * WIDE / W)
    den = np.sqrt(1.0 + dx * dx + dz * dz)
    encoded = np.stack((0.5 - 0.5 * dx / den, 0.5 - 0.5 * dz / den, alpha), axis=-1)
    Image.fromarray(np.uint8(np.rint(255.0 * encoded))).save(output, quality=86, subsampling=0, optimize=True)
    print(output, output.stat().st_size, 'alpha quantiles', np.quantile(alpha, [.2, .4, .6, .8, .9, .95, .99]))


if __name__ == '__main__':
    cli = argparse.ArgumentParser()
    cli.add_argument('--output', type=Path, default=Path('public/assets/reveal/sky/trade-deck.jpg'))
    bake(Path.cwd(), cli.parse_args().output)
