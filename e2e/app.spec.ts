import { expect, test, type Page } from '@playwright/test';
import { fileURLToPath } from 'node:url';

type XY = [number, number];

const strokes = (page: Page) => page.locator('.strokes path:not(.live)');
const labels = (page: Page) => page.locator('.label');
const tool = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

async function drag(page: Page, points: XY[]) {
  await page.mouse.move(...points[0]!);
  await page.mouse.down();
  for (const point of points.slice(1)) await page.mouse.move(...point, { steps: 8 });
  await page.mouse.up();
}

async function writeName(page: Page, at: XY, name: string) {
  await tool(page, '名前を書く');
  await page.mouse.click(...at);
  await page.getByRole('textbox', { name: '国の名前' }).fill(name);
  await page.getByRole('button', { name: 'できた' }).click();
}

/** 指やペンの動きを直接送る */
const pointer = (page: Page, type: string, id: number, [x, y]: XY, pointerType = 'touch') =>
  page.evaluate(
    ([type, id, x, y, pointerType]) => {
      document.querySelector('#map')!.dispatchEvent(
        new PointerEvent(type, {
          pointerId: id, clientX: x, clientY: y, pointerType, bubbles: true, button: 0,
        }),
      );
    },
    [type, id, x, y, pointerType] as const,
  );

const scaleOf = (page: Page) =>
  page.locator('.world').evaluate((g) => Number(/scale\((.+?)\)/.exec(g.getAttribute('transform')!)![1]));

test.beforeEach(async ({ page }) => {
  await page.goto('/');
});

test('線を引いて名前を書くと、開き直しても残る', async ({ page }) => {
  await drag(page, [[400, 300], [500, 350], [600, 300]]);
  await expect(strokes(page)).toHaveCount(1);
  await writeName(page, [450, 400], 'モンゴル');
  await expect(labels(page)).toHaveText(['モンゴル']);
  const before = await strokes(page).getAttribute('d');

  await page.reload();
  await expect(strokes(page)).toHaveAttribute('d', before!);
  await expect(labels(page)).toHaveText(['モンゴル']);
});

test('引いた線は、指の通った場所に出る', async ({ page }) => {
  await tool(page, 'ヨーロッパ');
  await tool(page, '線を引く');
  await drag(page, [[400, 300], [700, 300]]);
  const box = (await strokes(page).boundingBox())!;
  expect(Math.abs(box.x - 400)).toBeLessThan(4);
  expect(Math.abs(box.x + box.width - 700)).toBeLessThan(4);
  expect(Math.abs(box.y + box.height / 2 - 300)).toBeLessThan(4);
});

test('触れただけでは線にならない', async ({ page }) => {
  await page.mouse.click(500, 300);
  await expect(strokes(page)).toHaveCount(0);
  await expect(page.getByRole('button', { name: '元にもどす' })).toHaveAttribute('aria-disabled', 'true');
});

test('消しゴムは線の一部だけを消し、名前は残す', async ({ page }) => {
  await drag(page, [[400, 300], [700, 300]]);
  await writeName(page, [550, 300], '日本');
  await tool(page, '消しゴム');
  await drag(page, [[550, 250], [550, 350]]);
  await expect(strokes(page)).toHaveCount(2);
  await expect(labels(page)).toHaveCount(1);
  await tool(page, '元にもどす');
  await expect(strokes(page)).toHaveCount(1);
});

test('名前を直す・動かす・消す', async ({ page }) => {
  await writeName(page, [500, 300], 'にほん');
  await page.mouse.click(500, 300);
  await expect(page.getByRole('textbox', { name: '国の名前' })).toHaveValue('にほん');
  await page.getByRole('textbox', { name: '国の名前' }).fill('日本');
  await page.keyboard.press('Enter');
  await expect(labels(page)).toHaveText(['日本']);

  await drag(page, [[500, 300], [650, 400]]);
  const box = (await labels(page).boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - 650)).toBeLessThan(3);
  expect(Math.abs(box.y + box.height / 2 - 400)).toBeLessThan(3);

  await page.mouse.click(650, 400);
  await page.getByRole('button', { name: 'この名前を消す' }).click();
  await expect(labels(page)).toHaveCount(0);
  await tool(page, '元にもどす');
  await expect(labels(page)).toHaveText(['日本']);
});

test('空の名前とやめた名前は追加しない。空で直しても元のまま', async ({ page }) => {
  await writeName(page, [500, 300], '　 ');
  await expect(labels(page)).toHaveCount(0);
  await page.mouse.click(500, 300);
  await expect(page.getByRole('button', { name: 'この名前を消す' })).toBeHidden();
  await page.getByRole('textbox', { name: '国の名前' }).fill('日本');
  await page.keyboard.press('Escape');
  await expect(labels(page)).toHaveCount(0);
  await writeName(page, [500, 300], '日本');
  await writeName(page, [500, 300], '');
  await expect(labels(page)).toHaveText(['日本']);
});

test('名前は40文字まで。10文字ごとに改行する', async ({ page }) => {
  await writeName(page, [500, 300], 'あ'.repeat(41));
  await expect(page.locator('#name-dialog')).toBeVisible();
  await expect(page.locator('#name-count')).toHaveText('41 / 40文字');
  await page.getByRole('textbox', { name: '国の名前' }).fill('あ'.repeat(40));
  await page.getByRole('button', { name: 'できた' }).click();
  await expect(labels(page).locator('tspan')).toHaveText(Array(4).fill('あ'.repeat(10)));
});

