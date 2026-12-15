// Fase 5: sponsoren en logo's. Opslag (eigen map), sponsorbibliotheek, keuze per toernooi, hoofdsponsor,
// scherminstellingen en de gegevens die het publieksscherm krijgt.
// Gebruik: npx supabase db reset && node tests/sponsoren.test.mjs
import fs from 'node:fs';
import { createClient } from '@supabase/supabase-js';
import * as S from '../packages/dartlogica/src/scherm.ts';

const URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
let fouten = 0, checks = 0;
function ok(c, msg) { checks++; if (c) console.log('  ✓ ' + msg); else { fouten++; console.log('  ✗ FOUT: ' + msg); } }
async function login(email) {
  const c = createClient(URL, KEY, opts);
  const { data, error } = await c.auth.signInWithPassword({ email, password: 'darts123' });
  if (error) throw new Error(email + ': ' + error.message);
  c.uid = data.user.id;
  return c;
}
const wacht = (ms) => new Promise((r) => setTimeout(r, ms));
const CLUB = '10000000-0000-4000-a000-000000000003', BULLS_T = '20000000-0000-4000-a000-000000000001';
const LOGOS = new globalThis.URL('./fixtures/logos/', import.meta.url);
const bestand = (n) => fs.readFileSync(new globalThis.URL(n, LOGOS));
const anon = createClient(URL, KEY, opts);
const org = await login('organisator@demo.nl');
const mw = await login('medewerker@demo.nl');
const bulls = await login('bullseye@demo.nl');
const opslag = (c) => c.storage.from('logos');

console.log('Paginalogica sponsorscherm');
const inst = S.schermInstellingen({ wisseltijd: 20, nu_en_straks: true });
ok(inst.sponsorbalk && inst.sponsorscherm && inst.sponsorscherm_elke === 3 && inst.thema === 'donker', 'oudere instellingen aangevuld met standaardwaarden');
ok([1, 2, 3, 4, 5, 6].map((w) => S.sponsorschermNa(w, inst, 2)).join() === 'false,false,true,false,false,true', 'sponsorscherm na elke 3e wissel');
ok(![1, 2, 3].some((w) => S.sponsorschermNa(w, inst, 0)), 'zonder sponsoren geen sponsorscherm');
ok(![1, 2, 3].some((w) => S.sponsorschermNa(w, { ...inst, sponsorscherm: false }, 2)), 'sponsorscherm uit → nooit');
ok([1, 2].every((w) => S.sponsorschermNa(w, { ...inst, sponsorscherm_elke: 1 }, 1)), 'elke wissel → altijd');

console.log('Opslag: logo\'s in de eigen map');
let r = await opslag(org).upload(`${org.uid}/test-korrel.png`, bestand('bakkerij-de-korrel.png'), { contentType: 'image/png' });
ok(!r.error, 'organisator uploadt een PNG in de eigen map');
r = await opslag(org).upload(`${bulls.uid}/inbraak.png`, bestand('bakkerij-de-korrel.png'), { contentType: 'image/png' });
ok(r.error, 'niet in de map van een andere organisator');
r = await opslag(anon).upload(`${org.uid}/anoniem.png`, bestand('bakkerij-de-korrel.png'), { contentType: 'image/png' });
ok(r.error, 'anoniem kan niets uploaden');
r = await opslag(org).upload(`${org.uid}/tekst.txt`, Buffer.from('hallo'), { contentType: 'text/plain' });
ok(r.error, 'alleen afbeeldingen (geen tekstbestand)');
r = await opslag(org).upload(`${org.uid}/groot.png`, Buffer.alloc(2 * 1024 * 1024 + 10), { contentType: 'image/png' });
ok(r.error, 'maximaal 2 MB');
const publiek = opslag(anon).getPublicUrl(`${org.uid}/test-korrel.png`).data.publicUrl;
let res = await fetch(publiek);
ok(res.status === 200 && res.headers.get('content-type') === 'image/png', 'logo is openbaar te bekijken (voor scherm en inschrijfpagina)');
r = await opslag(bulls).remove([`${org.uid}/test-korrel.png`]);
res = await fetch(publiek);
ok(res.status === 200, 'een andere organisator kan het logo niet verwijderen');
r = await opslag(org).upload(`${org.uid}/test-trap.svg`, bestand('fietsenmaker-trap.svg'), { contentType: 'image/svg+xml' });
ok(!r.error, 'SVG mag ook');
await opslag(org).upload(`${org.uid}/test-roos.jpg`, bestand('cafe-de-roos.jpg'), { contentType: 'image/jpeg' });
await opslag(bulls).upload(`${bulls.uid}/bulls.png`, bestand('autobedrijf-snelweg.png'), { contentType: 'image/png' });

