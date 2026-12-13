// Klikt een compleet toernooi door in de echte interface (Chromium via Playwright).
// Gebruik: node tests/ui.smoke.js [map-voor-screenshots]
'use strict';
const path = require('path');
const { chromium } = require('playwright');

const FILE = 'file://' + path.join(__dirname, '..', 'darttoernooi.html');
const SHOTS = process.argv[2] || null;
const SCEN = [[8, 2], [13, 4], [24, 6], [37, 4], [37, 6], [13, 2], [24, 2], [8, 6], [37, 2], [24, 4], [8, 4], [13, 6]];

async function hideToast(page) { await page.addStyleTag({ content: '#toast{display:none!important}' }); await page.waitForTimeout(100); }

(async () => {
  const browser = await chromium.launch();
  let fails = 0;
  for (const [N, B] of SCEN) {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true });
    const page = await ctx.newPage();
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    await page.goto(FILE);
    const label = `N=${N} B=${B}`;
    try {
      await page.click('[data-a="go"][data-v="reg"]');
      for (let i = 1; i <= N; i++) { await page.fill('#nameInput', 'Speler ' + i); await page.press('#nameInput', 'Enter'); }
      // dubbele naam -> waarschuwing, annuleren
      await page.fill('#nameInput', 'speler 1'); await page.press('#nameInput', 'Enter');
      await page.waitForSelector('#dlg .dlg'); await page.click('#dlg [data-dv="0"]');
      await page.fill('#nameInput', '');
      const cnt = await page.evaluate(() => window.__dart.state.players.length);
      if (cnt !== N) throw new Error('aantal spelers ' + cnt);
      // verwijderen + ongedaan maken
      await page.click('[data-a="del"]'); await page.click('#btnUndo');
      if (await page.evaluate(() => window.__dart.state.players.length) !== N) throw new Error('undo verwijderen');
      await page.click('[data-a="closeReg"]'); await page.click('#dlg .pri');
      // borden instellen
      while (await page.evaluate(() => window.__dart.state.settings.boards) > B) await page.click('[data-a="step"][data-k="boards"][data-d="-1"]');
      while (await page.evaluate(() => window.__dart.state.settings.boards) < B) await page.click('[data-a="step"][data-k="boards"][data-d="1"]');
      const nProps = await page.locator('[data-a="choose"]').count();
      if (nProps < 3) throw new Error('minder dan 3 voorstellen: ' + nProps);
      if (SHOTS && N === 24 && B === 6) { await hideToast(page); await page.screenshot({ path: path.join(SHOTS, 'voorstellen.png'), fullPage: true }); }
      await page.click('[data-a="choose"]');
      await page.click('[data-a="redraw"]');
      // tik-verplaatsen: speler uit poule A naar poule B
      const before = await page.evaluate(() => window.__dart.state.pools.map(p => p.players.length));
      if (before[0] > 2 && before.length > 1) {
        await page.locator('.pool').nth(0).locator('.chip').first().click();
        await page.locator('.pool').nth(1).locator('.poolh h3').click();
        const after = await page.evaluate(() => window.__dart.state.pools.map(p => p.players.length));
        if (after[0] !== before[0] - 1 || after[1] !== before[1] + 1) throw new Error('verplaatsen werkt niet');
        await page.click('#btnUndo');
        // slepen: wisselen van eerste spelers poule A en B
        const a = page.locator('.pool').nth(0).locator('.chip').first(), b = page.locator('.pool').nth(1).locator('.chip').first();
        const ida = await a.getAttribute('data-pid'), idb = await b.getAttribute('data-pid');
        const ba = await a.boundingBox(), bb = await b.boundingBox();
        await page.mouse.move(ba.x + 10, ba.y + 10); await page.mouse.down();
        await page.mouse.move(ba.x + 40, ba.y + 40, { steps: 5 }); await page.mouse.move(bb.x + 10, bb.y + 10, { steps: 8 }); await page.mouse.up();
        const sw = await page.evaluate(([x, y]) => { const s = window.__dart.state; return s.pools[0].players.includes(y) && s.pools[1].players.includes(x); }, [ida, idb]);
        if (!sw) throw new Error('slepen/wisselen werkt niet');
      }
      if (SHOTS && N === 24 && B === 6) { await hideToast(page); await page.screenshot({ path: path.join(SHOTS, 'poules.png'), fullPage: true }); }
      await page.click('[data-a="startPools"]');
      await page.click('[data-a="go"][data-v="rank"]');
      // eindstanden: per poule alle spelers aantikken (laatste gaat automatisch)
      const P = await page.evaluate(() => window.__dart.state.pools.length);
      for (let i = 0; i < P; i++) {
        const n = await page.evaluate(i => window.__dart.state.pools[i].players.length, i);
        for (let k = 0; k < n - 1; k++) await page.locator(`.rk[data-i="${i}"]:not(.placed)`).first().click();
      }
      // corrigeren: tik een geplaatste speler terug en zet hem weer
      await page.locator('.rk[data-i="0"].placed').first().click();
      await page.locator('.rk[data-i="0"]:not(.placed)').first().click();
      const allDone = await page.evaluate(() => window.__dart.state.pools.every(p => p.ranking.length === p.players.length));
      if (!allDone) throw new Error('niet alle poules afgerond');
      if (SHOTS && N === 24 && B === 6) { await hideToast(page); await page.screenshot({ path: path.join(SHOTS, 'eindstanden.png'), fullPage: true }); }
      await page.click('[data-a="go"][data-v="ko"]');
      await page.click('[data-a="third"][data-k="thirdW"]');
      await page.click('[data-a="genKO"]');
      const checks = await page.locator('.check').allInnerTexts();
      if (!checks.length || checks.some(t => t.includes('Waarschuwing'))) throw new Error('controle: ' + checks.join(' / '));
      if (SHOTS && N === 24 && B === 6) { await hideToast(page); await page.screenshot({ path: path.join(SHOTS, 'schema.png'), fullPage: true }); }
      // spelen via Briefjes
      await page.click('[data-a="go"][data-v="slips"]');
      if (SHOTS && N === 24 && B === 6) {
        await hideToast(page); await page.screenshot({ path: path.join(SHOTS, 'briefjes.png'), fullPage: true });
        await page.click('[data-a="go"][data-v="dash"]'); await page.setViewportSize({ width: 800, height: 1280 });
        await page.locator('.bcard[data-a="match"]').first().click(); await hideToast(page);
        await page.screenshot({ path: path.join(SHOTS, 'staand-uitslag.png') });
        await page.click('#modal .dlg-btns .pri'); await page.setViewportSize({ width: 1280, height: 800 });
        await page.click('[data-a="go"][data-v="slips"]');
      }
      let played = 0, undoTested = false;
      for (let guard = 0; guard < 200; guard++) {
        const btn = page.locator('.slip [data-a="match"].pri').first();
        if (!(await btn.count())) break;
        if (guard === 1) { await page.locator('.slip [data-a="slip"]').first().click(); await page.locator('.slip [data-a="playing"]').first().click(); }
        await btn.click();
        await page.locator('#modal .winbtn').nth(guard % 2).click();
        played++;
        if (!undoTested && played === 3) { await page.click('#btnUndo'); await page.click('#btnRedo'); undoTested = true; }
      }
      const done = await page.evaluate(() => { const s = window.__dart.state, L = window.DartLogic, res = L.koResolve(s); return ['W', 'L'].filter(k => s.ko.brackets[k] && s.ko.brackets[k].size > 1).every(k => L.koBracketState(s, res, k).done); });
      if (!done) throw new Error('niet alle schema\'s uitgespeeld (' + played + ' gespeeld)');
      await page.click('[data-a="go"][data-v="ko"]');
      const champ = await page.locator('.champ').count();
      if (!champ) throw new Error('geen kampioen getoond');
      if (SHOTS && N === 24 && B === 6) { await page.click('[data-a="go"][data-v="dash"]'); await hideToast(page); await page.screenshot({ path: path.join(SHOTS, 'overzicht.png'), fullPage: true }); }
      // herladen: data blijft
      await page.reload();
      const kept = await page.evaluate(() => window.__dart.state.phase);
      if (kept !== 'knockout') throw new Error('data niet bewaard na herladen');
      // export
      await page.click('[data-a="go"][data-v="menu"]');
      const [dl] = await Promise.all([page.waitForEvent('download'), page.click('[data-a="export"]')]);
      const fp = await dl.path(); const json = JSON.parse(require('fs').readFileSync(fp, 'utf8'));
      if (json.state.players.length !== N) throw new Error('export onvolledig');
      // nieuw toernooi + ongedaan
      await page.click('[data-a="newT"]'); await page.click('#dlg .danger');
      if (await page.evaluate(() => window.__dart.state.players.length) !== 0) throw new Error('nieuw toernooi');
      await page.click('#btnUndo');
      if (await page.evaluate(() => window.__dart.state.players.length) !== N) throw new Error('undo nieuw toernooi');
      // import
      await page.click('[data-a="go"][data-v="menu"]');
      await page.click('[data-a="newT"]'); await page.click('#dlg .danger');
      await page.setInputFiles('#importFile', fp); await page.click('#dlg .pri');
      if (await page.evaluate(() => window.__dart.state.players.length) !== N) throw new Error('import');
      if (errors.length) throw new Error('JS-fouten: ' + errors.join(' | '));
      console.log(`OK  ${label}: ${P} poules, ${played} knock-outwedstrijden gespeeld`);
    } catch (e) {
      fails++; console.log(`FOUT ${label}: ${e.message}`);
      if (SHOTS) await hideToast(page); await page.screenshot({ path: path.join(SHOTS, `fout-${N}-${B}.png`), fullPage: true });
    }
    await ctx.close();
  }
  // staand formaat (tablet portret)
  {
    const ctx = await browser.newContext({ viewport: { width: 800, height: 1280 } });
    const page = await ctx.newPage(); await page.goto(FILE);
    if (SHOTS) { await hideToast(page); await page.screenshot({ path: path.join(SHOTS, 'staand-start.png') }); }
    await ctx.close();
  }
  await browser.close();
  console.log(fails ? `${fails} scenario('s) mislukt` : 'Alle UI-scenario\'s geslaagd');
  process.exit(fails ? 1 : 0);
})();