test('もどす・やり直す・全部消す', async ({ page }) => {
  await drag(page, [[400, 300], [600, 300]]);
  await writeName(page, [500, 400], '日本');
  await tool(page, '元にもどす');
  await expect(labels(page)).toHaveCount(0);
  await tool(page, 'やり直す');
  await expect(labels(page)).toHaveCount(1);

  const dialog = page.locator('#clear-dialog');
  await tool(page, '全部消す');
  await dialog.getByRole('button', { name: 'やめる' }).click();
  await expect(labels(page)).toHaveCount(1);
  await tool(page, '全部消す');
  await dialog.getByRole('button', { name: '全部消す' }).click();
  await expect(labels(page)).toHaveCount(0);
  await expect(strokes(page)).toHaveCount(0);
  await tool(page, '元にもどす');
  await expect(labels(page)).toHaveCount(1);
  await expect(strokes(page)).toHaveCount(1);
});

test('2本指で拡大でき、描きかけの線は残らない', async ({ page }) => {
  const before = await scaleOf(page);
  await pointer(page, 'pointerdown', 11, [500, 300]);
  await pointer(page, 'pointermove', 11, [520, 300]);
  await pointer(page, 'pointerdown', 12, [600, 300]);
  await pointer(page, 'pointermove', 12, [680, 300]);
  expect(await scaleOf(page)).toBeCloseTo(before * 2, 3);
  await pointer(page, 'pointerup', 12, [680, 300]);
  await pointer(page, 'pointermove', 11, [560, 400]);
  await pointer(page, 'pointerup', 11, [560, 400]);
  await expect(page.locator('.strokes path')).toHaveCount(0);
  await expect(page.getByRole('button', { name: '元にもどす' })).toHaveAttribute('aria-disabled', 'true');
});

test('ペンで描いている間は、手のひらが触れても線が続く', async ({ page }) => {
  const before = await scaleOf(page);
  await pointer(page, 'pointerdown', 30, [700, 500]); // 手のひらが先に触れる
  await pointer(page, 'pointerdown', 21, [400, 300], 'pen');
  await pointer(page, 'pointermove', 21, [450, 300], 'pen');
  await pointer(page, 'pointerdown', 31, [600, 450]);
  await pointer(page, 'pointermove', 30, [720, 520]);
  await pointer(page, 'pointermove', 31, [620, 480]);
  await pointer(page, 'pointermove', 21, [500, 300], 'pen');
  await pointer(page, 'pointerup', 31, [620, 480]);
  await pointer(page, 'pointerup', 21, [500, 300], 'pen');
  await pointer(page, 'pointerup', 30, [720, 520]);
  await expect(strokes(page)).toHaveCount(1);
  expect((await strokes(page).boundingBox())!.width).toBeGreaterThan(95);
  expect(await scaleOf(page)).toBe(before);
});

test('指で名前を書く場所に触れても、開いた画面のボタンは押されない', async ({ page }) => {
  await tool(page, '名前を書く');
  for (const y of [200, 250, 300]) {
    await page.touchscreen.tap(500, y);
    await expect(page.locator('#name-dialog')).toBeVisible();
    await page.waitForTimeout(100);
    await expect(page.locator('#name-dialog')).toBeVisible();
    await expect(page.getByRole('textbox', { name: '国の名前' })).toBeFocused();
    await page.keyboard.press('Escape');
  }
});

test('ホイールで拡大しても、線の太さと文字の大きさは変わらない', async ({ page }) => {
  await writeName(page, [500, 300], '日本');
  const width = () =>
    page.locator('.strokes').evaluate((g) => Number(g.getAttribute('stroke-width'))).then(async (w) => w * (await scaleOf(page)));
  const text = (await labels(page).boundingBox())!;
  const before = [await width(), await scaleOf(page)];
  await page.mouse.move(500, 300);
  await page.mouse.wheel(0, -200);
  await expect.poll(() => scaleOf(page)).toBeGreaterThan(before[1]!);
  expect(await width()).toBeCloseTo(before[0]!);
  const after = (await labels(page).boundingBox())!;
  expect(after.width).toBeCloseTo(text.width, 0);
  expect(after.x).toBeCloseTo(text.x, 0);
});

test('地図を動かす。世界ボタンで元の広さにもどる', async ({ page }) => {
  const transform = () => page.locator('.world').getAttribute('transform');
  const whole = await transform();
  await tool(page, 'アジア');
  const asia = await transform();
  await tool(page, '地図を動かす');
  await drag(page, [[500, 400], [450, 380]]);
  expect(await transform()).not.toBe(asia);
  await tool(page, '世界');
  expect(await transform()).toBe(whole);
  await expect(strokes(page)).toHaveCount(0);
});

test('別のタブでかいた内容を反映し、消してしまわない', async ({ page, context }) => {
  const other = await context.newPage();
  await other.goto('/');
  await writeName(other, [500, 300], 'タイ');
  await expect(labels(page)).toHaveText(['タイ']);
  await writeName(page, [700, 400], '日本');
  await expect(labels(other)).toHaveText(['タイ', '日本']);
});

test('保存できないときは知らせ、描き続けられる', async ({ page }) => {
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await drag(page, [[400, 300], [600, 300]]);
  await expect(page.getByRole('status')).toContainText('できませんでした');
  await drag(page, [[400, 400], [600, 400]]);
  await expect(strokes(page)).toHaveCount(2);
});

