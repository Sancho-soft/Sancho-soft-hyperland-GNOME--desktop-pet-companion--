#!/usr/bin/env python3
"""
Generate crisp 32x32 pixel-art sprite sheets for HyprPet's bundled cat & dog breeds:
  - pets/cat/variants/{ginger,tuxedo,calico,siamese,russian_blue,snow}.png
  - pets/dog/variants/{shiba,husky,black_shiba,golden,dalmatian,corgi}.png
  - pets/cat/spritesheet.png (default ginger) & pets/dog/spritesheet.png (default shiba)
  - assets/{heart,zzz,sparkle,fish,bone,icon}.png

Sprite sheet layout (32x32 per frame, 4 columns):
  Cat (4x10, 128x320 px):
    Row 0: idle   (4 frames)
    Row 1: walk   (4 frames)
    Row 2: sit    (4 frames)
    Row 3: sleep  (4 frames)
    Row 4: happy  (4 frames)
    Row 5: eat    (4 frames)
    Row 6: drag   (4 frames)
    Row 7: climb  (4 frames)
    Row 8: jump   (4 frames)
    Row 9: fall   (4 frames)
  Dog (4x9, 128x288 px — dogs stay grounded, no climb):
    Row 0: idle   (4 frames)
    Row 1: walk   (4 frames)
    Row 2: sit    (4 frames)
    Row 3: sleep  (4 frames)
    Row 4: happy  (4 frames)
    Row 5: eat    (4 frames)
    Row 6: drag   (4 frames)
    Row 7: jump   (4 frames)
    Row 8: fall   (4 frames)
"""

from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parent.parent

T = (0, 0, 0, 0)
OUT = (38, 28, 34, 255)
WHT = (255, 255, 255, 255)
EYE_DARK = (34, 24, 30, 255)
PNK = (244, 143, 177, 255)
PNK_D = (214, 98, 134, 255)
BLUSH = (255, 148, 166, 210)
SHAD = (20, 15, 25, 65)

CAT_BREEDS = {
    "ginger": {
        "main": (242, 153, 74, 255),
        "hi": (250, 188, 118, 255),
        "dark": (204, 108, 44, 255),
        "mark": (176, 84, 34, 255),
        "mark2": (176, 84, 34, 255),
        "cream": (255, 243, 224, 255),
        "cream_s": (238, 218, 194, 255),
        "ear": (242, 153, 74, 255),
        "paw": (255, 243, 224, 255),
        "tail_tip": (255, 243, 224, 255),
        "eye": EYE_DARK,
        "nose": PNK,
        "collar": (76, 175, 152, 255),
        "bell": (255, 215, 92, 255),
        "pattern": "tabby",
    },
    "tuxedo": {
        "main": (56, 58, 68, 255),
        "hi": (82, 85, 98, 255),
        "dark": (38, 40, 48, 255),
        "mark": (42, 44, 52, 255),
        "mark2": (42, 44, 52, 255),
        "cream": (250, 250, 254, 255),
        "cream_s": (218, 222, 232, 255),
        "ear": (56, 58, 68, 255),
        "paw": (250, 250, 254, 255),
        "tail_tip": (250, 250, 254, 255),
        "eye": (245, 200, 74, 255),
        "nose": PNK,
        "collar": (218, 78, 96, 255),
        "bell": (255, 218, 102, 255),
        "pattern": "solid",
    },
    "calico": {
        "main": (250, 246, 238, 255),
        "hi": (255, 253, 248, 255),
        "dark": (222, 214, 202, 255),
        "mark": (236, 134, 58, 255),
        "mark2": (68, 52, 48, 255),
        "cream": (255, 252, 246, 255),
        "cream_s": (232, 224, 214, 255),
        "ear": (236, 134, 58, 255),
        "paw": (255, 252, 246, 255),
        "tail_tip": (68, 52, 48, 255),
        "eye": EYE_DARK,
        "nose": PNK,
        "collar": (166, 114, 212, 255),
        "bell": (255, 215, 92, 255),
        "pattern": "calico",
    },
    "siamese": {
        "main": (238, 224, 202, 255),
        "hi": (250, 240, 224, 255),
        "dark": (208, 188, 162, 255),
        "mark": (92, 66, 54, 255),
        "mark2": (76, 54, 44, 255),
        "cream": (102, 74, 60, 255),
        "cream_s": (82, 58, 48, 255),
        "ear": (82, 58, 48, 255),
        "paw": (82, 58, 48, 255),
        "tail_tip": (74, 52, 44, 255),
        "eye": (88, 182, 240, 255),
        "nose": (62, 44, 38, 255),
        "collar": (82, 136, 212, 255),
        "bell": (255, 222, 128, 255),
        "pattern": "siamese",
    },
    "russian_blue": {
        "main": (128, 144, 164, 255),
        "hi": (162, 178, 196, 255),
        "dark": (96, 112, 132, 255),
        "mark": (106, 122, 142, 255),
        "mark2": (106, 122, 142, 255),
        "cream": (196, 208, 222, 255),
        "cream_s": (168, 182, 198, 255),
        "ear": (118, 134, 154, 255),
        "paw": (176, 190, 206, 255),
        "tail_tip": (162, 178, 196, 255),
        "eye": (98, 208, 132, 255),
        "nose": (96, 102, 114, 255),
        "collar": (180, 152, 232, 255),
        "bell": (244, 218, 132, 255),
        "pattern": "solid",
    },
    "snow": {
        "main": (244, 246, 252, 255),
        "hi": (255, 255, 255, 255),
        "dark": (212, 218, 232, 255),
        "mark": (224, 228, 240, 255),
        "mark2": (224, 228, 240, 255),
        "cream": (255, 255, 255, 255),
        "cream_s": (226, 232, 244, 255),
        "ear": (244, 246, 252, 255),
        "paw": (255, 255, 255, 255),
        "tail_tip": (255, 255, 255, 255),
        "eye": (104, 186, 244, 255),
        "nose": PNK,
        "collar": (236, 130, 166, 255),
        "bell": (255, 220, 110, 255),
        "pattern": "solid",
    },
}

