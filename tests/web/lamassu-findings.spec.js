const { test, expect } = require('@playwright/test');
const { installFakeGitHub, createRepo, seedFromTemplate, pageFiles } = require('../helpers/fake-github');

const slug = 'lamassu-bugs-v2-findings';
const inventoryPath = 'projects/general/pages/lamassu-bugs/v2/findings/hallazgos.json';
const report = `<!doctype html><body><h2 id="section">Findings</h2><p id="result">waiting</p><script>
  addEventListener('message', e => {
    if (e.source !== parent) return;
    if (e.data.kbLamassuFindings) document.getElementById('result').textContent = e.data.kbLamassuFindings;
    if (e.data.kbLamassuFindingsError) document.getElementById('result').textContent = 'error';
  });
  parent.postMessage({kbGetLamassuFindings:true}, '*');
</script></body>`;

async function setup(page, includeInventory = true) {
  const repo = seedFromTemplate(createRepo());
  repo.add('Reports', {
    ...pageFiles('general', slug, {format:'html', content:report}),
    ...pageFiles('general', 'other-report', {format:'html', content:report}),
    ...(includeInventory ? {[inventoryPath]:JSON.stringify({hallazgos:[{id:'current'}]})} : {}),
  });
  const gh = await installFakeGitHub(page, {repo});
  return {repo, gh};
}

test('latest findings report receives the current authenticated inventory', async ({page}) => {
  const {repo, gh} = await setup(page);
  await page.goto(`/research/#/wiki/general/${slug}`);
  await expect(page.frameLocator('#rf').locator('#result')).toHaveText('{"hallazgos":[{"id":"current"}]}');
  repo.add('Update inventory', {[inventoryPath]:JSON.stringify({hallazgos:[{id:'updated'}]})});
  await page.evaluate(() => { location.hash = '#/projects'; });
  await expect(page.locator('h1.title')).toHaveText('Projects');
  await page.evaluate(s => { location.hash = '#/wiki/general/' + s; }, slug);
  await expect(page.frameLocator('#rf').locator('#result')).toHaveText('{"hallazgos":[{"id":"updated"}]}');
  expect(gh.requests.filter(r => r.path.endsWith('/' + inventoryPath))).toHaveLength(2);
});

test('failed reads return an error to the report', async ({page}) => {
  await setup(page, false);
  await page.goto(`/research/#/wiki/general/${slug}`);
  await expect(page.frameLocator('#rf').locator('#result')).toHaveText('error');
});

test('other reports and historical revisions cannot request the inventory', async ({page}) => {
  const {repo, gh} = await setup(page);
  await page.goto('/research/#/wiki/general/other-report');
  await expect(page.frameLocator('#rf').locator('#result')).toHaveText('waiting');
  await page.goto(`/research/#/wiki/general/${slug}?rev=${repo.head().oid}`);
  await expect(page.frameLocator('#rf').locator('#result')).toHaveText('waiting');
  expect(gh.requests.filter(r => r.path.endsWith('/' + inventoryPath))).toHaveLength(0);
});

test('collapsed navigation releases space and expanded view is reversible', async ({page}) => {
  await page.setViewportSize({width:1853, height:900});
  await page.addInitScript(() => localStorage.setItem('kb.sidew.p', '700'));
  await setup(page);
  await page.goto(`/research/#/wiki/general/${slug}`);
  await expect(page.locator('#tocToggle')).toBeVisible();
  const normalWidth = (await page.locator('#rf').boundingBox()).width;
  await page.locator('#treeToggle').click();
  await page.locator('#tocToggle').click();
  const rail = await page.locator('#tocToggle').boundingBox();
  const main = await page.locator('#main').boundingBox();
  expect(main.x - (rail.x + rail.width)).toBeLessThan(80);
  expect((await page.locator('#rf').boundingBox()).width).toBeGreaterThan(normalWidth + 300);
  await expect(page.locator('#sideResizer')).toBeHidden();
  await page.locator('#widen').click();
  await expect(page.locator('#side')).toBeHidden();
  await expect(page.locator('.infobox')).toBeVisible();
  await expect(page.locator('#widen')).toHaveAccessibleName('Exit expanded view');
  await expect(page.locator('#widen')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#widen').click();
  await expect(page.locator('#side')).toBeVisible();
  await expect(page.locator('#widen')).toHaveAccessibleName('Expand view');
  await page.locator('#treeToggle').click();
  await page.locator('#tocToggle').click();
  expect((await page.locator('#rf').boundingBox()).width).toBeCloseTo(normalWidth, 0);
  await page.setViewportSize({width:390, height:800});
  await expect(page.locator('#widen')).toBeHidden();
});
