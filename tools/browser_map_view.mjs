// Windows headless Firefox can advertise WebGL2 without a usable MapLibre backend.
export async function supportsNativeRenderer(page, browserName) {
  if (browserName === 'firefox' && process.platform === 'win32') return false;
  return page.evaluate(() => {
    try {
      const gl = document.createElement('canvas').getContext('webgl2');
      if (!gl) return false;
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      return true;
    } catch {
      return false;
    }
  });
}

export async function revealMapViewControl(page) {
  const phoneView = page.locator('#nwwDrawerViewMode .nw-simple-view');
  if (!await phoneView.count() || await phoneView.isVisible()) return false;
  await page.locator('#mobileControlsToggle').click();
  await phoneView.waitFor();
  return true;
}

export async function changeMapView(page, button = page.locator('.nw-simple-view')) {
  const opened = await revealMapViewControl(page);
  await button.click();
  if (opened) await page.locator('#mobileControlsClose').click();
}

export async function touchMapGesture(page, { moveX = 0, moveY = 0, spread = 0, fingers = 2, origin, session } = {}) {
  const { width, height } = page.viewportSize();
  const centerX = Math.round(origin?.x ?? width / 2);
  const centerY = Math.round(origin?.y ?? height / 2);
  const client = session ?? await page.context().newCDPSession(page);
  const send = (type, touchPoints) => client.send('Input.dispatchTouchEvent', { type, touchPoints });
  const points = fraction => (fingers === 1 ? [0] : [-1, 1]).map((side, id) => ({
    id,
    x: centerX + moveX * fraction + side * (43 + spread * fraction),
    y: centerY + moveY * fraction,
  }));
  try {
    await send('touchStart', points(0));
    for (const fraction of [0.2, 0.4, 0.6, 0.8, 1]) await send('touchMove', points(fraction));
    await send('touchEnd', []);
  } finally {
    if (!session) await client.detach();
  }
}

// The native fault tests require a requestable image with actual water, as composite blob URLs use a different transport.
export async function findWetHttpDepthFrame(page) {
  return page.evaluate(async () => {
      for (const [index, entry] of currentSeriesHours.entries()) {
        const stage = getStageValue(entry);
        if (!Number.isFinite(stage) || stage <= 1 || index === currentHourIndex) continue;
        const asset = await getHydraulicOverlayRecord("depth", getOverlayStage(stage),
          getHydraulicPhaseForEntry(entry, index, currentSeriesHours), entry, currentRawSeriesHours);
        if (!asset?.url || !/^https?:$/.test(new URL(asset.url, location.href).protocol) ||
            asset.url === currentFloodLayer._url) continue;
        const image = await getDrainageRasterImage(asset.url);
        if (!image) continue;
        const canvas = document.createElement("canvas");
        canvas.width = image.naturalWidth;
        canvas.height = image.naturalHeight;
        const context = canvas.getContext("2d", {willReadFrequently:true});
        context.drawImage(image, 0, 0);
        const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
        for (let offset = 0; offset < pixels.length; offset += 4) {
          if (isWetRasterPixel(pixels, offset)) return {index, url:asset.url, stage, time:entry.timeUtc,
            wetPixel:[(offset / 4) % canvas.width, Math.floor(offset / 4 / canvas.width)]};
        }
      }
      return null;
    });
}
