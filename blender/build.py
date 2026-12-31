"""Builds every model in the planner.

  blender --background --factory-startup --python blender/build.py -- [--preview sheet.png | --art name,name | --art all]

Writes tmp/world.raw.glb (compressed afterwards, see package.json), public/toys/*.png and public/art/*.webp.
With --art, only those pictures of art.py are made; the islands are called months.
"""
import math
import os
import sys

import bmesh
import bpy
import numpy as np
from mathutils import Euler, Matrix, Vector, noise

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from art import ART  # noqa: E402
from kit import TAU, Model, rgb  # noqa: E402

PUBLIC = os.path.join(HERE, "..", "public")
ARGS = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []

for thing in list(bpy.data.objects):
    bpy.data.objects.remove(thing)
FONT = bpy.data.fonts.load(os.path.join(HERE, "Inter-Bold.ttf"))

SNOW, WOOD, BARK, DARK = "#f4f8ff", "#a8693f", "#7d5138", "#2b2f3f"
WINDOW = "#ffc95c"

# Ground colour, rim colour
GROUNDS = [
    ("#eef4fc", "#cddcf0"), ("#e4edfa", "#bfd0ea"), ("#8fb171", "#6d9155"), ("#95b678", "#73965a"),
    ("#83ab62", "#628a48"), ("#78a35e", "#587f44"), ("#ead6a6", "#d4b67e"), ("#a9b069", "#868e4f"),
    ("#b0a965", "#8c8549"), ("#cf9a4c", "#ad7836"), ("#b98a5a", "#946a42"), ("#f1f6fe", "#d0dff2"),
]

# The colour of each month in the app
PAGES = ("#3f6fb5", "#5f6cb8", "#34897a", "#46906a", "#6f9a4b", "#c29c3a", "#d08c3c", "#c9743f", "#b95a41", "#a34a53", "#7f5c8e", "#41629f")


# Ground

def island(m, ground, rim, back=7.5, front=-4.7, wide_front=5.2, wide_back=4.35, depth=4.2, icy=False, square=3.6):
    """A floating island. Its top is level at z = 0 so that things can stand anywhere on it."""
    seg, middle, half = 84, (back + front) / 2, (back - front) / 2
    shift = Vector((m.random.uniform(-90, 90), 3, 7))

    def outline(a, grow=1.0):
        c, s = math.cos(a), math.sin(a)
        power = 2 / square
        y = abs(s) ** power * (1 if s > 0 else -1)
        x = abs(c) ** power * (1 if c > 0 else -1)
        width = wide_front + (wide_back - wide_front) * (y + 1) / 2
        r = grow * (1 + 0.035 * noise.noise(Vector((c * 2, s * 2, 0)) + shift))
        return x * width * r, middle + y * half * r

    # Angles that are evenly spaced along the rim. Equal angles would leave long gaps on the sides.
    fine = [Vector(outline(i / 2000 * TAU)) for i in range(2001)]
    along = [0.0]
    for p, q in zip(fine, fine[1:]):
        along.append(along[-1] + (q - p).length)
    angles, at = [], 0
    for i in range(seg):
        while along[at + 1] < along[-1] * i / seg:
            at += 1
        angles.append(at / 2000 * TAU)

    def strip(rows, color, **kw):
        bm = bmesh.new()
        rows = [[bm.verts.new(p) for p in row] for row in rows]
        for inner, outer in zip(rows, rows[1:]):
            for i in range(seg):
                bm.faces.new((inner[i], outer[i], outer[(i + 1) % seg], inner[(i + 1) % seg]))
        m.add(bm, color, **kw)

    def ring(k, z):
        return [(*outline(angles[i], k), z(i) if callable(z) else z) for i in range(seg)]

    # The turf is one soft sheet that folds over the edge and hangs down in tongues.
    def tongue(i):
        a = angles[i]
        return -0.42 - 0.17 * math.sin(i * 1.9) - 0.3 * abs(noise.noise(Vector((math.cos(a) * 5, math.sin(a) * 5, 1)) + shift))

    a_color, b_color = rgb(ground), rgb(rim)
    top = [ring(0.001, 0)] + [ring(math.sqrt(k / 11) * 0.95, 0) for k in range(1, 12)]
    top += [ring(0.985, -0.03), ring(1.015, -0.12), ring(1.03, -0.27), ring(1.025, tongue), ring(0.985, lambda i: tongue(i) + 0.05)]

    def turf(co):
        return a_color.lerp(b_color, min(1, max(0, -co.z / 0.32)))

    strip(top, ground, grad=0, vary=0, mottle=0.12, paint=turf)

    layers = [(0.99, -0.2, None), (0.97, -0.62, "#a06f4b"), (0.93, -0.95, "#8a5c42"), (0.9, -1.12, "#b08a66"),
              (0.83, -1.5, "#80604f"), (0.7, -2.05, "#716068"), (0.52, -2.75, "#645870"), (0.3, -3.5, "#574d68"),
              (0.1, -depth, "#4b4463")]
    rows = []
    for k, z, _ in layers:
        row = []
        for i in range(0, seg, 2):
            x, y = outline(angles[i], k)
            n = noise.noise(Vector((x * 0.7, y * 0.7, z)) + shift) + 0.5 * noise.noise(Vector((x * 2, y * 2, z)) + shift)
            grow = 1 + 0.11 * n
            row.append((x * grow, middle + (y - middle) * grow, z + n * 0.5 * min(1, -z - 0.2)))
        rows.append(row)
    for inner, outer, (_, _, color) in zip(rows, rows[1:], layers[1:]):
        bm = bmesh.new()
        inner, outer = [[bm.verts.new(p) for p in row] for row in (inner, outer)]
        for i in range(len(inner)):
            j = (i + 1) % len(inner)
            bm.faces.new((inner[i], outer[i], outer[j], inner[j]))
        m.add(bm, color, vary=0.09, grad=0.1, smooth=False)

    # Crumbs that broke off, and roots or icicles.
    for i in range(6):
        a, k = i * 2.4 + 0.5, 0.35 + 0.1 * (i % 3)
        x, y = outline(a, k)
        m.ball("#6a5f74", 0.24 + 0.1 * (i % 3), (x, y, -depth * (1.02 - k * 0.35) - 0.35 * (i % 2)), rough=0.7, sub=1, vary=0.1, smooth=False)
    for i in range(16):
        a = i / 16 * TAU + m.random.uniform(-0.12, 0.12)
        x, y = outline(a, 0.995)
        if icy:
            m.cyl("#dcecff", 0.0, 0.075, m.random.uniform(0.35, 0.8), (x * 1.005, y, -1.0), seg=6)
        else:
            end = m.random.uniform(0.6, 1.2)
            m.tube("#7a5238", [(x, y, -0.45), (x * 1.01, y, -0.45 - end * 0.5), (x * 0.96, y, -0.45 - end)], 0.045, 0.012, seg=5)


def scatter(m, count, make):
    """Places small things beside and behind the calendar, but not in `m.pond`."""
    px, py, rx, ry = getattr(m, "pond", (0, 99, 1, 1))
    for _ in range(count):
        side = m.random.random()
        if side < 0.4:
            x, y = m.random.uniform(4.15, 4.75) * m.random.choice((-1, 1)), m.random.uniform(-3.6, 4)
        else:
            x, y = m.random.uniform(-4.2, 4.2), m.random.uniform(3.9, 6.9)
        if ((x - px) / rx) ** 2 + ((y - py) / ry) ** 2 < 1.3:
            continue
        with m.at(x, y, 0, m.random.uniform(0, TAU), m.random.uniform(0.75, 1.25)):
            make(m)


# Plants

PINE = [(0.8, 0.34, 0.86), (0.64, 0.84, 0.8), (0.48, 1.3, 0.74), (0.31, 1.74, 0.66)]

def skirt(m, color, r, z, h, turn, seg=18, hem=0.12, **kw):
    """One tier of a conifer: curved, with a ragged hem and a dark underside."""
    bm = bmesh.new()
    rows = []
    for k, up in ((0.02, 1.0), (0.3, 0.66), (0.64, 0.3), (1.0, 0.0), (0.55, 0.1)):
        row = []
        for i in range(seg):
            a = i / seg * TAU + turn
            tooth = (1 if i % 2 else -1) * (1 if k == 1 else 0.25 if k == 0.64 else 0)
            q = r * k * (1 + hem * 0.8 * tooth)
            row.append(bm.verts.new((q * math.cos(a), q * math.sin(a), z + h * up - hem * h * 0.7 * tooth)))
        rows.append(row)
    for high, low in zip(rows, rows[1:]):
        for i in range(seg):
            j = (i + 1) % seg
            bm.faces.new((high[i], low[i], low[j], high[j]))
    bm.faces.new(rows[-1][::-1])
    m.add(bm, color, **{"smooth": False, "vary": 0.05, "grad": 0.3, "mat": "leaf", **kw})


def pine(m, x, y, s=1.0, snow=False, color="#2f8259"):
    with m.at(x, y, 0, m.random.uniform(0, 6), s):
        m.cyl(BARK, 0.15, 0.1, 0.55, seg=8)
        for i, (r, z, h) in enumerate(PINE):
            skirt(m, color, r, z, h, i * 0.5)
            if snow:
                skirt(m, SNOW, r * 0.8, z + h * 0.24, h * 0.8, i * 0.5 + 0.17, hem=0.2, grad=0.12, vary=0.01)


def leafy(m, x, y, s=1.0, color="#4fa648", fruit=None):
    with m.at(x, y, 0, m.random.uniform(0, 6), s):
        m.tube(BARK, [(0, 0, -0.02), (0.02, 0, 0.12), (0.05, 0, 0.5), (0, 0.03, 1.1)], 0.17, 0.09, seg=9)
        m.tube(BARK, [(0.03, 0, 0.6), (0.3, 0.1, 1.05)], 0.07, 0.04)
        for i in range(4):
            m.tube(BARK, [(0, 0, 0.12), (math.cos(i * 1.7) * 0.28, math.sin(i * 1.7) * 0.28, 0)], 0.08, 0.02, seg=5)
        blobs = [(0, 0, 1.62, 0.6), (0.46, 0.1, 1.3, 0.44), (-0.44, 0.12, 1.32, 0.45), (0.05, -0.42, 1.26, 0.41),
                 (0.02, 0.42, 1.38, 0.43), (0.27, -0.25, 1.68, 0.33), (-0.28, -0.2, 1.72, 0.32), (0.05, 0.1, 1.98, 0.36)]
        base = rgb(color)
        for i, (bx, by, bz, r) in enumerate(blobs):
            tone = base * (0.94 + 0.09 * (i % 3)) + Vector((0.02, 0.02, 0)) * (bz - 1.3)
            m.ball(tone, r, (bx, by, bz), rough=0.42, sub=3, vary=0.02, grad=0.34, mat="leaf")
            if fruit:
                for _ in range(3):
                    d = Vector([m.random.uniform(-1, 1), m.random.uniform(-1, 1), m.random.uniform(-0.6, 0.6)]).normalized()
                    m.ball(fruit, 0.075, Vector((bx, by, bz)) + d * r * 1.02, sub=2)


def bare(m, x, y, s=1.0, leaves=None):
    with m.at(x, y, 0, m.random.uniform(0, 6), s):
        m.tube("#6b4a3a", [(0, 0, 0), (0.04, 0, 0.7), (-0.03, 0, 1.5), (0.02, 0, 2.1)], 0.14, 0.03)
        for i in range(6):
            a, z = i * 2.4, 0.75 + i * 0.2
            tip = (math.cos(a) * 0.6, math.sin(a) * 0.6, z + 0.6)
            m.tube("#6b4a3a", [(0, 0, z), (tip[0] * 0.5, tip[1] * 0.5, z + 0.2), tip], 0.06, 0.02, seg=5)
            if leaves:
                for k in range(3):
                    m.ball(leaves, 0.2 + 0.03 * k, Vector(tip) + Vector((0.14 * math.cos(k * 2.1), 0.14 * math.sin(k * 2.1), 0.05 * k)),
                           rough=0.5, sub=2, vary=0.05, grad=0.3, mat="leaf")


def palm(m, x, y, s=1.0, lean=0.5):
    with m.at(x, y, 0, 0, s):
        path = [(lean * (i / 6) ** 1.7, 0, i / 6 * 2.4) for i in range(7)]
        m.tube("#b08357", path, 0.15, 0.09, vary=0.12)
        for i in range(8):
            a = i / 8 * TAU + 0.2
            bm = bmesh.new()
            last = None
            for k in range(6):
                t = k / 5
                w = 0.19 * math.sin(math.pi * min(0.96, t * 0.9 + 0.1))
                out, up = 1.25 * t, 0.42 * math.sin(t * 2.2) - 0.75 * t * t
                row = [bm.verts.new((out, -w, up - 0.08)), bm.verts.new((out, 0, up)), bm.verts.new((out, w, up - 0.08))]
                if last:
                    for q in range(2):
                        bm.faces.new((last[q], row[q], row[q + 1], last[q + 1]))
                last = row
            # Both sides, because leaves are seen from below too.
            other = bmesh.ops.duplicate(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:])["geom"]
            bmesh.ops.reverse_faces(bm, faces=[g for g in other if isinstance(g, bmesh.types.BMFace)])
            m.add(bm, "#3fa858", path[-1], (0, 0, a), vary=0.08, smooth=False, grad=0.3, mat="leaf")
        for a in (0.4, 2.4, 4.4):
            m.ball("#6d4a30", 0.1, (path[-1][0] + 0.13 * math.cos(a), 0.13 * math.sin(a), 2.3), sub=1)


def flower(color, center="#ffd84d", height=0.24, r=0.07):
    def make(m):
        m.cyl("#4c9a43", 0.016, 0.014, height, seg=5)
        for i in range(5):
            a = i / 5 * TAU
            m.ball(color, r, (math.cos(a) * r, math.sin(a) * r, height), sub=1, scale=(1, 1, 0.5))
        m.ball(center, r * 0.7, (0, 0, height + 0.02), sub=1)
        m.ball("#5aa84a", 0.05, (0.05, 0, height * 0.4), sub=1, scale=(1.4, 0.6, 0.3), rot=(0, -0.5, 0))
    return make


def tuft(color):
    def make(m):
        for i in range(4):
            m.cyl(color, 0.035, 0, 0.2 + 0.05 * i, (0.04 * i - 0.06, 0.03 * (i % 2), 0), (0.25 * (i % 2) - 0.1, 0.18 * i - 0.27, 0), seg=4)
    return make


def rock(color="#a5a8b4"):
    return lambda m: m.ball(color, 0.15, (0, 0, 0.04), rough=0.6, sub=2, scale=(1.2, 1, 0.75), grad=0.25)


def fallen(*colors):
    return lambda m: m.disc(m.random.choice(colors), 0.1, 0.06, (0, 0, 0.025), 0.2, 7)


def drift(m):
    m.ball(SNOW, 0.26, (0, 0, -0.04), rough=0.3, sub=2, scale=(1.3, 1, 0.5))


# Buildings and things

def windows(m, points, size=0.26):
    for x, y, z, turn in points:
        with m.at(x, y, z, turn):
            m.box("#fff6e4", (size + 0.09, 0.05, size + 0.09), (0, 0, 0), bevel=0.012)
            m.box(WINDOW, (size, 0.05, size), (0, -0.018, 0.045), bevel=0, mat="glow")
            m.box("#fff6e4", (0.025, 0.07, size), (0, -0.02, 0.045), bevel=0)
            m.box("#fff6e4", (size, 0.07, 0.025), (0, -0.02, 0.045 + size / 2 - 0.012), bevel=0)
            m.box("#fff6e4", (size + 0.16, 0.12, 0.04), (0, -0.03, -0.03), bevel=0.012)
            m.halo(0, -0.12, size / 2 + 0.045, 1.0)


