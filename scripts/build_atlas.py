"""Package public geographic data for the offline atlas. Run with system Python + GDAL."""
import argparse
import csv
import io
import json
import math
import re
import zipfile
from pathlib import Path
from urllib.request import urlopen
import xml.etree.ElementTree as ET

import numpy as np
from osgeo import gdal, ogr, osr
from PIL import Image
from scipy.ndimage import gaussian_filter, distance_transform_edt
from fetch_terrain import WEST, SOUTH, EAST, NORTH, SAMPLES, main as fetch_tiles

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "data"
SOURCES = {
    "land": "https://naturalearth.s3.amazonaws.com/50m_physical/ne_50m_land.zip",
    "lakes": "https://naturalearth.s3.amazonaws.com/50m_physical/ne_50m_lakes.zip",
    "rivers": "https://naturalearth.s3.amazonaws.com/50m_physical/ne_50m_rivers_lake_centerlines.zip",
    "border": "https://naturalearth.s3.amazonaws.com/50m_cultural/ne_50m_admin_0_countries.zip",
    "country-detail.zip": "https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_0_countries.zip",
    "hongkong-land.geojson": "https://raw.githubusercontent.com/aknopla/hk-terrestrial-geojson/edac2ad82e9465ff80ff4b81edb793c9a98a4439/hk_terrestrial_2m.geojson",
    "provs": "https://naturalearth.s3.amazonaws.com/50m_cultural/ne_50m_admin_1_states_provinces_lines.zip",
    "biomes": "https://storage.googleapis.com/teow2016/Ecoregions2017.zip",
    "whc": "https://whc.unesco.org/en/list/xml",
    "cities": "https://download.geonames.org/export/dump/cities15000.zip",
    "plants": "https://raw.githubusercontent.com/wri/global-power-plant-database/master/output_database/global_power_plant_database.csv",
}
PROVINCES = dict(zip("01 02 03 04 05 06 07 08 09 10 11 12 13 14 15 16 18 19 20 21 22 23 24 25 26 28 29 30 31 32 33".split(),
                    "Anhui|Zhejiang|Jiangxi|Jiangsu|Jilin|Qinghai|Fujian|Heilongjiang|Henan|Hebei|Hunan|Hubei|Xinjiang|Tibet|Gansu|Guangxi|Guizhou|Liaoning|Inner Mongolia|Ningxia|Beijing|Shanghai|Shanxi|Shandong|Shaanxi|Tianjin|Yunnan|Guangdong|Hainan|Sichuan|Chongqing".split("|")))
ZH = dict(pair.split(":") for pair in "Xi’an:西安 Beijing:北京 Shanghai:上海 Chongqing:重庆 Guangzhou:广州 Wuhan:武汉 Kunming:昆明 Chengdu:成都 Lanzhou:兰州 Lhasa:拉萨 Harbin:哈尔滨 Nanjing:南京 Ürümqi:乌鲁木齐 Shenyang:沈阳 Hangzhou:杭州 Changsha:长沙 Guiyang:贵阳 Jinan:济南 Hohhot:呼和浩特 Fuzhou:福州 Shenzhen:深圳 Tianjin:天津 Nanning:南宁 Yinchuan:银川 Zhengzhou:郑州 Hefei:合肥 Changchun:长春 Shijiazhuang:石家庄 Xining:西宁 Haikou:海口 Nanchang:南昌 Taiyuan:太原 Guilin:桂林".split())
ASPECT = .82
RADIUS = .46
W, H = (EAST-WEST)*SAMPLES, (NORTH-SOUTH)*SAMPLES
gdal.UseExceptions()
ogr.UseExceptions()

def write_json(name, obj):
    (OUT/name).write_text(json.dumps(obj, ensure_ascii=False, separators=(",",":"), allow_nan=False))

def vector(cache, name):
    archive = (cache/name).resolve()
    member = next(f for f in zipfile.ZipFile(archive).namelist() if f.endswith(".shp") and not f.startswith("__"))
    return ogr.Open(f"/vsizip/{{{archive}}}/{member}")

def raster(cache, name, attribute=None, where=None):
    target = gdal.GetDriverByName("MEM").Create("",W,H,1,gdal.GDT_UInt16)
    target.SetGeoTransform((WEST,1/SAMPLES,0,NORTH,0,-1/SAMPLES))
    target.SetProjection('EPSG:4326')
    db = vector(cache,name)
    layer = db.GetLayer()
    layer.SetSpatialFilterRect(WEST,SOUTH,EAST,NORTH)
    if where:
        layer.SetAttributeFilter(where)
    if attribute:
        gdal.RasterizeLayer(target,[1],layer,options=["ATTRIBUTE="+attribute])
    else:
        gdal.RasterizeLayer(target,[1],layer,burn_values=[1])
    return target.ReadAsArray()

