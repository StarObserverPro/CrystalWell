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

// The closed mesh only bounds the pixels to test. Intersect the camera ray
// with a sphere in scaled eye space, including a one-pixel coverage fringe.
// Keep the old front-pole limit when exaggerating the ball in the main view.
const ballVertex=`
  varying vec3 vEye,vCenter,vRadii;
  void main(){
    vCenter=modelViewMatrix[3].xyz;
    float r=${RULES.ballRadius.toFixed(3)}*length(modelViewMatrix[0].xyz);
    vRadii=vec3(r,r,min(r,${RULES.ballRadius.toFixed(3)}));
    vec3 dir=normalize(mat3(modelViewMatrix)*position);
    vEye=vCenter+dir*vRadii*1.36;
    gl_Position=projectionMatrix*vec4(vEye,1.);
  }`;

const hitSphere=`
  uniform mat4 projectionMatrix;
  uniform vec3 uColor;
  varying vec3 vEye,vCenter,vRadii;
  float sphere(out vec3 n,out float r,out float px){
    vec3 ray=isOrthographic?vec3(0.,0.,-1.):normalize(vEye/vRadii);
    vec3 local=(vEye-vCenter)/vRadii;
    vec3 closest=local-ray*dot(local,ray);
    r=length(closest);
    px=max(.0001,length(vec2(dFdx(r),dFdy(r))));
    float coverage=1.-smoothstep(-.78,.78,(r-1.)/px);
    if(coverage<.03)discard;
    n=closest-ray*sqrt(max(0.,1.-r*r));
    float z=vCenter.z+vRadii.z*n.z;
    vec4 clip=projectionMatrix*vec4(0.,0.,z,1.);
    gl_FragDepth=.5+.5*clip.z/clip.w;
    return coverage;
  }
`;

export function ballMaterial(clock) {
  return new THREE.ShaderMaterial({
    // Blend the subpixel fringe even on the single-sample side target. Keep
    // the sphere in the opaque queue so glass in front can still tint it.
    blending:THREE.CustomBlending,blendSrc:THREE.SrcAlphaFactor,blendDst:THREE.OneMinusSrcAlphaFactor,
    depthTest:true,depthWrite:true,toneMapped:false,
    uniforms:{uColor:{value:new THREE.Color()},uTime:clock,uImpact:{value:0}},
    vertexShader:ballVertex,
    fragmentShader:`
      ${hitSphere}
      uniform float uTime,uImpact;
      void main(){
        vec3 n;float r,px;
        float cover=sphere(n,r,px);
        vec2 p=n.xy;
        vec2 key=vec2(-.58,.815);
        float h=dot(p,key);
        float fine=1.-smoothstep(.09,.27,px);
        // Bright heart, a band of denser coloured glass, then a reflected
        // lower crescent. Leave the centre saturated for the height cue.
        float mantle=smoothstep(.26,.81,r);
        float edge=smoothstep(.72,1.,r);
        float crescent=1.-smoothstep(.035,.135+px*.45,abs(r-.755));
        vec3 hot=pow(uColor,vec3(.69));
        vec3 col=uColor*(1.04-.74*mantle+max(h,0.)*.63);
        col+=hot*(.49*edge+crescent*max(0.,-h)*1.09+.33*uImpact);
        // Folded inner ribbon moves under the stationary studio lights.
        float chord=p.y+.32*p.x-.16*sin(uTime*2.4+4.*p.x)-.37;
        float silk=1.-smoothstep(.016,.10+px,abs(chord));
        col+=hot*silk*mantle*(.10+.34*fine);
        float rim=smoothstep(.81,1.,r);
        col+=mix(hot,vec3(.58,.92,1.),.49)*rim*(.47+.46*h*h);
        // A moving strip and its much smaller return, confined to the mantle.
        // Fade before either would turn into a flickering single pixel.
        float t=uTime*1.48;
        vec2 drift=vec2(.047*sin(t),.034*cos(t*.74));
        vec2 a=p-vec2(-.34,.425)-drift,b=p-vec2(.39,-.545)+drift*.84;
        vec2 axis=vec2(cos(t*.77),sin(t*.77));
        float angle=dot(p,axis);
        float roll=dot(p,vec2(-axis.y,axis.x));
        float film=abs(angle+.17*roll*roll-.63);
        float flute=(1.-smoothstep(.016,.059+.38*px,film))*smoothstep(.41,.74,r);
        float split=smoothstep(.08,.79,roll)*(1.-smoothstep(.85,1.,r));
        float spark=exp(-155.*(film*film+(roll-.48)*(roll-.48)));
        col+=fine*(vec3(.46,.82,1.)*.34*flute*split+vec3(1.,.92,.78)*spark*.58);
        col+=hot*fine*.14*flute*(1.-split);
        float soft=exp(-dot(a,a)*9.);
        float window=exp(-dot(a,a)*52.);
        float bead=exp(-dot(b,b)*135.);
        col+=vec3(1.,.977,.90)*(.21*soft+window*1.19);
        col+=vec3(.57,.96,1.)*(.54*bead+.38*edge*max(.0,h));
        col+=uImpact*vec3(.91,.82,.58)*rim*.61;
        gl_FragColor=vec4(col,cover);
        #include <colorspace_fragment>
      }`,
  });
}

/** Interrupted arcs use exactly the same surface and depth as the sphere.
 * Their strict GreaterDepth test only succeeds behind opaque geometry. */
export function occultedArc(geometry,material) {
  const m=new THREE.ShaderMaterial({
    uniforms:material.uniforms,vertexShader:ballVertex,
    depthTest:true,depthFunc:THREE.GreaterDepth,depthWrite:false,transparent:true,toneMapped:false,
    fragmentShader:`
      ${hitSphere}
      void main(){
        vec3 n;float r,px;
        float coverage=sphere(n,r,px);
        float line=1.-smoothstep(.026,.056+px*.66,abs(r-.811));
        float cuts=smoothstep(.12,.38,abs(n.x*n.y)*2.);
        if(line*cuts<.01)discard;
        gl_FragColor=vec4(mix(uColor,vec3(.94,.98,1.),.5),line*cuts*.82*coverage);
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
