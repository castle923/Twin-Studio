"""Compile a v1 plan to independent UE primitives, keeping everything in centimeters.

No unreal import here. This lets us test the coordinate system, cutouts, camera
and all furnishing types before installing an Editor or downloading any assets.
"""
from dataclasses import dataclass
from math import atan2, ceil, cos, degrees, dist as math_dist, hypot, isfinite, radians, sin
import random
import re
from twin_models import EXTRA_TYPES, SHAPES, make_model


@dataclass
class Piece:
    group: str
    shape: str
    xyz: tuple
    size: tuple
    yaw: float
    finish: str
    pitch: float = 0.
    roll: float = 0.


@dataclass
class Lamp:
    group: str
    xyz: tuple
    lumens: float
    kelvin: float
    radius: float
    shadows: bool


def _num(value, path, low, high):
    if type(value) not in (int, float) or not isfinite(value) or not low <= value <= high:
        raise ValueError(f"{path} must be a finite number in [{low}, {high}]")
    return value


def validate(scene):
    if not isinstance(scene, dict) or scene.get("version") != 1:
        raise ValueError("Expected a v1 scene")
    if scene.get("environment", "kitchen") not in (
            "kitchen", "factory", "warehouse", "office", "cafe", "station",
            "camp", "city", "lobby", "custom"):
        raise ValueError("Unknown environment")
    if "openRoof" in scene and type(scene["openRoof"]) is not bool:
        raise ValueError("openRoof must be a boolean")
    room = scene["room"]
    for key in ("width", "depth", "height"):
        _num(room[key], "room." + key, 180, 50000 if key != "height" else 40000)
    style = scene["style"]
    for field, choices in (("wood", ("oak", "white", "walnut")),
                           ("floor", ("oak", "stone")),
                           ("light", ("warm", "day", "night"))):
        if style.get(field) not in choices:
            raise ValueError(f"Unknown style.{field}")
    if not isinstance(scene["objects"], list) or len(scene["objects"]) > 320:
        raise ValueError("Expected up to 320 objects")
    types = set("cabinet chair cooktop door fridge island pendant plant sink sofa table window".split()) | EXTRA_TYPES

    def check_color(data):
        if "color" in data and not (isinstance(data["color"], str) and re.fullmatch("#[0-9a-fA-F]{6}", data["color"])):
            raise ValueError("Expected an sRGB #rrggbb color")

    for i, obj in enumerate(scene["objects"]):
        if obj["type"] not in types:
            raise ValueError(f"Unknown objects[{i}].type")
        check_color(obj)
        for key in ("x", "y", "z", "w", "d", "h", "rot"):
            _num(obj.get(key, 0) if key == "rot" else obj[key], f"objects[{i}].{key}",
                 0.1 if key in ("w", "d", "h") else -100000,
                 50000 if key in ("w", "d", "h") else 100000)
        if obj["type"] == "assembly":
            parts = obj.get("parts")
            if not isinstance(parts, list) or not 1 <= len(parts) <= 64:
                raise ValueError("Expected 1 to 64 assembly parts")
            for part in parts:
                if not isinstance(part, dict) or part.get("shape") not in SHAPES:
                    raise ValueError("Unknown assembly shape")
                check_color(part)
                for key in ("x", "y"):
                    _num(part[key], "part." + key, -.5, .5)
                for key in ("z", "w", "d", "h"):
                    _num(part[key], "part." + key, 0, 1)
                    if key != "z" and part[key] <= 0:
                        raise ValueError("Assembly dimensions must be positive")
                _num(part.get("rot", 0), "part.rot", -360, 360)
    return scene


