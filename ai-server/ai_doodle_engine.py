"""Lightweight procedural doodle engine.

Turns a prompt into clean, hand-drawn-looking pen paths. No ML runtime, no
heavy dependencies: only small vector recipes with gentle hand wobble.
"""

import math
import random
import re

W = 232
H = 216


def _ellipse(cx, cy, rx, ry, color=0, radius=2, rng=None, n=24, wobble=0.035, start=0.0, end=math.tau):
    rng = rng or random
    pts = []
    for i in range(n + 1):
        t = start + (end - start) * i / max(1, n)
        k = 1.0 if i in (0, n) else 1.0 + rng.uniform(-wobble, wobble)
        pts.append([round(cx + math.cos(t) * rx * k, 1), round(cy + math.sin(t) * ry * k, 1)])
    if abs((end - start) - math.tau) < 0.01:
        pts[-1] = pts[0]
    return {"color": color, "radius": radius, "points": pts}


def _curve(points, color=0, radius=2, steps=6):
    """Smooth a short control polyline with quadratic midpoint smoothing."""
    if len(points) < 3:
        return {"color": color, "radius": radius, "points": [[round(x, 1), round(y, 1)] for x, y in points]}
    out = [points[0]]
    for i in range(1, len(points) - 1):
        x0, y0 = points[i - 1]
        x1, y1 = points[i]
        x2, y2 = points[i + 1]
        mx0, my0 = (x0 + x1) / 2, (y0 + y1) / 2
        mx1, my1 = (x1 + x2) / 2, (y1 + y2) / 2
        for s in range(1, steps + 1):
            t = s / steps
            a = (1 - t) ** 2
            b = 2 * (1 - t) * t
            c = t ** 2
            out.append([a * mx0 + b * x1 + c * mx1, a * my0 + b * y1 + c * my1])
    out.append(points[-1])
    return {"color": color, "radius": radius, "points": [[round(x, 1), round(y, 1)] for x, y in out]}


def _line(x1, y1, x2, y2, color=0, radius=2, bend=0.0):
    mx, my = (x1 + x2) / 2, (y1 + y2) / 2
    dx, dy = x2 - x1, y2 - y1
    length = max(1.0, math.hypot(dx, dy))
    nx, ny = -dy / length, dx / length
    return _curve([(x1, y1), (mx + nx * bend, my + ny * bend), (x2, y2)], color, radius, steps=4)


def _poly(points, color=0, radius=2):
    return {"color": color, "radius": radius, "points": [[round(x, 1), round(y, 1)] for x, y in points]}


def _eye(x, y, color=0, r=2.4, rng=None):
    return _ellipse(x, y, r, r, color=color, radius=2, rng=rng, n=10, wobble=0.08)


def _face(paths, cx, cy, spread=10, rng=None, smile=True, color=0):
    paths.append(_eye(cx - spread, cy, color, rng=rng))
    paths.append(_eye(cx + spread, cy, color, rng=rng))
    if smile:
        paths.append(_curve([(cx - 7, cy + 9), (cx, cy + 13), (cx + 7, cy + 9)], color, 2))


def _star_pts(cx, cy, outer, inner=None, points=5, rot=-math.pi / 2):
    inner = inner or outer * 0.45
    out = []
    for i in range(points * 2 + 1):
        r = outer if i % 2 == 0 else inner
        a = rot + i * math.pi / points
        out.append([cx + math.cos(a) * r, cy + math.sin(a) * r])
    return out


def _sparkle(paths, cx, cy, size, color, rng=None):
    paths.append(_line(cx - size, cy, cx + size, cy, color, 2))
    paths.append(_line(cx, cy - size, cx, cy + size, color, 2))


def _quadruped(kind, rng):
    cx, cy = 116, 112
    p = []
    long_neck = kind in ("giraffe", "llama", "moose")
    head_y = cy - 62 if long_neck else cy - 38
    head_r = 21 if long_neck else 29
    # body and legs
    p.append(_ellipse(cx + 4, cy + 30, 42, 28, 0, 3, rng))
    for sx in (-26, 26):
        p.append(_line(cx + sx, cy + 52, cx + sx, cy + 80, 0, 3))
        p.append(_line(cx + sx + (8 if sx > 0 else -8), cy + 80, cx + sx, cy + 80, 0, 2))
    if long_neck:
        p.append(_line(cx - 11, cy + 4, cx - 9, head_y + head_r - 4, 0, 3))
        p.append(_line(cx + 11, cy + 4, cx + 9, head_y + head_r - 4, 0, 3))
    p.append(_ellipse(cx, head_y, head_r, head_r * 0.95, 0, 3, rng))
    # tail
    tail_loc = (cx + 44, cy + 18)
    if kind == "pig":
        p.append(_ellipse(cx + 46, cy + 18, 8, 8, 0, 2, rng, n=12))
    elif kind in ("mouse", "hamster", "raccoon", "squirrel"):
        p.append(_curve([tail_loc, (cx + 64, cy + 12), (cx + 68, cy + 28), (cx + 58, cy + 34)], 0, 3))
    elif kind in ("cow", "giraffe", "llama", "moose"):
        p.append(_line(cx + 42, cy + 18, cx + 56, cy + 34, 0, 3, 4))
        p.append(_ellipse(cx + 60, cy + 38, 5, 7, 0, 2, rng, n=10))
    else:
        p.append(_curve([tail_loc, (cx + 58, cy + 10), (cx + 66, cy + 22)], 0, 3))
    # ears and features
    if kind in ("cat", "fox", "wolf", "dinosaur"):
        for sx in (-1, 1):
            p.append(_poly([(cx + sx * 13, head_y - head_r + 7), (cx + sx * 24, head_y - head_r - 12), (cx + sx * 25, head_y - 3)], 0, 2))
    elif kind in ("dog", "rabbit", "bunny"):
        for sx in (-1, 1):
            p.append(_ellipse(cx + sx * 27, head_y - 2, 8, 19 if kind in ("rabbit", "bunny") else 13, 0, 3, rng, n=14))
    elif kind in ("bear", "panda", "hamster", "koala", "capybara", "sloth"):
        for sx in (-1, 1):
            p.append(_ellipse(cx + sx * 21, head_y - head_r + 5, 10, 10, 0, 3, rng, n=14))
        if kind == "koala":
            p.append(_ellipse(cx, head_y + 6, 8, 10, 0, 2, rng, n=12))
    elif kind == "pig":
        for sx in (-1, 1):
            p.append(_poly([(cx + sx * 18, head_y - head_r + 8), (cx + sx * 29, head_y - head_r + 1), (cx + sx * 25, head_y - 5)], 0, 2))
        p.append(_ellipse(cx, head_y + 8, 10, 7, 1, 2, rng, n=14))
        p.append(_eye(cx - 3, head_y + 8, 0, 1.4, rng))
        p.append(_eye(cx + 3, head_y + 8, 0, 1.4, rng))
    elif kind == "cow":
        for sx in (-1, 1):
            p.append(_curve([(cx + sx * 14, head_y - head_r + 6), (cx + sx * 22, head_y - head_r - 5), (cx + sx * 26, head_y - head_r + 4)], 0, 2))
            p.append(_ellipse(cx + sx * 28, head_y, 6, 4, 0, 2, rng, n=10))
        p.append(_ellipse(cx, head_y + 8, 11, 8, 1, 2, rng, n=14))
    elif kind == "giraffe":
        for sx in (-1, 1):
            p.append(_line(cx + sx * 10, head_y - head_r + 4, cx + sx * 12, head_y - head_r - 8, 0, 2))
            p.append(_ellipse(cx + sx * 12, head_y - head_r - 9, 3, 3, 0, 2, rng, n=8))
    elif kind == "moose":
        for sx in (-1, 1):
            p.append(_curve([(cx + sx * 12, head_y - head_r + 8), (cx + sx * 24, head_y - head_r - 6), (cx + sx * 31, head_y - head_r - 2)], 0, 2))
            p.append(_line(cx + sx * 22, head_y - head_r - 2, cx + sx * 18, head_y - head_r - 12, 0, 2))
    elif kind == "llama":
        for sx in (-1, 1):
            p.append(_line(cx + sx * 11, head_y - head_r + 5, cx + sx * 9, head_y - head_r - 11, 0, 2))
    elif kind == "hippo":
        p.append(_ellipse(cx, head_y + 9, 19, 12, 5, 2, rng, n=16))
    # snout / face
    if kind in ("pig",):
        pass
    elif kind in ("cat",):
        p.append(_poly([(cx - 4, head_y + 5), (cx + 4, head_y + 5), (cx, head_y + 9)], 1, 2))
        for sx in (-1, 1):
            p.append(_line(cx + sx * 8, head_y + 10, cx + sx * 25, head_y + 7, 0, 2, 2))
            p.append(_line(cx + sx * 9, head_y + 13, cx + sx * 24, head_y + 16, 0, 2, -2))
    elif kind == "dog":
        p.append(_ellipse(cx, head_y + 9, 9, 7, 0, 2, rng, n=12))
        p.append(_eye(cx, head_y + 8, 0, 2, rng))
        p.append(_curve([(cx - 8, head_y + 16), (cx, head_y + 20), (cx + 8, head_y + 16)], 1, 2))
    elif kind in ("cow", "hippo"):
        p.append(_ellipse(cx - 4, head_y + 8, 1.8, 1.8, 0, 2, rng, n=8))
        p.append(_ellipse(cx + 4, head_y + 8, 1.8, 1.8, 0, 2, rng, n=8))
        p.append(_curve([(cx - 7, head_y + 15), (cx, head_y + 18), (cx + 7, head_y + 15)], 0, 2))
    else:
        p.append(_face([], 0, 0) if False else None)
        p.append(_eye(cx - 9, head_y - 2, 0, 2.4, rng))
        p.append(_eye(cx + 9, head_y - 2, 0, 2.4, rng))
        p.append(_curve([(cx - 6, head_y + 9), (cx, head_y + 13), (cx + 6, head_y + 9)], 0, 2))
        if kind == "panda":
            p.append(_ellipse(cx - 10, head_y - 1, 8, 9, 0, 2, rng, n=12))
            p.append(_ellipse(cx + 10, head_y - 1, 8, 9, 0, 2, rng, n=12))
            p.append(_eye(cx - 10, head_y - 1, 7, 1.8, rng))
            p.append(_eye(cx + 10, head_y - 1, 7, 1.8, rng))
        elif kind == "giraffe":
            for gx, gy in ((cx - 12, head_y + 22), (cx + 14, cy + 28), (cx - 8, cy + 36), (cx + 22, cy + 10)):
                p.append(_ellipse(gx, gy, 7, 6, 2, 2, rng, n=10))
    p = [x for x in p if x]
    anchor = {"x": cx, "y": head_y - head_r, "eye_y": head_y - 2, "head_r": head_r}
    return p, anchor


