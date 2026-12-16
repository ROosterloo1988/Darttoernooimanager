// Opgeven via de telefoon (naam + 06-nummer) en een opmerking (voorwaarden) op de poster, die op één A4 moet blijven.
// Vereist: lokale Supabase met seed (npx supabase db reset) en de app (productiebuild) op http://localhost:3000.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASIS = process.env.BASIS_URL || 'http://localhost:3000';
const SB_URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const KERST = '10000000-0000-4000-a000-000000000004';
let fouten = 0, checks = 0;
const ok = (c, m) => { checks++; if (c) console.log('  ✓ ' + m); else { fouten++; console.log('  ✗ FOUT: ' + m); } };
const zie = async (loc, ms = 8000) => { try { await loc.first().waitFor({ state: 'visible', timeout: ms }); return true; } catch { return false; } };

const sb = createClient(SB_URL, KEY, { auth: { persistSession: false } });
const { data: { user } } = await sb.auth.signInWithPassword({ email: 'organisator@demo.nl', password: 'darts123' });
const rij = async () => (await sb.from('toernooien').select('opgeven_naam, opgeven_telefoon, poster_opmerking').eq('id', KERST).single()).data;

const b = await chromium.launch();
const org = await b.newPage({ viewport: { width: 1100, height: 1400 } });
await org.goto(BASIS + '/inloggen');
await org.fill('#email', 'organisator@demo.nl'); await org.fill('#wachtwoord', 'darts123');
await org.click('button:has-text("Inloggen")'); await org.waitForURL('**/dashboard');
const opslaan = async (naam, tel, opm = '') => {
  await org.goto(`${BASIS}/toernooien/${KERST}/bewerken`);
  await org.fill('#opgeven_naam', naam); await org.fill('#opgeven_telefoon', tel);
  await org.fill('#poster_opmerking', opm);
  await org.click('button:has-text("Wijzigingen opslaan")');
};

console.log('Formulier');
await opslaan('Jan', '0201234567');
ok(await zie(org.locator('.melding-fout', { hasText: 'geldig 06-nummer' })), 'vast nummer wordt geweigerd');
await opslaan('', '06-12345678');
ok(await zie(org.locator('.melding-fout', { hasText: 'ook een naam' })), 'nummer zonder naam wordt geweigerd');
await opslaan('Jan', '+31 6 1234 5678');
ok(await zie(org.locator('.melding-ok', { hasText: 'Wijzigingen opgeslagen' })), '+31-notatie geaccepteerd');
const r = await rij();
ok(r.opgeven_naam === 'Jan' && r.opgeven_telefoon === '0612345678', 'opgeslagen als 0612345678');
ok(await zie(org.locator('dd', { hasText: 'Jan, 06-12345678' })), 'zichtbaar bij de toernooigegevens');
const ongeldig = await sb.from('toernooien').update({ opgeven_telefoon: '12345' }).eq('id', KERST).select('id');
ok(!!ongeldig.error, 'database weigert een ongeldig nummer');

console.log('Poster');
await org.goto(`${BASIS}/toernooien/${KERST}/poster`);
ok(await zie(org.locator('[data-poster-telefoon]', { hasText: 'Of geef je op bij Jan' })) && await zie(org.locator('[data-poster-telefoon]', { hasText: '06-12345678' })), 'poster: opgeven bij Jan, 06-12345678');
ok(await org.locator('[data-poster-opmerking]').count() === 0, 'zonder opmerking geen opmerkingregel');

