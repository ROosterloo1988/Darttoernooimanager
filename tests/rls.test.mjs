// Controleert de rechten (Row Level Security) tegen de lokale Supabase met de demo-accounts uit supabase/seed.sql.
// Gebruik: npx supabase db reset && node tests/rls.test.mjs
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

const T = { voorjaar: '10000000-0000-4000-a000-000000000001', club: '10000000-0000-4000-a000-000000000003', kerst: '10000000-0000-4000-a000-000000000004', bulls: '20000000-0000-4000-a000-000000000001' };
const ID = { org: '00000000-0000-4000-a000-000000000002', bulls: '00000000-0000-4000-a000-000000000003', mw: '00000000-0000-4000-a000-000000000004' };

const anon = createClient(URL, KEY, opts);
const org = await login('organisator@demo.nl');
const bulls = await login('bullseye@demo.nl');
const mw = await login('medewerker@demo.nl');
const adm = await login('beheerder@demo.nl');

console.log('Anoniem');
ok(((await anon.from('toernooien').select('id')).data || []).length === 0, 'ziet geen toernooien');
ok(((await anon.from('profielen').select('id')).data || []).length === 0, 'ziet geen profielen');

console.log('Organisator');
let r = await org.from('toernooien').select('id, naam');
ok(r.data.length === 4 && !r.data.some(t => t.id === T.bulls), 'ziet alleen eigen 4 toernooien');
r = await org.from('profielen').select('id');
ok(r.data.length === 2 && r.data.some(p => p.id === ID.mw), 'ziet eigen profiel en dat van zijn medewerker');
await org.from('profielen').update({ rol: 'beheerder' }).eq('id', ID.org);
ok((await org.from('profielen').select('rol').eq('id', ID.org).single()).data.rol === 'organisator', 'kan zichzelf geen beheerder maken');
r = await org.from('toernooien').update({ naam: 'Gekaapt' }).eq('id', T.bulls).select();
ok(r.data.length === 0, 'kan toernooi van een ander niet wijzigen');
r = await org.from('toernooien').insert({ eigenaar_id: ID.bulls, naam: 'Vals', datum: '2027-01-01' });
ok(!!r.error, 'kan geen toernooi op naam van een ander aanmaken');
r = await org.from('toernooien').insert({ eigenaar_id: ID.org, naam: 'Testtoernooi', datum: '2027-01-01', borden: 3 }).select().single();
ok(!r.error && r.data.schermcode.length === 64, 'kan eigen toernooi aanmaken (met lange schermcode)');
const nieuwId = r.data.id;
ok(((await org.from('toernooi_resultaten').select('persoon_id').eq('toernooi_id', T.voorjaar)).data || []).length === 8, 'ziet resultaten van eigen toernooi');

console.log('Andere organisator');
r = await bulls.from('toernooien').select('id');
ok(r.data.length === 1 && r.data[0].id === T.bulls, 'ziet alleen eigen toernooi');
ok(((await bulls.from('personen').select('id')).data || []).length === 0, 'ziet geen spelers van een ander');
ok(((await bulls.from('toernooi_resultaten').select('persoon_id')).data || []).length === 0, 'ziet geen resultaten van een ander');

console.log('Medewerker');
r = await mw.from('toernooien').select('id');
ok(r.data.length === 1 && r.data[0].id === T.club, 'ziet alleen het toernooi waar hij medewerker is');
r = await mw.from('toernooien').update({ naam: 'Gewijzigd' }).eq('id', T.club).select();
ok(r.data.length === 0, 'kan toernooigegevens niet wijzigen');
r = await mw.from('toernooien').delete().eq('id', T.club).select();
ok(r.data.length === 0, 'kan toernooi niet verwijderen');
r = await mw.from('toernooi_medewerkers').delete().eq('toernooi_id', T.club).select();
ok(r.data.length === 0, 'kan medewerkers niet verwijderen');
r = await mw.from('toernooi_stand').insert({ toernooi_id: T.club, stand: { v: 1 } });
ok(r.error, 'kan de toernooistand niet rechtstreeks schrijven (alleen via versiebeheer)');
r = await mw.rpc('stand_opslaan', { p_toernooi: T.club, p_versie: 0, p_stand: {}, p_label: 'test' });
ok(!r.error && r.data.ok, 'mag de toernooistand bijwerken via versiebeheer (bedienen)');
r = await mw.from('toernooi_stand').delete().eq('toernooi_id', T.club).select();
ok(r.data.length === 0, 'kan de toernooistand niet verwijderen');

