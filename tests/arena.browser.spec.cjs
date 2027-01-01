const { test, expect } = require('@playwright/test');
const { readFile } = require('node:fs/promises');

async function openArena(page, params) {
  await page.goto(`?${new URLSearchParams(params)}`);
  await expect(page.locator('.hud-a .hud-unit-name')).toBeVisible();
}

async function expectTapTarget(control, ratio = 1) {
  await expect(control).toBeInViewport({ ratio });
  await expect.poll(() => control.evaluate((el) => {
    const { left, top, width, height } = el.getBoundingClientRect();
    return width >= 44 && height >= 44 && el.contains(document.elementFromPoint(left + width / 2, top + height / 2));
  })).toBe(true);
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
  await expect(page.locator('#btnNextGuided')).toBeDisabled();
  await page.getByRole('spinbutton', { name: 'Natural hits' }).fill('4');
  await page.getByRole('spinbutton', { name: 'Natural hits' }).press('Enter');
  await expect(page.getByRole('spinbutton', { name: /^Surge roll/ })).toBeFocused();
  await page.getByRole('spinbutton', { name: /^Surge roll/ }).fill('2');
  await page.getByRole('button', { name: 'Next: Armour' }).click();
  await expect(page.locator('#guidedArmourPrompt')).toContainText('Roll 2 dice on 6+');
  const armour = page.getByRole('spinbutton', { name: 'Armour saves passed' });
  await armour.fill('3');
  await expect(page.locator('#btnNextGuided')).toBeDisabled();
  await armour.fill('1');
  await page.getByRole('button', { name: 'Review result' }).click();
  await expect(page.locator('[data-roll-progress="evade"]')).toBeHidden();
  await page.getByRole('button', { name: 'Apply result' }).click();
  await expect(page.locator('#guidedOutcome')).toContainText('3 damage dealt · 3 models lost · 9/12 remain');
  await expect(page.locator('#guidedResultHeading')).toHaveText('Applied result');
  await page.getByRole('button', { name: 'Continue in Roll Helper' }).click();
  await expect(page.locator('#rrUnitSel')).toHaveValue('zergling');
  await expect(page.locator('#rrModels')).toHaveValue('9');
  await expect(page.locator('#rrHits')).toHaveValue('0');
  await expect(page.locator('#physicalRollHelperHeading')).toBeFocused();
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
  test.use({ viewport: { width: 320, height: 620 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

  test('opens guided tabletop play offline without horizontal overflow', async ({ page, context }) => {
    await openArena(page, { a: 'raven', b: 'zergling', mode: 'shooting', dist: '12' });
    const image = page.locator('.hud-a img');
    await image.evaluate((img) => img.decode());
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('.hud-a .hud-unit-name')).toHaveText('Raven');
    await image.evaluate((img) => img.decode());
    await page.getByRole('button', { name: 'Roll at the table' }).tap();
    await expect(page.locator('#guidedAttackHeading')).toHaveText('Roll Railguns');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    await expect(page.getByRole('spinbutton', { name: 'Natural hits' })).toHaveCSS('font-size', '16px');
    await expect(page.locator('#btnNextGuided')).toHaveCSS('min-height', '44px');
    await page.getByRole('button', { name: 'Enter zero for natural hits' }).tap();
    await page.getByRole('button', { name: 'Review result' }).tap();
    await expect(page.locator('#guidedOutcome')).toContainText('0 damage dealt');
  });

  test('clears saves when the dice pool changes and resumes a roll from Arena', async ({ page }) => {
    await openArena(page, { a: 'marine', b: 'zergling', mode: 'shooting', dist: '10' });
    const cover = page.locator('[data-side-bool="B|evadeGranted"]');
    await page.locator('.beginner-mods-drawer', { has: cover }).locator('summary').tap();
    await cover.tap();
    await page.getByRole('button', { name: 'Roll at the table' }).tap();

    const armour = page.getByRole('spinbutton', { name: 'Armour saves passed' });
    const evade = page.getByRole('spinbutton', { name: 'Evade saves passed' });
    const nextArmour = page.getByRole('button', { name: 'Next: Armour' });
    const nextEvade = page.getByRole('button', { name: 'Next: Evade' });
    const previous = page.getByRole('button', { name: 'Previous step' });
    await page.getByRole('spinbutton', { name: 'Natural hits' }).fill('4');
    await page.getByRole('spinbutton', { name: /^Surge roll/ }).fill('2');
    await nextArmour.tap();
    await expect(armour).toHaveAttribute('max', '2');
    await armour.fill('1');
    await nextEvade.tap();
    await expect(evade).toHaveAttribute('max', '3');
    await evade.fill('2');

    await previous.tap();
    await armour.fill('0');
    await nextEvade.tap();
    await expect(evade).toHaveAttribute('max', '4');
    await expect(evade).toHaveValue('');
    await evade.fill('1');
    await previous.tap();
    await previous.tap();
    await page.getByRole('spinbutton', { name: 'Natural hits' }).fill('5');
    await nextArmour.tap();
    await expect(armour).toHaveAttribute('max', '3');
    await expect(armour).toHaveValue('');
    await armour.fill('1');
    await page.getByRole('button', { name: 'Back to Arena' }).tap();
    await page.getByRole('button', { name: 'Roll at the table' }).tap();
    await expect(page.locator('[aria-current="step"]')).toHaveText('Armour');
    await expect(armour).toHaveValue('1');
    await nextEvade.tap();
    await expect(evade).toHaveValue('');
    await evade.fill('2');
    await page.getByRole('button', { name: 'Review result' }).tap();
    await expect(page.locator('#guidedOutcome')).toContainText('2 damage dealt');
  });

  test('carries shield damage correctly and applies a manual roll on the first tap', async ({ page }) => {
    await openArena(page, { a: 'marine', b: 'stalker', mode: 'shooting', dist: '10' });
    await page.getByRole('button', { name: 'Roll at the table' }).tap();
    await page.getByRole('spinbutton', { name: 'Natural hits' }).fill('4');
    await page.getByRole('button', { name: 'Next: Armour' }).tap();
    await page.getByRole('button', { name: 'Enter zero for armour saves passed' }).tap();
    await page.getByRole('button', { name: 'Review result' }).tap();
    await expect(page.locator('#guidedOutcome')).toContainText('Shields broken · 1 hull damage');
    await page.getByRole('button', { name: 'Apply result', exact: true }).tap();
    await page.getByRole('button', { name: 'Continue in Roll Helper' }).tap();
    await expect(page.locator('#rrPrevDmg')).toHaveValue('1');
    await expect(page.locator('#rrShielded')).not.toBeChecked();

    await page.locator('#btnTableUseDefender').tap();
    await expect(page.locator('#rrShielded')).toBeChecked();
    const hits = page.getByLabel('Hits rolled');
    const apply = page.getByRole('button', { name: 'Apply result to squad' });
    await hits.fill('4');
    await expect(hits).toBeFocused();
    await apply.tap();
    await expect(page.locator('#rrPrevDmg')).toHaveValue('1');
    await expect(page.locator('#rrShielded')).not.toBeChecked();
    await expect(hits).toHaveValue('0');
    await expect(apply).toBeHidden();
    await hits.fill('2');
    await expect(page.locator('#rrLiveOutcome')).toContainText('0 Slain');
    await expect(page.locator('#rrLiveOutcome')).toContainText('3 Dmg marker');
  });

  test('resumes a Live squad draft from its roster and undoes without discarding a new roll', async ({ page }) => {
    await page.goto('?v=scoreboard');
    await page.locator('[data-sb-load-army="p1"]').tap();
    const marine = page.locator('.sb-unit-row').filter({ has: page.getByText('Marine', { exact: true }) }).first();
    await marine.locator('[data-sb-deploy]').tap();
    const roll = marine.getByRole('button', { name: 'Roll against squad' });
    const live = page.locator('.mobile-bottom-nav [data-app-view="scoreboard"]');
    await roll.tap();
    await page.getByLabel('Hits rolled').fill('4');
    await page.getByLabel('Armour Saves Passed', { exact: true }).fill('2');
    await live.tap();
    await page.reload();
    await roll.tap();
    await expect(page.getByLabel('Hits rolled')).toHaveValue('4');
    await expect(page.getByLabel('Armour Saves Passed', { exact: true })).toHaveValue('2');
    await page.getByRole('button', { name: 'Apply result to Live' }).tap();
    await page.getByLabel('Hits rolled').fill('3');
    await page.locator('.table-roll-journal summary').tap();
    await page.getByRole('button', { name: 'Undo last tabletop roll' }).tap();
    await expect(page.getByLabel('Hits rolled')).toHaveValue('3');
    await page.getByRole('button', { name: 'Refresh Live squad' }).tap();
    await expect(page.locator('#rrModels')).toHaveValue('6');
    await page.getByRole('button', { name: 'Apply result to Live' }).tap();
    await page.getByRole('button', { name: 'View match in Live' }).tap();
    await page.locator('#btnSbUndo').tap();
    await page.locator('.mobile-bottom-nav [data-app-view="table"]').tap();
    await expect(page.locator('#rrModels')).toHaveValue('6');
    await expect(page.getByLabel('Hits rolled')).toHaveValue('3');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  });

  test('refreshes a Live preview after a roster change in another tab', async ({ page, context }) => {
    await page.goto('?v=scoreboard');
    await page.locator('[data-sb-load-army="p1"]').tap();
    const marineRow = (tab) => tab.locator('.sb-unit-row').filter({ has: tab.getByText('Marine', { exact: true }) }).first();
    await marineRow(page).locator('[data-sb-deploy]').tap();
    await marineRow(page).getByRole('button', { name: 'Roll against squad' }).tap();
    await page.getByLabel('Hits rolled').fill('4');

    const otherTab = await context.newPage();
    await otherTab.goto('?v=scoreboard');
    await marineRow(otherTab).locator('[data-sb-casualty$="|-1"]').tap();
    await page.getByRole('button', { name: 'Apply result to Live' }).tap();
    await expect(page.locator('#rrRollNotice')).toContainText('Live squad changed');
    await page.getByRole('button', { name: 'Refresh Live squad' }).tap();
    await expect(page.locator('#rrModels')).toHaveValue('5');
    await expect(page.getByLabel('Hits rolled')).toHaveValue('4');
    await page.getByRole('button', { name: 'Apply result to Live' }).tap();
    await otherTab.reload();
    await expect(marineRow(otherTab)).toContainText('3/6');
  });

  test('records a resumed Live roll only once across two phone tabs', async ({ page, context }) => {
    await page.goto('?v=scoreboard');
    await page.locator('[data-sb-load-army="p1"]').tap();
    const marine = page.locator('.sb-unit-row').filter({ has: page.getByText('Marine', { exact: true }) }).first();
    await marine.locator('[data-sb-deploy]').tap();
    await marine.getByRole('button', { name: 'Roll against squad' }).tap();
    await page.getByRole('textbox', { name: /^Weapon name/ }).fill('Safe test volley');
    await page.getByLabel('Hits rolled').fill('1');
    await page.getByLabel('Armour Saves Passed', { exact: true }).fill('1');

    const resumed = await context.newPage();
    await resumed.goto('?v=table');
    const apply = (tab) => tab.getByRole('button', { name: 'Apply result to Live' });
    await apply(page).tap();
    await expect(page.getByRole('status').filter({ hasText: 'Result recorded in Live.' })).toBeInViewport();
    await apply(resumed).tap();
    await expect(resumed.locator('#rrRollNotice')).toContainText('This roll is already recorded.');
    await resumed.getByRole('button', { name: 'View match in Live' }).tap();
    await expect(resumed.locator('.sb-timeline-list').getByText(/Safe test volley → Marine/)).toHaveCount(1);
    await expect(resumed.locator('.sb-timeline-list')).toContainText('0 damage, 0 lost');
  });

  test('keeps the main workspace controls readable and tappable across the phone layout', async ({ page }) => {
    await openArena(page, { a: 'marine', b: 'siege_tank', mode: 'shooting', dist: '10' });
    const switchTo = async (view) => {
      const tab = page.locator(`.mob-nav-btn[data-app-view="${view}"]`);
      await tab.tap();
      await expect(tab).toHaveAttribute('aria-current', 'page');
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
    };
    const expectTouchTarget = async (control) => {
      await expect(control).toBeVisible();
      const box = await control.boundingBox();
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width).toBeLessThanOrEqual(320);
    };
    await expectTouchTarget(page.getByRole('button', { name: 'Step', exact: true }));
    await page.getByText('Display & audio', { exact: true }).tap();
    const biome = page.getByRole('combobox', { name: 'Battlefield', exact: true });
    await expectTouchTarget(biome);
    await biome.selectOption('char');
    await page.getByText('Display & audio', { exact: true }).tap();

    await switchTo('table');
    await expectTouchTarget(page.getByLabel('Distance (in.)'));
    await page.getByRole('button', { name: 'Choose attacker. Current unit: Marine' }).tap();
    const roster = page.getByRole('dialog', { name: 'HD-2D Roster · Unit A' });
    await expectTouchTarget(roster.getByRole('button', { name: 'Protoss', exact: true }));
    const search = roster.getByRole('searchbox');
    await expect(search).toHaveCSS('font-size', '16px');
    await search.fill('marauder');
    await roster.locator('[data-pk-pick="marauder"]').tap();
    await expect(page.getByRole('button', { name: 'Choose attacker. Current unit: Marauder' })).toBeVisible();

    await switchTo('army');
    const listSettings = page.locator('.ab-list-settings');
    await expect(listSettings).not.toHaveAttribute('open', '');
    await expectTouchTarget(page.getByRole('button', { name: /Prices \(/ }));
    await listSettings.locator('summary').tap();
    await expectTouchTarget(page.getByRole('textbox', { name: 'Army Name' }));
    await page.getByRole('textbox', { name: 'Army Name' }).fill('Phone list');
    await page.getByRole('button', { name: /Prices \(/ }).tap();
    await expect(listSettings.locator('summary')).toContainText('Phone list');
    await expect(page.locator('#abPriceSearch')).toHaveCSS('font-size', '16px');

    await switchTo('map');
    await expectTouchTarget(page.getByRole('button', { name: 'Fair Map' }));
    await expectTouchTarget(page.getByRole('combobox', { name: 'Map tool' }));
    await page.getByText('Mission Creator', { exact: false }).tap();
    await expectTouchTarget(page.locator('#scMissionCreatorForm input[name="startingSupply"]'));

    await switchTo('scoreboard');
    const addPoint = page.getByRole('button', { name: 'Add a victory point for P1' });
    await expectTouchTarget(addPoint);
    await addPoint.tap();
    await expect(addPoint.locator('..').locator('.sb-val-big')).toHaveText('1');
    await page.getByRole('button', { name: /Three-Pool Dice Tray/ }).tap();
    await expectTouchTarget(page.locator('#frDice'));
  });

  test('drags a mission marker with one finger and updates the setup sheet', async ({ page }) => {
    await page.goto('?v=map');
    await page.getByRole('button', { name: 'Setup Sheet' }).tap();
    const markerX = page.getByRole('row', { name: /Mission Marker M5/ }).getByRole('cell').nth(2);
    await expect(markerX).toHaveText('27"');
    const canvas = page.locator('#scMapCanvas');
    await canvas.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    const board = await canvas.boundingBox();
    const x = board.x + board.width / 2;
    const y = board.y + board.height / 2;
    const session = await page.context().newCDPSession(page);
    await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: x + 30, y: y + 22 }] });
    await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(markerX).not.toHaveText('27"');
    await expect(page.getByRole('button', { name: /Rotate 15°/ })).toBeVisible();
  });
});

