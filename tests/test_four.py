"""Run with .local/depth-env/Scripts/python.exe -B tests/test_four.py.

The deterministic geometry checks do not load a model or read personal photos.
"""
import base64
import io
import json
from pathlib import Path
import struct
import sys
import unittest

import numpy as np
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parents[1]/"scripts"))
from four_views import MAX_BYTES, fuse, read_images


COLORS = [(225, 32, 42), (20, 220, 63), (25, 80, 222), (236, 179, 25)]


def sample(width=256, heights=(144, 192, 168, 216)):
    photos = []
    for color, height in zip(COLORS, heights):
        buf = io.BytesIO()
        Image.new("RGB", (width, height), color).save(buf, format="JPEG", quality=95)
        photos.append(base64.b64encode(buf.getvalue()).decode())
    return json.dumps(photos).encode()


def varied_depth(im):
    x, y = np.meshgrid(np.linspace(-1, 1, 96), np.linspace(-1, 1, 64))
    red, green, blue = im.getpixel((1, 1))
    return Image.fromarray((red + green*x + blue*y + 150*np.sin(5*x*y)).astype('f'))


def unpack(blob):
    header, ver, total, n, kind = struct.unpack_from('<4sIII4s', blob)
    assert header == b'glTF' and ver == 2 and total == len(blob) < MAX_BYTES and kind == b'JSON'
    doc = json.loads(blob[20:20+n])
    size, tag = struct.unpack_from('<I4s', blob, n+20)
    assert tag == b'BIN\0' and size == doc["buffers"][0]["byteLength"] == total-n-28
    views = []
    for v in doc["bufferViews"]:
        off = n+28+v['byteOffset']
        views.append(blob[off:off+v["byteLength"]])
    pos = np.frombuffer(views[0], '<f4').reshape(-1, 3)
    uv = np.frombuffer(views[1], '<f4').reshape(-1, 2)
    tris = np.frombuffer(views[2], '<u4').reshape(-1, 3)
    atlas = Image.open(io.BytesIO(views[3]))
    return doc, pos, uv, tris, atlas


class FourViewTests(unittest.TestCase):
    def test_all_seams_are_watertight_and_normals_face_eye(self):
        doc, pos, uv, tris, _ = unpack(fuse(sample(), 660, varied_depth))
        eye = np.array(doc['scenes'][0]['extras']['eyeM'])
        self.assertEqual(eye[0], 0)
        self.assertEqual(eye[2], 0)
        self.assertGreater(eye[1], 0)
        self.assertAlmostEqual(float(np.ptp(pos[:, 0])), 6.6, places=5)
        self.assertEqual(pos[:, 1].min(), 0)
        self.assertTrue(np.isfinite(pos).all())
        self.assertTrue((uv > 0).all() and (uv < 1).all())
        panels = pos.reshape(4, -1, 200, 3)
        self.assertTrue(np.array_equal(panels[:, :, -1], np.roll(panels[:, :, 0], -1, axis=0)))
        self.assertEqual(len(tris), 4*(panels.shape[1]-1)*199*2)
        p, q, t = pos[tris].transpose(1, 0, 2)
        facing = np.sum(np.cross(q-p, t-p)*(eye-p), axis=1)
        self.assertTrue((facing > 0).all())
        midpoints = panels[:, panels.shape[1]//2, 100]
        self.assertLess(midpoints[0, 2], 0)
        self.assertGreater(midpoints[1, 0], 0)
        self.assertGreater(midpoints[2, 2], 0)
        self.assertLess(midpoints[3, 0], 0)

    def test_unlit_material_tile_order_and_padded_texture_coordinates(self):
        doc, _, uv, _, atlas = unpack(fuse(sample(), 1700, varied_depth))
        mat = doc['materials'][0]
        self.assertTrue(mat['doubleSided'])
        self.assertIn('KHR_materials_unlit', mat['extensions'])
        self.assertEqual(doc['scenes'][0]['extras']['horizontalFov'], 90)
        for color, panel in zip(COLORS, uv.reshape(4, -1, 2)):
            u, v = panel.mean(axis=0)
            pixel = atlas.getpixel((int(u*atlas.width), int(v*atlas.height)))
            self.assertTrue(np.allclose(pixel, color, atol=5))
        images, aspect = read_images(sample())
        self.assertTrue(all(im.size == (256, 144) for im in images))
        self.assertEqual(aspect, 144/256)

    def test_portrait_input_budget_and_width(self):
        _, pos, _, _, _ = unpack(fuse(sample(600, [1000]*4), 5000, varied_depth))
        self.assertEqual(len(pos), 4*200*175)
        self.assertAlmostEqual(float(np.ptp(pos[:, 0])), 50., places=4)

    def test_rejects_wrong_cardinality_invalid_inputs_and_invalid_models(self):
        for data in (b'[]', b'{}', b'["a","b","c"]', b'[1,2,3,4]', b'["!","!","!","!"]'):
            with self.assertRaises(ValueError):
                fuse(data, 660, varied_depth)
        for span in (10, 50001, float('nan'), float('inf')):
            with self.assertRaises(ValueError):
                fuse(sample(), span, varied_depth)
        for depth in (1., float('nan')):
            with self.assertRaises(ValueError):
                fuse(sample(), 660, lambda _: Image.new('F', (32, 32), depth))


if __name__ == '__main__':
    unittest.main()
