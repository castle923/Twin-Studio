"""Read real-time UE CSV profiler output. Never convert simulation time to FPS."""
import argparse
import csv
import json
import math
from pathlib import Path
import re
import statistics


def _column(row):
    for i, col in enumerate(row):
        if col.strip().lower().replace(" ", "") in ("frametime", "frametime(ms)", "frametime[ms]"):
            return i
    return None


def read_timings(path):
    # Some versions rewrite their last header or set [HasHeaderRowAtEnd].
    # Find its column first and stream values in a second pass to bound memory.
    with Path(path).open(encoding="utf-8-sig", newline="") as f:
        index = None
        for row in csv.reader(f):
            if not row or row[0].startswith("["):
                continue
            col = _column(row)
            if col is not None:
                index = col
                break
        if index is None:
            raise ValueError("Missing UE FrameTime column")
        f.seek(0)
        values = []
        for row in csv.reader(f):
            if not row or row[0].startswith(("[", "#")):
                continue
            if len(row) > index and _column([row[index]]) is not None:
                continue
            try:
                values.append(float(row[index]))
            except (ValueError, IndexError):
                raise ValueError(f"Invalid FrameTime row at frame {len(values)+1}")
    return values


def stats(values, warmup, frames):
    if frames < 1 or warmup < 0 or len(values) < warmup+frames:
        raise ValueError(f"Incomplete run. Captured {len(values)}, expected at least {warmup+frames}.")
    timings = values[warmup:warmup+frames]
    if not all(math.isfinite(t) and t > 0 for t in timings):
        raise ValueError("Invalid or zero frametimes in measured interval")
    ordered = sorted(timings)
    def percentile(p):
        return round(ordered[math.ceil(p*frames)-1], 3)
    slowest = ordered[-math.ceil(.01*frames):]
    return {
        "capturedFrames": len(values), "warmupExcluded": warmup, "measuredFrames": frames,
        "durationSeconds": round(sum(timings)/1000, 3),
        "averageFPS": round(1000/statistics.mean(timings), 2),
        "onePercentLowFPS": round(1000/statistics.mean(slowest), 2),
        "medianFrameMs": round(statistics.median(timings), 3),
        "p95FrameMs": percentile(.95), "p99FrameMs": percentile(.99),
    }


def verify_map(log, level):
    data = Path(log).read_text(encoding="utf-8-sig", errors="replace")
    map_loads = [line for line in data.splitlines()
                 if re.search(r"Bringing World |LoadMap\(|Load map: |Load took ", line, re.I)]
    if not any(re.search(re.escape(level) + r"(?:[.?\s)]|$)", row) for row in map_loads):
        raise ValueError("No log confirmation for requested map " + level)
    if re.search(r"Failed to load package|Failed to enter|Travel Failure|TravelFailure:", data, re.I):
        if any(level in row and re.search(r"Failed to load|Failed to enter|Travel.?Failure", row, re.I)
               for row in data.splitlines()):
            raise ValueError("Level failed to load. Check engine log.")
    sizes = re.findall(r"(?:Reallocating scene render targets to support|Resizing viewport to|Setting screen resolution to|ResizeViewport).*?(\d{3,5})\s*[xX]\s*(\d{3,5})", data, re.I)
    return ["x".join(dims) for dims in sizes[-5:]]


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("csv_path", type=Path)
    parser.add_argument("--warmup", type=int, required=True)
    parser.add_argument("--frames", type=int, required=True)
    parser.add_argument("--quality", choices=["High", "Epic"], required=True)
    parser.add_argument("--map", required=True)
    parser.add_argument("--log", type=Path, required=True)
    args = parser.parse_args()
    detected = verify_map(args.log, args.map)
    result = stats(read_timings(args.csv_path), args.warmup, args.frames)
    result.update({"source": str(args.csv_path), "log": str(args.log),
                   "map": args.map, "mode": "UE standalone game, fixed spawn",
                   "requestedQuality": args.quality, "requestedResolution": "1920x1080",
                   "requestedScreenPercentage": 100, "loggedViewportOrTargetSizes": detected})
    text = json.dumps(result, indent=2, ensure_ascii=False)
    out = args.csv_path.with_suffix(".summary.json")
    with out.open("x", encoding="utf-8") as f:
        f.write(text + "\n")
    print(text)
    print("Report:", out)


if __name__ == "__main__":
    main()
