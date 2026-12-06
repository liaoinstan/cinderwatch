"""Rebuild the five approved pixel portraits from the archived artwork."""

import argparse
import hashlib
import json
import math
import runpy
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.ndimage import distance_transform_edt, gaussian_filter, map_coordinates, maximum_filter
from scipy.spatial import cKDTree

TOOL_DIR = Path(__file__).resolve().parent
SOURCE = TOOL_DIR / "hero-lineup-new-archer.png"
PROFILE = TOOL_DIR / "portrait-v3.json"
b = runpy.run_path(str(TOOL_DIR / "bake-portrait.py"))
n, ms, lo = b["N"], b["FRAME_MS"], b["LO"]
x, y = b["x"], b["y"]
smooth = b["smooth"]


# All coordinates refer to the cropped 48px view. Feature anchors, not whole-image offsets.
# Face center x/y; neck pivot; head radii; facing direction; stagger (seconds).
params = [
    (23.6, 22.4, 23.3, 34.7, 9.4, 16.0, -1, 0.20), (25.3, 22.9, 25.1, 36.6, 10.3, 15.8, 1, 0.04),
    (24.6, 24.2, 24.2, 36.7, 9.7, 15.0, -1, 0.36), (23.4, 16.4, 23.6, 29.8, 9.0, 12.1, 1, 0.46),
    (25.7, 21.9, 25.5, 34.8, 10.2, 15.5, -1, 0.09),
]
# Silhouette of the bone staff, excluding the open space around its crystal.
polys = {
    2: [
        [
            (3.7, 48), (4.75, 39.25), (4.7, 37.2), (5.35, 35.9), (4.75, 32), (4.25, 28.9), (4.5, 24.15),
            (5.65, 19.75), (6.65, 14.9), (7.1, 12.0), (7.9, 11.55), (7.6, 10.7), (9.5, 6.7), (10.8, 4.0),
            (10.8, 3.15), (11.8, 2.45), (12.8, 2.5), (14.2, 1.65), (15.55, 1.98), (16.8, 2.85), (17.1, 4.1),
            (16.5, 6.28), (16.3, 8.1), (15.45, 9.1), (14.65, 8.9), (14.5, 8.0), (14.65, 12.0), (15.2, 14.4),
            (14.0, 16.5), (11.45, 19.75), (10.65, 19.7), (10.62, 16.1), (10.15, 13.9), (9.55, 18.0),
            (9.6, 23.75), (10.9, 23.1), (12.0, 21.3), (12.12, 24.15), (11.0, 26.25), (10.7, 30.5),
            (9.85, 32.85), (9.02, 36.35), (9.05, 38.25), (8.6, 39.35), (7.65, 43.1), (7.0, 48),
        ]
    ]
}


def ease(t, a, b0):
    return float(smooth(a, b0, t))


def cue(t, a, b0, c, d):
    return ease(t, a, b0) * (1 - ease(t, c, d))


def staff_layers(tex, index):
    size = len(tex)
    polys_i = polys.get(index)
    if not polys_i:
        return tex, None
    hi_mask = Image.new("L", (size * 2, size * 2))
    dr = ImageDraw.Draw(hi_mask)
    for path in polys_i:
        dr.polygon([(round(px * size * 2 / 48), round(py * size * 2 / 48)) for px, py in path], fill=255)
    mask = np.asarray(hi_mask.resize((size, size), Image.Resampling.LANCZOS), np.float32) / 255
    # Keep edge pixels of thin prongs/trailing crystal highlights. Where the weapon is
    # silhouetted against empty space its alpha, not the hand guide, supplies the outline.
    yy, xx = np.mgrid[:size, :size]
    xx = (xx + 0.5) * 48 / size
    yy = (yy + 0.5) * 48 / size
    edge_samples = [
        (0, 26), (5.1, 24.9), (7.2, 20.5), (10.0, 17), (13.2, 15.25), (17.9, 13.8), (21.3, 11.6),
        (26, 12.8), (29.5, 13.0), (32.6, 12.3), (35.3, 9.2), (36.7, 5.5), (38, 2.6), (39, 1.4), (42, 0),
        (48, 0),
    ]
    by, bx = zip(*edge_samples)
    edge = np.interp(yy, by, bx)
    extent = maximum_filter(mask, size=2 * int(np.ceil(size / 48 * 1.1)) + 1)
    mask = np.maximum(mask, extent * (1 - smooth(-0.5, 0.55, xx - edge)))
    staff = tex * mask[:, :, None]
    # Do not propagate bright staff colours into the plate: find only unmasked opaque
    # cloak/hat pixels for areas known to have body behind them; otherwise backfill clear.
    hidden = maximum_filter(mask, size=2 * int(np.ceil(size / 48 * 0.65)) + 1)
    body = (hidden < 0.03) & (tex[:, :, 3] > 0.90) & (xx > edge - 0.2)
    iy, ix = distance_transform_edt(~body, return_distances=False, return_indices=True)
    under = gaussian_filter(
        tex[iy, ix, :3] / np.maximum(tex[iy, ix, 3:4], 0.001), (size / 48 * 0.35, size / 48 * 0.35, 0)
    )
    alpha = smooth(-0.22, 0.22, xx - edge)[:, :, None]
    fill = np.concatenate([under * alpha, alpha], axis=2)
    # Overwrite only the old object location, never create skin/hats in empty unmasked space.
    replace = gaussian_filter(maximum_filter(mask, size=3), 0.55)[:, :, None]
    back = tex * (1 - replace) + fill * replace
    return back, staff


