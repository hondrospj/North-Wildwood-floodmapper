import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const playwright = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const engine = process.env.NWW_BROWSER || 'chromium';
const browser = await playwright[engine].launch({ headless: true,
  ...(engine === 'chromium' ? { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : {}),
});
const url = process.env.NWW_TEST_URL || 'http://127.0.0.1:8765/index.html';
const preview = process.env.NWW_UI_PREVIEW_HTML;

async function closeShape(locator, size) {
  await locator.waitFor();
  const shape = await locator.evaluate(button => {
    const { x, y, width, height } = button.getBoundingClientRect();
    const strokes = ['::before', '::after'].map(pseudo => getComputedStyle(button, pseudo));
    return { width, height, radius: getComputedStyle(button).borderTopLeftRadius,
      strokes: strokes.map(style => [style.width, style.height]),
      reachable: button.contains(document.elementFromPoint(x + width / 2, y + height / 2)) };
  });
  const { width, height, ...appearance } = shape;
  // WebKit can report a 44 CSS-pixel hit target as 43.999992 after a transform.
  assert.ok(Math.abs(width - size) < 0.001 && Math.abs(height - size) < 0.001,
    `Expected a ${size}px square close button, measured ${width} × ${height}`);
  assert.deepEqual(appearance, { radius: '50%', strokes: [['16px', '2px'], ['16px', '2px']], reachable: true });
}

try {
  for (const { width, height, isMobile } of [
    { width: 1440, height: 900, isMobile: false },
    { width: 320, height: 640, isMobile: true },
    { width: 568, height: 320, isMobile: true },
  ]) {
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: isMobile,
      ...(engine === 'firefox' ? {} : { isMobile }),
    });
    const page = await context.newPage();
    if (preview) {
      await page.route(url, route => route.fulfill({ path: preview, contentType: 'text/html' }));
      await page.route(new URL('assets/**', url).href, async route => {
        const relative = new URL(route.request().url()).pathname.split('/assets/')[1];
        const path = join(dirname(preview), 'assets', decodeURIComponent(relative));
        if (!await stat(path).then(file => file.isFile(), () => false)) return route.continue();
        return route.fulfill({ path, ...(path.endsWith('.js') ? { contentType: 'text/javascript' } : {}) });
      });
    }
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90000 });
    await page.waitForFunction(() => document.body.classList.contains('nw-app-ready')
      && !document.body.classList.contains('nw-app-loading') && floodFrameState === 'ready', null, { timeout: 90000 });
    const closeSize = isMobile ? 44 : 36;
    assert.equal(await page.locator('#mobileControlsClose').isVisible(), false);
    if (isMobile) {
      await page.locator('#mobileControlsToggle').click();
      await closeShape(page.locator('#mobileControlsClose'), closeSize);
    } else {
      const actionStyles = await page.locator('#mapperTutorialBtn,#townAddressSearchBtn').evaluateAll(buttons => buttons.map(button => {
        const { borderRadius, borderColor, fontFamily, fontWeight, boxShadow } = getComputedStyle(button);
        return { borderRadius, borderColor, fontFamily, fontWeight, boxShadow };
      }));
      assert.equal(actionStyles.length, 2);
      assert.deepEqual(actionStyles[0], actionStyles[1], 'Desktop tour uses the neighboring controls’ edge and label styles');
    }
    assert.equal(await page.locator('#forecastScenarioCard h2').textContent(), 'Forecast Range');
    assert.deepEqual(await page.locator('#forecastScenarioCard [data-scenario]').allTextContents(), ['Best Case', 'Likely', 'Worst Case']);
    assert.equal(await page.locator('#returnIntervalDataBtn').textContent(), 'Modeled Floods');
    const forecastHelpOnRight = await page.locator('#forecastTypeHelpBtn').evaluate(help => {
      const label = help.closest('.title-with-help');
      return Math.abs(label.getBoundingClientRect().right - help.getBoundingClientRect().right) <= 1;
    });
    assert.ok(forecastHelpOnRight);
    if (isMobile) await page.getByRole('tab', { name: 'Map layers' }).click();

    const typography = await page.locator('#datumMllwBtn,#datumNavd88Btn,#depthModeBtn,#dynamicModeBtn')
      .evaluateAll(buttons => buttons.map(button => {
        const { fontSize, fontFamily } = getComputedStyle(button);
        return { fontSize, fontFamily };
      }));
    assert.equal(typography.length, 4);
    const sizes = typography.map(({ fontSize }) => fontSize);
    assert.equal(new Set(sizes).size, 1, `Matching datum and overlay typography: ${sizes.join(', ')}`);
    const controlFont = await page.locator('#forecastDataBtn').evaluate(button => getComputedStyle(button).fontFamily);
    assert.ok(typography.every(({ fontFamily }) => fontFamily === controlFont), 'Use the shared map control font family');
    const families = await page.locator('body').evaluate(body => [...new Set([...body.querySelectorAll('*')]
      .filter(element => element.getClientRects().length && [...element.childNodes]
        .some(node => node.nodeType === Node.TEXT_NODE && node.textContent.trim()))
      .map(element => getComputedStyle(element).fontFamily))]);
    assert.deepEqual(families, [controlFont], 'All visible labels use the shared font family');
    const helpSize = isMobile ? '44px' : '28px';
    const helpShapes = await page.locator('.help-btn,.property-help > summary').evaluateAll(buttons => buttons.map(button => {
      const { width, height, fontFamily, borderRadius } = getComputedStyle(button);
      const mark = getComputedStyle(button.querySelector('.help-glyph'));
      return { width, height, fontFamily, borderRadius, glyph:[mark.width, mark.height, mark.maskImage !== 'none'] };
    }));
    assert.ok(helpShapes.length >= 8);
    assert.deepEqual(helpShapes, Array.from({ length: helpShapes.length }, () => ({
      width: helpSize, height: helpSize, fontFamily: controlFont, borderRadius: '50%', glyph:['8.5px','13px',true],
    })));
    const layers = page.locator('.layers-card');
    const groups = layers.locator('.layer-group');
    const groupStates = () => groups.evaluateAll(rows => rows.map(row => row.open));
    const groupHeadings = layers.locator('.layer-group > summary');
    assert.deepEqual(await groupHeadings.allInnerTexts(), [
      'Buildings & Property', 'Transportation', 'Base Map', 'Live Conditions',
    ]);
    assert.deepEqual(await groupStates(), [false, false, false, false]);
    const transportation = groupHeadings.filter({ hasText: 'Transportation' });
    const icon = transportation.locator('.layer-group-icon');
    const glyph = () => icon.evaluate(element => getComputedStyle(element, '::before').content);
    async function expectStableSidebars(control, activate) {
      await control.scrollIntoViewIfNeeded();
      await page.evaluate(() => {
        const selectors = ['#leftPanel', '#leftPanel .overlay-card', '#rightRail', '#legendDock',
          '.layers-card', '.layers-card .layer-list', '#townAddressCard', '#downloadCard', '#timelineDock'];
        const measure = () => selectors.map(selector => {
          const element = document.querySelector(selector);
          const { x, y, width, height } = element.getBoundingClientRect();
          return [x, y, width, height, element.scrollTop];
        });
        const trace = { baseline: JSON.stringify(measure()), moved: false, running: true };
        window.layerLayoutTrace = trace;
        function checkFrame() {
          if (!trace.running) return;
          trace.moved ||= JSON.stringify(measure()) !== trace.baseline;
          requestAnimationFrame(checkFrame);
        }
        requestAnimationFrame(checkFrame);
      });
      await activate();
      const moved = await page.evaluate(async () => {
        for (let frame = 0; frame < 5; frame++) await new Promise(requestAnimationFrame);
        window.layerLayoutTrace.running = false;
        return window.layerLayoutTrace.moved;
      });
      assert.equal(moved, false, 'The sidebars, address search, export and timeline should stay in place on every frame');
    }
    for (const summary of await groupHeadings.all()) {
      await expectStableSidebars(summary, () => summary.click());
      assert.equal(await groupHeadings.filter({ visible: true }).count(), 1);
      const back = summary.getByText('All layers', { exact: true });
      await expectStableSidebars(back, () => back.click());
      assert.equal(await groupHeadings.filter({ visible: true }).count(), 4);
    }
    assert.equal(await glyph(), '"+"');
    await icon.click();
    assert.equal(await glyph(), '"‹"');
    await layers.getByRole('switch', { name: 'Flooded Roads', exact: true }).waitFor();
    assert.equal(await page.locator('#roadsToggle').getAttribute('aria-checked'), 'true');
    await icon.click();
    const baseMap = groupHeadings.filter({ hasText: 'Base Map' });
    await baseMap.press('Enter');
    const street = layers.getByRole('button', { name: 'Street Map', exact: true });
    const satellite = layers.locator('#satelliteToggle');
    assert.equal(await street.getAttribute('aria-pressed'), 'true');
    assert.deepEqual(await groupStates(), [false, false, true, false]);
    await satellite.press('Space');
    assert.equal(await street.getAttribute('aria-pressed'), 'false');
    assert.equal(await page.evaluate(() => map.hasLayer(satelliteLayer)), true);
    await baseMap.press('Enter');
    assert.equal(await satellite.getAttribute('aria-pressed'), 'true');
    assert.equal(await satellite.isVisible(), false);
    await baseMap.press('Enter');
    await street.click();
    assert.equal(await street.getAttribute('aria-pressed'), 'true');
    assert.equal(await page.evaluate(() => map.hasLayer(satelliteLayer)), false);
    await baseMap.press('Enter');
    assert.equal(await layers.locator('.help-btn').count(), 1);
    const layerNames = await layers.locator('.layer-name').allTextContents();
    assert.ok(layerNames.includes('Flooded Roads'));
    const layerHelp = layers.getByRole('button', { name: 'About map layers' });
    assert.ok(await layerHelp.evaluate(help => {
      const heading = help.closest('.rail-head');
      return Math.abs(heading.getBoundingClientRect().right - help.getBoundingClientRect().right) <= 1;
    }), 'Layers help aligns with the right edge of the heading');
    await icon.click();
    if (isMobile) {
      const roadNames = layers.locator('.layer-item').filter({ hasText: 'Road Names' });
      const toggle = roadNames.locator('#roadsToggle');
      const original = await toggle.getAttribute('aria-checked');
      await roadNames.locator('.layer-name').tap();
      assert.notEqual(await toggle.getAttribute('aria-checked'), original);
      const changed = await toggle.getAttribute('aria-checked');
      await icon.tap();
      assert.equal(await toggle.getAttribute('aria-checked'), changed);
      await icon.tap();
      await roadNames.locator('.layer-name').tap();
      assert.equal(await toggle.getAttribute('aria-checked'), original);
    }
    await icon.click();
    await layerHelp.click();
    const help = page.locator('#infoModal');
    await help.waitFor();
    const baseMapNames = await layers.locator('.layer-group-options.button-grid-2 button').allTextContents();
    assert.deepEqual(await help.locator('.layer-help-list dt').allTextContents(),
      [...layerNames.slice(0, -1), baseMapNames.join(' and '), layerNames.at(-1)]);
    assert.ok((await help.locator('.layer-help-list dd').allTextContents()).every(text => text.trim().length > 0));
    const closeHelp = page.locator('#infoModalCloseBtn');
    await closeShape(closeHelp, closeSize);
    await closeHelp.click();
    await help.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.activeElement.id === 'layersHelpBtn');
    if (isMobile) await page.locator('#mobileControlsClose').click();

    await page.evaluate(() => {
      openParcelFloodPrompt({ properties: {
        address: '107 E 9TH AVE', parcelId: 'test-parcel', nsi2026FoundationHeightFt: 2,
        nsi2026ModeledFirstFloorNavd88Ft: 7.6,
      } }, map.getCenter());
    });
    const building = page.locator('.leaflet-popup .building-info-card');
    await building.waitFor();
    assert.equal(await building.locator('h3').textContent(), '107 E 9TH AVE');
    await building.getByRole('button', { name: 'See Flood History & Projections' }).waitFor();
    assert.doesNotMatch(await building.textContent(), /Crawlspace|garage depth|estimated occupied floor|2\.0 ft/i);
    const closeBuilding = page.locator('.leaflet-popup-close-button');
    await closeShape(closeBuilding, closeSize);
    await closeBuilding.click();
    await building.waitFor({ state: 'hidden' });

    const failure = await page.evaluate(() => {
      const previousLayer = currentFloodLayer;
      const previousTime = currentHourIndex;
      toast('');
      reportFloodFrameFailure();
      toast('Failed to fetch');
      updateFloodFrameStatus();
      return { retained: map.hasLayer(previousLayer) && currentFloodLayer === previousLayer,
        timeUnchanged: currentHourIndex === previousTime,
        rawToastVisible: document.getElementById('toast').classList.contains('show'),
        legacyMessage: document.getElementById('floodFrameStatus').textContent.includes('Could not load the selected flood image') };
    });
    assert.deepEqual(failure, { retained: true, timeUnchanged: true, rawToastVisible: false, legacyMessage: false });

    await page.evaluate(() => {
      const sample = currentSeriesHours.find(entry => getStageValue(entry) != null);
      const start = Date.parse('2026-11-20T05:00:00Z');
      currentSeriesHours = Array.from({ length: 97 }, (_, hour) => ({ ...sample,
        timeUtc: new Date(start + hour * 3600000).toISOString(),
      }));
      currentHourIndex = currentSeriesHours.length - 1;
      syncSliderBounds();
      renderTimelineDays();
    });
    const tuesday = page.locator('#timelineDayTabs .timeline-day[aria-current="true"]');
    assert.equal(await tuesday.textContent(), 'Tue 24');
    await page.waitForFunction(() => {
      const strip = document.getElementById('timelineDayTabs');
      const day = strip.querySelector('.timeline-day[aria-current="true"]');
      const range = document.createRange();
      range.selectNodeContents(day.querySelector('.timeline-day-label'));
      const text = range.getBoundingClientRect();
      const pill = day.getBoundingClientRect();
      const viewport = strip.getBoundingClientRect();
      if (strip.closest('[data-nww-centered-slider]')) {
        const slider = document.getElementById('hourSlider');
        const track = slider.getBoundingClientRect();
        const thumbWidth = parseFloat(getComputedStyle(slider).getPropertyValue('--nww-thumb-size'));
        const expectedWidth = (track.width - thumbWidth) / (Number(slider.max) - Number(slider.min)) / 2;
        const hit = document.elementFromPoint((text.left + text.right) / 2, (text.top + text.bottom) / 2);
        return Math.abs(pill.width - expectedWidth) < 1 &&
          Math.abs(pill.right - (track.right - thumbWidth / 2)) < 1 &&
          text.left >= viewport.left - 1 && text.right <= viewport.right + 1 && day.contains(hit);
      }
      return text.left >= Math.max(pill.left, viewport.left) - 1 && text.right <= Math.min(pill.right, viewport.right) + 1;
    }, null, { timeout: 8000 });
    if (isMobile) {
      await page.setViewportSize({width:844,height:390});
      await page.waitForFunction(() => document.getElementById("timelineDayTabs").clientWidth > 300);
      await page.setViewportSize({width:320,height:568});
      const activeDateVisible = () => {
        const strip = document.getElementById("timelineDayTabs");
        const day = strip.querySelector(".timeline-day.active").getBoundingClientRect();
        const viewport = strip.getBoundingClientRect();
        return strip.scrollWidth > strip.clientWidth && viewport.width < 200 &&
          day.left >= viewport.left - 1 && day.right <= viewport.right + 1;
      };
      await page.waitForFunction(activeDateVisible, null, { timeout: 8000 });
      // Browsing other dates should never strand the reading above a different day.
      await page.evaluate(() => {
        currentHourIndex = 84;
        syncSliderBounds();
        updateTimelineAccessibility();
        renderTimelineDays();
      });
      const browseEarlierDays = async () => {
        await page.locator('#timelineDayTabs').evaluate(strip => { strip.scrollLeft = 0; });
        await page.waitForFunction(() => document.getElementById('timelineDayTabs').scrollLeft < 2);
      };
      await page.waitForFunction(activeDateVisible, null, { timeout: 8000 });
      await browseEarlierDays();
      await page.locator('#hourSlider').focus();
      await page.waitForFunction(activeDateVisible, null, { timeout: 8000 });
      await browseEarlierDays();
      await page.evaluate(() => { currentHourIndex++; syncSliderBounds(); renderTimelineDays(); });
      await page.waitForFunction(activeDateVisible, null, { timeout: 8000 });
    }
    console.log(`${engine} ${width}×${height} passed layout, help, popup, close controls, retained frame and partial Tuesday checks`);
    await context.close();
  }
} finally {
  await browser.close();
}
