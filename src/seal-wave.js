import * as THREE from 'three';

// A wave in the top crystal plane. The first centre is directly above the
// moving brow along the opening camera ray. The last matches the well axis.
export function sealWave(){
  const geo=new THREE.PlaneGeometry(2,2);
  const material=new THREE.ShaderMaterial({
    transparent:true,depthTest:true,depthWrite:false,toneMapped:false,
    uniforms:{uAge:{value:0},uGain:{value:0}},
    vertexShader:`
      varying vec2 p;
      void main(){
        p=position.xy;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 p;
      uniform float uAge,uGain;
      float line(float d,float w,float aa){return 1.-smoothstep(w,w+aa,abs(d));}
      void main(){
        float r=length(p),aa=max(.002,fwidth(r));
        float a=atan(p.y,p.x);
        float crest=.84-r;
        float burst=1.-smoothstep(.0,.42,uAge);
        float sector=mod(10.*a+3.14159,6.283185)-3.14159;
        float local=abs(sector)*.083;
        float ray=exp(-local*62.)*smoothstep(.56,.84,r)*(1.-smoothstep(.84,.986,r));
        float wake=exp(-12.*abs(crest))*(.58+.42*cos(10.*a));
        float leading=line(crest,.003,aa)*.95;
        float inside=line(r-.746-.034*sin(10.*a),.002,aa)*smoothstep(.08,.55,uAge);
        float cut=line(abs(r-.822)+local*.87-.055,.004,aa);
        float hair=line(r-.87,.002,aa)*smoothstep(.35,.71,sin(50.*a));
        float k=smoothstep(.14,.57,uAge);
        float light=.42*wake+leading+.39*hair+.46*inside+(.72*cut+ray)*k;
        vec3 hue=mix(vec3(.06,.78,1.),vec3(1.,.76,.28),min(1.,cut+ray+.64*leading));
        float star=exp(-10.*r)+exp(-abs(p.y)*61.-abs(p.x)*4.);
        vec3 c=hue*light+vec3(.35,.83,1.)*burst*star*1.53;
        gl_FragColor=vec4(c,uGain*min(1.,light+star*burst));
        #include <colorspace_fragment>
      }`,
    blending:THREE.AdditiveBlending
  });
  const wave=new THREE.Mesh(geo,material);
  wave.layers.set(1);wave.renderOrder=6;
  wave.name='Opening / travelling seal';
  wave.visible=false;
  const axis=new THREE.Vector3(),smooth=THREE.MathUtils.smoothstep;
  wave.userData.place=(unit,camera,brow)=>{
    wave.visible=unit>.55&&unit<.81;
    if(!wave.visible)return;
    const t=smooth(unit,.55,.745);
    axis.set(0,0,1).applyQuaternion(camera.quaternion);
    wave.position.copy(brow).addScaledVector(axis,(4.64-brow.z)/axis.z);
    wave.position.x*=1-t;wave.position.y*=1-t;
    wave.scale.setScalar(.86+10.62*t);
    material.uniforms.uAge.value=t;
    material.uniforms.uGain.value=smooth(unit,.55,.571)*(1-smooth(unit,.722,.81));
  };
  return wave;
}
