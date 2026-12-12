import * as THREE from 'three';

/** A periodic, seeded height field. RG carry the slope, B the height, A an
 * independent population of small glints. All water octaves reuse this tile. */
export function tideTexture() {
  const n=256, mask=n-1, height=new Float32Array(n*n), pixels=new Uint8Array(n*n*4);
  let seed=714025;
  function random(){
    seed^=seed<<13;
    seed^=seed>>>17;
    seed^=seed<<5;
    return (seed>>>0)/4294967296;
  }
  const ease=t=>t*t*(3-2*t);
  for(let cells=4;cells<=128;cells*=2){
    const grid=Float32Array.from({length:cells*cells},random),step=cells/n,amp=.5*(4/cells)**.78;
    for(let y=0;y<n;y++){
      const j=y*step|0,j1=(j+1)%cells,f=ease(y*step-j);
      for(let x=0;x<n;x++){
        const i=x*step|0,i1=(i+1)%cells,g=ease(x*step-i);
        const lo=grid[j*cells+i]*(1-g)+grid[j*cells+i1]*g;
        const hi=grid[j1*cells+i]*(1-g)+grid[j1*cells+i1]*g;
        height[x+y*n]+=(lo*(1-f)+hi*f)*amp;
      }
    }
  }
  const byte=x=>Math.min(255,Math.max(0,Math.round(x*255)));
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=y*n+x;
    pixels[4*i]=byte(.5+11*(height[y*n+((x+1)&mask)]-height[y*n+((x-1)&mask)]));
    pixels[4*i+1]=byte(.5+11*(height[((y+1)&mask)*n+x]-height[((y-1)&mask)*n+x]));
    pixels[4*i+2]=byte(height[i]);
    pixels[4*i+3]=random()<.012?byte(.25+.75*random()):0;
  }
  const tex=new THREE.DataTexture(pixels,n,n);
  tex.wrapS=tex.wrapT=THREE.RepeatWrapping;
  tex.magFilter=THREE.LinearFilter;tex.minFilter=THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;tex.needsUpdate=true;
  return tex;
}

/** A far atmospheric layer under both views. Perspective rays use camera heading,
 * orthographic ones are bound to the water plane. */
