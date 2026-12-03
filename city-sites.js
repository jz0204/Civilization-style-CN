import {coords,escapeHTML as esc} from './atlas-data.js';

export const siteKinds={
  airport:{label:'Airport',glyph:'plane',color:'#36596c'},
  port:{label:'Port',glyph:'anchor',color:'#316c72'},
  rail:{label:'Railway station',glyph:'train',color:'#855637'},
  park:{label:'Public park',glyph:'tree',color:'#476d49'},
  garden:{label:'Garden',glyph:'pagoda',color:'#577344'},
  museum:{label:'Museum',glyph:'museum',color:'#815369'},
  university:{label:'University',glyph:'cap',color:'#715884'},
  harbor:{label:'Harbor',glyph:'anchor',color:'#39727b',art:'port'},
  temple:{label:'Temple',glyph:'pagoda',color:'#90663f',art:'garden'},
  monastery:{label:'Monastery',glyph:'pagoda',color:'#87644b',art:'garden'},
  heritage:{label:'World Heritage',glyph:'museum',color:'#916748',art:'museum'},
  college:{label:'College',glyph:'cap',color:'#725b7a',art:'university'},
  lake:{label:'Lake',glyph:'water',color:'#507e88',art:'water'},
  spring:{label:'Spring',glyph:'water',color:'#527d77',art:'water'},
  peak:{label:'Mountain peak',glyph:'mountain',color:'#6f7769'},
  mountain:{label:'Mountain',glyph:'mountain',color:'#6a775d',art:'peak'},
  pass:{label:'Mountain pass',glyph:'mountain',color:'#8a765b',art:'peak'},
  reservoir:{label:'Reservoir',glyph:'water',color:'#467b88',art:'water'},
  bridge:{label:'Bridge',glyph:'bridge',color:'#99734f'},
  pagoda:{label:'Pagoda',glyph:'pagoda',color:'#9c6345',art:'garden'},
  historic:{label:'Historic site',glyph:'gate',color:'#81614b',art:'garden'},
  ruins:{label:'Ruins',glyph:'fort',color:'#786b5c',art:'ruins'},
  monument:{label:'Monument',glyph:'tower',color:'#8b7457',art:'ruins'},
  reserve:{label:'Nature reserve',glyph:'tree',color:'#527452',art:'park'},
  wharf:{label:'Wharf',glyph:'anchor',color:'#47787c',art:'port'},
  finance:{label:'Financial district',glyph:'tower',color:'#866538'}
};

