import {mkdir, mkdtemp, writeFile, rename, rm} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
import {atlasDocuments} from './documents.mjs';

const output=path.resolve(process.argv[2]??fileURLToPath(new URL('../dist/Shanhe-Atlas.html',import.meta.url)));
const documents=await atlasDocuments();
const html=documents.render('index.html',true);
await mkdir(path.dirname(output),{recursive:true});
const staging=await mkdtemp(path.join(path.dirname(output),'.shanhe-'));
try{
  const temporary=path.join(staging,'atlas.html');
  await writeFile(temporary,html);
  await rename(temporary,output);
}finally{
  await rm(staging,{recursive:true,force:true});
}
console.log(output+' ('+Buffer.byteLength(html).toLocaleString('en-US')+' bytes)');
