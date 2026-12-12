"""Run with python -B Unreal/Tools/test_offline.py. No UE session is started."""
from pathlib import Path
import ast
import json
import math
import shutil
import subprocess
import sys
import tempfile
import unittest

from check_scene import ROOT, Interior
from twin_models import EXTRA_TYPES
from summarize import read_timings, stats, verify_map


def kitchen():
    path = ROOT.parent / "scenes" / "kitchen.json"
    if path.is_file():
        return json.loads(path.read_text(encoding="utf-8-sig"))
    # During development the planner can exist before its sample is exported.
    return json.loads(subprocess.check_output([
        "node", "--input-type=module", "-e",
        'import {createScene} from "./web/planner.mjs"; console.log(JSON.stringify(createScene()))'
    ], cwd=ROOT.parent))


class DesignTests(unittest.TestCase):
    @unittest.skipUnless(shutil.which("node") and (ROOT.parent / "web/worlds.mjs").exists(),
                         "Requires the local web scene generator")
    def test_exported_web_environments(self):
        data = json.loads(subprocess.check_output([
            "node", "--input-type=module", "-e",
            "import {generateSpace,ENVIRONMENT_LABELS} from './web/worlds.mjs';"
            "console.log(JSON.stringify(Object.keys(ENVIRONMENT_LABELS).filter(k=>k!=='kitchen')"
            ".map(k=>generateSpace(k))))"
        ], cwd=ROOT.parent))
        self.assertGreaterEqual(len(data), 9)
        for doc in data:
            with self.subTest(environment=doc['environment']):
                scene = Interior(doc)
                self.assertEqual(scene.outdoor, doc["openRoof"])
                self.assertTrue(all(p.finish in scene.palette for p in scene.pieces))
                self.assertTrue(all(all(math.isfinite(i) for i in (*p.xyz, *p.size, p.yaw, p.pitch, p.roll))
                                    for p in scene.pieces))
                walls = any(p.group.startswith("Architecture/Wall_") for p in scene.pieces)
                self.assertEqual(walls, not scene.outdoor)
                if scene.outdoor:
                    self.assertGreater(scene.eye[2], max(o["z"]+o["h"] for o in doc["objects"]))
                    self.assertTrue(any(p.group == "Terrain/Ground" for p in scene.pieces))
                else:
                    self.assertLess(scene.eye[2], scene.h)
                if scene.industrial:
                    self.assertTrue(any(p.group == "Lighting/LED" for p in scene.pieces))
                    self.assertGreaterEqual(len(scene.lamps), 4)

    def test_all_recipes_and_proxies(self):
        doc = kitchen()
        doc.update(environment="custom", openRoof=True)
        doc["objects"] = [
            dict(id=k, type=k, label=k, x=175, y=272, z=0, w=192, d=150, h=167,
                 rot=20, color="#eeCc99", assetId="sheen-chair")
            for k in sorted(EXTRA_TYPES - {"assembly"})
        ]
        scene = Interior(doc)
        for obj in doc["objects"]:
            self.assertTrue(any(p.group.endswith("_" + obj["type"]) for p in scene.pieces),obj["type"])
        self.assertEqual(len(scene.proxies), 1)
        self.assertTrue(scene.proxies[0]['group'].startswith('GLB_Proxy/'))
        self.assertTrue(any(p.pitch for p in scene.pieces))
        self.assertTrue(any(p.roll for p in scene.pieces))
        self.assertTrue(any(r[0]=="EECC99" for r in scene.palette.values()))

    def test_assembly_transform_and_validation(self):
        doc = kitchen()
        doc.update(environment="custom", openRoof=True)
        part = dict(shape="cylinder", x=.25, y=-.25, z=.1,
                    w=.2, d=.4, h=.3, rot=45, color="#ff6600")
        doc["objects"] = [dict(id="group",type="assembly", x=122,y=67,z=25,
                               w=200,d=100,h=80,rot=90,parts=[part])]
        scene = Interior(doc)
        marker = next(p for p in scene.pieces if p.group.startswith("Models/"))
        self.assertEqual(marker.shape,"Cylinder")
        self.assertEqual(marker.xyz,(147,117,45))
        self.assertEqual(marker.size,(40,40,24))
        self.assertEqual(marker.yaw,135)
        self.assertEqual(scene.palette[marker.finish][0],"FF6600")
        for key, val in (("shape", "../test"), ("x", .9), ("w", 0),
                         ("color", "red"), ("h", float("inf"))):
            a = dict(part)
            a[key] = val
            doc["objects"][0]["parts"] = [a]
            with self.assertRaises(ValueError):
                Interior(doc)

    def test_boot_files(self):
        config = json.loads((ROOT / "DigitalTwin.uproject").read_text(encoding="utf-8-sig"))
        self.assertEqual({p["Name"] for p in config["Plugins"] if p["Enabled"]},
                         {"PythonScriptPlugin", "EditorScriptingUtilities"})
        ast.parse((ROOT / "Content/Python/build_interior.py").read_text(encoding="utf-8-sig"))

    def test_default(self):
        scene = Interior(kitchen())
        self.assertGreater(len(scene.pieces), 100)
        self.assertEqual(len(scene.lamps), 7)
        self.assertEqual(scene.pieces, Interior(kitchen()).pieces)
        self.assertLess(scene.eye[2], scene.h-35)
        self.assertLess(scene.eye[1], scene.d-35)
        self.assertGreater(scene.eye[1], scene.d*.5)
        self.assertLess(scene.yaw, 0.)
        for piece in scene.pieces:
            self.assertIn(piece.shape, ("Cube", "Cylinder", "Sphere"))
            self.assertIn(piece.finish, scene.palette)
            self.assertTrue(all(math.isfinite(x) for x in piece.xyz))
            self.assertGreater(min(piece.size), 0)

    def test_openings(self):
        scene = Interior(kitchen())
        wall = [p for p in scene.pieces if p.group == "Architecture/Wall_2" and p.finish == "plaster"]
        window = next(o for o in scene.objects if o["type"] == "window")
        y = window["y"]
        def inside(point):
            return any(abs(p.xyz[1]-y) < p.size[0]/2 and abs(p.xyz[2]-point)<p.size[2]/2
                       for p in wall)
        self.assertTrue(inside(window["z"]/2))
        self.assertFalse(inside(window["z"]+window["h"]/2))
        self.assertTrue(inside(scene.h-2))

    def test_rotated_island_and_sofa(self):
        doc = kitchen()
        doc["objects"] = [
            dict(id="island", type="island", label="Island", x=235, y=205, z=0, w=210, d=74, h=91, rot=90),
            dict(id="sofa", type="sofa", label="Sofa", x=50, y=200, z=0, w=190, d=90, h=83, rot=270),
        ]
        doc["style"] = dict(wood="white",floor="stone",light="night")
        scene = Interior(doc)
        slab = next(p for p in scene.pieces if p.group.endswith("Island") and p.finish == "counter")
        self.assertEqual(slab.xyz, (235, 205, 89.5))
        self.assertEqual(slab.yaw, 90)
        self.assertTrue(any(p.group.endswith("Sofa") for p in scene.pieces))
        self.assertTrue(any(p.finish == "tile" for p in scene.pieces))

    def test_validate_before_build(self):
        scene = kitchen()
        scene["objects"][0]["w"] = float("nan")
        with self.assertRaises(ValueError):
            Interior(scene)
        scene = kitchen()
        scene["objects"][0]["type"] = "__dict__"
        with self.assertRaises(ValueError):
            Interior(scene)


