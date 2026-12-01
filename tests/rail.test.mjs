import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {findConnection} from '../rail.js';

const guide=JSON.parse(readFileSync(new URL('../data/journeys.json',import.meta.url)));
const routes=new Map(guide.routes.map(route=>[route.id,route]));
const stations=new Map(guide.stations.map(station=>[station.id,station]));

test('corridors reference distinct, documented stations in geographical order',()=>{
  for(const route of routes.values()){
    assert.ok(route.stops.length>=2);
    assert.equal(route.stops.length,new Set(route.stops).size);
    for(const id of route.stops){
      const station=stations.get(id);
      assert.ok(station?.wikidata.startsWith('Q'));
      assert.ok(station.lat>18&&station.lat<54&&station.lon>73&&station.lon<135);
    }
  }
  assert.notEqual(stations.get('tianjin').wikidata,stations.get('tianjin-south').wikidata);
  assert.ok(stations.get('wuqing').lat>39);
});

test('Xi’an to Hong Kong transfers at Zhengzhou East and Guangzhou South in both directions',()=>{
  const legs=findConnection(routes,'xian-north','hong-kong-west-kowloon');
  assert.deepEqual(legs.map(l=>l.route),['xulan','jingguang','guangshen']);
  assert.deepEqual(legs.map(l=>l.stops.at(-1)),['zhengzhou-east','guangzhou-south','hong-kong-west-kowloon']);
  const back=findConnection(routes,'hong-kong-west-kowloon','xian-north');
  assert.deepEqual(back.map(l=>l.stops),legs.slice().reverse().map(l=>l.stops.slice().reverse()));
});

test('the planner changes lines at shared stations and handles disconnected journeys',()=>{
  const legs=findConnection(routes,'tianjin','tianjin-south');
  assert.deepEqual(legs.map(l=>l.route),['jingjin','jinghu']);
  assert.equal(legs[0].stops.at(-1),'beijing-south');
  assert.deepEqual(findConnection(routes,'xining','xining'),[]);
  assert.equal(findConnection(routes,'xining','unknown-station'),null);
  assert.deepEqual(findConnection(routes,'xining','lhasa').map(l=>l.route),['qingzang']);
});
