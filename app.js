import {siteDirectory,siteKinds} from './city-sites.js';
import {asset, href, viewRoute, viewAddresses, replaceViewParams, setMapParam, escapeHTML as esc, number, compact, coords, terrains, palette, layers, loadData, loadPlaces, loadJourneys, candidates, normalize, displayName, placeKind, placeSource, placeIcon, tileRecord, cityRole} from './atlas-data.js';
import {AtlasMap, drawCompass} from './map.js';
import {icon} from './icons.js';
import {themeById, themeLegend, prepareProfiles, valueText} from './themes.js';
import {cityIllustration, landmarkCities, themeOptions, selectionMetric, regionalDetails, openComparison} from './regional.js';

import {pinFor,openPinKey} from './pins.js';
import {RailGuide,railStationsFor} from './rail.js';

const titles={atlas:'Map explorer',gazetteer:'Gazetteer',sources:'Sources'};
let page,railGuide,atlasReady,restoreMapRoute;
const app=document.querySelector('#app');
const $=s=>document.querySelector(s);
const atlasView=document.createElement('div'),paperView=document.createElement('div');
atlasView.className='atlas-view';
const $atlas=selector=>atlasView.querySelector(selector);
let data,map,chosen,searchIndex=0,searchHits=[],recordReturn=null;
const navItems=[['','Map explorer','map'],['gazetteer','Gazetteer','book-open'],['sources','Sources','library']];
const nav=navItems.map(([p,t,i])=>`<a href="${href(p)}" data-section="${p||'atlas'}">${icon(i,16)}<span>${t}</span></a>`).join('');
$('#header').innerHTML=`<a class="brand" href="${href()}" aria-label="Shanhe Atlas home"><span class="seal" aria-hidden="true"><span>山</span><span>河</span></span><span>Shanhe <em>Atlas</em></span></a><nav aria-label="Main navigation">${nav}</nav><div class="header-tools"><button class="search-launch" aria-label="Search places">${icon('search',17)}<span>Search places…</span><kbd>/</kbd></button><button id="help" class="icon-button help-btn" aria-label="Map help" title="Map help">${icon('circle-question-mark',20)}</button></div>`;
$('#dialogs').innerHTML=`<dialog id="search-modal"><div class="search-line">${icon('search',21)}<input id="search-input" aria-label="Search atlas records" placeholder="Search cities, rail stations, mountains…" autocomplete="off"><button class="icon-button close-modal" aria-label="Close search">${icon('x')}</button></div><div id="results"></div></dialog>
<dialog id="help-modal" class="reading-dialog"><div class="modal-top"><h2>Using the atlas</h2><button class="icon-button close-modal" aria-label="Close help">${icon('x')}</button></div><dl class="help-list"><dt>Pan the map</dt><dd>Drag or use the arrow keys with the map focused.</dd><dt>Zoom</dt><dd>Scroll, pinch, or use the + and − controls.</dd><dt>Inspect a place</dt><dd>Select a city banner to zoom into its footprint. Select a city hex to inspect its population density and mapped places. Return to atlas or press Escape to restore the previous view. You can also select resource markers and terrain hexes. Use City pins to switch illustrations, symbols, and names. Passenger rail atlas lists station order and same-station transfers. Press Enter on the focused map to inspect the area at the center. In Local population density, zoom in to inspect individual 0.05° cells.</dd><dt>Find a place</dt><dd>Press / to search by name, Chinese name, or province. Use the arrow keys and Enter to select a result.</dd></dl></dialog>
<dialog id="pin-atlas" class="reading-dialog"></dialog><dialog id="compare-modal" class="reading-dialog"></dialog>
<dialog id="share-modal" class="reading-dialog" aria-labelledby="share-title"><div class="modal-top"><h2 id="share-title">Share map view</h2><button class="icon-button close-modal" aria-label="Close share dialog">${icon('x')}</button></div><div class="share-content"><label for="view-link">Map link</label><div><input id="view-link" readonly spellcheck="false"><button id="copy-view" class="solid-button">Copy</button></div><p id="copy-status" role="status"></p></div></dialog>
<dialog id="record-modal" class="reading-dialog"><div id="record-body"></div></dialog>`;
for(const dialog of document.querySelectorAll('dialog')){
  dialog.addEventListener('click',e=>{if(e.target.closest('.close-modal'))dialog.close();else if(e.target===dialog){const r=dialog.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();}});
}
$('#help').onclick=()=>$('#help-modal').showModal();
$('.search-launch').onclick=openSearch;
document.addEventListener('keydown',e=>{if(e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!document.querySelector('dialog[open]')&&!['INPUT','SELECT','TEXTAREA'].includes(document.activeElement.tagName)){e.preventDefault();openSearch();}});
async function openSearch(){
  $('#search-modal').showModal();$('#search-input').value='';searchIndex=0;showResults();$('#search-input').focus();
  if(!data){const catalog=await loadPlaces();data??=catalog;showResults();}
}
function showResults(){
  const query=$('#search-input').value;
  searchHits=data?candidates(data,query,10,true):[];
  $('#results').innerHTML=`<div class="result-heading">${query?'Search results':'Suggested places'}</div>`+
    (searchHits.length?searchHits.map((p,i)=>`<button class="result ${i===searchIndex?'highlight':''}" data-index="${i}"><span class="result-icon">${icon(placeIcon(p),17)}</span><span><strong>${esc(displayName(p))}</strong><small>${esc(p.type==='citysite'?siteKinds[p.kind].label+' · '+data.byKey.get('cities:'+p.cityId).name:p.province||placeKind(p))}</small></span><span class="result-tail">${esc(p.zh||'') || icon('arrow-up-right',14)}</span></button>`).join(''):`<p class="empty">${data?'No places match this search. Try a shorter name.':'Loading atlas records…'}</p>`);
}
$('#search-input').oninput=()=>{searchIndex=0;showResults();};
$('#search-input').onkeydown=e=>{
  if(!searchHits.length)return;
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){e.preventDefault();searchIndex=(searchIndex+searchHits.length+(e.key==='ArrowDown'?1:-1))%searchHits.length;showResults();$('.result.highlight')?.scrollIntoView({block:'nearest'});}
  if(e.key==='Enter'){e.preventDefault();locateRecord(searchHits[searchIndex]);$('#search-modal').close();}
};
$('#results').onclick=e=>{const row=e.target.closest('button[data-index]');if(row){locateRecord(searchHits[Number(row.dataset.index)]);$('#search-modal').close();}};
let cityReturnCamera;
function leaveCity(update=true){
  if(!map?.cityFocus)return;
  map.cityFocus=null;map.citySiteView=null;map.cityCell=0;map.cityHits=[];
  atlasView.classList.remove('in-city');
  if(cityReturnCamera)map.restoreCamera(cityReturnCamera);else map.reset(false);
  cityReturnCamera=null;
  if(update)replaceViewParams('atlas',{cityview:null,hex:null,site:null,view:map.cameraParam()});
  renderLegend();
}
function returnToAtlas(){
  if(!map.cityFocus)return;
  if(history.state?.shanheCity){history.back();return;}
  leaveCity();selectPlace(chosen,false);map.canvas.focus({preventScroll:true});
}
function enterCity(city,{update=true,animate=true,hex=0}={}){
  const cells=map.cityHexes.cells(city);
  if(!cells.length)return;
  if(!map.cityFocus){
    cityReturnCamera=map.cameraParam();
    if(update){
      replaceViewParams('atlas',{place:chosen?.key||'none',view:cityReturnCamera});
      history.pushState({shanheCity:true},'',location.href);
    }
  }
  map.flags.cities=true;syncLayers();
  map.cityCell=Number.isInteger(hex)&&hex>=0&&hex<cells.length?hex:0;
  map.citySiteView=null;map.focusCity(city,animate);
  atlasView.classList.add('in-city');selectPlace(city,false);renderLegend();
  if(update)replaceViewParams('atlas',{place:city.key,cityview:'1',hex:map.cityCell||null,site:null,view:null});
}
function renderCitySites(){
  const panel=$atlas('#city-sites-panel');
  if(!panel)return;
  const id=map.citySiteView;
  panel.hidden=!id;
  $atlas('#dossier .dossier-body').hidden=Boolean(id);
  if(!id)return;
  panel.innerHTML=siteDirectory(map.citySites.get(map.cityFocus.id),id,map.cityFocus,data.localKm)+
    '<button type="button" class="site-return" data-city-site="">Return to city hexes</button>';
  panel.onclick=event=>{
    const station=event.target.closest('[data-rail-hub]');
    if(station){locateRecord(data.byKey.get('stations:'+station.dataset.railHub));return;}
    const button=event.target.closest('[data-city-site]');
    if(button)setCitySiteView(button.dataset.citySite||null,{focus:true});
  };
}
function setCitySiteView(id,{update=true,animate=true,frame=true,focus=false}={}){
  const sites=map.citySites.get(map.cityFocus?.id);
  if(!sites||id&&id!=='all'&&id!=='list'&&!sites.some(p=>p.id===id))return;
  const browsingFromBoard=id==='list'&&!map.citySiteView;
  map.citySiteView=id;renderCitySites();
  if(frame&&!browsingFromBoard){
    if(id)map.frameCitySite(id,animate);else map.focusCity(map.cityFocus,animate);
  }
  map.request();
  if(update)replaceViewParams('atlas',{site:id,view:null});
  if(focus){
    const target=id?$atlas('#city-sites-panel button'):$atlas('#explore-city-sites');
    target?.focus({preventScroll:true});
  }
}
function inspectCityHex(index,update=true){
  const cells=map.cityHexes.cells(map.cityFocus),cell=cells[index];
  if(!cell)return;
  map.cityCell=index;map.request();
  const point=map.inverse(cell.x,cell.y);
  $atlas('#city-cell-number').textContent='Hex '+(index+1)+' of '+cells.length;
  $atlas('#city-cell-density').textContent=cell.density==null?'No density sample':number(cell.density)+' people/km²';
  $atlas('#city-cell-coords').textContent=coords(point.lat,point.lon);
  const cover=map.cityCover,land=cover?.cells[cell.q+','+cell.r];
  const surface=$atlas('#city-cell-cover');
  if(surface){
    surface.hidden=!land;
    if(land){
      const values=Object.entries(land.samples).sort((a,b)=>b[1]-a[1]);
      const total=values.reduce((n,v)=>n+v[1],0);
      surface.textContent=values.slice(0,3).map(([code,n])=>cover.classes[code][0]+' '+Math.round(100*n/total)+'%').join(' · ')+' · WorldCover 2021';
    }
  }
  const places=$atlas('#city-cell-places');
  const records=map.cityHexes.places(cell).filter(p=>p.key!==map.cityFocus.key&&(p.type!=='citysite'||map.citySites.get(map.cityFocus.id)?.includes(p)));
  places.hidden=!records.length;
  places.replaceChildren(...records.map(p=>{
    const button=document.createElement('button');
    button.type='button';button.textContent=displayName(p);button.title=p.type==='citysite'?siteKinds[p.kind].label:placeKind(p);button.onclick=()=>{
      if(p.type==='citysite')setCitySiteView(p.id,{focus:true});
      else if(p.type==='cities')locateRecord(p);
      else openRecord(p);
    };
    return button;
  }));
  const featured=map.featureForHex(cell);
  const surfaceName=land&&Object.entries(land.samples).sort((a,b)=>b[1]-a[1])[0][0];
  $atlas('#city-cell-title').textContent=index===0?displayName(map.cityFocus)+' · City center':
    featured?siteKinds[featured.kind].label+' · '+featured.short:surfaceName==='50'?'Built-up neighborhood':cover?.classes[surfaceName]?.[0]||'Settlement hex';
  if(update){
    map.focusCity(map.cityFocus);
    replaceViewParams('atlas',{hex:index||null,view:null});
  }
}
document.addEventListener('keydown',event=>{
  if(event.key==='Escape'&&page==='atlas'&&map?.cityFocus&&!document.querySelector('dialog[open]')&&!event.defaultPrevented){
    event.preventDefault();returnToAtlas();
  }
});
function locateRecord(p){
  if(p.type==='citysite'){
    const city=data.byKey.get('cities:'+p.cityId);
    if(page!=='atlas'||!map){navigate(href('','?'+new URLSearchParams({place:city.key,cityview:'1',site:p.id})));return;}
    if(railGuide&&!railGuide.node.hidden)railGuide.close();
    if(map.cityFocus!==city)enterCity(city,{animate:false});
    setCitySiteView(p.id);return;
  }
  if(page==='atlas'&&map){
    if(p.type==='stations'){railGuide.showStation(p);return;}
    if(railGuide&&!railGuide.node.hidden)railGuide.close();
    if(p.type==='cities'){enterCity(data.byKey.get(p.key),{hex:p.footprintIndex??0});return;}
    leaveCity();map.flags[p.type]=true;syncLayers();selectPlace(p);map.locate(p);
  }
  else navigate(href('','?place='+encodeURIComponent(p.key)));
}
function heading(p){if(p.type==='stations')return 'Station dossier';if(p.type==='mountains')return 'Mountain dossier';if(p.type==='sample')return 'Population dossier';return p.type==='cities'?'City dossier':p.type==='sites'?'Heritage dossier':p.type==='plants'?'Energy dossier':'Tile dossier';}
function stat(label,value,glyph){return `<div class="stat"><span>${icon(glyph,14)}${label}</span><strong>${esc(value)}</strong></div>`;}
function stats(p,full=false){
  if(p.type==='stations')return stat('Selected corridors',p.routes.length,'train')+stat('Location',p.city,'map-pin');
  if(p.type==='mountains')return stat('Summit elevation',number(p.elevation)+' m','mountain')+stat('Traditional direction',p.direction,'compass');
  if(p.type==='sample')return stat('Population density',number(p.density)+' / km²','users')+stat('Grid spacing','0.05°','hexagon');
  if(p.type==='cities')return stat('Population',p.pop?(full?number(p.pop):compact(p.pop)):'Unreported','users')+stat('Elevation',p.elevation==null?'Unreported':number(p.elevation)+' m','mountain');
  if(p.type==='sites')return stat('Inscribed',p.year,'book-open')+stat('Category',p.category,'landmark');
  if(p.type==='plants')return stat('Capacity',number(p.mw)+' MW','zap')+stat('Primary fuel',p.fuel,'factory');
  return stat('Tree cover',p.forest==null?'No sample':p.forest+'%','trees')+stat('Cropland',p.farms==null?'No sample':p.farms+'%','wheat');
}
function recordSub(p){if(p.type==='stations')return p.city+' · Passenger rail';if(p.type==='mountains')return p.province+' · Five Great Mountains';if(p.type==='sample')return 'WorldPop · 2020 estimate';return p.type==='cities'?(p.province===p.name?p.province:p.province+' · '+cityRole(p)):p.type==='sites'?'UNESCO World Heritage':p.type==='plants'?'Global Power Plant Database':[p.province||data.analysis?.provinceOf(p)?.name,p.region||'Surface water'].filter(Boolean).join(' · ');}
function artFor(p){
  const illustration=cityIllustration(p);if(illustration)return illustration;
  const bgX=(p.lon-66)/(144-66)*100,bgY=(57-p.lat)/(57-12)*100;
  if(p.type==='cities'){
    const pin=pinFor(p),col=pin.sprite%4,row=Math.floor(pin.sprite/4);
    return `<div class="card-art region-art specimen-art" style="background-position:${bgX}% ${bgY}%"><i role="img" aria-label="${esc(pin.label)}" style="background-position:${col*100/3}% ${row*100/7}%"></i></div>`;
  }
  const sprite=p.type==='mountains'?'mountains':p.type==='sample'?'':p.type==='tile'?['','forest','forest','farmland','dunes','mountains'][p.terrain]:p.type==='cities'?'town':p.type==='sites'?'palace':'';
  return `<div class="card-art region-art" style="background-position:${bgX}% ${bgY}%">${sprite?`<img src="${asset('assets/tiles/'+sprite+'.webp')}" alt="">`:''}<span>${esc(coords(p.lat,p.lon))}</span></div>`;
}
const notes={
  'cities:1790630':'Xi’an stands on the Wei River plain, north of the Qinling Mountains. East of the city, the mausoleum of the First Qin Emperor preserves the terracotta army.',
  'cities:1815286':'Chengdu occupies the western Sichuan Basin. Upstream, the Dujiangyan irrigation system feeds the plain from the Min River.',
  'cities:1816670':'Beijing lies at the northern edge of the North China Plain. The Imperial Palaces and sections of the Great Wall are among the heritage sites in its region.',
  'cities:1796236':'Shanghai sits near the mouth of the Yangtze, where the river meets the East China Sea.',
};
function cityPinOptions(p){
  if(p.type!=='cities'||!map)return '';
  const style=map.pinOverrides[p.key]||'';
  return `<label class="place-pin-style"><span>${icon('map-pin',14)} Pin appearance for ${esc(p.name)}</span><select id="place-pin-mode">${[['','Use map setting'],['illustrated','Illustration'],['symbols','Map symbol'],['labels','Name only']].map(([val,label])=>`<option value="${val}" ${val===style?'selected':''}>${label}</option>`).join('')}</select></label>`;
}
function connectionButton(p){
  const stations=railStationsFor(data,p);
  return stations.map(st=>`<button class="record-rail-link" data-explore-station="${st.id}">${icon('train',14)} ${p.type==='stations'?'Explore corridor':esc(st.name)+' station'} ${icon('chevron-right',13)}</button>`).join('');
}
function bindStationLink(node){
  for(const link of node.querySelectorAll('[data-explore-station]'))link.onclick=()=>{
    const p=data.byKey.get('stations:'+link.dataset.exploreStation);if(!p)return;
    if($('#record-modal').open)$('#record-modal').close();locateRecord(p);
  };
}
async function openRecord(p){
  if(!data.analysis){const facts=await loadData(false);Object.assign(data,facts);data.analysis=prepareProfiles(data.grid,data.places,data.profiles);}
  recordReturn=p;
  const source=p.type==='sample'?href('sources')+'#residents':p.type==='tile'?href('sources')+'#terrain':placeSource(p);
  $('#record-body').innerHTML=`<div class="modal-top"><div class="section-label">${icon(placeIcon(p),15)}${heading(p)}</div><button class="icon-button close-modal" aria-label="Close record">${icon('x')}</button></div>${artFor(p)}<div class="record-content"><h2>${esc(displayName(p))} <span lang="zh">${esc(p.zh||'')}</span></h2><p class="record-sub">${esc(recordSub(p))}</p>${(notes[p.key]||p.note)?`<p class="record-note">${esc(notes[p.key]||p.note)}</p>`:''}<div class="stats">${stats(p,true)}</div><dl class="facts"><div><dt>Coordinates</dt><dd>${esc(coords(p.lat,p.lon))}</dd></div>${p.type==='tile'?`<div><dt>Median elevation</dt><dd>${p.elevation==null?'No sample':number(p.elevation)+' m'}</dd></div><div><dt>Grid position</dt><dd>Row ${p.row} · Column ${p.col}</dd></div>`:''}${p.type==='sites'?`<div><dt>UNESCO listing</dt><dd>${esc(p.name)}</dd></div>`:''}${p.type==='cities'?`<div><dt>Gazetteer ID</dt><dd>${esc(p.id)}</dd></div>`:''}</dl>${p.type==='stations'?`<p class="station-lines">${p.routes.map(id=>esc(data.routes.get(id).name)).join(' · ')}</p>`:''}${cityPinOptions(p)}${connectionButton(p)}${regionalDetails(data.analysis,p)}<div class="record-links"><a href="${source}" ${['tile','sample'].includes(p.type)?'':'target="_blank" rel="noopener"'}>${p.type==='sample'?'Population source':p.type==='tile'?'Terrain sources':'Source record'} ${icon('arrow-up-right',15)}</a>${!['tile','sample'].includes(p.type)?`<button class="solid-button" id="locate-record">${icon('map-pin',15)} Show on map</button>`:''}</div></div>`;
  bindStationLink($('#record-body'));const mode=$('#place-pin-mode');if(mode)mode.onchange=()=>map.setPlaceStyle(p.key,mode.value);
  const locate=$('#locate-record');if(locate)locate.onclick=()=>{locateRecord(recordReturn);$('#record-modal').close();};
  $('#record-modal').showModal();
}
function selectPlace(p,updateUrl=true){
  const changed=chosen?.key!==p?.key;
  chosen=p;map.selected=p;map.request();const node=$atlas('#dossier');node.hidden=!p||Boolean(railGuide&&!railGuide.node.hidden);
  for(const button of atlasView.querySelectorAll('[data-landmark]')){
    if(button.dataset.landmark===p?.key)button.setAttribute('aria-current','location');
    else button.removeAttribute('aria-current');
  }
  if(changed)map.signal(updateUrl?p:null);
  if(updateUrl)setMapParam('place',p?.key);
  if(!p)return;
  node.innerHTML=`<div class="dossier-head"><span>${icon(placeIcon(p),15)}${heading(p)}</span><button class="icon-button" id="close-dossier" title="Close dossier" aria-label="Close dossier">${icon('x',16)}</button></div>
    <div class="dossier-hero">${artFor(p)}<div class="dossier-caption">
      <h2>${esc(displayName(p))} <span lang="zh">${esc(p.zh||'')}</span></h2>
      <div class="place-sub">${icon('map-pin',13)}<span>${esc(recordSub(p))}</span></div>
    </div></div>
    ${map.cityFocus&&map.citySites.has(p.id)?'<section id="city-sites-panel" hidden aria-label="City site directory"></section>':''}
    <div class="dossier-body"><div class="stats">${stats(p)}</div>
      ${map.cityFocus&&map.citySites.has(p.id)?`<button type="button" id="explore-city-sites" class="open-city">${icon('map-pinned',16)} Explore city sites <span>${map.citySites.get(p.id).length}</span></button>`:''}
      ${p.type==='cities'?(map.cityFocus?`<section class="city-survey" aria-label="City hex details"><div><button id="prev-city-hex" aria-label="Previous city hex">${icon('arrow-left',14)}</button><strong id="city-cell-number" aria-live="polite"></strong><button id="next-city-hex" aria-label="Next city hex">${icon('arrow-right',14)}</button></div><h3 id="city-cell-title"></h3><b id="city-cell-density"></b><small id="city-cell-coords"></small><small>WorldPop 2020 · sampled at hex center</small><small id="city-cell-cover" hidden></small><small class="city-method">Modeled footprint · GeoNames population</small><div id="city-cell-places" hidden></div></section>`:`<button class="open-city" id="open-city">${icon('hexagon',14)} Explore city footprint <span>${map.cityHexes.cells(p).length} hexes</span></button>`):''}
      ${['cities','sites','plants','mountains'].includes(p.type)?`<p class="pin-caption">${icon('map-pin',12)} ${esc(pinFor(p).label)}</p>`:''}
      ${connectionButton(p)}${selectionMetric(data.analysis,p,map.lens)}
      <button class="details-button" id="view-record">View ${p.type==='mountains'?'mountain':p.type==='sample'?'cell':p.type==='tile'?'tile':p.type==='cities'?'city':p.type==='sites'?'site':'station'} details ${icon('arrow-right',16)}</button>
    </div>`;
  if(p.type==='cities'&&map.cityFocus){
    const count=map.cityHexes.cells(p).length;
    $atlas('#prev-city-hex').onclick=()=>inspectCityHex((map.cityCell+count-1)%count);
    $atlas('#next-city-hex').onclick=()=>inspectCityHex((map.cityCell+1)%count);
    inspectCityHex(map.cityCell,false);
    const sites=$atlas('#explore-city-sites');
    if(sites){sites.onclick=()=>setCitySiteView('list',{focus:true});renderCitySites();}
  }else if(p.type==='cities')$atlas('#open-city').onclick=()=>enterCity(p);
  bindStationLink(node);$atlas('#close-dossier').onclick=()=>{if(map.cityFocus){returnToAtlas();return;}selectPlace(null);map.canvas.focus({preventScroll:true});};$atlas('#view-record').onclick=()=>openRecord(p);
}
function syncLayers(){
  if(!map)return;
  for(const button of atlasView.querySelectorAll('[data-layer]')){
    const key=button.dataset.layer,usesPopulationGrid=key==='grid'&&map.lens==='density';
    button.disabled=usesPopulationGrid;
    button.title=usesPopulationGrid?'Population density uses the 0.05° WorldPop grid':key==='hubs'?'Show airports, ports and harbors in regional and city views':'';
    button.setAttribute('aria-checked',String(!usesPopulationGrid&&map.flags[key]));
  }
}
function renderLegend(){
  if(map?.cityFocus){
    $atlas('#legend-title').textContent='Land cover';
    $atlas('#legend-swatches').innerHTML=[50,80,10,40,30,90,60,20,70,95,100].map(code=>{
      const [label,color]=map.cityCover.classes[code];return '<span><i style="background:'+color+'"></i>'+label+'</span>';
    }).join('');
    const note=$atlas('#legend-note');note.hidden=false;note.title=map.cityCover.image?'ESA WorldCover, modal land class per map pixel':'ESA WorldCover, approximately 600 m north–south per overview pixel';note.textContent='ESA WorldCover · 2021';return;
  }
  const selected=themeById.get(map?.lens||'terrain');
  const values=selected.id==='terrain'?[1,2,5,4,3,0].map(i=>[palette[i],terrains[i]]):themeLegend(selected);
  $atlas('#legend-swatches').innerHTML=values.map(([color,label])=>`<span><i style="background:${color}"></i>${esc(label)}</span>`).join('');
  $atlas('#legend-title').textContent=({terrain:'Terrain key',energy:'Capacity per hex',people:'Largest city per hex'})[selected.id]||selected.name;
  const note=$atlas('#legend-note');note.hidden=selected.id==='terrain';
  note.textContent=[selected.scope,selected.unit,selected.year].filter(Boolean).join(' · ');
  note.title=selected.description;
}
function shareMap(){
  const params=new URLSearchParams();
  if(map.lens!=='terrain')params.set('theme',map.lens);
  params.set('place',chosen?.key||'none');
  if(!railGuide.node.hidden){
    params.set('rail',railGuide.planning?'planner':map.railRoute?.id||'network');
    if(railGuide.planning){params.set('from',railGuide.from);params.set('to',railGuide.to);}
    else if(map.railStation)params.set('stop',map.railStation.id);
  }
  if(map.cityFocus){params.set('cityview','1');params.set('hex',map.cityCell);if(map.citySiteView)params.set('site',map.citySiteView);}
  params.set('pins',map.pinMode);
  params.set('layers',layers.filter(([key])=>map.flags[key]).map(([key])=>key).join(','));
  params.set('view',map.cameraParam());
  const hosted=location.protocol==='http:'||location.protocol==='https:';
  const field=$('#view-link'),status=$('#copy-status');
  field.value=hosted?new URL(href('','?'+params),location.href).href:'#/atlas?'+params;
  status.textContent=hosted?'Includes the map position, zoom, layers, and selection.':'Append this bookmark to your copy of the atlas.';
  $('#share-modal').showModal();field.select();
  $('#copy-view').onclick=async()=>{
    try{
      await navigator.clipboard.writeText(field.value);
      status.textContent='Copied.';
    }catch{
      field.focus();field.select();status.textContent='Link selected. Use your browser’s Copy command.';
    }
  };
}
function makeAtlas(){
  const cityButtons=landmarkCities(data).map(p=>{
    const pin=pinFor(p),position=(pin.sprite%4)*100/3+'% '+Math.floor(pin.sprite/4)*100/7+'%';
    return `<button type="button" data-landmark="${esc(p.key)}" aria-label="Fly to ${esc(p.name)}" title="${esc(p.name)} · ${esc(pin.label)}"><i aria-hidden="true" style="background-position:${position}"></i><span>${esc(p.name)}</span></button>`;
  }).join('');
  atlasView.innerHTML=`<section class="map-viewport" aria-label="Map explorer"><canvas id="map" tabindex="0" aria-label="Interactive hex map of China. Use arrow keys to pan, plus and minus to zoom, or search for a place."></canvas>
    <button class="city-return" aria-label="Return to atlas">${icon('arrow-left',15)} Return to atlas</button>
    <div class="selection-beacon" aria-hidden="true" hidden><i></i></div><div class="rail-token" aria-hidden="true" hidden>${icon('train',16)}</div>
    <aside id="layer-panel" class="map-panel"><div class="atlas-title"><h1>Atlas of China</h1><span lang="zh">中国地理图志</span></div>
    <button class="layer-heading" id="layer-heading" aria-expanded="true" aria-controls="layer-content"><span>${icon('layers',17)} Map layers</span>${icon('chevron-down',16)}</button>
    <div id="layer-content"><label for="lens" class="lens-label">Map theme</label><div class="view-select">${icon('mountain',17)}<select id="lens" aria-label="Map view">${themeOptions()}</select>${icon('chevron-down',14)}</div><small id="theme-state" role="status" hidden></small><div class="pin-setting"><label for="pin-mode">City pins</label><select id="pin-mode" aria-label="City pin style"><option value="illustrated">Illustrations</option><option value="symbols">Map symbols</option><option value="labels">Names only</option></select><button id="pin-key" title="Map pin key" aria-label="Map pin key">${icon('book-open',14)}</button></div><div class="layer-rows">${layers.map(([key,name,symbol,color,on])=>`<button class="layer-row" data-layer="${key}" role="switch" aria-checked="${on}" aria-label="${name}"><span class="layer-icon" style="color:${color}">${icon(symbol,16)}</span><span>${name}</span><i class="switch"></i></button>`).join('')}</div><button id="explore-rail" class="compare-action rail-action">${icon('train',15)} Passenger rail atlas <span aria-hidden="true">${icon('chevron-right',14)}</span></button><button id="compare-places" class="compare-action">${icon('globe-2',15)} Compare places <span aria-hidden="true">${icon('chevron-right',14)}</span></button></div></aside>
    <div class="nav-tools"><canvas id="compass" aria-label="North is up" role="img"></canvas><div class="zoom-tools"><button id="zoom-in" title="Zoom in" aria-label="Zoom in">${icon('plus',18)}</button><span id="zoom-value">100%</span><button id="zoom-out" title="Zoom out" aria-label="Zoom out">${icon('minus',18)}</button></div><button id="reset" class="reset-view" title="Reset map view" aria-label="Reset map view">${icon('locate-fixed',18)}</button><button id="share-view" class="reset-view" title="Share map view" aria-label="Share map view">${icon('link',17)}</button></div>
    <aside id="rail-card" aria-label="Passenger rail guide" hidden></aside><aside id="dossier" class="map-panel" aria-label="Selected place" aria-live="polite" hidden></aside>
    <aside id="legend" class="map-panel"><button id="legend-toggle" aria-controls="legend-swatches" aria-expanded="true"><span><i class="legend-symbol"></i><span id="legend-title">Terrain key</span></span>${icon('chevron-down',13)}</button><div id="legend-swatches"></div><small id="legend-note" hidden></small></aside>
    <details id="landmark-dock" class="map-panel"><summary>${icon('landmark',14)}<span>Landmark cities</span>${icon('chevron-down',12)}</summary><div class="landmark-stops" role="group" aria-label="Landmark cities">${cityButtons}</div></details>
    <div id="map-tip" hidden></div>
    </section><footer class="status-bar"><div><span class="live-dot"></span><span>Map explorer</span><i></i><span class="status-coord">${icon('crosshair',12)}<span id="status-coords">34.26° N, 108.93° E</span></span></div><div class="footer-instructions">${icon('hand',13)} Drag to pan <b>·</b> Scroll to zoom</div><div class="scale"><span class="scale-line"></span><span id="scale-text">200 km</span></div></footer>`;
  drawCompass($atlas('#compass'));renderLegend();
  const panel=$atlas('#layer-panel'),button=$atlas('#layer-heading');
  const dock=$atlas('#landmark-dock'),wideDock=matchMedia('(min-width:1120px) and (min-height:650px)');
  dock.open=wideDock.matches;
  wideDock.addEventListener('change',()=>{dock.open=wideDock.matches;});
  dock.addEventListener('toggle',()=>{if(dock.open&&window.innerWidth<=720)collapse(true);});
  dock.onclick=e=>{
    const target=e.target.closest('[data-landmark]');if(!target)return;
    locateRecord(data.byKey.get(target.dataset.landmark));
    if(!wideDock.matches){dock.open=false;dock.querySelector('summary').focus({preventScroll:true});}
  };
  function collapse(on){panel.classList.toggle('collapsed',on);button.setAttribute('aria-expanded',String(!on));$atlas('#layer-content').hidden=on;}
  if(window.innerWidth<=720)collapse(true);
  button.onclick=()=>{
    collapse(!panel.classList.contains('collapsed'));
    if(!panel.classList.contains('collapsed')&&!wideDock.matches)dock.open=false;
  };
  $atlas('#legend-toggle').onclick=e=>{const b=e.currentTarget;const open=b.getAttribute('aria-expanded')==='true';b.setAttribute('aria-expanded',String(!open));$atlas('#legend-swatches').hidden=open;};
  if(window.innerWidth<720)$atlas('#legend-toggle').click();
  $atlas('.city-return').onclick=returnToAtlas;
  function inspect(p){
    if(p.type==='citysite'){if(map.cityFocus&&map.citySites.get(map.cityFocus.id).includes(p))setCitySiteView(p.id);else locateRecord(p);return;}
    if(p.type==='cityhex'){if(map.citySiteView)setCitySiteView(null,{frame:false});inspectCityHex(p.index);return;}
    if(p.type==='cities'){locateRecord(p);return;}
    if(p.type==='stations'){railGuide.showStation(p,{fit:false});return;}
    if(railGuide&&!railGuide.node.hidden)railGuide.close();
    leaveCity();selectPlace(p);
  }
  const zoomText=$atlas('#zoom-value'),coordsText=$atlas('#status-coords'),scaleText=$atlas('#scale-text');
  const scaleLine=$atlas('.scale-line'),zoomIn=$atlas('#zoom-in'),zoomOut=$atlas('#zoom-out');
  const scaleDistances=[1000,500,300,200,100,50,25,10,5,2,1,.5];
  map=new AtlasMap($atlas('#map'),data,{
    select:inspect,
    home:()=>map.cityFocus?returnToAtlas():map.reset(),
    hover:(p,xy)=>{
      const tip=$atlas('#map-tip'),t=themeById.get(map.lens);
      tip.hidden=!p||!xy||(p.type==='tile'&&t.id==='terrain'&&!(map.flags.borders&&p.province))||(p.key===chosen?.key&&p.footprintIndex==null);
      if(!tip.hidden){
        tip.textContent=p.type==='tile'&&t.id==='terrain'&&p.province?p.province+' · '+p.name:p.footprintIndex!=null?displayName(p)+' · Hex '+(p.footprintIndex+1):p.type==='citysite'?p.name+' · '+siteKinds[p.kind].label:p.type==='cityhex'?p.name:p.type==='stations'?p.name+' · '+p.routes.map(id=>data.routes.get(id).name).join(' / '):t.id==='terrain'?displayName(p)+(['cities','plants','sites','mountains'].includes(p.type)?' · '+pinFor(p).label:''):displayName(p)+' · '+valueText(t,data.analysis.value(t.id,p));
        tip.style.left=Math.max(3,Math.min(xy.x+15,map.w-tip.offsetWidth-4))+'px';tip.style.top=Math.max(3,xy.y-36)+'px';
      }
      if(p)coordsText.textContent=coords(p.lat,p.lon);
    },
    status:({zoom,center,scale})=>{
      railGuide?.positionTrace();
      const percent=map.cityFocus&&zoom>=10?Math.round(zoom)+'×':Math.round(zoom*100)+'%',position=coords(center.lat,center.lon);
      if(zoomText.textContent!==percent)zoomText.textContent=percent;
      if(!map.hover&&coordsText.textContent!==position)coordsText.textContent=position;
      const kmPerPx=111.195*Math.cos(center.lat*Math.PI/180)/(data.grid.aspect*scale);
      const km=scaleDistances.find(n=>n/kmPerPx<=70)||.5,width=Math.round(km/kmPerPx)+'px';
      if(scaleLine.style.width!==width)scaleLine.style.width=width;
      const distance=km<1?Math.round(km*1000)+' m':km+' km';
      if(scaleText.textContent!==distance)scaleText.textContent=distance;
      zoomIn.disabled=zoom>=map.maxZoom()-.001;zoomOut.disabled=zoom<=map.minZoom()+.001;}
  });
  map.paused=page!=='atlas';
  railGuide=new RailGuide($atlas('#rail-card'),map,on=>{
    if(on&&map.cityFocus){leaveCity();selectPlace(chosen,false);}
    $atlas('#dossier').hidden=on||!chosen;dock.hidden=on;syncLayers();
    if(on)map.signal(null);
    if(on&&window.innerWidth<=900)collapse(true);
  },openRecord);
  $atlas('#share-view').onclick=shareMap;
  $atlas('#pin-key').onclick=()=>openPinKey(data,locateRecord);
  $atlas('#explore-rail').onclick=()=>railGuide.open();
  const modes=['illustrated','symbols','labels'];
  let saved;try{saved=localStorage.getItem('shanhe-pin-mode');}catch{}
  $atlas('#pin-mode').onchange=e=>{
    map.pinMode=saved=e.target.value;try{localStorage.setItem('shanhe-pin-mode',map.pinMode);}catch{}
    setMapParam('pins',map.pinMode);map.request();
  };
  atlasView.querySelectorAll('[data-layer]').forEach(button=>button.onclick=()=>{
    const key=button.dataset.layer;
    if(map.cityFocus&&key==='cities')leaveCity();
    map.flags[key]=!map.flags[key];
    if(key==='railways'&&!map.flags.railways)railGuide.close();
    if(chosen?.type===key&&!map.flags[key])selectPlace(null);
    if(map.cityFocus)inspectCityHex(map.cityCell,false);
    syncLayers();map.request();
  });
  $atlas('#zoom-in').onclick=()=>map.zoomBy(1.25);$atlas('#zoom-out').onclick=()=>map.zoomBy(1/1.25);$atlas('#reset').onclick=()=>{if(map.cityFocus){returnToAtlas();return;}map.reset();};
  $atlas('#compare-places').onclick=()=>openComparison(data,chosen,locateRecord);
  let themeRequest=0;
  async function changeTheme(id,updateUrl=true){
    if(updateUrl&&map.cityFocus){leaveCity();selectPlace(chosen,false);}
    const request=++themeRequest;
    if(!themeById.has(id))id='terrain';
    $atlas('#lens').value=id;
    const status=$atlas('#theme-state');status.hidden=true;
    if(id==='density'&&!data.analysis.density.image){
      status.hidden=false;status.textContent='Loading population grid…';
      try{await data.analysis.density.load();}
      catch{
        if(request===themeRequest){$atlas('#lens').value=map.lens;status.textContent='Population detail could not be loaded. Select the theme to retry.';}
        return;
      }
      if(request!==themeRequest)return;
      status.hidden=true;
    }
    map.setLens(id,updateUrl);
    if(['energy','fuel','wind_solar'].includes(id))map.flags.plants=true;
    if(['rail','corridor_count'].includes(id))map.flags.railways=true;
    if(id==='natural_heritage')map.flags.sites=true;
    if(Math.max(map.zoom,map.flight?.zoom??0)>map.maxZoom())map.setZoom(map.maxZoom());
    syncLayers();renderLegend();if(chosen)selectPlace(chosen,false);
    if(updateUrl)setMapParam('theme',id==='terrain'?null:id);
    map.request();
  }
  $atlas('#lens').onchange=e=>changeTheme(e.target.value);
  restoreMapRoute=async(params,current)=>{
    leaveCity(false);
    const preferred=params.get('pins')||saved;
    map.pinMode=modes.includes(preferred)?preferred:'illustrated';
    $atlas('#pin-mode').value=map.pinMode;
    if(!railGuide.node.hidden)railGuide.close(false);
    await changeTheme(params.get('theme')||(params.get('place')?.startsWith('density:')?'density':'terrain'),false);
    if(!current())return;
    let initial=data.byKey.get(params.get('place'));
    const tm=/^tile:(\d+)$/.exec(params.get('place')||'');if(tm&&Number(tm[1])<data.grid.cells.length)initial=tileRecord(data.grid,Number(tm[1]));
    const detail=/^density:([0-9]+)$/.exec(params.get('place')||'');
    if(detail){
      if(!data.analysis.density.values&&map.lens!=='density'&&$atlas('#theme-state').hidden){
        await data.analysis.density.load().catch(()=>{});
      }
      if(!current())return;
      initial=data.analysis.density.record(Number(detail[1]));
    }
    if(params.get('place')==='none')selectPlace(null,false);
    else if(initial?.type==='stations'){railGuide.showStation(initial,{fit:true,update:false,animate:false});}
    else if(initial?.type==='cities'&&!params.has('rail')&&(params.get('cityview')==='1'||!params.has('view'))){
      enterCity(initial,{update:false,animate:false,hex:Number(params.get('hex'))});
      if(params.has('site'))setCitySiteView(params.get('site'),{update:false,animate:false});
    }
    else if(initial){map.flags[initial.type]=true;syncLayers();selectPlace(initial,false);map.locate(initial,false);}
    else{map.reset(false);selectPlace(data.byKey.get('cities:1790630'),false);}
    if(data.byKey.has('stations:'+params.get('from')))railGuide.from=params.get('from');
    if(data.byKey.has('stations:'+params.get('to')))railGuide.to=params.get('to');
    if(params.has('rail'))railGuide.open(params.get('rail'),params.get('stop'),{fit:true,update:false,animate:false});
    if(params.has('layers')){
      const enabled=new Set(params.get('layers').split(','));
      for(const [key] of layers)map.flags[key]=enabled.has(key);
      if(map.cityFocus)map.flags.cities=true;
      if(!railGuide.node.hidden)map.flags.railways=true;
      syncLayers();
    }
    map.restoreCamera(params.get('view'));
  };
  return map.init();
}
function paperHeading(title,chinese,description){
  return `<header class="paper-heading"><div class="page-kicker"><a href="${href()}">Atlas</a> / ${title}</div>
    <h1>${title} <span lang="zh">${chinese}</span></h1><p class="page-deck">${description}</p></header>`;
}
function makeGazetteer(params){
  const directory={
    cities:['Settlements','Settlement','Province','Population',p=>p.province,p=>p.pop?number(p.pop):'—'],
    sites:['Heritage sites','World Heritage site','Category','Inscribed',p=>p.category,p=>p.year],
    plants:['Power stations','Power station','Fuel','Capacity',p=>p.fuel,p=>number(p.mw)+' MW'],
    stations:['Rail stations','Station','City','Corridors',p=>p.city,p=>p.routes.length],
    mountains:['Sacred mountains','Mountain','Direction','Elevation',p=>p.direction,p=>number(p.elevation)+' m']
  };
  const pageSize=15;
  let category=Object.hasOwn(directory,params.get('category'))?params.get('category'):'cities';
  const requestedPage=Number(params.get('page'));
  let offset=Number.isSafeInteger(requestedPage)&&requestedPage>1?(requestedPage-1)*pageSize:0;
  paperView.innerHTML=`<div class="paper-page"><div class="sheet">${paperHeading('Gazetteer','地名志','Find and locate settlements, heritage sites, power stations, rail stations, and sacred mountains.')}<div class="directory-controls"><div class="tabs" role="group" aria-label="Record type">${Object.entries(directory).map(([k,[t]])=>`<button data-cat="${k}">${t}</button>`).join('')}</div><label class="directory-search">${icon('search',16)}<input id="filter-input" aria-label="Filter gazetteer" placeholder="Filter records…"></label></div><div id="directory"></div></div></div>`;
  $('#filter-input').value=params.get('q')||'';
  const refresh=(write=false)=>{
    const filter=$('#filter-input').value,q=normalize(filter);
    const records=data.places[category],list=q?records.filter(p=>p.search.includes(q)):records;
    offset=Math.min(offset,Math.max(0,Math.floor((list.length-1)/pageSize)*pageSize));
    if(write)replaceViewParams('gazetteer',{category:category==='cities'?null:category,q:filter||null,page:offset?offset/pageSize+1:null});
    for(const b of document.querySelectorAll('[data-cat]'))b.setAttribute('aria-pressed',String(category===b.dataset.cat));
    const [,first,second,third,attribute,measure]=directory[category],head=[first,second,third];
    $('#directory').innerHTML=`<div class="directory-meta">${number(list.length)} records</div><div class="table-wrap"><table><thead><tr>${head.map(h=>`<th>${h}</th>`).join('')}<th><span class="sr-only">Map</span></th></tr></thead><tbody>${list.slice(offset,offset+pageSize).map(p=>`<tr><td><button class="record-name" data-open="${esc(p.key)}">${esc(displayName(p))} <span lang="zh">${esc(p.zh||'')}</span></button></td><td>${esc(attribute(p))}</td><td>${esc(measure(p))}</td><td><a class="locate-link" href="${href('','?place='+encodeURIComponent(p.key))}" aria-label="Locate ${esc(displayName(p))} on map">${icon('map-pin',15)}<span>Locate</span></a></td></tr>`).join('')}</tbody></table></div>${list.length?'':`<div class="empty">No matching records.</div>`}<div class="pagination"><span>${list.length?`${offset+1}–${Math.min(offset+pageSize,list.length)} of ${number(list.length)}`:'0 records'}</span><div><button id="prev-page" class="icon-button" aria-label="Previous page" ${offset===0?'disabled':''}>${icon('arrow-left',17)}</button><button id="next-page" class="icon-button" aria-label="Next page" ${offset+pageSize>=list.length?'disabled':''}>${icon('arrow-right',17)}</button></div></div>`;
    $('#prev-page').onclick=()=>{offset-=pageSize;refresh(true);};$('#next-page').onclick=()=>{offset+=pageSize;refresh(true);};
    document.querySelectorAll('[data-open]').forEach(b=>b.onclick=()=>openRecord(data.byKey.get(b.dataset.open)));
  };
  document.querySelectorAll('[data-cat]').forEach(b=>b.onclick=()=>{category=b.dataset.cat;offset=0;refresh(true);});$('#filter-input').oninput=()=>{offset=0;refresh(true);};refresh();
}
const citations=[
 ['city-sites','City sites across the atlas','Airports, stations, cultural and natural places','OurAirports supplies scheduled-service airports and their IATA codes. GeoNames supplies named stations, bridges, reservoirs, temples and other places. World Heritage points come from UNESCO. City directories show straight-line distance from the settlement point and distinguish sites within 25 km from farther ones. Each record links to its source. The Shanghai directory also includes individually sourced places and airport transfer details.','OurAirports · public domain. GeoNames · CC BY 4.0. Wikidata · CC0. UNESCO World Heritage Centre.','https://ourairports.com/data/'],
 ['city-cover','City land cover','ESA WorldCover 2021 v200','Every modeled city hex reports the land classes found in its sampled pixels. The national city view uses the source raster overview at about 600 m per pixel north to south. Shanghai uses a finer rendering of about 160–185 m. Building illustrations use the built-up class and WorldPop population density.','ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) · CC BY 4.0','https://doi.org/10.5281/zenodo.7254221'],
 ['corridors','Passenger rail','Corridors and transfer stations','Nine selected passenger corridors follow published station sequences. Colored links are schematic. The thin dashed lines show generalized mapped tracks from Natural Earth. Two corridors connect in this guide only when they share the same station. The Hong Kong section uses West Kowloon as its terminal.','Each line has a source below. Station coordinates use Wikidata P625 (CC0). The connection finder minimizes transfers and then selected stops. Line lengths in the railway theme come from mapped track geometry.','https://www.highspeed.mtr.com.hk/en/trip-planner/route.html'],
 ['mountains','Sacred geography','Five Great Mountains · 五岳','Five directional mountains form a historic group. The two mountains named Heng are in different provinces. Map coordinates mark each mountain massif. Summit elevations come from the linked mountain descriptions.','Wikidata coordinates (CC0) and geographic references below','https://en.wikipedia.org/wiki/Sacred_Mountains_of_China'],
 ['focus','Map extent','Natural Earth administrative countries','The board uses Natural Earth 1:10 million outlines and a detailed Hong Kong shoreline. Border hex statistics use the full cell. Contains data from the iB5000 Digital Topographic Map, Lands Department, Government of the Hong Kong SAR, obtained from the CSDI Portal. Modified by aknopla and generalized for this atlas. The Government and relevant organisations retain intellectual property rights in the source data.','Natural Earth (public domain) · Hong Kong land (CSDI Portal terms)','https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-0-countries/'],
 ['climate','Climate normals','WorldClim 2.1','Annual mean temperature (BIO1) and precipitation (BIO12), 1970–2000, on a 10-arc-minute grid. Hex means weight valid pixel centers by the cosine of latitude. These are long-term climatological averages.','Fick & Hijmans (2017) · WorldClim','https://www.worldclim.org/data/worldclim21.html'],
 ['crops','Modeled food production','IFPRI MapSPAM 2020 v2.2','Rice, wheat, and maize production in metric tonnes, all production systems combined. Source cells are assigned by their centers and summed per hex. Leading grain compares positive reported tonnages for these three crops. This data was provided by the International Food Policy Research Institute (IFPRI). IFPRI bears no responsibility for the analyses or interpretations of the data presented here.','IFPRI (2026) · Global Spatially-Disaggregated Crop Production Statistics Data for 2020, Version 2.0 Release 2','https://doi.org/10.7910/DVN/SWPENT'],
 ['residents','Gridded population','WorldPop China 2020','The China 1 km aggregated population-count raster, unconstrained series without the UN adjustment. The atlas sums valid source-cell estimates by hex. City dossier population comes separately from GeoNames. The detailed density view aggregates six by six native pixels (0.05°, about 5.6 km north–south) and divides by their valid spherical area. Select a cell for people/km²; coastal cells may have partial coverage.','WorldPop, University of Southampton · CC BY 4.0','https://data.worldpop.org/GIS/Population/Global_2000_2020_1km/2020/CHN/'],
 ['railways','Railway corridors','Natural Earth railroads','The 1:10 million railway layer supplies generalized alignments. Lengths are calculated along the source lines, splitting them into short segments and assigning each segment to its midpoint hex. Zero means no mapped line in this edition.','Natural Earth (public domain) · Hong Kong land (CSDI Portal terms)','https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-railroads/'],
 ['economy','Provincial economy','China Statistical Yearbook 2025 · Table 3-9','Preliminary 2024 gross regional product at current prices, GDP per person, and the shares of secondary and tertiary industry. Figures are displayed on 31 provincial-level polygons. City records inherit their province’s published figures.','National Bureau of Statistics of China · Gross Regional Product (2024)','https://www.stats.gov.cn/sj/ndsj/2025/html/E03-09.jpg'],
 ['inventions','Provincial innovation','China Statistical Yearbook 2025 · Table 20-20','Domestic invention patent authorizations in 2024. The atlas uses the invention-grants column for the same 31 provincial-level areas as the GDP layer. Utility models and design patents are separate series.','National Bureau of Statistics of China · Table 20-20','https://www.stats.gov.cn/sj/ndsj/2025/html/E20-20.jpg'],
 ['museums','Provincial culture','China Statistical Yearbook 2025 · Table 23-28','Number of state-owned museum institutions in each regional row for 2024. The six separately tabulated central-level institutions are excluded from the province comparison.','National Bureau of Statistics of China · Table 23-28','https://www.stats.gov.cn/sj/ndsj/2025/html/E23-28.jpg'],
 ['terrain','Land cover','ESA WorldCover 2021 v200','Global 10 m land-cover classification from Sentinel imagery. The atlas samples categorical overviews onto a national grid. Tree and cropland percentages summarize available samples in each hex.','Zanaga et al. (2022) · CC BY 4.0','https://doi.org/10.5281/zenodo.7254221'],
 ['ecoregions','Terrestrial ecoregions','RESOLVE Ecoregions 2017','Regional names and biome boundaries guide the illustrated landscapes. Ecoregions supply ecological context where land-cover observations are missing.','Dinerstein et al. (2017) · CC BY 4.0','https://ecoregions.appspot.com/'],
 ['elevation','Elevation','Mapzen Terrain Tiles','Terrarium-encoded elevations supply hillshade and median tile elevation where samples are available. The dossier leaves unmeasured values blank.','Tilezen / Mapzen · Multiple upstream sources','https://registry.opendata.aws/terrain-tiles/'],
 ['hydrography','Boundaries and hydrography','Natural Earth','1:50 million scale country outlines, province boundary lines, lakes, coastlines, and river centerlines. Boundaries follow the source edition.','Natural Earth contributors · Public domain','https://www.naturalearthdata.com/downloads/50m-physical-vectors/'],
 ['settlements','Settlement locations and population','GeoNames','The cities15000 gazetteer supplies settlement names, coordinates, recorded population, and the DEM elevation field at the city point. Observation dates and administrative definitions vary by place.','GeoNames contributors · CC BY 4.0','https://download.geonames.org/export/dump/'],
 ['heritage','World Heritage sites','UNESCO World Heritage Centre','Names, inscription years, categories, and representative coordinates from the World Heritage List XML export. For serial and transnational properties, the atlas uses the first listed component in China.','UNESCO World Heritage List · Factual catalogue fields','https://whc.unesco.org/en/list/'],
 ['power','Power stations','WRI Global Power Plant Database','China-coded records include coordinates, primary fuel, and installed capacity in megawatts. The inventory is historical and does not provide current generation or operating status.','World Resources Institute and partners · CC BY 4.0','https://github.com/wri/global-power-plant-database']
];
function makeSources(journeys){
  paperView.innerHTML=`<div class="paper-page"><div class="sheet">${paperHeading('Sources','图源','The datasets, artwork, and methods behind the atlas.')}<div class="source-layout"><div class="sources-list">${citations.map(([id,role,name,desc,credit,link])=>`<article id="${id}" class="source-entry"><div class="source-role">${role}</div><h2><a href="${link}" target="_blank" rel="noopener">${name} ${icon('arrow-up-right',17)}</a></h2><p>${desc}</p><small>${credit}</small>${id==='elevation'?`<small><a href="https://github.com/tilezen/joerd/blob/master/docs/attribution.md" target="_blank" rel="noopener">Upstream elevation credits ↗</a></small>`:''}${id==='hydrography'?`<small><a href="https://www.naturalearthdata.com/downloads/50m-cultural-vectors/" target="_blank" rel="noopener">Administrative boundaries ↗</a></small>`:''}</article>`).join('')}</div><aside class="method"><h2>Reading the map</h2><p>Each national terrain hex spans approximately 89 km across at the standard parallel. Terrain is generalized for national-scale exploration. The local population density theme reveals a finer 0.05° grid with up to 12× zoom.</p><p>City footprints use a separate grid with neighboring centers roughly 4 km apart at the standard parallel. A city’s GeoNames population sets its hex count. Its footprint grows from the city point toward nearby land cells with higher WorldPop density. Gazetteer records for a city and its districts can overlap. Buildings are game illustrations. The coordinates and names of places inside a cell come from the gazetteer.</p><p>Regional economy, patent, and museum themes color hexes by their province. Colored bands follow the shared edges between provinces. Climate, crop, resident, and capacity estimates use the surrounding hex. Each legend includes the unit and source period. A missing observation is shown as “No record”.</p><hr><h3>Illustration & type</h3><p>The city miniatures, regional vignettes and terrain pieces are original AI-generated illustrations. Twenty-eight cities use named landmark miniatures. Other regional seats use architectural motifs. Smaller settlements carry local-name seals. They visualize geographic classes and use no source photographs.</p><p>Interface symbols use <a href="https://lucide.dev/license" target="_blank" rel="noopener">Lucide</a>. The mountain panorama is an original AI-generated illustration. The atlas uses <a href="${asset('assets/licenses/Cinzel.txt')}">Cinzel</a> and <a href="${asset('assets/licenses/Roboto.txt')}">Roboto</a> typefaces.</p></aside></div></div></div>`;
  const group=(node,items)=>document.getElementById(node).insertAdjacentHTML('beforeend',`<div class="source-links">${items.map(([name,url])=>`<a href="${esc(url)}" target="_blank" rel="noopener">${esc(name)}</a>`).join('')}</div>`);
  group('corridors',journeys.routes.map(r=>[r.name,r.source]));
  group('focus',[['Hong Kong land geometry · aknopla','https://github.com/aknopla/hk-terrestrial-geojson/tree/edac2ad82e9465ff80ff4b81edb793c9a98a4439'],['CSDI Portal terms','https://portal.csdi.gov.hk/csdi-webpage/doc/TNC']]);
  group('mountains',journeys.mountains.map(p=>[p.name,p.source]));
}
function showError(error){
  console.error(error);
  const message=$('#startup-status');
  if(message){
    message.textContent='The interactive map could not start. You can still view the terrain map.';
    const retry=document.createElement('button');
    retry.className='solid-button';
    retry.textContent='Retry';
    retry.onclick=()=>location.reload();
    message.after(retry);
  }else{
    app.innerHTML='<div class="error-box"><h1>This atlas page could not load.</h1><button class="solid-button">Retry</button></div>';
    app.querySelector('button').onclick=()=>location.reload();
  }
}

