import { openLayerGroup } from './browser_layers.mjs';
import assert from 'node:assert/strict';
import { stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { ensureMultiHourTimeline } from './helpers/north_wildwood_timeline_browser.mjs';
import { touchMapGesture } from './browser_map_view.mjs';

const playwright = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
const name = process.env.NWW_BROWSER || 'chromium';
const browser = await playwright[name].launch({
  headless: true,
  ...(name === 'chromium' ? { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] } : {}),
});
const url = process.env.NWW_TEST_URL || 'http://127.0.0.1:8765/index.html';
const candidate = process.env.NWW_PHONE_PREVIEW_HTML;
const viewports = [
  {width: 320, height: 640},
  {width: 390, height: 844},
  {width: 844, height: 390},
  {width: 568, height: 320},
  {width: 820, height: 1180},
];
const overlap = (a,b) => a && b && Math.min(a.right,b.right) - Math.max(a.x,b.x) > 1 &&
  Math.min(a.bottom,b.bottom) - Math.max(a.y,b.y) > 1;

async function checkAttributionClearance(page) {
  const geometry = await page.locator('#map .leaflet-control-attribution').evaluate(attribution => {
    const time = document.getElementById('timelineBubble');
    const pill = time.getBoundingClientRect().toJSON();
    const walker = document.createTreeWalker(attribution, NodeFilter.SHOW_TEXT);
    const fragments = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const content = node.textContent;
      if (!content.trim() || getComputedStyle(node.parentElement).visibility !== 'visible') continue;
      let hidden = false;
      for (let parent = node.parentElement; parent; parent = parent.parentElement) {
        if (Number(getComputedStyle(parent).opacity) === 0) { hidden = true; break; }
      }
      if (hidden) continue;
      const range = document.createRange();
      range.setStart(node, content.search(/\S/));
      range.setEnd(node, content.trimEnd().length);
      for (const rect of range.getClientRects()) {
        if (rect.width && rect.height) fragments.push({text: content.trim(), rect: rect.toJSON()});
      }
    }
    return { pill, pillVisibility: getComputedStyle(time).visibility, fragments, width: innerWidth, height: innerHeight };
  });
  assert.ok(geometry.pill.width && geometry.pill.height && geometry.pillVisibility === 'visible',
    'The timeline pill must be displayed');
  assert.match(geometry.fragments.map(fragment => fragment.text).join(' '), /Esri/i,
    'A visible provider credit must be present in the live map attribution');
  for (const {text, rect} of geometry.fragments) {
    assert.ok(rect.left >= -1 && rect.right <= geometry.width + 1 && rect.top >= -1 &&
      rect.bottom <= geometry.height + 1 && !overlap(rect, geometry.pill),
    `Attribution “${text}” must stay onscreen and clear the timeline at ${geometry.width}×${geometry.height}: ${JSON.stringify({rect,pill:geometry.pill})}`);
  }
}

