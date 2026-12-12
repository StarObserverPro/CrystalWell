import * as THREE from 'three';
import { emblem } from './icons-3d.js';
import { RULES } from './physics.js';
import { PICKUPS } from './gameplay.js';

// One palette and one set of solid glyphs for drops, impacts and the HUD.
// Light silhouettes on smoked glass stay legible over both scales and crystal.
export const JEWELS=Object.freeze({
  wide:    {color:0x20f9b3,ink:0xbfffee,scale:.73},
  slow:    {color:0x4dbeff,ink:0xc4f5ff,scale:.78},
  bind:    {color:0xf285ff,ink:0xffdcff,scale:.80},
  treasure:{color:0xffb52f,ink:0xffe69a,scale:.91}
});

export function pickupGlyph(kind,hud=false) {
  const info=JEWELS[kind];
  return emblem(kind,new THREE.MeshBasicMaterial({
    color:info.ink,toneMapped:false,transparent:!hud,depthWrite:hud
  }));
}

function capsule() {
  return new THREE.ShaderMaterial({
    uniforms:{uTint:{value:new THREE.Color()},uKind:{value:0},uPhase:{value:0},uNear:{value:0}},
    transparent:true,toneMapped:false,depthWrite:false,
    vertexShader:`
      varying vec2 p;
      void main(){
        p=position.xy/.65;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 p;
      uniform vec3 uTint;
      uniform float uPhase,uKind,uNear;
      void main(){
        vec2 q=abs(p);
        float a=atan(p.y,p.x),r=length(p);
        float shape=r;
        if(uKind<.5)shape=max(max(q.y*1.08,q.x*.82),dot(q,vec2(.56,.78)));
        else if(uKind<1.5)shape=max(q.x*1.04,dot(q,vec2(.52,.865)));
        else if(uKind<2.5)shape=r*(.96+.045*cos(a*6.));
        else shape=max(max(q.x,q.y)*.89,(q.x+q.y)*.706);
        float aa=max(.012,.6*fwidth(shape));
        float coat=1.-smoothstep(1.-aa,1.+aa,shape);
        float rim=1.-smoothstep(.012,.082+aa,abs(shape-.89));
        float cut=.5+.5*cos(a*8.-uPhase*.62);
        float gleam=pow(max(0.,cos(a-uPhase*1.68)),13.);
        float inlay=smoothstep(.53,.96,shape);
        vec3 col=vec3(.003,.008,.033)+uTint*(.032+.27*inlay*cut);
        col+=mix(uTint,vec3(1.,.94,.71),.17+.69*gleam)*rim*(1.+.55*uNear);
        float cap=1.-smoothstep(.008,.056+aa,abs(shape-.71));
        col+=uTint*cap*.22;
        float aura=exp(-max(0.,shape-.98)*5.)*(.38+.33*uNear);
        // Two rising sparks stay attached to the token and never mark a second hit.
        float gem=abs(q.x-1.05)+abs(p.y-.52*sin(uPhase+.6*p.x))*.46;
        float ray=(1.-smoothstep(.025,.072+aa*.48,gem))*uNear;
        float halo=clamp(aura+ray,0.,1.);
        vec3 lit=mix(uTint,vec3(1.,.98,.84),ray);
        gl_FragColor=vec4(mix(lit,col,coat),mix(halo,.98,coat));
        #include <colorspace_fragment>
      }`});
}

export function pickupPool(scene,count,reduced) {
  const disk=new THREE.PlaneGeometry(2.36,2.36);
  const symbols=PICKUPS.map(kind=>pickupGlyph(kind));
  return Array.from({length:count},()=>{
    const root=new THREE.Group(),face=new THREE.Mesh(disk,capsule());
    root.name='Rising spell / cut glass';
    root.visible=false;
    root.add(face);scene.add(root);
    const icons=symbols.map((s,i)=>{
      const glyph=s.clone(),k=PICKUPS[i];
      glyph.position.z=.075;glyph.scale.setScalar(JEWELS[k].scale);
      root.add(glyph);
      return glyph;
    });
    const u=face.material.uniforms;
    root.userData.update=(orb,t)=>{
      const past=orb ? orb.z-RULES.shieldZ : 0;
      root.visible=!!orb && past<.54;
      if(!root.visible)return;
      root.userData.scale=(.80+.22*THREE.MathUtils.smoothstep(past,-6,0))*
        (1-THREE.MathUtils.smoothstep(past,0,.55));
      root.position.set(orb.x,orb.y,orb.z);
      const kind=PICKUPS.indexOf(orb.kind);
      const near=1-THREE.MathUtils.smoothstep(Math.abs(orb.z-RULES.shieldZ),0,2.7);
      const phase=reduced?0:(t-orb.bornAt)*1.75+orb.id*1.63;
      u.uNear.value=near;u.uPhase.value=phase;u.uKind.value=kind;
      u.uTint.value.set(JEWELS[orb.kind].color);
      for(let i=0;i<icons.length;i++)icons[i].visible=kind===i;
      root.userData.current=icons[kind];
    };
    root.userData.align=(camera,side)=>{
      root.quaternion.copy(camera.quaternion);
      // Draw the two pieces of each charm together, back to front, after the
      // crystal field and before the transparent shield. Opaque depth still wins.
      const m=camera.matrixWorldInverse.elements,p=root.position;
      const z=m[2]*p.x+m[6]*p.y+m[10]*p.z;
      const order=8+z*.0002;
      face.renderOrder=order;
      for(const mesh of root.userData.current.children)mesh.renderOrder=order+.000001;
      root.scale.setScalar(side?1.16*root.userData.scale:root.userData.scale);
    };
    return root;
  });
}
