"""Pictures for the parts of the app that aren't 3D: dialogs, panels, the timeline and the dashboard.

They share a small palette and stand on the same plinth, so that they read as one set.
Each function builds one picture; build.py renders it to public/art/<name>.webp.
"""
import math

from mathutils import Vector

from kit import TAU

INK, SLATE, MIST, PAPER = "#26324a", "#5f6d8c", "#dfe6f1", "#ffffff"
BLUE, SKY, NAVY = "#3f73c4", "#8fb4ea", "#2c4f8c"
AMBER, CORAL, GREEN, VIOLET, PINK = "#f2b33d", "#e2624f", "#3fa67a", "#8069d6", "#ea7fa8"


def rounded(w, h, r, x=0.0, z=0.0, steps=8):
    """A rounded rectangle whose underside is at z."""
    points = []
    for cx, cz, a0 in ((w / 2 - r, h - r, 0), (-w / 2 + r, h - r, 90), (-w / 2 + r, r, 180), (w / 2 - r, r, 270)):
        for i in range(steps + 1):
            a = math.radians(a0 + 90 * i / steps)
            points.append((x + cx + r * math.cos(a), z + cz + r * math.sin(a)))
    return points


def plinth(m, r=1.0):
    m.lathe(MIST, [(0, 0), (r * 0.97, 0), (r, 0.03), (r, 0.09), (r * 0.97, 0.12), (0, 0.12)], seg=72, grad=0.05, vary=0)
    m.lathe(PAPER, [(0, 0.12), (r * 0.86, 0.12), (r * 0.88, 0.135), (r * 0.86, 0.15), (0, 0.15)], seg=72, grad=0, vary=0)


def gear(m, color, r, teeth, depth, hole):
    """Upright, its axis along y, centred here."""
    outline = []
    for i in range(teeth):
        for k, out in ((-0.32, r * 0.8), (-0.2, r), (0.2, r), (0.32, r * 0.8)):
            a = (i + k) / teeth * TAU
            outline.append((out * math.cos(a), out * math.sin(a)))
    m.prism(color, outline, depth, bevel=0.022, vary=0, grad=0.12)
    ring = (math.pi / 2, 0, 0)
    m.lathe(PAPER, [(0, 0), (hole * 1.5, 0), (hole * 1.55, 0.02), (hole * 1.5, 0.04), (0, 0.04)], (0, -depth / 2 + 0.01, 0), rot=ring, seg=40, vary=0, grad=0)
    m.cyl(INK, hole, hole, 0.012, (0, -depth / 2 - 0.029, 0), ring, seg=36, vary=0, grad=0)


def papers(m, w, h, z=0.0, header=CORAL, rows=4, columns=5, marks=()):
    """An upright page of a calendar, facing the viewer."""
    m.prism(PAPER, rounded(w, h, 0.09, 0, z), 0.12, bevel=0.018, vary=0, grad=0.06)
    band = [(x, max(q, h * 0.76)) for x, q in rounded(w, h, 0.09)]
    clean = [p for i, p in enumerate(band) if p != band[i - 1]]
    m.prism(header, [(x * 1.004, q + z) for x, q in clean], 0.136, bevel=0.01, vary=0, grad=0.04)
    for x in (-w * 0.27, w * 0.27):
        m.tube(INK, [(x, -0.09, z + h * 0.88), (x, -0.1, z + h * 1.0), (x, 0, z + h * 1.06), (x, 0.09, z + h * 0.96)], 0.026, 0.026, seg=10)
    gap_x, gap_z = w * 0.84 / columns, h * 0.62 / rows
    for row in range(rows):
        for column in range(columns):
            color = dict(marks).get((row, column), MIST)
            m.prism(color, rounded(gap_x * 0.76, gap_z * 0.72, 0.022, (column - (columns - 1) / 2) * gap_x, z + h * 0.67 - (row + 0.93) * gap_z, 3),
                    0.03, (0, -0.066, 0), bevel=0.005, vary=0, grad=0)


