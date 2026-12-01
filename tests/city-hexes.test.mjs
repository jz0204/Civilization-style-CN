import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {CityHexes,cityHexHit} from '../city-hexes.js';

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