test.describe('tablet and landscape touch layouts', () => {
  test.use({ viewport: { width: 768, height: 1024 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });

  test('keeps tablet controls tappable and the score intact when the tablet rotates', async ({ page }) => {
    await openArena(page, { a: 'marine', b: 'siege_tank', mode: 'shooting', dist: '10' });
    const liveTab = page.getByRole('tab', { name: /^Live/ });
    await expect(liveTab).toHaveCSS('min-height', '44px');
    await expect(page.getByRole('button', { name: 'Roll battle' })).toHaveCSS('min-height', '44px');
    await expect(page.locator('.mobile-bottom-nav')).toBeHidden();
    await page.getByRole('button', { name: 'Step', exact: true }).tap();
    const step = await page.evaluate(() => SCTMG_ARENA.getPlaybackState().stepIdx);
    expect(step).toBeGreaterThanOrEqual(0);
    await page.setViewportSize({ width: 1024, height: 768 });
    expect(await page.evaluate(() => SCTMG_ARENA.getPlaybackState().stepIdx)).toBe(step);
    await liveTab.tap();
    const plus = page.getByRole('button', { name: 'Add a victory point for P1' });
    await expect(plus).toHaveCSS('min-width', '44px');
    await expect(plus).toHaveCSS('min-height', '44px');
    await plus.tap();
    await page.setViewportSize({ width: 768, height: 1024 });
    await expect(plus.locator('..').locator('.sb-val-big')).toHaveText('1');
    await expect(page.getByRole('textbox', { name: 'P1 name' })).toHaveCSS('font-size', '16px');
    const players = await page.locator('.sb-players-grid .sb-player-card').evaluateAll((cards) => cards.map((card) => {
      const { x, y } = card.getBoundingClientRect();
      return { x, y };
    }));
    expect(players[0].y).toBe(players[1].y);
    expect(players[1].x).toBeGreaterThan(players[0].x);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(768);
  });

  test('fits the battlefield and playback together and keeps a tabletop roll through phone rotation', async ({ page }) => {
    await page.setViewportSize({ width: 844, height: 390 });
    await openArena(page, { a: 'marine', b: 'stalker', mode: 'shooting', dist: '10' });
    const phoneNav = page.locator('.mobile-bottom-nav');
    await expect(phoneNav).toBeVisible();
    await expect(page.getByRole('tablist', { name: 'Main workspace' })).toBeHidden();
    const canvas = page.locator('#arenaCanvas');
    const step = page.getByRole('button', { name: 'Step', exact: true });
    await canvas.evaluate((element) => element.scrollIntoView({ block: 'start' }));
    const board = await canvas.boundingBox();
    const hud = await page.locator('#arenaWoundsHud').boundingBox();
    const controls = await step.boundingBox();
    const nav = await phoneNav.boundingBox();
    expect(board.x + board.width).toBeLessThanOrEqual(hud.x + 1);
    expect(controls.y + controls.height).toBeLessThanOrEqual(nav.y);
    await step.tap();
    await page.getByRole('button', { name: 'Roll at the table' }).tap();
    const hits = page.getByRole('spinbutton', { name: 'Natural hits' });
    await expect(hits).toHaveCSS('font-size', '16px');
    await hits.fill('4');
    await page.setViewportSize({ width: 390, height: 844 });
    await expect(hits).toHaveValue('4');
    await page.getByRole('button', { name: 'Next: Armour' }).tap();
    await page.getByRole('button', { name: 'Enter zero for armour saves passed' }).tap();
    await page.setViewportSize({ width: 844, height: 390 });
    await page.getByRole('button', { name: 'Review result' }).tap();
    await expect(page.locator('#guidedOutcome')).toContainText('Shields broken · 1 hull damage');
    await page.getByRole('button', { name: 'Apply result', exact: true }).tap();
    await page.getByRole('button', { name: 'Continue in Roll Helper' }).tap();
    await expect(page.locator('#rrPrevDmg')).toHaveValue('1');
    await page.locator('.mob-nav-btn[data-app-view="map"]').tap();
    await expect(page.getByRole('combobox', { name: 'Map tool' })).toBeVisible();
    const map = await page.locator('#scMapCanvas').boundingBox();
    expect(map.height).toBeLessThanOrEqual(260);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(844);
  });

  test('keeps the Live result and its touch controls together when a tablet rotates', async ({ page }) => {
    await page.goto('?v=scoreboard');
    await page.locator('[data-sb-load-army="p1"]').tap();
    const marine = page.locator('.sb-unit-row').filter({ has: page.getByText('Marine', { exact: true }) }).first();
    await marine.locator('[data-sb-deploy]').tap();
    const roll = marine.getByRole('button', { name: 'Roll against squad' });
    await expect(roll).toHaveCSS('min-height', '44px');
    await roll.tap();
    const hits = page.getByLabel('Hits rolled');
    await hits.fill('4');
    await page.setViewportSize({ width: 1024, height: 768 });
    await expect(hits).toHaveValue('4');
    const apply = page.getByRole('button', { name: 'Apply result to Live' });
    await expect(apply).toHaveCSS('min-height', '44px');
    await apply.tap();
    await expect(page.locator('#rrLiveOutcome')).toContainText('4 DMG');
    await expect(page.locator('#rrLiveOutcome')).toContainText('2 Slain');
    const undo = page.getByRole('button', { name: 'Undo this roll' });
    const openHistory = page.getByRole('button', { name: 'Roll history', exact: true });
    const openLive = page.getByRole('button', { name: 'View match in Live' });
    for (const action of [undo, openHistory, openLive]) {
      await expect(action).toHaveCSS('min-height', '44px');
      await expect(action).toBeInViewport({ ratio: 1 });
    }
    await page.setViewportSize({ width: 768, height: 1024 });
    await openHistory.tap();
    await expect(page.locator('.table-roll-journal')).toHaveAttribute('open', '');
    await expect(page.getByRole('region', { name: 'Recorded tabletop rolls' })).toContainText('4 damage · 2 lost');
    await page.getByRole('button', { name: 'Undo last tabletop roll' }).tap();
    await expect(page.locator('.table-roll-journal')).toContainText('Undone');
    await expect(hits).toHaveValue('4');
    await expect(page.locator('#rrModels')).toHaveValue('6');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(768);
  });

  test('keeps Live apply above landscape navigation and undo outside the scrolling history', async ({ page }) => {
    await page.setViewportSize({ width: 667, height: 375 });
    await page.goto('?v=scoreboard');
    await page.locator('[data-sb-load-army="p1"]').tap();
    const marine = page.locator('.sb-unit-row').filter({ has: page.getByText('Marine', { exact: true }) }).first();
    await marine.locator('[data-sb-deploy]').tap();
    await marine.getByRole('button', { name: 'Roll against squad' }).tap();
    await expect(page.locator('#toast')).toHaveCSS('top', '8px');
    const hits = page.getByLabel('Hits rolled');
    const armour = page.getByLabel('Armour Saves Passed', { exact: true });
    const apply = page.getByRole('button', { name: 'Apply result to Live' });
    for (let i = 0; i < 3; i++) {
      await hits.fill('1');
      await armour.fill('1');
      await apply.tap();
    }
    await hits.fill('4');
    await apply.tap();
    const nav = await page.locator('.mobile-bottom-nav').boundingBox();
    const result = await page.locator('#rrResultPanel').boundingBox();
    expect(result.y).toBeGreaterThanOrEqual(0);
    expect(result.y + result.height).toBeLessThanOrEqual(nav.y);
    await expect(page.locator('#rrLiveOutcome')).toContainText('4 DMG');
    await expect(page.locator('#rrLiveOutcome')).toContainText('2 Slain');
    await page.getByRole('button', { name: 'Roll history', exact: true }).tap();
    const history = page.getByRole('region', { name: 'Recorded tabletop rolls' });
    const undo = page.getByRole('button', { name: 'Undo last tabletop roll' });
    const before = await undo.boundingBox();
    expect(before.height).toBeGreaterThanOrEqual(44);
    expect(before.y + before.height).toBeLessThanOrEqual(nav.y);
    const scroll = await history.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
      return el.scrollTop;
    });
    expect(scroll).toBeGreaterThan(0);
    expect((await undo.boundingBox()).y).toBeCloseTo(before.y, 0);
    await undo.tap();
    await expect(history.locator('article').first()).toContainText('Undone');
    await expect(page.locator('#rrModels')).toHaveValue('6');
    await expect(hits).toHaveValue('4');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(667);
  });
});

for (const viewport of [{ width: 320, height: 620 }, { width: 844, height: 390 }, { width: 768, height: 1024 }, { width: 1024, height: 600 }]) {
  test.describe(`in-match rolls at ${viewport.width}px`, () => {
    const hasTouch = viewport.width < 900;
    test.use({ viewport, isMobile: hasTouch, hasTouch });

    test('resolves a weapon attack in Live, previews losses, and keeps the match score when correcting it', async ({ page, context }) => {
      const act = (locator) => hasTouch ? locator.tap() : locator.click();
      const tablet = viewport.width === 768;
      await page.goto('?v=scoreboard');
      for (const player of ['p1', 'p2']) {
        await act(page.locator(`[data-sb-load-army="${player}"]`));
        const row = page.locator(`[data-sb-roster="${player}"] .sb-unit-row`).filter({ has: page.getByText('Marine', { exact: true }) }).first();
        await act(row.locator('[data-sb-deploy]'));
      }
      const defender = page.locator('[data-sb-roster="p2"] .sb-unit-row').filter({ has: page.getByText('Marine', { exact: true }) }).first();
      await act(defender.getByRole('button', { name: 'Resolve attack' }));
      const dialog = page.getByRole('dialog', { name: 'Resolve attack in Live' });
      const button = (name) => dialog.getByRole('button', { name, exact: true });
      await dialog.getByLabel('Measured distance (in.)').fill('10');
      await act(button('Enter physical dice'));
      await expect(dialog.getByText('Roll 12 dice on 3+.')).toBeVisible();
      for (let i = 0; i < 5; i++) await act(button('Increase natural hits'));
      await act(button('Decrease natural hits'));
      await act(button('Increase surge roll (d3)'));
      await act(button('Next: Armour'));
      await act(button('Enter zero for armour saves passed'));
      await act(button('Review result'));
      if (tablet) await page.setViewportSize({ width: 1024, height: 768 });
      await page.waitForFunction(() => navigator.serviceWorker.controller);
      await act(button('Close'));
      await context.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await act(defender.getByRole('button', { name: 'Resume attack', exact: true }));
      await expect(dialog.locator('.guided-outcome')).toContainText('4 damage dealt · 2 models lost');
      expect(await page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth)).toBe(true);
      await expect(button('Apply result to Live')).toBeInViewport({ ratio: 1 });
      await act(button('Apply result to Live'));
      await expect(dialog).toBeHidden();
      await expect(defender).toContainText('4/6');
      await act(page.getByRole('button', { name: 'Add a victory point for P1' }));
      if (tablet) {
        const timeline = page.getByRole('button', { name: 'Timeline', exact: true });
        await expect(timeline).toHaveCSS('min-block-size', '44px');
        await timeline.tap();
        await expect(page.locator('#sbTimelineHeading')).toBeFocused();
        await expect(page.getByRole('button', { name: 'Correct attack', exact: true })).toBeInViewport({ ratio: 1 });
      }
      await act(page.getByRole('button', { name: 'Correct attack', exact: true }));
      await act(button('Edit recorded dice'));
      await expect(dialog.getByLabel('Natural hits', { exact: true })).toHaveValue('4');
      await act(button('Decrease natural hits'));
      await act(button('Decrease natural hits'));
      await act(button('Next: Armour'));
      await act(button('Enter zero for armour saves passed'));
      await act(button('Review result'));
      if (tablet) await page.setViewportSize(viewport);
      await act(button('Close'));
      await page.reload({ waitUntil: 'domcontentloaded' });
      await act(page.getByRole('button', { name: 'Resume correction', exact: true }));
      await expect(dialog.locator('.guided-outcome')).toContainText('2 damage dealt · 1 model lost');
      await expect(button('Save correction')).toBeInViewport({ ratio: 1 });
      await act(button('Save correction'));
      await expect(defender).toContainText('5/6');
      await expect(page.locator('#sbMatchNow')).toContainText('1–0');
      await expect(page.locator('.sb-timeline-list')).toContainText('Corrected');
      await act(page.getByRole('button', { name: 'Set P2 active' }));
      await act(defender.getByRole('button', { name: 'Toggle activation for Marine' }));
      await expect(page.locator('#sbMatchNow')).toContainText('P2 · 1/1 activated');
    });
  });
}

