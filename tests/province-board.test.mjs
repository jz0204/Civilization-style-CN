import assert from 'node:assert/strict';
import test from 'node:test';
import {provinceBoard} from '../province-board.js';

test('province bands follow shared hex edges and label anchors stay in their own territory',()=>{
  const grid={cols:3,r:1};
  const cells=Array.from({length:9},(_,i)=>({i}));
  const owners=['A','A','B','A','B','B','A','B',null];
  const board=provinceBoard(grid,cells,i=>owners[i]);
  assert.equal(board.owners.size,8);
  const [a,b]=['A','B'].map(name=>board.regions.find(g=>g.name===name));
  const segments=g=>g.edges.map(edge=>{
    const [ax,ay,bx,by]=edge.slice(2);
    return [[ax,ay],[bx,by]].map(pt=>pt.map(n=>n.toFixed(4)).join(',')).sort().join('/');
  }).sort();
  assert.ok(a.edges.length>0);
  assert.deepEqual(segments(a),segments(b));
  assert.notEqual(a.color,b.color);
  for(const group of board.regions){
    assert.equal(group.count,4);
    assert.ok(group.candidates.every(c=>owners[c.i]===group.name));
  }
});
