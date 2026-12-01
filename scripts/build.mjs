import {mkdir,cp,writeFile} from 'node:fs/promises';
import {atlasDocuments,pageFiles} from './documents.mjs';
const root=new URL('../',import.meta.url);
const out=new URL('dist/',root);
await mkdir(out,{recursive:true});
for (const file of ['style.css','app.js','map.js','regional.js','city-hexes.js','city-sites.js','province-board.js','themes.js','icons.js','atlas-data.js','pins.js','rail.js','assets','data']) {
  await cp(new URL(file,root),new URL(file,out),{recursive:true});
}
const documents=await atlasDocuments();
for(const file of pageFiles){
  const destination=new URL(file,out);
  await mkdir(new URL('./',destination),{recursive:true});
  await writeFile(destination,documents.render(file));
}
console.log('Static atlas built in dist/');
