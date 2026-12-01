import {createHash} from 'node:crypto';
import {readFile, readdir, stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

const root=fileURLToPath(new URL('../',import.meta.url));
export const pageFiles=['index.html','gazetteer/index.html','sources/index.html'];
const overview='assets/atlas-overview.webp';
const seal='assets/seal.png';
const mediaTypes={'.woff2':'font/woff2','.webp':'image/webp','.png':'image/png','.txt':'text/plain'};

async function filesIn(directory){
  const entries=await readdir(path.join(root,directory),{withFileTypes:true});
  const children=await Promise.all(entries.map(entry=>{
    const file=path.posix.join(directory,entry.name);
    return entry.isDirectory()?filesIn(file):[file];
  }));
  return children.flat();
}

async function manifest(){
  const [assets,data,entries]=await Promise.all([filesIn('assets'),filesIn('data'),readdir(root)]);
  const files=[...assets,...data,...entries.filter(file=>file.endsWith('.js')),'style.css',...pageFiles].sort();
  const stamps=await Promise.all(files.map(async file=>{
    const info=await stat(path.join(root,file));
    return [file,info.size,info.mtimeMs];
  }));
  const version=createHash('sha256').update(JSON.stringify(stamps)).digest('hex');
  return {files,version};
}

// Each page can start using only its HTML response, including inside an opaque-origin frame.
async function compile({files,version}){
  const [contents,bundle]=await Promise.all([
    Promise.all(files.filter(file=>!file.endsWith('.js')).map(async file=>[file,await readFile(path.join(root,file))])),
    build({entryPoints:[path.join(root,'app.js')],bundle:true,minify:true,write:false,format:'iife',target:'es2020',charset:'utf8',legalComments:'none'})
  ]);
  const source=new Map(contents),assets={},data={};
  for(const [file,bytes] of contents){
    const ext=path.extname(file);
    if(ext==='.json')data[path.basename(file,ext)]=JSON.parse(bytes);
    else if(mediaTypes[ext])assets[file]='data:'+mediaTypes[ext]+';base64,'+bytes.toString('base64');
  }
  const cssImages={};
  const css=source.get('style.css').toString().replace(/url\(([^)]+)\)/g,(_,file)=>{
    if(!assets[file])throw Error('Missing stylesheet asset '+file);
    if(file.endsWith('.woff2'))return 'url("'+assets[file]+'")';
    const name='--atlas-'+file.replace(/[^a-z0-9-]/gi,'-');
    cssImages[name]=file;
    return 'var('+name+')';
  });
  const runtime=bundle.outputFiles[0].text.replace(/<\/script/gi,'<\\/script');
  const media=Object.fromEntries(Object.entries(assets).filter(([file])=>file!==overview&&file!==seal&&!file.endsWith('.woff2')));
  const deferred=['assets/beijing.webp','assets/chengdu.webp','assets/lhasa.webp','assets/shanghai.webp','data/population-detail.png',...Object.keys(media).filter(file=>file.startsWith('data/city-cover/'))];
  const extra={};
  for(const file of deferred){extra[file]=media[file];delete media[file];}
  const resources=JSON.stringify({data,assets:media,cssImages,deferred}).replace(/</g,'\\u003c');
  const tail='<script type="application/json" id="atlas-extra-media">'+JSON.stringify(extra)+'</script>';
  function render(file,portable=false){
    const edition=portable?' data-portable':'';
    const scripts='<script type="application/json" id="atlas-resources"'+edition+'>'+resources+'</script>\n<script>'+runtime+'</script>\n'+tail;
    return source.get(file).toString()
      .replace('<link rel="stylesheet" href="./style.css">',()=>'<style>'+css+'</style>')
      .replace('href="./assets/seal.png"',()=>'href="'+assets[seal]+'"')
      .replace('src="./assets/atlas-overview.webp"',()=>'src="'+assets[overview]+'"')
      .replace('<script type="module" src="./app.js"></script>',()=>scripts);
  }
  return {version,render};
}

let cached;
export async function atlasDocuments(){
  const inputs=await manifest();
  if(cached?.version!==inputs.version){
    const pending=compile(inputs);
    cached={version:inputs.version,pending};
    pending.catch(()=>{if(cached?.pending===pending)cached=null;});
  }
  return cached.pending;
}
