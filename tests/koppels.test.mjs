// v2 fase 2: koppeltoernooien in de database (inschrijven, inchecken per speler, betalen, starten, vervangen,
// afronden en historie per speler), tegen de lokale Supabase met seed.
// Gebruik: npx supabase db reset && node tests/koppels.test.mjs
import { createClient } from '@supabase/supabase-js';
import { eindresultaten, normaliseer, poulesLoten, plaatsTikken, koGenerate, koResolve, koSetWinner, koKlaar } from '../packages/dartlogica/src/index.ts';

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
const anon = createClient(URL, KEY, opts);
const org = await login('organisator@demo.nl');
const { data: { user } } = await org.auth.getUser();

console.log('Toernooi aanmaken');
let r = await org.from('toernooien').insert({ eigenaar_id: user.id, naam: 'Koppeltest', datum: '2027-01-10', borden: 2, type: 'koppels', inschrijfgeld_centen: 250, inschrijfgeld_per: 'persoon', status: 'inschrijving' }).select('id, publieke_slug, type, modus').single();
ok(!r.error && r.data.type === 'koppels' && r.data.modus === 'handmatig', 'koppeltoernooi, modus standaard handmatig');
const T = r.data.id, slug = r.data.publieke_slug;
const oud = (await org.from('toernooien').select('type, modus').eq('id', '10000000-0000-4000-a000-000000000004').single()).data;
ok(oud.type === 'enkel' && oud.modus === 'handmatig', 'bestaande toernooien: enkel en handmatig');

console.log('Openbaar inschrijven als koppel');
r = await anon.rpc('inschrijfpagina', { p_slug: slug });
ok(r.data[0].type === 'koppels' && r.data[0].inschrijfgeld_per === 'persoon', 'inschrijfpagina kent het type');
r = await anon.rpc('inschrijven', { p_slug: slug, p_naam: 'Alleen Ik', p_email: 'a@b.nl', p_telefoon: null });
ok(r.error?.message.includes('koppeltoernooi'), 'enkel inschrijven in een koppeltoernooi geweigerd');
r = await anon.rpc('inschrijven_koppel', { p_slug: slug, p_naam1: 'Kees Koppel', p_naam2: 'Koen Koppel', p_team: '', p_email: 'kk@voorbeeld.nl', p_telefoon: null });
ok(!r.error && r.data[0].status === 'aangemeld', 'koppel ingeschreven');
const kk = r.data[0].inschrijving_id;
r = await anon.rpc('inschrijven_koppel', { p_slug: slug, p_naam1: 'Ander', p_naam2: 'koen  koppel', p_team: '', p_email: 'x@voorbeeld.nl', p_telefoon: null });
ok(r.error?.message.includes('staat al ingeschreven'), 'speler kan niet in twee koppels');
r = await anon.rpc('inschrijven_koppel', { p_slug: slug, p_naam1: 'Zelfde', p_naam2: 'zelfde', p_team: '', p_email: 'x@voorbeeld.nl', p_telefoon: null });
ok(r.error?.message.includes('twee verschillende'), 'twee keer dezelfde speler geweigerd');
r = await anon.rpc('afmeld_info', { p_token: (await org.from('inschrijvingen').select('afmeld_token').eq('id', kk).single()).data.afmeld_token });
ok(r.data[0].naam === 'Kees Koppel & Koen Koppel', 'afmeldpagina toont "Kees Koppel & Koen Koppel"');

