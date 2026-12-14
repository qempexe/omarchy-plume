#!/usr/bin/python3
"""Checks tools/pixel.py reads the first pixel of a PPM, whatever its size and depth.

    python3 tests/test_pixel.py
"""
import importlib.util, os, unittest

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
spec = importlib.util.spec_from_file_location("pixel", os.path.join(ROOT, "tools", "pixel.py"))
pixel = importlib.util.module_from_spec(spec)
spec.loader.exec_module(pixel)


class PixelTests(unittest.TestCase):
    def test_first_pixel(self):
        self.assertEqual(pixel.parse_ppm(b"P6\n1 1\n255\n\x0a\x80\xff"), (10, 128, 255))
        # a 2x2 shot (a scaled screen) gives its first pixel
        self.assertEqual(pixel.parse_ppm(b"P6 2 2 255\n\x01\x02\x03" + b"\x00" * 9), (1, 2, 3))

    def test_other_depths_are_scaled(self):
        self.assertEqual(pixel.parse_ppm(b"P6\n1 1\n15\n\x0f\x00\x05"), (255, 0, 85))

    def test_rejects_what_is_not_a_pixel(self):
        for bad in (b"", b"P3\n1 1\n255\n1 2 3", b"P6\n1 1\n255\n\x01", b"P6\n1 1\n65535\n\x00\x00\x00\x00\x00\x00"):
            with self.assertRaises(ValueError):
                pixel.parse_ppm(bad)


if __name__ == "__main__":
    unittest.main(verbosity=2)
