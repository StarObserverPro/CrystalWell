/** Bundle only the playable assets. Source sculpt and QA files stay out of dist. */
import { build } from 'esbuild';
import { readFileSync,writeFileSync,mkdirSync,copyFileSync,readdirSync,unlinkSync } from 'node:fs';
import { createHash } from 'node:crypto';

const single=process.argv.includes('--offline');
const read=file=>readFileSync(file,'utf8');
const dragon='assets/dragon/serpent.glb';
const library=read('node_modules/three/LICENSE');
const license=read('assets/dragon/LICENSE.txt');
const bytes=readFileSync(dragon);
const fingerprint=data=>createHash('sha256').update(data).digest('hex').slice(0,12);
const model='serpent-'+fingerprint(bytes)+'.glb';
const output=await build({
  entryPoints:['src/main.js'],bundle:true,format:'iife',platform:'browser',target:'es2022',
  write:false,minify:true,legalComments:'inline',
  banner:{js:'/*!\n'+library+'\n'+license+'\n*/'},
  define:{CW_MODEL:JSON.stringify(single?'data:model/gltf-binary;base64,'+bytes.toString('base64'):'./'+model)},
});
const js=output.outputFiles[0].text;
const name='well-'+fingerprint(js)+'.js';
const icon='data:image/svg+xml;base64,'+readFileSync('favicon.svg').toString('base64');
const html=read('index.html').replace(/<script type="importmap">.*?<\/script>/,'')
  .replace('./favicon.svg',icon)
  .replace('<link rel="stylesheet" href="./src/styles.css" />',()=>'<style>'+read('src/styles.css')+'</style>')
  .replace('<script type="module" src="./src/main.js"></script>',()=>single?'<script>'+js+'</script>':'<script src="./'+name+'"></script>');
if(single){
  mkdirSync('artifacts',{recursive:true});
  writeFileSync('artifacts/CrystalWell.html',html);
} else {
  mkdirSync('dist',{recursive:true});
  for(const f of readdirSync('dist')){
    if(/^(?:well-[a-f0-9]{12}\.js|serpent-[a-f0-9]{12}\.glb)$/.test(f))unlinkSync('dist/'+f);
  }
  copyFileSync(dragon,'dist/'+model);
  writeFileSync('dist/'+name,js);
  writeFileSync('dist/index.html',html);
  console.log({bundleBytes:Buffer.byteLength(js),modelBytes:bytes.length,
    totalBytes:Buffer.byteLength(js)+bytes.length+Buffer.byteLength(html)});
}