def house(m, x, y, s=1.0, turn=0.0, wall="#c98a55", roof="#a8433a", snow=False, tall=1.0, chimney=True):
    with m.at(x, y, 0, turn, s):
        w, d, h = 1.7, 1.3, 0.95 * tall
        m.box("#8b8d9b", (w + 0.12, d + 0.12, 0.12), bevel=0.02)
        for i in range(int(h / 0.16)):
            m.box(wall, (w, d, 0.15), (0, 0, 0.1 + i * 0.16), bevel=0.025, vary=0.05)
        top = 0.1 + int(h / 0.16) * 0.16
        m.prism(wall, [(-w / 2, top), (w / 2, top), (0, top + 0.8)], d - 0.02)
        pitch = math.atan2(0.8, w / 2)
        slope = math.hypot(0.8, w / 2) + 0.24
        for side in (-1, 1):
            at = (side * (w / 4 + 0.05), 0, top + 0.36)
            m.box(roof, (slope, d + 0.34, 0.09), at, (0, side * pitch, 0), bevel=0.02)
            if snow:
                m.box(SNOW, (slope * 0.98, d + 0.38, 0.13), (at[0] + side * 0.04, 0, at[2] + 0.07), (0, side * pitch, 0), bevel=0.06)
        if chimney:
            m.box("#9a5a4a", (0.24, 0.24, 0.75), (0.48, 0.25, top + 0.25), bevel=0.02)
            m.box(SNOW if snow else "#7b4338", (0.32, 0.32, 0.09), (0.48, 0.25, top + 1.0), bevel=0.03)
            for i, r in enumerate((0.1, 0.14, 0.19)):
                m.ball("#ffffff", r, (0.5 + 0.12 * i, 0.27, top + 1.22 + 0.27 * i), rough=0.25, grad=0.1)
        m.box("#5b3a2c", (0.36, 0.06, 0.62), (-0.3, -d / 2 - 0.01, 0.1), bevel=0.015)
        m.ball("#f2c14e", 0.03, (-0.18, -d / 2 - 0.05, 0.4), sub=1)
        m.box("#8b8d9b", (0.52, 0.26, 0.09), (-0.3, -d / 2 - 0.13, 0), bevel=0.025)
        for side in (-1, 1):
            m.box("#fff6e4", (0.05, 0.08, 0.66), (-0.3 + side * 0.21, -d / 2 - 0.01, 0.1), bevel=0.01)
        m.box("#fff6e4", (0.47, 0.08, 0.05), (-0.3, -d / 2 - 0.01, 0.74), bevel=0.01)
        for i in range(4):
            m.ball("#9a9ca8" if not snow else "#c3cad8", 0.15, (-0.3 + 0.1 * math.sin(i * 2), -d / 2 - 0.42 - i * 0.27, -0.03), scale=(1.15, 0.75, 0.35), rough=0.2, sub=2)
        windows(m, [(0.38, -d / 2 - 0.01, 0.38, 0), (0, -d / 2 + 0.0, top + 0.17, 0),
                    (w / 2 + 0.01, 0, 0.38, math.pi / 2), (-w / 2 - 0.01, 0, 0.38, -math.pi / 2)])


def snowman(m, x, y, s=1.0, turn=0.0):
    with m.at(x, y, 0, turn, s):
        for r, z in ((0.36, 0.28), (0.26, 0.78), (0.19, 1.15)):
            m.ball(SNOW, r, (0, 0, z), sub=3, smooth=True, vary=0)
        for a in (-0.07, 0.07):
            m.ball(DARK, 0.025, (a, -0.17, 1.2), sub=1)
        m.cyl("#f08a34", 0.035, 0, 0.22, (0, -0.17, 1.14), (math.pi / 2, 0, 0), seg=6)
        m.lathe("#d6453d", [(0.2, 0.98), (0.24, 1.0), (0.22, 1.06), (0.16, 1.06)])
        m.box("#d6453d", (0.1, 0.05, 0.3), (0.12, -0.23, 0.74), (0.2, 0, 0.1), bevel=0.02)
        m.cyl(DARK, 0.24, 0.24, 0.035, (0, 0, 1.29), seg=14)
        m.cyl(DARK, 0.15, 0.16, 0.24, (0, 0, 1.3), seg=14)
        for side in (-1, 1):
            m.tube(BARK, [(side * 0.22, 0, 0.82), (side * 0.45, 0, 0.98), (side * 0.6, -0.03, 1.12)], 0.022, 0.012, seg=5)


def igloo(m, x, y, s=1.0, turn=0.0):
    with m.at(x, y, 0, turn, s):
        m.dome("#dfeaf8", 1.0, seg=18, rings=6, vary=0.07, smooth=False, grad=0.2)
        with m.at(0, -0.95, 0):
            m.lathe("#d5e2f3", [(0.44, -0.3), (0.44, 0.4), (0.32, 0.4), (0.32, -0.3)], rot=(math.pi / 2, 0, 0), seg=14, vary=0.06)
            m.disc("#33507f", 0.33, 0.33, (0, 0.2, 0), 0, 14, rot=(math.pi / 2, 0, 0))


def penguin(m):
    m.ball("#2b3350", 0.26, (0, 0, 0.36), sub=3, scale=(1, 0.9, 1.35), vary=0)
    m.ball("#ffffff", 0.21, (0, -0.075, 0.33), sub=3, scale=(0.95, 0.9, 1.3), vary=0)
    m.ball("#2b3350", 0.19, (0, 0, 0.76), sub=3, vary=0)
    for a in (-1, 1):
        m.ball("#ffffff", 0.055, (a * 0.075, -0.155, 0.79), sub=2, vary=0)
        m.ball("#14182a", 0.026, (a * 0.075, -0.2, 0.79), sub=1, vary=0)
        m.ball("#f5a032", 0.09, (a * 0.11, -0.1, 0.03), scale=(1, 1.4, 0.4), sub=2)
    m.cyl("#f5a032", 0.05, 0, 0.14, (0, -0.17, 0.74), (math.pi / 2, 0, 0), seg=8)


def flipper(m):
    m.ball("#2b3350", 0.16, (0, 0, -0.16), scale=(0.3, 0.7, 1.4))


def fence(m, x1, x2, y, color="#fffaf0"):
    count = int(abs(x2 - x1) / 0.24)
    for i in range(count + 1):
        x = x1 + (x2 - x1) * i / count
        m.prism(color, [(-0.055, 0), (0.055, 0), (0.055, 0.4), (0, 0.48), (-0.055, 0.4)], 0.04, (x, y, 0))
    for z in (0.13, 0.31):
        m.box(color, (abs(x2 - x1), 0.03, 0.05), ((x1 + x2) / 2, y + 0.03, z), bevel=0.01)


def bridge(m, x, y, turn=0.0, s=1.0):
    with m.at(x, y, 0, turn, s):
        n, r = 15, 1.75
        for i in range(n):
            a = (i / (n - 1) - 0.5) * 1.35
            px, pz = math.sin(a) * r, (math.cos(a) - 0.78) * r * 1.15
            m.box("#c9443f", (0.155, 0.85, 0.06), (px, 0, pz + 0.12), (0, a, 0), bevel=0.012, vary=0.06)
            if i % 2 == 0:
                for side in (-0.38, 0.38):
                    m.cyl("#a8322f", 0.03, 0.03, 0.42, (px, side, pz + 0.14), seg=6)
        for side in (-0.38, 0.38):
            m.tube("#c9443f", [(math.sin(a) * r, side, (math.cos(a) - 0.78) * r * 1.15 + 0.55) for a in
                               [(i / 10 - 0.5) * 1.35 for i in range(11)]], 0.04, 0.04, seg=6)


def boat(m, x, y, s=1.0, turn=0.0):
    with m.at(x, y, 0.02, turn, s):
        m.lathe("#d6493f", [(0.05, 0), (0.3, 0.02), (0.42, 0.28), (0.38, 0.28), (0.3, 0.16), (0.02, 0.14)], scale=(1.75, 0.8, 1), seg=20)
        m.lathe("#ffffff", [(0.415, 0.24), (0.44, 0.3), (0.39, 0.3)], scale=(1.75, 0.8, 1), seg=20)
        m.cyl(WOOD, 0.03, 0.02, 1.7, (0.05, 0, 0.15), seg=7)
        m.prism("#ffffff", [(0.12, 0.45), (0.75, 0.45), (0.12, 1.75)], 0.03)
        m.prism("#f7b733", [(-0.02, 0.5), (-0.5, 0.5), (-0.02, 1.5)], 0.03)


def umbrella(m, x, y, s=1.0, colors=("#ef5350", "#fffaf0")):
    with m.at(x, y, 0, 0, s, (0.0, -0.22)):
        m.cyl("#f3f0e8", 0.035, 0.035, 1.6, seg=8)
        m.lathe(colors, [(0.95, 1.22), (0.8, 1.42), (0.45, 1.6), (0.02, 1.68)], seg=20, stripes=10)
        m.lathe(colors, [(0.02, 1.64), (0.45, 1.56), (0.8, 1.38), (0.95, 1.22)], seg=20, stripes=10)
        m.ball("#f7b733", 0.05, (0, 0, 1.7), sub=1)


def sandcastle(m, x, y, s=1.0):
    sand = "#e8c078"
    with m.at(x, y, 0, 0.3, s):
        m.box(sand, (0.95, 0.95, 0.4), bevel=0.05)
        for cx in (-0.45, 0.45):
            for cy in (-0.45, 0.45):
                m.cyl(sand, 0.2, 0.17, 0.62, (cx, cy, 0), seg=10)
                m.cyl("#dba95d", 0.22, 0, 0.26, (cx, cy, 0.62), seg=10)
        m.cyl(sand, 0.26, 0.22, 0.85, seg=10)
        m.cyl("#dba95d", 0.28, 0, 0.32, (0, 0, 0.85), seg=10)
        m.cyl(WOOD, 0.012, 0.012, 0.35, (0, 0, 1.12), seg=5)
        m.prism("#ef5350", [(0, 1.32), (0.22, 1.39), (0, 1.46)], 0.02)
        m.box("#a77d43", (0.2, 0.04, 0.26), (0, -0.48, 0), bevel=0.02)


def tent(m, x, y, s=1.0, turn=0.0):
    with m.at(x, y, 0, turn, s):
        m.prism("#f08a34", [(-0.95, 0), (0.95, 0), (0.06, 1.25), (-0.06, 1.25)], 1.7, bevel=0.03)
        m.prism("#5a2f1d", [(-0.42, 0.01), (0.42, 0.01), (0, 0.95)], 0.02, (0, -0.865, 0))
        m.prism("#ffd9a0", [(-0.62, 0.01), (-0.36, 0.01), (-0.02, 1.02), (-0.06, 1.05)], 0.05, (0, -0.88, 0))
        m.prism("#ffd9a0", [(0.62, 0.01), (0.36, 0.01), (0.02, 1.02), (0.06, 1.05)], 0.05, (0, -0.88, 0))


def campfire(m, x, y, s=1.0):
    with m.at(x, y, 0, 0, s):
        for i in range(8):
            a = i / 8 * TAU
            m.ball("#8e8f9c", 0.1, (math.cos(a) * 0.34, math.sin(a) * 0.34, 0.04), rough=0.5, sub=1)
        for i in range(4):
            m.tube(BARK, [(math.cos(i * 1.57) * 0.26, math.sin(i * 1.57) * 0.26, 0.05), (0, 0, 0.3)], 0.05, 0.04, seg=6)
        m.ball("#ff8a2a", 0.17, (0, 0, 0.3), scale=(1, 1, 1.7), rough=0.4, mat="glow")
        m.ball("#ffd45c", 0.1, (0.02, -0.08, 0.27), scale=(1, 1, 1.7), rough=0.3, mat="glow")
        m.halo(0, -0.1, 0.4, 3.0)


def sunflower(m, x, y, s=1.0):
    with m.at(x, y, 0, m.random.uniform(-0.3, 0.3), s):
        m.cyl("#4c8f3a", 0.035, 0.025, 1.1, seg=6)
        for side in (-1, 1):
            m.ball("#5aa344", 0.15, (side * 0.14, 0, 0.5), scale=(1, 0.5, 0.25), rot=(0, side * -0.5, 0), sub=1)
        with m.at(0, -0.04, 1.12, 0, 1, (-1.15 + math.pi, 0)):
            for i in range(12):
                a = i / 12 * TAU
                m.ball("#ffc928", 0.12, (math.cos(a) * 0.22, math.sin(a) * 0.22, 0), scale=(1.25, 0.5, 0.25), rot=(0, 0, a), sub=1)
            m.ball("#6a4024", 0.16, scale=(1, 1, 0.45))


def barn(m, x, y, s=1.0, turn=0.0):
    with m.at(x, y, 0, turn, s):
        shape = [(-0.95, 0), (0.95, 0), (0.95, 0.95), (0.6, 1.45), (0, 1.75), (-0.6, 1.45), (-0.95, 0.95)]
        m.prism("#c0392f", shape, 1.5)
        for a, b in (((0.98, 0.93), (0.6, 1.47)), ((0.62, 1.45), (0, 1.77))):
            for side in (-1, 1):
                length = math.hypot(a[0] - b[0], a[1] - b[1]) + 0.06
                m.box("#59606f", (length, 1.72, 0.08), (side * (a[0] + b[0]) / 2, 0, (a[1] + b[1]) / 2),
                      (0, side * math.atan2(b[1] - a[1], a[0] - b[0]), 0), bevel=0.015)
        m.box("#fff6ea", (0.86, 0.05, 0.86), (0, -0.76, 0), bevel=0.01)
        m.box("#a22f27", (0.74, 0.06, 0.78), (0, -0.77, 0.02), bevel=0.01)
        for lean in (-1, 1):
            m.box("#fff6ea", (0.07, 0.03, 1.0), (lean * -0.35, -0.81, 0.03), (0, lean * 0.76, 0), bevel=0.005)
        windows(m, [(0, -0.76, 1.08, 0)], 0.24)


def hay(m, x, y, s=1.0, turn=0.0):
    with m.at(x, y, 0.3 * s, turn, s, (math.pi / 2, 0)):
        m.cyl("#e6bd55", 0.3, 0.3, 0.5, seg=14, vary=0.12)
        m.lathe("#cf9d3a", [(0.1, 0.51), (0.13, 0.51)], seg=12)
        m.lathe("#cf9d3a", [(0.2, 0.505), (0.23, 0.505)], seg=12)


def pumpkin(m, x, y, s=1.0, face=False):
    with m.at(x, y, 0, m.random.uniform(-0.3, 0.3), s):
        for i in range(9):
            a = i / 9 * TAU
            m.ball("#ee7a22", 0.21, (math.cos(a) * 0.14, math.sin(a) * 0.14, 0.22), scale=(1, 1, 1.05), vary=0.05)
        m.tube("#5f7a3a", [(0, 0, 0.38), (0.02, 0, 0.5), (0.09, 0, 0.56)], 0.045, 0.03, seg=6)
        if face:
            for side in (-1, 1):
                m.prism(WINDOW, [(-0.05, 0), (0.05, 0), (0, 0.09)], 0.03, (side * 0.11, -0.335, 0.26), mat="glow")
            m.prism(WINDOW, [(-0.16, 0.08), (-0.08, 0.0), (0.08, 0.0), (0.16, 0.08), (0.05, 0.05), (-0.05, 0.05)], 0.03, (0, -0.35, 0.1), mat="glow")
            m.halo(0, -0.4, 0.22, 1.2)


def lamp(m, x, y, s=1.0, snow=False):
    with m.at(x, y, 0, 0, s):
        m.cyl(DARK, 0.13, 0.09, 0.14, seg=8)
        m.cyl(DARK, 0.045, 0.035, 1.55, seg=8)
        m.cyl(DARK, 0.09, 0.15, 0.06, (0, 0, 1.52), seg=6)
        m.cyl(WINDOW, 0.12, 0.15, 0.28, (0, 0, 1.58), seg=6, mat="glow")
        m.halo(0, 0, 1.72, 2.2)
        m.cyl(SNOW if snow else DARK, 0.21, 0.03, 0.17, (0, 0, 1.86), seg=6)


def bench(m, x, y, turn=0.0):
    with m.at(x, y, 0, turn):
        for i in range(3):
            m.box(WOOD, (1.1, 0.11, 0.05), (0, -0.13 + i * 0.13, 0.32), bevel=0.012)
            m.box(WOOD, (1.1, 0.04, 0.09), (0, 0.24, 0.46 + i * 0.12), (0.12, 0, 0), bevel=0.012)
        for side in (-0.45, 0.45):
            m.box(DARK, (0.06, 0.42, 0.32), (side, 0, 0), bevel=0.012)
            m.box(DARK, (0.06, 0.05, 0.5), (side, 0.27, 0.3), (0.12, 0, 0), bevel=0.012)


def gift(m, x, y, size, color, ribbon, turn=0.0, z=0.0):
    with m.at(x, y, z, turn):
        m.box(color, (size, size, size * 0.8), bevel=0.02)
        m.box(ribbon, (size * 0.2, size + 0.015, size * 0.81), bevel=0.005)
        m.box(ribbon, (size + 0.015, size * 0.2, size * 0.81), bevel=0.005)
        for side in (-1, 1):
            m.ball(ribbon, size * 0.18, (side * size * 0.17, 0, size * 0.88), scale=(1.2, 0.6, 0.7), sub=1)


def star(m, color, r, loc=(0, 0, 0), depth=0.12, mat="paint"):
    points = [((r if i % 2 == 0 else r * 0.45) * math.sin(i / 10 * TAU), (r if i % 2 == 0 else r * 0.45) * math.cos(i / 10 * TAU))
              for i in range(10)]
    m.prism(color, points, depth, loc, mat=mat, bevel=0 if mat == "glow" else r * 0.05)


def sled(m, x, y, turn=0.0, s=1.0):
    with m.at(x, y, 0, turn, s):
        for side in (-0.17, 0.17):
            m.tube("#c9443f", [(-0.42, side, 0.03), (0.35, side, 0.03), (0.5, side, 0.12), (0.5, side, 0.26)], 0.025, 0.025, seg=6)
            for px in (-0.25, 0.2):
                m.box("#c9443f", (0.04, 0.04, 0.15), (px, side, 0.03), bevel=0.008)
        for i in range(3):
            m.box(WOOD, (0.85, 0.12, 0.04), (0, -0.14 + i * 0.14, 0.17), bevel=0.012)


