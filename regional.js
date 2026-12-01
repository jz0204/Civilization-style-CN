import {escapeHTML as esc, displayName, candidates, href} from './atlas-data.js';
import {themes,themeById,valueText} from './themes.js';
import {icon} from './icons.js';

const localArt={
  '1790630':['xian-bell-tower','Xi’an Bell Tower'],
  '1816670':['beijing','Beijing’s Forbidden City'],
  '1796236':['shanghai','Shanghai’s Huangpu riverfront'],
  '1815286':['chengdu','Chengdu’s Anshun Bridge'],
  '1280737':['lhasa','Lhasa’s Potala Palace']
};
export function landmarkCities(data){
  return Object.keys(localArt).map(id=>data.byKey.get('cities:'+id)).filter(Boolean).sort((a,b)=>a.lon-b.lon);
}
export function cityIllustration(p){
  const art=p.type==='cities'&&localArt[p.id];
  return art?`<div class="card-art city-illustration" data-art="${art[0]}" role="img" aria-label="Atlas illustration of ${esc(art[1])}"></div>`:'';
}
export function themeOptions(){
  const groups=Map.groupBy?Map.groupBy(themes,t=>t.group):themes.reduce((m,t)=>m.set(t.group,[...(m.get(t.group)||[]),t]),new Map());
  return [...groups].map(([group,items])=>`<optgroup label="${esc(group)}">${items.map(t=>`<option value="${t.id}">${esc(t.name)}</option>`).join('')}</optgroup>`).join('');
}
const measure=(a,p,id)=>valueText(themeById.get(id),a.value(id,p));
export function selectionMetric(analysis,p,id){
  if(id==='terrain'){
    return `<div class="local-strip"><span>Local climate</span><b>${esc(measure(analysis,p,'temp'))}</b><b>${esc(measure(analysis,p,'rain'))}</b></div>`;
  }
  const t=themeById.get(id),where=t.scope==='Province'?(analysis.provinceOf(p)?.name||'Province'):t.scope;
  return `<div class="metric-strip"><span>${esc(t.name)} · ${esc(where)}</span><strong>${esc(measure(analysis,p,id))}</strong></div>`;
}
function rows(analysis,p,ids){
  return ids.map(id=>{const t=themeById.get(id);return `<div><dt>${esc(t.name)}</dt><dd>${esc(measure(analysis,p,id))}</dd></div>`;}).join('');
}
export function regionalDetails(analysis,p){
  const region=analysis.provinceOf(p);
  const cropIds=['rice','wheat','maize'],maximum=Math.max(1,...cropIds.map(k=>analysis.value(k,p)).filter(Number.isFinite));
  return `<section class="local-details"><h3>Surrounding hex</h3><dl class="facts">${rows(analysis,p,['temp','rain','residents','rail','fuel'])}</dl>
  <h4>Grain production <span>2020 · modeled tonnes</span></h4><div class="crop-bars">${cropIds.map((id,i)=>{
    const value=analysis.value(id,p);
    return `<div><span>${['Rice','Wheat','Maize'][i]}</span><i><b style="width:${Number.isFinite(value)?Math.max(0,value/maximum*100):0}%;background:${themeById.get('grain').colors[i]}"></b></i><strong>${Number.isFinite(value)?value.toLocaleString('en-US'):'No record'}</strong></div>`;
  }).join('')}</div>${region?`<h3>${esc(region.name)} <small>Province-level figures · 2024</small></h3><dl class="facts">${rows(analysis,p,['grp','grp_per_person_cny','services_pct','invention_grants','state_museums'])}</dl>`:''}
  <a class="method-link" href="${href('sources')}">Sources and estimation methods ${icon('arrow-up-right',13)}</a></section>`;
}
const compareMetrics=[
  ['Local population cell · 2020',['density']],
  ['Surrounding hex',['height','temp','rain','residents','grain','rice','wheat','maize','rail','energy','fuel']],
  ['Province · 2024',['grp','grp_per_person_cny','secondary_pct','services_pct','invention_grants','state_museums']]
];
export function openComparison(data,initial,locate){
  const dialog=document.querySelector('#compare-modal');
  const analysis=data.analysis,initialPlace=initial||data.byKey.get('cities:1790630');
  const picks=[initialPlace,data.byKey.get(initialPlace.id==='1280737'?'cities:1796236':'cities:1280737')];
  let changing=-1;
  function render(){
    dialog.innerHTML=`<div class="modal-top"><h2>Compare places</h2><button class="icon-button close-modal" aria-label="Close comparison">${icon('x')}</button></div>
    <div class="compare-body"><div class="compare-heads">${picks.map((p,i)=>`<section><div class="compare-location"><strong>${esc(displayName(p))}</strong><button data-change="${i}" aria-label="Change ${i?'second':'first'} place" title="Change place">${icon('search',16)}</button></div><small>${esc(analysis.provinceOf(p)?.name||'Outside provincial series')}</small><button class="map-jump" data-jump="${i}">${icon('map-pin',12)} Show on map</button></section>`).join('')}</div>
    <div id="compare-find" hidden><input id="compare-query" type="search" placeholder="Search places…" aria-label="Find a comparison place"><div id="compare-hits"></div></div>
    <table class="comparison-table"><thead><tr><th>Measure</th>${picks.map(p=>`<th>${esc(displayName(p))}</th>`).join('')}</tr></thead><tbody>${compareMetrics.map(([label,ids])=>`<tr class="comparison-group"><th colspan="3">${label}</th></tr>`+ids.map(id=>{
      const t=themeById.get(id);return `<tr><th scope="row">${esc(t.name)}${t.scope==='Hex'?`<small>${esc(t.year)}</small>`:''}</th>${picks.map((p,i)=>id==='density'?`<td data-density="${i}">${analysis.density.values?esc(measure(analysis,p,id)):'Loading…'}</td>`:`<td>${esc(measure(analysis,p,id))}</td>`).join('')}</tr>`;
    }).join('')).join('')}</tbody></table></div>`;
    dialog.querySelectorAll('[data-jump]').forEach(b=>b.onclick=()=>{dialog.close();locate(picks[Number(b.dataset.jump)]);});
    dialog.querySelectorAll('[data-change]').forEach(b=>b.onclick=()=>{
      changing=Number(b.dataset.change);
      const wrap=dialog.querySelector('#compare-find'),input=dialog.querySelector('#compare-query');
      wrap.hidden=false;input.value='';input.focus();search();
    });
    function search(){
      const input=dialog.querySelector('#compare-query'),hits=candidates(data,input.value,6);
      const output=dialog.querySelector('#compare-hits');
      output.innerHTML=hits.length?hits.map((p,i)=>`<button data-pick="${i}">${esc(displayName(p))}<small>${esc(p.province||p.category||p.fuel||'')}</small></button>`).join(''):'<p>No matching places.</p>';
      const choose=i=>{picks[changing]=hits[i];render();dialog.querySelector('[data-change="'+changing+'"]').focus();};
      output.querySelectorAll('[data-pick]').forEach(b=>b.onclick=()=>choose(Number(b.dataset.pick)));
      input.onkeydown=e=>{if(e.key==='Enter'&&hits.length){e.preventDefault();choose(0);}};
    }
    dialog.querySelector('#compare-query').oninput=search;
  }
  render();dialog.showModal();
  if(!analysis.density.values){
    const update=available=>dialog.querySelectorAll('[data-density]').forEach(cell=>{
      cell.textContent=available?measure(analysis,picks[Number(cell.dataset.density)],'density'):'Unavailable';
    });
    analysis.density.load().then(()=>update(true),()=>update(false));
  }
}
