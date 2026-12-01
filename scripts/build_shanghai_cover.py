"""Build the Shanghai city-view raster from ESA WorldCover 2021 tile N30E120."""
import argparse
import json
import math
from pathlib import Path

import numpy as np
from osgeo import gdal
from PIL import Image

DATA = Path(__file__).resolve().parents[1] / "data"
BOUNDS = [120.05, 30.00, 122.75, 32.05]
CODES = {10: ("Tree cover", "#7c996d"), 20: ("Shrubland", "#a1aa7e"),
         30: ("Grassland", "#b3bc83"), 40: ("Cropland", "#c4b576"),
         50: ("Built-up", "#c9a784"), 60: ("Bare ground", "#ccbea3"),
         70: ("Snow or ice", "#e4e6d7"), 80: ("Water", "#81afb5"),
         90: ("Wetland", "#91ad94"), 95: ("Mangroves", "#799a87"),
         100: ("Moss or lichen", "#b2b399")}


def main(tile):
    west, south, east, north = BOUNDS
    gdal.UseExceptions()
    ds = gdal.Open(str(tile))
    # Modal 20 × 20 native pixels per display pixel, keeping categorical classes.
    cropped = gdal.Translate("", ds, format="MEM", projWin=[west, north, east, south],
                             width=round((east-west)*600), height=round((north-south)*600), resampleAlg="mode",
                             overviewLevel="NONE")
    pixels = cropped.ReadAsArray()
    height, width = pixels.shape
    assert set(np.unique(pixels)) <= set(CODES) | {0}
    # Feather the outer four kilometres into the national basemap when viewing a wide extent.
    edge_x = np.minimum(np.arange(width), np.arange(width-1,-1,-1))
    edge_y = np.minimum(np.arange(height), np.arange(height-1,-1,-1))
    fade = np.minimum(np.minimum(edge_x,edge_y[:,None])//2,15).astype(np.uint8)
    picture = np.zeros_like(pixels)
    palette, opacity = [0]*768, bytearray(256)
    for group, (code, (_, color)) in enumerate(CODES.items(),start=1):
        mask = pixels==code
        picture[mask] = group*16 + fade[mask]
        for level in range(16):
            index = group*16+level
            palette[index*3:index*3+3] = bytes.fromhex(color[1:])
            opacity[index] = 17*level
    image = Image.fromarray(picture, mode="P")
    image.putpalette(palette)
    image.save(DATA / "shanghai-land-cover.png",transparency=bytes(opacity),optimize=True)

    grid = json.loads((DATA / "grid.json").read_text())
    shapes = json.loads((DATA / "city-hexes.json").read_text())
    radius, aspect = shapes["radius"], grid["aspect"]
    dx, dy = (east-west)/width, (north-south)/height
    cells = {}
    for q, r, _ in shapes["cities"]["1796236"]:
        lon = grid["bounds"][0] + math.sqrt(3)*radius*(q+r/2)/aspect
        lat = grid["bounds"][3] - 1.5*radius*r
        x = np.arange(math.floor((lon-radius/aspect-west)/dx), math.ceil((lon+radius/aspect-west)/dx))
        y = np.arange(math.floor((north-lat-radius)/dy), math.ceil((north-lat+radius)/dy))
        rx = np.abs((west+(x+.5)*dx-lon)*aspect)
        ry = np.abs((north-(y+.5)*dy-lat)[:, None])
        inside = (rx<=math.sqrt(3)*radius/2) & (ry+rx/math.sqrt(3)<=radius)
        codes, counts = np.unique(pixels[np.ix_(y,x)][inside], return_counts=True)
        masks = []
        for ox, oy in [(0,0),(.12,-.38),(-.39,-.13),(.39,.13),(-.12,.42)]:
            px, py = int((lon+ox*radius/aspect-west)/dx), int((north-lat+oy*radius)/dy)
            masks.append(int(pixels[py,px]==50))
        cells[f"{q},{r}"] = {"samples":{int(c):int(n) for c,n in zip(codes,counts) if c},
                               "buildings":masks}
    metadata = {"bounds":BOUNDS, "image":"data/shanghai-land-cover.png",
                "classes":CODES, "cells":cells}
    (DATA/"shanghai-land-cover.json").write_text(json.dumps(metadata,separators=(",",":"))+"\n")


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("tile",type=Path)
    main(parser.parse_args().tile)
