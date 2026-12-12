import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { dragonPose, installDragonSurface } from './dragon-shape.js';
import { DRAGON_FIT, NECK_PIVOT, headRotation } from './dragon-anatomy.js';
import { RULES } from './physics.js';

function sculptMaterial(motion, rise, pulse, coverage, tide, clock, portrait) {
  const material=new THREE.MeshStandardMaterial({
    color:0xffffff,metalness:0,roughness:.90,envMapIntensity:.09,side:THREE.DoubleSide,
  });
  material.userData.matteBody=true;
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{cwSealRise:rise,cwHeadRotation:motion,cwPulse:pulse,
      cwPortrait:portrait,cwCoverage:{value:coverage},cwVeins:{value:tide},cwTime:clock,
      cwNeckPivot:{value:new THREE.Vector3(...NECK_PIVOT)}});
    shader.vertexShader=`attribute vec4 _source;
      attribute vec4 color;
      uniform mat3 cwHeadRotation;
      uniform vec3 cwNeckPivot;
      varying vec3 cwDragonPosition, cwSource, cwInk, cwNormal;
    `+shader.vertexShader;
    shader.vertexShader=shader.vertexShader.replace('#include <beginnormal_vertex>',`
      #include <beginnormal_vertex>
      objectNormal=normalize(mix(objectNormal,cwHeadRotation*objectNormal,_source.w));
      cwNormal=mat3(modelMatrix)*objectNormal;
    `).replace('#include <begin_vertex>',`
      #include <begin_vertex>
      transformed=mix(transformed,cwNeckPivot+cwHeadRotation*(transformed-cwNeckPivot),_source.w);
      cwDragonPosition=(modelMatrix*vec4(transformed,1.)).xyz;
      cwSource=_source.xyz*vec3(4.,8.,8.)-vec3(2.,0.,4.);
      cwInk=color.rgb;
    `);
    shader.fragmentShader=`varying vec3 cwDragonPosition, cwSource, cwInk, cwNormal;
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
      float mottling=.50+grain.b*.91;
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
      float submerged=smoothstep(8.8,13.3,length(cwDragonPosition.xy))*(1.-revealed);
      outgoingLight=mix(outgoingLight,vec3(.001,.008,.023)+outgoingLight*vec3(.02,.15,.28),submerged);
      // Keep the submerged brow legible in profile. Portrait light is removed as the seal closes.
      if(!isOrthographic) outgoingLight+=vec3(.026,.18,.24)*ao*(edge+.15)*pool;
      outgoingLight*=mix(vec3(1.),mix(vec3(.62,.68,.68),vec3(.80,.53,.34),gold)*(.53+.53*ao),cwPortrait);
      outgoingLight+=cwPortrait*(vec3(.033,.19,.22)*edge+vec3(.75,.39,.09)*crest*edge)*ao;
      vec3 e=iris();
      float pupil=smoothstep(.045,.14,abs(e.x)+.12*e.y*e.y);
      vec3 fire=mix(vec3(3.6,1.24,.092),vec3(.29,.036,.001),smoothstep(.16,1.05,dot(e,e)));
      fire*=(.95+cwPulse)*pupil*(.92+.08*sin(42.*atan(e.y,e.x)));
      fire+=vec3(3.,2.,.9)*exp(-32.*dot(e.xy-vec2(-.24,.14),e.xy-vec2(-.24,.14)));
      outgoingLight=mix(outgoingLight,fire,cwEyeMask());
      outgoingLight+=vec3(1.,.23,.015)*exp(-.47*dot(e,e))*.30*pupil;
      #include <opaque_fragment>
    `);
  };
  material.customProgramCacheKey=()=> 'jade-bronze-v07';
  return material;
}

export function makeDragon(coverage,tide,clock,portrait) {
  const root=new THREE.Group();
  root.name='Grab3D Chinese Dragon / jade and gilt';
  root.userData.source='Grab3D Chinese Dragon (CC0-1.0, AI-assisted origin)';
  const motion={value:new THREE.Matrix3()},riseUniform={value:0},pulse={value:0};
  root.userData.fit=DRAGON_FIT;
  root.userData.motion=motion;
  root.userData.ready=false;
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
    installDragonSurface(xyz,weights);
    mesh.material.dispose();
    mesh.material=sculptMaterial(motion,riseUniform,pulse,coverage,tide,clock,portrait);
    mesh.frustumCulled=false;
    root.add(gltf.scene);
    Object.assign(root.userData,{ready:true,model:gltf.scene,triangles:mesh.geometry.index.count/3,
      silhouetteWidth:DRAGON_FIT.coreWidth,faceSamples:contacts.count,coreIsEstimate:true});
    return root;
  }).catch(error=>{root.userData.loadError=String(error);throw error;});
  root.userData.update=(time,rise=0)=>{
    const p=dragonPose(time),t=THREE.MathUtils.smoothstep(rise,0,1);
    riseUniform.value=rise;
    pulse.value=.23*Math.sin(time*1.7)+t;
    motion.value.fromArray(headRotation(time));
    root.position.set(p.x,p.y,t*74);
    root.rotation.set(t*.40,0,t*Math.PI*.70);
  };
  return root;
}