DOG_BREEDS = {
    "shiba": {
        "main": (232, 158, 72, 255),
        "hi": (247, 192, 112, 255),
        "dark": (194, 116, 44, 255),
        "cream": (255, 247, 236, 255),
        "cream_s": (235, 220, 202, 255),
        "brow": (255, 247, 236, 255),
        "spot": (194, 116, 44, 255),
        "eye": EYE_DARK,
        "nose": (48, 34, 38, 255),
        "collar": (224, 82, 99, 255),
        "tag": (255, 215, 92, 255),
        "pattern": "shiba",
    },
    "husky": {
        "main": (122, 134, 150, 255),
        "hi": (158, 170, 186, 255),
        "dark": (82, 92, 108, 255),
        "cream": (248, 251, 255, 255),
        "cream_s": (218, 226, 238, 255),
        "brow": (248, 251, 255, 255),
        "spot": (72, 80, 94, 255),
        "eye": (106, 204, 255, 255),
        "nose": (46, 44, 52, 255),
        "collar": (72, 178, 196, 255),
        "tag": (238, 244, 252, 255),
        "pattern": "husky",
    },
    "black_shiba": {
        "main": (58, 56, 64, 255),
        "hi": (84, 82, 92, 255),
        "dark": (38, 36, 44, 255),
        "cream": (246, 232, 212, 255),
        "cream_s": (216, 198, 174, 255),
        "brow": (228, 158, 82, 255),
        "spot": (228, 158, 82, 255),
        "eye": EYE_DARK,
        "nose": (34, 28, 32, 255),
        "collar": (212, 154, 58, 255),
        "tag": (255, 226, 128, 255),
        "pattern": "shiba",
    },
    "golden": {
        "main": (236, 186, 98, 255),
        "hi": (250, 214, 138, 255),
        "dark": (198, 144, 64, 255),
        "cream": (252, 232, 182, 255),
        "cream_s": (226, 196, 140, 255),
        "brow": (250, 214, 138, 255),
        "spot": (212, 158, 76, 255),
        "eye": EYE_DARK,
        "nose": (52, 38, 34, 255),
        "collar": (72, 166, 114, 255),
        "tag": (255, 220, 102, 255),
        "pattern": "solid",
    },
    "dalmatian": {
        "main": (248, 249, 252, 255),
        "hi": (255, 255, 255, 255),
        "dark": (214, 218, 228, 255),
        "cream": (255, 255, 255, 255),
        "cream_s": (224, 228, 238, 255),
        "brow": (255, 255, 255, 255),
        "spot": (46, 44, 54, 255),
        "eye": EYE_DARK,
        "nose": (42, 38, 44, 255),
        "collar": (228, 78, 92, 255),
        "tag": (255, 215, 92, 255),
        "pattern": "dalmatian",
    },
    "corgi": {
        "main": (64, 58, 66, 255),
        "hi": (226, 148, 72, 255),
        "dark": (46, 42, 48, 255),
        "cream": (255, 248, 240, 255),
        "cream_s": (230, 220, 208, 255),
        "brow": (228, 154, 78, 255),
        "spot": (226, 148, 72, 255),
        "eye": EYE_DARK,
        "nose": (44, 34, 38, 255),
        "collar": (92, 142, 232, 255),
        "tag": (255, 218, 104, 255),
        "pattern": "corgi",
    },
}


class Canvas:
    def __init__(self, w: int, h: int):
        self.w = w
        self.h = h
        self.img = Image.new("RGBA", (w, h), T)
        self.px = self.img.load()

    def p(self, x: int, y: int, c):
        if 0 <= x < self.w and 0 <= y < self.h:
            if c[3] == 255:
                self.px[x, y] = c
            elif c[3] > 0:
                bg = self.px[x, y]
                a = c[3] / 255.0
                if bg[3] == 0:
                    self.px[x, y] = c
                else:
                    r = int(c[0] * a + bg[0] * (1 - a))
                    g = int(c[1] * a + bg[1] * (1 - a))
                    b = int(c[2] * a + bg[2] * (1 - a))
                    na = min(255, int(c[3] + bg[3] * (1 - a)))
                    self.px[x, y] = (r, g, b, na)

    def rect(self, x: int, y: int, w: int, h: int, c):
        for yy in range(y, y + h):
            for xx in range(x, x + w):
                self.p(xx, yy, c)

    def ellipse(self, cx: float, cy: float, rx: float, ry: float, c):
        for yy in range(int(cy - ry - 1), int(cy + ry + 2)):
            for xx in range(int(cx - rx - 1), int(cx + rx + 2)):
                if rx > 0 and ry > 0:
                    d = ((xx - cx) / rx) ** 2 + ((yy - cy) / ry) ** 2
                    if d <= 1.0:
                        self.p(xx, yy, c)

    def line(self, x0: int, y0: int, x1: int, y1: int, c):
        dx = abs(x1 - x0)
        dy = -abs(y1 - y0)
        sx = 1 if x0 < x1 else -1
        sy = 1 if y0 < y1 else -1
        err = dx + dy
        while True:
            self.p(x0, y0, c)
            if x0 == x1 and y0 == y1:
                break
            e2 = 2 * err
            if e2 >= dy:
                err += dy
                x0 += sx
            if e2 <= dx:
                err += dx
                y0 += sy

    def add_outline(self, outline_color=OUT, skip_alpha_below=180):
        src = self.img.copy()
        spx = src.load()
        for y in range(self.h):
            for x in range(self.w):
                if spx[x, y][3] >= skip_alpha_below:
                    continue
                for nx, ny in ((x - 1, y), (x + 1, y), (x, y - 1), (x, y + 1)):
                    if 0 <= nx < self.w and 0 <= ny < self.h:
                        if spx[nx, ny][3] >= skip_alpha_below:
                            self.px[x, y] = outline_color
                            break


def draw_shadow(c: Canvas, cx: int, y: int, rx: int):
    for dx in range(-rx, rx + 1):
        c.p(cx + dx, y, SHAD)
        if abs(dx) <= rx - 2:
            c.p(cx + dx, y + 1, SHAD)


