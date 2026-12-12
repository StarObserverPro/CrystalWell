import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { dragonPose, installDragonSurface } from './dragon-shape.js';
import { DRAGON_FIT, NECK_PIVOT, headRotation, refineProfile, refineNormal } from './dragon-anatomy.js';
import { RULES } from './physics.js';

// Mask the isolated blue pinholes left by sampling the original painted atlas
// at welded vertices. Vote just across a one-ring, never across separate locks.
function cleanGilt({attributes:{color},index}) {
  const sum=new Float32Array(color.count),count=new Uint16Array(color.count);
  const ids=index.array;
  for(let i=0;i<ids.length;i+=3) {
    const a=ids[i],b=ids[i+1],c=ids[i+2];
    const av=color.getX(a),bv=color.getX(b),cv=color.getX(c);
    sum[a]+=bv+cv;sum[b]+=av+cv;sum[c]+=av+bv;
    count[a]+=2;count[b]+=2;count[c]+=2;
  }
  for(let i=0;i<sum.length;i++)if(count[i]) {
    const blend=sum[i]/count[i],orig=color.getX(i);
    color.setX(i,THREE.MathUtils.lerp(orig,blend,.27+.73*THREE.MathUtils.smoothstep(Math.abs(blend-orig),.37,.82)));
  }
}

function shapeSculpt(geometry) {
  cleanGilt(geometry);
  const {position:p,normal:n,_source:h}=geometry.attributes;
  for(let i=0;i<p.count;i++) {
    const x=p.getX(i),y=p.getY(i),w=h.getW(i);
    if(!w)continue;
    p.setXYZ(i,...refineProfile(x,y,p.getZ(i),w));
    n.setXYZ(i,...refineNormal(x,y,w,n.getX(i),n.getY(i),n.getZ(i)));
  }
  geometry.computeBoundingSphere();
}

