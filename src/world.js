import * as THREE from 'three';
import { RULES, clamp } from './physics.js';
import { QUALITY } from './quality.js';
import { makeDragon } from './dragon.js';
import { createGlowTexture } from './vfx.js';
import { CrystalField } from './crystal-field.js';
import { crown } from './crown.js';
import { MagicSea } from './magic-sea.js';
import { nightSky,tideTexture } from './sea-sky.js';
import { crystalEnvironment } from './gem-optics.js';
import { makeAegis } from './aegis.js';
import { ballDepthScale,mainBallDepthScale,depthHeat } from './visual-math.js';
import { crystal,put } from './model-kit.js';
import { emblem } from './icons-3d.js';

import { ballMaterial, occultedArc, landingReticle, aimPoint } from './flight-optics.js';

const COLORS={wide:0x71e6d6,slow:0x8aaeff,bind:0xca98ff,treasure:0xffd383};

export class CrystalWorld extends CrystalField {
  constructor(scene,game){
    super(scene,game);
    this.clock={value:0};
    this.heatColor=new THREE.Color();
    this.glowMap=createGlowTexture();
    const tide=tideTexture();
    scene.environment=crystalEnvironment();
    scene.background=new THREE.Color(0x040a1b);
    this.portrait={value:0};
    scene.add(nightSky(tide,this.clock,this.portrait));
    this.sea=new MagicSea(scene,tide);
    this.rim=crown(scene,this.clock,this.tracking);
    const sky=new THREE.HemisphereLight(0xa2c8ff,0x211945,.31);
    sky.position.set(0,0,1);
    const key=new THREE.DirectionalLight(0xbcecff,1.18);
    key.position.set(-9,-7,9);
    const rim=new THREE.DirectionalLight(0x6d70ff,1.45);
    rim.position.set(5,8,2);
    scene.add(sky,key,rim);
    this.shield=makeAegis(this.clock,this.tracking);
    scene.add(this.shield);
    this.makeBall();
    this.dragon=makeDragon(this.coverage,tide,this.clock,this.portrait);
    scene.add(this.dragon);
    this.bubbles=Array.from({length:QUALITY.maxBubbles},()=>this.createBubble());
    this.holdMaterial=new THREE.MeshBasicMaterial({color:0x87fff2,transparent:true,opacity:.98,toneMapped:false,
      depthTest:true,depthWrite:false,side:THREE.FrontSide});
    this.heldCue=new THREE.Group();this.heldCue.name='Above-shield held-ball beacon';this.shield.add(this.heldCue);
    this.heldCue.position.z=.46;this.heldCue.renderOrder=100;
    this.heldCore=put(this.heldCue,this.ball.geometry,ballMaterial());
    this.heldCore.renderOrder=90;
    // Solid cradle pieces ABOVE the shield, depth-tested against the metal and the sphere.
    for(let i=0;i<3;i++){
      const a=i*Math.PI*2/3;
      const piece=put(this.heldCue,new THREE.OctahedronGeometry(1,0),this.holdMaterial,
        [Math.cos(a)*.53,Math.sin(a)*.53,-.04],[.19,.13,.35]);piece.rotation.z=a;piece.renderOrder=90;
    }
    this.launchGlyph=emblem('play',this.holdMaterial);this.launchGlyph.scale.setScalar(.38);
    this.launchGlyph.renderOrder=101;this.launchGlyph.position.set(0,-.77,.24);this.launchGlyph.traverse(o=>{o.renderOrder=91;});this.shield.add(this.launchGlyph);
    this.launchGlyph.traverse(o=>o.layers.set(1));
    this.bindGems=[];
    for(let i=0;i<3;i++){const m=put(this.shield,new THREE.OctahedronGeometry(.14,0),this.holdMaterial,[-.35+i*.35,.98,.58]);m.renderOrder=90;this.bindGems.push(m);}

  }
  createBubble(){
    const root=new THREE.Group();root.name='Rising magic bubble';root.visible=false;this.scene.add(root);
    const shell=put(root,new THREE.SphereGeometry(.68,24,16),new THREE.MeshPhysicalMaterial({
      color:0xceefff,transparent:true,opacity:.23,depthWrite:false,roughness:.08,metalness:.03,clearcoat:1,iridescence:1,envMapIntensity:1.5}));shell.renderOrder=8;
    const icons={};for(const [kind,color] of Object.entries(COLORS)){
      const symbol=emblem(kind,crystal(color,{metalness:.08,emissiveIntensity:.34}));symbol.scale.setScalar(.68);root.add(symbol);icons[kind]=symbol;
    }root.userData={shell,icons};return root;
  }
  makeBall() {
    const geometry=new THREE.IcosahedronGeometry(RULES.ballRadius,2);
    const mainCore=new THREE.Mesh(geometry,ballMaterial());
    const sideCore=new THREE.Mesh(geometry,ballMaterial());
    const halo=()=>new THREE.Sprite(new THREE.SpriteMaterial({
      map:this.glowMap,transparent:true,blending:THREE.AdditiveBlending,
      depthTest:true,depthWrite:false,toneMapped:false
    }));
    this.ball=sideCore;this.ball.name='Side / flight';
    this.ballHalo=halo();this.ballHalo.renderOrder=1;
    const topGlow=halo();topGlow.renderOrder=1;topGlow.scale.set(1.63,1.63,1);
    this.ghost=new THREE.Group();this.ghost.name='Main / flight';
    this.ghost.add(topGlow,mainCore);
    this.ghost.traverse(part=>part.layers.set(1));
    this.ball.layers.set(2);this.ballHalo.layers.set(2);
    // The hidden silhouette draws only broken arcs, never another full sphere.
    const trace=occultedArc(geometry,mainCore.material);
    trace.layers.set(1);mainCore.add(trace);
    const sideTrace=occultedArc(geometry,sideCore.material);
    sideTrace.layers.set(2);sideCore.add(sideTrace);
    this.predictor=landingReticle();
    this.scene.add(this.ball,this.ballHalo,this.ghost,this.predictor);
  }