def _bird(kind, rng):
    cx, cy = 116, 108
    p = []
    p.append(_ellipse(cx, cy + 22, 27, 35, 0, 3, rng))
    head_y = cy - 34
    p.append(_ellipse(cx, head_y, 22, 22, 0, 3, rng))
    p.append(_eye(cx - 8, head_y - 2, 0, 2.2, rng))
    p.append(_eye(cx + 8, head_y - 2, 0, 2.2, rng))
    if kind == "penguin":
        p.append(_ellipse(cx, cy + 26, 17, 26, 5, 2, rng))
        p.append(_poly([(cx - 7, head_y + 6), (cx + 7, head_y + 6), (cx, head_y + 14)], 2, 2))
        p.append(_line(cx - 10, cy + 55, cx - 16, cy + 66, 2, 2))
        p.append(_line(cx + 10, cy + 55, cx + 16, cy + 66, 2, 2))
    elif kind == "duck":
        p.append(_poly([(cx - 6, head_y + 5), (cx + 18, head_y + 9), (cx - 6, head_y + 12)], 2, 2))
        p.append(_curve([(cx - 24, cy + 12), (cx - 42, cy + 22), (cx - 20, cy + 34)], 0, 2))
    elif kind == "owl":
        p.append(_ellipse(cx - 9, head_y - 2, 9, 9, 0, 2, rng, n=14))
        p.append(_ellipse(cx + 9, head_y - 2, 9, 9, 0, 2, rng, n=14))
        p.append(_poly([(cx - 3, head_y + 5), (cx + 3, head_y + 5), (cx, head_y + 10)], 2, 2))
        for sx in (-1, 1):
            p.append(_poly([(cx + sx * 12, head_y - 18), (cx + sx * 20, head_y - 28), (cx + sx * 21, head_y - 14)], 0, 2))
        p.append(_line(cx - 15, cy + 25, cx - 15, cy + 50, 0, 2))
        p.append(_line(cx + 15, cy + 25, cx + 15, cy + 50, 0, 2))
    else:
        p.append(_poly([(cx - 5, head_y + 5), (cx + 15, head_y + 9), (cx - 5, head_y + 11)], 2, 2))
        p.append(_curve([(cx + 18, cy + 8), (cx + 46, cy + 18), (cx + 22, cy + 34)], 0, 3))
        p.append(_line(cx - 10, cy + 55, cx - 12, cy + 66, 2, 2))
        p.append(_line(cx + 10, cy + 55, cx + 12, cy + 66, 2, 2))
    return p, {"x": cx, "y": head_y - 22, "eye_y": head_y - 2, "head_r": 22}


def _fish(kind, rng):
    cx, cy = 112, 108
    p = []
    rx, ry = (50, 26) if kind == "whale" else (40, 23)
    p.append(_ellipse(cx, cy, rx, ry, 5, 3, rng, n=28))
    p.append(_poly([(cx + rx - 4, cy), (cx + rx + 26, cy - 18), (cx + rx + 21, cy + 18)], 5, 3))
    p.append(_eye(cx - 18, cy - 5, 0, 2.4, rng))
    p.append(_curve([(cx - 30, cy + 7), (cx - 22, cy + 11), (cx - 14, cy + 7)], 0, 2))
    p.append(_curve([(cx - 2, cy - ry + 3), (cx + 6, cy - ry - 12), (cx + 12, cy - ry + 2)], 5, 2))
    if kind == "shark":
        p.append(_poly([(cx - 2, cy - ry + 2), (cx + 8, cy - ry - 16), (cx + 16, cy - ry + 4)], 5, 3))
        p.append(_poly([(cx - 14, cy + 7), (cx - 4, cy + 13), (cx + 2, cy + 8)], 5, 2))
    if kind == "whale":
        p.append(_curve([(cx - 6, cy - ry - 2), (cx - 12, cy - ry - 18), (cx - 20, cy - ry - 8)], 5, 2))
        p.append(_curve([(cx - 6, cy - ry - 2), (cx, cy - ry - 20), (cx + 8, cy - ry - 10)], 5, 2))
    for bx, by in ((cx - 48, cy - 28), (cx - 62, cy - 42)):
        p.append(_ellipse(bx, by, 4, 4, 5, 2, rng, n=10))
    return p, {"x": cx, "y": cy - ry, "eye_y": cy - 5, "head_r": ry}


def _ghost(rng):
    cx, cy = 116, 108
    pts = [(78, 150), (74, 112), (78, 82), (92, 64), (116, 57), (140, 64), (154, 82), (158, 112), (154, 150)]
    for i in range(1, 5):
        x = 154 - i * 19
        pts += [(x, 138 if i % 2 else 158), (x - 9.5, 150)]
    pts.append((78, 150))
    p = [_curve([(x, y) for x, y in pts], 6, 3, steps=3)]
    p += [_eye(cx - 13, cy - 16, 0, 4, rng), _eye(cx + 13, cy - 16, 0, 4, rng)]
    p.append(_ellipse(cx, cy + 4, 6, 8, 0, 2, rng, n=12))
    p.append(_curve([(cx - 24, cy + 16), (cx - 10, cy + 22), (cx, cy + 16)], 0, 2))
    p.append(_curve([(cx, cy + 16), (cx + 10, cy + 22), (cx + 24, cy + 16)], 0, 2))
    p.append(_curve([(76, 116), (56, 102), (58, 122)], 6, 3))
    p.append(_curve([(156, 116), (176, 102), (174, 122)], 6, 3))
    return p, {"x": cx, "y": 57, "eye_y": cy - 16, "head_r": 42}


def _robot(rng):
    cx, cy = 116, 108
    p = []
    p.append(_poly([(cx - 36, cy - 38), (cx + 36, cy - 38), (cx + 36, cy + 6), (cx - 36, cy + 6), (cx - 36, cy - 38)], 0, 3))
    p.append(_line(cx, cy - 38, cx, cy - 52, 0, 2))
    p.append(_ellipse(cx, cy - 54, 5, 5, 1, 2, rng, n=10))
    p.append(_ellipse(cx - 14, cy - 18, 7, 7, 5, 2, rng, n=14))
    p.append(_ellipse(cx + 14, cy - 18, 7, 7, 5, 2, rng, n=14))
    p.append(_eye(cx - 14, cy - 18, 0, 2.5, rng))
    p.append(_eye(cx + 14, cy - 18, 0, 2.5, rng))
    p.append(_line(cx - 16, cy - 4, cx + 16, cy - 4, 0, 2))
    p.append(_line(cx - 8, cy - 8, cx - 8, cy, 0, 2))
    p.append(_line(cx + 8, cy - 8, cx + 8, cy, 0, 2))
    p.append(_poly([(cx - 27, cy + 16), (cx + 27, cy + 16), (cx + 27, cy + 66), (cx - 27, cy + 66), (cx - 27, cy + 16)], 0, 3))
    p.append(_ellipse(cx, cy + 36, 9, 9, 4, 2, rng, n=12))
    p.append(_ellipse(cx - 13, cy + 54, 4, 4, 2, 2, rng, n=10))
    p.append(_ellipse(cx + 13, cy + 54, 4, 4, 3, 2, rng, n=10))
    for sx in (-1, 1):
        p.append(_line(cx + sx * 27, cy + 26, cx + sx * 47, cy + 38, 0, 3))
        p.append(_line(cx + sx * 47, cy + 38, cx + sx * 44, cy + 54, 0, 3))
        p.append(_line(cx + sx * 18, cy + 66, cx + sx * 18, cy + 86, 0, 3))
        p.append(_line(cx + sx * 18, cy + 86, cx + sx * 32, cy + 86, 0, 3))
    return p, {"x": cx, "y": cy - 38, "eye_y": cy - 18, "head_r": 30}


def _dragon(rng):
    cx, cy = 116, 112
    p = []
    p.append(_ellipse(cx, cy + 30, 38, 27, 4, 3, rng))
    p.append(_curve([(cx + 34, cy + 24), (cx + 62, cy + 34), (cx + 72, cy + 16), (cx + 58, cy + 8)], 4, 3))
    p.append(_ellipse(cx - 10, cy - 28, 28, 25, 4, 3, rng))
    p.append(_poly([(cx - 26, cy - 44), (cx - 40, cy - 56), (cx - 14, cy - 48)], 2, 2))
    p.append(_poly([(cx - 8, cy - 50), (cx - 12, cy - 62), (cx + 8, cy - 47)], 2, 2))
    p.append(_eye(cx - 20, cy - 34, 0, 2.6, rng))
    p.append(_eye(cx - 2, cy - 32, 0, 2.6, rng))
    p.append(_curve([(cx - 24, cy - 22), (cx - 12, cy - 16), (cx - 4, cy - 23)], 0, 2))
    p.append(_poly([(cx - 8, cy - 15), (cx + 2, cy - 20), (cx - 2, cy - 10)], 1, 2))
    for sx in (-1, 1):
        p.append(_line(cx + sx * 20, cy + 52, cx + sx * 20, cy + 78, 4, 3))
        p.append(_line(cx + sx * 20, cy + 78, cx + sx * 34, cy + 78, 4, 3))
    p.append(_curve([(cx + 2, cy - 4), (cx - 16, cy - 22), (cx - 2, cy - 40), (cx + 22, cy - 46)], 6, 2))
    p.append(_curve([(cx + 2, cy + 8), (cx + 22, cy - 4), (cx + 24, cy - 30), (cx + 40, cy - 42)], 6, 2))
    p.append(_line(cx + 24, cy + 12, cx + 46, cy - 8, 6, 2))
    return p, {"x": cx - 10, "y": cy - 53, "eye_y": cy - 33, "head_r": 27}


def _dino(rng):
    cx, cy = 116, 112
    p = []
    p.append(_ellipse(cx + 8, cy + 20, 38, 29, 4, 3, rng))
    p.append(_curve([(cx + 42, cy + 18), (cx + 64, cy + 30), (cx + 76, cy + 18)], 4, 4))
    p.append(_ellipse(cx - 26, cy - 26, 24, 21, 4, 3, rng))
    p.append(_line(cx - 6, cy - 8, cx - 16, cy - 30, 4, 3))
    p.append(_eye(cx - 34, cy - 30, 0, 2.6, rng))
    p.append(_curve([(cx - 44, cy - 20), (cx - 34, cy - 15), (cx - 24, cy - 21)], 0, 2))
    p.append(_poly([(cx - 42, cy - 16), (cx - 36, cy - 10), (cx - 32, cy - 16)], 7, 2))
    for i, x in enumerate((cx - 14, cx + 2, cx + 18, cx + 34)):
        p.append(_poly([(x, cy - 2 if i < 3 else cy + 2), (x + 8, cy - 16), (x + 16, cy + 0 if i < 3 else cy + 6)], 2, 2))
    for sx in (-1, 1):
        p.append(_line(cx + 8 + sx * 22, cy + 42, cx + 8 + sx * 22, cy + 72, 4, 3))
        p.append(_line(cx + 8 + sx * 22, cy + 72, cx + 8 + sx * 36, cy + 72, 4, 3))
    p.append(_curve([(cx - 22, cy + 22), (cx - 48, cy + 26), (cx - 34, cy + 46)], 4, 3))
    return p, {"x": cx - 26, "y": cy - 47, "eye_y": cy - 30, "head_r": 22}


