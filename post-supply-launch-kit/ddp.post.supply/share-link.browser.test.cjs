/*
 * Browser acceptance tests for the DDP share-link flow.
 * Prerequisite: Playwright with Chromium (npm install --no-save --package-lock=false playwright;
 * npx playwright install chromium). Run from this directory:
 *   node --test share-link.browser.test.cjs
 * Optional: DDP_CHROMIUM_EXECUTABLE=/path/to/chromium for an existing binary;
 * DDP_TEST_HTML=/path/to/index-body.html for a baseline comparison.
 * All traffic outside a loopback-only preview is blocked.
 */
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const { chromium } = require('playwright');

const fixture = {
  cFobU: '12', cPerCont: '200', cConts: '1', cFrCont: '600',
  cIns: '1', cDuty: '5', cTax: '4', cBroker: '100',
  cPort: '150', cInland: '200', cOther: '20',
  cCur: '', cSell: '', cTarget: '',
};
const fields = Object.keys(fixture);
const variants = [
  { name: 'decimal comma price', overrides: { cFobU: '12,50', cPerCont: '1,000' }, per: '$14.88', total: '$14,885', params: { fob: '12,50', units: '1,000' } },
  { name: 'complete quote', overrides: {}, per: '$18.77', total: '$3,754' },
  { name: 'reseller certificate', overrides: {}, resell: true, per: '$18.29', total: '$3,658', cash: '$3,754' },
  { name: 'blank broker', overrides: { cBroker: '' }, per: '$18.27', total: '$3,654', params: { broker: '' } },
  { name: 'blank tax', overrides: { cTax: '' }, per: '$18.29', total: '$3,658', params: { tax: '' } },
  { name: 'both blank', overrides: { cBroker: '', cTax: '' }, per: '$17.79', total: '$3,558', params: { broker: '', tax: '' } },
  { name: 'both zero', overrides: { cBroker: '0', cTax: '0' }, per: '$17.79', total: '$3,558', params: { broker: '0', tax: '0' } },
];
async function rendered(page, variant) {
  // Numeric outputs animate independently; wait for all final amounts.
  await page.waitForFunction(({ per, total, cash }) =>
    document.querySelector('#oPer').textContent === per &&
    document.querySelector('#oTotal').textContent === total &&
    document.querySelector('#oCash').textContent === cash,
    { per: variant.per, total: variant.total, cash: variant.cash || variant.total },
    { timeout: 5000 }
  );
  return page.evaluate(() => ({
    per: document.querySelector('#oPer').textContent,
    total: document.querySelector('#oTotal').textContent,
    cash: document.querySelector('#oCash').textContent,
    cashVisible: !document.querySelector('#oCashRow').hidden,
  }));
}