def logs(m, x, y, s=1.0):
    for i, (dx, dz) in enumerate(((0, 0), (0.28, 0), (0.56, 0), (0.14, 0.24), (0.42, 0.24), (0.28, 0.48))):
        with m.at(x + dx * s, y, (0.13 + dz) * s, 0, s, (math.pi / 2, 0)):
            m.cyl(BARK, 0.135, 0.135, 0.85, seg=12, vary=0.05)
            m.cyl("#e2b888", 0.1, 0.1, 0.86, (0, 0, 0.004), seg=12)
            m.cyl("#c99a66", 0.05, 0.05, 0.866, (0, 0, 0.004), seg=10)


def lilies(m, x, y, rx, ry, count=6, bloom="#ffc2dd"):
    for i in range(count):
        a = i * 2.4 + 0.6
        px, py = x + math.cos(a) * rx * (0.35 + 0.1 * (i % 4)), y + math.sin(a) * ry * (0.35 + 0.1 * (i % 4))
        m.cyl("#4fa653", 0.15, 0.17, 0.02, (px, py, 0.045), seg=12, grad=0)
        if i % 2 == 0:
            for k in range(6):
                b = k / 6 * TAU
                m.ball(bloom, 0.05, (px + 0.05 * math.cos(b), py + 0.05 * math.sin(b), 0.1), scale=(1.3, 0.6, 0.8), rot=(0, -0.5, b), sub=1)
            m.ball("#ffd84d", 0.03, (px, py, 0.12), sub=1)


def duck(body="#ffd23f"):
    def make(m):
        m.ball(body, 0.17, (0, 0, 0.09), scale=(1.35, 0.9, 0.75))
        m.ball(body, 0.1, (0.15, 0, 0.27), sub=3)
        m.cyl(body, 0.07, 0, 0.14, (-0.18, 0, 0.13), (0, -0.9, 0), seg=8)
        m.ball("#f08a34", 0.045, (0.26, 0, 0.26), scale=(1.4, 1, 0.45))
        for side in (-1, 1):
            m.ball(DARK, 0.016, (0.21, side * 0.065, 0.3), sub=1)
    return make


def hedgehog(m):
    m.ball("#7a5a44", 0.2, (0, 0, 0.14), scale=(1.2, 0.95, 0.85))
    for i in range(44):
        d = Vector((math.cos(i * 2.4), math.sin(i * 2.4), 0.25 + 0.75 * (i % 11) / 11)).normalized()
        if d.x > 0.62:
            continue
        m.cyl("#5a4032", 0.03, 0, 0.11, Vector((0, 0, 0.14)) + Vector((d.x * 0.22, d.y * 0.18, d.z * 0.16)), d.to_track_quat("Z", "Y").to_euler(), seg=5)
    m.ball("#e8c9a0", 0.12, (0.2, 0, 0.12), scale=(1.2, 0.9, 0.85))
    m.ball(DARK, 0.03, (0.34, 0, 0.13), sub=2)
    for side in (-1, 1):
        m.ball(DARK, 0.017, (0.27, side * 0.07, 0.18), sub=1)


def bat(m):
    m.ball("#2c2740", 0.08, scale=(0.8, 0.7, 1.1))
    for side in (-1, 1):
        m.cyl("#2c2740", 0.025, 0, 0.06, (side * 0.035, 0, 0.07), seg=5)


def bat_wing(m):
    m.prism("#2c2740", [(0, 0.05), (0.2, 0.15), (0.36, 0.03), (0.27, 0.0), (0.2, -0.05), (0.12, -0.01), (0, -0.05)], 0.02)


def rabbit(m):
    fur = "#e9dccb"
    m.ball(fur, 0.17, (-0.04, 0, 0.17), scale=(1.25, 0.95, 1), sub=3)
    m.ball(fur, 0.115, (0.17, 0, 0.33), scale=(1.1, 0.95, 1), sub=3)
    m.ball("#ffffff", 0.07, (-0.26, 0, 0.2), rough=0.3)
    m.ball("#f08a9a", 0.02, (0.295, 0, 0.34), sub=1)
    for side in (-1, 1):
        m.ball(fur, 0.05, (0.11, side * 0.05, 0.53), scale=(0.6, 0.75, 2.6), rot=(side * -0.18, -0.2, 0))
        m.ball("#f4b8b8", 0.03, (0.135, side * 0.053, 0.53), scale=(0.5, 0.75, 3), rot=(side * -0.18, -0.2, 0))
        m.ball(DARK, 0.02, (0.25, side * 0.068, 0.37), sub=1)
        m.ball(fur, 0.09, (-0.09, side * 0.11, 0.08), scale=(1.4, 0.6, 0.9))
        m.ball(fur, 0.045, (0.13, side * 0.07, 0.04), scale=(1.5, 0.8, 0.8))


def butterfly_body(m):
    m.ball(DARK, 0.03, scale=(2.6, 0.8, 0.8))


def butterfly_wing(color):
    def make(m):
        m.disc(color, 0.12, 0.12, (0.04, 0.12, 0), 0.1, 12, grad=0)
        m.disc(color, 0.08, 0.08, (-0.08, 0.09, 0), 0.1, 10, grad=0)
        m.disc("#fff6d8", 0.045, 0.045, (0.05, 0.135, 0.004), 0, 10, grad=0)
    return make


def crab(m):
    m.ball("#ef5b45", 0.13, (0, 0, 0.1), scale=(1.3, 0.95, 0.6), sub=3)
    for side in (-1, 1):
        m.ball("#ffffff", 0.032, (side * 0.05, -0.08, 0.2), sub=2)
        m.ball(DARK, 0.016, (side * 0.05, -0.108, 0.205), sub=1)
        m.cyl("#ef5b45", 0.012, 0.012, 0.08, (side * 0.05, -0.08, 0.13), seg=6)
        m.ball("#ef5b45", 0.055, (side * 0.21, -0.1, 0.14), scale=(0.9, 1.2, 0.8))
        for i in range(3):
            m.tube("#d94836", [(side * 0.12, 0.05 * i - 0.03, 0.09), (side * 0.2, 0.06 * i - 0.03, 0.1), (side * 0.24, 0.07 * i - 0.03, 0)], 0.018, 0.01, seg=5)


def fish(m):
    m.ball("#ff8a4c", 0.12, scale=(1.5, 0.5, 0.8), sub=3)
    m.prism("#ffb070", [(-0.14, 0), (-0.28, 0.1), (-0.24, 0), (-0.28, -0.1)], 0.03)
    for side in (-1, 1):
        m.ball(DARK, 0.016, (0.12, side * 0.045, 0.03), sub=1)


def robin(m):
    m.ball("#8a6248", 0.12, (0, 0, 0.13), scale=(1.15, 0.95, 1), sub=3)
    m.ball("#e2582f", 0.095, (0.055, 0, 0.12), scale=(1, 0.9, 1), sub=3)
    m.box("#6e4c37", (0.14, 0.05, 0.02), (-0.16, 0, 0.15), (0, 0.35, 0), bevel=0.006)
    m.cyl("#4a4038", 0.018, 0, 0.05, (0.13, 0, 0.18), (0, math.pi / 2, 0), seg=6)
    for side in (-1, 1):
        m.ball(DARK, 0.013, (0.1, side * 0.055, 0.2), sub=1)
        m.cyl("#4a4038", 0.007, 0.007, 0.05, (0, side * 0.035, 0), seg=4)


# How they move. Everything goes round in LOOP seconds, so one clip holds it all.

LOOP = 12


def wave(t, times, phase=0.0):
    """A sine that fits `times` into the loop."""
    return math.sin((t * times + phase) * TAU)


def circuit(points):
    """A closed path at an even pace: gives the place and heading at each moment from 0 to 1."""
    points = [Vector((*p, 0)) if len(p) == 2 else Vector(p) for p in points]
    n = len(points)
    fine = []
    for i in range(n * 24):
        at, k = i // 24, (i % 24) / 24
        a, b, c, d = (points[(at + q) % n] for q in (-1, 0, 1, 2))
        fine.append(0.5 * (2 * b + (c - a) * k + (2 * a - 5 * b + 4 * c - d) * k * k + (3 * b - a - 3 * c + d) * k ** 3))
    along = [0.0]
    for i, p in enumerate(fine):
        along.append(along[-1] + (fine[(i + 1) % len(fine)] - p).length)

    def place(t):
        goal = (t % 1) * along[-1]
        i = max(j for j in range(len(fine)) if along[j] <= goal)
        k = (goal - along[i]) / max(1e-6, along[i + 1] - along[i])
        return fine[i].lerp(fine[(i + 1) % len(fine)], k)

    def pose(t):
        here, ahead = place(t), place(t + 0.012)
        return here, math.atan2(ahead.y - here.y, ahead.x - here.x)
    return pose


class Critters:
    """Animated things. Each is an empty that moves, holding meshes that don't."""

    def __init__(self):
        self.made, self.count = [], 0

    def empty(self, name, parent, move, scale):
        thing = bpy.data.objects.new(name, None)
        bpy.context.collection.objects.link(thing)
        thing.parent = parent
        thing.rotation_mode = "QUATERNION"
        last = None
        frames = LOOP * 12
        for f in range(frames + 1):
            place, turn = move(f / frames)
            thing.location = place
            q = Euler(turn).to_quaternion()
            if last and q.dot(last) < 0:
                q.negate()
            thing.rotation_quaternion = last = q
            thing.keyframe_insert("location", frame=f)
            thing.keyframe_insert("rotation_quaternion", frame=f)
        thing.scale = (scale,) * 3
        self.made.append(thing)
        return thing

    def add(self, month, make, move, scale=1.0, limbs=()):
        """`limbs` are (maker, move) pairs that ride along."""
        name = f"pet_{month}_{self.count}"
        self.count += 1
        root = self.empty(name, None, move, scale)
        for i, (part, motion) in enumerate(((make, None), *limbs)):
            m = Model(f"{name}_part{i}", 3)
            part(m)
            mesh = m.build(reach=0.4)
            mesh.parent = self.empty(f"{name}_limb{i}", root, motion, 1.0) if motion else root
            self.made.append(mesh)


def critters():
    c = Critters()

    def waddler(month, path, scale, laps=1, phase=0.0):
        pose = circuit(path)

        def move(t):
            (x, y, _), heading = pose(t * laps + phase)
            step = wave(t, 18 * laps, phase)
            return (x, y, 0.045 + abs(step) * 0.03), (0, step * 0.13, heading + math.pi / 2)

        def flap(side):
            return lambda t: ((side * 0.24, 0, 0.56), (0, side * -(0.4 + 0.22 * abs(wave(t, 18 * laps, phase))), 0))
        c.add(month, penguin, move, scale, [(flipper, flap(-1)), (flipper, flap(1))])
    waddler(1, [(0.5, 5.2), (1.1, 4.95), (1.8, 5.1), (2.1, 5.7), (1.3, 6.0), (0.4, 5.7)], 0.95)
    waddler(1, [(1.6, 5.9), (0.7, 6.0), (0.2, 5.5), (0.8, 5.15), (1.9, 5.4)], 0.75, phase=0.4)
    waddler(1, [(-0.6, 4.65), (-0.1, 4.55), (0.3, 4.75), (0.0, 4.95), (-0.5, 4.9)], 0.6, 2)

    def swimmer(month, make, path, scale, phase=0.0):
        pose = circuit(path)

        def move(t):
            (x, y, _), heading = pose(t + phase)
            return (x, y, 0.035 + 0.012 * wave(t, 7, phase)), (0.05 * wave(t, 6, phase), 0.05 * wave(t, 9, phase), heading)
        c.add(month, make, move, scale)
    lake = [(-0.1, 5.1), (0.9, 5.0), (2.0, 5.15), (1.9, 5.45), (0.9, 5.4), (-0.2, 5.6)]
    for i, k in enumerate((1.0, 0.6, 0.6, 0.55)):
        swimmer(5, duck(), lake, k, -0.055 * i - (0.012 if i else 0))
    swimmer(3, duck("#ffffff"), [(0.1, 6.3), (0.6, 6.2), (0.8, 6.6), (0.4, 6.95), (-0.1, 6.8)], 0.85)

    c.add(5, lambda m: boat(m, 0, 0, 0.95), lambda t: ((1.35 + 0.5 * wave(t, 1), 6.25 + 0.06 * wave(t, 2), 0.02 * wave(t, 3)),
                                                    (0.05 * wave(t, 3, 0.2), 0.03 * wave(t, 4), 0.2 + 0.12 * wave(t, 1, 0.25))))

    def hopper(month, path, scale, hops, phase=0.0):
        pose = circuit(path)

        def move(t):
            # Rests between hops, so that it moves in leaps.
            beat = (t * hops) % 1
            leap = min(1, beat / 0.45)
            eased = (math.floor(t * hops) + leap) / hops
            (x, y, _), heading = pose(eased + phase)
            up = math.sin(leap * math.pi)
            return (x, y, 0.28 * up), (0, -0.35 * math.cos(leap * math.pi) * up, heading)
        c.add(month, rabbit, move, scale)
    hopper(2, [(-2.5, 4.75), (-1.6, 4.6), (-0.6, 4.75), (0.6, 4.6), (1.1, 4.85), (0.0, 4.9), (-1.4, 4.85)], 0.8, 18)
    hopper(3, [(-2.9, 4.75), (-2.2, 4.6), (-1.9, 4.9), (-2.6, 5.05)], 0.75, 10)

    def flutter(month, color, middle, reach, laps, phase=0.0):
        x0, y0, z0 = middle

        def spot(t):
            return Vector((x0 + reach * wave(t, laps, phase), y0 + reach * 0.5 * wave(t, laps * 2, phase + 0.1), z0 + 0.25 * wave(t, laps * 3, phase)))

        def move(t):
            d = spot(t + 0.004) - spot(t)
            return spot(t), (0, 0, math.atan2(d.y, d.x))

        def flap(side):
            return lambda t: ((0, 0, 0), (side * (0.25 + 0.85 * abs(wave(t, 24, phase))) + (math.pi if side < 0 else 0), 0, 0))
        c.add(month, butterfly_body, move, 1.0, [(butterfly_wing(color), flap(1)), (butterfly_wing(color), flap(-1))])
    flutter(2, "#ffb52e", (-1.0, 5.3, 1.0), 1.1, 1)
    flutter(4, "#e8447a", (-1.3, 5.0, 0.8), 0.9, 1)
    flutter(4, "#5aa9f0", (1.9, 5.2, 1.0), 1.0, 1, 0.45)

    c.add(6, crab, lambda t: ((2.4 + 0.75 * wave(t, 2), 4.65 + 0.05 * wave(t, 4), 0.012 * abs(wave(t, 30))), (0, 0.08 * wave(t, 15), 0.1)))

    def leaping(t):
        beat = (t * 2) % 1
        k = min(1, beat / 0.12)
        side = 1 if t * 2 % 2 < 1 else -1
        return (-1.4 + side * (k - 0.5) * 0.9, 6.95, -0.3 + 1.05 * math.sin(k * math.pi)), (0, (k - 0.5) * 2.4, 0 if side > 0 else math.pi)
    c.add(6, fish, leaping)

    def flight(middle, reach, phase, scale):
        x0, y0, z0 = middle

        def move(t):
            a = (t + phase) * TAU
            return ((x0 + reach * math.cos(a), y0 + reach * 0.5 * math.sin(a), z0 + 0.2 * wave(t, 3, phase)), (0.15, 0, 0.35 * math.sin(a)))

        def flap(side):
            return lambda t: ((side * 0.03, 0, 0), (0, side * 0.75 * wave(t, 30, phase), 0 if side > 0 else math.pi))
        c.add(9, bat, move, scale, [(bat_wing, flap(1)), (bat_wing, flap(-1))])
    flight((-0.4, 6.3, 2.85), 1.1, 0, 1.0)
    flight((-0.2, 6.2, 3.1), 0.8, 0.35, 0.75)
    flight((-0.7, 6.5, 2.6), 1.3, 0.7, 0.65)

    trail = circuit([(-2.4, 4.6), (-1.0, 4.55), (0.4, 4.6), (1.3, 4.6), (0.6, 4.8), (-0.9, 4.72), (-2.2, 4.8)])

    def snuffle(t):
        (x, y, _), heading = trail(t)
        return (x, y, 0.012 * abs(wave(t, 30))), (0, 0.05 * wave(t, 15), heading + 0.12 * wave(t, 8))
    c.add(10, hedgehog, snuffle, 1.1)

    def pecking(x, y, turn, phase, scale):
        def move(t):
            beat = ((t + phase) * 6) % 1
            hop = math.sin(min(1, beat / 0.14) * math.pi)
            peck = 0.0 if beat < 0.4 or beat > 0.8 else abs(math.sin((beat - 0.4) / 0.4 * TAU))
            way = math.floor(((t + phase) * 6) % 6) % 2
            return (x + 0.12 * way, y, 0.09 * hop), (0, 0.75 * peck, turn + 0.5 * way)
        c.add(0, robin, move, scale)
        c.add(11, robin, lambda t: move(t + 0.3), scale)
    pecking(0.35, 4.7, 0.4, 0, 1.0)
    pecking(3.35, 4.65, 2.4, 0.5, 0.85)
    c.add(8, rabbit, lambda t: ((2.35, 4.7, 0), (0, 0.06 * abs(wave(t, 24)) if wave(t, 2) > 0 else 0, 2.7 + 0.15 * wave(t, 1))), 0.7)
    return c.made


