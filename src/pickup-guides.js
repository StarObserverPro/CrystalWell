import * as THREE from 'three';
import { PICKUP_SPEED, canCatchPickup } from './gameplay.js';
import { RULES } from './physics.js';
import { JEWELS } from './pickups.js';

// Every centre lies on the physical shield plane. Project the world vertical
// in the current camera, including its foreshortening. The thin riser is a
// spatial cue, the two advancing arcs are a clock for the last three seconds.
export function pickupGuides(count,tracking,reduced){
  const geo=new THREE.PlaneGeometry(2,2);
  const state=new THREE.InstancedBufferAttribute(new Float32Array(count*2),2);
  geo.setAttribute('aApproach',state.setUsage(THREE.DynamicDrawUsage));
  const material=new THREE.ShaderMaterial({
    transparent:true,depthTest:true,depthWrite:false,toneMapped:false,
    uniforms:{uFlight:tracking.uFlight,uMotion:{value:+!reduced}},
    vertexShader:`
      attribute vec2 aApproach;
      uniform vec4 uFlight;
      varying vec2 p,ball;
      varying vec3 tint;
      varying float delay,aligned,span,ballR;
      void main(){
        delay=aApproach.x;aligned=aApproach.y;
        vec4 aim=modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.);
        vec3 offset=mat3(viewMatrix)*vec3(0.,0.,delay*${PICKUP_SPEED.toFixed(3)});
        span=length(offset.xy);
        vec2 up=span>.0001?offset.xy/span:vec2(0.,1.);
        vec2 across=vec2(up.y,-up.x);
        p=position.xy*1.34;
        p.y-=(1.-position.y)*.5*span;
        aim.xy+=across*p.x+up*p.y;
        aim.z-=offset.z*clamp(-p.y/max(.001,span),0.,1.);
        // Keep the cue off the flight silhouette, even when it is behind glass.
        ball=aim.xy-(viewMatrix*vec4(uFlight.xyz,1.)).xy;
        ballR=uFlight.w;
        tint=instanceColor;
        gl_Position=projectionMatrix*aim;
      }`,
    fragmentShader:`
      varying vec2 p,ball;
      varying vec3 tint;
      varying float delay,aligned,span,ballR;
      uniform float uMotion;
      void main(){
        vec2 q=vec2(p.x,p.y*1.065);
        float r=length(q),aa=max(.012,fwidth(r)*.56);
        float soon=1.-smoothstep(.06,1.,delay);
        float arc=atan(abs(q.x),q.y)/3.141593;
        float advance=1.-smoothstep(.0,3.,delay);
        float filled=1.-smoothstep(advance-.021,advance+.021,arc);
        float radius=.969-.058*soon-.074*aligned;
        float line=abs(r-radius);
        float rail=1.-smoothstep(.011+.024*filled,.052+aa+.024*filled,line);
        float shadow=1.-smoothstep(.074,.158+aa,line);
        float signal=1.-smoothstep(.016,.062+aa,abs(arc-advance)*2.0);
        float pulse=pow(max(.0,cos(10.*delay)),4.)*soon*uMotion;
        vec3 ice=mix(tint,vec3(.96,1.,.98),.26+.30*aligned);
        vec3 light=mix(ice,vec3(1.,.77,.32),.66*aligned);
        float weight=.57+.32*soon+.58*filled;
        float cap=abs(p.x)+.64*abs(q.y-radius-.03);
        float jewel=1.-smoothstep(.112,.175+aa,cap);
        float pin=1.-smoothstep(.01,.073+aa,abs(abs(p.x)-radius)+abs(q.y)*.57);
        float haze=exp(-line*8.);
        vec3 col=vec3(.002,.008,.028)+tint*(.018+.169*haze);
        float tab=abs(abs(q.x)-.692-.66*abs(q.y));
        float lock=aligned*(1.-smoothstep(.049,.085+aa,tab))*(1.-smoothstep(.145,.239,abs(q.y)));
        col+=light*rail*(weight+.72*signal+.54*pulse);
        col+=mix(tint,vec3(1.,.96,.72),.53+.41*aligned)*(jewel+pin*.95);
        float alpha=max(shadow*(.70+.24*filled+.12*soon),max(jewel,pin));
        alpha=max(alpha,max(.24*(1.-smoothstep(.64,1.12,r)),.44*haze));
        // A single lit bead moves from the token towards the hollow target.
        float lead=-p.y;
        float shaft=smoothstep(.87,1.43,span)*smoothstep(-.04,.17,lead)*(1.-smoothstep(span-.70,span-.48,lead));
        float bead=abs(p.x)+.43*abs(lead-mix(.31,max(.32,span-.55),fract(.36+delay*.95*uMotion)));
        float tip=1.-smoothstep(.055,.114+aa,bead);
        float thread=1.-smoothstep(.009,.045+aa,abs(p.x));
        float stem=shaft*max(tip,thread*.88);
        float ray=shaft*exp(-abs(p.x)*(5.+11.*smoothstep(.0,.65,lead)));
        col+=tint*ray*.69+ice*stem;
        alpha=max(alpha,ray*.63);
        float diamond=abs(abs(q.x)+abs(q.y)-.24);
        float mark=(1.-smoothstep(.012,.052+aa,diamond))*smoothstep(1.12,1.9,span);
        col+=ice*mark;
        alpha=max(alpha,mark*.84);
        alpha=max(alpha,stem);
        alpha*=smoothstep(.49,.72,length(p+vec2(0.,span)));
        col=mix(col,vec3(1.,.69,.14),lock);
        alpha=max(alpha,lock);
        if(ballR>0.)alpha*=smoothstep(.96,1.54,length(ball)/ballR);
        if(alpha<.01) discard;
        gl_FragColor=vec4(col,alpha);
        #include <colorspace_fragment>
      }`
  });
  const mesh=new THREE.InstancedMesh(geo,material,count);
  mesh.name='Pickup / shield-plane projection';
  mesh.frustumCulled=false;mesh.layers.set(1);mesh.renderOrder=13;
  const stamp=new THREE.Matrix4(),color=new THREE.Color();
  mesh.setColorAt(0,color);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
  mesh.visible=false;mesh.count=0;
  mesh.userData.track=game=>{
    let i=0,nearest=null;
    for(const orb of game.powerups){
      if(orb.collected||orb.z>RULES.shieldZ||i>=count)continue;
      stamp.makeTranslation(orb.x,orb.y,RULES.shieldZ);
      mesh.setMatrixAt(i,stamp);
      mesh.setColorAt(i,color.set(JEWELS[orb.kind].color));
      const aligned=canCatchPickup(orb,game.shield,game.shieldRadius);
      if(aligned&&(!nearest||orb.z>nearest.z))nearest=orb;
      state.setXY(i,(RULES.shieldZ-orb.z)/PICKUP_SPEED,+aligned);
      i++;
    }
    mesh.visible=i>0;mesh.count=i;
    if(i)state.needsUpdate=mesh.instanceColor.needsUpdate=mesh.instanceMatrix.needsUpdate=true;
    return nearest;
  };
  return mesh;
}
