import * as THREE from 'three';
import { opticalCrystal,rimSegmentGeometry } from './gem-optics.js';
import { put,batchStatic } from './model-kit.js';

const tau=Math.PI*2;
function hoop(root,r,z,w,material){
  return put(root,new THREE.TorusGeometry(r,w,3,96),material,[0,0,z]);
}
function stud(root,geometry,mat,a,r,z,x,y,h){
  const part=put(root,geometry,mat,[r*Math.cos(a),r*Math.sin(a),z],[x,y,h]);
  part.rotation.z=a;
  return part;
}

/** Gold bezel, prongs, blue cabochons and an inner optical sleeve. */
export function crown(scene,clock,tracking) {
  const frame=new THREE.Group();
  const solid=new THREE.Group();
  const glass=opticalCrystal(scene.environment,clock,tracking);
  const gold=new THREE.MeshStandardMaterial({color:0xffc879,metalness:.68,roughness:.26,
    emissive:0x783909,emissiveIntensity:.35,envMapIntensity:1.08});
  const enamel=new THREE.MeshStandardMaterial({color:0x102445,metalness:.68,roughness:.16,envMapIntensity:.82});
  const opal=new THREE.MeshStandardMaterial({color:0xbcf8ff,emissive:0x149edf,emissiveIntensity:.72,
    metalness:.27,roughness:.16,envMapIntensity:1.1,flatShading:true});
  const brilliant=new THREE.OctahedronGeometry(1);
  const brooch=new THREE.IcosahedronGeometry(1,0);
  hoop(solid,11.29,10.62,.055,gold);
  hoop(solid,9.84,10.5,.035,gold);
  hoop(solid,11.56,10.55,.019,gold);
  hoop(solid,11.21,10.49,.079,enamel);
  for(let i=0;i<10;i++){
    const gem=put(frame,rimSegmentGeometry(i),glass);
    gem.renderOrder=5;
    const a=i*tau/10;
    stud(solid,brilliant,gold,a,10.55,11.14,.99,.48,.6);
    stud(solid,brilliant,enamel,a,10.54,11.49,.81,.4,.41);
    stud(solid,brilliant,gold,a,10.54,11.62,.66,.32,.34);
    stud(solid,brilliant,opal,a,10.54,11.78,.46,.22,.26);
    for(const sign of [-1,1]){
      stud(solid,brilliant,gold,a+sign*.051,10.79,11.45,.115,.59,.077).rotation.z+=.45*sign;
      stud(solid,brilliant,gold,a+sign*.051,10.31,11.45,.115,.59,.077).rotation.z-=.45*sign;
    }
    stud(solid,brooch,gold,a,11.34,10.97,.28,.46,.54);
    stud(solid,brilliant,enamel,a,11.55,10.98,.18,.30,.43);
    stud(solid,brilliant,opal,a,11.69,10.98,.11,.19,.31);
    for(let k=1;k<10;k++){
      stud(solid,brilliant,k===5?opal:gold,a+k*tau/100,11.47,10.6,k===5?.3:.126,k===5?.13:.036,.052);
    }
  }
  frame.name='Prismatic crown / ten keyed segments';
  batchStatic(solid);
  solid.name='Gilt fittings';
  const mount=new THREE.Group();mount.add(frame,solid);scene.add(mount);
  frame.userData.mount=mount;
  const sleeve=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.BackSide,
    uniforms:{uTime:clock},
    vertexShader:`
      varying vec3 p;
      void main(){p=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);}
    `,fragmentShader:`
      varying vec3 p;uniform float uTime;
      void main(){
        float a=atan(p.y,p.x),h=smoothstep(-7.,11.,p.z);
        float shaft=pow(max(0.,cos(10.*a)),46.);
        float fall=exp(-abs(10.4-p.z)*.89);
        float shimmer=pow(.5+.5*sin(31.*a+p.z*.16+uTime*.63),9.);
        float light=h*(.06+fall+.58*shaft+.21*shimmer);
        gl_FragColor=vec4(.027,.44,.74,light*.38);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  const tube=put(mount,new THREE.CylinderGeometry(9.8,9.8,18,80,1,true),sleeve,[0,0,1.5]);
  tube.rotation.x=Math.PI/2;
  tube.renderOrder=2;
  mount.add(starCuts(clock));
  return frame;
}

/** Bounded analytic diffraction sprites at bezel stones. One draw, no post buffer. */
function starCuts(clock){
  const g=new THREE.PlaneGeometry(2,2);
  const mat=new THREE.ShaderMaterial({transparent:true,depthWrite:false,
    blending:THREE.AdditiveBlending,uniforms:{uTime:clock},
    vertexShader:`
      uniform float uTime;
      varying vec2 v; varying float pulse, hue;
      void main(){
        float i=float(gl_InstanceID);
        vec4 center=instanceMatrix*vec4(0.,0.,0.,1.);
        vec4 p=modelViewMatrix*center;
        pulse=pow(.5+.5*cos(i*3.81+uTime*1.35),9.);
        hue=fract(i*.38);
        v=position.xy;
        p.xy+=v*(.57+1.28*pulse);
        gl_Position=projectionMatrix*p;
      }`,
    fragmentShader:`
      varying vec2 v;varying float pulse,hue;
      void main(){
        float r=length(v);
        vec2 d=abs(v);
        float arms=exp(-d.x*78.-d.y*3.)+exp(-d.y*112.-d.x*3.1);
        vec3 tint=mix(vec3(.26,.65,1.),vec3(1.,.77,.45),hue);
        float light=(arms*.9+exp(-r*5.)*.55+exp(-r*19.)*.8)*(1.-smoothstep(.65,1.,r));
        gl_FragColor=vec4(tint,light*(.21+pulse));
        #include <colorspace_fragment>
      }`});
  const flares=new THREE.InstancedMesh(g,mat,10);
  for(let i=0;i<10;i++){
    const a=i*tau/10;
    flares.setMatrixAt(i,new THREE.Matrix4().makeTranslation(10.54*Math.cos(a),10.54*Math.sin(a),12.04));
  }
  flares.renderOrder=6;
  return flares;
}
