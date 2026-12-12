import assert from 'node:assert/strict';

// The two view buffers do not use the same instance order. Check the actual
// uploaded values after a real serve rather than comparing order indices.
export async function checkTide(page){
  const result=await page.evaluate(()=>{
    const q=window.__crystalWell,{game:g,world:w,hud,renderer}=q;
    q.reset();q.freeze();g.launch();
    let hit=false;
    for(let i=0;i<180&&!hit;i++)hit=q.advance(1).includes('crystal');
    q.advance(16);q.drawFrame();
    const samples=[w.crystals,w.sideCrystals].map(mesh=>{
      const {order}=mesh.userData,buffer=mesh.geometry.attributes.aEcho.array;
      let active=0,errors=0;
      for(let i=0;i<mesh.count;i++){
        const j=order[i].id*4;
        for(let c=0;c<4;c++)if(buffer[4*i+c]!==w.waves.arrival[j+c])errors++;
        if(buffer[4*i+2]>0&&buffer[4*i]<=g.time)active++;
      }
      return {active,errors};
    });

    // Start at the shield. Compare actual rebound pixels with and without the particle pass.
    q.reset();q.freeze();g.state='playing';
    Object.assign(g.ball,{x:.45,y:g.shield.y,z:10.18,vx:0,vy:0,vz:7.4});
    const rebound=q.advance(13).includes('shield');
    const motes=w.scene.children.find(o=>o.isPoints&&o.material.uniforms?.uCore);
    const center=()=>{
      q.refresh();q.drawFrame();
      const p=w.ghost.position.clone().project(q.topCamera),dpr=renderer.getPixelRatio();
      const gl=renderer.getContext(),pixel=new Uint8Array(4);
      gl.readPixels(Math.floor((p.x+1)*hud.mainWidth*dpr/2),Math.floor((p.y+1)*innerHeight*dpr/2),
        1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
      return [...pixel.slice(0,3)];
    };
    const motesDrawn=motes.visible,lit=center();
    motes.visible=false;
    const plain=center();

    // Stagger collection by two physics ticks so that pool slots are reused.
    q.reset();q.freeze();
    const kinds=['wide','slow','bind','treasure'];
    kinds.forEach((kind,i)=>g.spawnPickup({x:0,y:g.shield.y,z:10.55-(1+2*i)*1.65/120+.001},kind));
    q.refresh();
    const glyphs=w.bubbles.filter(o=>o.visible).map(o=>o.userData.current.userData.kind);
    const pickups=q.advance(8).filter(x=>x==='pickup').length;
    q.drawFrame();
    const icons=Object.values(hud.effectIcons);
    const gauges=icons.map(o=>o.children[0].material.uniforms.uFill.value);
    const active=icons.every(o=>o.visible);
    const score=g.score;
    g.launch();q.advance(12);
    const after=icons.map(o=>o.children[0].material.uniforms.uFill.value);
    q.reset();q.freeze();q.refresh();
    const clean=!icons.some(o=>o.visible)&&!w.bubbles.some(o=>o.visible)&&w.waves.arrival.every(x=>x===0);
    return {hit,samples,rebound,motesDrawn,lit,plain,glyphs,pickups,gauges,active,score,after,clean};
  });
  assert.ok(result.hit && result.samples.every(x=>x.active>0 && x.errors===0),JSON.stringify(result.samples));
  assert.ok(result.rebound && result.motesDrawn);
  assert.ok(result.lit.every((c,i)=>Math.abs(c-result.plain[i])<=2),'Sparks covered the ball centre');
  assert.deepEqual(result.glyphs,['wide','slow','bind','treasure']);
  assert.equal(result.pickups,4);
  assert.equal(result.score,800);
  assert.ok(result.active && result.clean);
  assert.deepEqual(result.gauges,[1,1,2/3]);
  assert.ok(result.after[0]<1&&result.after[1]<1&&result.after[2]===2/3);
  return result;
}
