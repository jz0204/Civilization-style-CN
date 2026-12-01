# Shanhe Atlas · 山河

An interactive, Civilization-style atlas of China built from geographic data. Its 26 map themes cover terrain, climate, crops, settlements, railways, electricity, culture, innovation, and the regional economy. Search a place in English or Chinese, inspect a cell, or open **Compare places** for a side-by-side profile.

## Run the atlas

From the repository root, install the JavaScript bundler and start the server. The browser receives the code, datasets, illustrations, and fonts in the page itself, including when an embedded preview restricts additional requests.

```sh
npm ci
npm start
```

Open `http://localhost:3000/`. The `/gazetteer/` route lists 2,123 settlements, 61 World Heritage properties, 4,235 power stations, 59 passenger rail stations, and the Five Great Mountains. The `/sources/` route gives definitions, source dates, credits, and links.

The three sections share the same running map. Returning from the Gazetteer or Sources restores your zoom, selected place, open railway route, and layer switches. Gazetteer searches and result pages have their own links. For example, `/gazetteer/?category=stations&q=Beijing` opens the stations matching Beijing.

**Landmark cities** takes you to Lhasa, Chengdu, Xi’an, Beijing, or Shanghai and opens its illustrated dossier. In **Passenger rail atlas**, choose **Trace corridor** or **Trace connection** to follow the selected stations in order. The marker follows the schematic route and its speed is illustrative. You can pause and resume it. With reduced motion enabled, the camera moves immediately and the station list provides step-by-step navigation.

Choose **Share map view** below the zoom controls to copy the current center, zoom, active layers, pin style, selection, and railway itinerary. The offline edition provides a bookmark you can append to a copy of the HTML file.

```sh
npm run build
npm run portable
```

The static site is written to `dist/`. The second command writes `dist/Shanhe-Atlas.html`. Download and open that single file in a modern browser to use the map offline. To choose a different output path, run `npm run portable -- /path/to/atlas.html`. A rendered terrain map is included in the initial page for readers with scripting disabled.

With Python Playwright, Chromium, and the server running, `python3 tests/preview_startup.py --portable dist/Shanhe-Atlas.html` checks both editions inside a sandboxed frame with every additional asset request blocked. It also pauses the HTML response after the map code, exercises the map, and then releases the optional media used by the population layer.

## Geographic scales

| Scale | Measures |
| --- | --- |
| Population cell | Residents per square kilometre in 2020 at 0.05° spacing, about 5.6 km north to south. Zoom up to 12× and select a cell to inspect it. |
| City footprint | Click a city to zoom into a connected group of hexes. GeoNames population sets its size, from 3 to 52 cells in this edition. Growth favors nearby land with higher WorldPop density. Each cell shows its center coordinates, the 2020 density sample, and any other gazetteer places mapped inside. Building illustrations and modeled footprints are schematic. Related city and district records can overlap. Share a selected hex or use Escape to return to the previous map view. |
| National hex grid | Elevation, land cover, annual temperature and precipitation, modeled rice/wheat/maize production, population, mapped rail length, heritage sites, and power capacity or leading fuel. The 5,494-cell source grid extends beyond the national outline. Theme colors, terrain art, railways and selectable ground are clipped to the Natural Earth 1:10 million China and Macao outlines and the Hong Kong Lands Department land geometry. Neighboring land and sea remain neutral. Border hex values retain the source cell’s full footprint. Each spans roughly 89 km at the standard parallel. |
| Province | Regional GDP, per-capita GDP, secondary and tertiary shares, domestic invention patent grants, and state-owned museum institutions. The 2024 yearbook tables cover 31 mainland provincial-level areas. |
| Named place | Coordinates and catalogue attributes from GeoNames, UNESCO, or WRI. Each record identifies the surrounding hex and province separately. |

WorldClim values are averages for 1970–2000. Estimates for crops and gridded population describe 2020. WRI lists historical installed capacity. “No record” identifies missing source coverage. A reported zero remains a numeric observation.

## Shanghai city sites and land cover

Open Shanghai and select **Explore city sites** to frame ten places serving the city, including Pudong and Hongqiao airports, Yangshan Deep-Water Port, rail stations, parks, a museum, a university and Lujiazui. Choose a marker or directory entry to fly to its geographic coordinates. Airport codes also work in Search. Individual sites can be bookmarked, for example `/?place=cities:1796236&cityview=1&site=pvg`. The hand-drawn miniatures are schematic. Yangshan is offshore in Zhejiang and remains at its real location.