def tick(m, color, size, loc, thick=0.05):
    x, y, z = loc
    points = [(-0.42, 0.02), (-0.12, -0.28), (0.44, 0.32)]
    path = []
    for a, b in zip(points, points[1:]):
        path += [(x + size * (a[0] + (b[0] - a[0]) * k / 4), y, z + size * (a[1] + (b[1] - a[1]) * k / 4)) for k in range(5)]
    m.tube(color, path[:5] + path[6:], thick, thick, seg=12, vary=0, grad=0)
    for p in points:
        m.ball(color, thick, (x + size * p[0], y, z + size * p[1]), sub=3, vary=0, grad=0)


# The pictures

def settings(m):
    plinth(m)
    with m.at(-0.2, 0.12, 0.88, 0.12):
        gear(m, BLUE, 0.66, 10, 0.24, 0.17)
    with m.at(0.5, -0.22, 0.5, 0.12):
        gear(m, AMBER, 0.37, 8, 0.2, 0.09)
    # A switch that is on
    with m.at(-0.36, -0.52, 0.15, 0.12):
        m.prism(GREEN, rounded(0.52, 0.26, 0.13, 0, -0.13), 0.1, (0, 0, 0.05), (-math.pi / 2, 0, 0), bevel=0.03, vary=0)
        m.ball(PAPER, 0.105, (0.13, 0, 0.13), sub=4, vary=0, scale=(1, 1, 0.7))


def sync(m):
    """A cloud above a laptop and a phone."""
    plinth(m)
    with m.at(-0.16, 0.0, 0.15, 0.1):
        m.box(SLATE, (1.12, 0.66, 0.05), (0, -0.12, 0), bevel=0.02, vary=0)
        for row in range(3):
            m.box(MIST, (0.9, 0.09, 0.012), (0, 0.06 - row * 0.12, 0.048), bevel=0.004, vary=0)
        m.box(MIST, (0.28, 0.12, 0.008), (0, -0.33, 0.047), bevel=0.003, vary=0)
        with m.at(0, 0.21, 0.04, 0, 1, (-0.2, 0)):
            m.prism(SLATE, rounded(1.12, 0.72, 0.05), 0.045, bevel=0.012, vary=0)
            m.prism(BLUE, rounded(1.02, 0.61, 0.02, 0, 0.055), 0.01, (0, -0.024, 0), vary=0, grad=0)
            for i, (color, w, x) in enumerate(((AMBER, 0.3, -0.28), (PAPER, 0.44, -0.05), (PINK, 0.26, 0.2))):
                m.prism(color, rounded(w, 0.09, 0.04, x, 0.44 - i * 0.14), 0.02, (0, -0.035, 0), bevel=0.004, vary=0, grad=0)
    with m.at(0.62, -0.42, 0.15, -0.12, 1, (-0.16, 0)):
        m.prism(INK, rounded(0.34, 0.66, 0.06), 0.055, bevel=0.014, vary=0)
        m.prism(SKY, rounded(0.29, 0.56, 0.035, 0, 0.05), 0.01, (0, -0.029, 0), vary=0, grad=0)
        for i, color in enumerate((AMBER, PAPER, PINK)):
            m.prism(color, rounded(0.2, 0.07, 0.03, 0, 0.44 - i * 0.12), 0.02, (0, -0.036, 0), bevel=0.004, vary=0, grad=0)
    with m.at(0.18, 0.3, 1.18):
        for x, z, r in ((0.02, 0.14, 0.27), (-0.22, 0.06, 0.21), (0.26, 0.05, 0.2), (-0.42, -0.03, 0.14), (0.46, -0.03, 0.14), (-0.2, -0.05, 0.14), (0.0, -0.06, 0.15), (0.22, -0.05, 0.14)):
            m.ball(PAPER, r, (x, 0, z), sub=4, vary=0, grad=0.1)
        for turn in (0, math.pi):
            arc = [(0.155 * math.cos(turn + a), -0.3, 0.06 + 0.155 * math.sin(turn + a)) for a in [0.35 + i / 10 * 2.2 for i in range(11)]]
            m.tube(BLUE, arc, 0.027, 0.027, seg=10, vary=0, grad=0)
            end, before = Vector(arc[-1]), Vector(arc[-2])
            on = (end - before).normalized()
            m.prism(BLUE, [(end.x + on.x * 0.11, end.z + on.z * 0.11), (end.x - on.z * 0.075, end.z + on.x * 0.075), (end.x + on.z * 0.075, end.z - on.x * 0.075)],
                    0.05, (0, -0.3, 0), bevel=0.008, vary=0, grad=0)


