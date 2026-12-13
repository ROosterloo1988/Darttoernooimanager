// Maakt voorbeeld-PDF's van alle afdrukdocumenten (24 deelnemers, 4 borden).
// Gebruik: node tests/print.pdf.js <uitvoermap>
'use strict';
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const FILE = 'file://' + path.join(__dirname, '..', 'darttoernooi.html');
const OUT = process.argv[2] || path.join(__dirname, '..', 'voorbeelden');
fs.mkdirSync(OUT, { recursive: true });

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto(FILE);
  // toernooi opzetten met de logica van de app zelf
  await page.evaluate(() => {
    const L = window.DartLogic;
    const names = ['Jan de Vries', 'Piet Bakker', 'Kees Jansen', 'Henk Visser', 'Truus Smit', 'Ria Mulder', 'Bert de Boer', 'Gerard Bos', 'Annie Vos', 'Wim Peters', 'Joop Hendriks', 'Marco van Dijk', 'Sandra Kok', 'Dirk Meijer', 'Ellen de Graaf', 'Ruud Willems', 'Freek Dekker', 'Ingrid Brouwer', 'Harry Kuipers', 'Sjaak Post', 'Monique Vermeulen', 'Klaas Prins', 'Lies van Leeuwen', 'Erik Huisman'];
    let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const st = { v: 1, name: 'Kroegtoernooi De Roos', phase: 'poolplay', created: Date.now(), seq: 25, players: names.map((n, i) => ({ id: 'p' + (i + 1), name: n })),
      settings: { boards: 4, minutes: 10, wCount: 2, lCount: 2, thirdW: true, thirdL: false, bestOfPool: 3, bestOfKO: 3, bestOfFinal: 5, slipStats: true }, plan: { sizes: [6, 6, 6, 6] }, pools: [], ko: null };
    const ids = L.shuffle(st.players.map(p => p.id), rnd), b = L.assignBoards([6, 6, 6, 6], 4);
    st.pools = [0, 1, 2, 3].map(i => ({ name: L.poolName(i), board: b[i], players: ids.slice(i * 6, i * 6 + 6), ranking: [] }));
    localStorage.setItem('darttoernooi.v1.pool', JSON.stringify(st));
    st.pools.forEach(p => { p.ranking = L.shuffle(p.players, rnd); });
    L.koGenerate(st, rnd); st.phase = 'knockout';
    // een paar wedstrijden spelen
    for (let k = 0; k < 5; k++) { const bd = st.ko.boards.find(x => x.matchId); const d = L.koResolve(st).map[bd.matchId]; L.koSetWinner(st, d.id, d.players[k % 2]); }
    localStorage.setItem('darttoernooi.v1', JSON.stringify(st));
  });
  await page.reload();
  const docs = [['poolOverview', null, 'poule-indeling'], ['poolSheets', 'all', 'poulebladen'], ['poolSlips', 'all', 'wedstrijdbriefjes-poules'], ['koSlips', null, 'wedstrijdbriefjes-knockout'], ['bracketW', null, 'schema-winnaarsronde'], ['bracketL', null, 'schema-verliezersronde'], ['blank', null, 'lege-wedstrijdbriefjes']];
  const land = { bracketW: 1, bracketL: 1 };
  for (const [doc, arg, file] of docs) {
    // voorbeeldscherm in de app
    await page.evaluate(([doc, arg]) => { document.body.classList.remove('printing'); }, [doc, arg]);
    await page.click('[data-a="go"][data-v="print"]');
    const btn = page.locator(`[data-a="openDoc"][data-doc="${doc}"]` + (arg ? `[data-arg="${arg}"]` : ':not([data-arg])')).first();
    await btn.click();
    await page.waitForSelector('.pr-preview');
    if (doc === 'poolSlips' || doc === 'bracketW') await page.screenshot({ path: path.join(OUT, 'scherm-voorbeeld-' + file + '.png') });
    await page.evaluate(([doc, arg]) => window.__dart.preparePrint({ doc, arg }), [doc, arg]);
    await page.pdf({ path: path.join(OUT, file + '.pdf'), preferCSSPageSize: true, printBackground: true });
    await page.evaluate(() => document.body.classList.remove('printing'));
    await page.click('[data-a="closePreview"]');
    console.log('PDF:', file);
  }
  // lege formulieren (vooraf printen)
  const LEEG = path.join(OUT, 'leeg'); fs.mkdirSync(LEEG, { recursive: true });
  const blanks = [['blankRegister', null, 'inschrijflijst'], ['blankOverview', null, 'poule-indeling-leeg'], ['blank', null, 'wedstrijdbriefjes-leeg']];
  for (const n of [3, 4, 5, 6, 7, 8]) { blanks.push(['blankPoolSheet', n, 'pouleblad-' + n + '-spelers']); blanks.push(['blankPoolSlips', n, 'poulebriefjes-' + n + '-spelers']); }
  for (const n of [4, 8, 16, 32]) blanks.push(['blankBracket', n, 'knockout-' + n + '-spelers']);
  for (const [doc, arg, file] of blanks) {
    await page.click('[data-a="go"][data-v="print"]');
    await page.locator(`[data-a="openDoc"][data-doc="${doc}"]` + (arg ? `[data-arg="${arg}"]` : '')).first().click();
    await page.waitForSelector('.pr-preview');
    await page.evaluate(([doc, arg]) => window.__dart.preparePrint({ doc, arg: arg == null ? null : String(arg) }), [doc, arg]);
    await page.pdf({ path: path.join(LEEG, file + '.pdf'), preferCSSPageSize: true, printBackground: true });
    await page.evaluate(() => document.body.classList.remove('printing'));
    await page.click('[data-a="closePreview"]');
    console.log('Leeg:', file);
  }
  // thema-wissel
  await page.click('#btnTheme');
  const t = await page.evaluate(() => document.documentElement.dataset.theme);
  if (t !== 'donker') errors.push('thema wisselt niet');
  await page.click('[data-a="go"][data-v="dash"]');
  await page.screenshot({ path: path.join(OUT, 'scherm-donker.png') });
  await page.click('#btnTheme');
  await browser.close();
  if (errors.length) { console.log('FOUTEN:', errors); process.exit(1); }
  console.log('Klaar');
})();
