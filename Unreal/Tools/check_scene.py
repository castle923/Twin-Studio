"""Validate a source scene without starting the Unreal Editor."""
import argparse
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "Content" / "Python"))
from layout import Interior


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("path", type=Path, nargs="?", default=ROOT.parent / "scenes/kitchen.json")
    path = parser.parse_args().path
    design = Interior(json.loads(path.read_text(encoding="utf-8-sig")))
    report = {
        "mode": "layout_only_no_unreal_runtime",
        "environment": design.environment,
        "openRoof": design.outdoor,
        "proxyGroups": [p["group"] for p in design.proxies],
        "room_cm": [design.w, design.d, design.h],
        "objects": len(design.objects),
        "meshes": len(design.pieces),
        "pointLights": len(design.lamps),
        "playerEyeCm": [round(v, 1) for v in design.eye],
        "yaw": round(design.yaw, 2),
        "pitch": design.pitch,
    }
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
