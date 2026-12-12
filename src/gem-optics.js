import * as THREE from 'three';
import { viewClearance } from './flight-optics.js';
import { QUALITY } from './quality.js';

/** One small HDR strip rig, also used for the dragon and shield PMREM. */
export function crystalEnvironment() {
  const w=QUALITY.reflectionWidth,h=QUALITY.reflectionHeight;
  const data=new Uint16Array(w*h*4);
  const panels=[
    [.08,.38,.025,.24,7,.24,.82,1],[.21,.42,.007,.29,11,1,.82,.5],
    [.41,.61,.072,.08,4,.09,.48,1],[.535,.31,.023,.25,7,.48,.27,1],
    [.61,.42,.008,.3,9,.94,.95,1],[.8,.62,.045,.19,4,.18,1,.93],
    [.94,.4,.009,.28,7,.6,.35,1],
  ];
  for(let y=0;y<h;y++) for(let x=0;x<w;x++){
    const u=x/w,v=y/h,i=(y*w+x)*4;
    let r=.002,g=.008,b=.035;
    for(const [px,py,sx,sy,power,tr,tg,tb] of panels){
      const dx=(u-px)/sx,dy=(v-py)/sy;
      if(Math.abs(dx)>1.5||Math.abs(dy)>1.5)continue;
      const f=Math.exp(-(dx**6)-(dy**8))*power;
      r+=f*tr;g+=f*tg;b+=f*tb;
    }
    data[i]=THREE.DataUtils.toHalfFloat(r);data[i+1]=THREE.DataUtils.toHalfFloat(g);
    data[i+2]=THREE.DataUtils.toHalfFloat(b);data[i+3]=0x3c00;
  }
  const texture=new THREE.DataTexture(data,w,h,THREE.RGBAFormat,THREE.HalfFloatType);
  texture.minFilter=texture.magFilter=THREE.LinearFilter;
  texture.wrapS=THREE.RepeatWrapping;
  texture.mapping=THREE.EquirectangularReflectionMapping;
  texture.needsUpdate=true;
  return texture;
}

/** A reflected softbox, a refracted lookup from a virtual pavilion facet,
 * and a narrow spectral fire line. No screen capture, scene texture or full-frame blur. */
export function opticalCrystal(environment,clock,tracking) {
  return new THREE.ShaderMaterial({transparent:true,depthWrite:false,
    uniforms:{...tracking,uSky:{value:environment},uTime:clock},
    vertexShader:`
      varying vec3 p,n;
      varying vec2 cut;
      void main(){
        p=(modelMatrix*vec4(position,1.)).xyz;n=normal;cut=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
      }`,
    fragmentShader:`
      ${viewClearance}
      uniform sampler2D uSky;uniform float uTime;
      varying vec3 p,n;
      varying vec2 cut;
      vec2 skyUv(vec3 d){
        vec2 uv=vec2(atan(d.y,d.x)*.159155+.5,asin(clamp(d.z,-1.,1.))*.31831+.5);
        return uv;
      }
      void main(){
        vec3 N=normalize(n);
        vec3 V=isOrthographic?vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]):normalize(cameraPosition-p);
        float f=clamp(dot(N,V),0.,1.);
        float fresnel=.05+.92*pow(1.-f,4.);
        float a=atan(p.y,p.x),r=length(p.xy);
        vec3 radial=vec3(p.xy/r,0.);
        float slope=dot(N,radial);
        vec3 R=reflect(-V,N),T=refract(-V,N,.665);
        float t=cut.x,across=cut.y;
        float fold=fract(t*3.);
        vec3 back=normalize(vec3(radial.xy*(.44-.96*step(.5,across)),-.66)+
          vec3(-radial.y,radial.x,0.)*(fold-.5));
        vec3 inner=reflect(T,back);
        // A small continuous drift brings the strip lights over successive cuts.
        // Channel offsets grow obliquely, using one existing HDR atlas only.
        float path=.85/max(.31,abs(dot(T,back)));
        vec2 drift=vec2(.035*sin(uTime*.49),.017*cos(uTime*.71));
        vec3 softbox=texture2D(uSky,skyUv(R)+drift).rgb;
        vec2 center=skyUv(inner)-drift*.81;
        vec2 offset=vec2(.0019,.0006)*path*(1.12-f*.74);
        vec3 fire=vec3(texture2D(uSky,center-offset).r,texture2D(uSky,center).g,texture2D(uSky,center+offset).b);
        vec3 hue=mix(vec3(.005,.41,.62),vec3(.138,.023,.65),.5+.5*sin(a*3.+r*1.7));
        vec3 trans=exp(-(1.-hue)*path*.68);
        float panel=.5+.5*sin(15.*R.x-6.*R.y+R.z*11.);
        float seam=abs(fract(across*1.+.5)-.5);
        float facet=pow(max(0.,1.-seam*3.),8.);
        float core=.5+.5*cos(a*20.-uTime*.45+3.*slope);
        float flash=pow(max(0.,cos(a*4.+uTime*.38)),36.);
        vec3 col=hue*(.11+.43*panel+.23*core)+trans*fire*.67+softbox*(.155+fresnel*.68);
        col+=vec3(.12,.63,1.)*(facet*(.12+core*.82)+fresnel*.58);
        col+=vec3(.72,.91,1.)*flash*(.15+facet+.45*panel);
        float lip=1.-smoothstep(.012,.055,abs(r-9.87));
        col+=vec3(.23,.86,1.)*lip*.92;
        // Near rim lightens into transparent glass over the player's landing area.
        float nearArc=smoothstep(.24,.92,dot(radial,normalize(vec3(cameraPosition.xy,0.))));
        float alpha=.90-.34*nearArc+.08*facet;
        float window=max(.9*clearance(p,uFlight,.75,1.62),.70*clearance(p,uGuard,.85,1.38));
        alpha=mix(alpha,.19,window);
        gl_FragColor=vec4(col,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
}

export function rimSegmentGeometry(index,count=10){
  const pos=[],idx=[],uv=[],stations=6,sides=8;
  for(let k=0;k<stations;k++){
    const t=k/(stations-1),a=(index+t)*Math.PI*2/count;
    const swell=Math.sin(t*Math.PI);
    const h=11.39+swell*(.055+.16*Math.sin(index*2.8+k*3.4));
    const r=11.22+.13*swell*Math.cos(k*7+index*2.8);
    const profile=[[9.91,10.44],[9.83,10.93],[10.08,h-.09],[10.48+swell*.14,h+.16],
      [r-.19,h-.05],[r,11.04],[r-.05,10.49],[10.56,10.32]];
    for(let j=0;j<sides;j++){
      const [d,z]=profile[j],angle=a+swell*.036*Math.sin(j*2.9+k*1.7+index);
      pos.push(Math.cos(angle)*d,Math.sin(angle)*d,z);
      uv.push(t,j);
    }
  }
  for(let k=0;k<stations-1;k++)for(let j=0;j<sides;j++){
    const a=k*sides+j,b=k*sides+(j+1)%sides;
    if((k+j)%2)idx.push(a,b,b+sides,a,b+sides,a+sides);
    else idx.push(a,b,a+sides,b,b+sides,a+sides);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('uv',new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(idx);
  const flat=g.toNonIndexed();
  g.dispose();
  flat.computeVertexNormals();
  return flat;
}
