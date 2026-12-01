import {displayName,escapeHTML as esc} from './atlas-data.js';
import {icon} from './icons.js';

const landmarkPins={
  '1816670':[0,'Temple of Heaven','pagoda'], '1796236':[1,'Oriental Pearl Tower','tower'],
  '1790630':[2,'Bell Tower','gate'], '1815286':[3,'Anshun Bridge','bridge'],
  '1280737':[4,'Potala Palace','fort'], '1809858':[5,'Canton Tower','tower'],
  '1791247':[6,'Yellow Crane Tower','pagoda'], '1814906':[7,'Hongyadong riverfront','village'],
  '1808926':[8,'Leifeng Pagoda','pagoda'], '1799962':[9,'Zhonghua Gate','gate'],
  '2037013':[10,'Saint Sophia Cathedral','dome'], '1529102':[11,'Grand Bazaar minaret','minaret'],
  '1792947':[16,'Tianjin Eye','wheel'], '1784658':[17,'Erqi Memorial Tower','tower'],
  '1804430':[18,'Zhongshan Bridge','bridge'], '1804651':[19,'Golden Horse Arch','gate'],
  '2034937':[20,'Dazheng Hall','pagoda'], '1805753':[21,'Baotu Spring','water'],
  '2038180':[22,'Jixi Building','gate'], '2036892':[23,'Dazhao Temple','fort'],
  '1786657':[24,'Chengtian Temple Pagoda','pagoda'], '1808722':[25,'Lord Bao Memorial Temple','gate'],
  '1815577':[26,'Du Fu River Pavilion','pagoda'], '1809461':[27,'Jiaxiu Tower','bridge'],
  '1799869':[28,'Guangxi Culture and Arts Center','dome'], '1810821':[29,'White Pagoda','pagoda'],
  '1788852':[30,'Kumbum Monastery','fort'], '1795565':[31,'Ping An Finance Centre','tower']
};
const regions=[
  [12,'Canal-town motif','bridge','#39746e'],[13,'Courtyard motif','gate','#825f48'],
  [14,'Hillside village motif','village','#5b7350'],[15,'Oasis-town motif','fort','#94683b']
];
const regionOf=new Map();
for(const [provinces,index] of [
  [['Jiangsu','Zhejiang','Shanghai','Anhui','Jiangxi','Fujian','Guangdong'],0],
  [['Sichuan','Guizhou','Yunnan','Guangxi','Chongqing','Hunan','Tibet','Hainan'],2],
  [['Xinjiang','Gansu','Ningxia','Qinghai','Inner Mongolia'],3]
])for(const name of provinces)regionOf.set(name,index);

