import * as THREE from 'three';
import { RULES, clamp } from './physics.js';
import { AdventureGame } from './gameplay.js';
import { QUALITY, pixelRatio, sideTargetSize } from './quality.js';
import { SculptedHUD } from './hud-3d.js';
import { CrystalWorld } from './world.js';
import { composition, MAIN_FOCUS_Z, sideViewDistance } from './composition.js';
import { viewBasis, depthHeat, FrameMeter } from './visual-math.js';
import { Opening } from './opening.js';
import { JEWELS } from './pickups.js';
import { MagicMotes } from './vfx.js';

const app = document.getElementById('app');
const mainPanel = document.getElementById('main-panel');
const sidePanel = document.getElementById('side-panel');
const padElement = document.getElementById('shield-pad');
const coarsePointer = matchMedia('(any-pointer: coarse)');
const elements = {
  pause: document.getElementById('pause'), sound: document.getElementById('sound'),
  restart: document.getElementById('restart'), center: document.getElementById('center-action'),
  fps: document.getElementById('fps-readout'), status: document.getElementById('game-status'),
};
const errorPanel = document.getElementById('error-panel');
const frameMeter = new FrameMeter();

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false,
    powerPreference: 'high-performance', stencil: false });
} catch (error) {
  errorPanel.hidden = false;
  errorPanel.textContent = '此设备无法开启 WebGL 3D';
  throw error;
}

renderer.setSize(Math.max(1, app.clientWidth), Math.max(1, app.clientHeight), false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.02;
renderer.info.autoReset = false;
renderer.autoClear = false;
renderer.domElement.className = 'stage';
renderer.domElement.setAttribute('aria-hidden', 'true');
app.prepend(renderer.domElement);

const game = new AdventureGame();
const scene = new THREE.Scene();
const world = new CrystalWorld(scene, game);

const vfx = new MagicMotes(scene,world.tracking,world.heldCore);
const hud = new SculptedHUD(renderer, game, elements);
hud.scene.environment=scene.environment;
let assetsReady=false;
world.dragon.userData.readyPromise.then(()=>{
  assetsReady=true;
  if (renderSuspended || skipRequested) opening.finish();
  previousTime=performance.now();
  world.update(0,game.time);updateHud();
  lastSideFrame=-1e5;
  app.classList.add('ready');
}).catch(error=>{
  paused=true;errorPanel.hidden=false;errorPanel.textContent='龙模型加载失败，请刷新重试';console.error(error);
});
const topCamera = new THREE.OrthographicCamera(-13, 13, 12, -12, .1, 260);
topCamera.position.set(0, 0, 32);
topCamera.up.set(0, 1, 0);
topCamera.lookAt(0, 0, 0);
topCamera.layers.enable(1); // main ball and landing cue
const sideCamera = new THREE.PerspectiveCamera(42, 1, .1, 180);
sideCamera.up.set(0, 0, 1);
sideCamera.layers.enable(2); // smaller perspective ball at the same physical position

const sideTarget = new THREE.WebGLRenderTarget(320, 480, {
  depthBuffer: true, stencilBuffer: false,
  minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
  generateMipmaps: false,
});
sideTarget.texture.colorSpace = THREE.SRGBColorSpace;
const screenScene = new THREE.Scene();
const screenCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, .1, 10);
screenCamera.position.z = 2;
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2),
  new THREE.MeshBasicMaterial({ map: sideTarget.texture, depthTest: false, depthWrite: false,
    toneMapped: false, color:0xffffff }));
screenScene.add(quad);