def read(texture, coordinates):
    return np.stack([
        map_coordinates(texture[:, :, j], coordinates, order=1, mode="nearest", prefilter=False)
        for j in range(4)
    ], axis=-1)


def downsample(shtex):
    grid = shtex.reshape(lo, 4, lo, 4, 4).mean(axis=(1, 3))
    al = grid[:, :, 3]
    rgb = grid[:, :, :3] / np.maximum(al[:, :, None], 0.001)
    full = (al > 0.995) & (gaussian_filter(al, 0.62) > 0.996)
    rgb[full] += 0.28 * (rgb[full] - gaussian_filter(rgb, (0.62, 0.62, 0))[full])
    return np.uint8(np.clip(rgb, 0, 1) * 255 + 0.5), al


def first_motion(hero, i, gain, tex, wand, closed):
    cx, cy, nx, ny, rx, ry, sign, offset = params[i]
    # Elliptical head follows neck; turn projects nose more than cheeks, not a horizontal ripple.
    d = np.sqrt(((x - cx) / (rx * 1.08)) ** 2 + ((y - cy + 1.0) / (ry * 1.09)) ** 2)
    head = (1 - smooth(0.80, 1.48, d)) * (1 - smooth(ny - 1.5, ny + 6, y))
    relief = np.sqrt(np.maximum(0, 1 - ((x - cx) / (rx * 1.04)) ** 2 - ((y - cy) / (ry * 1.09)) ** 2))
    nose = np.exp(-(((x - cx) / 2.7) ** 2) - ((y - cy - 1.8) / 4.5) ** 2)
    depth = 2.1 + 5.8 * relief + 2.5 * nose
    inhale, tilt = b["fields"](hero["center"], None)
    phase = hero["phase"]
    blink = hero["blink_seconds"]
    scale = len(tex) / lo
    samples = []

    for k in range(n):
        t = k * ms / 1000
        tt = (t - offset) % 7.68
        glance = cue(tt, 0.20, 1.31, 1.96, 3.21) - 0.40 * cue(tt, 4.76, 5.51, 5.88, 6.88)
        a = sign * gain * glance * math.radians(13)
        roll = -sign * gain * glance * math.radians(2.4)
        breath = b["breath_strength"](k / n, phase)
        nod = 0.6 * math.sin(math.tau * (2 * k / n + phase - 0.18)) + 0.31 * math.sin(
            math.tau * (k / n + phase + 0.16)
        )
        sh = inhale * (breath * 1.15) + tilt * nod
        fx = (x - cx) * (math.cos(a) - 1) + depth * math.sin(a) - (y - ny) * math.sin(roll)
        fy = (x - nx) * math.sin(roll) + 0.58 * glance * gain
        # Body stays planted; the small lead of the shoulder supports the head turn.
        shoulder = np.exp(-(((x - (cx + sign * 10)) / 9.8) ** 2) - ((y - ny - 5) / 5.7) ** 2)
        co = (
            np.stack(
                (
                    y - sh[:, :, 1] - head * fy + 0.44 * gain * glance * shoulder,
                    x - sh[:, :, 0] - head * fx - 0.46 * gain * glance * shoulder,
                )
            )
            * scale
            - 0.5
        )
        shtex = read(tex, co)
        bl = b["blink_strength"](t, blink)
        if bl > 0.005:
            shtex[:, :, :3] += (read(closed, co)[:, :, :3] - shtex[:, :, :3]) * bl
        if wand is not None:
            # Lift, point, settle with one small recoil. A single rigid rotation about a below-frame grip.
            u = (tt - (0.24 if i == 2 else 0)) % 7.68
            tip = (
                -0.26 * cue(u, 0.45, 1.11, 1.27, 1.93)
                + cue(u, 1.18, 1.94, 2.17, 3.46)
                - 0.10 * cue(u, 3.03, 3.56, 3.63, 4.22)
            )
            dip = (1.36 if i == 1 else 1.05) * gain * tip - 0.17 * breath
            ang = math.radians((3.65 if i == 1 else 3.14) * gain) * tip
            gx, gy = (6.0, 46.8) if i == 1 else (6.5, 46.7)
            dx = x - gx
            dy = y - gy - dip
            wc = (
                np.stack(
                    (
                        gy - math.sin(ang) * dx + math.cos(ang) * dy,
                        gx + math.cos(ang) * dx + math.sin(ang) * dy,
                    )
                )
                * scale
                - 0.5
            )
            front = read(wand, wc)
            shtex = front + shtex * (1 - front[:, :, 3:4])
        samples.append(downsample(shtex))
    return samples


