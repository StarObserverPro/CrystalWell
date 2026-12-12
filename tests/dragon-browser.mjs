import assert from 'node:assert/strict';
import { headRotation } from '../src/dragon-anatomy.js';

// Stage one straight drop in a cleared central shaft. Both the encounter and
// the rebound use the fitted asset, normal physics and the usual event handler.
export function dropAt([x,y]) {
  const q=window.__crystalWell,{game:g,world:w}=q;
  q.reset();q.suspendRendering();q.freeze();
  const ids=w.records.filter(({p,k})=>Math.hypot(p.x,p.y)<7.6+.45*Math.sin(p.x*2+k)).map(r=>r.id);
  for(const id of ids)g.grid[id]=0;
  g.remaining-=ids.length;
  w.removeCrystals(ids);
  g.state='playing';g.time=.15;
  Object.assign(g.ball,{x,y,z:1.5,vx:0,vy:0,vz:-7.4});
  Object.assign(g.shield,{x:-5.3,y:4.65,targetX:-5.3,targetY:4.65});
  q.refresh();
}

export async function checkDragon(page){
  const results=[];
  for(const point of [[-4.2,.45],[0,0],[4,-3.35]]) {
    await page.evaluate(dropAt,point);
    const hit=await page.evaluate(()=>{
      const q=window.__crystalWell,g=q.game,w=q.world;
      let event;
      for(let i=0;i<200&&!event;i++)event=q.advance(1).find(k=>k==='dragon'||k==='barrier'||k==='crystal');
      const vz=g.ball.vz;
      q.advance(14);
      const response=g.dragonResponse.at(g.time),time=g.time;
      return {event,vz,time,response,matrix:w.dragon.userData.motion.value.toArray(),
        sea:w.sea.impacts.some(v=>v.z>0),score:g.score};
    });
    assert.equal(hit.event,'dragon');
    assert.ok(hit.sea && hit.vz>0 && hit.response.drop>.22 && hit.response.blink>.48);
    assert.equal(hit.score,0);
    const expected=headRotation(hit.time,hit.response);
    assert.ok(hit.matrix.every((v,i)=>Math.abs(v-expected[i])<1e-9));
    if(point[0]<0){
      await page.evaluate(()=>window.__crystalWell.drawFrame());
      await page.screenshot({path:'artifacts/dragon-impact.png'});
    }
    results.push({point,turn:hit.response.turn,drop:hit.response.drop,rebound:hit.vz});
  }
  assert.ok(results[0].turn<-.5 && Math.abs(results[1].turn)<.14 && results[2].turn>.5);
  const reset=await page.evaluate(()=>{
    const q=window.__crystalWell,g=q.game;
    q.reset();q.freeze();q.refresh();
    return !g.dragonResponse.at(0)&&g.dragonResponse.hits.length===0;
  });
  assert.ok(reset);
  return results;
}