def draw_cat_head(c: Canvas, hx: int, hy: int, pal: dict, expr: str = "normal", ear_twitch: bool = False):
    ear_l_col = pal["mark"] if pal["pattern"] == "calico" else pal["ear"]
    ear_r_col = pal["mark2"] if pal["pattern"] == "calico" else pal["ear"]

    ly = hy - 7 + (1 if ear_twitch else 0)
    c.rect(hx - 5, ly, 4, 4, ear_l_col)
    c.p(hx - 4, ly - 1, ear_l_col)
    c.p(hx - 3, ly - 1, ear_l_col)
    c.p(hx - 4, ly + 1, PNK)
    c.p(hx - 3, ly + 1, PNK)

    ry = hy - 7
    c.rect(hx + 2, ry, 4, 4, ear_r_col)
    c.p(hx + 3, ry - 1, ear_r_col)
    c.p(hx + 4, ry - 1, ear_r_col)
    c.p(hx + 3, ry + 1, PNK)
    c.p(hx + 4, ry + 1, PNK)

    c.ellipse(hx + 0.5, hy, 6.2, 5.1, pal["main"])
    c.rect(hx - 3, hy - 4, 6, 2, pal["hi"])

    if pal["pattern"] == "tabby":
        c.p(hx - 1, hy - 4, pal["mark"])
        c.p(hx + 1, hy - 4, pal["mark"])
        c.p(hx, hy - 3, pal["mark"])
        c.p(hx - 5, hy, pal["mark"])
        c.p(hx - 4, hy + 1, pal["mark"])
    elif pal["pattern"] == "calico":
        c.rect(hx - 5, hy - 3, 4, 3, pal["mark"])
        c.rect(hx + 2, hy - 4, 4, 3, pal["mark2"])
    elif pal["pattern"] == "siamese":
        c.ellipse(hx + 1.5, hy + 1.0, 4.2, 3.0, pal["mark"])

    # Muzzle
    if pal["pattern"] != "siamese":
        c.ellipse(hx + 2.2, hy + 2.2, 3.6, 2.3, pal["cream"])
        c.rect(hx - 2, hy + 3, 7, 2, pal["cream"])

    eye_col = pal["eye"]
    if expr == "normal":
        c.rect(hx - 2, hy - 1, 2, 2, eye_col)
        c.p(hx - 2, hy - 1, WHT)
        c.rect(hx + 3, hy - 1, 2, 2, eye_col)
        c.p(hx + 3, hy - 1, WHT)
    elif expr == "blink":
        c.rect(hx - 2, hy, 2, 1, EYE_DARK)
        c.rect(hx + 3, hy, 2, 1, EYE_DARK)
    elif expr == "happy":
        c.p(hx - 2, hy, EYE_DARK)
        c.p(hx - 1, hy - 1, EYE_DARK)
        c.p(hx, hy, EYE_DARK)
        c.p(hx + 3, hy, EYE_DARK)
        c.p(hx + 4, hy - 1, EYE_DARK)
        c.p(hx + 5, hy, EYE_DARK)
        c.p(hx - 3, hy + 1, BLUSH)
        c.p(hx + 5, hy + 1, BLUSH)
    elif expr == "sleep":
        c.rect(hx - 2, hy, 2, 1, EYE_DARK)
        c.p(hx - 1, hy + 1, EYE_DARK)
        c.rect(hx + 3, hy, 2, 1, EYE_DARK)
        c.p(hx + 4, hy + 1, EYE_DARK)
    elif expr == "surprised":
        c.rect(hx - 2, hy - 2, 2, 3, eye_col)
        c.p(hx - 2, hy - 2, WHT)
        c.rect(hx + 3, hy - 2, 2, 3, eye_col)
        c.p(hx + 3, hy - 2, WHT)

    c.p(hx + 2, hy + 1, pal["nose"])
    if expr in ("happy", "eat"):
        c.p(hx + 1, hy + 2, EYE_DARK)
        c.p(hx + 2, hy + 3, PNK_D)
        c.p(hx + 3, hy + 2, EYE_DARK)
    elif expr == "surprised":
        c.p(hx + 2, hy + 3, PNK_D)
    else:
        c.p(hx + 1, hy + 2, pal["dark"])
        c.p(hx + 3, hy + 2, pal["dark"])


def paint_cat_body_marks(c: Canvas, bx: int, by: int, pal: dict):
    if pal["pattern"] == "tabby":
        c.p(bx - 2, by - 3, pal["mark"])
        c.p(bx + 1, by - 3, pal["mark"])
    elif pal["pattern"] == "calico":
        c.rect(bx - 4, by - 3, 4, 3, pal["mark"])
        c.rect(bx, by - 2, 3, 3, pal["mark2"])


