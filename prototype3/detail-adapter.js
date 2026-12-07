function detailNoiseBands(building){
  const samples = sampleRect(building, 10);
  const hits = [0, 0, 0, 0];
  for (const [x, y] of samples){
    const index = NOISE_DB.indexOf(noiseAt(x, y));
    if (index >= 0) hits[index]++;
  }
  return hits.map(count => count / samples.length);
}

function detailBuildingData(b){
  const facility = facilityOf(b);
  const residential = b.type === 'house';
  const landTypes = (b.parts || [{land:b.land}]).map(part => part.land);
  const collective = landTypes.includes('collective');
  const stateOwned = landTypes.includes('state');
  return {
    id:b.id, name:b.name, address:b.address, structure:STRUCTS.find(s => s.k === b.struct)?.n,
    propertyUnitCode:b.propertyUnitCode, village:b.village, district:ZONE_MAP[b.zone]?.name,
    floors:b.floors, height:b.height, buildTime:b.buildYear,
    ownership:collective && stateOwned ? '混合权属' : collective ? '集体' : '国有',
    historical:isLegacy(b), residential,
    collectiveResidential:collective && residential, stateResidential:stateOwned && residential,
    collectiveNonResidential:collective && !residential && facility === '其他',
    stateNonResidential:stateOwned && !residential && facility === '其他',
    school:facility === '学校', hospital:facility === '医院', eldercare:facility === '养老院',
    redline:b.r > 0, overlapsInfrastructure:(b.projects || []).length > 0,
    noise:detailNoiseBands(b).map(share => share > 0)
  };
}

function detailParcelData(parcel){
  const totals = PadParcelDetail.zones.map(() => ({land:0,built:0}));
  const metrics = PadParcelDetail.zones.map(() => Array(9).fill(0));
  const ownershipLabels = new Set();
  const landUses = new Set();
  const verified = parcel.arr.filter(b => b.verified).length;
  for (const b of parcel.arr){
    const shares = [b.r, ...detailNoiseBands(b), 1];
    const facility = ['学校', '医院', '养老院'].indexOf(facilityOf(b));
    const isHouse = b.type === 'house';
    landUses.add(isHouse ? '住宅用地' : subLabel(b) || '非住宅用地');
    for (const {land, share} of b.parts || [{land:b.land,share:1}]){
      const collective = land === 'collective';
      const category = isHouse ? (collective ? 0 : 1) : facility >= 0 ? 4 + facility : collective ? 2 : 3;
      ownershipLabels.add((collective ? '集体' : '国有') + (isHouse ? '住宅' : '非住宅'));
      shares.forEach((fraction, zone) => {
        const landArea = b.landArea * share * fraction;
        const builtArea = b.buildArea * share * fraction;
        totals[zone].land += landArea;
        totals[zone].built += builtArea;
        metrics[zone][category] += isHouse ? builtArea : landArea;
        if (collective) metrics[zone][8] += landArea;
      });
    }
  }
  const natures = ['raze', 'quiet']
    .filter(disposal => parcel.arr.some(b => b.disposal === disposal))
    .map(disposal => DISPOSAL_LB[disposal]);
  const status = !verified ? '待核查' : verified === parcel.arr.length ? '已核查' : '部分核查';
  const basicInfo = [
    ['地类属性', '建设用地'],
    ['地类名称', [...landUses].join('、')],
    ['地块唯一码', parcel.uniqueCode ?? parcel.id],
    ['是否建设用地', '是'],
    ['所属功能区', parcelZoneName(parcel)],
    ['地权权属', parcelOwnerTxt(parcel)],
    ['地块状态', parcel.status ?? status]
  ];
  return {...parcel, totals, metrics, basicInfo, ownershipLabels: [...ownershipLabels],
    natures: natures.length ? natures : [DISPOSAL_LB.none]};
}

function detailPlotData(plot){
  const footprint = {...plot, rot: 0, landArea: plot.area};
  const totals = [plot.r, ...detailNoiseBands(footprint), 1]
    .map(share => ({ land: plot.area * share, built: 0 }));
  const collective = plot.land === 'collective';
  const ownership = collective ? '集体' : '国有';
  const metrics = totals.map(({land}) => {
    const values = Array(9).fill(0);
    if (collective) values[7] = land;
    return values;
  });
  const basicInfo = [
    ['地类属性', '非建设用地'],
    ['地类名称', plot.use],
    ['地块唯一码', plot.uniqueCode ?? plot.id],
    ['是否建设用地', '否'],
    ['所属功能区', ZONE_MAP[plot.zone]?.name],
    ['地权权属', ownership],
    ['地块状态', plot.status]
  ];
  return {...plot, arr: [], footprint, totals, metrics, basicInfo, ownershipLabels: [ownership + '非建设用地'],
    natures: [plot.r > 0 ? '征收' : '本期不征']};
}