let paused = false;
let simulationFrozen = false;
let renderSuspended = new URLSearchParams(location.search).has('qa') && new URLSearchParams(location.search).has('staticQA');
let playingLandscape = true;
let previousTime = performance.now();
let accumulator = 0;
let lastSideFrame = -1e5;
let lastMoteTime = 0;
let lastWinBurst = 0;
let width = 1, height = 1, mainWidth = 1, sideWidth = 1;
let sideHeight = 1;
let sideFps = 18;
let sideDistance = 40;
const cameraTarget = new THREE.Vector3(0, 0, MAIN_FOCUS_Z);
const sideFocus = new THREE.Vector3(0, 0, .3);
const raycaster = new THREE.Raycaster();
const shieldPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), -RULES.shieldZ);
const pointer = new THREE.Vector2();
const hitPoint = new THREE.Vector3();
let aimSurface = null;
let pointerGesture = null;
let mainBounds, padBounds, cameraBasis;
const keys = new Set();
const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
world.crystals.material.uniforms.uMotion.value=+!reducedMotion;
const opening=new Opening(world,app,reducedMotion);
// Keep the portrait cheap. On drivers with background compilation, start one
// group of later shaders per interval, after the first visible portrait.
const warmup=renderer.extensions.has('KHR_parallel_shader_compile') ? [
  [.08,world.crystals,topCamera,scene], [.14,world.sea.mesh,topCamera,scene],
  [.21,world.rim.userData.mount,topCamera,scene], [.28,world.shield,topCamera,scene],
  [.35,hud.scene,hud.camera,hud.scene], [.42,world.bubbles[0],topCamera,scene],
  [.49,world.ghost,topCamera,scene]
] : [];
let skipRequested=false;
let soundEnabled = true;
let audioContext = null;

function initAudio() {
  if (!soundEnabled) return;
  if (!audioContext) {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (Audio) audioContext = new Audio();
  }
  audioContext?.resume().catch(() => {});
}
function chime(type, extra = 0) {
  if (!audioContext || !soundEnabled || audioContext.state !== 'running') return;
  const now = audioContext.currentTime;
  const oscillator = audioContext.createOscillator();
  const volume = audioContext.createGain();
  oscillator.type = type === 'crystal' ? 'sine' : type === 'miss' ? 'triangle' : 'sine';
  const start = type === 'shield' ? 460 : type === 'dragon' ? 190 : type === 'miss' ? 230 : 790;
  oscillator.frequency.setValueAtTime(start + extra * 7, now);
  oscillator.frequency.exponentialRampToValueAtTime(type === 'miss' ? 90 : start * 1.45, now + .12);
  volume.gain.setValueAtTime(.0001, now);
  volume.gain.exponentialRampToValueAtTime(type === 'miss' ? .09 : .035, now + .008);
  volume.gain.exponentialRampToValueAtTime(.0001, now + .17);
  oscillator.connect(volume).connect(audioContext.destination);
  oscillator.start(now); oscillator.stop(now + .18);
}

function updateHud(now = performance.now()) {
  hud.update(now / 1000, paused, soundEnabled, playingLandscape, frameMeter.value);
  const showPad = canAim() && (coarsePointer.matches || navigator.maxTouchPoints > 0);
  if (hud.shieldPad.visible !== showPad) {
    hud.shieldPad.visible = showPad;
    padElement.inert = !showPad;
    if (!showPad && pointerGesture?.surface === padElement) cancelGesture();
  }
  if (showPad) hud.shieldPad.track(game, cameraBasis, pointerGesture?.surface === padElement);
}

