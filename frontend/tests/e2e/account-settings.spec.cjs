const { test, expect } = require('@playwright/test');

test('profile opens settings, updates the picture and name, and returns to the same chat', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  const user = { id: 'settings-qa', display_name: 'Demo user', email: 'settings@example.test' };
  let signedIn = true;
  let sent = false;
  await page.addInitScript(() => {
    localStorage.setItem('astra:conversations:v1:settings-qa', JSON.stringify([{
      id: 'queue-review', title: 'Queue review', turns: [{ id: 'q1', role: 'user', text: 'Review the queue.' }],
    }]));
  });
  await page.route('**/api/v1/auth/me', async route => {
    if (!signedIn) return route.fulfill({ status: 401, json: {} });
    if (route.request().method() === 'PATCH') {
      expect(route.request().headers()['x-astra-csrf']).toBe('session-csrf');
      user.display_name = route.request().postDataJSON().display_name;
    }
    return route.fulfill({ json: { user, csrf_token: 'session-csrf' } });
  });
  await page.route('**/api/v1/auth/logout', route => {
    signedIn = false;
    return route.fulfill({ status: 204 });
  });
  await page.route('**/api/v1/ai/chat', route => {
    sent = true;
    return route.fulfill({ contentType: 'application/x-ndjson', body: '{"type":"text","text":"Track queue length."}\n{"type":"done"}\n' });
  });

  await page.goto('/?chat=queue-review');
  await page.getByRole('button', { name: 'Show sidebar' }).click();
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toHaveCount(0);
  await page.getByRole('button', { name: 'Open settings for Demo user' }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
  const profile = page.getByRole('region', { name: 'Profile' });
  await expect(profile.getByText(user.email)).toBeVisible();
  await expect(profile.getByRole('button', { name: 'Save name' })).toBeDisabled();
  await profile.getByRole('textbox', { name: 'Display name' }).fill('Rowan');
  await profile.getByRole('button', { name: 'Save name' }).click();
  await expect(profile.getByText('Display name saved.')).toBeVisible();

  const chooserPromise = page.waitForEvent('filechooser');
  await profile.getByRole('button', { name: 'Change profile picture' }).click();
  const chooser = await chooserPromise;
  await chooser.setFiles({ name: 'picture.png', mimeType: 'image/png', buffer: Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR1sAAAAASUVORK5CYII=', 'base64',
  ) });
  await expect(profile.getByText('Profile picture updated.')).toBeVisible();
  await expect(profile.locator('img[src^="data:image/"]')).toBeVisible();
  await page.getByRole('switch', { name: 'Enter to send' }).uncheck();
  await page.getByRole('link', { name: 'Back to workspace' }).click();
  await expect(page).toHaveURL('/?chat=queue-review');

  const message = page.getByRole('textbox', { name: 'Message' });
  await message.fill('How long is the queue?');
  await message.press('Enter');
  await expect(message).toHaveValue('How long is the queue?\n');
  expect(sent).toBe(false);
  await message.press('Control+Enter');
  await expect(page.getByText('Track queue length.')).toBeVisible();

  await page.getByRole('button', { name: 'Show sidebar' }).click();
  const profileButton = page.getByRole('button', { name: 'Open settings for Rowan' });
  await expect(profileButton.locator('img[src^="data:image/"]')).toBeVisible();
  await profileButton.click();
  await expect(page.getByRole('switch', { name: 'Enter to send' })).not.toBeChecked();
  await profile.getByRole('button', { name: 'Remove', exact: true }).click();
  await expect(profile.getByText('Profile picture removed.')).toBeVisible();
  await expect(profile.locator('img')).toHaveCount(0);
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL('/');
});

test('anonymous settings returns to sign in and rejects an external workspace link', async ({ page }) => {
  await page.route('**/api/v1/auth/me', route => route.fulfill({ status: 401, json: {} }));
  await page.goto('/settings?next=https%3A%2F%2Fexample.test');
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Back to chat' })).toHaveAttribute('href', '/');
});