for (const [device, viewport, landscape] of [
  ['phone', { width: 390, height: 750 }, { width: 568, height: 320 }],
  ['tablet', { width: 768, height: 1024 }, { width: 1024, height: 768 }],
  ['laptop', { width: 1024, height: 600 }, null],
]) {
  const hasTouch = Boolean(landscape);
  test.describe(`attack shortcuts on a ${device}`, () => {
    test.use({ viewport, isMobile: hasTouch, hasTouch });

    test('picks the next squad and resumes saved dice from the match bar', async ({ page, context }) => {
      const act = (el) => hasTouch ? el.tap() : el.press('Enter');
      await page.goto('?v=scoreboard');
      const squad = (side, name) => page.locator(`[data-sb-roster="${side}"] .sb-unit-row`).filter({
        has: page.getByText(name, { exact: true }),
      }).first();
      for (const side of ['p1', 'p2']) {
        await act(page.locator(`[data-sb-load-army="${side}"]`));
        await act(squad(side, 'Marine').locator('[data-sb-deploy]'));
      }
      const marauder = squad('p1', 'Marauder');
      await act(marauder.locator('[data-sb-deploy]'));
      await act(marauder.getByRole('button', { name: 'Toggle activation for Marauder' }));
      const next = page.getByRole('button', { name: 'Next squad', exact: true });
      const picker = page.getByRole('dialog', { name: 'Choose the next squad' });
      const modal = page.getByRole('dialog', { name: 'Resolve attack in Live' });
      const button = (name) => modal.getByRole('button', { name, exact: true });
      if (device === 'phone') await page.setViewportSize(landscape);
      if (device === 'tablet') {
        await next.scrollIntoViewIfNeeded();
        await expectTapTarget(next);
      }
      await act(next);
      const squadPicker = picker.getByRole('combobox', { name: 'Next squad' });
      const chooseTarget = picker.getByRole('button', { name: 'Choose target', exact: true });
      await expect(squadPicker.getByRole('option')).toHaveText([/P1.*Marine/]);
      if (device === 'tablet') {
        await expectTapTarget(squadPicker);
        for (const size of [landscape, { width: 768, height: 420 }]) {
          await page.setViewportSize(size);
          await expectTapTarget(squadPicker);
          await expectTapTarget(chooseTarget);
          await expectTapTarget(picker.getByRole('button', { name: 'Mark activated and pass' }));
          expect((await squadPicker.boundingBox()).width).toBeGreaterThan((await chooseTarget.boundingBox()).width);
        }
      }
      if (device === 'phone') {
        const other = await context.newPage();
        await other.goto(page.url());
        await other.locator('[data-sb-phase="1"]').tap();
        await other.close();
        await act(picker.getByRole('button', { name: 'Choose target', exact: true }));
        await expect(picker.locator('#liveAttackNotice')).toContainText('Choose from the updated squads');
        await expect(squadPicker.getByRole('option')).toHaveText(['Choose a squad', /P1.*Marine/, /P1.*Marauder/]);
        await squadPicker.selectOption({ label: await squadPicker.getByRole('option', { name: /P1.*Marine/ }).textContent() });
      }
      await act(picker.getByRole('button', { name: 'Choose target', exact: true }));
      await act(button('Choose weapon'));
      await modal.getByLabel('Measured distance (in.)').fill('10');
      await act(button('Enter physical dice'));
      await modal.getByLabel('Natural hits', { exact: true }).fill('4');
      await act(button('Increase surge roll (d3)'));
      await act(button('Next: Armour'));
      await modal.getByLabel('Armour saves passed', { exact: true }).fill('1');
      await act(button('Close'));
      const resume = page.getByRole('button', { name: /Resume Marine → Marine · Armour saves/ });
      await expect(resume).toBeVisible();
      if (device === 'tablet') {
        await expect(page.locator('#btnSbNextSquad + #btnSbResumeAttack')).toBeVisible();
      }
      await page.waitForFunction(() => navigator.serviceWorker.controller);
      await context.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      if (device === 'phone') {
        const marine = squad('p1', 'Marine');
        await act(marine.locator('[data-sb-casualty$="|-1"]'));
        const reviewSetup = page.getByRole('button', { name: /Resume Marine → Marine · Attack setup/ });
        await expect(reviewSetup).toBeVisible();
        await act(reviewSetup);
        await expect(button('Enter physical dice')).toBeVisible();
        await act(button('Close'));
        await act(marine.locator('[data-sb-casualty$="|1"]'));
      }
      if (device === 'tablet') {
        await resume.scrollIntoViewIfNeeded();
        await expectTapTarget(resume);
      }
      await act(resume);
      await expect(modal.getByLabel('Armour saves passed', { exact: true })).toHaveValue('1');
      await act(button('Review result'));
      await act(button('Apply result to Live'));
      await expect(resume).toHaveCount(0);
      if (device === 'phone') await act(marauder.getByRole('button', { name: 'Toggle activation for Marauder' }));
      if (device === 'tablet') {
        await page.locator('#sbClockHandoff').check();
        await act(page.locator('[data-sb-clock="P1"]'));
      }
      await act(next);
      if (device === 'tablet') await expect(picker).toContainText('Pass starts the P2 clock.');
      await act(picker.getByRole('button', { name: 'Mark activated and pass', exact: true }));
      if (device === 'tablet') await expect(page.locator('[data-sb-clock="P2"]')).toContainText('Pause');
      await expect(page.getByRole('button', { name: 'Set P2 active' })).toHaveAttribute('aria-pressed', 'true');
      await act(next);
      await expect(squadPicker.getByRole('option')).toHaveText([/P2.*Marine/]);
      await act(picker.getByRole('button', { name: 'Close', exact: true }));
      const undoPass = page.locator('#btnSbUndo');
      if (device === 'tablet') {
        await undoPass.scrollIntoViewIfNeeded();
        await expectTapTarget(undoPass);
      }
      await act(undoPass);
      await expect(page.getByRole('button', { name: 'Set P1 active' })).toHaveAttribute('aria-pressed', 'true');
      await expect(squad('p1', 'Marine').getByRole('button', { name: 'Toggle activation for Marine' })).toHaveAttribute('aria-pressed', 'false');
      if (device === 'tablet') await expect(page.locator('[data-sb-clock="P1"]')).toContainText('Pause');
    });

    test('finishes the activation and passes as one undoable action', async ({ page, context }) => {
      const act = (el) => hasTouch ? el.tap() : el.press('Enter');
      if (!hasTouch) await page.setViewportSize({ width: 780, height: 410 });
      await page.goto('?v=scoreboard');
      const squad = (side) => page.locator(`[data-sb-roster="${side}"] .sb-unit-row`).filter({
        has: page.getByText('Marine', { exact: true }),
      }).first();
      for (const side of ['p1', 'p2']) {
        await act(page.locator(`[data-sb-load-army="${side}"]`));
        await act(squad(side).locator('[data-sb-deploy]'));
      }
      const dialog = page.getByRole('dialog', { name: 'Resolve attack in Live' });
      const button = (name) => dialog.getByRole('button', { name, exact: true });
      const activation = squad('p1').getByRole('button', { name: 'Toggle activation for Marine' });
      const undo = page.getByRole('region', { name: 'Latest attack' }).getByRole('button', { name: 'Undo attack' });
      const side = (key) => page.getByRole('button', { name: `Set ${key} active` });
      await page.locator('#sbClockHandoff').check();
      await act(page.locator('[data-sb-clock="P1"]'));
      await act(squad('p1').getByRole('button', { name: 'Attack from squad' }));
      await act(button('Choose weapon'));
      await dialog.getByLabel('Measured distance (in.)').fill('10');
      await act(button('Enter physical dice'));
      await act(button('Enter zero for natural hits'));
      await act(button('Review result'));
      if (landscape) {
        await page.setViewportSize(device === 'tablet' ? { width: 768, height: 420 } : landscape);
        await expectTapTarget(button('Finish activation and pass'));
      } else {
        await act(button('Apply result to Live'));
        await act(squad('p1').getByRole('button', { name: 'Attack from squad' }));
        const repeat = dialog.getByRole('button', { name: /Repeat last matchup.*Marine.*C-14/ });
        await expect(repeat).toBeFocused();
        await expect(repeat).toBeInViewport({ ratio: 1 });
        await page.keyboard.press('Enter');
        await expect(dialog.getByLabel('Measured distance (in.)')).toHaveValue('10');
        await act(button('Enter physical dice'));
        await expect(dialog.getByLabel('Natural hits', { exact: true })).toHaveValue('');
        await act(button('Enter zero for natural hits'));
        await act(button('Review result'));
      }
      await expect(dialog).toContainText('Pass starts the P2 clock');
      await act(button('Finish activation and pass'));
      await expect(page.locator('[data-sb-clock="P2"]')).toContainText('Pause');
      if (!hasTouch) await page.waitForFunction(() => SCTMG_SCOREBOARD.getStateSnapshot().p2.clockSec < 5400);
      await expect(side('P2')).toHaveAttribute('aria-pressed', 'true');
      await expect(activation).toHaveAttribute('aria-pressed', 'true');
      const pin = page.getByRole('region', { name: 'Latest attack' });
      await expect(pin).toContainText('Passed to P2');
      if (!hasTouch) {
        await expect(pin).toBeFocused();
        await page.keyboard.press('Tab');
        await page.keyboard.press('Tab');
        await expect(undo).toBeFocused();
        await expect(undo).toBeInViewport({ ratio: 1 });
      }
      await act(page.getByRole('button', { name: 'Add a victory point for P2' }));
      let clockBeforeReload;
      if (hasTouch) {
        await page.waitForFunction(() => navigator.serviceWorker.controller);
        await page.waitForFunction(() => SCTMG_SCOREBOARD.getStateSnapshot().p2.clockSec
          < JSON.parse(localStorage.getItem('sctmg_scoreboard_v1')).p2.clockSec);
        clockBeforeReload = await page.evaluate(() => SCTMG_SCOREBOARD.getStateSnapshot().p2.clockSec);
        await context.setOffline(true);
        await page.reload({ waitUntil: 'domcontentloaded' });
        if (clockBeforeReload !== undefined) {
          expect(await page.evaluate(() => SCTMG_SCOREBOARD.getStateSnapshot().p2.clockSec)).toBeLessThanOrEqual(clockBeforeReload);
        }
        await undo.scrollIntoViewIfNeeded();
        await expectTapTarget(undo);
      }
      await act(undo);
      await expect(side('P1')).toHaveAttribute('aria-pressed', 'true');
      await expect(activation).toHaveAttribute('aria-pressed', 'false');
      await expect(page.locator('#sbMatchNow')).toContainText('0–1');
      await expect(page.locator('[data-sb-clock="P1"]')).toContainText('Pause');
      if (!hasTouch) expect(await page.evaluate(() => SCTMG_SCOREBOARD.getStateSnapshot().p2.clockSec)).toBeLessThan(5400);
      if (clockBeforeReload !== undefined) {
        expect(await page.evaluate(() => SCTMG_SCOREBOARD.getStateSnapshot().p2.clockSec)).toBeLessThanOrEqual(clockBeforeReload);
      }
      if (!hasTouch) {
        await expect(pin).toBeFocused();
        await expect(pin).toBeInViewport({ ratio: 1 });
      }
      await act(squad('p2').getByRole('button', { name: 'Resolve attack', exact: true }));
      await act(button('Enter hits and saves manually'));
      await dialog.getByLabel('Hits rolled', { exact: true }).fill('4');
      await act(button('Finish activation and pass'));
      await expect(squad('p2')).toContainText('4/6');
      await expect(side('P2')).toHaveAttribute('aria-pressed', 'true');
      await act(page.locator('[data-sb-clock="P2"]'));
      await act(side('P1'));
      await act(side('P2'));
      await act(undo);
      await expect(squad('p2')).toContainText('6/6');
      await expect(activation).toHaveAttribute('aria-pressed', 'false');
      await expect(side('P2')).toHaveAttribute('aria-pressed', 'true');
      await expect(page.locator('[data-sb-clock="P1"]')).toContainText('Start Clock');
      await expect(page.locator('[data-sb-clock="P2"]')).toContainText('Start Clock');
    });

    test('reopens recent targets and undoes a combined attack and activation', async ({ page, context }) => {
      const act = (locator) => hasTouch ? locator.tap() : locator.press('Enter');
      if (!hasTouch) await page.setViewportSize({ width: 820, height: 480 });
      const squad = (player, name) => page.locator(`[data-sb-roster="${player}"] .sb-unit-row`).filter({
        has: page.getByText(name, { exact: true }),
      }).first();
      await page.goto('?v=scoreboard');
      for (const player of ['p1', 'p2']) await act(page.locator(`[data-sb-load-army="${player}"]`));
      const attacker = squad('p1', 'Marine');
      const defender = squad('p2', 'Marine');
      for (const row of [attacker, defender, squad('p2', 'Marauder')]) await act(row.locator('[data-sb-deploy]'));
      const start = attacker.getByRole('button', { name: 'Attack from squad' });
      const activation = attacker.getByRole('button', { name: 'Toggle activation for Marine' });
      const dialog = page.getByRole('dialog', { name: 'Resolve attack in Live' });
      const button = (name) => dialog.getByRole('button', { name, exact: true });
      const pin = page.getByRole('region', { name: 'Latest attack' });
      const select = dialog.getByLabel('Defending squad');
      await act(start);
      await select.selectOption(await select.getByRole('option', { name: /\. Marine \(/ }).getAttribute('value'));
      await act(button('Choose weapon'));
      const distance = dialog.getByLabel('Measured distance (in.)');
      await distance.fill('10');
      await act(button('Enter physical dice'));
      const hits = dialog.getByRole('spinbutton', { name: 'Natural hits', exact: true });
      if (hasTouch) {
        await page.setViewportSize(landscape);
        await expectTapTarget(button('Enter zero for natural hits'));
        await act(button('Enter zero for natural hits'));
        await expectTapTarget(button('Review result'));
        await act(button('Review result'));
      } else {
        await expect(hits).toBeFocused();
        await hits.fill('0');
        await page.keyboard.press('Enter');
      }
      await expect(dialog.locator('.guided-outcome')).toContainText('Skipped Armour and Evade');
      if (hasTouch) await expectTapTarget(button('Apply and mark squad activated'));
      await act(button('Apply and mark squad activated'));
      if (hasTouch) await page.setViewportSize(viewport);
      await expect(activation).toHaveAttribute('aria-pressed', 'true');
      await expect(pin).toContainText('Squad activated');
      if (!hasTouch) {
        await expect(pin).toBeFocused();
        await expect(pin).toBeInViewport({ ratio: 1 });
      }

      await page.waitForFunction(() => navigator.serviceWorker.controller);
      await context.setOffline(true);
      await page.reload({ waitUntil: 'domcontentloaded' });
      if (hasTouch) await page.setViewportSize(device === 'tablet' ? { width: 768, height: 540 } : landscape);
      await act(start);
      const recent = dialog.getByRole('group', { name: 'Recent targets' }).getByRole('button', { name: /\. Marine \(/ });
      if (hasTouch) {
        await expectTapTarget(recent);
        await act(recent);
      } else {
        await expect(recent).toBeFocused();
        await expect(recent).toBeInViewport({ ratio: 1 });
        await page.keyboard.press('Shift+Tab');
        await expect(select).toBeFocused();
        await page.keyboard.press('Tab');
        await expect(recent).toBeFocused();
        await page.keyboard.press('Enter');
      }
      await expect(distance).toHaveValue('');
      if (!hasTouch) await expect(distance).toBeFocused();
      await act(button('Enter hits and saves manually'));
      await dialog.getByLabel('Hits rolled', { exact: true }).fill('1');
      await expect(button('Apply and mark squad activated')).toBeHidden();
      await act(button('Close'));
      const undo = pin.getByRole('button', { name: 'Undo attack' });
      if (hasTouch) {
        await undo.scrollIntoViewIfNeeded();
        await expectTapTarget(undo);
      }
      await act(undo);
      await expect(activation).toHaveAttribute('aria-pressed', 'false');
      await expect(defender).toContainText('6/6');
      if (!hasTouch) {
        await expect(page.locator('#sbMatchNow')).toBeFocused();
        await expect(page.locator('#sbMatchNow')).toBeInViewport({ ratio: 1 });
      }
      await act(defender.getByRole('button', { name: 'Resume attack' }));
      await expect(dialog.getByLabel('Hits rolled', { exact: true })).toHaveValue('1');
      await act(button('Apply and mark squad activated'));
      await expect(activation).toHaveAttribute('aria-pressed', 'true');
      await act(activation);
      await act(activation);
      await act(pin.getByRole('button', { name: 'Undo attack' }));
      await expect(activation).toHaveAttribute('aria-pressed', 'true');
    });

    test('starts with the active squad, repeats setup, and corrects or undoes from the result', async ({ page, context }) => {
      const act = (locator) => hasTouch ? locator.tap() : locator.click();
      if (!hasTouch) await page.setViewportSize({ width: 820, height: 480 });
      const squad = (player, name) => page.locator(`[data-sb-roster="${player}"] .sb-unit-row`).filter({
        has: page.getByText(name, { exact: true }),
      }).first();
      await page.goto('?v=scoreboard');
      for (const player of ['p1', 'p2']) await act(page.locator(`[data-sb-load-army="${player}"]`));
      const attacker = squad('p1', 'Marine');
      const defender = squad('p2', 'Marine');
      const secondDefender = squad('p2', 'Marauder');
      for (const row of [attacker, defender, secondDefender]) await act(row.locator('[data-sb-deploy]'));
      await act(page.getByRole('button', { name: 'Start attack', exact: true }));
      const dialog = page.getByRole('dialog', { name: 'Resolve attack in Live' });
      const button = (name) => dialog.getByRole('button', { name, exact: true });
      const choose = async (name) => {
        const select = dialog.getByLabel('Defending squad');
        await select.selectOption(await select.getByRole('option', { name: new RegExp(`\\. ${name} \\(`) }).getAttribute('value'));
        await act(button('Choose weapon'));
      };
      await expect(dialog.getByLabel('Attacking squad').locator('option:checked')).toContainText('P1');
      await choose('Marine');
      const distance = dialog.getByLabel('Measured distance (in.)');
      const hits = dialog.getByLabel('Natural hits', { exact: true });
      await distance.fill('10');
      await act(dialog.getByLabel('Defender in cover'));
      await act(button('Enter physical dice'));
      if (!hasTouch) await expect(dialog.locator('#live-btnNextGuided')).toBeInViewport({ ratio: 1 });
      await hits.fill('4');
      if (!hasTouch) {
        await hits.press('Enter');
        await expect(dialog.getByRole('spinbutton', { name: 'Surge roll (D3)', exact: true })).toBeFocused();
      }
      if (landscape) {
        await page.setViewportSize(landscape);
        await expect(hits).toHaveValue('4');
        await expect(hits).toBeInViewport({ ratio: 1 });
        await expectTapTarget(button('Increase surge roll (d3)'));
      }
      await act(button('Increase surge roll (d3)'));
      if (landscape) {
        await expectTapTarget(button('Next: Armour'));
        await page.setViewportSize(viewport);
      }
      const review = async () => {
        if (!hasTouch) {
          const surge = dialog.getByRole('spinbutton', { name: 'Surge roll (D3)', exact: true });
          const armour = dialog.getByRole('spinbutton', { name: 'Armour saves passed', exact: true });
          const evade = dialog.getByRole('spinbutton', { name: 'Evade saves passed', exact: true });
          await surge.press('Enter');
          await expect(armour).toBeFocused();
          await expect(armour).toBeInViewport({ ratio: 1 });
          await armour.fill('0');
          await page.keyboard.press('Enter');
          await expect(evade).toBeFocused();
          await expect(evade).toBeInViewport({ ratio: 1 });
          await evade.fill('0');
          await page.keyboard.press('Enter');
          await expect(dialog.getByRole('heading', { name: 'Result preview' })).toBeFocused();
          return;
        }
        await act(button('Next: Armour'));
        await act(button('Enter zero for armour saves passed'));
        await act(button('Next: Evade'));
        await act(button('Enter zero for evade saves passed'));
        await act(button('Review result'));
      };
      await review();
      if (landscape) {
        await page.setViewportSize(landscape);
        await expect(dialog.locator('.guided-outcome')).toBeInViewport({ ratio: 1 });
        await expectTapTarget(button('Apply result to Live'));
      }
      await act(button('Apply result to Live'));
      const result = page.getByRole('region', { name: 'Latest attack' });
      await expect(result).toContainText('4 damage · 2 models lost');
      if (landscape) {
        await expectTapTarget(result.getByRole('button', { name: 'Correct roll' }));
        await expectTapTarget(result.getByRole('button', { name: 'Undo attack' }));
      }
      await act(result.getByRole('button', { name: 'Mark squad activated' }));
      const activation = attacker.getByRole('button', { name: 'Toggle activation for Marine' });
      await expect(activation).toHaveAttribute('aria-pressed', 'true');
      await act(result.getByRole('button', { name: 'Correct roll' }));
      await expect(hits).toHaveValue('4');
      if (device === 'tablet') await page.setViewportSize({ width: 768, height: 420 });
      if (!hasTouch) {
        await expect(button('Edit Hits')).toBeFocused();
        await expect(button('Edit Hits')).toBeInViewport({ ratio: 1 });
        await page.keyboard.press('Tab');
        await expect(button('Edit Surge')).toBeFocused();
      }
      await act(button('Edit Surge'));
      await expect(dialog.getByLabel('Surge roll (D3)', { exact: true })).toBeInViewport({ ratio: 1 });
      if (hasTouch) await expectTapTarget(button('Increase surge roll (d3)'));
      await act(button('Edit Armour'));
      await expect(dialog.getByLabel('Armour saves passed', { exact: true })).toBeVisible();
      await act(button('Edit Evade'));
      await expect(dialog.getByLabel('Evade saves passed', { exact: true })).toBeVisible();
      await act(button('Edit Hits'));
      await hits.fill('2');
      await expect(button('Edit Evade')).toBeDisabled();
      await act(button('Next: Armour'));
      await expect(dialog.getByLabel('Armour saves passed', { exact: true })).toHaveValue('');
      await act(button('Enter zero for armour saves passed'));
      await act(button('Next: Evade'));
      await expect(dialog.getByLabel('Evade saves passed', { exact: true })).toHaveValue('');
      await act(button('Previous step'));
      await act(button('Previous step'));
      await review();
      await act(button('Close'));
      if (landscape) {
        await page.waitForFunction(() => navigator.serviceWorker.controller);
        await context.setOffline(true);
        await page.reload({ waitUntil: 'domcontentloaded' });
      }
      await act(page.getByRole('button', { name: 'Timeline', exact: true }));
      await act(page.getByRole('button', { name: 'Attack details', exact: true }));
      await expect(button('Undo this attack')).toBeVisible();
      await act(button('Close'));
      await act(page.getByRole('button', { name: 'Resume correction', exact: true }));
      await expect(button('Save correction')).toBeVisible();
      if (landscape) {
        await page.setViewportSize(viewport);
        await page.setViewportSize(landscape);
        await expect(dialog.locator('.guided-outcome')).toContainText('2 damage dealt · 1 model lost');
        await expect(dialog.locator('.guided-outcome')).toBeInViewport({ ratio: 1 });
        await expectTapTarget(button('Save correction'));
      }
      await act(button('Save correction'));
      await expect(result).toContainText('Models lost 2 → 1');
      await expect(defender).toContainText('5/6');

      if (device === 'tablet') await page.setViewportSize({ width: 768, height: 420 });
      await act(attacker.getByRole('button', { name: 'Attack from squad' }));
      const repeat = dialog.getByRole('button', { name: /Repeat last matchup.*Marine.*C-14/ });
      if (hasTouch) await expectTapTarget(repeat);
      await act(repeat);
      await expect(distance).toHaveValue('10');
      await expect(dialog.getByLabel('Defender in cover')).toBeChecked();
      const attackType = dialog.getByLabel('Attack type');
      await attackType.selectOption('fighting');
      await expect(dialog.getByLabel('Weapon')).toHaveValue('');
      await expect(dialog.getByText(/unavailable with this setup. Choose another weapon/)).toBeVisible();
      await expect(button('Enter physical dice')).toBeDisabled();
      await attackType.selectOption('shooting');
      await expect(dialog.getByLabel('Weapon')).toHaveValue('C-14 rifle');
      await act(button('Enter physical dice'));
      await expect(hits).toHaveValue('');
      await act(button('Close'));
      await act(attacker.getByRole('button', { name: 'Attack from squad' }));
      await choose('Marauder');
      await expect(distance).toHaveValue('');
      await act(dialog.getByRole('button', { name: /Use last setup.*C-14.*10.*cover/ }));
      await expect(distance).toHaveValue('10');
      await expect(dialog.getByLabel('Defender in cover')).toBeChecked();
      await act(button('Enter physical dice'));
      await expect(hits).toHaveValue('');
      await hits.fill('1');
      await act(button('Close'));
      await act(secondDefender.getByRole('button', { name: 'Resume attack', exact: true }));
      await expect(hits).toHaveValue('1');
      await act(button('Close'));

      await act(result.getByRole('button', { name: 'Undo attack', exact: true }));
      await expect(defender).toContainText('6/6');
      await expect(result).toHaveCount(0);
      await expect(secondDefender.getByRole('button', { name: 'Resume attack', exact: true })).toBeVisible();
      await expect(activation).toHaveAttribute('aria-pressed', 'true');
      expect(await page.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth)).toBe(true);
    });
  });
}

test('refreshes a changed matchup shortcut before repeating an attack in another mobile tab', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 750 }, isMobile: true, hasTouch: true, baseURL });
  try {
    const page = await context.newPage();
    await page.goto('?v=scoreboard');
    const squad = (tab, side, name) => tab.locator(`[data-sb-roster="${side}"] .sb-unit-row`).filter({
      has: tab.getByText(name, { exact: true }),
    }).first();
    const dialog = (tab) => tab.getByRole('dialog', { name: 'Resolve attack in Live' });
    const start = (tab) => squad(tab, 'p1', 'Marine').getByRole('button', { name: 'Attack from squad' });
    for (const side of ['p1', 'p2']) await page.locator(`[data-sb-load-army="${side}"]`).tap();
    for (const [side, name] of [['p1', 'Marine'], ['p2', 'Marine'], ['p2', 'Marauder']]) {
      await squad(page, side, name).locator('[data-sb-deploy]').tap();
    }
    async function record(tab, name) {
      const modal = dialog(tab);
      const select = modal.getByLabel('Defending squad');
      const button = (label) => modal.getByRole('button', { name: label, exact: true });
      await start(tab).tap();
      await select.selectOption(await select.getByRole('option', { name: new RegExp(`\\. ${name} \\(`) }).getAttribute('value'));
      await button('Choose weapon').tap();
      await modal.getByLabel('Measured distance (in.)').fill('10');
      await button('Enter physical dice').tap();
      await button('Enter zero for natural hits').tap();
      await button('Review result').tap();
      await button('Apply result to Live').tap();
    }
    await record(page, 'Marine');
    await start(page).tap();
    const stale = dialog(page).getByRole('button', { name: /Repeat last matchup.*Marine/ });
    await expect(stale).toBeVisible();
    const other = await context.newPage();
    await other.goto('?v=scoreboard');
    await record(other, 'Marauder');
    await stale.tap();
    await expect(dialog(page).locator('#liveAttackNotice')).toContainText('The last matchup changed');
    await expect(dialog(page).getByLabel('Defending squad')).toBeVisible();
    await dialog(page).getByRole('button', { name: /Repeat last matchup.*Marauder/ }).tap();
    await expect(dialog(page).locator('.live-attack-target')).toContainText('Marauder');
    await expect(dialog(page).getByLabel('Measured distance (in.)')).toHaveValue('10');
  } finally {
    await context.close();
  }
});

