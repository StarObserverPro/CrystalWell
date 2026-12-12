import * as THREE from 'three';
import { RULES } from './physics.js';
import { put } from './model-kit.js';

/** Keep the rim exactly on the catch radius. Relief is on the visible side only. */
export function makeAegis(clock){
  const root=new THREE.Group();
  root.name='Sun compass / shield';
  const r=RULES.shieldRadius;
  const foil=new THREE.MeshStandardMaterial({color:0xffdb83,metalness:.55,roughness:.24,
    emissive:0xff921f,emissiveIntensity:.38,envMapIntensity:1.2});
  const dark=new THREE.MeshBasicMaterial({color:0x091635});
  const ivory=new THREE.MeshBasicMaterial({color:0xfff3bf,toneMapped:false});
  const lens=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
    uniforms:{uTime:clock,uFlash:{value:0}},
    vertexShader:`
      varying vec2 p;
      void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      varying vec2 p;uniform float uTime,uFlash;
      void main(){
        float r=length(p);
        float a=atan(p.y,p.x);
        float leaf=abs(sin(a*6.+uTime*.6));
        float scallop=1.-smoothstep(.0,.044,abs(r-.59-.13*leaf));
        float shine=pow(max(0.,dot(p,vec2(-.67,.74))),3.);
        vec3 light=vec3(.23,.92,1.)*(.32*scallop+shine);
        vec3 color=mix(vec3(.01,.075,.16),vec3(.001,.007,.026),r)+light;
        color+=uFlash*vec3(1.,.52,.18)*r;
        gl_FragColor=vec4(color,.38+.50*smoothstep(.2,.82,r));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  put(root,new THREE.CircleGeometry(r,64),lens);
  put(root,new THREE.TorusGeometry(r-.075,.1,6,64),dark,[0,0,-.014]);
  put(root,new THREE.TorusGeometry(r-.055,.066,6,64),foil,[0,0,.075]);
  put(root,new THREE.TorusGeometry(r-.035,.021,4,64),ivory,[0,0,.145]);
  put(root,new THREE.TorusGeometry(.99,.026,4,56),foil,[0,0,.12]);
  const tips=new THREE.InstancedMesh(new THREE.OctahedronGeometry(1),foil,16);
  const stamp=new THREE.Object3D();
  for(let k=0;k<16;k++){
    const a=k*Math.PI/8;
    stamp.position.set(1.13*Math.cos(a),1.13*Math.sin(a),.17);
    stamp.rotation.z=a;
    if(k%4===0)stamp.scale.set(.36,.13,.10);
    else stamp.scale.set(.115,.052,.042);
    stamp.updateMatrix();
    tips.setMatrixAt(k,stamp.matrix);
  }
  root.add(tips);
  root.position.z=RULES.shieldZ;
  root.renderOrder=12;
  root.userData.flash=lens.uniforms.uFlash;
  return root;
}