const fuels={
  Coal:['coal','#625851'], Gas:['flame','#9b654e'], Geothermal:['steam','#a45139'], Hydro:['water','#3d7580'],
  Nuclear:['atom','#76617f'], Oil:['drop','#65594f'], Solar:['sun','#ad7b2c'], Wind:['wind','#557f73']
};
const shades={East:'#477d70',West:'#8b6854',South:'#9a513f',North:'#54677d',Center:'#a87d32'};
const segments={
 plane:'M3 14L10 12L16 4Q18 2 19 4L16 12L21 16L20 18L14 15L10 19L10 21L8 21L7 18L4 17Z',
 anchor:'M10 6A2 2 0 1 0 14 6A2 2 0 1 0 10 6M12 8V20M6 11H18M3 13Q4 19 12 21Q20 18 21 13M3 13L6 15M21 13L18 15',
 tree:'M12 3L6 10H9L4 16H10V21H14V16H20L15 10H18Z',
 museum:'M3 9L12 4L21 9ZM5 19H19M3 21H21M7 11V17M12 11V17M17 11V17',
 cap:'M2 9L12 4L22 9L12 14ZM6 12V16Q12 21 18 16V12M21 10V17',
 wheel:'M4 10A8 8 0 1 0 20 10A8 8 0 1 0 4 10M7 22L12 10L17 22M12 2V10L19 6M5 6L12 10L5 14M12 10L19 14',
 pagoda:'M4 10Q8 10 12 5Q16 10 20 10L17 12H7ZM5 16Q9 16 12 12Q15 16 19 16M8 18H16M12 3V5',
 tower:'M8 20L11 14M16 20L13 14M12 3V8M12 12V15M9 10A3 3 0 1 0 15 10A3 3 0 1 0 9 10',
 bridge:'M3 15Q12 4 21 15M3 14V19M21 14V19M5 18Q12 10 19 18M6 12V15M18 12V15',
 gate:'M4 19V10H20V19M3 10L7 7H17L21 10M9 19V16Q12 11 15 16V19M5 19H9M15 19H19',
 fort:'M4 19V8H7V11H10V7H14V11H17V8H20V19ZM10 19V15Q12 12 14 15V19',
 village:'M3 13L8 8L13 13M5 12V18H11V12M11 10L16 6L21 11M15 12V17H19V11',
 dome:'M6 18H18M7 15H17V12H7ZM7 12Q7 8 12 5Q17 8 17 12M12 3V6',
 minaret:'M6 19H18M10 18L10 9H14V18M9 9L12 4L15 9ZM17 18V14H20V18',
 mountain:'M3 19L10 6L14 13L17 9L22 19ZM8 10L10 12L12 10',
 mixed:'M2 17L8 8L12 14M11 17H21M14 15V11H19V15M12 11L16 7L21 11',
 cave:'M3 18Q4 5 12 5T21 18ZM8 18Q8 10 12 10T16 18', burial:'M3 18Q12 7 21 18ZM7 18V20M17 18V20',
 coal:'M3 16L7 10L13 8L19 12L21 17L16 20L6 19ZM7 11L10 16L16 13L19 12',
 flame:'M12 3Q15 8 13 11L17 7Q23 17 15 20Q6 23 5 15Q5 11 9 8Q8 12 11 12Z',
 drop:'M12 3Q5 12 5 15A7 7 0 0 0 19 15Q19 12 12 3ZM8 15Q8 18 11 18',
 steam:'M4 19Q12 16 20 19M6 14Q10 11 7 7M12 15Q16 10 12 4M17 14Q21 10 18 7',
 water:'M3 9Q6 6 9 9T15 9T21 9M3 14Q6 11 9 14T15 14T21 14M4 19Q7 16 10 19T16 19',
 sun:'M8 12A4 4 0 1 0 16 12A4 4 0 1 0 8 12M12 2V5M12 19V22M2 12H5M19 12H22M5 5L7 7M17 17L19 19M19 5L17 7M7 17L5 19',
 wind:'M12 12V21M12 12L10 3Q14 5 12 12ZM12 12L21 15Q17 17 12 12ZM12 12L5 17Q4 13 12 12Z',
 atom:'M4 12C4 7 20 7 20 12S4 17 4 12ZM8 5C12 2 20 17 16 19S4 8 8 5ZM16 5C20 8 12 22 8 19S12 2 16 5',
 train:'M6 15V6Q12 3 18 6V15Q12 19 6 15ZM7 11H17M8 20L10 17M16 20L14 17M10 14H10.2M14 14H14.2'
};
const cachedPaths=new Map();
const placePins=new WeakMap();
export function pinFor(p){
  if(!placePins.has(p))placePins.set(p,describePin(p));
  return placePins.get(p);
}
function describePin(p){
  if(p.type==='cities'){
    const special=landmarkPins[p.id],region=regions[regionOf.get(p.province)??1];
    return special?{sprite:special[0],label:special[1],glyph:special[2],color:'#874c34',landmark:true}:
      {sprite:region[0],label:region[1],glyph:region[2],color:region[3]};
  }
  if(p.type==='plants'){const [glyph,color]=fuels[p.fuel]||fuels.Coal;return {glyph,color,label:p.fuel+' power'};}
  if(p.type==='mountains')return {glyph:'mountain',color:shades[p.direction],label:p.direction+' · Five Great Mountains'};
  if(p.type==='stations')return {glyph:'train',color:'#396566',label:'Passenger rail station'};
  if(p.category==='Natural')return {glyph:'mountain',color:'#477359',label:'Natural heritage'};
  if(p.category==='Mixed')return {glyph:'mixed',color:'#4d7572',label:'Mixed cultural and natural heritage'};
  const glyph=({'438':'fort','440':'cave','441':'burial','707':'fort','912':'cave','1001':'bridge'})[p.id]||'pagoda';
  return {glyph,color:'#986839',label:'Cultural heritage'};
}
export function drawSymbol(ctx,pin,x,y,size,shape='round'){
  ctx.save();ctx.translate(x,y);ctx.scale(size/24,size/24);
  ctx.beginPath();
  if(shape==='diamond'){ctx.moveTo(0,-12);ctx.lineTo(12,0);ctx.lineTo(0,12);ctx.lineTo(-12,0);ctx.closePath();}
  else if(shape==='square')ctx.roundRect(-11,-11,22,22,4);
  else ctx.arc(0,0,11.5,0,Math.PI*2);
  ctx.fillStyle=pin.color;ctx.fill();ctx.lineWidth=1.2;ctx.strokeStyle='#f2deb2';ctx.stroke();
  ctx.translate(-8.5,-8.5);ctx.scale(17/24,17/24);
  if(!cachedPaths.has(pin.glyph))cachedPaths.set(pin.glyph,new Path2D(segments[pin.glyph]));
  ctx.strokeStyle='#fff6dc';ctx.lineWidth=2.3;ctx.lineCap='round';ctx.lineJoin='round';ctx.stroke(cachedPaths.get(pin.glyph));ctx.restore();
}
export function drawCity(ctx,sheet,sprite,x,baseline,size){
  const cell=sheet.naturalWidth/4;
  ctx.drawImage(sheet,(sprite%4)*cell,Math.floor(sprite/4)*cell,cell,cell,x-size/2,baseline-size,size,size);
}