console.log('Sponsorbibliotheek');
r = await org.from('sponsoren').insert([
  { eigenaar_id: org.uid, naam: 'Bakkerij De Korrel', website: 'https://korrel.example', logo_pad: `${org.uid}/test-korrel.png` },
  { eigenaar_id: org.uid, naam: 'Fietsenmaker Trap', logo_pad: `${org.uid}/test-trap.svg` },
  { eigenaar_id: org.uid, naam: 'Café De Roos', logo_pad: `${org.uid}/test-roos.jpg` },
]).select('id, naam');
ok(!r.error && r.data.length === 3, 'drie sponsoren toegevoegd');
const sp = Object.fromEntries((r.data ?? []).map((x) => [x.naam, x.id]));
r = await org.from('sponsoren').insert({ eigenaar_id: org.uid, naam: 'Fout', logo_pad: `${bulls.uid}/bulls.png` });
ok(r.error, 'logo uit de map van een ander kan niet');
r = await org.from('sponsoren').insert({ eigenaar_id: bulls.uid, naam: 'Fout', logo_pad: `${bulls.uid}/bulls.png` });
ok(r.error, 'geen sponsor aanmaken voor een andere organisator');
r = await org.from('sponsoren').insert({ eigenaar_id: org.uid, naam: 'Fout', website: 'javascript:alert(1)', logo_pad: `${org.uid}/test-korrel.png` });
ok(r.error, 'website moet met http(s) beginnen');
const bs = await bulls.from('sponsoren').insert({ eigenaar_id: bulls.uid, naam: 'Bullseye Bier', logo_pad: `${bulls.uid}/bulls.png` }).select('id').single();
ok(!bs.error, 'tweede organisator heeft een eigen bibliotheek');
ok((await bulls.from('sponsoren').select('id')).data.length === 1, 'tweede organisator ziet alleen zijn eigen sponsor');
ok((await mw.from('sponsoren').select('id')).data.length === 0, 'medewerker ziet de bibliotheek van de organisator niet');
ok(((await anon.from('sponsoren').select('id')).data ?? []).length === 0, 'anoniem ziet geen sponsoren');

console.log('Sponsoren per toernooi');
const code = (await org.from('toernooien').select('schermcode').eq('id', CLUB).single()).data.schermcode;
const ontvangen = [];
let kanaal;
for (let poging = 1; poging <= 5 && !kanaal; poging++) {
  const k = anon.channel('scherm:' + code).on('broadcast', { event: 'wijziging' }, (b) => ontvangen.push(b.payload.soort));
  const st = await new Promise((res2) => { k.subscribe((s) => { if (s !== 'CLOSED') res2(s); }); setTimeout(() => res2('TIMEOUT'), 8000); });
  if (st === 'SUBSCRIBED') kanaal = k; else { await anon.removeChannel(k); await wacht(2000); }
}
ok(!!kanaal, 'scherm luistert mee');
async function seintje(soort, ms = 5000) { const t = Date.now(); while (Date.now() - t < ms) { if (ontvangen.includes(soort)) return Date.now() - t; await wacht(50); } return -1; }
// opwarmen: na een database-reset start de realtime-dienst zijn replicatie pas bij het eerste kanaal
for (let i = 0; i < 10 && !ontvangen.length; i++) {
  await org.from('toernooien').update({ locatie: 'Sporthal De Brug' }).eq('id', CLUB);
  await seintje('toernooi', 1500);
}

r = await mw.rpc('toernooi_sponsoren_zetten', { p_toernooi: CLUB, p_sponsoren: [sp['Café De Roos']], p_hoofdsponsor: null });
ok(r.error, 'medewerker kan de sponsoren niet kiezen');
r = await org.rpc('toernooi_sponsoren_zetten', { p_toernooi: CLUB, p_sponsoren: [bs.data.id], p_hoofdsponsor: null });
ok(r.error, 'sponsor van een andere organisator kan niet');
r = await org.rpc('toernooi_sponsoren_zetten', { p_toernooi: CLUB, p_sponsoren: [sp['Café De Roos']], p_hoofdsponsor: sp['Bakkerij De Korrel'] });
ok(r.error && r.error.message.includes('hoofdsponsor'), 'hoofdsponsor moet ook gekozen zijn');
r = await bulls.rpc('toernooi_sponsoren_zetten', { p_toernooi: CLUB, p_sponsoren: [], p_hoofdsponsor: null });
ok(r.error, 'andere organisator kan niets aan dit toernooi doen');
r = await org.rpc('toernooi_sponsoren_zetten', { p_toernooi: CLUB, p_sponsoren: [sp['Café De Roos'], sp['Fietsenmaker Trap']], p_hoofdsponsor: null });
ok(!r.error && ((await org.from('toernooi_sponsoren').select('hoofdsponsor').eq('toernooi_id', CLUB)).data || []).filter((x) => x.hoofdsponsor === false).length === 2, 'sponsoren kiezen zonder hoofdsponsor kan ook');
ontvangen.length = 0;
r = await org.rpc('toernooi_sponsoren_zetten', { p_toernooi: CLUB, p_sponsoren: [sp['Café De Roos'], sp['Bakkerij De Korrel'], sp['Fietsenmaker Trap']], p_hoofdsponsor: sp['Bakkerij De Korrel'] });
let ms = await seintje('sponsoren');
ok(!r.error, 'organisator kiest drie sponsoren met hoofdsponsor');
ok(ms >= 0, `scherm krijgt direct een seintje (${ms} ms)`);
r = await org.from('toernooi_sponsoren').insert({ toernooi_id: CLUB, sponsor_id: sp['Fietsenmaker Trap'], hoofdsponsor: true });
ok(r.error, 'maar één hoofdsponsor per toernooi');
r = await mw.from('toernooi_sponsoren').select('sponsor_id');
ok(r.data?.length === 3, 'medewerker ziet welke sponsoren gekozen zijn');
r = await mw.from('sponsoren').select('naam');
ok(r.data?.length === 3 && !r.data.some((x) => x.naam === 'Bullseye Bier'), 'medewerker kan van de gekozen sponsoren naam en logo lezen, niet de rest');

