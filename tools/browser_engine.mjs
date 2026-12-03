import assert from 'node:assert/strict';

export const browserName = process.env.NWW_BROWSER || 'chromium';

export async function launchAuditBrowser() {
  const playwright = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
  const engine = { chromium: playwright.chromium, firefox: playwright.firefox, webkit: playwright.webkit }[browserName];
  assert.ok(engine?.launch, `Unsupported NWW_BROWSER: ${browserName}`);
  const browser = await engine.launch({
    headless: true,
    ...(browserName === 'chromium' ? {
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
      ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
    } : {}),
  });
  assert.equal(browser.browserType().name(), browserName);
  console.log(`Testing ${browserName} ${browser.version()}`);
  return browser;
}
