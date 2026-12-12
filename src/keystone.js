import * as THREE from 'three';

// The title jewel is drawn once in the opening camera. The girdle and crown
// rotate in 3D, with a second facet direction visible through the front.
export function keystone() {
  const pos=[];
  const vertex=(i,y,r,turn=0)=>[r*Math.cos(i*Math.PI/4+turn),y,r*Math.sin(i*Math.PI/4+turn)];
  for(let i=0;i<8;i++){
    const a=vertex(i,.10,.44), b=vertex(i+1,.10,.44);
    const c=vertex(i,-.04,.42,.14),d=vertex(i+1,-.04,.42,.14);
    pos.push(...a,0,1,0,...b, ...a,...b,...c,...c,...b,...d, ...c,...d,0,-1,0);
  }
  const g=new THREE.BufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.computeVertexNormals();
  const frame={value:new THREE.Vector4()},phase={value:0},alpha={value:0};
  const mat=new THREE.ShaderMaterial({uniforms:{frame,phase,alpha},transparent:true,
    depthTest:false,depthWrite:false,side:THREE.FrontSide,
    vertexShader:`
      uniform vec4 frame;
      uniform float phase;
      varying vec3 P,N;
      void main() {
        float c=cos(phase),s=sin(phase);
        mat3 turn=mat3(c,0.,s, 0.,1.,0., -s,0.,c);
        P=turn*position;
        N=turn*normal;
        gl_Position=vec4(frame.xy+P.xy*frame.zw,0.,1.);
      }`,
    fragmentShader:`
      uniform float alpha;
      varying vec3 P,N;
      void main(){
        float face=dot(N,vec3(-.77,.43,.42));
        float seam=abs(P.x-.31*P.y+.22*N.x);
        float fire=1.-smoothstep(.014,.055+fwidth(seam),abs(seam-.15));
        float rim=pow(1.-max(0.,N.z),2.);
        vec3 tint=mix(vec3(.023,.015,.83),vec3(.001,1.66,1.35),.56+.43*P.y);
        vec3 col=tint*(.13+1.21*max(face,0.)+fire*.66);
        col+=vec3(1.4,1.7,2.)*(rim*.64+pow(max(face,0.),24.)+fire*.082);
        col+=vec3(1.6,1.07,.45)*(1.-smoothstep(.045,.12,abs(P.y-.037)));
        gl_FragColor=vec4(col,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  const gem=new THREE.Mesh(g,mat);
  gem.layers.set(1);gem.frustumCulled=false;gem.renderOrder=101;
  gem.visible=false;
  // Trace the last section of the jewel's curved flight with a narrow strip.
  // It starts in title coordinates and lands on the projected brow bone.
  const flight={value:new THREE.Vector4()},travel={value:0},glow={value:0};
  const ribbon=new THREE.Mesh(new THREE.PlaneGeometry(1,1,36,1),
    new THREE.ShaderMaterial({
      transparent:true,depthWrite:false,depthTest:false,toneMapped:false,
      blending:THREE.AdditiveBlending,
      uniforms:{flight,travel,glow,frame},
      vertexShader:`
        uniform vec4 flight,frame;
        uniform float travel;
        varying vec2 strip;
        void main(){
          float t=travel*mix(.38,1.,uv.x);
          vec2 d=flight.zw-flight.xy;
          vec2 tangent=d+vec2(.20,.99)*(1.-2.*t);
          vec2 side=normalize(vec2(-tangent.y,tangent.x));
          vec2 at=mix(flight.xy,flight.zw,t)+vec2(.20,.99)*t*(1.-t);
          strip=vec2(uv.x,uv.y*2.-1.);
          gl_Position=vec4(at+side*strip.y*vec2(frame.zw)*.72,0.,1.);
        }`,
      fragmentShader:`
        uniform float travel,glow;
        varying vec2 strip;
        void main(){
          float x=strip.x,y=strip.y;
          float tail=smoothstep(.0,.9,x);
          float braid=abs(y-.34*(1.-x)*sin(x*13.+travel*9.));
          float light=tail*(exp(-abs(y)*3.)*.54+exp(-abs(y)*21.)+.48*exp(-braid*37.));
          gl_FragColor=vec4(mix(vec3(.08,.64,1.),vec3(1.,.86,.5),x*x),glow*light);
          #include <colorspace_fragment>
        }`
    }));
  ribbon.frustumCulled=false;ribbon.layers.set(1);ribbon.renderOrder=100;
  gem.add(ribbon);
  gem.userData.place=(w,h,p,brow)=>{
    const smooth=THREE.MathUtils.smoothstep;
    const fade=1-smooth(p,.553,.599);
    gem.visible=fade>.001;
    if(!gem.visible)return;
    // Match the title's em size without measuring the DOM during playback.
    const compact=w/h<=1.25;
    const size=compact?w*.074:Math.min(w*.0805,h*.15);
    const startX=2*(compact ? .23 : .237)-1,startY=1-2*(.52*h-1.48*size)/h;
    const t=smooth(p,.293,.556),arc=t*(1-t);
    const s=size*(1-.49*t+.16*Math.sin(Math.PI*t));
    const x=startX+(brow.x-startX)*t+.20*arc;
    const y=startY+(brow.y-startY)*t+.99*arc;
    frame.value.set(x,y,s/w,s/h);
    flight.value.set(startX,startY,brow.x,brow.y);
    travel.value=t;glow.value=smooth(p,.309,.386)*(1-smooth(p,.502,.569));
    ribbon.visible=glow.value>.001;
    phase.value=.17+p*3.72+2.47*t;alpha.value=fade;
  };
  return gem;
}