export function nightSky(texture,clock,portrait){
  const m=new THREE.ShaderMaterial({depthWrite:false,depthTest:false,
    uniforms:{uPortrait:portrait,uTide:{value:texture},uTime:clock},vertexShader:`
      varying float projectionShift;varying vec2 vUv, coord;varying vec3 vRay;
      void main(){
        vUv=uv;projectionShift=-.5*projectionMatrix[2][1];
        vec2 plane=position.xy/vec2(projectionMatrix[0][0],projectionMatrix[1][1]);
        vRay=vec3(plane,-1.)*mat3(viewMatrix);coord=plane;
        gl_Position=vec4(position.xy,1.,1.);
      }`,
    fragmentShader:`
      uniform sampler2D uTide;
      uniform float uTime,uPortrait;uniform mat4 projectionMatrix;
      varying float projectionShift;varying vec2 vUv, coord; varying vec3 vRay;
      void main(){
        vec3 D=normalize(vRay);
        vec2 p=isOrthographic?coord*.032:coord*1.44+vec2(.24*viewMatrix[1][2],0.);
        float t=uTime*.012;
        vec4 a=texture2D(uTide,p*.49+vec2(t*.17,.32));
        vec4 b=texture2D(uTide,p*vec2(.79,1.47)+vec2(.24,-t*.13)+a.b*.21);
        float band=.18+.21*sin(p.x*4.+t*1.8)+.18*a.b;
        float veil=exp(-8.*abs(p.y-band-.26*b.b));
        float fold=texture2D(uTide,vec2(2.2*p.x+.45*a.b,.12*p.y+t)).b;
        float cloud=smoothstep(.38,.86,b.b);
        vec3 col=mix(vec3(.001,.0025,.012),vec3(.011,.019,.070),b.b);
        col+=mix(vec3(.025,.006,.081),vec3(.006,.075,.118),a.b)*(.23+1.45*cloud);
        col+=mix(vec3(.17,.027,.31),vec3(.0,.33,.44),smoothstep(.2,.73,fold))*veil*fold*fold;
        float star=texture2D(uTide,p*1.23).a;
        float fine=texture2D(uTide,p*2.01+vec2(.39,.17)).a;
        float pulse=.64+.36*sin(uTime*1.4+p.x*32.+p.y*58.);
        col+=vec3(.61,.86,1.)*(star*star*1.9+fine*fine)*pulse;
        float mist=exp(-abs(D.z+.17)*8.);
        col+=vec3(.018,.115,.17)*mist*(.2+cloud);
        col*=1.-smoothstep(.27,.88,length(vUv-.5))*.86;
        if(isOrthographic && uPortrait>0.){
          // Engraved aureole, measured in screen heights so it stays circular on a phone.
          float aspect=projectionMatrix[1][1]/projectionMatrix[0][0];
          vec2 q=(vUv-vec2(.718,.51))*vec2(aspect,1.);
          q*=max(1.,1.56/aspect);
          float r=length(q),a=atan(q.y,q.x);
          float d=abs(r-.414),f=max(.0007,fwidth(r));
          float hair=1.-smoothstep(0.,f*1.5,min(d,abs(d-.023)));
          float rays=(1.-smoothstep(0.,.014,d))*pow(.5+.5*cos(144.*a),8.);
          float star=pow(.5+.5*cos(12.*a+3.14159),215.)*exp(-d*34.);
          vec3 pool=vec3(.022,.235,.29)*exp(-r*r*4.);
          pool+=vec3(.055,.34,.52)*exp(-d*18.);
          pool+=vec3(.98,.67,.30)*(.69*hair+.61*rays+1.4*star);
          col=col*(1.-.46*uPortrait)+pool*uPortrait;
        }
        if(!isOrthographic){
          col*=.30;
          // A distant eclipsed moon and faint orbital line, kept above the play volume.
          float shortView=smoothstep(.0,.05,abs(projectionShift));
          vec2 target=vec2(mix(-.088,-.16,shortView),.292+.029*shortView);
          vec2 moon=coord-target;
          float h=length(moon);
          float radius=.036-.010*shortView;
          float west=smoothstep(-.02,.05,-moon.x-moon.y-.006);
          float border=1.-smoothstep(.0002,.0011,abs(h-radius));
          float halo=exp(-34.*abs(h-radius));
          col+=vec3(.026,.095,.21)*halo;
          vec2 bent=vec2(moon.x+.43*moon.y,moon.y-.26*moon.x);
          float orbit=length(bent*vec2(1.,4.4))*(.036/radius);
          float ring=1.-smoothstep(.0003,.0008+fwidth(orbit),abs(orbit-.062));
          vec3 ringLight=vec3(.52,.31,.106)*ring*(.46+west);
          if(bent.y>0.)col+=ringLight;
          vec3 lunar=texture2D(uTide,moon*8.+.26).rgb;
          if(h<radius)col=mix(vec3(.002,.006,.019),vec3(.061,.16,.33)*(.29+.95*lunar.b),pow(h/radius,3.));
          col+=vec3(.75,.93,1.)*(border*(.32+west)+west*halo*.42);
          col+=vec3(.31,.60,1.)*exp(-2.*abs(h-radius)*70.)*west;
          if(bent.y<=0.)col+=ringLight;
          float horizon=.438+projectionShift-1.5*smoothstep(.01,.58,viewMatrix[2][2]);
          float distanceFog=exp(-abs(vUv.y-horizon)*19.);
          col+=vec3(.024,.10,.16)*distanceFog;
          float ridge=texture2D(uTide,vec2(p.x*.61,.45)).b;
          float peak=texture2D(uTide,vec2(p.x*1.5,.27)).b;
          float ridgeHeight=horizon+.13*max(0.,ridge+peak*.53-.57);
          col=mix(col,vec3(.003,.022,.056)+vec3(.014,.063,.078)*distanceFog,
            1.-smoothstep(ridgeHeight-.001,ridgeHeight+.002,vUv.y));
        }
        gl_FragColor=vec4(col,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`});
  const dome=new THREE.Mesh(new THREE.PlaneGeometry(2,2),m);
  dome.name='Far sky / auroral curtains';
  dome.frustumCulled=false;dome.renderOrder=-100;
  return dome;
}