function detailProjectAreas(parcel, zone){
  const projectAreas = new Map(PROJECTS.map(project => [project.key, 0]));
  let occupied = 0;
  for (const footprint of parcel.footprint ? [parcel.footprint] : parcel.arr){
    const samples = sampleRect(footprint, 10);
    const areaPerSample = footprint.landArea / samples.length;
    for (const [x, y] of samples){
      if (zone === 0 && !pointInPoly(x, y, REDLINE)) continue;
      if (zone > 0 && zone < PadParcelDetail.fullScope && noiseAt(x, y) !== NOISE_DB[zone - 1]) continue;
      const point = {x, y};
      let covered = false;
      for (const project of PROJECTS){
        if (!inProject(point, project)) continue;
        projectAreas.set(project.key, projectAreas.get(project.key) + areaPerSample);
        covered = true;
      }
      if (covered) occupied += areaPerSample;
    }
  }
  return {projectAreas, occupied};
}

function renderParcelProjects(panel, parcel, zone){
  const {projectAreas, occupied} = detailProjectAreas(parcel, zone);
  const unavailable = ['机场南河', '南塘河出口（含风棚湖）'];
  const areaText = area => area > 0 && area < 1 ? '＜1' : fmt(area);
  const row = (name, value, className = '') =>
    `<div class="row project-area"><span>${esc(name)}</span><b class="${className}">${value}</b></div>`;
  panel.innerHTML = `
    <h3>五路六河占地面积<small>估算</small></h3>
    <p class="building-note">统计范围 · ${esc(PadParcelDetail.zones[zone])}</p>
    ${row('工程占地合计（去重）', areaText(occupied) + ' ㎡')}
    ${PROJ_CATS.map(category => `
      <h3>${category}工程<small>㎡</small></h3>
      ${PROJECTS.filter(project => project.cat === category).map(project => {
        const area = projectAreas.get(project.key);
        return row(project.name, areaText(area), area === 0 ? 'zero' : '');
      }).join('')}
      ${category === '水利' ? unavailable.map(name => row(name, '缺少工程范围', 'zero')).join('') : ''}
    `).join('')}
    <p class="building-note">按${parcel.footprint ? '地块' : '建筑'}轮廓与工程示意范围的重叠比例折算土地面积。合计包含已有工程范围的项目，重叠部分只计一次。</p>`;
}

function showPadDetail(title, backLabel, onBack){
  const panel = $('detail');
  const back = $('listBack');
  $('detailTitle').textContent = title;
  back.hidden = !onBack;
  back.textContent = backLabel || '';
  back.onclick = onBack;
  panel.hidden = false;
  $('detailBody').scrollTop = 0;
}

function openParcel(id, zone=PadParcelDetail.fullScope, focusBuildingId){
  const parcel = parcelOf(id);
  const plot = parcel ? null : PLOTS.find(item => item.id === id);
  if (!parcel && !plot) return;
  hidePin();
  state.activeParcel = id;
  state.activeId = null;
  state.noteTarget = null;
  showPadDetail('地块详情', '‹ 返回清单', parcel ? closeDetail : null);
  const model = parcel ? detailParcelData(parcel) : detailPlotData(plot);
  const buildings = model.arr.map(b => ({building:detailBuildingData(b),town:b.town}));
  const paint = scope => PadParcelDetail.renderParcel($('detailBody'), model, scope, {
    focusBuildingId,
    loadBuildings: () => buildings,
    renderProjectAnalysis: (panel, range) => renderParcelProjects(panel, model, range),
    onZoneChange(next){
      focusBuildingId = undefined;
      paint(next);
    },
    onBuilding(building){
      openDetail(building.id, {id,zone:scope,view:{...state.view}});
    }
  });
  paint(zone);
  renderAll();
}

function openDetail(id, fromParcel){
  const b = BUILDINGS.find(x => x.id === id);
  if (!b) return;
  hidePin();
  state.activeId = id;
  state.activeParcel = null;
  state.noteTarget = id;
  const back = fromParcel ? () => {
    state.view = fromParcel.view;
    applyView();
    openParcel(fromParcel.id, fromParcel.zone, id);
  } : null;
  showPadDetail('建筑属性', '‹ 返回地块', back);
  renderPadBuildingDetail($('detailBody'), detailBuildingData(b), b.town);
  if (fromParcel){
    const map = mapEl.getBoundingClientRect();
    const panel = $('detail').getBoundingClientRect();
    const left = document.querySelector('.stage > .left').getBoundingClientRect();
    const landscape = map.width > 800;
    const mapRight = landscape ? panel.left : map.right;
    const mapBottom = landscape ? map.bottom : panel.top;
    const mapLeft = left.right + 100 < mapRight && left.top < mapBottom ? Math.max(left.right, map.left) : map.left;
    const w = Math.min(state.view.w,Math.max(120,b.w*3));
    const h = w * MAP_H / MAP_W;
    const x = b.x - w * ((mapLeft+mapRight)/2-map.left) / map.width;
    const y = b.y - h * (mapBottom-map.top) / (2*map.height);
    state.view = {x,y,w,h};
    applyView();
    $('listBack').focus({preventScroll:true});
  }
  renderAll();
}

function closeDetail(){
  $('detail').hidden = true;
}
