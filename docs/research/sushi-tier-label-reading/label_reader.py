# Throwaway prototype for the Tier-label reading research (#208). Not product code.
#
# Usage: python label_reader.py board-2026-12-19.png
#
# Learns one glyph per digit from the labelled board Frame (Tiers 35-60, read by
# eye), then reads every Slot by right-aligned glyph matching and checks the
# result, in-sample and leave-one-Slot-out. Needs opencv-python and numpy.
import sys
import time

import cv2
import numpy as np

CROP_TOP = 40  # the PNG is the Game Frame cropped at y=40, x=0
VTHR = 185  # fill pixels are V >= 185, outline pixels darker
TOP, H = 9, 10  # glyph fill rows: centre y + 9 .. centre y + 18
RIGHT = 19  # last fill column of the right-most glyph: centre x + 19
GAP = 2
TENS_MAXD = 6  # tens digit: art can show through its outline ring (Tiers 20-29)
TENS_MARGIN = 5  # and the next-best glyph must be at least this much worse
WIDTH = {d: 7 for d in range(10)} | {1: 6}
TRUTH = {
    0: [60, 57, 60, 56, 60, 55, 60, 53, 60, 52, 60, 51, 60, 50, 60],
    1: [49, 60, 48, 60, 47, 60, 46, 60, 45, 60, 44, 60, 43, 42, 41],
    2: [40, 39, 38, 37, 36, 36, 36, 35, 35, None],
}


def centre(r, c):
    return 49 + c * 47, 85 + r * 47 - CROP_TOP


def binar(bgr):
    return (cv2.cvtColor(bgr, cv2.COLOR_BGR2HSV)[..., 2] >= VTHR).astype(np.uint8)


def cell(b, r, c, right, w):
    cx, cy = centre(r, c)
    return b[cy + TOP - 1 : cy + TOP + H + 1, cx + right - w : cx + right + 2]


def instances(truth):
    for r, row in truth.items():
        for c, t in enumerate(row):
            if t is None:
                continue
            right = RIGHT
            for d in reversed([int(x) for x in str(t)]):
                yield d, r, c, right
                right -= WIDTH[d] + GAP


def learn(b, truth):
    seen = {}
    for d, r, c, right in instances(truth):
        seen.setdefault(d, []).append(cell(b, r, c, right, WIDTH[d]))
    glyphs = {}
    for d, cells in seen.items():
        fill = np.ones_like(cells[0])
        dark = np.ones_like(cells[0])
        for x in cells:
            fill &= x
            dark &= 1 - x
        fill[0, :] = fill[-1, :] = fill[:, 0] = fill[:, -1] = 0
        ring = cv2.dilate(fill, np.ones((3, 3), np.uint8)) - fill
        glyphs[d] = (fill, fill | (ring & dark))  # (fill, care)
    return glyphs


def match_at(b, r, c, right, glyphs):
    out = []
    for d, (fill, care) in glyphs.items():
        x = cell(b, r, c, right, WIDTH[d])
        out.append((int(np.sum((x != fill) & (care > 0))), d))
    return sorted(out)


def read_slot(b, r, c, glyphs, maxd=2):
    ones = match_at(b, r, c, RIGHT, glyphs)
    if ones[0][0] > maxd:
        return None, ones[:2]
    d1 = ones[0][1]
    tens = match_at(b, r, c, RIGHT - WIDTH[d1] - GAP, glyphs)
    if tens[0][0] <= TENS_MAXD and tens[1][0] - tens[0][0] >= TENS_MARGIN and tens[0][1] != 0:
        return tens[0][1] * 10 + d1, ones[:2]
    return d1, ones[:2]


def expected(r, c):
    row = TRUTH.get(r, [])
    return row[c] if c < len(row) else None


if __name__ == "__main__":
    b = binar(cv2.imread(sys.argv[1]))
    glyphs = learn(b, TRUTH)
    t0 = time.perf_counter()
    reads = {(r, c): read_slot(b, r, c, glyphs) for r in range(8) for c in range(15)}
    ms = (time.perf_counter() - t0) * 1000
    misses = [(k, v, expected(*k)) for k, v in reads.items() if v[0] != expected(*k)]
    print(f"in-sample: {len(misses)} misses over 120 Slots, {ms:.1f} ms")
    loo = 0
    for r, row in TRUTH.items():
        for c, t in enumerate(row):
            if t is None:
                continue
            held = {k: list(v) for k, v in TRUTH.items()}
            held[r][c] = None
            if read_slot(b, r, c, learn(b, held))[0] != t:
                loo += 1
    print(f"leave-one-Slot-out: {loo} misses")