console.log('Door de organisatie en ter plekke');
const koppels = [['Anna', 'Bert', 'De Pijlen'], ['Cor', 'Dirk', null], ['Els', 'Fred', null], ['Gijs', 'Hans', null], ['Ivo', 'Jan', 'Bullseyes']];
const ids = [];
for (const [a, b, team] of koppels) {
  r = await org.rpc('koppel_toevoegen', { p_toernooi: T, p_naam1: a, p_naam2: b, p_team: team, p_email: null, p_telefoon: null, p_ter_plekke: a === 'Ivo', p_betaald_methode: a === 'Ivo' ? 'contant' : null });
  if (r.error) console.log(r.error.message);
  ids.push(r.data);
}
ok(ids.every(Boolean), '5 koppels toegevoegd');
let rij = (await org.from('inschrijvingen').select('aanwezig_op, betaald_op, team_naam, inschrijving_leden(aanwezig_op)').eq('id', ids[4]).single()).data;
ok(rij.aanwezig_op && rij.inschrijving_leden.every((l) => l.aanwezig_op), 'ter plekke: beide spelers en koppel aanwezig');
const bet = (await org.from('betalingen').select('bedrag_centen').eq('inschrijving_id', ids[4]).single()).data;
ok(bet.bedrag_centen === 500, 'inschrijfgeld per persoon: koppel betaalt 2 × € 2,50');
r = await org.from('toernooien').update({ type: 'enkel' }).eq('id', T).select('id');
ok(r.error?.message.includes('kan niet meer wijzigen'), 'type ligt vast zodra er inschrijvingen zijn');

console.log('Inchecken per speler');
const leden = async (id) => (await org.from('inschrijving_leden').select('id, positie, persoon_id, aanwezig_op, actief_tot').eq('inschrijving_id', id).order('positie')).data;
let l = await leden(ids[0]);
await org.rpc('lid_aanwezig', { p_lid: l[0].id, p_aanwezig: true });
rij = (await org.from('inschrijvingen').select('aanwezig_op').eq('id', ids[0]).single()).data;
ok(!rij.aanwezig_op, 'één speler binnen: koppel nog niet aanwezig');
await org.rpc('lid_aanwezig', { p_lid: l[1].id, p_aanwezig: true });
rij = (await org.from('inschrijvingen').select('aanwezig_op').eq('id', ids[0]).single()).data;
ok(!!rij.aanwezig_op, 'beide spelers binnen: koppel aanwezig');
await org.rpc('lid_aanwezig', { p_lid: l[1].id, p_aanwezig: false });
rij = (await org.from('inschrijvingen').select('aanwezig_op').eq('id', ids[0]).single()).data;
ok(!rij.aanwezig_op, 'partner uitgecheckt: koppel niet meer aanwezig');
for (const id of [ids[0], ids[1], ids[2], ids[3], kk]) await org.rpc('inschrijving_aanwezig', { p_id: id, p_aanwezig: true });
ok((await org.from('inschrijvingen').select('id').eq('toernooi_id', T).not('aanwezig_op', 'is', null)).data.length === 6, 'hele koppel inchecken zet beide spelers: 6 koppels aanwezig');

console.log('Bewerken vóór de start');
r = await org.rpc('koppel_bewerken', { p_id: ids[1], p_naam1: 'Cor', p_naam2: 'Daan', p_team: 'Team CD', p_email: null, p_telefoon: null });
ok(!r.error, 'naam gecorrigeerd en teamnaam gezet');
r = await org.rpc('koppel_bewerken', { p_id: ids[1], p_naam1: 'Cor', p_naam2: 'Anna', p_team: null, p_email: null, p_telefoon: null });
ok(r.error?.message.includes('staat al ingeschreven'), 'speler uit een ander koppel geweigerd');

console.log('Starten');
let s = (await org.from('toernooi_stand').select('versie').eq('toernooi_id', T).maybeSingle()).data;
r = await org.rpc('toernooi_starten', { p_toernooi: T, p_versie: s?.versie ?? 0 });
ok(!r.error && r.data.ok, 'inschrijving gesloten');
let st = r.data.stand;
ok(st.players.length === 6 && st.players.every((p) => p.leden?.length === 2), 'stand: 6 deelnemers, elk met 2 leden');
ok(st.players.some((p) => p.name === 'De Pijlen') && st.players.some((p) => p.name === 'Kees Koppel & Koen Koppel') && st.players.some((p) => p.name === 'Team CD'), 'namen: teamnaam of "Jan & Piet"');
ok(st.players.find((p) => p.name === 'De Pijlen').id === ids[0], 'deelnemer-id = inschrijving');

