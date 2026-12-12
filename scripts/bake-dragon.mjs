/** Offline only: node scripts/bake-dragon.mjs [triangle target] [output.glb].
 * Pinned inputs in docs/PRISM.md. Runtime needs neither an image decoder nor meshoptimizer.
 */
import fs from 'node:fs';
import { createHash } from 'node:crypto';
import { MeshoptSimplifier as simplify } from 'meshoptimizer';
import jpeg from 'jpeg-js';
import { BufferGeometry, BufferAttribute } from 'three';
import { fitDragonPoint, headWeight, isFaceCore, smooth } from '../src/dragon-anatomy.js';

const path = 'assets/dragon/';
const input = fs.readFileSync(path+'chinese-dragon-source.glb');
const provenance = JSON.parse(fs.readFileSync(path+'provenance.json'));
if (createHash('sha256').update(input).digest('hex') !== provenance.sha256) throw Error('Unexpected source');
const length = input.readUInt32LE(12), gltf = JSON.parse(input.toString('utf8',20,20+length));
function view(i) {
  const { byteOffset = 0, byteLength } = gltf.bufferViews[i];
  const at = 28+length+byteOffset;
  return input.subarray(at,at+byteLength);
}
function array(i, Ctor) {
  const b=view(gltf.accessors[i].bufferView);
  return new Ctor(b.buffer,b.byteOffset,b.length/Ctor.BYTES_PER_ELEMENT);
}
const src=array(0,Float32Array), uv=array(2,Float32Array), triangles=array(3,Uint32Array);
const image=jpeg.decode(view(gltf.images[0].bufferView),{useTArray:true});
const count=src.length/3, tags=new Float32Array(count*5);
const snap=.004;
const proxy=[], positions=new Float32Array(src.length), seen=new Map(), weld=new Uint32Array(count);
for(let i=0;i<count;i++) {
  const x=src[3*i], y=src[3*i+1], z=src[3*i+2];
  const p=fitDragonPoint(x,y,z);
  positions.set(p,i*3);
  // Preserve the order, duplicates and stride of installDragonSurface *before* welding UV seams.
  if(isFaceCore(x,y,z) && Math.abs(p[0])<8.65 && Math.abs(p[1])<8.1) proxy.push(...p,headWeight(x,y,z));
  // The original atlas has nearly coincident but distinct seam positions.
  // Search adjacent bins, then drop the zero-area faces introduced by welding.
  const bx=Math.round(x/snap),by=Math.round(y/snap),bz=Math.round(z/snap);
  const key=bx*4096*4096+by*4096+bz;
  let best=snap*snap,chosen=i;
  for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(let c=-1;c<=1;c++){
    const j=seen.get(key+a*4096*4096+b*4096+c);
    if(j===undefined) continue;
    const d=(src[3*j]-x)**2+(src[3*j+1]-y)**2+(src[3*j+2]-z)**2;
    if(d<best){best=d;chosen=j;}
  }
  if(chosen===i)seen.set(key,i);
  weld[i]=chosen;
  const u=Math.min(image.width-1,Math.max(0,Math.floor(uv[2*i]*image.width)));
  const v=Math.min(image.height-1,Math.max(0,Math.floor(uv[2*i+1]*image.height)));
  const k=(u+v*image.width)*4, r=image.data[k],g=image.data[k+1],b=image.data[k+2];
  tags[5*i+3]=smooth(-5,38,r-g);
  tags[5*i+4]=(.21*r+.72*g+.07*b)/255;
}
const stride=Math.ceil(proxy.length/4/3500), contacts=[];
for(let i=0;i<proxy.length;i+=4*stride) contacts.push(...proxy.slice(i,i+4));
const mesh = new BufferGeometry(), clean=[];
for(let i=0;i<triangles.length;i+=3){
  const a=weld[triangles[i]],b=weld[triangles[i+1]],c=weld[triangles[i+2]];
  if(a!==b&&b!==c&&a!==c)clean.push(a,b,c);
}
const index=new Uint32Array(clean);
mesh.setAttribute('position',new BufferAttribute(positions,3));
mesh.setIndex(new BufferAttribute(index,1));
mesh.computeVertexNormals();
const normals=mesh.attributes.normal.array;
for(let i=0;i<count;i++) {
  // Spend most of the normal error budget on the visible head.
  const focus=.06+1.8*headWeight(src[3*i],src[3*i+1],src[3*i+2])*smooth(-18,-7,positions[i*3+2]);
  for(let c=0;c<3;c++) tags[5*i+c]=normals[3*i+c]*focus;
}
await simplify.ready;
const target=Number(process.argv[2]||27000);
const [faces]=simplify.simplifyWithAttributes(index,positions,3,tags,5,[.7,.7,.7,.58,.48],null,target*3,5,['Permissive']);
const [remap,n]=simplify.compactMesh(faces);
console.log({n,tri:faces.length/3,seen:seen.size});
if(!n || n>65535 || faces.length>target*3+3) throw Error('Triangle or index budget exceeded');

