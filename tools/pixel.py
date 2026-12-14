#!/usr/bin/python3
"""Reads the color of one pixel of the screen, for the trail and halo colors that adapt
to what is under the pointer.

    python3 -I tools/pixel.py 1200 640

Asks grim for the pixel at x, y (layout coordinates, the ones Hyprland gives) as a
binary PPM and prints it as "r g b". Only the standard library and grim.
"""
import subprocess, sys


def parse_ppm(data):
    """The first pixel of a binary PPM (P6) as (r, g, b), 0..255."""
    if data[:2] != b"P6":
        raise ValueError("not a PPM")
    fields, pos = [], 2
    while len(fields) < 3:
        while data[pos:pos + 1].isspace():
            pos += 1
        start = pos
        while pos < len(data) and not data[pos:pos + 1].isspace():
            pos += 1
        fields.append(int(data[start:pos]))
    pos += 1  # one whitespace byte ends the header
    top = fields[2]
    if not 0 < top < 256:
        raise ValueError("not an 8-bit PPM")
    px = data[pos:pos + 3]
    if len(px) < 3:
        raise ValueError("no pixel")
    return tuple(round(v * 255 / top) for v in px)


def main(argv):
    if len(argv) != 3:
        print("usage: pixel.py X Y", file=sys.stderr)
        return 2
    x, y = int(argv[1]), int(argv[2])
    shot = subprocess.run(["grim", "-g", "%d,%d 1x1" % (x, y), "-t", "ppm", "-"],
                          capture_output=True, timeout=2, check=True).stdout
    print("%d %d %d" % parse_ppm(shot))
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
