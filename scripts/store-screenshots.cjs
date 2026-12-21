/**
 * Store screenshots (B14), step 1: captures the app's web build with seeded data.
 *
 *   1. pnpm --filter @talented/api dev                       (local API with seed data, port 4000)
 *   2. cd apps/mobile && EXPO_PUBLIC_API_URL=http://localhost:4000 npx expo start --web --port 8081
 *   3. node scripts/store-screenshots.cjs                    (writes apps/mobile/store/raw/*.png)
 *   4. python3 -I scripts/store-frames.py                    (writes the framed store images)
 *
 * 430 × 932 at 3x gives 1290 × 2796, the size App Store Connect asks for (6.9" display).
 */
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require('playwright');

const BASE = process.env.APP_WEB_URL ?? 'http://localhost:8081';
const OUT = path.join(__dirname, '..', 'apps', 'mobile', 'store', 'raw');

const SHOTS = {
  'daniel@example.com': [
    ['1-castings', '/castings'],
    ['2-casting', '/casting/c_telco'],
    ['3-thread', '/thread/t_bank'],
    ['6-profile', '/profile'],
  ],
  'amanda@example.com': [['4-roster', '/roster']],
  'grace@example.com': [['5-applicants', '/applicants/c_telco']],
};

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  for (const [email, shots] of Object.entries(SHOTS)) {
    const ctx = await browser.newContext({ viewport: { width: 430, height: 932 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
    const page = await ctx.newPage();
    await page.goto(`${BASE}/sign-in`, { waitUntil: 'networkidle' });
    await page.getByPlaceholder('you@example.com').fill(email);
    await page.getByText('Send code', { exact: true }).click();
    await page.getByText('Check your email').waitFor();
    await page.getByText('Sign in', { exact: true }).click(); // local builds fill in the code
    await page.waitForTimeout(2500);
    for (const [name, route] of shots) {
      await page.goto(BASE + route, { waitUntil: 'networkidle' });
      await page.waitForTimeout(1500);
      await page.screenshot({ path: path.join(OUT, `${name}.png`) });
      console.log(name);
    }
    await ctx.close();
  }
  await browser.close();
})();