test('保存データが壊れていたら知らせて、白紙で始める', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('border-line', '{broken'));
  await page.reload();
  await expect(page.getByRole('status')).toContainText('前の地図を開けませんでした');
  await drag(page, [[400, 300], [600, 300]]);
  await page.reload();
  await expect(strokes(page)).toHaveCount(1);
  expect(await page.evaluate(() => Object.values(localStorage))).toContain('{broken');
});

test('地図だけを1ページに印刷する', async ({ page }) => {
  await writeName(page, [500, 300], '日本');
  const pdf = (await page.pdf({ preferCSSPageSize: true, printBackground: true })).toString('latin1');
  expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
  const [, width, height] = /\/MediaBox\s*\[0 0 ([\d.]+) ([\d.]+)/.exec(pdf)!;
  expect(Number(width)).toBeGreaterThan(Number(height));
  await page.emulateMedia({ media: 'print' });
  await expect(page.getByRole('button', { name: '線を引く' })).toBeHidden();
  await expect(labels(page)).toBeVisible();
});

test('ボタンは48px以上', async ({ page }) => {
  for (const button of await page.locator('.bar button').all()) {
    const box = (await button.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(48);
    expect(box.height).toBeGreaterThanOrEqual(48);
  }
});

test('3年生までに習う漢字以外には、ふりがながある', async ({ page }) => {
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new Error('full');
    };
  });
  await drag(page, [[400, 300], [600, 300]]);
  const plain = await page.evaluate(() => {
    const body = document.body.cloneNode(true) as HTMLElement;
    body.querySelectorAll('ruby, script, style').forEach((e) => e.remove());
    return body.textContent!;
  });
  // 画面で使っている漢字のうち、1〜3年生で習うもの
  const learned = '世界白地図線引消名前書動元直北南全部国文字本当新開始色赤茶緑青黒定目同今';
  const unknown = [...new Set(plain.match(/\p{Script=Han}/gu))].filter((c) => !learned.includes(c));
  expect(unknown).toEqual([]);
  await expect(page.locator('rt')).toHaveText(['ほぞん', 'ほぞん', 'せっ', 'いん', 'さつ', 'せっ', 'ほぞん', 'ほぞん', 'ほぞん']);
});

test('外部と通信せず、ファイルを直接開いても動く', async ({ page }) => {
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.goto(new URL('../dist/index.html', import.meta.url).href);
  await drag(page, [[400, 300], [600, 300]]);
  await expect(strokes(page)).toHaveCount(1);
  expect(requests.filter((url) => /^https?:/.test(url))).toEqual([]);
  expect(fileURLToPath(page.url())).toContain('index.html');
});

for (const [screen, width, height] of [
  ['横長', 1600, 600],
  ['ふつう', 1180, 820],
  ['縦長', 820, 1180],
] as const) {
  for (const region of ['世界', 'アジア']) {
    test(`${screen}の画面で${region}を印刷すると、地図が余白の内側いっぱいに入る`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await tool(page, region);
      await writeName(page, [width / 2, height / 2], '名前');
      const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
      expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);

      // A4横から10mmずつ余白を除いた 277mm × 190mm と同じ大きさで確かめる
      await page.emulateMedia({ media: 'print' });
      await page.setViewportSize({ width: 1047, height: 718 });
      const paper = (await page.locator('#map').boundingBox())!;
      expect(paper.x).toBeCloseTo(0, 0);
      expect(paper.width).toBeGreaterThan(1040);
      expect(paper.height).toBeLessThanOrEqual(718);
      if (region === 'アジア') expect(paper.height).toBeGreaterThan(709);
      const sea = (await page.locator('.sea').boundingBox())!;
      expect(sea.x).toBeLessThanOrEqual(paper.x + 1);
      expect(sea.x + sea.width).toBeGreaterThanOrEqual(paper.x + paper.width - 1);
      expect(sea.y).toBeLessThanOrEqual(paper.y + 1);
      expect(sea.y + sea.height).toBeGreaterThanOrEqual(paper.y + paper.height - 1);
      const label = (await labels(page).boundingBox())!;
      expect(label.x).toBeGreaterThan(paper.x);
      expect(label.x + label.width).toBeLessThan(paper.x + paper.width);
    });
  }
}

test('地図の外側には、線も名前も書けない', async ({ page }) => {
  await page.setViewportSize({ width: 1600, height: 600 });
  await tool(page, '世界');
  const sea = (await page.locator('.sea').boundingBox())!;
  expect(sea.x).toBeGreaterThan(200);
  await drag(page, [[20, 200], [150, 400]]);
  await expect(strokes(page)).toHaveCount(0);
  await tool(page, '名前を書く');
  await page.mouse.click(1580, 300);
  await expect(page.locator('#name-dialog')).toBeHidden();
  await tool(page, '線を引く');
  await drag(page, [[sea.x + 100, 300], [sea.x - 100, 300], [sea.x - 100, 350], [sea.x + 100, 350]]);
  const line = (await strokes(page).boundingBox())!;
  expect(Math.abs(line.x - sea.x)).toBeLessThan(3);
  expect(Math.abs(line.width - 100)).toBeLessThan(5);
  expect(line.height).toBeLessThan(4); // 線の太さ3pxの分
});

test('消した場所をもう一度こすっても、もどす回数は増えない', async ({ page }) => {
  await drag(page, [[400, 300], [700, 330]]);
  await tool(page, '消しゴム');
  for (let i = 0; i < 6; i++) await page.mouse.click(553, 315);
  await expect(strokes(page)).toHaveCount(2);
  await tool(page, '元にもどす');
  await expect(strokes(page)).toHaveCount(1);
});