function distanceKm(a,b){
  const rad=Math.PI/180,sin=Math.sin;
  const h=sin((a.lat-b.lat)*rad/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*sin((a.lon-b.lon)*rad/2)**2;
  return 12742.0176*Math.asin(Math.sqrt(Math.min(1,h)));
}
function distanceLabel(n){return (n<1?Math.round(n*1000)+' m':Math.round(n)+' km');}
export function siteDirectory(sites,selection,city,localKm){
  const site=sites.find(item=>item.id===selection);
  if(site){
    const kind=siteKinds[site.kind];
    const links=(site.connections||[]).filter(connection=>sites.some(p=>p.id===connection.site)).map(connection=>{
      const destination=sites.find(p=>p.id===connection.site);
      return '<div class="site-connection"><b>'+esc(connection.service)+'</b><small>'+esc(connection.terminals)+
        ' · <a href="'+esc(connection.source)+'" target="_blank" rel="noopener">Line reference ↗</a></small>'+
        '<button type="button" data-city-site="'+esc(destination.id)+'">Locate '+esc(destination.short)+' →</button></div>';
    }).join('');
    const rail=site.corridor?'<button class="site-back" type="button" data-rail-hub="'+esc(site.id)+'">Explore rail corridors →</button>':'';
    return '<button type="button" class="site-back" data-city-site="list">‹ All city sites</button>'+
      '<div class="site-description" aria-live="polite"><small>'+esc(kind.label)+'</small><h3>'+esc(site.name)+'</h3>'+
      (site.zh?'<span lang="zh">'+esc(site.zh)+'</span>':'')+(site.note?'<p>'+esc(site.note)+'</p>':'')+
      '<p>'+distanceLabel(distanceKm(city,site))+' from the '+esc(city.name)+' city point</p><footer>'+esc(coords(site.lat,site.lon))+
      ' · <a href="'+esc(site.source)+'" target="_blank" rel="noopener">Source record ↗</a></footer>'+links+rail+'</div>';
  }
  const entries=sites.map(item=>({item,distance:distanceKm(city,item)})).sort((a,b)=>a.distance-b.distance);
  const section=(items,title)=>!items.length?'':'<h4>'+title+'</h4>'+items.map(({item,distance})=>{
    const kind=siteKinds[item.kind];
    return '<button type="button" data-city-site="'+esc(item.id)+'"><i style="background:'+kind.color+'"></i><strong>'+
      esc(item.short)+'</strong><small>'+esc(kind.label)+' · '+distanceLabel(distance)+'</small></button>';
  }).join('');
  const near=entries.filter(e=>e.distance<=localKm),regional=entries.filter(e=>e.distance>localKm);
  const message=near.length?'':'<p class="site-range">No cataloged sites within '+localKm+' km.</p>';
  const extentButton=selection==='all'?'<button class="site-back" data-city-site="list">View city hexes</button>':'<button class="site-back" data-city-site="all">Show all sites on map →</button>';
  return '<h3>City sites <small>'+sites.length+'</small></h3>'+extentButton+message+'<div class="city-site-list">'+
    section(near,'Within '+localKm+' km')+section(regional,'Farther from '+esc(city.name))+'</div>';
}

// Original game miniatures share an isometric base. Their size is independent of site area.
const scenery={
  water:[
    ['#899c6c','M1 24L25 11L49 21L24 34Z'],['#78a7ac','M4 24Q8 17 17 18Q23 11 33 16L45 21Q37 22 33 27Q22 33 14 28Z'],
    ['#c4d7c3','M12 24Q18 21 25 23Q20 24 15 25ZM26 19Q30 18 35 19L31 20Z']
  ],
  peak:[
    ['#999d7b','M1 24L25 11L49 21L24 34Z'],['#9d9e8e','M4 24L17 8L27 25Z'],
    ['#858777','M13 28L29 2L45 23L24 31Z'],['#bcbcaf','M13 28L29 2L25 17L24 31Z'],
    ['#e8e3cf','M22 14L29 2L36 12L31 10L28 13L27 9Z']
  ],
  bridge:[
    ['#759b9a','M1 24L25 12L48 21L24 34Z'],['#756750','M5 22L35 7L45 12V15L40 18V15Q36 14 34 20L29 23V21Q26 18 22 25L17 28V26Q13 24 10 30L5 27Z'],
    ['#d9b88a','M4 22L34 6L46 11L15 28Z'],['#9c785c','M8 21L34 8L42 11L16 25Z']
  ],
  ruins:[
    ['#a9a176','M1 24L25 11L49 21L24 34Z'],['#aa9579','M8 24V17L13 15V18L18 16V12L23 10V18L29 15V9L34 7V15L40 12V20L17 30Z'],
    ['#d1bea0','M8 17L12 14L16 15L13 17ZM18 12L22 9L25 10L22 13ZM29 9L34 6L37 7L34 10Z']
  ],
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
export function miniature(ctx,kind,x,y,width){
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
  const ordered=map.citySiteView==='all'?sites:sites.filter(p=>p.id===map.citySiteView);
  ctx.save();ctx.font='600 12px Georgia,serif';ctx.textBaseline='middle';
  for(const place of ordered){
    if(!map.flags.hubs&&['airport','port','harbor','wharf'].includes(place.kind)&&place.id!==map.citySiteView)continue;
    const {x,y}=map.screenGeo(place);
    if(x<0||x>map.w||y<0||y>map.h)continue;
    const selected=place.id===map.citySiteView,kind=siteKinds[place.kind];
    const illustrated=map.pinMode==='illustrated';
    const r=illustrated?(selected?33:map.citySiteView==='all'?21:24):selected?16:13;
    const labelText=place.short.length>28?place.short.slice(0,26)+'…':place.short;
    const width=ctx.measureText(labelText).width+10;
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
    if(illustrated)miniature(ctx,kind.art||place.kind,cx,cy,2*r);
    else map.symbol(ctx,kind,cx,cy,2*r,place.kind==='airport'||place.kind==='rail'?'square':'round');
    hits.push({p:place,...box},{p:place,x:x-5,y:y-5,w:10,h:10});
    for(const left of [cx+r+2,cx-r-2-width]){
      const label={x:left,y:cy-9,w:width,h:18};
      if(left<0||left+width>map.w||occupied.overlaps(label,1))continue;
      occupied.add(label);ctx.fillStyle=selected?'#244249':'#f4e7cbee';
      ctx.strokeStyle=selected?'#efca7d':'#8c7754';ctx.lineWidth=1;
      ctx.beginPath();ctx.roundRect(left,cy-9,width,18,3);ctx.fill();ctx.stroke();
      ctx.fillStyle=selected?'#ffe6a7':'#373c33';ctx.textAlign='left';ctx.fillText(labelText,left+5,cy);
      hits.push({p:place,...label});break;
    }
  }
  ctx.restore();map.hits.push(...hits.reverse());
}