def _snail(rng):
    cx, cy = 116, 120
    p = []
    p.append(_curve([(58, 156), (96, 150), (128, 150), (146, 134), (136, 120)], 4, 3))
    p.append(_ellipse(cx + 12, cy - 2, 34, 34, 0, 3, rng))
    spiral = []
    for i in range(46):
        t = i * 0.32
        r = 2 + i * 0.57
        spiral.append([cx + 12 + math.cos(t) * r, cy - 2 + math.sin(t) * r])
    p.append(_curve(spiral, 6, 2, steps=1))
    p.append(_line(70, 150, 62, 132, 4, 2))
    p.append(_line(78, 146, 72, 128, 4, 2))
    p.append(_eye(62, 132, 0, 2.4, rng))
    p.append(_eye(72, 128, 0, 2.4, rng))
    p.append(_curve([(72, 156), (86, 158), (96, 154)], 0, 2))
    return p, {"x": 100, "y": 88, "eye_y": 126, "head_r": 22}


def _turtle(rng):
    cx, cy = 116, 116
    p = []
    p.append(_ellipse(cx, cy, 46, 35, 4, 3, rng))
    p.append(_ellipse(cx, cy, 27, 21, 4, 2, rng, n=18))
    for a in range(6):
        ang = a * math.pi / 3 + 0.2
        p.append(_line(cx + math.cos(ang) * 27, cy + math.sin(ang) * 21, cx + math.cos(ang) * 46, cy + math.sin(ang) * 35, 4, 2))
    p.append(_ellipse(cx - 51, cy + 2, 15, 13, 4, 3, rng))
    p.append(_eye(cx - 56, cy - 2, 0, 2.2, rng))
    p.append(_curve([(cx - 58, cy + 6), (cx - 52, cy + 10), (cx - 45, cy + 6)], 0, 2))
    for sx, sy in ((-30, 30), (28, 30), (-26, -26), (26, -26)):
        p.append(_ellipse(cx + sx, cy + sy + (8 if sy > 0 else 28), 12, 7, 4, 2, rng, n=12))
    p.append(_poly([(cx + 44, cy + 12), (cx + 58, cy + 20), (cx + 42, cy + 24)], 4, 2))
    return p, {"x": cx - 51, "y": cy - 11, "eye_y": cy - 2, "head_r": 13}


def _frog(rng):
    cx, cy = 116, 124
    p = []
    p.append(_ellipse(cx, cy, 46, 30, 4, 3, rng))
    for sx in (-1, 1):
        p.append(_ellipse(cx + sx * 24, cy - 26, 16, 16, 4, 3, rng, n=16))
        p.append(_eye(cx + sx * 24, cy - 26, 0, 5, rng))
        p.append(_eye(cx + sx * 24 - 1, cy - 27, 7, 1.8, rng))
        p.append(_curve([(cx + sx * 22, cy + 20), (cx + sx * 36, cy + 30), (cx + sx * 48, cy + 22)], 4, 3))
    p.append(_curve([(cx - 22, cy + 2), (cx, cy + 14), (cx + 22, cy + 2)], 0, 2))
    p.append(_curve([(cx - 24, cy - 4), (cx - 14, cy - 6), (cx - 8, cy - 2)], 0, 2))
    p.append(_curve([(cx + 8, cy - 2), (cx + 14, cy - 6), (cx + 24, cy - 4)], 0, 2))
    return p, {"x": cx, "y": cy - 40, "eye_y": cy - 26, "head_r": 34}


def _crab(rng):
    cx, cy = 116, 118
    p = [_ellipse(cx, cy + 6, 40, 27, 1, 3, rng)]
    for sx in (-1, 1):
        p.append(_line(cx + sx * 28, cy + 8, cx + sx * 58, cy - 4, 1, 3))
        p.append(_ellipse(cx + sx * 63, cy - 10, 13, 10, 1, 3, rng, n=12))
        p.append(_eye(cx + sx * 18, cy - 20, 0, 2.6, rng))
        p.append(_line(cx + sx * 18, cy - 12, cx + sx * 18, cy - 22, 1, 2))
        for lx in (18, 32):
            p.append(_line(cx + sx * lx, cy + 30, cx + sx * (lx + 9), cy + 44, 1, 2))
    p.append(_curve([(cx - 14, cy + 10), (cx, cy + 17), (cx + 14, cy + 10)], 0, 2))
    return p, {"x": cx, "y": cy - 20, "eye_y": cy - 20, "head_r": 30}


def _jelly(rng):
    cx, cy = 116, 106
    p = [_curve([(74, 122), (72, 82), (90, 58), (116, 50), (142, 58), (160, 82), (158, 122)], 6, 3)]
    for i, x in enumerate(range(82, 154, 16)):
        p.append(_curve([(x, 122), (x - 7, 140), (x + 4, 156), (x - 4, 174)], 6, 2))
    p += [_eye(cx - 12, cy - 4, 0, 3, rng), _eye(cx + 12, cy - 4, 0, 3, rng)]
    p.append(_curve([(cx - 8, cy + 10), (cx, cy + 16), (cx + 8, cy + 10)], 0, 2))
    return p, {"x": cx, "y": 50, "eye_y": cy - 4, "head_r": 38}


def _person(kind, rng):
    cx, cy = 116, 108
    p = []
    p.append(_ellipse(cx, cy - 32, 24, 25, 0, 3, rng))
    p.append(_eye(cx - 8, cy - 35, 0, 2.4, rng))
    p.append(_eye(cx + 8, cy - 35, 0, 2.4, rng))
    p.append(_curve([(cx - 7, cy - 22), (cx, cy - 18), (cx + 7, cy - 22)], 0, 2))
    p.append(_poly([(cx - 24, cy - 8), (cx + 24, cy - 8), (cx + 38, cy + 62), (cx - 38, cy + 62), (cx - 24, cy - 8)], 0, 3))
    p.append(_line(cx - 24, cy + 14, cx - 48, cy + 34, 0, 3))
    p.append(_line(cx + 24, cy + 14, cx + 48, cy + 34, 0, 3))
    p.append(_line(cx - 16, cy + 62, cx - 20, cy + 86, 0, 3))
    p.append(_line(cx + 16, cy + 62, cx + 20, cy + 86, 0, 3))
    anchor = {"x": cx, "y": cy - 57, "eye_y": cy - 35, "head_r": 24}
    if kind == "wizard":
        p.append(_poly([(cx - 28, cy - 48), (cx, cy - 96), (cx + 28, cy - 48), (cx - 28, cy - 48)], 6, 3))
        p.append(_poly(_star_pts(cx, cy - 68, 8, 3.5), 3, 2))
        p.append(_curve([(cx - 18, cy - 14), (cx, cy + 12), (cx + 18, cy - 14)], 7, 3))
        p.append(_line(cx + 48, cy + 34, cx + 52, cy + 90, 5, 3))
        p.append(_poly(_star_pts(cx + 52, cy + 86, 9, 4), 3, 2))
        anchor["y"] = cy - 100
    elif kind == "pirate":
        p.append(_curve([(cx - 40, cy - 54), (cx - 14, cy - 82), (cx + 14, cy - 82), (cx + 40, cy - 54)], 0, 3))
        p.append(_line(cx - 46, cy - 52, cx + 46, cy - 52, 0, 3))
        p.append(_ellipse(cx + 8, cy - 35, 7, 8, 0, 2, rng, n=10))
        p.append(_line(cx + 10, cy - 48, cx + 22, cy - 28, 0, 2))
        p.append(_curve([(cx + 46, cy + 32), (cx + 62, cy + 40), (cx + 54, cy + 52)], 5, 3))
        anchor["y"] = cy - 84
        p.append(_ellipse(cx - 48, cy + 20, 10, 8, 1, 2, rng, n=12))
        p.append(_eye(cx - 48, cy + 18, 0, 1.6, rng))
    elif kind == "knight":
        p.append(_curve([(cx - 26, cy - 42), (cx - 22, cy - 64), (cx, cy - 70), (cx + 22, cy - 64), (cx + 26, cy - 42)], 0, 3))
        p.append(_line(cx - 22, cy - 36, cx + 22, cy - 36, 0, 2))
        p.append(_line(cx - 20, cy - 24, cx + 20, cy - 24, 0, 2))
        p.append(_line(cx, cy - 70, cx + 8, cy - 84, 0, 2))
        p.append(_line(cx + 8, cy - 84, cx + 22, cy - 80, 1, 3))
        p.append(_ellipse(cx - 48, cy + 36, 20, 25, 5, 3, rng, n=18))
        p.append(_ellipse(cx - 48, cy + 36, 10, 13, 5, 2, rng, n=12))
        p.append(_line(cx + 48, cy + 34, cx + 54, cy - 34, 5, 3))
        p.append(_line(cx + 40, cy + 8, cx + 62, cy + 8, 3, 3))
        anchor["y"] = cy - 72
    elif kind == "mermaid":
        p.append(_curve([(cx - 24, cy - 46), (cx - 34, cy - 16), (cx - 22, cy - 4)], 1, 3))
        p.append(_curve([(cx + 24, cy - 46), (cx + 34, cy - 16), (cx + 22, cy - 4)], 1, 3))
        p.append(_curve([(cx - 24, cy + 62), (cx, cy + 82), (cx + 24, cy + 62)], 1, 2))
        p.append(_poly([(cx - 28, cy + 54), (cx - 12, cy + 86), (cx - 34, cy + 78)], 1, 3))
        p.append(_poly([(cx + 28, cy + 54), (cx + 12, cy + 86), (cx + 34, cy + 78)], 1, 3))
    return p, anchor


