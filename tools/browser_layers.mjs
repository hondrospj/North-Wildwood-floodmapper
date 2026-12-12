export async function openLayerGroup(page, name) {
  const summary = page.locator('.layers-card .layer-group > summary').filter({ hasText: name });
  if (!(await summary.evaluate(element => element.parentElement.open))) {
    const activeSummary = page.locator('.layers-card .layer-group[open] > summary');
    if (await activeSummary.isVisible()) await activeSummary.click();
    await summary.click();
  }
}
