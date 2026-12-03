/**
 * Records the README media from the production build.
 *
 *   npm run build && npm run capture
 *
 * Needs a Chromium-based browser and ffmpeg. The browser is taken from CHROME_PATH, then
 * from an installed Chrome, then from a Playwright-managed Chromium.
 */
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

const root = resolve(new URL('..', import.meta.url).pathname);
const media = resolve(root, 'docs/media');
const tmp = resolve(tmpdir(), 'shortcuttrap', 'capture');
const port = 4444;
const origin = `http://localhost:${port}/`;
const ffmpeg =
  process.env.FFMPEG_PATH ??
  (existsSync('/usr/local/bin/ffmpeg') ? '/usr/local/bin/ffmpeg' : 'ffmpeg');

const titleOf = (html) => /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '';

async function launch() {
  const attempts = [
    process.env.CHROME_PATH && { executablePath: process.env.CHROME_PATH },
    existsSync('/usr/bin/google-chrome') && { executablePath: '/usr/bin/google-chrome' },
    { channel: 'chrome' },
    {},
  ].filter(Boolean);
  let lastError;
  for (const options of attempts) {
    try {
      return await chromium.launch({ ...options, args: ['--no-sandbox'] });
    } catch (error) {
      lastError = error;
    }
  }
  throw new Error(`No usable browser found. Set CHROME_PATH.\n${lastError}`);
}

async function portInUse() {
  try {
    await fetch(origin);
    return true;
  } catch {
    return false;
  }
}

function startPreview() {
  // Vite is started directly, not through npx, so that killing this child stops the server.
  return spawn(
    process.execPath,
    [
      resolve(root, 'node_modules/vite/bin/vite.js'),
      'preview',
      '--port',
      String(port),
      '--strictPort',
    ],
    { cwd: root, stdio: 'ignore' },
  );
}