def tulip(color):
    def make(m):
        m.cyl("#4c9a43", 0.018, 0.016, 0.26, seg=5)
        m.lathe(color, [(0.02, 0.24), (0.075, 0.28), (0.08, 0.34), (0.05, 0.4), (0.0, 0.36)], seg=8)
        for side in (-1, 1):
            m.ball("#5aa84a", 0.09, (side * 0.045, 0, 0.1), scale=(0.35, 0.6, 1.2), rot=(0, side * 0.4, 0), sub=1)
    return make


def mushroom(m, x, y, s=1.0, cap="#cf3f36"):
    with m.at(x, y, 0, 0, s):
        m.lathe("#fff3e0", [(0.075, 0), (0.055, 0.1), (0.06, 0.2)], seg=12)
        m.lathe(cap, [(0.05, 0.19), (0.2, 0.18), (0.21, 0.22), (0.17, 0.3), (0.09, 0.36), (0, 0.38)], seg=18)
        for a, r, z in ((0.3, 0.13, 0.33), (2.2, 0.15, 0.31), (4.4, 0.13, 0.33), (5.4, 0.18, 0.27), (3.3, 0.04, 0.375)):
            m.ball("#ffffff", 0.03, (r * math.cos(a), r * math.sin(a), z), sub=1)


def candy_cane(m, x, y, s=1.0, turn=0.0):
    with m.at(x, y, 0, turn, s):
        path = [(0, 0, i * 0.11) for i in range(9)] + [(0.16 - 0.16 * math.cos(a), 0, 0.88 + 0.16 * math.sin(a)) for a in
                                                       [i / 7 * math.pi for i in range(1, 8)]]
        for i, (p, q) in enumerate(zip(path, path[1:])):
            m.tube(("#ffffff", "#e23f44")[i % 2], [p, q], 0.05, 0.05, seg=10)


def bunting(m, a, b, colors, sag=0.35, count=9):
    a, b = Vector(a), Vector(b)
    points = [a.lerp(b, i / 16) - Vector((0, 0, sag * math.sin(i / 16 * math.pi))) for i in range(17)]
    m.tube(DARK, points, 0.012, 0.012, seg=4)
    turn = math.atan2(b.y - a.y, b.x - a.x)
    for i in range(count):
        t = (i + 0.5) / count
        spot = a.lerp(b, t) - Vector((0, 0, sag * math.sin(t * math.pi)))
        m.prism(colors[i % len(colors)], [(-0.12, 0), (0.12, 0), (0, -0.25)], 0.018, spot, (0, 0, turn))


# The twelve scenes. The band behind the calendar runs from y = 4 to y = 7.

def january(m):
    house(m, -1.7, 5.5, 1.15, 0.12, snow=True)
    for x, y, s in ((-3.5, 5.0, 1.15), (0.3, 6.3, 1.3), (1.4, 6.6, 1.0), (3.2, 5.9, 1.45), (2.3, 6.2, 0.9), (-3.2, 6.5, 0.9)):
        pine(m, x, y, s, True)
    snowman(m, 1.35, 4.9, 1.0, 0.15)
    sled(m, 2.5, 4.75, 0.35)
    logs(m, -0.65, 5.95, 0.7)
    scatter(m, 16, drift)


def february(m):
    m.pond = (1.5, 5.4, 2.1, 1.15)
    m.disc("#d8e8fa", 2.1, 1.15, (1.5, 5.4, 0.015))
    m.pool("#6db4e8", "#c4e6fb", 1.95, 1.0, (1.5, 5.4, 0.035))
    m.cyl("#ffffff", 0.27, 0.24, 0.06, (2.55, 5.25, 0.02), seg=16)
    m.cyl("#2f6ea8", 0.18, 0.18, 0.01, (2.55, 5.25, 0.08), seg=16, grad=0)
    m.tube(WOOD, [(2.95, 5.2, 0.05), (2.7, 5.23, 0.62)], 0.022, 0.012, seg=5)
    m.tube(DARK, [(2.7, 5.23, 0.62), (2.58, 5.25, 0.08)], 0.006, 0.006, seg=4)
    bunting(m, (-3.3, 5.0, 1.45), (-0.75, 4.75, 1.4), ("#ef5b7f", "#ffffff", "#f9a8bd"))
    for x, y in ((-3.3, 5.0), (-0.75, 4.75)):
        m.cyl(WOOD, 0.045, 0.04, 1.5, (x, y, 0), seg=8)
    igloo(m, -1.9, 5.5, 1.1, 0.1)
    for x, y, s in ((-3.6, 5.6, 1.2), (3.6, 6.3, 1.2), (2.7, 6.7, 0.85), (-0.3, 6.8, 1.0)):
        pine(m, x, y, s, True, "#3b7f7c")
    scatter(m, 14, drift)