const storeElsewhere = (page: Page, text: string) =>
  page.evaluate((text) => {
    localStorage.setItem('border-line', JSON.stringify({
      version: 1, strokes: [], labels: [{ id: 'other', x: 700, y: 400, text }],
    }));
  }, text);

test('「戻る」で表示された古い画面は、最新の内容に合わせる', async ({ page }) => {
  await drag(page, [[400, 300], [600, 300]]);
  await storeElsewhere(page, 'タイ');
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await expect(labels(page)).toHaveText(['タイ']);
  await expect(strokes(page)).toHaveCount(0);
});

test('画面にもどっても、変わっていなければ「元にもどす」は残る', async ({ page }) => {
  await drag(page, [[400, 300], [600, 300]]);
  await page.evaluate(() => dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
  await tool(page, '元にもどす');
  await expect(strokes(page)).toHaveCount(0);
});

test('保存できていない内容は、別のタブの保存で消えない', async ({ page, context }) => {
  const other = await context.newPage();
  await other.goto('/');
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
  });
  await drag(page, [[400, 300], [600, 300]]);
  await writeName(other, [500, 400], 'タイ');
  await expect(page.getByRole('status')).toContainText('別べつの画面で地図が変かわりました');
  await expect(strokes(page)).toHaveCount(1);
  await expect(labels(page)).toHaveCount(0);
});

test('入力中に別のタブで消された名前も、「できた」で登録される', async ({ page, context }) => {
  await writeName(page, [500, 300], 'にほん');
  const other = await context.newPage();
  await other.goto('/');
  await page.mouse.click(500, 300);
  await tool(other, '全部消す');
  await other.locator('#clear-dialog').getByRole('button', { name: '全部消す' }).click();
  await expect(labels(page)).toHaveCount(0);
  await page.getByRole('textbox', { name: '国の名前' }).fill('日本');
  await page.getByRole('button', { name: 'できた' }).click();
  await expect(labels(page)).toHaveText(['日本']);
});

const breakSaving = (page: Page) =>
  page.evaluate(() => {
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    Object.assign(window, { restoreSaving: () => (Storage.prototype.setItem = original) });
  });
const returnToPage = (page: Page) =>
  page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));

test('保存に失敗した後に画面へもどっても、消えるという警告が残る', async ({ page }) => {
  await drag(page, [[400, 200], [600, 200]]);
  await breakSaving(page);
  await drag(page, [[400, 300], [600, 300]]);
  await returnToPage(page);
  await expect(page.getByRole('status')).toContainText('できませんでした');
  await expect(page.getByRole('status')).toContainText('消えます');
  await expect(strokes(page)).toHaveCount(2);
});

test('保存できなかった画面が後から上書きしても、別のタブの地図は「元にもどす」で取りもどせる', async ({ page, context }) => {
  const other = await context.newPage();
  await other.goto('/');
  await breakSaving(page);
  await drag(page, [[400, 200], [600, 200]]);
  for (const y of [250, 300, 350]) await drag(other, [[400, y], [600, y]]);
  await expect(page.getByRole('status')).toContainText('消えます');
  await page.evaluate(() => (window as unknown as { restoreSaving(): void }).restoreSaving());
  await drag(page, [[400, 220], [600, 220]]);
  await expect(strokes(other)).toHaveCount(2);
  const backups = await page.evaluate(() =>
    Object.entries(localStorage).filter(([k]) => k !== 'border-line').map(([, v]) => JSON.parse(v).strokes.length));
  expect(backups).toEqual([3]);
  await tool(other, '元にもどす');
  await expect(strokes(other)).toHaveCount(3);
});

for (const [how, spoil] of [
  ['消えて', () => localStorage.removeItem('border-line')],
  ['壊れて', () => localStorage.setItem('border-line', '{broken')],
] as const) {
  test(`開いている間に保存データが${how}も、画面の地図を保存し直す`, async ({ page }) => {
    await drag(page, [[400, 300], [600, 300]]);
    await page.evaluate(spoil);
    await returnToPage(page);
    await page.reload();
    await expect(strokes(page)).toHaveCount(1);
  });
}

test('大きな保存データが壊れていても、また保存できる', async ({ page }) => {
  await page.evaluate(() => localStorage.setItem('border-line', '{' + 'x'.repeat(3e6)));
  await page.reload();
  await drag(page, [[400, 300], [600, 300]]);
  await page.reload();
  await expect(strokes(page)).toHaveCount(1);
});

test('ボタンの上で2本指を広げても、ページは拡大されない', async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL, viewport: { width: 1180, height: 820 }, isMobile: true, hasTouch: true,
  });
  const page = await context.newPage();
  await page.goto('/');
  const cdp = await context.newCDPSession(page);
  for (const [x, y] of [[300, 32], [300, 788], [680, 788]] as XY[]) {
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', gap = 0) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: gap ? [{ x: x - gap, y, id: 1 }, { x: x + gap, y, id: 2 }] : [],
      });
    await touch('touchStart', 20);
    for (let gap = 30; gap <= 150; gap += 10) await touch('touchMove', gap);
    await touch('touchEnd');
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => visualViewport!.scale)).toBe(1);
  }
  await context.close();
});

test('開いている別のタブがあるとき、保存データが消えても書きもどす', async ({ page, context }) => {
  await drag(page, [[400, 300], [600, 300]]);
  const other = await context.newPage();
  await other.goto('/');
  await other.evaluate(() => localStorage.setItem('border-line', '{broken'));
  await other.reload(); // 壊れたデータを片づけて白紙で始まる
  await expect(strokes(other)).toHaveCount(1); // 残っていたタブの地図がもどる
  await expect(strokes(page)).toHaveCount(1);
});

