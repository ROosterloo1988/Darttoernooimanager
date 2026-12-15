// End-to-end test fase 4: publieksscherm. Een tv (1920×1080, zonder login) volgt het Clubkampioenschap live
// terwijl de wedstrijdtafel speelt: welkom, poule-indeling, poules, knock-out met WR/VR-wissel, nu en straks,
// winnaars. Daarnaast: beheer (instellingen, voorbeeld, nieuwe link), een groot schema (64 spelers) en een telefoon.
// Vereist: lokale Supabase met seed (npx supabase db reset) en de app op http://localhost:3000.
// Gebruik: node tests/e2e/fase4.e2e.mjs [map-voor-screenshots]
import { createRequire } from 'node:module';
import { createClient } from '@supabase/supabase-js';
import * as D from '../../packages/dartlogica/src/index.ts';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASIS = process.env.BASIS_URL || 'http://localhost:3000';
const SB = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const SHOTS = process.argv[2] || null;
let fouten = 0, checks = 0;
function ok(c, msg) { checks++; if (c) console.log('  ✓ ' + msg); else { fouten++; console.log('  ✗ FOUT: ' + msg); } }
const CLUB = '10000000-0000-4000-a000-000000000003', KERST = '10000000-0000-4000-a000-000000000004';

async function sbLogin(email) {
  const c = createClient(SB, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await c.auth.signInWithPassword({ email, password: 'darts123' });
  if (error) throw new Error(error.message);
  return c;
}
const orgSb = await sbLogin('organisator@demo.nl');
const mwSb = await sbLogin('medewerker@demo.nl');
/** Wedstrijdtafel-actie zoals de tablet die doet: stand ophalen, wijzigen, opslaan met versie. */
async function tafel(fn, label = 'Test', t = CLUB) {
  const { data } = await mwSb.from('toernooi_stand').select('versie, stand').eq('toernooi_id', t).single();
  const st = data.stand; fn(st);
  if (st.phase === 'knockout') D.koRefresh(st);
  const r = await mwSb.rpc('stand_opslaan', { p_toernooi: t, p_versie: data.versie, p_stand: st, p_label: label });
  if (r.error || !r.data.ok) throw new Error('opslaan mislukt: ' + (r.error?.message ?? 'versie'));
  return st;
}

const browser = await chromium.launch();
async function sessie(breed, hoog) {
  const ctx = await browser.newContext({ viewport: { width: breed, height: hoog }, deviceScaleFactor: SHOTS ? 1 : 1, locale: 'nl-NL' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => { fouten++; console.log('  ✗ JS-fout: ' + e.message); });
  return { ctx, page };
}
async function zie(loc, ms = 8000) { try { await loc.first().waitFor({ state: 'visible', timeout: ms }); return true; } catch { return false; } }
async function wacht(fn, ms = 8000) { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return Date.now() - t + 1; await new Promise((r) => setTimeout(r, 100)); } return 0; }
const shot = async (page, naam) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${naam}.png` }); };
const pagina = (page) => page.locator('.ps').getAttribute('data-pagina');
async function wachtOpPagina(page, id, ms = 20000) { return wacht(async () => (await pagina(page)) === id, ms); }
/** Past de inhoud binnen het scherm? */
async function past(page) {
  return page.evaluate(() => {
    const b = document.querySelector('.ps-passend-binnen')?.getBoundingClientRect();
    const v = document.querySelector('.ps-inhoud')?.getBoundingClientRect();
    return !!b && !!v && b.left >= v.left - 1 && b.right <= v.right + 1 && b.top >= v.top - 1 && b.bottom <= v.bottom + 1
      && document.documentElement.scrollWidth <= window.innerWidth;
  });
}

const org = await sessie(1280, 860);
await org.page.goto(BASIS + '/inloggen');
await org.page.fill('#email', 'organisator@demo.nl'); await org.page.fill('#wachtwoord', 'darts123');
await org.page.click('button:has-text("Inloggen")'); await org.page.waitForURL('**/dashboard');

console.log('Beheer: schermlink en instellingen');
await org.page.goto(`${BASIS}/toernooien/${CLUB}`);
await org.page.locator('a', { hasText: 'Publieksscherm' }).first().click();
await org.page.waitForURL('**/scherm');
ok(await zie(org.page.locator('a[aria-current="page"]', { hasText: 'Publieksscherm' })), 'tab Publieksscherm in het toernooimenu');
const link = (await org.page.locator('[data-schermlink]').innerText()).trim();
ok(/\/s\/[A-HJKMNP-Z2-9]{6}$/.test(link), 'korte schermlink met code van 6 tekens');
ok(await zie(org.page.locator('iframe[data-voorbeeld-scherm]')), 'voorbeeldweergave in de admin');
const voorbeeld = org.page.frameLocator('iframe[data-voorbeeld-scherm]');
ok(await zie(voorbeeld.locator('[data-toernooinaam]', { hasText: 'Clubkampioenschap' })), 'voorbeeld toont het scherm met toernooinaam');
await org.page.fill('#wisseltijd', '3');
await org.page.click('button:has-text("Schermindeling opslaan")');
ok(await org.page.locator('#wisseltijd').evaluate((e) => !e.checkValidity()), 'wisseltijd onder 5 seconden niet toegestaan');
await org.page.fill('#wisseltijd', '6');
await org.page.click('button:has-text("Schermindeling opslaan")');
ok(await zie(org.page.locator('.melding-ok', { hasText: 'Schermindeling opgeslagen' })), 'wisseltijd 6 seconden opgeslagen');
await zie(org.page.frameLocator('iframe[data-voorbeeld-scherm]').locator('[data-welkom]'));
await shot(org.page, '01-beheer');

console.log('Ongeldige link');
const tv = await sessie(1920, 1080);
await tv.page.goto(BASIS + '/scherm/' + '0'.repeat(64));
ok(await zie(tv.page.locator('h1', { hasText: 'bestaat niet' })), 'onbekende code: nette melding, geen gegevens');

console.log('Vóór de start');
await tv.page.goto(link);
ok(await zie(tv.page.locator('[data-toernooinaam]', { hasText: 'Clubkampioenschap' })), 'tv zonder login: toernooinaam groot bovenaan');
ok(await tv.page.locator('[data-toernooinaam]').evaluate((e) => parseFloat(getComputedStyle(e).fontSize) >= 56), 'toernooinaam minstens 56px op 1080p');
ok(await zie(tv.page.locator('[data-welkom]', { hasText: 'Het toernooi begint binnenkort' })), 'welkomstpagina');
ok(await zie(tv.page.locator('[data-aanwezig-teller]', { hasText: '12 spelers aanwezig' })), '12 spelers aanwezig');
ok(await wacht(async () => (await tv.page.locator('.ps').getAttribute('data-live')) === '1'), 'scherm is live verbonden');
ok(await tv.page.locator('.ps').evaluate((e) => getComputedStyle(e).backgroundImage.includes('gradient') || getComputedStyle(e).backgroundColor !== 'rgb(255, 255, 255)'), 'donker thema');
await shot(tv.page, '02-welkom');
const ins = (await mwSb.from('inschrijvingen').select('id').eq('toernooi_id', CLUB).eq('status', 'aangemeld').is('aanwezig_op', null).limit(1).single()).data;
await mwSb.rpc('inschrijving_aanwezig', { p_id: ins.id, p_aanwezig: true });
let ms = await wacht(async () => (await tv.page.locator('[data-aanwezig-teller]').innerText()).includes('13'), 5000);
ok(ms > 0, `ingecheckte speler verschijnt live op het scherm (${ms} ms)`);

console.log('Poulefase');
await mwSb.rpc('toernooi_starten', { p_toernooi: CLUB, p_versie: 0 });
ok(await zie(tv.page.locator('.ps-melding', { hasText: 'De poule-indeling wordt gemaakt' }), 5000), 'inschrijving gesloten → "De poule-indeling wordt gemaakt"');
ok(await zie(tv.page.locator('.ps-sub', { hasText: '13 deelnemers' })), 'met de 13 deelnemers');
await tafel((st) => { D.poulesLoten(st, D.proposals(13, 6, 10, 2, 2)[0].sizes); st.phase = 'poolplay'; }, 'Poules vastgezet');
ok(await zie(tv.page.locator('[data-poule]'), 5000), 'poules verschijnen op het scherm');
const nPoules = await tv.page.locator('[data-poule]').count();
ok(nPoules >= 3 && await tv.page.locator('[data-poules-klaar="0"]').count() === 1, `${nPoules} poules, 0 klaar`);
ok(await tv.page.locator('[data-poule] .ps-bord').count() === nPoules, 'elke poule met bordnummer');
ok(await past(tv.page), 'poules passen op het scherm');
let st = await tafel((s) => { s.pools[0].ranking = [...s.pools[0].players]; }, 'Eindstand poule A');
ms = await wacht(async () => (await tv.page.locator('[data-poule="A"] .ps-status').innerText()).includes('Klaar'), 5000);
ok(ms > 0, `poule A klaar → binnen enkele seconden zichtbaar (${ms} ms)`);
ok(await tv.page.locator('[data-poule="A"] .dg-WR').count() === 2, 'nummers 1 en 2 van poule A gaan naar de winnaarsronde (WR)');
ok(await tv.page.locator('[data-poules-klaar="1"]').count() === 1, '"1 van … poules klaar"');
await shot(tv.page, '03-poules');

console.log('Knock-out: automatische wissel WR/VR');
st = await tafel((s) => { for (const p of s.pools) p.ranking = [...p.players]; D.koGenerate(s); s.phase = 'knockout'; }, 'Knock-out schema gemaakt');
ok(!!st.ko.brackets.W && !!st.ko.brackets.L, 'knock-out met winnaars- en verliezersronde');
ok(await wachtOpPagina(tv.page, 'W-0', 8000) > 0 || await wachtOpPagina(tv.page, 'L-0', 8000) > 0, 'scherm schakelt over naar het schema');
ok(await wachtOpPagina(tv.page, 'W-0', 20000) > 0 && await zie(tv.page.locator('[data-titel]', { hasText: 'Winnaarsronde' })), 'kop "Winnaarsronde"');
ok(await past(tv.page), 'winnaarsronde past op één scherm');
ok(await zie(tv.page.locator('[data-schema="W"] .st-bord .ps-nu', { hasText: /Bord \d+ · NU/ })), 'wedstrijd die nu bezig is: bordnummer');
ok(await zie(tv.page.locator('[data-schema="W"] .st-bord .ps-mk', { hasText: 'Teller:' })), '… en teller');
await shot(tv.page, '04-winnaarsronde');
const t0 = Date.now();
ok(await wachtOpPagina(tv.page, 'L-0', 9000) > 0, 'wisselt vanzelf naar de verliezersronde');
const wissel = (Date.now() - t0) / 1000;
ok(await zie(tv.page.locator('[data-titel]', { hasText: 'Verliezersronde' })), 'kop "Verliezersronde"');
ok(await past(tv.page), 'verliezersronde past op één scherm');
await shot(tv.page, '05-verliezersronde');
ok(await wachtOpPagina(tv.page, 'nu', 9000) > 0, 'daarna "Nu en straks"');
ok(await tv.page.locator('[data-nu-en-straks] [data-bord]').count() === 6, 'nu en straks: alle 6 borden');
ok(await zie(tv.page.locator('[data-nu-en-straks] .ps-bk.bezet .ps-bk-t', { hasText: 'Teller:' })), 'per bord de huidige wedstrijd met teller');
ok(await past(tv.page), 'nu en straks past op het scherm');
{
  const r0 = D.koResolve(st), rij = r0.list.filter((d) => d.status === 'gereed');
  const bezet = rij.some((d) => st.ko.boards.some((b) => b.matchId && (r0.map[b.matchId].players.some((p) => d.players.includes(p)) || st.ko.m[b.matchId]?.teller && d.players.includes(st.ko.m[b.matchId].teller))));
  ok(await tv.page.locator('[data-straks]').count() === rij.length, `straks aan de beurt: ${rij.length} wedstrijd(en) in de wachtrij`);
  ok(!bezet || await zie(tv.page.locator('[data-wacht-op]')), 'uitleg waarom een wedstrijd nog wacht (speler speelt of telt elders)');
}
await shot(tv.page, '06-nu-en-straks');
const t1 = Date.now();
ok(await wachtOpPagina(tv.page, 'W-0', 9000) > 0, 'en weer terug naar de winnaarsronde');
const duur = (Date.now() - t1) / 1000;
ok(duur > 4 && duur < 8.5, `wisseltijd ingesteld op 6 s, gemeten ${duur.toFixed(1)} s`);
void wissel;

console.log('Uitslagen live');
const opBord = st.ko.boards.find((b) => b.matchId && b.matchId.startsWith('W'))?.matchId;
const res0 = D.koResolve(st), w0 = res0.map[opBord];
await tafel((s) => D.koSetWinner(s, opBord, w0.players[0]), 'Winnaar');
ms = await wacht(async () => (await tv.page.locator(`[data-wedstrijd="${opBord}"]`).getAttribute('data-status')) === 'gespeeld', 5000);
ok(ms > 0, `uitslag ${opBord} binnen enkele seconden op het scherm (${ms} ms)`);
ok(await zie(tv.page.locator(`[data-wedstrijd="${opBord}"] .ps-sp.win`, { hasText: '✓ ' + D.spelerNaam(st, w0.players[0]) })), 'winnaar gemarkeerd met ✓');
ok(await tv.page.locator(`[data-wedstrijd="${opBord}"] .ps-sp.verlies`).count() === 1, 'verliezer doorgestreept');

console.log('Vaste pagina (tweede scherm)');
const tv2 = await sessie(1280, 720);
await tv2.page.goto(link + '?pagina=vr');
ok(await wachtOpPagina(tv2.page, 'L-0', 8000) > 0, '?pagina=vr toont de verliezersronde');
await new Promise((r) => setTimeout(r, 7000));
ok((await pagina(tv2.page)) === 'L-0' && await tv2.page.locator('.ps-voortgang').count() === 0, 'blijft staan, geen wissel');
await tv2.ctx.close();

console.log('Winnaars aan het eind');
await tafel((s) => {
  for (let i = 0; i < 200 && !D.koKlaar(s); i++) {
    const res = D.koResolve(s);
    const d = res.list.find((x) => x.status === 'bord') || res.list.find((x) => x.status === 'gereed');
    D.koSetWinner(s, d.id, d.players[1]);
  }
}, 'Alles gespeeld');
st = (await mwSb.from('toernooi_stand').select('stand').eq('toernooi_id', CLUB).single()).data.stand;
const kampioen = D.koBracketState(st, D.koResolve(st), 'W').champion;
ok(await wachtOpPagina(tv.page, 'winnaars', 20000) > 0, 'winnaarspagina verschijnt');
ok(await zie(tv.page.locator('[data-winnaars] .ps-win-W .p1', { hasText: D.spelerNaam(st, kampioen) })), `winnaar winnaarsronde groot in beeld: ${D.spelerNaam(st, kampioen)}`);
ok(await zie(tv.page.locator('[data-winnaars] .ps-win-L .p1')), 'winnaar verliezersronde groot in beeld');
ok(await tv.page.locator('[data-winnaars] .ps-win-W .p1').evaluate((e) => e.getBoundingClientRect().height >= 60), 'winnaarsnaam goed leesbaar (groot)');
ok(await past(tv.page), 'winnaarspagina past op het scherm');
await shot(tv.page, '07-winnaars');

console.log('Groot schema: 64 spelers');
const groot = D.nieuweStand('Kersttoernooi', 0);
groot.players = D.range(64).map((i) => ({ id: 'g' + i, name: ['Jan', 'Piet', 'Kees', 'Henk', 'Bart', 'Ruud', 'Wim', 'Gert'][i % 8] + ' ' + ['de Vries', 'Jansen', 'Bakker', 'Visser', 'Smit', 'Meijer', 'Mulder', 'Bos'][Math.floor(i / 8)] }));
Object.assign(groot.settings, { boards: 8, wCount: 4, lCount: 0 });
D.poulesLoten(groot, Array(16).fill(4)); groot.phase = 'poolplay';
for (const p of groot.pools) p.ranking = [...p.players];
D.koGenerate(groot); groot.phase = 'knockout'; D.koRefresh(groot);
for (let i = 0; i < 20; i++) { const d = D.koResolve(groot).list.find((x) => x.status === 'bord'); D.koSetWinner(groot, d.id, d.players[0]); }
const rg = await orgSb.rpc('stand_opslaan', { p_toernooi: KERST, p_versie: 0, p_stand: groot, p_label: 'Test groot schema' });
ok(rg.data?.ok, 'stand met 64 spelers in de winnaarsronde opgeslagen');
const kerstCode = (await orgSb.from('toernooien').select('schermcode').eq('id', KERST).single()).data.schermcode;
await tv.page.goto(BASIS + '/scherm/' + kerstCode);
const regel = async () => tv.page.locator('.ps-sp').first().evaluate((e) => e.getBoundingClientRect().height);
ok(await wachtOpPagina(tv.page, 'W-0', 8000) > 0 && await zie(tv.page.locator('[data-titel]', { hasText: 'Winnaarsronde – deel 1 van 4' })), '64 spelers, eerste ronde nog bezig: per kwart (deel 1 van 4)');
ok(await tv.page.locator('[data-wedstrijd^="W:0:"]').count() === 8, '8 wedstrijden van de eerste ronde per deel');
ok(await past(tv.page), 'deel past op het scherm');
let hoogte = await regel();
ok(hoogte >= 30, `namen goed leesbaar op afstand (regelhoogte ${Math.round(hoogte)} px)`);
await shot(tv.page, '08-groot-schema-kwart');
ok(await wachtOpPagina(tv.page, 'W-1', 25000) > 0 && await zie(tv.page.locator('[data-titel]', { hasText: 'deel 2 van 4' })), 'wisselt vanzelf naar deel 2');
// eerste ronde uitspelen: daarna per helft, vanaf de tweede ronde
const rg2 = await orgSb.rpc('stand_opslaan', { p_toernooi: KERST, p_versie: 1, p_label: 'Eerste ronde gespeeld', p_stand: (() => {
  for (let i = 0; i < 40; i++) { const d = D.koResolve(groot).list.find((x) => x.r === 0 && x.br === 'W' && x.ready && !x.winner); if (!d) break; D.koSetWinner(groot, d.id, d.players[1]); }
  return groot;
})() });
ok(rg2.data?.ok, 'eerste ronde (1/32 finale) helemaal gespeeld');
ok(await zie(tv.page.locator('[data-titel]', { hasText: /Winnaarsronde – (bovenste|onderste) helft/ }), 6000), 'nu per helft');
ok(await zie(tv.page.locator('[data-vanaf]', { hasText: '1/32 finale is gespeeld' })), 'melding dat de gespeelde ronde is weggelaten');
ok(await tv.page.locator('[data-wedstrijd^="W:0:"]').count() === 0 && await tv.page.locator('[data-wedstrijd^="W:1:"]').count() === 8, 'getoond vanaf de zestiende finale, 8 per kolom');
ok(await past(tv.page), 'helft past op het scherm');
hoogte = await regel();
ok(hoogte >= 30, `regelhoogte ${Math.round(hoogte)} px`);
await wachtOpPagina(tv.page, 'W-0', 50000);
await shot(tv.page, '09-groot-schema-helft');

console.log('Telefoon');
const tel = await sessie(390, 844);
await tel.page.goto(link);
ok(await zie(tel.page.locator('[data-toernooinaam]')), 'scherm opent op een telefoon');
ok(await past(tel.page), 'geen horizontaal scrollen, inhoud past');
ok(await tel.page.locator('[data-toernooinaam]').evaluate((e) => {
  const r = document.createRange(); r.selectNodeContents(e);
  const t = r.getBoundingClientRect(), b = e.getBoundingClientRect();
  return t.right <= Math.min(b.right, window.innerWidth) + 1 && !e.textContent.includes('…');
}), 'toernooinaam volledig leesbaar (niet afgekapt)');
await shot(tel.page, '10-telefoon');
await tel.ctx.close();

console.log('Nieuwe schermlink');
await tv.page.goto(link);
ok(await zie(tv.page.locator('[data-toernooinaam]')), 'tv weer op het Clubkampioenschap');
await new Promise((r) => setTimeout(r, 1500));
org.page.once('dialog', (d) => d.accept());
await org.page.click('button:has-text("Nieuwe link maken")');
ok(await zie(org.page.locator('.melding-ok', { hasText: 'Nieuwe schermlink gemaakt' })), 'organisator maakt een nieuwe link');
const nieuweLink = (await org.page.locator('[data-schermlink]').innerText()).trim();
ok(nieuweLink !== link, 'link is veranderd');
ok(await zie(tv.page.locator('h1', { hasText: 'niet meer beschikbaar' }), 6000), 'oude scherm meldt direct dat de link niet meer werkt');
await tv.page.goto(nieuweLink);
ok(await zie(tv.page.locator('[data-toernooinaam]', { hasText: 'Clubkampioenschap' })), 'nieuwe link werkt');

await browser.close();
console.log(`\n${checks} controles, ${fouten} fout(en)`);
process.exit(fouten ? 1 : 0);
