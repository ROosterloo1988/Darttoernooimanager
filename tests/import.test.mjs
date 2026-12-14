// Fase 6: back-up van de offline app importeren (spelers koppelen, id's vervangen, opslaan, afronden).
// Gebruik: npx supabase db reset && node tests/import.test.mjs
import { createClient } from '@supabase/supabase-js';
import * as D from '../packages/dartlogica/src/index.ts';
import * as Y from '../packages/dartlogica/src/sync.ts';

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
const CLUB = '10000000-0000-4000-a000-000000000003';
const KERST = '10000000-0000-4000-a000-000000000004';
const anon = createClient(URL, KEY, opts);
const org = await login('organisator@demo.nl');
const mw = await login('medewerker@demo.nl');
const ander = await login('bullseye@demo.nl');
const koppel = (c, t, namen, bezig = false) => c.rpc('spelers_koppelen', { p_toernooi: t, p_namen: namen, p_bezig: bezig });

console.log('Rechten en invoer');
ok(!!(await koppel(anon, KERST, ['A'])).error, 'zonder login: geweigerd');
ok(/organisator/.test((await koppel(mw, CLUB, ['A'])).error?.message ?? ''), 'medewerker: geweigerd (alleen de organisator importeert)');
ok(!!(await koppel(ander, KERST, ['A'])).error, 'andere organisator: geweigerd');
ok(/dezelfde naam/.test((await koppel(org, KERST, ['Jan Jansen', '  jan   jansen '])).error?.message ?? ''), 'dubbele namen (na normaliseren): geweigerd');
ok(!!(await koppel(org, KERST, [])).error, 'geen spelers: geweigerd');
ok(!!(await koppel(org, KERST, ['x'.repeat(81)])).error, 'te lange naam: geweigerd');

console.log('Koppelen');
const { data: ins } = await org.from('inschrijvingen').select('id, persoon_id, status, wachtlijst_positie, aanwezig_op, personen(naam)').eq('toernooi_id', KERST);
const wl = ins.filter((i) => i.status === 'wachtlijst').sort((a, b) => a.wachtlijst_positie - b.wachtlijst_positie);
const aangemeld = ins.find((i) => i.status === 'aangemeld');
const { data: personen } = await org.from('personen').select('id, naam');
const zonder = personen.find((p) => !ins.some((i) => i.persoon_id === p.id));
ok(wl.length === 2 && !!aangemeld && !!zonder, 'uitgangssituatie: wachtlijst van 2, aangemelde speler, speler die niet ingeschreven is');
const namen = [wl[0].personen.naam.toUpperCase(), ' ' + zonder.naam + ' ', 'Nieuwe   Speler', aangemeld.personen.naam];
const { data: ids, error } = await koppel(org, KERST, namen);
ok(!error && ids.length === 4, '4 spelers gekoppeld' + (error ? ': ' + error.message : ''));
ok(ids[0] === wl[0].persoon_id && ids[1] === zonder.id && ids[3] === aangemeld.persoon_id, 'bestaande personen op naam herkend (hoofdletters en spaties maken niet uit)');
const { data: nieuw } = await org.from('personen').select('naam').eq('id', ids[2]).single();
ok(nieuw?.naam === 'Nieuwe Speler', 'onbekende naam: nieuwe persoon aangemaakt');
const { data: na } = await org.from('inschrijvingen').select('persoon_id, status, wachtlijst_positie, aanwezig_op, bron').eq('toernooi_id', KERST);
ok(ids.every((id) => na.some((i) => i.persoon_id === id && i.status === 'aangemeld' && i.aanwezig_op)), 'alle 4 aangemeld en aanwezig (ook die van de wachtlijst)');
ok(na.find((i) => i.persoon_id === ids[2]).bron === 'import' && na.find((i) => i.persoon_id === ids[3]).bron !== 'import', 'nieuwe inschrijvingen hebben bron "import"');
const wlNa = na.filter((i) => i.status === 'wachtlijst');
ok(wlNa.length === 1 && wlNa[0].wachtlijst_positie === 1, 'wachtlijst hernummerd');
let { data: t } = await org.from('toernooien').select('status').eq('id', KERST).single();
ok(t.status === 'inschrijving', 'zonder p_bezig blijft de status inschrijving');
const opnieuw = await koppel(org, KERST, namen, true);
ok(!opnieuw.error && opnieuw.data.every((id, i) => id === ids[i]), 'nogmaals koppelen geeft dezelfde personen (geen dubbelen)');
({ data: t } = await org.from('toernooien').select('status').eq('id', KERST).single());
ok(t.status === 'bezig', 'met p_bezig: toernooi op bezig');

