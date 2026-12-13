// Fase 3: toernooistand in de database (starten, versiebeheer, ongedaan/opnieuw, afronden, rechten).
// Gebruik: npx supabase db reset && node tests/stand.test.mjs
import { createClient } from '@supabase/supabase-js';
import * as D from '../packages/dartlogica/src/index.ts';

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
const stand = async (c = org) => (await c.from('toernooi_stand').select('versie, stand').eq('toernooi_id', T.club).maybeSingle()).data;

console.log('Rechten');
let r = await anon.rpc('toernooi_starten', { p_toernooi: T.club, p_versie: 0 });
ok(r.error, 'anoniem kan niet starten');
r = await bulls.rpc('toernooi_starten', { p_toernooi: T.club, p_versie: 0 });
ok(r.error && r.error.message.includes('Geen toegang'), 'andere organisator kan niet starten');
r = await bulls.rpc('stand_opslaan', { p_toernooi: T.club, p_versie: 0, p_stand: {}, p_label: 'x' });
ok(r.error && r.error.message.includes('Geen toegang'), 'andere organisator kan niet opslaan');
r = await org.from('toernooi_stand').upsert({ toernooi_id: T.club, versie: 99, stand: {} });
ok(r.error, 'stand kan niet rechtstreeks (zonder versiebeheer) geschreven worden');

console.log('Starten met alleen aanwezige spelers');
const aanwezig = (await org.from('inschrijvingen').select('persoon_id, personen(naam)').eq('toernooi_id', T.club).eq('status', 'aangemeld').not('aanwezig_op', 'is', null)).data;
r = await mw.rpc('toernooi_starten', { p_toernooi: T.club, p_versie: 0 });
ok(!r.error && r.data.ok, 'medewerker sluit de inschrijving' + (r.error ? ': ' + r.error.message : ''));
let s = await stand();
ok(s.versie === 1 && s.stand.phase === 'pools', 'stand staat op poule-indeling, versie 1');
ok(s.stand.players.length === aanwezig.length && aanwezig.length === 12, `precies de ${aanwezig.length} aanwezige spelers`);
ok(s.stand.players.every((p) => aanwezig.some((a) => a.persoon_id === p.id && a.personen.naam === p.name)), 'spelers-id = persoon-id, met naam');
ok(s.stand.settings.boards === 6 && s.stand.settings.wCount === 2 && s.stand.settings.bestOfFinal === 5, 'instellingen uit het toernooi overgenomen');
ok(D.isGeldigeStand(s.stand), 'stand heeft het formaat van de offline app');
ok((await org.from('toernooien').select('status').eq('id', T.club).single()).data.status === 'bezig', 'toernooi staat op bezig');
r = await org.rpc('toernooi_starten', { p_toernooi: T.club, p_versie: 1 });
ok(r.error && r.error.message.includes('al gesloten'), 'nogmaals starten kan niet');
r = await org.rpc('toernooi_starten', { p_toernooi: T.kerst, p_versie: 0 });
ok(r.error && r.error.message.includes('Minimaal 4 aanwezige'), 'zonder aanwezige spelers niet starten');

console.log('Versiebeheer (twee tablets tegelijk)');
const a = structuredClone(s.stand);
D.poulesLoten(a, D.proposals(12, 6, 10, 2, 2)[0].sizes);
r = await org.rpc('stand_opslaan', { p_toernooi: T.club, p_versie: 1, p_stand: a, p_label: 'Voorstel gekozen' });
ok(r.data?.ok && r.data.versie === 2, 'tablet 1 slaat op → versie 2');
const b = structuredClone(s.stand); b.settings.minutes = 12;
r = await mw.rpc('stand_opslaan', { p_toernooi: T.club, p_versie: 1, p_stand: b, p_label: 'Minuten' });
ok(r.data && r.data.ok === false && r.data.versie === 2 && r.data.stand.pools.length > 0, 'tablet 2 met oude versie krijgt de actuele stand terug');
r = await mw.rpc('stand_opslaan', { p_toernooi: T.club, p_versie: 2, p_stand: { ...r.data.stand, settings: { ...r.data.stand.settings, minutes: 12 } }, p_label: 'Minuten per wedstrijd: 12' });
ok(r.data?.ok && r.data.versie === 3, 'tablet 2 voert de actie opnieuw uit op de nieuwe stand');
r = await org.rpc('stand_opslaan', { p_toernooi: T.club, p_versie: 3, p_stand: { v: 2, players: 'x' }, p_label: 'x' });
ok(r.error && r.error.message.includes('Ongeldige'), 'ongeldige stand geweigerd');

