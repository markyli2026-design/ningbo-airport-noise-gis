import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = fileURLToPath(new URL('../', import.meta.url));
const prototype = path.join(root, 'prototype-pad');
const demo = path.join(prototype, 'demo-data');

if (process.argv.includes('--refresh-demo-data')) {
  const readJson = async file => JSON.parse(await readFile(file, 'utf8'));
  const map = await readJson(path.join(prototype, 'map-data.json'));
  const demoIds = new Map();
  const buildings = path.join(demo, 'building-data');
  await mkdir(buildings, { recursive: true });

  for (const [townIndex, { name: town }] of map.towns.entries()) {
    const filename = town + '.json';
    const records = await readJson(path.join(prototype, 'building-data', filename));
    const ids = new Map();
    const publicRecords = records.map((building, index) => {
      const serial = String(index + 1).padStart(5, '0');
      const id = `DEMO-${townIndex + 1}-${serial}`;
      ids.set(building.id, id);
      return {
        id,
        name: '示例建筑 ' + serial,
        demo: true,
        path: building.path,
        bounds: building.bounds,
        village: building.village,
        redline: building.redline,
        noise: building.noise
      };
    });
    demoIds.set(town, ids);
    await writeFile(path.join(buildings, filename), JSON.stringify(publicRecords));
  }

  for (const parcel of map.parcels) {
    parcel.buildingRefs = parcel.buildingRefs.map(([town, id]) => {
      const demoId = demoIds.get(town)?.get(id);
      if (!demoId) throw new Error(`Unresolved demo building for parcel ${parcel.id}`);
      return [town, demoId];
    });
  }
  await writeFile(path.join(demo, 'map-data.json'), JSON.stringify(map));
} else {
  const output = path.join(root, 'dist', 'prototype-pad');
  const buildings = path.join(output, 'building-data');
  await mkdir(buildings, { recursive: true });
  const mapFile = path.join(demo, 'map-data.json');
  const map = JSON.parse(await readFile(mapFile, 'utf8'));
  await Promise.all([
    ...['index.html', 'pad.css', 'pad.js', 'building-detail.js'].map(filename =>
      copyFile(path.join(prototype, filename), path.join(output, filename))),
    copyFile(mapFile, path.join(output, 'map-data.json')),
    ...map.towns.map(({ name: town }) => {
      const filename = town + '.json';
      return copyFile(path.join(demo, 'building-data', filename), path.join(buildings, filename));
    })
  ]);
}