console.log('Volledige import en afronden');
{
  // stand zoals de offline app hem maakt: 8 spelers p1..p8, knock-out uitgespeeld
  let s = 3; const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const st = D.nieuweStand('Offline toernooi', 0);
  st.players = [...namen.slice(0, 3), 'Speler Vijf', 'Speler Zes', 'Speler Zeven', 'Speler Acht', 'Speler Negen'].map((n, i) => ({ id: 'p' + (i + 1), name: n.trim().replace(/\s+/g, ' ') }));
  st.seq = 9; Object.assign(st.settings, { boards: 2, wCount: 2, lCount: 2 });
  st.phase = 'pools'; D.poulesLoten(st, [4, 4], rnd); st.phase = 'poolplay';
  for (const p of st.pools) p.ranking = [...p.players];
  D.koGenerate(st, rnd); st.phase = 'knockout'; D.koRefresh(st);
  for (let i = 0; i < 50 && !D.koKlaar(st); i++) {
    const res = D.koResolve(st);
    const d = res.list.find((x) => x.ready && !x.winner && !x.bye);
    if (!d) break;
    D.koSetWinner(st, d.id, d.players[0], 1); D.koRefresh(st);
  }
  ok(D.koKlaar(st), 'offline toernooi volledig gespeeld');
  const bestand = JSON.stringify({ app: 'darttoernooi', v: 1, exported: new Date().toISOString(), state: st });
  const gelezen = Y.backupLezen(bestand);
  const { data: pid, error: e2 } = await koppel(org, KERST, gelezen.players.map((p) => p.name), true);
  ok(!e2 && pid.length === 8, '8 spelers gekoppeld');
  const online = Y.spelersVervangen(gelezen, Object.fromEntries(gelezen.players.map((p, i) => [p.id, pid[i]])));
  const { data: rij } = await org.from('toernooi_stand').select('versie').eq('toernooi_id', KERST).maybeSingle();
  const { data: opslag } = await org.rpc('stand_opslaan', { p_toernooi: KERST, p_versie: rij?.versie ?? 0, p_stand: online, p_label: 'Back-up geïmporteerd (8 spelers)' });
  ok(opslag?.ok, 'stand opgeslagen');
  const { data: stap } = await org.from('toernooi_stappen').select('label').eq('toernooi_id', KERST).order('id', { ascending: false }).limit(1);
  ok(stap[0].label === 'Back-up geïmporteerd (8 spelers)', 'import staat als stap in de geschiedenis (ongedaan te maken)');
  const { data: n } = await org.rpc('toernooi_afronden', { p_toernooi: KERST, p_resultaten: D.eindresultaten(online) });
  ok(n === 8, `afronden: alle 8 geïmporteerde spelers in de historie (${n})`);
  const { data: winnaar } = await org.from('toernooi_resultaten').select('persoon_id').eq('toernooi_id', KERST).eq('eindplaats', 1).eq('ronde', 'WR');
  const kampioen = D.eindresultaten(st).find((r) => r.eindplaats === 1 && r.ronde === 'WR');
  ok(winnaar.length === 1 && winnaar[0].persoon_id === pid[gelezen.players.findIndex((p) => p.id === kampioen.pid)], 'kampioen uit de offline app staat als winnaar in de historie');
  ok(/afgerond/.test((await koppel(org, KERST, ['Iemand'])).error?.message ?? ''), 'afgerond toernooi: importeren geweigerd');
}

console.log(`\n${checks - fouten}/${checks} geslaagd`);
process.exit(fouten ? 1 : 0);
