import test from 'node:test';
import assert from 'node:assert/strict';
import { AdventureGame, PICKUP_SPEED, canCatchPickup } from '../src/gameplay.js';
import { RULES } from '../src/physics.js';
import { viewBasis } from '../src/visual-math.js';

test('rising spells cross the projected plane on the predicted tick even during slow',()=>{
  const game=new AdventureGame();
  const {x,y}=game.shield;
  game.effects.slow=10;
  const orb=game.spawnPickup({x,y,z:RULES.shieldZ-1.65*2.998},'bind');
  const steps=Math.ceil((RULES.shieldZ-orb.z)/PICKUP_SPEED*120);
  assert.equal(steps,360);
  for(let i=1;i<steps;i++)game.step(1/120);
  assert.ok(orb.z<RULES.shieldZ&&!orb.collected);
  game.step(1/120);
  assert.equal(game.effects.bind,2);
  assert.equal(game.drainEvents().filter(e=>e.type==='pickup').length,1);
});

test('the alignment hint uses the shield radius and exact pickup overlap allowance',()=>{
  for(const wide of [false,true])for(const inside of [false,true]){
    const g=new AdventureGame();
    g.effects.wide=wide?5:0;
    g.applyEffects();
    const dx=RULES.shieldRadius*(wide?1.5:1)+.65*.45+(inside?-.0001:.0001);
    const orb=g.spawnPickup({x:g.shield.x+dx,y:g.shield.y,z:RULES.shieldZ-.01},'treasure');
    assert.equal(canCatchPickup(orb,g.shield,g.shieldRadius),inside);
    g.step(1/120);
    assert.equal(orb.collected,inside);
    assert.equal(g.score,inside?500:0);
  }
});

test('the screen-space gap shrinks throughout the full orbit',()=>{
  for(let t=0;t<240;t+=3){
    const {right,up}=viewBasis(t);
    assert.equal(right[2],0);
    let previous=Infinity;
    for(let i=0;i<=96;i++){
      const z=RULES.shieldZ-12+i/8;
      const gap=(RULES.shieldZ-z)*up[2];
      assert.ok(gap>=0&&gap<previous);
      previous=gap;
    }
    assert.equal(previous,0);
  }
});
