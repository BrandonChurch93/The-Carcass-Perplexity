# Bakes the one sheet of the rock rise the first camera leaves: its relief, its lean and how closed every spot of it is.
# Run: python3 assets-src/marsh/mat/make-rise.py
# Writes public/assets/marsh/mat/rise-nh.jpg (red and green: the surface's own normal along the sheet's x and y, 0.5 is level; blue: the
# height, 0.5 is the smooth rise, the whole of blue is SPAN metres) and public/assets/marsh/mat/rise-m.jpg (red: how open a spot is to the sky;
# green: where red water gathers and dries, the clefts and the feet of ledges; blue: where salt has dried, proud and level).
# The sheet does not repeat. It lies on the fine patch of the rock (ROCK in src/places/marsh/land/field.ts): SU metres along the first
# camera's heading by SV metres across. Every number comes from the seed, so a second run writes the same files.
import numpy as np
from PIL import Image

W, H = 2048, 1536
SU, SV = 21.5, 16.0
SPAN = 1.8
TEXEL = SU / W
rng = np.random.default_rng(5725)


def smooth(lo, hi, x):
    t = np.clip((x - lo) / (hi - lo), 0, 1)
    return t * t * (3 - 2 * t)


FU = np.fft.fftfreq(W, d=TEXEL)[None, :]
FV = np.fft.fftfreq(H, d=SV / H)[:, None]
F2 = (FU * FU + FV * FV).astype(np.float32)


def noise(along, across=None):
    across = along if across is None else across
    white = rng.standard_normal((H, W)).astype(np.float32)
    kernel = np.exp(-(FU * (along * 1.2)) ** 2 - (FV * (across * 1.2)) ** 2)
    out = np.fft.ifft2(np.fft.fft2(white) * kernel).real.astype(np.float32)
    return (out - out.mean()) / out.std()


def blur(a, metres):
    return np.fft.ifft2(np.fft.fft2(a) * np.exp(-F2 * (metres * 1.2) ** 2)).real.astype(np.float32)


u = ((np.arange(W) + 0.5) / W - 0.5) * SU
v = ((np.arange(H) + 0.5) / H - 0.5) * SV
U, V = np.meshgrid(u.astype(np.float32), v.astype(np.float32))


def crown_relief():
    # The wave-start joint layout returns on the dry crown. The old uniform
    # bench quantization is replaced by short lips on the joints themselves.
    crown_rng = np.random.default_rng(5725)

    def crown_noise(metres):
        white = crown_rng.standard_normal((H, W)).astype(np.float32)
        out = np.fft.ifft2(np.fft.fft2(white) * np.exp(-F2 * (metres * 1.2) ** 2)).real.astype(np.float32)
        return (out - out.mean()) / out.std()

    def ridge(metres):
        return 1 - np.abs(np.tanh(crown_noise(metres) * 0.9))

    size = 2.9
    wu = U + 0.75 * crown_noise(2.2) + 0.12 * crown_noise(0.4)
    wv = V + 0.75 * crown_noise(2.2) + 0.12 * crown_noise(0.4)
    ci, cj = np.floor(wu / size).astype(np.int32), np.floor(wv / size).astype(np.int32)
    table = crown_rng.random((64, 64, 5)).astype(np.float32)
    d1 = np.full((H, W), 1e9, np.float32)
    d2 = np.full((H, W), 1e9, np.float32)
    c1 = np.zeros((H, W, 5), np.float32)
    c2 = np.zeros((H, W, 5), np.float32)
    for dj in (-1, 0, 1):
        for di in (-1, 0, 1):
            t = table[(cj + dj) % 64, (ci + di) % 64]
            cx = (ci + di + 0.12 + 0.76 * t[..., 0]) * size
            cy = (cj + dj + 0.12 + 0.76 * t[..., 1]) * size
            dist = (wu - cx) ** 2 + (wv - cy) ** 2
            cell = np.stack([cx, cy, t[..., 2], t[..., 3], t[..., 4]], axis=-1)
            first = dist < d1
            second = (~first) & (dist < d2)
            d2 = np.where(first, d1, np.where(second, dist, d2))
            c2 = np.where(first[..., None], c1, np.where(second[..., None], cell, c2))
            d1 = np.where(first, dist, d1)
            c1 = np.where(first[..., None], cell, c1)
    edge = (d2 - d1) / (2 * np.maximum(1e-3, np.hypot(c2[..., 0] - c1[..., 0], c2[..., 1] - c1[..., 1])))

    def body(c):
        return 0.55 * (c[..., 2] - 0.5) + 0.22 * (c[..., 3] - 0.5) * (wu - c[..., 0]) + 0.22 * (c[..., 4] - 0.5) * (wv - c[..., 1])

    own = body(c1)
    form = own + (body(c2) - own) * 0.5 * smooth(0.3, 0.0, edge)
    form -= 0.3 * (1 - smooth(0.0, 1.0, edge)) ** 2 + 0.2 * smooth(0.11, 0.0, edge)
    form += 0.16 * (ridge(1.3) - 0.5) + 0.07 * (ridge(0.42) - 0.5)
    # The joint shoulder retains a fractured rim, without a phase repeated at every height.
    wob = crown_noise(3.0)
    patches = crown_noise(0.5)
    # Keep the following fine-grain draws aligned with the original seed stream.
    crown_rng.random(64)
    form += 0.092 * smooth(0.09, 0.19, edge) * smooth(0.55, 0.27, edge) * smooth(-0.4, 1.3, patches + 0.26 * wob)
    form += 0.034 * (ridge(0.14) - 0.5) + 0.014 * (ridge(0.05) - 0.5)
    form -= 0.05 * smooth(1.1, 2.1, crown_noise(0.16)) + 0.02 * smooth(1.0, 1.8, crown_noise(0.06))
    form += 0.004 * crown_noise(0.022)
    return form - float(np.median(form))


