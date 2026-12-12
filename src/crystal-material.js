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
      uMotion:{value:1},uSeal:{value:1},uTime:{value:0},uBall:{value:new THREE.Vector3()},uSide:{value:0},
      uStrike:{value:new THREE.Vector4(0,0,0,-50)},uIsolation:{value:0}
    },
    vertexShader:`
      attribute vec3 aOpenPositive, aOpenNegative;
      attribute vec4 aEcho;
      varying vec4 vTide;
      uniform float uTime,uMotion,uSeal;
      varying float vSettle;
      varying vec3 vWorld, vTint;
      varying vec2 vFace, vShift;
      varying float vSeed, vLevel, vTop, vShade;
      void main(){
        // All four vertices of a buried face take the same clipped position.
        float open=dot(max(normal,vec3(0)),aOpenPositive)+dot(max(-normal,vec3(0)),aOpenNegative);
        if(open<.5){gl_Position=vec4(2.,2.,2.,1.);return;}
        vec3 center=instanceMatrix[3].xyz;
        vTop=normal.z;
        vFace=uv*2.-1.;
        vLevel=clamp((center.z+${(-RULES.brickBottom).toFixed(2)})/${((RULES.levels-1)*RULES.brickStep).toFixed(2)},0.,1.);
        vSeed=fract(dot(center,vec3(.37173,.64389,.4123)));
        // The camera looks down at an angle. Keep the last opening above
        // the projected eyes as successive layers close from the rim.
        vSettle=1.;
        if(uSeal<1.){
          vec2 fromBrow=center.xy+vec2(.45,1.54+1.83*vLevel);
          float sector=atan(fromBrow.y,fromBrow.x);
          float radius=length(fromBrow)+.43*cos(10.*sector+vLevel);
          float start=.58*(1.-clamp(radius/10.15,0.,1.))+.12*vLevel+.048*vSeed;
          vSettle=smoothstep(start,start+.24,uSeal);
          if(vSettle<.002){gl_Position=vec4(2.,2.,2.,1.);return;}
        }
        vWorld=center+position*mix(.74,1.,vSettle);
        vWorld.z+=.42*(1.-vSettle);
        vTint=instanceColor;
        // One warped wavefront spans the entire volume. Sample it at the
        // exposed vertices so both views see the same light move through a cut.
        float t=uTime*uMotion;
        vec3 p=vWorld;
        float bend=sin(p.y*.41-p.z*.16-t*.39)+.48*cos(p.x*.43+p.z*.52+t*.34);
        float phase=.55*p.x+.34*p.y-.40*p.z+1.23*bend-.72*t;
        float sheet=.5+.5*cos(phase);
        float crossLight=.5+.5*sin(.27*p.x-.46*p.y+.59*p.z+.73*bend+t*.51);
        // The arrival times come from a bounded face-connected flood.
        vec2 age=uTime-aEcho.xy;
        vec2 energy=aEcho.zw*smoothstep(vec2(-.005),vec2(.072),age);
        vec2 front=energy*(1.-smoothstep(vec2(.085),vec2(.235),age));
        vec2 after=energy*(1.-smoothstep(vec2(.15),vec2(.52),age));
        vTide=vec4(sheet,crossLight,max(front.x,front.y),max(after.x,after.y))*vec4(1.,1.,uMotion,uMotion);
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
      varying vec4 vTide;
      varying vec3 vWorld, vTint;
      varying vec2 vFace, vShift;
      varying float vSeed, vLevel, vTop, vShade;
      uniform float uTime,uSide,uIsolation;
      varying float vSettle;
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
        float tide=vTide.x,fold=vTide.y;
        float sweep=smoothstep(.14,.97,tide);
        float flash=smoothstep(.78,.995,tide)*(.32+.68*fold);
        float filament=smoothstep(.925,1.,tide)*smoothstep(.4,.97,fold);
        float shade=(.46+.54*vLevel)*vShade;
        vec3 tint=mix(vTint,vec3(.028,.72,1.),.29*sweep);
        tint=mix(tint,vec3(.31,.045,.86),.24*(1.-fold)*(1.-tide));
        tint*=shade*(.68+.39*sweep+.14*fold);
        float detail=1.-smoothstep(.085,.185,aa);
        float sparkle=mirror*mirror*mirror*(.34+.42*detail);
        float table=(.20+sparkle*.72+.09*back.y+.12*path)*mix(1.,.55,inside);
        float crown=mix(.065+1.16*max(0.,key)+.46*sparkle, .38-.32*key,bevel);
        float plane=mix(table,crown,stepCut);
        vec3 col=tint*plane*(.74+.62*flash);
        vec3 sky=mix(vec3(.18,.64,1.),vec3(.45,.13,1.),vSeed);
        float stripe=1.-smoothstep(.04,.19+aa,abs(back.x+.47*back.y+.36-.7*vSeed));
        col+=sky*(.053+.31*flash)*stripe*(.21+.76*mirror);
        col+=vec3(.09,.66,.81)*sparkle*flash*(1.-stepCut);
        // Spectral return from the far girdle and a glancing line of gold
        // confined to a small fraction of the near cuts.
        vec3 ref=1.-smoothstep(vec3(.008),vec3(.061+aa),
          abs(vec3(exitFace)-vec3(.85,.78,.70)));
        col+=ref*(.075+.29*sweep)*(.19+tint)*(.41+.59*detail);
        float stepEdge=1.-smoothstep(.002,.019+aa,abs(d-.64));
        float line=1.-smoothstep(.002,.016+aa,abs(d-.927));
        col+=mix(tint,vec3(.55,1.,1.),.48)*(.15*stepEdge+.32*line)*(.16+.59*abs(key)+.32*sweep);
        float sun=smoothstep(.68,.98,vSeed)*filament;
        col+=mix(vec3(.008,.14,.37),vec3(.033,.61,.56),fold)*flash*(.23+.34*stepCut)*shade;
        col+=vec3(.27,.86,1.)*filament*(.112+line*.54+stepCut*max(.0,key)*.32);
        float fire=sun*(.15+.85*detail)*stepCut*max(0.,key);
        col+=vec3(1.51,1.07,.62)*fire*(.17+line+.55*corner);
        // A pinpoint on the upper corner, strongest as the bevel crosses the key.
        vec2 glint=abs(uv-vec2(-.764,.75));
        float star=max(0.,1.-(min(glint.x,glint.y)*8.+max(glint.x,glint.y)*1.54));
        col+=vec3(2.2,2.6,3.)*star*sun*detail;
        col+=sky*.47*flash*stepCut*max(0.,key+internal);
        float contact=step(.01,uFlight.w)*(1.-smoothstep(.2,2.4,distance(vWorld,uBall)));
        float origin=1.-smoothstep(0.,.22,uTime-uStrike.w);
        origin*=1.-smoothstep(.46,2.8,distance(uStrike.xyz,vWorld));
        float echo=vTide.z;
        vec3 signal=mix(vec3(.006,.44,.84),vec3(.99,.27,.067),smoothstep(.08,.43,echo));
        col=mix(col,col*vec3(.86,.51,.27),echo);
        col+=signal*vTide.w*(.129+.24*stepCut+line*.33);
        col+=vec3(1.,.46,.09)*(origin+echo*.74+contact*.28)*(.24+.68*stepCut+line*.41);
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
        if(uIsolation==2.){col=vTint*shade*.55;alpha=.56;}
        if(uIsolation==3.){col=vec3(.015,.12,.34)*sweep+vec3(.36,.75,1.)*filament;alpha=.92;}
        if(uIsolation==4.){col=vec3(.008,.015,.046)+signal*vTide.w+vec3(.7,.28,.04)*echo;alpha=.9;}
        float settle=vSettle;
        vec3 glaze=mix(vec3(.95,.58,.15),vec3(.12,.78,1.),settle);
        col+=glaze*(4.*settle*(1.-settle))*stepCut*(.26+.71*max(key,0.));
        gl_FragColor=vec4(col,outline*min(1.,alpha+echo*.20)*settle);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}