def keyboard(m, font):
    plinth(m)

    def key(x, y, w, color, words, ink, size=0.2, lift=0.0):
        with m.at(x, y, 0.27 + lift):
            m.box(color, (w, 0.36, 0.2), bevel=0.055, vary=0, grad=0.2)
            m.box(color, (w - 0.09, 0.28, 0.03), (0, 0.005, 0.185), bevel=0.014, vary=0, grad=0)
            with m.at(0, -size * 0.36, 0.216, 0, 1, (-math.pi / 2, 0)):
                m.text(ink, words, size, 0.004, font, bevel=0.001)

    with m.at(0, 0, 0, 0.16):
        m.box(SLATE, (1.72, 1.32, 0.14), (0, 0, 0.13), bevel=0.06, vary=0)
        for i, words in enumerate("NTGR"):
            key(-0.6 + i * 0.4, 0.4, 0.36, PAPER, words, INK)
        key(-0.42, 0, 0.72, BLUE, "Ctrl", PAPER, lift=0.03)
        key(0.2, 0, 0.36, AMBER, "K", INK, lift=0.03)
        key(0.6, 0, 0.36, PAPER, "?", INK)
        key(-0.6, -0.4, 0.36, PAPER, "1", INK)
        key(-0.2, -0.4, 0.36, PAPER, "2", INK)
        key(0.2, -0.4, 0.36, PAPER, "3", INK)
        key(0.6, -0.4, 0.36, CORAL, "Esc", PAPER, 0.14)


def bell(m):
    plinth(m)
    with m.at(0, 0, 0.42, 0, 1.1, (0, 0.2)):
        profile = [(0.5, 0.0), (0.52, 0.05), (0.44, 0.13), (0.38, 0.28), (0.35, 0.5), (0.29, 0.68), (0.17, 0.79), (0.05, 0.83)]
        m.lathe(AMBER, profile, seg=56, vary=0, grad=0.14)
        m.lathe("#d9942a", [(0.05, 0.02), (0.44, 0.02), (0.5, 0)], seg=56, vary=0)
        m.lathe("#f7cb6d", [(0.445, 0.115), (0.462, 0.14), (0.428, 0.17)], seg=56, vary=0, grad=0)
        m.ball(INK, 0.12, (0, 0, -0.04), sub=4, vary=0)
        m.tube(AMBER, [(0.09 * math.cos(a), 0, 0.88 + 0.09 * math.sin(a)) for a in [i / 16 * TAU for i in range(17)]], 0.03, 0.03, seg=10, vary=0)
    m.ball(CORAL, 0.2, (0.52, -0.3, 1.22), sub=4, vary=0)
    for side in (-1, 1):
        for r in (0.78, 0.94):
            m.tube(SKY, [(side * r * math.cos(a), 0.05, 0.86 + r * math.sin(a)) for a in [-0.28 + i / 8 * 0.56 for i in range(9)]], 0.024, 0.024, seg=8, vary=0, grad=0)


