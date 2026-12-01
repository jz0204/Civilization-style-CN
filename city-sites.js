import {coords,escapeHTML as esc} from './atlas-data.js';

export const siteKinds={
  airport:{label:'Airport',glyph:'plane',color:'#36596c'},
  port:{label:'Container port',glyph:'anchor',color:'#316c72'},
  rail:{label:'Railway station',glyph:'train',color:'#855637'},
  park:{label:'Public park',glyph:'tree',color:'#476d49'},
  garden:{label:'Classical garden',glyph:'pagoda',color:'#577344'},
  museum:{label:'Museum',glyph:'museum',color:'#815369'},
  university:{label:'University',glyph:'cap',color:'#715884'},
  finance:{label:'Financial district',glyph:'tower',color:'#866538'}
};

export function siteDirectory(sites,selection){
  const site=sites.find(item=>item.id===selection);
  if(site){
    const kind=siteKinds[site.kind];
    const links=(site.connections||[]).map(connection=>{
      const destination=sites.find(p=>p.id===connection.site);
      return '<div class="site-connection"><b>'+esc(connection.service)+'</b><small>'+esc(connection.terminals)+
        ' · <a href="'+esc(connection.source)+'" target="_blank" rel="noopener">Line reference ↗</a></small>'+
        '<button type="button" data-city-site="'+esc(destination.id)+'">Locate '+esc(destination.short)+' →</button></div>';
    }).join('');
    const rail=site.kind==='rail'?'<button class="site-back" type="button" data-rail-hub="'+esc(site.id)+'">Explore rail corridors →</button>':'';
    return '<button type="button" class="site-back" data-city-site="all">‹ All city sites</button>'+
      '<div class="site-description" aria-live="polite"><small>'+esc(kind.label)+'</small><h3>'+esc(site.name)+'</h3>'+
      '<span lang="zh">'+esc(site.zh)+'</span><p>'+esc(site.note)+'</p><footer>'+esc(coords(site.lat,site.lon))+
      ' · <a href="'+esc(site.source)+'" target="_blank" rel="noopener">Source record ↗</a></footer>'+links+rail+'</div>';
  }
  return '<h3>City sites <small>'+sites.length+'</small></h3><div class="city-site-list">'+sites.map(item=>{
    const kind=siteKinds[item.kind];
    return '<button type="button" data-city-site="'+esc(item.id)+'"><i style="background:'+kind.color+'"></i><strong>'+
      esc(item.short)+'</strong><small>'+esc(kind.label)+'</small></button>';
  }).join('')+'</div>';
}