class CaptureTests(unittest.TestCase):
    def test_synthetic_data_only(self):
        with tempfile.TemporaryDirectory(dir=ROOT / "Tools") as folder:
            path = Path(folder) / "example.csv"
            for text in ("FrameTime,GPU\n999,2\n8,2\n12,3\nFrameTime,GPU\n[Platform],Windows\n",
                         "1,999\n2,8\n3,12\nFrame,FrameTime\n[HasHeaderRowAtEnd],1\n"):
                path.write_text(text, encoding="utf-8-sig")
                results = stats(read_timings(path), 1, 2)
                self.assertEqual(results["averageFPS"], 100)
                self.assertEqual(results["onePercentLowFPS"], 83.33)
                self.assertEqual(results["p99FrameMs"], 12.)
            path.write_text("FPS,GameThread\n1,1", encoding="utf-8")
            with self.assertRaises(ValueError):
                read_timings(path)

    def test_invalid(self):
        for data in ([0,1], [1], [float("nan"),1], [10,-3]):
            with self.assertRaises(ValueError):
                stats(data, 0, 2)

    def test_map_log(self):
        with tempfile.TemporaryDirectory(dir=ROOT / "Tools") as folder:
            path = Path(folder) / "example.log"
            key = "/Game/DigitalTwin/Room_abc123"
            path.write_text("LogWorld: Bringing World " + key + ".Room_abc123 up for play\n"
                            "Log: Resizing viewport to 1920x1080\n", encoding="utf-8")
            self.assertEqual(verify_map(path,key), ["1920x1080"])
            with self.assertRaises(ValueError):
                verify_map(path, key + "_2")
            path.write_text("LogInit: Command Line: " + key, encoding="utf-8")
            with self.assertRaises(ValueError):
                verify_map(path,key)


if __name__ == "__main__":
    unittest.main(verbosity=2)