async function checkExtremeViewports(page) {
  await page.locator('#mobileControlsClose').tap();
  await page.setViewportSize({ width: 200, height: 550 });
  await page.waitForFunction(() => {
    const header = document.getElementById('nwwMobileUtilities');
    return parseFloat(document.body.style.getPropertyValue('--phone-utilities-height')) === Math.ceil(header.getBoundingClientRect().height);
  });
  const portrait = await page.evaluate(() => {
    const title = document.getElementById('mapTitleBadge');
    const bounds = title.getBoundingClientRect();
    const labels = [...title.querySelectorAll('.nww-mobile-title > *')];
    const transport = [...document.querySelectorAll('#playBtn,#timelineSpeedBtn,#timelineStepBack,#timelineStepForward')]
      .map(button => button.getBoundingClientRect().toJSON());
    return { transport, fits: labels.every(label => {
      const range = document.createRange();
      range.selectNodeContents(label);
      return [...range.getClientRects()].every(rect => rect.left >= bounds.left && rect.right <= bounds.right);
    }) };
  });
  assert(portrait.fits, 'The full town name fits at a narrow browser zoom width');
  const ordered = portrait.transport.sort((a,b) => a.left - b.left);
  assert(ordered.every((box,index) => box.width >= 44 && box.left >= 0 && box.right <= 200 &&
    (index === 0 || ordered[index - 1].right <= box.left)), JSON.stringify(ordered));

  await page.locator('#mobileControlsToggle').tap();
  const drawer = page.locator('#leftPanel[aria-modal="true"]');
  await drawer.getByRole('tab',{name:'Flood data'}).tap();
  await drawer.locator('#observedDataBtn').tap();
  await drawer.locator('#observedCalendarOpenBtn').tap();
  const calendar = page.locator('#observedCalendarModal');
  await calendar.locator('#calendarGrid button:not([disabled])').first().waitFor();
  const categories = await calendar.locator('.calendar-key-item').evaluateAll(items => items.map(item => {
    const label = item.lastElementChild;
    const range = document.createRange();
    range.selectNodeContents(label);
    const text = range.getBoundingClientRect();
    const bounds = item.getBoundingClientRect();
    return {text:label.textContent, fits:text.left >= bounds.left && text.right <= bounds.right};
  }));
  assert.deepEqual(categories, ['Minor','Moderate','Major'].map(text => ({text, fits:true})));
  await calendar.locator('#observedCalendarCloseBtn').tap();
  await calendar.waitFor({state:'hidden'});
  const controls = page.locator('#mobileControlsToggle');
  if (await controls.isVisible()) await controls.tap();
  await drawer.locator('#forecastDataBtn').tap();
  await drawer.locator('#mobileControlsClose').tap();

  for (const [width,height] of [[320,256],[400,225],[427,267],[480,270],[500,250],[568,240]]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(() => floodFrameState === 'ready' && !pendingTimelineSelection && !requestedTimelineSelection);
    await page.waitForFunction(w => map.getSize().x === w, width);
    const actions = await page.locator('.nww-mobile-actions').boundingBox();
    const credit = await page.locator('#map .leaflet-control-attribution').boundingBox();
    assert(credit && actions && credit.y >= actions.y + actions.height, 'Credits clear the controls at ' + width);
    await checkAttributionClearance(page);
    const warning = 'Observed detail could not load. Previous interval shown. Select an interval to retry.';
    await page.evaluate(message => {
      setFloodFrameStatus(message,'error');
      updateFloodFrameStatus();
    },warning);
    const notice = page.locator('#floodFrameStatus');
    await notice.waitFor();
    await page.waitForFunction(() => !document.getElementById('timelineBubble').style.left);
    assert.equal(await notice.textContent(),warning);
    const noticeBounds = await notice.evaluate(element => element.getBoundingClientRect().toJSON());
    for (const id of ['nwwMobileUtilities','timelineBubble','timelineDock']) {
      const bounds = await page.locator(`#${id}`).evaluate(element => element.getBoundingClientRect().toJSON());
      assert(!overlap(noticeBounds,bounds), `The wrapping flood warning clears ${id} at width ${width}`);
    }
    await page.evaluate(() => { setFloodFrameStatus('');updateFloodFrameStatus(); });
    await notice.waitFor({state:'hidden'});
    await page.waitForFunction(() => Boolean(document.getElementById('timelineBubble').style.left));
  }

  await page.setViewportSize({ width: 568, height: 240 });
  await page.locator('#mobileControlsToggle').tap();
  await drawer.waitFor();
  const drawerBox = await drawer.boundingBox();
  const closeBox = await page.locator('#mobileControlsClose').boundingBox();
  assert(closeBox.x >= drawerBox.x && closeBox.x + closeBox.width <= drawerBox.x + drawerBox.width,
    'The landscape close button belongs inside its drawer');
  await drawer.getByRole('tab',{name:'Tools'}).tap();
  const exportButton = drawer.locator('#openDownloadModalBtn');
  await exportButton.focus();
  assert(await exportButton.evaluate(button => {
    const {left,top,width,bottom} = button.getBoundingClientRect();
    return [top + 2, bottom - 2].every(y => button.contains(document.elementFromPoint(left + width / 2,y)));
  }), 'Short landscape exposes both ends of the keyboard-focused Export button');
  await exportButton.press('Enter');
  await page.locator('#downloadModal').waitFor();
  await page.locator('#downloadModalCloseBtn').tap();
  await page.locator('#downloadModal').waitFor({state:'hidden'});
}

