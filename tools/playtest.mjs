// Playtest gate: serves game/ locally, drives it with real mouse/keyboard
// input in headless Chromium, then renders the 4 staged screenshots.
// Run: node tools/playtest.mjs
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { extname, join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '/home/hatch/workspace/tmp-shot-tools/node_modules/playwright/index.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const gameDir = join(here, '..', 'game');
const shotDir = join(here, '..', 'screenshots');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

const server = createServer(async (req, res) => {
  const path = req.url.split('?')[0];
  const file = join(gameDir, path === '/' ? 'index.html' : path);
  try {
    const body = await readFile(file);
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
    res.end(body);
  } catch { res.writeHead(404); res.end('not found'); }
});
await new Promise(r => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;

const checks = [];
const check = (name, ok, extra = '') => { checks.push([name, ok]); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? '  ' + extra : ''}`); };
const sleep = ms => new Promise(r => setTimeout(r, ms));

const browser = await chromium.launch({
  executablePath: '/home/hatch/workspace/tmp-shot-tools/pw-browsers/chrome-linux/headless_shell',
  args: ['--no-sandbox'],
});
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push(String(e)));

const snap = () => page.evaluate(() => window.__tide.snapshot());
async function clickButton(id) {
  const b = await page.evaluate((want) => {
    const bs = window.__tide.buttons().filter(x => x.id === want);
    return bs[bs.length - 1] || null;
  }, id);
  if (!b) throw new Error(`button not found: ${id}`);
  await page.mouse.click(b.x + b.w / 2, b.y + b.h / 2);
}
async function waitPhase(phases, timeout = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeout) {
    const s = await snap();
    if (phases.includes(s.phase)) return s;
    await sleep(60);
  }
  throw new Error(`timeout waiting for phase ${phases}, at ${JSON.stringify(await snap())}`);
}

await page.goto(`${base}/?seed=7`);
await page.waitForFunction(() => window.__tide);
await sleep(400);
let s = await snap();
check('loads in choose phase', s.phase === 'choose', JSON.stringify(s));

// Fish until the basket can pay for the first upgrade (200) or 6 attempts.
let attempts = 0;
while (attempts < 6) {
  s = await snap();
  if (s.coins + s.basketValue >= 200 && s.basket > 0) break;
  attempts++;
  if (s.phase === 'caught') { await clickButton('again'); await sleep(150); }
  await clickButton('zone1');            // Kelp Forest
  await clickButton('bait1');            // Lantern Shrimp
  s = await snap();
  if (attempts === 1) check('spot+bait selection', s.zone === 1 && s.bait === 1);
  await page.keyboard.down(' ');         // charge power
  await sleep(500);
  await page.keyboard.up(' ');           // release = cast
  s = await waitPhase(['wait', 'bite'], 5000);
  if (attempts === 1) check('cast reaches waiting', ['wait', 'bite'].includes(s.phase));
  s = await waitPhase(['bite', 'choose'], 6000);   // bite in 0.8–2.5 s
  if (s.phase !== 'bite') { console.log(`attempt ${attempts}: no bite window, retrying`); continue; }
  await page.keyboard.press(' ');        // hook!
  s = await waitPhase(['fight', 'choose', 'caught'], 5000);
  if (s.phase !== 'fight') { console.log(`attempt ${attempts}: hook missed, retrying`); continue; }
  if (attempts === 1) check('hook starts fight', true, `fish=${s.fish} tension=${s.tension}`);
  // Reel: hold while tension < 55, release above (watching the meter, like a player).
  let holding = false;
  const t0 = Date.now();
  while (Date.now() - t0 < 45000) {
    s = await snap();
    if (s.phase !== 'fight') break;
    const want = s.tension < 55;
    if (want && !holding) { await page.keyboard.down(' '); holding = true; }
    if (!want && holding) { await page.keyboard.up(' '); holding = false; }
    await sleep(70);
  }
  if (holding) await page.keyboard.up(' ');
  s = await snap();
  console.log(`attempt ${attempts}: phase=${s.phase} basket=${s.basket} basketValue=${s.basketValue} coins=${s.coins}`);
}
s = await snap();
check('caught at least one fish', s.totalCaught >= 1, `caught=${s.totalCaught} basketValue=${s.basketValue}`);
check('basket can fund first upgrade', s.coins + s.basketValue >= 200, `coins=${s.coins} basketValue=${s.basketValue}`);

// Market: sell, then upgrade.
if (s.phase === 'caught') await clickButton('market'); else await page.keyboard.press('m');
await sleep(250);
s = await snap();
check('market opens', s.overlay === 'market');
const coinsBefore = s.coins;
await clickButton('sell');
await sleep(200);
s = await snap();
check('sell converts basket to coins', s.basket === 0 && s.coins > coinsBefore, `coins ${coinsBefore} -> ${s.coins}`);
await clickButton('buy_rod');
await sleep(200);
s = await snap();
check('rod upgrade bought', s.levels.rod === 2, `levels=${JSON.stringify(s.levels)} coins=${s.coins}`);
await clickButton('close');
await sleep(150);

// Fishdex, pause, restart.
await page.keyboard.press('f');
await sleep(250);
s = await snap();
check('fishdex opens with unlocks', s.overlay === 'dex' && s.dex >= 1, `dex=${s.dex}/18`);
await page.keyboard.press('Escape');
await page.keyboard.press('p');
await sleep(150);
s = await snap();
check('pause works', s.paused === true);
await page.keyboard.press('p');
await page.keyboard.press('r');
await sleep(250);
s = await snap();
check('restart resets run', s.phase === 'choose' && s.coins === 20 && s.totalCaught === 0, JSON.stringify(s));

// Screenshots from staged states.
await mkdir(shotDir, { recursive: true });
const shots = [
  ['1-cover.jpg', 'cover'], ['2-spots.jpg', 'spots'], ['3-dex.jpg', 'dex'], ['4-result.jpg', 'result'],
];
for (const [name, q] of shots) {
  await page.goto(`${base}/?shot=${q}&seed=7`);
  await page.waitForFunction(() => window.__tide);
  await sleep(700);
  let buf = null;
  for (let quality = 86; quality >= 45; quality -= 8) {
    buf = await page.screenshot({ type: 'jpeg', quality });
    if (buf.length <= 262144) break;
  }
  await writeFile(join(shotDir, name), buf);
  const st = await stat(join(shotDir, name));
  check(`screenshot ${name} <= 256KiB`, st.size <= 262144, `${st.size} bytes`);
}

check('zero console/page errors', errors.length === 0, errors.join(' | '));
await browser.close();
server.close();
const ok = checks.every(([, pass]) => pass);
console.log(ok ? 'PLAYTEST PASS' : 'PLAYTEST FAIL');
process.exit(ok ? 0 : 1);