async function waitForServer(expected) {
  for (let i = 0; i < 50; i++) {
    try {
      const response = await fetch(origin);
      if (response.ok) {
        // A different project answering on this port would otherwise end up in the GIFs.
        const served = titleOf(await response.text());
        if (served !== expected) {
          throw new Error(`Port ${port} serves "${served}", not "${expected}".`);
        }
        return;
      }
    } catch (error) {
      if (String(error.message).startsWith('Port')) throw error;
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error('Preview server did not start');
}

function frameDir(name) {
  const dir = resolve(tmp, name);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  return dir;
}

/** ffmpeg wants every frame the same size, so the area is measured once. */
async function clipOf(locator) {
  const box = await locator.boundingBox();
  return {
    x: Math.floor(box.x),
    y: Math.floor(box.y),
    width: Math.ceil(box.width),
    height: Math.ceil(box.height),
  };
}

function toGif(dir, output, { fps, width, colours = 64 }) {
  const filter =
    `fps=${fps},scale=${width}:-1:flags=lanczos,split[a][b];` +
    `[a]palettegen=max_colors=${colours}:stats_mode=full[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`;
  const result = spawnSync(
    ffmpeg,
    [
      '-y',
      '-framerate',
      String(fps),
      '-i',
      resolve(dir, '%04d.png'),
      '-vf',
      filter,
      '-loop',
      '0',
      output,
    ],
    { stdio: ['ignore', 'ignore', 'pipe'] },
  );
  if (result.status !== 0) throw new Error(`ffmpeg failed:\n${result.stderr}`);
  return `${(statSync(output).size / 1e6).toFixed(2)} MB`;
}

if (!existsSync(resolve(root, 'dist/index.html'))) {
  throw new Error('dist/ is missing. Run "npm run build" first.');
}
const expectedTitle = titleOf(readFileSync(resolve(root, 'dist/index.html'), 'utf8'));
if (await portInUse()) {
  // Whatever is listening was not started here, and is left alone.
  throw new Error(`Port ${port} is already in use. Stop that server and try again.`);
}

const server = startPreview();
let browser;
try {
  await waitForServer(expectedTitle);
  browser = await launch();
  mkdirSync(media, { recursive: true });

  const settle = (page) =>
    page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
  const dayOf = async (page) =>
    Number((await page.locator('#clock b').first().textContent()).replace(/\D/g, ''));

  // Hero: the default run, stepped with the page's own one-day key so that every frame is
  // one day. With reduced motion the cars stand still between steps, which keeps the file
  // small; the roads, labels and charts are what moves.
  {
    const context = await browser.newContext({
      viewport: { width: 900, height: 1500 },
      deviceScaleFactor: 1,
      colorScheme: 'light',
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.goto(origin);
    await page.evaluate(() => document.fonts.ready);
    // The page opens on the finished run. Replay starts it from day 0; the step key pauses.
    await page.keyboard.press(' ');
    await page.keyboard.press('.');
    await settle(page);
    if ((await dayOf(page)) > 2) throw new Error('Could not restart the run from day 0');

    const dir = frameDir('hero');
    const clip = await clipOf(page.locator('#lanes'));
    let frame = 0;
    const shoot = async () => {
      const path = resolve(dir, `${String(frame++).padStart(4, '0')}.png`);
      await page.screenshot({ path, clip });
    };
    for (let i = 0; i < 6; i++) await shoot();
    for (let i = 0; i < 200; i++) {
      await page.keyboard.press('.');
      await settle(page);
      await shoot();
      if ((await dayOf(page)) >= 100) break;
    }
    for (let i = 0; i < 30; i++) await shoot();
    const size = toGif(dir, resolve(media, 'hero.gif'), { fps: 10, width: 820, colours: 48 });
    console.log(`hero.gif: ${frame} frames, ${size}`);
    await context.close();
  }

  // The volume sweep filling in as the worker reports back.
  {
    const context = await browser.newContext({
      viewport: { width: 1100, height: 1000 },
      deviceScaleFactor: 1,
      colorScheme: 'dark',
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.goto(origin);
    await page.evaluate(() => document.fonts.ready);
    const dir = frameDir('sweep');
    const grid = page.locator('.sweep-grid');
    // Scrolling the panel into view is what starts the worker.
    await grid.evaluate((el) => el.scrollIntoView({ block: 'start' }));
    const clip = await clipOf(grid);
    let frame = 0;
    const shoot = async () => {
      const path = resolve(dir, `${String(frame++).padStart(4, '0')}.png`);
      await page.screenshot({ path, clip });
    };
    for (let i = 0; i < 900; i++) {
      await shoot();
      const status = await page.locator('#sweep-status').textContent();
      if (/volumes simulated/.test(status)) break;
    }
    if (!/volumes simulated/.test(await page.locator('#sweep-status').textContent())) {
      throw new Error('The sweep did not finish');
    }
    for (let i = 0; i < 30; i++) await shoot();
    const size = toGif(dir, resolve(media, 'sweep.gif'), { fps: 10, width: 960, colours: 48 });
    console.log(`sweep.gif: ${frame} frames, ${size}`);
    await context.close();
  }

  // Stills: the finished default run in the light theme, and a run with half the drivers
  // coordinated in the dark one.
  {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 900 },
      deviceScaleFactor: 1,
      colorScheme: 'light',
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.goto(origin);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await page.locator('#stage').screenshot({ path: resolve(media, 'run-light.png') });
    await context.close();
    console.log('run-light.png');
  }
  {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 1180 },
      deviceScaleFactor: 1,
      colorScheme: 'dark',
      reducedMotion: 'reduce',
    });
    const page = await context.newPage();
    await page.goto(`${origin}?co=50&days=150`);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await page.screenshot({ path: resolve(media, 'app-dark.png') });
    await context.close();
    console.log('app-dark.png');
  }

  // Social preview: the SVG is rendered inside the app's page so that it gets the same fonts.
  {
    const context = await browser.newContext({ viewport: { width: 1280, height: 640 } });
    const page = await context.newPage();
    await page.goto(origin);
    await page.evaluate(() => document.fonts.ready);
    const svg = readFileSync(resolve(media, 'social-preview.svg'), 'utf8');
    await page.evaluate((markup) => {
      document.body.innerHTML = markup;
      document.body.style.margin = '0';
      document.body.style.overflow = 'hidden';
    }, svg);
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(300);
    await page.screenshot({ path: resolve(media, 'social-preview.png') });
    await page.screenshot({ path: resolve(root, 'public/social-preview.png') });
    await context.close();
    console.log('social-preview.png');
  }
} finally {
  await browser?.close();
  server.kill();
  rmSync(tmp, { recursive: true, force: true });
}
