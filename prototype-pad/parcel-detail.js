(() => {
  const zones = ['机场红线内', '>85 dB', '80–85 dB', '75–80 dB', '70–75 dB', '行政全域'];
  const fullScope = zones.length - 1;
  const zoneOrder = [fullScope, 0, 1, 2, 3, 4];
  const groups = [
    ['住宅建筑面积', ['集体住宅', '国有住宅']],
    ['非住宅用地面积', ['集体非住宅', '国有非住宅', '学校', '医院', '养老院']],
    ['征地面积', ['集体非建设用地', '集体建设用地']]
  ];
  const number = new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 0 });
  const escape = value => String(value ?? '').replace(/[&<>"]/g, c => ({
    '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;'
  })[c]);

  function areaCards(land, built, extra = '') {
    return `<div class="totals">
      <div><span>土地面积</span><strong>${number.format(land)} <small>㎡</small></strong></div>
      <div><span>建筑面积</span><strong>${number.format(built)} <small>㎡</small></strong></div>${extra}</div>`;
  }

  function rangeStats(values, zone) {
    let index = 0;
    return `<div class="zones" role="group" aria-label="统计范围">${zoneOrder.map(i =>
      `<button type="button" data-zone="${i}" aria-pressed="${i === zone}">${zones[i]}</button>`).join('')}</div>
      ${groups.map(([label, names]) => `<h3>${label}<small>㎡</small></h3>${names.map(name => {
        const value = number.format(values[index++]);
        return `<div class="row"><span>${name}</span><b class="${value === '0' ? 'zero' : ''}">${value}</b></div>`;
      }).join('')}`).join('')}`;
  }

  async function showBuildings(panel, { loadBuildings, onBuilding, focusBuildingId }) {
    const items = panel.querySelector('.parcel-building-items');
    const count = panel.querySelector('.parcel-building-count');
    if (!loadBuildings) {
      items.textContent = '暂无地块建筑关联数据';
      return;
    }
    items.textContent = '正在加载建筑…';
    try {
      const rows = await loadBuildings();
      if (!panel.isConnected) return;
      items.replaceChildren();
      for (const { building, town } of rows) {
        const button = document.createElement('button');
        button.type = 'button';
        const name = document.createElement('strong');
        name.textContent = building.name || '未命名建筑';
        const caption = document.createElement('span');
        caption.textContent = building.address ? `${building.id} · ${building.address}` : building.id;
        button.append(name, caption);
        button.onclick = () => onBuilding(building, town);
        items.append(button);
        if (building.id === focusBuildingId && !panel.hidden) button.focus();
      }
      count.textContent = `共 ${rows.length} 栋`;
      if (!rows.length) items.textContent = '本地块内未查到建筑记录';
    } catch {
      if (!panel.isConnected) return;
      items.textContent = '建筑清单加载失败 ';
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = '重试';
      retry.onclick = () => showBuildings(panel, { loadBuildings, onBuilding, focusBuildingId });
      items.append(retry);
    }
  }

  function renderParcel(target, parcel, zone, options) {
    const { land, built } = parcel.totals[zone];
    const { renderProjectAnalysis } = options;
    const ownership = parcel.ownershipLabels ?? (parcel.kind ? [parcel.kind] : []);
    target.innerHTML = `<div class="eyebrow">${escape(parcel.town)} / ${escape(parcel.village)}</div>
      <h2${parcel.natures ? ' class="parcel-heading"' : ''}>${escape(parcel.id)}
        ${ownership.map(label => `<small>${escape(label)}</small>`).join('')}
        ${(parcel.natures || []).map(label => `<small class="parcel-nature" aria-label="地块性质 · ${escape(label)}">${escape(label)}</small>`).join('')}
      </h2>${areaCards(land, built)}
      <div class="parcel-tabs" role="tablist" aria-label="地块详情内容">
        ${parcel.basicInfo ? '<button type="button" id="parcelInfoTab" role="tab" aria-controls="parcelInfoPanel">基本信息</button>' : ''}
        <button type="button" id="parcelStatsTab" role="tab" aria-controls="parcelStatsPanel">统计范围</button>
        <button type="button" id="parcelBuildingsTab" role="tab" aria-controls="parcelBuildingsPanel">地块内建筑</button>
      </div>
      ${parcel.basicInfo ? `<section id="parcelInfoPanel" role="tabpanel" aria-labelledby="parcelInfoTab" tabindex="0" hidden>
        <dl class="building-attributes">${parcel.basicInfo.map(([label, value]) =>
          `<div><dt>${escape(label)}</dt><dd${value == null ? ' class="missing"' : ''}>${escape(value ?? '暂无数据')}</dd></div>`
        ).join('')}</dl>
      </section>` : ''}
      <section id="parcelStatsPanel" role="tabpanel" aria-labelledby="parcelStatsTab">
        ${rangeStats(parcel.metrics[zone], zone)}
        ${renderProjectAnalysis ? '<section class="parcel-projects" aria-label="五路六河占地面积"></section>' : ''}
      </section>
      <section id="parcelBuildingsPanel" role="tabpanel" aria-labelledby="parcelBuildingsTab" tabindex="0" hidden>
        <p class="parcel-building-count"></p><div class="parcel-building-items" aria-live="polite"></div>
      </section>`;

    const tabs = [...target.querySelectorAll('[role="tab"]')];
    const panels = tabs.map(tab => target.querySelector('#' + tab.getAttribute('aria-controls')));
    const statsIndex = tabs.findIndex(tab => tab.id === 'parcelStatsTab');
    const buildingsIndex = tabs.findIndex(tab => tab.id === 'parcelBuildingsTab');
    if (renderProjectAnalysis) renderProjectAnalysis(target.querySelector('.parcel-projects'), zone);
    let buildingsLoaded = false;
    function select(index) {
      tabs.forEach((tab, i) => {
        tab.setAttribute('aria-selected', String(i === index));
        tab.tabIndex = i === index ? 0 : -1;
        panels[i].hidden = i !== index;
      });
      if (index === buildingsIndex && !buildingsLoaded) {
        buildingsLoaded = true;
        showBuildings(panels[buildingsIndex], options);
      }
    }
    tabs.forEach((tab, i) => {
      tab.onclick = () => select(i);
      tab.onkeydown = event => {
        const last = tabs.length - 1;
        const next = { ArrowLeft: i === 0 ? last : i - 1, ArrowRight: i === last ? 0 : i + 1, Home: 0, End: last }[event.key];
        if (next === undefined) return;
        event.preventDefault();
        select(next);
        tabs[next].focus();
      };
    });
    select(options.focusBuildingId ? buildingsIndex : statsIndex);
    for (const button of panels[statsIndex].querySelectorAll('[data-zone]')) {
      button.onclick = () => {
        options.onZoneChange(Number(button.dataset.zone));
        target.querySelector(`[data-zone="${button.dataset.zone}"]`).focus({ preventScroll: true });
      };
    }
  }

  window.PadParcelDetail = { zones, fullScope, areaCards, rangeStats, renderParcel };
})();
