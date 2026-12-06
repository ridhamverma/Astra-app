const { test, expect } = require('@playwright/test');

async function seek(page, minute) {
  const slider = page.getByRole('slider', { name: 'Playback time' });
  await slider.evaluate((input, value) => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, String(value));
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, minute);
  await expect(slider).toHaveAttribute('aria-valuenow', String(minute));
}

async function hardware(page) {
  return page.evaluate(() => {
    const context = document.createElement('canvas').getContext('webgl2');
    if (!context) return null;
    const info = context.getExtension('WEBGL_debug_renderer_info');
    const renderer = info && context.getParameter(info.UNMASKED_RENDERER_WEBGL);
    context.getExtension('WEBGL_lose_context')?.loseContext();
    return renderer || 'WebGL2';
  });
}

for (const width of [1440, 1024, 390]) {
  test(`floor replay and accessible inspection at ${width}px`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/playback-demo?view=3d');
    test.skip(!await hardware(page), 'Requires WebGL2.');
    const stage = page.getByRole('group', { name: 'Clinic operations floor' });
    await expect(stage.locator('canvas')).toBeVisible();
    await seek(page, 12);
    await expect(page.locator('.scene3d-headline')).toContainText('slowest step');
    await expect(page.locator('.scene3d-kpi:visible')).toHaveCount(width < 650 ? 2 : 4);
    await page.getByRole('button', { name: 'Areas', exact: true }).click();
    const areas = page.getByRole('group', { name: 'Areas', exact: true });
    await expect(areas.getByRole('button').first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(areas.getByRole('button', { name: /Reception waiting/ })).toBeFocused();
    await page.keyboard.press('Enter');
    const panel = page.getByRole('complementary', { name: 'Area details' });
    await expect(panel.getByRole('heading', { name: 'Reception waiting' })).toBeVisible();
    await expect(panel.getByRole('heading', { name: 'What you could do' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(panel).toHaveCount(0);
    await page.getByText('View', { exact: true }).click();
    await page.getByRole('button', { name: 'Reset camera to whole site' }).click();
    await expect(page.getByRole('combobox', { name: 'Camera view' })).toHaveValue('');
    await page.getByRole('combobox', { name: 'Scene style' }).selectOption('factory');
    await expect(page.getByRole('group', { name: 'Factory operations floor' }).locator('canvas')).toBeVisible();
    await expect(page.getByText('Parts inside')).toBeVisible();
    await page.getByRole('combobox', { name: 'Scene style' }).selectOption('auto');
    await page.getByText('View', { exact: true }).click();
    await expect(stage.locator('canvas')).toBeVisible();
    await stage.scrollIntoViewIfNeeded();
    const first = await stage.screenshot({ animations: 'disabled', scale: 'css' });
    await page.waitForTimeout(400);
    const second = await stage.screenshot({ animations: 'disabled', scale: 'css' });
    expect(second.equals(first)).toBeTruthy();
    await testInfo.attach('floor', { body: second, contentType: 'image/png' });
    await page.getByRole('button', { name: 'Event log', exact: true }).click();
    await page.getByRole('complementary', { name: 'Event log' }).locator('.event-log-row[aria-current="step"]').click();
    await expect(page.getByRole('complementary', { name: 'Visit details' })).toBeVisible();
    const prefix = await page.getByRole('slider', { name: 'Playback time' }).getAttribute('aria-valuenow');
    await page.getByRole('button', { name: 'Map', exact: true }).click();
    await expect(page.locator('.playback-station').first()).toBeVisible();
    await expect(page.getByRole('slider', { name: 'Playback time' })).toHaveAttribute('aria-valuenow', prefix);
  });
}

test('the map takes over when WebGL2 is unavailable', async ({ page }) => {
  await page.addInitScript(() => {
    const getContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      return type === 'webgl2' ? null : getContext.call(this, type, ...args);
    };
  });
  await page.goto('/playback-demo?view=3d');
  await expect(page.getByRole('status').filter({ hasText: 'Showing the map instead' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Map', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.playback-station').first()).toBeVisible();
});

test('high-volume 3D playback stays under 18 ms per frame on a GPU', async ({ page }, testInfo) => {
  test.skip(process.env.ASTRA_FLOOR_GPU_QA !== '1', 'Run on a dedicated GPU with ASTRA_FLOOR_GPU_QA=1.');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/playback-demo?view=3d&scenario=stress');
  const renderer = await hardware(page);
  test.skip(!renderer || /swiftshader|llvmpipe|software/i.test(renderer), 'GPU required for timing.');
  await expect(page.getByText('Simplified 3D view for large models')).toBeVisible();
  await seek(page, 1);
  await page.getByRole('combobox', { name: 'Playback speed' }).click();
  await page.getByRole('option', { name: '4×', exact: true }).click();
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  const frameTime = await page.evaluate(() => new Promise(resolve => {
    let count = 0, start;
    function tick(now) {
      start ??= now;
      if (now - start >= 3000) resolve((now - start) / count);
      else { count++; requestAnimationFrame(tick); }
    }
    requestAnimationFrame(tick);
  }));
  await testInfo.attach('GPU timing', { body: JSON.stringify({ frameTime, renderer }), contentType: 'application/json' });
  expect(frameTime).toBeLessThan(18);
});

test('3D replay falls back after repeated graphics context loss', async ({ page }) => {
  await page.goto('/playback-demo?view=3d');
  test.skip(!await hardware(page), 'Requires WebGL2.');
  const canvas = page.locator('.scene3d-stage canvas');
  await expect(page.locator('.scene3d-label:visible').first()).toBeVisible();
  await canvas.evaluate(element => {
    element.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    element.dispatchEvent(new Event('webglcontextrestored'));
  });
  await expect(canvas).toBeVisible();
  await canvas.evaluate(element => element.dispatchEvent(new Event('webglcontextlost', { cancelable: true })));
  await expect(page.getByRole('status').filter({ hasText: 'Showing the map instead' })).toBeVisible();
});

test('the agent model opens in 3D before running and replays in 3D', async ({ page }) => {
  const fixture = require('../../dev/clinic-playback.json');
  const project = { id: fixture.project_id, name: fixture.model.name, latest_version: 1, model: fixture.model };
  await page.setViewportSize({ width: 1440, height: 920 });
  await page.addInitScript(model => {
    localStorage.setItem('astra:conversations:v1:floor-preview', JSON.stringify([{
      id: 'floor-test', title: 'Clinic playback', turns: [
        { id: 'floor-run', role: 'assistant', text: 'The model is ready.', status: 'done', draft: { model } },
      ],
    }]));
    localStorage.setItem('astra-playback-view', 'map');
    localStorage.setItem('astra-motion', 'reduce');
  }, fixture.model);
  await page.route('**/api/v1/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let data = [];
    if (path.endsWith('/auth/me')) data = { user: { id: 'floor-preview', email: 'floor-preview@example.test', display_name: 'Floor preview' }, csrf_token: 'test' };
    else if (path.endsWith('/validate')) data = { valid: true, errors: [] };
    else if (path.endsWith('/projects') && request.method() === 'POST') data = { ...project, model: request.postDataJSON().model };
    else if (path.endsWith('/projects/' + project.id)) data = project;
    else if (path.endsWith('/runs') && request.method() === 'POST') data = fixture;
    await route.fulfill({ status: 200, json: data });
  });
  await page.goto('/dashboard?chat=floor-test');
  test.skip(!await hardware(page), 'Requires WebGL2.');
  await page.getByRole('button', { name: 'Simulation model', exact: true }).click();
  const preview = page.getByRole('region', { name: 'Simulation workspace' });
  const builder = preview.locator('.scene3d-draft');
  await expect(builder.locator('canvas')).toBeVisible();
  await expect(preview.locator('.react-flow')).toHaveCount(0);
  await expect(preview.getByRole('tab', { name: 'Builder', exact: true })).toHaveAttribute('aria-selected', 'true');
  await builder.getByText('Steps & links', { exact: true }).click();
  await builder.locator('.scene3d-draft-list').getByRole('button', { name: 'Reception waiting', exact: true }).click();
  const properties = preview.getByRole('dialog', { name: 'Properties' });
  await expect(properties.getByRole('textbox', { name: 'Node name', exact: true })).toHaveValue('Reception waiting');
  await properties.getByRole('button', { name: 'Move area forward' }).click();
  await properties.getByRole('textbox', { name: 'Node name', exact: true }).fill('Reception lounge');
  await properties.getByRole('button', { name: 'Close properties' }).click();
  await builder.getByRole('combobox', { name: 'Add step' }).selectOption('source');
  await properties.getByRole('textbox', { name: 'Node name', exact: true }).fill('Overflow entrance');
  await properties.getByRole('button', { name: 'Close properties' }).click();
  await builder.getByText('Steps & links', { exact: true }).click();
  await builder.getByRole('combobox', { name: 'From', exact: true }).selectOption({ label: 'Overflow entrance' });
  await builder.getByRole('combobox', { name: 'To', exact: true }).selectOption({ label: 'Reception lounge' });
  await builder.getByRole('button', { name: 'Connect steps', exact: true }).click();
  await expect(builder.getByRole('button', { name: 'Overflow entrance → Reception lounge', exact: true })).toBeVisible();
  await builder.getByText('Steps & links', { exact: true }).click();
  const saved = page.waitForRequest(request => request.method() === 'POST' && new URL(request.url()).pathname.endsWith('/projects'));
  await preview.getByRole('button', { name: 'Run simulation', exact: true }).click();
  const model = (await saved).postDataJSON().model;
  const waiting = model.nodes.find(node => node.id === 'waiting');
  expect(waiting.name).toBe('Reception lounge');
  expect(waiting.position.y).toBe(fixture.model.nodes.find(node => node.id === 'waiting').position.y + 80);
  const added = model.nodes.find(node => node.name === 'Overflow entrance');
  expect(model.edges.some(edge => edge.source === added.id && edge.target === waiting.id)).toBe(true);
  await expect(preview.getByRole('tab', { name: 'Playback', exact: true })).toHaveAttribute('aria-selected', 'true');
  const floor = preview.locator('.scene3d-view');
  await expect(floor.locator('canvas')).toBeVisible();
  await expect(floor).toHaveAttribute('data-compact', 'true');
  await expect(preview.getByRole('button', { name: 'Map', exact: true })).toBeVisible();
  await expect(floor.locator('.scene3d-kpi:visible')).toHaveCount(2);
  await preview.getByText('Options', { exact: true }).click();
  await expect(preview.getByRole('button', { name: 'Motion off' })).toBeDisabled();
  await preview.getByText('Options', { exact: true }).click();
  await seek(page, 7.1);
  await preview.getByRole('button', { name: 'Areas', exact: true }).click();
  await preview.getByRole('group', { name: 'Areas', exact: true }).getByRole('button', { name: /Reception waiting/ }).click();
  await expect(preview.getByRole('complementary', { name: 'Area details' })).toBeVisible();
});
