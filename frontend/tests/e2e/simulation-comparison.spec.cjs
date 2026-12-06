const { test, expect } = require('@playwright/test');
const fixture = require('../../dev/clinic-playback.json');

test('scenario comparison steps stay in the workspace and show measured results', async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const project = { id: 'comparison-qa', name: 'Clinic capacity', latest_version: 1, model: fixture.model };
  const scenarios = [];
  const runFor = (scenario, index) => ({
    ...fixture, id: `run-${scenario.id}`, model_version: scenario.model_version,
    duration: fixture.model.simulation.duration, seed: fixture.model.simulation.seed,
    summary: { ...fixture.summary, throughput: index === 0 ? 12 : 16 },
  });
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    const method = route.request().method();
    if (path.endsWith('/auth/me')) return route.fulfill({ json: { user: { id: 'comparison-qa', email: 'demo@example.test' }, csrf_token: 'test' } });
    if (path.endsWith('/projects/comparison-qa')) return route.fulfill({ json: project });
    if (path.endsWith('/scenarios') && method === 'GET') return route.fulfill({ json: scenarios });
    if ((path.endsWith('/scenarios') || path.endsWith('/duplicate')) && method === 'POST') {
      const data = route.request().postDataJSON();
      const scenario = { ...data, id: `scenario-${scenarios.length}`, project_id: project.id, model_version: 1,
        latest_run: null, model: data.model ?? fixture.model, created_at: '2026-01-01T00:00:00Z' };
      scenarios.push(scenario);
      return route.fulfill({ json: scenario });
    }
    if (path.endsWith('/runs') && method === 'POST') {
      const index = Number(path.match(/scenario-(\d+)/)?.[1]);
      const scenario = scenarios[index];
      scenario.latest_run = runFor(scenario, index);
      return route.fulfill({ json: scenario.latest_run });
    }
    if (path.endsWith('/compare')) return route.fulfill({ json: {
      baseline: scenarios[0], scenario: scenarios[1], duration: fixture.model.simulation.duration,
      seed: fixture.model.simulation.seed, metrics: [{
        key: 'throughput', label: 'Throughput', unit: 'entities/hr', baseline: 12, scenario: 16,
        absolute_difference: 4, percentage_difference: 33.33,
      }],
    } });
    return route.fulfill({ json: [] });
  });

  await page.goto('/simulator?project=comparison-qa');
  await page.getByRole('tab', { name: 'Scenarios' }).click();
  const panel = page.getByRole('region', { name: 'Scenarios and comparison' });
  await panel.getByRole('button', { name: 'Save baseline' }).click();
  await expect(panel.getByRole('heading', { name: /^Baseline/ })).toBeVisible();
  await panel.getByLabel('More actions for Baseline').click();
  await panel.getByRole('button', { name: 'Duplicate' }).click();
  await expect(panel.getByText('Use Run scenario on each model to measure both.')).toBeVisible();
  await panel.getByRole('button', { name: 'Run scenario', exact: true }).first().click();
  await expect(panel.getByText('Baseline is ready to compare.')).toBeVisible();
  await panel.getByRole('button', { name: 'Run scenario', exact: true }).last().click();
  await expect(panel.getByText('Baseline copy is ready to compare.')).toBeVisible();
  await panel.getByRole('button', { name: 'Compare', exact: true }).click();
  const table = panel.getByRole('region', { name: 'Measured snapshot comparison' });
  await expect(table.getByRole('row', { name: /Throughput/ })).toContainText('+4.00');
  await expect(panel.getByRole('region', { name: 'Throughput chart' }).locator('svg').first()).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Scenarios' })).toHaveAttribute('aria-selected', 'true');
  await page.setViewportSize({ width: 390, height: 844 });
  const throughputRow = table.getByRole('row', { name: /Throughput/ });
  await expect(throughputRow.getByRole('cell', { name: /16.00/ })).toBeVisible();
  expect(await table.evaluate(element => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(1);
  await testInfo.attach('phone-comparison', { body: await table.screenshot(), contentType: 'image/png' });

  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('tab', { name: 'Builder' }).click();
  const builder = page.locator('.scene3d-draft');
  await builder.getByText('Steps & links', { exact: true }).click();
  await builder.locator('.scene3d-draft-list').getByRole('button', { name: 'Reception waiting', exact: true }).click();
  const properties = page.getByRole('dialog', { name: 'Properties' });
  await properties.getByRole('textbox', { name: 'Node name', exact: true }).fill('Unsaved project edit');
  await properties.getByRole('button', { name: 'Close properties' }).click();
  await page.getByRole('tab', { name: 'Scenarios' }).click();
  await panel.getByRole('button', { name: 'Edit in Builder' }).last().click();
  await expect(page.getByRole('button', { name: 'Save scenario' })).toBeDisabled();
  await page.getByRole('button', { name: 'Return to project' }).click();
  await expect(page.getByRole('button', { name: 'Save project' })).toBeEnabled();
  const steps = builder.getByText('Steps & links', { exact: true });
  const list = builder.locator('.scene3d-draft-list');
  if (!await list.isVisible()) await steps.click();
  await expect(list.getByRole('button', { name: 'Unsaved project edit', exact: true })).toBeVisible();
});