def draw_cat_frame(anim: str, f: int, pal: dict) -> Image.Image:
    c = Canvas(32, 32)
    tail_col = pal["mark"] if pal["pattern"] == "siamese" else pal["main"]
    belly_col = pal["hi"] if pal["pattern"] == "siamese" else pal["cream"]

    if anim == "idle":
        bob = 1 if f in (1, 2) else 0
        tail_dx = [0, 1, 2, 1][f]
        c.line(8, 22 + bob, 5 + tail_dx, 17 + bob, tail_col)
        c.line(8, 21 + bob, 5 + tail_dx, 16 + bob, tail_col)
        c.p(5 + tail_dx, 15 + bob, pal["tail_tip"])
        c.ellipse(14.5, 22 + bob, 6.2, 4.4, pal["main"])
        c.rect(11, 18 + bob, 5, 2, pal["hi"])
        paint_cat_body_marks(c, 14, 22 + bob, pal)
        c.ellipse(15.5, 24 + bob, 4.2, 2.2, belly_col)
        c.rect(10, 24, 3, 5, pal["main"])
        c.rect(10, 27, 3, 2, pal["paw"])
        c.rect(17, 24, 3, 5, pal["main"])
        c.rect(17, 27, 3, 2, pal["paw"])
        c.rect(16, 19 + bob, 5, 2, pal["collar"])
        c.p(20, 20 + bob, pal["bell"])
        draw_cat_head(c, 20, 14 + bob, pal, expr=("blink" if f == 3 else "normal"), ear_twitch=(f == 2))
        c.add_outline()
        draw_shadow(c, 15, 29, 7)

    elif anim == "walk":
        bob = [0, -1, 0, -1][f]
        tail_x = [6, 5, 7, 6][f]
        c.line(8, 21 + bob, tail_x, 14 + bob, tail_col)
        c.line(9, 21 + bob, tail_x + 1, 14 + bob, tail_col)
        c.p(tail_x, 13 + bob, pal["tail_tip"])
        b_off = [(-2, 0), (0, -1), (2, 0), (0, 0)][f]
        f_off = [(2, 0), (0, 0), (-2, 0), (0, -1)][f]
        c.rect(11 + f_off[0], 24 + f_off[1], 3, 5, pal["dark"])
        c.rect(11 + f_off[0], 27 + f_off[1], 3, 2, pal["cream_s"])
        c.rect(17 + b_off[0], 24 + b_off[1], 3, 5, pal["dark"])
        c.rect(17 + b_off[0], 27 + b_off[1], 3, 2, pal["cream_s"])
        c.ellipse(14.5, 21 + bob, 6.4, 4.2, pal["main"])
        c.rect(11, 17 + bob, 5, 2, pal["hi"])
        paint_cat_body_marks(c, 14, 21 + bob, pal)
        c.ellipse(15.5, 23 + bob, 4.0, 2.0, belly_col)
        c.rect(10 + b_off[0], 24 + b_off[1], 3, 5, pal["main"])
        c.rect(10 + b_off[0], 27 + b_off[1], 3, 2, pal["paw"])
        c.rect(18 + f_off[0], 24 + f_off[1], 3, 5, pal["main"])
        c.rect(18 + f_off[0], 27 + f_off[1], 3, 2, pal["paw"])
        c.rect(17, 18 + bob, 5, 2, pal["collar"])
        c.p(21, 19 + bob, pal["bell"])
        draw_cat_head(c, 21, 13 + bob, pal, expr="normal")
        c.add_outline()
        draw_shadow(c, 15, 29, 7)

    elif anim == "sit":
        bob = 1 if f == 2 else 0
        t_tip = [7, 6, 7, 8][f]
        c.line(10, 27, t_tip, 24, tail_col)
        c.line(10, 26, t_tip, 23, tail_col)
        c.p(t_tip, 22, pal["tail_tip"])
        c.ellipse(15.5, 23 + bob * 0.5, 5.4, 5.4, pal["main"])
        c.ellipse(17.5, 24 + bob * 0.5, 3.2, 4.0, belly_col)
        paint_cat_body_marks(c, 14, 24, pal)
        c.rect(16, 26, 3, 3, pal["paw"])
        c.rect(19, 26, 3, 3, pal["paw"])
        c.rect(14, 18 + bob, 6, 2, pal["collar"])
        c.p(18, 19 + bob, pal["bell"])
        draw_cat_head(c, 17, 13 + bob, pal, expr=("blink" if f == 3 else "normal"), ear_twitch=(f == 1))
        c.add_outline()
        draw_shadow(c, 16, 29, 7)

    elif anim == "sleep":
        breath = 1 if f in (1, 2) else 0
        c.ellipse(15.5, 24 - breath * 0.4, 8.2, 4.8 + breath * 0.3, pal["main"])
        c.rect(10, 20 - breath, 7, 2, pal["hi"])
        paint_cat_body_marks(c, 14, 23 - breath, pal)
        c.rect(10, 26, 9, 3, pal["dark"])
        c.rect(11, 26, 7, 2, tail_col)
        c.rect(18, 26, 3, 2, pal["tail_tip"])
        draw_cat_head(c, 20, 21, pal, expr="sleep")
        c.add_outline()
        draw_shadow(c, 16, 29, 9)

    elif anim == "happy":
        hop = [0, -3, -4, -1][f]
        tx = [7, 6, 8, 7][f]
        c.line(9, 22 + hop, tx, 13 + hop, tail_col)
        c.line(10, 22 + hop, tx + 1, 13 + hop, tail_col)
        c.p(tx, 12 + hop, pal["tail_tip"])
        c.ellipse(15, 22 + hop, 5.8, 4.4, pal["main"])
        c.ellipse(16, 24 + hop, 3.8, 2.2, belly_col)
        paint_cat_body_marks(c, 14, 22 + hop, pal)
        c.rect(10, 25 + hop, 3, 4, pal["main"])
        c.rect(10, 27 + hop, 3, 2, pal["paw"])
        c.rect(18, 24 + hop, 3, 4, pal["main"])
        c.rect(18, 26 + hop, 3, 2, pal["paw"])
        c.rect(16, 18 + hop, 5, 2, pal["collar"])
        c.p(20, 19 + hop, pal["bell"])
        draw_cat_head(c, 20, 13 + hop, pal, expr="happy")
        c.add_outline()
        draw_shadow(c, 15, 29, 6 if hop < -1 else 7)

    elif anim == "eat":
        chew = [0, 2, 1, 2][f]
        c.line(8, 22, 6 + (f % 2), 16, tail_col)
        c.line(9, 22, 7 + (f % 2), 16, tail_col)
        c.p(6 + (f % 2), 15, pal["tail_tip"])
        c.ellipse(14, 22, 6.2, 4.5, pal["main"])
        c.ellipse(15, 24, 4.0, 2.0, belly_col)
        paint_cat_body_marks(c, 14, 22, pal)
        c.rect(10, 25, 3, 4, pal["main"])
        c.rect(10, 27, 3, 2, pal["paw"])
        c.rect(16, 25, 3, 4, pal["main"])
        c.rect(16, 27, 3, 2, pal["paw"])
        c.rect(16, 20, 5, 2, pal["collar"])
        draw_cat_head(c, 21, 17 + chew, pal, expr=("happy" if f % 2 == 0 else "eat"))
        if f in (1, 3):
            c.p(27, 25, pal["bell"])
            c.p(28, 23, pal["hi"])
        c.add_outline()
        draw_shadow(c, 15, 29, 7)

    elif anim == "drag":
        wig = [-1, 0, 1, 0][f]
        c.line(13, 23, 11 + wig * 2, 29, tail_col)
        c.line(14, 23, 12 + wig * 2, 29, tail_col)
        c.p(11 + wig * 2, 30, pal["tail_tip"])
        c.ellipse(16, 20, 4.6, 6.2, pal["main"])
        c.ellipse(16.5, 21, 2.8, 4.4, belly_col)
        c.rect(11 + wig, 17, 3, 3, pal["paw"])
        c.rect(19 - wig, 17, 3, 3, pal["paw"])
        c.rect(12 - wig, 25, 3, 4, pal["main"])
        c.rect(12 - wig, 27, 3, 2, pal["paw"])
        c.rect(17 + wig, 25, 3, 4, pal["main"])
        c.rect(17 + wig, 27, 3, 2, pal["paw"])
        c.rect(13, 14, 6, 2, pal["collar"])
        c.p(16, 15, pal["bell"])
        draw_cat_head(c, 16, 10, pal, expr="surprised")
        c.add_outline()

    elif anim == "climb":
        step = [0, -1, 0, 1][f]
        paw_a = [-2, 0, 2, 0][f]
        paw_b = [2, 0, -2, 0][f]
        c.line(13, 23 + step, 8, 25 - step, tail_col)
        c.line(13, 22 + step, 8, 24 - step, tail_col)
        c.p(7, 25 - step, pal["tail_tip"])
        c.ellipse(18, 20 + step, 4.8, 6.0, pal["main"])
        c.ellipse(20, 20 + step, 2.5, 4.0, belly_col)
        c.rect(23, 14 + paw_a, 4, 3, pal["main"])
        c.rect(25, 14 + paw_a, 2, 3, pal["paw"])
        c.rect(23, 22 + paw_b, 4, 3, pal["main"])
        c.rect(25, 22 + paw_b, 2, 3, pal["paw"])
        c.rect(16, 14 + step, 6, 2, pal["collar"])
        c.p(21, 15 + step, pal["bell"])
        draw_cat_head(c, 19, 10 + step, pal, expr="normal")
        c.add_outline()

    elif anim == "jump":
        lift = [1, -2, -3, -1][f]
        tail_y = [22, 19, 17, 18][f]
        c.line(10, 21 + lift, 4, tail_y, tail_col)
        c.line(10, 20 + lift, 4, tail_y - 1, tail_col)
        c.p(3, tail_y - 1, pal["tail_tip"])
        bp = [(8, 24), (6, 22), (7, 21), (8, 23)][f]
        c.rect(bp[0], bp[1], 4, 3, pal["main"])
        c.rect(bp[0], bp[1] + 1, 2, 2, pal["paw"])
        c.ellipse(15, 20 + lift, 6.2, 4.0, pal["main"])
        c.rect(11, 16 + lift, 5, 2, pal["hi"])
        paint_cat_body_marks(c, 14, 20 + lift, pal)
        c.ellipse(16, 22 + lift, 4.0, 2.0, belly_col)
        fp = [(20, 21), (22, 18), (23, 17), (22, 20)][f]
        c.rect(fp[0], fp[1], 4, 3, pal["main"])
        c.rect(fp[0] + 2, fp[1], 2, 3, pal["paw"])
        c.rect(17, 17 + lift, 5, 2, pal["collar"])
        c.p(21, 18 + lift, pal["bell"])
        hx = [20, 21, 21, 21][f]
        draw_cat_head(c, hx, 13 + lift, pal, expr=("happy" if f in (1, 2) else "normal"), ear_twitch=(f == 2))
        c.add_outline()

    elif anim == "fall":
        bob = [0, 1, 0, -1][f]
        wig = [0, 1, 0, -1][f]
        c.line(9, 19 + bob, 5 + wig, 12 + bob, tail_col)
        c.line(10, 19 + bob, 6 + wig, 12 + bob, tail_col)
        c.p(5 + wig, 11 + bob, pal["tail_tip"])
        c.rect(11 + wig, 22 + bob, 3, 5, pal["dark"])
        c.rect(11 + wig, 25 + bob, 3, 2, pal["cream_s"])
        c.rect(18 - wig, 22 + bob, 3, 5, pal["dark"])
        c.rect(18 - wig, 25 + bob, 3, 2, pal["cream_s"])
        c.ellipse(14.5, 19 + bob, 6.2, 4.1, pal["main"])
        c.rect(11, 15 + bob, 5, 2, pal["hi"])
        paint_cat_body_marks(c, 14, 19 + bob, pal)
        c.ellipse(15.5, 21 + bob, 4.0, 2.0, belly_col)
        c.rect(9 - wig, 22 + bob, 3, 6, pal["main"])
        c.rect(9 - wig, 26 + bob, 3, 2, pal["paw"])
        c.rect(19 + wig, 22 + bob, 3, 6, pal["main"])
        c.rect(19 + wig, 26 + bob, 3, 2, pal["paw"])
        c.rect(17, 16 + bob, 5, 2, pal["collar"])
        c.p(21, 17 + bob, pal["bell"])
        draw_cat_head(c, 21, 13 + bob, pal, expr="normal", ear_twitch=(f in (1, 3)))
        c.add_outline()

    return c.img


