export async function openLayerGroup(page, name) {
  const summary = page.locator('.layers-card .layer-group > summary').filter({ hasText: name });
  if (!(await summary.evaluate(element => element.parentElement.open))) {
    await summary.click();
  }
}