def _palette(style):
    # sRGB, roughness, metallic, emission strength
    wood, trim = {"oak": ("CE9E68", "AB7442"), "walnut": ("855238", "593422"),
                  "white": ("EDE8DD", "B7ADA1")}[style["wood"]]
    sky = {"warm": "FCE0B2", "day": "BEDAF3", "night": "243659"}[style["light"]]
    return {
        "plaster": ("EAE5DD", .83, 0, 0), "cream": ("FBF3E5", .62, 0, 0),
        "wood": (wood, .4, 0, 0), "trim": (trim, .46, 0, 0),
        "slate": ("302C2C", .34, .2, 0), "coal": ("151A1D", .14, .2, 0),
        "brass": ("CAA561", .26, .77, 0), "metal": ("B0B6B8", .34, .68, 0),
        "darksteel": ("545352", .33, .5, 0), "counter": ("E2DAC8", .22, 0, 0),
        "linen": ("D9C2A4", .88, 0, 0), "moss": ("747D62", .89, 0, 0),
        "leaf": ("416648", .62, 0, 0), "shoot": ("718F52", .53, 0, 0),
        "pot": ("B56C4F", .6, 0, 0), "distant": ("809799", .92, 0, 0),
        "sky": (sky, 1, 0, 1 if style["light"] == "night" else 35),
        "opal": ("FFDFAD" if style["light"] != "day" else "FFF1DC", .4, 0, 12),
        "floor0": ("C89F78", .44, 0, 0), "floor1": ("D4AF88", .43, 0, 0),
        "floor2": ("D0A984", .48, 0, 0), "tile": ("D4D0C8", .36, 0, 0),
        "epoxy": ("A2ACAF", .49, 0, 0), "concrete": ("BDBCB5", .86, 0, 0),
        "asphalt": ("414950", .9, 0, 0), "grass": ("718554", .95, 0, 0),
        "earth": ("A98D61", .92, 0, 0), "spruce": ("234F42", .81, 0, 0),
        "enamel": ("DAE2E6", .36, .26, 0), "safety": ("F6BE26", .54, .06, 0),
        "robot": ("EE7334", .33, .23, 0), "marine": ("225E81", .41, .37, 0),
        "glass": ("344E5B", .14, .44, 0), "ruby": ("E04741", .26, .25, 0),
        "status": ("69E2B4", .24, .08, 3), "fire": ("F87722", .55, 0, 9),
        "proxy": ("72ABC2", .55, .07, 0),
    }