# Sample the smooth rise in the same local datum as the mesh. The beds cut that
# slope at their own dip, rather than following a bedded texture across it.
d = U + 9.25
l = V - 8.5
r = ((d + 6 + 0.32 * l) / 13) ** 2 + ((l + 12.6) / 19) ** 2
r += np.where(l < -1.5, 0.07 * np.sin(l * 1.3 + d * 0.5) + 0.05 * np.sin(l * 2.9 - d * 1.7), 0)
s = smooth(0.74, 1.08, r)
base = 0.8 * ((6.9 + 0.5 * np.sin(d * 0.45 + 1) * np.cos(l * 0.38) + 0.28 * np.sin(d * 1.1 + l * 0.9)) * (1 - s) - 0.6 * s)
r = ((d - 9) / 7.5) ** 2 + ((l + 7.5) / 6) ** 2
base = np.maximum(base, 2.9 * (1 - smooth(0.15, 1.05, r)) - 0.5 * smooth(0.6, 1.05, r))

# Open splays end in the faces of the beds. The fault displaces both the rock
# and its bedding datum, without putting a perimeter trench round each block.
throw = np.zeros_like(U)
fissure = np.zeros_like(U)
for at, shear, along, depth, phase in [(-4.2, 0.31, -2.8, 0.20, 1), (0.9, -0.44, 3.0, -0.26, 2), (4.8, 0.15, -3.2, 0.18, 3), (7.3, -0.64, 0.2, -0.11, 4)]:
    arc = U - (at + shear * V + 0.46 * np.sin(V * 0.31 + phase) + 0.09 * np.sin(V * 1.9 - phase))
    reach = smooth(6.8, 1.3, np.abs(V - along))
    throw += depth * reach * (2 * smooth(-0.11, 0.13, arc) - 1) * np.exp(-(arc / 1.9) ** 2)
    fissure = np.maximum(fissure, reach * smooth(0.13 + 0.05 * np.sin(V * 1.6 + phase), 0.015, np.abs(arc)))

