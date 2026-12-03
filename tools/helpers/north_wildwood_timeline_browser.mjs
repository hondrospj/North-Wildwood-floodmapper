import assert from 'node:assert/strict';

export async function ensureMultiHourTimeline(page, activateDay = day => day.click()) {
  const slider = page.locator('#hourSlider');
  if (await slider.evaluate(input => Number(input.max) > Number(input.min))) return slider;

  // A first or last partial day may contain just one reading.
  const start = await page.locator('#timelineDayTabs button').evaluateAll(days =>
    days.find(day => Number(day.dataset.end) > Number(day.dataset.start))?.dataset.start);
  assert.ok(start !== undefined, 'The forecast needs a day with two or more selectable readings');
  const day = page.locator(`#timelineDayTabs button[data-start="${start}"]`);
  await day.waitFor({state: 'visible'});
  await activateDay(day);
  await page.waitForFunction(start => {
    const range = document.getElementById('hourSlider');
    return range.min === start && Number(range.max) > Number(start) && !range.disabled &&
      range.valueAsNumber === currentHourIndex && !pendingTimelineSelection && !requestedTimelineSelection &&
      range.getBoundingClientRect().width > 0;
  }, start, {timeout: 10_000});
  return slider;
}