def mage_layers(original):
    # Trace the actual three prongs, crystal, and shaft, not a dilated silhouette of the actor.
    # Reference is a 576px crop with a 26,24 grid margin used to place the anchors.
    silhouettes = [
        [
            (112, 112), (115, 113), (104, 162), (94, 211), (87, 259), (91, 275), (89, 282), (96, 316),
            (108, 358), (118, 385), (126, 383), (154, 349), (174, 320), (185, 298), (189, 292), (199, 290),
            (220, 302), (225, 312), (215, 325), (197, 353), (178, 391), (156, 432), (146, 444), (144, 458),
            (135, 477), (122, 566), (116, 601), (81, 601), (95, 472), (96, 451), (94, 438), (84, 417),
            (75, 385), (66, 347), (57, 309), (51, 282), (49, 267), (57, 257), (66, 223), (80, 179),
            (98, 140),
        ],
        [
            (185, 300), (195, 260), (204, 218), (212, 177), (218, 128), (221, 118), (228, 115), (225, 139),
            (224, 191), (222, 239), (220, 283), (222, 300), (220, 311), (202, 310), (188, 305),
        ],
        [
            (120, 192), (125, 175), (144, 142), (166, 111), (186, 87), (190, 87), (195, 121), (201, 168),
            (207, 202), (196, 234), (183, 260), (163, 288), (146, 310), (142, 306), (137, 273), (131, 238),
        ],
        [
            (121, 386), (131, 358), (137, 335), (144, 307), (150, 309), (175, 276), (180, 267), (170, 303),
            (165, 332), (154, 350), (140, 374),
        ],
    ]
    size = len(original)
    px = (np.arange(size) + 0.5) * 48 / size
    yy, xx = np.meshgrid(px, px, indexing="ij")
    mm = Image.new("L", (size * 3, size * 3))
    pen = ImageDraw.Draw(mm)
    for outline in silhouettes:
        pen.polygon([((a - 26) * size * 3 / 576, (v - 24) * size * 3 / 576) for a, v in outline], fill=255)
    m = np.asarray(mm.resize((size, size), Image.Resampling.LANCZOS)).astype("f") / 255

    def curve(keys):
        return np.interp(yy, *zip(*keys))

    # Hat and robe behind the cutout; skin nor staff colours are taken as donors here.
    edge = curve(
        [
            (0, 13), (2, 13), (8, 16.6), (14, 16.4), (17.5, 15.2), (19.4, 12.8), (20.8, 7.7), (22, 5.7),
            (23.1, 6.6), (24.2, 11.4), (26, 16.5), (30, 15.1), (34, 13.6), (36.2, 3), (39, 1), (45, 0),
            (48, 0),
        ]
    )
    clean = (maximum_filter(m, size=9) < 0.025) & (original[:, :, 3] > 0.96) & (xx >= edge)
    iy, ix = distance_transform_edt(~clean, return_distances=False, return_indices=True)
    al = smooth(-0.20, 0.20, xx - edge)[:, :, None]
    rgb = original[:, :, :3] / np.maximum(original[:, :, 3:4], 0.001)
    fill = np.concatenate((gaussian_filter(rgb[iy, ix], (0.85, 0.85, 0)) * al, al), axis=2)
    cut = gaussian_filter(maximum_filter(m, size=5), 0.55)[:, :, None]
    back = original * (1 - cut) + fill * cut
    front = original * m[:, :, None]
    # Construct a continuous side lock UNDER the brim. The intact opposite temple is its donor.
    # (not the beard, projectile crystal, cloak or an average of transparent pixels).
    left = curve(
        [
            (19.3, 11.0), (21, 9.15), (23.5, 8.5), (25.5, 8.45), (28.8, 7.65), (31.0, 7.35), (33.1, 7.8),
            (34.3, 7.3), (35.1, 8.25), (36.0, 9.3), (37.6, 11.2), (38.6, 13.7),
        ]
    )
    left += 0.23 * np.sin(yy * 1.05 + 0.4) + 0.12 * np.sin(yy * 2.22)
    right = curve([(20, 17.3), (22, 17.3), (26.4, 17.9), (30.5, 17.6), (34, 16.8), (38.7, 15.8)])
    u = np.clip((xx - left) / np.maximum(right - left, 0.8), 0, 1)
    # Sample a textured, non-transparent band at the side of the original hair.
    dy = np.clip(yy + 0.42 * np.sin(u * 4.7 + yy * 0.21), 23.5, 35.7)
    inner = np.interp(dy, [23.5, 25, 28, 31, 33, 35.7], [33.55, 33.05, 32.9, 32.85, 32.8, 33.35])
    outer = np.interp(dy, [23.5, 25, 28, 31, 33, 35.7], [34.5, 34.15, 34.9, 35.8, 35.85, 35.25])
    sx = outer - (outer - inner) * u
    coords = np.stack((dy, sx)) * size / 48 - 0.5
    lock = np.stack(
        [map_coordinates(rgb[:, :, j], coords, order=1, mode="nearest") for j in range(3)], axis=-1
    )
    # Shade the roots and paint tapered silver strands in the direction of growth.
    light = (0.73 + 0.28 * smooth(22, 30, yy)) * (0.91 + 0.105 * u)
    streaks = np.zeros_like(xx)
    for off, amp, width in [
        (0.09, 0.055, 0.15), (0.24, -0.055, 0.24), (0.34, 0.068, 0.18), (0.48, -0.06, 0.17),
        (0.58, 0.080, 0.18), (0.76, -0.045, 0.19), (0.89, 0.065, 0.16),
    ]:
        path = left + (right - left) * off + (0.20 + 0.14 * off) * np.sin(yy * 0.51 + off * 5)
        streaks += amp * np.exp(-0.5 * ((xx - path) / width) ** 2)
    lock = np.clip(lock * light[:, :, None] + streaks[:, :, None], 0, 1)
    # Split the lower ends into a few irregular, tapered locks rather than a horizontal hem.
    ends = 35.0 + 2.3 * u + 1.10 * np.cos(14 * u + 0.50) + 0.45 * np.cos(24 * u - 0.4)
    # Visible crown/brim pixels sit in front of the roots, even if the foreground gem is moved.
    brim_bottom = 24.15 + 0.26 * np.cos((xx - 11) * 0.48) - 0.11 * (xx - 11)
    top = brim_bottom - 0.5
    a = (
        smooth(-0.27, 0.27, xx - left)
        * (1 - smooth(right - 1.15, right + 0.16, xx))
        * smooth(top - 0.20, top + 0.25, yy)
        * (1 - smooth(ends - 0.45, ends + 0.38, yy))
    )
    # Only impose donor strands on missing regions or on reconstructed pixels. Intact hair takes precedence.
    original_alpha = original[:, :, 3]
    replace = np.maximum(cut[:, :, 0], 1 - original_alpha)
    # Keep genuinely dark hat underside above the side lock. Under the brim, the new layer must not
    # inherit the old matte's false contour: softly repair ~1px of dark fringe at its border.
    missing = maximum_filter(replace, size=9)
    replace = np.maximum(replace, 0.75 * gaussian_filter(missing, 2))
    # First lay a fully opaque lock UNDER any antialiased old cut edge, then repair
    # the coloured surface above it. Painting over twice with partial alpha would leave pinholes.
    under = (a * (1 - back[:, :, 3]))[:, :, None]
    back[:, :, :3] += lock * under
    back[:, :, 3:4] += under
    a = (a * replace)[:, :, None]
    back[:, :, :3] = back[:, :, :3] * (1 - a) + lock * a
    back[:, :, 3:4] = back[:, :, 3:4] * (1 - a) + a
    return back, front