def insights(m):
    """The year in numbers: columns, a ring and a page of the calendar."""
    plinth(m, 1.3)
    with m.at(0, 0, 0.15, 0.18):
        with m.at(-0.5, 0.4, 0, 0.0):
            papers(m, 1.0, 1.04, 0.02, BLUE, marks=(((0, 1), GREEN), ((1, 3), AMBER), ((2, 0), CORAL), ((2, 1), CORAL), ((3, 3), VIOLET)))
        for i, (h, color) in enumerate(((0.36, SKY), (0.62, SKY), (0.5, SKY), (0.92, BLUE))):
            m.box(color, (0.19, 0.19, h), (0.24 + i * 0.25, 0.12, 0), bevel=0.035, vary=0, grad=0.14)
        # A ring that is two thirds full
        with m.at(-0.26, -0.55, 0.05):
            for color, a0, a1 in ((AMBER, 0.0, 0.62), (CORAL, 0.62, 0.8), (MIST, 0.8, 1.0)):
                points = [(0.3 * math.cos(a), 0.3 * math.sin(a), 0.05) for a in [(a0 + 0.012 + (a1 - a0 - 0.024) * i / 28) * TAU + 1.2 for i in range(29)]]
                m.tube(color, points, 0.095, 0.095, seg=16, vary=0, grad=0.08)
        with m.at(0.5, -0.5, 0, -0.1):
            for i, color in enumerate((GREEN, VIOLET, PINK)):
                m.box(PAPER, (0.62, 0.42, 0.045), (0, 0.015 * i, i * 0.055), (0, 0, 0.12 * (i - 1)), bevel=0.018, vary=0)
            m.ball(GREEN, 0.05, (-0.2, 0.05, 0.17), sub=3, vary=0, scale=(1, 1, 0.5))
            for y, w in ((0.09, 0.26), (0.0, 0.18)):
                m.box(SLATE, (w, 0.035, 0.012), (0.08 - (0.26 - w) / 2, y, 0.152), (0, 0, 0.12), bevel=0.004, vary=0)


def schedule(m):
    """The timeline, as a board with bars."""
    plinth(m)
    for x in (-0.55, 0.55):
        m.tube(SLATE, [(x, 0.42, 0.15), (x, 0.12, 1.4)], 0.04, 0.035, seg=10, vary=0)
    with m.at(0, 0, 0.16, 0, 1, (-0.13, 0)):
        m.prism(PAPER, rounded(1.62, 1.22, 0.1, 0, 0.12), 0.09, bevel=0.02, vary=0, grad=0.05)
        m.prism(INK, [(x, z) for x, z in rounded(1.5, 0.13, 0.05, 0, 1.14)], 0.02, (0, -0.05, 0), bevel=0, vary=0, grad=0)
        for i in range(5):
            m.box(MIST, (0.014, 0.012, 0.88), (-0.6 + i * 0.3, -0.045, 0.2), bevel=0, vary=0, grad=0)
        for i, (x, w, color) in enumerate(((-0.42, 0.5, BLUE), (0.0, 0.66, GREEN), (-0.2, 0.36, AMBER), (0.42, 0.44, CORAL))):
            m.prism(color, rounded(w, 0.15, 0.065, x, 0.9 - i * 0.215), 0.09, (0, -0.075, 0), bevel=0.018, vary=0, grad=0.08)
        m.box(VIOLET, (0.024, 0.02, 1.0), (0.13, -0.14, 0.16), bevel=0.006, vary=0, grad=0)
        m.ball(VIOLET, 0.055, (0.13, -0.14, 1.17), sub=3, vary=0)


def clear(m):
    """A shield with a tick: nothing needs sorting out."""
    plinth(m)
    half = [(0, 1.3), (0.18, 1.22), (0.38, 1.15), (0.56, 1.12), (0.57, 0.8), (0.52, 0.52), (0.38, 0.28), (0.2, 0.11), (0, 0)]
    shield = half + [(-x, z) for x, z in half[1:-1]][::-1]
    with m.at(0, 0, 0.17, 0.14):
        m.prism(MIST, [(x * 1.1, (z - 0.62) * 1.1 + 0.67) for x, z in shield], 0.16, (0, 0.04, 0), bevel=0.03, vary=0, grad=0.08)
        m.prism(GREEN, [(x, z + 0.04) for x, z in shield], 0.24, bevel=0.035, vary=0, grad=0.14)
        tick(m, PAPER, 0.62, (0, -0.15, 0.72), 0.062)


