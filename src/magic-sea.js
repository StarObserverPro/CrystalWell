import * as THREE from 'three';
import { BARRIER } from './barrier-math.js';

/** One wide visual sea; only the original well aperture participates in physics. */
export class MagicSea {
  constructor(scene,texture) {
    const rings=29,sectors=54,positions=[0,0,0],indices=[];
    for(let r=1;r<=rings;r++)for(let s=0;s<sectors;s++){
      const a=s*Math.PI*2/sectors,d=BARRIER.visualRadius*(r/rings)**2;positions.push(Math.cos(a)*d,Math.sin(a)*d,0);
    }
    for(let s=0;s<sectors;s++)indices.push(0,1+s,1+(s+1)%sectors);
    for(let r=1;r<rings;r++)for(let s=0;s<sectors;s++){
      const a=1+(r-1)*sectors+s,b=1+(r-1)*sectors+(s+1)%sectors;
      indices.push(a,a+sectors,b,b,a+sectors,b+sectors);
    }
    const geometry=new THREE.BufferGeometry();geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));geometry.setIndex(indices);
    this.impacts=Array.from({length:6},()=>new THREE.Vector4(0,0,-100,0));this.cursor=0;
    this.material=new THREE.ShaderMaterial({transparent:true,depthWrite:false,side:THREE.DoubleSide,forceSinglePass:true,
      uniforms:{uTime:{value:0},uRise:{value:0},uEye:{value:new THREE.Vector3()},uTide:{value:texture},uImpacts:{value:this.impacts}},
      vertexShader:`
        uniform float uTime;varying vec3 vWorld;varying vec3 vNormal;
        void main(){vec3 p=position;float z=${BARRIER.z.toFixed(6)};vec2 dz=vec2(0.);
          ${BARRIER.waves.map(([a,x,y,w],i)=>`float t${i}=dot(p.xy,vec2(${x},${y}))+uTime*${w};z+=${a}*sin(t${i});dz+=${a}*vec2(${x},${y})*cos(t${i});`).join('\n')}
          p.z=z;vNormal=normalize(vec3(-dz,1.));vWorld=(modelMatrix*vec4(p,1.)).xyz;
          gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
        }`,
      fragmentShader:`
        uniform float uTime,uRise;
        uniform vec3 uEye;
        uniform sampler2D uTide;
        uniform vec4 uImpacts[6];
        varying vec3 vWorld,vNormal;
        void main(){
          vec2 p=vWorld.xy;
          vec3 V=isOrthographic?vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]):normalize(uEye-vWorld);
          float d=length(p),t=uTime*.026;
          vec4 a=texture2D(uTide,p*.033+vec2(.1+t*.21,.27-t*.4));
          vec4 b=texture2D(uTide,p*.078+a.rg*.023+vec2(.4-t*.41,.14+t*.22));
          vec4 c=texture2D(uTide,p*.185+b.rg*.046+vec2(t*.19,.67-t*.5));
          vec2 flow=(a.rg-.5)*.48+(b.rg-.5)*.29+(c.rg-.5)*.14;
          float ripple=0.;
          for(int i=0;i<6;i++){
            float age=uTime-uImpacts[i].z;
            if(age>=0.&&age<2.4){
              float delta=length(p-uImpacts[i].xy)-age*3.2;
              ripple+=exp(-delta*delta*7.-age*1.25)*uImpacts[i].w;
            }
          }
          vec3 N=normalize(vNormal+vec3(flow,.02));
          vec3 R=reflect(-V,N);
          float f=pow(clamp(1.-abs(dot(N,V)),0.,1.),4.);
          float wave=d+.7*a.b+.3*b.b+.13*c.b;
          float ring=exp(-abs(wave-10.2)*1.22);
          float striae=.5+.5*cos(wave*7.-uTime*1.52);
          float lace=1.-smoothstep(.0,.041+fwidth(a.b),abs((a.b+b.b*.51+c.b*.23)-.998));
          vec3 deep=vec3(.001,.006,.021);
          vec3 lagoon=mix(vec3(.02,.007,.065),vec3(.003,.115,.14),smoothstep(.22,.74,b.b+.24*R.x));
          vec3 col=deep+lagoon*(.17+ring+.19*striae+.14*lace);
          col+=vec3(.013,.19,.24)*ring*(.39*lace+.58*pow(striae,5.));
          col+=vec3(.036,.24,.36)*f*(b.b+.22);
          col+=vec3(.17,.49,.6)*pow(max(0.,dot(R,normalize(vec3(-.58,.67,.38)))),45.);
          col+=vec3(.02,.28,.33)*ripple;
          float fade=1.-smoothstep(11.,22.,d);
          col=mix(deep,col,.18+.82*fade);
          col+=vec3(.18,.7,.98)*pow(max(b.a,a.a),2.)*(.38+.62*striae);
          float alpha=mix(.26,.95,smoothstep(6.4,13.6,d))+.14*ring+.14*f;
          alpha*=1.-smoothstep(.10,.84,uRise);
          gl_FragColor=vec4(col,min(.985,alpha));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`});
    this.mesh=new THREE.Mesh(geometry,this.material);this.mesh.name='Undulating horizontal magical sea';this.mesh.renderOrder=2;this.mesh.frustumCulled=false;
    this.mesh.userData.visualRadius=BARRIER.visualRadius;this.mesh.userData.collisionRadius=BARRIER.radius;
    scene.add(this.mesh);
  }
  impact(x,y,time,strength=1){this.impacts[this.cursor++%this.impacts.length].set(x,y,time,strength);}
  update(time,rise=0){this.material.uniforms.uTime.value=time;this.material.uniforms.uRise.value=rise;this.mesh.visible=rise<.88;}
  view(camera){this.material.uniforms.uEye.value.copy(camera.position);}
  reset(){for(const v of this.impacts)v.set(0,0,-100,0);this.cursor=0;}
}
