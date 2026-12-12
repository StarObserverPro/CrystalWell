import * as THREE from 'three';
import { RULES, brickPosition } from './physics.js';
import { CrystalWaves } from './crystal-waves.js';
import { trackingUniforms } from './flight-optics.js';
import { makeCrystalMaterial } from './crystal-material.js';

function rng(seed) {
  return () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
}

export class CrystalField {
  constructor(scene,game){
    this.scene=scene;
    this.game=game;
    this.coverage=new THREE.DataTexture(new Uint8Array(RULES.cells**2),RULES.cells,RULES.cells,THREE.RedFormat);
    this.coverage.magFilter=this.coverage.minFilter=THREE.LinearFilter;
    this.tracking=trackingUniforms();
    this.waves=new CrystalWaves();
    this.makeCrystalField();
  }
  makeCrystalField() {
    this.records=[]; this.fieldVersion=0;
    this.surfaceVersion=-1;this.surfaceRecords=[];
    this.sortDirection=new THREE.Vector3();
    const random=rng(8401), cursor=new THREE.Object3D();
    const aqua=new THREE.Color(0x02ffce),ice=new THREE.Color(0x1689ff);
    const violet=new THREE.Color(0xbd53ff),deep=new THREE.Color(0x3f1cdf);
    for(let id=0;id<this.game.grid.length;id++) {
      if(!this.game.grid[id]) continue;
      const k=Math.floor(id/(RULES.cells*RULES.cells)), rem=id%(RULES.cells*RULES.cells);
      const p=brickPosition(rem%RULES.cells,Math.floor(rem/RULES.cells),k);
      cursor.position.set(p.x,p.y,p.z);cursor.updateMatrix();
      // Continuous mineral veins across the seal; the lowest beds are amethyst.
      const vein=.44+.26*Math.sin(.36*p.x+.28*p.y+.11*k)
        +.16*Math.sin(.38*p.y-.21*p.x+.38*k)+.11*(random()-.5);
      const color=deep.clone().lerp(violet,Math.max(0,.83-.08*k+.24*Math.cos(.35*p.x)));
      color.lerp(ice,THREE.MathUtils.smoothstep(vein+.038*k,.33,.85));
      color.lerp(aqua,THREE.MathUtils.smoothstep(vein,.51,.93)).multiplyScalar(.81+random()*.26);
      this.records.push({id,p,k,ix:rem%RULES.cells,iy:Math.floor(rem/RULES.cells),matrix:cursor.matrix.clone(),color,alive:true});
    }
    this.byId=new Map(this.records.map(r=>[r.id,r]));
    const size=2*RULES.brickHalf;
    const geometry=new THREE.BoxGeometry(size,size,size),material=makeCrystalMaterial(this.tracking);
    this.crystals=new THREE.InstancedMesh(geometry,material,this.records.length);
    this.sideCrystals=new THREE.InstancedMesh(geometry.clone(),material,this.records.length);
    for(const [i,body] of [this.crystals,this.sideCrystals].entries()) {
      body.layers.set(i+1); body.name=i?'Side-view sorted crystal volume':'Main-view sorted crystal volume';
      body.instanceMatrix.setUsage(THREE.DynamicDrawUsage);body.renderOrder=3;
      for (const name of ['aOpenPositive','aOpenNegative']) {
        body.geometry.setAttribute(name,new THREE.InstancedBufferAttribute(new Float32Array(this.records.length*3),3).setUsage(THREE.DynamicDrawUsage));
      }
      const echo=new THREE.InstancedBufferAttribute(new Float32Array(this.records.length*4),4);
      body.geometry.setAttribute('aEcho',echo.setUsage(THREE.DynamicDrawUsage));
      body.frustumCulled=false;body.userData.lastSort=-Infinity;body.userData.version=-1;
      body.userData.sortDirection=new THREE.Vector3();
      // Allocate instanceColor before shader compilation.
      this.records.forEach((r,j)=>{body.setMatrixAt(j,r.matrix);body.setColorAt(j,r.color);});
      body.instanceColor.setUsage(THREE.DynamicDrawUsage);this.scene.add(body);
    }
  }
  resetField() {
    for(const r of this.records) r.alive=!!this.game.grid[r.id];
    this.crystals.material.uniforms.uStrike.value.w=-50;
    this.waves.clear();
    this.fieldVersion++;
  }
  removeCrystals(ids,propagate=false) {
    this.waves.change(this.game.grid,this.game.time,propagate?ids:null);
    for(const id of ids) { const r=this.byId.get(id); if(r) r.alive=false; }
    this.fieldVersion++;
  }
  exposedCrystals() {
    if (this.surfaceVersion === this.fieldVersion) return this.surfaceRecords;
    const game = this.game;
    this.surfaceRecords.length = 0;
    const shade=this.coverage.image.data;
    shade.fill(0);
    for (const brick of this.records) {
      if (!brick.alive) continue;
      const { ix, iy, k } = brick;
      const col=iy*RULES.cells+ix;
      shade[col]=Math.min(255,shade[col]+54);
      const px = +!game.occupied(ix+1,iy,k), nx = +!game.occupied(ix-1,iy,k);
      const py = +!game.occupied(ix,iy+1,k), ny = +!game.occupied(ix,iy-1,k);
      const pz = +!game.occupied(ix,iy,k+1), nz = +!game.occupied(ix,iy,k-1);
      if (!(px || py || pz || nx || ny || nz)) continue;
      brick.openPositive ??= new THREE.Vector3();
      brick.openNegative ??= new THREE.Vector3();
      brick.openPositive.set(px, py, pz);
      brick.openNegative.set(nx, ny, nz);
      this.surfaceRecords.push(brick);
    }
    this.coverage.needsUpdate=true;
    this.surfaceVersion = this.fieldVersion;
    return this.surfaceRecords;
  }
  prepareView(camera,side,now) {
    const material=this.crystals.material;
    material.uniforms.uSide.value=side?1:0;
    const body=side?this.sideCrystals:this.crystals;
    const cache=body.userData;
    const changed=cache.version!==this.fieldVersion;
    if(!changed && now-cache.lastSort<120) return;
    const direction=camera.getWorldDirection(this.sortDirection);
    if(!changed && cache.sortDirection.distanceToSquared(direction)<1e-10) return;
    // Test whole bricks against the exposed-face masks before submitting twelve
    // triangles. Include the angular travel to the next sort (120 ms + slack).
    const ordered = cache.order ??= [];
    ordered.length=0;
    for(const r of this.exposedCrystals()) {
      const {p,openPositive:a,openNegative:b}=r;
      const dx=side?camera.position.x-p.x:-direction.x;
      const dy=side?camera.position.y-p.y:-direction.y;
      const dz=side?camera.position.z-p.z:-direction.z;
      const threshold=side?RULES.brickHalf-.005*Math.hypot(camera.position.x,camera.position.y):-.005;
      if((a.x&&dx>threshold)||(b.x&&-dx>threshold)||
         (a.y&&dy>threshold)||(b.y&&-dy>threshold)||
         (a.z&&dz>threshold)||(b.z&&-dz>threshold))ordered.push(r);
    }
    cache.sortDirection.copy(direction);
    body.userData.logicalCount=this.game.remaining;
    ordered.sort((a,b)=>(b.p.x-a.p.x)*direction.x+(b.p.y-a.p.y)*direction.y+(b.p.z-a.p.z)*direction.z);
    const positive=body.geometry.attributes.aOpenPositive;
    const negative=body.geometry.attributes.aOpenNegative;
    const echo=body.geometry.attributes.aEcho,arrivals=this.waves.arrival;
    ordered.forEach((r,i)=>{
      body.setMatrixAt(i,r.matrix);body.setColorAt(i,r.color);
      const j=4*r.id;
      echo.setXYZW(i,arrivals[j],arrivals[j+1],arrivals[j+2],arrivals[j+3]);
      positive.setXYZ(i,r.openPositive.x,r.openPositive.y,r.openPositive.z);
      negative.setXYZ(i,r.openNegative.x,r.openNegative.y,r.openNegative.z);
    });
    body.count=ordered.length;
    if(body.count) for(const attr of [positive,negative,echo,body.instanceMatrix,body.instanceColor]){
      attr.clearUpdateRanges();
      attr.addUpdateRange(0,body.count*attr.itemSize);
      attr.needsUpdate=true;
    }
    body.userData.lastSort=now;body.userData.version=this.fieldVersion;
  }

}