Shanghai’s ground colors and hex composition use ESA WorldCover 2021 v200. Each display pixel represents the most frequent class among 20 × 20 native pixels. Hex percentages are shares of classified display pixels whose centers fall inside the hex. Building illustrations use actual built-up samples and the separate WorldPop density estimate. To rebuild, run `/usr/bin/python3 scripts/build_shanghai_cover.py /path/to/ESA_WorldCover_10m_2021_v200_N30E120_Map.tif`. Other city views continue to show their population-density footprints. [WorldCover dataset](https://doi.org/10.5281/zenodo.7254221) · [Source tile](https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_N30E120_Map.tif) · [Airport data](https://ourairports.com/data/)

## Landmarks and passenger rail

The illustrated map features 28 named urban landmarks. Other regional seats use four architectural motifs, and smaller settlements use name seals. Open the book beside **City pins** to browse and locate all 28 landmarks or read the symbol key. Use **City pins** for a map-wide style or **View city details** to set a local override. The Five Great Mountains, cultural and natural World Heritage sites, and each primary power fuel have distinct symbols.

**Passenger rail atlas** opens nine color-coded corridors and 59 named stations. Choose a corridor, step through its selected stops, or change lines at one of eight shared stations. **Find a connection** ranks itineraries by same-station transfers and then by selected stops. The colored links are schematic and the dashed tracks are generalized Natural Earth linework. Schedules, fares, and travel times require an operator timetable.

The Hong Kong shoreline includes reclaimed land at West Kowloon. Contains data from the iB5000 Digital Topographic Map, Lands Department, Government of the Hong Kong SAR, obtained from the CSDI Portal. Modified by aknopla and generalized here. The Government and relevant organisations retain intellectual property rights in the source data. [Hong Kong land geometry](https://github.com/aknopla/hk-terrestrial-geojson/tree/edac2ad82e9465ff80ff4b81edb793c9a98a4439) · [CSDI Portal terms](https://portal.csdi.gov.hk/csdi-webpage/doc/TNC)

The route sequences and station identifiers live in `data/journeys.json`. Station and mountain coordinates use Wikidata P625. Each corridor links to its published station list on the Sources page. The references for Hong Kong service and the traditional mountain group are available from [MTR High Speed Rail](https://www.highspeed.mtr.com.hk/en/trip-planner/route.html) and [Five Great Mountains](https://en.wikipedia.org/wiki/Sacred_Mountains_of_China).

Map URLs can preserve a corridor and its selected station, such as `/?rail=jinghu&stop=xuzhou-east`, or a connection, such as `/?rail=planner&from=xian-north&to=hong-kong-west-kowloon`. In the single-file edition these routes follow `#/atlas`. Run `npm test` to check network integrity and transfers.

## Rebuild the geographic data

The browser reads the processed assets in `data/`. To rebuild them, use Python 3 with GDAL/OGR, NumPy, SciPy, and Pillow. In the cloud environment these libraries are available through `/usr/bin/python3`.

1. Run `/usr/bin/python3 scripts/build_atlas.py /path/to/cache`. It caches source catalogues, vector archives, ESA WorldCover overviews, and Mapzen Terrain Tiles. Rebuilds reuse existing inputs.
2. Save the five thematic inputs below under the indicated filenames in the same cache directory. Keep the source archives zipped.
3. Run `/usr/bin/python3 scripts/build_themes.py /path/to/cache`, then run `/usr/bin/python3 scripts/build_city_hexes.py` to regenerate city footprints from the bundled sources. Rebuild the site or the portable edition.

| Cache filename | Input |
| --- | --- |
| `worldclim.zip` | WorldClim 2.1, 10-arc-minute bioclimatic variables. The atlas reads BIO1 and BIO12. [Download](https://geodata.ucdavis.edu/climate/worldclim/2_1/base/wc2.1_10m_bio.zip) |
| `crops.zip` | IFPRI MapSPAM 2020 v2.2, **Production → GeoTIFF**, `spam2020V2r2_global_production.geotiff.zip`. [Publisher's downloads](https://www.mapspam.info/data/) · [Dataset record](https://doi.org/10.7910/DVN/SWPENT) |
| `population.tif` | WorldPop China 2020, 1 km aggregated counts from the unconstrained series without the UN adjustment. [Download](https://data.worldpop.org/GIS/Population/Global_2000_2020_1km/2020/CHN/chn_ppp_2020_1km_Aggregated.tif) |
| `railways.zip` | Natural Earth 1:10 million railroad alignments. [Download](https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_railroads.zip) |
| `provinces.zip` | Natural Earth 1:50 million first-level administrative polygons. [Download](https://naturalearth.s3.amazonaws.com/50m_cultural/ne_50m_admin_1_states_provinces.zip) |

The digitized provincial series is in `scripts/provincial-2024.csv`. The build checks the row count and reconciles patent and museum totals with the published tables. [GDP, Table 3-9](https://www.stats.gov.cn/sj/ndsj/2025/html/E03-09.jpg) · [Patents, Table 20-20](https://www.stats.gov.cn/sj/ndsj/2025/html/E20-20.jpg) · [Museums, Table 23-28](https://www.stats.gov.cn/sj/ndsj/2025/html/E23-28.jpg)

The pipeline reads raster strips and sums crop and population counts into the hex containing each source pixel's center. Climate means use latitude-weighted areas. The fine population raster combines 6 × 6 source cells and divides by their valid area. Railway length is measured along the generalized source alignments.

## Rendering performance

The first part of the HTML response contains the interactive terrain map. Four city illustrations and the fine population raster arrive later in the same response. The map sizes its terrain bitmap to the displayed scale and reuses geographic and label indexes while panning. The 28 landmark illustrations share one sprite sheet. The Node server negotiates Brotli or gzip compression and revalidates cached responses with ETags.

With a running server, Python Playwright, and Chromium installed, run the fixed pan benchmark below. It measures JavaScript draw-call time for 60 samples after five warm-up frames at 1280 × 720, DPR 1, and 2.2× zoom in the power theme. GPU presentation and network loading are outside that timing.

```sh
python3 scripts/benchmark_pan.py --chromium /usr/bin/chromium
```

`python3 scripts/benchmark_navigation.py` measures first map readiness, the landmark gallery, and a round trip through all three sections. By default it reports the median of five fresh browser contexts at 20 Mbps and 40 ms simulated latency.

The following Chromium measurements used the same cloud computer and alternated the two versions. Navigation timings are medians of five sessions. The pan result is the median of three 60-frame runs.

| Operation | Original atlas (`7298a2f`) | Optimized atlas |
| --- | ---: | ---: |
| First interactive map | 2,071 ms | 1,363 ms |
| Open the landmark gallery | 386 ms | 240 ms |
| Open the Gazetteer | 1,404 ms | 97 ms |
| Open Sources | 1,421 ms | 75 ms |
| Return to the map | 954 ms | 96 ms |
| Pan draw time, 95th percentile | 9.5 ms | 6.4 ms |