function resize() {
  const bounds = app.getBoundingClientRect();
  if(opening.active)opening.last=null;
  if (bounds.width !== width || bounds.height !== height) cancelGesture();
  width = Math.max(1, Math.floor(bounds.width));
  height = Math.max(1, Math.floor(bounds.height));
  const layout=composition(width,height);
  mainWidth=layout.mainWidth;sideWidth=layout.sideWidth;
  app.style.setProperty('--split',mainWidth+'px');
  mainPanel.style.width=`${mainWidth}px`;sidePanel.style.left=`${mainWidth}px`;
  mainBounds = mainPanel.getBoundingClientRect();
  padBounds = padElement.getBoundingClientRect();
  hud.shieldPad.layout(padBounds, bounds);
  const dpr=pixelRatio(window.devicePixelRatio||1,coarsePointer.matches,width,height);
  renderer.setDrawingBufferSize(width,height,dpr);
  playingLandscape = window.innerWidth > window.innerHeight;
  const aspect = mainWidth / height;
  const halfHeight = layout.halfHeight;
  topCamera.left = -halfHeight * aspect;
  topCamera.right = halfHeight * aspect;
  topCamera.top = halfHeight + layout.centerY;
  topCamera.bottom = -halfHeight + layout.centerY;
  topCamera.updateProjectionMatrix();
  sideHeight = height; // HUD overlays the scene; no reserved mobile header strip.
  const sideAspect = sideWidth / sideHeight;
  const [tw, th] = sideTargetSize(sideWidth, sideHeight);
  sideTarget.setSize(tw, th);
  sideCamera.aspect = tw / th;
  // On a short screen the top HUD needs a clear strip above the far lip.
  const drop=height<560?Math.max(0,52-height*.055):0;
  sideCamera.setViewOffset(tw,th,0,-drop*th/height,tw,th);
  sideDistance = sideViewDistance(sideAspect,sideCamera.fov);
  updateCameras();
  frameMeter.reset();
  sideFps = matchMedia('(pointer: coarse)').matches ? QUALITY.sideTouchHz : QUALITY.sideDesktopHz;
  hud.resize(width, height, mainWidth);
  updateHud();
  lastSideFrame = -1e5;
}

const releaseView=new THREE.Quaternion().setFromRotationMatrix(
  new THREE.Matrix4().lookAt(new THREE.Vector3(.94,-.28,.27),new THREE.Vector3(),new THREE.Vector3(0,0,1)));
const faceFrame=new THREE.Quaternion();
const headAngle=new THREE.Euler();
const portraitTilt=new THREE.Quaternion().setFromEuler(new THREE.Euler(.36,-.16,0));
const releaseProgress=()=>game.state==='won'?clamp((game.time-game.wonAt)/6,0,1):0;

function updateCameras() {
  const won=game.state==='won';
  const basis = viewBasis(won?game.wonAt:game.time, reducedMotion);
  cameraBasis = basis;
  topCamera.position.fromArray(basis.main).multiplyScalar(36).add(cameraTarget);
  topCamera.up.fromArray(basis.up);
  topCamera.lookAt(cameraTarget); topCamera.updateMatrixWorld(true);
  const progress=releaseProgress();
  const pull=THREE.MathUtils.smoothstep(progress,0,.92);
  const rise=THREE.MathUtils.smoothstep(progress,0,1);
  // The full asset spans ~69 units vertically. Follow the face with the
  // secondary camera and leave space for the tail in the main frame.
  if(won){
    topCamera.quaternion.slerp(releaseView,pull);
    topCamera.position.set(0,0,36+73*pull).applyQuaternion(topCamera.quaternion);
    topCamera.position.z+=MAIN_FOCUS_Z+rise*33;
    topCamera.updateMatrixWorld(true);
  }
  const zoom=1/(1+2.52*pull);
  if(topCamera.zoom!==zoom){topCamera.zoom=zoom;topCamera.updateProjectionMatrix();}
  sideCamera.position.fromArray(basis.side).multiplyScalar(sideDistance).add(sideFocus);
  sideCamera.lookAt(sideFocus);
  if(won){
    const lock=THREE.MathUtils.smoothstep(progress,.03,.63);
    faceFrame.setFromEuler(headAngle.set(.40*rise,0,Math.PI*.70*rise)).multiply(portraitTilt);
    sideCamera.quaternion.slerp(faceFrame,lock);
    sideCamera.position.set(0,0,sideDistance*(1+lock*.04)).applyQuaternion(sideCamera.quaternion);
    sideCamera.position.z+=.3+rise*74-lock*9;
  }
  sideCamera.updateMatrixWorld(true);
}
function canAim() {
  return assetsReady && !opening.active && playingLandscape && !paused && game.state !== 'lost' && game.state !== 'won';
}

