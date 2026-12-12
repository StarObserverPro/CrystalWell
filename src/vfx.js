import * as THREE from 'three';
import { QUALITY } from './quality.js';
import { RULES } from './physics.js';

// Bounded, pooled magic motes. No per-particle Mesh or draw call.
const CAPACITY = QUALITY.particles;
export function createGlowTexture() {
  const canvas = document.createElement('canvas'); canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  const grd = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(.13, 'rgba(255,255,255,.9)');
  grd.addColorStop(.39, 'rgba(255,255,255,.29)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grd; ctx.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export class MagicMotes {
  constructor(scene,tracking,heldCore) {
    this.seed=8318;
    this.particles = Array.from({ length: CAPACITY }, () => ({ life: 0, max: 1, vx: 0, vy: 0, vz: 0 }));
    this.pointer = 0;
    this.positions = new Float32Array(CAPACITY * 3);
    this.colors = new Float32Array(CAPACITY * 3);
    this.alpha = new Float32Array(CAPACITY);
    this.sizes = new Float32Array(CAPACITY);
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    geometry.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1).setUsage(THREE.DynamicDrawUsage));
    const material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uPixelRatio: { value: 1 }, uCore: { value: new THREE.Vector3() } },
      vertexShader: `
        attribute vec3 aColor; attribute float aAlpha; attribute float aSize;
        varying vec3 vColor; varying float vAlpha,vSpin,vShard; uniform float uPixelRatio;
        void main(){ vColor=aColor; vAlpha=aAlpha;
          vSpin=float(gl_VertexID)*2.4+vAlpha*3.;
          vShard=step(3.,aSize);
          vec4 mv=modelViewMatrix*vec4(position,1.0);
          gl_Position=projectionMatrix*mv;
          gl_PointSize=clamp(aSize*uPixelRatio*(115.0/max(2.0,-mv.z)),1.0,25.0);
        }`,
      fragmentShader: `
        varying vec3 vColor; varying float vAlpha,vSpin,vShard;
        uniform vec3 uCore;
        void main(){
          vec2 p=gl_PointCoord-.5;
          vec2 axis=vec2(cos(vSpin),sin(vSpin));
          vec2 q=vec2(dot(axis,p),dot(axis,vec2(-p.y,p.x)));
          float diamond=abs(q.x)*.96+abs(q.y)*2.6;
          float d=mix(length(p),diamond,vShard);
          float a=(1.-smoothstep(.09+.25*vShard,.5,d))*vAlpha;
          if(uCore.z>0.) {
            float r=length(gl_FragCoord.xy-uCore.xy)/uCore.z;
            a*=smoothstep(.88,1.28,r);
          }
          vec3 cut=mix(vColor,vec3(1.),vShard*step(0.,q.y)*.52);
          gl_FragColor=vec4(cut,a);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.object = new THREE.Points(geometry, material);
    this.object.frustumCulled = false;
    this.object.visible=false;
    this.object.renderOrder=9;
    // After a rebound the newer part of the tail is closer to the viewer
    // than the ball. Depth testing alone can't keep sparks off its silhouette.
    // Project once per active view, using actual target pixels (including DPR).
    const vp=new THREE.Vector4(),clip=new THREE.Vector4();
    this.object.onBeforeRender=(renderer,scene,camera)=>{
      const core=material.uniforms.uCore.value,flight=tracking.uFlight.value;
      let radius=flight.w;
      if(radius>0)clip.set(flight.x,flight.y,flight.z,1);
      else if(heldCore.parent.visible){
        const m=heldCore.matrixWorld.elements;
        clip.set(m[12],m[13],m[14],1);
        radius=RULES.ballRadius*Math.hypot(m[0],m[1],m[2]);
      }else{core.z=0;return;}
      renderer.getCurrentViewport(vp);
      clip.applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix);
      core.set(vp.x+vp.z*.5*(1+clip.x/clip.w),vp.y+vp.w*.5*(1+clip.y/clip.w),
        vp.w*.5*camera.projectionMatrix.elements[5]*radius/clip.w);
    };
    scene.add(this.object);
  }

  random() {
    let x=this.seed;
    x^=x<<13; x^=x>>>17; x^=x<<5;
    this.seed=x;return (x>>>0)/4294967296;
  }

  clear() {
    this.seed=8318;
    this.object.visible=false;
    for (const particle of this.particles) particle.life = 0;
    this.alpha.fill(0); this.pointer = 0;
    this.object.geometry.attributes.aAlpha.needsUpdate = true;
  }

  emit(x, y, z, count = 1, burst = false, hue = 'ice', downward = false) {
    this.object.visible=true;
    const color = Array.isArray(hue) ? new THREE.Color().setRGB(...hue, THREE.SRGBColorSpace).toArray() : hue === 'pink' ? [1, .42, .8] : hue === 'gold' ? [1, .82, .48] : [.36, .86, 1];
    for (let n = 0; n < count; n++) {
      const i = this.pointer++ % CAPACITY;
      const j = i * 3;
      const p = this.particles[i];
      const angle = this.random() * Math.PI * 2;
      const speed = (burst ? 1.7 : .38) * (.3 + this.random());
      this.positions[j] = x + (this.random() - .5) * .18;
      this.positions[j + 1] = y + (this.random() - .5) * .18;
      this.positions[j + 2] = z + (this.random() - .5) * .18;
      p.vx = Math.cos(angle) * speed;
      p.vy = Math.sin(angle) * speed;
      p.vz = downward ? -(2 + this.random() * 3) : (this.random() - .25) * speed;
      p.max = (burst ? .9 : .52) * (.6 + this.random());
      p.life = p.max;
      this.alpha[i] = .7; this.sizes[i] = burst ? 2.1 + this.random() * 2.5 : 1.35 + this.random() * 1.6;
      this.colors.set(color, j);
      this.attributesDirty = true;
    }
  }

  update(dt, ratio) {
    if(!this.object.visible)return;
    let active=false;
    for (let i = 0; i < CAPACITY; i++) {
      const p = this.particles[i];
      if (p.life <= 0) { this.alpha[i] = 0; continue; }
      p.life = Math.max(0, p.life - dt);
      if(p.life>0)active=true;
      const j = i * 3;
      this.positions[j] += p.vx * dt;
      this.positions[j + 1] += p.vy * dt;
      this.positions[j + 2] += p.vz * dt;
      p.vz -= dt * .33;
      this.alpha[i] = (p.life / p.max) ** 1.3 * .8;
    }
    this.object.visible=active;
    if (this.attributesDirty) {
      this.object.geometry.attributes.aColor.needsUpdate = true;
      this.object.geometry.attributes.aSize.needsUpdate = true;
      this.attributesDirty = false;
    }
    this.object.geometry.attributes.position.needsUpdate = true;
    this.object.geometry.attributes.aAlpha.needsUpdate = true;
    this.object.material.uniforms.uPixelRatio.value = ratio;
  }
}