def _alien(rng):
    cx, cy = 116, 110
    p = [_ellipse(cx, cy - 18, 38, 42, 4, 3, rng)]
    p.append(_line(cx - 12, cy - 58, cx - 18, cy - 76, 4, 2))
    p.append(_line(cx + 12, cy - 58, cx + 18, cy - 76, 4, 2))
    p.append(_ellipse(cx - 18, cy - 78, 5, 5, 1, 2, rng, n=10))
    p.append(_ellipse(cx + 18, cy - 78, 5, 5, 1, 2, rng, n=10))
    for sx in (-1, 1):
        p.append(_ellipse(cx + sx * 15, cy - 22, 11, 17, 0, 3, rng, n=16))
        p.append(_eye(cx + sx * 15, cy - 20, 7, 4, rng))
    p.append(_curve([(cx - 6, cy + 6), (cx, cy + 10), (cx + 6, cy + 6)], 0, 2))
    p.append(_poly([(cx - 20, cy + 24), (cx + 20, cy + 24), (cx + 34, cy + 68), (cx - 34, cy + 68), (cx - 20, cy + 24)], 4, 3))
    for sx in (-1, 1):
        p.append(_line(cx + sx * 34, cy + 34, cx + sx * 52, cy + 48, 4, 3))
        p.append(_line(cx + sx * 14, cy + 68, cx + sx * 16, cy + 86, 4, 3))
    return p, {"x": cx, "y": cy - 60, "eye_y": cy - 22, "head_r": 38}


def _snowman(rng):
    cx = 116
    p = [_ellipse(cx, 164, 40, 34, 0, 3, rng), _ellipse(cx, 114, 30, 28, 0, 3, rng), _ellipse(cx, 72, 22, 22, 0, 3, rng)]
    p += [_eye(cx - 7, 68, 0, 2.4, rng), _eye(cx + 7, 68, 0, 2.4, rng)]
    p.append(_poly([(cx, 72), (cx + 17, 77), (cx, 80)], 2, 2))
    p.append(_curve([(cx - 7, 84), (cx, 88), (cx + 7, 84)], 0, 2))
    p.append(_curve([(cx - 24, 98), (cx, 107), (cx + 24, 98)], 1, 3))
    p.append(_line(cx + 22, 100, cx + 26, 128, 1, 3))
    for by in (112, 126, 162, 174):
        p.append(_ellipse(cx, by, 3, 3, 0, 2, rng, n=8))
    p.append(_line(cx - 28, 108, cx - 54, 92, 0, 2))
    p.append(_line(cx - 54, 92, cx - 62, 80, 0, 2))
    p.append(_line(cx + 28, 108, cx + 54, 92, 0, 2))
    p.append(_line(cx + 54, 92, cx + 62, 80, 0, 2))
    p.append(_poly([(cx - 18, 52), (cx + 18, 52), (cx + 14, 36), (cx - 14, 36), (cx - 18, 52)], 0, 3))
    p.append(_line(cx - 18, 50, cx + 18, 50, 5, 3))
    return p, {"x": cx, "y": 30, "eye_y": 68, "head_r": 22}


def _pizza(rng):
    cx, cy = 116, 112
    p = [_poly([(cx, cy - 56), (cx + 56, cy + 42), (cx - 56, cy + 42), (cx, cy - 56)], 2, 3)]
    p.append(_curve([(cx - 56, cy + 42), (cx, cy + 58), (cx + 56, cy + 42)], 2, 4))
    for x, y, c in ((-20, 8, 1), (16, 16, 1), (-4, 34, 1), (25, 2, 1), (-30, 32, 1)):
        p.append(_ellipse(cx + x, cy + y, 9, 8, c, 2, rng, n=12))
    p.append(_curve([(cx - 26, -4), (cx - 18, 2), (cx - 22, 8)], 3, 2))
    p.append(_curve([(cx + 20, -8), (cx + 28, -1), (cx + 22, 5)], 3, 2))
    return p, {"x": cx, "y": cy - 56, "eye_y": cy - 10, "head_r": 38}


def _donut(rng):
    cx, cy = 116, 110
    p = [_ellipse(cx, cy, 50, 44, 2, 4, rng, n=32)]
    p.append(_ellipse(cx, cy + 2, 27, 24, 0, 3, rng, n=24))
    p.append(_ellipse(cx, cy - 2, 15, 13, 7, 2, rng, n=18))
    for x, y, c in ((-30, -12, 1), (26, -18, 5), (-14, 24, 3), (28, 18, 6), (-34, 12, 4), (8, -30, 1)):
        p.append(_line(cx + x, cy + y, cx + x + 5, cy + y + 3, c, 2))
    return p, {"x": cx, "y": cy - 44, "eye_y": cy - 2, "head_r": 44}


def _hotdog(rng):
    cx, cy = 116, 112
    p = [_curve([(54, 128), (76, 80), (116, 68), (156, 80), (178, 128)], 2, 4)]
    p.append(_curve([(62, 142), (86, 100), (116, 90), (146, 100), (170, 142)], 0, 3))
    p.append(_curve([(66, 128), (88, 92), (116, 82), (144, 92), (166, 128)], 1, 3))
    p.append(_curve([(66, 128), (86, 140), (116, 144), (146, 140), (166, 128)], 0, 3))
    p.append(_curve([(78, 110), (96, 104), (112, 114), (130, 104), (150, 112)], 3, 2))
    return p, {"x": cx, "y": cy - 48, "eye_y": cy - 18, "head_r": 36}


def _burger(rng):
    cx, cy = 116, 112
    p = [_curve([(64, 92), (76, 64), (116, 54), (156, 64), (168, 92)], 2, 4)]
    p.append(_line(64, 92, 168, 92, 0, 3))
    p.append(_line(58, 106, 174, 106, 4, 3))
    p.append(_line(54, 120, 178, 120, 1, 3))
    p.append(_curve([(62, 134), (86, 148), (116, 150), (146, 148), (170, 134)], 2, 4))
    for x in (86, 106, 126, 146):
        p.append(_ellipse(x, 74, 2, 2, 7, 2, rng, n=8))
    return p, {"x": cx, "y": cy - 54, "eye_y": cy - 26, "head_r": 40}


def _cup(rng):
    cx, cy = 112, 116
    p = [_poly([(78, 82), (146, 82), (136, 154), (88, 154), (78, 82)], 0, 3)]
    p.append(_ellipse(cx, 82, 34, 10, 0, 3, rng, n=18))
    p.append(_ellipse(cx, 82, 25, 5, 1, 2, rng, n=16))
    p.append(_curve([(146, 98), (174, 106), (168, 134), (138, 136)], 0, 3))
    p.append(_curve([(96, 66), (88, 52), (100, 42)], 0, 2))
    p.append(_curve([(116, 64), (108, 48), (120, 36)], 0, 2))
    p.append(_curve([(134, 66), (128, 52), (140, 42)], 0, 2))
    p.append(_ellipse(cx, 132, 12, 8, 2, 2, rng, n=12))
    return p, {"x": cx, "y": 62, "eye_y": 92, "head_r": 34}


def _icecream(rng):
    cx, cy = 116, 112
    p = [_poly([(88, 112), (144, 112), (116, 188), (88, 112)], 2, 3)]
    for x, y in ((102, 128), (126, 140), (112, 162)):
        p.append(_line(x, y, x + 18, y + 10, 2, 2))
    p.append(_ellipse(cx, 84, 28, 25, 1, 3, rng))
    p.append(_ellipse(cx - 16, 102, 20, 18, 3, 3, rng))
    p.append(_ellipse(cx + 18, 100, 19, 18, 4, 3, rng))
    p.append(_ellipse(cx + 2, 48, 9, 9, 1, 2, rng, n=12))
    p.append(_curve([(cx + 2, 40), (cx + 10, 28), (cx + 22, 30)], 0, 2))
    return p, {"x": cx, "y": 44, "eye_y": 82, "head_r": 32}


def _cake(rng):
    cx, cy = 116, 112
    p = [_poly([(66, 122), (166, 122), (156, 176), (76, 176), (66, 122)], 2, 3)]
    p.append(_curve([(66, 122), (86, 108), (116, 116), (146, 108), (166, 122)], 1, 3))
    p.append(_curve([(74, 138), (92, 130), (112, 140), (134, 130), (156, 140)], 7, 2))
    p.append(_poly([(92, 108), (140, 108), (132, 82), (100, 82), (92, 108)], 1, 3))
    for x in (102, 116, 130):
        p.append(_ellipse(x, 78, 8, 8, 7, 2, rng, n=10))
    p.append(_ellipse(cx, 64, 6, 6, 1, 2, rng, n=10))
    p.append(_curve([(cx - 10, 168), (cx - 2, 164), (cx + 8, 168)], 0, 2))
    return p, {"x": cx, "y": 54, "eye_y": 96, "head_r": 34}


def _toaster(rng):
    cx, cy = 116, 118
    p = [_poly([(58, 94), (164, 94), (156, 166), (66, 166), (58, 94)], 0, 3)]
    p.append(_line(54, 94, 168, 94, 5, 2))
    p.append(_curve([(86, 94), (88, 68), (116, 62), (142, 68), (144, 94)], 2, 3))
    p.append(_line(78, 122, 144, 122, 5, 2))
    p.append(_line(78, 134, 128, 134, 5, 2))
    p.append(_ellipse(150, 130, 5, 5, 1, 2, rng, n=10))
    for sx in (-1, 1):
        p.append(_line(cx + sx * 24, 166, cx + sx * 24, 182, 0, 3))
    p.append(_line(140, 110, 156, 110, 5, 3))
    return p, {"x": cx, "y": 62, "eye_y": 116, "head_r": 36}


def _potato(rng):
    cx, cy = 116, 124
    pts = []
    for i in range(24):
        a = math.tau * i / 24
        r = 1.0 + 0.12 * math.sin(a * 3) + (rng.uniform(-0.04, 0.04) if 0 < i < 24 else 0)
        pts.append((cx + math.cos(a) * 48 * r, cy + math.sin(a) * 34 * r))
    pts.append(pts[0])
    p = [_curve(pts, 2, 3, steps=1)]
    p += [_eye(cx - 15, cy - 6, 0, 3, rng), _eye(cx + 15, cy - 6, 0, 3, rng)]
    p.append(_curve([(cx - 10, cy + 10), (cx, cy + 17), (cx + 10, cy + 10)], 0, 2))
    for x, y in ((-28, 10), (30, 4), (-8, -22)):
        p.append(_ellipse(cx + x, cy + y, 4, 3, 0, 2, rng, n=8))
    return p, {"x": cx, "y": cy - 38, "eye_y": cy - 6, "head_r": 34}


def _broccoli(rng):
    cx, cy = 116, 112
    p = [_poly([(98, 124), (134, 124), (142, 178), (90, 178), (98, 124)], 4, 3)]
    for x, y, r in ((76, 96, 28), (112, 72, 34), (150, 96, 28), (94, 112, 26), (134, 112, 26)):
        p.append(_ellipse(x, y, r, r * 0.82, 4, 3, rng, n=18))
    for x, y in ((78, 86), (108, 60), (144, 86), (98, 106), (132, 104)):
        p.append(_ellipse(x, y, 10, 8, 5, 2, rng, n=12))
    return p, {"x": cx, "y": 40, "eye_y": 92, "head_r": 46}