def march(m):
    with m.at(1.9, 5.8):
        m.lathe("#fff3df", [(0.72, 0), (0.6, 0.9), (0.48, 1.9)], seg=8, vary=0.03)
        for r, z in ((0.76, 0.0), (0.63, 0.88), (0.52, 1.84)):
            m.lathe("#c98a55", [(r - 0.1, z), (r, z), (r, z + 0.09), (r - 0.1, z + 0.09)], seg=8)
        m.lathe("#d9635a", [(0.62, 1.86), (0.42, 2.2), (0.02, 2.55)], seg=8)
        m.box("#7a4a33", (0.34, 0.08, 0.62), (0, -0.66, 0), (-0.13, 0, 0), bevel=0.02)
        windows(m, [(0, -0.56, 1.15, 0)], 0.22)
        m.cyl(WOOD, 0.07, 0.07, 0.45, (0, -0.35, 1.95), (math.pi / 2, 0, 0), seg=8)
    leafy(m, -3.3, 5.6, 1.1, "#8bc34a")
    leafy(m, -0.2, 6.5, 0.85, "#a3cf55")
    fence(m, -2.4, 0.4, 5.1)
    with m.at(3.55, 5.3):
        m.cyl(WOOD, 0.05, 0.05, 1.15, seg=8)
        m.box("#6fb7d9", (0.36, 0.34, 0.36), (0, 0, 1.1), bevel=0.02)
        for side in (-1, 1):
            m.box("#d9635a", (0.34, 0.46, 0.05), (side * 0.12, 0, 1.49), (0, side * 0.7, 0), bevel=0.012)
        m.cyl(DARK, 0.06, 0.06, 0.02, (0, -0.165, 1.3), (math.pi / 2, 0, 0), seg=12)
    for i in range(12):
        with m.at(2.75 + (i % 6) * 0.22, 4.45 + (i // 6) * 0.24, 0, i, 1.15):
            tulip(("#ef5b7f", "#ff8a3d", "#b06be0")[i % 3])(m)
    for i in range(26):
        with m.at(m.random.uniform(-2.7, 0.6), m.random.uniform(5.3, 6.2), 0, 0, m.random.uniform(1, 1.5)):
            flower(m.random.choice(("#ffd23f", "#ffe680", "#ffffff")), "#f08a24")(m)
    scatter(m, 18, flower("#ffd23f", "#f08a24"))
    scatter(m, 14, tuft("#6bae45"))


def blades(m):
    m.ball("#7a4a33", 0.12, sub=2)
    for i in range(4):
        with m.at(tilt=(0, i * math.pi / 2)):
            m.box(WOOD, (0.05, 0.05, 1.25), (0, 0, 0), bevel=0.01)
            m.box("#fffaf0", (0.3, 0.03, 0.95), (0.15, 0.0, 0.26), bevel=0.01)


def april(m):
    m.pond = (0.2, 5.75, 1.0, 1.75)
    m.disc("#d9cba4", 1.12, 1.87, (0.2, 5.75, 0.012), 0.05)
    m.pool("#4aa9d2", "#a5e3ea", 1.0, 1.75, (0.2, 5.75, 0.03), 0.05)
    lilies(m, 0.2, 4.55, 1.0, 0.7, 4)
    for side in (-1, 1):
        with m.at(0.2 + side * 1.75, 4.75):
            m.box("#a9acb8", (0.36, 0.36, 0.1), bevel=0.03)
            m.cyl("#b5b8c4", 0.1, 0.08, 0.42, (0, 0, 0.1), seg=8)
            m.box("#a9acb8", (0.32, 0.32, 0.07), (0, 0, 0.5), bevel=0.02)
            m.box(WINDOW, (0.17, 0.17, 0.17), (0, 0, 0.57), bevel=0.02, mat="glow")
            m.halo(0, 0, 0.66, 1.4)
            m.cyl("#8f93a1", 0.32, 0.04, 0.2, (0, 0, 0.74), (0, 0, math.pi / 4), seg=4)
    bridge(m, 0.2, 5.4, 0.0, 0.95)
    for x, y, s in ((-2.4, 5.7, 1.3), (-3.6, 6.2, 0.95), (2.5, 5.8, 1.4), (3.7, 5.2, 0.9), (1.4, 6.8, 0.8)):
        leafy(m, x, y, s, m.random.choice(("#f79ac0", "#fbb4d0", "#f58bb5")))
    for x in (-1.1, 1.5):
        with m.at(x, 4.7):
            rock()(m)
    scatter(m, 26, fallen("#fbb4d0", "#fcd0e1", "#f79ac0"))
    scatter(m, 14, tuft("#76b752"))
    scatter(m, 8, flower("#ffffff"))


def may(m):
    m.pond = (0.3, 5.1, 1.2, 0.9)
    leafy(m, -3.0, 5.7, 1.45, "#58ad45")
    leafy(m, 3.3, 6.0, 1.3, "#6dbb4a")
    leafy(m, 1.9, 6.7, 0.9, "#4c9f45")
    fence(m, -1.8, 2.4, 6.3)
    # A kite that got away
    with m.at(-1.55, 6.2, 2.35, 0.2, 1, (-0.25, 0.35)):
        for (color, shape) in (("#ff6b5e", [(0, 0), (0.42, 0), (0, 0.55)]), ("#ffd23f", [(0, 0), (0, 0.55), (-0.42, 0)]),
                               ("#42a5f5", [(0, 0), (-0.42, 0), (0, -0.7)]), ("#5cc46a", [(0, 0), (0, -0.7), (0.42, 0)])):
            m.prism(color, shape, 0.03)
    m.tube("#ffffff", [(-1.4, 6.2, 1.75), (-1.1, 6.15, 1.45), (-1.35, 6.1, 1.1), (-1.0, 6.05, 0.75), (-0.95, 6.0, 0.05)], 0.012, 0.012, seg=4)
    with m.at(0.3, 5.1, 0, 0.35):
        for i in range(6):
            for j in range(5):
                m.box("#e5484d" if (i + j) % 2 else "#fff7ee", (0.3, 0.3, 0.03), (i * 0.3 - 0.75, j * 0.3 - 0.6, 0.01), bevel=0)
        m.box("#c58b4a", (0.55, 0.38, 0.27), (0.3, 0.2, 0.04), bevel=0.05)
        m.tube("#a86f35", [(0.05, 0.2, 0.28), (0.12, 0.2, 0.55), (0.3, 0.2, 0.64), (0.48, 0.2, 0.55), (0.55, 0.2, 0.28)], 0.03, 0.03, seg=6)
        m.ball("#d8343b", 0.09, (-0.35, -0.2, 0.12))
        m.ball("#7fb83d", 0.09, (-0.2, -0.32, 0.12))
        m.cyl("#fffaf0", 0.18, 0.2, 0.03, (-0.42, 0.25, 0.04), seg=14)
    for color in ("#ff6b8a", "#ffffff", "#a36be0", "#ff9d3c"):
        scatter(m, 9, flower(color))
    scatter(m, 14, tuft("#5da23f"))


def june(m):
    m.pond = (0.7, 5.75, 2.75, 1.25)
    m.disc("#e6d3a0", 2.9, 1.4, (0.7, 5.75, 0.012), 0.05)
    m.pool("#2f97cf", "#93e0ea", 2.75, 1.25, (0.7, 5.75, 0.03), 0.05)
    lilies(m, 2.55, 5.75, 0.9, 0.8, 5)
    for i in range(7):
        m.box(WOOD, (0.5, 0.17, 0.05), (-0.75, 4.55 + i * 0.2, 0.16), bevel=0.01, vary=0.08)
    for x in (-0.95, -0.55):
        for y in (4.6, 5.2, 5.75):
            m.cyl(BARK, 0.045, 0.045, 0.34, (x, y, 0), seg=6)
    for x, y, s in ((-3.2, 5.4, 1.3), (-2.4, 6.7, 1.0), (3.8, 6.3, 1.0)):
        leafy(m, x, y, s, "#46a045")
    pine(m, -3.8, 6.6, 1.2)
    for _ in range(12):
        x = m.random.uniform(2.6, 3.7)
        y, tall = m.random.uniform(4.6, 5.1), m.random.uniform(0.35, 0.65)
        m.cyl("#5a9a45", 0.02, 0.012, tall, (x, y, 0), seg=4)
        m.cyl("#7a4a2a", 0.035, 0.03, 0.15, (x, y, tall - 0.05), seg=7)
    scatter(m, 16, tuft("#4f9a3c"))
    scatter(m, 9, rock())
    scatter(m, 9, flower("#ffffff"))


def july(m):
    m.pond = (0.3, 6.95, 3.8, 0.8)
    m.disc("#fff1c9", 4.0, 0.95, (0.3, 6.75, 0.02), 0.03)
    m.disc("#ffffff", 3.88, 0.83, (0.3, 6.93, 0.03), 0.05)
    m.pool("#1597c4", "#7fe6e4", 3.8, 0.75, (0.3, 6.95, 0.04), 0.03)
    for i, (x, y) in enumerate(((-2.55, 4.75), (3.05, 4.6))):
        with m.at(x, y, 0.03, i, 1, (math.pi / 2, 0)):
            star(m, "#ff8f5c", 0.17, depth=0.06)
    with m.at(-0.45, 4.75, 0, -0.3):
        m.box("#3fb0c9", (0.46, 0.3, 0.25), bevel=0.04)
        m.box("#ffffff", (0.48, 0.32, 0.08), (0, 0, 0.25), bevel=0.03)
        m.tube("#ffffff", [(-0.2, 0, 0.3), (-0.17, 0, 0.44), (0.17, 0, 0.44), (0.2, 0, 0.3)], 0.018, 0.018, seg=6)
    palm(m, -3.1, 5.4, 1.15, 0.8)
    palm(m, -3.7, 6.1, 0.9, -0.3)
    palm(m, 3.5, 5.8, 1.2, -0.7)
    umbrella(m, 0.2, 5.4, 1.1)
    m.box("#42a5f5", (0.55, 1.15, 0.05), (0.95, 5.1, 0.01), (0, 0, 0.25), bevel=0.01)
    m.box("#ffffff", (0.14, 1.16, 0.052), (0.95, 5.1, 0.01), (0, 0, 0.25), bevel=0.01)
    sandcastle(m, -1.45, 5.1, 0.8)
    m.ball("#ff7043", 0.62, (2.4, 5.5, 0.72), scale=(0.36, 0.09, 1.25), rot=(0.12, 0.12, 0), sub=3, smooth=True, vary=0)
    m.ball("#ffffff", 0.62, (2.4, 5.465, 0.72), scale=(0.1, 0.075, 1.23), rot=(0.12, 0.12, 0), sub=3, smooth=True, vary=0)
    m.lathe(("#ef5350", "#ffffff"), [(0.17 * math.sin(i / 8 * math.pi), 0.17 - 0.17 * math.cos(i / 8 * math.pi)) for i in range(9)],
            (1.75, 4.65, 0), 12, stripes=6)
    scatter(m, 8, lambda q: q.ball("#ffb8a0", 0.08, (0, 0, 0.02), scale=(1.2, 1, 0.5), sub=1))
    scatter(m, 6, rock("#d9b98a"))
    scatter(m, 8, tuft("#9bb858"))


def august(m):
    tent(m, -1.5, 5.6, 1.15, 0.25)
    campfire(m, 0.45, 4.9, 1.05)
    for x, y, s in ((-3.6, 5.6, 1.35), (-3.0, 6.7, 1.1), (0.4, 6.7, 1.35), (1.4, 6.4, 1.0)):
        pine(m, x, y, s, color="#4a8547")
    for i in range(9):
        sunflower(m, 2.0 + (i % 5) * 0.46, 5.3 + (i // 5) * 0.75 + (i % 2) * 0.16, 0.95 + (i % 3) * 0.1)
    m.tube(BARK, [(0.95, 4.55, 0.12), (1.55, 5.0, 0.12)], 0.12, 0.12, seg=10)
    m.tube(BARK, [(-0.45, 4.75, 0.1), (-0.15, 4.4, 0.1)], 0.1, 0.1, seg=10)
    mushroom(m, 1.65, 4.6, 0.9)
    mushroom(m, 1.85, 4.75, 0.6)
    for a, b, h in (((-2.6, 5.0), (-0.35, 5.15), 1.7),):
        for x, y in (a, b):
            m.cyl(WOOD, 0.045, 0.035, h, (x, y, 0), seg=8)
        m.tube(DARK, [(a[0] + (b[0] - a[0]) * i / 10, a[1] + (b[1] - a[1]) * i / 10, h - 0.32 * math.sin(i / 10 * math.pi)) for i in range(11)], 0.012, 0.012, seg=4)
        for i in range(1, 10, 2):
            spot = (a[0] + (b[0] - a[0]) * i / 10, a[1] + (b[1] - a[1]) * i / 10, h - 0.08 - 0.32 * math.sin(i / 10 * math.pi))
            m.ball(WINDOW, 0.065, spot, mat="glow")
            m.halo(*spot, 0.8)
    scatter(m, 22, tuft("#a3a83f"))
    scatter(m, 8, rock())


def september(m):
    barn(m, 1.9, 5.8, 1.2, -0.12)
    for x, y, s in ((-3.2, 5.5, 1.25), (-1.9, 6.4, 1.15), (-0.4, 6.0, 1.1), (3.9, 6.6, 0.9)):
        leafy(m, x, y, s, "#7f9f35", "#d8343b")
    hay(m, 0.35, 4.9, 1.0, 0.4)
    hay(m, 3.6, 5.1, 1.1, -0.5)
    with m.at(-2.2, 4.75):
        m.box(WOOD, (0.55, 0.4, 0.24), bevel=0.02)
        for i in range(8):
            m.ball("#d8343b", 0.085, (-0.18 + (i % 4) * 0.12, -0.08 + (i // 4) * 0.16, 0.26), sub=1)
    fence(m, -3.6, -2.7, 4.6, "#c79a63")
    with m.at(-0.95, 4.95, 0, 0.1):
        m.cyl(WOOD, 0.045, 0.04, 1.3, seg=8)
        m.box(WOOD, (1.05, 0.06, 0.06), (0, 0, 0.88), bevel=0.012)
        m.box("#4f7cc9", (0.42, 0.22, 0.46), (0, 0, 0.55), bevel=0.06)
        for side in (-1, 1):
            m.box("#4f7cc9", (0.32, 0.17, 0.17), (side * 0.32, 0, 0.82), bevel=0.05)
            m.ball("#e6bd55", 0.1, (side * 0.53, 0, 0.9), rough=0.8, smooth=False)
        m.ball("#f0d9a8", 0.17, (0, 0, 1.2), sub=3)
        for side in (-1, 1):
            m.ball(DARK, 0.022, (side * 0.06, -0.155, 1.23), sub=1)
        m.cyl("#c98a35", 0.3, 0.28, 0.035, (0, 0, 1.3), seg=18)
        m.cyl("#c98a35", 0.17, 0.12, 0.2, (0, 0, 1.32), seg=14)
        m.box("#c0392f", (0.4, 0.26, 0.08), (0, 0, 1.0), bevel=0.03)
    scatter(m, 20, tuft("#a8923a"))
    scatter(m, 12, fallen("#e0a92e", "#d9752b"))


def october(m):
    house(m, 1.5, 5.8, 1.15, -0.18, "#6a5a80", "#3a3350", tall=1.7)
    for x, y, s, c in ((-3.2, 5.6, 1.3, "#e8702a"), (-1.8, 6.5, 1.15, "#f0962e"), (3.7, 6.1, 1.1, "#d9542b")):
        leafy(m, x, y, s, c)
    bare(m, -0.1, 6.4, 1.15)
    pumpkin(m, -0.9, 5.0, 1.35, True)
    pumpkin(m, -1.9, 4.8, 0.95, True)
    pumpkin(m, 0.0, 4.65, 0.8)
    pumpkin(m, 3.2, 4.8, 1.0)
    for x, y, t in ((-3.4, 4.6, 0.1), (0.75, 4.65, -0.12)):
        with m.at(x, y, 0, t, 1, (-0.06, 0)):
            m.prism("#8f93a5", [(-0.2, 0), (0.2, 0), (0.2, 0.34), (0.14, 0.46), (0, 0.51), (-0.14, 0.46), (-0.2, 0.34)], 0.13, bevel=0.03)
            m.box("#6d7184", (0.2, 0.15, 0.035), (0, 0, 0.3), bevel=0)
    lamp(m, -2.7, 4.7, 0.9)
    scatter(m, 34, fallen("#e8702a", "#c94a2b", "#f0b23a"))
    scatter(m, 8, tuft("#a8743a"))


def november(m):
    bench(m, -0.8, 5.0, 0.1)
    lamp(m, 0.35, 5.2, 1.15)
    for x, y, s, c in ((-2.9, 5.6, 1.35, "#b8432f"), (1.9, 6.2, 1.25, "#a83a35"), (-1.4, 6.6, 1.0, "#c96a34"), (3.5, 5.6, 1.1, None)):
        bare(m, x, y, s, c)
    logs(m, 2.0, 5.2)
    for x, y, k in ((-2.1, 4.7, 1.2), (-2.4, 4.9, 0.8), (3.0, 4.6, 1.0)):
        mushroom(m, x, y, k)
    # A heap of leaves
    for i in range(46):
        a, r = i * 2.4, 0.62 * math.sqrt(i / 46)
        m.disc(("#c94a2b", "#e08a2e", "#a83a35", "#d9a53a")[i % 4], 0.13, 0.08, (-3.3 + r * math.cos(a), 4.75 + r * math.sin(a) * 0.8, 0.34 * (1 - (r / 0.66) ** 2) + 0.03),
               0.2, 7, rot=(math.sin(i) * 0.5, math.cos(i * 1.3) * 0.5, i))
    scatter(m, 40, fallen("#b8432f", "#c96a34", "#8a4a30", "#d99a3a"))
    scatter(m, 8, rock("#8d8a90"))


def december(m):
    with m.at(0.1, 5.7, 0, 0, 1.6):
        pine(m, 0, 0, 1.0, False, "#237052")
        for i in range(34):
            t = i / 34
            z = 0.5 + 1.6 * t
            r = max((R * (1 - (z - b) / h) for R, b, h in PINE if b <= z <= b + h), default=0.1)
            a = i * 2.4
            lit = i % 3 == 0
            m.ball(WINDOW if lit else ("#e23f44", "#3f8fe0")[i % 2], 0.055, (r * math.cos(a), r * math.sin(a), z), sub=2, mat="glow" if lit else "paint")
        star(m, "#ffd24a", 0.2, (0, 0, 2.5), 0.07, "glow")
        m.halo(0, 0, 2.5, 1.6)
        for i in range(0, 34, 6):
            m.halo(0.4 * math.cos(i * 2.4), 0.4 * math.sin(i * 2.4) - 0.2, 0.6 + 1.5 * i / 34, 0.7)
    gift(m, -1.0, 4.95, 0.5, "#e23f44", "#fff3d6", 0.3)
    gift(m, -0.35, 4.6, 0.36, "#3f8fe0", "#ffffff", -0.2)
    gift(m, 1.15, 4.85, 0.58, "#2f9d6b", "#ffd24a", 0.15)
    gift(m, 0.55, 4.5, 0.3, "#a45be0", "#ffffff", 0.5)
    house(m, -2.75, 5.9, 0.95, 0.25, "#b5523f", "#5b4a4a", True)
    lamp(m, 1.9, 4.9, 1.05, True)
    for x, t in ((-1.75, 0.2), (2.75, math.pi - 0.2)):
        candy_cane(m, x, 4.7, 0.85, t)
    for x, y, s in ((2.5, 6.2, 1.2), (3.6, 5.6, 1.35), (1.5, 6.9, 0.9), (-1.4, 6.8, 1.0)):
        pine(m, x, y, s, True)
    scatter(m, 16, drift)


# Things that stand for plans: about 0.6 wide, standing on z = 0

def ring_points(r, count, z=0.0, turn=0.0):
    return [(r * math.cos(i / count * TAU + turn), r * math.sin(i / count * TAU + turn), z) for i in range(count)]


def heart(k, x=0.0, z=0.0, count=48):
    points = []
    for i in range(count):
        t = i / count * TAU
        up = 13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)
        # The notch at the top is filled a little, so that it folds softly.
        points.append((x + k * 16 * math.sin(t) ** 3, z + k * (max(up, 7.6) if abs(math.sin(t)) < 0.5 and math.cos(t) > 0 else up)))
    return points


def rounded(w, h, r, x=0.0, z=0.0, steps=5):
    """A rounded rectangle whose underside is at z."""
    points = []
    for cx, cz, a0 in ((w / 2 - r, h - r, 0), (-w / 2 + r, h - r, 90), (-w / 2 + r, r, 180), (w / 2 - r, r, 270)):
        for i in range(steps + 1):
            a = math.radians(a0 + 90 * i / steps)
            points.append((x + cx + r * math.cos(a), z + cz + r * math.sin(a)))
    return points


def toy_travel(m):
    with m.at(0, 0, 0.33, -0.5, 1, (0, -0.2)):
        m.lathe("#f7faff", [(0, -0.35), (0.035, -0.33), (0.075, -0.2), (0.105, -0.02), (0.108, 0.14), (0.085, 0.26), (0.04, 0.325), (0, 0.335)],
                rot=(0, math.pi / 2, 0), seg=22, grad=0.1)
        m.lathe("#1f7ae0", [(0.03, -0.335), (0.08, -0.2), (0.11, -0.02), (0.112, 0.14), (0.09, 0.255)], (0, 0, -0.012), rot=(0, math.pi / 2, 0),
                scale=(0.7, 0.97, 1), seg=22)
        for side in (-1, 1):
            m.prism("#1f7ae0", [(-0.1, 0), (0.11, 0), (-0.03, 0.4), (-0.13, 0.4)], 0.04, (0.02, 0, -0.02), (-side * math.pi / 2 + side * 0.1, 0, 0), bevel=0.015)
            m.lathe("#dbe4f2", [(0, -0.07), (0.035, -0.07), (0.045, 0.02), (0.038, 0.075), (0.028, 0.06), (0, 0.05)], (0.05, side * 0.2, -0.055), rot=(0, math.pi / 2, 0), seg=12)
            m.prism("#1f7ae0", [(-0.33, 0), (-0.21, 0), (-0.28, 0.17), (-0.35, 0.17)], 0.03, (0, 0, 0.03), (-side * math.pi / 2, 0, 0), bevel=0.01)
            for i in range(5):
                m.ball("#33466e", 0.017, (0.13 - i * 0.065, side * 0.1, 0.035), sub=2, scale=(1, 0.5, 1.2))
        m.prism("#1f7ae0", [(-0.34, 0.03), (-0.17, 0.06), (-0.29, 0.27), (-0.37, 0.27)], 0.034, bevel=0.012)
        m.ball("#26365a", 0.055, (0.255, 0, 0.05), scale=(1.0, 1.25, 0.65), sub=3)
    for x, y, z, r in ((-0.1, 0, 0.08, 0.11), (0.06, 0.02, 0.07, 0.09), (-0.24, 0.01, 0.055, 0.07), (0.17, 0, 0.05, 0.06)):
        m.ball("#ffffff", r, (x, y, z), sub=3, grad=0.12)


def toy_birthday(m):
    m.lathe("#fffaf0", [(0, 0), (0.24, 0), (0.33, 0.025), (0.33, 0.04), (0, 0.035)], seg=32)
    m.lathe("#f2a9c4", [(0.0, 0.04), (0.26, 0.04), (0.275, 0.055), (0.275, 0.2), (0.25, 0.23), (0, 0.23)], seg=32)
    m.lathe("#f2a9c4", [(0.17, 0.23), (0.18, 0.245), (0.18, 0.37), (0.16, 0.39), (0, 0.39)], seg=28)
    # Icing that runs down
    for r, z, count in ((0.282, 0.215, 14), (0.187, 0.375, 10)):
        m.lathe("#e8447a", [(r - 0.01, z - 0.02), (r + 0.006, z), (r - 0.012, z + 0.03), (r - 0.04, z + 0.036), (0, z + 0.034)], seg=32)
        for i, (x, y, _) in enumerate(ring_points(r - 0.004, count)):
            m.ball("#e8447a", 0.024, (x, y, z - 0.02 - 0.018 * (i % 3)), scale=(1, 1, 1.7))
    for x, y, z in ring_points(0.225, 9, 0.265, 0.2):
        m.ball("#ffffff", 0.03, (x, y, z), sub=2)
    for i, (x, y, z) in enumerate(ring_points(0.09, 3, 0.405, 0.5)):
        for k in range(4):
            m.cyl((("#42a5f5", "#ffd23f", "#7c4dd8")[i], "#ffffff")[k % 2], 0.02, 0.02, 0.035, (x, y, z + k * 0.035), seg=10, grad=0)
        m.ball("#ffb52e", 0.028, (x, y, z + 0.18), scale=(1, 1, 1.7), sub=2, mat="glow")


def toy_party(m):
    with m.at(-0.17, 0, 0.0, 0, 1.12, (0, 0.55)):
        m.lathe(("#d63fc0", "#ffd23f"), [(0.012, 0.0), (0.16, 0.36)], seg=24, stripes=8)
        m.lathe("#ffffff", [(0.15, 0.345), (0.172, 0.36), (0.165, 0.38), (0.12, 0.36), (0, 0.34)], seg=24)
        for i in range(3):
            a = i * 2.1
            m.tube(("#42a5f5", "#ff8a3d", "#5cc46a")[i], [(0.05 * math.cos(a), 0.05 * math.sin(a), 0.36), (0.13 * math.cos(a), 0.1 * math.sin(a), 0.44),
                   (0.08 * math.cos(a + 0.7), 0.1 * math.sin(a + 0.7), 0.5), (0.2 * math.cos(a), 0.13 * math.sin(a), 0.57)], 0.016, 0.012, seg=7)
        for i in range(13):
            a, r, z = i * 2.4, 0.05 + 0.017 * i, 0.44 + 0.02 * ((i * 5) % 9)
            color = ("#ff5d8f", "#ffd23f", "#42a5f5", "#5cc46a", "#a45be0")[i % 5]
            if i % 2:
                m.ball(color, 0.024, (r * math.cos(a), r * math.sin(a), z))
            else:
                m.box(color, (0.045, 0.045, 0.012), (r * math.cos(a), r * math.sin(a), z), (i, i * 2, 0), bevel=0.003)


def toy_festival(m):
    """A paper lantern on a stand."""
    m.lathe("#7a3b22", [(0, 0), (0.2, 0), (0.2, 0.03), (0.17, 0.05), (0, 0.05)], seg=24)
    profile = [(0.1 + 0.145 * math.sin(i / 14 * math.pi) ** 0.5, 0.11 + i / 14 * 0.36) for i in range(15)]
    m.lathe("#ff7a1a", profile, seg=12, smooth=False, vary=0.03, grad=0.1)
    m.lathe(WINDOW, [(0.246, 0.265), (0.249, 0.29), (0.246, 0.315)], seg=24, mat="glow")
    for z in (0.085, 0.465):
        m.lathe("#c2351f", [(0, z), (0.115, z), (0.12, z + 0.02), (0.115, z + 0.04), (0, z + 0.04)], seg=24)
    m.tube("#c2351f", [(-0.06, 0, 0.5), (-0.045, 0, 0.57), (0.045, 0, 0.57), (0.06, 0, 0.5)], 0.013, 0.013)
    m.cyl("#ffd23f", 0.025, 0.035, 0.05, (0, 0, 0.045), seg=10)
    for x, y, _ in ring_points(0.235, 4, 0, -0.9):
        m.lathe("#c2351f", [(0, 0), (0.04, 0), (0.055, 0.03), (0.045, 0.035), (0, 0.025)], (x, y, 0), seg=14)
        m.ball("#ffb52e", 0.018, (x, y, 0.055), scale=(1, 1, 1.8), mat="glow")


def toy_work(m):
    m.box("#5f6d94", (0.6, 0.2, 0.4), bevel=0.06)
    m.box("#4c587c", (0.61, 0.212, 0.2), (0, 0, 0.19), bevel=0.05)
    m.box("#39435f", (0.62, 0.22, 0.03), (0, 0, 0.19), bevel=0.012)
    for x in (-0.17, 0.17):
        m.box("#a8713f", (0.055, 0.222, 0.24), (x, 0, 0.165), bevel=0.012)
        m.box("#f2c14e", (0.07, 0.235, 0.055), (x, 0, 0.17), bevel=0.014)
    m.box("#f2c14e", (0.1, 0.235, 0.09), (0, 0, 0.16), bevel=0.025)
    m.ball("#39435f", 0.014, (0, -0.118, 0.2), sub=2)
    m.tube("#a8713f", [(-0.12, 0, 0.38), (-0.12, 0, 0.45), (-0.095, 0, 0.485), (-0.05, 0, 0.5), (0.05, 0, 0.5), (0.095, 0, 0.485), (0.12, 0, 0.45), (0.12, 0, 0.38)], 0.026, 0.026, seg=10)


def toy_study(m):
    z = 0
    for color, w, turn, h in (("#3f51b5", 0.52, 0.12, 0.09), ("#e2574c", 0.47, -0.14, 0.08), ("#f2b33d", 0.43, 0.08, 0.07)):
        with m.at(0, 0, z, turn):
            m.box("#fffaf0", (w - 0.03, 0.31, h - 0.02), (0.012, -0.004, 0.01), bevel=0.006)
            for top in (0, h - 0.018):
                m.box(color, (w, 0.35, 0.018), (0, 0, top), bevel=0.007)
            m.box(color, (0.026, 0.35, h), (-w / 2 + 0.013, 0, 0), bevel=0.01)
        z += h
    with m.at(0.02, 0, z, 0.35):
        m.lathe("#2f3550", [(0.13, 0), (0.13, 0.08), (0, 0.09)], seg=20)
        m.box("#2f3550", (0.36, 0.36, 0.024), (0, 0, 0.085), bevel=0.008)
        m.ball("#ffd23f", 0.02, (0, 0, 0.113))
        m.tube("#ffd23f", [(0, 0, 0.114), (0.1, -0.09, 0.116), (0.185, -0.17, 0.11), (0.19, -0.185, 0.02)], 0.009, 0.009, seg=6)
        m.cyl("#ffd23f", 0.024, 0.01, 0.07, (0.19, -0.185, -0.04), seg=8)


def toy_health(m):
    m.puff("#1fae78", heart(0.0195, 0, 0.32), 0.25, middle=(0, 0.27), rings=9, grad=0.2)
    arm, w = 0.115, 0.04
    cross = [(w, w), (arm, w), (arm, -w), (w, -w), (w, -arm), (-w, -arm), (-w, -w), (-arm, -w), (-arm, w), (-w, w), (-w, arm), (w, arm)]
    m.prism("#ffffff", cross, 0.29, (0, 0, 0.35), bevel=0.014, grad=0.05)


def toy_sport(m):
    """A basketball on its stand."""
    m.lathe("#3a4260", [(0.12, 0), (0.17, 0), (0.18, 0.025), (0.15, 0.05), (0.12, 0.04)], seg=28)
    with m.at(0, 0, 0.29, 0.45, 1, (0.35, 0.2)):
        m.ball("#f07a2b", 0.25, sub=4, grad=0.12, vary=0)
        circle = [i / 40 * TAU for i in range(41)]
        r = 0.2475
        m.tube("#33262a", [(r * math.cos(a), r * math.sin(a), 0) for a in circle], 0.0085, 0.0085, seg=6)
        m.tube("#33262a", [(0, r * math.cos(a), r * math.sin(a)) for a in circle], 0.0085, 0.0085, seg=6)
        for side in (-1, 1):
            m.tube("#33262a", [(side * 0.155, 0.193 * math.cos(a), 0.193 * math.sin(a)) for a in circle],
                   0.0085, 0.0085, seg=6)


def toy_home(m):
    m.box("#8fc46a", (0.6, 0.5, 0.04), bevel=0.018)
    m.box("#fff4e0", (0.42, 0.34, 0.27), (0, 0, 0.035), bevel=0.016)
    m.prism("#fff4e0", [(-0.21, 0.3), (0.21, 0.3), (0, 0.49)], 0.34)
    for side in (-1, 1):
        for i in range(4):
            t = (i + 0.5) / 4
            m.box("#f5a524", (0.105, 0.42, 0.034), (side * (0.265 - 0.25 * t), 0, 0.265 + 0.235 * t), (0, side * 0.8, 0), bevel=0.012, vary=0.04)
    m.box("#d98a18", (0.07, 0.43, 0.035), (0, 0, 0.485), bevel=0.014)
    m.box("#c9761a", (0.085, 0.085, 0.17), (0.13, 0.07, 0.41), bevel=0.014)
    m.box("#fff4e0", (0.105, 0.105, 0.028), (0.13, 0.07, 0.575), bevel=0.01)
    m.prism("#b5533c", rounded(0.12, 0.19, 0.058, -0.085, 0.04), 0.03, (0, -0.172, 0), bevel=0.006)
    m.ball("#ffd23f", 0.012, (-0.05, -0.192, 0.125))
    m.box("#ffffff", (0.13, 0.02, 0.13), (0.1, -0.172, 0.12), bevel=0.006)
    m.box(WINDOW, (0.1, 0.02, 0.1), (0.1, -0.178, 0.135), bevel=0, mat="glow")
    m.box("#ffffff", (0.012, 0.03, 0.1), (0.1, -0.18, 0.135), bevel=0)
    m.cyl(WINDOW, 0.038, 0.038, 0.012, (0, -0.168, 0.36), (math.pi / 2, 0, 0), seg=16, mat="glow")
    for x, r in ((0.21, 0.06), (0.26, 0.045), (-0.23, 0.055)):
        m.ball("#4f9f45", r, (x, -0.18, 0.06), rough=0.3)


def toy_goal(m):
    m.disc("#8fc46a", 0.33, 0.27, (0, 0, 0.012), 0.06)
    for r, h, x, y, turn in ((0.27, 0.44, 0, 0.02, 0.2), (0.16, 0.24, 0.18, -0.06, 0.9), (0.13, 0.18, -0.19, -0.07, 0.1)):
        bm = bmesh.new()
        seg, rows = 9, []
        for k in (1.0, 0.72, 0.44, 0.0):
            rows.append([bm.verts.new((r * k * (1 + 0.13 * math.sin(i * 2.3 + k * 4)) * math.cos(i / seg * TAU + turn),
                                       r * k * (1 + 0.13 * math.sin(i * 2.3 + k * 4)) * math.sin(i / seg * TAU + turn), h * (1 - k))) for i in range(seg)])
        for low, high in zip(rows, rows[1:]):
            for i in range(seg):
                bm.faces.new((low[i], low[(i + 1) % seg], high[(i + 1) % seg], high[i]))
        bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.0005)
        m.add(bm, "#8f74dc", (x, y, 0.005), smooth=False, vary=0.07, grad=0.25)
        # Snow as a cap of its own, so that its edge is crisp
        bm = bmesh.new()
        ring, tip = [], bm.verts.new((0, 0, h * 1.03))
        for i in range(seg * 2):
            a = i / (seg * 2) * TAU + turn
            k = 0.44 if i % 2 else 0.29
            ring.append(bm.verts.new((r * k * 1.13 * math.cos(a), r * k * 1.13 * math.sin(a), h * (1 - k) + 0.004)))
        for i in range(len(ring)):
            bm.faces.new((ring[i], ring[(i + 1) % len(ring)], tip))
        m.add(bm, "#ffffff", (x, y, 0.005), smooth=False, vary=0.02, grad=0.06)
    m.cyl("#fff4e0", 0.013, 0.013, 0.27, (0, 0.02, 0.42), seg=10)
    m.ball("#ffd23f", 0.02, (0, 0.02, 0.695))
    m.prism("#7c4dd8", [(0, 0.55), (0.08, 0.565), (0.15, 0.55), (0.24, 0.57), (0.21, 0.62), (0.24, 0.67), (0.15, 0.655), (0.08, 0.675), (0, 0.67)], 0.022, (0, 0.02, 0), bevel=0.005)


def toy_garden(m):
    m.lathe("#d2703c", [(0, 0), (0.14, 0), (0.19, 0.2), (0.215, 0.2), (0.225, 0.215), (0.225, 0.26), (0.205, 0.27), (0.18, 0.23), (0, 0.225)], seg=28)
    m.cyl("#5a3b2a", 0.185, 0.185, 0.02, (0, 0, 0.225), seg=24, grad=0)
    m.tube("#4f9f45", [(0, 0, 0.23), (0.01, 0, 0.36), (0, -0.01, 0.47)], 0.018, 0.014, seg=8)
    for a, z, size in ((0.2, 0.28, 0.13), (2.9, 0.3, 0.13), (1.6, 0.33, 0.1), (4.6, 0.27, 0.11)):
        with m.at(0, 0, z, a, 1, (0, -0.55)):
            m.ball("#6a9a1f", size, (size * 0.95, 0, 0), scale=(1, 0.5, 0.16), sub=3)
    with m.at(0, -0.015, 0.5, 0, 1, (0.95, 0)):
        for i in range(10):
            a = i / 10 * TAU
            m.ball("#ffd23f", 0.07, (0.1 * math.cos(a), 0.1 * math.sin(a), 0), scale=(1.15, 0.55, 0.3), rot=(0, 0, a), sub=2)
        m.ball("#7a4a2a", 0.065, scale=(1, 1, 0.55), sub=3)


def toy_pet(m):
    """A sitting puppy."""
    fur, dark = "#c98a55", "#7d4c2e"
    m.ball(fur, 0.17, (0, 0.05, 0.16), scale=(0.95, 1.05, 1.0), sub=3)
    m.ball("#fff1dc", 0.12, (0, -0.055, 0.17), scale=(0.85, 0.7, 1.15), sub=3)
    for side in (-1, 1):
        m.ball(fur, 0.09, (side * 0.13, 0.0, 0.08), scale=(0.75, 1.2, 0.95), sub=3)
        m.ball("#fff1dc", 0.05, (side * 0.13, -0.13, 0.035), scale=(1, 1.35, 0.7), sub=2)
        m.tube(fur, [(side * 0.065, -0.09, 0.2), (side * 0.065, -0.13, 0.03)], 0.043, 0.04, seg=12)
        m.ball("#fff1dc", 0.047, (side * 0.065, -0.15, 0.03), scale=(1, 1.3, 0.65), sub=2)
        m.ball(dark, 0.1, (side * 0.17, -0.01, 0.43), scale=(0.42, 0.75, 1.15), rot=(0, side * -0.3, 0), sub=3)
        m.ball("#241c1c", 0.024, (side * 0.067, -0.168, 0.465), sub=2)
        m.ball("#ffffff", 0.008, (side * 0.067 + 0.008, -0.19, 0.475), sub=1)
    m.ball(fur, 0.165, (0, -0.02, 0.44), scale=(1.02, 0.95, 0.92), sub=3)
    m.ball("#fff1dc", 0.082, (0, -0.15, 0.4), scale=(1.1, 0.8, 0.75), sub=3)
    m.ball("#241c1c", 0.028, (0, -0.215, 0.43), scale=(1.25, 0.8, 0.85), sub=2)
    m.ball("#f0708a", 0.027, (0, -0.2, 0.36), scale=(1, 0.6, 1.2), sub=2)
    m.lathe("#d6453d", [(0.115, 0.29), (0.13, 0.305), (0.12, 0.33), (0.1, 0.33)], (0, 0.01, 0), seg=20)
    m.ball("#ffd23f", 0.027, (0, -0.125, 0.285), sub=2)


def puppy_tail(m):
    m.tube("#c98a55", [(0, 0, -0.02), (0.02, 0.09, 0.05), (0.01, 0.1, 0.16)], 0.035, 0.02, seg=10)


def toy_food(m):
    """A burger."""
    m.lathe("#e0a052", [(0, 0), (0.24, 0), (0.27, 0.03), (0.265, 0.075), (0.24, 0.085), (0, 0.085)], seg=32)
    m.lathe("#6d3b24", [(0, 0.085), (0.26, 0.085), (0.285, 0.11), (0.28, 0.15), (0.25, 0.165), (0, 0.165)], seg=32)
    with m.at(0, 0, 0, 0.5):
        m.box("#ffc83d", (0.43, 0.43, 0.02), (0, 0, 0.165), bevel=0.008)
        for a in range(4):
            with m.at(0, 0, 0, a * math.pi / 2):
                m.prism("#ffc83d", [(-0.1, 0), (0.1, 0), (0, -0.085)], 0.02, (0, -0.268, 0.178), (0, 0, 0), bevel=0.006)
    for i, (x, y, _) in enumerate(ring_points(0.24, 18)):
        m.ball("#6cbf3f", 0.052, (x, y, 0.195 + 0.012 * (i % 2)), scale=(1.1, 1.1, 0.45), sub=2)
    for x, y, _ in ring_points(0.13, 3, 0, 0.4):
        m.cyl("#e2453b", 0.125, 0.125, 0.035, (x, y, 0.2), seg=20)
    m.lathe("#e8a854", [(0.24, 0.23), (0.275, 0.245), (0.28, 0.29), (0.25, 0.37), (0.18, 0.43), (0.09, 0.46), (0, 0.47)], seg=32)
    m.cyl("#fbe3b8", 0.255, 0.255, 0.01, (0, 0, 0.228), seg=32)
    for i in range(18):
        a, k = i * 2.4, 0.05 + 0.19 * math.sqrt(i / 18)
        z = 0.235 + 0.235 * math.sqrt(max(0, 1 - (k / 0.285) ** 2))
        m.ball("#fff3d6", 0.014, (k * math.cos(a), k * math.sin(a), z), scale=(1.5, 0.9, 0.6), rot=(0, 0, a), sub=1)


def toy_shopping(m):
    with m.at(0.05, 0.03, 0, 0.12):
        m.box("#12a5a5", (0.36, 0.21, 0.4), bevel=0.018)
        m.box("#0c8080", (0.31, 0.16, 0.012), (0, 0, 0.394), bevel=0)
        m.puff("#ffffff", heart(0.0055, 0, 0.2), 0.05, (0, -0.105, 0), middle=(0, 0.2))
        for y in (-0.105, 0.105):
            m.tube("#fff4e0", [(-0.08, y, 0.36), (-0.08, y, 0.47), (-0.045, y, 0.53), (0.045, y, 0.53), (0.08, y, 0.47), (0.08, y, 0.36)], 0.013, 0.013, seg=8)
    with m.at(-0.19, -0.12, 0, -0.25):
        m.box("#ff8fab", (0.2, 0.13, 0.22), bevel=0.014)
        m.box("#ffffff", (0.202, 0.132, 0.04), (0, 0, 0.09), bevel=0.004)
        for y in (-0.065, 0.065):
            m.tube("#ffffff", [(-0.045, y, 0.2), (-0.035, y, 0.29), (0.035, y, 0.29), (0.045, y, 0.2)], 0.009, 0.009, seg=8)


def toy_money(m):
    """A piggy bank."""
    pink, deep = "#f59ab5", "#e0718f"
    with m.at(0, 0, 0, -0.35):
        m.ball(pink, 0.215, (0, 0, 0.27), scale=(1.2, 0.95, 0.95), sub=4, grad=0.22, vary=0)
        for x in (-0.13, 0.13):
            for y in (-0.1, 0.1):
                m.cyl(deep, 0.05, 0.055, 0.13, (x, y, 0), seg=14)
        m.lathe(pink, [(0.085, 0), (0.09, 0.05), (0.08, 0.07), (0, 0.07)], (0.225, 0, 0.27), rot=(0, math.pi / 2, 0), seg=20)
        for side in (-1, 1):
            m.ball(deep, 0.018, (0.293, side * 0.03, 0.28), scale=(0.5, 0.9, 1.3), sub=2)
            m.ball("#2b2030", 0.02, (0.205, side * 0.105, 0.355), sub=2)
            m.ball(deep, 0.065, (0.1, side * 0.12, 0.465), scale=(0.5, 0.9, 1.1), rot=(side * -0.5, 0.2, 0), sub=2)
        m.tube(deep, [(-0.25, 0, 0.3), (-0.3, 0.02, 0.33), (-0.31, -0.02, 0.37), (-0.28, 0.01, 0.39)], 0.014, 0.01, seg=8)
        m.box("#8a3a52", (0.12, 0.022, 0.012), (0, 0, 0.468), bevel=0.004, grad=0)
        with m.at(0, 0, 0.545, 0, 1, (math.pi / 2, 0)):
            m.lathe("#ffc92e", [(0, -0.018), (0.085, -0.018), (0.092, 0), (0.085, 0.018), (0, 0.018)], seg=28)
            m.lathe("#e6a812", [(0.055, 0.019), (0.062, 0.024), (0.069, 0.019)], seg=24)
    for i, (x, y) in enumerate(((0.22, -0.2), (0.22, -0.2), (0.1, -0.26))):
        m.lathe("#ffc92e", [(0, 0), (0.065, 0), (0.07, 0.015), (0.065, 0.03), (0, 0.03)], (x + 0.006 * i, y, 0.03 * (i % 2)), seg=22)


def toy_car(m):
    with m.at(0, 0, 0, -0.35):
        body = [(-0.31, 0.08), (0.31, 0.08), (0.325, 0.17), (0.29, 0.235), (0.16, 0.25), (-0.27, 0.255), (-0.315, 0.2)]
        m.prism("#d63a34", body, 0.3, bevel=0.028)
        m.prism("#bfe6f7", [(-0.21, 0.24), (0.17, 0.24), (0.08, 0.395), (-0.15, 0.4)], 0.262, bevel=0.018)
        m.prism("#d63a34", [(-0.165, 0.385), (0.095, 0.385), (0.075, 0.425), (-0.145, 0.43)], 0.275, bevel=0.016)
        for x in (-0.03,):
            m.box("#d63a34", (0.032, 0.272, 0.16), (x, 0, 0.24), bevel=0.006)
        for x in (-0.185, 0.185):
            for side in (-1, 1):
                with m.at(x, side * 0.145, 0.085, 0, 1, (math.pi / 2, 0)):
                    m.lathe("#2b2f3f", [(0, -0.035), (0.07, -0.035), (0.085, -0.02), (0.085, 0.02), (0.07, 0.035), (0, 0.035)], seg=22)
                    m.lathe("#e6ebf5", [(0, side * 0.036), (0.04, side * 0.036), (0.045, side * 0.028)], seg=16)
        for side in (-1, 1):
            m.ball("#fff2b8", 0.033, (0.31, side * 0.1, 0.185), scale=(0.5, 1, 1), sub=2, mat="glow")
            m.ball("#ff8a70", 0.025, (-0.313, side * 0.11, 0.2), scale=(0.4, 1, 1), sub=2)
        m.box("#f4f6fb", (0.05, 0.31, 0.04), (0.315, 0, 0.085), bevel=0.014)
        m.box("#f4f6fb", (0.05, 0.31, 0.04), (-0.31, 0, 0.085), bevel=0.014)
        # Luggage on the roof
        m.box("#a8713f", (0.17, 0.17, 0.075), (-0.04, 0, 0.43), bevel=0.02)
        m.box("#f2b33d", (0.1, 0.14, 0.05), (-0.03, 0, 0.503), bevel=0.016)


def toy_music(m):
    """A guitar, leaning back."""
    with m.at(0.03, 0.02, 0.0, 0, 0.98, (-0.12, 0.3)):
        outline = []
        for i in range(48):
            a = i / 48 * TAU
            z = math.cos(a)
            wide = 0.185 - 0.045 * z - 0.05 * math.exp(-((z - 0.15) / 0.3) ** 2)
            outline.append((wide * math.sin(a) * 1.05, 0.18 + 0.18 * z))
        m.prism("#8a2f7c", outline, 0.1, bevel=0.018)
        m.prism("#e8a24a", [(x * 0.9, 0.18 + (z - 0.18) * 0.91) for x, z in outline], 0.115, bevel=0.01)
        m.cyl("#3a2433", 0.052, 0.052, 0.01, (0, -0.054, 0.225), (math.pi / 2, 0, 0), seg=24, grad=0)
        m.box("#5a3040", (0.12, 0.02, 0.026), (0, -0.064, 0.085), bevel=0.006)
        m.box("#5a3040", (0.046, 0.034, 0.36), (0, -0.055, 0.27), bevel=0.008)
        for i in range(6):
            m.box("#f2d9a0", (0.047, 0.036, 0.005), (0, -0.0555, 0.36 + i * 0.043), bevel=0)
        m.prism("#8a2f7c", [(-0.034, 0.62), (0.034, 0.62), (0.05, 0.74), (0.02, 0.755), (-0.02, 0.755), (-0.05, 0.74)], 0.036, (0, -0.05, 0), bevel=0.008)
        for side in (-1, 1):
            for z in (0.655, 0.7):
                m.ball("#ffd23f", 0.015, (side * 0.056, -0.05, z), sub=2)
        for x in (-0.012, 0, 0.012):
            m.tube("#fffaf0", [(x, -0.082, 0.09), (x, -0.078, 0.64)], 0.0022, 0.0022, seg=4)
    with m.at(-0.22, -0.08, 0.02):
        m.ball("#c03fa6", 0.05, (0, 0, 0.045), scale=(1.25, 0.8, 0.95), rot=(0, -0.3, 0), sub=3)
        m.cyl("#c03fa6", 0.013, 0.013, 0.2, (0.047, 0, 0.05), seg=8)
        m.puff("#c03fa6", [(0.04, 0.25), (0.13, 0.2), (0.135, 0.13), (0.095, 0.18), (0.04, 0.19)], 0.03, middle=(0.07, 0.205))


def toy_film(m):
    """Popcorn and a clapperboard."""
    with m.at(0.12, -0.02, 0):
        m.lathe(("#e2453b", "#fffaf0"), [(0.115, 0), (0.165, 0.29)], seg=32, stripes=16, grad=0.1)
        m.lathe("#fffaf0", [(0.16, 0.285), (0.172, 0.295), (0.165, 0.31), (0.15, 0.29), (0, 0.28)], seg=32)
        for i in range(26):
            a, k = i * 2.4, 0.145 * math.sqrt(i / 26)
            z = 0.31 + 0.1 * (1 - (k / 0.16) ** 2)
            for q in range(3):
                m.ball(("#fff6d8", "#ffe9a8", "#ffffff")[(i + q) % 3], 0.026, (k * math.cos(a) + 0.019 * math.cos(q * 2.1 + i), k * math.sin(a) + 0.019 * math.sin(q * 2.1 + i), z + 0.008 * q), sub=2)
    with m.at(-0.13, 0.03, 0, 0.3, 1, (-0.18, 0)):
        m.box("#2f3648", (0.36, 0.035, 0.24), bevel=0.012)
        for z in (0.08, 0.15):
            m.box("#dfe4ef", (0.3, 0.038, 0.007), (0, 0, z), bevel=0)
        for lift, z in ((0.0, 0.245), (-0.32, 0.3)):
            with m.at(-0.18, 0, z, 0, 1, (0, lift)):
                m.box("#2f3648", (0.36, 0.04, 0.045), (0.18, 0, 0), bevel=0.008)
                for i in range(4):
                    m.prism("#ffffff", [(0.03 + i * 0.09, 0.002), (0.07 + i * 0.09, 0.002), (0.05 + i * 0.09, 0.043), (0.01 + i * 0.09, 0.043)], 0.043)


# Big single things

def balloon(m):
    profile = [(0.16, 0.95), (0.3, 1.12), (0.62, 1.5), (0.82, 1.95), (0.84, 2.3), (0.7, 2.68), (0.4, 2.95), (0.01, 3.04)]
    m.lathe(("#e23f44", "#fff6e6"), profile, seg=24, stripes=12, smooth=True, vary=0)
    m.lathe("#f7b733", [(0.835, 2.03), (0.87, 2.1), (0.87, 2.2), (0.85, 2.26)], seg=24)
    m.lathe("#a8713f", [(0.0, 0.3), (0.19, 0.3), (0.23, 0.62), (0.18, 0.62), (0.16, 0.4), (0, 0.4)], seg=12, vary=0.1)
    m.lathe("#7a4a2a", [(0.225, 0.58), (0.25, 0.62), (0.225, 0.66)], seg=12)
    for i in range(4):
        a = i * math.pi / 2 + 0.78
        m.tube(DARK, [(0.2 * math.cos(a), 0.2 * math.sin(a), 0.62), (0.18 * math.cos(a), 0.18 * math.sin(a), 0.98)], 0.01, 0.01, seg=4)
    m.ball("#ffb52e", 0.06, (0, 0, 0.88), scale=(1, 1, 1.8), sub=1, mat="glow")
    m.cyl("#e23f44", 0.0, 0.07, 0.26, (0, 0, 0.0), seg=8)


def cloud(m):
    low, high = rgb("#c3d3f0"), rgb("#ffffff")

    def paint(co):
        return low.lerp(high, min(1, max(0, 0.45 + co.z * 0.5)))

    for x, y, z, r in ((0, 0, 0.1, 1.3), (1.4, 0.2, -0.2, 1.0), (-1.4, -0.1, -0.2, 1.05), (2.4, 0, -0.5, 0.65), (-2.4, 0.2, -0.45, 0.7),
                       (0.6, 0.9, -0.3, 0.9), (-0.6, -0.8, -0.35, 0.9), (0.75, -0.5, 0.45, 0.75), (-0.8, 0.4, 0.5, 0.7), (3.0, -0.1, -0.65, 0.4)):
        m.ball("#ffffff", r, (x, y, z), sub=3, scale=(1.1, 1, 0.75), rough=0.16, vary=0, grad=0.05, paint=paint)


def board(m):
    """The notice board, hinged at the bottom so that it can lean back. The app adds the papers."""
    m.box("#ffbf74", (5.9, 0.14, 3.75), (0, 0, 0.22), bevel=0.02, vary=0, grad=0.04)
    cream, red = "#ffe6b8", "#e2574c"
    for x in (-3.02, 3.02):
        m.box(cream, (0.3, 0.34, 4.15), (x, 0, 0.02), bevel=0.09)
        m.ball("#f7b733", 0.2, (x, 0, 4.27))
    for z in (0.02, 3.88):
        m.box(cream, (6.1, 0.3, 0.28), (0, 0, z), bevel=0.08)
    # The sign, with two arms that carry it.
    for x in (-1.3, 1.3):
        m.box(cream, (0.18, 0.14, 0.6), (x, 0.02, 4.0), bevel=0.03)
    m.prism(cream, rounded(4.3, 1.24, 0.5, 0, 4.3), 0.2, bevel=0.05)
    m.prism(red, rounded(4.06, 1.0, 0.4, 0, 4.42), 0.28, bevel=0.04)
    with m.at(0, -0.15, 4.66):
        m.text("#ffffff", "Notices", 0.82, 0.03, FONT)
    # Lanterns on brackets at both ends.
    for side in (-1, 1):
        x = side * 3.52
        m.tube(DARK, [(side * 3.1, -0.05, 3.7), (side * 3.3, -0.05, 3.86), (x, -0.05, 3.78)], 0.045, 0.04, seg=6)
        m.cyl(DARK, 0.2, 0.05, 0.16, (x, -0.05, 3.56), seg=8)
        m.cyl(WINDOW, 0.13, 0.17, 0.34, (x, -0.05, 3.22), seg=8, mat="glow")
        m.cyl(DARK, 0.17, 0.17, 0.06, (x, -0.05, 3.16), seg=8)
        m.halo(x, -0.1, 3.4, 2.6)
    # A window box full of flowers along the foot.
    m.box(red, (5.5, 0.42, 0.34), (0, -0.36, -0.2), bevel=0.06)
    m.box("#6b4a35", (5.3, 0.3, 0.05), (0, -0.36, 0.13), bevel=0.01)
    colors = ("#ffffff", "#ffd23f", "#ff8fb3", "#8fb8ff")
    for i in range(20):
        with m.at(-2.55 + i * 0.268, -0.4 + 0.1 * (i % 2), 0.12, i * 1.3, 1.25):
            m.ball("#5aa84a", 0.13, (0, 0, 0.03), rough=0.4, sub=1)
            flower(colors[i % 4], "#f08a24" if i % 4 == 1 else "#ffd84d", 0.15 + 0.03 * (i % 3), 0.055)(m)


def wagon(m):
    """What the notice board rides on. Its wheels are separate, so that they can turn."""
    m.box(WOOD, (6.5, 1.15, 0.24), (0, 0.1, 0.98), bevel=0.06)
    for x in (-WHEEL_X, WHEEL_X):
        m.cyl(DARK, 0.08, 0.08, 1.5, (x, 0.85, 0.72), (math.pi / 2, 0, 0), seg=10)
        m.box(BARK, (0.24, 0.9, 0.34), (x, 0.1, 0.7), bevel=0.04)
    # Props that hold the board from behind.
    for x in (-2.2, 2.2):
        m.tube(BARK, [(x, 0.6, 1.1), (x, 0.55, 3.0)], 0.09, 0.09)
    # The shafts, resting on the ground.
    for y in (-0.25, 0.45):
        m.tube(WOOD, [(3.1, y, 1.08), (3.9, y, 0.95), (4.7, y, 0.35)], 0.085, 0.07)
    m.tube(WOOD, [(4.65, -0.32, 0.38), (4.65, 0.52, 0.38)], 0.075, 0.075)


WHEEL_X = 2.25


def wheel(m):
    turned = (math.pi / 2, 0, 0)
    m.lathe("#e2574c", [(0.56, -0.08), (0.72, -0.08), (0.72, 0.08), (0.56, 0.08), (0.56, -0.08)], seg=28, rot=turned, vary=0, grad=0)
    m.cyl("#f7b733", 0.16, 0.13, 0.17, (0, 0.05, 0), turned, seg=14, grad=0)
    for i in range(8):
        a = i / 8 * TAU
        m.tube("#fff4dc", [(0, 0, 0), (0.6 * math.cos(a), 0, 0.6 * math.sin(a))], 0.05, 0.05, seg=6, grad=0)


def today(m):
    """A little sun on a post. It stands on the rim of the garden, at today's place in the year."""
    m.cyl("#8b8d9b", 0.3, 0.22, 0.14, seg=14)
    m.cyl("#fff4dc", 0.07, 0.06, 1.15, seg=10)
    with m.at(0, 0, 1.62):
        for i in range(10):
            a = i / 10 * TAU
            with m.at(tilt=(0, a)):
                m.prism("#ff9f1c", [(-0.13, 0.42), (0.13, 0.42), (0, 0.72)], 0.12, bevel=0.02, grad=0)
        m.lathe("#ffc928", [(0, 0.13), (0.3, 0.11), (0.42, 0.0), (0.3, -0.11), (0, -0.13)][::-1], seg=24, rot=(math.pi / 2, 0, 0), grad=0, vary=0)


# Clumps of leaves: a few in the middle, the rest over a wide dome. Place and size.
CROWN = [((0, 0, 7.6), 2.4), ((1.5, 0.5, 7.0), 1.9), ((-1.3, 0.9, 7.0), 1.9), ((-0.2, -1.5, 7.0), 1.9)]
for count, reach, height, size in ((11, 3.75, 6.5, 1.4), (9, 3.2, 7.8, 1.5), (6, 1.9, 8.9, 1.5), (1, 0, 9.5, 1.4)):
    for i in range(count):
        angle = (i + 0.37 * count) / count * TAU
        out = reach * (1 + 0.07 * math.sin(i * 2.7))
        CROWN.append(((math.cos(angle) * out, math.sin(angle) * out, height + 0.35 * math.sin(i * 1.9)),
                      size * (1 + 0.1 * math.sin(i * 3.1))))


def leaves(m):
    """One clump: a dark heart with a coat of leaves."""
    m.ball("#d2d2d2", 0.88, rough=0.25, sub=2, vary=0, grad=0.25, mat="leaf")
    count = 240
    for i in range(count):
        z = 1 - (2 * i + 1) / count
        r, a = math.sqrt(1 - z * z), i * 2.399963
        out = Vector((r * math.cos(a), r * math.sin(a), z))
        # Lying on the clump like a shingle, its tip lifted.
        side = out.cross(Vector((math.sin(i * 7.1), math.cos(i * 5.3), 0.4))).normalized()
        along = (side.cross(out) + out * m.random.uniform(0.15, 0.5)).normalized()
        foot = out * m.random.uniform(0.84, 0.93)
        length = m.random.uniform(0.26, 0.36)
        bm = bmesh.new()
        points = [bm.verts.new(p) for p in (
            foot, foot + (along * 0.3 + side * 0.3) * length, foot + (along * 0.68 + side * 0.27) * length,
            foot + along * length, foot + (along * 0.68 - side * 0.27) * length, foot + (along * 0.3 - side * 0.3) * length)]
        face = bm.faces.new(points)
        face.normal_update()
        if face.normal.dot(out) < 0:
            face.normal_flip()
        m.add(bm, "#ffffff", vary=0.05, grad=0.06, mat="leaf")


def great_tree(m):
    m.tube(BARK, [(0, 0, -0.1), (0.05, 0, 0.7), (0.16, 0, 1.6), (-0.08, 0.1, 3), (0.1, 0, 4.8), (0, 0, 7.6)], 1.2, 0.25, seg=20, vary=0.02)
    for i in range(8):
        a = i / 8 * TAU + 0.35
        m.tube(BARK, [(math.cos(a) * r, math.sin(a) * r, z) for r, z in ((0.45, 1.5), (0.85, 0.7), (1.3, 0.25), (2.0, -0.1))], 0.42, 0.12, seg=12, vary=0.03)
    for i, ((x, y, z), _) in enumerate(CROWN[4:24:2]):
        start = 2.7 + (i % 3) * 0.55
        m.tube(BARK, [(0, 0, start), (x * 0.4, y * 0.4, start + 1.2), (x * 0.75, y * 0.75, z - 1.1), (x, y, z)], 0.4, 0.12, seg=10, vary=0.03)
    # Someone lives here.
    with m.at(0.1, -1.1, 0.0, 0.1):
        m.prism("#6b3f28", rounded(0.86, 1.36, 0.42), 0.3, bevel=0.03)
        m.prism("#e2574c", rounded(0.68, 1.24, 0.33), 0.36, bevel=0.03)
        m.ball("#ffd23f", 0.055, (0.21, -0.2, 0.6))
        m.box("#8b8d9b", (1.1, 0.5, 0.12), (0, -0.25, -0.02), bevel=0.04)
        m.cyl("#6b3f28", 0.34, 0.34, 0.14, (0.05, 0.16, 2.25), (math.pi / 2, 0, 0), seg=20)
        m.cyl(WINDOW, 0.25, 0.25, 0.16, (0.05, 0.16, 2.25), (math.pi / 2, 0, 0), seg=20, mat="glow")
        m.box("#6b3f28", (0.05, 0.2, 0.5), (0.05, 0.09, 2.0), bevel=0.01)
        m.box("#6b3f28", (0.5, 0.2, 0.05), (0.05, 0.09, 2.22), bevel=0.01)
        m.halo(0.05, -0.3, 2.25, 2.6)
    # A swing, for the view.
    for x, y in ((2.95, 1.75), (3.45, 0.95)):
        m.tube(DARK, [(x, y, 6.4), (x, y, 1.0)], 0.025, 0.025, seg=4)
    m.box(WOOD, (1.1, 0.42, 0.09), (3.2, 1.35, 0.95), (0, 0, -1.01))
    # Lanterns in the branches.
    for i in range(9):
        a, r, z = i / 9 * TAU + 0.2, 3.6 + 0.7 * (i % 2), 4.0 + 0.45 * (i % 3)
        x, y = r * math.cos(a), r * math.sin(a)
        m.tube(DARK, [(x, y, 6.2), (x, y, z + 0.2)], 0.018, 0.018, seg=4)
        m.cyl(DARK, 0.12, 0.05, 0.08, (x, y, z + 0.17), seg=10)
        m.ball(("#ffc95c", "#ff9d7a", "#ffe08a")[i % 3], 0.19, (x, y, z), scale=(1, 1, 1.15), mat="glow")
        m.halo(x, y, z, 1.9)


def slab(m, color, r1, r2, a1, a2, z, height, bevel=0.035):
    """A paving stone cut from a ring."""
    bm = bmesh.new()
    steps = max(2, round((a2 - a1) * r2 / 0.45))
    line = [a1 + (a2 - a1) * i / steps for i in range(steps + 1)]
    edge = [(r1, a) for a in line] + [(r2, a) for a in reversed(line)]
    low, high = ([bm.verts.new((r * math.cos(a), r * math.sin(a), h)) for r, a in edge] for h in (z, z + height))
    top = bm.faces.new(high)
    for i in range(len(edge)):
        j = (i + 1) % len(edge)
        bm.faces.new((low[i], low[j], high[j], high[i]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bmesh.ops.bevel(bm, geom=top.edges[:], offset=bevel, segments=2, profile=0.6, affect="EDGES")
    m.add(bm, color, vary=0.05, grad=0.05)


def garden(m):
    """The island in the middle: the great tree, a round walk, and a verge for the ring of months."""
    island(m, "#86ab69", "#648850", 10.9, -10.9, 10.9, 10.9, 6.5, square=2)
    great_tree(m)

    # The walk, where the notice wagon goes round. Sand fills the joints.
    m.lathe("#cdbf9f", [(7.55, 0.03), (5.05, 0.03)], seg=96, vary=0, grad=0)
    for r1, r2, count, turn in ((5.0, 5.28, 40, 0.0), (5.33, 6.28, 30, 0.1), (6.33, 7.28, 34, 0.02), (7.33, 7.6, 56, 0.0)):
        kerb = r2 - r1 < 0.5
        for i in range(count):
            a, gap = (i / count) * TAU + turn, 0.025 / r2
            tone = "#c9bca6" if kerb else ("#f1e6d0", "#eadcc3", "#f6eddb")[(i * 7 + count) % 3]
            slab(m, tone, r1, r2, a + gap, a + TAU / count - gap, -0.05, 0.16 if kerb else 0.11)

    # Flower beds around the roots, open at the door.
    beds = ("#ff7fa8", "#ffffff", "#ffd23f", "#a98bf0", "#ff9d5c")
    for i in range(86):
        a = -math.pi / 2 + m.random.uniform(0.42, TAU - 0.42)
        r = m.random.uniform(2.15, 3.0)
        with m.at(r * math.cos(a), r * math.sin(a), 0, a, m.random.uniform(1.2, 1.9)):
            color = beds[int(a / TAU * 15) % 5]
            flower(color, "#f08a24" if color == "#ffd23f" else "#ffd84d")(m)
    for i in range(15):
        a = -math.pi / 2 + 0.5 + i / 14 * (TAU - 1.0)
        m.ball("#5da648", 0.36, (3.3 * math.cos(a), 3.3 * math.sin(a), 0.1), rough=0.35, sub=2, scale=(1, 1, 0.8), mat="leaf")
    for i in range(5):
        m.ball("#d9cfbd", 0.34, (0.1 + 0.2 * math.sin(i * 1.7), -1.95 - i * 0.68, 0), scale=(1.25, 0.8, 0.2), rough=0.2)
    for i in range(4):
        a = i / 4 * TAU + math.pi / 4
        bench(m, 4.35 * math.cos(a), 4.35 * math.sin(a), a - math.pi / 2 + math.pi)

    # Lamps, bushes and flowers along the rim, between the months.
    for i in range(12):
        a = (i + 0.5) / 12 * TAU
        x, y = 10.25 * math.cos(a), 10.25 * math.sin(a)
        if i % 2:
            lamp(m, x, y, 1.15)
        else:
            m.ball("#5da648", 0.42, (x, y, 0.12), rough=0.35, sub=2, mat="leaf")
            m.ball("#6fb955", 0.3, (x * 0.995 + 0.35 * math.sin(a), y * 0.995 - 0.35 * math.cos(a), 0.08), rough=0.35, sub=2, mat="leaf")
    for make, count in ((tuft("#5d9f3d"), 26), (flower("#ffffff"), 16), (flower("#ff8fb3"), 14), (flower("#ffd23f", "#f08a24"), 14)):
        for _ in range(count):
            a, r = m.random.uniform(0, TAU), m.random.uniform(9.95, 10.5)
            with m.at(r * math.cos(a), r * math.sin(a), 0, a, m.random.uniform(1.1, 1.7)):
                make(m)


def halos(m, index):
    """Where lights glow at night, as empties for the app to read."""
    spots = []
    for i, (place, size) in enumerate(m.halos):
        spot = bpy.data.objects.new(f"halo_{index}_{i}", None)
        bpy.context.collection.objects.link(spot)
        spot.location, spot.scale = place, (size,) * 3
        spots.append(spot)
    return spots


def app_icon(m):
    """A page of a calendar with a tree growing on it."""
    m.box("#7cc35a", (1.16, 1.16, 0.16), bevel=0.07)
    m.box("#a06f4b", (1.06, 1.06, 0.14), (0, 0, -0.12), bevel=0.05)
    m.box("#4f7cc9", (0.98, 0.98, 0.1), (0, 0, 0.14), bevel=0.04)
    for row in range(3):
        for column in range(3):
            today = (row, column) == (0, 2)
            m.box("#e23f44" if today else "#ffffff", (0.25, 0.25, 0.09), ((column - 1) * 0.29, (row - 1) * 0.29 - 0.03, 0.21), bevel=0.03)
    with m.at(-0.02, 0.2, 0.26, 0, 0.5):
        leafy(m, 0, 0, 1.0, "#f58fb8")


def month_page(m, color, first):
    """A calendar for the pictures of the islands; in the app the scene draws its own."""
    m.box(color, (7.5, 6.05, 0.22), (0, 0.12, 0), bevel=0.1, vary=0, grad=0.05)
    for day in range(30):
        row, column = divmod(first + day, 7)
        if row < 5:
            planned = day in (4, 11, 12, 22)
            m.box(color if planned else "#e8e6df", (0.86, 0.8, 0.2), (column - 3, 1.85 - row, 0.2), bevel=0.06, vary=0.01, grad=0.22)


SCENES = [january, february, march, april, may, june, july, august, september, october, november, december]


def month(i):
    m = Model(f"month_{i}", 40 + i)
    island(m, *GROUNDS[i], icy=i in (0, 1, 11))
    SCENES[i](m)
    return m


def main():
    if "--art" in ARGS:
        names = ARGS[ARGS.index("--art") + 1].split(",")
        shoot = None
        if "months" in names or "all" in names:
            islands = [month(i).build() for i in range(12)]
            shoot = studio()
            month_pictures(islands, shoot)
        return pictures(names, shoot)
    MONTHS = "January February March April May June July August September October November December".split()
    TOYS = {name[4:]: make for name, make in globals().items() if name.startswith("toy_")}
    made, toys, islands = [], [], []

    for i in range(12):
        m = month(i)
        islands.append(m.build())
        made += halos(m, i)
        sign = Model(f"sign_{i}")
        sign.text("#ffffff", MONTHS[i], 1.45, 0.13, FONT)
        made.append(sign.build(ao=False))
    m = Model("blades")
    blades(m)
    blade = m.build()
    # An empty holds the hub, so that turning it is not upset by mesh compression.
    hub = bpy.data.objects.new("hub", None)
    bpy.context.collection.objects.link(hub)
    hub.location = (1.9, 5.0, 1.97)
    blade.parent = hub
    made += [hub, blade]

    for name, make in TOYS.items():
        m = Model(f"toy_{name}")
        make(m)
        toys.append(m.build(reach=0.3, rays=48))
        if name == "pet":
            m = Model("tail")
            puppy_tail(m)
            tail = m.build(reach=0.2)
            wag = bpy.data.objects.new("wag", None)
            bpy.context.collection.objects.link(wag)
            wag.location, wag.parent, tail.parent = (0, 0.19, 0.11), toys[-1], wag
            made += [wag, tail]
    for name, make in (("balloon", balloon), ("cloud", cloud), ("board", board), ("wagon", wagon), ("wheel", wheel), ("today", today)):
        m = Model(name)
        make(m)
        made.append(m.build(reach=0.5 if name == "board" else 1.2))
        if name == "board":
            made += halos(m, 13)
    m = Model("tree", 5)
    garden(m)
    made.append(m.build())
    made += halos(m, 12)
    m = Model("leaf", 9)
    leaves(m)
    made.append(m.build(reach=0.5))
    for i, (place, size) in enumerate(CROWN):
        spot = bpy.data.objects.new(f"crown_{i}", None)
        bpy.context.collection.objects.link(spot)
        spot.location, spot.scale = place, (size,) * 3
        made.append(spot)

    made += critters()

    everything = islands + made + toys
    print("triangles", sum(len(p.vertices) - 2 for o in everything if o.type == "MESH" for p in o.data.polygons))
    path = os.path.join(HERE, "..", "tmp", "world.raw.glb")
    os.makedirs(os.path.dirname(path), exist_ok=True)
    scene = bpy.context.scene
    scene.render.fps, scene.frame_start, scene.frame_end = 12, 0, LOOP * 12
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_yup=True, export_vertex_color="ACTIVE",
                              export_texcoords=False, export_animations=True,
                              export_animation_mode="SCENE", export_force_sampling=True, export_frame_range=True, export_materials="EXPORT")
    render(everything, toys, islands)


def studio():
    """Light and camera for every picture. Returns what points the camera, and the ground for shadows."""
    scene = bpy.context.scene
    scene.render.engine = "CYCLES"
    try:
        settings = bpy.context.preferences.addons["cycles"].preferences
        settings.compute_device_type = "OPTIX"
        settings.get_devices()
        for device in settings.devices:
            device.use = device.type == "OPTIX"
        scene.cycles.device = "GPU"
    except (KeyError, TypeError):
        print("no fast graphics card, rendering on the processor")
    scene.cycles.samples = 160
    scene.cycles.use_denoising = True
    scene.view_settings.view_transform = "Standard"
    scene.world = scene.world or bpy.data.worlds.new("World")
    scene.world.use_nodes = True
    back = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
    back.inputs[0].default_value, back.inputs[1].default_value = (0.9, 0.94, 1, 1), 0.62
    # A satin coat, which the models in the scene don't have.
    for name in ("paint", "leaf"):
        shader = next(n for n in bpy.data.materials[name].node_tree.nodes if n.type == "BSDF_PRINCIPLED")
        shader.inputs["Roughness"].default_value = 0.42
        shader.inputs["Coat Weight"].default_value = 0.3 if name == "paint" else 0
        shader.inputs["Coat Roughness"].default_value = 0.22
    # A warm sun from the left and a cool one from behind, which draws the edges.
    for energy, angle, turn, color in ((2.1, 0.45, (0.7, -0.5, 0), (1, 0.97, 0.92)), (0.8, 0.6, (-0.9, 0.7, 0), (0.85, 0.92, 1))):
        sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
        sun.data.energy, sun.data.angle, sun.data.color, sun.rotation_euler = energy, angle, color, turn
        bpy.context.collection.objects.link(sun)
    camera = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    bpy.context.collection.objects.link(camera)
    scene.camera = camera
    camera.data.type = "ORTHO"
    scene.render.film_transparent = True

    def shoot(path, target, direction, size, width, height):
        direction = Vector(direction).normalized()
        camera.location = Vector(target) + direction * 60
        camera.rotation_euler = (-direction).to_track_quat("-Z", "Y").to_euler()
        camera.data.ortho_scale = size
        scene.render.resolution_x, scene.render.resolution_y = width, height
        form = scene.render.image_settings
        form.file_format = "WEBP" if path.endswith("webp") else "PNG"
        form.color_mode, form.quality = "RGBA", 88
        scene.render.filepath = path
        bpy.ops.render.render(write_still=True)

    return shoot


def fade(path):
    """Lets a picture's shadow run out before its edge, where it would show as a box."""
    image = bpy.data.images.load(path)
    width, height = image.size
    pixels = np.empty(width * height * 4, dtype=np.float32)
    image.pixels.foreach_get(pixels)
    pixels = pixels.reshape(height, width, 4)
    x, y = np.meshgrid((np.arange(width) + 0.5) / width, (np.arange(height) + 0.5) / height)
    room = np.clip(np.minimum(np.minimum(x, 1 - x), np.minimum(y, 1 - y)) / 0.17, 0, 1)
    room = room * room * (3 - 2 * room)
    # Shadows are black and see-through; the thing itself is left alone.
    alpha = pixels[..., 3]
    solid = np.clip((np.maximum(alpha, pixels[..., :3].max(axis=2) * 3) - 0.5) / 0.35, 0, 1)
    pixels[..., 3] = alpha * (solid + (1 - solid) * room)
    image.pixels.foreach_set(pixels.ravel())
    image.save(filepath=path, quality=88)
    bpy.data.images.remove(image)


def month_pictures(islands, shoot):
    for thing in islands:
        thing.hide_render = True
    for i, thing in enumerate(islands):
        m = Model("page")
        month_page(m, PAGES[i], (i * 3 + 2) % 5)
        page = m.build(reach=0.4)
        thing.hide_render = False
        shoot(os.path.join(PUBLIC, "art", f"month-{i + 1}.webp"), (0, 1.35, 0.4), (0.2, -0.72, 0.58), 12.3, 480, 480)
        thing.hide_render = page.hide_render = True


def pictures(names, shoot=None):
    """The set of art.py, each on its own with a soft shadow under it."""
    made = []
    for make, view in ART.items():
        name = make.__name__.replace("_", "-")
        if name not in names and "all" not in names:
            continue
        m = Model(name)
        m.rims = True
        make(m, FONT) if make.__name__ == "keyboard" else make(m)
        made.append((m.build(reach=0.6, rays=48), view))
    shoot = shoot or studio()
    bpy.ops.mesh.primitive_plane_add(size=30)
    ground = bpy.context.object
    ground.is_shadow_catcher = True
    # From nearly overhead, so that the shadows stay inside the picture.
    lights = [thing for thing in bpy.data.objects if thing.type == "LIGHT"]
    lights[0].rotation_euler, lights[0].data.angle = (0.42, -0.24, 0), 0.9
    lights[1].rotation_euler, lights[1].data.energy = (0.95, -0.55, 0), 0.7
    lights[1].data.use_shadow = False
    for thing, _ in made:
        thing.hide_render = True
    for thing, (target, size, (width, height)) in made:
        thing.hide_render = False
        path = os.path.join(PUBLIC, "art", thing.name + ".webp")
        shoot(path, target, (0.3, -0.84, 0.42), size, width, height)
        fade(path)
        thing.hide_render = True
    ground.hide_render = True


def render(everything, toys, islands):
    scene = bpy.context.scene
    shoot = studio()
    for toy in toys:
        for thing in everything:
            thing.hide_render = thing is not toy and toy not in (thing.parent, thing.parent and thing.parent.parent)
        shoot(os.path.join(PUBLIC, "toys", toy.name.replace("toy_", "") + ".png"), (0, 0, 0.31), (0.25, -0.85, 0.45), 0.86, 176, 176)

    m = Model("icon")
    app_icon(m)
    icon = m.build(reach=0.8, rays=64)
    for thing in everything:
        thing.hide_render = True
    shoot(os.path.join(PUBLIC, "icons", "icon.png"), (0, 0, 0.5), (0.32, -0.8, 0.5), 2.05, 1024, 1024)
    icon.hide_render = True

    month_pictures(islands, shoot)
    pictures(["all"], shoot)

    if "--preview" in ARGS:
        scene.render.film_transparent = False
        tops = [(thing, thing.parent and thing.parent.parent or thing.parent or thing) for thing in everything]
        for thing, top in tops:
            month = top.name.split("_")[1] if top.name.startswith("pet_") else None
            thing.hide_render = thing not in islands and month is None
            if month and thing is top:
                # Their paths are relative to the island, so carry them there by a parent.
                holder = bpy.data.objects.new("holder", None)
                bpy.context.collection.objects.link(holder)
                holder.location = ((int(month) % 4) * 11, -(int(month) // 4) * 15, 0)
                thing.parent = holder
        for i, thing in enumerate(islands):
            thing.matrix_world = Matrix.Translation(((i % 4) * 11, -(i // 4) * 15, 0))
        scene.cycles.samples = 20
        shoot(os.path.abspath(ARGS[ARGS.index("--preview") + 1]), (16.5, -14, 0), (0, -0.62, 0.78), 46, 1800, 1500)


main()