test('DDP share links preserve the quote through real browser clipboard and navigation', async t => {
  const html = fs.readFileSync(process.env.DDP_TEST_HTML || path.join(__dirname, 'index-body.html'), 'utf8');
  const server = http.createServer((req, res) => {
    if (new URL(req.url, 'http://localhost').pathname !== '/') {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8'});
    res.end('<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1">' + html);
  });
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({
    headless: true, executablePath: process.env.DDP_CHROMIUM_EXECUTABLE || undefined,
  });
  t.after(() => browser.close());

  async function context(viewport, reducedMotion = 'reduce') {
    // Most quote assertions use reduced motion; the burst case tests animation.
    const ctx = await browser.newContext({ viewport, reducedMotion, permissions: ['clipboard-read', 'clipboard-write'], serviceWorkers: 'block' });
    await ctx.route('**/*', route => new URL(route.request().url()).origin === origin
      ? route.continue() : route.abort());
    return ctx;
  }

  for (const viewport of [{ width: 390, height: 844 }, { width: 1280, height: 800 }]) {
    const lang = viewport.width === 390 ? 'es' : 'en';
    for (const variant of variants) {
      await t.test(lang + ': ' + variant.name, async () => {
        const sender = await context(viewport);
        const recipient = await context(viewport);
        const errors = [];
        try {
          const page = await sender.newPage();
          page.on('pageerror', e => errors.push(e.message));
          await page.goto(origin + '/?lang=' + lang);
          await page.locator('#cDest').selectOption('PR');
          await page.locator('#cProd').selectOption('pvc-panel');
          // Set synthetic fixture values through the real DOM input event.
          // This isolates the share flow from the app's asynchronous
          // select-on-focus behavior; the Copy Link click remains real.
          for (const [id, value] of Object.entries({ ...fixture, ...variant.overrides })) {
            await page.locator('#' + id).evaluate((el, value) => {
              el.value = value;
              el.dispatchEvent(new Event('input', { bubbles: true }));
            }, value);
          }
          if (variant.resell) await page.locator('#cResell').check();
          const senderValues = await page.evaluate(ids => Object.fromEntries(ids.map(id => [id, document.getElementById(id).value])), fields);
          assert.deepEqual(senderValues, { ...fixture, ...variant.overrides });
          const expected = await rendered(page, variant);
          assert.equal(expected.cashVisible, !!variant.resell);
          if (variant.name === 'decimal comma price') assert.equal(await page.locator('#oGoods').textContent(), '$12,500');

          await page.evaluate(() => navigator.clipboard.writeText(''));
          await page.locator('#cLink').click();
          await page.waitForFunction(async () => (await navigator.clipboard.readText()).startsWith('https://'));
          const link = new URL(await page.evaluate(() => navigator.clipboard.readText()));
          assert.equal(link.origin, 'https://ddp.post.supply');
          assert.equal(link.searchParams.get('lang'), lang);
          for (const [param, value] of Object.entries(variant.params || {})) {
            assert.equal(link.searchParams.get(param), value, 'share parameter ' + param);
          }
          const reopened = await recipient.newPage();
          reopened.on('pageerror', e => errors.push(e.message));
          // Preserve the exact copied query; never browse production.
          await reopened.goto(origin + '/' + link.search);
          const restored = await reopened.evaluate(ids => Object.fromEntries(ids.map(id => [id, document.getElementById(id).value])), fields);
          assert.deepEqual(restored, senderValues);
          assert.equal(await reopened.locator('#cDest').inputValue(), 'PR');
          assert.equal(await reopened.locator('#cProd').inputValue(), 'pvc-panel');
          assert.equal(await reopened.locator('#cResell').isChecked(), !!variant.resell);
          assert.deepEqual(await rendered(reopened, variant), expected);
          if (variant.name === 'decimal comma price') assert.equal(await reopened.locator('#oGoods').textContent(), '$12,500');
          assert.deepEqual(errors, []);
        } finally {
          await Promise.all([sender.close(), recipient.close()]);
        }
      });
    }
    await t.test(lang + ': rapid edits only animate the latest quote', async () => {
      const ctx = await context(viewport, 'no-preference');
      try {
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(origin + '/?dest=PR&prod=pvc-panel&lang=' + lang +
          '&fob=12&units=200&cont=1&fr=600&ins=1&duty=5&tax=4&broker=100&port=150&inland=200&other=20');
        await rendered(page, { per: '$18.77', total: '$3,754' });
        const frames = await page.evaluate(() => {
          // Instrument real browser frame scheduling only during a synthetic
          // burst of edits. No production traffic or app source changes.
          const request = window.requestAnimationFrame.bind(window);
          const cancel = window.cancelAnimationFrame.bind(window);
          const pending = new Set();
          let peak = 0;
          window.requestAnimationFrame = callback => {
            const id = request(time => {
              pending.delete(id);
              callback(time);
            });
            pending.add(id);
            peak = Math.max(peak, pending.size);
            return id;
          };
          window.cancelAnimationFrame = id => { pending.delete(id); cancel(id); };
          const input = document.querySelector('#cFobU');
          for (let price = 13; price <= 52; price++) {
            input.value = String(price);
            input.dispatchEvent(new Event('input', { bubbles: true }));
          }
          return { peak, pending: pending.size };
        });
        // There are 15 independently animated numeric outputs; rapid changes
        // must not stack more than one frame loop for any of them.
        t.diagnostic(lang + ': 40 edits, peak pending frames=' + frames.peak);
        assert.ok(frames.peak <= 15, 'overlapping numeric frames: ' + frames.peak);
        assert.ok(frames.pending > 0, 'normal-motion animations should run');
        await rendered(page, { per: '$62.83', total: '$12,565' });
        assert.equal(await page.locator('#oGoods').textContent(), '$10,400');
        assert.deepEqual(errors, []);
      } finally {
        await ctx.close();
      }
    });
    for (const legacyStorage of [false, true]) {
      await t.test(lang + ': ' + (legacyStorage ? 'old saved' : 'malformed shared') + ' quote restores valid basis', async () => {
        const ctx = await context(viewport);
        try {
          const page = await ctx.newPage();
          const errors = [];
          page.on('pageerror', e => errors.push(e.message));
          if (legacyStorage) {
            await page.addInitScript(saved => {
              localStorage.setItem('ps.calc', JSON.stringify(saved));
            }, { d: 'PR', p: 'pvc-panel', u: '0', r: false, ...fixture });
            await page.goto(origin + '/?lang=' + lang);
          } else {
            await page.goto(origin + '/?dest=PR&prod=pvc-panel&lang=' + lang +
              '&fob=12&units=200&cont=1&fr=600&ins=1&duty=5&tax=4&broker=100&port=150&inland=200&other=20&db=CIFD&tb=CIF');
          }
          assert.equal(await page.locator('#oPer').textContent(), '$18.77');
          await rendered(page, { per: '$18.77', total: '$3,754' });
          assert.equal(await page.locator('#cBasis button[data-v=FOB]').getAttribute('aria-pressed'), 'true');
          assert.equal(await page.locator('#cTaxBasis button[data-v=FOB]').getAttribute('aria-pressed'), 'true');
          await page.evaluate(() => navigator.clipboard.writeText(''));
          await page.locator('#cLink').click();
          await page.waitForFunction(async () => (await navigator.clipboard.readText()).startsWith('https://'));
          const link = new URL(await page.evaluate(() => navigator.clipboard.readText()));
          assert.equal(link.searchParams.get('db'), 'FOB');
          assert.equal(link.searchParams.get('tb'), 'FOB');
          assert.deepEqual(errors, []);
        } finally {
          await ctx.close();
        }
      });
    }
    await t.test(lang + ': reset clears prior estimate instead of inventing values', async () => {
      const sender = await context(viewport);
      const recipient = await context(viewport);
      try {
        const page = await sender.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(origin + '/?lang=' + lang);
        const dest = lang === 'es' ? 'PR' : 'DO';
        await page.locator('#cDest').selectOption(dest);
        await page.locator('#cProd').selectOption('pvc-panel');
        const initial = await page.evaluate(ids => Object.fromEntries(ids.map(id =>
          [id, document.getElementById(id).value])), fields);
        assert.equal(initial.cFobU, '');
        assert.equal(initial.cFrCont, '');
        assert.equal(initial.cBroker, '');
        for (const [id, value] of Object.entries({ ...fixture, cCur: '25', cSell: '28', cTarget: '20' })) {
          await page.locator('#' + id).evaluate((el, value) => {
            el.value = value;
            el.dispatchEvent(new Event('input', { bubbles: true }));
          }, value);
        }
        await page.locator('#cResell').check();
        await page.locator('#cReset').click();
        const reset = await page.evaluate(ids => Object.fromEntries(ids.map(id =>
          [id, document.getElementById(id).value])), fields);
        assert.deepEqual(reset, initial);
        assert.equal(await page.locator('#cResell').isChecked(), false);
        assert.equal(await page.locator('#cDest').inputValue(), dest);
        assert.equal(await page.locator('#cProd').inputValue(), 'pvc-panel');
        assert.equal(await page.locator('#oGoods').textContent(), '$0');

        await page.evaluate(() => navigator.clipboard.writeText(''));
        await page.locator('#cLink').click();
        await page.waitForFunction(async () => (await navigator.clipboard.readText()).startsWith('https://'));
        const link = new URL(await page.evaluate(() => navigator.clipboard.readText()));
        assert.equal(link.searchParams.get('fob'), '');
        assert.equal(link.searchParams.get('broker'), '');
        const reopened = await recipient.newPage();
        reopened.on('pageerror', e => errors.push(e.message));
        await reopened.goto(origin + '/' + link.search);
        const restored = await reopened.evaluate(ids => Object.fromEntries(ids.map(id =>
          [id, document.getElementById(id).value])), fields);
        assert.deepEqual(restored, initial);
        assert.equal(await reopened.locator('#oGoods').textContent(), '$0');
        assert.deepEqual(errors, []);
      } finally {
        await Promise.all([sender.close(), recipient.close()]);
      }
    });
    await t.test(lang + ': legacy sparse link keeps defaults', async () => {
      const ctx = await context(viewport);
      try {
        const page = await ctx.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        await page.goto(origin + '/?dest=PR&prod=pvc-panel&lang=' + lang);
        assert.equal(await page.locator('#cBroker').inputValue(), '350');
        assert.equal(await page.locator('#cTax').inputValue(), '10.5');
        assert.deepEqual(errors, []);
      } finally {
        await ctx.close();
      }
    });
  }
});
