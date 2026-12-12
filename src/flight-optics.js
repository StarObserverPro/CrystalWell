import * as THREE from 'three';
import { RULES } from './physics.js';

/** Two view-dependent volumes, in world units. No screen copy or depth lookup.
 * The viewing ray is parallel on the main board and converges on the side camera. */
export function trackingUniforms() {
  return {uFlight:{value:new THREE.Vector4(0,0,0,0)},uGuard:{value:new THREE.Vector4(0,0,0,0)}};
}

export const viewClearance = `
  uniform vec4 uFlight,uGuard;
  float clearance(vec3 at,vec4 target,float inner,float outer){
    if(target.w<=0.)return 0.;
    vec3 view=isOrthographic?vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]):normalize(cameraPosition-at);
    vec3 offset=at-target.xyz;
    float depth=dot(offset,view);
    if(depth<0.)return 0.;
    float radius=length(offset-depth*view);
    return 1.-smoothstep(target.w*inner,target.w*outer,radius);
  }
`;

// Enlarge the projected footprint for depth readability without pushing the
// physical front pole through the shield. The marker repeats EXACTLY this depth.
const ballVertex=`
  varying vec3 vSurfaceNormal;
  void main() {
    vSurfaceNormal=normalize(normalMatrix*normal);
    vec4 eye=modelViewMatrix*vec4(position,1.);
    float scale=length(modelViewMatrix[0].xyz);
    eye.z=mix(modelViewMatrix[3].z,eye.z,min(1.,1./scale));
    gl_Position=projectionMatrix*eye;
  }`;

export function ballMaterial() {
  return new THREE.ShaderMaterial({
    toneMapped:false,
    uniforms:{uColor:{value:new THREE.Color()}},
    vertexShader:ballVertex,
    fragmentShader:`
      varying vec3 vSurfaceNormal; uniform vec3 uColor;
      void main(){
        vec3 n=normalize(vSurfaceNormal);
        float light=.48+.62*max(0.,dot(n,normalize(vec3(-.46,.54,.71))));
        float gloss=pow(max(0.,dot(n,normalize(vec3(-.28,.36,.89)))),36.);
        vec3 spec=vec3(1.,.97,.91)*gloss*.83;
        float rim=pow(1.-abs(n.z),3.);
        vec3 color=uColor*(light+.42*rim)+spec+vec3(.72,.91,1.)*rim*.33;
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`,
  });
}

/** Only the pixels behind opaque geometry are eligible for these four thin
 * interrupted arcs. An unblocked ball fails the strict GreaterDepth test. */
export function occultedArc(geometry,material) {
  const m=new THREE.ShaderMaterial({
    uniforms:material.uniforms,vertexShader:ballVertex,
    depthTest:true,depthFunc:THREE.GreaterDepth,depthWrite:false,transparent:true,toneMapped:false,
    fragmentShader:`
      varying vec3 vSurfaceNormal; uniform vec3 uColor;
      void main(){
        vec3 n=normalize(vSurfaceNormal);
        float r=length(n.xy),aa=clamp(fwidth(r),.024,.12);
        float line=1.-smoothstep(.057,.061+aa,abs(r-.818));
        float cuts=smoothstep(.12,.38,abs(n.x*n.y)*2.);
        if(line*cuts<.01)discard;
        gl_FragColor=vec4(mix(uColor,vec3(.94,.98,1.),.5),line*cuts*.82);
        #include <colorspace_fragment>
      }`});
  const part=new THREE.Mesh(geometry,m);part.renderOrder=16;
  part.name='Occluded trajectory arcs';
  return part;
}

export function landingReticle() {
  const marker=new THREE.Mesh(new THREE.RingGeometry(.49,.565,40),
    new THREE.ShaderMaterial({
      transparent:true,toneMapped:false,depthWrite:false,
      uniforms:{uTint:{value:new THREE.Color()},uAlpha:{value:0}},
      vertexShader:`
        varying vec2 p;
        void main(){
          p=position.xy;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        uniform float uAlpha;uniform vec3 uTint;
        varying vec2 p;
        void main() {
          float segment=1.-smoothstep(.22,.24,min(abs(p.x),abs(p.y)));
          gl_FragColor=vec4(mix(uTint,vec3(1.,.92,.65),.54),uAlpha*segment);
          #include <colorspace_fragment>
        }`}));
  marker.layers.set(1);marker.renderOrder=7;
  marker.name='Landing plane / four brackets';
  return marker;
}

/** Stop forecasting on wall contact. A misleading target on the rim is worse
 * than no target until the game has computed the actual reflected velocity. */
export function aimPoint(ball,shield,out){
  if(ball.vz<=1||ball.z<4.5)return 0;
  const dt=(RULES.shieldZ-ball.radius-ball.z)/ball.vz;
  if(dt<=0)return 0;
  const x=ball.x+dt*ball.vx,y=ball.y+dt*ball.vy;
  if(Math.hypot(x,y)>RULES.wellRadius-ball.radius)return 0;
  out.set(x,y,RULES.shieldZ-.08);
  const offset=Math.hypot(shield.x-x,shield.y-y);
  return THREE.MathUtils.smoothstep(dt,0,.19)*THREE.MathUtils.smoothstep(offset,.28,1.38);
}
