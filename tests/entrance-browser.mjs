import assert from 'node:assert/strict';

// Run after the original desktop budget sample. The opening uses the same scene,
// so taking it first would warm the renderer and change those counters.
export async function checkEntrance(page) {
  const start=await page.evaluate(async()=>{
    const q=window.__crystalWell,world=q.world;
    const before=[q.game.time,q.game.remaining,q.game.lives,q.game.score];
    q.introAt(.22);
    const title=document.querySelector('#inscription h1');
    await document.fonts.ready;
    const label=title.getBoundingClientRect();
    return {title:title.textContent,font:[...document.fonts].some(f=>f.family.includes('Well Inscription')&&f.status==='loaded'),
      titleFits:label.left>=0 && label.right<innerWidth*.5,portrait:world.portrait.value,
      identity:world.dragon.userData.ready,shield:world.shield.visible,bricks:world.crystals.visible,
      before,after:[q.game.time,q.game.remaining,q.game.lives,q.game.score],
      calls:q.renderer.info.render.calls,triangles:q.renderer.info.render.triangles};
  });
  assert.equal(start.title,'水晶之井');
  assert.ok(start.font && start.titleFits && start.portrait===1 && start.identity);
  assert.ok(!start.shield && !start.bricks && start.triangles<30000 && start.calls<5);
  assert.deepEqual(start.before,start.after);
  await page.screenshot({path:'artifacts/awakening.png'});
  await page.keyboard.press('Space');
  const stopped=()=>page.evaluate(()=>{
    const {game,world,opening}=window.__crystalWell;
    return !opening.active&&game.held&&game.state==='ready'&&world.crystals.visible&&world.shield.visible&&
      !opening.jewel.visible&&!opening.wave.visible&&world.portrait.value===0 && world.rim.userData.mount.scale.x===1 &&
      !document.querySelector('#app').classList.contains('opening');
  });
  assert.ok(await stopped(),'Space skips without launching');
  const handoff=await page.evaluate(()=>{
    const q=window.__crystalWell, w=q.world;
    const before=q.game.time;
    q.introAt(.55);
    const jewel=q.opening.jewel.material.uniforms.frame.value;
    const brow=q.opening.brow.clone().project(q.opening.camera);
    const landing=Math.hypot(jewel.x-brow.x,jewel.y-brow.y);
    q.introAt(.609);
    const wave=q.opening.wave.visible&&!q.opening.jewel.visible;
    q.introAt(.83);
    const mid=w.crystals.material.uniforms.uSeal.value;
    q.introAt(1);
    const camera=q.opening.camera,main=q.topCamera;
    const fraction=document.querySelector('#main-panel').getBoundingClientRect().width/innerWidth;
    let error=0;
    for(const [x,y,z] of [[0,0,0],[5,6,10.55],[-6,-5,-3]]){
      const point=main.position.clone().set(x,y,z);
      const a=point.clone().project(camera),b=point.project(main);
      error=Math.max(error,Math.abs(a.x+1-(b.x+1)*fraction),Math.abs(a.y-b.y));
    }
    return {error,mid,landing,wave,clean:!q.opening.wave.visible&&w.rim.userData.mount.rotation.z===0&&
      q.game.hits===0&&q.game.score===0&&q.game.time===before};
  });
  assert.ok(handoff.landing<.004&&handoff.wave&&handoff.clean,JSON.stringify(handoff));
  assert.ok(handoff.mid>0 && handoff.mid<1 && handoff.error<1e-6);
  await page.mouse.click(180,220);
  assert.ok(await stopped(),'pointer skip does not become a release');
  await page.evaluate(()=>{const q=window.__crystalWell;q.reset();q.game.time=.65;q.freeze();q.refresh();});
  return {start,handoff};
}

// Project the same ball center onto a brass compass point from either side.
// In the rear sample the metal must survive. In front the center must be red.
// The third sample is a real return viewed through the shield's clear center.
export async function checkDepthOrder(page) {
  const frames={};
  for(const [name,x,z] of [['behind',1.24,9.65],['inFront',1.24,11.55],['lens',0,9.65]]){
    frames[name]=await page.evaluate(([x,z])=>{
      const q=window.__crystalWell,{game:g,world:w,topCamera:cam,renderer}=q;
      q.reset();q.freeze();g.state='playing';g.time=0;
      Object.assign(g.shield,{x:0,y:0,targetX:0,targetY:0});
      q.refresh();
      const p=w.shield.position.clone();p.x=x;
      const ray=cam.getWorldDirection(p.clone());
      const center=p.clone().addScaledVector(ray,(z-p.z)/ray.z);
      Object.assign(g.ball,{x:center.x,y:center.y,z,vx:0,vy:0,vz:6});
      q.refresh();q.drawFrame();
      const gl=renderer.getContext(),dpr=renderer.getPixelRatio();
      const width=document.querySelector('#main-panel').getBoundingClientRect().width;
      const sample=point=>{
        const v=point.clone().project(cam),pixel=new Uint8Array(4);
        gl.readPixels(Math.floor((v.x+1)*width*dpr/2),Math.floor((v.y+1)*innerHeight*dpr/2),
          1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
        return Array.from(pixel).slice(0,3);
      };
      return {rgb:sample(p),coreWrites:w.ghost.children[1].material.depthWrite,
        depth:[w.ghost.children[1],w.ghost.children[0],w.ball,w.ballHalo,w.predictor,w.heldCore,w.holdMaterial]
          .every(o=>(o.material||o).depthTest),radius:g.ball.radius};
    },[x,z]);
    if(name==='behind')await page.screenshot({path:'artifacts/shield-over-ball.png'});
  }
  const redness=sample=>sample.rgb[0]-sample.rgb[1];
  assert.ok(Object.values(frames).every(f=>f.coreWrites&&f.depth&&f.radius===.34));
  assert.ok(redness(frames.inFront)>100 && redness(frames.lens)>64 &&
    redness(frames.behind)<redness(frames.inFront)-52,'Opaque metal and glass must occlude differently '+JSON.stringify(frames));
  await page.evaluate(()=>{const q=window.__crystalWell;q.reset();q.freeze();q.refresh();});
  return frames;
}
