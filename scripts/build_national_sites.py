"""Build nationwide city directories from public catalogs, retaining source IDs and distances."""
import argparse
import csv
import io
import json
import re
import unicodedata
import zipfile
from collections import defaultdict
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw
from scipy.spatial import cKDTree

DATA=Path(__file__).resolve().parents[1]/"data"
GEO_KINDS={"PRK":"park","GDN":"garden","MUS":"museum","UNIV":"university","SCHC":"college",
           "PRT":"port","HBR":"harbor","RSTN":"rail","TMPL":"temple","MSTY":"monastery",
           "LK":"lake","SPNG":"spring","PK":"peak","MT":"mountain","PASS":"pass","RSV":"reservoir",
           "BDG":"bridge","PGDA":"pagoda","HSTS":"historic","RUIN":"ruins","RESN":"reserve",
           "SPNT":"spring","MNMT":"monument","WHRF":"wharf"}
EARTH=6371.0088
LOCAL_KM=25
SHANGHAI="1796236"


def read(name):
    return json.loads((DATA/(name+".json")).read_text())


def normalized(value):
    value=unicodedata.normalize("NFKD",value.casefold())
    return "".join(c for c in value if c.isalnum())


def vectors(points):
    lon,lat=np.radians(np.array([[p["lon"],p["lat"]] for p in points])).T
    return np.column_stack((np.cos(lat)*np.cos(lon),np.cos(lat)*np.sin(lon),np.sin(lat)))


def kilometres(chord):
    return 2*EARTH*np.arcsin(np.minimum(1,chord/2))


def focus_mask():
    west,south,east,north=read("grid")["bounds"]
    scale=100
    mask=Image.new("1",(round((east-west)*scale)+1,round((north-south)*scale)+1))
    draw=ImageDraw.Draw(mask)
    for polygon in read("cartography")["focus"]:
        for i,ring in enumerate(polygon):
            draw.polygon([((x-west)*scale,(north-y)*scale) for x,y in ring],fill=int(i==0))

    def contains(point):
        x,y=round((point["lon"]-west)*scale),round((north-point["lat"])*scale)
        return 0<=x<mask.width and 0<=y<mask.height and mask.getpixel((x,y))
    return contains


def load_records(airports, gazetteers, places, journeys):
    records={}
    within=focus_mask()
    with airports.open() as stream:
        for row in csv.DictReader(stream):
            code=row["iata_code"]
            if row["iso_country"] not in ("CN","HK","MO") or row["scheduled_service"]!="yes" or not re.fullmatch("[A-Z]{3}",code):
                continue
            if row["type"] not in ("large_airport","medium_airport","small_airport"):
                continue
            identity=code.lower()
            name=row["name"]
            records[identity]=dict(id=identity,kind="airport",name=name,short=name.removesuffix(" International Airport").removesuffix(" Airport")+" · "+code,
                lat=float(row["latitude_deg"]),lon=float(row["longitude_deg"]),municipality=row["municipality"],
                large=row["type"]=="large_airport",source="https://ourairports.com/airports/"+row["ident"]+"/")
    for archive in gazetteers:
        with zipfile.ZipFile(archive) as z:
            filename=next(n for n in z.namelist() if re.fullmatch(r"(CN|HK|MO)\.txt",n))
            rows=csv.reader(io.TextIOWrapper(z.open(filename)),delimiter="\t",quoting=csv.QUOTE_NONE)
            for row in rows:
                kind=GEO_KINDS.get(row[7])
                if not kind or row[8] not in ("CN","HK","MO") or "(historical)" in row[1].lower():
                    continue
                identity="gn-"+row[0]
                p=dict(id=identity,kind=kind,name=row[1],lat=float(row[4]),lon=float(row[5]),
                       source="https://www.geonames.org/"+row[0]+"/")
                if kind not in ("port","harbor") and not within(p):
                    continue
                alias=next((s for s in row[3].split(",") if re.fullmatch(r"[\u3400-\u9fff]{2,40}",s)),None)
                if alias:p["zh"]=alias
                records[identity]=p
    for p in places["sites"]:
        if not within(p):
            continue
        identity="wh-"+p["id"]
        records[identity]=dict(id=identity,kind="heritage",name=p["name"],lat=p["lat"],lon=p["lon"],
            short=p["name"],note=f'{p["category"]} World Heritage property, inscribed in {p["year"]}. The point represents the UNESCO listing.',
            source="https://whc.unesco.org/en/list/"+p["id"]+"/")
    for p in journeys["stations"]:
        records[p["id"]]=dict(id=p["id"],kind="rail",name=p["name"]+" Railway Station",zh=p["zh"],
            short=p["name"]+" rail",lat=p["lat"],lon=p["lon"],corridor=True,
            source="https://www.wikidata.org/wiki/"+p["wikidata"])
    # Retain the stable identifiers, links and connections from the featured city.
    for group in read("city-sites").values():
        for p in group["places"]:
            records[p["id"]]={**records.get(p["id"],{}),**p}

    # Cross-catalog names and close coordinates can describe the same site.
    # Prefer curated and corridor records. Never collapse sites by proximity alone.
    known=defaultdict(list)
    ordered=sorted(records.values(),key=lambda p:(p["id"].startswith("gn-"),p["id"]))
    output=[]
    for p in ordered:
        names={normalized(p["name"]),normalized(p.get("zh",""))}-{""}
        matches=[other for name in names for other in known[(p["kind"],name)]]
        if any(abs(p["lat"]-o["lat"])<.012 and abs(p["lon"]-o["lon"])<.012 for o in matches):
            continue
        for name in names:known[(p["kind"],name)].append(p)
        output.append(p)
    return output


