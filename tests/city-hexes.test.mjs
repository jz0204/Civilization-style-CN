import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import test from 'node:test';
import {CityHexes,cityHexHit} from '../city-hexes.js';

import {siteKinds} from '../city-sites.js';

const data=name=>JSON.parse(readFileSync(new URL('../data/'+name+'.json',import.meta.url),'utf8'));
const dataset=data('city-hexes');
const {cities}=data('places');
const steps=[[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]];

test('every gazetteer city has a connected footprint on the shared grid',()=>{
  assert.deepEqual(Object.keys(dataset.cities).sort(),cities.map(p=>p.id).sort());
  for(const city of cities){
    const cells=dataset.cities[city.id],visited=new Set();
    assert.ok(cells.length>=2,city.name);
    for(const [q,r,density] of cells){
      const key=q+','+r;
      assert.ok(!visited.has(key),city.name+' duplicate '+key);
      if(visited.size)assert.ok(steps.some(([dq,dr])=>visited.has((q+dq)+','+(r+dr))),city.name+' disconnected '+key);
      visited.add(key);
      assert.ok(density===null||Number.isInteger(density)&&density>=0);
    }
  }
  const count=name=>dataset.cities[cities.find(p=>p.name===name).id].length;
  assert.equal(count('Shanghai'),52);
  assert.ok(count('Shanghai')>count('Beijing')&&count('Beijing')>count('Cuijiaji'));
  assert.equal(count('Cuijiaji'),3);
});

test('cell records retain four-kilometre grid coordinates, named places and missing density',()=>{
  const rows={radius:.021,cities:{a:[[5,2,null],[6,2,0]]}};
  const place={lon:.021*Math.sqrt(3)*7,lat:.021*3};
  const model=new CityHexes(rows,[place],(x,y)=>({x,y}));
  const [first,second]=model.cells({id:'a'});
  assert.equal(first.density,null);
  assert.equal(second.density,0);
  assert.deepEqual(model.places(first),[]);
  assert.deepEqual(model.places(second),[place]);
  assert.deepEqual(first.edges,[1,2,3,4,5]);
  assert.deepEqual(second.edges,[0,1,2,4,5]);
});

test('pointer picking follows pointy hex edges at both overview and city scales',()=>{
  for(const radius of [3.4,34]){
    const hit={x:20,y:30,radius};
    assert.equal(cityHexHit([hit],20,30-radius*.98),hit);
    assert.equal(cityHexHit([hit],20+radius*.8,30+radius*.4),hit);
    assert.equal(cityHexHit([hit],20+radius*.8,30+radius*.8),null);
    assert.equal(cityHexHit([hit],20+radius,30),null);
  }
});

test('Shanghai land cover and sites use the same coordinate system as the city grid',()=>{
  const group=data('city-sites')['1796236'],cover=data('shanghai-land-cover');
  const {bounds:[west,,,north],aspect}=data('grid');
  const model=new CityHexes(dataset,group.places,(lon,lat)=>({x:(lon-west)*aspect,y:north-lat}));
  const cells=model.cells({id:'1796236'});
  const inside=new Set(cells.flatMap(cell=>model.places(cell).map(p=>p.id)));
  assert.ok(inside.has('century-park'));
  assert.ok(!inside.has('pvg')&&!inside.has('yangshan'));
  assert.equal(Object.keys(cover.cells).length,cells.length);
  for(const cell of cells){
    const land=cover.cells[cell.q+','+cell.r];
    assert.equal(land.buildings.length,5);
    assert.ok(Object.entries(land.samples).every(([code,count])=>cover.classes[code]&&count>0));
  }
  for(const site of group.places){
    assert.ok(site.lon>=cover.bounds[0]&&site.lon<=cover.bounds[2]);
    assert.ok(site.lat>=cover.bounds[1]&&site.lat<=cover.bounds[3]);
    assert.ok(new URL(site.source).protocol==='https:');
  }
});

test('all settlement hexes have measured national land-cover samples and mapped tiles',()=>{
  const cover=data('national-land-cover');
  const keys=new Set(Object.values(dataset.cities).flat().map(([q,r])=>q+','+r));
  assert.equal(Object.keys(cover.cells).length,keys.size);
  for(const key of keys){
    const cell=cover.cells[key];
    assert.ok(cell,key);
    assert.ok(Object.keys(cell.samples).length>0,key);
    assert.ok(Object.entries(cell.samples).every(([code,n])=>cover.classes[code]&&Number.isInteger(n)&&n>0),key);
    assert.equal(cell.buildings.length,5);
    assert.ok(cell.buildings.every(flag=>flag===0||flag===1),key);
  }
  const tileKeys=new Set(cover.tiles.map(([west,south])=>west+'-'+south));
  for(const tile of tileKeys)assert.ok(existsSync(new URL('../data/city-cover/'+tile+'.png',import.meta.url)),tile);
  for(const city of cities)assert.ok(tileKeys.has((Math.floor(city.lon/3)*3)+'-'+(Math.floor(city.lat/3)*3)),city.name);
});

test('every city directory resolves to sourced features and airports retain their named cities',()=>{
  const national=data('national-city-sites'),sites=new Map(national.sites.map(site=>[site.id,site]));
  assert.equal(sites.size,national.sites.length);
  assert.deepEqual(Object.keys(national.cities).sort(),cities.map(p=>p.id).sort());
  for(const ids of Object.values(national.cities)){
    assert.ok(ids.length);
    assert.equal(new Set(ids).size,ids.length);
    for(const id of ids)assert.ok(sites.has(id),id);
  }
  const stops=new Set(data('journeys').stations.map(stop=>stop.id));
  for(const site of sites.values()){
    assert.ok(national.cities[site.cityId]?.includes(site.id),site.id);
    assert.ok(siteKinds[site.kind]&&site.name,site.id);
    assert.equal(new URL(site.source).protocol,'https:');
    assert.ok(Number.isFinite(site.lat)&&Number.isFinite(site.lon),site.id);
    if(site.corridor)assert.ok(stops.has(site.id),site.id);
  }
  const owners={hkg:'Hong Kong',mfm:'Macau',pek:'Beijing',pkx:'Beijing',ctu:'Chengdu',tfu:'Chengdu',lxa:'Lhasa',sha:'Shanghai',pvg:'Shanghai'};
  for(const [airport,name] of Object.entries(owners)){
    const city=cities.find(p=>p.name===name);
    assert.equal(sites.get(airport)?.cityId,city.id,airport);
  }
});