def _tree(rng):
    cx = 116
    p = [_poly([(100, 186), (108, 108), (136, 108), (144, 186), (100, 186)], 2, 3)]
    for x, y, rx, ry in ((116, 82, 42, 32), (82, 100, 30, 25), (150, 100, 30, 25), (104, 58, 28, 22), (134, 62, 24, 20)):
        p.append(_ellipse(x, y, rx, ry, 4, 3, rng, n=20))
    p.append(_curve([(110, 140), (94, 130), (88, 116)], 2, 2))
    p.append(_curve([(134, 148), (150, 136), (152, 122)], 2, 2))
    for x, y in ((102, 156), (132, 162), (118, 174)):
        p.append(_line(x, y, x + 9, y + 4, 2, 2))
    return p, {"x": cx, "y": 38, "eye_y": 80, "head_r": 40}


def _flower(rng):
    cx, cy = 116, 112
    p = [_line(cx, 112, cx + 4, 188, 4, 3, 4)]
    p.append(_curve([(cx + 2, 158), (cx - 28, 142), (cx - 38, 156), (cx - 8, 170)], 4, 2))
    p.append(_curve([(cx + 3, 146), (cx + 30, 132), (cx + 40, 146), (cx + 10, 158)], 4, 2))
    for i in range(8):
        a = i * math.pi / 4
        p.append(_ellipse(cx + math.cos(a) * 30, 86 + math.sin(a) * 30, 14, 14, 1, 2, rng, n=12))
    p.append(_ellipse(cx, 86, 18, 18, 3, 3, rng, n=16))
    p += [_eye(cx - 6, 84, 0, 1.8, rng), _eye(cx + 6, 84, 0, 1.8, rng)]
    p.append(_curve([(cx - 5, 93), (cx, 97), (cx + 5, 93)], 0, 2))
    return p, {"x": cx, "y": 52, "eye_y": 84, "head_r": 34}


def _cactus(rng):
    cx, cy = 116, 112
    p = [_curve([(100, 178), (98, 86), (104, 64), (116, 58), (128, 64), (134, 86), (132, 178)], 4, 4)]
    p.append(_line(100, 178, 132, 178, 0, 2))
    p.append(_curve([(100, 116), (76, 112), (72, 94), (90, 90), (98, 104)], 4, 4))
    p.append(_curve([(132, 136), (156, 132), (160, 114), (142, 110), (134, 124)], 4, 4))
    for x, y in ((102, 76), (126, 70), (108, 100), (118, 148), (106, 160), (90, 94)):
        p.append(_line(x, y, x + (5 if x < 116 else -5), y - 4, 2, 2))
    p += [_eye(cx - 7, 82, 0, 2.2, rng), _eye(cx + 7, 82, 0, 2.2, rng)]
    p.append(_curve([(cx - 5, 92), (cx, 96), (cx + 5, 92)], 0, 2))
    p.append(_poly([(92, 178), (140, 178), (132, 194), (100, 194), (92, 178)], 2, 3))
    return p, {"x": cx, "y": 58, "eye_y": 82, "head_r": 28}


def _sun(rng):
    cx, cy = 116, 108
    p = [_ellipse(cx, cy, 40, 40, 2, 4, rng, n=28)]
    for i in range(12):
        a = i * math.tau / 12
        p.append(_line(cx + math.cos(a) * 52, cy + math.sin(a) * 52, cx + math.cos(a) * 74, cy + math.sin(a) * 74, 3, 3))
    p += [_eye(cx - 13, cy - 4, 0, 3, rng), _eye(cx + 13, cy - 4, 0, 3, rng)]
    p.append(_curve([(cx - 12, cy + 12), (cx, cy + 20), (cx + 12, cy + 12)], 0, 3))
    return p, {"x": cx, "y": cy - 40, "eye_y": cy - 4, "head_r": 40}


def _moon(rng):
    cx, cy = 122, 108
    p = [_curve([(140, 52), (100, 56), (72, 86), (72, 124), (96, 156), (134, 164), (162, 140), (140, 138), (114, 120), (112, 88), (130, 66), (140, 52)], 3, 4, steps=4)]
    for x, y, s, c in ((62, 52, 7, 3), (184, 74, 6, 2), (170, 170, 7, 3), (56, 152, 5, 2)):
        p.append(_poly(_star_pts(x, y, s, s * 0.4), c, 2))
    p += [_eye(cx - 16, cy - 2, 0, 2.2, rng), _eye(cx + 4, cy - 4, 0, 2.2, rng)]
    p.append(_curve([(cx - 14, cy + 12), (cx - 4, cy + 16), (cx + 8, cy + 10)], 0, 2))
    return p, {"x": cx, "y": 52, "eye_y": cy - 4, "head_r": 38}


def _cloud(rng):
    cx, cy = 116, 104
    p = [_curve([(66, 128), (58, 104), (80, 86), (100, 72), (130, 68), (156, 82), (174, 104), (160, 130), (66, 128)], 5, 3, steps=4)]
    p += [_eye(cx - 16, cy - 4, 0, 2.6, rng), _eye(cx + 16, cy - 4, 0, 2.6, rng)]
    p.append(_curve([(cx - 10, cy + 8), (cx, cy + 14), (cx + 10, cy + 8)], 0, 2))
    for x in (86, 116, 146):
        p.append(_line(x, 148, x - 6, 166, 5, 2))
    return p, {"x": cx, "y": 68, "eye_y": cy - 4, "head_r": 42}


def _heart(rng):
    cx, cy = 116, 114
    p = [_curve([(cx, cy + 46), (72, 106), (72, 78), (94, 66), (cx, 86), (138, 66), (160, 78), (160, 106), (cx, cy + 46)], 1, 4, steps=5)]
    p += [_eye(cx - 14, cy - 4, 0, 2.6, rng), _eye(cx + 14, cy - 4, 0, 2.6, rng)]
    p.append(_curve([(cx - 10, cy + 10), (cx, cy + 17), (cx + 10, cy + 10)], 0, 2))
    p.append(_line(80, 78, 88, 90, 7, 3))
    return p, {"x": cx, "y": 68, "eye_y": cy - 4, "head_r": 38}


def _star(rng):
    cx, cy = 116, 110
    p = [_poly(_star_pts(cx, cy, 62, 29), 3, 4)]
    p += [_eye(cx - 14, cy - 2, 0, 3, rng), _eye(cx + 14, cy - 2, 0, 3, rng)]
    p.append(_curve([(cx - 10, cy + 12), (cx, cy + 19), (cx + 10, cy + 12)], 0, 2))
    return p, {"x": cx, "y": cy - 56, "eye_y": cy - 2, "head_r": 42}


def _house(rng):
    cx = 116
    p = [_poly([(68, 158), (68, 98), (116, 56), (164, 98), (164, 158), (68, 158)], 0, 3)]
    p.append(_poly([(58, 102), (116, 50), (174, 102), (58, 102)], 1, 3))
    p.append(_poly([(136, 64), (136, 46), (150, 46), (150, 76)], 0, 2))
    p.append(_poly([(104, 158), (104, 120), (128, 120), (128, 158), (104, 158)], 2, 3))
    p.append(_ellipse(112, 140, 2.2, 2.2, 3, 2, rng, n=8))
    for x, y in ((80, 112), (144, 112)):
        p.append(_poly([(x, y), (x + 18, y), (x + 18, y + 18), (x, y + 18), (x, y)], 5, 2))
        p.append(_line(x + 9, y, x + 9, y + 18, 5, 2))
        p.append(_line(x, y + 9, x + 18, y + 9, 5, 2))
    return p, {"x": cx, "y": 50, "eye_y": 112, "head_r": 38}


def _castle(rng):
    cx = 116
    p = [_poly([(64, 172), (64, 98), (94, 98), (94, 172), (64, 172)], 0, 3)]
    p.append(_poly([(138, 172), (138, 98), (168, 98), (168, 172), (138, 172)], 0, 3))
    p.append(_poly([(88, 172), (88, 76), (144, 76), (144, 172), (88, 172)], 0, 3))
    for x, top in ((64, 98), (94, 98), (138, 98), (168, 98), (88, 76), (144, 76)):
        p.append(_poly([(x - 11, top), (x, top - 18), (x + 11, top)], 1, 2))
    p.append(_curve([(104, 172), (104, 142), (116, 128), (128, 142), (128, 172)], 2, 3))
    for x, y in ((76, 116), (152, 120), (100, 96), (132, 96)):
        p.append(_poly([(x, y), (x + 10, y), (x + 10, y + 14), (x, y + 14), (x, y)], 5, 2))
    p.append(_line(116, 76, 116, 48, 0, 2))
    p.append(_poly([(116, 48), (138, 56), (116, 64)], 3, 2))
    return p, {"x": cx, "y": 48, "eye_y": 104, "head_r": 36}


def _rocket(rng):
    cx, cy = 116, 108
    p = [_curve([(116, 36), (140, 72), (142, 132), (90, 132), (92, 72), (116, 36)], 0, 4, steps=4)]
    p.append(_ellipse(cx, 86, 15, 15, 5, 3, rng, n=18))
    p.append(_ellipse(cx, 86, 8, 8, 7, 2, rng, n=12))
    p.append(_poly([(92, 112), (66, 148), (92, 140), (92, 112)], 1, 3))
    p.append(_poly([(140, 112), (166, 148), (140, 140), (140, 112)], 1, 3))
    p.append(_curve([(102, 132), (96, 158), (116, 178), (136, 158), (130, 132)], 2, 3))
    p.append(_curve([(108, 132), (112, 156), (116, 166), (120, 156), (124, 132)], 3, 2))
    p.append(_line(cx, 132, cx, 148, 0, 2))
    return p, {"x": cx, "y": 36, "eye_y": 86, "head_r": 30}


def _bike(rng):
    cx, cy = 116, 124
    p = []
    for x in (74, 158):
        p.append(_ellipse(x, 152, 28, 28, 0, 3, rng, n=20))
        p.append(_ellipse(x, 152, 5, 5, 2, 2, rng, n=8))
        for i in range(6):
            a = i * math.tau / 6
            p.append(_line(x + math.cos(a) * 6, 152 + math.sin(a) * 6, x + math.cos(a) * 24, 152 + math.sin(a) * 24, 0, 1))
    p.append(_line(74, 152, 116, 106, 5, 3))
    p.append(_line(158, 152, 116, 106, 5, 3))
    p.append(_line(116, 106, 116, 84, 5, 3))
    p.append(_line(74, 152, 104, 132, 5, 2))
    p.append(_line(104, 132, 116, 106, 5, 2))
    p.append(_line(116, 106, 142, 106, 0, 2))
    p.append(_line(142, 106, 146, 98, 0, 2))
    p.append(_line(104, 112, 132, 112, 0, 3))
    p.append(_line(110, 112, 110, 100, 5, 2))
    p.append(_line(126, 112, 126, 100, 5, 2))
    p.append(_line(116, 84, 128, 84, 0, 2))
    return p, {"x": cx, "y": cy - 46, "eye_y": cy, "head_r": 36}


