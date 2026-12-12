"""Fuse four level 90° photos taken around one optical centre, without I/O files.

Usage: python -B scripts/four_views.py WIDTH_CM < four.json > room.glb
four.json is [front, right, back, left] in raw base64 JPEG, not data URLs.

GLB metres, +Y up. The optical centre is [0, -min(rawY)*scale, 0], stored in
scenes[0].extras.eyeM (Three.js: gltf.scene.userData.eyeM). Look along -Z for
front, then +X, +Z and -X. The orbit origin is NOT the bounding-box centre.
The input width calibrates the total X span. The Y offset puts the lowest
visible sample at 0, not necessarily a measured floor. Each photo estimates
relative depths independently; unseen zenith/nadir regions remain open.
"""
import base64
import io
import json
import math
import struct
import sys

import numpy as np
from PIL import Image, ImageOps

from reconstruct import glb, estimate


MAX_INPUT = 36 * 1024 * 1024
MAX_BYTES = 12_000_000
GUTTER = 8


def read_images(data):
    if len(data) > MAX_INPUT:
        raise ValueError("Input exceeds four-view size limit")
    raw = json.loads(data)
    if not isinstance(raw, list) or len(raw) != 4:
        raise ValueError("Expected four JPEGs: front, right, back, left")
    result = []
    for item in raw:
        if not isinstance(item, str) or not item.isascii():
            raise ValueError("Expected a base64 JPEG")
        encoded = base64.b64decode(item, validate=True)
        with Image.open(io.BytesIO(encoded), formats=["JPEG"]) as image:
            if min(image.size) < 48 or max(image.size) > 2400 or max(image.size) > 5*min(image.size):
                raise ValueError("Invalid photo size")
            result.append(ImageOps.exif_transpose(image).convert("RGB"))
    # Preserve the full 90° horizontal aperture. Crop only top and bottom so
    # corresponding rows refer to the same vertical ray at each boundary.
    aspect = min(im.height/im.width for im in result)
    cropped = []
    for im in result:
        h = max(2, round(im.width*aspect))
        top = (im.height-h)//2
        cropped.append(im.crop((0, top, im.width, top+h)))
    return cropped, aspect


