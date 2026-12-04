import { renderBuildingDetail } from './building-detail.js';

const $=id=>document.getElementById(id);
const svg=$('map');
const ns='http://www.w3.org/2000/svg';
const zones=['机场红线内','>85 dB','80–85 dB','75–80 dB','70–75 dB','行政全域'];
const fullScope=zones.length-1;
const zoneOrder=[fullScope,0,1,2,3,4];
const groups=[
  ['住宅建筑面积',['集体住宅','国有住宅']],
  ['非住宅用地面积',['集体非住宅','国有非住宅','学校','医院','养老院']],
  ['征地面积',['集体非建设用地','集体建设用地']]
];
const kinds=['集体住宅','国有住宅','集体非住宅','国有非住宅','学校','医院','养老院','集体非建设用地','集体建设用地'];
const colors=['#8ebcda','#83b5d4','#90c3bf','#96c6b8','#bfb2d1','#d0b1b9','#d1bf9b','#adca88','#9dbfa9'];
const palette=['#c85963','#d88850','#d3a449','#c2ad65'];
const catalog=[['buildings','建筑','#708ca4'],['noise','起降噪声线','#dc9a4e'],['parcels','地块','#60a3c3'],['redline','机场红线','#ca4957'],['boundaries','行政区界','#319486'],['tiles','影像底图','#8799b4']];
const number=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:0});
const state={village:-1,selected:null,selectedBuilding:null,parcelContext:null,villageZone:fullScope,parcelZone:fullScope,center:[0,0],resolution:2};
let data,scopeRows=[];
let dataDirectory='./';
const buildingCache=new Map();
const buildingHitContext=document.createElement('canvas').getContext('2d');
let buildingRows=[],buildingRequest=0;
function element(tag,attributes,parent){
  const node=document.createElementNS(ns,tag);
  for(const [key,value] of Object.entries(attributes))node.setAttribute(key,value);
  parent.append(node);
  return node;
}
function drawPath(parent,d,fill,stroke,width,extra={}){
  return element('path',{d,fill,stroke,'stroke-width':width,...extra},parent);
}
function scopeName(){
  return data.villages[state.village]?.name||$('town').value;
}
function showDetailBody(backLabel){
  $('detail').hidden=false;
  $('parcelList').hidden=true;
  $('detailBody').hidden=false;
  $('listBack').hidden=!backLabel;
  if(backLabel)$('listBack').textContent=backLabel;
}
function activateParcel(parcel,fromList=false,zone=state.villageZone,focusBuildingId){
  state.selected=parcel;
  state.selectedBuilding=null;
  state.parcelContext=null;
  state.parcelZone=zone;
  $('selection').replaceChildren();
  drawPath($('selection'),parcel.path,'#2675e650','white',5);
  drawPath($('selection'),parcel.path,'none','#388bff',2.5);
  const [left,top,right,bottom]=parcel.bounds;
  element('text',{x:(left+right)/2,y:(top+bottom)/2,class:'map-label','text-anchor':'middle'},$('selection')).textContent=parcel.id;
  $('detailTitle').textContent='地块详情';
  showDetailBody(fromList?'‹ 返回清单':null);
  renderStats(true,focusBuildingId);
  $('detailBody').scrollTop=0;
  if(fromList){
    const availableWidth=Math.max(140,svg.clientWidth-$('sidebar').offsetWidth-$('detail').offsetWidth-130);
    state.resolution=Math.min(state.resolution,Math.max(0.7,(right-left)/availableWidth,(bottom-top)/(svg.clientHeight*0.35)));
    state.center=[(left+right)/2,(top+bottom)/2];
    refreshView();
  }
  keepSelectionVisible(parcel.bounds);
  updateMapLabels();
}
function activateBuilding(building,town=$('town').value,parcelContext=null){
  state.selected=null;
  state.selectedBuilding=building;
  state.parcelContext=parcelContext;
  $('selection').replaceChildren();
  drawPath($('selection'),building.path,'#1766e66b','white',4);
  drawPath($('selection'),building.path,'none','#236ce0',2);
  $('detailTitle').textContent='建筑属性';
  showDetailBody(parcelContext?'‹ 返回地块':null);
  renderBuildingDetail($('detailBody'),building,town);
  if(parcelContext){
    centerBuilding(building.bounds);
    $('listBack').focus({preventScroll:true});
  }else keepSelectionVisible(building.bounds);
}
function centerBuilding([left,top,right,bottom]){
  const map=svg.getBoundingClientRect();
  const panel=$('detail').getBoundingClientRect();
  const sidebar=$('sidebar').getBoundingClientRect();
  // Center in the visible map area between the panels, or above the portrait panel.
  const landscape=map.width>800;
  const visibleRight=landscape?panel.left:map.right;
  const visibleBottom=landscape?map.bottom:panel.top;
  const visibleLeft=sidebar.width&&sidebar.top<visibleBottom&&sidebar.right+100<visibleRight
    ? sidebar.right:map.left;
  const width=visibleRight-visibleLeft;
  const height=visibleBottom-map.top;
  const resolution=Math.max(0.12,(right-left)/Math.min(160,width*0.65),
    (bottom-top)/Math.min(160,height*0.55));
  state.resolution=resolution;
  state.center=[(left+right)/2+(map.left+map.width/2-visibleLeft-width/2)*resolution,
    (top+bottom)/2+(map.height-height)*resolution/2];
  refreshView();
}
function keepSelectionVisible([left,top,right,bottom]){
  const mapBounds=svg.getBoundingClientRect();
  const detailBounds=$('detail').getBoundingClientRect();
  const position=svg.createSVGPoint();
  position.x=(left+right)/2;
  position.y=(top+bottom)/2;
  const screen=position.matrixTransform(svg.getScreenCTM());
  if(screen.x>=detailBounds.left&&screen.y>=detailBounds.top&&screen.y<=detailBounds.bottom){
    const targetX=svg.clientWidth>800?detailBounds.left-54:mapBounds.left+svg.clientWidth/2;
    const targetY=svg.clientWidth>800?screen.y:detailBounds.top-24;
    state.center[0]+=(screen.x-targetX)*state.resolution;
    state.center[1]+=(screen.y-targetY)*state.resolution;
    refreshView();
  }
}
function closeDetail(){
  state.selected=null;
  state.selectedBuilding=null;
  state.parcelContext=null;
  $('selection').replaceChildren();
  $('detail').hidden=true;
  $('parcelList').hidden=true;
  $('listBack').hidden=true;
}
function inParcelListFlow(){
  return !$('parcelList').hidden||(!$('listBack').hidden&&(state.selected||state.parcelContext?.fromList));
}
function parcelsInRange(){
  return scopeRows.filter(parcel=>parcel.totals[state.villageZone].intersects);
}
function showParcelList(restore=false){
  const previous=restore?state.selected?.id:null;
  const offset=restore?$('parcelItems').scrollTop:0;
  closeDetail();
  $('detailTitle').textContent='地块清单';
  $('detail').hidden=false;
  $('detailBody').hidden=true;
  $('parcelList').hidden=false;
  const rows=parcelsInRange();
  $('listSummary').textContent=scopeName()+' · '+zones[state.villageZone]+' · '+rows.length+' 宗';
  const items=$('parcelItems');
  items.replaceChildren();
  for(const parcel of rows){
    const button=document.createElement('button');
    button.type='button';
    button.dataset.id=parcel.id;
    const heading=document.createElement('strong');
    heading.textContent=parcel.id;
    const caption=document.createElement('span');
    caption.textContent=data.villages[parcel.village].name+' · '+kinds[parcel.kind];
    const area=document.createElement('small');
    area.textContent=number.format(parcel.totals[state.villageZone].land)+' ㎡';
    button.append(heading,area,caption);
    button.onclick=()=>{
      const layer=$('layerList').querySelector('input[aria-label="地块"]');
      if(!layer.checked)layer.click();
      activateParcel(parcel,true);
      $('listBack').focus({preventScroll:true});
    };
    items.append(button);
  }
  if(!rows.length)items.textContent='当前范围内没有地块';
  items.scrollTop=offset;
  items.querySelector('[data-id="'+previous+'"]')?.focus({preventScroll:true});
}
async function renderParcelBuildings(section,parcel,focusBuildingId){
  const items=section.querySelector('.parcel-building-items');
  const count=section.querySelector('.parcel-building-count');
  const refs=parcel.buildingRefs;
  if(!refs?.length){
    if(refs)count.textContent='共 0 栋';
    items.textContent=refs?'本地块内未查到建筑记录':'暂无地块建筑关联数据';
    return;
  }
  items.textContent='正在加载建筑…';
  try{
    const towns=[...new Set(refs.map(([town])=>town))];
    const datasets=await Promise.all(towns.map(async town=>[town,await getBuildings(town)]));
    if(!section.isConnected||state.selected!==parcel)return;
    const byTown=new Map(datasets);
    items.replaceChildren();
    let shown=0;
    for(const [town,id] of refs){
      const building=byTown.get(town).byId.get(id);
      if(!building)continue;
      const button=document.createElement('button');
      button.type='button';
      const name=document.createElement('strong');
      name.textContent=building.name||'未命名建筑';
      const caption=document.createElement('span');
      caption.textContent=building.address?`${id} · ${building.address}`:id;
      button.append(name,caption);
      button.onclick=()=>activateBuilding(building,town,{
        parcel,fromList:!$('listBack').hidden,zone:state.parcelZone,
        center:[...state.center],resolution:state.resolution
      });
      items.append(button);
      if(id===focusBuildingId&&!section.hidden)button.focus();
      shown++;
    }
    count.textContent=`共 ${shown} 栋`;
    if(!shown)items.textContent='本地块内未查到建筑记录';
  }catch{
    if(!section.isConnected||state.selected!==parcel)return;
    items.textContent='建筑清单加载失败 ';
    const retry=document.createElement('button');
    retry.type='button';
    retry.textContent='重试';
    retry.onclick=()=>renderParcelBuildings(section,parcel,focusBuildingId);
    items.append(retry);
  }
}
function bindParcelTabs(target,focusBuildingId){
  const tabs=[...target.querySelectorAll('[role="tab"]')];
  const panels=tabs.map(tab=>target.querySelector('#'+tab.getAttribute('aria-controls')));
  const parcel=state.selected;
  let buildingsLoaded=false;
  function select(index){
    tabs.forEach((tab,i)=>{
      tab.setAttribute('aria-selected',String(i===index));
      tab.tabIndex=i===index?0:-1;
      panels[i].hidden=i!==index;
    });
    if(index===1&&!buildingsLoaded){
      buildingsLoaded=true;
      renderParcelBuildings(panels[1],parcel,focusBuildingId);
    }
  }
  tabs.forEach((tab,i)=>{
    tab.onclick=()=>select(i);
    tab.onkeydown=event=>{
      const next={ArrowLeft:1-i,ArrowRight:1-i,Home:0,End:1}[event.key];
      if(next===undefined)return;
      event.preventDefault();
      select(next);
      tabs[next].focus();
    };
  });
  select(focusBuildingId?1:0);
}
function renderStats(detail,focusBuildingId){
  const target=$(detail?'detailBody':'stats');
  const rows=detail?[state.selected]:parcelsInRange();
  const zone=detail?state.parcelZone:state.villageZone;
  const sum=field=>number.format(rows.reduce((n,p)=>n+p.totals[zone][field],0));
  const title=detail?state.selected.id:scopeName();
  const context=detail?data.villages[state.selected.village].town+' / '+data.villages[state.selected.village].name
    :$('town').value+' · '+zones[zone];
  const values=Array(9).fill(0);
  for(const row of rows)row.metrics[zone].forEach((n,i)=>values[i]+=n);
  let index=0;
  const kind=detail?`<small>${kinds[state.selected.kind]}</small>`:'';
  const totals=`<div class="totals">
    <div><span>土地面积</span><strong>${sum('land')} <small>㎡</small></strong></div>
    <div><span>建筑面积</span><strong>${sum('built')} <small>㎡</small></strong></div>
    ${detail?'':`<div><span>地块个数</span><strong>${number.format(rows.length)} <small>宗</small></strong></div>
    <div><span>户数（模拟）</span><strong>${sum('households')} <small>户</small></strong></div>`}</div>`;
  const statistics=`
    ${detail?'':'<button class="open-list" type="button" aria-controls="parcelList">查看地块清单 <span aria-hidden="true">›</span></button>'}
    ${detail?'':'<div class="range">统计范围</div>'}<div class="zones" role="group" aria-label="统计范围">${zoneOrder.map(i=>`<button type="button" data-zone="${i}" aria-pressed="${i===zone}">${zones[i]}</button>`).join('')}</div>
    ${groups.map(([label,names])=>`<h3>${label}<small>㎡</small></h3>${names.map(name=>{
      const value=number.format(values[index++]);
      return `<div class="row"><span>${name}</span><b class="${value==='0'?'zero':''}">${value}</b></div>`;
    }).join('')}`).join('')}`;
  target.innerHTML=`<div class="eyebrow">${context}</div><h2>${title}${kind}</h2>${totals}${detail?`
    <div class="parcel-tabs" role="tablist" aria-label="地块详情内容">
      <button type="button" id="parcelStatsTab" role="tab" aria-controls="parcelStatsPanel">统计范围</button>
      <button type="button" id="parcelBuildingsTab" role="tab" aria-controls="parcelBuildingsPanel">地块内建筑</button>
    </div>
    <section id="parcelStatsPanel" role="tabpanel" aria-labelledby="parcelStatsTab">${statistics}</section>
    <section id="parcelBuildingsPanel" role="tabpanel" aria-labelledby="parcelBuildingsTab" tabindex="0" hidden>
      <p class="parcel-building-count"></p>
      <div class="parcel-building-items" aria-live="polite"></div>
    </section>`:statistics}`;
  if(detail)bindParcelTabs(target,focusBuildingId);
  else target.querySelector('.open-list').onclick=()=>showParcelList();
  for(const button of target.querySelectorAll('[data-zone]')){
    button.onclick=()=>{
      state[detail?'parcelZone':'villageZone']=Number(button.dataset.zone);
      renderStats(detail);
      if(!detail&&inParcelListFlow())showParcelList();
      target.querySelector(`[data-zone="${button.dataset.zone}"]`).focus({preventScroll:true});
    };
  }
}
function fitScope(){
  if(!data)return;
  const region=data.villages[state.village]||data.towns.find(t=>t.name===$('town').value);
  const [x,y,right,bottom]=region.bounds;
  const leftInset=svg.clientWidth>600?$('sidebar').offsetWidth+36:0;
  const rightInset=svg.clientWidth>800&&!$('detail').hidden?$('detail').offsetWidth+76:0;
  state.resolution=Math.max((right-x)/Math.max(240,svg.clientWidth-leftInset-rightInset),(bottom-y)/svg.clientHeight)*1.15;
  state.center=[(x+right)/2-(leftInset-rightInset)*state.resolution/2,(y+bottom)/2];
  refreshView();
}
function updateMapLabels(){
  for(const label of svg.querySelectorAll('.map-label')){
    label.setAttribute('font-size',14*state.resolution);
    label.setAttribute('stroke-width',3.5*state.resolution);
  }
}
function refreshView(){
  if(!data)return;
  const width=Math.max(svg.clientWidth,1)*state.resolution,height=Math.max(svg.clientHeight,1)*state.resolution;
  const left=state.center[0]-width/2,top=state.center[1]-height/2;
  svg.setAttribute('viewBox',[left,top,width,height].join(' '));
  updateMapLabels();
  const meters=10**Math.floor(Math.log10(state.resolution*85));
  const step=meters*([5,2,1].find(n=>n*meters/state.resolution<=90)||1);
  $('scale').textContent=step>=1000?step/1000+' km':step+' m';
  $('scale').style.width=step/state.resolution+'px';
  if($('tiles').style.display==='none')return;
  const world=40075016.68557849, zoom=Math.max(7,Math.min(19,Math.round(Math.log2(world*data.scale/(256*state.resolution)))));
  const side=world*data.scale/(2**zoom),originX=(-world/2-data.origin[0])*data.scale,originY=(data.origin[1]-world/2)*data.scale;
  const imagery=$('imagery'), labels=$('osmLabels');
  const existing=new Map([...imagery.children,...labels.children].map(el=>[el.dataset.key,el]));
  for(let x=Math.floor((left-originX)/side);x<=Math.floor((left+width-originX)/side);x++){
    for(let y=Math.floor((top-originY)/side);y<=Math.floor((top+height-originY)/side);y++){
      const tile=[zoom,x,y].join('/');
      const attrs={x:originX+x*side,y:originY+y*side,width:side+0.15,height:side+0.15};
      if(!existing.delete('imagery/'+tile)){
        const image=element('image',{...attrs,href:`https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${zoom}/${y}/${x}`},imagery);
        image.dataset.key='imagery/'+tile;
        image.addEventListener('error',()=>image.setAttribute('href','https://basemaps.cartocdn.com/light_nolabels/'+tile+'.png'),{once:true});
      }
      if(!existing.delete('labels/'+tile)){
        const label=element('image',{...attrs,href:'https://basemaps.cartocdn.com/dark_only_labels/'+tile+'.png'},labels);
        label.dataset.key='labels/'+tile;
      }
    }
  }
  existing.forEach(el=>el.remove());
}
function renderScope(){
  const listOpen=inParcelListFlow();
  closeDetail();
  state.village=Number($('village').value);
  const town=$('town').value;
  const inScope=i=>state.village===-1?data.villages[i].town===town:i===state.village;
  scopeRows=data.parcels.filter(p=>inScope(p.village));
  $('place').textContent='海曙区 / '+(state.village===-1?town:town+' / '+scopeName());
  for(const id of ['boundaries','parcels'])$(id).replaceChildren();
  for(const [i,v] of data.villages.entries()){
    const active=inScope(i);
    if(active)drawPath($('boundaries'),v.path,'#73c6b029','#c6fff3',2,{'stroke-dasharray':'6 4'});
  }
  for(const parcel of scopeRows){
    const shape=drawPath($('parcels'),parcel.path,colors[parcel.kind],'#dcf5f8',1.15,{'fill-opacity':0.48,tabindex:0,role:'button','aria-label':'地块 '+parcel.id});
    shape.classList.add('parcel');
    shape.dataset.id=parcel.id;
    shape.onkeydown=event=>{
      if(event.key==='Enter'||event.key===' '){event.preventDefault();activateParcel(parcel);}
    };
  }
  renderBuildings();
  renderStats(false);
  if(listOpen)showParcelList();
  fitScope();
}
function buildingStatus(message){
  $('buildingStatus').textContent=message;
  $('buildingStatus').hidden=!message;
}
async function readPadData(path){
  const response=await fetch(dataDirectory+path);
  if(!response.ok)throw new Error('数据加载失败');
  return response.json();
}
function getBuildings(town){
  if(!buildingCache.has(town)){
    const pending=readPadData(`building-data/${encodeURIComponent(town)}.json`)
      .then(rows=>({rows,byId:new Map(rows.map(building=>[building.id,building]))}))
      .catch(error=>{
        buildingCache.delete(town);
        throw error;
      });
    buildingCache.set(town,pending);
  }
  return buildingCache.get(town);
}
async function renderBuildings(){
  const request=++buildingRequest;
  const layer=$('buildings');
  layer.replaceChildren();
  buildingRows=[];
  buildingStatus('');
  if(layer.style.display==='none')return;

  const town=$('town').value;
  const village=data.villages[state.village]?.name;
  buildingStatus('正在加载建筑…');
  try{
    const {rows}=await getBuildings(town);
    if(request!==buildingRequest)return;
    buildingRows=village?rows.filter(building=>building.village===village):rows;
    // Batch the outlines for display while keeping the original features for hit testing.
    const paths=buildingRows.map(building=>building.path);
    for(let i=0;i<paths.length;i+=500){
      drawPath(layer,paths.slice(i,i+500).join(''),'#e1eff4c0','none',0,{'pointer-events':'fill'});
    }
    buildingStatus(buildingRows.length?'':'当前范围暂无建筑数据');
  }catch{
    if(request===buildingRequest)buildingStatus('建筑数据加载失败，可重新开启建筑图层重试');
  }
}
function findBuilding(clientX,clientY){
  const point=new DOMPoint(clientX,clientY).matrixTransform(svg.getScreenCTM().inverse());
  // Test from the end so an overlapping feature is selected in drawing order.
  return buildingRows.findLast(({bounds:[left,top,right,bottom],path})=>
    point.x>=left&&point.x<=right&&point.y>=top&&point.y<=bottom&&
    buildingHitContext.isPointInPath(new Path2D(path),point.x,point.y,'evenodd')
  );
}
function villages(preferred){
  $('village').replaceChildren(new Option('全部行政村','-1'));
  data.villages.forEach((v,i)=>{
    if(v.town!==$('town').value)return;
    $('village').add(new Option(v.name,String(i)));
    if(v.name===preferred)$('village').value=String(i);
  });
  renderScope();
}
function zoom(factor){state.resolution=Math.max(0.12,Math.min(120,state.resolution*factor));refreshView();}
const pointers=new Map();
let moved=false,down;
svg.onpointerdown=e=>{
  down=[e.clientX,e.clientY];
  pointers.set(e.pointerId,down);
  if(pointers.size===1)moved=false;
  else moved=true;
  svg.setPointerCapture(e.pointerId);
};
svg.onpointermove=e=>{
  const prev=pointers.get(e.pointerId);
  if(!prev)return;
  const next=[e.clientX,e.clientY], other=[...pointers.entries()].find(([id])=>id!==e.pointerId)?.[1];
  pointers.set(e.pointerId,next);
  if(!moved&&Math.hypot(next[0]-down[0],next[1]-down[1])<4)return;
  moved=true;
  if(other){
    const dist=p=>Math.hypot(other[0]-p[0],other[1]-p[1]);
    if(dist(prev)>1&&dist(next)>1)zoom(dist(prev)/dist(next));
  }else{
    state.center=state.center.map((c,i)=>c-(next[i]-prev[i])*state.resolution);
    refreshView();
  }
};
svg.onpointerup=e=>{
  pointers.delete(e.pointerId);
  if(!moved){
    const hit=document.elementFromPoint(e.clientX,e.clientY);
    if(hit?.closest('#buildings')){
      const building=findBuilding(e.clientX,e.clientY);
      if(building){activateBuilding(building);return;}
    }
    const id=hit?.closest('.parcel')?.dataset.id;
    const parcel=scopeRows.find(row=>row.id===id);
    if(parcel)activateParcel(parcel);
  }
};
svg.onpointercancel=e=>{pointers.delete(e.pointerId);moved=true;};
svg.addEventListener('wheel',e=>{e.preventDefault();zoom(e.deltaY<0?0.8:1.25);},{passive:false});
$('zoomIn').onclick=()=>zoom(0.67);
$('zoomOut').onclick=()=>zoom(1.5);
$('locate').onclick=fitScope;
$('recenter').onclick=fitScope;
$('close').onclick=closeDetail;
$('listBack').onclick=()=>{
  if(!state.parcelContext){showParcelList(true);return;}
  const {parcel,fromList,zone,center,resolution}=state.parcelContext;
  const buildingId=state.selectedBuilding.id;
  activateParcel(parcel,fromList,zone,buildingId);
  state.center=center;
  state.resolution=resolution;
  refreshView();
};
$('panelButton').onclick=()=>document.body.classList.toggle('closed');
for(const id of ['layers','stats']){
  $(id+'Tab').onclick=()=>{
    for(const tab of ['layers','stats']){
      $(tab==='stats'?'statsPanel':tab).hidden=tab!==id;
      $(tab+'Tab').setAttribute('aria-pressed',String(tab===id));
    }
  };
}
for(const [key,label,color] of catalog){
  const row=document.createElement('label');
  row.className='layer';
  row.innerHTML=`<i style="background:${color}"></i>${label}<input type="checkbox" checked aria-label="${label}">`;
  row.querySelector('input').onchange=e=>{
    $(key).style.display=e.target.checked?'':'none';
    if(key==='parcels'&&!e.target.checked&&state.selected)closeDetail();
    if(key==='buildings'){
      if(!e.target.checked&&state.selectedBuilding)closeDetail();
      if(data)renderBuildings();
    }
    if(key==='tiles'){
      document.querySelector('.mapMode').hidden=!e.target.checked;
      refreshView();
    }
  };
  if(key==='buildings'){
    const hint=document.createElement('small');
    hint.id='buildingLayerHint';
    hint.textContent='点选地图上的建筑轮廓查看属性';
    row.querySelector('input').setAttribute('aria-describedby',hint.id);
    row.append(hint);
    row.classList.add('with-hint');
  }
  $('layerList').append(row);
}
try{
  try{
    data=await readPadData('map-data.json');
  }catch{
    dataDirectory='./demo-data/';
    data=await readPadData('map-data.json');
  }
  element('g',{id:'imagery'},$('tiles'));
  element('g',{id:'osmLabels'},$('tiles'));
  data.noise.forEach((path,i)=>drawPath($('noise'),path,palette[i],palette[i],1.6,{'fill-opacity':0.07,'pointer-events':'none'}));
  drawPath($('redline'),data.red,'#e9667310','#ff6679',2.5,{'stroke-dasharray':'9 4'});
  data.towns.forEach(t=>$('town').add(new Option(t.name,t.name)));
  $('town').value='石碶街道';
  $('town').onchange=()=>villages();
  $('village').onchange=renderScope;
  villages('汪家村');
  const example=scopeRows.find(parcel=>parcel.id==='DK-59-10');
  if(example&&svg.clientWidth>=960&&svg.clientHeight>=560){
    state.center=[700,810];
    state.resolution=Math.max(5520/svg.clientWidth,3367/svg.clientHeight);
    refreshView();
    activateParcel(example);
  }
  new ResizeObserver(()=>refreshView()).observe(svg);
}catch(error){
  $('place').textContent='地图数据加载失败，请刷新重试';
  console.error(error);
}