test('restores activation ownership across phases and refreshes a stale recent target on mobile', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 750 }, isMobile: true, hasTouch: true });
  try {
    const page = await context.newPage();
    await page.goto('?v=scoreboard');
    const squad = (side, name) => page.locator(`[data-sb-roster="${side}"] .sb-unit-row`).filter({
      has: page.getByText(name, { exact: true }),
    }).first();
    const attacker = squad('p1', 'Marine');
    const marine = squad('p2', 'Marine');
    const marauder = squad('p2', 'Marauder');
    for (const side of ['p1', 'p2']) await page.locator(`[data-sb-load-army="${side}"]`).tap();
    for (const row of [attacker, marine, marauder]) await row.locator('[data-sb-deploy]').tap();
    const dialog = page.getByRole('dialog', { name: 'Resolve attack in Live' });
    const start = attacker.getByRole('button', { name: 'Attack from squad' });
    const activated = attacker.getByRole('button', { name: 'Toggle activation for Marine' });
    const pin = page.getByRole('region', { name: 'Latest attack' });
    const undo = pin.getByRole('button', { name: 'Undo attack', exact: true });
    async function apply(target) {
      await target.getByRole('button', { name: 'Resolve attack', exact: true }).tap();
      await dialog.getByRole('button', { name: 'Enter hits and saves manually' }).tap();
      await dialog.getByLabel('Hits rolled', { exact: true }).fill('1');
      await dialog.getByRole('button', { name: 'Apply and mark squad activated' }).tap();
      await expect(activated).toHaveAttribute('aria-pressed', 'true');
    }
    await apply(marine);
    await page.locator('[data-sb-phase="1"]').tap();
    await apply(marauder);
    await start.tap();
    const recent = dialog.getByRole('group', { name: 'Recent targets' });
    await expect(recent.getByRole('button')).toHaveText([/Marauder/, /Marine/]);
    await dialog.getByRole('button', { name: 'Close', exact: true }).tap();
    await undo.tap();
    await page.locator('[data-sb-phase="0"]').tap();
    await expect(activated).toHaveAttribute('aria-pressed', 'true');
    await undo.tap();
    await expect(activated).toHaveAttribute('aria-pressed', 'false');

    await apply(marine);
    await page.locator('[data-sb-phase="1"]').tap();
    await apply(marauder);
    await page.getByRole('button', { name: 'Timeline', exact: true }).tap();
    const firstAttack = page.locator('.sb-timeline-list .sb-tl-row').filter({ hasText: /→ Marine/ });
    await firstAttack.getByRole('button', { name: 'Correct attack', exact: true }).tap();
    await dialog.getByRole('button', { name: 'Undo this attack' }).tap();
    await expect(activated).toHaveAttribute('aria-pressed', 'true');
    await undo.tap();
    await page.locator('[data-sb-phase="0"]').tap();
    await expect(activated).toHaveAttribute('aria-pressed', 'false');

    await apply(marine);
    await start.tap();
    const oldTarget = recent.getByRole('button', { name: /Marine/ });
    await expect(oldTarget).toBeVisible();
    const other = await context.newPage();
    await other.goto('?v=scoreboard');
    await other.locator('[data-sb-load-army="p2"]').tap();
    const replacement = other.locator('[data-sb-roster="p2"] .sb-unit-row').filter({ has: other.getByText('Marauder', { exact: true }) }).first();
    await replacement.locator('[data-sb-deploy]').tap();
    await oldTarget.tap();
    await expect(dialog.getByText('A squad is no longer deployed. Choose from the updated squads.')).toBeVisible();
    await expect(oldTarget).toHaveCount(0);
    const select = dialog.getByLabel('Defending squad');
    await select.selectOption(await select.getByRole('option', { name: /Marauder/ }).getAttribute('value'));
    await dialog.getByRole('button', { name: 'Choose weapon' }).tap();
    await expect(dialog.locator('.live-attack-target')).toContainText('Marauder');
  } finally {
    await context.close();
  }
});