def _car(rng):
    cx, cy = 116, 118
    p = [_curve([(48, 132), (58, 102), (92, 96), (108, 66), (142, 66), (160, 96), (180, 104), (184, 132)], 0, 4)]
    p.append(_line(48, 132, 184, 132, 0, 3))
    p.append(_poly([(104, 94), (114, 74), (138, 74), (150, 94), (104, 94)], 5, 2))
    p.append(_line(128, 74, 128, 94, 5, 2))
    for x in (76, 158):
        p.append(_ellipse(x, 136, 15, 15, 0, 4, rng, n=16))
        p.append(_ellipse(x, 136, 6, 6, 5, 2, rng, n=10))
    p.append(_ellipse(170, 116, 4, 4, 3, 2, rng, n=8))
    p.append(_line(58, 118, 74, 118, 1, 2))
    return p, {"x": cx, "y": 70, "eye_y": 92, "head_r": 32}


def _boat(rng):
    cx = 116
    p = [_curve([(50, 138), (66, 170), (166, 170), (182, 138), (50, 138)], 2, 4)]
    p.append(_line(116, 138, 116, 48, 0, 3))
    p.append(_poly([(116, 54), (116, 124), (166, 124), (116, 54)], 7, 3))
    p.append(_poly([(110, 70), (110, 124), (72, 124), (110, 70)], 1, 3))
    p.append(_curve([(40, 180), (64, 172), (88, 180), (112, 172), (136, 180), (160, 172), (184, 180)], 5, 2))
    p.append(_ellipse(cx - 26, 54, 5, 8, 2, 2, rng, n=10))
    return p, {"x": cx, "y": 48, "eye_y": 100, "head_r": 28}


def _plane(rng):
    cx, cy = 116, 114
    p = [_curve([(52, 116), (96, 94), (168, 90), (188, 104), (160, 118), (82, 130), (52, 116)], 0, 3, steps=4)]
    p.append(_poly([(108, 110), (84, 62), (104, 62), (140, 106)], 0, 3))
    p.append(_poly([(116, 124), (96, 166), (116, 166), (146, 128)], 0, 3))
    p.append(_line(156, 94, 170, 66, 0, 3))
    for x in (92, 112, 132, 152):
        p.append(_eye(x, 106, 5, 2.2, rng))
    p.append(_curve([(84, 148), (108, 158), (138, 148)], 5, 2))
    return p, {"x": cx, "y": 62, "eye_y": 100, "head_r": 30}


def _train(rng):
    cx = 116
    p = [_poly([(62, 96), (118, 96), (118, 152), (62, 152), (62, 96)], 0, 3)]
    p.append(_poly([(118, 112), (162, 112), (162, 152), (118, 152), (118, 112)], 1, 3))
    p.append(_poly([(72, 96), (80, 70), (108, 70), (114, 96), (72, 96)], 5, 3))
    p.append(_poly([(150, 130), (150, 112), (176, 112), (176, 130), (150, 130)], 0, 2))
    for x in (78, 100, 138, 158):
        p.append(_ellipse(x, 156, 9, 9, 0, 3, rng, n=12))
        p.append(_ellipse(x, 156, 3, 3, 2, 2, rng, n=8))
    p.append(_ellipse(76, 76, 9, 9, 7, 2, rng, n=10))
    p.append(_ellipse(98, 64, 13, 11, 7, 2, rng, n=12))
    p.append(_line(52, 168, 184, 168, 0, 2))
    return p, {"x": cx, "y": 64, "eye_y": 90, "head_r": 30}


def _ball(rng):
    cx, cy = 116, 108
    p = [_ellipse(cx, cy, 48, 48, 0, 4, rng, n=28)]
    for i in range(6):
        a = i * math.tau / 6
        x, y = cx + math.cos(a) * 26, cy + math.sin(a) * 26
        p.append(_ellipse(x, y, 11, 11, 0, 2, rng, n=8))
    p.append(_ellipse(cx, cy, 12, 12, 2, 2, rng, n=12))
    return p, {"x": cx, "y": cy - 48, "eye_y": cy, "head_r": 48}


def _balloon(rng):
    cx, cy = 116, 92
    p = [_ellipse(cx, cy, 38, 46, 1, 3, rng, n=24)]
    p.append(_poly([(cx - 8, cy + 44), (cx, cy + 54), (cx + 8, cy + 44), (cx - 8, cy + 44)], 1, 2))
    p.append(_curve([(cx, cy + 54), (cx - 12, cy + 86), (cx + 6, cy + 116), (cx - 8, cy + 148)], 0, 2))
    p += [_eye(cx - 12, cy - 4, 0, 2.4, rng), _eye(cx + 12, cy - 4, 0, 2.4, rng)]
    p.append(_curve([(cx - 8, cy + 10), (cx, cy + 15), (cx + 8, cy + 10)], 0, 2))
    p.append(_curve([(cx - 22, cy - 20), (cx - 14, cy - 30), (cx - 4, cy - 34)], 7, 3))
    return p, {"x": cx, "y": cy - 46, "eye_y": cy - 4, "head_r": 40}


def _book(rng):
    cx = 116
    p = [_poly([(50, 82), (112, 96), (116, 166), (54, 152), (50, 82)], 2, 3)]
    p.append(_poly([(182, 82), (120, 96), (116, 166), (178, 152), (182, 82)], 5, 3))
    p.append(_line(116, 96, 116, 166, 0, 3))
    for y in (106, 120, 134):
        p.append(_line(64, y + 4, 102, y + 12, 0, 2))
        p.append(_line(168, y + 4, 130, y + 12, 0, 2))
    p.append(_curve([(80, 54), (108, 50), (116, 68), (124, 50), (152, 54)], 3, 3))
    return p, {"x": cx, "y": 58, "eye_y": 112, "head_r": 32}


def _guitar(rng):
    cx, cy = 116, 122
    p = [_ellipse(cx, cy + 18, 36, 30, 2, 4, rng), _ellipse(cx, cy - 16, 27, 26, 2, 4, rng)]
    p.append(_line(cx, cy - 40, cx, cy - 96, 0, 4))
    p.append(_ellipse(cx, cy + 18, 12, 12, 0, 3, rng, n=14))
    p.append(_line(cx - 8, cy + 18, cx + 8, cy + 18, 0, 2))
    for dx in (-6, -2, 2, 6):
        p.append(_line(cx + dx, cy - 42, cx + dx, cy + 18, 0, 2))
    p.append(_ellipse(cx, cy - 98, 9, 9, 1, 3, rng, n=12))
    return p, {"x": cx, "y": cy - 96, "eye_y": cy - 18, "head_r": 32}


def _sword(rng):
    cx, cy = 116, 108
    p = [_poly([(116, 28), (132, 56), (126, 146), (116, 162), (106, 146), (100, 56), (116, 28)], 5, 3)]
    p.append(_line(116, 40, 116, 148, 7, 2))
    p.append(_line(78, 146, 154, 146, 3, 4))
    p.append(_line(116, 146, 116, 186, 0, 4))
    p.append(_ellipse(116, 190, 8, 8, 1, 3, rng, n=12))
    return p, {"x": cx, "y": 28, "eye_y": 78, "head_r": 24}


def _crown(rng):
    cx, cy = 116, 112
    p = [_poly([(66, 152), (62, 86), (90, 112), (116, 68), (142, 112), (170, 86), (166, 152), (66, 152)], 3, 4)]
    p.append(_line(68, 152, 164, 152, 0, 3))
    for x, c in ((88, 1), (116, 5), (144, 4)):
        p.append(_ellipse(x, 134, 7, 7, c, 2, rng, n=10))
    for x, y in ((90, 112), (116, 68), (142, 112)):
        p.append(_ellipse(x, y, 6, 6, 1, 2, rng, n=10))
    return p, {"x": cx, "y": 64, "eye_y": 110, "head_r": 36}


def _bulb(rng):
    cx, cy = 116, 102
    p = [_ellipse(cx, cy, 38, 40, 3, 4, rng, n=24)]
    p.append(_poly([(96, 136), (136, 136), (130, 164), (102, 164), (96, 136)], 0, 3))
    p.append(_line(102, 148, 130, 148, 0, 2))
    p.append(_line(102, 156, 130, 156, 0, 2))
    p.append(_curve([(cx - 8, 88), (cx, 66), (cx + 10, 88)], 2, 2))
    for a in (-0.9, 0, 0.9):
        p.append(_line(cx + math.sin(a) * 52, cy - math.cos(a) * 52 - 8, cx + math.sin(a) * 66, cy - math.cos(a) * 66 - 8, 2, 2))
    return p, {"x": cx, "y": cy - 40, "eye_y": cy, "head_r": 38}


def _generic(rng):
    cx, cy = 116, 112
    p = [_ellipse(cx, cy, 48, 46, 0, 3, rng, n=28)]
    p += [_eye(cx - 16, cy - 8, 0, 3.4, rng), _eye(cx + 16, cy - 8, 0, 3.4, rng)]
    p.append(_curve([(cx - 12, cy + 14), (cx, cy + 24), (cx + 12, cy + 14)], 0, 3))
    p.append(_curve([(cx - 34, cy + 8), (cx - 44, cy + 16), (cx - 36, cy + 24)], 1, 2))
    p.append(_curve([(cx + 34, cy + 8), (cx + 44, cy + 16), (cx + 36, cy + 24)], 1, 2))
    return p, {"x": cx, "y": cy - 46, "eye_y": cy - 8, "head_r": 46}


