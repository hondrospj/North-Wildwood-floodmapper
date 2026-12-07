// Native-control helpers: no application-function replacements or data injection.
import { openLayerGroup } from '../browser_layers.mjs';

export async function setNativeExportRange(page, startUtc, endUtc) {
  const values=await page.evaluate(times=>times.map(value=>{
    const date=new Date(value),parts=getNyParts(date);
    return {date:`${parts.month}/${parts.day}/${parts.year}`,time:formatNyLocalIso(date).slice(11),instant:date.getTime()};
  }),[startUtc,endUtc]);
  for(const [index,cap] of ['Start','End'].entries()) {
    const value=values[index];
    await page.locator(`#download${cap}DateText`).fill(value.date);
    await page.locator(`#download${cap}DateText`).press('Tab');
    await page.locator(`#download${cap}TimeButton`).click();
    const option=await page.locator(`#download${cap}TimeSelect`).evaluate((select,value)=>
      [...select.options].find(option=>option.value===`${value.time}|${value.instant}`)?.value
      || [...select.options].find(option=>option.value===value.time)?.value,value);
    if(!option)throw Error(`No native time option for ${cap}: ${JSON.stringify(value)}`);
    await page.locator(`#nwwExportDateTimePicker [data-value="${option}"]`).click();
  }
}
export async function reviewNativeExport(page) {
  if(await page.locator('#downloadModal').getAttribute('data-export-step')!=='review') await page.locator('#downloadBtn').click();
}
export async function exportSelectionSnapshot(page) {
  return page.evaluate(()=>({start:downloadStartInput.value,end:downloadEndInput.value,interval:getDownloadIntervalValue(),
    validation:validateDownloadRangeForExport().ok,items:getDownloadFrameItems().map(item=>({time:item.entry.timeUtc,stage:getStageValue(item.entry)})),
    summary:downloadSummary.textContent,preview:exportPreview.dataset.state,previewMessage:exportPreviewStatus.textContent}));
}
function probeNativeBuildingRoof({ footprintId, camera, diagnostics = false }) {
  const api = window.NORTH_WILDWOOD_3D;
  const map = api?.getMap();
  if (!map) return diagnostics ? { mapPresent: false } : false;

  const layerId = 'nw-3d-buildings';
  const sourceId = 'nw-buildings-source';
  const center = map.getCenter();
  const onTargetCamera = Math.abs(center.lng - camera.center[0]) < 0.00001 &&
    Math.abs(center.lat - camera.center[1]) < 0.00001 &&
    Math.abs(map.getZoom() - camera.zoom) < 0.01 && map.getPitch() > 10;
  const source = map.getSource(sourceId);
  const layer = map.getLayer(layerId);
  const visible = Boolean(layer && map.getLayoutProperty(layerId, 'visibility') !== 'none');
  const sourceReady = Boolean(source && map.isSourceLoaded(sourceId));
  const terrainId = map.getTerrain()?.source;
  const terrainReady = Boolean(terrainId && map.getSource(terrainId) && map.isSourceLoaded(terrainId));
  const filter = ['==', ['get', 'footprintId'], footprintId];
  const inViewport = visible && (onTargetCamera || diagnostics)
    ? map.queryRenderedFeatures({ layers: [layerId], filter }).length : 0;

  if (diagnostics) {
    return {
      center: center.toArray(), zoom: map.getZoom(), pitch: map.getPitch(),
      expectedCamera: camera, onTargetCamera, moving: map.isMoving(),
      buildingSource: source?.type || null, sourceReady, terrainId, terrainReady, layerVisible: visible,
      allTilesLoaded: map.areTilesLoaded(), mapLoaded: map.loaded(),
      footprintId, inMunicipalDataset: Boolean(api.getBuildingData()?.features?.some(
        feature => feature.properties.footprintId === footprintId)),
      matchingSourceTiles: source ? map.querySourceFeatures(sourceId, { filter }).length : 0,
      matchingRenderedFeatures: inViewport
    };
  }
  if (!onTargetCamera || map.isMoving() || !sourceReady || !terrainReady || !inViewport) return false;
  const rect = map.getContainer().getBoundingClientRect();
  const topAt = (x, y) => map.queryRenderedFeatures([x, y], { layers: [layerId] })[0];
  const insideRoof = (x, y) => topAt(x, y)?.properties.footprintId === footprintId;
  const canvas = map.getCanvas();
  for (let y = 120; y < Math.min(rect.height - 130, 800); y += 10) {
    for (let x = 520; x < Math.min(rect.width - 320, 1120); x += 10) {
      const top = topAt(x, y);
      if (top?.properties.footprintId === footprintId &&
          document.elementFromPoint(x + rect.left, y + rect.top) === canvas &&
          insideRoof(x - 8, y) && insideRoof(x + 8, y) &&
          insideRoof(x, y - 8) && insideRoof(x, y + 8)) {
        return { point: [x + rect.left, y + rect.top], properties: top.properties };
      }
    }
  }
  return false;
}