function reprojectPointer() {
  if (!aimSurface || !canAim()) return;
  if (aimSurface === padElement) {
    const { right, screenUp } = cameraBasis;
    const radius = game.shieldTravelRadius;
    game.aim(radius * (pointer.x * right[0] + pointer.y * screenUp[0]),
      radius * (pointer.x * right[1] + pointer.y * screenUp[1]));
  } else {
    raycaster.setFromCamera(pointer, topCamera);
    if (raycaster.ray.intersectPlane(shieldPlane, hitPoint)) game.aim(hitPoint.x, hitPoint.y);
  }
}

function aimFromPointer(event) {
  aimSurface = event.currentTarget;
  const r = aimSurface === padElement ? padBounds : mainBounds;
  pointer.set((event.clientX - r.left) * 2 / r.width - 1, 1 - (event.clientY - r.top) * 2 / r.height);
  // Captured drags can leave the disc. Clamping radially keeps the thumb direction.
  if (aimSurface === padElement) pointer.clampLength(0, 1);
  else pointer.clampScalar(-1, 1);
  reprojectPointer();
}

function cancelGesture() {
  const owner = pointerGesture;
  pointerGesture = null;
  aimSurface = null;
  if (owner?.surface.hasPointerCapture(owner.id)) owner.surface.releasePointerCapture(owner.id);
}

function ownsGesture(event) {
  return pointerGesture?.id === event.pointerId && pointerGesture.surface === event.currentTarget;
}

function endOpening(){
  if(!opening.active)return;
  if(!assetsReady){skipRequested=true;return;}
  opening.finish();warmup.length=0;cancelGesture();keys.clear();accumulator=0;lastSideFrame=-1e5;
  frameMeter.reset();previousTime=performance.now();
  updateCameras();updateHud();
}
app.addEventListener('pointerdown',event=>{
  if(!opening.active||!playingLandscape||event.button!==0)return;
  // Consume the whole gesture: a skipped title must never also launch a ball.
  event.stopPropagation();event.preventDefault();endOpening();
},true);
for (const surface of [mainPanel, padElement]) {
  surface.addEventListener('pointerdown', event => {
    if (!canAim() || pointerGesture || event.button !== 0) return;
    if (surface === mainPanel && (!event.isPrimary || event.pointerType === 'touch')) return;
    if (surface === padElement && padElement.inert) return;
    document.activeElement?.blur?.();
    pointerGesture = { surface, id: event.pointerId, held: game.held, heldSince: game.heldSince };
    initAudio();
    surface.setPointerCapture(event.pointerId);
    aimFromPointer(event);
  });
  surface.addEventListener('pointermove', event => {
    const hover = !pointerGesture && surface === mainPanel && event.pointerType !== 'touch' && event.isPrimary;
    if (canAim() && (ownsGesture(event) || hover)) aimFromPointer(event);
  });
  surface.addEventListener('pointerup', event => {
    if (!ownsGesture(event)) return;
    const { held, heldSince } = pointerGesture;
    aimFromPointer(event);
    cancelGesture();
    if (surface === mainPanel && event.pointerType === 'mouse' && surface.matches(':hover')) aimSurface = surface;
    if (canAim() && held && game.held && heldSince === game.heldSince) game.launch();
  });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    surface.addEventListener(type, event => { if (ownsGesture(event)) cancelGesture(); });
  }
}
mainPanel.addEventListener('pointerleave', () => {
  if (!pointerGesture && aimSurface === mainPanel) aimSurface = null;
});
window.addEventListener('keydown', event => {
  if(opening.active){
    if(playingLandscape && ['Escape','Enter',' '].includes(event.key)){
      event.preventDefault();if(!event.repeat)endOpening();
    }
    return;
  }
  // A focused accessible control owns Space/Enter; never turn its activation into a shot.
  if(event.key.toLowerCase()==='f' && !event.repeat && !event.ctrlKey && !event.metaKey && !event.altKey){
    hud.fpsGroup.visible=!hud.fpsGroup.visible;
  }
  if (event.target.closest?.('button') && (event.key === ' ' || event.key === 'Enter')) return;
  if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown',' ','Escape'].includes(event.key)) event.preventDefault();
  if (event.key === 'Escape' || event.key.toLowerCase() === 'p') {
    if (!event.repeat && playingLandscape) togglePause();
    return;
  }
  if (event.key.toLowerCase() === 'r' && !event.repeat) { reset(); return; }
  if (paused || !playingLandscape) return;
  keys.add(event.key.toLowerCase());
  if (['arrowleft','arrowright','arrowup','arrowdown','a','s','d','w'].includes(event.key.toLowerCase())) aimSurface = null;
  if (assetsReady && event.key === ' ' && game.held && !event.repeat) { initAudio(); game.launch(); }
});
window.addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
window.addEventListener('blur', () => setPaused(true));
document.addEventListener('visibilitychange', () => {
  if (document.hidden) setPaused(true);
  opening.last=null;
  previousTime = performance.now(); frameMeter.reset();
});