function sculptMaterial(motion, rise, pulse, coverage, tide, clock, portrait, response, impact) {
  const material=new THREE.MeshStandardMaterial({
    color:0xffffff,metalness:0,roughness:.90,envMapIntensity:.09,side:THREE.DoubleSide,
  });
  material.userData.matteBody=true;
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{cwSealRise:rise,cwHeadRotation:motion,cwPulse:pulse,
      cwPortrait:portrait,cwResponse:response,cwImpact:impact,cwCoverage:{value:coverage},cwVeins:{value:tide},cwTime:clock,
      cwNeckPivot:{value:new THREE.Vector3(...NECK_PIVOT)}});
    shader.vertexShader=`attribute vec4 _source;
      attribute vec4 color;
      uniform mat3 cwHeadRotation;
      uniform vec4 cwResponse;
      uniform vec3 cwNeckPivot;
      varying vec3 cwDragonPosition, cwSource, cwInk, cwNormal;
    `+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>',`
      #include <beginnormal_vertex>
      objectNormal=normalize(mix(objectNormal,cwHeadRotation*objectNormal,_source.w));
      cwNormal=mat3(modelMatrix)*objectNormal;
    `).replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed=mix(transformed,cwNeckPivot+cwHeadRotation*(transformed-cwNeckPivot)-vec3(0.,0.,cwResponse.x),_source.w);
      cwDragonPosition=(modelMatrix*vec4(transformed,1.)).xyz;
      cwSource=_source.xyz*vec3(4.,8.,8.)-vec3(2.,0.,4.);
      cwInk=color.rgb;
    `);
    shader.fragmentShader=`varying vec3 cwDragonPosition, cwSource, cwInk, cwNormal;
      uniform vec4 cwResponse,cwImpact;
      uniform float cwPortrait,cwSealRise, cwPulse,cwTime;
      uniform sampler2D cwCoverage,cwVeins;
      // Fit to the two *surfaces* of the eyes; their normals diverge.
      vec3 iris(){
        vec3 l=(cwSource-vec3(.185,4.303,3.00))/vec3(.073,.035,.050);
        vec3 r=(cwSource-vec3(.633,4.239,2.737))/vec3(.062,.037,.067);
        l.y+=l.x*.13;
        r.y-=r.x*.13;
        return dot(l,l)<dot(r,r)?l:r;
      }
      float cwEyeMask(){vec3 v=iris();return 1.-smoothstep(.6,1.18,dot(v,v));}
    `+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      float gold=smoothstep(.26,.78,cwInk.r);
      float ao=smoothstep(.0,1.,cwInk.b);
      vec3 jade=mix(vec3(.005,.031,.067),vec3(.012,.22,.21),smoothstep(.08,.95,cwInk.g));
      vec3 bronze=mix(vec3(.11,.023,.007),vec3(.61,.245,.068),cwInk.g*cwInk.g);
      vec3 base=mix(jade,bronze,gold);
      float revealed=max(cwPortrait,smoothstep(.0,.13,cwSealRise));
      float wet=mix(smoothstep(-12.,-6.4,cwDragonPosition.z),1.,revealed);
      vec2 st=cwSource.xy+cwSource.z*vec2(.56,-.4);
      vec3 grain=texture2D(cwVeins,st*1.3).rgb;
      vec3 wash=texture2D(cwVeins,cwDragonPosition.xy*.051+vec2(.009,-.014)*cwTime).rgb;
      float caustic=pow(max(0.,1.-abs(wash.b-.55)*3.8),5.);
      // A penumbra from the *remaining* vertical occupancy in each column.
      vec2 field=(cwDragonPosition.xy+vec2(.12,.08)*(cwDragonPosition.z-4.))/
        ${(RULES.cells*RULES.cell).toFixed(2)}+.5;
      float cover=texture2D(cwCoverage,field).r*(1.-smoothstep(.42,.5,max(abs(field.x-.5),abs(field.y-.5))));
      float pool=smoothstep(-13.,-3.8,cwDragonPosition.z);
      float shade=mix((1.-(isOrthographic ? .81 : .62)*cover)*(.43+.57*pool),1.,revealed);
      // Keep the whiskers intact outside the contact disk; let the water swallow them.
      shade*=mix(1.-.82*smoothstep(9.1,14.,length(cwDragonPosition.xy)),1.,revealed);
      float mottling=.53+grain.b*.78;
      // A quiet, brushed grain in the gilt. Resolve only at portrait scale.
      float stria=dot(st,vec2(148.,32.))+grain.b*7.;
      mottling*=1.+.055*gold*sin(stria)*(1.-smoothstep(.4,2.,fwidth(stria)));
      diffuseColor.rgb=base*(.06+.94*ao)*(.19+.81*wet)*mottling;
      if(!gl_FrontFacing)diffuseColor.rgb*=.12;
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=mix(.90,.095,cwEyeMask());
    `).replace('#include <opaque_fragment>',`
      vec3 N=normalize(cwNormal);
      vec3 V=isOrthographic?vec3(viewMatrix[0][2],viewMatrix[1][2],viewMatrix[2][2]):normalize(cameraPosition-cwDragonPosition);
      N=normalize(N+.12*(grain-.5));
      float edge=pow(clamp(1.-abs(dot(N,V)),0.,1.),3.);
      float crest=pow(max(dot(N,normalize(vec3(.42,.78,.52))),0.),4.);
      float fade=mix(.12,1.,wet);
      vec3 rim=mix(vec3(.02,.85,1.32),vec3(1.14,.56,.13),gold*.75);
      outgoingLight+=rim*(.52*edge+.23*crest)*(.1+.9*ao)*fade;
      float glint=pow(max(0.,dot(N,normalize(V+normalize(vec3(-.55,.28,.85))))),38.);
      outgoingLight+=rim*(.13*caustic+glint*(.52+.26*gold))*ao*fade;
      // Bright caustics strike wet edges even under the seal.
      outgoingLight=outgoingLight*shade+rim*(.17*edge+.08*caustic)*ao*fade;
      // During the pullback the tips of the whiskers and horns cross the
      // waterline first. Fade their portrait lighting before the head sinks.
      float immersion=cwTime<0.?smoothstep(-2.04,-.94,cwTime):0.;
      float submerged=smoothstep(8.8,13.3,length(cwDragonPosition.xy))*
        (1.-revealed*(1.-immersion));
      outgoingLight=mix(outgoingLight,vec3(.001,.008,.023)+outgoingLight*vec3(.02,.15,.28),submerged);
      // Keep the submerged brow legible in profile. Portrait light is removed as the seal closes.
      if(!isOrthographic) outgoingLight+=vec3(.026,.18,.24)*ao*(edge+.15)*pool;
      outgoingLight*=mix(vec3(1.),mix(vec3(.44,.60,.53),vec3(.74,.45,.19),gold)*(.24+.76*ao),cwPortrait);
      outgoingLight+=cwPortrait*(vec3(.024,.21,.27)*edge+vec3(.96,.53,.16)*crest*edge)*ao*(1.-submerged);
      // A narrow light passing from crest to muzzle. The lids open into its wake.
      float band=cwDragonPosition.y-.46*cwDragonPosition.x+(cwTime+3.18)*10.;
      float graze=exp(-abs(band)*.43)*cwPortrait;
      outgoingLight+=vec3(.89,.55,.16)*graze*(.021+.56*edge+gold*.10)*ao;
      if(cwImpact.w>=0. && cwImpact.w<.64){
        // One travelling caustic from the actual impact point, on the sculpt only.
        float travel=length(cwDragonPosition-cwImpact.xyz)-cwImpact.w*17.;
        float wave=exp(-1.9*abs(travel))*(1.-smoothstep(.13,.64,cwImpact.w));
        outgoingLight+=vec3(1.9,.68,.09)*cwResponse.w*wave*(.20+edge+.46*gold)*ao;
      }
      vec3 e=iris();
      float lid=1.-smoothstep(cwResponse.y-.09,cwResponse.y+.08,abs(e.y+.10*e.x*e.x));
      float pupil=smoothstep(.072,.185,abs(e.x)+.14*e.y*e.y);
      vec3 fire=mix(vec3(3.6,1.24,.092),vec3(.29,.036,.001),smoothstep(.16,1.05,dot(e,e)));
      fire*=(.88+cwPulse+.82*cwResponse.z)*pupil*(.92+.08*sin(42.*atan(e.y,e.x)));
      fire+=vec3(3.,2.,.9)*exp(-32.*dot(e.xy-vec2(-.24,.14),e.xy-vec2(-.24,.14)));
      vec3 eyelid=vec3(.001,.014,.028)+.13*outgoingLight;
      outgoingLight=mix(outgoingLight,mix(eyelid,fire,lid),cwEyeMask());
      outgoingLight+=vec3(1.,.235,.018)*exp(-.45*dot(e,e))*(.245+cwResponse.z*.61)*pupil*max(0.,cwResponse.y);
      #include <opaque_fragment>
    `);
  };
  material.customProgramCacheKey=()=> 'jade-bronze-v072';
  return material;
}

export function makeDragon(coverage,tide,clock,portrait) {
  const root=new THREE.Group();
  root.name='Grab3D Chinese Dragon / jade and gilt';
  root.userData.source='Grab3D Chinese Dragon (CC0-1.0, AI-assisted origin)';
  const motion={value:new THREE.Matrix3()},riseUniform={value:0},pulse={value:0};
  const response={value:new THREE.Vector4(0,1,0,0)},impact={value:new THREE.Vector4(0,0,0,-1)};
  root.userData.fit=DRAGON_FIT;
  root.userData.motion=motion;
  root.userData.ready=false;
  // A separate gesture for the non-interactive shot. Reuse the neck weights,
  // but never feed the seal into the live collision or scoring system.
  const pivot=new THREE.Vector3(...NECK_PIVOT);
  root.userData.greetSeal=(time,unit,brow)=>{
    const smooth=THREE.MathUtils.smoothstep;
    const glance=smooth(unit,.20,.42)*(1-smooth(unit,.42,.56));
    const lift=smooth(unit,.30,.525)*(1-smooth(unit,.532,.616));
    const settle=smooth(unit,.545,.64)*(1-smooth(unit,.64,.81));
    const blink=smooth(unit,.545,.585)*(1-smooth(unit,.59,.726));
    motion.value.fromArray(headRotation(time,{nod:-1.44*lift+.70*settle,turn:.91*glance-.31*settle}));
    response.value.x=-.42*lift+.61*settle;
    response.value.y-=blink*.65;
    response.value.z=smooth(unit,.45,.54)*(1-smooth(unit,.55,.69));
    brow.set(-1,2.21,-5.86).sub(pivot).applyMatrix3(motion.value).add(pivot).add(root.position);
    brow.z-=response.value.x;
    if(unit>=.55&&unit<.71){
      response.value.w=.75;
      impact.value.copy(brow).setW((unit-.55)*3.95);
    }
  };
  const url=typeof CW_MODEL==='string'?CW_MODEL:'./assets/dragon/serpent.glb';
  root.userData.readyPromise=new GLTFLoader().loadAsync(url).then(async gltf=>{
    const mesh=gltf.scene.children[0];
    const contacts=await gltf.parser.getDependency('accessor',gltf.parser.json.extras.contactAccessor);
    if(!mesh?.geometry.attributes._source || !contacts?.count || contacts.itemSize!==4) throw Error('Incomplete dragon');
    const xyz=new Float32Array(contacts.count*3),weights=new Float32Array(contacts.count);
    for(let i=0;i<contacts.count;i++){
      xyz.set(contacts.array.subarray(i*4,i*4+3),i*3);
      weights[i]=contacts.getW(i);
    }
    shapeSculpt(mesh.geometry);
    installDragonSurface(xyz,weights);
    mesh.material.dispose();
    mesh.material=sculptMaterial(motion,riseUniform,pulse,coverage,tide,clock,portrait,response,impact);
    mesh.frustumCulled=false;
    root.add(gltf.scene);
    Object.assign(root.userData,{ready:true,model:gltf.scene,triangles:mesh.geometry.index.count/3,
      silhouetteWidth:DRAGON_FIT.coreWidth,faceSamples:contacts.count,coreIsEstimate:true});
    return root;
  }).catch(error=>{root.userData.loadError=String(error);throw error;});
  root.userData.update=(time,rise=0,reaction=null)=>{
    const p=dragonPose(time),t=THREE.MathUtils.smoothstep(rise,0,1);
    riseUniform.value=rise;
    pulse.value=.23*Math.sin(time*1.7)+t;
    const wake=THREE.MathUtils.smoothstep(time,-3.79,-3.21);
    const aperture=-.09+1.19*wake-.87*(reaction?.blink??0);
    response.value.set(reaction?.drop??0,aperture,reaction?.flare??0,reaction?.contact.force??0);
    if(reaction) {
      const {x,y,z}=reaction.contact;
      impact.value.set(x,y,z,reaction.age);
    } else impact.value.w=-1;
    motion.value.fromArray(headRotation(time,reaction));
    root.position.set(p.x,p.y,t*74);
    root.rotation.set(t*.40,0,t*Math.PI*.70);
  };
  return root;
}
