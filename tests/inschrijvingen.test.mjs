// Fase 2: inschrijven, wachtlijst, doorschuiven, betalen, inchecken en rechten, tegen de lokale Supabase met seed.
// Gebruik: npx supabase db reset && node tests/inschrijvingen.test.mjs
import { createClient } from '@supabase/supabase-js';

const URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const opts = { auth: { persistSession: false, autoRefreshToken: false } };
let fouten = 0, checks = 0;
function ok(c, msg) { checks++; if (c) console.log('  ✓ ' + msg); else { fouten++; console.log('  ✗ FOUT: ' + msg); } }
async function login(email) {
  const c = createClient(URL, KEY, opts);
  const { error } = await c.auth.signInWithPassword({ email, password: 'darts123' });
  if (error) throw new Error(email + ': ' + error.message);
  return c;
}
const T = { club: '10000000-0000-4000-a000-000000000003', kerst: '10000000-0000-4000-a000-000000000004', bulls: '20000000-0000-4000-a000-000000000001' };
const anon = createClient(URL, KEY, opts);
const org = await login('organisator@demo.nl');
const mw = await login('medewerker@demo.nl');
const bulls = await login('bullseye@demo.nl');
const slug = async (id, c = org) => (await c.from('toernooien').select('publieke_slug').eq('id', id).single()).data.publieke_slug;
const kerstSlug = await slug(T.kerst);
const wachtlijst = async () => (await org.from('inschrijvingen').select('id, wachtlijst_positie, personen(naam)').eq('toernooi_id', T.kerst).eq('status', 'wachtlijst').order('wachtlijst_positie')).data;

console.log('Openbare inschrijfpagina');
let r = await anon.rpc('inschrijfpagina', { p_slug: kerstSlug });
const info = r.data[0];
ok(info.naam === 'Kersttoernooi' && info.open && info.vol && info.aangemeld === 16 && info.organisatie === 'Dartclub De Pijl', 'toont gegevens, open, vol (16/16)');
ok(!('email' in info) && !('schermcode' in info), 'geen geheime of persoonlijke gegevens');
ok((await anon.rpc('inschrijfpagina', { p_slug: 'bestaat-niet' })).data.length === 0, 'onbekende link geeft niets');

console.log('Inschrijven');
r = await anon.rpc('inschrijven', { p_slug: kerstSlug, p_naam: '  Nieuwe   Speler ', p_email: 'Nieuw@Voorbeeld.nl', p_telefoon: '06-12345678' });
ok(!r.error && r.data[0].status === 'wachtlijst' && r.data[0].wachtlijst_positie === 3, 'vol toernooi → wachtlijst positie 3');
const nieuwToken = r.data[0].afmeld_token;
r = await anon.rpc('inschrijven', { p_slug: kerstSlug, p_naam: 'nieuwe speler', p_email: 'ander@voorbeeld.nl', p_telefoon: null });
ok(r.error && r.error.message.includes('al iemand met de naam'), 'dubbele naam geweigerd (ongeacht hoofdletters/spaties)');
r = await anon.rpc('inschrijven', { p_slug: kerstSlug, p_naam: 'Iemand', p_email: 'geen-email', p_telefoon: null });
ok(r.error && r.error.message.includes('geldig e-mailadres'), 'ongeldig e-mailadres geweigerd');
r = await anon.rpc('inschrijven', { p_slug: kerstSlug, p_naam: 'Iemand', p_email: 'a@b.nl', p_telefoon: 'bel me' });
ok(r.error && r.error.message.includes('telefoonnummer'), 'ongeldig telefoonnummer geweigerd');
r = await anon.rpc('inschrijven', { p_slug: await slug(T.bulls, bulls), p_naam: 'X', p_email: 'x@y.nl', p_telefoon: null });
ok(r.error && r.error.message.includes('gesloten'), 'concepttoernooi: inschrijving gesloten');
r = await anon.rpc('inschrijven', { p_slug: await slug(T.club), p_naam: 'X', p_email: 'x@y.nl', p_telefoon: null });
ok(r.error && r.error.message.includes('gesloten'), 'lopend toernooi: inschrijving gesloten');
ok(((await anon.from('inschrijvingen').select('id')).data || []).length === 0, 'anoniem kan inschrijvingen niet lezen');
const p = (await org.from('personen').select('naam').eq('naam', 'Nieuwe Speler')).data;
ok(p.length === 1, 'naam netjes opgeslagen als vaste speler ("Nieuwe Speler")');