def main(airports,gazetteers):
    places,journeys=read("places"),read("journeys")
    cities=places["cities"]
    records=load_records(airports,gazetteers,places,journeys)
    estate=read("city-sites")[SHANGHAI]
    featured=[p["id"] for p in estate["places"]]+estate["stations"]
    city_points,site_points=vectors(cities),vectors(records)
    nearest=cKDTree(site_points)
    city_names=[normalized(p["name"]) for p in cities]
    memberships={p["id"]:[] for p in cities}
    home={}
    for ci,city in enumerate(cities):
        if city["id"]==SHANGHAI:
            continue
        distances,indices=nearest.query(city_points[ci],k=min(250,len(records)))
        distances=kilometres(distances)
        # Remote settlements can still explore the nearest cataloged regional sites.
        local=distances<=LOCAL_KM
        candidates=list(zip(indices[local],distances[local])) if local.any() else list(zip(indices[:3],distances[:3]))
        if city["pop"]>=1_000_000:
            radius=65 if city["pop"]>=5_000_000 else 45
            # Include nearby regional gateways and heritage properties of major cities.
            candidates.extend((i,d) for i,d in zip(indices,distances) if LOCAL_KM<d<=radius
                              and (records[i]["kind"]=="heritage" or records[i].get("corridor")))
        counts=defaultdict(int)
        for index,distance in candidates:
            p=records[index]
            if counts[p["kind"]]>=4:
                continue
            counts[p["kind"]]+=1
            memberships[city["id"]].append(p["id"])
            if p["id"] not in home or distance<home[p["id"]][0]:
                home[p["id"]]=(distance,city["id"])
    # Official code/municipality and facility name associate outlying airports with city views.
    for i,p in enumerate(records):
        if p["kind"] not in ("airport","heritage") and not p.get("corridor"):
            continue
        distances=kilometres(np.linalg.norm(city_points-site_points[i],axis=1))
        match=[]
        if p["kind"]=="airport" or p.get("corridor"):
            town=normalized(re.split(r"[(（/]",p.get("municipality",""))[0])
            name=normalized(p["name"])
            match=[j for j,d in enumerate(distances) if d<=130 and len(city_names[j])>=3
                   and (city_names[j]==town or name.startswith(city_names[j]))]
        ci=min(match,key=lambda j:(-cities[j]["pop"],distances[j])) if match else int(np.argmin(distances))
        city_id=cities[ci]["id"]
        if city_id==SHANGHAI and p["id"] not in featured:
            ci=next(j for j in np.argsort(distances) if cities[j]["id"]!=SHANGHAI)
            city_id=cities[ci]["id"]
        if p["id"] not in memberships[city_id]:
            memberships[city_id].append(p["id"])
        home[p["id"]]=(distances[ci],city_id)
    memberships[SHANGHAI]=featured
    for key in featured:
        home[key]=(0,SHANGHAI)
    used={key for keys in memberships.values() for key in keys}
    sites=[]
    for p in records:
        if p["id"] in used:
            p["cityId"]=home[p["id"]][1]
            p["lat"],p["lon"]=round(p["lat"],6),round(p["lon"],6)
            sites.append(p)
    assert used=={p["id"] for p in sites}
    result={"localKm":LOCAL_KM,"sites":sites,"cities":memberships}
    (DATA/"national-city-sites.json").write_text(json.dumps(result,separators=(",",":"),ensure_ascii=False)+"\n")
    print(len(sites),"unique sites across",len(memberships),"city directories")
    from collections import Counter
    print(Counter(p["kind"] for p in sites))


if __name__=="__main__":
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("airports",type=Path)
    parser.add_argument("gazetteers",type=Path,nargs="+")
    args=parser.parse_args()
    main(args.airports,args.gazetteers)
