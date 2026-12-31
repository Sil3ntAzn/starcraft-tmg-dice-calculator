const { test, expect } = require('@playwright/test');
const { readFile } = require('node:fs/promises');

async function openArena(page, params) {
  await page.goto(`?${new URLSearchParams(params)}`);
  await expect(page.locator('.hud-a .hud-unit-name')).toBeVisible();
}

test('explains an unavailable attack and carries a physical roll into Table View', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openArena(page, { a: 'marine', b: 'zergling', mode: 'shooting', dist: '12.1' });
  await expect(page.locator('#arenaAttackSetup')).toContainText('C-14 rifle reaches 12″. You’re at 12.1″.');
  await expect(page.locator('#btnArenaPlay')).toBeDisabled();
  await page.getByRole('button', { name: 'Set distance to 12″' }).click();
  await expect(page.locator('#lblCombatDist')).toHaveText('12"');
  await page.getByRole('button', { name: 'Roll at the table' }).click();
  await expect(page.locator('#guidedAttackHeading')).toHaveText('Roll C-14 rifle');
  await expect(page.locator('#guidedAttackForm')).toContainText('12 dice on 3+');
  await expect(page.locator('#btnApplyGuided')).toBeDisabled();
  await page.getByLabel('Natural hits').fill('4');
  await page.getByLabel('Surge roll').fill('2');
  await expect(page.locator('#guidedArmourPrompt')).toContainText('Roll 2 dice on 6+');
  const armour = page.locator('#guidedAttackForm').getByLabel('Armour saves passed');
  await armour.fill('3');
  await expect(page.locator('#btnApplyGuided')).toBeDisabled();
  await armour.fill('1');
  await expect(page.locator('#guidedEvadePrompt')).toContainText('No Evade dice');
  await page.getByRole('button', { name: 'Apply result' }).click();
  await expect(page.locator('#guidedOutcome')).toContainText('3 damage dealt · 3 models lost · 9/12 remain');
  await expect(page.locator('#guidedOutcome')).toContainText('Applied');
  await page.getByRole('button', { name: 'Continue in Roll Helper' }).click();
  await expect(page.locator('#rrUnitSel')).toHaveValue('zergling');
  await expect(page.locator('#rrModels')).toHaveValue('9');
  await expect(page.locator('#rrHits')).toHaveValue('0');
  expect(errors).toEqual([]);
});

test('explains a volley, inspects both tank modes, and exports the replay', async ({ page }) => {
  await openArena(page, { a: 'siege_tank', b: 'stalker', mode: 'shooting', dist: '10' });
  await page.getByRole('button', { name: 'Inspect Siege Tank', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('img', { name: 'Siege Tank in Tank Mode' })).toBeVisible();
  await expect(dialog.getByRole('img', { name: 'Siege Tank in Siege Mode' })).toBeVisible();
  await expect(dialog.locator('.inspect-current-mode')).toContainText('Twin Cannon');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Inspect Siege Tank', exact: true })).toBeFocused();
  await page.getByRole('button', { name: 'Deploy siege mode' }).click();
  await page.getByRole('button', { name: 'Step', exact: true }).click();
  await expect(page.locator('#arenaShotLabel')).toContainText('Shock Cannon');
  await page.getByText('Explain this result', { exact: true }).click();
  await expect(page.locator('.attack-explanation')).toContainText('damage');
  await page.getByRole('button', { name: 'Roll this weapon at the table' }).click();
  await expect(page.locator('#guidedAttackHeading')).toHaveText('Roll Shock Cannon');
  await page.getByRole('button', { name: 'Back to Arena' }).click();
  await page.locator('.arena-export summary').click();
  const pending = page.waitForEvent('download', { timeout: 18000 });
  await page.getByRole('button', { name: 'Replay clip' }).click();
  const download = await pending;
  const bytes = await readFile(await download.path());
  expect(download.suggestedFilename()).toMatch(/\.webm$/);
  expect(bytes.subarray(0, 4).toString('hex')).toBe('1a45dfa3');
});

test('reopens a shared matchup with the same roll and fractional distance', async ({ page, context }) => {
  await openArena(page, { a: 'nova_assault_mode', b: 'marine', mode: 'shooting', dist: '5.5' });
  const first = await page.evaluate(() => SCTMG_ARENA.getPlaybackState().duel);
  await page.locator('#btnShareApp').click();
  const link = await page.locator('#shareUrlBox').inputValue();
  expect(new URL(link).searchParams.has('match')).toBe(true);
  const opened = await context.newPage();
  await opened.goto(link);
  await expect(opened.locator('#lblCombatDist')).toHaveText('5.5"');
  await expect(opened.locator('.hud-a .hud-unit-name')).toHaveText('Nova Assault Mode');
  expect(await opened.evaluate(() => SCTMG_ARENA.getPlaybackState().duel)).toEqual(first);
});

test.describe('mobile and offline', () => {
  test.use({ viewport: { width: 320, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

  test('opens guided tabletop play offline without horizontal overflow', async ({ page, context }) => {
    await openArena(page, { a: 'raven', b: 'zergling', mode: 'shooting', dist: '12' });
    const image = page.locator('.hud-a img');
    await image.evaluate((img) => img.decode());
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('.hud-a .hud-unit-name')).toHaveText('Raven');
    await image.evaluate((img) => img.decode());
    await page.getByRole('button', { name: 'Roll at the table' }).click();
    await expect(page.locator('#guidedAttackHeading')).toHaveText('Roll Railguns');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await page.getByLabel('Natural hits').fill('0');
    await expect(page.locator('#guidedOutcome')).toContainText('0 damage dealt');
  });
});