function reset() {
  endOpening();
  game.restart(); world.resetField(); vfx.clear();world.sea.reset();
  lastMoteTime=lastWinBurst=0;
  elements.pause.setAttribute('aria-label','暂停游戏');elements.pause.title='暂停游戏 (Esc)';
  cancelGesture(); accumulator = 0; lastSideFrame = -1e5; keys.clear();
  frameMeter.reset(); updateCameras(); paused = false; simulationFrozen = false;
  world.update(0, game.time); updateHud();
}
function setPaused(value) {
  if(opening.active || !assetsReady)return;
  if (game.state === 'lost' || game.state === 'won') return;
  paused = value; lastSideFrame=-1e5; keys.clear(); cancelGesture(); accumulator = 0;
  previousTime = performance.now(); frameMeter.reset(); updateHud();
  elements.pause.setAttribute('aria-label', paused ? '继续游戏' : '暂停游戏');
  elements.pause.title=paused?'继续游戏 (Esc)':'暂停游戏 (Esc)';
}
function togglePause() { setPaused(!paused); }
elements.restart.addEventListener('click', () => { initAudio(); reset(); });
elements.center.addEventListener('click', () => {
  initAudio(); if (game.state === 'lost' || game.state === 'won') reset(); else setPaused(false);
});
elements.pause.addEventListener('click', () => togglePause());
elements.sound.addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  elements.sound.setAttribute('aria-label', soundEnabled ? '关闭声音' : '开启声音');
  elements.sound.title=soundEnabled?'关闭声音':'开启声音';
  if (soundEnabled) initAudio();
  updateHud();
});
// Pointer activation returns keyboard control to the game. Tab activation retains focus.
for (const control of [elements.pause, elements.sound, elements.restart, elements.center]) {
  control.addEventListener('click', event => { if (event.detail > 0) control.blur(); });
}
const observer = new ResizeObserver(resize);
observer.observe(app);
window.addEventListener('resize', resize);
coarsePointer.addEventListener('change', resize);
resize();
updateHud();

function handleEvent(event) {
  if (['crystal', 'collapse', 'resonance'].includes(event.type)) world.removeCrystals(event.removed,event.type!=='collapse');
  switch (event.type) {
    case 'resonance':
      vfx.emit(event.x, event.y, event.z, reducedMotion ? 8 : 60, true, 'pink');
      chime('dragon', 8);
      break;
    case 'crystal':
      world.crystals.material.uniforms.uStrike.value.set(event.x,event.y,event.z,game.time);
      vfx.emit(event.x, event.y, event.z, reducedMotion ? 5 : Math.min(46, 22 + event.removed.length), true,
        event.combo % 3 === 0 ? 'pink' : 'ice');
      chime('crystal', event.combo);
      break;
    case 'shield':
      if (!game.held) { vfx.emit(event.x,event.y,event.z,reducedMotion?5:20,true,'gold',true); chime('shield'); }
      break;
    case 'release': vfx.emit(event.x,event.y,event.z,reducedMotion?6:24,true,'gold',true); chime('shield',12); break;
    case 'capture': vfx.emit(event.x,event.y,event.z,32,true,'pink'); chime('dragon',14); break;
    case 'serve': vfx.emit(event.x,event.y,event.z,28,true,'ice'); break;
    case 'pickup': {
      const tint=new THREE.Color(JEWELS[event.kind].color).convertLinearToSRGB().toArray();
      vfx.emit(event.x,event.y,event.z,reducedMotion?7:34,true,tint);
      chime('crystal',18);break;
    }
    case 'barrier': world.sea.impact(event.x,event.y,game.time);vfx.emit(event.x,event.y,event.z,16,true,'ice');break;
    case 'dragon':
      world.sea.impact(event.x,event.y,game.time,.68);
      vfx.emit(event.x,event.y,event.z,reducedMotion ? 6 : 23,true,'gold');
      chime('dragon');break;
    case 'wall': vfx.emit(event.x, event.y, event.z, 5, false, 'ice'); break;
    case 'floor': vfx.emit(event.x, event.y, event.z, 5, false, 'pink'); break;
    case 'miss':
      vfx.emit(event.x, event.y, event.z, 35, true, 'gold');
      chime('miss');
      if (navigator.vibrate) navigator.vibrate(35);
      break;
    case 'win': chime('dragon', 19); break;
  }
}