for (const [device, viewport, landscape] of [
  ['phone', { width: 390, height: 750 }, { width: 667, height: 375 }],
  ['tablet', { width: 768, height: 1024 }, { width: 1024, height: 768 }],
]) {
  test.describe(`offline active-squad picker on a ${device}`, () => {
    test.use({ viewport, isMobile: true, hasTouch: true });
    test('keeps squad selections and separate drafts against the same defender when rotated', ({ page, context }) =>
      checkOfflineAttackPicker(page, context, landscape));
  });
}

test('resumes and undoes separate active-squad attacks by keyboard on a short laptop', async ({ page, context }) => {
  await page.setViewportSize({ width: 1024, height: 600 });
  await checkOfflineAttackPicker(page, context);
});

async function checkOfflineAttackPicker(page, context, landscape) {
  const act = (locator) => landscape ? locator.tap() : locator.press('Enter');
  const expectControl = (locator) => landscape ? expectTapTarget(locator) : expect(locator).toBeInViewport({ ratio: 1 });
  await page.goto('?v=scoreboard');
  const squad = (side, name) => page.locator(`[data-sb-roster="${side}"] .sb-unit-row`).filter({
    has: page.getByText(name, { exact: true }),
  }).first();
  for (const side of ['p1', 'p2']) {
    await act(page.locator(`[data-sb-load-army="${side}"]`));
    for (const name of ['Marine', 'Marauder']) await act(squad(side, name).locator('[data-sb-deploy]'));
  }
  const defender = squad('p2', 'Marine');
  const start = page.getByRole('button', { name: 'Start attack', exact: true });
  const dialog = page.getByRole('dialog', { name: 'Resolve attack in Live' });
  const button = (name) => dialog.getByRole('button', { name, exact: true });
  const hits = dialog.getByLabel('Hits rolled', { exact: true });
  const squadSelect = (name) => dialog.getByRole('combobox', { name, exact: true });
  const choose = async (field, name) => {
    const select = squadSelect(field);
    const option = select.getByRole('option', { name: new RegExp(`\\. ${name} \\(`) });
    const value = await option.getAttribute('value');
    await select.selectOption(value);
    return value;
  };
  await act(start);
  if (!landscape) await expect(squadSelect('Attacking squad')).toBeFocused();
  const marauder = await choose('Attacking squad', 'Marauder');
  const target = await choose('Defending squad', 'Marine');
  if (landscape) await page.setViewportSize(landscape);
  await expectControl(button('Choose weapon'));
  await act(button('Close'));
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  await page.reload({ waitUntil: 'domcontentloaded' });
  await act(start);
  await expect(squadSelect('Attacking squad')).toHaveValue(marauder);
  await expect(squadSelect('Defending squad')).toHaveValue(target);
  await expectControl(button('Choose weapon'));
  if (!landscape) await expect(button('Choose weapon')).toBeFocused();
  await act(button('Choose weapon'));
  await act(button('Close'));
  await page.reload({ waitUntil: 'domcontentloaded' });
  const resume = defender.getByRole('button', { name: 'Resume attack', exact: true });
  await act(resume);
  await expect(squadSelect('Attacking squad')).toHaveValue(marauder);
  await act(button('Enter hits and saves manually'));
  await hits.fill('4');
  await act(button('Close'));

  await act(squad('p1', 'Marine').getByRole('button', { name: 'Attack from squad', exact: true }));
  const marine = await choose('Attacking squad', 'Marine');
  await choose('Defending squad', 'Marine');
  await act(button('Choose weapon'));
  await act(button('Enter hits and saves manually'));
  await expect(hits).toHaveValue('');
  await hits.fill('2');
  await act(button('Close'));

  await page.reload({ waitUntil: 'domcontentloaded' });
  await act(resume);
  const fromMarine = dialog.getByRole('button', { name: /Resume attack from .*\. Marine \(/ });
  await expectControl(fromMarine);
  if (!landscape) await expect(dialog.locator('[data-resume-attack]').first()).toBeFocused();
  await act(fromMarine);
  await expect(squadSelect('Attacking squad (optional)')).toHaveValue(marine);
  await expect(hits).toHaveValue('2');
  if (!landscape) await expect(hits).toBeFocused();
  await expectControl(button('Apply result to Live'));
  await act(button('Apply result to Live'));
  await expect(defender).toContainText('5/6');
  await act(page.getByRole('region', { name: 'Latest attack' }).getByRole('button', { name: 'Undo attack' }));
  await expect(defender).toContainText('6/6');
  await act(resume);
  await expect(squadSelect('Attacking squad (optional)')).toHaveValue(marauder);
  await expect(hits).toHaveValue('4');
  await act(button('Close'));
  await act(page.locator('#btnSbReset'));
  await act(defender.locator('[data-sb-deploy]'));
  await expect(defender.getByRole('button', { name: 'Resolve attack', exact: true })).toBeVisible();
  await expect(resume).toHaveCount(0);
}

test('keeps drafts for two different Live squads through an offline reload', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true, baseURL });
  try {
    const page = await context.newPage();
    await page.goto('?v=scoreboard');
    await page.locator('[data-sb-load-army="p1"]').tap();
    const rows = page.locator('[data-sb-roster="p1"] .sb-unit-row');
    const first = rows.nth(0);
    const second = rows.nth(1);
    const dialog = page.getByRole('dialog', { name: 'Resolve attack in Live' });
    const button = (name) => dialog.getByRole('button', { name, exact: true });
    const hits = dialog.getByLabel('Hits rolled', { exact: true });
    for (const [row, count] of [[first, '4'], [second, '1']]) {
      await row.locator('[data-sb-deploy]').tap();
      await row.getByRole('button', { name: 'Resolve attack' }).tap();
      await button('Enter hits and saves manually').tap();
      await hits.fill(count);
      await button('Close').tap();
    }
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await first.getByRole('button', { name: 'Resume attack', exact: true }).tap();
    await expect(hits).toHaveValue('4');
    await button('Apply result to Live').tap();
    await expect(dialog).toBeHidden();
    await second.getByRole('button', { name: 'Resume attack', exact: true }).tap();
    await expect(hits).toHaveValue('1');
    await button('Close').tap();
    await page.getByRole('button', { name: 'Correct attack', exact: true }).tap();
    await button('Edit recorded dice').tap();
    await page.setViewportSize({ width: 667, height: 375 });
    const correctionPreview = dialog.locator('.live-manual-review .live-match-preview');
    const save = button('Save correction');
    await expect(correctionPreview).toBeInViewport({ ratio: 1 });
    await expect(save).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 568, height: 320 });
    await expect(correctionPreview).toBeInViewport({ ratio: 1 });
    await expect(save).toBeInViewport({ ratio: 1 });
    await hits.fill('2');
    await button('Close').tap();
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Resume correction', exact: true }).tap();
    await expect(hits).toHaveValue('2');
    await expect(correctionPreview).toContainText('2 damage');
    await expect(save).toBeInViewport({ ratio: 1 });
    await save.tap();
    await expect(page.locator('.sb-timeline-list')).toContainText('2 damage');
    await expect(page.locator('.sb-timeline-list')).toContainText('Corrected');
  } finally {
    await context.close();
  }
});

test('blocks a correction until a later dependent attack is resolved', async ({ page }) => {
  await page.goto('?v=scoreboard');
  await page.locator('[data-sb-load-army="p1"]').click();
  const marine = page.locator('[data-sb-roster="p1"] .sb-unit-row').filter({ has: page.getByText('Marine', { exact: true }) }).first();
  await marine.locator('[data-sb-deploy]').click();
  const dialog = page.getByRole('dialog', { name: 'Resolve attack in Live' });
  for (const { weapon, hits } of [{ weapon: 'First volley', hits: 4 }, { weapon: 'Follow-up volley', hits: 2 }]) {
    await marine.getByRole('button', { name: 'Resolve attack' }).click();
    await dialog.getByRole('button', { name: 'Enter hits and saves manually' }).click();
    await dialog.getByLabel('Weapon name').fill(weapon);
    await dialog.getByLabel('Hits rolled', { exact: true }).fill(String(hits));
    await dialog.getByRole('button', { name: 'Apply result to Live' }).click();
  }
  await expect(marine).toContainText('3/6');
  const first = page.locator('.sb-tl-row').filter({ hasText: 'First volley → Marine' });
  await first.getByRole('button', { name: 'Correct attack' }).click();
  await expect(dialog.getByRole('status')).toContainText('Resolve the later Follow-up volley attack');
  await dialog.getByRole('button', { name: 'Review later attack' }).click();
  await dialog.getByRole('button', { name: 'Undo this attack' }).click();
  await expect(marine).toContainText('4/6');
  await first.getByRole('button', { name: 'Correct attack' }).click();
  await expect(dialog.getByRole('button', { name: 'Edit recorded dice' })).toBeVisible();
});

