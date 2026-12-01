"""Generate connected, population-scaled city footprints from the bundled atlas data."""
import json
import math
from functools import lru_cache
from pathlib import Path

from PIL import Image, ImageChops, ImageDraw

DATA = Path(__file__).resolve().parents[1] / "data"
RADIUS = 0.021
SPACING = math.sqrt(3) * RADIUS
DIRECTIONS = [(1, 0), (0, 1), (-1, 1), (-1, 0), (0, -1), (1, -1)]
MASK_RESOLUTION = 100


def read(name):
    return json.loads((DATA / (name + ".json")).read_text())


def make_sampler(grid):
    west, south, east, north = grid["bounds"]
    size = (math.ceil((east - west) * MASK_RESOLUTION) + 1,
            math.ceil((north - south) * MASK_RESOLUTION) + 1)

    def polygon_mask(polygons):
        mask = Image.new("1", size)
        pen = ImageDraw.Draw(mask)
        for polygon in polygons:
            for i, ring in enumerate(polygon):
                points = [((x - west) * MASK_RESOLUTION, (north - y) * MASK_RESOLUTION) for x, y in ring]
                pen.polygon(points, fill=int(i == 0))
        return mask

    geometry = read("cartography")
    land = ImageChops.logical_and(polygon_mask(geometry["focus"]), ImageChops.invert(polygon_mask(geometry["lakes"])))
    density = read("profiles")["density"]
    raster = Image.open(DATA / "population-detail.png").convert("RGB")

    @lru_cache(None)
    def sample(cell):
        q, r = cell
        lon = west + SPACING * (q + r / 2) / grid["aspect"]
        lat = north - 1.5 * RADIUS * r
        px, py = round((lon - west) * MASK_RESOLUTION), round((north - lat) * MASK_RESOLUTION)
        on_land = 0 <= px < land.width and 0 <= py < land.height and land.getpixel((px, py))
        x = math.floor((lon - density["west"]) / density["dx"])
        y = math.floor((density["north"] - lat) / density["dy"])
        value = None
        if 0 <= x < raster.width and 0 <= y < raster.height:
            red, green, blue = raster.getpixel((x, y))
            raw = (red << 16) + (green << 8) + blue
            if raw:
                value = raw - 1
        return on_land, value

    return sample


def neighbors(cell):
    q, r = cell
    return {(q + dq, r + dr) for dq, dr in DIRECTIONS}


def distance_squared(q, r):
    return q*q + q*r + r*r


def footprint(city, grid, sample):
    west, _, _, north = grid["bounds"]
    row = (north - city["lat"]) / (1.5 * RADIUS)
    col = (city["lon"] - west) * grid["aspect"] / SPACING - row / 2
    ring = {(round(col), round(row))}
    seen = set()
    while not (land := [c for c in ring if sample(c)[0]]):
        seen.update(ring)
        ring = set.union(*(neighbors(c) for c in ring)) - seen
        if len(seen) > 5000:
            raise ValueError("No land near " + city["name"])
    seed = min(land, key=lambda c: (distance_squared(c[0] - col, c[1] - row), c))

    def score(cell):
        distance = distance_squared(cell[0] - seed[0], cell[1] - seed[1])
        density = sample(cell)[1] or 0
        return math.log1p(density) - 0.65 * distance, cell

    budget = min(52, 2 + round(50 * (max(0, city["pop"]) / 25_000_000) ** 0.56))
    cells, occupied, frontier = [seed], {seed}, neighbors(seed)
    while len(cells) < budget:
        candidates = [c for c in frontier if sample(c)[0]]
        if not candidates:
            break
        cell = max(candidates, key=score)
        cells.append(cell)
        occupied.add(cell)
        frontier.discard(cell)
        frontier.update(neighbors(cell) - occupied)
    return [[q, r, sample((q, r))[1]] for q, r in cells]


def main():
    grid = read("grid")
    sample = make_sampler(grid)
    # GeoNames includes districts within metros. Each record gets an independent footprint.
    cities = sorted(read("places")["cities"], key=lambda p: (-p["pop"], p["id"]))
    rows = {city["id"]: footprint(city, grid, sample) for city in cities}
    output = json.dumps({"radius": RADIUS, "cities": rows}, separators=(",", ":"))
    (DATA / "city-hexes.json").write_text(output + "\n")
    sizes = [len(cells) for cells in rows.values()]
    print(f"{len(rows)} cities, {min(sizes)} to {max(sizes)} hexes per city")


if __name__ == "__main__":
    main()