console.log('Uitnodigingen');
r = await org.from('uitnodigingen').insert({ toernooi_id: T.kerst, email: 'Bullseye@demo.nl', aangemaakt_door: ID.org }).select().single();
ok(!r.error, 'organisator maakt uitnodiging');
const token = r.data.token;
r = await anon.rpc('uitnodiging_info', { p_token: token });
ok(r.data && r.data[0] && r.data[0].toernooi_naam === 'Kersttoernooi' && r.data[0].geldig, 'uitnodiging zonder login te bekijken');
r = await mw.rpc('accepteer_uitnodiging', { p_token: token });
ok(!!r.error, 'ander e-mailadres kan uitnodiging niet accepteren');
r = await bulls.rpc('accepteer_uitnodiging', { p_token: token });
ok(!r.error && r.data === T.kerst, 'juiste persoon accepteert uitnodiging');
r = await bulls.from('toernooien').select('id');
ok(r.data.length === 2, 'nieuwe medewerker ziet nu ook dat toernooi');
r = await bulls.rpc('accepteer_uitnodiging', { p_token: token });
ok(!!r.error, 'uitnodiging is maar één keer te gebruiken');
ok(((await bulls.from('uitnodigingen').select('id')).data || []).length === 0, 'medewerker ziet de uitnodigingen niet');
await org.from('toernooi_medewerkers').delete().eq('toernooi_id', T.kerst).eq('profiel_id', ID.bulls);
ok((await bulls.from('toernooien').select('id')).data.length === 1, 'organisator kan medewerker weer verwijderen');

console.log('Beheerder');
r = await adm.from('profielen').select('id');
ok(r.data.length === 4, 'ziet alle accounts');
await adm.from('profielen').update({ geblokkeerd_op: new Date().toISOString() }).eq('id', ID.bulls);
r = await bulls.from('toernooien').select('id');
ok(r.data.length === 0, 'geblokkeerd account ziet niets meer');
r = await bulls.from('toernooien').insert({ eigenaar_id: ID.bulls, naam: 'Na blokkade', datum: '2027-01-01' });
ok(!!r.error, 'geblokkeerd account kan niets aanmaken');
await adm.from('profielen').update({ geblokkeerd_op: null }).eq('id', ID.bulls);
ok((await bulls.from('toernooien').select('id')).data.length === 1, 'deblokkeren werkt');
await adm.from('profielen').update({ geblokkeerd_op: new Date().toISOString() }).eq('id', '00000000-0000-4000-a000-000000000001');
ok((await adm.from('profielen').select('geblokkeerd_op').eq('id', '00000000-0000-4000-a000-000000000001').single()).data.geblokkeerd_op === null, 'beheerder kan zichzelf niet blokkeren');

console.log('AVG: speler verwijderen');
const p = '30000000-0000-4000-a000-000000000010';
ok(!!(await bulls.rpc('persoon_verwijderen', { p_persoon: p })).error, 'ander kan speler niet verwijderen');
ok(!(await org.rpc('persoon_verwijderen', { p_persoon: p })).error, 'organisator verwijdert speler');
r = await org.from('personen').select('naam, verwijderd_op').eq('id', p).single();
ok(r.data.naam.startsWith('Verwijderde speler') && r.data.verwijderd_op, 'naam is geanonimiseerd');
ok(((await org.from('toernooi_resultaten').select('persoon_id').eq('persoon_id', p)).data || []).length === 1, 'resultaat blijft bestaan');

// opruimen
await org.from('toernooien').delete().eq('id', nieuwId);
await org.from('toernooi_stand').delete().eq('toernooi_id', T.club);

console.log(`\n${checks} controles, ${fouten} fouten`);
process.exit(fouten ? 1 : 0);
