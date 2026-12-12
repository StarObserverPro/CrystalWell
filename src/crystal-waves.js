import { RULES } from './physics.js';

// Two concurrent fractures. The logical grid is shared between the two camera
// orders. Only a change to the grid needs to traverse the connected component.
const n=RULES.cells,plane=n*n,size=plane*RULES.levels;
export const WAVE_STEPS=12;
export const WAVE_DELAY=.062;
export const WAVE_LIFE=WAVE_STEPS*WAVE_DELAY+.54;
export class CrystalWaves {
  constructor() {
    this.arrival=new Float32Array(size*4);
    this.queue=new Uint16Array(size);
    this.distance=new Int8Array(size);
    this.sources=[null,null];
    this.clear();
  }
  clear() {
    this.arrival.fill(0);
    this.sources.fill(null);
    this.slot=0;
  }
  change(grid,time,removed=null) {
    if(removed?.length){
      this.sources[this.slot]={time,ids:removed};
      this.slot=1-this.slot;
    }
    this.arrival.fill(0);
    for(let slot=0;slot<2;slot++) {
      const source=this.sources[slot];
      if(!source)continue;
      if(time-source.time>WAVE_LIFE){this.sources[slot]=null;continue;}
      this.flood(grid,source,slot);
    }
  }
  flood(grid,source,slot) {
    const {queue,distance,arrival}=this;
    distance.fill(-1);
    let end=0;
    for(const id of source.ids)if(distance[id]===-1) {
      distance[id]=0;queue[end++]=id;
    }
    function visit(id,steps) {
      if(!grid[id]||distance[id]>=0)return;
      distance[id]=steps;
      queue[end++]=id;
      arrival[4*id+slot]=source.time+(steps-1)*WAVE_DELAY;
      arrival[4*id+slot+2]=(1-(steps-1)/WAVE_STEPS)**1.35;
    }
    for(let i=0;i<end;i++) {
      const id=queue[i],steps=distance[id]+1;
      if(steps>WAVE_STEPS)continue;
      const x=id%n,p=id%plane;
      if(x>0)visit(id-1,steps);
      if(x<n-1)visit(id+1,steps);
      if(p>=n)visit(id-n,steps);
      if(p<plane-n)visit(id+n,steps);
      if(id>=plane)visit(id-plane,steps);
      if(id<size-plane)visit(id+plane,steps);
    }
  }
}
