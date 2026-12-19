// End-to-end browser test: iPhone + iPad + desktop play a full game together through the real UI.
//
//   npm run build && npm start          (in one terminal)
//   npm run test:e2e                    (in another)
//
// Env: E2E_URL (default http://localhost:3001), E2E_SCREENSHOTS=0 to skip screenshots.
// Requires the `playwright` package and a Chromium build (npx playwright install chromium).
import { mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let pw;
try {
  pw = require('playwright');
} catch {
  console.error('Playwright not found. Install with: npm i -D playwright && npx playwright install chromium');
  process.exit(1);
}
const { chromium, devices } = pw;

const BASE = process.env.E2E_URL ?? 'http://localhost:3001';
const SHOTS = process.env.E2E_SCREENSHOTS !== '0';
const shotDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'screenshots');
const T = 15_000;

const results = [];
const errors = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ` — ${detail}` : ''}`);
};

const browser = await chromium.launch(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {});
if (SHOTS) await mkdir(shotDir, { recursive: true });

async function client(name, device) {
  const { defaultBrowserType: _ignored, ...opts } = device;
  const ctx = await browser.newContext({ ...opts, locale: 'zh-TW' });
  const page = await ctx.newPage();
  page.setDefaultTimeout(T);
  live.push({ name, page });
  page.on('pageerror', (e) => errors.push(`${name} pageerror: ${e.message}`));
  page.on('console', (m) => {
    if (m.type() === 'error' && !/favicon|apple-touch-icon/.test(m.text())) errors.push(`${name} console: ${m.text()}`);
  });
  return { name, ctx, page };
}

async function shot(c, file) {
  if (!SHOTS) return;
  await c.page.waitForTimeout(350); // let animations settle
  await c.page.screenshot({ path: path.join(shotDir, `${file}.png`) });
}

/** No element may stick out horizontally (no sideways scrolling on phones). */
async function noOverflow(c, where) {
  const res = await c.page.evaluate(() => {
    const w = window.innerWidth;
    const bad = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      const style = getComputedStyle(el);
      if (style.position === 'fixed' && style.visibility === 'hidden') continue;
      if (r.right > w + 1 || r.left < -1) {
        // ignore content clipped by an overflow-hidden/auto ancestor
        let p = el.parentElement;
        let clipped = false;
        while (p && p !== document.body) {
          const s = getComputedStyle(p);
          const pr = p.getBoundingClientRect();
          if (s.overflowX !== 'visible' && pr.right <= w + 1 && pr.left >= -1) {
            clipped = true;
            break;
          }
          p = p.parentElement;
        }
        if (!clipped) bad.push(`${el.tagName.toLowerCase()}.${String(el.className).slice(0, 40)}`);
      }
    }
    return { bad: bad.slice(0, 3), scroll: document.documentElement.scrollWidth > w };
  });
  check(`${c.name}: no horizontal overflow (${where})`, res.bad.length === 0 && !res.scroll, res.bad.join(', '));
}

async function createRoom(c, name) {
  await c.page.goto(BASE + '/');
  await c.page.getByRole('button', { name: '建立房間' }).first().click();
  await c.page.locator('#player-name').fill(name);
  await c.page.getByRole('button', { name: '建立房間' }).last().click();
  await c.page.waitForURL(/\/room\/[A-Z]{4}$/);
  return (await c.page.getByTestId('room-code').textContent()).trim();
}

async function joinRoom(c, code, name, viaLink = false) {
  if (viaLink) {
    await c.page.goto(`${BASE}/join/${code}`);
  } else {
    await c.page.goto(`${BASE}/join`);
    await c.page.getByLabel('房間代碼').fill(code.toLowerCase());
  }
  await c.page.locator('#player-name').fill(name);
  await c.page.getByRole('button', { name: '加入房間' }).click();
  await c.page.waitForURL(new RegExp(`/room/${code}$`));
}

async function findSetter(clients) {
  const deadline = Date.now() + T;
  while (Date.now() < deadline) {
    for (const c of clients) {
      if (await c.page.getByTestId('secret-entry').isVisible().catch(() => false)) return c;
    }
    await clients[0].page.waitForTimeout(100);
  }
  throw new Error('no setter screen appeared');
}

const isPhone = (c) => c.name === 'iPhone';
const live = [];

async function openTab(c, label) {
  if (isPhone(c)) await c.page.getByRole('tab', { name: label }).click();
}

try {
  const iphone = await client('iPhone', devices['iPhone 13']);
  const ipad = await client('iPad', devices['iPad Pro 11 landscape']);
  const desktop = await client('Desktop', { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  const all = [iphone, ipad, desktop];

  // ---------------------------------------------------------------- menu + room
  await iphone.page.goto(BASE + '/');
  await shot(iphone, '01-iphone-main-menu');
  await noOverflow(iphone, 'main menu');
  await ipad.page.goto(BASE + '/');
  await shot(ipad, '01-ipad-main-menu');

  const code = await createRoom(iphone, '小明');
  check('iPhone creates a private room', /^[A-Z]{4}$/.test(code), code);
  await joinRoom(ipad, code, '小華');
  await joinRoom(desktop, code, 'Alex', true);
  check('iPad joins by code, desktop joins by invite link', true);

  await iphone.page.getByText('Alex').first().waitFor();
  await ipad.page.getByRole('button', { name: '我準備好了' }).click();
  await desktop.page.getByRole('button', { name: '我準備好了' }).click();
  const start = iphone.page.getByRole('button', { name: '開始遊戲' });
  await start.waitFor();
  await iphone.page.waitForFunction(() => {
    const b = [...document.querySelectorAll('button')].find((x) => x.textContent?.includes('開始遊戲'));
    return b && !b.disabled;
  });
  await shot(iphone, '02-iphone-lobby');
  await shot(ipad, '02-ipad-lobby');
  await noOverflow(iphone, 'lobby');

  // Game settings screen (host) round-trip
  await iphone.page.getByRole('button', { name: '遊戲設定' }).click();
  await iphone.page.waitForURL(/\/settings$/);
  await shot(iphone, '03-iphone-game-settings');
  await iphone.page.getByRole('button', { name: '返回' }).click();
  await iphone.page.waitForURL(new RegExp(`/room/${code}$`));

  await start.click();
  check('host starts the game when everyone is ready', true);

  // ---------------------------------------------------------------- rounds
  const answers = ['珍珠奶茶', 'Eiffel Tower', '長頸鹿'];
  const categories = ['食物飲料', '地點', '動物'];
  const setters = [];
  for (let r = 0; r < 3; r++) {
    const setter = await findSetter(all);
    setters.push(setter.name);
    const guessers = all.filter((c) => c !== setter);
    if (r === 0) await shot(setter, `04-${setter.name.toLowerCase()}-secret-entry`);
    if (r === 0) await shot(guessers[0], `04-${guessers[0].name.toLowerCase()}-waiting-for-setter`);

    await setter.page.locator('#secret').fill(answers[r]);
    if (r === 0) {
      await setter.page.locator('#alt').fill('bubble tea');
      await setter.page.getByRole('button', { name: '新增' }).click();
    }
    if (r === 0) {
      check('confirm is disabled until a direction is chosen', await setter.page.getByRole('button', { name: '確定題目' }).isDisabled());
    }
    await setter.page.getByRole('radio', { name: categories[r], exact: true }).click();
    await setter.page.getByRole('button', { name: '確定題目' }).click();
    for (const g of guessers) await g.page.getByTestId('question-composer').waitFor();
    for (const g of guessers) {
      const chip = await g.page.getByTestId('category-chip').first().textContent();
      check(`round ${r + 1}: ${g.name} sees the direction (${categories[r]})`, chip.includes(categories[r]));
    }

    // Secret must not be visible anywhere on guessers' pages
    for (const g of guessers) {
      const html = await g.page.content();
      check(`round ${r + 1}: secret hidden from ${g.name}`, !html.includes(answers[r]));
    }

    // Yes/no question
    const [g1, g2] = guessers;
    await g1.page.getByLabel('輸入問題').fill('是可以吃的東西嗎？');
    await g1.page.getByRole('button', { name: '提問', exact: true }).click();
    await setter.page.getByTestId('reply-controls').first().waitFor();
    await setter.page.getByTestId('reply-controls').first().getByRole('button', { name: '是', exact: true }).click();
    await g1.page.getByTestId('reply').first().waitFor();
    check(`round ${r + 1}: yes/no question answered`, (await g1.page.getByTestId('reply').first().textContent()).includes('是'));

    // Open question
    await g2.page.getByRole('radio', { name: '開放式問題' }).click();
    await g2.page.getByLabel('輸入問題').fill('通常在哪裡看得到？');
    await g2.page.getByRole('button', { name: '提問', exact: true }).click();
    await setter.page.getByLabel('回覆內容').waitFor();
    await setter.page.getByLabel('回覆內容').fill('到處都有');
    await setter.page.getByRole('button', { name: '送出回覆' }).click();
    await g2.page.getByText('到處都有').waitFor();
    check(`round ${r + 1}: open question answered`, true);

    if (r === 0) {
      await shot(iphone, `05-iphone-${iphone === setter ? 'setter-replies' : 'questions'}`);
      await shot(ipad, `05-ipad-${ipad === setter ? 'setter' : 'split-panels'}`);
      await shot(desktop, `05-desktop-${desktop === setter ? 'setter' : 'three-panels'}`);
      for (const c of all) await noOverflow(c, 'asking phase');
    }

    // Reconnect mid-round (round 2): reload a guesser page, it must come back into the game.
    if (r === 1) {
      await g2.page.reload();
      await g2.page.getByTestId('round-label').waitFor();
      check(`${g2.name}: reconnects after reload and returns to the game`, (await g2.page.getByTestId('round-label').textContent()).includes('第 2'));
    }

    // Guesses: one wrong, then correct for both guessers
    await openTab(g1, '猜答案');
    await g1.page.getByLabel('輸入答案').fill('咖啡');
    await g1.page.getByRole('button', { name: '猜答案', exact: true }).click();
    await g1.page.getByTestId('guess-feed').getByText('咖啡').waitFor();
    await g1.page.getByLabel('輸入答案').fill(r === 0 ? 'Bubble Tea!' : answers[r].toLowerCase());
    await g1.page.getByRole('button', { name: '猜答案', exact: true }).click();
    await g1.page.getByTestId('guess-correct').waitFor();
    check(`round ${r + 1}: ${g1.name} guess validated (alternative/normalized)`, true);
    // Duplicate wrong guess must be rejected
    await openTab(g2, '猜答案');
    await g2.page.getByLabel('輸入答案').fill('咖啡');
    await g2.page.getByRole('button', { name: '猜答案', exact: true }).click();
    await g2.page.waitForFunction(() => document.querySelector('input[aria-label="輸入答案"]')?.value === '');
    await g2.page.getByLabel('輸入答案').fill('咖啡 ');
    await g2.page.getByRole('button', { name: '猜答案', exact: true }).click();
    await g2.page.getByText('你已經猜過這個答案了').waitFor();
    check(`round ${r + 1}: repeated wrong guess rejected for ${g2.name}`, true);
    if (r === 0 && isPhone(g1)) await shot(g1, '06-iphone-guess-correct');
    if (r === 0 && isPhone(g2)) await shot(g2, '06-iphone-guess-tab');
    await g2.page.getByLabel('輸入答案').fill(answers[r]);
    await g2.page.getByRole('button', { name: '猜答案', exact: true }).click();

    // Everyone guessed → reveal
    for (const c of all) await c.page.getByTestId('revealed-answer').waitFor();
    const shown = await Promise.all(all.map((c) => c.page.getByTestId('revealed-answer').textContent()));
    check(`round ${r + 1}: answer revealed to all players`, shown.every((s) => s.trim() === answers[r]), shown.join(' / '));
    if (r === 0) {
      await shot(iphone, '07-iphone-round-results');
      await shot(ipad, '07-ipad-round-results');
      await noOverflow(iphone, 'round results');
    }
    // iPad portrait layout check once
    if (r === 0) {
      await ipad.page.setViewportSize({ width: 834, height: 1194 });
      await noOverflow(ipad, 'portrait results');
      await ipad.page.setViewportSize({ width: 1194, height: 834 });
    }
    const hostBtn = iphone.page.getByRole('button', { name: r < 2 ? '立即開始下一回合' : '查看最終排名' });
    await hostBtn.click();
  }
  check('every player was Question Setter exactly once', new Set(setters).size === 3, setters.join(' → '));

  // ---------------------------------------------------------------- final
  for (const c of all) await c.page.getByTestId('final-leaderboard').waitFor();
  const scores = await desktop.page.$$eval('[data-testid=final-leaderboard] tbody tr', (rows) =>
    rows.map((tr) => Number(tr.querySelector('td:last-child').textContent)),
  );
  const sorted = [...scores].sort((a, b) => b - a);
  check('final leaderboard sorted', JSON.stringify(scores) === JSON.stringify(sorted), scores.join(', '));
  // per round: first correct 10 + second 5 + setter 3 = 18; 3 rounds = 54
  check('final scores add up (3 rounds × 18 points)', scores.reduce((a, b) => a + b, 0) === 54, String(scores.reduce((a, b) => a + b, 0)));
  await shot(iphone, '08-iphone-final-leaderboard');
  await shot(ipad, '08-ipad-final-leaderboard');
  await shot(desktop, '08-desktop-final-leaderboard');
  await noOverflow(iphone, 'final leaderboard');

  // Profile shows the finished game in history
  await desktop.page.goto(BASE + '/profile');
  await desktop.page.getByText('遊戲紀錄').waitFor();
  check('game saved to local history (profile)', (await desktop.page.getByText(/第 \d 名/).count()) >= 1);
  await shot(iphone, '09-iphone-final');
  await iphone.page.goto(BASE + '/settings');
  await shot(iphone, '10-iphone-settings');
  await iphone.page.goto(BASE + '/profile');
  await shot(iphone, '11-iphone-profile');

  // ---------------------------------------------------------------- 8 players in one room via the UI
  const host8 = await client('Host8', devices['iPhone 13']);
  const code8 = await createRoom(host8, '房主');
  const extra = [];
  for (let i = 0; i < 7; i++) {
    const c = await client(`P${i + 2}`, i % 2 ? devices['iPad Pro 11'] : { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await joinRoom(c, code8, `玩家${i + 2}`);
    extra.push(c);
  }
  await host8.page.waitForFunction(() => document.querySelectorAll('[data-testid=lobby-players] li.surface').length === 8);
  check('8 players can join the same room via the UI', true);
  await shot(host8, '12-iphone-lobby-8-players');
  const ninth = await client('P9', { viewport: { width: 1280, height: 800 } });
  await ninth.page.goto(`${BASE}/join/${code8}`);
  await ninth.page.locator('#player-name').fill('第九人');
  await ninth.page.getByRole('button', { name: '加入房間' }).click();
  await ninth.page.getByText('房間人數已滿').waitFor();
  check('9th player is told the room is full', true);
  for (const c of [host8, ninth, ...extra]) await c.ctx.close();
  for (const c of all) await c.ctx.close();
} catch (err) {
  check('e2e flow completed', false, err.message.split('\n').slice(0, 3).join(' | '));
  await mkdir(shotDir, { recursive: true });
  for (const l of live) await l.page.screenshot({ path: path.join(shotDir, `FAIL-${l.name}.png`) }).catch(() => {});
} finally {
  await browser.close();
}

if (errors.length) {
  console.log('\nBrowser errors:');
  for (const e of errors) console.log('  ' + e);
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed${errors.length ? `, ${errors.length} browser error(s)` : ''}`);
process.exit(failed.length || errors.length ? 1 : 0);