def notices(m):
    plinth(m)
    with m.at(0, 0, 0.17, 0.1, 1, (-0.1, 0)):
        m.prism("#b98254", rounded(1.66, 1.24, 0.08), 0.14, bevel=0.025, vary=0, grad=0.1)
        m.prism("#e6c495", rounded(1.5, 1.08, 0.03, 0, 0.08), 0.02, (0, -0.07, 0), vary=0, grad=0.04)
        for x, z, turn, w, h, color, pin in ((-0.46, 0.56, 0.08, 0.44, 0.44, "#ffe08a", CORAL), (0.06, 0.66, -0.07, 0.42, 0.36, "#bfe3ff", BLUE),
                                              (0.5, 0.5, 0.06, 0.4, 0.48, "#ffc7d9", GREEN), (-0.02, 0.18, 0.04, 0.5, 0.36, "#cdeec0", AMBER), (-0.52, 0.18, -0.05, 0.32, 0.28, PAPER, VIOLET)):
            with m.at(x, -0.09 - 0.004 * h, z, 0, 1, (0, turn)):
                m.prism(color, rounded(w, h, 0.02), 0.018, bevel=0.004, vary=0, grad=0.05)
                for i in range(2):
                    m.box(SLATE, (w * (0.66 - i * 0.2), 0.008, 0.028), (-i * w * 0.1, -0.012, h * (0.52 - i * 0.2)), bevel=0.003, vary=0, grad=0)
                m.ball(pin, 0.045, (0, -0.045, h - 0.06), sub=3, vary=0)


def search(m):
    """A magnifying glass over an empty page."""
    plinth(m)
    with m.at(-0.16, 0.12, 0.15, 0.1):
        m.prism(PAPER, rounded(0.98, 1.24, 0.09), 0.09, bevel=0.02, vary=0, grad=0.06)
        for i, w in enumerate((0.42, 0.7, 0.62, 0.7, 0.5)):
            m.prism(SKY if not i else MIST, rounded(w, 0.075, 0.035, (w - 0.7) / 2, 1.0 - i * 0.18), 0.03, (0, -0.045, 0), bevel=0.006, vary=0, grad=0)
    with m.at(0.3, -0.3, 0.8, 0.1):
        ring = [(0.37 * math.cos(a), 0, 0.37 * math.sin(a)) for a in [i / 40 * TAU for i in range(41)]]
        m.tube(BLUE, ring, 0.06, 0.06, seg=14, vary=0, grad=0.1)
        m.cyl("#cfe2fb", 0.35, 0.35, 0.03, (0, 0.015, 0), (math.pi / 2, 0, 0), seg=48, mat="water", vary=0, grad=0)
        m.tube(INK, [(0.3, 0, -0.3), (0.62, 0, -0.62)], 0.075, 0.085, seg=14, vary=0)
        m.ball(INK, 0.085, (0.62, 0, -0.62), sub=3, vary=0)


def agenda(m):
    """An empty page waiting for a first plan."""
    plinth(m)
    with m.at(-0.08, 0.1, 0.15, 0.12):
        papers(m, 1.24, 1.26, 0.0, BLUE, marks=(((1, 2), SKY),))
    with m.at(0.56, -0.4, 0.5, 0.12):
        m.cyl(GREEN, 0.3, 0.3, 0.13, (0, 0.06, 0), (math.pi / 2, 0, 0), seg=48, vary=0)
        for size in ((0.32, 0.05, 0.075), (0.075, 0.05, 0.32)):
            m.box(PAPER, size, (0, -0.085, -size[2] / 2), bevel=0.018, vary=0, grad=0)


def files(m):
    """A drive with a folder: what the backups go into."""
    plinth(m)
    with m.at(-0.34, 0.16, 0.15):
        for i, color in enumerate((NAVY, BLUE, SKY)):
            m.lathe(color, [(0, 0), (0.42, 0), (0.45, 0.03), (0.45, 0.27), (0.42, 0.3), (0, 0.3)], (0, 0, i * 0.35), seg=56, vary=0, grad=0.1)
            for k, light in enumerate((GREEN, AMBER)):
                a = -1.75 + k * 0.24
                m.ball(light, 0.035, (0.45 * math.cos(a), 0.45 * math.sin(a), i * 0.35 + 0.15), sub=3, vary=0, grad=0)
    with m.at(0.4, -0.36, 0.15, 0.1):
        m.prism("#d9942a", rounded(0.86, 0.6, 0.05) , 0.1, (0, 0.06, 0), bevel=0.015, vary=0)
        m.prism("#d9942a", rounded(0.34, 0.2, 0.05, -0.24, 0.48), 0.1, (0, 0.06, 0), bevel=0.015, vary=0)
        m.prism(PAPER, rounded(0.72, 0.6, 0.03, 0.01, 0.06), 0.03, (0, 0.0, 0), bevel=0.006, vary=0)
        with m.at(0, -0.04, 0, 0, 1, (0.14, 0)):
            m.prism(AMBER, rounded(0.88, 0.5, 0.06), 0.05, bevel=0.018, vary=0, grad=0.1)