export async function frameNativeBuildingRoof(page, camera) {
  // The previous viewport's tiles can still report ready until MapLibre renders the new camera.
  await page.evaluate(camera => new Promise((resolve, reject) => {
    const map = NORTH_WILDWOOD_3D.getMap();
    const timer = setTimeout(() => {
      map.off('render', rendered);
      reject(new Error('MapLibre did not render the requested roof camera.'));
    }, 30000);
    function rendered() {
      clearTimeout(timer);
      resolve();
    }
    map.once('render', rendered);
    map.jumpTo(camera);
    map.triggerRepaint();
  }), camera);
}

export async function findNativeBuildingRoof(page, footprintId, camera, timeout = 90000) {
  try {
    const hit = await page.waitForFunction(probeNativeBuildingRoof, { footprintId, camera },
      { polling: 200, timeout });
    try {
      return await hit.jsonValue();
    } finally {
      await hit.dispose();
    }
  } catch (error) {
    const state = await page.evaluate(probeNativeBuildingRoof,
      { footprintId, camera, diagnostics: true }).catch(cause => ({ diagnosticError: cause.message }));
    throw new Error(`Could not find the topmost rendered building roof: ${JSON.stringify(state)}`, { cause: error });
  }
}

export async function checkNativeParcelVectors3d(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => document.body.classList.contains('nw-app-ready') &&
    floodFrameState === 'ready', {}, { timeout: 90000 });
  await page.locator('.nw-simple-view').click();
  await page.waitForFunction(() => NORTH_WILDWOOD_3D.state().ready &&
    NORTH_WILDWOOD_3D.state().pitch > 10, {}, { timeout: 90000 });

  const snapshot = () => page.evaluate(() => {
    const map = NORTH_WILDWOOD_3D.getMap();
    const line = map.getLayer('nw-parcel-vector');
    return {
      enabled: parcelsToggle.classList.contains('on'),
      vectorSource: map.getSource('nw-parcel-vector-source')?.type ?? null,
      vectorLayer: line?.type ?? null,
      vectorVisibility: line ? map.getLayoutProperty('nw-parcel-vector', 'visibility') : null,
      rasterSource: Boolean(map.getSource('nw-parcel-source'))
    };
  });
  const before = await snapshot();
  await openLayerGroup(page, 'Buildings & Property');
  const toggle = page.locator('#parcelsToggle');
  await toggle.click();
  await page.waitForFunction(() => {
    const map = NORTH_WILDWOOD_3D.getMap();
    return map.getLayer('nw-parcel-vector') &&
      map.queryRenderedFeatures({ layers: ['nw-parcel-vector'] }).length > 0;
  }, null, { polling: 250, timeout: 30000 });
  const enabled = await snapshot();
  await toggle.click();
  await page.waitForFunction(() => NORTH_WILDWOOD_3D.getMap()
    .getLayoutProperty('nw-parcel-vector', 'visibility') === 'none', {}, { timeout: 30000 });
  return { before, enabled, disabled: await snapshot() };
}
