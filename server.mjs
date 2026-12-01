import http from 'node:http';
import {readFile, stat} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {brotliCompress,gzip,constants} from 'node:zlib';
import {promisify} from 'node:util';
import {atlasDocuments,pageFiles} from './scripts/documents.mjs';

const root=path.dirname(fileURLToPath(import.meta.url));
const brotli=promisify(brotliCompress),gzipBytes=promisify(gzip);
const cache=new Map();
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.json':'application/json','.webp':'image/webp','.png':'image/png','.woff2':'font/woff2','.txt':'text/plain'};
const args=process.argv.slice(2);
const port=Number((args.includes('--port')&&args[args.indexOf('--port')+1])||process.env.PORT||3000);
const publicFiles=new Set(['index.html','style.css','app.js','map.js','regional.js','city-hexes.js','city-sites.js','themes.js','icons.js','atlas-data.js','pins.js','rail.js']);
const publicDirectories=new Set(['assets','data','sources','gazetteer']);

function encodingFor(header=''){
  const qualities=new Map(header.toLowerCase().split(',').map(entry=>{
    const [name,quality='q=1']=entry.trim().split(';');
    return [name,Number(quality.trim().replace(/^q=/,''))];
  }));
  const quality=name=>qualities.get(name)??qualities.get('*')??0;
  const best=quality('gzip')>quality('br')?'gzip':'br';
  return quality(best)>0&&quality(best)>=(qualities.get('identity')??0)?best:null;
}
http.createServer(async(request,response)=>{
  try{
    if(!['GET','HEAD'].includes(request.method)){response.writeHead(405,{Allow:'GET, HEAD'});return response.end();}
    const url=new URL(request.url,'http://localhost'),relative=decodeURIComponent(url.pathname).replace(/^\/+/, '');
    if(relative&&!publicFiles.has(relative)&&!publicDirectories.has(relative.split('/')[0]))throw Error();
    let file=path.resolve(root,relative);
    if(file!==root&&!file.startsWith(root+path.sep))throw Error();
    let info=await stat(file);
    if(info.isDirectory()){
      if(!url.pathname.endsWith('/')){response.writeHead(308,{Location:url.pathname+'/'+url.search});return response.end();}
      file=path.join(file,'index.html');info=await stat(file);
    }
    const ext=path.extname(file);
    if(!types[ext])throw Error();
    const relativeFile=path.relative(root,file).split(path.sep).join('/');
    const document=pageFiles.includes(relativeFile)?await atlasDocuments():null;
    const version=document?.version??(info.mtimeMs+'-'+info.size);
    const encoding=(document||info.size>1200)&&['.html','.js','.css','.json'].includes(ext)?encodingFor(request.headers['accept-encoding']):null;
    const etag='W/"'+version+'-'+(encoding||'raw')+'"';
    const headers={'Content-Type':types[ext],'X-Content-Type-Options':'nosniff','Vary':'Accept-Encoding','Cache-Control':'no-cache','ETag':etag};
    if(request.headers['if-none-match']?.split(/,\s*/).includes(etag)){response.writeHead(304,headers);return response.end();}
    let entry=cache.get(file);
    if(entry?.version!==version){
      entry={version,raw:document?Promise.resolve(Buffer.from(document.render(relativeFile))):readFile(file)};
      cache.set(file,entry);
    }
    if(encoding==='br')entry.br??=entry.raw.then(buffer=>brotli(buffer,{params:{[constants.BROTLI_PARAM_QUALITY]:5}}));
    if(encoding==='gzip')entry.gzip??=entry.raw.then(buffer=>gzipBytes(buffer,{level:5}));
    const bytes=await entry[encoding||'raw'];
    if(encoding)headers['Content-Encoding']=encoding;
    response.writeHead(200,{...headers,'Content-Length':bytes.length});response.end(request.method==='HEAD'?undefined:bytes);
  }catch{response.writeHead(404,{'Content-Type':'text/plain'});response.end('Page not found');}
}).listen(port,'0.0.0.0',()=>console.log('Shanhe Atlas on port '+port));
