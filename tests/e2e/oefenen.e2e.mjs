// v2 fase 10: generale repetitie in de browser.
// Oefentoernooi maken (verzonnen, ingecheckte spelers, modus tablet), badge en uitleg, een reservetablet die een
// lopende wedstrijd overneemt (zoals het draaiboek belooft), het draaiboek, niet in de historie, en verwijderen
// ruimt de oefenspelers op.
// Vereist: lokale Supabase met seed (npx supabase db reset) en de app (productiebuild) op http://localhost:3000.
// Gebruik: node tests/e2e/oefenen.e2e.mjs [map-voor-screenshots]
import { createRequire } from 'node:module';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { normaliseer, poulesLoten, plaatsTikken, koGenerate } from '../../packages/dartlogica/src/index.ts';
import { x01Toestand, nieuweBeurt } from '../../packages/dartlogica/src/x01.ts';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASIS = process.env.BASIS_URL || 'http://localhost:3000';
const SB_URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const SHOTS = process.argv[2] || null;
let fouten = 0, checks = 0;
const ok = (c, m) => { checks++; if (c) console.log('  ✓ ' + m); else { fouten++; console.log('  ✗ FOUT: ' + m); } };
const zie = async (loc, ms = 8000) => { try { await loc.first().waitFor({ state: 'visible', timeout: ms }); return true; } catch { return false; } };

const sb = createClient(SB_URL, KEY, { auth: { persistSession: false } });
await sb.auth.signInWithPassword({ email: 'organisator@demo.nl', password: 'darts123' });
async function api(pad, token, body = {}) {
  const r = await fetch(BASIS + '/api/bord' + pad, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: 'Bearer ' + token } : {}), 'X-Forwarded-For': '10.9.' + Math.floor(Math.random() * 250) + '.1' },
    body: JSON.stringify(body),
  });
  return { status: r.status, data: await r.json().catch(() => null) };
}
const bord = (token) => api('', token, { status: { online: true } });
const koppelTablet = async (T, n) => (await api('/koppelen', null, { code: (await sb.rpc('koppelcode_maken', { p_toernooi: T, p_bord: n })).data.code })).data?.token;

const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: SHOTS ? 2 : 1, locale: 'nl-NL' });
const org = await ctx.newPage();
org.on('pageerror', (e) => { fouten++; console.log('  ✗ JS-fout: ' + e.message); });
const shot = async (naam, opties = {}) => { if (SHOTS) await org.screenshot({ path: `${SHOTS}/${naam}.png`, ...opties }); };
await org.goto(BASIS + '/inloggen');
await org.fill('#email', 'organisator@demo.nl'); await org.fill('#wachtwoord', 'darts123');
await org.click('button:has-text("Inloggen")'); await org.waitForURL('**/dashboard');

console.log('Oefentoernooi maken');
ok(await zie(org.locator('[data-oefen-link]')) && await zie(org.locator('[data-draaiboek-link]')), 'dashboard: knoppen Oefentoernooi en Draaiboek');
await org.click('[data-oefen-link]');
await org.waitForURL('**/toernooien/oefenen');
ok(await zie(org.locator('[data-oefenstappen] li')) && (await org.locator('[data-oefenstappen] li').count()) === 7, 'uitleg in 7 stappen');
await shot('01-oefentoernooi-maken');
await org.selectOption('#aantal', '8');
await org.fill('#borden', '2');
await org.click('button:has-text("Oefentoernooi maken")');
await org.waitForURL(/\/toernooien\/[0-9a-f-]{36}/);
const T = org.url().match(/toernooien\/([0-9a-f-]{36})/)[1];
ok(await zie(org.locator('text=Oefentoernooi klaar: 8 spelers')), 'melding: 8 spelers, ingecheckt');
ok(await zie(org.locator('h1 ~ [data-oefen]')) && await zie(org.locator('[data-oefenuitleg]')), 'badge "Oefentoernooi" en uitleg op het overzicht');
ok(await zie(org.locator('a', { hasText: 'Borden' })), 'tab Borden (modus tablet)');
await shot('02-overzicht');
const t = (await sb.from('toernooien').select('naam, oefen, modus, type, status, borden').eq('id', T).single()).data;
ok(t.oefen === true && t.modus === 'tablet' && t.type === 'enkel' && t.status === 'inschrijving' && t.borden === 2, 'toernooi: oefen, tablet, enkel, inschrijving open, 2 borden');
const { data: ins } = await sb.from('inschrijvingen').select('status, aanwezig_op, personen(naam)').eq('toernooi_id', T);
const namen = ins.map((i) => i.personen.naam).sort((x, y) => +x.split(' ')[1] - +y.split(' ')[1]);
ok(ins.length === 8 && ins.every((i) => i.status === 'aangemeld' && i.aanwezig_op), '8 inschrijvingen, allemaal aangemeld en ingecheckt');
ok(namen[0] === 'Oefenspeler 1' && namen[7] === 'Oefenspeler 8', 'namen: Oefenspeler 1 … 8');
await org.goto(BASIS + '/dashboard');
ok(await zie(org.locator('.kaart', { hasText: t.naam }).locator('[data-oefen]')), 'dashboard: badge op de kaart');

