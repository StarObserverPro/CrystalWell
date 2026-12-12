import * as THREE from 'three';
import { emblem } from './icons-3d.js';
import { put } from './model-kit.js';
import { JEWELS, pickupGlyph } from './pickups.js';
import { SPELL_LIMITS } from './gameplay.js';

const vertexShader=`
  varying vec2 p;
  void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
`;

// One analytic face for both toolbar and central action. The edge is inset
// from the CSS target and the symbol is a separate, solid inlaid shape.
function enamel(kind) {
  return new THREE.ShaderMaterial({
    toneMapped:false,transparent:true,depthWrite:false,vertexShader,
    uniforms:{uEmphasis:{value:0},uDown:{value:0},uOn:{value:0},
      uAccent:{value:new THREE.Color(kind==='sound'?0xff825c:0x4cffe1)}},
    fragmentShader:`
      varying vec2 p;
      uniform float uEmphasis,uDown,uOn;
      uniform vec3 uAccent;
      void main(){
        vec2 q=abs(p);
        float r=length(p),a=atan(p.y,p.x);
        float d=mix(r,max(max(q.x,q.y),.7071*(q.x+q.y)),.73);
        float aa=.61*fwidth(d)+.002;
        float activeLight=max(uEmphasis*.85,uOn);
        vec3 accent=mix(vec3(.056,.72,.97),uAccent,uOn);
        float glint=.5+.5*cos(a*2.+1.);
        vec3 gold=mix(vec3(.39,.16,.025),vec3(1.,.83,.49),glint);
        vec3 trim=mix(gold,accent,.81*activeLight);
        vec3 col=mix(vec3(.002,.008,.029),vec3(.009,.058,.13),.55+.45*p.y);
        col+=accent*(.065+.21*activeLight)*(.23+smoothstep(.28,.83,d)*glint);
        float reflection=1.-smoothstep(.006,.084+aa,abs(d-.665));
        col+=trim*(.12+.22*uEmphasis)*reflection*glint;
        col+=vec3(.035,.081,.11)*smoothstep(.26,.34,p.y+.24*p.x-.26*p.x*p.x)*(.5+.5*p.y);
        float rim=1.-smoothstep(.017,.047+aa,abs(d-.803));
        col=mix(col,trim,rim);
        col+=vec3(.71,.88,1.)*rim*pow(glint,9.)*.52;
        col=mix(col,vec3(.001,.004,.015),smoothstep(.844,.908,d));
        float star=abs(q.x-.581)+abs(q.y-.581);
        col+=mix(trim,vec3(.94,1.,.96),.4)*(1.-smoothstep(.04,.097+aa,star));
        col+=accent*uEmphasis*(1.-smoothstep(.014,.029+aa,abs(d-.94)));
        float edge=1.-smoothstep(.93-aa,.93+aa,d);
        gl_FragColor=vec4(col*(1.-.46*uDown),edge);
        #include <colorspace_fragment>
      }`});
}

export function control(kind,element,ivory) {
  const root=new THREE.Group(),face=enamel(kind),center=kind==='center';
  const panel=put(root,new THREE.PlaneGeometry(1,1),face,[0,0,-2]);
  panel.scale.setScalar(center?124:54);
  // Render over the dimmer, but under the opaque play/restart inlay.
  if(center)panel.renderOrder=2;
  const symbol=emblem(center?'play':kind,ivory);
  symbol.scale.setScalar(center?54:kind==='sound'?18.6:20);
  symbol.position.set(center?3:0,0,center?14:5);
  root.add(symbol);
  const alt=kind==='restart'?null:emblem(center?'restart':kind==='pause'?'play':'muted',ivory);
  if(alt){
    alt.scale.setScalar(center?54:20);
    alt.position.set(kind==='pause'?1:0,0,center?14:5);
    root.add(alt);
  }
  const data=root.userData;
  Object.assign(data,{symbol,alt,hover:false,down:false,focus:false,amount:0});
  const lift=()=>{data.down=false;};
  element.addEventListener('pointerenter',e=>{data.hover=e.pointerType!=='touch';});
  element.addEventListener('pointerleave',()=>{data.hover=false;lift();});
  element.addEventListener('pointerdown',()=>{data.down=true;});
  element.addEventListener('focus',()=>{data.focus=true;});
  element.addEventListener('blur',()=>{data.focus=false;lift();});
  for(const name of ['pointerup','pointercancel','lostpointercapture'])element.addEventListener(name,lift);
  element.addEventListener('keydown',e=>{if([' ','Enter'].includes(e.key))data.down=true;});
  element.addEventListener('keyup',lift);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  data.paint=(scale,dt,switched)=>{
    const target=+(data.focus||data.hover);
    data.amount=reduced?target:THREE.MathUtils.lerp(data.amount,target,1-Math.exp(-dt*23));
    face.uniforms.uEmphasis.value=data.amount;
    face.uniforms.uOn.value=+switched;
    face.uniforms.uDown.value=+data.down;
    symbol.visible=!switched;
    if(alt)alt.visible=switched;
    root.scale.setScalar(scale*(reduced ? 1 : data.down ? .95 : 1+.055*data.amount));
  };
  return root;
}