console.log('Opmerking');
await opslaan('Jan', '0612345678', 'Regel een\nregel twee\n\nregel drie\nregel vier');
ok(await zie(org.locator('.melding-fout', { hasText: 'hooguit 3 regels' })), 'meer dan 3 regels wordt geweigerd');
const OPM = 'Alleen voor leden van DC De Roos en introducés.   Minimumleeftijd 16 jaar, legitimatie meenemen.\nZelf pijlen meenemen. Aanwezig om 19:30, wie later komt vervalt. Consumpties voor eigen rekening graag.';
await opslaan('Jan', '0612345678', OPM);
ok(await zie(org.locator('.melding-ok', { hasText: 'Wijzigingen opgeslagen' })), 'opmerking van ' + OPM.length + ' tekens opgeslagen');
ok((await rij()).poster_opmerking === OPM.replace(/ +/g, ' '), 'opgeslagen met enkele spaties');
ok(await zie(org.locator('dd', { hasText: 'Minimumleeftijd 16 jaar' })), 'zichtbaar bij de toernooigegevens');
ok(!!(await sb.from('toernooien').update({ poster_opmerking: 'x'.repeat(201) }).eq('id', KERST).select('id')).error, 'database weigert meer dan 200 tekens');
await org.goto(`${BASIS}/toernooien/${KERST}/poster`);
ok(await zie(org.locator('[data-poster-opmerking]', { hasText: 'Minimumleeftijd 16 jaar' })), 'poster toont de opmerking');
// met 6 sponsoren, telefoonregel en lange opmerking (meeste inhoud) moet alles nog binnen de poster vallen
const ids = [];
for (const f of ['cafe-de-roos.jpg', 'autobedrijf-snelweg.png', 'bakkerij-de-korrel.png', 'drukkerij-inkt.svg', 'fietsenmaker-trap.svg', 'installatiebedrijf-vonk.png']) {
  const pad = `${user.id}/tel-${f}`;
  await sb.storage.from('logos').upload(pad, readFileSync(new URL('../fixtures/logos/' + f, import.meta.url)), { contentType: f.endsWith('svg') ? 'image/svg+xml' : f.endsWith('jpg') ? 'image/jpeg' : 'image/png', upsert: true });
  ids.push((await sb.from('sponsoren').insert({ eigenaar_id: user.id, naam: f.split('.')[0], logo_pad: pad }).select('id').single()).data.id);
}
await sb.rpc('toernooi_sponsoren_zetten', { p_toernooi: KERST, p_sponsoren: ids, p_hoofdsponsor: ids[0] });
for (const breed of [1100, 420]) {
  await org.setViewportSize({ width: breed, height: 1400 });
  await org.goto(`${BASIS}/toernooien/${KERST}/poster`); await org.waitForLoadState('networkidle');
  const past = await org.evaluate(() => {
    const a = document.querySelector('[data-poster]').getBoundingClientRect();
    const opm = document.querySelector('[data-poster-opmerking]').getBoundingClientRect();
    const kaart = document.querySelector('[data-poster-telefoon]').closest('section').getBoundingClientRect();
    return opm.bottom <= kaart.top && [...document.querySelectorAll('[data-poster] [data-poster-telefoon], [data-poster] [data-poster-sponsoren] img')].every((e) => e.getBoundingClientRect().bottom <= a.bottom + 0.5);
  });
  ok(past, `met 6 sponsoren, telefoon en opmerking past alles op de poster (${breed}px breed)`);
  if (breed === 1100) await org.locator('[data-poster]').screenshot({ path: process.env.SCHERMAFDRUK || '/dev/null' }).catch(() => {});
}

console.log('Leeg laten');
await opslaan('', '');
await zie(org.locator('.melding-ok', { hasText: 'Wijzigingen opgeslagen' }));
ok((await rij()).opgeven_telefoon === null, 'velden leeg = geen telefoonregel');
await org.goto(`${BASIS}/toernooien/${KERST}/poster`);
ok(await org.locator('[data-poster-telefoon]').count() === 0, 'poster zonder telefoonregel');
ok((await rij()).poster_opmerking === null && await org.locator('[data-poster-opmerking]').count() === 0, 'opmerking leeg = geen opmerking op de poster');

await b.close();
console.log(`\n${checks} controles, ${fouten} fouten`);
process.exit(fouten ? 1 : 0);