def field_components(hero, i):
    cx, cy, _, ny, rx, ry, _, _ = params[i]
    eye = np.mean(hero["eyes"], axis=0)
    # Neutral skull/hair silhouette; inside that, the facial plane slides toward the viewing
    # direction. Keep a plateau across both eyes and cheeks, only blend across temples/hair.
    ex = (x - cx) / rx
    ey = (y - cy) / ry
    skull = (1 - smooth(0.91, 1.62, np.hypot(ex / 1.20, ey / 1.20))) * (1 - smooth(ny, ny + 6, y))
    face = (1 - smooth(0.62, 1.13, np.abs(ex))) * (1 - smooth(0.49, 1.00, np.abs(ey)))
    nose = np.exp(-0.5 * ((x - cx) / 2.10) ** 2 - 0.5 * ((y - (eye[1] + 2.75)) / 1.78) ** 2)
    eyes = np.zeros_like(x)
    for ax, ay in hero["eyes"]:
        eyes = np.maximum(eyes, np.exp(-0.5 * ((x - ax) / 1.12) ** 2 - 0.5 * ((y - ay) / 0.64) ** 2))
    # Cheek lighting with broad support; no hard shading seam at the nose.
    cheeks = np.tanh((x - cx) / 3.6) * face * (0.5 + 0.5 * np.exp(-0.5 * ((y - (cy + 2.3)) / 3.2) ** 2))
    return skull, face, nose, eyes, cheeks