def media(m):
    """A picture and a loudspeaker."""
    plinth(m)
    turned = (math.pi / 2, 0, 0)
    with m.at(-0.24, 0.16, 0.15, 0.12):
        m.prism(PAPER, rounded(1.16, 0.98, 0.09), 0.1, bevel=0.022, vary=0, grad=0.06)
        m.prism(SKY, rounded(1.0, 0.82, 0.05, 0, 0.08), 0.02, (0, -0.045, 0), vary=0, grad=0.2)
        m.cyl(AMBER, 0.1, 0.1, 0.03, (0.26, -0.045, 0.7), turned, seg=32, vary=0, grad=0)
        m.prism(GREEN, [(-0.46, 0.1), (0.24, 0.1), (-0.12, 0.6)], 0.03, (0, -0.06, 0), bevel=0.008, vary=0)
        m.prism(BLUE, [(-0.02, 0.1), (0.46, 0.1), (0.22, 0.44)], 0.03, (0, -0.085, 0), bevel=0.008, vary=0)
    with m.at(0.5, -0.34, 0.15, 0.12):
        m.prism(INK, rounded(0.54, 0.86, 0.09), 0.36, bevel=0.03, vary=0)
        for z, r in ((0.28, 0.2), (0.64, 0.11)):
            m.lathe(SLATE, [(0, 0), (r, 0), (r, 0.03), (r * 0.82, 0.03), (r * 0.42, 0.008), (0, 0.008)], (0, -0.18, z), rot=turned, seg=40, vary=0, grad=0)
            m.ball(AMBER if r > 0.15 else SKY, r * 0.42, (0, -0.185, z), sub=3, vary=0, scale=(1, 0.6, 1))


def themes(m):
    """A fan of colour cards and a brush."""
    plinth(m)
    for i, color in enumerate((VIOLET, BLUE, GREEN, AMBER, CORAL)):
        with m.at(0.05, 0.22 - i * 0.075, 0.3, 0.08, 1, (0, -0.62 + i * 0.31)):
            m.prism(PAPER, rounded(0.4, 1.08, 0.06), 0.05, bevel=0.014, vary=0, grad=0.04)
            m.prism(color, rounded(0.32, 0.76, 0.03, 0, 0.27), 0.02, (0, -0.023, 0), vary=0, grad=0.1)
            m.box(MIST, (0.2, 0.012, 0.04), (0, -0.027, 0.13), bevel=0.004, vary=0, grad=0)
    m.ball(INK, 0.06, (0.05, -0.13, 0.36), sub=3, vary=0)


# Small ones, for the figures on the dashboard

def fact_plans(m):
    papers(m, 1.1, 1.12, 0.0, BLUE, rows=3, columns=4, marks=(((0, 1), GREEN), ((1, 2), AMBER), ((2, 0), CORAL)))


def fact_days(m):
    """An hourglass."""
    for z in (0, 1.08):
        m.lathe(SLATE, [(0, 0), (0.42, 0), (0.45, 0.03), (0.45, 0.08), (0.42, 0.11), (0, 0.11)], (0, 0, z), seg=48, vary=0)
    for a in (0.5, 2.6, 4.7):
        m.cyl(SLATE, 0.032, 0.032, 1.0, (0.36 * math.cos(a), 0.36 * math.sin(a), 0.1), seg=12, vary=0)
    m.lathe(AMBER, [(0, 0.11), (0.27, 0.11), (0.25, 0.24), (0.12, 0.36), (0, 0.42)], seg=40, vary=0)
    m.lathe("#d5e6fa", [(0.31, 0.1), (0.3, 0.28), (0.18, 0.46), (0.045, 0.595), (0.18, 0.73), (0.3, 0.91), (0.31, 1.09)], seg=40, vary=0, grad=0, mat="glass")
    m.lathe(AMBER, [(0, 0.6), (0.035, 0.61), (0.15, 0.73), (0.24, 0.84), (0, 0.86)], seg=40, vary=0)