try {
  for (const viewport of viewports) {
    const context = await browser.newContext({ viewport, ...(name === 'firefox' ? {} : { isMobile: true }), hasTouch: true });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    if (candidate) {
      await page.route(url, route => route.fulfill({path:candidate, contentType:'text/html; charset=utf-8'}));
      await page.route(new URL('assets/**',url).href, async route => {
        const path=join(dirname(candidate),'assets',decodeURIComponent(new URL(route.request().url()).pathname.split('/assets/')[1]));
        if (!await stat(path).then(file=>file.isFile(),()=>false)) return route.continue();
        return route.fulfill({path, ...(path.endsWith('.js') ? {contentType:'application/javascript; charset=utf-8'} : {})});
      });
    }
    await page.goto(url, {waitUntil:'domcontentloaded', timeout:45_000});
    await page.waitForFunction(() => floodFrameState === 'ready' && document.body.dataset.siteLoader === 'complete' &&
      Boolean(map?.attributionControl?.getContainer()), {}, {timeout:45_000});
    await checkAttributionClearance(page);
    const state = await page.evaluate(() => {
      const box = id => {
        const element = document.querySelector(id);
        return element?.getClientRects().length ? element.getBoundingClientRect().toJSON() : null;
      };
      const range=document.getElementById('hourSlider');
      return {
        singleTime:range.min === range.max, sliderDisabled:range.disabled,
        singleTimeLayout:document.getElementById('timelineDock').dataset.singleTimelineTime,
        title:box('#mapTitleBadge'), key:box('#nwwMobileLegendToggle'), controls:box('#mobileControlsToggle'),
        tour:box('#mobileMapperTutorialBtn'), credits:box('#mapCredits summary'),
        toolbar:box('#nwwMobileUtilities'), dock:box('#timelineDock'),
        nav:['#nwDefaultNavControl','.leaflet-control-zoom','.nw-direction-wheel','.nw-simple-zoom'].map(box),
        time:box('#timelineBubble'), steps:['#timelineStepBack','#timelineStepForward','#playBtn'].map(box),
        days:box('#timelineDayTabs'), slider:box('#hourSlider'), legend:box('#timelineFloodKey'),
        width:innerWidth,height:innerHeight,scrollWidth:document.documentElement.scrollWidth,
      };
    });
    const layout = JSON.stringify({viewport,state});
    assert.equal(state.width,state.scrollWidth,layout);
    assert.equal(state.sliderDisabled,state.singleTime,layout);
    assert.equal(state.singleTimeLayout,String(state.singleTime),layout);
    if (state.singleTime) assert.equal(state.slider,null,layout);
    for (const part of [state.title,state.key,state.controls,state.tour,state.toolbar,state.dock,
      ...state.steps,state.days,...(state.singleTime ? [] : [state.slider]),state.legend]) {
      assert(part && part.x>=-1 && part.right<=state.width+1 && part.y>=0 && part.bottom<=state.height+1,layout);
    }
    const shortLandscape=viewport.height<500;
    const dockHeight=state.singleTime ? (shortLandscape ? 84 : 130) : (shortLandscape ? 106 : 154);
    assert.equal(state.dock.height,dockHeight,layout);
    assert(state.nav.every(box => box === null),layout);
    assert.equal(state.credits,null,'Map credits disclosure is removed');
    assert.ok(state.toolbar.height === 50 && state.toolbar.bottom < state.dock.top,layout);
    assert.ok(state.title.left >= state.toolbar.left && state.title.right <= state.tour.left,layout);
    const actions = [state.tour,state.controls,state.key];
    for (const [index,button] of actions.entries()) {
      assert.ok(button.top >= state.toolbar.top && button.bottom <= state.toolbar.bottom,layout);
      assert.ok(Math.abs(button.top - state.tour.top) <= 1,layout);
      assert.ok(index === 0 || actions[index - 1].right <= button.left,layout);
    }
    for (const button of [...actions,...state.steps]) {
      assert.ok(button.height>=44 && button.width>=44,layout);
    }
    const header = await page.locator('#nwwMobileUtilities').evaluate(toolbar => {
      const rect = toolbar.getBoundingClientRect();
      const title = toolbar.querySelector('#mapTitleBadge').getBoundingClientRect();
      const actions = toolbar.querySelector('.nww-mobile-actions').getBoundingClientRect();
      const gapHit = document.elementFromPoint((title.right + actions.left) / 2, (title.top + title.bottom) / 2);
      const labels = toolbar.querySelectorAll('.nww-mobile-title strong,.nww-mobile-title > span,.nww-mobile-actions button > span:last-child');
      const actionTextTops = [...labels].slice(-3).map(label => label.getBoundingClientRect().top);
      return {
        strings: [...labels].map(label => label.textContent),
        aligned: Math.max(...actionTextTops) - Math.min(...actionTextTops) <= .5,
        clearGap: actions.left - title.right >= 8 && !toolbar.contains(gapHit),
        fits: [...labels].every(label => {
          const style = getComputedStyle(label);
          if (style.visibility !== 'visible' || Number(style.opacity) === 0) return false;
          const text = document.createRange();
          text.selectNodeContents(label);
          const textRects = [...text.getClientRects()];
          return textRects.length === 1 && textRects.every(box => box.left >= rect.left && box.right <= rect.right &&
            box.top >= rect.top && box.bottom <= rect.bottom);
        }),
        reachable: [...toolbar.querySelectorAll('.nww-mobile-actions button')].every(button => {
          const box = button.getBoundingClientRect();
          return button.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
        }),
      };
    });
    assert.deepEqual(header.strings,['North Wildwood','Flood Mapper','Tour','Controls','Legend']);
    assert.ok(header.fits && header.reachable && header.clearGap && header.aligned,layout);
    for (const [a,b] of [[state.time,state.steps[0]],[state.steps[0],state.steps[1]],
      [state.steps[1],state.steps[2]],[state.days,state.slider]]) {
      assert(!overlap(a,b),layout);
    }
    assert.ok(state.time.bottom <= state.dock.top && state.time.left >= state.dock.left &&
      state.time.right <= state.dock.right, 'The reading follows the thumb above the dock without clipping');
    const painted = await page.locator('#timelineBubble').evaluate(pill=>new Promise(resolve=>{
      const observer=new IntersectionObserver(([entry])=>{
        observer.disconnect();
        resolve(entry.intersectionRatio);
      });
      observer.observe(pill);
    }));
    assert.ok(painted > .99, 'The dock does not clip the floating reading');
    const decoration = await page.locator('#timelineBubble').evaluate(pill=>{
      const level=getComputedStyle(pill.querySelector('.timeline-bubble-stage'));
      return {pointer:getComputedStyle(pill,'::before').display,background:level.backgroundColor,border:level.borderTopWidth};
    });
    assert.deepEqual(decoration,{pointer:'none',background:'rgba(0, 0, 0, 0)',border:'0px'},
      'Compact slider readings have plain text and no pointer decoration');
    if (viewport.width === 390) {
      const slider=await ensureMultiHourTimeline(page,day=>day.tap());
      await page.waitForFunction(()=>{
        const pill=document.getElementById('timelineBubble');
        return pill.hasAttribute('data-nww-thumb-follow') && Boolean(pill.style.left);
      },null,{timeout:3_000});
      const track=await slider.boundingBox();
      const ends=await slider.evaluate(input=>({
        min:Number(input.min), max:Number(input.max), value:input.valueAsNumber,
        startX:document.getElementById('timelineBubble').getBoundingClientRect().x,
      }));
      assert.ok(ends.max > ends.min);
      const factor=ends.value >= (ends.max + ends.min)/2 ? .12 : .88;
      await page.touchscreen.tap(track.x + track.width * factor,track.y + track.height/2);
      await page.waitForFunction(start=>{
        const range=document.getElementById('hourSlider');
        return range.valueAsNumber !== start && range.valueAsNumber === currentHourIndex &&
          !pendingTimelineSelection && !requestedTimelineSelection;
      },ends.value);
      // On phones the reading follows the committed hour on the next animation frame.
      await page.waitForFunction(({startX,direction})=>{
        const pill=document.getElementById('timelineBubble');
        return (pill.getBoundingClientRect().x - startX) * direction > 16;
      },{startX:ends.startX,direction:factor < .5 ? -1 : 1},{timeout:3_000});
      await checkAttributionClearance(page);
    }
    const timeline = await page.locator('#timelineDock').evaluate(dock => {
      const key = dock.querySelector('#timelineFloodKey');
      const fits = (text, box) => text.left >= box.left - 0.25 && text.right <= box.right + 0.25 &&
        text.top >= box.top - 0.25 && text.bottom <= box.bottom + 0.25;
      const labels = () => [...key.querySelectorAll('.timeline-key-item > .timeline-key-label')].map(label => {
        const text = document.createRange();
        text.selectNodeContents(label);
        const bounds = text.getBoundingClientRect();
        return {text:label.textContent,
          fits:bounds.width > 0 && bounds.height > 0 && [label.parentElement, key, dock]
            .every(container => fits(bounds, container.getBoundingClientRect()))};
      });
      const dates = [...dock.querySelectorAll('.timeline-day')].map(day => ({
        colored: getComputedStyle(day).backgroundImage !== 'none',
        stripe: getComputedStyle(day, '::after').content,
      }));
      const forecast = labels();
      // Past and Modeled use this compact dock when they have one timestamp.
      const oldSingleTime = dock.getAttribute('data-single-timeline-time');
      dock.dataset.singleTimelineTime = 'true';
      const singleTime = labels();
      if (oldSingleTime === null) dock.removeAttribute('data-single-timeline-time');
      else dock.dataset.singleTimelineTime = oldSingleTime;
      return {forecast, singleTime, dates};
    });
    for (const labels of [timeline.forecast, timeline.singleTime]) {
      assert.deepEqual(labels.map(({text}) => text), ['No Flooding', 'Minor', 'Moderate', 'Major']);
      assert(labels.every(({fits}) => fits), JSON.stringify({viewport, labels}));
    }
    assert(timeline.dates.length > 0 && timeline.dates.every(date => date.colored && date.stripe === 'none'),layout);
    assert.equal(await page.locator('#mobileMapperTutorialBtn').getAttribute('aria-label'),'Take the Flood Mapper Tour');
    await page.evaluate(()=>{ document.body.dataset.tourAttention='true'; });
    assert.equal(await page.locator('#mobileMapperTutorialBtn').evaluate(el=>getComputedStyle(el).animationName),'none');
    const attribution = await page.locator('#map .leaflet-control-attribution').textContent();
    assert.doesNotMatch(attribution, /\bLeaflet\b/);
    const key = page.getByRole('button',{name:'Legend',exact:true});
    await key.tap();
    await page.waitForFunction(()=>document.getElementById('nwwMobileLegendToggle').getAttribute('aria-expanded')==='true');
    for (const attr of ['role','tabindex','aria-expanded']) {
      assert.equal(await page.locator('#legendDock').getAttribute(attr),null,'Only the native Legend button owns disclosure state');
    }
    const legend = page.locator('#legendList');
    await legend.waitFor({state:'visible'});
    assert.match(await legend.textContent(),/Shallow|Minor/);
    assert((await legend.boundingBox()).y > state.key.bottom,layout);
    const panel = await page.locator('#legendDock').boundingBox();
    assert.ok(Math.abs(panel.x + panel.width / 2 - (state.toolbar.x + state.toolbar.width / 2)) <= 1,
      'The open legend is centered inside the toolbar’s safe area');
    assert.deepEqual(await key.evaluate(element => element.getBoundingClientRect().toJSON()), state.key,
      'Opening the legend must preserve the button’s full DOM rectangle');
    const controlsWhileOpen = await page.locator('#mobileControlsToggle').boundingBox();
    assert.ok(Math.abs(controlsWhileOpen.x-state.controls.x) <= 1,layout);
    const depthSpacing = await legend.locator('.depth-legend-labels').evaluate(labels => {
      const shallow = labels.children[1].getBoundingClientRect();
      const deep = labels.children[2].getBoundingClientRect();
      return { gap: deep.left - shallow.right, font: parseFloat(getComputedStyle(labels).fontSize) };
    });
    assert(depthSpacing.gap >= 16 && depthSpacing.font >= 13,JSON.stringify({viewport,depthSpacing}));
    if (name === 'chromium' && viewport.width === 390 && viewport.height === 844) {
      assert.equal(await page.locator('#legendDock').evaluate(el => getComputedStyle(el).pointerEvents),'none');
      const origin = {x:panel.x + panel.width / 2, y:panel.y + 35};
      const session = await page.context().newCDPSession(page);
      try {
        for (const [moveX,moveY,axis,sign] of [[70,0,'lng',-1],[-70,0,'lng',1],[0,70,'lat',1],[0,-45,'lat',-1]]) {
          const center = await page.evaluate(() => {
            window.mobilePanSettled = false;
            map.once('moveend', () => { window.mobilePanSettled = true; });
            return map.getCenter();
          });
          await touchMapGesture(page,{moveX,moveY,fingers:1,origin,session});
          await page.waitForFunction(() => window.mobilePanSettled,null,{timeout:5000});
          const next = await page.evaluate(() => map.getCenter());
          assert.ok((next[axis]-center[axis])*sign>0.0001,JSON.stringify({moveX,moveY,center,next}));
        }
      } finally {
        await session.detach();
      }
      assert.equal(await key.getAttribute('aria-expanded'),'true','Panning preserves the open legend');
    }
    await key.tap();
    await legend.waitFor({state:'hidden'});
    await key.press('Space');
    await legend.waitFor({state:'visible'});
    await key.press('Escape');
    await legend.waitFor({state:'hidden'});
    assert.equal(await key.getAttribute('aria-expanded'),'false');
    assert(await key.evaluate(button=>document.activeElement===button));

    await page.getByRole('button',{name:'Take the Flood Mapper Tour'}).tap();
    await page.locator('#mapperTutorialCard').waitFor();
    await page.locator('#mapperTutorialClose').tap();
    await page.locator('#mapperTutorialCard').waitFor({state:'hidden'});
    const controlsButton = page.locator('#mobileControlsToggle');
    assert.equal((await controlsButton.innerText()).trim(), 'Controls', 'Closing the tour preserves the Controls label');
    assert.ok(await controlsButton.locator('.nww-mobile-icon--controls').isVisible(), 'The controls icon survives the tour');

    if (name === 'chromium' && viewport.width === 390 && viewport.height === 844) {
      const start = await page.evaluate(() => ({ center: map.getCenter(), zoom: map.getZoom() }));
      await touchMapGesture(page, { moveX: 48, moveY: 28 });
      await page.waitForFunction(center => !map._animatingZoom && !map.touchZoom._zooming &&
        map.getCenter().distanceTo(center) > 5,start.center);
      await touchMapGesture(page, { spread: 60 });
      await page.waitForFunction(zoom => map.getZoom() > zoom,start.zoom);
    }
    await page.locator('#mobileControlsToggle').tap();
    const drawer = page.locator('#leftPanel[aria-modal="true"]');
    await drawer.waitFor();
    const view = drawer.locator('#nwwDrawerViewMode .nw-simple-view');
    await view.waitFor();
    assert.match(await view.getAttribute('aria-label'),/2D view active/);
    const mapTab = drawer.getByRole('tab',{name:'Map layers'});
    await mapTab.tap();
    await page.waitForFunction(() => {
      const panel = document.getElementById('leftPanel');
      const layers = panel.querySelector('.layers-card');
      const address = panel.querySelector('#townAddressCard');
      return panel.dataset.nwwSection === 'map' &&
        panel.querySelector('[data-group="map"]').getAttribute('aria-selected') === 'true' &&
        (!address.getClientRects().length || layers.getBoundingClientRect().top < address.getBoundingClientRect().top);
    }, {}, {timeout:7_000});
    await openLayerGroup(page, 'Transportation');
    await drawer.getByRole('switch',{name:'Flooded Roads',exact:true}).waitFor();
    await drawer.getByRole('tab',{name:'Tools'}).tap();
    assert.equal(await drawer.getByText('Map credits', {exact:true}).count(), 0);
    await page.locator('#townAddressCard').waitFor();
    await page.locator('#openDownloadModalBtn').tap();
    await page.locator('#downloadModal').waitFor();
    await page.locator('#downloadModalCloseBtn').tap();
    await page.locator('#downloadModal').waitFor({state:'hidden'});
    if (viewport.width === 390 && viewport.height === 844) {
      await view.tap();
      await page.waitForFunction(() => window.NORTH_WILDWOOD_3D?.state().ready && document.body.dataset.mapViewMode === '3d' &&
        document.querySelector('.nw-simple-view').getAttribute('aria-busy') === 'false',null,{timeout:90_000});
      await page.locator('#mobileControlsClose').tap();
      if (name === 'chromium') {
        const initial = await page.evaluate(() => {
          const map3d = NORTH_WILDWOOD_3D.getMap();
          return {center:map3d.getCenter().toArray(),zoom:map3d.getZoom()};
        });
        await touchMapGesture(page,{moveX:48,moveY:28});
        await page.waitForFunction(center => {
          const map3d = NORTH_WILDWOOD_3D.getMap();
          const revised = map3d.getCenter().toArray();
          return !map3d.isMoving() && (Math.abs(revised[0]-center[0])+Math.abs(revised[1]-center[1])) > 0.0001;
        },initial.center);
        await touchMapGesture(page,{spread:60});
        await page.waitForFunction(zoom => NORTH_WILDWOOD_3D.getMap().getZoom() > zoom,initial.zoom);
      }
    }
    if (viewport.width === 820) await checkExtremeViewports(page);
    assert.deepEqual(errors,[]);
    console.log(`${name} ${viewport.width}×${viewport.height}: header, credits, navigation, timeline, and drawer passed`);
    await context.close();
  }
} finally {
  await browser.close();
}
