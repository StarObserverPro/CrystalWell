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
  gem.userData.place=(w,h,p,fade,offset)=>{
    gem.visible=fade>.001;
    if(!gem.visible)return;
    // Match the title's em size without measuring the DOM during playback.
    const compact=w/h<=1.25;
    const size=compact?w*.074:Math.min(w*.0805,h*.15);
    const x=(compact ? .23 : .237)*w-4.7*size*offset/100;
    frame.value.set(2*x/w-1,1-2*(.52*h-1.48*size)/h,size/w,size/h);
    phase.value=.17+p*3.72;alpha.value=fade;
  };
  return gem;
}