def third_motion(hero, i, gain, tex, wand, closed):
    cx, cy, nx, ny, rx, ry, sign, offset = params[i]
    sign = -1 if i == 1 else sign
    skull, face, nose, eyes, cheeks = field_components(hero, i)
    inhale, _ = b["fields"](hero["center"], None)
    phase = hero["phase"]
    blink = hero["blink_seconds"]
    scale = len(tex) / 48

    samples = []
    exposed = 0
    for k in range(n):
        t = k * ms / 1000
        u = (t - offset) % 7.68
        # One look to one side, a hold, and a return to neutral. Never cross to the other side.
        turn = cue(u, 0.49, 1.72, 2.78, 4.49)
        look = cue(u, 0.23, 0.72, 2.96, 4.20)
        amt = gain * turn
        gaze = gain * look
        br = b["breath_strength"](k / n, phase)
        # No roll and no x-width multiplier. Differential depth: hair < face < nose,
        # with enough head follow-through to keep it from reading as moving eyes only.
        dx = sign * (amt * (0.28 * skull + 1.29 * face + 0.58 * nose) + 0.27 * gaze * eyes)
        dy = 0.13 * amt * face
        sx = x - dx - inhale[:, :, 0] * br * (1 - skull)
        sy = y - dy + br * 0.38 * skull - inhale[:, :, 1] * br * (1 - skull)
        co = np.stack((sy, sx)) * scale - 0.5
        shtex = read(tex, co)
        bl = b["blink_strength"](t, blink)
        if bl > 0.005:
            shtex[:, :, :3] += (read(closed, co)[:, :, :3] - shtex[:, :, :3]) * bl
        shtex[:, :, :3] *= (1 + sign * 0.080 * amt * cheeks)[:, :, None]
        if wand is not None:
            tip = cue(u, 0.71, 1.85, 2.36, 3.84)
            dip = (1.02 if i == 1 else 0.88) * gain * tip - 0.10 * br
            ang = math.radians((-3.1 if i == 1 else 2.7) * gain) * tip
            gx, gy = (6.0, 46.8) if i == 1 else (6.5, 46.7)
            xx = x - gx
            yy = y - gy - dip
            wc = (
                np.stack(
                    (
                        gy - math.sin(ang) * xx + math.cos(ang) * yy,
                        gx + math.cos(ang) * xx + math.sin(ang) * yy,
                    )
                )
                * scale
                - 0.5
            )
            front = read(wand, wc)
            if i == 1:
                # Interior of left lock: staff over it or not, it must NEVER reveal the page.
                region = (x >= 10.5) & (x <= 15.4) & (y >= 25.6) & (y <= 32.8)
                if k == 0:
                    neutral = read(wand, np.stack((y, x)) * scale - 0.5)[:, :, 3]
                reveal = region & (neutral > 0.92) & (front[:, :, 3] < 0.05)
                exposed = max(exposed, int(reveal.sum()))
                assert np.min(shtex[:, :, 3][region]) > 0.98, (i, k, shtex[:, :, 3][region].min())
                if reveal.any():
                    # Uncovered pixels should be neutral/warm hair, not turquoise or deep empty space.
                    colour = shtex[:, :, :3][reveal]
                    assert np.median(colour.mean(axis=1)) > 0.23 and not np.any(
                        colour[:, 1] - colour[:, 0] > 0.20
                    )
            shtex = front + shtex * (1 - front[:, :, 3:4])
        samples.append(downsample(shtex))
    if i == 1:
        assert exposed > 40, exposed
    return samples