for (const [when, touchAt, liftAt] of [
  ['描いている途中に触れて離れた', 1, 2],
  ['描いている途中に触れ、ペンより後に離れた', 1, 4],
  ['ペンより先に触れ、途中で離れた', 0, 2],
  ['ペンより先に触れ、ペンより後に離れた', 0, 4],
] as const) {
  test(`手のひらがボタンに${when}とき、線は消えずボタンも動かない`, async ({ page, context }) => {
    const transform = () => page.locator('.world').getAttribute('transform');
    const before = await transform();
    const cdp = await context.newCDPSession(page);
    const box = (await page.getByRole('button', { name: 'アジア' }).boundingBox())!;
    const palm = { x: box.x + 20, y: box.y + 20, id: 5 };
    const pen = (type: 'mousePressed' | 'mouseMoved' | 'mouseReleased', x: number, y = 600) =>
      cdp.send('Input.dispatchMouseEvent', {
        type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1, pointerType: 'pen',
      });
    const steps = [
      () => pen('mousePressed', 400),
      () => pen('mouseMoved', 500),
      () => pen('mouseMoved', 600),
      () => pen('mouseReleased', 600),
    ];
    for (let i = 0; i <= steps.length; i++) {
      if (i === touchAt) await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [palm] });
      if (i === liftAt) await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await steps[i]?.();
    }
    await expect(strokes(page)).toHaveCount(1);
    await page.waitForTimeout(100);
    expect(await transform()).toBe(before);
    const line = (await strokes(page).boundingBox())!;
    expect(line.width).toBeGreaterThan(195);

    // 描き終わった後は、ペンでも指でもボタンを使える
    await pen('mousePressed', palm.x, palm.y);
    await pen('mouseReleased', palm.x, palm.y);
    await expect.poll(transform).not.toBe(before);
    await page.getByRole('button', { name: '世界', exact: true }).tap();
    await expect.poll(transform).toBe(before);
  });
}

test('線を引いた後に、キーボードでもボタンを押せる', async ({ page }) => {
  await page.getByRole('button', { name: '線を引く' }).tap();
  await pointer(page, 'pointerdown', 21, [400, 300], 'pen');
  await pointer(page, 'pointermove', 21, [500, 300], 'pen');
  await pointer(page, 'pointerup', 21, [500, 300], 'pen');
  await expect(strokes(page)).toHaveCount(1);
  await page.getByRole('button', { name: '元にもどす' }).focus();
  await page.keyboard.press('Enter');
  await expect(strokes(page)).toHaveCount(0);
});

const color = (page: Page, name: string) =>
  page.locator('#color-dialog').getByRole('button', { name, exact: true }).click();

test('線の色を変えると、次に引く線だけがその色になり、開き直しても残る', async ({ page }) => {
  await drag(page, [[400, 250], [600, 250]]);
  await tool(page, '線の色');
  await color(page, '青');
  await expect(page.locator('#color-dialog')).toBeHidden();
  await page.mouse.move(400, 350);
  await page.mouse.down();
  await page.mouse.move(600, 350, { steps: 8 });
  await expect(page.locator('.strokes .live')).toHaveCSS('stroke', 'rgb(31, 79, 209)');
  await page.mouse.up();
  const check = async () => {
    await expect(strokes(page).nth(0)).toHaveCSS('stroke', 'rgb(200, 16, 46)');
    await expect(strokes(page).nth(1)).toHaveCSS('stroke', 'rgb(31, 79, 209)');
  };
  await check();
  await page.reload();
  await check();
  // 最後に引いた線の色から続けられる
  await drag(page, [[400, 450], [600, 450]]);
  await expect(strokes(page).nth(2)).toHaveCSS('stroke', 'rgb(31, 79, 209)');
});

test('「ほかの色」で自由に色を作れる', async ({ page }) => {
  await tool(page, '線の色');
  await page.getByLabel('ほかの色').fill('#12ab34');
  await page.locator('#color-dialog').getByRole('button', { name: 'とじる' }).click();
  await drag(page, [[400, 300], [700, 300]]);
  await expect(strokes(page)).toHaveCSS('stroke', 'rgb(18, 171, 52)');
  await tool(page, '消しゴム');
  await drag(page, [[550, 250], [550, 350]]);
  await expect(strokes(page)).toHaveCount(2);
  for (const i of [0, 1]) await expect(strokes(page).nth(i)).toHaveCSS('stroke', 'rgb(18, 171, 52)');
});