datum = base + 0.055 * d - 0.034 * l + 0.072 * noise(2.7, 1.5) + 0.017 * noise(0.53, 0.32) + throw
toe = smooth(-10.0, -6.3, l) * smooth(3.8, 1.1, base)
datum += (0.075 + 0.34 * toe) * noise(1.7, 0.68) * smooth(0.25, 1.6, base)
horizons = np.array([-2.1, -1.31, -0.78, -0.28, 0.13, 0.47, 0.91, 1.18, 1.57, 1.84, 2.35, 2.71, 3.25, 3.57, 4.09, 4.35, 4.79, 5.2, 5.7, 6.26, 7.08, 8.2], dtype=np.float32)
bed = np.clip(np.searchsorted(horizons, datum, side='right') - 1, 0, len(horizons) - 2)
width = horizons[bed + 1] - horizons[bed]
phase = np.clip((datum - horizons[bed]) / width, 0, 1)
weather = noise(0.52, 1.9)
competence = rng.uniform(0.65, 1, size=len(horizons)).astype(np.float32)[bed]
ledge = (smooth(0.36 - 0.055 * weather, 0.65 + 0.042 * weather, phase) - phase) * width
eroded = smooth(-0.62, 0.89, 0.82 * noise(0.75, 1.25) + 0.27 * weather)
# Across the exposed toe those bedding planes have partly gone. Keep the
# large fall of the bed, but truncate its small continuous ridges in patches.
toeBreak = smooth(-12.1, -5.6, l) * smooth(4.85, 2.08, base) * smooth(0.23, 0.69, base) * smooth(3.8, 7.5, d)
intact = 1 - toeBreak * (0.76 + 0.22 * smooth(0.20, 0.67, eroded))
h = ledge * (0.38 + 0.58 * competence) * (0.35 + 0.65 * eroded) * (1 - 0.52 * toe) * intact
h += 0.74 * throw * (1 - 0.65 * toeBreak) - 0.12 * fissure * (1 - 0.74 * toeBreak)

# Angular spalls occupy intersections of two families of fractures. Their
# extent is bounded by the eroded beds, not by a texture tile or a cell edge.
a = noise(0.21, 0.63) + 0.3 * noise(0.51, 0.27)
b = noise(0.52, 0.23) - 0.22 * noise(0.14, 0.32)
spall = smooth(-0.5, 1.05, np.minimum(a, b)) * (0.45 + 0.55 * eroded)
h += (0.095 + 0.105 * toe * (1 - 0.59 * toeBreak)) * spall + 0.041 * np.tanh(noise(0.91, 1.58)) + 0.029 * np.tanh(noise(0.32, 0.61))
h += 0.011 * np.tanh(noise(0.075, 0.17)) + 0.0042 * np.tanh(noise(0.031, 0.045))

# A separate substream keeps the large beds and fine grains fixed while we
# place local breaks. These are solid wedges and shallow recesses measured in
# metres, big enough for several vertices on the 5 cm grid.
breaks = np.zeros_like(h)
pits = np.zeros_like(h)
chip_rng = np.random.default_rng(np.random.SeedSequence([5725, 4]))
pitch = 0.40
for z in np.arange(-SV / 2 + 0.16, SV / 2, pitch):
    for x in np.arange(-SU / 2 + 0.16, SU / 2, pitch):
        cx, cz = chip_rng.uniform(-0.18, 0.18, 2) + (x, z)
        i = int((cx + SU / 2) / TEXEL)
        j = int((cz + SV / 2) / (SV / H))
        if not (0 <= i < W and 0 <= j < H) or base[j, i] < 0.34:
            continue
        roll = chip_rng.random()
        pocket = toeBreak[j, i]
        grey = eroded[j, i]
        scatter = 0.17 + 0.18 * pocket + 0.14 * grey
        if roll > scatter:
            continue
        is_pit = roll < scatter * 0.24
        angle = chip_rng.uniform(0, np.pi)
        long = chip_rng.uniform(0.103, 0.275) * (0.89 if is_pit else 1.0)
        wide = long * chip_rng.uniform(0.49, 0.98)
        cut = chip_rng.uniform(0.66, 0.94)
        pad = int(np.ceil(long * 1.72 / TEXEL)) + 2
        jj = slice(max(0, j - pad), min(H, j + pad + 1))
        ii = slice(max(0, i - pad), min(W, i + pad + 1))
        du, dv = U[jj, ii] - cx, V[jj, ii] - cz
        qx = (du * np.cos(angle) + dv * np.sin(angle)) / long
        qz = (-du * np.sin(angle) + dv * np.cos(angle)) / wide
        p = np.maximum.reduce((np.abs(qx + 0.18 * qz), 0.73 * np.abs(qz) + 0.29 * np.abs(qx),
                               np.abs(0.59 * qx - cut * qz)))
        p += 0.21 * (eroded[jj, ii] - grey)
        place = smooth(0.29, 0.83, base[jj, ii]) * (0.23 + 0.77 * toeBreak[jj, ii])
        if is_pit:
            dent = (1 - smooth(0.16, 1.15, p)) * place * chip_rng.uniform(0.045, 0.109)
            pits[jj, ii] = np.maximum(pits[jj, ii], dent)
        else:
            flank = chip_rng.uniform(-0.29, 0.29)
            scarp = 1 - smooth(chip_rng.uniform(0.35, 0.69), 1.09, p)
            chunk = scarp * (0.88 + flank * qx - 0.13 * qz) * place * chip_rng.uniform(0.055, 0.166)
            breaks[jj, ii] = np.maximum(breaks[jj, ii], chunk)