def draw_dog_head(c: Canvas, hx: int, hy: int, pal: dict, expr: str = "normal", ear_twitch: bool = False):
    ear_col = pal["spot"] if pal["pattern"] in ("corgi", "dalmatian") else pal["main"]
    ly = hy - 7 + (1 if ear_twitch else 0)
    c.rect(hx - 6, ly, 4, 5, ear_col)
    c.rect(hx - 5, ly - 1, 3, 2, ear_col)
    c.rect(hx - 5, ly + 1, 2, 3, pal["cream"])
    c.p(hx - 4, ly + 2, PNK)

    ry = hy - 7
    c.rect(hx + 2, ry, 4, 5, ear_col)
    c.rect(hx + 2, ry - 1, 3, 2, ear_col)
    c.rect(hx + 3, ry + 1, 2, 3, pal["cream"])
    c.p(hx + 4, ry + 2, PNK)

    head_col = pal["spot"] if pal["pattern"] == "corgi" else pal["main"]
    c.ellipse(hx + 0.5, hy, 6.4, 5.2, head_col)
    c.rect(hx - 3, hy - 4, 6, 2, pal["hi"])

    # Face mask / markings
    c.ellipse(hx + 1.5, hy + 2.0, 5.2, 3.0, pal["cream"])
    c.rect(hx + 4, hy, 4, 4, pal["cream"])
    if pal["pattern"] == "husky":
        c.rect(hx - 3, hy - 3, 8, 2, pal["dark"])
        c.p(hx, hy - 2, pal["cream"])
    elif pal["pattern"] == "dalmatian":
        c.rect(hx - 4, hy - 3, 2, 2, pal["spot"])
        c.p(hx + 2, hy - 3, pal["spot"])
    else:
        c.p(hx - 1, hy - 2, pal["brow"])
        c.p(hx + 3, hy - 2, pal["brow"])

    eye_col = pal["eye"]
    if expr == "normal":
        c.rect(hx - 2, hy - 1, 2, 2, eye_col)
        c.p(hx - 2, hy - 1, WHT)
        c.rect(hx + 3, hy - 1, 2, 2, eye_col)
        c.p(hx + 3, hy - 1, WHT)
    elif expr == "blink":
        c.rect(hx - 2, hy, 2, 1, EYE_DARK)
        c.rect(hx + 3, hy, 2, 1, EYE_DARK)
    elif expr == "happy":
        c.p(hx - 2, hy, EYE_DARK)
        c.p(hx - 1, hy - 1, EYE_DARK)
        c.p(hx, hy, EYE_DARK)
        c.p(hx + 3, hy, EYE_DARK)
        c.p(hx + 4, hy - 1, EYE_DARK)
        c.p(hx + 5, hy, EYE_DARK)
        c.p(hx - 3, hy + 1, BLUSH)
        c.p(hx + 5, hy + 1, BLUSH)
    elif expr == "sleep":
        c.rect(hx - 2, hy, 2, 1, EYE_DARK)
        c.p(hx - 1, hy + 1, EYE_DARK)
        c.rect(hx + 3, hy, 2, 1, EYE_DARK)
        c.p(hx + 4, hy + 1, EYE_DARK)
    elif expr == "surprised":
        c.rect(hx - 2, hy - 2, 2, 3, eye_col)
        c.p(hx - 2, hy - 2, WHT)
        c.rect(hx + 3, hy - 2, 2, 3, eye_col)
        c.p(hx + 3, hy - 2, WHT)

    c.rect(hx + 6, hy + 1, 2, 2, pal["nose"])
    c.p(hx + 6, hy + 1, (95, 76, 82, 255))

    if expr in ("happy", "eat"):
        c.rect(hx + 4, hy + 3, 2, 1, EYE_DARK)
        c.rect(hx + 5, hy + 4, 2, 2, PNK)
        c.p(hx + 5, hy + 5, PNK_D)
    elif expr == "surprised":
        c.p(hx + 5, hy + 3, PNK_D)
    elif expr != "sleep":
        c.p(hx + 4, hy + 3, EYE_DARK)
        c.p(hx + 5, hy + 3, EYE_DARK)