export function openPinKey(data,locate){
  const modal=document.querySelector('#pin-atlas');
  const cities=data.places.cities.map(p=>({p,pin:pinFor(p)})).filter(item=>item.pin.landmark).sort((a,b)=>a.pin.sprite-b.pin.sprite);
  let view='landmarks';
  function render(){
    const header=`<div class="modal-top"><h2>Map pin key</h2><button class="icon-button close-modal" aria-label="Close pin key">${icon('x')}</button></div><div class="pin-key-tabs" role="group" aria-label="Pin collections">${[['landmarks','City landmarks'],['symbols','Map symbols']].map(([id,name])=>`<button data-view="${id}" aria-pressed="${view===id}">${name}</button>`).join('')}</div>`;
    if(view==='landmarks'){
      modal.innerHTML=header+`<div class="landmark-gallery">${cities.map(({p,pin})=>`<button data-city="${p.key}" aria-label="Locate ${esc(p.name)}, ${esc(pin.label)}"><i aria-hidden="true" style="background-position:${pin.sprite%4*100/3}% ${Math.floor(pin.sprite/4)*100/7}%"></i><strong>${esc(displayName(p))}</strong><span>${esc(pin.label)}</span></button>`).join('')}</div>`;
    }else{
      const groups=[
        ['Heritage',[['Cultural','sites'],['Natural','sites'],['Mixed','sites']].map(([category,type])=>({type,category}))],
        ['Power stations',Object.keys(fuels).map(fuel=>({type:'plants',fuel}))],
        ['Five Great Mountains',data.places.mountains]
      ];
      const samples=[];
      modal.innerHTML=header+`<div class="pin-symbols">${groups.map(([name,items])=>`<h3>${name}</h3><div>${items.map(p=>{const pin=pinFor(p);samples.push([pin,p.type==='sites'?'diamond':p.type==='plants'?'square':'round']);return `<span><canvas width="42" height="42" aria-hidden="true"></canvas>${esc(p.type==='mountains'?p.name+' · '+p.direction:pin.label)}</span>`;}).join('')}</div>`).join('')}<h3>Rail stations</h3><p>Squares mark line terminals. Double rings mark stations shared by two selected corridors. Small circles mark other selected stops.</p></div>`;
      modal.querySelectorAll('canvas').forEach((el,i)=>drawSymbol(el.getContext('2d'),samples[i][0],21,21,39,samples[i][1]));
    }
    modal.querySelectorAll('[data-view]').forEach(button=>button.onclick=()=>{view=button.dataset.view;render();modal.querySelector('[aria-pressed="true"]').focus();});
    modal.querySelectorAll('[data-city]').forEach(button=>button.onclick=()=>{modal.close();locate(data.byKey.get(button.dataset.city));});
  }
  render();modal.showModal();
}
