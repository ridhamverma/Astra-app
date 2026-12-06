const { test, expect } = require('@playwright/test');
const fs = require('node:fs/promises');
const { model } = require('../../dev/clinic-playback.json');

test('sidebar actions pin, export, duplicate, and archive a saved chat', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.addInitScript((model) => {
    if (localStorage.getItem('astra:conversations:v1:history-qa')) return;
    localStorage.setItem('astra:conversations:v1:history-qa', JSON.stringify([
      {
        id: 'clinic-chat', title: 'Clinic queues', turns: [
          { id: 'question', role: 'user', text: 'Model a clinic.' },
          { id: 'reply', role: 'assistant', text: 'Here is your clinic model.', status: 'done',
            projectId: 'saved-project', draft: { model, assumptions: ['Two doctors on shift.'] } },
        ],
      },
      { id: 'other-chat', title: 'Warehouse workflow', turns: [] },
    ]));
  }, model);
  await page.route('**/api/v1/auth/me', route => route.fulfill({
    json: { user: { id: 'history-qa', email: 'demo@example.test' }, csrf_token: 'test' },
  }));

  await page.goto('/?chat=clinic-chat');
  const history = page.getByRole('navigation', { name: 'Conversations' });
  const trigger = history.getByRole('button', { name: 'Actions for Clinic queues', exact: true });
  const menu = page.getByRole('menu');
  await trigger.focus();
  await page.keyboard.press('Enter');
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(trigger).toBeFocused();

  await trigger.click();
  await menu.getByRole('menuitem', { name: 'Pin', exact: true }).click();
  await expect(history.getByRole('heading', { name: 'Pinned' })).toBeVisible();

  await trigger.click();
  await menu.getByRole('menuitem', { name: 'Copy local link' }).click();
  await expect(page.getByText('Link copied. Opens in this browser.')).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/\/\?chat=clinic-chat$/);

  await trigger.click();
  const downloadPromise = page.waitForEvent('download');
  await menu.getByRole('menuitem', { name: 'Download Markdown' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('Clinic queues.md');
  expect(await fs.readFile(await download.path(), 'utf8')).toContain('Two doctors on shift.');

  await trigger.click();
  await menu.getByRole('menuitem', { name: 'Duplicate chat' }).click();
  const copyTrigger = history.getByRole('button', { name: 'Actions for Clinic queues (copy)', exact: true });
  await expect(copyTrigger).toBeVisible();
  await expect(page.getByRole('article', { name: 'Assistant reply' })).toContainText('Here is your clinic model.');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('astra:conversations:v1:history-qa')));
  const copy = saved.find(chat => chat.title.endsWith('(copy)'));
  expect(copy.turns[1].projectId).toBeUndefined();
  expect(saved.find(chat => chat.id === 'clinic-chat').turns[1].projectId).toBe('saved-project');

  await copyTrigger.click();
  await menu.getByRole('menuitem', { name: 'Archive', exact: true }).click();
  await expect(copyTrigger).toBeHidden();
  await history.getByRole('button', { name: /Archived/ }).click();
  await copyTrigger.click();
  await menu.getByRole('menuitem', { name: 'Unarchive', exact: true }).click();
  await expect(copyTrigger).toBeVisible();
  await page.reload();
  await expect(copyTrigger).toBeVisible();
});
