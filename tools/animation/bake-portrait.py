"""Bake a looping 48px portrait from still artwork. Optional offline tool, never imported by the game."""

import argparse
import hashlib
import json
import math
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.cluster.vq import kmeans2
from scipy.interpolate import RBFInterpolator
from scipy.ndimage import gaussian_filter, map_coordinates
from scipy.spatial import cKDTree

N, FRAME_MS, LO, HI = 128, 60, 48, 192
coord = (np.arange(HI) + 0.5) * LO / HI
y, x = np.meshgrid(coord, coord, indexing="ij")
points = np.column_stack((x.ravel(), y.ravel()))


def smooth(a, b, t):
    t = np.clip((t - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def tone(crop):
    img = np.asarray(crop, dtype=np.float32) / 255
    color = gaussian_filter(img[:, :, :3], (0.7, 0.7, 0))
    light = color @ np.array([0.26, 0.57, 0.17], dtype=np.float32)
    light = light[:, :, None]
    color = (
        0.44
        + (np.clip(light + 1.1 * (color - light), 0, 1) ** 0.86 - 0.44) * 1.065
        + np.maximum(0, 0.28 - light) * np.array([0.012, 0.025, 0.063])
    )
    alpha = img[:, :, 3:4]
    return np.concatenate((np.clip(color, 0, 1) * alpha, alpha), axis=2).astype(np.float32)


def fields(center, staff):
    cx, cy, jaw, shoulder = center
    # Each point supplies both a breath displacement and an independent head-tilt displacement.
    xy, inhale, tilt = [], [], []

    def pin(px, py, dx=0, dy=0, ux=0, uy=0):
        xy.append((px, py))
        inhale.append((dx, dy))
        tilt.append((ux, uy))

    for px in (-12, 12, 36, 60):
        pin(px, 51)
    for px in (-10, 58):
        pin(px, 2)
        pin(px, 30)
    for ox, oy in [(-7, -10), (7, -10), (-7, 1), (7, 1), (0, 9), (0, -2)]:
        # A small coherent head rotation about the neck; facial proportions track the rotation.
        pin(cx + ox, cy + oy, 0.06, -0.48, -(cy + oy - jaw) * 0.022, ox * 0.022)
    pin(cx, jaw + 1, 0.02, -0.45, 0.00, 0)
    pin(cx, shoulder + 4, 0.06, -0.78, 0.02, 0.08)
    pin(cx - 12, shoulder + 1, -0.42, -1.15, 0.00, -0.11)
    pin(cx + 12, shoulder + 2, 0.40, -0.98, 0.00, 0.13)
    pin(4, shoulder + 5, -0.24, -0.58)
    pin(45, shoulder + 4, 0.35, -0.64)
    if staff is not None:
        for py in (9, 20, 31, 44):
            pin(staff, py, -0.09, -0.06, -0.08, 0.04)
    modes = np.hstack((inhale, tilt))
    warp = RBFInterpolator(xy, modes, kernel="thin_plate_spline", smoothing=0.32)(points).reshape(
        HI, HI, 2, 2
    )
    return warp[:, :, 0, :], warp[:, :, 1, :]


def blink_surface(tex, eyes):
    h, w, _ = tex.shape
    ys, xs = np.meshgrid((np.arange(h) + 0.5) * LO / h, (np.arange(w) + 0.5) * LO / w, indexing="ij")
    result = tex.copy()
    for cx, cy in eyes:
        dx, dy = xs - cx, ys - cy
        spread_x = np.exp(-((dx / 1.85) ** 4))
        spread_y = np.exp(-((dy / 0.84) ** 4))
        blend = (spread_x * spread_y * 0.92)[:, :, None]
        cheek_y = np.clip(np.round(np.arange(h) + h * 1.48 / LO).astype(int), 0, h - 1)
        eyelid = 0.83 * tex[cheek_y] + 0.17 * tex
        result = result * (1 - blend) + eyelid * blend
    return result.astype(np.float32)


def breath_strength(t, phase):
    t = math.tau * (2 * t + phase)
    a = 0.5 - 0.47 * math.cos(t) - 0.03 * math.cos(2 * t)
    return a


def blink_strength(t, when):
    q = t - when
    return float(smooth(-0.12, -0.012, q) * (1 - smooth(0.026, 0.164, q)))


def sample(texture, closed, blink, coordinates):
    warped = np.array(
        [map_coordinates(texture[:, :, j], coordinates, order=1, mode="nearest") for j in range(4)]
    )
    if blink > 0.005:
        other = np.array(
            [map_coordinates(closed[:, :, j], coordinates, order=1, mode="nearest") for j in range(3)]
        )
        warped[:3] += (other - warped[:3]) * blink
    grid = warped.transpose(1, 2, 0).reshape(LO, 4, LO, 4, 4).mean(axis=(1, 3))
    alpha = grid[:, :, 3:4]
    rgb = grid[:, :, :3] / np.maximum(alpha, 0.001)
    # Preserve broad pixel clusters. A modest amount of sharpening stays on the fixed 48-grid.
    softened = gaussian_filter(rgb, (0.62, 0.62, 0))
    full = (alpha[:, :, 0] > 0.995) & (gaussian_filter(alpha[:, :, 0], 0.62) > 0.996)
    rgb[full] += 0.28 * (rgb[full] - softened[full])
    return np.uint8(np.clip(rgb, 0, 1) * 255 + 0.5), alpha[:, :, 0]


def perceptual(x):
    x = np.asarray(x) / 255.0
    x = np.where(x <= 0.04045, x / 12.92, ((x + 0.055) / 1.055) ** 2.4)
    lms = x @ np.array(
        [[0.412221, 0.211903, 0.088302], [0.536333, 0.680700, 0.281719], [0.051446, 0.107397, 0.629979]]
    )
    return (
        np.cbrt(lms)
        @ np.array(
            [
                [0.210454, 1.977998, 0.025904],
                [0.793618, -2.428592, 0.782772],
                [-0.004072, 0.450594, -0.808676],
            ]
        )
        * np.array([1, 1.16, 1.16])
    )


def round_frames(samples, index):
    entries = np.concatenate([rgb[alpha > 0.9] for rgb, alpha in samples[::4]], axis=0)
    rng = np.random.default_rng(166 + index)
    entries = entries[rng.choice(len(entries), min(18000, len(entries)), replace=False)]
    space = perceptual(entries)
    centers, _ = kmeans2(space, 36, iter=23, minit="++", seed=2026 + index)
    colors = entries[cKDTree(space).query(centers)[1]]
    anchors = perceptual(colors)
    tree = cKDTree(anchors)
    targets = []
    for rgb, alpha in samples:
        ideal = perceptual(rgb)
        error, idx = tree.query(ideal)
        targets.append((ideal, error, idx, alpha))
    state = targets[-1][2]
    shape = targets[-1][3] > 0.5
    frames = []
    for k in range(-N, N):
        lab, error, nearest, a = targets[k % N]
        old_error = np.linalg.norm(anchors[state] - lab, axis=2)
        # A small hysteresis band prevents pixels near palette/alpha thresholds from chattering.
        state = np.where(old_error > error + 0.0075, nearest, state)
        shape = a > np.where(shape, 0.445, 0.555)
        if k >= 0:
            im = np.zeros((LO, LO, 4), np.uint8)
            im[shape, :3] = colors[state[shape]]
            im[shape, 3] = 255
            frames.append(Image.fromarray(im))
    return frames


def encode(path, frames, method=4):
    frames[0].save(
        path,
        format="WEBP",
        save_all=True,
        append_images=frames[1:],
        duration=FRAME_MS,
        loop=0,
        lossless=True,
        method=method,
    )
    with Image.open(path) as check:
        elapsed = 0
        assert check.is_animated and check.info["loop"] == 0
        for i in range(check.n_frames):
            check.seek(i)
            check.load()
            elapsed += check.info["duration"]
            assert check.size == frames[0].size
        assert elapsed == N * FRAME_MS


def motion_samples(art, hero):
    left, top, size = hero["crop"]
    if size <= 0 or not (0 <= left <= art.width - size and 0 <= top <= art.height - size):
        raise ValueError(f"Crop outside source image for {hero['id']}")
    phase, blink = hero["phase"], hero["blink_seconds"]
    density = size / LO
    texture = tone(art.crop((left, top, left + size, top + size)))
    closed = blink_surface(texture, hero["eyes"])
    inhale, tilt = fields(hero["center"], hero.get("staff_x"))
    frames = []
    for k in range(N):
        progress = k / N
        breath = breath_strength(progress, phase)
        nod = 0.67 * math.sin(math.tau * (2 * progress + phase - 0.18)) + 0.33 * math.sin(
            math.tau * (progress + phase + 0.16)
        )
        shift = inhale * breath + tilt * nod
        map_xy = (
            np.moveaxis(np.stack((y - shift[:, :, 1], x - shift[:, :, 0]), axis=-1), 2, 0) * density - 0.5
        )
        frames.append(sample(texture, closed, blink_strength(k * FRAME_MS / 1000, blink), map_xy))
    return frames


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--source", required=True, type=Path, help="original RGBA artwork")
    parser.add_argument("--config", type=Path, default=Path(__file__).with_name("portrait-v3.json"))
    parser.add_argument("--out", required=True, type=Path, help="output directory for <hero-id>.webp")
    parser.add_argument("--hero", help="only bake this id (same palette seed as a full run)")
    args = parser.parse_args()
    config = json.loads(args.config.read_text(encoding="utf-8"))
    if (
        config.get("source_sha256")
        and hashlib.sha256(args.source.read_bytes()).hexdigest() != config["source_sha256"]
    ):
        parser.error("source does not match the artwork for this config; use --config for a different source")
    heroes = [h for h in config["heroes"] if not args.hero or h["id"] == args.hero]
    if not heroes:
        parser.error("no matching heroes in config")
    with Image.open(args.source) as image:
        art = image.convert("RGBA")
    args.out.mkdir(parents=True, exist_ok=True)
    for hero in heroes:
        key = hero["id"]
        if not key or any(c not in "abcdefghijklmnopqrstuvwxyz0123456789-_" for c in key):
            parser.error(f"invalid hero id: {key}")
        frames = round_frames(motion_samples(art, hero), hero["seed_index"])
        path = args.out / (key + ".webp")
        encode(path, frames)
        print(f"{path}: {path.stat().st_size} bytes", flush=True)


if __name__ == "__main__":
    main()