# Ordered aliases: more specific phrases come first.
ALIASES = [
    (("hot dog", "hotdog"), "hotdog"),
    (("pizza",), "pizza"),
    (("donut", "doughnut"), "donut"),
    (("burger", "hamburger", "cheeseburger"), "burger"),
    (("broccoli",), "broccoli"),
    (("potato",), "potato"),
    (("toaster", "toast"), "toaster"),
    (("cupcake", "cake", "birthday cake"), "cake"),
    (("ice cream", "icecream"), "icecream"),
    (("teacup", "cup", "mug", "coffee"), "cup"),
    (("snowman",), "snowman"),
    (("jellyfish", "jelly fish"), "jelly"),
    (("dinosaur", "t-rex", "trex"), "dino"),
    (("dragon",), "dragon"),
    (("robot",), "robot"),
    (("ghost",), "ghost"),
    (("alien", "ufo"), "alien"),
    (("mermaid",), "mermaid"),
    (("wizard", "witch", "sorcerer", "warlock"), "wizard"),
    (("pirate",), "pirate"),
    (("knight", "paladin", "guard"), "knight"),
    (("snail",), "snail"),
    (("turtle", "tortoise"), "turtle"),
    (("frog",), "frog"),
    (("crab",), "crab"),
    (("penguin", "duck", "owl", "seagull", "pigeon", "bird", "chicken", "eagle"), "bird"),
    (("shark", "whale", "fish", "dolphin"), "fish"),
    (("giraffe", "llama", "moose", "cow"), "quad"),
    (("cat", "kitten", "dog", "puppy", "bear", "panda", "pig", "hippo", "hamster", "mouse", "koala", "raccoon", "sloth", "capybara", "walrus", "fox", "wolf", "rabbit", "bunny", "squirrel"), "quad"),
    (("rocket", "spaceship"), "rocket"),
    (("bicycle", "bike", "cycling", "cycle"), "bike"),
    (("car", "taxi", "truck", "bus"), "car"),
    (("boat", "ship", "sailboat"), "boat"),
    (("plane", "airplane", "jet"), "plane"),
    (("train", "locomotive"), "train"),
    (("house", "home", "cabin"), "house"),
    (("castle", "palace"), "castle"),
    (("tree", "forest"), "tree"),
    (("flower", "rose", "tulip", "sunflower"), "flower"),
    (("cactus",), "cactus"),
    (("sun", "sunny"), "sun"),
    (("moon",), "moon"),
    (("cloud", "rain", "storm", "thunder"), "cloud"),
    (("heart", "love"), "heart"),
    (("star", "stars"), "star"),
    (("ball", "soccer", "football", "basketball", "tennis", "marble"), "ball"),
    (("balloon",), "balloon"),
    (("book", "novel", "diary"), "book"),
    (("guitar", "saxophone", "violin", "piano", "music"), "guitar"),
    (("sword", "dagger", "blade"), "sword"),
    (("crown", "king", "queen", "princess", "prince"), "crown"),
    (("bulb", "lightbulb", "idea"), "bulb"),
]

QUAD_KINDS = (
    "cat", "dog", "bear", "panda", "pig", "hippo", "hamster", "mouse", "koala", "raccoon",
    "sloth", "capybara", "walrus", "fox", "wolf", "rabbit", "bunny", "squirrel", "giraffe",
    "llama", "moose", "cow",
)


def _pick_recipe(prompt):
    text = " " + re.sub(r"[^a-z0-9 ]+", " ", (prompt or "").lower()) + " "
    for words, name in ALIASES:
        if any(f" {w} " in text or f" {w}s " in text for w in words):
            if name == "quad":
                kind = next((k for k in QUAD_KINDS if f" {k} " in text or f" {k}s " in text), "cat")
                if kind in ("rabbit", "bunny"):
                    kind = "rabbit"
                return name, kind
            if name == "bird":
                kind = next((k for k in ("penguin", "duck", "owl", "seagull", "pigeon") if k in text), "bird")
                return name, kind
            if name == "fish":
                kind = next((k for k in ("shark", "whale") if k in text), "fish")
                return name, kind
            return name, ""
    return "generic", ""


def _add_accessories(paths, anchor, prompt, rng, style):
    text = " " + re.sub(r"[^a-z0-9 ]+", " ", (prompt or "").lower()) + " "
    ax, ay = anchor.get("x", 116), anchor.get("y", 60)
    ey = anchor.get("eye_y", ay + 18)
    hr = anchor.get("head_r", 30)
    has = lambda *ws: any(f" {w} " in text for w in ws)
    if has("party", "birthday") or (has("hat") and not has("crown")):
        hat_y = max(18, ay - 4)
        paths.append(_poly([(ax - hr * 0.65, hat_y), (ax, hat_y - 32), (ax + hr * 0.65, hat_y), (ax - hr * 0.65, hat_y)], 1, 3))
        paths.append(_ellipse(ax, hat_y - 34, 5, 5, 3, 2, rng, n=10))
        paths.append(_line(ax - hr * 0.65, hat_y, ax + hr * 0.65, hat_y, 5, 2))
    elif has("crown", "king", "queen") and anchor.get("recipe") != "crown":
        paths.append(_poly([(ax - 22, ay - 2), (ax - 24, ay - 24), (ax - 10, ay - 12), (ax, ay - 30), (ax + 10, ay - 12), (ax + 24, ay - 24), (ax + 22, ay - 2), (ax - 22, ay - 2)], 3, 3))
    if has("sunglasses", "glasses", "nerd"):
        for sx in (-1, 1):
            paths.append(_ellipse(ax + sx * hr * 0.42, ey, hr * 0.34, hr * 0.24, 0, 3, rng, n=12))
        paths.append(_line(ax - hr * 0.2, ey, ax + hr * 0.2, ey, 0, 2))
    if has("bicycle", "bike", "cycling", "cycle") and anchor.get("recipe") not in ("bike", "car", "train", "boat", "plane"):
        for x in (66, 166):
            paths.append(_ellipse(x, 182, 25, 25, 0, 3, rng, n=18))
            paths.append(_ellipse(x, 182, 4, 4, 2, 2, rng, n=8))
        paths.append(_line(66, 182, 116, 140, 5, 3))
        paths.append(_line(166, 182, 116, 140, 5, 3))
        paths.append(_line(116, 140, 116, 112, 5, 3))
        paths.append(_line(66, 182, 96, 158, 5, 2))
        paths.append(_line(96, 158, 116, 140, 5, 2))
        paths.append(_line(116, 140, 144, 140, 0, 2))
        paths.append(_line(144, 140, 148, 130, 0, 2))
        paths.append(_line(96, 150, 130, 150, 0, 3))
        paths.append(_line(116, 112, 130, 112, 0, 2))
    if has("skateboard"):
        paths.append(_curve([(54, 192), (84, 198), (116, 196), (148, 198), (178, 192)], 6, 3, steps=3))
        for x in (80, 152):
            paths.append(_ellipse(x, 204, 6, 6, 0, 2, rng, n=10))
            paths.append(_ellipse(x, 204, 2, 2, 2, 2, rng, n=8))
    if has("jetpack"):
        for sx in (-1, 1):
            paths.append(_poly([(116 + sx * 48, 118), (140 + sx * 38, 118), (142 + sx * 38, 162), (118 + sx * 38, 162), (116 + sx * 48, 118)], 5, 3))
            paths.append(_curve([(124 + sx * 38, 164), (130 + sx * 38, 180), (116 + sx * 38, 192), (108 + sx * 38, 180)], 2, 3))
    if has("balloon") and anchor.get("recipe") != "balloon":
        paths.append(_ellipse(176, 68, 22, 27, 1, 3, rng, n=20))
        paths.append(_curve([(176, 95), (164, 124), (176, 154), (166, 182)], 0, 2))
    if (has("mug", "coffee", "cup")) and anchor.get("recipe") not in ("cup",):
        paths.append(_poly([(158, 128), (188, 128), (184, 164), (162, 164), (158, 128)], 0, 3))
        paths.append(_curve([(188, 138), (204, 144), (198, 158), (184, 158)], 0, 2))
        paths.append(_curve([(168, 118), (164, 108), (172, 100)], 0, 2))
    if has("book", "read", "reading", "reads", "story", "diary", "novel", "tax return", "homework") and anchor.get("recipe") != "book":
        paths.append(_poly([(152, 146), (186, 154), (182, 190), (148, 182), (152, 146)], 5, 2))
        paths.append(_line(168, 152, 166, 185, 0, 2))
    if has("music", "guitar", "saxophone", "song", "sing") and anchor.get("recipe") != "guitar":
        for x, y in ((178, 82), (192, 112), (176, 138)):
            paths.append(_ellipse(x, y + 8, 5, 4, 6, 2, rng, n=8))
            paths.append(_line(x + 5, y + 8, x + 5, y - 8, 6, 2))
            paths.append(_line(x + 5, y - 8, x + 12, y - 5, 6, 2))
    if has("kite") and anchor.get("recipe") not in ("cloud",):
        paths.append(_poly(_star_pts(170, 66, 20, 10, points=4), 1, 2))
        paths.append(_curve([(170, 86), (160, 118), (174, 146), (162, 174)], 0, 2))
    if has("rain", "storm") and anchor.get("recipe") != "cloud":
        for x in (72, 104, 136, 164):
            paths.append(_line(x, 56, x - 6, 72, 5, 2))
    if has("snow") and anchor.get("recipe") != "snowman":
        for x, y in ((64, 66), (174, 88), (190, 132)):
            _sparkle(paths, x, y, 5, 5, rng)
    if has("star", "space", "mars", "moon", "night") and anchor.get("recipe") not in ("star", "moon"):
        for x, y in ((50, 54), (188, 60), (48, 140), (196, 164)):
            paths.append(_poly(_star_pts(x, y, 7, 3), 3, 2))
    if has("sun") and anchor.get("recipe") != "sun":
        paths.append(_ellipse(190, 52, 15, 15, 2, 2, rng, n=14))
        for i in range(6):
            a = i * math.tau / 6
            paths.append(_line(190 + math.cos(a) * 20, 52 + math.sin(a) * 20, 190 + math.cos(a) * 28, 52 + math.sin(a) * 28, 3, 2))
    if style == "tryhard":
        paths.append(_line(36, 198, 196, 198, 0, 2, 2))
        for x, y in ((44, 98), (198, 118)):
            _sparkle(paths, x, y, 4, 3, rng)
    return paths


def _anchor_from_paths(paths):
    pts = []
    for path in paths or []:
        for pt in path.get("points") or []:
            if len(pt) >= 2:
                pts.append((float(pt[0]), float(pt[1])))
    if not pts:
        return {"x": W / 2, "y": 40, "eye_y": 78, "head_r": 30, "recipe": "exemplar"}
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    x0, x1 = min(xs), max(xs)
    y0, y1 = min(ys), max(ys)
    width = max(1.0, x1 - x0)
    height = max(1.0, y1 - y0)
    head_r = max(14.0, min(40.0, width * 0.26))
    return {
        "x": (x0 + x1) / 2,
        "y": y0 + height * 0.06,
        "eye_y": y0 + height * 0.22,
        "head_r": head_r,
        "recipe": "exemplar",
    }


