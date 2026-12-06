const { test, expect } = require('@playwright/test');
const clinic = require('../../dev/clinic-playback.json');
const longName = 'Long regional distribution centre with additional handoffs '.repeat(4).trim();
const model = { ...clinic.model, name: longName, nodes: clinic.model.nodes.map(node =>
  node.id === 'waiting' ? { ...node, name: 'Waiting area ' + longName } : node) };

async function loadChat(page) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(({ model, longName }) => {
    const text = 'https://example.test/' + 'n'.repeat(180) + '\n\n```typescript\nconst record = "' + 'x'.repeat(300) + '";\n```';
    localStorage.setItem('astra:conversations:v1:layout-qa', JSON.stringify([{
      id: 'layout-qa', title: longName, turns: [
        { id: 'question', role: 'user', text: longName },
        { id: 'reply', role: 'assistant', status: 'done', text, projectId: 'layout-qa', draft: { model } },
      ],
    }]));
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: {
      writeText: () => Promise.reject(new Error('Denied')),
    } });
  }, { model, longName });
  await page.route('**/api/v1/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    let json = [];
    if (path.endsWith('/auth/me')) json = { user: { id: 'layout-qa', email: 'layout@example.test', display_name: longName }, csrf_token: 'test' };
    else if (path.endsWith('/projects/layout-qa')) json = { id: 'layout-qa', name: longName, latest_version: 1, model };
    else if (path.endsWith('/validate')) json = { valid: true, errors: [] };
    else if (path.endsWith('/runs') && request.method() === 'POST') json = { ...clinic, project_id: 'layout-qa', model };
    else if (path.endsWith('/projects')) json = Array.from({ length: 24 }, (_, i) => ({
      id: 'project-' + i, name: 'Saved project ' + i, status: 'completed', run_count: 2, latest_version: 1, model,
      created_at: '2026-01-02T00:00:00Z', updated_at: '2026-01-02T00:00:00Z',
    }));
    await route.fulfill({ status: 200, json });
  });
  await page.goto('/dashboard?chat=layout-qa');
}

async function fits(page, selector) {
  await expect.poll(() => page.locator(selector).evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
}

test('phone chat fits long content and reports clipboard denial accurately', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await loadChat(page);
  const code = page.getByRole('button', { name: 'Copy code' });
  await code.click();
  await expect(page.getByRole('button', { name: 'Could not copy code' })).toBeVisible();
  const pre = page.locator('[data-slot="agent-response-code"] pre');
  await expect.poll(() => pre.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);
  await fits(page, 'html');
  await fits(page, '.agent-composer');
  await page.getByRole('button', { name: 'Show sidebar' }).click();
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  const actions = page.getByRole('button', { name: /Actions for Saved project/ }).last();
  await actions.click();
  const menu = page.getByRole('menu');
  await expect(menu).toBeInViewport({ ratio: 1 });
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
});

for (const viewport of [{ width: 1024, height: 768 }, { width: 667, height: 375 }]) {
  test(`3D inspector and playback controls fit at ${viewport.width} × ${viewport.height}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await loadChat(page);
    await page.getByRole('button', { name: 'Simulation model' }).click();
    const preview = page.getByRole('region', { name: 'Simulation workspace' });
    if (viewport.width === 1024) {
      await fits(page, '.agent-composer');
      await page.addScriptTag({ path: require.resolve('axe-core/axe.min.js') });
      const violations = await page.evaluate(async () => {
        const result = await window.axe.run(document.querySelector('.agent-shell'), { runOnly: ['label-content-name-mismatch'] });
        return result.violations.map(issue => issue.id);
      });
      expect(violations).toEqual([]);
    }
    await preview.getByText('Steps & links', { exact: true }).click();
    const menu = preview.locator('.scene3d-draft-list');
    await expect(menu).toBeInViewport({ ratio: 1 });
    await fits(page, '.scene3d-draft-list');
    await preview.getByRole('button', { name: 'Connect steps' }).scrollIntoViewIfNeeded();
    await expect(preview.getByRole('button', { name: 'Connect steps' })).toBeInViewport();
    await preview.getByText('Steps & links', { exact: true }).click();
    await preview.getByRole('button', { name: 'Run simulation' }).click();
    const timeline = preview.getByRole('slider', { name: 'Playback time' });
    await timeline.scrollIntoViewIfNeeded();
    await expect(timeline).toBeInViewport();
    await expect.poll(() => timeline.evaluate(input => Math.round(input.getBoundingClientRect().width))).toBeGreaterThan(180);
    await fits(page, '.astra-playback-controls');
    await fits(page, 'html');
  });
}

test('long conversations scroll within the thread and keep the workspace fixed', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 860 });
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.addInitScript(() => {
    const turns = Array.from({ length: 12 }, (_, index) => [
      { id: `question-${index}`, role: 'user', text: `Question ${index + 1}` },
      { id: `answer-${index}`, role: 'assistant', status: 'done',
        text: 'Compare the wait time at each step and check for growing queues.\n\n'.repeat(9) },
    ]).flat();
    localStorage.setItem('astra:conversations:v1:scroll-qa', JSON.stringify([{ id: 'long-chat', title: 'Long conversation', turns }]));
  });
  await page.route('**/api/v1/auth/me', route => route.fulfill({
    json: { user: { id: 'scroll-qa', email: 'scroll@example.test' }, csrf_token: 'test' },
  }));
  await page.goto('/?chat=long-chat');

  const composer = page.getByRole('form', { name: 'Chat composer' });
  const thread = page.getByLabel('Chat messages');
  await expect(composer).toBeInViewport({ ratio: 1 });
  await expect.poll(() => thread.evaluate(element => element.scrollHeight > element.clientHeight)).toBe(true);
  const documentScroll = () => page.evaluate(() => ({
    overflow: document.documentElement.scrollHeight - document.documentElement.clientHeight,
    position: window.scrollY,
  }));
  await expect.poll(documentScroll).toEqual({ overflow: 0, position: 0 });

  const index = page.getByRole('navigation', { name: 'Jump to an earlier message' });
  await index.getByRole('button').first().click();
  await expect(thread.getByText('Question 5', { exact: true })).toBeInViewport();
  await expect(page.getByRole('complementary', { name: 'Conversation sidebar' })).toBeInViewport({ ratio: 1 });
  await expect.poll(documentScroll).toEqual({ overflow: 0, position: 0 });

  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 860 });
    await thread.evaluate(element => { element.scrollTop = 0; });
    await thread.hover();
    await page.mouse.wheel(0, 600);
    await expect.poll(() => thread.evaluate(element => element.scrollTop)).toBeGreaterThan(0);
    await thread.evaluate(element => { element.scrollTop = element.scrollHeight; });
    await page.mouse.wheel(0, 800);
    await expect(composer).toBeInViewport({ ratio: 1 });
    await expect.poll(documentScroll).toEqual({ overflow: 0, position: 0 });
  }
});