let d = (await anon.rpc('scherm_ophalen', { p_code: code })).data;
ok(d.sponsoren.length === 3, 'scherm krijgt de 3 gekozen sponsoren');
ok(d.sponsoren[0].naam === 'Bakkerij De Korrel' && d.sponsoren[0].hoofdsponsor, 'hoofdsponsor staat voorop');
ok(d.sponsoren.slice(1).map((x) => x.naam).join() === 'Café De Roos,Fietsenmaker Trap', 'daarna in de gekozen volgorde');
ok(d.sponsoren.every((x) => x.logo && !('website' in x)), 'alleen naam en logo (niet meer dan nodig)');

ontvangen.length = 0;
await org.from('sponsoren').update({ naam: 'Café De Rozen' }).eq('id', sp['Café De Roos']);
ms = await seintje('sponsoren');
ok(ms >= 0 && (await anon.rpc('scherm_ophalen', { p_code: code })).data.sponsoren.some((x) => x.naam === 'Café De Rozen'), `naam van een sponsor gewijzigd → scherm bijgewerkt (${ms} ms)`);

console.log('Organisatielogo');
r = await org.from('profielen').update({ logo_pad: `${bulls.uid}/bulls.png` }).eq('id', org.uid).select('id');
ok(r.error, 'organisatielogo moet in de eigen map staan');
await opslag(org).upload(`${org.uid}/organisatie.png`, bestand('dc-de-pijl.png'), { contentType: 'image/png' });
ontvangen.length = 0;
r = await org.from('profielen').update({ logo_pad: `${org.uid}/organisatie.png` }).eq('id', org.uid).select('id');
ms = await seintje('toernooi');
ok(!r.error && ms >= 0, `organisatielogo ingesteld → seintje naar lopende schermen (${ms} ms)`);
ok((await anon.rpc('scherm_ophalen', { p_code: code })).data.logo === `${org.uid}/organisatie.png`, 'scherm krijgt het organisatielogo');
const slug = (await org.from('toernooien').select('publieke_slug').eq('id', CLUB).single()).data.publieke_slug;
ok((await anon.rpc('inschrijfpagina', { p_slug: slug })).data[0].logo_pad === `${org.uid}/organisatie.png`, 'inschrijfpagina krijgt het organisatielogo');

console.log('Scherminstellingen');
const basis = (await org.from('toernooien').select('scherm').eq('id', CLUB).single()).data.scherm;
ok(basis.sponsorbalk === true && basis.sponsorscherm_elke === 3 && basis.thema === 'donker' && basis.accent === '#ffffff', 'bestaande toernooien kregen de standaardinstellingen');
const probeer = async (wijz) => (await org.from('toernooien').update({ scherm: { ...basis, ...wijz } }).eq('id', CLUB).select('id')).error;
ok(await probeer({ thema: 'roze' }), 'onbekend thema geweigerd');
ok(await probeer({ accent: 'red' }), 'kleur moet #rrggbb zijn');
ok(await probeer({ sponsorscherm_elke: 0 }), 'sponsorscherm elke 0 wissels geweigerd');
ok(await probeer({ sponsorscherm_duur: 500 }), 'sponsorscherm langer dan 120 s geweigerd');
ok(await probeer({ sponsorbalk_stijl: 'knipperen' }), 'onbekende balkstijl geweigerd');
ok(!(await probeer({ thema: 'groen', accent: '#ffcc00', sponsorbalk_stijl: 'schuiven', sponsorscherm_elke: 2, sponsorscherm_duur: 8 })), 'geldige instellingen opgeslagen');
ok((await anon.rpc('scherm_ophalen', { p_code: code })).data.scherm.thema === 'groen', 'scherm krijgt het thema');
r = await mw.from('toernooien').update({ scherm: { ...basis, thema: 'rood' } }).eq('id', CLUB).select('id');
ok(!r.data?.length, 'medewerker kan het thema niet wijzigen');

console.log('Sponsor verwijderen');
ontvangen.length = 0;
await org.from('sponsoren').delete().eq('id', sp['Fietsenmaker Trap']);
ms = await seintje('sponsoren');
d = (await anon.rpc('scherm_ophalen', { p_code: code })).data;
ok(d.sponsoren.length === 2 && ms >= 0, `verwijderde sponsor verdwijnt uit het toernooi en van het scherm (${ms} ms)`);
await anon.removeChannel(kanaal);
void BULLS_T;

console.log(`\n${checks} controles, ${fouten} fout(en)`);
process.exit(fouten ? 1 : 0);
