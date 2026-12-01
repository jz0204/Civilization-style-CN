"""Build city-scale WorldCover tiles for the atlas extent and sample every city hex."""
import argparse
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import json
import math
import time

import numpy as np
from osgeo import gdal
from PIL import Image, ImageDraw

from build_shanghai_cover import CODES, DATA

SIZE = 562  # Size of the supplied coarsest overview in each 3-degree WorldCover tile.
STEP = 3 / SIZE
URL = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{}_Map.tif"
OFFSETS = [(0,0),(.12,-.38),(-.39,-.13),(.39,.13),(-.12,.42)]


def read(name):
    return json.loads((DATA / (name+".json")).read_text())


def mask_tiles():
    geometry = read("cartography")["focus"]
    tiles = {}
    for polygon in geometry:
        ring = polygon[0]
        xs, ys = zip(*ring)
        for west in range(math.floor(min(xs)/3)*3, math.floor(max(xs)/3)*3+1, 3):
            for south in range(math.floor(min(ys)/3)*3, math.floor(max(ys)/3)*3+1, 3):
                mask = Image.new("1",(SIZE,SIZE))
                draw = ImageDraw.Draw(mask)
                for i, coords in enumerate(polygon):
                    draw.polygon([((x-west)/STEP,(south+3-y)/STEP) for x,y in coords],fill=int(i==0))
                if mask.getbbox():
                    key = west,south
                    if key in tiles:
                        tiles[key].paste(1,mask=mask)
                    else:
                        tiles[key] = mask
    return tiles


def fetch(key, cache):
    west,south = key
    tile = f"N{south:02d}E{west:03d}"
    path = cache / (tile+".png")
    if path.exists():
        return np.array(Image.open(path))
    for attempt in range(3):
        try:
            raster = gdal.Open("/vsicurl/"+URL.format(tile))
            band = raster.GetRasterBand(1)
            overview = band.GetOverview(band.GetOverviewCount()-1)
            pixels = overview.ReadAsArray(buf_xsize=SIZE,buf_ysize=SIZE)
            if not set(np.unique(pixels)) <= set(CODES) | {0}:
                raise ValueError(f"Unexpected WorldCover class in {tile}")
            tmp = path.with_suffix(".tmp")
            Image.fromarray(pixels).save(tmp,format="PNG")
            tmp.replace(path)
            return pixels
        except RuntimeError:
            if attempt==2:
                raise
            time.sleep(attempt+1)


def main(cache):
    gdal.UseExceptions()
    gdal.SetConfigOption("GDAL_DISABLE_READDIR_ON_OPEN","EMPTY_DIR")
    gdal.SetConfigOption("GDAL_HTTP_TIMEOUT","35")
    cache.mkdir(parents=True,exist_ok=True)
    folder = DATA/"city-cover"
    folder.mkdir(exist_ok=True)
    masks = mask_tiles()
    keys = sorted(masks)
    source = {}
    listed = []
    codes = [0,*CODES]
    lut = np.zeros(256,dtype=np.uint8)
    lut[codes] = np.arange(len(codes))
    palette = [0]*768
    for i,code in enumerate(codes[1:],1):
        palette[3*i:3*i+3] = bytes.fromhex(CODES[code][1][1:])
    with ThreadPoolExecutor(max_workers=6) as pool:
        jobs = {key:pool.submit(fetch,key,cache) for key in keys}
        for key,job in jobs.items():
            pixels=job.result()
            source[key]=pixels
            clipped=np.where(np.asarray(masks[key]),lut[pixels],0).astype(np.uint8)
            if not clipped.any():
                continue
            image=Image.fromarray(clipped,mode="P")
            image.putpalette(palette)
            west,south=key
            image.save(folder/f"{west}-{south}.png",bits=4,transparency=0,optimize=True)
            listed.append(key)
    grid = read("grid")
    shapes = read("city-hexes")
    radius=shapes["radius"]
    aspect=grid["aspect"]
    cells={}

    def value(col,row):
        lon,lat=(col+.5)*STEP,(row+.5)*STEP
        west,south=3*math.floor(lon/3),3*math.floor(lat/3)
        tile=source.get((west,south))
        if tile is None:
            return 0
        return int(tile[SIZE-1-row%SIZE,col%SIZE])

    for group in shapes["cities"].values():
        for q,r,_ in group:
            key=f"{q},{r}"
            if key in cells:
                continue
            lon=grid["bounds"][0]+math.sqrt(3)*radius*(q+r/2)/aspect
            lat=grid["bounds"][3]-1.5*radius*r
            counts={}
            for col in range(math.floor((lon-radius/aspect)/STEP),math.ceil((lon+radius/aspect)/STEP)):
                rx=abs(((col+.5)*STEP-lon)*aspect)
                for row in range(math.floor((lat-radius)/STEP),math.ceil((lat+radius)/STEP)):
                    ry=abs((row+.5)*STEP-lat)
                    if rx<=math.sqrt(3)*radius/2 and ry+rx/math.sqrt(3)<=radius:
                        code=value(col,row)
                        if code:
                            counts[code]=counts.get(code,0)+1
            buildings=[int(value(math.floor((lon+dx*radius/aspect)/STEP),math.floor((lat-dy*radius)/STEP))==50)
                       for dx,dy in OFFSETS]
            if counts:
                cells[key]={"samples":counts,"buildings":buildings}
    out={"tiles":listed,"classes":CODES,"cells":cells}
    (DATA/"national-land-cover.json").write_text(json.dumps(out,separators=(",",":"))+"\n")
    print(len(listed),"land-cover tiles and",len(cells),"measured city hexes",flush=True)


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache",type=Path)
    main(parser.parse_args().cache)