/** Same tint and inlay as the floating pickup. Durations unwind clockwise,
 * while bind charges count down in three visibly separate sections. */
export function spellBadge(kind) {
  const root=new THREE.Group(),icon=pickupGlyph(kind,true);
  const face=new THREE.ShaderMaterial({
    toneMapped:false,transparent:true,depthWrite:false,vertexShader,
    uniforms:{uTint:{value:new THREE.Color(JEWELS[kind].color)},uFill:{value:1},
      uCharges:{value:+(kind==='bind')},uBurst:{value:0}},
    fragmentShader:`
      varying vec2 p;
      uniform vec3 uTint;
      uniform float uFill,uCharges,uBurst;
      void main(){
        float r=length(p),aa=.6*fwidth(r);
        float a=fract(.5-atan(p.x,-p.y)*.159154943);
        float on=1.-smoothstep(uFill-.008,uFill+.008,a);
        float gap=mix(1.,smoothstep(.042,.091,abs(fract(3.*a+.5)-.5)),uCharges);
        vec3 col=vec3(.001,.005,.021)+uTint*(.041+.106*r*r);
        vec3 track=mix(vec3(.028,.056,.1),uTint,on)*gap;
        col=mix(col,track,1.-smoothstep(.045,.066+aa,abs(r-.811)));
        col+=uTint*uBurst*(.18+.44*r);
        gl_FragColor=vec4(col,1.-smoothstep(.946-aa,.946+aa,r));
        #include <colorspace_fragment>
      }`});
  put(root,new THREE.PlaneGeometry(46,46),face,[0,0,-5]);
  icon.position.z=1;icon.scale.setScalar(kind==='wide'?17:20);root.add(icon);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.userData.update=g=>{
    root.visible=g.effects[kind]>0;
    if(!root.visible)return;
    face.uniforms.uFill.value=g.effects[kind]/SPELL_LIMITS[kind];
    const burst=!reduced&&kind===g.lastPickupKind?Math.max(0,1-(g.time-g.lastPickupAt)/.42):0;
    face.uniforms.uBurst.value=burst;
    root.scale.setScalar(1+.10*burst);
  };
  return root;
}

/** Local contrast for the score where the rotating well grazes small screens. */
export function scoreShade() {
  const material=new THREE.ShaderMaterial({
    toneMapped:false,transparent:true,depthWrite:false,vertexShader,
    fragmentShader:`
      varying vec2 p;
      void main(){
        float end=p.x+.16*abs(p.y);
        float mask=(1.-smoothstep(.62,1.,end))*(1.-smoothstep(.43,.97,abs(p.y)));
        float rule=max(0.,1.-abs(p.y+.587)*29.)*smoothstep(-1.,-.72,p.x);
        vec3 col=mix(vec3(.001,.006,.022),vec3(.55,.33,.124),rule*.8);
        gl_FragColor=vec4(col,mask*.92);
        #include <colorspace_fragment>
      }`});
  return new THREE.Mesh(new THREE.PlaneGeometry(282,64),material);
}
