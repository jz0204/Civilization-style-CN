"""Aggregate regional tables, rasters and mapped railways for the interactive atlas.

Usage: /usr/bin/python3 scripts/build_themes.py /path/to/cache
Dependencies: GDAL/OGR, NumPy and Pillow. See README for input downloads.
"""
import argparse
import csv
import json
import math
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from osgeo import gdal, ogr
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / 'data'
gdal.UseExceptions()
ogr.UseExceptions()


class HexGrid:
    def __init__(self, grid):
        self.west, self.south, self.east, self.north = grid['bounds']
        self.cols, self.rows = grid['cols'], grid['rows']
        self.size = self.rows * self.cols
        self.aspect, self.radius = grid['aspect'], grid['r']

    def ids(self, lon, lat):
        """Cube rounding on the same offset grid used by the renderer."""
        rf = (self.north - lat) / (1.5 * self.radius)
        qf = (lon - self.west) * self.aspect / (math.sqrt(3)*self.radius) - rf/2
        sf = -qf-rf
        q,r,s = np.rint(qf),np.rint(rf),np.rint(sf)
        dq,dr,ds = abs(q-qf),abs(r-rf),abs(s-sf)
        adjust_q = (dq>dr) & (dq>ds)
        q = np.where(adjust_q,-r-s,q)
        r = np.where(~adjust_q & (dr>ds),-q-s,r).astype(int)
        col = q.astype(int) + r//2
        return np.where((col>=0)&(col<self.cols)&(r>=0)&(r<self.rows), r*self.cols+col, -1)

    def centers(self):
        row,col = np.divmod(np.arange(self.size),self.cols)
        return (self.west + math.sqrt(3)*self.radius*(col+(row%2)*.5)/self.aspect,
                self.north - 1.5*self.radius*row)


def raster_values(path, grid, *, mean=False, digits=0):
    """Stream the intersecting raster window. Means weight the valid area of latitude rows."""
    ds = gdal.Open(path)
    x0,px,_,y0,_,py = ds.GetGeoTransform()
    left=max(0,math.floor((grid.west-x0)/px))
    right=min(ds.RasterXSize,math.ceil((grid.east-x0)/px))
    top=max(0,math.floor((grid.north-y0)/py))
    bottom=min(ds.RasterYSize,math.ceil((grid.south-y0)/py))
    band=ds.GetRasterBand(1)
    missing=band.GetNoDataValue()
    lon=x0+(np.arange(left,right)+.5)*px
    total=np.zeros(grid.size)
    weights=np.zeros(grid.size)
    for start in range(top,bottom,160):
        height=min(160,bottom-start)
        lat=(y0+(np.arange(start,start+height)+.5)*py)[:,None]
        values=band.ReadAsArray(left,start,right-left,height)
        ids=grid.ids(lon,lat)
        valid=(ids>=0)&np.isfinite(values)
        if missing is not None:
            valid &= values!=missing
        weight=np.broadcast_to(np.cos(np.deg2rad(lat)),values.shape)[valid] if mean else None
        idx=ids[valid]
        sample=values[valid].astype(float)
        total+=np.bincount(idx,weights=sample*weight if mean else sample,minlength=grid.size)
        weights+=np.bincount(idx,weights=weight,minlength=grid.size)
    if mean:
        total/=np.where(weights>0,weights,1)
    return [round(float(t),digits) if digits else round(float(t)) for t in total],weights>0


def vector(cache, name):
    path=(cache/name).resolve()
    shp=next(p for p in ZipFile(path).namelist() if p.endswith('.shp'))
    return ogr.Open(f'/vsizip/{{{path}}}/{shp}')


def region_data(cache):
    with (ROOT/'scripts/provincial-2024.csv').open() as f:
        records={r.pop('province'): {k:float(v) for k,v in r.items()} for r in csv.DictReader(f)}
    # Published totals include separately tabulated jurisdictions and central museums.
    assert sum(r['state_museums'] for r in records.values())+6==4377
    assert sum(r['invention_grants'] for r in records.values())+785+114+5341==938174
    db=vector(cache,'provinces.zip'); layer=db.GetLayer()
    layer.SetAttributeFilter("adm0_a3 = 'CHN'")
    provinces=[]
    for f in layer:
        name={'Inner Mongol':'Inner Mongolia','Xizang':'Tibet'}.get(f['name'],f['name'])
        geom=f.GetGeometryRef().SimplifyPreserveTopology(.028)
        geo=json.loads(geom.ExportToJson())
        polys=geo['coordinates'] if geo['type']=='MultiPolygon' else [geo['coordinates']]
        geometry=[[[[round(x,3),round(y,3)] for x,y in ring] for ring in poly] for poly in polys]
        provinces.append(dict(name=name,geometry=geometry,**records[name]))
    assert len(provinces)==len(records)==31
    return provinces