console.log('Reservetablet neemt een lopende wedstrijd over (belofte uit het draaiboek)');
const tok1 = await koppelTablet(T, 1);
ok(!!tok1, 'tablet 1 gekoppeld aan bord 1');
let s = (await sb.from('toernooi_stand').select('versie').eq('toernooi_id', T).maybeSingle()).data;
const r = await sb.rpc('toernooi_starten', { p_toernooi: T, p_versie: s?.versie ?? 0 });
ok(!r.error && r.data.ok, 'inschrijving gesloten met de 8 oefenspelers');
s = (await sb.from('toernooi_stand').select('versie, stand').eq('toernooi_id', T).single()).data;
const st = normaliseer(s.stand);
poulesLoten(st, [4, 4], () => 0.42); st.phase = 'poolplay';
for (let i = 0; i < st.pools.length; i++) for (const pid of st.pools[i].players.slice(0, -1)) plaatsTikken(st, i, pid);
st.settings.wCount = 2; st.settings.lCount = 0; koGenerate(st, () => 0.3); st.phase = 'knockout';
await sb.rpc('stand_opslaan', { p_toernooi: T, p_versie: s.versie, p_stand: st, p_label: 'knock-out' });
let a = await bord(tok1);
const w = a.data.weergave.wedstrijd, rij = a.data.wedstrijd;
const partij = (d) => ({ id: d.id, leden: d.leden.length ? d.leden : [d.id] });
const beurten = [];
for (const score of [100, 60, 140]) {
  const nb = nieuweBeurt(x01Toestand({ format: w.format, a: partij(w.a), b: partij(w.b), begint: w.a.id, legStarts: [], beurten }), score);
  beurten.push({ id: randomUUID(), ...nb });
}
const v = await api('/beurten', tok1, { wedstrijd: rij.id, versie: rij.versie, begint: w.a.id, legStarts: [], beurten });
ok(v.data?.wedstrijd?.status === 'bezig' && v.data.wedstrijd.beurten.length === 3, 'tablet 1 is bezig: 3 beurten verstuurd');
const tok2 = await koppelTablet(T, 1);   // Borden → Andere tablet
ok((await bord(tok1)).status !== 200 || (await bord(tok1)).data === null || (await bord(tok1)).data?.apparaat == null, 'de oude tablet is ontkoppeld');
a = await bord(tok2);
ok(a.data?.wedstrijd?.id === rij.id && a.data.wedstrijd.status === 'bezig' && a.data.wedstrijd.beurten.length === 3, 'de reservetablet krijgt dezelfde wedstrijd met de 3 beurten');

console.log('Draaiboek');
await org.goto(BASIS + '/draaiboek');
ok(await zie(org.locator('h1', { hasText: 'Draaiboek' })), 'pagina Draaiboek');
for (const blok of ['vooraf', 'opbouw', 'start', 'storingen', 'afsluiten']) ok(await zie(org.locator(`[data-blok="${blok}"]`)), 'blok ' + blok);
ok((await org.locator('[data-storingen] tbody tr').count()) === 9, '9 storingen met wat je doet');
ok((await org.locator('[data-blok] input[type=checkbox]').count()) >= 30, 'afvinkvakjes: ' + await org.locator('[data-blok] input[type=checkbox]').count());
await org.locator('[data-lijst="vooraf"] input').first().check();
ok(await org.locator('[data-lijst="vooraf"] input').first().isChecked(), 'afvinken werkt');
await shot('03-draaiboek', { fullPage: true });
await org.emulateMedia({ media: 'print' });
ok(!(await org.locator('header').first().isVisible()) && !(await org.locator('button', { hasText: 'Afdrukken' }).isVisible()), 'afdrukken: zonder menu en knop');
if (SHOTS) await org.pdf({ path: `${SHOTS}/draaiboek.pdf`, format: 'A4', printBackground: true }).catch(() => {});
await org.emulateMedia({ media: 'screen' });

console.log('Niet in de historie');
await sb.from('toernooien').update({ status: 'afgerond' }).eq('id', T);
await org.goto(BASIS + '/historie');
await org.waitForLoadState('networkidle');
ok((await org.locator('text=' + t.naam).count()) === 0, 'een afgerond oefentoernooi staat niet in de historie');

console.log('Verwijderen ruimt op');
await org.goto(BASIS + `/toernooien/${T}`);
org.once('dialog', (d) => d.accept());
await org.click('button:has-text("Definitief verwijderen")');
await org.waitForURL('**/dashboard**');
ok((await sb.from('toernooien').select('id').eq('id', T)).data.length === 0, 'oefentoernooi verwijderd');
ok((await sb.from('personen').select('id').like('naam', 'Oefenspeler %')).data.length === 0, 'oefenspelers opgeruimd');
ok((await bord(tok2)).data?.apparaat == null, 'de tablet hangt nergens meer aan');

await b.close();
console.log(`\n${checks - fouten}/${checks} controles geslaagd`);
process.exit(fouten ? 1 : 0);