def quantize(samples, palette):
    # Use exactly the in-game palette (rather than re-clustering for every variant).
    lab = b["perceptual"](palette)
    tree = cKDTree(lab)
    targets = []
    for rgb, al in samples:
        points = b["perceptual"](rgb)
        err, idx = tree.query(points)
        targets.append((points, err, idx, al))
    state = targets[-1][2]
    shape = targets[-1][3] > 0.5
    frames = []
    for k in range(-n, n):
        p, e, idx, al = targets[k % n]
        state = np.where(np.linalg.norm(lab[state] - p, axis=2) > e + 0.0075, idx, state)
        shape = al > np.where(shape, 0.445, 0.555)
        if k >= 0:
            f = np.zeros((48, 48, 4), np.uint8)
            f[shape, :3] = palette[state[shape]]
            f[shape, 3] = 255
            frames.append(Image.fromarray(f))
    return frames


# One preset per shipped hero. Index selects the original artist's anchors.
RELEASE = {
    "hero-beacon-warden": (0, third_motion, 1.28),
    "hero-storm-caller": (1, third_motion, 1.28),
    "hero-grave-keeper": (2, first_motion, 1.57),
    "hero-veteran": (3, first_motion, 1.0),
    "hero-ranger": (4, first_motion, 1.57),
}


def original_palette(art, hero):
    # Recover the approved breathing edition's palette from its offline recipe.
    # This also works when the shipping files or the preview pages are absent.
    frames = b["round_frames"](b["motion_samples"](art, hero), hero["seed_index"])
    opaque = []
    for frame in frames:
        rgba = np.asarray(frame)
        opaque.append(rgba[rgba[:, :, 3] > 0, :3])
    return np.unique(np.concatenate(opaque), axis=0)


def bake(art, hero):
    index, motion, gain = RELEASE[hero["id"]]
    left, top, size = hero["crop"]
    texture = b["tone"](art.crop((left, top, left + size, top + size)))
    if index == 1:
        body, staff = mage_layers(texture)
    else:
        body, staff = staff_layers(texture, index)
    closed = b["blink_surface"](body, hero["eyes"])
    samples = motion(hero, index, gain, body, staff, closed)
    return quantize(samples, original_palette(art, hero))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True, help="new or empty output directory")
    parser.add_argument("--hero", choices=RELEASE)
    args = parser.parse_args()
    if args.out.exists() and (not args.out.is_dir() or any(args.out.iterdir())):
        parser.error("--out must be a new or empty directory")
    profile = json.loads(PROFILE.read_text(encoding="utf-8"))
    if hashlib.sha256(SOURCE.read_bytes()).hexdigest() != profile["source_sha256"]:
        parser.error("archived artwork does not match the portrait profile")
    with Image.open(SOURCE) as original:
        art = original.convert("RGBA")

    args.out.mkdir(parents=True, exist_ok=True)
    for hero in profile["heroes"]:
        key = hero["id"]
        if key not in RELEASE or (args.hero and key != args.hero):
            continue
        path = args.out / (key + ".webp")
        b["encode"](path, bake(art, hero))
        print(f"{path}: {path.stat().st_size} bytes", flush=True)


if __name__ == "__main__":
    main()