test('色を決めると線を引く道具にもどり、変えずにとじると道具はそのまま', async ({ page }) => {
  const line = page.getByRole('button', { name: '線を引く' });
  await tool(page, '消しゴム');
  await tool(page, '線の色');
  await expect(page.getByRole('button', { name: '赤', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#color-dialog').getByRole('button', { name: 'とじる' }).click();
  await expect(line).toHaveAttribute('aria-pressed', 'false');
  await tool(page, '線の色');
  await color(page, '緑');
  await expect(line).toHaveAttribute('aria-pressed', 'true');
});

test('色の情報がない前の版の地図は、赤い線で開く', async ({ page }) => {
  await page.evaluate(() =>
    localStorage.setItem(
      'border-line',
      JSON.stringify({ version: 1, strokes: [{ id: 'a', points: [[500, 400], [900, 400]] }], labels: [] }),
    ),
  );
  await page.reload();
  await expect(strokes(page)).toHaveCSS('stroke', 'rgb(200, 16, 46)');
  await expect(page.locator('#notice')).toBeHidden();
});

const joint = (page: Page) => page.getByRole('switch', { name: '線のつなぎ目をなめらかにする' });
const closeSettings = (page: Page) =>
  page.locator('#settings-dialog').getByRole('button', { name: 'とじる' }).click();

test('線を継ぎ足すと1本につながり、「元にもどす」で継ぎ足す前にもどる', async ({ page }) => {
  await drag(page, [[300, 300], [500, 300]]);
  const before = await strokes(page).getAttribute('d');
  await drag(page, [[506, 306], [700, 330]]);
  await expect(strokes(page)).toHaveCount(1);
  const box = (await strokes(page).boundingBox())!;
  expect(Math.abs(box.x - 300)).toBeLessThan(4);
  expect(Math.abs(box.x + box.width - 700)).toBeLessThan(4);
  await page.getByRole('button', { name: '元にもどす' }).click();
  await expect(strokes(page)).toHaveAttribute('d', before!);
  await page.getByRole('button', { name: 'やり直す' }).click();
  await page.reload();
  await expect(strokes(page)).toHaveCount(1);
});

test('設定でオフにすると継ぎ足してもつながらず、開き直しても、別のタブでもオフのまま', async ({ page, context }) => {
  const other = await context.newPage();
  await other.goto('/');
  await page.bringToFront();
  await page.locator('#settings').click();
  await expect(joint(page)).toBeChecked();
  await page.getByText('線のつなぎ目をなめらかにする').click();
  await expect(joint(page)).not.toBeChecked();
  await closeSettings(page);
  await drag(page, [[300, 300], [500, 300]]);
  await drag(page, [[506, 306], [700, 330]]);
  await expect(strokes(page)).toHaveCount(2);

  await page.reload();
  await page.locator('#settings').click();
  await expect(joint(page)).not.toBeChecked();
  await other.locator('#settings').click();
  await expect(joint(other)).not.toBeChecked();
  await joint(page).press('Space');
  await expect(joint(page)).toBeChecked();
  await closeSettings(page);
  await drag(page, [[706, 334], [800, 400]]);
  await expect(strokes(page)).toHaveCount(2);
});

const savedDialog = (page: Page) => page.locator('#saved-dialog');
const openSaved = (page: Page) => page.getByRole('button', { name: '保存・開く' }).click();
const savedItem = (page: Page, name: string) => page.locator('#saved-list li').filter({ hasText: name });

async function saveAs(page: Page, name: string) {
  await openSaved(page);
  await page.getByLabel('地図の名前').fill(name);
  await page.getByRole('button', { name: '今の地図を保存する' }).click();
  await expect(savedItem(page, name)).toBeVisible();
}

test('地図をいくつも保存し、好きなときに開ける。開く前の地図にももどせる', async ({ page }) => {
  await writeName(page, [500, 300], '日本');
  await saveAs(page, '一回目');
  await savedDialog(page).getByRole('button', { name: 'とじる' }).click();
  await writeName(page, [600, 400], 'モンゴル');
  await saveAs(page, '二回目');
  await expect(page.locator('#saved-list li')).toHaveCount(2);

  await page.reload();
  await openSaved(page);
  // どちらも保存してあるので、確認なしで開く
  await savedItem(page, '一回目').getByRole('button', { name: '開く' }).click();
  await expect(savedDialog(page)).toBeHidden();
  await expect(labels(page)).toHaveText(['日本']);
  await page.getByRole('button', { name: '元にもどす' }).click();
  await expect(labels(page)).toHaveText(['日本', 'モンゴル']);
  await page.getByRole('button', { name: 'やり直す' }).click();
  await page.reload();
  await expect(labels(page)).toHaveText(['日本']);
});

test('保存していない地図があるときは、開く前に確かめる', async ({ page }) => {
  const ask = page.locator('#ask-dialog');
  const open = () => savedItem(page, '一回目').getByRole('button', { name: '開く' }).click();
  await writeName(page, [500, 300], '日本');
  await saveAs(page, '一回目');
  await savedDialog(page).getByRole('button', { name: 'とじる' }).click();
  await writeName(page, [600, 400], 'モンゴル');
  await openSaved(page);

  await open();
  await ask.getByRole('button', { name: 'やめる' }).click();
  await expect(labels(page)).toHaveCount(2);
  await open();
  await page.keyboard.press('Escape');
  await expect(ask).toBeHidden();
  await expect(labels(page)).toHaveCount(2);

  await open();
  await ask.getByRole('button', { name: '保存してから開く' }).click();
  await expect(labels(page)).toHaveText(['日本']);
  await openSaved(page);
  await expect(page.locator('#saved-list li')).toHaveCount(2);
  await expect(savedItem(page, '地図1')).toBeVisible();
});

test('保存した地図は、確かめてから消す。「全部消す」では消えない', async ({ page }) => {
  await drag(page, [[400, 300], [600, 300]]);
  await saveAs(page, '一回目');
  await savedDialog(page).getByRole('button', { name: 'とじる' }).click();
  await tool(page, '全部消す');
  await page.locator('#clear-dialog').getByRole('button', { name: '全部消す' }).click();
  await openSaved(page);
  await expect(page.getByRole('button', { name: '今の地図を保存する' })).toHaveAttribute('aria-disabled', 'true');
  const remove = savedItem(page, '一回目').getByRole('button', { name: '消す' });
  await remove.click();
  await page.locator('#ask-dialog').getByRole('button', { name: 'やめる' }).click();
  await expect(page.locator('#saved-list li')).toHaveCount(1);
  await remove.click();
  await page.locator('#ask-dialog').getByRole('button', { name: '消す' }).click();
  await expect(page.locator('#saved-list li')).toHaveCount(0);
});

test('地図を保存できないときは、その場で知らせる', async ({ page }) => {
  await drag(page, [[400, 300], [600, 300]]);
  await page.evaluate(() => {
    Storage.prototype.setItem = () => {
      throw new Error('full');
    };
  });
  await openSaved(page);
  await page.getByRole('button', { name: '今の地図を保存する' }).click();
  await expect(savedDialog(page).getByRole('status')).toContainText('できませんでした');
  await expect(page.locator('#saved-list li')).toHaveCount(0);
});

/** 保存した地図が count 枚以上ある間は、空きがなくて何も書けない状態にする */
const fillWhileSaved = (page: Page, count: number) =>
  page.evaluate((count) => {
    const setItem = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      const saved = Object.keys(localStorage).filter((k) => k.startsWith('border-line-saved-'));
      if (saved.length >= count) throw new Error('full');
      setItem.call(this, key, value);
    };
  }, count);

test('保存した地図を消して空きができたら、保存できていなかった今の地図を保存し直す', async ({ page }) => {
  await writeName(page, [500, 300], '日本');
  await saveAs(page, '一回目');
  await savedDialog(page).getByRole('button', { name: 'とじる' }).click();
  await fillWhileSaved(page, 1);
  await writeName(page, [600, 400], 'モンゴル');
  await expect(page.locator('#notice')).toBeVisible();

  await openSaved(page);
  await savedItem(page, '一回目').getByRole('button', { name: '消す' }).click();
  await page.locator('#ask-dialog').getByRole('button', { name: '消す' }).click();
  await expect(page.locator('#notice')).toBeHidden();
  await page.reload();
  await expect(labels(page)).toHaveText(['日本', 'モンゴル']);
});

test('長い一覧の下で「保存してから開く」に失敗しても、知らせが見える', async ({ page }) => {
  await writeName(page, [500, 300], '日本');
  await saveAs(page, '一回目');
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith('border-line-saved-'))!;
    const map = JSON.parse(localStorage.getItem(key)!);
    for (let i = 0; i < 12; i++) {
      localStorage.setItem(`border-line-saved-${i}`, JSON.stringify({ ...map, name: `多い${i}`, savedAt: i }));
    }
  });
  await savedDialog(page).getByRole('button', { name: 'とじる' }).click();
  await writeName(page, [600, 400], 'モンゴル');
  await fillWhileSaved(page, 1);
  await openSaved(page);
  await savedItem(page, '多い0').getByRole('button', { name: '開く' }).click();
  await page.locator('#ask-dialog').getByRole('button', { name: '保存してから開く' }).click();
  const status = savedDialog(page).getByRole('status');
  await expect(status).toContainText('できませんでした');
  await expect(status).toBeInViewport();
  await expect(labels(page)).toHaveCount(2);
});

