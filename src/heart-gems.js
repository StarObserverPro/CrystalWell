import * as THREE from 'three';
import { RULES } from './physics.js';

// Two round shoulders meet a pair of tangent cuts. Keep the bright face and
// the empty sockets on the same silhouettes at the smallest HUD scale.
export function heartGems(reduced){
  const material=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,toneMapped:false,
    uniforms:{uLives:{value:RULES.lives},uTime:{value:0},uLoss:{value:0}},
    vertexShader:`
      varying vec2 p;
      varying float slot;
      void main(){
        p=uv*2.-1.;
        slot=float(gl_InstanceID);
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform float uTime,uLives,uLoss;
      varying vec2 p;
      varying float slot;
      void main(){
        vec2 v=vec2(abs(p.x),p.y-.115);
        float d=v.y<-.051 ? dot(v,vec2(.78,-.626))-.595 : length(v-vec2(.366,.235))-.457;
        float aa=max(.018,.55*fwidth(d));
        float alive=1.-step(uLives-.5,slot);
        float loss=(1.-step(.5,abs(slot-uLives)))*uLoss;
        float sheen=.5+.5*sin(.98*uTime-slot*1.43);
        float a=atan(p.y,p.x);
        float rim=.5+.5*sin(2.*a-.93);
        vec3 gold=mix(vec3(.32,.125,.035),vec3(1.,.87,.53),rim);
        float bevel=1.-smoothstep(-.29-aa,-.29+aa,d);
        float cut=floor(a*1.91+.5)*.524;
        float facet=.5+.5*cos(cut*3.+.43*sheen+1.);
        vec3 jade=mix(vec3(.001,.093,.23),vec3(.011,.77,.61),
          smoothstep(-.71,.43,p.y-.37*p.x));
        jade*=.46+.61*facet+.12*bevel;
        jade+=vec3(.1,.89,.94)*smoothstep(.35,.88,-p.y)*(1.-bevel);
        float band=1.-smoothstep(.02,.09+aa,abs(p.y-.35*p.x-.68+.92*sheen));
        jade+=vec3(.16,.43,.68)*band*(.14+.36*facet);
        vec2 glint=p-vec2(-.385,.45);
        jade+=vec3(.96,1.,.84)*exp(-42.*dot(glint,glint));
        jade+=vec3(.34,.87,.78)*(.4+.6*facet)*(1.-smoothstep(.02,.04+aa,abs(d+.246)));
        vec3 empty=vec3(.002,.011,.033)+vec3(.017,.032,.062)*(1.-bevel)*facet;
        vec3 col=mix(empty,jade,alive);
        vec3 setting=mix(vec3(.086,.12,.18),gold,alive);
        col=mix(col,setting,smoothstep(-.118-aa,-.118+aa,d));
        float fissure=abs(p.x+.29*p.y+.12*sin(11.*p.y));
        col+=vec3(1.,.54,.17)*loss*(.39+1.-smoothstep(.04,.08+aa,fissure));
        gl_FragColor=vec4(col,1.-smoothstep(-aa,aa,d));
        #include <colorspace_fragment>
      }`
  });
  const hearts=new THREE.InstancedMesh(new THREE.PlaneGeometry(30,30),material,RULES.lives);
  hearts.name='Life / cut jade hearts';
  hearts.frustumCulled=false;
  const stamp=new THREE.Matrix4();
  for(let i=0;i<RULES.lives;i++)hearts.setMatrixAt(i,stamp.makeTranslation(i*30,0,0));
  hearts.userData.paint=g=>{
    const u=material.uniforms;
    u.uLives.value=g.lives;
    u.uTime.value=reduced?0:g.time;
    u.uLoss.value=reduced?0:1-THREE.MathUtils.smoothstep(g.time-g.lastMissAt,0,.43);
  };
  return hearts;
}