// Original game miniatures share an isometric base. Their size is independent of site area.
const scenery={
  airport:[
    ['#929e78','M1 23L29 8L49 18L20 33Z'],['#555e5c','M2 25L35 8L43 12L10 30Z'],
    ['#f1ddba','M6 25L10 23L11 24L7 26ZM14 21L18 19L19 20L15 22ZM23 17L27 15L28 16L24 18Z'],
    ['#9e7851','M27 26V18L38 12L46 16V22L35 28Z'],['#e0c498','M26 18L38 11L47 15L35 22Z'],
    ['#55747a','M36 23L45 18V20L36 25Z'],['#4a6265','M18 21L13 21L14 19L19 17L15 13L18 12L25 15L31 12L33 12L31 15L25 19L25 26L23 27L21 20Z'],
    ['#fbefd2','M16 19L12 17L14 16L19 17L25 13L18 9L20 8L29 11L34 8Q38 6 37 9L31 14L31 21L28 23L27 16L20 20L17 23L16 22Z']
  ],
  port:[
    ['#69979c','M1 24L26 11L49 20L24 34Z'],['#c5ad83','M1 19L21 9L43 18L21 29Z'],
    ['#bc7a54','M5 19L12 15L18 18L11 22Z'],['#5c7373','M15 15L22 12L27 15L21 18Z'],
    ['#30565d','M17 26L35 16L48 17L46 22L26 32L20 31Z'],['#c6986c','M21 26L37 18L44 18L26 28Z'],
    ['#b9634a','M25 23L31 20L35 22L29 25Z'],['#debc77','M32 20L37 17L41 19L36 22Z'],
    ['#bc8850','M8 21V6L12 4L25 7V10L13 8V19L11 20V8L10 9V20ZM17 18V4L21 2L37 5V8L22 6V16L20 17V6L19 7V17Z'],
    ['#715644','M35 7H36V13H35ZM23 9H24V14H23Z']
  ],
  rail:[
    ['#a19a7b','M1 23L29 9L49 18L21 33Z'],['#706757','M3 24L31 10L33 11L5 25ZM10 29L38 15L40 16L12 30Z'],
    ['#d5ba8d','M6 18L30 6L44 13V18L19 30L6 23Z'],['#618185','M3 17L30 4L45 11L19 24Z'],
    ['#c4d2c6','M8 17L30 6L40 11L19 21Z'],['#eee3c7','M14 25L38 13Q43 12 45 16L19 29Q16 30 14 28Z'],
    ['#885942','M15 27L43 14L44 16L18 29Z']
  ],
  park:[
    ['#97ab75','M1 24L25 10L49 21L24 34Z'],['#daca95','M6 24Q24 24 23 16L28 14Q33 24 11 28Z'],
    ['#388179','M25 26Q31 18 42 20Q42 25 32 28Z'],['#624f38','M9 23V15H11V23ZM18 18V11H20V18ZM29 17V8H31V17Z'],
    ['#53734b','M4 18Q3 14 7 12Q7 6 12 7Q18 9 16 14Q18 19 11 19ZM13 13Q12 8 16 7Q16 2 21 3Q27 5 25 10Q26 15 19 15ZM23 12Q22 7 26 5Q28 0 32 2Q38 4 36 9Q36 14 29 14Z']
  ],
  garden:[
    ['#8fa47a','M1 24L25 11L49 22L24 34Z'],['#77a6a1','M2 24Q16 17 28 24Q28 28 12 28Z'],
    ['#d6bd87','M16 26L34 17L41 20L23 30Z'],['#995d45','M23 23V15H25V23ZM34 20V12H36V20ZM29 25V17H31V25Z'],
    ['#4c6b60','M14 16Q24 13 28 6Q34 12 45 12L40 16L28 20Z'],['#b69761','M26 8L28 3L30 7Z']
  ],
  museum:[
    ['#b4aa91','M1 24L26 11L48 21L25 33Z'],['#9a8272','M6 18L27 10L42 16V25L24 30L6 24Z'],
    ['#e2cbb0','M6 18L24 23V29L6 23Z'],['#a6aaa0','M7 19Q3 8 22 6Q39 3 43 13Q42 20 25 23Z'],
    ['#d9cfb7','M8 15Q10 4 27 5Q39 5 41 12Q33 17 20 18Z'],['#706d62','M15 24V21L18 22V25ZM20 26V23L23 24V27Z']
  ],
  university:[
    ['#95a17a','M1 24L25 11L48 21L24 33Z'],['#b08a6b','M5 21V14L18 9L27 14V20L14 25ZM26 21V14L35 10L43 14V20L34 25Z'],
    ['#776354','M2 15L15 6L28 11L17 17ZM24 14L34 7L46 12L35 17Z'],
    ['#c2a07d','M16 24V13L24 9L32 13V22L24 27Z'],['#815948','M14 13L23 5L34 11L24 16Z'],
    ['#645a4e','M22 25V19L26 17V23Z']
  ],
  finance:[
    ['#b0aa90','M1 24L25 11L48 21L24 33Z'],['#647e82','M9 23V9L15 6L20 8V23L14 27Z'],
    ['#b9c8bc','M9 9L15 6V24L14 27L9 24Z'],['#5f7b80','M21 26V5L27 2L32 5V23L25 29Z'],
    ['#b7c6b9','M21 5L27 2V25L25 29L21 26Z'],['#728784','M34 22V12L38 9L43 12V21L38 25Z']
  ]
};
const miniatureCache=new Map();
function miniature(ctx,kind,x,y,width){
  if(!miniatureCache.has(kind)){
    const tile=document.createElement('canvas');tile.width=100;tile.height=72;
    const paint=tile.getContext('2d');paint.scale(2,2);paint.lineJoin='round';paint.lineWidth=.55;
    for(const [color,shape] of scenery[kind]){
      const path=new Path2D(shape);paint.fillStyle=color;paint.fill(path);paint.strokeStyle='#5d5748';paint.stroke(path);
    }
    miniatureCache.set(kind,tile);
  }
  ctx.drawImage(miniatureCache.get(kind),x-width/2,y-width*.36,width,width*.72);
}
// Labels can move around a point at wider zooms. A leader ends at its geographic coordinate.
export function drawCitySites(ctx,map,occupied){
  const sites=map.citySites.get(map.cityFocus.id);
  if(!sites)return;
  const hits=[];
  const ordered=sites.filter(p=>p.id===map.citySiteView).concat(sites.filter(p=>p.id!==map.citySiteView));
  ctx.save();ctx.font='600 12px Georgia,serif';ctx.textBaseline='middle';
  for(const place of ordered){
    const {x,y}=map.screenGeo(place);
    if(x<0||x>map.w||y<0||y>map.h)continue;
    const selected=place.id===map.citySiteView,kind=siteKinds[place.kind];
    const illustrated=map.pinMode==='illustrated';
    const r=illustrated?(selected?33:map.citySiteView==='all'?21:24):selected?16:13;
    const width=ctx.measureText(place.short).width+10;
    const offsets=[[0,-r],[0,r+3],[-r*1.5,-r],[r*1.5,r],[0,-2.4*r],[-2*r,r],[2*r,-2*r]];
    let anchor;
    for(const [dx,dy] of offsets){
      const cx=x+dx,cy=y+dy;
      const box={x:cx-r,y:cy-r*.76,w:r*2,h:r*1.52};
      if(!occupied.overlaps(box,1)){anchor={cx,cy,box};break;}
    }
    if(!anchor)continue;
    const {cx,cy,box}=anchor;occupied.add(box);
    ctx.strokeStyle='#544b38';ctx.lineWidth=1.4;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(cx,cy);ctx.stroke();
    ctx.fillStyle='#fff2bc';ctx.beginPath();ctx.arc(x,y,2.2,0,2*Math.PI);ctx.fill();ctx.stroke();
    if(selected){ctx.beginPath();ctx.ellipse(cx,cy+r*.35,r,r*.40,0,0,2*Math.PI);ctx.fillStyle='#f9da80';ctx.fill();ctx.stroke();}
    if(illustrated)miniature(ctx,place.kind,cx,cy,2*r);
    else map.symbol(ctx,kind,cx,cy,2*r,place.kind==='airport'||place.kind==='rail'?'square':'round');
    hits.push({p:place,...box},{p:place,x:x-5,y:y-5,w:10,h:10});
    for(const left of [cx+r+2,cx-r-2-width]){
      const label={x:left,y:cy-9,w:width,h:18};
      if(left<0||left+width>map.w||occupied.overlaps(label,1))continue;
      occupied.add(label);ctx.fillStyle=selected?'#244249':'#f4e7cbee';
      ctx.strokeStyle=selected?'#efca7d':'#8c7754';ctx.lineWidth=1;
      ctx.beginPath();ctx.roundRect(left,cy-9,width,18,3);ctx.fill();ctx.stroke();
      ctx.fillStyle=selected?'#ffe6a7':'#373c33';ctx.textAlign='left';ctx.fillText(place.short,left+5,cy);
      hits.push({p:place,...label});break;
    }
  }
  ctx.restore();map.hits.push(...hits.reverse());
}