/** 本物のタッチとして、指を from に置いて to で離す */
async function touch(page: Page, from: XY, to: XY) {
  const client = await page.context().newCDPSession(page);
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', points: XY[]) =>
    client.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y]) => ({ x, y })) });
  await send('touchStart', [from]);
  for (let i = 1; i <= 4; i++) {
    await send('touchMove', [[from[0] + ((to[0] - from[0]) * i) / 4, from[1] + ((to[1] - from[1]) * i) / 4]]);
  }
  await send('touchEnd', []);
  await client.detach();
}

test('タップした指が少しずれても、名前を書く画面が、触れた場所で開く', async ({ page }) => {
  await tool(page, '名前を書く');
  for (const shift of [5, 9, 20]) {
    await touch(page, [500, 300], [500 + shift, 300 + shift / 2]);
    await expect(page.locator('#name-dialog')).toBeVisible();
    await page.keyboard.press('Escape');
  }
  await touch(page, [500, 300], [509, 304]);
  await page.getByRole('textbox', { name: '国の名前' }).fill('日本');
  await page.getByRole('button', { name: 'できた' }).click();
  const box = (await labels(page).boundingBox())!;
  expect(Math.abs(box.x + box.width / 2 - 500)).toBeLessThan(3);

  // 大きくなぞったときは、タップとみなさない
  await touch(page, [300, 400], [500, 450]);
  await expect(page.locator('#name-dialog')).toBeHidden();
});

test('書いた名前をタップした指が少しずれても、動かさずに直す画面を開く', async ({ page }) => {
  await writeName(page, [500, 300], '日本');
  const before = await labels(page).getAttribute('transform');
  await touch(page, [500, 300], [508, 304]);
  await expect(page.getByRole('textbox', { name: '国の名前' })).toHaveValue('日本');
  await page.keyboard.press('Escape');
  await expect(labels(page)).toHaveAttribute('transform', before!);
  await touch(page, [500, 300], [560, 340]);
  await expect(page.locator('#name-dialog')).toBeHidden();
  expect(await labels(page).getAttribute('transform')).not.toBe(before);
});

test('指を離した知らせが届かないことがあっても、次のタップで名前を書ける', async ({ page }) => {
  await tool(page, '名前を書く');
  await pointer(page, 'pointerdown', 99, [300, 300]);
  await touch(page, [500, 300], [500, 300]);
  await expect(page.locator('#name-dialog')).toBeVisible();
});