h += breaks - pits

# It dies out toward the sheet's rim, where the plain ground takes over.
rim = np.minimum(np.minimum(U + SU / 2, SU / 2 - U), np.minimum(V + SV / 2, SV / 2 - V))
crown = smooth(0.60, 1.30, base) * smooth(0.35, 1.65, rim)
h += (crown_relief() - h) * crown
h *= smooth(0.1, 1.4, rim)
h = np.clip(h, -0.49 * SPAN, 0.49 * SPAN)

gy, gx = np.gradient(h, SV / H, TEXEL)
ln = np.sqrt(gx * gx + gy * gy + 1)
nu = -gx / ln
nv = -gy / ln

# How open to the sky: for sixteen ways round, the highest thing seen within a metre and a half hides its share of the sky.
soft = blur(h, 0.02)
shut = np.zeros((H, W), np.float32)
WAYS = 16
for a in range(WAYS):
    ang = (a + 0.5) / WAYS * 2 * np.pi
    top = np.zeros((H, W), np.float32)
    for r in (3, 5, 8, 12, 18, 27, 40, 62, 95, 145):
        du = int(round(np.cos(ang) * r))
        dv = int(round(np.sin(ang) * r))
        rise = (np.roll(soft, (-dv, -du), axis=(0, 1)) - soft) / (np.hypot(du, dv) * TEXEL)
        top = np.maximum(top, rise)
    shut += top / np.sqrt(1 + top * top)
openness = np.clip(1 - shut / WAYS, 0, 1) ** 1.3

# Red water runs to what is low among its neighbours and dries there; salt dries on what is proud, level and open.
low = blur(h, 0.3) - h
lower = blur(h, 0.09) - h
gather = smooth(0.016, 0.12, low + 0.6 * lower + 0.045 * fissure * intact + 0.018 * noise(0.67, 1.5))
gather *= 0.55 + 0.45 * smooth(-0.6, 0.6, noise(1.6))
gather = np.maximum(gather, smooth(0.70, 0.44, openness) * (0.45 + 0.42 * fissure))
gather = np.maximum(gather, crown * smooth(0.61, 0.24, openness) * 0.88)
sy, sx = np.gradient(blur(h, 0.05), SV / H, TEXEL)
level = 1 / np.sqrt(sx * sx + sy * sy + 1)
salt = smooth(-0.02, 0.05, -low + 0.017 * noise(0.34, 0.7)) * smooth(0.69, 0.91, level) * smooth(0.61, 0.86, openness)
stoneGrain = 0.45 * weather + 0.5 * noise(0.16, 0.31) + 0.28 * noise(0.04, 0.07)
salt *= smooth(-0.29, 0.75, stoneGrain) * (1 - 0.82 * fissure * intact)
# Powder settles in some small hollows, away from the brine-soaked foot.
settled = smooth(0.023, 0.076, pits + 0.33 * low) * smooth(0.53, 1.1, base)
salt = np.maximum(salt, 0.51 * settled * smooth(-0.09, 0.64, stoneGrain) * smooth(0.43, 0.83, level))


def save(name, r, g, b, size, quality):
    # (The engine reads a picture bottom row first: the rows are written so that up the sheet is across the patch.)
    a = np.stack([r, g, b], axis=-1)[::-1]
    Image.fromarray(np.clip(a * 255 + 0.5, 0, 255).astype(np.uint8), 'RGB').resize(size, Image.LANCZOS).save(f'public/assets/marsh/mat/{name}', quality=quality, subsampling=0)


save('rise-nh.jpg', nu * 0.5 + 0.5, nv * 0.5 + 0.5, h / SPAN + 0.5, (W, H), 86)
save('rise-m.jpg', openness, gather, salt, (W // 2, H // 2), 88)
print('height', float(h.min()), float(h.max()), 'open', float(openness.mean()), 'gather', float(gather.mean()), 'salt', float(salt.mean()))
