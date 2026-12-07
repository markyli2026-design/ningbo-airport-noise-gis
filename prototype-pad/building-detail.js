window.renderPadBuildingDetail = function renderBuildingDetail(target, building, town) {
  const yesNo = value => value == null ? null : value ? '是' : '否';
  const title = document.createElement('h2');
  title.textContent = building.name || '未命名建筑';

  const groups = [
    ['基本信息', [
      ['唯一ID', building.id],
      ['建筑名称', building.name],
      ['地址', building.address],
      ['房屋结构', building.structure],
      ['不动产单元码', building.propertyUnitCode],
      ['所属行政村', building.village],
      ['所属街道', town],
      ['所属片区', building.district],
      ['层数', building.floors],
      ['楼高', building.height == null ? null : `${building.height} m`],
      ['建成时间', building.buildTime]
    ]],
    ['权属和用途', [
      ['权属性质', building.ownership],
      ['历史遗留', yesNo(building.historical)],
      ['是否住宅', yesNo(building.residential)],
      ['集体住宅', yesNo(building.collectiveResidential)],
      ['集体非住宅', yesNo(building.collectiveNonResidential)],
      ['国有住宅', yesNo(building.stateResidential)],
      ['国有非住宅', yesNo(building.stateNonResidential)],
      ['学校', yesNo(building.school)],
      ['医院', yesNo(building.hospital)],
      ['养老院', yesNo(building.eldercare)]
    ]],
    ['空间影响', [
      ['是否红线内', yesNo(building.redline)],
      ['是否压盖五湖六路', yesNo(building.overlapsInfrastructure)],
      ['噪音大于85', yesNo(building.noise?.[0])],
      ['噪音80_85', yesNo(building.noise?.[1])],
      ['噪音75_80', yesNo(building.noise?.[2])],
      ['噪音70_75', yesNo(building.noise?.[3])]
    ]]
  ];

  const note = document.createElement('p');
  note.className = 'building-note';
  note.textContent = (building.demo ? '公开演示版使用示例建筑编号和名称。' : '') +
    '建筑轮廓与红线或噪声分档有面积交叠时记为“是”。噪声线采用模拟数据。';

  target.replaceChildren(title);
  for (const [group, fields] of groups) {
    const heading = document.createElement('h3');
    heading.textContent = group;
    const list = document.createElement('dl');
    list.className = 'building-attributes';
    for (const [label, value] of fields) {
      const row = document.createElement('div');
      const name = document.createElement('dt');
      const content = document.createElement('dd');
      name.textContent = label;
      content.textContent = value ?? '暂无数据';
      if (value == null) content.className = 'missing';
      row.append(name, content);
      list.append(row);
    }
    target.append(heading, list);
  }
  target.append(note);
  target.scrollTop = 0;
};