def paint_dog_body_marks(c: Canvas, bx: int, by: int, pal: dict):
    if pal["pattern"] == "dalmatian":
        c.rect(bx - 4, by - 2, 2, 2, pal["spot"])
        c.p(bx, by - 3, pal["spot"])
        c.p(bx + 2, by - 1, pal["spot"])
        c.p(bx - 2, by + 1, pal["spot"])
    elif pal["pattern"] == "corgi":
        c.rect(bx - 3, by - 2, 6, 2, pal["main"])


def draw_dog_frame(anim: str, f: int, pal: dict) -> Image.Image:
    c = Canvas(32, 32)
    if anim == "idle":
        bob = 1 if f in (1, 2) else 0
        wag = [0, 1, 0, -1][f]
        c.ellipse(7 + wag, 18 + bob, 2.8, 2.8, pal["main"])
        c.ellipse(7.5 + wag, 18.5 + bob, 1.5, 1.5, pal["cream"])
        c.ellipse(14.5, 22 + bob, 6.6, 4.5, pal["main"])
        c.rect(10, 18 + bob, 7, 2, pal["hi"])
        paint_dog_body_marks(c, 14, 22 + bob, pal)
        c.ellipse(16.5, 24 + bob, 4.8, 2.5, pal["cream"])
        c.rect(10, 25, 3, 4, pal["main"])
        c.rect(10, 27, 3, 2, pal["cream"])
        c.rect(17, 25, 3, 4, pal["main"])
        c.rect(17, 27, 3, 2, pal["cream"])
        c.rect(16, 19 + bob, 6, 2, pal["collar"])
        c.p(20, 21 + bob, pal["tag"])
        draw_dog_head(c, 20, 14 + bob, pal, expr=("blink" if f == 3 else "normal"), ear_twitch=(f == 2))
        c.add_outline()
        draw_shadow(c, 15, 29, 7)

    elif anim == "walk":
        bob = [0, -1, 0, -1][f]
        wag = [-1, 1, -1, 1][f]
        c.ellipse(7 + wag, 17 + bob, 2.8, 2.8, pal["main"])
        c.ellipse(7.5 + wag, 17.5 + bob, 1.4, 1.4, pal["cream"])
        b_off = [(-2, 0), (0, -1), (2, 0), (0, 0)][f]
        f_off = [(2, 0), (0, 0), (-2, 0), (0, -1)][f]
        c.rect(11 + f_off[0], 25 + f_off[1], 3, 4, pal["dark"])
        c.rect(11 + f_off[0], 27 + f_off[1], 3, 2, pal["cream_s"])
        c.rect(17 + b_off[0], 25 + b_off[1], 3, 4, pal["dark"])
        c.rect(17 + b_off[0], 27 + b_off[1], 3, 2, pal["cream_s"])
        c.ellipse(14.5, 21 + bob, 6.6, 4.4, pal["main"])
        c.rect(10, 17 + bob, 7, 2, pal["hi"])
        paint_dog_body_marks(c, 14, 21 + bob, pal)
        c.ellipse(16.5, 23 + bob, 4.5, 2.2, pal["cream"])
        c.rect(10 + b_off[0], 25 + b_off[1], 3, 4, pal["main"])
        c.rect(10 + b_off[0], 27 + b_off[1], 3, 2, pal["cream"])
        c.rect(18 + f_off[0], 25 + f_off[1], 3, 4, pal["main"])
        c.rect(18 + f_off[0], 27 + f_off[1], 3, 2, pal["cream"])
        c.rect(16, 18 + bob, 6, 2, pal["collar"])
        c.p(21, 20 + bob, pal["tag"])
        draw_dog_head(c, 20, 13 + bob, pal, expr=("happy" if f in (1, 3) else "normal"))
        c.add_outline()
        draw_shadow(c, 15, 29, 7)

    elif anim == "sit":
        bob = 1 if f == 2 else 0
        wag = [0, 1, 0, -1][f]
        c.ellipse(8 + wag, 24, 2.8, 2.5, pal["main"])
        c.ellipse(8.5 + wag, 24, 1.4, 1.4, pal["cream"])
        c.ellipse(15.5, 23 + bob * 0.5, 5.6, 5.4, pal["main"])
        paint_dog_body_marks(c, 14, 23, pal)
        c.ellipse(17.5, 24 + bob * 0.5, 3.6, 4.2, pal["cream"])
        c.rect(16, 26, 3, 3, pal["cream"])
        c.rect(19, 26, 3, 3, pal["cream"])
        c.rect(14, 18 + bob, 6, 2, pal["collar"])
        c.p(18, 20 + bob, pal["tag"])
        draw_dog_head(c, 17, 13 + bob, pal, expr=("blink" if f == 3 else "normal"), ear_twitch=(f == 1))
        c.add_outline()
        draw_shadow(c, 16, 29, 7)

    elif anim == "sleep":
        breath = 1 if f in (1, 2) else 0
        c.ellipse(15, 24 - breath * 0.4, 8.4, 4.8 + breath * 0.3, pal["main"])
        c.rect(9, 20 - breath, 7, 2, pal["hi"])
        paint_dog_body_marks(c, 14, 23 - breath, pal)
        c.ellipse(9, 25, 3.0, 2.3, pal["cream"])
        draw_dog_head(c, 19, 21, pal, expr="sleep")
        c.add_outline()
        draw_shadow(c, 16, 29, 9)

    elif anim == "happy":
        hop = [0, -3, -4, -1][f]
        wag = [-1, 1, -1, 1][f]
        c.ellipse(7 + wag, 18 + hop, 2.8, 2.8, pal["main"])
        c.ellipse(7.5 + wag, 18.5 + hop, 1.5, 1.5, pal["cream"])
        c.ellipse(15, 22 + hop, 6.2, 4.4, pal["main"])
        paint_dog_body_marks(c, 14, 22 + hop, pal)
        c.ellipse(16.5, 24 + hop, 4.4, 2.4, pal["cream"])
        c.rect(10, 25 + hop, 3, 4, pal["main"])
        c.rect(10, 27 + hop, 3, 2, pal["cream"])
        c.rect(18, 24 + hop, 3, 4, pal["main"])
        c.rect(18, 26 + hop, 3, 2, pal["cream"])
        c.rect(16, 18 + hop, 6, 2, pal["collar"])
        c.p(20, 20 + hop, pal["tag"])
        draw_dog_head(c, 20, 13 + hop, pal, expr="happy")
        c.add_outline()
        draw_shadow(c, 15, 29, 6 if hop < -1 else 7)

    elif anim == "eat":
        chew = [0, 2, 1, 2][f]
        wag = [-1, 1, -1, 1][f]
        c.ellipse(7 + wag, 19, 2.8, 2.6, pal["main"])
        c.ellipse(7.5 + wag, 19, 1.4, 1.4, pal["cream"])
        c.ellipse(14, 22, 6.4, 4.5, pal["main"])
        paint_dog_body_marks(c, 14, 22, pal)
        c.ellipse(15.5, 24, 4.4, 2.2, pal["cream"])
        c.rect(10, 25, 3, 4, pal["main"])
        c.rect(10, 27, 3, 2, pal["cream"])
        c.rect(16, 25, 3, 4, pal["main"])
        c.rect(16, 27, 3, 2, pal["cream"])
        c.rect(16, 20, 5, 2, pal["collar"])
        draw_dog_head(c, 20, 17 + chew, pal, expr=("happy" if f % 2 == 0 else "eat"))
        if f in (1, 3):
            c.p(28, 25, pal["tag"])
            c.p(29, 23, pal["cream"])
        c.add_outline()
        draw_shadow(c, 15, 29, 7)

    elif anim == "drag":
        wig = [-1, 0, 1, 0][f]
        c.ellipse(12 + wig, 25, 2.5, 2.5, pal["main"])
        c.ellipse(12 + wig, 25, 1.3, 1.3, pal["cream"])
        c.ellipse(16, 20, 4.8, 6.0, pal["main"])
        c.ellipse(16.5, 21, 3.0, 4.5, pal["cream"])
        c.rect(11 + wig, 17, 3, 3, pal["cream"])
        c.rect(19 - wig, 17, 3, 3, pal["cream"])
        c.rect(12 - wig, 25, 3, 4, pal["main"])
        c.rect(12 - wig, 27, 3, 2, pal["cream"])
        c.rect(17 + wig, 25, 3, 4, pal["main"])
        c.rect(17 + wig, 27, 3, 2, pal["cream"])
        c.rect(13, 14, 6, 2, pal["collar"])
        c.p(16, 16, pal["tag"])
        draw_dog_head(c, 16, 10, pal, expr="surprised")
        c.add_outline()

    elif anim == "jump":
        lift = [1, -2, -3, -1][f]
        wag = [-1, 1, -1, 1][f]
        c.ellipse(7 + wag, 17 + lift, 2.8, 2.8, pal["main"])
        c.ellipse(7.5 + wag, 17.5 + lift, 1.4, 1.4, pal["cream"])
        bp = [(8, 24), (7, 22), (7, 21), (8, 23)][f]
        c.rect(bp[0], bp[1], 4, 3, pal["main"])
        c.rect(bp[0], bp[1] + 1, 2, 2, pal["cream"])
        c.ellipse(15, 20 + lift, 6.4, 4.2, pal["main"])
        c.rect(10, 16 + lift, 7, 2, pal["hi"])
        paint_dog_body_marks(c, 14, 20 + lift, pal)
        c.ellipse(16.5, 22 + lift, 4.4, 2.2, pal["cream"])
        fp = [(20, 21), (22, 18), (22, 17), (21, 20)][f]
        c.rect(fp[0], fp[1], 4, 3, pal["main"])
        c.rect(fp[0] + 2, fp[1], 2, 3, pal["cream"])
        c.rect(16, 17 + lift, 6, 2, pal["collar"])
        c.p(21, 19 + lift, pal["tag"])
        draw_dog_head(c, 20, 13 + lift, pal, expr=("happy" if f in (1, 2) else "normal"), ear_twitch=(f == 2))
        c.add_outline()

    elif anim == "fall":
        bob = [0, 1, 0, -1][f]
        wig = [0, 1, 0, -1][f]
        c.ellipse(7 + wig, 15 + bob, 2.8, 2.6, pal["main"])
        c.ellipse(7.5 + wig, 15.5 + bob, 1.4, 1.4, pal["cream"])
        c.rect(11 + wig, 22 + bob, 3, 5, pal["dark"])
        c.rect(11 + wig, 25 + bob, 3, 2, pal["cream_s"])
        c.rect(18 - wig, 22 + bob, 3, 5, pal["dark"])
        c.rect(18 - wig, 25 + bob, 3, 2, pal["cream_s"])
        c.ellipse(14.5, 19 + bob, 6.4, 4.2, pal["main"])
        c.rect(10, 15 + bob, 7, 2, pal["hi"])
        paint_dog_body_marks(c, 14, 19 + bob, pal)
        c.ellipse(16, 21 + bob, 4.4, 2.2, pal["cream"])
        c.rect(9 - wig, 22 + bob, 3, 6, pal["main"])
        c.rect(9 - wig, 26 + bob, 3, 2, pal["cream"])
        c.rect(19 + wig, 22 + bob, 3, 6, pal["main"])
        c.rect(19 + wig, 26 + bob, 3, 2, pal["cream"])
        c.rect(16, 16 + bob, 6, 2, pal["collar"])
        c.p(21, 18 + bob, pal["tag"])
        draw_dog_head(c, 20, 13 + bob, pal, expr="normal", ear_twitch=(f in (1, 3)))
        c.add_outline()

    return c.img