console.log('Ongedaan maken en opnieuw');
let stappen = (await mw.from('toernooi_stappen').select('label, ongedaan').eq('toernooi_id', T.club).order('id')).data;
ok(stappen.map((x) => x.label).join('|') === 'Inschrijving gesloten (12 aanwezig)|Voorstel gekozen|Minuten per wedstrijd: 12', 'stappen worden bijgehouden (ook voor de medewerker zichtbaar)');
r = await org.rpc('stand_ongedaan', { p_toernooi: T.club });
ok(r.data.ok && r.data.label === 'Minuten per wedstrijd: 12' && r.data.stand.settings.minutes === 10 && r.data.versie === 4, 'ongedaan: minuten terug naar 10');
r = await mw.rpc('stand_ongedaan', { p_toernooi: T.club });
ok(r.data.ok && r.data.stand.pools.length === 0, 'nog eens ongedaan (andere tablet): poules weg');
r = await org.rpc('stand_opnieuw', { p_toernooi: T.club });
ok(r.data.ok && r.data.label === 'Voorstel gekozen' && r.data.stand.pools.length > 0, 'opnieuw: poules terug');
r = await org.rpc('stand_opnieuw', { p_toernooi: T.club });
ok(r.data.ok && r.data.stand.settings.minutes === 12, 'opnieuw: minuten weer 12');
r = await org.rpc('stand_opnieuw', { p_toernooi: T.club });
ok(r.data.ok === false && r.data.melding === 'Niets om opnieuw te doen', 'niets meer om opnieuw te doen');
s = await stand();
await org.rpc('stand_ongedaan', { p_toernooi: T.club });
s = await stand();
const c2 = structuredClone(s.stand); c2.settings.minutes = 15;
await org.rpc('stand_opslaan', { p_toernooi: T.club, p_versie: s.versie, p_stand: c2, p_label: 'Minuten per wedstrijd: 15' });
r = await org.rpc('stand_opnieuw', { p_toernooi: T.club });
ok(r.data.ok === false, 'na een nieuwe stap is "opnieuw" vervallen');

console.log('Toernooi spelen en afronden');
s = await stand();
const st = s.stand;
st.phase = 'poolplay';
st.pools.forEach((p) => { p.ranking = p.players.slice(); });
ok(D.koGenerate(st) === true, 'knock-outschema gemaakt');
st.phase = 'knockout';
for (let g = 0; g < 200; g++) {
  const d = D.koResolve(st).list.find((x) => x.status === 'bord');
  if (!d) break;
  D.koSetWinner(st, d.id, d.players[0]);
}
ok(D.koKlaar(st), 'alle wedstrijden gespeeld');
r = await org.rpc('stand_opslaan', { p_toernooi: T.club, p_versie: s.versie, p_stand: st, p_label: 'Uitslagen' });
ok(r.data?.ok, 'stand opgeslagen');
const resultaten = D.eindresultaten(st);
const vreemd = { pid: '00000000-0000-4000-a000-00000000dead', poule: 'Z', poule_bord: 1, poule_plek: 1, ronde: 'WR', bereikt: 'Winnaar', eindplaats: 1 };
r = await bulls.rpc('toernooi_afronden', { p_toernooi: T.club, p_resultaten: resultaten });
ok(r.error, 'andere organisator kan niet afronden');
r = await mw.rpc('toernooi_afronden', { p_toernooi: T.club, p_resultaten: [...resultaten, vreemd] });
ok(!r.error && r.data === 12, 'medewerker rondt af: 12 resultaten (onbekende speler genegeerd)' + (r.error ? ': ' + r.error.message : ''));
const res = (await org.from('toernooi_resultaten').select('*').eq('toernooi_id', T.club)).data;
ok(res.length === 12 && res.filter((x) => x.ronde === 'WR' && x.eindplaats === 1).length === 1, 'één winnaar winnaarsronde in de historie');
ok(res.every((x) => x.poule && x.poule_plek >= 1 && x.poule_bord >= 1), 'poule, plek en bord voor iedereen');
ok((await org.from('toernooien').select('status').eq('id', T.club).single()).data.status === 'afgerond', 'toernooi staat op afgerond');
r = await org.rpc('toernooi_afronden', { p_toernooi: T.club, p_resultaten: resultaten });
ok(r.data === 12 && (await org.from('toernooi_resultaten').select('persoon_id').eq('toernooi_id', T.club)).data.length === 12, 'opnieuw afronden vervangt de resultaten');
ok(((await bulls.from('toernooi_stand').select('versie').eq('toernooi_id', T.club)).data || []).length === 0, 'andere organisator kan de stand niet lezen');
ok(((await bulls.from('toernooi_stappen').select('id').eq('toernooi_id', T.club)).data || []).length === 0, 'andere organisator kan de stappen niet lezen');

console.log(`\n${checks} controles, ${fouten} fouten`);
process.exit(fouten ? 1 : 0);