def _fit_paths_to_box(paths, box, style, rng):
    pts = []
    for path in paths or []:
        for pt in path.get("points") or []:
            if len(pt) >= 2:
                pts.append((float(pt[0]), float(pt[1])))
    if not pts:
        return []
    xs = [p[0] for p in pts]
    ys = [p[1] for p in pts]
    bx0, bx1, by0, by1 = min(xs), max(xs), min(ys), max(ys)
    bw = max(1.0, bx1 - bx0)
    bh = max(1.0, by1 - by0)
    x0, y0, x1, y1 = box
    tx0, tx1 = x0 * W, x1 * W
    ty0, ty1 = y0 * H, y1 * H
    scale = min((tx1 - tx0) / bw, (ty1 - ty0) / bh) * 0.96
    tcx, tcy = (tx0 + tx1) / 2, (ty0 + ty1) / 2
    bcx, bcy = (bx0 + bx1) / 2, (by0 + by1) / 2
    out = []
    for path in paths or []:
        old = path.get("points") or []
        if len(old) < 2:
            continue
        new_pts = []
        last = len(old) - 1
        for i, pt in enumerate(old):
            if len(pt) < 2:
                continue
            nx = tcx + (float(pt[0]) - bcx) * scale
            ny = tcy + (float(pt[1]) - bcy) * scale
            if style != "lazy" and 0 < i < last:
                nx += rng.uniform(-0.5, 0.5)
                ny += rng.uniform(-0.5, 0.5)
            new_pts.append([round(max(3, min(W - 3, nx)), 1), round(max(3, min(H - 3, ny)), 1)])
        if len(new_pts) >= 2:
            fitted = {
                "color": int(path.get("color", 0)) % 8,
                "radius": 3 if path.get("radius") == 3 else 2,
                "points": new_pts,
            }
            if isinstance(path.get("hex"), str) and path["hex"]:
                fitted["hex"] = path["hex"]
            out.append(fitted)
    return out


WEARABLE_PLACEMENT = {
    "partyhat": "head", "hat": "head", "hats": "head", "crown": "head", "helmet": "head",
    "sunglasses": "face", "glasses": "face", "nerd": "face", "mask": "face",
    "bowtie": "neck", "bow": "neck", "tie": "neck", "scarf": "neck", "necklace": "neck",
    "cape": "back", "backpack": "back", "jetpack": "back",
    "earring": "side", "ring": "side", "bracelet": "side", "watch": "side",
}


def _paths_bbox(paths):
    pts = [pt for path in paths or [] for pt in (path.get("points") or []) if len(pt) >= 2]
    if not pts:
        return None
    xs = [float(p[0]) for p in pts]
    ys = [float(p[1]) for p in pts]
    return min(xs), min(ys), max(xs), max(ys)


def _wearable_box(placement, main, label):
    """Pixel box for a wearable part attached to the main object's drawn bbox."""
    bx0, by0, bx1, by1 = main
    bw = max(1.0, bx1 - bx0)
    bh = max(1.0, by1 - by0)
    cx = (bx0 + bx1) / 2
    if placement == "head":
        w, h = bw * 0.5, bh * 0.5
        y1 = by0 + bh * 0.16
        y0 = y1 - h
        x0, x1 = cx - w / 2, cx + w / 2
    elif placement == "face":
        w, h = bw * 0.62, bh * 0.34
        cy = by0 + bh * 0.42
        x0, x1, y0, y1 = cx - w / 2, cx + w / 2, cy - h / 2, cy + h / 2
    elif placement == "neck":
        w, h = bw * 0.4, bh * 0.24
        cy = by0 + bh * 0.68
        x0, x1, y0, y1 = cx - w / 2, cx + w / 2, cy - h / 2, cy + h / 2
    elif placement == "back":
        w, h = bw * 0.85, bh * 0.68
        cy = by0 + bh * 0.45
        x0, x1, y0, y1 = cx - w / 2, cx + w / 2, cy - h / 2, cy + h / 2
    elif placement == "side":
        w, h = bw * 0.24, bh * 0.24
        cy = by0 + bh * 0.55
        x0, x1, y0, y1 = bx0 - w * 0.35, bx0 + w * 0.65, cy - h / 2, cy + h / 2
    else:
        w, h = bw * 0.5, bh * 0.5
        x0, x1, y0, y1 = cx - w / 2, cx + w / 2, by0, by0 + h
    # Keep the accessory inside the canvas and above the main object.
    pad = 3.0
    if x0 < pad:
        x1 += pad - x0
        x0 = pad
    if x1 > W - pad:
        x0 -= x1 - (W - pad)
        x1 = W - pad
    if y0 < pad:
        y1 += pad - y0
        y0 = pad
    if y1 > H - pad:
        y0 -= y1 - (H - pad)
        y1 = H - pad
    return (max(pad, x0) / W, max(pad, y0) / H, min(W - pad, x1) / W, min(H - pad, y1) / H)


def _compose_parts(parts, prompt, style, rng):
    """Put real player doodle parts together; wearables go on the first object."""
    body = [part for part in parts if not part.get("wearable")]
    wearables = [part for part in parts if part.get("wearable")]
    if not body:
        body, wearables = parts, []
    count = len(body)
    text = " " + re.sub(r"[^a-z0-9 ]+", " ", (prompt or "").lower()) + " "
    stacked = any(f" {w} " in text for w in ("on", "onto", "riding", "rides", "ride", "carrying", "inside", "under", "over", "above"))
    boxes = []
    if stacked and count >= 2:
        boxes = [(0.14, 0.04, 0.86, 0.58), (0.10, 0.50, 0.90, 0.97)]
        for i in range(2, count):
            boxes.append((0.30 + 0.2 * (i - 2), 0.30, 0.70 + 0.2 * (i - 2), 0.70))
    else:
        gap = 0.03
        margin = 0.03
        width = (1.0 - margin * 2 - gap * (count - 1)) / max(1, count)
        for i in range(count):
            x0 = margin + i * (width + gap)
            boxes.append((x0, 0.12, x0 + width, 0.88))
    out = []
    main_bbox = None
    for index, (part, box) in enumerate(zip(body, boxes)):
        fitted = _fit_paths_to_box(part.get("paths") or [], box, style, rng)
        out.extend(fitted)
        if index == 0:
            main_bbox = _paths_bbox(fitted)
    if main_bbox:
        for part in wearables:
            label = str(part.get("label") or "")
            placement = WEARABLE_PLACEMENT.get(label, "head")
            box = _wearable_box(placement, main_bbox, label)
            out.extend(_fit_paths_to_box(part.get("paths") or [], box, style, rng))
    elif wearables:
        for part in wearables:
            box = (0.3, 0.2, 0.7, 0.7)
            out.extend(_fit_paths_to_box(part.get("paths") or [], box, style, rng))
    if style == "tryhard":
        for x, y in ((42, 44), (196, 60)):
            _sparkle(out, x, y, 4, 3, rng)
    return out


def draw_prompt(prompt, exemplar=None, style="any", rng=None, plan=None):
    rng = rng or random
    style = (style or "any").lower()
    plan = plan or {}
    parts = plan.get("parts") or []
    if parts:
        drawn = []
        for part in parts:
            if not part.get("paths"):
                continue
            paths = humanize_paths(part["paths"], rng, style)
            drawn.append({
                "paths": paths,
                "label": part.get("label"),
                "wearable": bool(part.get("wearable")),
            })
        if len(drawn) == 1:
            return drawn[0]["paths"]
        if len(drawn) >= 2:
            composed = _compose_parts(drawn, prompt, style, rng)
            if composed:
                return composed
    if exemplar and exemplar.get("paths"):
        return humanize_paths(exemplar["paths"], rng, style)
    name, kind = _pick_recipe(prompt)
    if name == "quad":
        paths, anchor = _quadruped(kind, rng)
    else:
        recipes = {
            "bird": lambda: _bird(kind, rng), "fish": lambda: _fish(kind, rng), "ghost": lambda: _ghost(rng),
            "robot": lambda: _robot(rng), "dragon": lambda: _dragon(rng), "dino": lambda: _dino(rng),
            "snail": lambda: _snail(rng), "turtle": lambda: _turtle(rng), "frog": lambda: _frog(rng),
            "crab": lambda: _crab(rng), "jelly": lambda: _jelly(rng), "wizard": lambda: _person("wizard", rng),
            "pirate": lambda: _person("pirate", rng), "knight": lambda: _person("knight", rng),
            "mermaid": lambda: _person("mermaid", rng), "alien": lambda: _alien(rng), "snowman": lambda: _snowman(rng),
            "pizza": lambda: _pizza(rng), "donut": lambda: _donut(rng), "hotdog": lambda: _hotdog(rng),
            "burger": lambda: _burger(rng), "cup": lambda: _cup(rng), "icecream": lambda: _icecream(rng),
            "cake": lambda: _cake(rng), "toaster": lambda: _toaster(rng), "potato": lambda: _potato(rng),
            "broccoli": lambda: _broccoli(rng), "tree": lambda: _tree(rng), "flower": lambda: _flower(rng),
            "cactus": lambda: _cactus(rng), "sun": lambda: _sun(rng), "moon": lambda: _moon(rng),
            "cloud": lambda: _cloud(rng), "heart": lambda: _heart(rng), "star": lambda: _star(rng),
            "house": lambda: _house(rng), "castle": lambda: _castle(rng), "rocket": lambda: _rocket(rng),
            "bike": lambda: _bike(rng), "car": lambda: _car(rng), "boat": lambda: _boat(rng), "plane": lambda: _plane(rng),
            "train": lambda: _train(rng), "ball": lambda: _ball(rng), "balloon": lambda: _balloon(rng),
            "book": lambda: _book(rng), "guitar": lambda: _guitar(rng), "sword": lambda: _sword(rng),
            "crown": lambda: _crown(rng), "bulb": lambda: _bulb(rng), "generic": lambda: _generic(rng),
        }
        paths, anchor = recipes.get(name, recipes["generic"])()
    anchor = dict(anchor)
    anchor["recipe"] = name
    if style != "lazy":
        paths = _add_accessories(paths, anchor, prompt, rng, style)
    return paths


def humanize_paths(paths, rng=None, style="any"):
    """Add tiny hand-drawn variation to real public doodle paths."""
    rng = rng or random
    out = []
    # Keep the source drawing recognisable: no mirroring or rotation.
    scale = rng.uniform(0.98, 1.02)
    cx, cy = W / 2, H / 2
    for path in paths or []:
        pts = path.get("points") or []
        if len(pts) < 2:
            continue
        new_pts = []
        for i, pt in enumerate(pts):
            x, y = float(pt[0]), float(pt[1])
            x = cx + (x - cx) * scale
            y = cy + (y - cy) * scale
            jitter = 0.4 if style != "lazy" else 0.2
            if 0 < i < len(pts) - 1:
                x += rng.uniform(-jitter, jitter)
                y += rng.uniform(-jitter, jitter)
            new_pts.append([round(max(2, min(W - 2, x)), 1), round(max(2, min(H - 2, y)), 1)])
        if style == "lazy" and len(new_pts) > 26:
            step = max(1, len(new_pts) // 18)
            new_pts = new_pts[::step] + [new_pts[-1]]
        drawn = {"color": int(path.get("color", 0)) % 8, "radius": 3 if path.get("radius") == 3 else 2, "points": new_pts}
        if isinstance(path.get("hex"), str) and path["hex"]:
            drawn["hex"] = path["hex"]
        out.append(drawn)
    return out
