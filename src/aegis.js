import * as THREE from 'three';
import { viewClearance } from './flight-optics.js';
import { RULES } from './physics.js';
import { put } from './model-kit.js';

// A turned metal bezel. Every radial station lies within the catch radius.
// The rear lip also has a lit ridge for the nearly edge-on second camera.
function bezel(radius) {
  const profile=[
    [1.,-.045,0],[1.,.054,.1],[.983,.105,1],[.959,.137,.82],
    [.921,.122,.67],[.898,.085,.04],[.845,.071,.04],
    [.826,.096,.91],[.803,.049,.46],[.803,-.055,.08],
    [.871,-.092,.54],[.96,-.091,.7]
  ];
  const positions=[],metal=[],indices=[],sides=80,count=profile.length;
  for(let i=0;i<sides;i++){
    const a=2*Math.PI*i/sides;
    for(let j=0;j<count;j++){
      const [r,z,gold]=profile[j];
      positions.push(radius*r*Math.cos(a),radius*r*Math.sin(a),z);
      metal.push(gold);
      const x=i*count+j,y=i*count+(j+1)%count;
      const u=(x+count)%(count*sides),v=(y+count)%(count*sides);
      indices.push(x,u,y,u,v,y);
    }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute('aGold',new THREE.Float32BufferAttribute(metal,1));
  geo.setIndex(indices);
  return geo;
}

const optics=`
  uniform float uTime,uFlash;
  uniform vec3 uJade;
  uniform vec2 uHit;
  varying vec2 p;
  float wave(vec2 v){
    float delta=length((v-uHit))-2.28*(1.-uFlash);
    return uFlash*exp(-delta*delta*24.);
  }
  float inlay(float x,float width,float aa){
    return 1.-smoothstep(max(0.,width-aa),width+aa,abs(x));
  }
`;

export function makeAegis(clock,tracking){
  const root=new THREE.Group(),r=RULES.shieldRadius;
  root.name='Tidal mirror / shield';
  const shared={uTime:clock,uPickup:{value:new THREE.Vector4()},uFlash:{value:0},uHit:{value:new THREE.Vector2()},
    uJade:{value:new THREE.Color(0x3efdeb)}};
  const radius=r.toFixed(4);
  const metal=new THREE.ShaderMaterial({
    uniforms:shared,side:THREE.DoubleSide,toneMapped:false,
    vertexShader:`
      attribute float aGold;varying float gilt;varying vec2 p;
      void main(){
        p=position.xy/${radius};gilt=aGold;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      ${optics}
      varying float gilt;
      void main(){
        float a=atan(p.y,p.x),r=length(p),aa=clamp(fwidth(r)*.56,.007,.08);
        float sky=.5+.5*cos(a*2.+1.17+.29*sin(uTime*1.5));
        float strip=pow(.5+.5*cos(a*6.+uTime*.76),10.);
        float bright=smoothstep(.902,.94,r);
        vec3 gold=mix(vec3(.53,.224,.042),vec3(1.,.86,.46),.15+.85*sky);
        gold+=vec3(1.,.89,.71)*(.49*strip+.58*inlay(r-.963,.012,aa));
        vec3 enamel=vec3(.002,.009,.036)+uJade*(.038+.10*sky);
        vec3 col=mix(enamel,gold,smoothstep(.08,.81,gilt));
        float cuts=smoothstep(.72,.99,cos(16.*a));
        // A pair of travelling glints inside the channel, not on the catch edge.
        float tide=cos(2.*a-1.71*uTime+.46*sin(1.3*uTime));
        float bead=smoothstep(.955,1.,tide);
        float run=smoothstep(.43,1.,tide);
        col+=uJade*(.12+.61*cuts+.50*run)*inlay(r-.869,.020,aa);
        col+=mix(uJade,vec3(1.,.94,.72),bead)*(.08*run+.61*bead)*inlay(r-.871,.043,aa);
        col+=vec3(.17,.091,.031)*bright;
        col+=vec3(1.,.78,.32)*(.72*uFlash+.94*wave(p));
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`});
  put(root,bezel(r),metal);
  const lens=new THREE.ShaderMaterial({
    transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
    uniforms:{...tracking,...shared},
    vertexShader:`
      varying vec2 p; varying vec3 world;
      void main(){
        p=position.xy/${radius};
        vec3 v=position;v.z+=.105*(1.-dot(p,p));
        world=(modelMatrix*vec4(v,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
      }`,
    fragmentShader:`
      ${viewClearance}
      ${optics}
      varying vec3 world;
      uniform vec4 uPickup;
      void main(){
        float r=length(p),aa=clamp(.55*fwidth(r),.009,.08);
        float a=atan(p.y,p.x);
        float flight=clearance(world,uFlight,.73,1.42);
        float catchLight=clearance(world,uPickup,.78,1.35);
        float lobe=.5+.5*cos(4.*a+.36*sin(uTime*.89));
        float scallop=inlay(r-.49-.173*lobe,.012,aa)*smoothstep(.27,.55,r);
        float rim=inlay(r-.708,.014,aa);
        float curl=pow(.5+.5*cos(a*2.-uTime*1.28+2.*r),3.);
        float silk=inlay(dot(p,vec2(.46,.89))+.32*r*r-.45,.058,aa);
        float caustic=pow(max(0.,dot(p,vec2(-.44,.898)))*1.18,4.);
        vec3 col=vec3(.002,.014,.061)+uJade*(.016+.19*r*r);
        col+=uJade*(.21*scallop+.50*rim*(.19+.81*curl)+.37*caustic+.094*silk);
        col+=vec3(.53,.91,.99)*silk*caustic;
        // Two moving reflections fold over the outer third of the lens.
        float phase=3.*a+1.02*uTime;
        float fold=.54+.083*sin(phase)+.039*sin(5.*a-1.21*uTime);
        float gleam=pow(.5+.5*cos(2.*a-1.57*uTime+.38),4.);
        float fine=inlay(r-fold,.016,aa)*smoothstep(.30,.49,r);
        float pool=inlay(r-fold-.102,.09,aa)*smoothstep(.39,.67,r);
        col+=mix(uJade,vec3(.75,.92,1.),gleam)*(.48*fine+.16*pool)*(.22+.78*gleam);
        float surge=wave(p);
        col+=mix(uJade,vec3(1.,.88,.45),.71)*surge*(.41+r);
        float alpha=.36+.46*smoothstep(.09,.68,r)+.21*surge;
        gl_FragColor=vec4(col,mix(min(.97,alpha),.115,max(flight,catchLight)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  const plate=new THREE.RingGeometry(0,r*.827,72,5);
  put(root,plate,lens).renderOrder=12;

  // Four inward pointing stones. Separate golden seats protect the silhouette
  // when the stone is only a few pixels wide.
  const cut=new THREE.OctahedronGeometry(1);
  const seats=new THREE.InstancedMesh(cut,new THREE.MeshStandardMaterial({
    color:0xffcd76,metalness:.65,roughness:.23,emissive:0x914309,emissiveIntensity:.5}),8);
  const jade=new THREE.MeshStandardMaterial({color:0x1ba9ca,metalness:.34,
    roughness:.14,emissive:0x1de6db,emissiveIntensity:.42,flatShading:true});
  const stones=new THREE.InstancedMesh(cut,jade,4);
  const stamp=new THREE.Object3D();
  for(let i=0;i<8;i++) {
    const a=i*Math.PI/4,major=i%2===0,reach=major ? .277 : .14;
    stamp.position.set((r-reach)*Math.cos(a),(r-reach)*Math.sin(a),.134);
    stamp.rotation.z=a;stamp.scale.set(reach,major ? .17 : .09,major ? .132 : .084);
    stamp.updateMatrix();seats.setMatrixAt(i,stamp.matrix);
    if(major){
      stamp.position.z=.227;stamp.scale.set(.184,.095,.111);
      stamp.updateMatrix();stones.setMatrixAt(i/2,stamp.matrix);
    }
  }
  root.add(seats,stones);
  root.position.z=RULES.shieldZ;
  root.userData.paint=(age,hit,bind,wide,pickup)=>{
    if(pickup)shared.uPickup.value.set(pickup.x,pickup.y,pickup.z,pickup.radius);
    else shared.uPickup.value.w=0;
    shared.uFlash.value=1-THREE.MathUtils.clamp(age/.36,0,1);
    shared.uHit.value.copy(hit);
    shared.uJade.value.set(bind?0xe288ff:wide?0x5affac:0x3cf3ff);
    jade.emissive.copy(shared.uJade.value);
    jade.emissiveIntensity=.50+shared.uFlash.value*.9;
  };
  return root;
}
