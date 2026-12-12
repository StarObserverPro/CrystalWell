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

const white = new THREE.Color(0xffffff);

function flightBallMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { uColor: { value: new THREE.Color() } },
    vertexShader: `
      varying vec3 vSurfaceNormal;
      void main() {
        vSurfaceNormal = normalMatrix * normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      varying vec3 vSurfaceNormal;
      void main() {
        vec3 normal = normalize(vSurfaceNormal);
        float light = .48 + .62 * max(0., dot(normal, normalize(vec3(-.46, .54, .71))));
        float gloss = pow(max(0., dot(normal, normalize(vec3(-.28, .36, .89)))), 36.);
        vec3 spec=vec3(1.,.97,.91)*gloss*.83;
        float rim=pow(1.-abs(normal.z),3.);
        vec3 color=uColor*(light+.42*rim)+spec+vec3(.72,.91,1.)*rim*.33;
        gl_FragColor = vec4(color,1.);
        #include <colorspace_fragment>
      }`,
  });
}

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
    scene.add(nightSky(tide,this.clock));
    this.sea=new MagicSea(scene,tide);
    this.rim=crown(scene,this.clock);
    const sky=new THREE.HemisphereLight(0xa2c8ff,0x211945,.31);
    sky.position.set(0,0,1);
    const key=new THREE.DirectionalLight(0xbcecff,1.18);
    key.position.set(-9,-7,9);
    const rim=new THREE.DirectionalLight(0x6d70ff,1.45);
    rim.position.set(5,8,2);
    scene.add(sky,key,rim);
    this.shield=makeAegis(this.clock);
    scene.add(this.shield);
    this.makeBall();
    this.dragon=makeDragon(this.coverage,tide,this.clock);
    scene.add(this.dragon);
    this.bubbles=Array.from({length:QUALITY.maxBubbles},()=>this.createBubble());
    this.holdMaterial=new THREE.MeshBasicMaterial({color:0x87fff2,transparent:true,opacity:.98,toneMapped:false,
      depthTest:false,depthWrite:false,side:THREE.FrontSide});
    this.heldCue=new THREE.Group();this.heldCue.name='Above-shield held-ball beacon';this.shield.add(this.heldCue);
    this.heldCue.position.z=.27;this.heldCue.renderOrder=100;
    this.heldCore=put(this.heldCue,this.ball.geometry,flightBallMaterial());
    this.heldCore.renderOrder=90;
    // Solid cradle pieces ABOVE the shield, visible through any rim or shield face.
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
    const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(RULES.ballRadius, 2),
      new THREE.MeshBasicMaterial({ color: 0xf8f2d4 }));
    mesh.name = 'Magic ball'; this.scene.add(mesh); this.ball = mesh;
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowMap,
      color: 0xa7e7ff, blending: THREE.AdditiveBlending,
      transparent: true, opacity: .85, depthWrite: false }));
    halo.scale.set(2.1, 2.1, 1);
    this.scene.add(halo); this.ballHalo = halo;
    const topGhost = new THREE.Group();
    topGhost.layers.set(1); // orthographic main camera only
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowMap,
      color: 0xc4efff, opacity: .75, transparent: true,
      depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending }));
    glow.scale.set(2.65, 2.65, 1);
    const core=new THREE.Mesh(this.ball.geometry,flightBallMaterial());
    topGhost.add(glow, core);
    topGhost.traverse(part=>part.layers.set(1));
    this.scene.add(topGhost); this.ghost=topGhost;
    const sideGlow = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glowMap,
      color: 0xd4f4ff, opacity: .67, transparent: true,
      depthTest: false, depthWrite: false, blending: THREE.AdditiveBlending }));
    sideGlow.layers.set(2); // independent true-3D silhouette for side view, not projection
    sideGlow.scale.set(1.75, 1.75, 1);
    sideGlow.renderOrder = 50;
    this.scene.add(sideGlow); this.sideGhost = sideGlow;
    const predictor=put(this.scene,new THREE.OctahedronGeometry(.42),new THREE.MeshBasicMaterial({
      color:0xffd791,transparent:true,opacity:.4,depthWrite:false,depthTest:false}));
    predictor.layers.set(1);
    this.predictor=predictor;
    core.name = 'Main-view flight ball';
    this.ghost.renderOrder = 60;
    core.renderOrder = 60;
    glow.scale.set(1.74, 1.74, 1);
    glow.material.toneMapped = false;
    glow.renderOrder = 59;
    // Each view draws a single solid ball. The main view reads through the seal.
    this.ball.layers.set(2);
    this.ballHalo.layers.set(2);
    this.ballHalo.scale.set(1.7, 1.7, 1);
    this.predictor.renderOrder = 58;

  }

  update(dt,t,rise=0){
    this.clock.value=t;
    const g=this.game;
    this.shield.visible=g.state!=='won';
    this.shield.position.set(g.shield.x,g.shield.y,RULES.shieldZ);
    this.ball.position.set(g.ball.x, g.ball.y, g.ball.z);
    this.ballHalo.position.copy(this.ball.position);
    this.sideGhost.position.copy(this.ball.position);
    this.sideGhost.material.opacity = .50 + .14 * Math.sin(t * 8);
    this.ballHalo.material.opacity = .63 + .13 * Math.sin(t * 11);
    const ball = g.ball;
    const approaching = g.state === 'playing' && ball.vz > 1 && ball.z > 4.4;
    this.predictor.visible = approaching;
    if (approaching) {
      const future = Math.max(0, (RULES.shieldZ - ball.z) / ball.vz);
      const x = ball.x + ball.vx * future, y = ball.y + ball.vy * future;
      const r = Math.hypot(x, y);
      const ratio = r > RULES.wellRadius ? RULES.wellRadius / r : 1;
      this.predictor.position.set(x * ratio, y * ratio, RULES.shieldZ + 1.2);
      this.predictor.material.opacity = .24 + .34 * Math.min(1, ball.z / RULES.shieldZ);
      this.predictor.scale.setScalar(.7 + Math.sin(t * 7) * .06);
    }
    this.dragon.userData.update(t,rise);
    const color=this.heatColor; color.setRGB(...depthHeat(this.game.ball.z),THREE.SRGBColorSpace);
    this.ball.material.color.copy(color).lerp(white,.37);
    this.ballHalo.material.color.copy(color);this.sideGhost.material.color.copy(color);
    this.ghost.position.copy(this.ball.position);
    const [glow, core] = this.ghost.children;
    glow.material.color.copy(color);
    glow.material.opacity = .34;
    core.material.uniforms.uColor.value.copy(color);
    this.predictor.position.z=RULES.shieldZ+.04;
    this.predictor.material.color.copy(color);
    const u=this.crystals.material.uniforms;
    u.uTime.value=t;
    u.uBall.value.copy(this.ball.position);
    const held=g.held,hidden=['respawning','lost','won'].includes(g.state);
    // Flight silhouettes stay at the physical location; held state gets ONE above-shield beacon.
    this.ball.visible=!hidden&&!held;this.ballHalo.visible=!hidden&&!held;this.ghost.visible=!hidden&&!held;this.sideGhost.visible=!hidden&&!held;
    this.heldCue.visible=held;this.launchGlyph.visible=held;this.predictor.visible=!held&&!hidden&&this.predictor.visible;
    const scale=ballDepthScale(g.ball.z);
    this.ball.scale.setScalar(scale);this.ballHalo.scale.set(1.7*scale,1.7*scale,1);
    this.ghost.scale.setScalar(mainBallDepthScale(g.ball.z));
    this.sideGhost.scale.set(1.75*scale,1.75*scale,1);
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
  prepareView(camera,side,now){
    super.prepareView(camera,side,now);
    this.sea.view(camera);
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