console.log('Speler vervangen tijdens het toernooi');
r = await org.rpc('koppel_bewerken', { p_id: ids[2], p_naam1: 'Els', p_naam2: 'Frits', p_team: null, p_email: null, p_telefoon: null });
ok(r.error?.message.includes('Speler vervangen'), 'na de start: namen wijzigen alleen via vervangen');
r = await org.rpc('koppel_speler_vervangen', { p_id: ids[2], p_positie: 2, p_naam: 'Frits' });
ok(!r.error, 'Fred vervangen door Frits');
l = await leden(ids[2]);
const nu = l.filter((x) => !x.actief_tot), weg = l.filter((x) => x.actief_tot);
ok(nu.length === 2 && weg.length === 1 && nu.every((x) => x.aanwezig_op), 'oude speler bewaard (actief_tot), invaller direct aanwezig');
s = (await org.from('toernooi_stand').select('versie, stand').eq('toernooi_id', T).single()).data;
ok(s.stand.players.find((p) => p.id === ids[2]).name === 'Els & Frits', 'stand bijgewerkt: "Els & Frits"');
ok(s.stand.players.find((p) => p.id === ids[2]).leden.includes(nu.find((x) => x.positie === 2).persoon_id), 'stand: leden bijgewerkt');
const stap = (await org.from('toernooi_stappen').select('label').eq('toernooi_id', T).order('id', { ascending: false }).limit(1).single()).data;
ok(stap.label.includes('Fred → Frits'), 'vervangen staat als stap in het logboek (ongedaan te maken)');

console.log('Handmatig uitspelen en afronden');
st = normaliseer(s.stand);
poulesLoten(st, [3, 3], () => 0.42);
st.phase = 'poolplay';
for (let i = 0; i < st.pools.length; i++) for (const pid of st.pools[i].players.slice(0, -1)) plaatsTikken(st, i, pid);   // de laatste volgt vanzelf
st.settings.wCount = 2; st.settings.lCount = 0;
ok(koGenerate(st, () => 0.3) === true, 'knock-out gemaakt met koppels als deelnemers');
st.phase = 'knockout';
for (let k = 0; k < 10 && !koKlaar(st); k++) for (const d of koResolve(st).list) if (d.ready && !d.winner && !d.bye) koSetWinner(st, d.id, d.players[0]);
ok(koKlaar(st), 'knock-out uitgespeeld');
r = await org.rpc('stand_opslaan', { p_toernooi: T, p_versie: s.versie, p_stand: st, p_label: 'test' });
ok(!r.error && r.data.ok, 'stand opgeslagen');
const res = eindresultaten(st);
r = await org.rpc('toernooi_afronden', { p_toernooi: T, p_resultaten: res });
ok(!r.error && r.data === 13, 'afgerond: 13 resultaatregels (6 koppels × 2 + de vervangen speler)');
const hist = (await org.from('toernooi_resultaten').select('persoon_id, inschrijving_id, team_naam, personen(naam)').eq('toernooi_id', T)).data;
const fred = hist.find((h) => h.personen.naam === 'Fred');
ok(fred && fred.inschrijving_id === ids[2] && fred.team_naam === 'Els & Frits', 'vervangen speler (Fred) staat in de historie bij zijn koppel');
const anna = hist.find((h) => h.personen.naam === 'Anna');
ok(anna.team_naam === 'De Pijlen', 'teamnaam in de historie');

console.log('Opruimen');
await org.from('toernooien').update({ status: 'bezig' }).eq('id', T);
ok((await org.from('toernooi_resultaten').select('persoon_id').eq('toernooi_id', T)).data.length === 0, 'heropenen wist de resultaten (ook bij koppels)');
await org.from('toernooien').delete().eq('id', T);
const over = (await org.from('personen').select('naam').in('naam', ['Anna', 'Bert', 'Fred', 'Frits', 'Koen Koppel'])).data;
ok(over.length === 0, 'toernooi verwijderd: losse spelers (ook tweede spelers) opgeruimd');

console.log(`\n${checks} controles, ${fouten} fouten`);
process.exit(fouten ? 1 : 0);
