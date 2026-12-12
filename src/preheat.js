// The first portrait uses the dragon, sky and jewel. Compile later materials
// in short idle turns after it is visible. A render target changes the output
// transform, so warming only the main camera misses the entire side pass.
export function preheat(renderer,world,hud,vfx,main,side,target,composite,screen,opening,enabled){
  const jobs=[];
  const scene=world.scene;
  const add=(name,node,camera=main,root=scene,buffer=null)=>{
    jobs.push({name,node,camera,root,buffer});
  };
  const other=(name,node)=>add('side/'+name,node,side,scene,target);
  const ui=(name,node)=>add('ui/'+name,node,hud.camera,hud.scene);
  if(!opening.short){
    add('flight ribbon',opening.jewel);
    add('seal wave',opening.wave);
  }
  add('water',world.sea.mesh);
  add('field',world.crystals);
  add('crown',world.rim.userData.mount);
  add('shield',world.shield);
  ui('score',hud.scoreGroup);
  ui('lives',hud.lives);
  ui('plate',hud.scoreShade);
  ui('keys',hud.buttons.pause);
  ui('progress',hud.progress);
  if(matchMedia('(any-pointer: coarse)').matches||navigator.maxTouchPoints)ui('pad',hud.shieldPad);
  add('split',composite,screen,composite);
  other('dragon',world.dragon);
  other('sky',world.sky);
  other('water',world.sea.mesh);
  other('field',world.sideCrystals);
  other('crown',world.rim.userData.mount);
  other('shield',world.shield);
  const entryJobs=jobs.length;
  add('flight',world.ghost);
  add('trail',vfx.object);
  other('flight',world.ball);
  other('halo',world.ballHalo);
  other('trail',vfx.object);
  add('return',world.predictor);
  add('drop',world.bubbles[0]);
  add('guide',world.guides);
  other('drop',world.bubbles[0]);
  ui('spell',hud.effectIcons.wide);

  const parallel=renderer.extensions.has('KHR_parallel_shader_compile');
  const idle=typeof window.requestIdleCallback==='function';
  const stats={total:jobs.length,issued:0,parallel,maxMs:0,failed:0};
  let ticket=null;
  function schedule(){
    if(ticket!==null||!jobs.length||!enabled())return;
    ticket=idle?window.requestIdleCallback(run,{timeout:46}):setTimeout(run,28);
  }
  function run(deadline){
    ticket=null;
    if(!enabled())return;
    if(deadline&&!deadline.didTimeout&&deadline.timeRemaining()<3){schedule();return;}
    // Keep the number of compilations small even on browsers whose timer
    // precision is coarser than an individual job. Yield between slices.
    const start=performance.now();
    const budget=deadline&&!deadline.didTimeout?Math.min(4,deadline.timeRemaining()-1):4;
    for(let n=0;n<4&&jobs.length;n++){
      issue(jobs.shift());
      if(performance.now()-start>=budget)break;
    }
    schedule();
  }
  function issue({node,camera,root,buffer,name}){
    const before=performance.now(),saved=renderer.getRenderTarget();
    try{
      if(buffer)renderer.setRenderTarget(buffer);
      if(parallel)renderer.compileAsync(node,camera,root).catch(()=>{stats.failed++;});
      else renderer.compile(node,camera,root);
    }catch{
      // Preheating is optional. A driver that refuses this submission can
      // still compile on demand when the mesh is actually rendered.
      stats.failed++;
    }finally{
      if(buffer)renderer.setRenderTarget(saved);
    }
    stats.issued++;
    stats.last=name;
    stats.maxMs=Math.max(stats.maxMs,performance.now()-before);
  }
  // A slow GPU can otherwise accumulate many nearly identical portrait
  // frames while the CPU is compiling. Never wait on a fence: try again on
  // the next animation frame. Skipping the shot bypasses this gate entirely.
  const gl=renderer.getContext(),pending=[];
  let lastDraw=-Infinity;
  function canDraw(now){
    if(pending.length<2)return true;
    // Still show a new pose when a driver reports completions very late.
    if(now-lastDraw<175&&gl.clientWaitSync(pending[0],0,0)===gl.TIMEOUT_EXPIRED)return false;
    gl.deleteSync(pending.shift());
    return true;
  }
  function submitted(now){
    lastDraw=now;
    const token=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);
    if(token)pending.push(token);
  }
  function handoff(){
    for(const token of pending)gl.deleteSync(token);
    pending.length=0;
    // Never hold the first serve for the queue. Once the game is visible,
    // only flight and pickup materials can still benefit from idle time.
    if(ticket!==null){
      if(idle)window.cancelIdleCallback(ticket);
      else clearTimeout(ticket);
    }
    ticket=null;
    if(stats.issued<entryJobs)jobs.splice(0,entryJobs-stats.issued);
  }
  return {schedule,canDraw,submitted,handoff,stats};
}