  update(dt,t,rise=0){
    this.clock.value=t;
    const g=this.game;
    this.shield.visible=g.state!=='won';
    this.shield.position.set(g.shield.x,g.shield.y,RULES.shieldZ);
    this.ball.position.set(g.ball.x, g.ball.y, g.ball.z);
    this.ballHalo.position.copy(this.ball.position);
    const ball=g.ball;
    const aim=g.state==='playing'?aimPoint(ball,g.shield,this.predictor.position):0;
    this.predictor.visible=aim>0;
    this.predictor.material.uniforms.uAlpha.value=aim*.8;
    this.predictor.scale.setScalar(1+.05*Math.sin(t*6));
    this.dragon.userData.update(t,rise,g.dragonResponse.at(t));
    const color=this.heatColor; color.setRGB(...depthHeat(this.game.ball.z),THREE.SRGBColorSpace);
    this.ball.material.uniforms.uColor.value.copy(color);
    this.ballHalo.material.color.copy(color);this.ballHalo.material.opacity=.44;
    this.ghost.position.copy(this.ball.position);
    const [glow, core] = this.ghost.children;
    glow.material.color.copy(color);
    glow.material.opacity = .34;
    core.material.uniforms.uColor.value.copy(color);
    this.predictor.material.uniforms.uTint.value.copy(color);
    const u=this.crystals.material.uniforms;
    u.uTime.value=t;
    u.uBall.value.copy(this.ball.position);
    const held=g.held,hidden=['respawning','lost','won'].includes(g.state);
    // Flight silhouettes stay at the physical location; held state gets ONE above-shield beacon.
    this.ball.visible=!hidden&&!held;this.ballHalo.visible=!hidden&&!held;this.ghost.visible=!hidden&&!held;
    this.heldCue.visible=held;this.launchGlyph.visible=held;this.predictor.visible=!held&&!hidden&&this.predictor.visible;
    const scale=ballDepthScale(g.ball.z);
    this.ball.scale.setScalar(scale);this.ballHalo.scale.set(1.7*scale,1.7*scale,1);
    this.ghost.scale.setScalar(mainBallDepthScale(g.ball.z));

    this.sea.update(t,rise);
    this.heldCore.scale.setScalar(1+Math.sin(t*3)*.08);
    this.holdMaterial.color.set(g.readyReason==='capture'?0xd2a0ff:0x87fff2);
    this.heldCore.material.uniforms.uColor.value.copy(this.holdMaterial.color);
    this.heldCue.rotation.z=t*.4;

    this.bindGems.forEach((m,i)=>{m.visible=i<g.effects.bind;});
    const grow=g.shieldRadius/RULES.shieldRadius,hit=clamp(1-(t-g.lastShieldAt)/.22,0,1);
    this.shield.scale.set(grow,grow,1-.18*hit);
    this.shield.userData.flash.value=hit;
    this.launchGlyph.scale.setScalar(.39*(1+Math.sin(t*3)*.12));
    this.bubbles.forEach((root,i)=>{
      const orb=g.powerups[i];root.visible=!!orb;if(!orb)return;
      root.position.set(orb.x,orb.y,orb.z);root.userData.shell.material.color.set(COLORS[orb.kind]);
      for(const [kind,icon] of Object.entries(root.userData.icons))icon.visible=kind===orb.kind;
    });
  }
  showSeal(seal,crown,shield){
    this.crystals.material.uniforms.uSeal.value=seal;
    this.crystals.visible=this.sideCrystals.visible=seal>0;
    const mount=this.rim.userData.mount;
    mount.visible=crown>0;
    mount.scale.setScalar(1+2.35*(1-crown)**2);
    // Scale around the lip, not the world origin.
    mount.position.z=10.55*(1-mount.scale.z);
    this.shield.visible=shield>0;
    this.shield.scale.multiplyScalar(shield);
  }
  prepareView(camera,side,now){
    super.prepareView(camera,side,now);
    this.sea.view(camera);
    const actor=side?this.ball:this.ghost;
    const radius=actor.visible?RULES.ballRadius*actor.scale.x:0;
    this.tracking.uFlight.value.copy(actor.position).setW(radius);
    this.tracking.uGuard.value.copy(this.shield.position).setW(
      this.shield.visible?RULES.shieldRadius*this.shield.scale.x:0);
    // These are 3D solid silhouettes, billboarded per actual rendering camera, not flat SVGs.
    const q=camera.quaternion;
    if(this.launchGlyph.visible&&!side){
      this.launchGlyph.quaternion.copy(q);
      this.launchGlyph.position.set(0,-.74,0).applyQuaternion(q);
      this.launchGlyph.position.z=.20;
    }
    for(const root of this.bubbles)if(root.visible) {
      for(const icon of Object.values(root.userData.icons))if(icon.visible)icon.quaternion.copy(q);
    }
  }
}