function renderSide(now) {
  const interval = 1000 / sideFps;
  if (now - lastSideFrame < interval) return;
  lastSideFrame = now;
  renderer.setScissorTest(false);
  renderer.setRenderTarget(sideTarget);
  renderer.setViewport(0, 0, sideTarget.width, sideTarget.height);
  renderer.setClearColor(0x07111b, 1);
  renderer.clear(true, true, true);
  world.prepareView(sideCamera, true, now);
  renderer.render(scene, sideCamera);
  renderer.setRenderTarget(null);
  return true;
}

function drawOpening(unit,now) {
  const split=opening.stage(unit,topCamera,{w:width,h:height,left:mainWidth});
  renderer.info.reset();renderer.setRenderTarget(null);renderer.setScissorTest(false);
  renderer.setViewport(0,0,width,height);renderer.clear(true,true,true);
  world.prepareView(opening.camera,false,now);
  renderer.render(scene,opening.camera);
  if(split>0){
    renderSide(now);
    renderer.setViewport(width-Math.round(split*sideWidth),0,sideWidth,height);
    renderer.clearDepth();renderer.render(screenScene,screenCamera);
  }
}
function render(now) {
  renderer.info.reset(); renderer.setRenderTarget(null); renderer.setScissorTest(false);
  renderer.setViewport(0,0,width,height); renderer.setClearColor(0x091324,1); renderer.clear(true,true,true);
  let sideRendered = false;
  if (playingLandscape) {
    renderer.setScissorTest(true); renderer.setViewport(0,0,mainWidth,height);renderer.setScissor(0,0,mainWidth,height);
    world.prepareView(topCamera,false,now);renderer.render(scene,topCamera);
    sideRendered=renderSide(now)===true;
    renderer.setScissorTest(true);renderer.setViewport(mainWidth,0,sideWidth,sideHeight);renderer.setScissor(mainWidth,0,sideWidth,sideHeight);
    renderer.clearDepth();renderer.render(screenScene,screenCamera);
  }
  updateHud(now);hud.render();
  if (playingLandscape) {
    const sample=frameMeter.record(now,sideRendered);
    if(sample) elements.fps.title=`${renderer.info.render.calls} draws · ${Math.round(renderer.info.render.triangles/1000)}k triangles · single-pass crystals`;
  } else frameMeter.reset();
}

function updateTrail(now){
  if (game.state === 'playing' && now - lastMoteTime >= (reducedMotion ? 48 : 18)) {
    vfx.emit(game.ball.x, game.ball.y, game.ball.z, reducedMotion ? 1 : 3, false, depthHeat(game.ball.z));
    lastMoteTime = now;
  }
}