class Interior:
    def __init__(self, scene):
        validate(scene)
        self.pieces, self.lamps = [], []
        self.palette = _palette(scene["style"])
        self.style = scene["style"]
        self.environment = scene.get("environment", "kitchen")
        self.outdoor = scene.get("openRoof", self.environment in ("city", "camp"))
        self.proxies = []
        self.industrial = self.environment in ("factory", "warehouse", "station")
        self.objects = scene["objects"]
        self.w, self.d, self.h = (scene["room"][n] for n in ("width", "depth", "height"))
        self.brightness = {"day": 1, "warm": .38, "night": .004}[self.style["light"]]
        self.kelvin = {"day": 4300, "warm": 3050, "night": 2650}[self.style["light"]]
        self._shell()
        for i, obj in enumerate(self.objects):
            name = re.sub(r"[^a-zA-Z0-9가-힣_-]", "_", str(obj.get("label", obj["type"])))[:40]
            group = "GLB_Proxy" if obj["type"] == "asset" else "Furniture"
            if obj["type"] in EXTRA_TYPES - {"asset"}:
                group = "Models"
            self._frame(f"{group}/{i+1:02d}_{name}", obj["x"], obj["y"], obj["z"], obj.get("rot", 0))
            if obj["type"] in EXTRA_TYPES:
                make_model(self, obj)
            else:
                first = len(self.pieces)
                getattr(self, "_make_" + obj["type"])(obj["w"], obj["d"], obj["h"])
                if obj.get("color"):
                    # Retain handles, fixtures and contrasting accents.
                    surface = {"fridge": "metal", "window": "slate", "plant": "pot",
                               "sofa": "moss", "sink": "metal", "cooktop": "coal",
                               "pendant": "opal"}.get(obj["type"], "wood")
                    for p in self.pieces[first:]:
                        if p.finish == surface:
                            p.finish = self._finish(obj["color"], surface)
        self.eye, self.yaw, self.pitch = self._view()

    def _finish(self, color, fallback):
        if not color:
            return fallback
        key = "Tint_" + color[1:].upper() + "_" + fallback
        self.palette[key] = (color[1:].upper(), *self.palette[fallback][1:])
        return key

    def _frame(self, group, x=0, y=0, z=0, yaw=0):
        self.group = group
        self.origin = x, y, z
        self.yaw0 = yaw
        self.c, self.s = cos(radians(yaw)), sin(radians(yaw))

    def _world(self, x, y, z):
        ox, oy, oz = self.origin
        return ox + x*self.c - y*self.s, oy + x*self.s + y*self.c, oz + z

    def _box(self, x, y, z, w, d, h, mat, shape="Cube", yaw=0, pitch=0, roll=0):
        # z is always the bottom, UE's basic meshes use a centered pivot.
        if min(w, d, h) < .0001:
            return
        if len(self.pieces) >= 24000:
            raise ValueError("Scene exceeds 24,000 pieces. Split it into smaller zones.")
        self.pieces.append(Piece(self.group, shape, self._world(x, y, z+h/2),
                                (w, d, h), self.yaw0+yaw, mat, pitch, roll))

    def _lamp(self, x, y, z, lumens, radius, shadows=True, kelvin=None):
        self.lamps.append(Lamp(self.group, self._world(x, y, z), lumens,
                               self.kelvin if kelvin is None else kelvin, radius, shadows))

    def _view(self):
        # Keep the default 35 cm flying pawn clear of chair backs and wall trim.
        w, d, h = self.w, self.d, self.h
        if self.outdoor:
            top = max((o["z"]+o["h"] for o in self.objects), default=0)
            z = max(245, top+100, max(w,d)*.46)
            dx, dy = .42*w, -.75*d
            pitch = degrees(atan2(min(top*.25, .16*z)-z, hypot(dx,dy)))
            return (.08*w, 1.23*d, z), degrees(atan2(dy, dx)), pitch
        overview = self.industrial or self.environment == "lobby"
        zfirst = min(h*.74, h-98) if overview else min(154, h-98)
        candidates = ((.105*w, .83*w, .48*w) if overview else ()) + (.235*w, .74*w, w*.5, 54, w-54, .36*w, .65*w)
        for z in (zfirst, min(151, h-65), h-65):
            for inset in ((max(55, .06*d),) if overview else ()) + (54, 96, 142, d*.43, d*.67):
                for x in candidates:
                    y = d-inset
                    if min(x, y, w-x, d-y) < 45:
                        continue
                    clear = True
                    for p in self.pieces:
                        px, py, pz = p.xyz
                        if p.pitch or p.roll:
                            # Conservative clearance for sloped panels, axles and arm segments.
                            if math_dist(p.xyz, (x, y, z)) < hypot(*p.size)*.5+41:
                                clear = False
                                break
                            continue
                        if abs(pz - z) > p.size[2]*.5+41:
                            continue
                        a, b = cos(radians(p.yaw)), sin(radians(p.yaw))
                        u, v = x-px, y-py
                        if abs(u*a+v*b) < p.size[0]*.5+41 and abs(v*a-u*b) < p.size[1]*.5+41:
                            clear = False
                            break
                    if clear:
                        dx, dy = .57*w - x, .36*d - y
                        pitch = degrees(atan2(min(h*.21, 115)-z, hypot(dx,dy))) if overview else -7
                        return (x, y, z), degrees(atan2(dy, dx)), pitch
        raise ValueError("No clear player position near front wall. Move furniture away from it.")

    def _terrain(self):
        w, d = self.w, self.d
        self._frame("Terrain/Ground")
        grass = self.environment == "camp"
        mat = ("grass" if grass else "concrete" if self.environment == "city"
               else "floor2" if self.style["floor"] == "oak" else "tile")
        self._box(w/2, d/2, -24, w, d, 24, mat)
        # A continuous lower ground layer keeps the horizon filled outside the plot.
        self._box(w/2, d/2, -60, w*5, d*5, 35, "spruce" if grass else "distant")
        if grass:
            self._frame("Terrain/Ridge")
            rng = random.Random(208)
            for i in range(18):
                extent = rng.uniform(.22, .46)*w
                self._box((i/12-.20)*w, -d*.51, -.22*d, extent, d*.72,
                          rng.uniform(.26,.54)*d, ("grass", "spruce", "moss")[i%3], "Sphere")

    def _high_bay(self):
        w, d, h = self.w, self.d, self.h
        self._frame("Architecture/Trusses")
        bays = max(2, min(11, ceil(d/520)))
        for j in range(bays):
            y = (j+.5)*d/bays
            self._box(w*.5, y, h-25, w, 12, 25, "darksteel")
            self._box(w*.5, y, h-27, w, 21, 3, "metal")
        self._frame("Lighting/LED")
        nx = min(5, max(2, ceil(w/1000)))
        ny = min(4, max(2, ceil(d/1000)))
        for ix in range(nx):
            for iy in range(ny):
                x, y = w*(ix+.5)/nx, d*(iy+.5)/ny
                self._box(x, y, h-38, min(330, w/nx*.65), 28, 10, "metal")
                self._box(x, y, h-40, min(315, w/nx*.61), 23, 2, "opal")
                reach = hypot(h, w/nx, d/ny)*1.16
                self._lamp(x, y, h-54, 10000*(h/500)**2, reach, False)

    def _shell(self):
        if self.outdoor:
            return self._terrain()
        w, d, h = self.w, self.d, self.h
        self._frame("Architecture/Slabs")
        box = self._box
        box(w/2, d/2, -12, w+28, d+28, 11, "trim" if self.style["floor"] == "oak" else "slate")
        box(w/2, d/2, h, w+28, d+28, 12, "cream")
        self._frame("Architecture/Floor")
        rng = random.Random(64)
        wood = self.style["floor"] == "oak" and not self.industrial
        nx = min(18, ceil(w/(435 if self.industrial else 172 if wood else 83)))
        ny = min(40, ceil(d/(435 if self.industrial else 21 if wood else 83)))
        for j in range(ny):
            a = 0
            for i in range(nx+1):
                b = min(w, (i+1-(j % 3)*.33*wood)*w/nx)
                mat = f"floor{rng.randrange(3)}" if wood else "epoxy" if self.industrial else "tile"
                box((a+b)/2, d*(j+.5)/ny, -1, b-a-.18, d/ny-.18, 1, mat)
                a = b
        # Local wall normal +y points into the room. Use exact cutout boundaries
        # and subdivide the wall, including cases with two overlapping openings.
        sides = ((0, 0, 0, w), (w, 0, 90, d), (w, d, 180, w), (0, d, 270, d))
        for idx, (x, y, angle, length) in enumerate(sides):
            self._frame(f"Architecture/Wall_{idx+1}", x, y, 0, angle)
            holes = []
            for o in self.objects:
                if o["type"] not in ("window", "door"):
                    continue
                ox, oy = o["x"], o["y"]
                distances = (abs(oy), abs(w-ox), abs(d-oy), abs(ox))
                if idx != distances.index(min(distances)):
                    continue
                m = (ox, oy, w-ox, d-oy)[idx]
                holes.append((max(0, m-o["w"]/2), min(length, m+o["w"]/2),
                              max(0, o["z"]), min(h, o["z"]+o["h"])))
            cuts = sorted({0, length} | {p for hole in holes for p in hole[:2] if 0 < p < length})
            for a, b in zip(cuts, cuts[1:]):
                mid = (a+b)*.5
                ranges = sorted((l, u) for left, right, l, u in holes if left < mid < right)
                z = 0
                for lo, hi in ranges + [(h, h)]:
                    box(mid, -7, z, b-a, 14, min(h, lo)-z, "plaster")
                    if z == 0 and lo > 0:
                        box(mid, .8, 0, b-a, 1.6, min(7, lo), "cream")
                    z = max(z, hi)
        if self.industrial:
            return self._high_bay()
        self._frame("Lighting/Downlights")
        for a in (.22, .77):
            for b in (.27, .76):
                box(w*a, d*b, h-1.7, 12, 12, 1.7, "brass", "Cylinder")
                box(w*a, d*b, h-2, 9, 9, .4, "opal", "Cylinder")
                scale = max(1., w/825, d/715, h/330)
                self._lamp(w*a, d*b, h-14, 900*scale**2, 460*scale, False)

    def _make_cabinet(self, w, d, h):
        b = self._box
        base = min(91, h*.57)
        upper = max(base+20, h*.65)
        self._make_island(w, d, base)
        b(0, -d/2+1.5, base, w, 3, upper-base, "counter")
        b(0, -d*.21, upper, w, d*.58, h-upper, "trim")
        count = max(1, min(60, round(w/48)))
        for j in range(count):
            x = -w/2 + w*(j+.5)/count
            b(x, d*.08+1, upper, w/count-.6, 2, h-upper, "wood")
            b(x, d*.08+2.4, upper+4, min(21, w/count*.61), 1.2, .9, "brass")
        b(0, d*.015, upper-1, w-6, 3, 1, "opal")
        for x in (-w*.3, w*.3):
            self._lamp(x, 0, upper-7, 240, 145, False)

    def _make_island(self, w, d, h):
        b = self._box
        b(0, 0, 0, w-9, d-9, 8, "slate")
        b(0, -1, 8, w-3, d-5, h-11, "trim")
        b(0, 0, h-3, w, d, 3, "counter")
        n = max(1, min(60, round(w/62)))
        for j in range(n):
            x = w*(j+.5)/n-w/2
            for k in range(3):
                z = 8+k*(h-11)/3
                b(x, d/2-2.4, z, w/n-.7, 2.6, (h-11)/3-.6, "wood")
                b(x, d/2-.65, z+(h-11)/3-4, min(27, w/n*.52), 1.3, 1, "brass")

    def _make_fridge(self, w, d, h):
        b = self._box
        b(0, -2, 0, w, d-4, h, "darksteel")
        for i in (-1, 1):
            for z, end in ((2, h*.38), (h*.38+.7, h)):
                b(i*w*.25, d/2-3.5, z, w*.5-.8, 4, end-z, "metal")
            b(i*4, d/2-.6, h*.42, 1.6, 1.4, h*.31, "slate")

    def _make_sink(self, w, d, h):
        b = self._box
        b(0, 0, 0, w, d, 1.1, "metal")
        b(0, 1, 1.1, w-5, d-7, .2, "darksteel")
        b(0, 2, 1.3, 6, 6, .2, "slate", "Cylinder")
        top = max(h, 28)
        b(0, -d*.44, 1, 3, 3, top-1, "metal", "Cylinder")
        b(0, -d*.25, top-3, 3, d*.38, 3, "metal")
        b(0, -d*.07, top-7, 3, 3, 7, "metal", "Cylinder")

    def _make_cooktop(self, w, d, h):
        self._box(0, 0, 0, w, d, h, "coal")
        for i in (-1, 1):
            for j in (-1, 1):
                r = min(w*.34, d*.4) * (1 if i == j else .82)
                self._box(w*i*.24, d*j*.23, h, r, r, .16, "metal", "Cylinder")
                self._box(w*i*.24, d*j*.23, h+.16, r-1, r-1, .13, "coal", "Cylinder")

    def _make_table(self, w, d, h):
        b = self._box
        b(0, 0, h-4, w, d, 4, "wood")
        b(0, 0, h-8, w*.88, d*.83, 4, "trim")
        for x in (-.4*w, .4*w):
            for y in (-.37*d, .37*d):
                b(x, y, 0, 6.5, 6.5, h-8, "wood", "Cylinder")
        b(0, 0, h, 28, 28, 1.3, "brass", "Cylinder")
        b(0, 0, h+1.3, 11, 11, 13, "cream", "Sphere")
        b(0, 0, h+10, 5, 5, 6, "cream", "Cylinder")

    def _make_chair(self, w, d, h):
        b = self._box
        seat = .54*h
        for i in (-1, 1):
            for j in (-1, 1):
                b(w*.4*i, d*.4*j, 0, 3.6, 3.6, h*.93 if j < 0 else seat-3, "trim", "Cylinder")
        b(0, 0, seat-4, w, d-.8, 4, "wood")
        b(0, 2, seat, w-2, d-5, 4, "linen")
        b(0, -d*.43, h*.73, w, 5, h*.27, "wood")

    def _make_pendant(self, w, d, h):
        shade = min(h*.45, w*.31, 31)
        self._box(0, 0, h-4, 17, 17, 4, "brass", "Cylinder")
        self._box(0, 0, shade*.9, .94, .94, h-shade*.9, "slate", "Cylinder")
        self._box(0, 0, 0, w, d, shade, "opal", "Sphere")
        self._box(0, 0, shade*.93, 8, 8, 3, "brass", "Cylinder")
        self._lamp(0, 0, -7, 760, 248)

    def _make_door(self, w, d, h):
        self._box(0, 0, 0, w, d*.5, h, "wood")
        self._box(0, 0, h-3, w+6, d, 5, "trim")
        for i in (-1, 1):
            self._box(i*w/2, 0, 0, 4, d, h, "trim")
        self._box(-w*.34, d*.4, h*.48, 15, 3, 2, "brass")

    def _make_window(self, w, d, h):
        b = self._box
        for z in (0, h-4):
            b(0, 0, z, w, d, 4, "slate")
        for x in (-w/2+2, 0, w/2-2):
            b(x, 0, 4, 4, d, h-8, "slate")
        b(0, 2, -3.5, w+14, d+11, 3.5, "counter")
        if self.outdoor or self.industrial:
            return
        # Simple exterior diorama. Local -Y is outside, with an open sky above.
        rng = random.Random(114)
        b(0, -1450, -760, 7800, 12, 1580, "sky")
        for i in range(21):
            b((i-10)*154, -rng.randint(680, 1100), -510,
              rng.randint(104, 178), 115, rng.randint(424, 588), "distant")
        for i in range(15):
            b((i-7)*120, -rng.randint(362, 523), -143, 178, 180,
              rng.randint(150, 214), "leaf" if i % 2 else "shoot", "Sphere")

    def _make_plant(self, w, d, h):
        b = self._box
        r = min(w, d)
        b(0, 0, 0, r*.63, r*.63, h*.27, "pot", "Cylinder")
        b(0, 0, h*.22, r*.68, r*.68, h*.06, "pot", "Cylinder")
        b(0, 0, h*.28, 2.8, 2.8, h*.61, "trim", "Cylinder")
        for i in range(14):
            a = i*137.5
            b(w*.19*cos(radians(a)), d*.19*sin(radians(a)), h*(.35+.039*i),
              r*.66, r*.34, h*.14, "leaf" if i%2 else "shoot", "Sphere", a)

    def _make_sofa(self, w, d, h):
        b = self._box
        b(0, 0, 0, w*.93, d*.88, h*.19, "trim")
        b(0, 0, h*.16, w, d, h*.22, "moss")
        n = max(1, min(60, round(w/74)))
        for k in range(n):
            x = (.5 + k - n*.5)*w*.85/n
            b(x, d*.11, h*.38, w*.85/n-1.2, d*.77, h*.14, "linen")
            b(x, -d*.37, h*.38, w*.85/n-1.2, d*.26, h*.62, "moss")
        for side in (-1, 1):
            b(w*.462*side, 0, h*.38, w*.076, d, h*.35, "moss")
