// Test de webapp-versie: service worker, manifest en offline openen.
// Gebruik: node tests/pwa.test.js
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const ROOT = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.svg': 'image/svg+xml' };
const srv = http.createServer((req, res) => {
  let f = decodeURIComponent(req.url.split('?')[0]); if (f.endsWith('/')) f += 'index.html';
  const fp = path.join(ROOT, f);
  if (!fp.startsWith(ROOT) || !fs.existsSync(fp)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(fp)] || 'application/octet-stream' }); fs.createReadStream(fp).pipe(res);
});
(async () => {
  await new Promise(r => srv.listen(0, '127.0.0.1', r));
  const url = 'http://127.0.0.1:' + srv.address().port + '/';
  const browser = await chromium.launch();
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  let fail = 0; const ok = (c, m) => { console.log((c ? 'OK   ' : 'FOUT ') + m); if (!c) fail++; };
  await page.goto(url);
  await page.waitForURL(/darttoernooi\.html/);
  await page.waitForFunction(() => navigator.serviceWorker && navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => {});
  ok(await page.evaluate(() => !!navigator.serviceWorker.controller), 'service worker actief');
  const man = await page.evaluate(async () => { const l = document.querySelector('link[rel=manifest]'); const r = await fetch(l.href); return r.json(); });
  ok(man.name === 'Darttoernooi' && man.display === 'standalone' && man.icons.length >= 3, 'manifest geldig');
  for (const ic of man.icons) { const st = await page.evaluate(async s => (await fetch(s)).status, ic.src); ok(st === 200, 'icoon ' + ic.src); }
  // gegevens invoeren
  await page.click('[data-a="go"][data-v="reg"]');
  await page.fill('#nameInput', 'Offline Test'); await page.press('#nameInput', 'Enter');
  await page.click('[data-a="go"][data-v="menu"]');
  ok((await page.locator('text=App installeren').count()) > 0, 'installatiekaart zichtbaar in Beheer');
  // offline
  await ctx.setOffline(true);
  await page.reload();
  ok(await page.evaluate(() => window.__dart && window.__dart.state.players.some(p => p.name === 'Offline Test')), 'app opent offline met bewaarde gegevens');
  await page.goto(url).catch(() => {});
  await page.waitForURL(/darttoernooi\.html/, { timeout: 5000 }).catch(() => {});
  ok(page.url().endsWith('darttoernooi.html') && await page.evaluate(() => !!window.__dart), 'startpagina offline doorgestuurd naar app');
  ok(!errors.length, 'geen JS-fouten' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await browser.close(); srv.close();
  process.exit(fail ? 1 : 0);
})();
