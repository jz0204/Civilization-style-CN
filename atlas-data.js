const payload=globalThis.document?.getElementById('atlas-resources');
const embedded=payload?JSON.parse(payload.textContent):null;
payload?.remove();
const inlineDocument=Boolean(embedded&&['about:','blob:','data:'].includes(location.protocol));
export const portable=Boolean(payload?.hasAttribute('data-portable')||inlineDocument);
function installBackgrounds(assets){
  for(const [name,path] of Object.entries(embedded.cssImages)){
    if(assets[path])document.documentElement.style.setProperty(name,'url("'+assets[path]+'")');
  }
}
if(embedded)installBackgrounds(embedded.assets);
const deferred=new Set(embedded?.deferred);
const mediaReady=deferred.size?new Promise(resolve=>{
  function readMedia(){
    const node=document.getElementById('atlas-extra-media');
    if(!node){resolve();return;}
    try{
      const media=JSON.parse(node.textContent);
      Object.assign(embedded.assets,media);installBackgrounds(media);
    }catch(error){console.error('Could not read the remaining atlas media.',error);}
    finally{node.remove();resolve();}
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',readMedia,{once:true});
  else readMedia();
}):null;
const entryPage=globalThis.document?.body.dataset.page||'atlas';
const webRoot=globalThis.document&&!portable?new URL(entryPage==='atlas'?'./':'../',location.href):null;
export const asset=path=>embedded?.assets[path]??new URL(path,webRoot).href;
export async function readyAsset(path){
  if(deferred.has(path)){
    await mediaReady;
    if(!embedded.assets[path])throw Error('Missing atlas media '+path);
  }
  return asset(path);
}
export function href(page='',query=''){
  if(!portable)return new URL((page?page+'/':'./')+query,webRoot).href;
  const hash='#/'+(page||'atlas')+query;
  return inlineDocument?new URL(hash,location.href).href:hash;
}
export const viewAddresses=new Map();
export function viewRoute(address=location.href){
  const url=new URL(address,location.href);
  if(portable){
    if(url.href.split('#')[0]!==location.href.split('#')[0])return null;
    if(!url.hash)return {page:entryPage,params:new URLSearchParams(),fragment:'',address:url.href};
    const match=/^#\/(atlas|gazetteer|sources)(?:\?([^#]*))?(?:#(.*))?$/.exec(url.hash);
    return match?{page:match[1],params:new URLSearchParams(match[2]),fragment:match[3]||'',address:url.href}:null;
  }
  if(url.origin!==webRoot.origin||!url.pathname.startsWith(webRoot.pathname))return null;
  const section=url.pathname.slice(webRoot.pathname.length).replace(/(?:^|\/)index\.html$/,'').replace(/\/$/,'');
  if(!['','gazetteer','sources'].includes(section))return null;
  return {page:section||'atlas',params:url.searchParams,fragment:url.hash.slice(1),address:url.href};
}
export const routeParams=()=>viewRoute()?.params??new URLSearchParams();
export const sourceFragment=()=>viewRoute()?.fragment??'';
export function replaceViewParams(page,changes){
  const route=viewRoute();
  if(route?.page!==page)return;
  for(const [key,value] of Object.entries(changes)){
    if(value==null)route.params.delete(key);else route.params.set(key,value);
  }
  const search=route.params.toString(),fragment=route.fragment?'#'+route.fragment:'';
  const next=new URL(href(page==='atlas'?'':page,(search?'?'+search:'')+fragment),location.href).href;
  if(next!==location.href)history.replaceState(history.state,'',next);
  viewAddresses.set(page,location.href);
}
export const setMapParam=(key,value)=>replaceViewParams('atlas',{[key]:value});
export const escapeHTML = s => String(s ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const number = n => Number(n).toLocaleString('en-US');
export const compact = n => n>=1000000 ? (n/1000000).toFixed(2).replace(/\.?0+$/,'')+'M' : n>=1000 ? (n/1000).toFixed(1).replace(/\.0$/,'')+'k' : String(n);
export const coords = (lat,lon) => lat.toFixed(2)+'° N, '+lon.toFixed(2)+'° E';
export const terrains = ['Water','Grassland','Forest','Cropland','Desert','Mountains'];
export const palette = ['#87afb1','#b4b483','#79916b','#c7b56c','#c99f6d','#a29c83'];
export const layers = [
  ['cities','Settlements','building-2','#dec394',true],
  ['sites','Heritage sites','landmark','#dab16b',true],
  ['mountains','Five Great Mountains','mountain','#93b99d',false],
  ['plants','Power stations','zap','#de9968',false],
  ['hubs','Airports & ports','navigation','#90b3bc',true],
  ['railways','Railways','route','#cba180',false],
  ['rivers','Rivers','waves','#89b6bd',true],
  ['borders','Province borders','route','#c4b39c',false],
  ['grid','Hex grid','hexagon','#b9c1ad',true]
];
const cityPriority=['1790630','1816670','1796236','1815286','1280737','1529102','1804430','1809858','1791247','1804651','2037013','1814906','2034937','1799962','2036892','1788852','1784658','1805753','1810821','1808926'];
export const priorities=new Map(cityPriority.map((id,i)=>[id,i]));
export const cityRole=c=>c.kind==='PPLC'?(['Hong Kong','Macao'].includes(c.province)?'Special administrative region':'National capital'):c.kind==='PPLA'&&['Beijing','Shanghai','Tianjin','Chongqing'].includes(c.name)?'Municipality':c.kind==='PPLA'?(['Xinjiang','Tibet','Inner Mongolia','Guangxi','Ningxia'].includes(c.province)?'Regional capital':'Provincial capital'):'Settlement';
const siteNames={'438':'The Great Wall','439':'Imperial Palaces','440':'Mogao Caves','441':'First Qin Emperor’s Mausoleum','1001':'Mount Qingcheng & Dujiangyan','707':'Potala Palace','547':'Huangshan','437':'Mount Taishan','779':'Mount Emei & Leshan Buddha','912':'Dazu Rock Carvings'};
export const displayName = p=>p.type==='sites'?(siteNames[p.id]||p.name):p.name;
export const placeKind=p=>p.type==='cities'?cityRole(p):p.type==='stations'?'Railway station':p.type==='mountains'?'Five Great Mountains':p.type==='sites'?'World Heritage site':p.type==='plants'?p.fuel+' power station':'Terrain tile';
export const placeSource=p=>p.wikidata?'https://www.wikidata.org/wiki/'+p.wikidata:p.type==='cities'?'https://www.geonames.org/'+p.id+'/':p.type==='sites'?'https://whc.unesco.org/en/list/'+p.id+'/':'https://github.com/wri/global-power-plant-database';
export const placeIcon=p=>p.type==='citysite'?'map-pinned':p.type==='stations'?'train':p.type==='mountains'?'mountain':p.type==='sites'?'landmark':p.type==='plants'?'zap':['tile','sample'].includes(p.type)?'hexagon':'building-2';
export const normalize=s=>String(s||'').normalize('NFD').replace(/[\u0300-\u036f'’\s-]/g,'').toLowerCase();
const resources=new Map();
function resource(key){
  if(embedded&&Object.hasOwn(embedded.data,key))return Promise.resolve(embedded.data[key]);
  if(!resources.has(key)){
    const pending=fetch(asset('data/'+key+'.json')).then(r=>{
      if(!r.ok)throw Error('Could not load '+key);
      return r.json();
    }).catch(error=>{resources.delete(key);throw error;});
    resources.set(key,pending);
  }
  return resources.get(key);
}
export function buildCitySites(national,stations,routes){
  const namedStops=new Map(stations.map(p=>[p.id,p]));
  const siteCatalog=new Map();
  for(const record of national.sites){
    const site={...record,type:'citysite',key:'citysite:'+record.id,short:record.short||record.name};
    const stop=site.corridor&&namedStops.get(site.id);
    if(stop)site.note='Passenger station on '+stop.routes.map(id=>routes.get(id).name).join(', ')+'.';
    if(site.kind==='airport'&&!site.note)site.note=site.id.toUpperCase()+' · Listed for scheduled service by OurAirports.';
    site.search=normalize([site.name,site.short,site.zh||'',site.kind,site.id].join(' '));
    siteCatalog.set(site.id,site);
  }
  const citySites=new Map();
  for(const [cityId,ids] of Object.entries(national.cities))citySites.set(cityId,ids.map(id=>siteCatalog.get(id)));
  return {citySites,siteCatalog,localKm:national.localKm};
}
let catalogue;
export const loadJourneys=()=>resource('journeys');
export function loadPlaces(){
  return catalogue ||= Promise.all([resource('places'),loadJourneys(),resource('national-city-sites')]).then(([catalog,journeys,siteGroups])=>{
    const places={...catalog,stations:journeys.stations,mountains:journeys.mountains};
    const byKey=new Map();
    for(const [type,list] of Object.entries(places))for(const p of list){
      p.type=type;p.key=type+':'+p.id;
      p.search=normalize([p.name,displayName(p),p.zh,p.province,p.city,p.direction,type==='stations'?p.name+' station '+p.name+' railway station '+p.zh+'站':''].filter(Boolean).join(' '));byKey.set(p.key,p);
    }
    const routes=new Map(journeys.routes.map(r=>[r.id,{...r,stations:r.stops.map(id=>byKey.get('stations:'+id))}]));
    for(const station of places.stations)station.routes=[];
    for(const route of routes.values())for(const station of route.stations)station.routes.push(route.id);
    return {places,byKey,routes,...buildCitySites(siteGroups,places.stations,routes)};
  }).catch(error=>{catalogue=null;throw error;});
}
export async function loadData(withLinework=true){
  const [catalog,grid,profiles,lines,cartography,cityHexes,shanghaiCover,nationalCover]=await Promise.all([loadPlaces(),resource('grid'),resource('profiles'),withLinework?resource('lines'):null,withLinework?resource('cartography'):null,withLinework?resource('city-hexes'):null,withLinework?resource('shanghai-land-cover'):null,withLinework?resource('national-land-cover'):null]);
  return {...catalog,grid,profiles,lines,cartography,cityHexes,shanghaiCover,nationalCover};
}
export function candidates(data,query='',limit=10,includeCitySites=false){
  const q=normalize(query);
  if(!q)return ['1790630','1816670','1815286','1796236'].map(id=>data.byKey.get('cities:'+id)).concat(data.byKey.get('sites:438')).filter(Boolean).slice(0,limit);
  const hits=[];
  const pool=includeCitySites?[...data.byKey.values(),...Array.from(data.siteCatalog.values()).filter(p=>!p.corridor)]:data.byKey.values();
  for(const p of pool)if(p.search.includes(q)){
    const n=normalize(displayName(p)), native=normalize(p.zh);
    const rank=n===q||native===q||(p.type==='citysite'&&p.id===q)?0:n.startsWith(q)||native.startsWith(q)?1:normalize(p.name).includes(q)?2:3;
    hits.push({p,rank});
  }
  return hits.sort((a,b)=>a.rank-b.rank || (priorities.get(a.p.id)??100)-(priorities.get(b.p.id)??100)).slice(0,limit).map(x=>x.p);
}
export function nearestCell(grid,lon,lat){
  const dx=Math.sqrt(3)*grid.r, x=(lon-grid.bounds[0])*grid.aspect,y=grid.bounds[3]-lat;
  const row0=Math.round(y/(1.5*grid.r));let best=-1, dist=Infinity;
  for(let row=Math.max(0,row0-1);row<=Math.min(grid.rows-1,row0+1);row++){
    const col=Math.round(x/dx-(row%2)*.5);if(col<0||col>=grid.cols)continue;
    const d=(x-dx*(col+(row%2)*.5))**2+(y-1.5*grid.r*row)**2;
    if(d<dist){dist=d;best=row*grid.cols+col;}
  }
  return best;
}
export function tileRecord(grid,i){
  const row=Math.floor(i/grid.cols),col=i%grid.cols;
  const [terrain,elev,eco,forest,farms]=grid.cells[i];
  const lon=grid.bounds[0]+Math.sqrt(3)*grid.r*(col+row%2*.5)/grid.aspect;
  const lat=grid.bounds[3]-row*1.5*grid.r;
  return {type:'tile',id:String(i),key:'tile:'+i,name:terrains[terrain],terrain,elevation:elev,forest,farms,
    region:grid.regions[eco]?.[0]||'',lon,lat,row,col};
}
