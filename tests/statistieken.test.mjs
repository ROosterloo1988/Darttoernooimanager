// Statistieken van spelers: afronden ongedaan maken wist de resultaten, verwijderen ruimt losse spelers op.
// Gebruik: npx supabase db reset && node tests/statistieken.test.mjs
import { createClient } from '@supabase/supabase-js';
import { execFileSync } from 'node:child_process';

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

const VOORJAAR = '10000000-0000-4000-a000-000000000001';
const org = await login('organisator@demo.nl');
const bulls = await login('bullseye@demo.nl');
const resultaten = async (t) => (await org.from('toernooi_resultaten').select('persoon_id, ronde, eindplaats, poule, poule_bord, poule_plek, bereikt').eq('toernooi_id', t)).data || [];
const personen = async () => (await org.from('personen').select('id, inschrijvingen(toernooi_id), toernooi_resultaten(toernooi_id)')).data || [];

const KERST = '10000000-0000-4000-a000-000000000004';
const voor = await resultaten(VOORJAAR);
// de demo-gegevens hebben voor dit oude toernooi alleen resultaten; zet de spelers er ook als inschrijving in,
// en één van hen ook bij het kersttoernooi
// (rechtstreeks in de lokale database: inschrijven gaat normaal via de inschrijfpagina)
execFileSync('docker', ['exec', 'supabase_db_Darttoernooimanager', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', '-c', `
  insert into public.inschrijvingen (toernooi_id, persoon_id, status)
    select '${VOORJAAR}', persoon_id, 'aangemeld' from public.toernooi_resultaten where toernooi_id = '${VOORJAAR}';
  insert into public.inschrijvingen (toernooi_id, persoon_id, status) values ('${KERST}', '${voor[0].persoon_id}', 'aangemeld') on conflict do nothing;`]);

console.log('Afronden ongedaan maken');
ok(voor.length === 8, 'afgerond toernooi heeft 8 resultaten');
await org.from('toernooien').update({ status: 'bezig' }).eq('id', VOORJAAR);
ok((await resultaten(VOORJAAR)).length === 0, 'na ongedaan maken zijn de resultaten weg (tellen niet meer mee)');
const pers = await personen();
ok(voor.every((r) => pers.some((p) => p.id === r.persoon_id)), 'de spelers zelf blijven bestaan (ze staan nog ingeschreven)');
const terug = voor.map((r) => ({ pid: r.persoon_id, poule: r.poule, poule_bord: r.poule_bord, poule_plek: r.poule_plek, ronde: r.ronde, bereikt: r.bereikt, eindplaats: r.eindplaats }));
const { data: n, error } = await org.rpc('toernooi_afronden', { p_toernooi: VOORJAAR, p_resultaten: terug });
ok(!error && n === 8 && (await resultaten(VOORJAAR)).length === 8, 'opnieuw afronden legt de resultaten weer vast');
await org.from('toernooien').update({ naam: 'Voorjaarstoernooi' }).eq('id', VOORJAAR);
ok((await resultaten(VOORJAAR)).length === 8, 'andere wijzigingen aan een afgerond toernooi laten de resultaten staan');

console.log('Inschrijving verwijderen');
execFileSync('docker', ['exec', 'supabase_db_Darttoernooimanager', 'psql', '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-q', '-c', `
  with p as (insert into public.personen (eigenaar_id, naam) values
    ('00000000-0000-4000-a000-000000000002', 'Alleen Voorjaar Een'), ('00000000-0000-4000-a000-000000000002', 'Alleen Voorjaar Twee') returning id),
  i as (insert into public.inschrijvingen (toernooi_id, persoon_id, status) select '${VOORJAAR}', id, 'aangemeld' from p)
  insert into public.toernooi_resultaten (toernooi_id, persoon_id, bereikt) select '${VOORJAAR}', id, 'Poule' from p;`]);
const alleenHier = (await personen()).filter((p) => p.inschrijvingen.length === 1 && p.inschrijvingen[0].toernooi_id === VOORJAAR
  && p.toernooi_resultaten.every((r) => r.toernooi_id === VOORJAAR));
const ookElders = (await personen()).filter((p) => p.inschrijvingen.some((i) => i.toernooi_id === VOORJAAR) && p.inschrijvingen.some((i) => i.toernooi_id !== VOORJAAR));
ok(alleenHier.length >= 2 && ookElders.length >= 1, `testgegevens: ${alleenHier.length} spelers alleen in dit toernooi, ${ookElders.length} ook elders`);
await org.from('inschrijvingen').delete().eq('toernooi_id', VOORJAAR).eq('persoon_id', alleenHier[0].id);
const na1 = await personen();
ok(!na1.some((p) => p.id === alleenHier[0].id), 'speler zonder andere toernooien is verwijderd (ook de resultaten)');
ok((await resultaten(VOORJAAR)).length === 9, 'resultaat van die speler is weg');

console.log('Toernooi verwijderen');
ok(!((await bulls.from('toernooien').delete().eq('id', VOORJAAR).select('id')).data || []).length, 'een andere organisator kan het niet verwijderen');
const { data: weg } = await org.from('toernooien').delete().eq('id', VOORJAAR).select('id');
ok(weg?.length === 1, 'organisator verwijdert het toernooi');
const na2 = await personen();
ok(alleenHier.slice(1).every((p) => !na2.some((q) => q.id === p.id)), 'spelers die alleen aan dit toernooi meededen zijn weg');
ok(ookElders.every((p) => na2.some((q) => q.id === p.id)), 'spelers die ook aan andere toernooien meedoen blijven');
ok(na2.every((p) => p.toernooi_resultaten.every((r) => r.toernooi_id !== VOORJAAR)), 'geen resultaten van het verwijderde toernooi meer');
ok(na2.every((p) => p.inschrijvingen.length + p.toernooi_resultaten.length > 0), 'geen losse spelers zonder toernooi');

console.log(`\n${checks} controles, ${fouten} fouten`);
process.exit(fouten ? 1 : 0);
