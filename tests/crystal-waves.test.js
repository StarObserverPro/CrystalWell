import test from 'node:test';
import assert from 'node:assert/strict';
import { RULES, brickIndex, makeLevel } from '../src/physics.js';
import { AdventureGame, SPELL_LIMITS } from '../src/gameplay.js';
import { CrystalWaves, WAVE_STEPS, WAVE_DELAY, WAVE_LIFE } from '../src/crystal-waves.js';

const empty=()=>makeLevel().grid.fill(0);
const cell=(x,y=1,k=3)=>brickIndex(x,y,k);
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} ≠ ${b}`);

test('the echo follows a detour around a gap and turns onto another layer',()=>{
  const grid=empty(),wave=new CrystalWaves();
  const path=[cell(2),cell(2,2),cell(3,2),cell(4,2),cell(4),cell(4,1,4)];
  for(const id of path)grid[id]=1;
  grid[cell(9)]=1;
  const before=grid.slice();
  wave.change(grid,2,[cell(1)]);
  for(const [i,id] of path.entries()){
    near(wave.arrival[4*id],2+i*WAVE_DELAY);
    assert.ok(wave.arrival[4*id+2]>0);
    if(i)assert.ok(wave.arrival[4*id+2]<wave.arrival[4*path[i-1]+2]);
  }
  assert.equal(wave.arrival[4*cell(9)+2],0);
  assert.deepEqual(grid,before);
});

test('row and layer ends do not wrap and diagonals cannot carry the light',()=>{
  const grid=empty(),wave=new CrystalWaves(),last=RULES.cells-1;
  for(const id of [cell(0,2),cell(last,0,4),cell(1,2,4),cell(last-1,2)])grid[id]=1;
  wave.change(grid,3,[cell(last),cell(last,last)]);
  assert.ok(wave.arrival.every(x=>x===0));
});

test('two fractures may coexist, but cutting the last bridge stops the previous path',()=>{
  const grid=empty(),wave=new CrystalWaves();
  for(let x=1;x<=16;x++)grid[cell(x)]=1;
  wave.change(grid,1,[cell(0),cell(0)]);
  assert.ok(wave.arrival[4*cell(WAVE_STEPS)+2]>0);
  assert.equal(wave.arrival[4*cell(WAVE_STEPS+1)+2],0);
  grid[cell(4)]=0;
  wave.change(grid,1.04,[cell(4)]);
  assert.ok(wave.arrival[4*cell(2)+2]>0);
  assert.ok(wave.arrival[4*cell(2)+3]>0);
  assert.equal(wave.arrival[4*cell(5)+2],0);
  near(wave.arrival[4*cell(5)+1],1.04);
  wave.change(grid,1.05+WAVE_LIFE);
  assert.ok(wave.arrival.every(x=>x===0));
  wave.change(grid,5,[cell(0)]);wave.clear();
  assert.ok(wave.arrival.every(x=>x===0));
  assert.deepEqual(wave.sources,[null,null]);
});

test('impact coordinates use the active shield radius before bind recentres the ball',()=>{
  const g=new AdventureGame();
  for(const kind of ['wide','bind'])g.collectPickup({kind,x:0,y:0,z:10});
  const r=g.shieldRadius;
  assert.equal(g.effects.wide,SPELL_LIMITS.wide);
  assert.equal(g.lastPickupKind,'bind');
  g.state='playing';
  Object.assign(g.ball,{x:g.shield.x+.58*r,y:g.shield.y-.21*r,
    z:RULES.shieldZ-RULES.ballRadius-.01,vx:0,vy:0,vz:7.4});
  g.step(1/120);
  assert.equal(g.readyReason,'capture');
  assert.equal(g.ball.x,g.shield.x);
  assert.equal(g.effects.bind,1);
  near(g.lastShieldOffset.x,.58);near(g.lastShieldOffset.y,-.21);
  g.restart();
  assert.deepEqual(g.lastShieldOffset,{x:0,y:0});
  assert.equal(g.lastPickupKind,null);
});
