import * as THREE from 'three';
import { emblem } from './icons-3d.js';
import { put } from './model-kit.js';

/** One enamel face per control. CSS buttons provide the hit areas and keyboard semantics. */
export function control(kind,element,ivory) {
  const root=new THREE.Group();
  const face=new THREE.ShaderMaterial({
    toneMapped:false,uniforms:{uEmphasis:{value:0},uDown:{value:0},uOn:{value:0}},
    vertexShader:`
      varying vec2 p;
      void main(){p=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}
    `,
    fragmentShader:`
      varying vec2 p;uniform float uEmphasis,uDown,uOn;
      void main(){
        float a=atan(p.y,p.x),r=length(p);
        float bevel=cos(mod(a+.19635,.392699)-.19635)*r;
        float aa=.53*fwidth(bevel);
        float glint=.55+.45*sin(2.*a-.42);
        vec3 metal=mix(vec3(.38,.17,.04),vec3(1.,.86,.54),glint);
        float activeLight=max(uEmphasis,uOn*.76);
        metal=mix(metal,vec3(.5,1.,.95),activeLight*.85);
        vec3 enamel=mix(vec3(.002,.008,.032),vec3(.006,.065,.135),.49+.49*p.y);
        enamel+=vec3(.006,.17,.24)*activeLight*(.45+.5*r);
        enamel+=vec3(.023,.047,.077)*smoothstep(.24,.84,bevel)*glint;
        vec3 col=mix(enamel,metal,1.-smoothstep(.021,.021+aa,abs(bevel-.856)));
        col+=metal*(.13+uEmphasis*.54)*(1.-smoothstep(.0,aa+.019,abs(bevel-.738)));
        col=mix(col,vec3(.002,.008,.032),smoothstep(.88,.955,bevel));
        col+=metal*(1.-smoothstep(.0,.093,abs(p.x)+abs(abs(p.y)-.88)));
        gl_FragColor=vec4(col*(1.-.29*uDown),1.);
        #include <colorspace_fragment>
      }`});
  put(root,new THREE.CircleGeometry(24,48),face);
  const symbol=emblem(kind,ivory);symbol.scale.setScalar(kind==='sound'?17:18);
  symbol.position.z=5;root.add(symbol);
  const alt=kind==='restart'?null:emblem(kind==='pause'?'play':'muted',ivory);
  if(alt){alt.scale.setScalar(18);alt.position.set(kind==='pause'?1:0,0,5);root.add(alt);}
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
