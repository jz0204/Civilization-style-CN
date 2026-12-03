import {provinceBoard} from './province-board.js';
import {drawCitySites,siteKinds} from './city-sites.js';
import {asset, coords, displayName, layers, nearestCell, palette, priorities, tileRecord} from './atlas-data.js';

import {themeById, classColor, prepareProfiles} from './themes.js';
import {pinFor,drawSymbol,drawCity} from './pins.js';
import {CityHexes,cityHexHit,CityCoverTiles} from './city-hexes.js';
import {drawCorridors,drawStations} from './rail.js';

const TAU=Math.PI*2, SQ3=Math.sqrt(3);
const hash=(i,n=1)=>{const v=Math.sin(i*78.233+n*37.719)*43758.5453;return v-Math.floor(v);};
const clamp=(n,a,b)=>Math.min(b,Math.max(a,n));
const loadImage=url=>new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=asset(url);});
const geoLabels=[
 ['G O B I   D E S E R T',103.3,43.5,'land'],['T I B E T A N   P L A T E A U',88.7,33.4,'land'],
 ['M O N G O L I A',103.2,48.0,'country'],['TAKLAMAKAN',83.0,38.9,'land'],
 ['H I M A L A Y A S',86.0,28.5,'range'],['Q I N L I N G',107.9,32.95,'small'],
 ['Yellow Sea',123.7,35.3,'sea'],['East China Sea',125.0,28.4,'sea'],['South China Sea',115.4,18.0,'sea'],
 ['S I C H U A N   B A S I N',105.7,30.05,'small'],['Yellow River',112.9,36.35,'river'],
 ['Yangtze River',113.7,29.75,'river'],['I N D I A',79.8,23.1,'country'],['G R E A T E R   K H I N G A N',121.3,49.1,'range']
];
function insideBox(a,b,space=0){return a.x-space<b.x+b.w&&a.x+a.w+space>b.x&&a.y-space<b.y+b.h&&a.y+a.h+space>b.y;}
function hexPath(ctx,x,y,rad){
  ctx.moveTo(x,y-rad);
  for(let i=1;i<6;i++){const ang=i*Math.PI/3-Math.PI/2;ctx.lineTo(x+Math.cos(ang)*rad,y+Math.sin(ang)*rad);}
  ctx.closePath();
}
function banner(ctx,x,y,w,h){
  const notch=h*.17;
  ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+w,y);
  ctx.lineTo(x+w-notch,y+h/2);ctx.lineTo(x+w,y+h);
  ctx.lineTo(x,y+h);ctx.lineTo(x+notch,y+h/2);ctx.closePath();
}
// Broad-phase collision detection: labels only test boxes in nearby screen buckets.
class OccupiedSpace {
  constructor(width){this.columns=Math.max(1,Math.ceil(width/48));this.buckets=[];}
  column(x){return clamp(Math.floor(x/48),0,this.columns-1);}
  overlaps(box,gap){
    const left=this.column(box.x-gap),right=this.column(box.x+box.w+gap);
    const top=Math.max(0,Math.floor((box.y-gap)/48)),bottom=Math.max(0,Math.floor((box.y+box.h+gap)/48));
    for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++){
      const bucket=this.buckets[y*this.columns+x];
      if(bucket)for(const other of bucket)if(insideBox(box,other,gap))return true;
    }
    return false;
  }
  add(box){
    const left=this.column(box.x),right=this.column(box.x+box.w);
    const top=Math.max(0,Math.floor(box.y/48)),bottom=Math.max(0,Math.floor((box.y+box.h)/48));
    for(let y=top;y<=bottom;y++)for(let x=left;x<=right;x++)
      (this.buckets[y*this.columns+x]??=[]).push(box);
  }
}
// Preserve gazetteer / capacity priority while querying just the visible geographic buckets.
class PlaceIndex {
  constructor(places,project){
    this.buckets=new Map();
    places.forEach((place,order)=>{
      const {x,y}=project(place.lon,place.lat),key=Math.floor(x/3)+','+Math.floor(y/3);
      if(!this.buckets.has(key))this.buckets.set(key,[]);
      this.buckets.get(key).push({place,order});
    });
  }
  query(low,high){
    const left=Math.floor(low.x/3),right=Math.floor(high.x/3),top=Math.floor(low.y/3),bottom=Math.floor(high.y/3);
    const last=this.last;
    if(last&&left===last.left&&right===last.right&&top===last.top&&bottom===last.bottom)return last.places;
    const visible=[];
    for(let x=left;x<=right;x++){
      for(let y=top;y<=bottom;y++){
        const records=this.buckets.get(x+','+y);if(records)visible.push(...records);
      }
    }
    const places=visible.sort((a,b)=>a.order-b.order).map(e=>e.place);
    this.last={left,right,top,bottom,places};
    return places;
  }
}
function surface(w,h){
  if(typeof OffscreenCanvas==='function')return new OffscreenCanvas(w,h);
  const canvas=document.createElement('canvas');canvas.width=w;canvas.height=h;return canvas;
}
function polygonPath(polygons,project){
  const path=new Path2D();
  for(const polygon of polygons)for(const ring of polygon){
    ring.forEach(([lon,lat],i)=>{const {x,y}=project(lon,lat);if(i)path.lineTo(x,y);else path.moveTo(x,y);});
    path.closePath();
  }
  return path;
}
export class AtlasMap {
  constructor(canvas,data,hooks){
    this.canvas=canvas;this.ctx=canvas.getContext('2d',{alpha:false});this.data=data;this.grid=data.grid;this.hooks=hooks;
    this.flags=Object.fromEntries(layers.map(([k,,,,v])=>[k,v]));this.lens='terrain';this.zoom=1;this.hits=[];this.pointers=new Map();
    this.base=1;this.w=0;this.h=0;this.hover=null;this.selected=null;this.frame=0;
    this.motion=matchMedia('(prefers-reduced-motion: reduce)');
    this.flight=null;
    this.beacon=canvas.parentElement?.querySelector('.selection-beacon');
    this.motion.addEventListener('change',()=>{
      if(this.motion.matches){this.finishFlight();this.signal(null);this.clearThemeFade();}
    });
    this.citySites=data.citySites;
    this.hubIndex=new PlaceIndex([...data.siteCatalog.values()].filter(p=>['airport','port','harbor','wharf'].includes(p.kind)).sort((a,b)=>Number(Boolean(b.large))-Number(Boolean(a.large))),this.project.bind(this));
    this.coverTiles=new CityCoverTiles(data.nationalCover.tiles,data.nationalCover.classes);

    this.citySiteView=null;this.cityCovers=new Map([['1796236',data.shanghaiCover]]);
    this.cityHexes=new CityHexes(data.cityHexes,[...data.byKey.values(),...Array.from(data.siteCatalog.values()).filter(p=>!p.corridor)],this.project.bind(this));this.cityHits=[];this.cityFocus=null;this.cityCell=0;
    this.homeCenter=this.project(106.7,35.7);this.center={...this.homeCenter};
    this.analysis=data.analysis ||= prepareProfiles(data.grid,data.places,data.profiles);
    const linework={...data.lines,railways:this.analysis.railways.map(points=>[0,"",points])};
    this.paths=Object.fromEntries(Object.entries(linework).map(([type,rows])=>[type,rows.map(([rank,label,coords])=>{
      const path=new Path2D();let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
      coords.forEach(([lon,lat],i)=>{const {x,y}=this.project(lon,lat);i?path.lineTo(x,y):path.moveTo(x,y);minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y);});
      return {path,rank,label,minX,minY,maxX,maxY};
    })]));
    this.cities=[...data.places.cities].sort((a,b)=>(priorities.get(a.id)??(a.kind==='PPLA'?30:100))-(priorities.get(b.id)??(b.kind==='PPLA'?30:100))||b.pop-a.pop);
    this.landmarkCities=this.cities.filter(p=>priorities.has(p.id));
    this.capitals=this.cities.filter(p=>p.kind==='PPLA'||p.kind==='PPLC');
    const project=this.project.bind(this);
    this.focusPath=polygonPath(data.cartography.focus,project);
    this.contextLand=polygonPath(data.cartography.land,project);
    this.contextLakes=polygonPath(data.cartography.lakes,project);
    this.dryLand=new Path2D();this.dryLand.rect(-1,-1,this.worldSize().w+2,this.worldSize().h+2);this.dryLand.addPath(this.contextLakes);
    this.pickContext=surface(1,1).getContext('2d');
    this.insideCache=new WeakMap();
    this.pinMode='illustrated';this.pinImages=new Map();this.nameSeals=new Map();this.pinOverrides={};
    try{this.pinOverrides=JSON.parse(localStorage.getItem('shanhe-pin-overrides')||'{}')||{};}catch{}
    this.labels=geoLabels.map(([label,lon,lat,kind])=>({label,lon,lat,kind,domestic:this.inCountry(lon,lat)}));
    this.cityIndex=new PlaceIndex(this.cities,project);
    this.plantIndex=new PlaceIndex(data.places.plants,project);
    this.controls();this.observer=new ResizeObserver(()=>this.resize());this.observer.observe(canvas);
  }
  async init(){
    const names=['mountains','forest','farmland','dunes','town','cities'];
    const imgs=await Promise.all(names.map(n=>loadImage(n==='cities'?'assets/cities.webp':'assets/tiles/'+n+'.webp')));
    this.art=Object.fromEntries(names.map((n,i)=>[n,imgs[i]]));
    const maxWidth=Math.ceil(SQ3*this.grid.r*48*2.3);
    for(const name of ['mountains','forest','farmland','dunes']){
      const image=this.art[name],width=Math.min(maxWidth,image.naturalWidth);
      const stamp=surface(width,Math.round(width*image.naturalHeight/image.naturalWidth));
      const ctx=stamp.getContext('2d');ctx.imageSmoothingQuality='high';
      ctx.drawImage(image,0,0,stamp.width,stamp.height);
      this.art[name]=stamp;
    }
    this.prepareBoard();this.resize();this.request();
  }
  project(lon,lat){return {x:(lon-this.grid.bounds[0])*this.grid.aspect,y:this.grid.bounds[3]-lat};}
  inCountry(lon,lat){
    const point=this.project(lon,lat);
    return this.pickContext.isPointInPath(this.focusPath,point.x,point.y,'evenodd');
  }
  includesPlace(p){
    if(!this.insideCache.has(p))this.insideCache.set(p,this.inCountry(p.lon,p.lat));
    return this.insideCache.get(p);
  }
  inverse(x,y){return {lon:x/this.grid.aspect+this.grid.bounds[0],lat:this.grid.bounds[3]-y};}
  get scale(){return this.base*this.zoom;}
  screen(x,y){return {x:(x-this.center.x)*this.scale+this.w/2,y:(y-this.center.y)*this.scale+this.h/2};}
  screenGeo(p){const g=this.project(p.lon,p.lat);return this.screen(g.x,g.y);}
  fromScreen(x,y){return {x:(x-this.w/2)/this.scale+this.center.x,y:(y-this.h/2)/this.scale+this.center.y};}
  cellAt(x,y){const p=this.fromScreen(x,y),g=this.inverse(p.x,p.y),[west,south,east,north]=this.grid.bounds;return g.lon<west||g.lon>east||g.lat<south||g.lat>north?-1:nearestCell(this.grid,g.lon,g.lat);}
  worldSize(){const [west,south,east,north]=this.grid.bounds;return {w:(east-west)*this.grid.aspect,h:north-south};}
  resize(){
    const box=this.canvas.getBoundingClientRect();if(!box.width||!box.height)return;
    const width=Math.round(box.width),height=Math.round(box.height),dpr=Math.min(window.devicePixelRatio||1,2);
    if(this.w===width&&this.h===height&&this.dpr===dpr)return;
    this.finishFlight();this.clearThemeFade();
    this.w=width;this.h=height;
    this.canvas.width=Math.round(this.w*dpr);this.canvas.height=Math.round(this.h*dpr);this.dpr=dpr;
    this.base=this.w>900?Math.max(12,Math.min((this.w-205)/51,(this.h-45)/36.5)):Math.max(this.w/51,this.h/32,21);
    if(this.w<650 && !this.didMobile){this.didMobile=true;this.center=this.project(108.0,35.0);}
    if(this.cityFocus&&this.citySiteView)this.frameCitySite(this.citySiteView,false);
    else if(this.cityFocus)this.focusCity(this.cityFocus,false);else{this.bound();this.request();}
  }
  bound(){
    this.center=this.boundedCenter(this.center,this.zoom);
  }
  boundedCenter(point,zoom){
    const {w,h}=this.worldSize(),scale=this.base*zoom,dx=this.w/(2*scale),dy=this.h/(2*scale);
    return {x:dx*2>w?w/2:clamp(point.x,dx,w-dx),y:dy*2>h?h/2:clamp(point.y,dy,h-dy)};
  }
  moveCamera(point,zoom,animate=true){
    this.clearThemeFade();
    zoom=clamp(zoom,this.minZoom(),this.maxZoom());
    const target=this.boundedCenter(point,zoom);
    const distance=Math.hypot(target.x-this.center.x,target.y-this.center.y)*this.scale;
    const zoomDistance=Math.abs(Math.log(zoom/this.zoom));
    this.flight=null;
    if(animate&&!this.paused&&!this.motion.matches&&(distance>1||zoomDistance>.005)){
      this.flight={from:{...this.center},fromZoom:this.zoom,target,zoom,started:performance.now(),
        duration:clamp(280+distance*.28+zoomDistance*145,280,720)};
    }else{this.center=target;this.zoom=zoom;}
    this.request();
  }
  finishFlight(){
    if(!this.flight)return;
    this.zoom=this.flight.zoom;this.center=this.flight.target;this.flight=null;
    this.bound();this.request();
  }
  advanceFlight(time){
    const f=this.flight,t=clamp((time-f.started)/f.duration,0,1);
    if(t===1){this.zoom=f.zoom;this.center=f.target;this.flight=null;}
    else{
      const ease=t*t*(3-2*t);
      this.zoom=f.fromZoom*(f.zoom/f.fromZoom)**ease;
      this.center={x:f.from.x+(f.target.x-f.from.x)*ease,y:f.from.y+(f.target.y-f.from.y)*ease};
    }
    this.bound();
  }
  signal(place){
    if(!this.beacon)return;
    this.beaconAnimation?.cancel();
    this.beaconPlace=null;this.beacon.hidden=true;
    if(!place||this.paused||this.motion.matches)return;
    this.beaconPlace=place;this.beacon.hidden=false;
    this.positionBeacon();
    const animation=this.beacon.firstElementChild.animate([
      {transform:'scale(.45)',opacity:0},{offset:.16,transform:'scale(.7)',opacity:1},
      {transform:'scale(1.55)',opacity:0}
    ],{duration:880,easing:'ease-out'});
    this.beaconAnimation=animation;
    animation.onfinish=()=>{if(this.beaconAnimation===animation){this.beaconPlace=null;this.beacon.hidden=true;}};
  }
  positionBeacon(){
    if(!this.beaconPlace)return;
    const {x,y}=this.screenGeo(this.beaconPlace);
    this.beacon.style.transform='translate('+x+'px,'+y+'px)';
  }
  clearThemeFade(){
    if(!this.themeFade)return;
    this.themeFade.animation.cancel();this.themeFade.canvas.remove();this.themeFade=null;
  }
  setLens(lens,animate){
    if(this.lens===lens)return;
    this.clearThemeFade();
    if(animate&&this.composite&&!this.paused&&!this.flight&&!this.motion.matches){
      const canvas=document.createElement('canvas');
      canvas.className='theme-fade';canvas.setAttribute('aria-hidden','true');
      canvas.width=this.w;canvas.height=this.h;
      canvas.getContext('2d').drawImage(this.canvas,0,0,this.w,this.h);
      this.canvas.after(canvas);
      const animation=canvas.animate([{opacity:1},{opacity:0}],{duration:230,easing:'ease-out',fill:'forwards'});
      this.themeFade={canvas,animation};
      animation.onfinish=()=>{if(this.themeFade?.animation===animation)this.clearThemeFade();};
    }
    this.lens=lens;this.request();
  }
  prepareBoard(){
    const {w,h}=this.worldSize(),sample=4,r=this.grid.r;
    const mask=surface(Math.ceil(w*sample)+1,Math.ceil(h*sample)+1);
    const ink=mask.getContext('2d',{willReadFrequently:true});
    ink.scale(sample,sample);ink.fill(this.focusPath,'evenodd');
    // Keep a margin wider than the largest stamp so artwork crossing the outline survives.
    ink.lineWidth=12*r+1;ink.lineJoin='round';ink.stroke(this.focusPath);
    const pixels=ink.getImageData(0,0,mask.width,mask.height).data;
    this.boardCells=[];this.gridPath=new Path2D();
    for(let i=0;i<this.grid.cells.length;i++){
      const row=Math.floor(i/this.grid.cols),col=i%this.grid.cols;
      const x=SQ3*r*(col+row%2*.5),y=1.5*r*row;
      const sx=Math.floor(x*sample),sy=Math.floor(y*sample);
      if(sx>=mask.width||sy>=mask.height||!pixels[(sy*mask.width+sx)*4+3])continue;
      this.boardCells.push({i,type:this.grid.cells[i][0],x:x*48,y:y*48});
      this.gridPath.moveTo(x-SQ3*r/2,y-r/2);this.gridPath.lineTo(x,y-r);
      this.gridPath.lineTo(x+SQ3*r/2,y-r/2);this.gridPath.lineTo(x+SQ3*r/2,y+r/2);
    }
    this.provinces=provinceBoard(this.grid,this.boardCells,(i,x,y)=>{
      const point=this.inverse(x,y);
      return this.inCountry(point.lon,point.lat)?this.analysis.provinceOf({...point,key:'tile:'+i})?.name:null;
    });
    this.provinceSeams=new Path2D();
    this.territories=new Map();
    for(const [name,lon,lat] of [['Hong Kong',114.17,22.32],['Macao',113.54,22.20],['Shanghai',121.46,31.22],['Beijing',116.4,39.9],['Tianjin',117.2,39.13]]){
      if(this.provinces.regions.some(g=>g.name===name))continue;
      this.provinces.regions.push({name,count:1,candidates:[this.project(lon,lat)],edges:[]});
    }
    for(const group of this.provinces.regions){
      group.band=new Path2D();
      const tiles=new Path2D();
      for(const cell of group.cells||[])hexPath(tiles,cell.x,cell.y,this.grid.r);
      this.territories.set(group.name,tiles);
      for(const [x,y,ax,ay,bx,by] of group.edges){
        group.band.moveTo(ax,ay);group.band.lineTo(bx,by);
        group.band.lineTo(bx+(x-bx)*.23,by+(y-by)*.23);
        group.band.lineTo(ax+(x-ax)*.23,ay+(y-ay)*.23);group.band.closePath();
        this.provinceSeams.moveTo(ax,ay);this.provinceSeams.lineTo(bx,by);
      }
    }
    this.labelWidths=new Map();this.badges=new Map();this.textMeasure=surface(1,1).getContext('2d');
  }
  makeBoard(unit){
    const {w,h}=this.worldSize();
    const board=surface(Math.ceil(w*unit),Math.ceil(h*unit));
    const c=board.getContext('2d');
    c.scale(unit/48,unit/48);
    const r=this.grid.r*48,dx=SQ3*r;
    for(const {i,type,x,y} of this.boardCells){
      const n=hash(i,3);
      c.beginPath();hexPath(c,x,y,r+.10);
      c.fillStyle=palette[type];c.fill();
      c.fillStyle=n>.52?'rgba(255,232,170,'+(.025+.13*n)+')':'rgba(56,69,45,'+(.02+.1*n)+')';c.fill();
      if(type===0){
        if(hash(i,15)<.5){c.strokeStyle='rgba(228,231,189,.4)';c.lineWidth=.7;c.beginPath();
          for(let a=0;a<2;a++){const ay=y+(a-.5)*4,ax=x+(a-.5)*5;c.moveTo(ax-4,ay);c.quadraticCurveTo(ax-2,ay+1.7,ax,ay);c.quadraticCurveTo(ax+2,ay-1,ax+4,ay);}c.stroke();}continue;
      }
      if(type===1 && n>.4){
        c.strokeStyle='rgba(84,100,60,.35)';c.lineWidth=.9;c.beginPath();
        for(let a=0;a<3;a++){const ax=x+(hash(i,a+22)-.5)*r,ay=y+(hash(i,a+58)-.5)*r;c.moveTo(ax-2,ay-2);c.lineTo(ax,ay);c.lineTo(ax+1.2,ay-3);}c.stroke();
      }
    }
    this.board?.close?.();this.board=board.transferToImageBitmap?.()??board;
    const details=surface(board.width,board.height);
    const a=details.getContext('2d');a.scale(unit/48,unit/48);a.imageSmoothingQuality='medium';
    for(const cell of this.boardCells){
      const {i,type}=cell,n=hash(i,4);
      let sprite,size;
      if(type===5&&n<.78){sprite=this.art.mountains;size=dx*(.76+hash(i,2)*.32);}
      if(type===2 && n<.82){sprite=this.art.forest;size=dx*(.78+hash(i,2)*.22);}
      if(type===3 && n<.57){sprite=this.art.farmland;size=dx*(.75+hash(i,2)*.22);}
      if(type===4 && n<.38){sprite=this.art.dunes;size=dx*(.72+hash(i,2)*.25);}
      if(!sprite)continue;
      const x=cell.x+(hash(i,9)-.5)*r*.15,y=cell.y+(hash(i,17)-.5)*r*.15;
      const sh=size*sprite.height/sprite.width;
      a.save();a.translate(x,y+sh*.3);if(hash(i,39)>.5)a.scale(-1,1);
      a.globalAlpha=type===5?.96:type===4?.77:.9;
      a.drawImage(sprite,-size/2,-sh,size,sh);a.restore();
    }
    this.artLayer?.close?.();this.artLayer=details.transferToImageBitmap?.()??details;
    this.boardUnit=unit;this.baseKey=null;
  }
  request(){
    if(this.frame||this.paused)return;
    this.frame=requestAnimationFrame(time=>{
      this.frame=0;if(this.paused)return;
      if(this.flight)this.advanceFlight(time);
      this.draw();
      if(this.flight)this.request();
    });
  }
  draw(){
    if(!this.boardCells||!this.w)return;
    const c=this.ctx,s=this.scale,{w,h}=this.worldSize(),orig=this.screen(0,0);this.hits=[];this.cityHits=[];
    const local=this.cityFocus&&this.cityHexes.radius*s>=3;
    c.setTransform(this.dpr,0,0,this.dpr,0,0);c.fillStyle='#d8ded9';c.fillRect(0,0,this.w,this.h);
    c.imageSmoothingEnabled=true;c.imageSmoothingQuality='medium';
    if(local){
      this.cityHexes.localBase(c,this);
      c.save();this.clipCityLand(c);
      this.cityHexes.draw(c,this,this.cityFocus,{selected:this.cityCell});
      c.restore();
    }else c.drawImage(this.baseImage(),orig.x,orig.y,w*s,h*s);
    c.save();c.translate(orig.x,orig.y);c.scale(s,s);
    c.save();c.clip(this.focusPath,'evenodd');
    const province=(this.hover?.type==='tile'?this.hover:this.selected)?.province;
    if(!local&&this.flags.borders&&province&&this.territories.has(province)){
      c.fillStyle='#fff2ba46';c.fill(this.territories.get(province));
    }
    const fine=this.analysis.density;
    if(!local&&this.lens==='density'&&fine.image){
      const edge=this.project(fine.west,fine.north);
      c.save();c.imageSmoothingEnabled=false;c.globalAlpha=.94;
      c.drawImage(fine.image,edge.x,edge.y,fine.dx*fine.width*this.grid.aspect,fine.dy*fine.height);
      c.restore();
    }
    const b1=this.fromScreen(0,0),b2=this.fromScreen(this.w,this.h);
    const lines=(type,color,width,dash=[])=>{
      c.strokeStyle=color;c.setLineDash(dash.map(x=>x/s));c.lineCap='round';c.lineJoin='round';
      for(const l of this.paths[type]){
        if(l.minX>b2.x||l.maxX<b1.x||l.minY>b2.y||l.maxY<b1.y)continue;
        c.lineWidth=(type==='rivers'?width*(l.rank<=3?1.55:l.rank>=7?.66:1):width)/s;
        c.stroke(l.path);
      }
      c.setLineDash([]);
    };
    lines('lakes','rgba(80,127,120,.58)',.75);
    if(this.flags.rivers){lines('rivers','rgba(227,222,164,.65)',2.8);lines('rivers','#588f96',1.45);}
    if(this.flags.railways){
      lines('railways','rgba(99,91,72,.58)',.85,[2.4,1.7]);
      drawCorridors(c,this);
    }
    if(local&&this.flags.borders)lines('provs','rgba(75,67,54,.83)',1.1,[2.5,2.5]);
    c.restore();
    c.save();
    c.strokeStyle='#716f5c';c.lineWidth=1.15/s;c.setLineDash([]);c.stroke(this.focusPath);c.restore();
    c.restore();
    if(local){
      const core=this.cityHexes.cells(this.cityFocus)[0],point=this.screen(core.x,core.y);
      const mode=this.pinOverrides[this.cityFocus.key]||this.pinMode;
      if(mode==='illustrated'){
        const size=Math.min(64,this.cityHexes.radius*s*1.45);
        drawCity(c,this.art.cities,pinFor(this.cityFocus).sprite,point.x,point.y+size*.18,size);
      }else if(mode==='symbols'){
        this.symbol(c,pinFor(this.cityFocus),point.x,point.y,Math.min(28,this.cityHexes.radius*s),'square');
      }
      const occupied=new OccupiedSpace(this.w);
      if(this.citySiteView&&this.citySiteView!=='list')drawCitySites(c,this,occupied);
      this.drawCityLabels(c,occupied);
    }else{this.drawGeoNames(c);this.drawFeatures(c);}
    if(this.flags.railways&&!local)drawStations(c,this);
    const sample=this.hover?.type==='sample'?this.hover:this.selected?.type==='sample'?this.selected:null;
    if(sample){
      const point=this.screenGeo(sample),fine=this.analysis.density,sw=fine.dx*this.grid.aspect*s,sh=fine.dy*s;
      c.strokeStyle='#ffdf91';c.lineWidth=2;c.strokeRect(point.x-sw/2,point.y-sh/2,Math.max(3,sw),Math.max(3,sh));
    }
    if(this.hover?.type==='tile'&&this.hover.key!==this.selected?.key)this.outlineTile(c,this.hover,'rgba(252,244,187,.85)',false);
    if(this.selected?.type==='tile')this.outlineTile(c,this.selected,'#8b3527',true);
    const co=this.inverse(this.center.x,this.center.y);
    this.positionBeacon();
    this.hooks.status({zoom:this.flight?.zoom??this.zoom,center:co,scale:s});
  }
  baseImage(){
    const unit=this.scale*this.dpr<=24?24:42,textureUnit=unit===24?28:48;
    if(!this.board||this.boardUnit<textureUnit)this.makeBoard(textureUnit);
    const key=this.lens+':'+this.flags.grid+':'+this.flags.borders+':'+Boolean(this.railGuideOpen)+':'+unit;
    if(this.baseKey===key)return this.composite;
    const {w,h}=this.worldSize();
    const canvas=surface(Math.ceil(w*unit),Math.ceil(h*unit));
    const paint=canvas.getContext('2d',{alpha:false});
    paint.setTransform(unit,0,0,unit,0,0);
    paint.fillStyle='#d8ded9';paint.fillRect(0,0,w,h);
    paint.fillStyle='#e9e6dc';paint.fill(this.contextLand,'evenodd');
    paint.lineWidth=.028;paint.strokeStyle='#bec3b8';paint.stroke(this.contextLand);
    paint.fillStyle='#d8ded9';paint.fill(this.contextLakes,'evenodd');
    paint.strokeStyle='#cdcabe';paint.lineWidth=.027;
    for(const line of this.paths.border)paint.stroke(line.path);
    paint.save();paint.clip(this.focusPath,'evenodd');
    paint.drawImage(this.board,0,0,w,h);
    const theme=themeById.get(this.lens);
    if(theme&&theme.id!=='terrain'){
      const provincial=theme.scope==='Province';
      const values=this.analysis.series[theme.id],rad=this.grid.r;
      paint.globalAlpha=.91;
      for(let i=0;i<this.grid.cells.length;i++){
        const value=provincial?this.analysis.regions.get(this.provinces.owners.get(i))?.[theme.id]:values?.[i];
        if(!this.grid.cells[i][0]&&(!Number.isFinite(value)||(['heritage','rail'].includes(theme.id)&&value===0)))continue;
        const row=Math.floor(i/this.grid.cols);
        paint.beginPath();hexPath(paint,SQ3*rad*(i%this.grid.cols+row%2*.5),row*1.5*rad,rad);
        paint.fillStyle=classColor(theme,value);paint.fill();
      }
    }
    paint.globalAlpha=1;
    if(this.flags.grid&&this.lens!=='density'){paint.strokeStyle='rgba(73,75,50,.30)';paint.lineWidth=.022;paint.stroke(this.gridPath);}
    paint.globalAlpha=this.lens==='terrain'?1:.34;paint.drawImage(this.artLayer,0,0,w,h);
    if(this.flags.borders||theme?.scope==='Province'){
      paint.globalAlpha=.81;
      for(const group of this.provinces.regions){paint.fillStyle=group.color;paint.fill(group.band);}
      paint.globalAlpha=1;paint.strokeStyle='#594b3e';paint.lineWidth=.045;paint.lineJoin='round';paint.stroke(this.provinceSeams);
    }
    if(this.railGuideOpen){paint.globalAlpha=.42;paint.fillStyle='#f6f0dc';paint.fillRect(0,0,w,h);}
    paint.restore();
    this.composite?.close?.();this.baseKey=key;
    this.composite=canvas.transferToImageBitmap?.()??canvas;
    return this.composite;
  }
  labelWidth(label,selected){
    const key=Number(selected)+':'+label;
    if(!this.labelWidths.has(key)){
      this.textMeasure.font=(selected?'600 14px':'500 12px')+' AtlasSans,sans-serif';
      this.labelWidths.set(key,this.textMeasure.measureText(label).width+(selected?34:22));
    }
    return this.labelWidths.get(key);
  }
  badge(label,selected,width,height){
    const key=Number(selected)+':'+label;
    if(this.badges.has(key))return this.badges.get(key);
    const w=Math.ceil(width+8),h=height+8,canvas=surface(w*2,h*2),c=canvas.getContext('2d');
    c.scale(2,2);banner(c,4,4,width,height);
    const silk=c.createLinearGradient(0,4,0,4+height);
    silk.addColorStop(0,selected?'#a04d31':'#365354');silk.addColorStop(1,selected?'#69291f':'#182e35');
    c.fillStyle=silk;c.shadowColor='rgba(41,38,22,.42)';c.shadowBlur=3;c.shadowOffsetY=1.3;c.fill();c.shadowBlur=0;c.shadowOffsetY=0;
    c.strokeStyle=selected?'#ffe09a':'#d6bd85';c.lineWidth=selected?1.5:1;c.stroke();
    if(selected){banner(c,6.5,6.5,width-5,height-5);c.strokeStyle='#e2b065';c.lineWidth=.55;c.stroke();}
    c.textAlign='center';c.textBaseline='middle';c.fillStyle='#fff4d5';
    if(selected){c.save();c.translate(15,4+height/2);c.rotate(Math.PI/4);c.fillStyle='#f6cf82';c.fillRect(-2.4,-2.4,4.8,4.8);c.restore();}
    c.font=(selected?'600 14px':'500 12px')+' AtlasSans,sans-serif';
    c.fillText(label,4+width/2+(selected?5:0),4+height/2+.8);
    if(this.badges.size>=250){const oldest=this.badges.keys().next().value;this.badges.get(oldest).close?.();this.badges.delete(oldest);}
    const image=canvas.transferToImageBitmap?.()??canvas;this.badges.set(key,image);return image;
  }
  outlineTile(c,p,color,fill){
    const origin=this.screen(0,0);c.save();c.translate(origin.x,origin.y);c.scale(this.scale,this.scale);
    c.clip(this.focusPath,'evenodd');c.setTransform(this.dpr,0,0,this.dpr,0,0);
    const pt=this.screenGeo(p);c.beginPath();hexPath(c,pt.x,pt.y,this.grid.r*this.scale);
    if(fill){c.fillStyle='rgba(179,91,56,.22)';c.fill();}
    c.strokeStyle=color;c.lineWidth=2;c.stroke();c.restore();
  }
  drawGeoNames(c){
    for(const {label,lon,lat,kind,domestic} of this.labels){
      if(domestic&&this.flags.borders&&kind!=='river')continue;
      if(!domestic&&kind!=='country'&&kind!=='sea')continue;
      const {x,y}=this.screenGeo({lon,lat});if(x<5||x>this.w-5||y<8||y>this.h-6)continue;
      if(this.zoom<.85&&['river','small'].includes(kind))continue;
      if(!this.flags.rivers&&kind==='river')continue;
      const size=kind==='sea'?18:kind==='country'?15:kind==='river'?12:kind==='small'?10:12;
      c.save();c.translate(x,y);if(kind==='range')c.rotate(-.16);if(kind==='sea')c.rotate(-.09);
      c.font=(kind==='sea'||kind==='river'?'italic ':'')+size+'px Georgia, "Noto Serif", serif';c.textAlign='center';c.textBaseline='middle';
      if(domestic){c.strokeStyle='rgba(229,215,164,.69)';c.lineWidth=2;c.strokeText(label,0,0);}
      c.fillStyle=domestic?(kind==='river'?'#396a72':'#665e45'):'#8d948d';c.fillText(label,0,0);c.restore();
    }
  }
  drawProvinceNames(ctx,occupied){
    if(this.railGuideOpen||!(this.flags.borders||themeById.get(this.lens)?.scope==='Province'))return;
    ctx.save();ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';
    for(const {name,candidates,count} of this.provinces.regions){
      if(count<8&&this.zoom<1.55)continue;
      const size=clamp(9+Math.sqrt(count)*this.zoom*.55,11,26);
      ctx.font='600 '+size+'px Georgia,serif';ctx.letterSpacing=(size*.075)+'px';
      const label=name.toUpperCase(),width=ctx.measureText(label).width;
      for(const point of candidates){
        const {x,y}=this.screen(point.x,point.y);
        const box={x:x-width/2-2,y:y-size/2-1,w:width+4,h:size+2};
        if(box.x<0||box.x+box.w>this.w||box.y<0||box.y+box.h>this.h||occupied.overlaps(box,2))continue;
        ctx.strokeStyle='#f5e7c8ed';ctx.lineWidth=3;ctx.strokeText(label,x,y);
        ctx.fillStyle='#433b30';ctx.fillText(label,x,y);occupied.add(box);break;
      }
    }
    ctx.restore();
  }
  drawFeatures(c){
    const occupied=new OccupiedSpace(this.w),visible=[];
    const low=this.fromScreen(-90,-75),high=this.fromScreen(this.w+90,this.h+75);
    const inView=(p,margin=30)=>p.x>-margin&&p.x<this.w+margin&&p.y>-margin&&p.y<this.h+margin;
    const cityList=this.railGuideOpen?this.capitals:this.zoom>2.15?this.cityIndex.query(low,high):this.zoom>1.42?this.cities.slice(0,125):this.flags.borders?this.landmarkCities:this.capitals;
    const selected=this.selected;
    const entries=selected&&!['tile','sample','stations'].includes(selected.type)&&!this.railRoute?[selected]:[];
    if(this.flags.cities)for(const city of cityList){if(city.key!==selected?.key)entries.push(city);}
    for(const p of entries){
      const xy=this.screenGeo(p);if(!inView(xy)||!this.includesPlace(p))continue;
      const sel=p.key===selected?.key;
      if(!sel&&p.type!=='cities')continue;
      const name=displayName(p);
      const label=name.length>32?name.slice(0,30)+'…':name;
      const width=this.labelWidth(label,sel),ph=sel?24:19;
      const pin=pinFor(p),mode=this.pinOverrides[p.key]||this.pinMode;
      const townSeal=p.type==='cities'&&!pin.landmark&&p.kind!=='PPLA'&&p.kind!=='PPLC'&&this.pinOverrides[p.key]!=='illustrated';
      const illustrated=p.type==='cities'&&mode==='illustrated'&&!townSeal;
      const ah=illustrated?(sel?67:pin.landmark?47:p.pop>=1000000?33:26):mode==='labels'?5:sel?31:21;
      const above=sel&&p.type==='cities'&&this.lens==='terrain'&&!this.railGuideOpen;
      const rect={x:xy.x-width/2,y:above?xy.y-ah-ph:xy.y+5,w:width,h:ph};
      const space={x:rect.x-3,y:Math.min(rect.y,xy.y-ah*.65),w:width+6,h:above?ph+ah+6:ph+ah*.65+6};
      if(!sel && occupied.overlaps(space,this.zoom<1?9:5))continue;
      occupied.add(space);visible.push({p,xy,rect,pin,mode,ah,sel,label,illustrated,townSeal});
    }
    if(this.flags.cities&&!this.railGuideOpen&&this.lens==='terrain'){
      c.save();this.clipCityLand(c);
      for(let i=visible.length-1;i>=0;i--){
        const city=visible[i].p;
        if(city.type==='cities')this.cityHexes.draw(c,this,city,{miniature:true});
      }
      c.restore();
    }
    this.drawProvinceNames(c,occupied);
    const drawResources=(list,type,threshold)=>{
      for(const p of list){
        if(p.key===selected?.key)continue;
        if(type==='plants'&&this.lens==='wind_solar'&&!['Wind','Solar'].includes(p.fuel))continue;
        if(type==='sites'&&this.lens==='natural_heritage'&&p.category==='Cultural')continue;
        const xy=this.screenGeo(p);if(!inView(xy,10)||!this.includesPlace(p))continue;
        const size=type==='mountains'?12:type==='sites'?9:7,rect={x:xy.x-size,y:xy.y-size,w:size*2,h:size*2};
        if(occupied.overlaps(rect,threshold))continue;
        occupied.add(rect);
        this.symbol(c,pinFor(p),xy.x,xy.y,size*2,type==='plants'?'square':type==='sites'?'diamond':'round');
        this.hits.push({p,x:xy.x-size-3,y:xy.y-size-3,w:size*2+6,h:size*2+6});
      }
    };
    if(this.flags.hubs&&!this.railGuideOpen&&this.zoom>=1.35){
      for(const p of this.hubIndex.query(low,high)){
        if(this.zoom<2.15&&!p.large)continue;
        const xy=this.screenGeo(p),size=p.large?19:16;
        if(!inView(xy,size)||!this.includesPlace(p))continue;
        const box={x:xy.x-size/2,y:xy.y-size/2,w:size,h:size};
        if(occupied.overlaps(box,2))continue;
        occupied.add(box);this.symbol(c,siteKinds[p.kind],xy.x,xy.y,size,p.kind==='airport'?'square':'round');
        this.hits.push({p,...box});
      }
    }
    if(this.flags.mountains)drawResources(this.data.places.mountains,'mountains',1);
    if(this.flags.sites)drawResources(this.data.places.sites,'sites',this.zoom>2?1:6);
    if(this.flags.plants)drawResources(this.plantIndex.query(low,high),'plants',this.zoom>2?2:8);
    for(const {p,xy,rect,pin,mode,ah,sel,label,illustrated,townSeal} of visible.reverse()){
      if(sel){
        const idx=nearestCell(this.grid,p.lon,p.lat);
        if(idx>=0&&p.type!=='cities'&&this.lens!=='density')this.outlineTile(c,tileRecord(this.grid,idx),'#f4cd77',true);
        c.beginPath();c.ellipse(xy.x,xy.y+1,20,7,0,0,TAU);c.fillStyle='rgba(124,54,26,.53)';c.fill();c.lineWidth=1.7;c.strokeStyle='#f7cd80';c.stroke();
      }
      if(illustrated)drawCity(c,this.art.cities,pin.sprite,xy.x,xy.y+3,ah);
      else if(townSeal&&mode!=='labels')this.nameSeal(c,p,pin,xy.x,xy.y+3,ah);
      else if(mode!=='labels'||p.type!=='cities')this.symbol(c,pin,xy.x,xy.y-ah/2+3,Math.max(18,ah),p.type==='cities'?'square':'round');
      const badge=this.badge(label,sel,rect.w,rect.h);
      c.drawImage(badge,rect.x-4,rect.y-4,badge.width/2,badge.height/2);
      const half=Math.max(10,ah*.38);
      this.hits.push({p,...rect},{p,x:xy.x-half,y:xy.y-ah+3,w:2*half,h:ah+1});
    }
  }
  drawCityLabels(ctx,occupied){
    const radius=this.cityHexes.radius*this.scale;
    if(radius<12)return;
    const cells=this.cityHexes.cells(this.cityFocus);
    ctx.save();ctx.font='600 12px Georgia,serif';ctx.textAlign='center';ctx.textBaseline='middle';
    for(const cell of cells){
      const core=cell.index===0;
      if(!core&&(cell.index!==this.cityCell||this.citySiteView))continue;
      const place=core?this.cityFocus:this.featureForHex(cell);
      if(!place)continue;
      const name=displayName(place),label=name.length>27?name.slice(0,25)+'…':name;
      const point=this.screen(cell.x,cell.y),width=ctx.measureText(label).width+12;
      const y=point.y+radius*.55,box={x:point.x-width/2,y:y-8,w:width,h:16};
      if(box.x>this.w||box.x+width<0||y<-8||y>this.h+8||occupied.overlaps(box,4))continue;
      occupied.add(box);
      ctx.fillStyle=core?'#274241':'#efe3c9ed';ctx.strokeStyle=core?'#ddbf81':'#9f8963';
      ctx.lineWidth=1;ctx.beginPath();banner(ctx,box.x,box.y,box.w,box.h);ctx.fill();ctx.stroke();
      ctx.fillStyle=core?'#ffe8b5':'#403b2f';ctx.fillText(label,point.x,y+.4);
    }
    ctx.restore();
  }
  nameSeal(ctx,place,pin,x,bottom,height){
    const legend=[...(place.zh||place.name).trim()].slice(0,2).join(''),key=pin.color+legend;
    if(!this.nameSeals.has(key)){
      const canvas=surface(66,52),c=canvas.getContext('2d');
      c.fillStyle=pin.color;c.strokeStyle='#f3e3bd';c.lineWidth=2;
      c.beginPath();c.roundRect(2,2,62,47,7);c.fill();c.stroke();
      c.lineWidth=1;c.strokeRect(6,6,54,39);
      c.font='600 21px "Noto Serif CJK SC",serif';c.textAlign='center';c.textBaseline='middle';c.fillStyle='#fff4d8';c.fillText(legend,33,26,49);
      if(this.nameSeals.size>=300){const first=this.nameSeals.keys().next().value;this.nameSeals.get(first).close?.();this.nameSeals.delete(first);}
      this.nameSeals.set(key,canvas.transferToImageBitmap?.()??canvas);
    }
    const width=height*66/52;ctx.drawImage(this.nameSeals.get(key),x-width/2,bottom-height,width,height);
  }
  symbol(ctx,pin,x,y,size,shape){
    const key=[pin.glyph,pin.color,size,shape].join('/');
    if(!this.pinImages.has(key)){
      const edge=size+3,canvas=surface(edge*2,edge*2),painter=canvas.getContext('2d');
      painter.scale(2,2);drawSymbol(painter,pin,edge/2,edge/2,size,shape);
      this.pinImages.set(key,canvas.transferToImageBitmap?.()??canvas);
    }
    const mark=this.pinImages.get(key),edge=mark.width/2;
    ctx.drawImage(mark,x-edge/2,y-edge/2,edge,edge);
  }
  setPlaceStyle(key,style){
    if(style) this.pinOverrides[key]=style;else delete this.pinOverrides[key];
    try{localStorage.setItem('shanhe-pin-overrides',JSON.stringify(this.pinOverrides));}catch{}
    this.request();
  }
  railArea(){
    return this.w<=900?{l:26,r:this.w-30,t:70,b:this.h*.53}:
      {l:Math.min(255,this.w*.21),r:this.w-330,t:60,b:this.h-72};
  }
  framePlaces(places,animate=true,minSpan=1,padding=0){
    const points=places.map(p=>this.project(p.lon,p.lat)),xx=points.map(p=>p.x),yy=points.map(p=>p.y);
    const left=Math.min(...xx),right=Math.max(...xx),top=Math.min(...yy),bottom=Math.max(...yy),a=this.railArea();
    const zoom=clamp(Math.min((a.r-a.l-padding)/Math.max(right-left,minSpan),(a.b-a.t-padding)/Math.max(bottom-top,minSpan))/this.base,this.minZoom(),this.maxZoom());
    const scale=zoom*this.base;
    this.moveCamera({x:(left+right)/2-(a.l+a.r-this.w)/(2*scale),y:(top+bottom)/2-(a.t+a.b-this.h)/(2*scale)},zoom,animate);
  }
  revealRailStop(place){
    const a=this.railArea(),g=this.project(place.lon,place.lat);
    const visible=p=>p.x>=a.l&&p.x<=a.r&&p.y>=a.t&&p.y<=a.b;
    if(this.flight){
      const {target,zoom}=this.flight,scale=zoom*this.base;
      if(visible({x:(g.x-target.x)*scale+this.w/2,y:(g.y-target.y)*scale+this.h/2}))return;
      this.flight=null;this.request();
    }
    if(visible(this.screen(g.x,g.y)))return;
    this.moveCamera({x:g.x-(a.l+a.r-this.w)/(2*this.scale),y:g.y-(a.t+a.b-this.h)/(2*this.scale)},this.zoom);
  }
  position(p){const rect=this.canvas.getBoundingClientRect();return {x:p.clientX-rect.left,y:p.clientY-rect.top};}
  clipCityLand(c){
    const origin=this.screen(0,0);
    c.translate(origin.x,origin.y);c.scale(this.scale,this.scale);
    c.clip(this.focusPath,'evenodd');c.clip(this.dryLand,'evenodd');
    c.setTransform(this.dpr,0,0,this.dpr,0,0);
  }
  groundAt(x,y){
    const world=this.fromScreen(x,y),position=this.inverse(world.x,world.y);
    if(!this.inCountry(position.lon,position.lat))return null;
    if(this.lens==='density'){
      const pt=this.fromScreen(x,y),geo=this.inverse(pt.x,pt.y),fine=this.analysis.density;
      const value=fine.record(fine.index(geo.lon,geo.lat));if(value)return value;
    }
    const idx=this.cellAt(x,y);
    if(idx<0)return null;
    const tile=tileRecord(this.grid,idx);
    tile.province=this.provinces.owners.get(idx);
    return tile;
  }
  hit(x,y){
    for(let i=this.hits.length-1;i>=0;i--){const b=this.hits[i];if(x>=b.x&&x<=b.x+b.w&&y>=b.y&&y<=b.y+b.h)return b.p;}
    const hex=cityHexHit(this.cityHits,x,y);
    if(hex){
      const cursor=this.fromScreen(x,y);
      if(this.pickContext.isPointInPath(this.focusPath,cursor.x,cursor.y,'evenodd')&&this.pickContext.isPointInPath(this.dryLand,cursor.x,cursor.y,'evenodd')){
        if(hex.miniature)return {...hex.city,footprintIndex:hex.cell.index};
        return {...this.inverse(hex.cell.x,hex.cell.y),type:'cityhex',index:hex.cell.index,key:hex.city.key+'/'+hex.cell.index,name:hex.city.name+' · Hex '+(hex.cell.index+1)};
      }
    }
    return this.cityFocus?null:this.groundAt(x,y);
  }
  get cityCover(){return this.cityFocus?(this.cityCovers.get(this.cityFocus.id)||this.data.nationalCover):null;}
  frameCitySite(id,animate=true){
    const sites=this.citySites.get(this.cityFocus.id);
    if(id==='list'){this.focusCity(this.cityFocus,animate);return;}
    if(id==='all'){this.framePlaces([this.cityFocus,...sites],animate,.18,42);return;}
    const site=sites.find(p=>p.id===id);if(!site)return;
    const point=this.project(site.lon,site.lat),a=this.railArea();
    const zoom=clamp((this.w<720?1250:2150)/this.base,this.minZoom(),this.maxZoom()),scale=this.base*zoom;
    this.moveCamera({x:point.x-(a.l+a.r-this.w)/(2*scale),y:point.y-(a.t+a.b-this.h)/(2*scale)},zoom,animate);
  }
  featureForHex(cell){
    const sites=this.districtSites?.get(cell.q+','+cell.r);
    return sites?.find(p=>this.flags.hubs||!['airport','port','harbor','wharf'].includes(p.kind));
  }
  focusCity(city,animate=true){
    if(this.cityFocus!==city)this.districtSites=this.cityHexes.indexSites(this.citySites.get(city.id),this.project.bind(this));
    this.cityFocus=city;
    const cells=this.cityHexes.cells(city),radius=this.cityHexes.radius;
    const target=cells[this.cityCell]||cells[0],mobile=this.w<=720;
    const radiusPx=mobile?Math.min(39,this.w*.093):Math.min(58,Math.max(40,this.h*.066));
    const zoom=clamp(radiusPx/(radius*this.base),1,this.maxZoom());
    const scale=zoom*this.base;
    this.moveCamera({x:target.x+(mobile?0:22)/scale,y:target.y+(mobile?this.h*.17:0)/scale},zoom,animate);
  }
  maxZoom(){if(this.cityFocus)return 220;return this.lens==='density'?12:4.5;}
  setZoom(value,anchor={x:this.w/2,y:this.h/2},animate=false){
    const before=this.fromScreen(anchor.x,anchor.y);
    const zoom=clamp(value,this.minZoom(),this.maxZoom()),scale=this.base*zoom;
    this.moveCamera({x:before.x-(anchor.x-this.w/2)/scale,y:before.y-(anchor.y-this.h/2)/scale},zoom,animate);
  }
  zoomBy(factor,anchor){this.setZoom((this.flight?.zoom??this.zoom)*factor,anchor,true);}
  minZoom(){return Math.min(1,Math.max(.31,Math.min(this.w/(55*this.base),this.h/(39*this.base))));}
  reset(animate=true){this.moveCamera(this.w<650?this.project(108,35):this.homeCenter,1,animate);}
  cameraParam(){
    const point=this.flight?.target??this.center,{lon,lat}=this.inverse(point.x,point.y);
    return [lon.toFixed(4),lat.toFixed(4),(this.flight?.zoom??this.zoom).toFixed(3)].join(',');
  }
  restoreCamera(value){
    if(!value)return;
    const parts=value.split(',');
    if(parts.length!==3||parts.some(part=>!part.trim()))return;
    const [lon,lat,zoom]=parts.map(Number),[west,south,east,north]=this.grid.bounds;
    if(![lon,lat,zoom].every(Number.isFinite)||lon<west||lon>east||lat<south||lat>north||zoom<=0)return;
    this.moveCamera(this.project(lon,lat),zoom,false);
  }
  locate(place,animate=true){
    const point=this.project(place.lon,place.lat),world=this.worldSize();
    const edgeX=Math.max(1,Math.min(point.x,world.w-point.x)),edgeY=Math.max(1,Math.min(point.y,world.h-point.y));
    const targetZoom=place.type==='sample'&&this.lens==='density'?7:1.7;
    const zoom=Math.min(this.maxZoom(),Math.max(this.zoom,targetZoom,this.w/(2*this.base*edgeX),this.h/(2*this.base*edgeY)));
    if(this.w<650)point.y+=this.h*.13/(this.base*zoom);
    this.moveCamera(point,zoom,animate);
  }
  controls(){
    const el=this.canvas;
    el.addEventListener('wheel',e=>{e.preventDefault();this.setZoom(this.zoom*Math.exp(-clamp(e.deltaY,-150,150)*.0025),this.position(e));},{passive:false});
    el.addEventListener('dblclick',e=>this.zoomBy(1.45,this.position(e)));
    el.addEventListener('pointerdown',e=>{
      if(e.button!==0)return;this.flight=null;this.clearThemeFade();this.request();
      const p=this.position(e);el.setPointerCapture(e.pointerId);this.pointers.set(e.pointerId,p);this.dragStart=p;this.moved=this.pointers.size>1;
      this.hooks.hover(null);el.classList.add('panning');
    });
    el.addEventListener('pointermove',e=>{
      const p=this.position(e),prev=this.pointers.get(e.pointerId);
      if(!prev){
        const target=this.hit(p.x,p.y);el.style.cursor=target&&target.type!=='tile'?'pointer':'grab';
        const changed=target?.key!==this.hover?.key;this.hover=target;this.hooks.hover(target,p);if(changed)this.request();return;
      }
      const old=[...this.pointers.values()];this.pointers.set(e.pointerId,p);
      if(this.pointers.size===2){
        const [a,b]=[...this.pointers.values()],dist=Math.hypot(a.x-b.x,a.y-b.y),oldD=Math.hypot(old[0].x-old[1].x,old[0].y-old[1].y);
        if(oldD>0)this.setZoom(this.zoom*dist/oldD,{x:(a.x+b.x)/2,y:(a.y+b.y)/2});this.moved=true;
      }else{
        if(Math.hypot(p.x-this.dragStart.x,p.y-this.dragStart.y)>4)this.moved=true;
        if(this.moved){this.center.x-=(p.x-prev.x)/this.scale;this.center.y-=(p.y-prev.y)/this.scale;this.bound();}
      }
      this.hover=null;this.request();
    });
    const end=(e,cancelled)=>{
      if(!this.pointers.has(e.pointerId))return;
      const p=this.position(e);this.pointers.delete(e.pointerId);
      if(!this.moved&&!cancelled){const target=this.hit(p.x,p.y);if(target)this.hooks.select(target);}
      if(this.pointers.size===0)el.classList.remove('panning');
    };
    el.addEventListener('pointerup',e=>end(e,false));el.addEventListener('pointercancel',e=>end(e,true));
    el.addEventListener('pointerleave',()=>{this.hover=null;this.hooks.hover(null);this.request();});
    el.addEventListener('keydown',e=>{
      if(['+','=','-','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','Enter'].includes(e.key))e.preventDefault();else return;
      if(e.key==='+'||e.key==='=')this.zoomBy(1.25);
      else if(e.key==='-')this.zoomBy(1/1.25);
      else if(e.key==='Home')this.hooks.home();
      else if(e.key==='Enter'){const ground=this.hit(this.w/2,this.h/2);if(ground)this.hooks.select(ground);}
      else{this.flight=null;this.clearThemeFade();const p={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];this.center.x+=p[0]*70/this.scale;this.center.y+=p[1]*70/this.scale;this.bound();this.request();}
    });
  }
}