def make_terrain(cache):
    cover = np.zeros((H,W),dtype=np.uint8)
    for file in (cache/"tiles").glob("N*E*.png"):
        lat,lon = map(int,re.fullmatch(r"N(\d+)E(\d+)",file.stem).groups())
        y,x=(NORTH-lat-3)*SAMPLES,(lon-WEST)*SAMPLES
        cover[y:y+3*SAMPLES,x:x+3*SAMPLES]=np.array(Image.open(file))
    yy,xx=np.indices((H,W))
    lat=NORTH-(yy+.5)/SAMPLES
    lon=WEST+(xx+.5)/SAMPLES
    # Decode Terrarium elevation. Missing tiles never produce an invented height.
    z=np.full((H,W),np.nan,dtype=np.float32)
    tx=((lon+180)/360*8192).astype(int)
    ty=((1-np.arcsinh(np.tan(np.deg2rad(lat)))/np.pi)*4096).astype(int)
    for tile in (cache/"tiles").glob("dem-*.png"):
        _,a,b=tile.stem.split("-")
        rows,cols=np.where((tx//256==int(a))&(ty//256==int(b)))
        rgb=np.array(Image.open(tile).convert("RGB")).astype(np.float32)
        h=rgb[:,:,0]*256+rgb[:,:,1]+rgb[:,:,2]/256-32768
        z[rows,cols]=h[ty[rows,cols]%256,tx[rows,cols]%256]
    land=raster(cache,"land").astype(bool)
    lakes=raster(cache,"lakes").astype(bool)
    land &= ~lakes
    cn=raster(cache,"border",where="ADM0_A3 = 'CHN'").astype(bool)
    eco=raster(cache,"biomes","ECO_ID")
    db=vector(cache,"biomes")
    layer=db.GetLayer(); layer.SetSpatialFilterRect(WEST,SOUTH,EAST,NORTH)
    eco_names={int(f['ECO_ID']):[f['ECO_NAME'],int(f['BIOME_NUM'])] for f in layer}
    biome=np.zeros_like(eco)
    mountain=np.zeros_like(land)
    for i,(name,b) in eco_names.items():
        biome[eco==i]=b
        if re.search('montane|mountain|alpine|Himalay|Qionglai|Hengduan|Hindu Kush|Qin Ling|Qilian|Himalaya|Karakoram',name,re.I):
            mountain[eco==i]=True
    slope_y,slope_x=np.gradient(np.nan_to_num(z))
    measured=np.isfinite(z)
    mountain |= measured & (z>3200)
    cover_valid=(cover>0)&land
    def blur(mask,sigma=2.25):
        return gaussian_filter(mask.astype(np.float32),sigma=sigma)
    # Terrain colors follow satellite samples and ecoregions. Noise is print texture only.
    woods=blur(np.where(cover_valid,cover==10,np.isin(biome,[1,2,3,4,5,6])))*.92
    crop=blur(cover==40)
    dry=blur(np.where(cover_valid,(cover==60)|(cover==100),biome==13))*0.7+blur(biome==13)*.36
    peaks=blur(mountain,3)
    ice=blur(cover==70,2)
    rng=np.random.default_rng(1821)
    def noise(s):
        n=gaussian_filter(rng.normal(size=(H,W)).astype(np.float32),s)
        return n/(n.std()+1e-6)
    cloud=noise(9)*2.4+noise(2)*1.7
    cols=np.broadcast_to(np.array([185,180,120],np.float32),(H,W,3)).copy()
    def paint(fact,color):
        nonlocal cols
        f=np.clip(fact,0,1)[:,:,None]
        cols=cols*(1-f)+np.array(color)*f
    paint(woods,[105,139,95]);paint(crop*.85,[205,190,120])
    paint(dry,[210,169,112]);paint(peaks*.67,[160,151,120]);paint(ice*.8,[224,219,193])
    shade=np.clip((slope_y*.15-slope_x*.24),-43,42)
    shade[~measured]=0
    if not measured.all():
        # Feather partial DEM coverage into the printed base without a tile-edge seam.
        shade *= np.clip((distance_transform_edt(measured)-1)/42,0,1)
    paper=cloud+rng.normal(0,2.5,(H,W))
    cols+=((shade+paper)*land)[:,:,None]
    # A cartographic coastline wash and bathymetric-style ornamental outlines.
    sea_dist=distance_transform_edt(~land)
    sea=np.broadcast_to(np.array([101,159,160]),(H,W,3)).copy().astype(float)
    shallow=np.exp(-sea_dist/11)[:,:,None]
    sea=sea*(1-shallow)+np.array([169,194,174])*shallow
    sea+=((cloud*.52+rng.normal(0,2.3,(H,W)))-3.3*np.maximum(0,np.cos(sea_dist*1.2))**12*np.exp(-sea_dist/60))[:,:,None]
    cols=np.where(land[:,:,None],cols,sea)
    Image.fromarray(np.clip(cols,0,255).astype('uint8')).save(OUT/'landscape.webp', quality=80, method=6)
    # Pointy hexagons in a standard-parallel equirectangular projection.
    dx=math.sqrt(3)*RADIUS
    ncol=math.ceil((EAST-WEST)*ASPECT/dx)+1
    nrow=math.ceil((NORTH-SOUTH)/(1.5*RADIUS))+1
    cells=[]
    for row in range(nrow):
        for col in range(ncol):
            cx=dx*(col+(row%2)*.5);cy=row*1.5*RADIUS
            a=max(0,math.floor((cx-dx/2)/ASPECT*SAMPLES)); b=min(W,math.ceil((cx+dx/2)/ASPECT*SAMPLES))
            u=max(0,math.floor((cy-RADIUS)*SAMPLES)); v=min(H,math.ceil((cy+RADIUS)*SAMPLES))
            if a>=b or u>=v:
                cells.append([0,None,0,None,None,0]);continue
            rx=(xx[u:v,a:b]+.5)/SAMPLES*ASPECT-cx; ry=(yy[u:v,a:b]+.5)/SAMPLES-cy
            mask=(np.abs(ry)<=RADIUS-np.abs(rx)/math.sqrt(3))
            sl=np.s_[u:v,a:b]
            ground=mask&land[sl]
            if not mask.any() or ground.sum()<mask.sum()*.4:
                cells.append([0,None,0,None,None,0]);continue
            s=cover[sl][ground]; valid=s[s>0]
            forest=round(100*np.mean(valid==10)) if len(valid)>len(s)*.55 else None
            farms=round(100*np.mean(valid==40)) if forest is not None else None
            zs=z[sl][ground]; zs=zs[np.isfinite(zs)]
            elev=round(float(np.median(zs))) if len(zs)>len(s)*.65 else None
            es=eco[sl][ground];ids=es[es>0]
            eid=int(np.bincount(ids).argmax()) if len(ids) else 0
            typ=1
            if forest is not None and forest>45:typ=2
            elif forest is None and woods[sl][ground].mean()>.6:typ=2
            if farms is not None and farms>=35:typ=3
            if dry[sl][ground].mean()>.56:typ=4
            if peaks[sl][ground].mean()>.55 or (len(zs) and np.ptp(zs)>1650):typ=5
            cells.append([typ,elev,eid,forest,farms,int(cn[sl][ground].mean()>.5)])
    write_json("grid.json",dict(cols=ncol,rows=nrow,r=RADIUS,aspect=ASPECT,bounds=[WEST,SOUTH,EAST,NORTH],cells=cells,regions=eco_names))
    print("Hexes:",ncol*nrow,"WorldCover land coverage:",round(100*cover_valid.sum()/land.sum(),1),"DEM land coverage:",round(100*np.sum(measured&land)/land.sum(),1),flush=True)

def cartography(cache):
    """Use the same country outline for the board, thematic overlays and hit testing."""
    window=ogr.CreateGeometryFromWkt(f'POLYGON(({WEST} {SOUTH},{EAST} {SOUTH},{EAST} {NORTH},{WEST} {NORTH},{WEST} {SOUTH}))')
    def polygons(geom, tolerance):
        shape=json.loads(geom.SimplifyPreserveTopology(tolerance).ExportToJson())
        parts=shape['coordinates'] if shape['type']=='MultiPolygon' else [shape['coordinates']]
        return [[[[round(x,4),round(y,4)] for x,y in ring] for ring in polygon] for polygon in parts]
    db=vector(cache,'country-detail.zip'); layer=db.GetLayer()
    layer.SetAttributeFilter("ADM0_A3 IN ('CHN','MAC')")
    focus=None
    for feature in layer:
        geom=feature.GetGeometryRef()
        focus=geom.Clone() if focus is None else focus.Union(geom)
    focus=focus.SimplifyPreserveTopology(.012)
    hkdb=ogr.Open(str(cache/'hongkong-land.geojson')); hkfeature=hkdb.GetLayer().GetNextFeature()
    source=hkfeature.GetGeometryRef()
    islands=ogr.Geometry(ogr.wkbMultiPolygon)
    for i in range(source.GetGeometryCount()):
        part=source.GetGeometryRef(i)
        if part.GetArea()>.000015:islands.AddGeometry(part.SimplifyPreserveTopology(.0007))
    focus=focus.Union(islands.UnionCascaded())
    output={'focus':polygons(focus,.0004),'attribution':'Contains data from the iB5000 Digital Topographic Map, Lands Department, Government of the Hong Kong SAR, obtained from the CSDI Portal. Modified by aknopla (https://github.com/aknopla/hk-terrestrial-geojson) and generalized for Shanhe Atlas. The Government and relevant organisations retain intellectual property rights in the source data.'}
    for name in ('land','lakes'):
        db=vector(cache,name); layer=db.GetLayer();layer.SetSpatialFilterRect(WEST,SOUTH,EAST,NORTH)
        context=[]
        for feature in layer:
            geom=feature.GetGeometryRef().Intersection(window)
            if not geom.IsEmpty() and geom.GetGeometryName() in ('POLYGON','MULTIPOLYGON'):
                context.extend(polygons(geom,.04))
        output[name]=context
    write_json('cartography.json',output)

def linework(cache):
    window=ogr.CreateGeometryFromWkt(f'POLYGON(({WEST} {SOUTH},{EAST} {SOUTH},{EAST} {NORTH},{WEST} {NORTH},{WEST} {SOUTH}))')
    def parts(g):
        if g.GetGeometryName() in ('LINESTRING','LINEARRING'):
            points=[[round(p[0],3),round(p[1],3)] for p in g.GetPoints()]
            if len(points)>1:yield points
        else:
            for i in range(g.GetGeometryCount()):
                yield from parts(g.GetGeometryRef(i))
    data={}
    for name in ['rivers','provs','border','land','lakes']:
        db=vector(cache,name);layer=db.GetLayer()
        layer.SetSpatialFilterRect(WEST,SOUTH,EAST,NORTH)
        if name=='provs':layer.SetAttributeFilter("ADM0_A3 = 'CHN'")
        lines=[]
        for f in layer:
            geom=f.GetGeometryRef()
            if not geom:continue
            if name in ['border','land','lakes']:geom=geom.Boundary()
            g=geom.Intersection(window)
            if not g or g.IsEmpty():continue
            g=g.Simplify(.026 if name!='rivers' else .016)
            rank=f['scalerank'] if name=='rivers' else 0
            label=f['name_en'] if name=='rivers' else ''
            for line in parts(g): lines.append([rank,label,line])
        data[name]=lines
    write_json('lines.json',data)
    cartography(cache)

def records(cache):
    cities=[]
    with zipfile.ZipFile(cache/'cities') as archive:
        for row in csv.reader(io.TextIOWrapper(archive.open('cities15000.txt'),encoding='utf-8'),delimiter='\t',quoting=csv.QUOTE_NONE):
            if row[8] not in ('CN','HK','MO'):continue
            name=row[1]
            if row[0]=='1529102':name='Ürümqi'
            aliases=row[3].split(',')
            zh=ZH.get(name) or next((s for s in aliases if re.fullmatch('[\u3400-\u9fff]{2,8}',s)),'')
            cities.append(dict(id=row[0],name=name,zh=zh,lon=float(row[5]),lat=float(row[4]),province={'HK':'Hong Kong','MO':'Macao'}.get(row[8],PROVINCES.get(row[10],'')),pop=int(row[14] or 0),elevation=int(row[16]) if row[16] and int(row[16])!=-9999 else None,kind=row[7]))
    sites=[]
    for row in ET.parse(cache/'whc').getroot():
        if 'cn' not in (row.findtext('iso_code') or '').split(','):continue
        po=next((p for p in row.findall('geolocations/poi') if p.findtext('iso2')=='cn'),None)
        if po is None:continue
        sites.append(dict(id=row.findtext('id_number'),name=row.findtext('site'),lon=float(po.findtext('longitude')),lat=float(po.findtext('latitude')),category=row.findtext('category'),year=row.findtext('date_inscribed')))
    plants=[]
    with (cache/'plants').open() as file:
        for r in csv.DictReader(file):
            if r['country']=='CHN' and r['latitude'] and r['longitude']:
                plants.append(dict(id=r['gppd_idnr'],name=r['name'],lon=float(r['longitude']),lat=float(r['latitude']),fuel=r['primary_fuel'],mw=float(r['capacity_mw'] or 0)))
    write_json('places.json',dict(cities=sorted(cities,key=lambda c:-c['pop']),sites=sites,plants=sorted(plants,key=lambda p:-p['mw'])))
    print("Places:",len(cities),len(sites),len(plants))

if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("cache",type=Path)
    parser.add_argument("--cached-only",action="store_true",help="Use the available tiles and leave missing observations blank.")
    args=parser.parse_args();args.cache.mkdir(exist_ok=True,parents=True);OUT.mkdir(exist_ok=True)
    for key,url in SOURCES.items():
        dest=args.cache/key
        if not dest.exists():
            with urlopen(url,timeout=90) as res:dest.write_bytes(res.read())
    if not args.cached_only:fetch_tiles(args.cache/"tiles")
    records(args.cache);linework(args.cache);make_terrain(args.cache)
