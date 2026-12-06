const { test, expect } = require('@playwright/test');
const fixture = require('../../dev/clinic-playback.json');

async function mockProjects(page) {
  const project = {
    id: 'clinic-qa', name: 'Clinic project', latest_version: 1, model: fixture.model,
    status: 'completed', run_count: 2, created_at: '2026-09-30T00:00:00Z', updated_at: '2026-10-01T00:00:00Z',
  };
  const projects = new Map([[project.id, project]]);
  let signedIn = true;
  await page.route('**/api/v1/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    const method = request.method();
    let data = [];
    if (path.endsWith('/auth/me')) {
      if (!signedIn) return route.fulfill({ status: 401, json: { error: { message: 'Unauthorized' } } });
      data = { user: { id: 'projects-qa', email: 'projects@example.test', display_name: 'Project reviewer' }, csrf_token: 'qa' };
    } else if (path.endsWith('/auth/logout')) {
      signedIn = false;
      return route.fulfill({ status: 204 });
    } else if (path.endsWith('/projects') && method === 'GET') {
      data = [...projects.values()];
    } else if (path.endsWith('/projects') && method === 'POST') {
      data = { ...project, id: 'new-qa', name: request.postDataJSON().name ?? 'Untitled project', model: null, latest_version: null };
      projects.set(data.id, data);
    } else {
      const id = path.match(/\/projects\/([^/]+)$/)?.[1];
      if (id && projects.has(id)) {
        if (method === 'PUT') Object.assign(projects.get(id), request.postDataJSON());
        if (method === 'DELETE') {
          projects.delete(id);
          return route.fulfill({ status: 204 });
        }
        data = projects.get(id);
      }
    }
    await route.fulfill({ status: 200, json: data });
  });
}

test('Projects keeps the chat shell and opens a saved model in its preview', async ({ page }) => {
  await mockProjects(page);
  await page.goto('/dashboard');
  await page.getByRole('button', { name: 'Projects', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard\?view=projects$/);
  await expect(page.getByRole('complementary', { name: 'Conversation sidebar' })).toBeVisible();
  const library = page.getByRole('region', { name: 'Projects', exact: true });
  await library.getByRole('searchbox', { name: 'Search projects' }).fill('missing');
  await expect(library.getByText('No matching projects.')).toBeVisible();
  await library.getByRole('searchbox').fill('Clinic');
  await library.getByRole('button', { name: /^Clinic project/ }).click();
  await expect(page).toHaveURL(/\/dashboard\?view=projects&project=clinic-qa$/);
  const preview = page.getByRole('region', { name: 'Simulation workspace' });
  await expect(preview.getByRole('region', { name: '3D model builder' })).toBeVisible();
  await expect(preview.getByRole('button', { name: 'Clinic project', exact: true })).toBeVisible();
  await expect(preview.locator('.react-flow')).toHaveCount(0);
  await page.reload();
  await expect(preview.getByRole('region', { name: '3D model builder' })).toBeVisible();
  await preview.getByRole('button', { name: 'Close simulator' }).click();
  await expect(page).toHaveURL(/\/dashboard\?view=projects$/);
  await page.getByRole('button', { name: 'New chat', exact: true }).click();
  await expect(page.getByRole('textbox', { name: 'Message' })).toBeVisible();
});

test('project creation and management stay in Chat at phone width', async ({ page }) => {
  await mockProjects(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/projects');
  await expect(page).toHaveURL(/\/dashboard\?view=projects$/);
  const library = page.getByRole('region', { name: 'Projects', exact: true });
  await library.getByLabel('Actions for Clinic project').click();
  await page.getByRole('menuitem', { name: 'Rename project' }).click();
  const rename = page.getByRole('dialog', { name: 'Rename project' });
  await rename.getByRole('textbox', { name: 'Project name' }).fill('Renamed clinic');
  await rename.getByRole('button', { name: 'Save name' }).click();
  await expect(library.getByRole('button', { name: /^Renamed clinic/ })).toBeVisible();
  await library.getByRole('button', { name: 'Create project' }).click();
  const create = page.getByRole('dialog', { name: 'Create a project' });
  await create.getByRole('textbox', { name: /Project name/ }).fill('Phone project');
  await create.getByRole('button', { name: 'Create project' }).click();
  await expect(page).toHaveURL(/\/dashboard\?view=projects&project=new-qa$/);
  await expect(page.getByRole('region', { name: '3D model builder' }).getByRole('combobox', { name: 'Add step' })).toBeVisible();
  await page.getByRole('button', { name: 'Close simulator' }).click();
  await library.getByLabel('Actions for Renamed clinic').click();
  await page.getByRole('menuitem', { name: 'Delete project' }).click();
  await page.getByRole('dialog', { name: 'Delete project?' }).getByRole('button', { name: 'Delete project' }).click();
  await expect(library.getByRole('button', { name: /^Renamed clinic/ })).toHaveCount(0);
});

test('old simulator bookmarks resolve inside Chat and settings can sign out', async ({ page }) => {
  await mockProjects(page);
  await page.goto('/simulator?project=clinic-qa');
  await expect(page).toHaveURL(/\/dashboard\?view=projects&project=clinic-qa$/);
  await expect(page.getByRole('region', { name: '3D model builder' })).toBeVisible();
  await page.getByRole('button', { name: 'Open settings for Project reviewer' }).click();
  await page.getByRole('button', { name: 'Sign out', exact: true }).click();
  await expect(page).toHaveURL('/');
});
