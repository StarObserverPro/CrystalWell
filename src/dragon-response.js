import { faceSide, smooth } from './dragon-anatomy.js';

// Seconds of simulation time. A short compression, then a softer counterturn.
// Keep only pulses that can still contribute, even when shots are close together.
const lifetime=.88;
const lobe=(age,peak,end)=>smooth(0,peak,age)*(1-smooth(peak,end,age));

export class DragonResponse {
  constructor(){this.hits=[];}
  strike(time,x,y,z,normalSpeed,referenceSpeed) {
    const latest=this.hits.at(-1);
    if(normalSpeed<=0 || (latest && time-latest.time<.09))return;
    const force=.24+.76*smooth(0,referenceSpeed,normalSpeed);
    const side=Math.max(-1,Math.min(1,faceSide(x,y)/4.7));
    this.hits=this.hits.filter(h=>time-h.time<lifetime);
    this.hits.push({time,x,y,z,force,side});
  }
  at(time) {
    // The cached contact grid can sample just before the newest impact.
    // In that case the previous response must still move the surface.
    let i=this.hits.length-1;
    while(i>=0 && this.hits[i].time>time)i--;
    const last=this.hits[i];
    if(!last || time-last.time>=lifetime)return null;
    let nod=0,turn=0,drop=0;
    for(const h of this.hits) {
      const t=time-h.time;
      const recoil=lobe(t,.115,.48)*h.force;
      const recovery=lobe(t-.235,.23,.645)*h.force;
      nod+=recoil-.14*recovery;
      turn+=h.side*(recoil-.34*recovery);
      drop+=.30*recoil+.064*recovery;
    }
    const age=time-last.time;
    return {nod:Math.max(-.16,Math.min(1,nod)),turn:Math.max(-1,Math.min(1,turn)),
      drop:Math.min(.32,drop),blink:last.force*lobe(age,.088,.255),
      flare:last.force*lobe(age-.075,.16,.71),age,contact:last};
  }
}