CAT_ANIMS = ["idle", "walk", "sit", "sleep", "happy", "eat", "drag", "climb", "jump", "fall"]
DOG_ANIMS = ["idle", "walk", "sit", "sleep", "happy", "eat", "drag", "jump", "fall"]


def build_spritesheet(draw_fn, pal: dict, out_path: Path, anims: list):
    sheet = Image.new("RGBA", (32 * 4, 32 * len(anims)), T)
    for row, anim in enumerate(anims):
        for col in range(4):
            frame = draw_fn(anim, col, pal)
            sheet.paste(frame, (col * 32, row * 32))
    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path)


def draw_assets(assets_dir: Path):
    assets_dir.mkdir(parents=True, exist_ok=True)

    c = Canvas(16, 16)
    heart = [
        "................",
        "................",
        "...RRR....RRR...",
        "..RRRRR..RRRRR..",
        ".RRWWWRRRRRRRRR.",
        ".RRWWRRRRRRRRRD.",
        ".RRRRRRRRRRRRRD.",
        "..RRRRRRRRRRRD..",
        "...RRRRRRRRRD...",
        "....RRRRRRRD....",
        ".....RRRRRD.....",
        "......RRRD......",
        ".......RD.......",
        "................",
        "................",
        "................",
    ]
    pal = {"R": (255, 92, 128, 255), "W": (255, 200, 215, 255), "D": (208, 48, 86, 255)}
    for y, row in enumerate(heart):
        for x, ch in enumerate(row):
            if ch in pal:
                c.p(x, y, pal[ch])
    c.add_outline()
    c.img.save(assets_dir / "heart.png")

    c = Canvas(16, 16)
    zzz = [
        "................",
        "................",
        ".......BBBBBB...",
        ".......BBBBBB...",
        "..........BB....",
        ".........BB.....",
        "........BB......",
        ".......BBBBBB...",
        "..BBBB.BBBBBB...",
        "....BB..........",
        "...BB...........",
        "..BBBB..........",
        "................",
        "................",
        "................",
        "................",
    ]
    for y, row in enumerate(zzz):
        for x, ch in enumerate(row):
            if ch == "B":
                c.p(x, y, (158, 206, 255, 255))
    c.add_outline()
    c.img.save(assets_dir / "zzz.png")

    c = Canvas(16, 16)
    sp = [
        "................",
        ".......Y........",
        ".......Y........",
        "......YYY.......",
        "......YDY.......",
        ".....YYWYY......",
        "...YYYYWYYYY....",
        ".YYYYWWWWWYYYY..",
        "...YYYYWYYYY....",
        ".....YYWYY......",
        "......YDY.......",
        "......YYY.......",
        ".......Y........",
        ".......Y........",
        "................",
        "................",
    ]
    spal = {"Y": (255, 214, 79, 255), "W": WHT, "D": (255, 240, 168, 255)}
    for y, row in enumerate(sp):
        for x, ch in enumerate(row):
            if ch in spal:
                c.p(x, y, spal[ch])
    c.add_outline()
    c.img.save(assets_dir / "sparkle.png")

    c = Canvas(16, 16)
    fish = [
        "................",
        "................",
        "................",
        ".......BBBB.....",
        "..BB..BLLLLBB...",
        "..BBB.BLLLLBBB..",
        "...BBBBLLLLBEBB.",
        "...BBBLLLLLLBBB.",
        "..BBB.BSSSSBBB..",
        "..BB..BSSSSBB...",
        ".......BBBB.....",
        "................",
        "................",
        "................",
        "................",
        "................",
    ]
    fpal = {
        "B": (88, 156, 214, 255),
        "L": (152, 208, 248, 255),
        "S": (222, 240, 252, 255),
        "E": EYE_DARK,
    }
    for y, row in enumerate(fish):
        for x, ch in enumerate(row):
            if ch in fpal:
                c.p(x, y, fpal[ch])
    c.add_outline()
    c.img.save(assets_dir / "fish.png")

    c = Canvas(16, 16)
    bone = [
        "................",
        "................",
        "................",
        "................",
        "..WW........WW..",
        ".WWWW......WWWW.",
        ".WWWWWWWWWWWWWW.",
        "..WSSSSSSSSSSW..",
        ".WWWWWWWWWWWWWW.",
        ".WSSW......WSSW.",
        "..SS........SS..",
        "................",
        "................",
        "................",
        "................",
        "................",
    ]
    bpal = {"W": (255, 249, 238, 255), "S": (232, 216, 194, 255)}
    for y, row in enumerate(bone):
        for x, ch in enumerate(row):
            if ch in bpal:
                c.p(x, y, bpal[ch])
    c.add_outline()
    c.img.save(assets_dir / "bone.png")


def main():
    for breed_id, pal in CAT_BREEDS.items():
        build_spritesheet(draw_cat_frame, pal, ROOT / "pets" / "cat" / "variants" / f"{breed_id}.png", CAT_ANIMS)
    build_spritesheet(draw_cat_frame, CAT_BREEDS["ginger"], ROOT / "pets" / "cat" / "spritesheet.png", CAT_ANIMS)

    for breed_id, pal in DOG_BREEDS.items():
        build_spritesheet(draw_dog_frame, pal, ROOT / "pets" / "dog" / "variants" / f"{breed_id}.png", DOG_ANIMS)
    build_spritesheet(draw_dog_frame, DOG_BREEDS["shiba"], ROOT / "pets" / "dog" / "spritesheet.png", DOG_ANIMS)

    draw_assets(ROOT / "assets")
    sheet = Image.open(ROOT / "pets" / "cat" / "spritesheet.png")
    sheet.crop((0, 0, 32, 32)).resize((128, 128), Image.NEAREST).save(ROOT / "assets" / "icon.png")
    print(f"Generated {len(CAT_BREEDS)} cat breeds, {len(DOG_BREEDS)} dog breeds, and assets.")


if __name__ == "__main__":
    main()