for (const [screen, width, height, minWidth, minHeight] of [
  ['小さいスマートフォンの縦', 320, 568, 320, 280],
  ['スマートフォンの縦', 390, 664, 390, 380],
  ['スマートフォンの横', 750, 342, 420, 340],
  ['小さいスマートフォンの横', 568, 320, 340, 318],
  ['高さがとても低いスマートフォンの横', 740, 280, 420, 278],
] as const) {
  test.describe(screen, () => {
    test.use({ viewport: { width, height }, isMobile: true });

    // 最初に表示される前に送ったタッチは、ずれた位置に届く
    test.beforeEach(({ page }) =>
      page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))),
    );

    test('地図が広く見え、どのボタンにも48px以上の大きさで届く', async ({ page }) => {
      const map = (await page.locator('#map').boundingBox())!;
      expect(map.width).toBeGreaterThanOrEqual(minWidth);
      expect(map.height).toBeGreaterThanOrEqual(minHeight);
      for (const button of await page.locator('.bar button').all()) {
        await button.scrollIntoViewIfNeeded();
        await expect(button).toBeInViewport({ ratio: 0.99 });
        const box = (await button.boundingBox())!;
        expect(box.width).toBeGreaterThanOrEqual(48);
        expect(box.height).toBeGreaterThanOrEqual(48);
        // 文字がボタンからはみ出さない
        expect(await button.evaluate((b) => b.scrollWidth <= b.clientWidth)).toBe(true);
      }
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    });

    test('どの画面も、はみ出さずに最後まで見られる', async ({ page }) => {
      await writeName(page, [mapX(width), height / 2], '日本');
      await saveAs(page, 'あ'.repeat(20));
      for (const id of ['saved', 'name', 'color', 'settings', 'clear', 'ask']) {
        const box = await page.locator(`#${id}-dialog`).evaluate((d: HTMLDialogElement) => {
          if (!d.open) d.showModal();
          const { left, right, top, bottom } = d.getBoundingClientRect();
          const fits = left >= 0 && right <= innerWidth && top >= 0 && bottom <= innerHeight;
          const result = { fits, sideways: d.scrollWidth > d.clientWidth };
          if (d.id !== 'saved-dialog') d.close();
          return result;
        });
        expect(box, id).toEqual({ fits: true, sideways: false });
      }
      const name = (await page.locator('#saved-list strong').boundingBox())!;
      expect(name.width).toBeGreaterThan(90);
    });

    test('長いお知らせが出ても、「とじる」の文字が1行で読める', async ({ page }) => {
      await page.evaluate(() => {
        Storage.prototype.setItem = () => {
          throw new DOMException('full', 'QuotaExceededError');
        };
      });
      const x = mapX(width);
      await touch(page, [x - 60, height / 2], [x + 60, height / 2 + 20]);
      const close = page.locator('#notice button');
      await expect(close).toBeVisible();
      await close.scrollIntoViewIfNeeded();
      await expect(close).toBeInViewport({ ratio: 0.99 });
      const lines = await close.evaluate((b) => {
        const range = document.createRange();
        range.selectNodeContents(b);
        return new Set([...range.getClientRects()].map((r) => Math.round(r.top))).size;
      });
      expect(lines).toBe(1);
      await close.tap();
      await expect(page.locator('#notice')).toBeHidden();
    });

    test('指で線を引き、名前を書き、1ページに印刷できる', async ({ page }) => {
      const x = mapX(width);
      await touch(page, [x - 60, height / 2], [x + 60, height / 2 + 20]);
      await expect(strokes(page)).toHaveCount(1);
      await page.getByRole('button', { name: '名前を書く' }).tap();
      await page.touchscreen.tap(x, height / 2 - 30);
      await page.getByRole('textbox', { name: '国の名前' }).fill('日本');
      await page.getByRole('button', { name: 'できた' }).tap();
      await expect(labels(page)).toHaveText(['日本']);
      const pdf = (await page.pdf({ preferCSSPageSize: true })).toString('latin1');
      expect(pdf.match(/\/Type\s*\/Page\b/g)).toHaveLength(1);
    });
  });
}

/** 地図の中にある横の位置。横向きではボタンが左右に分かれる */
function mapX(width: number) {
  return width / 2 - (width > 500 ? 10 : 0);
}

test('タブレットとパソコンでは、ボタンを上下に並べる', async ({ page }) => {
  for (const [width, height] of [[1180, 820], [820, 1180], [1366, 600]] as const) {
    await page.setViewportSize({ width, height });
    const box = (await page.locator('#map').boundingBox())!;
    expect([box.x, box.width]).toEqual([0, width]);
    await expect(page.getByRole('button', { name: '地図を動かす' })).toHaveCSS('flex-direction', 'row');
  }
});

test.describe('パソコンの細いウィンドウ', () => {
  test.use({ viewport: { width: 560, height: 700 }, hasTouch: false });

  test('マウスでは横に動かせないので、地域のボタンを折り返してすべて見せる', async ({ page }) => {
    for (const width of [700, 560, 400]) {
      await page.setViewportSize({ width, height: 700 });
      const row = (await page.locator('#places .group').first().boundingBox())!;
      for (const button of await page.locator('[data-region]').all()) {
        const box = (await button.boundingBox())!;
        expect(box.x).toBeGreaterThanOrEqual(row.x);
        expect(box.x + box.width).toBeLessThanOrEqual(Math.min(width, row.x + row.width));
      }
      expect((await page.locator('#map').boundingBox())!.height).toBeGreaterThan(350);
    }
  });
});
