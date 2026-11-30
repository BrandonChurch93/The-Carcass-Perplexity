#!/usr/bin/env python3
"""Infer a submerged crater profile from the locked shore and sediment evidence.

Run with numpy, SciPy, Pillow. Reads lakebed.png without changing that asset.
R stores sqrt(depth / 42), G sand fraction and B bed roughness.
"""
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, zoom

ROOT = Path(__file__).resolve().parents[4]
LAND = ROOT / "public/assets/reveal/land"
KM_PER_PIXEL = 293.34 * 0.8566 / 2048
bed = np.asarray(Image.open(LAND / "lakebed.png").convert("RGB"), dtype=np.float32) / 255
shore, silt, delta = np.moveaxis(bed, 2, 0)
wet = shore < 0.5
distance = np.maximum(0.0, gaussian_filter(distance_transform_edt(wet), 1.7) - 0.35) * KM_PER_PIXEL
# Coarser shore distance gives the enclosing slope; retain the fine distance only at the lip.
enclosure = gaussian_filter(distance, 21.0)
plume = gaussian_filter(silt * wet, 9.0)
bars = gaussian_filter(delta, 5.0)
width = np.clip(0.85 + 8.6 * plume + 5.8 * bars, 0.8, 8.0)
rng = np.random.default_rng(719)
low = zoom(rng.uniform(-1, 1, (32, 57)).astype(np.float32), (wet.shape[0] / 32, wet.shape[1] / 57), order=3)
high = zoom(rng.uniform(-1, 1, (112, 199)).astype(np.float32), (wet.shape[0] / 112, wet.shape[1] / 199), order=3)
distance = np.maximum(0.0, distance * (1.0 + 0.23 * low + 0.09 * high))
drop = 1.0 - np.exp(-distance / width)
# The shallow shelf can carry sediment beyond the near-bank slope. The floor falls away independently.
depth = (2.3 * drop + 39.7 * (1.0 - np.exp(-((0.56 * distance + 0.44 * enclosure) / (5.2 + 0.75 * width)) ** 1.65))) * wet
sand = np.clip(0.09 + 1.15 * silt + 0.44 * bars + 0.12 * high, 0.0, 1.0)
rough = np.clip(0.52 + 0.21 * high + 0.12 * low - 0.32 * plume, 0.0, 1.0)
out = np.stack((np.sqrt(depth / 42), sand, rough), axis=2)
pic = Image.fromarray(np.round(np.clip(out, 0, 1) * 255).astype(np.uint8))
pic = pic.resize((1536, 864), Image.Resampling.LANCZOS)
path = LAND / "bathymetry.jpg"
pic.save(path, quality=92, subsampling=0, optimize=True)
print(f"{path.name}: {path.stat().st_size:,} bytes")
