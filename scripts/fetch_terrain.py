"""Fetch sampled WorldCover classes and Mapzen terrain tiles into a reusable build cache."""
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from urllib.request import urlopen
import argparse
import io
import json
import math
import time

import numpy as np
from osgeo import gdal
from PIL import Image

WEST, SOUTH, EAST, NORTH = 66, 12, 144, 57
SAMPLES = 32
ESA = "https://esa-worldcover.s3.eu-central-1.amazonaws.com"
DEM = "https://s3.amazonaws.com/elevation-tiles-prod/terrarium"
gdal.UseExceptions()
gdal.SetConfigOption("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
gdal.SetConfigOption("GDAL_HTTP_TIMEOUT", "30")

def load_bytes(url):
    with urlopen(url, timeout=30) as response:
        return response.read()

def retrieve(cache, name, kind):
    dest = cache / name
    if dest.exists():
        return
    for attempt in range(3):
        try:
            if kind == "cover":
                tile = name.split(".")[0]
                path = f"{ESA}/v200/2021/map/ESA_WorldCover_10m_2021_v200_{tile}_Map.tif"
                raster = gdal.Open("/vsicurl/" + path)
                band = raster.GetRasterBand(1)
                # Read the categorical overview closest to the national atlas resolution.
                overview = band.GetOverview(band.GetOverviewCount()-1)
                pixels = overview.ReadAsArray(buf_xsize=3*SAMPLES, buf_ysize=3*SAMPLES)
                image = Image.fromarray(pixels)
            else:
                _, x, y = name.removesuffix(".png").split("-")
                image = Image.open(io.BytesIO(load_bytes(f"{DEM}/5/{x}/{y}.png"))).convert("RGB")
            image.save(dest.with_suffix(".tmp"), format="PNG")
            dest.with_suffix(".tmp").replace(dest)
            return
        except Exception:
            if attempt == 2:
                raise
            time.sleep(attempt + 1)

def merc_y(lat):
    return (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2

def main(cache):
    cache.mkdir(parents=True, exist_ok=True)
    manifest = cache / "worldcover-index.json"
    if not manifest.exists():
        manifest.write_bytes(load_bytes(ESA + "/esa_worldcover_grid.geojson"))
    index = json.loads(manifest.read_bytes())
    available = {f["properties"]["ll_tile"] for f in index["features"]}
    tasks = []
    for lon in range(WEST, EAST, 3):
        for lat in range(SOUTH, NORTH, 3):
            tile = f"N{lat:02d}E{lon:03d}"
            if tile in available:
                tasks.append((tile+".png", "cover"))
    for x in range(int((WEST+180)/360*32), int((EAST+180)/360*32)+1):
        for y in range(int(merc_y(NORTH)*32), int(merc_y(SOUTH)*32)+1):
            tasks.append((f"dem-{x}-{y}.png", "dem"))
    with ThreadPoolExecutor(max_workers=4) as pool:
        pending = [pool.submit(retrieve, cache, *task) for task in sorted(tasks, key=lambda task: task[1] != "dem")]
        for count, done in enumerate(as_completed(pending),1):
            done.result()
            if count % 50 == 0 or count == len(tasks):
                print(f"Terrain inputs {count}/{len(tasks)}", flush=True)

if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("cache", type=Path)
    main(parser.parse_args().cache)