let navigation=0,mapDisplayed=false;
const scrollPositions=new Map();
async function present(route,focus=false){
  const previous=viewAddresses.get(route.page);
  if(page===route.page&&previous===route.address)return;
  const resume=previous===route.address,revision=++navigation;
  const current=()=>revision===navigation;
  if(page)scrollPositions.set(page,window.scrollY);
  for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
  page=route.page;
  viewAddresses.set(page,route.address);
  document.body.dataset.page=page;
  document.title='Shanhe Atlas · '+titles[page];
  for(const link of document.querySelectorAll('#header [data-section]')){
    const section=link.dataset.section;
    if(section===page)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
    link.href=viewAddresses.get(section)||href(section==='atlas'?'':section);
  }
  const view=page==='atlas'?atlasView:paperView;
  if(app.firstChild!==view)app.replaceChildren(view);
  if(map){
    if(page!=='atlas'){map.finishFlight();map.signal(null);map.clearThemeFade();railGuide?.pauseTrace();}
    map.paused=page!=='atlas';
  }
  try{
    if(page==='atlas'){
      atlasReady??=loadData().then(facts=>{
        data=Object.assign(data||{},facts);
        return makeAtlas();
      }).catch(error=>{atlasReady=null;throw error;});
      await atlasReady;
      if(!current())return;
      map.paused=false;map.resize();
      if(!resume||!mapDisplayed){
        mapDisplayed=false;
        await restoreMapRoute(route.params,current);
        if(!current())return;
        mapDisplayed=true;
      }
      map.request();
    }else if(page==='gazetteer'){
      const catalog=await loadPlaces();
      if(!current())return;
      data??=catalog;makeGazetteer(route.params);
    }else{
      const journeys=await loadJourneys();
      if(!current())return;
      makeSources(journeys);
    }
    const cover=$('#atlas-cover');
    if(cover&&page==='atlas')await new Promise(requestAnimationFrame);
    if(!current())return;
    cover?.remove();
    const article=route.fragment&&document.getElementById(route.fragment);
    if(article)article.scrollIntoView();
    else window.scrollTo(0,resume?(scrollPositions.get(page)||0):0);
    if(focus){
      const heading=view.querySelector('h1');
      if(heading?.getClientRects().length){heading.tabIndex=-1;heading.focus({preventScroll:true});}
      else if(page==='atlas')map.canvas.focus({preventScroll:true});
    }
  }catch(error){if(current())showError(error);}
}

function navigate(address,resume=false){
  let route=viewRoute(address);
  if(!route)return false;
  if(resume&&viewAddresses.has(route.page))route=viewRoute(viewAddresses.get(route.page));
  if(route.address!==location.href)history.pushState(null,'',route.address);
  present(route,true);
  return true;
}
document.addEventListener('click',event=>{
  const link=event.target.closest('a[href]');
  if(!link||event.defaultPrevented||event.button!==0||event.metaKey||event.ctrlKey||event.altKey||event.shiftKey)return;
  if(link.hasAttribute('download')||(link.target&&link.target!=='_self'))return;
  if(navigate(link.href,link.matches('[data-section], .brand, .page-kicker a')))event.preventDefault();
});
const followHistory=()=>{const route=viewRoute();if(route)present(route,true);};
addEventListener('popstate',followHistory);
addEventListener('hashchange',followHistory);
present(viewRoute()||{page:document.body.dataset.page,params:new URLSearchParams(),fragment:'',address:location.href});