test('rejects an older correction after undo and a new edit with the same damage', async ({ page, context }) => {
  await page.goto('?v=scoreboard');
  await page.locator('[data-sb-load-army="p1"]').click();
  const marine = page.locator('[data-sb-roster="p1"] .sb-unit-row').filter({
    has: page.getByText('Marine', { exact: true }),
  }).first();
  await marine.locator('[data-sb-deploy]').click();
  await marine.getByRole('button', { name: 'Resolve attack', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Resolve attack in Live' });
  const latest = page.getByRole('region', { name: 'Latest attack' });
  const hits = dialog.getByLabel('Hits rolled', { exact: true });
  await dialog.getByRole('button', { name: 'Enter hits and saves manually' }).click();
  await hits.fill('4');
  await dialog.getByRole('button', { name: 'Apply result to Live' }).click();
  await latest.getByRole('button', { name: 'Correct roll', exact: true }).click();
  await hits.fill('2');
  await dialog.getByRole('button', { name: 'Save correction' }).click();
  await expect(latest).toContainText('2 damage · 1 model lost');

  const other = await context.newPage();
  try {
    await other.goto(page.url());
    await other.getByRole('button', { name: 'Correct roll', exact: true }).click();
    const oldDialog = other.getByRole('dialog', { name: 'Resolve attack in Live' });
    await oldDialog.getByLabel('Hits rolled', { exact: true }).fill('6');

    await page.locator('#btnSbUndo').click();
    await expect(latest).toContainText('4 damage · 2 models lost');
    await latest.getByRole('button', { name: 'Correct roll', exact: true }).click();
    await dialog.getByRole('button', { name: 'Edit recorded dice' }).click();
    await hits.fill('3');
    await dialog.getByLabel('Armour saves passed', { exact: true }).fill('1');
    await dialog.getByRole('button', { name: 'Save correction' }).click();
    await expect(latest).toContainText('2 damage · 1 model lost');

    await oldDialog.getByRole('button', { name: 'Save correction' }).click();
    await expect(oldDialog.locator('#liveAttackNotice')).toContainText('This attack was updated.');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(latest).toContainText('2 damage · 1 model lost');
  } finally {
    await other.close();
  }
});

test('keeps the newer undo in the offline cache when a lagging viewer saves a heartbeat', async ({ page }) => {
  await page.goto('?v=scoreboard');
  const cached = await page.evaluate(() => {
    const receivers = [];
    const room = 'ABCD-12';
    window.SCTMG_LIVE_SYNC.createSession = (roomCode, options) => {
      receivers.push(options.onState);
      return { roomCode, publish() {}, disconnect() {} };
    };
    const options = { viewer: true, onSnapshot() {}, onDelivery() {} };
    const lagging = window.SCTMG_LIVE_ROOM.connect(room, options);
    const current = window.SCTMG_LIVE_ROOM.connect(room, options);
    const message = (revision, sampledAt, latestAttack) => ({
      kind: 'sb_public_state', host: 'test-host', revision, sampledAt, state: { p1: {}, p2: {}, latestAttack },
    });
    try {
      receivers[0](message(3, 10, { kills: 2 }));
      receivers[1](message(4, 12, null));
      receivers[0](message(3, 11, { kills: 2 }));
      return window.SCTMG_LIVE_ROOM.getCachedSnapshot(room);
    } finally {
      lagging.disconnect();
      current.disconnect();
    }
  });
  expect(cached.revision).toBe(4);
  expect(cached.state.latestAttack).toBeNull();
});

for (const [device, portrait, landscape] of [
  ['phone', { width: 390, height: 844 }, { width: 568, height: 320 }],
  ['tablet', { width: 768, height: 1024 }, { width: 1024, height: 768 }],
]) {
  test(`restores a read-only match offline and reconnects after rotating a ${device}`, ({ page, browser }) =>
    checkReadOnlyReconnection({ page, browser }, portrait, landscape));
}

test('keeps a short desktop viewer readable through an offline resync', ({ page, browser }) =>
  checkReadOnlyReconnection({ page, browser }, { width: 1024, height: 600 }, { width: 820, height: 480 }, false));

async function checkReadOnlyReconnection({ page, browser }, initialSize, resumedSize, hasTouch = true) {
  const viewerContext = await browser.newContext({ viewport: initialSize, isMobile: hasTouch, hasTouch });
  await viewerContext.addInitScript(() => {
    window.screenLockRequests = 0;
    window.screenLockReleases = 0;
    Object.defineProperty(navigator, 'wakeLock', { value: {
      async request(type) {
        if (type !== 'screen') throw new Error('Unexpected lock type');
        window.screenLockRequests++;
        const lock = new EventTarget();
        lock.release = async () => {
          window.screenLockReleases++;
          lock.dispatchEvent(new Event('release'));
        };
        return lock;
      },
    } });
  });
  const viewer = await viewerContext.newPage();
  const subscribers = new Map();
  let dropConfirmations = true;
  let primaryUnavailable = false;
  let earlierUpdate;
  for (const tab of [page, viewer]) {
    await tab.routeWebSocket(/^wss:\/\/broker\./, (socket) => {
      const broker = new URL(socket.url()).hostname;
      if (tab === viewer && primaryUnavailable && broker === 'broker.emqx.io') {
        socket.close();
        return;
      }
      socket.onClose(() => subscribers.delete(socket));
      socket.onMessage((raw) => {
        const bytes = Buffer.from(raw);
        const type = bytes[0] >> 4;
        if (type === 1) socket.send(Buffer.from([0x20, 2, 0, 0]));
        if (type === 8) {
          subscribers.set(socket, { broker, tab });
          socket.send(Buffer.from([0x90, 3, 0, 1, 0]));
        }
        if (type !== 3) return;
        let start = 1;
        while (bytes[start++] & 0x80) { /* Read the MQTT packet length. */ }
        const payload = start + 2 + bytes.readUInt16BE(start);
        const message = JSON.parse(bytes.subarray(payload).toString());
        if (message.kind === 'sb_received' && dropConfirmations) return;
        if (message.kind === 'sb_public_state' && message.state.p1.vp === 1) earlierUpdate = bytes;
        for (const [peer, endpoint] of subscribers) if (peer !== socket && endpoint.broker === broker) peer.send(bytes);
      });
    });
  }
  try {
    await page.goto('?v=scoreboard');
    await page.getByRole('button', { name: /Host Live Room/ }).click();
    const link = await page.getByRole('textbox', { name: 'Read-only viewer link' }).inputValue();
    await viewer.goto(link);
    await expect(viewer.getByRole('heading', { name: /Read-only Live match/ })).toBeVisible();
    await expect(viewer.locator('#sbMatchNow')).toContainText('0–0');
    await expect(viewer.getByRole('button', { name: 'Add a victory point for P1' })).toHaveCount(0);
    await expect(page.locator('#sbMatchNow [data-sb-sync-status]')).toContainText('pending viewer confirmation');
    await page.getByRole('button', { name: 'Add a victory point for P1' }).click();
    await expect(viewer.locator('#sbMatchNow')).toContainText('1–0');
    await expect(page.locator('#sbMatchNow [data-sb-sync-status]')).toContainText('pending viewer confirmation');
    dropConfirmations = false;
    await expect(page.locator('#sbMatchNow [data-sb-sync-status]')).toContainText('Viewer confirmed', { timeout: 11000 });
    await expect(viewer.getByRole('heading', { name: 'Match timeline' })).toBeVisible();
    await page.locator('[data-sb-load-army="p1"]').click();
    const marine = page.locator('[data-sb-roster="p1"] .sb-unit-row').filter({ has: page.getByText('Marine', { exact: true }) }).first();
    await marine.locator('[data-sb-deploy]').click();
    await page.locator('[data-sb-load-army="p2"]').click();
    const marauder = page.locator('[data-sb-roster="p2"] .sb-unit-row').filter({ has: page.getByText('Marauder', { exact: true }) }).first();
    await marauder.locator('[data-sb-deploy]').click();
    await page.getByRole('button', { name: 'Set P2 active' }).click();
    await marine.getByRole('button', { name: 'Resolve attack' }).click();
    const dialog = page.getByRole('dialog', { name: 'Resolve attack in Live' });
    const button = (name) => dialog.getByRole('button', { name, exact: true });
    await button('Enter hits and saves manually').click();
    await dialog.getByLabel('Hits rolled', { exact: true }).fill('4');
    await button('Apply result to Live').click();
    await expect(viewer.getByText('Marine · 4/6', { exact: true })).toBeVisible();
    const pin = viewer.getByRole('region', { name: 'Latest attack' });
    const expectVisiblePin = async () => {
      await expect(pin).toBeInViewport({ ratio: 1 });
      if (hasTouch && resumedSize.height <= 540) {
        await expect.poll(() => pin.evaluate((el) => {
          const pinBox = el.getBoundingClientRect();
          const scoreBox = document.getElementById('sbMatchNow').getBoundingClientRect();
          const navBox = document.querySelector('.mobile-bottom-nav').getBoundingClientRect();
          return pinBox.left >= scoreBox.right && pinBox.bottom <= navBox.top;
        })).toBe(true);
      } else if (!hasTouch) {
        await expect(viewer.locator('#sbMatchNow')).toBeInViewport({ ratio: 1 });
        const scoreBox = await viewer.locator('#sbMatchNow').boundingBox();
        expect((await pin.boundingBox()).x).toBeGreaterThanOrEqual(scoreBox.x + scoreBox.width);
      }
    };
    await expect(pin).toContainText('4 damage · 2 models lost');
    if (!hasTouch) {
      await expectVisiblePin();
      await expect(viewer.getByRole('heading', { name: 'Match timeline' })).toBeInViewport({ ratio: 1 });
    }
    await expect(pin.getByRole('button', { name: 'Undo attack' })).toHaveCount(0);
    const leave = viewer.getByRole('button', { name: 'Leave viewer' });
    await expect(leave).toHaveCSS('min-height', hasTouch ? '44px' : '32px');
    await viewer.waitForFunction(() => navigator.serviceWorker.controller);
    await viewerContext.setOffline(true);
    const syncStatus = viewer.locator('#sbMatchNow [data-sb-sync-status]');
    await expect(syncStatus).toContainText('Offline · showing saved update');
    await page.getByRole('button', { name: 'Correct attack', exact: true }).click();
    await button('Edit recorded dice').click();
    await dialog.getByLabel('Hits rolled', { exact: true }).fill('2');
    await button('Save correction').click();
    await page.getByRole('button', { name: 'Add a victory point for P1' }).click();
    await expect(page.locator('#sbMatchNow [data-sb-sync-status]')).toContainText('pending viewer confirmation');
    await viewer.reload({ waitUntil: 'domcontentloaded' });
    await viewer.setViewportSize(resumedSize);
    await expect(viewer.locator('#sbMatchNow')).toContainText('1–0');
    await expect(syncStatus).toContainText('Offline · showing saved update');
    await expect(syncStatus).toBeInViewport({ ratio: 1 });
    await expect(pin).toContainText('4 damage · 2 models lost');
    await expectVisiblePin();
    await expect(leave).toHaveCSS('min-height', hasTouch ? '44px' : '32px');
    const playerCards = viewer.locator('.sb-viewer-players > .card');
    const [left, right] = await playerCards.evaluateAll((cards) => cards.map((card) => {
      const { x, y } = card.getBoundingClientRect();
      return { x, y };
    }));
    expect(left.y).toBe(right.y);
    expect(right.x).toBeGreaterThan(left.x);
    const timeline = viewer.getByRole('region', { name: 'Match timeline' });
    if (!hasTouch) {
      const header = viewer.getByRole('heading', { name: 'Match timeline' });
      await expect(header).toBeInViewport({ ratio: 1 });
      await expect(timeline).toBeInViewport({ ratio: 1 });
      const playersBox = await viewer.locator('.sb-viewer-players').boundingBox();
      expect((await header.boundingBox()).x).toBeGreaterThan(playersBox.x + playersBox.width);
    }
    await expect(viewer.getByText('Marine · 4/6', { exact: true })).toBeVisible();
    primaryUnavailable = true;
    await viewerContext.setOffline(false);
    await expect(viewer.locator('#sbMatchNow')).toContainText('2–0', { timeout: 12000 });
    await expect(viewer.getByText('Marine · 5/6', { exact: true })).toBeVisible();
    await expect(pin).toContainText('2 damage · 1 model lost');
    await expect(pin).toContainText('Models lost 2 → 1');
    await expectVisiblePin();
    const catchup = viewer.getByRole('region', { name: 'While you were away' });
    await expect(catchup).toContainText('Score 1–0 → 2–0');
    await expect(catchup).toContainText('Corrected attack');
    await page.getByRole('button', { name: 'Add a victory point for P1' }).click();
    await expect(catchup).toContainText('Score 1–0 → 3–0');
    await page.getByRole('button', { name: 'Subtract a victory point for P1' }).click();
    await expect(catchup).toContainText('Score 1–0 → 2–0');
    await catchup.getByRole('button', { name: 'Dismiss' }).click();
    await expect(catchup).toHaveCount(0);
    await expect(viewer.getByText(/2 damage, 1 lost.*Corrected/)).toBeVisible();
    await expect(syncStatus).toContainText('Received update');
    await expect(page.locator('#sbMatchNow [data-sb-sync-status]')).toContainText('Viewer confirmed', { timeout: 11000 });
    for (const [socket, endpoint] of subscribers) if (endpoint.tab === viewer) socket.send(earlierUpdate);
    await viewer.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await expect(viewer.locator('#sbMatchNow')).toContainText('2–0');
    expect(await viewer.evaluate(() => JSON.parse(localStorage.getItem('sctmg_scoreboard_v1') || '{}').p1?.vp ?? 0)).toBe(0);
    const score = page.getByRole('button', { name: 'Add a victory point for P2' });
    const extraPoints = hasTouch ? 8 : 11;
    for (let i = 0; i < extraPoints; i++) await score.click();
    await expect(viewer.locator('#sbMatchNow')).toContainText(`2–${extraPoints}`);
    await timeline.focus();
    const anchor = await timeline.evaluate((el) => {
      el.scrollTop = 64;
      const top = el.getBoundingClientRect().top;
      const row = Array.from(el.children).find((item) => item.getBoundingClientRect().bottom > top);
      return { event: row.dataset.event, offset: row.getBoundingClientRect().top - top, scrollTop: el.scrollTop };
    });
    expect(anchor.scrollTop).toBeGreaterThan(0);
    await score.click();
    await expect(viewer.locator('#sbMatchNow')).toContainText(`2–${extraPoints + 1}`);
    await expect(timeline).toBeFocused();
    const newOffset = await timeline.evaluate((el, event) => {
      const row = Array.from(el.children).find((item) => item.dataset.event === event);
      return row.getBoundingClientRect().top - el.getBoundingClientRect().top;
    }, anchor.event);
    expect(newOffset).toBeCloseTo(anchor.offset, 0);
    await viewer.getByRole('button', { name: 'Jump to latest' }).click();
    expect(await timeline.evaluate((el) => el.scrollTop)).toBe(0);
    const large = viewer.getByRole('button', { name: 'Large text', exact: true });
    await large.click();
    await expect(large).toHaveAttribute('aria-pressed', 'true');
    await expect(viewer.locator('.sb-spectator-large')).toContainText('Latest attack');
    expect(await viewer.locator('.sb-large-score-value').evaluate((el) =>
      parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(24);
    await expect(viewer.locator('#sbMatchNow')).toBeInViewport({ ratio: 1 });
    await expect(viewer.locator('#sbClockP1')).toBeInViewport({ ratio: 1 });
    await expect(viewer.locator('#sbClockP2')).toBeInViewport({ ratio: 1 });
    await expect(pin).toBeInViewport({ ratio: 1 });
    await viewer.reload({ waitUntil: 'domcontentloaded' });
    await expect(large).toHaveAttribute('aria-pressed', 'true');
    await expect(pin).toContainText('Models lost 2 → 1');
    if (hasTouch) await viewer.evaluate(() => {
      HTMLElement.prototype.requestFullscreen = () => Promise.reject(new Error('Fullscreen unavailable'));
    });
    else await viewer.setViewportSize({ width: 780, height: 410 });
    const useViewerControl = (control) => hasTouch ? control.click() : control.press('Enter');
    await useViewerControl(viewer.getByRole('button', { name: 'Fullscreen', exact: true }));
    const exitFullscreen = viewer.getByRole('button', { name: 'Exit fullscreen', exact: true });
    await expect(exitFullscreen).toBeVisible();
    await expect(viewer.locator('#sbMatchNow')).toContainText('Attacking squad Marauder');
    await expect(pin).toBeInViewport({ ratio: 1 });
    await expect(timeline).toBeHidden();
    const awake = viewer.getByRole('button', { name: 'Keep screen awake', exact: true });
    await useViewerControl(awake);
    await expect(awake).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => viewer.evaluate(() => window.screenLockRequests)).toBe(1);
    await useViewerControl(awake);
    await expect.poll(() => viewer.evaluate(() => window.screenLockReleases)).toBe(1);
    await page.locator('[data-sb-clock="P2"]').click();
    await expect(viewer.locator('#sbClockP2')).toHaveAttribute('data-running', '');
    await page.locator('[data-sb-clock="P2"]').click();
    await expect(viewer.locator('#sbClockP2')).not.toHaveAttribute('data-running');
    if (hasTouch && resumedSize.width >= 1000) await viewer.setViewportSize({ width: 768, height: 540 });
    const showTimeline = viewer.getByRole('button', { name: 'Show timeline' });
    if (hasTouch) await expectTapTarget(showTimeline);
    await useViewerControl(showTimeline);
    await expect(timeline).toBeVisible();
    if (hasTouch) {
      const jumpLatest = viewer.getByRole('button', { name: 'Jump to latest' });
      await expectTapTarget(jumpLatest);
      await jumpLatest.tap();
      await expectTapTarget(exitFullscreen);
      const hide = viewer.getByRole('button', { name: 'Hide timeline' });
      await expectTapTarget(hide);
      await score.click();
      await expect(viewer.locator('#sbMatchNow')).toContainText(`2–${extraPoints + 2}`);
      await expectTapTarget(jumpLatest);
      await expectTapTarget(hide);
      await page.getByRole('button', { name: 'Subtract a victory point for P2' }).click();
      await expect(viewer.locator('#sbMatchNow')).toContainText(`2–${extraPoints + 1}`);
      await hide.tap();
      await expect(pin).toBeInViewport({ ratio: 1 });
      await showTimeline.tap();
    } else {
      const jumpLatest = viewer.getByRole('button', { name: 'Jump to latest' });
      await useViewerControl(jumpLatest);
      await expect(timeline).toBeFocused();
      await expect(timeline.locator('.sb-tl-row').first()).toBeInViewport({ ratio: 1 });
      await score.click();
      await expect(viewer.locator('#sbMatchNow')).toContainText(`2–${extraPoints + 2}`);
      await expect(timeline).toBeFocused();
      await page.getByRole('button', { name: 'Subtract a victory point for P2' }).click();
      await expect(viewer.locator('#sbMatchNow')).toContainText(`2–${extraPoints + 1}`);
    }
    await viewerContext.setOffline(true);
    await page.getByRole('region', { name: 'Latest attack' }).getByRole('button', { name: 'Undo attack' }).click();
    await expect(syncStatus).toContainText(/Offline · showing saved update .* at /);
    if (hasTouch) await expect(viewer.locator('.sb-viewer-timeline-status')).toBeInViewport({ ratio: 1 });
    await expect(pin).toContainText('Models lost 2 → 1');
    await viewer.reload({ waitUntil: 'domcontentloaded' });
    await expect(exitFullscreen).toBeVisible();
    await expect(timeline).toBeHidden();
    await expect(pin).toContainText('Models lost 2 → 1');
    await viewerContext.setOffline(false);
    await expect(viewer.getByRole('region', { name: 'Attack undone' })).toBeInViewport({ ratio: 1 });
    await expect(exitFullscreen).toBeVisible();
    await expect(catchup).toContainText('Attack undone');
    await viewerContext.setOffline(true);
    await viewer.reload({ waitUntil: 'domcontentloaded' });
    await expect(exitFullscreen).toBeVisible();
    await expect(catchup).toContainText('Attack undone');
    if (hasTouch && resumedSize.width >= 1000) await viewer.setViewportSize({ width: 768, height: 420 });
    await useViewerControl(showTimeline);
    await viewer.locator('#scoreboardRoot').evaluate((el) => { el.scrollTop = el.scrollHeight; });
    const jumpCatchup = viewer.getByRole('button', { name: 'Catch-up', exact: true });
    const dismissCatchup = catchup.getByRole('button', { name: 'Dismiss' });
    if (hasTouch) await expectTapTarget(jumpCatchup);
    await useViewerControl(jumpCatchup);
    await expect(catchup).toBeInViewport({ ratio: 1 });
    if (hasTouch) await expectTapTarget(dismissCatchup);
    else {
      await expect(catchup).toBeFocused();
      await viewer.keyboard.press('Tab');
      await expect(dismissCatchup).toBeFocused();
    }
    await useViewerControl(dismissCatchup);
    await expect(catchup).toHaveCount(0);
    await expect(timeline).toBeHidden();
    await expect(viewer.locator('#sbMatchNow')).toBeInViewport({ ratio: 1 });
    if (!hasTouch) await expect(showTimeline).toBeFocused();
    await viewerContext.setOffline(false);
    await useViewerControl(exitFullscreen);
    await expect(leave).toBeVisible();
    await expect(pin).toHaveCount(0);
    await expect(viewer.getByRole('region', { name: 'Attack undone' })).toContainText('Marine');
    await expect(viewer.getByText('Marine · 6/6', { exact: true })).toBeVisible();
    await expect(viewer.locator('#sbMatchNow')).toContainText(`2–${extraPoints + 1}`);
    await viewerContext.setOffline(true);
    await viewer.reload({ waitUntil: 'domcontentloaded' });
    await expect(syncStatus).toContainText(/Offline · showing saved update .* at /);
    await expect(viewer.locator('#sbMatchNow')).toContainText(`2–${extraPoints + 1}`);
    await expect(pin).toHaveCount(0);
    await expect(viewer.getByRole('region', { name: 'Attack undone' })).toBeVisible();
    expect(await viewer.evaluate(() => document.documentElement.scrollWidth === document.documentElement.clientWidth)).toBe(true);
    await viewerContext.setOffline(false);
    async function recordManual(hits) {
      await marine.getByRole('button', { name: 'Resolve attack', exact: true }).click();
      await button('Enter hits and saves manually').click();
      await dialog.getByLabel('Hits rolled', { exact: true }).fill(String(hits));
      await button('Apply result to Live').click();
    }
    await recordManual(1);
    await page.getByRole('button', { name: 'Correct roll', exact: true }).click();
    await dialog.getByLabel('Hits rolled', { exact: true }).fill('0');
    await button('Save correction').click();
    await recordManual(2);
    await expect(pin).toContainText('2 damage');
    await useViewerControl(viewer.getByRole('button', { name: 'Fullscreen', exact: true }));
    const recentToggle = viewer.getByText('Recent attacks', { exact: true });
    if (hasTouch && resumedSize.width >= 1000) {
      await viewer.setViewportSize({ width: 768, height: 420 });
      await viewer.locator('#scoreboardRoot').evaluate((el) => { el.scrollTop = 0; });
      await expectTapTarget(recentToggle, 0.99);
      expect((await recentToggle.boundingBox()).x).toBeGreaterThan((await viewer.locator('#sbMatchNow').boundingBox()).x);
    }
    await useViewerControl(recentToggle);
    const entries = viewer.locator('#sbViewerRecent li');
    await expect(entries).toHaveText([/Corrected/, /Undone/]);
    await score.click();
    await expect(viewer.locator('#sbMatchNow')).toContainText(`2–${extraPoints + 2}`);
    await expect(entries.first()).toBeVisible();
    await viewerContext.setOffline(true);
    await viewer.reload({ waitUntil: 'domcontentloaded' });
    await expect(exitFullscreen).toBeVisible();
    await expect(entries).toHaveText([/Corrected/, /Undone/]);
    await expect(entries.first()).toBeVisible();
    if (hasTouch && resumedSize.width >= 1000) {
      await viewer.setViewportSize(initialSize);
      await expectTapTarget(recentToggle);
      await expect(entries.first()).toBeInViewport({ ratio: 1 });
      await viewer.setViewportSize(resumedSize);
      await expectTapTarget(recentToggle);
      await expect(entries.first()).toBeInViewport({ ratio: 1 });
    }
  } finally {
    await viewerContext.close();
  }
}

test.describe('compact desktop layout and keyboard', () => {
  test.use({ viewport: { width: 1280, height: 720 } });

  test('keeps playback and tabletop controls visible on a small laptop', async ({ page }) => {
    await openArena(page, { a: 'nova_assault_mode', b: 'siege_tank', mode: 'shooting', dist: '5' });
    await page.getByRole('button', { name: 'Full', exact: true }).click();
    await page.evaluate(() => document.fonts.ready);
    const play = page.locator('#btnArenaPlay');
    const tabletop = page.getByRole('button', { name: 'Roll at the table' });
    await expect(play).toBeInViewport({ ratio: 1 });
    await expect(tabletop).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('combobox', { name: 'Opening weapon' })).toHaveCSS('font-size', '14px');

    await page.setViewportSize({ width: 1024, height: 600 });
    await expect(play).toBeInViewport({ ratio: 1 });
    const canvas = await page.locator('#arenaCanvas').boundingBox();
    const hud = await page.locator('#arenaWoundsHud').boundingBox();
    expect(canvas.x + canvas.width).toBeLessThanOrEqual(hud.x + 1);
    await page.getByRole('button', { name: 'Step', exact: true }).click();
    expect(await page.evaluate(() => SCTMG_ARENA.getPlaybackState().stepIdx)).toBeGreaterThanOrEqual(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1024);
  });

  test('supports arrow navigation, modal focus, and keyboard search on a short desktop', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 600 });
    await openArena(page, { a: 'marine', b: 'stalker', mode: 'shooting', dist: '10' });
    const arena = page.getByRole('tab', { name: 'Arena', exact: true });
    await arena.focus();
    await page.keyboard.press('ArrowRight');
    const table = page.getByRole('tab', { name: 'Table View' });
    await expect(table).toBeFocused();
    await expect(table).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tabpanel', { name: 'Table View' })).toBeVisible();
    await page.keyboard.press('Home');
    await expect(arena).toBeFocused();

    const howTo = page.locator('#btnNewcomerTour');
    await howTo.press('Enter');
    const guide = page.getByRole('dialog', { name: 'How to play StarCraft TMG' });
    const closeGuide = guide.getByRole('button', { name: /Close/ });
    await expect(closeGuide).toBeFocused();
    await page.keyboard.press('Shift+Tab');
    await expect(guide.getByRole('button', { name: /Next: Practice a Round/ })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(closeGuide).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(guide).toBeHidden();
    await expect(howTo).toBeFocused();

    const exportDetails = page.locator('.arena-export');
    await exportDetails.locator('summary').press('Space');
    await expect(exportDetails).toHaveAttribute('open', '');
    expect(await page.evaluate(() => SCTMG_ARENA.getPlaybackState().playing)).toBe(false);
    await page.keyboard.press('Escape');

    const search = page.locator('#btnCommandPalette');
    await search.focus();
    await page.keyboard.press('Control+k');
    const query = page.getByRole('searchbox', { name: 'Search units, rules, cards, and tools' });
    await expect(query).toBeFocused();
    await page.keyboard.press('ArrowUp');
    const selected = page.locator('.cmd-pal-item.active');
    await expect(selected).toContainText('Cycle Visual Theme');
    await expect(selected).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Escape');
    await expect(search).toBeFocused();

    await search.press('Enter');
    await query.fill('marauder');
    const unitResult = page.locator('.cmd-pal-item').filter({ has: page.getByText('Marauder', { exact: true }) });
    await unitResult.press('Enter');
    await expect(page.locator('.hud-a .hud-unit-name')).toHaveText('Marauder');
  });

  test('supports applying and undoing a Live roll by keyboard on a short laptop', async ({ page }) => {
    await page.setViewportSize({ width: 1024, height: 600 });
    await page.goto('?v=scoreboard');
    await page.locator('[data-sb-load-army="p1"]').press('Enter');
    const marine = page.locator('.sb-unit-row').filter({ has: page.getByText('Marine', { exact: true }) }).first();
    await marine.locator('[data-sb-deploy]').press('Enter');
    await marine.getByRole('button', { name: 'Roll against squad' }).press('Enter');
    const hits = page.getByRole('spinbutton', { name: 'Hits rolled' });
    await expect(hits).toBeFocused();
    const liveTarget = page.getByRole('combobox', { name: /^Live defending squad/ });
    const targetValue = await liveTarget.inputValue();
    await liveTarget.focus();
    await liveTarget.selectOption('');
    await expect(liveTarget).toBeFocused();
    await liveTarget.selectOption(targetValue);
    await expect(liveTarget).toBeFocused();
    await page.keyboard.press('Tab');
    const weapon = page.getByRole('textbox', { name: /^Weapon name/ });
    await expect(weapon).toBeFocused();
    await weapon.fill('Laptop rifle');
    await page.keyboard.press('Tab');
    await expect(hits).toBeFocused();
    await hits.fill('4');

    const result = page.locator('#rrResultPanel');
    const apply = page.getByRole('button', { name: 'Apply result to Live' });
    await expect(hits).toBeInViewport({ ratio: 1 });
    await expect(apply).toBeInViewport({ ratio: 1 });
    expect((await result.boundingBox()).x).toBeGreaterThan((await hits.boundingBox()).x);
    for (const id of ['rrBypass', 'rrArmSaved', 'rrEvaSaved', 'rrDmgHit', 'btnRrApplyToSquad']) {
      await page.keyboard.press('Tab');
      await expect(page.locator('#' + id)).toBeFocused();
    }
    await page.keyboard.press('Enter');
    await expect(page.locator('#rrRollNotice')).toBeFocused();
    await expect(result).toContainText('4 DMG');
    await expect(result).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'Undo this roll' })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(page.getByRole('button', { name: 'View match in Live' })).toBeFocused();
    await page.keyboard.press('Enter');
    const event = page.locator('.sb-tl-row').filter({ hasText: 'Laptop rifle → Marine' });
    await expect(event).toBeFocused();
    await expect(event).toBeInViewport({ ratio: 1 });

    await page.getByRole('tab', { name: 'Table View' }).press('Enter');
    await page.getByRole('button', { name: 'Roll history', exact: true }).press('Enter');
    const summary = page.locator('.table-roll-journal summary');
    await expect(summary).toBeFocused();
    await page.keyboard.press('Tab');
    const undo = page.getByRole('button', { name: 'Undo last tabletop roll' });
    await expect(undo).toBeFocused();
    await expect(undo).toHaveAccessibleDescription(/Laptop rifle → P1 · \d+\. Marine \(6\/6\)/);
    await page.keyboard.press('Enter');
    await expect(summary).toBeFocused();
    await expect(page.locator('.table-roll-history-notice')).toHaveText('Tabletop roll undone.');
    await expect(page.locator('#rrModels')).toHaveValue('6');
    await expect(hits).toHaveValue('4');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(1024);
  });

  test('resumes a manual correction on a short laptop and saves only from the Save button', async ({ page, context }) => {
    await page.setViewportSize({ width: 1024, height: 600 });
    await page.goto('?v=scoreboard');
    await page.locator('[data-sb-load-army="p1"]').press('Enter');
    const marine = page.locator('[data-sb-roster="p1"] .sb-unit-row').filter({ has: page.getByText('Marine', { exact: true }) }).first();
    await marine.locator('[data-sb-deploy]').press('Enter');
    await marine.getByRole('button', { name: 'Resolve attack', exact: true }).press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Resolve attack in Live' });
    const button = (name) => dialog.getByRole('button', { name, exact: true });
    const hits = dialog.getByLabel('Hits rolled', { exact: true });
    const bypass = dialog.getByLabel('Hits that skip Armour', { exact: true });
    const armour = dialog.getByLabel('Armour saves passed', { exact: true });
    const save = button('Save correction');
    await button('Enter hits and saves manually').press('Enter');
    await hits.fill('4');
    await hits.press('Enter');
    await expect(bypass).toBeFocused();
    await expect(dialog).toBeVisible();
    await button('Apply result to Live').press('Enter');
    await expect(marine).toContainText('4/6');
    await page.getByRole('button', { name: 'Timeline', exact: true }).press('Enter');
    const correct = page.locator('.sb-timeline-list [data-sb-correct]');
    await correct.press('Enter');
    await button('Edit recorded dice').press('Enter');
    await expect(hits).toBeFocused();
    await hits.fill('2');
    await armour.fill('');
    await expect(save).toBeDisabled();
    await page.keyboard.press('Escape');
    await expect(correct).toBeFocused();
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await correct.press('Enter');
    await expect(hits).toBeFocused();
    await expect(hits).toHaveValue('2');
    await expect(armour).toHaveValue('');
    await expect(save).toBeDisabled();
    await expect(dialog.getByRole('status').filter({ hasText: 'armour saves passed' })).toContainText('Enter a whole number');
    const preview = dialog.locator('.live-manual-review .live-match-preview');
    expect((await preview.boundingBox()).x).toBeGreaterThan((await hits.boundingBox()).x);
    await expect(preview).toBeInViewport({ ratio: 1 });
    await expect(save).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Escape');
    await page.evaluate(() => {
      const journal = SCTMG_TABLE_ROLL_LOG;
      const [draft] = journal.read().liveCorrections;
      journal.save({ liveCorrections: [{ ...draft, manual: { ...draft.manual, armorSaved: null } }] });
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await correct.press('Enter');
    await expect(hits).toBeFocused();
    await expect(armour).toHaveValue('');
    await expect(save).toBeDisabled();
    await page.keyboard.press('Enter');
    await expect(bypass).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(armour).toBeFocused();
    await armour.fill('0');
    await page.keyboard.press('Enter');
    await expect(dialog.getByLabel('Evade saves passed', { exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(dialog.getByLabel('Damage per unsaved hit', { exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(save).toBeFocused();
    await expect(marine).toContainText('4/6');
    await page.keyboard.press('Enter');
    await expect(dialog).toBeHidden();
    await expect(correct).toBeFocused();
    await expect(marine).toContainText('5/6');
    await expect(page.locator('.sb-timeline-list')).toContainText('Corrected');
  });
});

test('resumes an offline tabletop roll and undoes the applied result after reopening', async ({ page, context }) => {
  await openArena(page, { a: 'marine', b: 'zergling', mode: 'shooting', dist: '10' });
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await page.getByRole('button', { name: 'Roll at the table', exact: true }).click();
  await page.getByLabel('Natural hits', { exact: true }).fill('4');
  await page.getByRole('spinbutton', { name: /^Surge roll/ }).fill('2');
  await page.getByRole('button', { name: 'Next: Armour' }).click();
  await page.getByLabel('Armour saves passed', { exact: true }).fill('1');

  await context.setOffline(true);
  await page.goto('?v=table');
  await page.getByRole('button', { name: /Resume tabletop roll/ }).click();
  await expect(page.getByLabel('Armour saves passed', { exact: true })).toHaveValue('1');
  await page.getByRole('button', { name: 'Review result' }).click();
  await page.getByRole('button', { name: 'Apply result', exact: true }).click();
  await page.getByRole('button', { name: 'Continue in Roll Helper' }).click();
  await page.reload();
  await expect(page.locator('#rrModels')).toHaveValue('9');
  await page.locator('.table-roll-journal summary').click();
  await expect(page.locator('.table-roll-journal')).toContainText('3 damage · 3 lost');
  await page.getByRole('button', { name: 'Undo last tabletop roll' }).click();
  await expect(page.locator('#guidedResultHeading')).toHaveText('Result preview');
  await expect(page.locator('.table-roll-journal')).toContainText('Undone');
});

test('keeps one saved result when an unfinished guided roll is opened in two tabs', async ({ page, context }) => {
  await openArena(page, { a: 'marine', b: 'zergling', mode: 'shooting', dist: '10' });
  await page.getByRole('button', { name: 'Roll at the table', exact: true }).click();
  await page.getByRole('button', { name: 'Enter zero for natural hits' }).click();
  await page.getByRole('button', { name: 'Review result' }).click();
  const otherTab = await context.newPage();
  await otherTab.goto('?v=table');
  await otherTab.getByRole('button', { name: /Resume tabletop roll/ }).click();
  for (const tab of [page, otherTab]) {
    await tab.getByRole('button', { name: 'Apply result', exact: true }).click();
    await expect(tab.getByRole('button', { name: 'Continue in Roll Helper' })).toBeVisible();
    await expect(tab.locator('.table-roll-journal summary')).toHaveText('Tabletop roll history (1)');
  }
});

test('previews a Live squad roll, rejects a stale preview, and undoes the recorded attack', async ({ page }) => {
  await page.goto('?v=scoreboard');
  await page.locator('[data-sb-load-army="p1"]').click();
  const marine = page.locator('.sb-unit-row').filter({ has: page.getByText('Marine', { exact: true }) }).first();
  await marine.locator('[data-sb-deploy]').click();
  await marine.getByRole('button', { name: 'Roll against squad' }).click();
  await expect(page.locator('#rrModels')).toHaveValue('6');
  await page.getByRole('textbox', { name: /^Weapon name/ }).fill('Test rifle');
  await page.getByLabel('Hits rolled').fill('4');

  const liveTab = page.locator('.app-view-tab[data-app-view="scoreboard"]');
  const tableTab = page.getByRole('tab', { name: 'Table View' });
  await liveTab.click();
  await marine.locator('[data-sb-casualty$="|-1"]').click();
  await tableTab.click();
  await page.getByRole('button', { name: 'Apply result to Live' }).click();
  await expect(page.locator('#rrRollNotice')).toContainText('Live squad changed');
  await page.getByRole('button', { name: 'Refresh Live squad' }).click();
  await expect(page.locator('#rrModels')).toHaveValue('5');
  await expect(page.getByLabel('Hits rolled')).toHaveValue('4');
  await page.getByRole('button', { name: 'Apply result to Live' }).click();
  await expect(page.getByRole('button', { name: 'Apply result to Live' })).toBeHidden();
  await liveTab.click();
  await expect(marine).toContainText('3/6');
  await expect(page.locator('.sb-timeline-list')).toContainText('Test rifle → Marine: 4 damage, 2 lost');

  await tableTab.click();
  await page.getByRole('textbox', { name: /^Weapon name/ }).fill('Follow-up rifle');
  await page.getByLabel('Hits rolled').fill('2');
  await page.getByRole('button', { name: 'Apply result to Live' }).click();

  await page.goto('?v=table');
  await page.locator('.table-roll-journal summary').click();
  await page.getByRole('button', { name: 'Undo last tabletop roll' }).click();
  await liveTab.click();
  await expect(marine).toContainText('3/6');
  await expect(page.locator('.sb-timeline-list').getByText(/Follow-up rifle → Marine/)).toHaveCount(0);
  await tableTab.click();
  await page.getByRole('button', { name: 'Undo last tabletop roll' }).click();
  await liveTab.click();
  await expect(marine).toContainText('5/6');
  await expect(page.locator('.sb-timeline-list').getByText(/Test rifle → Marine/)).toHaveCount(0);
});

test('checks the beginner dice drills and compares odds without changing the Arena setup on a phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 664 });
  await openArena(page, { a: 'marine', b: 'zergling', mode: 'shooting', dist: '10' });
  await page.getByRole('button', { name: 'Compare odds', exact: true }).click();
  const comparison = page.getByRole('dialog', { name: 'Compare opening attack odds' });
  await expect(comparison.locator('#openingComparisonResult')).toContainText('Defender in cover');
  await comparison.getByLabel('Change').selectOption('distance');
  await comparison.getByLabel('Distance (in.)').fill('24');
  await comparison.getByRole('button', { name: 'Compare', exact: true }).click();
  await expect(comparison.locator('#openingComparisonResult')).toContainText('Distance 24″');
  await expect(comparison.getByRole('row', { name: /Average damage/ }).getByRole('cell').nth(1)).toHaveText('0.00');
  await page.keyboard.press('Escape');
  await expect(page.locator('#lblCombatDist')).toHaveText('10"');

  await openArena(page, { a: 'siege_tank', b: 'stalker', mode: 'shooting', dist: '10' });
  await page.getByRole('button', { name: 'Compare odds', exact: true }).click();
  await comparison.getByLabel('Change').selectOption('siege');
  await comparison.getByRole('button', { name: 'Compare', exact: true }).click();
  await expect(comparison.getByRole('columnheader', { name: /Siege Mode/ })).toBeVisible();
  await comparison.getByRole('button', { name: /Close/ }).click();
  await expect(page.locator('#arenaOpeningWeapon option:checked')).toHaveText('Twin Cannon');

  await page.locator('#btnNewcomerTour').click();
  await page.locator('.beginner-start [data-gd-tab="practice"]').click();
  const drill = page.locator('.roll-drill');
  for (const { option, damage } of [{ option: 'surge', damage: '3' }, { option: 'cover', damage: '2' }]) {
    await drill.getByLabel('Exercise').selectOption(option);
    await drill.getByLabel('Natural hits').fill('4');
    await drill.getByLabel('Hits that skip Armour').fill('2');
    await drill.getByLabel('Armour saves passed').fill('1');
    if (option === 'cover') await drill.getByLabel('Evade saves passed').fill('1');
    await drill.getByLabel('Damage dealt').fill(damage);
    await drill.getByRole('button', { name: 'Check my roll' }).click();
    await expect(drill.getByRole('status')).toContainText(`${damage} damage dealt`);
  }
  await drill.getByLabel('Exercise').selectOption('shields');
  await drill.getByLabel('Natural hits').fill('4');
  await drill.getByLabel('Armour saves passed').fill('0');
  await drill.getByLabel('Hull damage after shields').fill('4');
  await drill.getByRole('button', { name: 'Check my roll' }).click();
  await expect(drill.getByRole('status')).toContainText('Check the hints');
  await drill.getByLabel('Hull damage after shields').fill('1');
  await drill.getByRole('button', { name: 'Check my roll' }).click();
  await expect(drill.getByRole('status')).toContainText('4 damage dealt, with 1 reaching the hull');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
