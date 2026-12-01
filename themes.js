import {readyAsset, nearestCell, number} from './atlas-data.js';

const ramps={
  jade:['#e5e4c4','#baceaa','#80ad8d','#458270','#205a55'],
  gold:['#f0e6c5','#e6c884','#d69c56','#aa6e3a','#79452f'],
  blue:['#e2e5d0','#b3cfc9','#81b6be','#4a92a5','#23677f'],
  plum:['#e8e1d4','#d2bfcc','#b198b1','#876887','#5d4269'],
  density:['#e9e4d3','#d7cdd3','#bdaec6','#a18aaa','#896390','#714876','#572e60','#381d45'],
  clay:['#f2e2be','#e7c399','#d59b75','#b87357','#8a4b48'],
  heat:['#698ea1','#abc4c2','#e4dfb8','#deaf76','#b9694b']
};
function theme(id,name,group,scope,unit,breaks,ramp,source,year,description){
  return {id,name,group,scope,unit,breaks,colors:ramps[ramp],source,year,description};
}
export const themes=[
  {id:'terrain',name:'Physical terrain',group:'Land & climate',scope:'Hex',source:'terrain',description:'Land cover, ecoregions and relief'},
  theme('height','Elevation','Land & climate','Hex','m',[250,1000,2500,4000],'gold','elevation','DEM','Median sampled surface elevation'),
  theme('forest','Tree cover','Land & climate','Hex','%',[10,30,55,80],'jade','terrain','2021','Share of sampled land classified as tree cover'),
  theme('temp','Annual temperature','Land & climate','Hex','°C',[0,8,15,22],'heat','climate','1970–2000','Area-weighted mean annual temperature'),
  theme('rain','Annual rainfall','Land & climate','Hex','mm/year',[200,500,900,1500],'blue','climate','1970–2000','Area-weighted mean annual precipitation'),
  theme('farms','Cropland cover','Food & farming','Hex','%',[5,20,45,70],'gold','terrain','2021','Share of sampled land classified as cropland'),
  {id:'grain',name:'Leading grain',group:'Food & farming',scope:'Hex',source:'crops',year:'2020',unit:'',categories:['Rice','Wheat','Maize'],colors:['#458674','#ddba62','#b77949'],description:'Largest reported tonnage among rice, wheat and maize'},
  theme('rice','Rice production','Food & farming','Hex','t/year',[1000,25000,100000,400000],'jade','crops','2020','Modeled rice production in metric tonnes'),
  theme('wheat','Wheat production','Food & farming','Hex','t/year',[1000,25000,100000,400000],'gold','crops','2020','Modeled wheat production in metric tonnes'),
  theme('maize','Maize production','Food & farming','Hex','t/year',[1000,25000,100000,400000],'clay','crops','2020','Modeled maize production in metric tonnes'),
  theme('density','Local population density','People & infrastructure','0.05° cell','people/km²',[5,50,250,1500,5000,15000,30000],'density','residents','2020','Estimated residents per square kilometre of valid WorldPop coverage'),
  theme('residents','Resident population','People & infrastructure','Hex','people',[10000,100000,500000,2000000],'plum','residents','2020','Estimated residents from the WorldPop population grid'),
  theme('people','Largest settlement','People & infrastructure','Hex','people',[50000,250000,1000000,5000000],'blue','settlements','Gazetteer','Population of the largest listed settlement'),
  theme('rail','Railway network','People & infrastructure','Hex','km',[1,40,100,200],'gold','railways','Natural Earth','Length of mapped rail linework'),
  theme('corridor_count','Passenger rail connections','People & infrastructure','Hex','corridors',[1,2,3,4],'blue','corridors','Rail atlas','Distinct corridors with a selected station in this hex, among the nine documented routes'),
  theme('energy','Power capacity','People & infrastructure','Hex','MW',[100,500,2000,8000],'clay','power','WRI inventory','Summed installed capacity of listed power stations'),
  theme('wind_solar','Wind and solar capacity','People & infrastructure','Hex','MW',[50,200,500,1500],'jade','power','WRI inventory','Combined installed capacity of listed wind and solar power stations'),
  {id:'fuel',name:'Largest power source',group:'People & infrastructure',scope:'Hex',source:'power',year:'WRI inventory',unit:'',categories:['Coal','Gas','Geothermal','Hydro','Nuclear','Oil','Solar','Wind'],colors:['#736969','#ac876e','#bd614d','#4d95a4','#997ca5','#786b52','#e7bc61','#71a78d'],description:'Fuel with the most listed installed capacity'},
  theme('heritage','World Heritage sites','Culture & knowledge','Hex','sites',[1,2,3,5],'plum','heritage','UNESCO list','Count of representative World Heritage locations'),
  theme('natural_heritage','Natural World Heritage','Culture & knowledge','Hex','sites',[1,2,3,4],'jade','heritage','UNESCO list','Representative locations of properties inscribed under natural or mixed criteria'),
  theme('state_museums','State-owned museums','Culture & knowledge','Province','museums',[60,120,180,240],'gold','museums','2024','Institutions in the regional row of the yearbook'),
  theme('invention_grants','Invention patents granted','Culture & knowledge','Province','grants',[5000,15000,40000,90000],'plum','inventions','2024','Domestic invention patent authorizations'),
  theme('grp','Regional GDP','Regional economy','Province','trillion yuan',[1.5,3,6,10],'jade','economy','2024','Gross regional product at current prices'),
  theme('grp_per_person_cny','GDP per person','Regional economy','Province','yuan/person',[60000,80000,110000,150000],'blue','economy','2024','Gross regional product per person'),
  theme('secondary_pct','Industry & construction','Regional economy','Province','%',[25,33,38,42],'clay','economy','2024','Secondary industry share of regional GDP'),
  theme('services_pct','Service economy','Regional economy','Province','%',[48,53,57,65],'plum','economy','2024','Tertiary industry share of regional GDP')
];
export const themeById=new Map(themes.map(t=>[t.id,t]));
export const noDataColor='#d5d2bd';
export function valueText(t,v){
  if(v==null||!Number.isFinite(v))return 'No record';
  if(t.categories)return t.categories[v]??'No record';
  if(t.id==='grp')return '¥'+v.toLocaleString('en-US',{maximumFractionDigits:2})+' trillion';
  if(t.id==='grp_per_person_cny')return '¥'+number(v);
  if(t.unit==='%')return number(v)+'%';
  return number(v)+' '+t.unit;
}
export function classColor(t,v){
  if(!Number.isFinite(v))return noDataColor;
  if(t.categories)return t.colors[v]??noDataColor;
  let i=0;while(i<t.breaks.length && v>=t.breaks[i])i++;
  return t.colors[i];
}
function short(n){return Math.abs(n)>=1e6?(n/1e6)+'M':Math.abs(n)>=1000?(n/1000)+'k':String(n);}
export function themeLegend(t){
  if(t.categories)return t.categories.map((name,i)=>[t.colors[i],name]).concat([[noDataColor,'No record']]);
  const ticks=t.breaks.map(short);
  return t.colors.map((c,i)=>[c,i===0?'< '+ticks[0]:i===ticks.length?ticks.at(-1)+'+':ticks[i-1]+' – <'+ticks[i]]).concat([[noDataColor,'No record']]);
}
function inRing(lon,lat,ring){
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [x,y]=ring[i],[xx,yy]=ring[j];
    if((y>lat)!==(yy>lat)&&lon<(xx-x)*(lat-y)/(yy-y)+x)inside=!inside;
  }
  return inside;
}
function densityField(meta){
  const field={...meta,values:null,image:null};
  let pending;
  field.load=()=>pending ||= (async()=>{
    const img=new Image();img.src=await readyAsset('data/population-detail.png');await img.decode();
    const {width,height}=meta;
    if(img.naturalWidth!==width||img.naturalHeight!==height)throw Error('Population raster size mismatch');
    const canvas=typeof OffscreenCanvas==='function'?new OffscreenCanvas(width,height):document.createElement('canvas');
    canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});
    ctx.drawImage(img,0,0);const pixels=ctx.getImageData(0,0,width,height);
    const colors=themeById.get('density').colors.map(c=>parseInt(c.slice(1),16));
    const breaks=themeById.get('density').breaks,rgba=pixels.data,values=new Uint32Array(width*height);
    for(let i=0;i<values.length;i++){
      const at=i*4,raw=rgba[at]*65536+rgba[at+1]*256+rgba[at+2];values[i]=raw;
      if(!raw){rgba[at+3]=0;continue;}
      const v=raw-1;let j=0;while(j<breaks.length&&v>=breaks[j])j++;
      const rgb=colors[j];rgba[at]=rgb>>16;rgba[at+1]=(rgb>>8)&255;rgba[at+2]=rgb&255;
    }
    ctx.putImageData(pixels,0,0);field.values=values;field.image=canvas.transferToImageBitmap?.()??canvas;
    return field;
  })().catch(e=>{pending=null;throw e;});
  field.index=(lon,lat)=>{
    const x=Math.floor((lon-meta.west)/meta.dx),y=Math.floor((meta.north-lat)/meta.dy);
    return x<0||y<0||x>=meta.width||y>=meta.height?-1:y*meta.width+x;
  };
  field.record=i=>{
    if(!field.values?.[i])return null;
    const row=Math.floor(i/meta.width),col=i%meta.width;
    return {type:'sample',id:String(i),key:'density:'+i,name:'Population cell',density:field.values[i]-1,
      lon:meta.west+(col+.5)*meta.dx,lat:meta.north-(row+.5)*meta.dy,row,col};
  };
  return field;
}
export function prepareProfiles(grid,places,raw){
  const density=densityField(raw.density);
  const series={};
  for(const [id,values] of Object.entries(raw.metrics))series[id]=Float64Array.from(values,v=>v??NaN);
  for(const [id,index] of [['height',1],['forest',3],['farms',4]])series[id]=Float64Array.from(grid.cells,c=>c[index]??NaN);
  const totals=(list,measure,combine,defaultZero=false)=>{
    const values=new Float64Array(grid.cells.length).fill(defaultZero?0:NaN);
    for(const p of list){const i=nearestCell(grid,p.lon,p.lat);if(i>=0)values[i]=combine(values[i]||0,measure(p));}
    return values;
  };
  series.people=totals(places.cities.filter(p=>p.pop>0),p=>p.pop,Math.max);
  series.energy=totals(places.plants,p=>p.mw,(a,b)=>a+b);
  series.heritage=totals(places.sites,()=>1,(a,b)=>a+b,true);
  series.natural_heritage=totals(places.sites.filter(p=>p.category!=='Cultural'),()=>1,(a,b)=>a+b,true);
  series.wind_solar=totals(places.plants.filter(p=>p.fuel==='Wind'||p.fuel==='Solar'),p=>p.mw,(a,b)=>a+b);
  const corridors=new Map();
  for(const station of places.stations){
    const i=nearestCell(grid,station.lon,station.lat);
    if(i<0)continue;
    if(!corridors.has(i))corridors.set(i,new Set());
    for(const id of station.routes)corridors.get(i).add(id);
  }
  series.corridor_count=new Float64Array(grid.cells.length);
  for(const [i,routes] of corridors)series.corridor_count[i]=routes.size;
  series.grain=new Float64Array(grid.cells.length).fill(NaN);
  series.fuel=new Float64Array(grid.cells.length).fill(NaN);
  const fuels=themeById.get('fuel').categories;
  const capacities=fuels.map(()=>new Float64Array(grid.cells.length));
  for(const p of places.plants){
    const i=nearestCell(grid,p.lon,p.lat),k=fuels.indexOf(p.fuel);
    if(k>=0&&i>=0)capacities[k][i]+=p.mw;
  }
  function strongest(columns,i){
    let best=0,winner=NaN;
    columns.forEach((values,k)=>{if(values[i]>best){best=values[i];winner=k;}});
    return winner;
  }
  const grains=[series.rice,series.wheat,series.maize];
  for(let i=0;i<grid.cells.length;i++){
    series.grain[i]=strongest(grains,i);series.fuel[i]=strongest(capacities,i);
  }
  const regions=new Map();
  for(const p of raw.provinces){
    p.grp=p.grp_100m_cny/10000;
    const points=p.geometry.flat(2);
    p.box=[Math.min(...points.map(v=>v[0])),Math.min(...points.map(v=>v[1])),Math.max(...points.map(v=>v[0])),Math.max(...points.map(v=>v[1]))];
    regions.set(p.name,p);
  }
  const provinceCache=new Map();
  function provinceOf(p){
    if(regions.has(p.province))return regions.get(p.province);
    if(provinceCache.has(p.key))return provinceCache.get(p.key);
    const region=raw.provinces.find(r=>{
      const [w,s,e,n]=r.box;
      return p.lon>=w&&p.lon<=e&&p.lat>=s&&p.lat<=n&&r.geometry.some(poly=>inRing(p.lon,p.lat,poly[0])&&!poly.slice(1).some(h=>inRing(p.lon,p.lat,h)));
    });
    provinceCache.set(p.key,region);return region;
  }
  function value(id,p){
    if(id==='density'){const raw=density.values?.[density.index(p.lon,p.lat)];return raw?raw-1:NaN;}
    if(themeById.get(id)?.scope==='Province')return provinceOf(p)?.[id]??NaN;
    const i=p.type==='tile'?Number(p.id):nearestCell(grid,p.lon,p.lat);
    if(i<0)return NaN;
    if(!grid.cells[i][0]&&['heritage','rail'].includes(id)&&!series[id][i])return NaN;
    return series[id]?.[i]??NaN;
  }
  return {series,regions,provinceOf,value,density,railways:raw.railways};
}
