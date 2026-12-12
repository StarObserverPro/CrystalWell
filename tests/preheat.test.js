import test from 'node:test';
import assert from 'node:assert/strict';
import { preheat } from '../src/preheat.js';

// A controlled idle queue exercises the paths unavailable in headless Chromium.
// These are submissions, not evidence of physical GPU completion.
function setup(t,parallel=false){
  const queue=new Map(),calls=[],retired=[];
  let id=0,enabled=true,buffer='screen';
  const win=globalThis.window,media=globalThis.matchMedia;
  globalThis.matchMedia=()=>({matches:true});
  globalThis.window={
    requestIdleCallback(fn){queue.set(++id,fn);return id;},
    cancelIdleCallback(i){queue.delete(i);}
  };
  t.after(()=>{
    if(win===undefined)delete globalThis.window;else globalThis.window=win;
    if(media===undefined)delete globalThis.matchMedia;else globalThis.matchMedia=media;
  });
  const gl={TIMEOUT_EXPIRED:1,fenceSync:()=>++id,deleteSync:token=>retired.push(token),
    clientWaitSync(token,flags,wait){assert.equal(wait,0);return 1;}};
  const renderer={getContext:()=>gl,getRenderTarget:()=>buffer,setRenderTarget:v=>buffer=v,
    extensions:{has:()=>parallel},
    compile(node,camera){
      calls.push([camera,buffer,node,'sync']);
      if(node==='dragon')throw Error('driver unavailable');
    },
    async compileAsync(node,camera){calls.push([camera,buffer,node,'async']);}};
  const world={sea:{},rim:{userData:{}},dragon:'dragon',bubbles:['orb'],guides:'guide',shield:'shield'};
  const hud={buttons:{},effectIcons:{},camera:'ui'};
  const heat=preheat(renderer,world,hud,{},'main','side','texture',{},'quad',{short:false},()=>enabled);
  function step(){
    const [key,next]=queue.entries().next().value;
    queue.delete(key);
    next({didTimeout:false,timeRemaining:()=>10});
    assert.equal(buffer,'screen');
  }
  return {heat,queue,calls,retired,step,setActive:v=>enabled=v};
}

test('idle preheat restores the screen after a failed side submission and yields between jobs',t=>{
  const {heat,queue,calls,step}=setup(t);
  heat.schedule();heat.schedule();
  assert.equal(queue.size,1);
  step();
  assert.ok(calls.length>0&&calls.length<=4);
  while(queue.size)step();
  assert.equal(heat.stats.failed,1);
  assert.equal(heat.stats.issued,heat.stats.total);
  assert.ok(calls.every(([camera,target,,path])=>path==='sync'&&target===(camera==='side'?'texture':'screen')));
  assert.ok(calls.some(([,,node])=>node==='guide'));
});

test('skip retires outstanding frames, cancels the idle turn and keeps only later play jobs',t=>{
  const {heat,queue,calls,retired,step,setActive}=setup(t,true);
  heat.submitted(0);heat.submitted(16);
  assert.equal(heat.canDraw(32),false);
  assert.equal(heat.canDraw(192),true);
  heat.submitted(192);
  heat.schedule();heat.handoff();
  assert.equal(retired.length,3);
  assert.equal(queue.size,0);
  assert.equal(heat.canDraw(193),true);
  heat.schedule();setActive(false);step();
  assert.equal(calls.length,0);
  setActive(true);heat.schedule();
  while(queue.size)step();
  assert.ok(calls.every(([,,node,path])=>node!=='dragon'&&node!=='shield'&&path==='async'));
  assert.ok(calls.some(([,,node])=>node==='guide'));
});