// Ambient visibility of the original sculpt from 48 golden-angle directions.
// Orthographic depth raster, cosine-weighted gather only at retained points.
function bakeAO() {
  const side=768, depth=new Float32Array(side*side), xy=new Float32Array(count*3);
  const lit=new Float32Array(n),total=new Float32Array(n);
  mesh.computeBoundingBox();
  const {min,max}=mesh.boundingBox, scale=(side-4)/min.distanceTo(max);
  const cx=(min.x+max.x)/2,cy=(min.y+max.y)/2,cz=(min.z+max.z)/2;
  for(let j=0;j<48;j++) {
    const a=j*2.39996323,z=(j+.5)/24-1,h=Math.sqrt(1-z*z),c=Math.cos(a),s=Math.sin(a);
    for(let i=0;i<positions.length;i+=3){
      const x=positions[i]-cx,y=positions[i+1]-cy,t=positions[i+2]-cz;
      xy[i]=side/2+scale*(c*y-s*x);
      xy[i+1]=side/2+scale*(h*t-z*(c*x+s*y));
      xy[i+2]=scale*(h*(c*x+s*y)+z*t);
    }
    depth.fill(-1e4);
    for(let f=0;f<index.length;f+=3){
      const a=3*index[f],b=3*index[f+1],d=3*index[f+2];
      const x=xy[a],y=xy[a+1],u=xy[b]-x,v=xy[b+1]-y,r=xy[d]-x,t=xy[d+1]-y;
      const det=u*t-v*r;
      if(det<=1e-5)continue;
      const x0=Math.ceil(x+Math.min(0,u,r)),x1=x+Math.max(0,u,r);
      const y0=Math.ceil(y+Math.min(0,v,t)),y1=y+Math.max(0,v,t);
      for(let iy=y0;iy<=y1;iy++)for(let ix=x0;ix<=x1;ix++) {
        const p=((ix-x)*t-(iy-y)*r)/det,q=((iy-y)*u-(ix-x)*v)/det;
        if(p<0||q<0||p+q>1)continue;
        const k=iy*side+ix;
        depth[k]=Math.max(depth[k],xy[a+2]*(1-p-q)+xy[b+2]*p+xy[d+2]*q);
      }
    }
    for(let i=0;i<count;i++){
      const k=remap[i],o=i*3;
      if(k>=n)continue;
      const cos=h*(c*normals[o]+s*normals[o+1])+z*normals[o+2];
      if(cos<=0)continue;
      total[k]+=cos;
      if(depth[Math.round(xy[o])+side*Math.round(xy[o+1])]<xy[o+2]+.75/Math.max(.22,cos)) lit[k]+=cos;
    }
  }
  return lit.map((v,i)=>v/Math.max(total[i],.001));
}
const ao=bakeAO();
const xyz=new Float32Array(n*3), normal=new Float32Array(n*3), appearance=new Uint8Array(n*4);
const source=new Uint16Array(n*4);
const min=[Infinity,Infinity,Infinity],max=min.map(v=>-v);
for(let i=0;i<count;i++) {
  const k=remap[i];
  if(k>=n) continue;
  const x=src[i*3],y=src[i*3+1],z=src[i*3+2];
  for(let d=0;d<3;d++){
    const value=positions[3*i+d];xyz[3*k+d]=value;
    normal[3*k+d]=normals[3*i+d];
    min[d]=Math.min(min[d],value);max[d]=Math.max(max[d],value);
  }
  source.set([(x+2)/4,y/8,(z+4)/8,headWeight(x,y,z)].map(v=>Math.round(v*65535)),4*k);
  appearance.set([tags[5*i+3],tags[5*i+4],ao[k],1].map(v=>Math.round(v*255)),4*k);
}
const packed={asset:{version:'2.0',generator:'Crystal Well / bake-dragon.mjs',copyright:'CC0-1.0 Grab3D, AI-assisted'},
  scenes:[{nodes:[0]}],scene:0,nodes:[{mesh:0}],meshes:[],bufferViews:[],accessors:[],buffers:[]};
let offset=0;
const blocks=[];
function add(data,type,componentType,options={}) {
  const i=packed.bufferViews.length;
  packed.bufferViews.push({buffer:0,byteOffset:offset,byteLength:data.byteLength});
  blocks.push(Buffer.from(data.buffer),Buffer.alloc((4-data.byteLength%4)%4));
  offset+=data.byteLength+(4-data.byteLength%4)%4;
  const count=data.length/({VEC3:3,VEC4:4,SCALAR:1}[type]);
  packed.accessors.push({bufferView:i,componentType,count,type,...options});
  return i;
}
packed.meshes.push({primitives:[{attributes:{
  POSITION:add(xyz,'VEC3',5126,{min,max}), NORMAL:add(normal,'VEC3',5126),
  COLOR_0:add(appearance,'VEC4',5121,{normalized:true}),_SOURCE:add(source,'VEC4',5123,{normalized:true})
},indices:add(new Uint16Array(faces),'SCALAR',5123)}]});
packed.extras={contactAccessor:add(new Float32Array(contacts),'VEC4',5126),sourceHash:provenance.sha256};
packed.buffers.push({byteLength:offset});
const json=JSON.stringify(packed),header=Buffer.from(json.padEnd(Math.ceil(json.length/4)*4));
const words=(...w)=>Buffer.from(new Uint32Array(w).buffer);
const glb=Buffer.concat([words(0x46546c67,2,28+header.length+offset,header.length,0x4e4f534a),
  header,words(offset,0x004e4942),...blocks]);
fs.writeFileSync(process.argv[3]||path+'serpent.glb',glb);
console.log({vertices:n,triangles:faces.length/3,contacts:contacts.length/4,bytes:glb.length});