def fact_urgent(m):
    """A flag."""
    m.lathe(MIST, [(0, 0), (0.34, 0), (0.36, 0.03), (0.36, 0.08), (0.33, 0.11), (0, 0.11)], (-0.28, 0, 0), seg=48, vary=0)
    m.cyl(SLATE, 0.042, 0.042, 1.24, (-0.28, 0, 0.08), seg=16, vary=0)
    m.ball(AMBER, 0.07, (-0.28, 0, 1.33), sub=3, vary=0)
    top = [(-0.25 + i / 12 * 0.86, 1.2 + 0.05 * math.sin(i / 12 * TAU)) for i in range(13)]
    foot = [(-0.25 + i / 12 * 0.86, 0.66 + 0.05 * math.sin(i / 12 * TAU)) for i in range(13)]
    m.prism(CORAL, foot + top[::-1], 0.07, bevel=0.014, vary=0, grad=0.1)


def fact_clashes(m):
    """Two plans that want the same place."""
    m.prism(BLUE, rounded(0.92, 0.44, 0.11, -0.14, 0.62), 0.24, (0, 0.13, 0), bevel=0.035, vary=0)
    m.prism(AMBER, rounded(0.92, 0.44, 0.11, 0.14, 0.32), 0.24, (0, -0.13, 0), bevel=0.035, vary=0)
    with m.at(-0.34, -0.3, 0.0):
        m.prism(CORAL, [(-0.3, 0.06), (-0.27, 0), (0.27, 0), (0.3, 0.06), (0.05, 0.52), (-0.05, 0.52)], 0.13, bevel=0.03, vary=0)
        m.box(PAPER, (0.06, 0.03, 0.2), (0, -0.075, 0.19), bevel=0.01, vary=0, grad=0)
        m.ball(PAPER, 0.036, (0, -0.07, 0.115), sub=3, vary=0, grad=0)


def fact_free(m):
    """A parasol and a ball on the sand."""
    m.lathe("#efd9a4", [(0, 0), (0.6, 0), (0.62, 0.05), (0.56, 0.11), (0.3, 0.15), (0, 0.17)], seg=48, vary=0)
    with m.at(0.06, 0.05, 0.12, 0, 1, (0, 0.16)):
        m.cyl(PAPER, 0.028, 0.028, 1.12, seg=12, vary=0)
        m.lathe((BLUE, PAPER), [(0.62, 0.74), (0.54, 0.9), (0.38, 1.04), (0.18, 1.12), (0, 1.15)], seg=40, stripes=8, vary=0, grad=0.1)
        m.ball(AMBER, 0.045, (0, 0, 1.18), sub=3, vary=0)
    m.ball(CORAL, 0.14, (-0.26, -0.3, 0.24), sub=4, vary=0)
    m.lathe(PAPER, [(0.137, -0.03), (0.144, 0), (0.137, 0.03)], (-0.26, -0.3, 0.24), rot=(0.5, 0.4, 0), seg=32, vary=0, grad=0)


# The middle of what the camera sees, how much of it, and the size of the picture.
BIG = ((0, 0, 0.68), 2.6, (480, 480))
ART = {
    settings: BIG, sync: BIG, keyboard: ((0, 0, 0.26), 2.5, (480, 400)), bell: BIG, schedule: BIG, clear: BIG, notices: BIG,
    search: BIG, agenda: BIG, files: BIG, media: BIG, themes: ((0.05, 0, 0.7), 2.8, (480, 480)), insights: ((0, 0, 0.5), 2.95, (600, 480)),
    fact_plans: ((0, 0, 0.6), 1.75, (176, 176)), fact_days: ((0, 0, 0.6), 1.75, (176, 176)), fact_urgent: ((0.05, 0, 0.68), 1.75, (176, 176)),
    fact_clashes: ((0, 0, 0.5), 1.7, (176, 176)), fact_free: ((0.04, 0, 0.62), 1.75, (176, 176)),
}
