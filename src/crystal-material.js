import * as THREE from 'three';
import { viewClearance } from './flight-optics.js';
import { RULES } from './physics.js';

/**
 * An emerald cut in face coordinates. The pavilion slopes, octagonal girdle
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
      float cut(vec2 p){return max(max(p.x,p.y),.595*(p.x+p.y));}
      void main(){
        vec2 uv=vFace,q=abs(uv);
        float d=cut(q);
        float aa=clamp(.56*max(fwidth(uv.x),fwidth(uv.y)),.012,.19);
        float outline=1.-smoothstep(.98-aa,1.+aa,d);
        if(outline<.01)discard;
        // One large table, four side steps and four shorter corner steps.
        float corner=step(max(q.x,q.y),.595*(q.x+q.y));
        vec2 facet=q.x>q.y?vec2(sign(uv.x),0.):vec2(0.,sign(uv.y));
        facet=mix(facet,sign(uv)*.7071,corner);
        float stepCut=smoothstep(.61-aa,.65+aa,d);
        float bevel=smoothstep(.835-aa,.865+aa,d);
        float key=dot(facet,vec2(-.58,.815));
        float internal=dot(facet,vShift);
        // Looking through the table: the back image moves with the view, while
        // the outline stays on the box. Alternate long and short return facets.
        vec2 back=uv+vShift*.88+(vSeed-.5)*vec2(.22,-.16);
        // Recut only the internal image. One face stays still as the other
        // rocks through the light, independent of the small grid gaps.
        float twist=(vSeed-.5)*.63+.15*vShift.y;
        back=mat2(1.,twist,-twist,1.)*back;
        vec2 inner=abs(back);
        float exitFace=cut(inner);
        float inside=smoothstep(.58-aa,.68+aa,exitFace);
        float ratio=min(inner.x,inner.y)/max(.001,max(inner.x,inner.y));
        float fan=step(.43,ratio);
        float axis=step(inner.x,inner.y);
        float index=axis*.48+step(0.,back.x)*.22+step(0.,back.y)*.74+fan*.37;
        float mirror=fract(vSeed*.57+index);
        float path=clamp(1.24-.62*exitFace,.27,1.24);
        vec3 tint=vTint*(.44+.56*vLevel)*vShade;
        // Moving strip light shared across the vein. Coarse side-view pixels
        // integrate the smaller cuts instead of flickering between them.
        float sector=(vWorld.x+vWorld.y*.41)*.56+uTime*.80;
        float sweep=max(0.,cos(sector+vSeed*.71+internal));
        float flash=pow(sweep,12.);
        float detail=1.-smoothstep(.085,.185,aa);
        float sparkle=pow(mirror,3.)*(.47+.53*detail);
        float table=(.14+sparkle*1.12+.16*back.y+.12*path)*mix(1.,.49,inside);
        float crown=mix(.065+1.16*max(0.,key)+.46*sparkle, .38-.32*key,bevel);
        float plane=mix(table,crown,stepCut);
        vec3 col=tint*plane*(.74+.58*flash);
        vec3 sky=mix(vec3(.18,.64,1.),vec3(.45,.13,1.),vSeed);
        float stripe=1.-smoothstep(.04,.19+aa,abs(back.x+.47*back.y+.36-.7*vSeed));
        col+=sky*(.074+.46*flash)*stripe*(.21+.76*mirror);
        col+=vec3(.09,.66,.81)*sparkle*flash*(1.-stepCut);
        // Spectral return from the far girdle and a glancing line of gold
        // confined to a small fraction of the near cuts.
        vec3 ref=1.-smoothstep(vec3(.008),vec3(.061+aa),
          abs(vec3(exitFace)-vec3(.85,.78,.70)));
        col+=ref*(.075+.29*sweep)*(.19+tint)*(.41+.59*detail);
        float stepEdge=1.-smoothstep(.002,.019+aa,abs(d-.64));
        float line=1.-smoothstep(.002,.016+aa,abs(d-.927));
        col+=mix(tint,vec3(.64,1.,1.),.54)*(.16*stepEdge+.42*line)*(.16+.6*abs(key)+.29*sweep);
        float sun=pow(max(0.,sin(vSeed*37.+sector*.59)),23.);
        float fire=sun*(.15+.85*detail)*stepCut*max(0.,key);
        col+=vec3(1.51,1.07,.62)*fire*(.17+line+.55*corner);
        // A pinpoint on the upper corner, strongest as the bevel crosses the key.
        vec2 glint=abs(uv-vec2(-.764,.75));
        float star=max(0.,1.-(min(glint.x,glint.y)*8.+max(glint.x,glint.y)*1.54));
        col+=vec3(2.2,2.6,3.)*star*sun*detail;
        col+=sky*.47*flash*stepCut*max(0.,key+internal);
        float contact=step(.01,uFlight.w)*(1.-smoothstep(.2,2.4,distance(vWorld,uBall)));
        float age=uTime-uStrike.w;
        float echo=1.-smoothstep(.0,.78,abs(length(vWorld-uStrike.xyz)-age*6.5));
        echo*=1.-smoothstep(.0,.76,age);
        col+=vec3(1.,.58,.20)*(echo*1.5+contact*.37)*(.18+stepCut);
        // Clarity through the central tables, brilliant colored edges at the perimeter.
        float outer=smoothstep(3.,9.2,length(vWorld.xy));
        float alpha=.49+.21*outer+.09*inside+.22*stepCut+.13*line;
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
        col+=mix(tint,vec3(.25,.93,1.),.62)*(4.*settle*(1.-settle))*stepCut*(.10+.64*max(key,0.));
        gl_FragColor=vec4(col,outline*min(1.,alpha+echo*.20)*settle);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
