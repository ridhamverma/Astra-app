const { test, expect } = require('@playwright/test');

async function mockSession(page, { failFirst = false } = {}) {
  const user = { id: 'guest-flow-account', email: 'demo@example.test', display_name: 'Demo account' };
  let account = false;
  let chats = 0;
  await page.route('**/api/v1/**', (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname;
    if (path.endsWith('/auth/github/start')) {
      expect(url.searchParams.get('origin')).toBe(new URL(page.url()).origin);
      const destination = new URL(url.searchParams.get('next'), page.url());
      destination.searchParams.set('github', 'success');
      account = true;
      return route.fulfill({ status: 303, headers: { location: destination.href } });
    }
    if (path.endsWith('/auth/me') && !account) return route.fulfill({ status: 401, json: {} });
    if (path.endsWith('/auth/logout')) {
      account = false;
      return route.fulfill({ status: 204 });
    }
    if (path.endsWith('/auth/login') || path.endsWith('/auth/register') || path.endsWith('/auth/me')) {
      account = true;
      return route.fulfill({ json: { user, csrf_token: 'test-token' } });
    }
    if (path.endsWith(account ? '/ai/chat' : '/ai/chat/guest')) {
      const { messages } = route.request().postDataJSON();
      if (messages.at(-1).text === 'Write a love poem.') {
        return route.fulfill({ contentType: 'application/x-ndjson', body: [
          { type: 'out_of_scope', text: 'I can help with Astra and operational simulation.' },
          { type: 'done' },
        ].map(event => JSON.stringify(event)).join('\n') });
      }
      chats++;
      const events = failFirst && chats === 1
        ? [{ type: 'error', message: 'Gemini is temporarily unavailable.' }]
        : [{ type: 'text', text: 'Start by measuring queue length and waiting time at each step.' }, { type: 'done' }];
      return route.fulfill({ contentType: 'application/x-ndjson', body: events.map(event => JSON.stringify(event)).join('\n') });
    }
    return route.fulfill({ json: [] });
  });
  return () => chats;
}

test('guest sees Astra chat at home, reads a reply, and resumes after sign-in', async ({ page }) => {
  const requests = await mockSession(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'What are we modeling?' })).toBeVisible();
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByRole('button', { name: 'Explore bottlenecks' }).click();
  await page.getByRole('button', { name: 'Send message' }).click();
  const dialog = page.getByRole('dialog', { name: 'Keep going with Astra' });
  await expect(dialog).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByText('Start by measuring queue length and waiting time at each step.')).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Continue chatting' }).click();
  await dialog.getByRole('link', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Email' }).fill('demo@example.test');
  await page.getByLabel('Password', { exact: true }).fill('a-password-for-testing');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('Start by measuring queue length and waiting time at each step.')).toBeVisible();
  await page.getByRole('textbox', { name: 'Message' }).fill('What should I measure first?');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page.getByRole('article', { name: 'Assistant reply' })).toHaveCount(2);
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect.poll(requests).toBe(2);
  await page.getByRole('button', { name: 'Open settings for Demo account' }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { name: 'What are we modeling?' })).toBeVisible();
});

test('guest can retry a failed reply on mobile and keep it through signup', async ({ page }) => {
  const requests = await mockSession(page, { failFirst: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dashboard');
  await page.getByRole('textbox', { name: 'Message' }).fill('How do queues work?');
  await page.getByRole('textbox', { name: 'Message' }).press('Enter');
  await expect(page.getByRole('article').getByRole('alert')).toHaveText('Gemini is temporarily unavailable.');
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.getByRole('button', { name: 'Try again' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeInViewport({ ratio: 1 });
  await dialog.getByRole('link', { name: 'Sign in' }).click();
  await page.getByRole('link', { name: 'Sign up' }).click();
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Name' }).fill('Demo account');
  await page.getByRole('textbox', { name: 'Email' }).fill('demo@example.test');
  await page.getByLabel('Password', { exact: true }).fill('a-password-for-testing');
  await page.getByLabel('Confirm password', { exact: true }).fill('a-password-for-testing');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.getByLabel('Chat messages').getByText('How do queues work?', { exact: true })).toBeVisible();
  await expect(page.getByRole('article', { name: 'Assistant reply' })).toHaveCount(1);
  await expect.poll(requests).toBe(2);
});

test('GitHub sign-in restores the guest conversation after the redirect', async ({ page }) => {
  await mockSession(page);
  await page.goto('/');
  await page.getByRole('button', { name: 'Explore bottlenecks' }).click();
  await page.getByRole('button', { name: 'Send message' }).click();
  await page.getByRole('dialog').getByRole('link', { name: 'Sign in' }).click();
  await page.getByRole('button', { name: 'Continue with GitHub' }).click();
  await expect(page.getByRole('article', { name: 'Assistant reply' })).toContainText('Start by measuring queue length');
  await expect(page).toHaveURL(/\/\?chat=[^&]+$/);
  await expect(page.getByRole('button', { name: 'Open settings for Demo account' })).toBeVisible();
});

test('an unrelated guest prompt does not use the guest reply', async ({ page }) => {
  await mockSession(page);
  await page.goto('/');
  const message = page.getByRole('textbox', { name: 'Message' });
  await message.fill('Write a love poem.');
  await message.press('Enter');
  await expect(page.getByRole('article', { name: 'Assistant reply' })).toContainText('I can help with Astra');
  await expect(page.getByRole('dialog')).toBeHidden();
  await page.reload();
  await message.fill('How can I measure bottlenecks in Astra?');
  await message.press('Enter');
  await expect(page.getByRole('dialog', { name: 'Keep going with Astra' })).toBeVisible();
});
