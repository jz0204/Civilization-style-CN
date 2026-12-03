import {displayName, escapeHTML as esc, replaceViewParams, setMapParam} from './atlas-data.js';
import {icon} from './icons.js';

export function railStationsFor(data,p){
  if(p.type==='stations')return [p];
  if(p.type!=='cities')return [];
  return data.places.stations.filter(station=>station.city===p.name);
}
function railPaths(map){
  if(map.railPaths)return map.railPaths;
  map.railPaths=new Map();
  for(const route of map.data.routes.values()){
    const path=new Path2D();
    route.stations.forEach((p,i)=>{const xy=map.project(p.lon,p.lat);if(i)path.lineTo(xy.x,xy.y);else path.moveTo(xy.x,xy.y);});
    map.railPaths.set(route.id,path);
  }
  return map.railPaths;
}
export function drawCorridors(ctx,map){
  const paths=railPaths(map),focus=map.railRoute;
  const ordered=[...map.data.routes.values()].filter(r=>r!==focus);if(focus)ordered.push(focus);
  ctx.save();ctx.setLineDash([]);ctx.lineCap='round';ctx.lineJoin='round';
  for(const route of ordered){
    const active=route===focus,path=paths.get(route.id);
    ctx.globalAlpha=(focus&&!active)||map.travelLegs ? .25 : .95;
    ctx.lineWidth=(active?6:3.7)/map.scale;ctx.strokeStyle='#fff3d2';ctx.stroke(path);
    ctx.lineWidth=(active?3.4:1.8)/map.scale;ctx.strokeStyle=route.color;ctx.stroke(path);
  }
  const parts=map.travelLegs||(focus?[{route:focus.id,stops:focus.stops}]:[]);
  ctx.globalAlpha=1;
  for(const leg of parts){
    const route=map.data.routes.get(leg.route);
    const points=leg.stops.map(id=>{const p=map.data.byKey.get('stations:'+id);return map.project(p.lon,p.lat);});
    if(map.travelLegs){
      const path=new Path2D();points.forEach((p,i)=>i?path.lineTo(p.x,p.y):path.moveTo(p.x,p.y));
      ctx.strokeStyle='#fff4d4';ctx.lineWidth=6/map.scale;ctx.stroke(path);
      ctx.strokeStyle=route.color;ctx.lineWidth=3.4/map.scale;ctx.stroke(path);
    }
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],dx=b.x-a.x,dy=b.y-a.y;
      if(Math.hypot(dx,dy)*map.scale<52)continue;
      ctx.save();ctx.translate((a.x+b.x)/2,(a.y+b.y)/2);ctx.rotate(Math.atan2(dy,dx));ctx.scale(1/map.scale,1/map.scale);
      ctx.beginPath();ctx.moveTo(-3,-3.5);ctx.lineTo(2,0);ctx.lineTo(-3,3.5);ctx.strokeStyle=route.color;ctx.lineWidth=2;ctx.stroke();ctx.restore();
    }
  }
  ctx.restore();
}
export function drawStations(ctx,map){
  const route=map.railRoute,active=map.railStation;
  const planned=map.travelLegs?.flatMap(leg=>leg.stops);
  const stops=planned?[...new Set(planned)].map(id=>map.data.byKey.get('stations:'+id)):route?route.stations:map.data.places.stations;
  const labels=[];
  for(const p of stops){
    const {x,y}=map.screenGeo(p);
    if(x<0||y<0||x>map.w||y>map.h)continue;
    const shared=p.routes.length>1,selected=p===active;
    const terminal=p.routes.some(id=>{const list=map.data.routes.get(id).stops;return list[0]===p.id||list.at(-1)===p.id;});
    if(!route&&!planned&&map.zoom<1.3&&!shared&&!terminal)continue;
    const r=selected?8:shared?5.8:terminal?5:3.6;
    ctx.save();ctx.fillStyle=selected?'#f8ce73':'#fff8e5';ctx.strokeStyle=route?.color||'#384e4e';ctx.lineWidth=selected?2.8:1.8;
    ctx.beginPath();
    if(terminal&&!shared)ctx.roundRect(x-r,y-r,r*2,r*2,1.5);else ctx.arc(x,y,r,0,Math.PI*2);
    ctx.fill();ctx.stroke();
    if(shared||selected){ctx.beginPath();ctx.arc(x,y,r*.43,0,Math.PI*2);ctx.fillStyle=ctx.strokeStyle;ctx.fill();}
    ctx.restore();map.hits.push({p,x:x-r-3,y:y-r-3,w:(r+3)*2,h:(r+3)*2});
    const planLabel=planned&&(shared||p.id===planned[0]||p.id===planned.at(-1));
    if(planLabel||route&&(selected||shared||terminal)&&(!active||selected||Math.hypot(x-map.screenGeo(active).x,y-map.screenGeo(active).y)>72))labels.push({p,x,y,r,selected});
  }
  const occupied=[];
  for(const {p,x,y,r,selected} of labels.sort((a,b)=>Number(b.selected)-Number(a.selected))){
    ctx.save();ctx.font=(selected?'600 12px':'500 11px')+' AtlasSans,sans-serif';
    const width=ctx.measureText(p.name).width+10,left=Math.max(2,Math.min(x+r+4,map.w-width-2)),top=y-18;
    const box={left,top,right:left+width,bottom:top+17};
    if(occupied.some(b=>box.left<b.right&&box.right>b.left&&box.top<b.bottom&&box.bottom>b.top)){ctx.restore();continue;}
    occupied.push(box);ctx.fillStyle=selected?'#273c38':'#f5eddafa';ctx.beginPath();ctx.roundRect(left,top,width,17,3);ctx.fill();
    ctx.fillStyle=selected?'#fff1d3':'#343c32';ctx.textAlign='left';ctx.textBaseline='middle';ctx.fillText(p.name,left+5,top+8.5);ctx.restore();
  }
}
// A state includes the arrival corridor so a change of train is counted at the actual station.
export function findConnection(routes,from,to){
  if(from===to)return [];
  const neighbors=new Map();
  for(const route of routes.values()){
    route.stops.forEach((id,index)=>{
      if(!neighbors.has(id))neighbors.set(id,[]);
      for(const next of [route.stops[index-1],route.stops[index+1]]){
        if(next)neighbors.get(id).push({id:next,route:route.id});
      }
    });
  }
  const frontier=[{id:from,route:null,changes:0,hops:0,previous:null}],settled=new Set();
  while(frontier.length){
    frontier.sort((a,b)=>a.changes-b.changes||a.hops-b.hops);
    const item=frontier.shift(),key=item.id+'/'+item.route;
    if(settled.has(key))continue;
    settled.add(key);
    if(item.id===to){
      const legs=[];
      for(let end=item;end.previous;){
        const route=end.route,stops=[end.id];
        do{end=end.previous;stops.unshift(end.id);}while(end.previous&&end.route===route);
        legs.unshift({route,stops});
      }
      return legs;
    }
    for(const edge of neighbors.get(item.id)||[]){
      if(settled.has(edge.id+'/'+edge.route))continue;
      frontier.push({...edge,changes:item.changes+Number(Boolean(item.route&&item.route!==edge.route)),hops:item.hops+1,previous:item});
    }
  }
  return null;
}
export class RailGuide{
  constructor(node,map,visibility,record){
    this.node=node;this.map=map;this.data=map.data;this.visibility=visibility;this.record=record;
    this.from='xian-north';this.to='hong-kong-west-kowloon';
    this.token=map.canvas.parentElement.querySelector('.rail-token');
    this.canTrace=CSS.supports('offset-path','path("M 0 0 L 10 10")');
    map.motion.addEventListener('change',()=>{if(map.motion.matches)this.clearTrace();});
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.pauseTrace();});
    node.addEventListener('change',e=>{
      if(e.target.id==='route-choice')this.open(e.target.value);
      if(e.target.id==='rail-from'||e.target.id==='rail-to'){
        if(e.target.id==='rail-from')this.from=e.target.value;else this.to=e.target.value;
        this.open('planner');
        this.node.querySelector('#'+e.target.id)?.focus({preventScroll:true});
      }
    });
    node.addEventListener('click',e=>{
      const b=e.target.closest('button');if(!b)return;
      if(b.hasAttribute('data-close-rail'))this.close();
      else if(b.hasAttribute('data-trace'))this.toggleTrace();
      else if(b.hasAttribute('data-plan'))this.open('planner');
      else if(b.hasAttribute('data-overview'))this.open('network');
      else if(b.dataset.route)this.open(b.dataset.route,b.dataset.station);
      else if(b.dataset.stop)this.choose(b.dataset.stop);
      else if(b.dataset.step){
        const route=map.railRoute,index=route.stations.indexOf(map.railStation);
        const next=route.stations[index+Number(b.dataset.step)];if(next)this.choose(next.id);
      }else if(b.hasAttribute('data-station-record'))this.record(map.railStation);
    });
  }
  open(id='network',stopId=null,{fit=true,update=true,animate=true}={}){
    this.clearTrace();
    const route=this.data.routes.get(id)||null;
    const station=route?.stations.find(p=>p.id===stopId)||route?.stations[0]||null;
    this.planning=id==='planner';
    this.map.travelLegs=this.planning?findConnection(this.data.routes,this.from,this.to):null;
    this.map.railGuideOpen=true;this.map.railRoute=route;this.map.railStation=station;
    this.map.flags.railways=true;this.node.hidden=false;this.visibility(true);
    if(fit){
      const planned=this.map.travelLegs?.flatMap(leg=>leg.stops.map(id=>this.data.byKey.get('stations:'+id)));
      this.map.framePlaces(route?.stations||(planned?.length?planned:this.data.places.stations),animate);
    }
    if(update)replaceViewParams('atlas',{
      rail:this.planning?'planner':route?.id||'network',stop:stopId&&station?.id===stopId?stopId:null,
      from:this.planning?this.from:null,to:this.planning?this.to:null
    });
    this.render();this.map.request();
  }
  showStation(p,options){
    const id=p.routes.includes(this.map.railRoute?.id)?this.map.railRoute.id:p.routes[0];
    this.open(id,p.id,options);
  }
  choose(id){
    const place=this.map.railRoute?.stations.find(p=>p.id===id);if(!place)return;
    this.clearTrace();
    this.map.railStation=place;setMapParam('stop',id);
    this.map.revealRailStop(place);this.map.signal(place);this.render();this.map.request();
    this.node.querySelector('[aria-current="step"]')?.focus({preventScroll:true});
  }
  close(update=true){
    this.clearTrace();this.map.signal(null);
    this.node.hidden=true;this.map.travelLegs=null;this.map.railGuideOpen=false;this.map.railRoute=null;this.map.railStation=null;
    if(update)replaceViewParams('atlas',{rail:null,stop:null,from:null,to:null});
    this.visibility(false);this.map.request();
  }
  clearTrace(){
    this.trace?.animation?.cancel();
    this.trace=null;this.token.hidden=true;
    this.updateTraceControl();
  }
  pauseTrace(){
    if(this.trace?.animation.playState==='running'){
      this.trace.animation.pause();this.updateTraceControl();
    }
  }
  positionTrace(){
    if(!this.trace)return;
    const path=this.trace.stations.map((station,i)=>{
      const {x,y}=this.map.screenGeo(station);return (i?'L':'M')+x.toFixed(2)+' '+y.toFixed(2);
    }).join(' ');
    if(path!==this.trace.path){
      this.trace.path=path;this.token.style.offsetPath='path("'+path+'")';
    }
  }
  toggleTrace(){
    if(!this.canTrace||this.map.motion.matches)return;
    if(this.trace){
      const player=this.trace.animation;
      if(player.playState==='running')this.pauseTrace();
      else{
        if(player.playState==='finished')this.map.framePlaces(this.trace.stations);
        player.play();this.updateTraceControl();
      }
      return;
    }
    const stops=this.map.travelLegs?.flatMap(leg=>leg.stops)??this.map.railRoute?.stops??[];
    const stations=stops.filter((id,i)=>i===0||stops[i-1]!==id).map(id=>this.data.byKey.get('stations:'+id));
    if(stations.length<2)return;
    this.trace={stations,path:null};
    this.map.framePlaces(stations);
    this.positionTrace();this.token.hidden=false;
    const animation=this.token.animate([{offsetDistance:'0%'},{offsetDistance:'100%'}],
      {duration:Math.min(14000,Math.max(5000,stations.length*720)),easing:'linear',fill:'forwards'});
    this.trace.animation=animation;
    animation.onfinish=()=>this.updateTraceControl();
    this.updateTraceControl();
  }
  updateTraceControl(){
    const button=this.node.querySelector('[data-trace]');if(!button)return;
    const state=this.trace?.animation?.playState;
    const noun=this.planning?'connection':'corridor';
    button.dataset.state=state||'idle';
    button.querySelector('span').textContent=state==='running'?'Pause trace':state==='paused'?'Resume trace':state==='finished'?'Replay '+noun:'Trace '+noun;
    const status=button.nextElementSibling;
    const stops=this.trace?.stations;
    status.textContent=!stops?'':state==='finished'?stops.at(-1).name:stops[0].name+' → '+stops.at(-1).name;
  }
  traceControl(){
    if(!this.canTrace)return '';
    return `<div class="trace-control"><button data-trace><i aria-hidden="true"></i><span>Trace ${this.planning?'connection':'corridor'}</span></button><small></small></div>`;
  }
  render(){
    const routes=[...this.data.routes.values()],route=this.map.railRoute,station=this.map.railStation;
    const title='<div class="rail-heading"><span>'+icon('train',16)+' Passenger rail atlas</span><button class="icon-button" data-close-rail aria-label="Close rail atlas">'+icon('x',16)+'</button></div>';
    const select=`<label class="rail-select"><span class="sr-only">Rail corridor</span><select id="route-choice"><option value="network">All corridors</option>${routes.map(r=>`<option value="${r.id}" ${r===route?'selected':''}>${esc(r.name)}</option>`).join('')}</select>${icon('chevron-down',14)}</label>`;
    const key='<p class="rail-map-key"><i></i>Schematic corridor <b>◎</b> Shared station</p>';
    if(this.planning){
      const stations=[...this.data.places.stations].sort((a,b)=>a.name.localeCompare(b.name));
      const options=value=>stations.map(p=>`<option value="${p.id}" ${p.id===value?'selected':''}>${esc(p.name)} · ${esc(p.zh)}</option>`).join('');
      const legs=this.map.travelLegs,find=id=>this.data.byKey.get('stations:'+id).name;
      const result=legs?.length?`<p class="rail-plan-count">${legs.length} corridor${legs.length===1?'':'s'} · ${legs.length-1} transfer${legs.length===2?'':'s'}</p><ol class="rail-plan-legs">${legs.map((leg,i)=>{
        const r=this.data.routes.get(leg.route);return `<li style="--route:${r.color}"><button data-route="${r.id}" data-station="${leg.stops[0]}">${esc(r.name)} ${icon('chevron-right',12)}</button><span>${esc(find(leg.stops[0]))} → ${esc(find(leg.stops.at(-1)))}</span>${i<legs.length-1?`<small>Change at ${esc(find(leg.stops.at(-1)))}</small>`:''}</li>`;
      }).join('')}</ol>`:`<p>${this.from===this.to?'Origin and destination are the same station.':'No connection in the selected corridors.'}</p>`;
      this.node.innerHTML=title+`<div class="rail-planner"><button data-overview class="back-to-routes">${icon('arrow-left',12)} All corridors</button><h2>Find a connection</h2><label>From<select id="rail-from">${options(this.from)}</select></label><label>To<select id="rail-to">${options(this.to)}</select></label>${result}${legs?.length?this.traceControl():''}<p class="rail-plan-note">Fewest same-station transfers across the nine corridors, then fewest selected stops.</p></div>`+key;
      return;
    }
    if(!route){
      const n=this.data.places.stations.length;
      this.node.innerHTML=title+select+`<div class="rail-overview"><h2>China by rail <small lang="zh">铁路</small></h2><p>${routes.length} corridors · ${n} selected stations</p><button data-plan class="plan-action">${icon('route',15)} Find a connection ${icon('arrow-right',14)}</button><div class="rail-route-list">${routes.map(r=>`<button data-route="${r.id}" style="--route:${r.color}"><i></i><span>${esc(r.name)}</span>${icon('chevron-right',14)}</button>`).join('')}</div></div>`+key;
      return;
    }
    this.node.style.setProperty('--route',route.color);
    const index=route.stations.indexOf(station),others=station.routes.filter(id=>id!==route.id);
    this.node.innerHTML=title+select+`<div class="rail-itinerary"><div class="rail-subtitle"><strong lang="zh">${esc(route.zh)}</strong><span>${esc(route.kind)} · ${route.stops.length} selected stops</span></div><p class="rail-description">${esc(route.note)}</p>
    ${this.traceControl()}<ol class="rail-stops" aria-label="Selected stations in travel order">${route.stations.map(p=>`<li class="${p.routes.length>1?'interchange':''}"><button data-stop="${p.id}" ${p===station?'aria-current="step"':''}><i></i><span>${esc(p.name)}</span><small lang="zh">${esc(p.zh)}</small></button></li>`).join('')}</ol>
    <div class="rail-current"><div><strong>${esc(displayName(station))}</strong><button data-station-record aria-label="Station details for ${esc(station.name)}">${icon('book-open',15)}</button></div>
    ${others.length?`<div class="transfer-list"><span>Transfer here</span>${others.map(id=>{const r=this.data.routes.get(id);return `<button data-route="${id}" data-station="${station.id}" style="--transfer:${r.color}">${esc(r.name)} ${icon('chevron-right',10)}</button>`;}).join('')}</div>`:''}
    <div class="rail-steps"><button data-step="-1" aria-label="Previous station" ${index===0?'disabled':''}>${icon('arrow-left',14)}</button><span>Stop ${index+1} of ${route.stops.length}</span><button data-step="1" aria-label="Next station" ${index===route.stops.length-1?'disabled':''}>${icon('arrow-right',14)}</button></div></div></div>`+key;
    const list=this.node.querySelector('.rail-stops'),current=list.querySelector('[aria-current]');
    if(current)list.scrollTop+=current.getBoundingClientRect().top-list.getBoundingClientRect().top-(list.clientHeight-current.offsetHeight)/2;
  }
}
