#!/usr/bin/env python3
"""icon.py: draw host/windows/v32emu.ico, which is checked in: a screen with "32" on it in pixels. Needs Pillow."""
import os
from PIL import Image, ImageDraw
DIGITS = {'3': ('111', '001', '011', '001', '111'), '2': ('111', '001', '111', '100', '111')}
def draw(n):
    u = n / 32; i = Image.new('RGBA', (n, n), (0, 0, 0, 0)); d = ImageDraw.Draw(i); box = lambda x, y, w, h: (round(x * u), round(y * u), round((x + w) * u) - 1, round((y + h) * u) - 1)
    d.rounded_rectangle(box(1, 4, 30, 21), radius=max(1, round(3 * u)), fill=(44, 56, 68, 255))          # the case
    d.rectangle(box(3, 6, 26, 17), fill=(18, 24, 31, 255))                                             # the picture
    d.rectangle(box(10, 26, 12, 2), fill=(44, 56, 68, 255))                                            # the foot
    p = max(1, round((2 if n <= 32 else 2.5) * u)); left = (n - 7 * p) // 2; top = round(14.5 * u) - 5 * p // 2      # whole pixels at every size
    for k, c in enumerate('32'):
        for y, row in enumerate(DIGITS[c]):
            for x, on in enumerate(row):
                X, Y = left + (k * 4 + x) * p, top + y * p
                if on == '1': d.rectangle((X, Y, X + p - 1, Y + p - 1), fill=(255, 208, 96, 255))
    return i
if __name__ == '__main__':
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'host', 'windows', 'v32emu.ico'); sizes = (16, 24, 32, 48, 64, 128, 256)
    all_ = [draw(n) for n in sizes]
    all_[-1].save(out, sizes=[(n, n) for n in sizes], append_images=all_[:-1])