console.log('Afmelden en wachtlijst doorschuiven');
const eerste = (await wachtlijst())[0];
let lijst = (await org.from('inschrijvingen').select('id').eq('toernooi_id', T.kerst).eq('status', 'aangemeld').limit(1)).data;
r = await org.rpc('inschrijving_status', { p_id: lijst[0].id, p_status: 'afgemeld' });
ok(!r.error && r.data.length === 1 && r.data[0] === eerste.id, 'afmelden schuift de eerste van de wachtlijst door');
let wl = await wachtlijst();
ok(wl.length === 2 && wl[0].wachtlijst_positie === 1 && wl[1].wachtlijst_positie === 2, 'wachtlijst hernummerd (1, 2)');
r = await anon.rpc('afmeld_info', { p_token: nieuwToken });
ok(r.data[0].naam === 'Nieuwe Speler' && r.data[0].mag_afmelden, 'afmeldlink toont naam en toernooi');
const tweede = wl[0];
lijst = (await org.from('inschrijvingen').select('id, afmeld_token').eq('toernooi_id', T.kerst).eq('status', 'aangemeld').limit(1)).data;
r = await anon.rpc('afmelden_via_token', { p_token: lijst[0].afmeld_token });
ok(!r.error && r.data[0] === tweede.id, 'zelf afmelden via link schuift ook door');
r = await anon.rpc('afmelden_via_token', { p_token: nieuwToken });
ok(!r.error && (await wachtlijst()).length === 0, 'afmelden vanaf de wachtlijst');
r = await anon.rpc('inschrijven', { p_slug: kerstSlug, p_naam: 'Nieuwe Speler', p_email: 'nieuw@voorbeeld.nl', p_telefoon: null });
ok(!r.error && r.data[0].status === 'wachtlijst', 'na afmelden opnieuw inschrijven kan (weer op wachtlijst)');
await org.from('toernooien').update({ max_deelnemers: 20 }).eq('id', T.kerst);
r = await org.rpc('wachtlijst_bijwerken', { p_toernooi: T.kerst });
ok(!r.error && r.data.length === 1 && (await wachtlijst()).length === 0, 'maximum verhoogd → wachtlijst doorgeschoven');

console.log('Medewerker');
const namen = (await mw.from('inschrijvingen').select('personen(naam)').eq('toernooi_id', T.club)).data;
ok(namen.length === 24 && namen.every((n) => n.personen?.naam), 'medewerker ziet de namen van alle 24 spelers');
ok(((await mw.from('personen').select('id')).data || []).length === 24, 'en alleen die spelers, niet de hele spelersbibliotheek');
r = await mw.rpc('inschrijving_toevoegen', { p_toernooi: T.club, p_naam: 'Walk In', p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: 'contant' });
ok(!r.error, 'medewerker voegt speler ter plekke toe');
const walk = (await mw.from('inschrijvingen').select('*').eq('id', r.data).single()).data;
ok(walk.status === 'aangemeld' && walk.aanwezig_op && walk.betaald_op && walk.bron === 'ter_plekke', 'ter plekke: direct betaald en aanwezig');
ok((await mw.from('betalingen').select('methode, bedrag_centen').eq('inschrijving_id', walk.id).single()).data.bedrag_centen === 750, 'betaling vastgelegd met inschrijfgeld');
ok(!(await mw.rpc('inschrijving_aanwezig', { p_id: walk.id, p_aanwezig: false })).error, 'medewerker kan check-in ongedaan maken');
ok(!(await mw.rpc('betaling_ongedaan', { p_id: walk.id })).error, 'medewerker kan betaling terugdraaien');
const w2 = (await mw.from('inschrijvingen').select('aanwezig_op, betaald_op').eq('id', walk.id).single()).data;
ok(!w2.aanwezig_op && !w2.betaald_op, 'beide teruggezet');
ok((await mw.from('betalingen').select('status').eq('inschrijving_id', walk.id).single()).data.status === 'teruggedraaid', 'betaling blijft als "teruggedraaid" in de administratie');
r = await mw.from('inschrijvingen').delete().eq('id', walk.id).select();
ok(r.data.length === 0, 'medewerker kan geen inschrijving verwijderen');
r = await mw.rpc('inschrijving_toevoegen', { p_toernooi: T.kerst, p_naam: 'Ongeoorloofd', p_email: null, p_telefoon: null, p_ter_plekke: true, p_betaald_methode: null });
ok(!!r.error, 'medewerker kan niets in een ander toernooi');
ok(((await mw.from('inschrijvingen').select('id').eq('toernooi_id', T.kerst)).data || []).length === 0, 'medewerker ziet inschrijvingen van een ander toernooi niet');
ok(!!(await mw.rpc('contactgegevens_wissen', { p_toernooi: T.club })).error, 'medewerker kan contactgegevens niet wissen');
r = await mw.rpc('inschrijving_bewerken', { p_id: walk.id, p_naam: 'Walk In Jr', p_email: 'walk@in.nl', p_telefoon: '0612345678' });
ok(!r.error, 'medewerker corrigeert naam en contactgegevens');

console.log('Andere organisator');
ok(((await bulls.from('inschrijvingen').select('id')).data || []).length === 0, 'ziet geen inschrijvingen van een ander');
ok(!!(await bulls.rpc('inschrijving_aanwezig', { p_id: walk.id, p_aanwezig: true })).error, 'kan niet inchecken bij een ander');

console.log('Organisator');
r = await org.rpc('inschrijving_aanwezig', { p_id: walk.id, p_aanwezig: true });
ok(!r.error, 'inchecken');
r = await org.from('inschrijvingen').delete().eq('id', walk.id).select();
ok(r.data.length === 1, 'organisator kan inschrijving verwijderen');
r = await org.rpc('contactgegevens_wissen', { p_toernooi: T.club });
ok(!r.error && r.data === 24, 'contactgegevens van het toernooi gewist (AVG)');
ok(((await org.from('inschrijvingen').select('id').eq('toernooi_id', T.club).not('email', 'is', null)).data || []).length === 0, 'geen e-mailadressen meer over');

console.log(`\n${checks} controles, ${fouten} fouten`);
process.exit(fouten ? 1 : 0);
