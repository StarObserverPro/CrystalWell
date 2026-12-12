import * as THREE from 'three';
import { keystone } from './keystone.js';
import { DRAGON_FIT } from './dragon-anatomy.js';

// The title shares the actual sculpt, lighting, sea and render target with play.
// Move the lens in the dragon's frame, never the physics camera or the player.
const smooth=THREE.MathUtils.smoothstep;
const mix=THREE.MathUtils.lerp;
const width=DRAGON_FIT.coreWidth;
const gaze=new THREE.Vector3(.25,-1.3,DRAGON_FIT.verticalOffset);
const forward=new THREE.Vector3(0,0,1);

export class Opening {
  constructor(world,app,short) {
    this.world=world;
    this.app=app;
    this.title=app.querySelector('#inscription');
    this.jewel=keystone();
    world.scene.add(this.jewel);
    this.camera=new THREE.OrthographicCamera(-1,1,1,-1,.1,260);
    this.camera.layers.enable(1);
    this.short=short;
    this.duration=short?1750:3950;
    this.active=true;
    this.last=null;
    this.drawn=false;
    this.elapsed=0;
    this.euler=new THREE.Euler(0,0,0,'ZYX');
    this.pivot=new THREE.Vector3();
    this.home=new THREE.Vector3();
  }
  advance(now) {
    // Loading, a background tab or a portrait prompt must not consume the reveal.
    if(this.last!==null && this.drawn) this.elapsed+=Math.max(0,now-this.last);
    // Start the clock only once there has been a presentation opportunity.
    this.drawn=this.last!==null;
    this.last=now;
    return this.elapsed/this.duration;
  }
  stage(unit,main,layout){
    const p=this.short ? .26 : unit;
    const {w,h,left}=layout,aspect=w/h;
    const ease=smooth(p,.43,.945),turn=smooth(p,0,.86);
    const seal=smooth(p,.67,.955),water=smooth(p,.39,.81);
    const light=1-smooth(p,.60,.94);
    const split=smooth(p,.845,1);
    const world=this.world,c=this.camera;
    const t=(p-1)*3.95;
    world.update(0,t);
    world.portrait.value=light;
    world.sea.update(t,1-water);
    world.showSeal(seal,smooth(p,.78,.985),smooth(p,.91,1));
    const titleOpacity=1-smooth(p,.405,.595);
    this.title.style.opacity=String(titleOpacity);
    const offset=17*smooth(p,.41,.61);
    this.jewel.userData.place(w,h,p,titleOpacity,offset);
    this.title.firstElementChild.style.transform='translate('+(-50-offset)+'%,-50%)';

    // Begin beside the title. The final frustum is exactly the main view,
    // extended to the right until the cached side view has slid into place.
    const span=width*Math.max(2.15,3.39/aspect)*mix(1,.98,turn);
    const vh=mix(span,main.top-main.bottom,ease),vw=vh*aspect;
    const eyeX=mix(.744,left/(2*w),ease);
    c.left=-eyeX*vw;c.right=c.left+vw;
    c.top=mix(.505*span,main.top,ease);c.bottom=c.top-vh;
    c.updateProjectionMatrix();
    c.quaternion.setFromEuler(this.euler.set(.404-.135*turn,.095-.135*turn,.622-.154*turn,'ZYX'));
    c.quaternion.slerp(main.quaternion,ease);
    this.home.copy(forward).applyQuaternion(main.quaternion).multiplyScalar(-36).add(main.position);
    this.pivot.copy(gaze).lerp(this.home,ease);
    c.position.copy(forward).applyQuaternion(c.quaternion).multiplyScalar(36).add(this.pivot);
    c.updateMatrixWorld(true);
    // The normal orbital sort budget assumes 1.5°/s. Honour the faster handoff.
    if(seal>0 && ease<1) world.crystals.userData.lastSort=-Infinity;
    return split;
  }
  finish() {
    if(!this.active)return;
    this.active=false;
    this.jewel.visible=false;
    this.world.showSeal(1,1,1);
    this.world.portrait.value=0;
    this.world.update(0,this.world.game.time);
    this.app.classList.remove('opening');
  }
}
