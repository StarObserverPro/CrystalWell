import * as THREE from 'three';
import { viewClearance } from './flight-optics.js';
import { RULES } from './physics.js';

/**
 * An emerald cut in face coordinates. The four pavilion slopes, beveled girdle
 * and reflected back edges are shading features. Physics still owns the box.
 * The contract is one surface draw per view, including after a fracture.
 */
export function makeCrystalMaterial(tracking) {
  return new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, side:THREE.FrontSide,
    uniforms:{...tracking,
      uSeal:{value:1},uTime:{value:0},uBall:{value:new THREE.Vector3()},uSide:{value:0},
      uStrike:{value:new THREE.Vector4(0,0,0,-50)},uIsolation:{value:0}
    },
    vertexShader:`
      attribute vec3 aOpenPositive, aOpenNegative;
      varying vec3 vWorld, vTint;
      varying vec2 vFace, vShift;
      varying float vSeed, vLevel, vTop, vShade;
      void main(){
        // All four vertices of a buried face take the same clipped position.
        float open=dot(max(normal,vec3(0)),aOpenPositive)+dot(max(-normal,vec3(0)),aOpenNegative);
        if(open<.5){gl_Position=vec4(2.,2.,2.,1.);return;}
        vec3 center=instanceMatrix[3].xyz;
        vWorld=center+position;
        vTop=normal.z;
        vFace=uv*2.-1.;
        vLevel=clamp((center.z+${(-RULES.brickBottom).toFixed(2)})/${((RULES.levels-1)*RULES.brickStep).toFixed(2)},0.,1.);
        vSeed=fract(dot(center,vec3(.37173,.64389,.4123)));
        vTint=instanceColor;
        vec3 V=isOrthographic?vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]):normalize(cameraPosition-center);
        vec3 D=refract(-V,normal,.665);
        vec3 tangent=vec3(normal.z+normal.y,0.,-normal.x);
        if(abs(normal.y)>.1)tangent=vec3(1.,0.,0.);
        vec3 up=cross(normal,tangent);
        vShift=vec2(dot(D,tangent),dot(D,up));
        vShade=.45+.55*abs(dot(normal,normalize(vec3(-.33,-.66,1.))));
        gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }`,
    fragmentShader:`
      ${viewClearance}
      varying vec3 vWorld, vTint;
      varying vec2 vFace, vShift;
      varying float vSeed, vLevel, vTop, vShade;
      uniform float uTime,uSide,uIsolation,uSeal;
      uniform vec4 uStrike;
      uniform vec3 uBall;
      float cut(vec2 p){return max(max(p.x,p.y),.533*(p.x+p.y)+.05);}
      void main(){
        vec2 uv=vFace, q=abs(uv);
        float f=max(fwidth(uv.x),fwidth(uv.y));
        float d=cut(q);
        float aa=clamp(f*.7,.015,.21);
        float outline=1.-smoothstep(.97-aa,1.+aa,d);
        if(outline<.01)discard;
        float stepCut=smoothstep(.67-aa,.7+aa,d);
        float bevel=smoothstep(.88-aa,.93+aa,d);
        vec2 facet=q.x>q.y?vec2(sign(uv.x),0.):vec2(0.,sign(uv.y));
        if(.533*(q.x+q.y)+.05>max(q.x,q.y))facet=sign(uv)*.707;
        vec2 back=uv+vShift*.86+(vSeed-.5)*.16;
        vec2 inner=abs(back);
        float exitFace=cut(inner);
        // Internal image shifted by the viewing ray, with a dark return face
        // beside a thin, spectrally split reflection of the back bevel.
        float path=clamp(1.24-.62*exitFace,.27,1.24);
        float inside=smoothstep(.70-aa,.80+aa,exitFace);
        vec3 reflection=1.-smoothstep(vec3(.008),vec3(.055+aa),
          abs(vec3(exitFace)-vec3(.85,.80,.75)));
        float table=.76+.24*back.y;
        float key=dot(facet,vec2(-.58,.815));
        float internal=dot(facet,vShift);
        float diffuse=mix(table,mix(.23+max(key,0.)*.94,1.-.62*key,bevel),stepCut);
        float sector=(vWorld.x+vWorld.y*.47)*.49+uTime*.57;
        float sweep=max(0.,cos(sector+vSeed*2.1+internal));
        float glint=pow(sweep,28.)*pow(max(0.,key*.7+.38),4.);
        float stepEdge=1.-smoothstep(.012,.03+aa,abs(d-.7));
        float line=1.-smoothstep(.008,.027+aa,abs(d-.936));
        float plane=step(inner.x,inner.y)*.09+step(back.x,back.y)*.065;
        float level=mix(.35,1.,vLevel)*vShade;
        vec3 tint=vTint*(.36+.64*level);
        float shard=abs(back.y)>abs(back.x)*1.23?sign(back.y):sign(back.x)*.45;
        float mirror=fract(vSeed*.53+shard*.29+vShift.x*.43-vShift.y*.22);
        vec3 col=tint*(diffuse*(.40-.21*inside)+.08*path+plane)*(.44+1.11*mirror);
        float ref=1.-smoothstep(.018,.16+aa,abs(uv.x+.56*uv.y+vShift.x-.51+vSeed*.51));
        col+=vec3(.015,.12,.16)*ref*(.18+mirror*sweep);
        float glimmer=pow(max(0.,sin(vSeed*23.+sector*.52)),16.);
        col+=vec3(.06,.27,.34)*glimmer*smoothstep(.12,.85,mirror);
        col+=mix(vec3(.33,.74,1.),vec3(.37,.14,.99),vSeed)*(.09+.88*glimmer)*max(key,0.)*stepCut;
        col+=reflection*(.055+.11*sweep)*(.2+tint);
        col+=mix(tint,vec3(.73,1.,1.),.42)*(.16*stepEdge+.55*line)*(.12+.75*abs(key)+.33*sweep);
        col+=vec3(1.14,1.38,1.6)*glint*(line+.21*stepCut);
        float contact=step(.01,uFlight.w)*(1.-smoothstep(.2,2.4,distance(vWorld,uBall)));
        float age=uTime-uStrike.w;
        float echo=1.-smoothstep(.0,.78,abs(length(vWorld-uStrike.xyz)-age*6.5));
        echo*=1.-smoothstep(.0,.76,age);
        col+=vec3(1.,.58,.20)*(echo*1.5+contact*.37)*(.18+stepCut);
        // Clarity through the central tables, brilliant colored edges at the perimeter.
        float outer=smoothstep(3.,9.2,length(vWorld.xy));
        float alpha=.40+.21*outer+.08*inside+.24*stepCut+.16*line;
        alpha=mix(alpha,.69+.18*stepCut,uSide);
        // Front glass retains a thin blue veil. Its back layers fail the ball depth test.
        float window=clearance(vWorld,uFlight,.86,1.86);
        float penumbra=1.-smoothstep(.35,1.85,length((vWorld.xy-uGuard.xy)/max(.01,uGuard.w)));
        col*=1.-.18*penumbra*vLevel*step(.1,uGuard.w);
        alpha*=1.-.47*contact;
        alpha=mix(alpha,.046,window);
        echo*=1.-window;
        if(uIsolation==1.){col=vec3(.05+.52*vLevel,.12+.35*max(0.,vTop),.38);alpha=.95;}
        if(uIsolation==2.){col=tint*.55;alpha=.56;}
        float settle=smoothstep(0.,.47,uSeal-.40*vLevel-.10*vSeed);
        gl_FragColor=vec4(col,outline*min(1.,alpha+echo*.20)*settle);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
