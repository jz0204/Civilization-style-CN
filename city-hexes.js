import {miniature as drawSite,siteKinds} from './city-sites.js';
import {readyAsset} from './atlas-data.js';
// Pointy-top axial grid. The generator uses the same projection as the national map.
const ROOT3=Math.sqrt(3);
const stone=['#c4c695','#c3b079','#bd945e','#a9734e'];
function hexagon(ctx,x,y,r){
  ctx.beginPath();
  for(let i=0;i<6;i++){
    const a=(i-.5)*Math.PI/3;
    const px=x+r*Math.cos(a),py=y+r*Math.sin(a);
    if(i)ctx.lineTo(px,py);else ctx.moveTo(px,py);
  }
  ctx.closePath();
}
function face(ctx,points,color){
  ctx.fillStyle=color;ctx.beginPath();ctx.moveTo(...points[0]);
  for(let i=1;i<points.length;i++)ctx.lineTo(...points[i]);
  ctx.closePath();ctx.fill();
}
const roofs=['#6b5042','#665b51','#834e3b','#5e645a'];
const adjacent=[[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]];
function building(ctx,x,y,size,height,variant,tall){
  const h=size*.48;
  face(ctx,[[x-size,y],[x,y+h],[x,y+h-height],[x-size,y-height]],tall?'#a8b2a1':'#d9c69c');
  face(ctx,[[x,y+h],[x+size,y],[x+size,y-height],[x,y+h-height]],tall?'#6e817f':'#a28a69');
  const roofY=y-height;
  if(tall){
    face(ctx,[[x-size,roofY],[x,roofY-h],[x+size,roofY],[x,roofY+h]],'#d2cbb3');
    ctx.strokeStyle='#d8d8bd';ctx.lineWidth=Math.max(.6,size*.10);
    ctx.beginPath();
    for(let z=h;z<height;z+=Math.max(h,2)){
      ctx.moveTo(x-size*.88,roofY+z);ctx.lineTo(x,roofY+z+h*.88);ctx.lineTo(x+size*.88,roofY+z);
    }
    ctx.stroke();
  }else{
    const peak=roofY-size*(.5+variant*.07);
    face(ctx,[[x-size*1.15,roofY],[x,peak],[x+size*1.15,roofY],[x,roofY+h]],roofs[variant]);
    face(ctx,[[x-size*1.15,roofY],[x,peak],[x,roofY+h]],'#8d7056');
  }
}
function axialKey(x,y,radius){
  const row=y/(1.5*radius),col=x/(ROOT3*radius)-row/2,third=-col-row;
  let q=Math.round(col),r=Math.round(row);
  const s=Math.round(third),dq=Math.abs(q-col),dr=Math.abs(r-row),ds=Math.abs(s-third);
  if(dq>dr&&dq>ds)q=-r-s;else if(dr>ds)r=-q-s;
  return q+','+r;
}
export class CityCoverTiles{
  constructor(tiles){
    this.available=new Set(tiles.map(([west,south])=>west+','+south));
    this.cache=new Map();
  }
  image(key,map){
    if(this.cache.has(key))return this.cache.get(key).image;
    const entry={image:null};this.cache.set(key,entry);
    const path='data/city-cover/'+key.replace(',','-')+'.png';
    readyAsset(path).then(url=>new Promise((resolve,reject)=>{
      const img=new Image();img.onload=()=>resolve(img);img.onerror=reject;img.src=url;
    })).then(img=>{entry.image=img;map.request();}).catch(()=>{this.cache.delete(key);});
    return null;
  }
  draw(ctx,map){
    const a=map.fromScreen(0,0),b=map.fromScreen(map.w,map.h);
    const nw=map.inverse(a.x,a.y),se=map.inverse(b.x,b.y),visible=new Set();
    // At national scale the normal atlas basemap remains cheaper and more legible.
    if(se.lon-nw.lon>25)return;
    ctx.save();
    const origin=map.screen(0,0);ctx.translate(origin.x,origin.y);ctx.scale(map.scale,map.scale);
    ctx.clip(map.focusPath,'evenodd');ctx.setTransform(map.dpr,0,0,map.dpr,0,0);
    for(let west=Math.floor(nw.lon/3)*3;west<=se.lon;west+=3){
      for(let south=Math.floor(se.lat/3)*3;south<=nw.lat;south+=3){
        const key=west+','+south;if(!this.available.has(key))continue;
        visible.add(key);const img=this.image(key,map);if(!img)continue;
        const tl=map.screenGeo({lon:west,lat:south+3}),br=map.screenGeo({lon:west+3,lat:south});
        ctx.drawImage(img,tl.x,tl.y,br.x-tl.x,br.y-tl.y);
      }
    }
    ctx.restore();
    for(const [key,entry] of this.cache){
      if(this.cache.size<=20)break;
      if(entry.image&&!visible.has(key))this.cache.delete(key);
    }
  }
}
export class CityHexes{
  constructor(dataset,places=[],project){
    this.radius=dataset.radius;
    this.rows=dataset.cities;
    this.cache=new Map();
    this.placeIndex=new Map();
    for(const p of places){
      const point=project(p.lon,p.lat),key=axialKey(point.x,point.y,this.radius);
      if(!this.placeIndex.has(key))this.placeIndex.set(key,[]);
      this.placeIndex.get(key).push(p);
    }
  }
  indexSites(sites,project){
    const index=new Map(),priority=['airport','heritage','port','rail','temple','museum','university','garden','park'];
    const rank=site=>{const n=priority.indexOf(site.kind);return n<0?priority.length:n;};
    for(const site of [...sites].sort((a,b)=>rank(a)-rank(b))){
      const point=project(site.lon,site.lat),key=axialKey(point.x,point.y,this.radius);
      if(!index.has(key))index.set(key,[]);
      index.get(key).push(site);
    }
    return index;
  }
  places(cell){return this.placeIndex.get(cell.q+','+cell.r)||[];}
  cells(city){
    if(!this.cache.has(city.id)){
      const cells=(this.rows[city.id]||[]).map(([q,r,density],index)=>({
        q,r,density,index,x:ROOT3*this.radius*(q+r/2),y:1.5*this.radius*r
      }));
      const footprint=new Set(cells.map(c=>c.q+','+c.r));
      for(const cell of cells){
        cell.edges=adjacent.flatMap(([dq,dr],i)=>footprint.has((cell.q+dq)+','+(cell.r+dr))?[]:[i]);
      }
      this.cache.set(city.id,cells);
    }
    return this.cache.get(city.id);
  }
  localBase(ctx,map){
    const origin=map.screen(0,0),s=map.scale,r=this.radius;
    ctx.fillStyle=map.cityCover?.bitmap?'#81afb5':'#bccfc9';ctx.fillRect(0,0,map.w,map.h);
    ctx.save();ctx.translate(origin.x,origin.y);ctx.scale(s,s);
    ctx.fillStyle='#dddcc6';ctx.fill(map.contextLand,'evenodd');
    ctx.fillStyle='#dad9bb';ctx.fill(map.focusPath,'evenodd');ctx.clip(map.focusPath,'evenodd');
    if(map.flags.grid&&r*s>=11){
      const low=map.fromScreen(-r*s,-r*s),high=map.fromScreen(map.w+r*s,map.h+r*s);
      ctx.lineWidth=.7/s;ctx.strokeStyle='#b9b99d';
      for(let row=Math.floor(low.y/(1.5*r));row<=Math.ceil(high.y/(1.5*r));row++){
        for(let q=Math.floor(low.x/(ROOT3*r)-row/2);q<=Math.ceil(high.x/(ROOT3*r)-row/2);q++){
          const x=(q+row/2)*ROOT3*r,y=row*1.5*r;
          hexagon(ctx,x,y,r);ctx.fillStyle=(q+2*row)%3===0?'#d2d4b7':'#dedcc3';ctx.fill();ctx.stroke();
        }
      }
    }
    ctx.fillStyle='#a5c3c1';ctx.fill(map.contextLakes,'evenodd');ctx.restore();
    const cover=map.cityCover;
    if(!cover?.bitmap)map.coverTiles.draw(ctx,map);
    if(cover?.bitmap){
      const [west,south,east,north]=cover.bounds;
      const a=map.screenGeo({lon:west,lat:north}),b=map.screenGeo({lon:east,lat:south});
      ctx.drawImage(cover.bitmap,a.x,a.y,b.x-a.x,b.y-a.y);
    }
  }
  draw(ctx,map,city,{miniature=false,selected=-1}={}){
    const cells=this.cells(city);if(!cells.length)return;
    const origin=map.screenGeo(city);
    const radius=miniature?Math.max(map.selected?.key===city.key?6:4,this.radius*map.scale):this.radius*map.scale;
    const magnification=radius/this.radius;
    const core=cells[0];
    const locations=cells.map(cell=>miniature?
      {x:origin.x+(cell.x-core.x)*magnification,y:origin.y+(cell.y-core.y)*magnification}:
      map.screen(cell.x,cell.y));
    ctx.save();
    for(const cell of cells){
      const {x,y}=locations[cell.index];
      if(x<-radius||y<-radius||x>map.w+radius||y>map.h+radius)continue;
      const band=cell.density==null?0:cell.density>=10000?3:cell.density>=3000?2:cell.density>=800?1:0;
      const cover=!miniature&&map.cityCover?.cells[cell.q+','+cell.r];
      hexagon(ctx,x,y,radius);
      ctx.fillStyle=cell.density==null?'#b9b9a9':stone[band];
      let dominant;
      if(cover){
        [dominant]=Object.entries(cover.samples).sort((a,b)=>b[1]-a[1])[0];
        ctx.fillStyle=map.cityCover.classes[dominant][1];
        ctx.globalAlpha=.78;
      }
      ctx.fill();ctx.globalAlpha=1;
      if(!miniature){
        // A light upper bevel and a shaded lower edge make each board tile legible.
        const bevel=ctx.createLinearGradient(x,y-radius,x,y+radius);
        bevel.addColorStop(0,'#fff3c24d');bevel.addColorStop(.48,'#fff3c20a');bevel.addColorStop(1,'#5c492a30');
        ctx.fillStyle=bevel;ctx.fill();
      }
      ctx.strokeStyle=miniature?'#786343':'#726548';ctx.lineWidth=miniature?.55:1.2;ctx.stroke();
      if(dominant==='50'&&radius>=18){
        // Paved blocks are schematic ground art, using the same perspective as the buildings.
        ctx.save();ctx.clip();ctx.translate(x,y);ctx.scale(radius,radius);
        ctx.strokeStyle='#e5cda1';ctx.lineWidth=.047;ctx.beginPath();
        for(const offset of [-.58,.04,.65]){
          ctx.moveTo(-1.1,offset+.53);ctx.lineTo(1.1,offset-.53);
          ctx.moveTo(-1.1,offset-.53);ctx.lineTo(1.1,offset+.53);
        }
        ctx.stroke();ctx.restore();
      }
      const board=!miniature&&(!map.citySiteView||map.citySiteView==='list');
      const district=board&&map.featureForHex(cell);
      const relief=dominant==='10'?map.art.forest:dominant==='40'?map.art.farmland:null;
      if(board&&cell.index===0){
        // The city landmark is drawn above the board in the map's final pass.
      }else if(district&&radius>=11){
        const kind=siteKinds[district.kind];
        if(map.pinMode==='illustrated')drawSite(ctx,kind.art||district.kind,x,y-radius*.04,radius*1.55);
        else if(map.pinMode==='symbols')map.symbol(ctx,kind,x,y,radius*.86,'round');
        else{
          ctx.fillStyle='#3f4538';ctx.textAlign='center';ctx.textBaseline='middle';
          ctx.font='600 12px Georgia,serif';ctx.fillText(kind.label,x,y,radius*1.5);
        }
      }else if(board&&relief&&radius>=11){
        const width=radius*1.48,height=Math.min(radius*1.35,width*relief.height/relief.width);
        ctx.drawImage(relief,x-width/2,y-height*.61,width,height);
      }else if(!miniature&&radius>=11&&cell.density!=null&&band<=1&&(!cover||cover.buildings[0])){
        const width=radius*(band?1.42:1.06),height=width*map.art.town.height/map.art.town.width;
        ctx.drawImage(map.art.town,x-width/2,y-height*.64,width,height);
      }else if(!miniature&&radius>=11&&cell.density!=null&&band>=2){
        const positions=[[.12,-.38],[-.39,-.13],[.39,.13],[-.12,.42]];
        const seed=Math.abs(cell.q*37+cell.r*73),count=band+1;
        for(let n=0;n<positions.length;n++){
          const choice=(n+seed)%4;
          if(choice>=count||(cover&&!cover.buildings[n+1]))continue;
          const [dx,dy]=positions[n],variant=(seed+n*3)%4;
          const tall=(seed+n)%4!==0;
          const size=radius*(.15+(variant%2)*.035);
          const height=radius*(tall?.26+(seed*(n+1)%11)*.026:.12+variant*.024);
          const bx=x+dx*radius,by=y+dy*radius;
          building(ctx,bx-size*.58,by-size*.30,size*.78,height*.63,(variant+1)%4,false);
          building(ctx,bx+size*.45,by+size*.18,size,height,variant,tall);
        }
      }
      if(!miniature&&cell.edges.length){
        ctx.beginPath();
        for(const i of cell.edges){
          const a=(i-.5)*Math.PI/3,b=(i+.5)*Math.PI/3;
          ctx.moveTo(x+radius*Math.cos(a),y+radius*Math.sin(a));
          ctx.lineTo(x+radius*Math.cos(b),y+radius*Math.sin(b));
        }
        ctx.strokeStyle='#705535';ctx.lineWidth=3;ctx.stroke();
        ctx.strokeStyle='#e3c494';ctx.lineWidth=1.1;ctx.stroke();
      }
      map.cityHits.push({city,cell,x,y,radius,miniature});
    }
    if(selected>=0&&locations[selected]){
      const {x,y}=locations[selected];hexagon(ctx,x,y,radius*.94);
      ctx.strokeStyle='#693c22';ctx.lineWidth=4;ctx.stroke();
      ctx.strokeStyle='#ffe09a';ctx.lineWidth=2.2;ctx.stroke();
    }
    ctx.restore();
  }
}
export function cityHexHit(hits,x,y){
  for(let i=hits.length-1;i>=0;i--){
    const hit=hits[i],dx=Math.abs(x-hit.x),dy=Math.abs(y-hit.y);
    if(dx<=ROOT3*hit.radius/2&&dy+dx/ROOT3<=hit.radius)return hit;
  }
  return null;
}