export function drawCompass(canvas){
  const c=canvas.getContext('2d'),r=16;
  canvas.width=144;canvas.height=144;c.scale(2,2);c.translate(36,36);
  const metal=c.createLinearGradient(-22,-27,22,27);
  metal.addColorStop(0,'#fff0ba');metal.addColorStop(.32,'#ad8650');metal.addColorStop(.65,'#795e39');metal.addColorStop(1,'#e4c88a');
  c.beginPath();c.arc(0,0,31,0,TAU);c.fillStyle=metal;c.fill();c.strokeStyle='#675237';c.lineWidth=1;c.stroke();
  c.beginPath();c.arc(0,0,28.6,0,TAU);c.fillStyle='#19343b';c.fill();
  c.strokeStyle='#bb9d64';c.lineWidth=.7;
  for(let i=0;i<32;i++){
    c.save();c.rotate(i*TAU/32);c.beginPath();c.moveTo(0,-27);c.lineTo(0,i%4?-25.6:-23.2);c.stroke();c.restore();
  }
  c.translate(0,3);
  c.beginPath();c.arc(0,0,12.4,0,TAU);c.stroke();
  for(let i=0;i<8;i++){
    c.save();c.rotate(i*Math.PI/4);
    const len=i%2?12.5:r*(i===0?1.12:1);const w=i%2?2.4:3.6;
    c.beginPath();c.moveTo(0,-len);c.lineTo(-w,0);c.lineTo(0,3);c.closePath();c.fillStyle=i===0?'#cd7050':'#81938a';c.fill();c.stroke();
    c.beginPath();c.moveTo(0,-len);c.lineTo(w,0);c.lineTo(0,3);c.closePath();c.fillStyle='#f4dca1';c.fill();c.stroke();c.restore();
  }
  c.beginPath();c.arc(0,0,2.6,0,TAU);c.fillStyle='#a95636';c.fill();
  c.font='bold 8px Georgia,serif';c.textAlign='center';c.fillStyle='#fae4ac';c.fillText('N',0,-19);
}
