import assert from 'node:assert/strict';
import { RULES } from '../src/physics.js';

// Run in the landscape mobile viewport. Compare actual pixels at the
// projection against the same frame without the guide or its riser.
export async function checkBeacons(page){
  const result=await page.evaluate(z=>{
    const q=window.__crystalWell,{game:g,world:w,renderer,hud}=q;
    q.reset();q.freeze();
    const beacon=w.guides;
    const orb=g.spawnPickup({x:2.1,y:1.55,z:4.2},'slow');
    const point=w.shield.position.clone().set(orb.x,orb.y,z);
    const V=point.constructor;
    const samples=[];
    for(const t of [.1,60,120,180]){
      g.time=t;q.refresh();
      const ghost=new V().fromArray(beacon.instanceMatrix.array,12);
      const aim=point.clone().project(q.topCamera);
      const gap=aim.y-w.bubbles[0].position.clone().project(q.topCamera).y;
      samples.push({error:ghost.distanceTo(point),px:gap*hud.height/2});
    }
    const aim=point.clone().project(q.topCamera);
    const gl=renderer.getContext(),dpr=renderer.getPixelRatio();
    const read=()=>{
      q.drawFrame();
      const dst=new Uint8Array(44*44*4);
      gl.readPixels(Math.round((aim.x+1)*hud.mainWidth*.5*dpr)-22,Math.round((aim.y+1)*hud.height*.5*dpr)-22,
        44,44,gl.RGBA,gl.UNSIGNED_BYTE,dst);
      return dst;
    };
    const shown=read();beacon.visible=false;
    const hidden=read();
    let changed=0;
    for(let j=0;j<shown.length;j+=4){
      if([0,1,2].some(k=>Math.abs(shown[j+k]-hidden[j+k])>25))changed++;
    }
    const angle=beacon.layers.test(q.topCamera.layers)&&!beacon.layers.test(q.sideCamera.layers);
    const state=beacon.geometry.attributes.aApproach;
    const initial=state.getX(0),outside=state.getY(0);
    g.aim(orb.x,orb.y);q.advance(120);
    const after=state.getX(0),aligned=state.getY(0);
    const smaller=aim.y-w.bubbles[0].position.clone().project(q.topCamera).y;
    q.advance(370);
    const collected=orb.collected&&g.effects.slow>0&&!beacon.visible;

    g.spawnPickup({x:-4,y:0,z:z-.01},'wide');q.advance(1);
    const missed=!beacon.visible&&beacon.count===0&&g.effects.wide===0;
    g.state='playing';g.loseBall();q.refresh();
    const lives=hud.lives.material.uniforms;
    const loss=lives.uLives.value===2&&lives.uLoss.value>0;
    q.advance(65);
    const spent=lives.uLoss.value===0&&lives.uLives.value===2;
    q.reset();q.freeze();q.refresh();
    const clean=lives.uLives.value===3&&lives.uLoss.value===0&&!beacon.visible;
    return {samples,changed,angle,initial,after,outside,aligned,nearGap:smaller*hud.height/2,
      collected,missed,loss,spent,clean};
  },RULES.shieldZ);
  assert.ok(result.angle&&result.samples.every(v=>v.error<1e-5&&v.px>20));
  assert.ok(result.changed>80,'No visible guide at the predicted catch position');
  assert.ok(result.nearGap>0&&result.nearGap<result.samples[0].px);
  assert.ok(Math.abs(result.initial-result.after-1)<1e-5);
  assert.equal(result.outside,0);
  assert.equal(result.aligned,1);
  assert.ok(result.collected&&result.missed&&result.loss&&result.spent&&result.clean);
  return result;
}