let lastIdleFrame=-Infinity;
function frame(now) {
  requestAnimationFrame(frame);
  if (renderSuspended || document.hidden || !assetsReady) { previousTime = now; return; }
  const idle=paused || !playingLandscape || game.state==='lost' || releaseProgress()===1;
  if(idle && now-lastIdleFrame<80 && (!playingLandscape||lastSideFrame>=0)){previousTime=now;return;}
  lastIdleFrame=now;
  const dt = Math.min(.045, Math.max(0, (now - previousTime) / 1000));
  previousTime = now;
  if (!playingLandscape) { frameMeter.reset(); render(now); return; }
  if(opening.active){
    const progress=opening.advance(now);
    if(progress<1){
      drawOpening(progress,now);
      if(warmup.length && progress>=warmup[0][0] && progress<.58){
        const [,node,camera,target]=warmup.shift();
        renderer.compileAsync(node,camera,target);
      }
      return;
    }
    endOpening();render(now);return;
  }
  if(game.state!=='won')updateCameras();
  if (!paused && !simulationFrozen) {
    reprojectPointer();
    if (keys.size) {
      const mx = (keys.has('arrowright') || keys.has('d') ? 1 : 0) - (keys.has('arrowleft') || keys.has('a') ? 1 : 0);
      const my = (keys.has('arrowup') || keys.has('w') ? 1 : 0) - (keys.has('arrowdown') || keys.has('s') ? 1 : 0);
      if (mx || my) {
        const basis = cameraBasis;
        game.aim(game.shield.targetX + (mx*basis.right[0]+my*basis.screenUp[0])*dt*13,
          game.shield.targetY + (mx*basis.right[1]+my*basis.screenUp[1])*dt*13);
      }
    }
    accumulator += dt;
    let steps = 0;
    while (accumulator >= 1 / 120 && steps++ < 7) {
      game.step(1 / 120);
      accumulator -= 1 / 120;
    }
    if (steps >= 7) accumulator = 0;
    for (const event of game.drainEvents()) handleEvent(event);
    updateTrail(now);
    const rise=releaseProgress();
    if(game.state==='won')updateCameras();
    if (rise > 0 && rise < 1 && now - lastWinBurst > 170 && !reducedMotion) {
      vfx.emit((vfx.random() - .5) * 2.6, (vfx.random() - .5) * 2.6,
        rise * 16, 12, true, 'pink');
      lastWinBurst = now;
    }
    world.update(dt, game.time, rise);
    vfx.update(dt,renderer.getPixelRatio());
  }
  render(now);
}
requestAnimationFrame(frame);

if (new URLSearchParams(location.search).has('qa')) {
  window.__crystalWell = { game, world, renderer, topCamera, sideCamera, frameMeter, hud, sideTarget, quality: QUALITY, reset,
    opening,
    introAt(unit) {
      opening.active=true;opening.elapsed=unit*opening.duration;opening.last=null;
      app.classList.add('opening');updateCameras();lastSideFrame=-1e5;
      drawOpening(unit,performance.now());renderer.getContext().finish();
    },
    isolation(mode=0){
      world.crystals.material.uniforms.uIsolation.value=mode;
      lastSideFrame=-1e5;
    },
    // Drive real fixed steps without wall time while a QA camera is stopped.
    advance(steps){
      if(!renderSuspended || paused || opening.active)return;
      const events=[];
      for(let i=0;i<steps;i++){
        game.step(1/120);
        for(const event of game.drainEvents()){handleEvent(event);events.push(event.type);}
        updateTrail(game.time*1000);
        vfx.update(1/120,renderer.getPixelRatio());
      }
      this.refresh();
      return events;
    },
    get assetsReady(){return assetsReady;},
    get paused() { return paused; },
    suspendRendering: () => { renderSuspended = true; }, resumeRendering: () => { renderSuspended = false; },
    drawFrame: () => { render(performance.now()); renderer.getContext().finish(); },
    freeze: () => { simulationFrozen = true; }, unfreeze: () => { simulationFrozen = false; },
    pause: () => setPaused(true), resume: () => setPaused(false),
    refresh: () => { updateCameras(); world.update(0, game.time,releaseProgress()); updateHud();  lastSideFrame = -1e5; } };
}