def railways(cache,grid):
    db=vector(cache,'railways.zip'); layer=db.GetLayer()
    left,bottom,right,top=grid.west,grid.south,grid.east,grid.north
    window=ogr.CreateGeometryFromWkt(f'POLYGON(({left} {bottom},{right} {bottom},{right} {top},{left} {top},{left} {bottom}))')
    layer.SetSpatialFilterRect(left,bottom,right,top)
    length=np.zeros(grid.size)
    lines=[]
    def add(line):
        if line.GetGeometryName()!='LINESTRING':
            for i in range(line.GetGeometryCount()):
                add(line.GetGeometryRef(i))
            return
        simple=line.Simplify(.025)
        points=[[round(p[0],3),round(p[1],3)] for p in simple.GetPoints()]
        if len(points)>1:lines.append(points)
        line.Segmentize(.04)
        points=np.array(line.GetPoints())
        a,b=points[:-1,:2],points[1:,:2]
        lon,lat=((a+b)/2).T
        ids=grid.ids(lon,lat)
        dlon,dlat=np.deg2rad(b-a).T
        hav=np.sin(dlat/2)**2+np.cos(np.deg2rad(a[:,1]))*np.cos(np.deg2rad(b[:,1]))*np.sin(dlon/2)**2
        km=12742.0*np.arcsin(np.sqrt(np.clip(hav,0,1)))
        valid=ids>=0
        length[:]+=np.bincount(ids[valid],weights=km[valid],minlength=grid.size)
    for f in layer:
        geom=f.GetGeometryRef().Intersection(window)
        if geom and not geom.IsEmpty():add(geom)
    return lines,np.rint(length).astype(int).tolist()


def population_detail(path):
    """Pack density of valid source cells per 6x6 block into a lossless 24-bit RGB value."""
    ds=gdal.Open(str(path))
    band=ds.GetRasterBand(1)
    x0,dx,_,y0,_,dy=ds.GetGeoTransform()
    step=6
    width=math.ceil(ds.RasterXSize/step)
    height=math.ceil(ds.RasterYSize/step)
    packed=np.zeros((height,width),dtype=np.uint32)
    for top in range(0,ds.RasterYSize,step*32):
        count=min(step*32,ds.RasterYSize-top)
        block=band.ReadAsArray(0,top,ds.RasterXSize,count)
        valid=np.isfinite(block)&(block!=band.GetNoDataValue())
        lat=y0+(top+np.arange(count))*dy
        area=(6371.0088**2*np.deg2rad(dx)*(np.sin(np.deg2rad(lat))-np.sin(np.deg2rad(lat+dy))))[:,None]
        pad=((0,(-count)%step),(0,(-ds.RasterXSize)%step))
        dims=(math.ceil(count/step),step,width,step)
        people=np.pad(np.where(valid,block,0),pad).reshape(dims).sum(axis=(1,3),dtype=float)
        km2=np.pad(valid*area,pad).reshape(dims).sum(axis=(1,3))
        density=np.where(km2>0,1+np.rint(people/np.where(km2>0,km2,1)),0)
        assert density.max()<2**24
        packed[top//step:top//step+dims[0]]=density
    rgb=np.stack([(packed>>16)&255,(packed>>8)&255,packed&255],axis=-1).astype(np.uint8)
    Image.fromarray(rgb).save(DATA/'population-detail.png',optimize=True)
    return dict(west=x0,north=y0,dx=dx*step,dy=-dy*step,width=width,height=height)


def compile_profile(cache):
    grid=HexGrid(json.loads((DATA/'grid.json').read_text()))
    metrics={}
    def add(key,path,mean=False,digits=0):
        values,valid=raster_values(path,grid,mean=mean,digits=digits)
        metrics[key]=[v if ok else None for v,ok in zip(values,valid)]
    zip_path=(cache/'worldclim.zip').resolve()
    for key,layer,digits in [('temp',1,1),('rain',12,0)]:
        add(key,f'/vsizip/{zip_path}/wc2.1_10m_bio_{layer}.tif',True,digits)
    crop_path=(cache/'crops.zip').resolve()
    members=ZipFile(crop_path).namelist()
    for key,code in [('rice','RICE'),('wheat','WHEA'),('maize','MAIZ')]:
        member=next(f for f in members if f.endswith('_'+code+'_A.tif'))
        add(key,f'/vsizip/{crop_path}/{member}')
    add('residents',str(cache/'population.tif'))
    provinces=region_data(cache)
    lines,metrics['rail']=railways(cache,grid)
    (DATA/'profiles.json').write_text(json.dumps(dict(metrics=metrics,provinces=provinces,railways=lines,density=population_detail(cache/'population.tif')),separators=(',',':'),allow_nan=False))
    print('Hexes:',grid.size,'Provinces:',len(provinces),'Rail features:',len(lines))
    for k,vs in metrics.items():
        obs=[v for v in vs if v is not None]
        print(k,len(obs),min(obs),max(obs))

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('cache',type=Path)
    compile_profile(parser.parse_args().cache)