def aligned_depth(predictions, w, h):
    """Robust positive axial depths, corrected jointly around the closed ring."""
    log_depths = []
    for pred in predictions:
        disp = np.asarray(pred.resize((w, h), Image.Resampling.BILINEAR), dtype=np.float64)
        if not np.isfinite(disp).all():
            raise ValueError("Non-finite relative depth")
        lo, hi = np.percentile(disp, [1, 99])
        if hi-lo < 1e-6:
            raise ValueError("Insufficient depth variation")
        log_depths.append(-np.log1p(2.8*np.clip((disp-lo)/(hi-lo), 0, 1)))
    logs = np.stack(log_depths)
    # A log offset per view is a multiplicative depth gain. The least-squares
    # cycle correction distributes closure error over all four joins, avoiding
    # a single discontinuity between the fourth and first photos.
    margins = max(1, h//12)
    band = logs[:, margins:-margins]
    right = np.median(band[:, :, -3:], axis=2)
    left = np.median(band[:, :, :3], axis=2)
    offsets = np.median(right-np.roll(left, -1, axis=0), axis=1)
    offsets -= offsets.mean()
    gains = np.r_[0., np.cumsum(offsets[:-1])]
    logs += np.clip(gains-gains.mean(), -.55, .55)[:, None, None]

    # Blend both edge strips into one common depth profile per seam. Smoothstep
    # reaches zero slope at both ends. The two UV islands share exact positions.
    strip = max(4, round(w*.075))
    t = np.linspace(0., 1., strip)
    weight = 1 - t*t*(3-2*t)
    for i in range(4):
        j = (i+1) % 4
        boundary = (logs[i, :, -1]+logs[j, :, 0])*.5
        target = np.convolve(np.pad(boundary, 2, mode="edge"), [1, 2, 3, 2, 1], mode="valid")/9
        for block in (logs[i, :, -1:-strip-1:-1], logs[j, :, :strip]):
            block[:] = (1-weight)*block + weight*target[:, None]
    return np.exp(logs)


def geometry(depth, aspect, width_m):
    _, h, w = depth.shape
    x = np.linspace(-1., 1., w)[None, :]
    y = np.linspace(1., -1., h)[:, None]*aspect
    # Rotate local (x, y, -1) clockwise in exact right angles without a
    # trigonometric roundoff gap between adjacent sides.
    positions = []
    for a, (u, v) in zip(depth, ((x, -1), (1, x), (-x, 1), (-1, -x))):
        positions.append(np.stack((u*a, y*a, v*a), axis=-1))
    pos = np.stack(positions).reshape(-1, 3)
    pos *= width_m / np.ptp(pos[:, 0])
    eye = [0., -float(pos[:, 1].min()), 0.]
    pos[:, 1] += eye[1]

    # Inward winding on every cell. Pick the shorter axial cut to reduce
    # stretching at occlusion boundaries. No holes are cut in the visible band.
    a = np.arange(4*h*w).reshape(4, h, w)[:, :-1, :-1].ravel()
    b, c, d = a+1, a+w, a+w+1
    z = depth.ravel()
    flip = np.abs(z[a]-z[d]) < np.abs(z[b]-z[c])
    tris = np.vstack((np.stack((a, c, np.where(flip, d, b)), axis=1),
                      np.stack((np.where(flip, a, c), d, b), axis=1)))
    return pos.astype('<f4'), tris.astype('<u4'), eye


def atlas(images, aspect, w, h, longest):
    """Two-by-two photographic tiles, padded with edge texels for filtering."""
    tw = min(min(im.width for im in images), round(longest/max(1., aspect)))
    th = max(2, round(tw*aspect))
    dx, dy = tw+2*GUTTER, th+2*GUTTER
    texture = Image.new("RGB", (dx*2, dy*2))
    u, v = np.meshgrid(np.linspace(.5, tw-.5, w), np.linspace(.5, th-.5, h))
    coords = []
    for i, image in enumerate(images):
        tx, ty = (i % 2)*dx, (i//2)*dy
        rgb = image.resize((tw, th), Image.Resampling.LANCZOS)
        padded = np.pad(np.asarray(rgb), ((GUTTER, GUTTER), (GUTTER, GUTTER), (0, 0)), mode="edge")
        texture.paste(Image.fromarray(padded), (tx, ty))
        coords.append(np.stack(((u+GUTTER+tx)/(dx*2), (v+GUTTER+ty)/(dy*2)), axis=2))
    return texture, np.stack(coords).reshape(-1, 2).astype('<f4')


def with_eye(data, eye):
    """Append camera metadata to the JSON chunk, leaving all BIN offsets intact."""
    size, = struct.unpack_from('<I', data, 12)
    doc = json.loads(data[20:20+size])
    doc["scenes"][0]["extras"] = {"eyeM": eye, "horizontalFov": 90, "viewCount": 4}
    desc = json.dumps(doc, separators=(',', ':'), allow_nan=False).encode()
    desc += b' '*(-len(desc) % 4)
    total = len(data)-size+len(desc)
    return struct.pack('<4sIII4s', b'glTF', 2, total, len(desc), b'JSON') + desc + data[20+size:]


def fuse(data, width_cm, predict=estimate):
    if not math.isfinite(width_cm) or not 50 <= width_cm <= 50000:
        raise ValueError("Expected a total width from 50 to 50000 cm")
    images, aspect = read_images(data)
    w = min(200, min(im.width for im in images))
    h = max(16, min(175, round(w*aspect)))
    depth = aligned_depth((predict(im) for im in images), w, h)
    pos, tris, eye = geometry(depth, aspect, width_cm/100)
    for longest in (1024, 800, 512):
        texture, uv = atlas(images, aspect, w, h, longest)
        result = with_eye(glb(texture, pos, uv, tris), eye)
        if len(result) < MAX_BYTES:
            return result
    raise ValueError("Generated GLB exceeds the four-view size limit")


if __name__ == '__main__':
    if len(sys.argv) != 2:
        raise SystemExit("Usage: python -B scripts/four_views.py WIDTH_CM")
    sys.stdout.buffer.write(fuse(sys.stdin.buffer.read(MAX_INPUT+1), float(sys.argv[1])))
