const { chromium } = require('playwright');
exports.open = async (opts = {}) => {
  const browser = await chromium.launch(opts.args ? { args: opts.args } : {});
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1280, height: 800 }, hasTouch: !!opts.touch, deviceScaleFactor: 1, ...(opts.perm ? { permissions: opts.perm } : {}) });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => { if (m.text().startsWith('[math')) console.log(m.text()); if (m.type() === 'error') errors.push('console: ' + m.text().slice(0, 300)); });
  await page.addInitScript(([extra, news]) => {
    const s = Object.assign({ newsOn: '0', newsSeen: news, tourList: '1', tourNote: '1', fingerChosen: '1', onboarded: '1', quoteOn: '0', lang: 'it', wordCheck: '0' }, extra || {});
    for (const k in s) if (s[k] === null) localStorage.removeItem(k); else localStorage.setItem(k, s[k]);
    globalThis.__hwMock = (n) => { const p = globalThis.__plan || {}; const v = p[n]; return Array.isArray(v) ? (v.length > 1 ? v.shift() : v[0]) : v ?? 'abc'; };
  }, [opts.ls, process.env.NEWS || '1.9.03']);
  await page.goto('http://localhost:' + (process.env.PORT || 4199) + '/');
  await page.waitForTimeout(2000);
  return { browser, page, errors };
};
exports.ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) process.exitCode = 1; };
exports.draw = async (page, pts) => { await page.mouse.move(pts[0][0], pts[0][1]); await page.mouse.down(); for (const p of pts.slice(1)) await page.mouse.move(p[0], p[1], { steps: 3 }); await page.mouse.up(); await page.waitForTimeout(40); };
