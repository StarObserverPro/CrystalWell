import test from 'node:test';
import assert from 'node:assert/strict';
import { DragonResponse } from '../src/dragon-response.js';
import { headRotation, moveHeadPoint, refineNormal, refineProfile } from '../src/dragon-anatomy.js';
import { dragonBrow, dragonPose, installDragonSurface } from '../src/dragon-shape.js';
import { CrystalWellGame, RULES } from '../src/physics.js';

function strike(x, speed=RULES.ballSpeed) {
  const r=new DragonResponse();
  r.strike(1,x,0,-5,speed,RULES.ballSpeed);
  return r;
}

test('profile narrows the muzzle more than the eyes and leaves the coil and heights alone',()=>{
  const width=(fore,side,w)=>{
    const x=-.334+side*.982+fore*.189,y=.254+side*.189-fore*.982;
    const [u,v,z]=refineProfile(x,y,-7,w);
    assert.equal(z,-7);
    assert.ok(Math.abs(.189*(x-u)-.982*(y-v))<1e-10);
    return Math.hypot(u+.334-.189*fore,v-.254+.982*fore)/Math.hypot(side*.982,side*.189);
  };
  assert.ok(width(0,3.3,1)>.93 && width(0,3.3,1)<.95);
  assert.ok(width(4.5,2,1)>.90 && width(4.5,2,1)<.91);
  assert.ok(width(-4,11,1)>.96);
  assert.deepEqual(refineProfile(3,-2,-9,0),[3,-2,-9]);
  const n=refineNormal(4,1,1,.65,.2,-.3);
  assert.ok(Math.abs(Math.hypot(...n)-1)<1e-12);
});

test('opposite sides recoil in opposite directions and settle on the original idle pose',()=>{
  const left=strike(-5),right=strike(5);
  const peak=right.at(1.115);
  assert.ok(left.at(1.115).turn<-.9 && peak.turn>.9 && peak.blink>.8);
  assert.ok(peak.drop>strike(5,1.2).at(1.115).drop);
  assert.ok(right.at(1.45).turn<0 && right.at(1.45).blink===0 && right.at(1.45).flare>0);
  assert.deepEqual(headRotation(1,right.at(1)),headRotation(1));
  assert.equal(right.at(2),null);
  assert.deepEqual(headRotation(2,right.at(2)),headRotation(2));
  assert.equal(strike(0,-1).at(1.1),null);
});

test('contact chatter does not keep restarting the flinch and consecutive impacts stay bounded',()=>{
  const r=strike(4);
  r.strike(1.01,-4,0,-6,7,RULES.ballSpeed);
  assert.equal(r.at(1.02).contact.x,4);
  const prior=r.at(1.099);
  r.strike(1.10,-4,0,-5,7,RULES.ballSpeed);
  assert.deepEqual(r.at(1.099),prior,'a new strike cannot cancel the previous 30 Hz sample');
  for(let i=2;i<=32;i++){
    const time=1+i*.1;
    r.strike(time,5,0,-5,7.4,RULES.ballSpeed);
    const p=r.at(time+.025);
    assert.ok(r.hits.length<=10 && p.nod<=1 && Math.abs(p.turn)<=1 && p.drop<=.32);
  }
});

test('water stays independent and restart discards a real brow strike',()=>{
  for(const [x,kind] of [[9,'barrier'],[0,'dragon']]){
    const g=new CrystalWellGame();g.state='playing';g.grid.fill(0);
    Object.assign(g.ball,{x,y:0,z:-3,vx:0,vy:0,vz:-RULES.ballSpeed});
    for(let i=0;i<120 && g.ball.vz<0;i++)g.step(1/120);
    assert.ok(g.ball.vz>0 && g.drainEvents().some(e=>e.type===kind));
    assert.equal(Boolean(g.dragonResponse.at(g.time+.1)),kind==='dragon');
    g.restart();
    assert.equal(g.dragonResponse.at(1),null);
  }
});

test('a moving contact uses the same corrected vertex, rotation and drop as the visible brow',()=>{
  installDragonSurface([1,0,-5],[1]);
  const t=34/30,r=strike(4),pose=r.at(t);
  const v=dragonPose(t),point=refineProfile(1,0,-5,1);
  const rest=moveHeadPoint(...point,1,headRotation(t));
  const p=moveHeadPoint(...point,1,headRotation(t,pose),pose.drop);
  const sample=(pos,state)=>dragonBrow(pos[0]+v.x,pos[1]+v.y,t,state);
  const idle=sample(rest);
  const hit=sample(p,r);
  assert.ok(idle.inside && Math.abs(idle.z-rest[2])<1e-5);
  assert.ok(hit.inside && Math.abs(hit.z-p[2])<1e-5 && hit.z<idle.z-.22);
  assert.equal(sample(rest).z,idle.z,'same-tick reset invalidates the pose cache');
});
