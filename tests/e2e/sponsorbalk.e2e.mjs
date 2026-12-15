// Doorlopende sponsorbalk op het publieksscherm: stil als alle logo's passen, anders naadloos schuivend
// (nieuwe logo's komen van rechts, nooit een leeg stuk in de balk).
// Vereist: lokale Supabase met seed (npx supabase db reset) en de app (productiebuild) op http://localhost:3000.
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASIS = process.env.BASIS_URL || 'http://localhost:3000';
const SB_URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const KERST = '10000000-0000-4000-a000-000000000004';
const LOGOS = new URL('../fixtures/logos/', import.meta.url);
let fouten = 0, checks = 0;
const ok = (c, m) => { checks++; if (c) console.log('  ✓ ' + m); else { fouten++; console.log('  ✗ FOUT: ' + m); } };
const pauze = (ms) => new Promise((r) => setTimeout(r, ms));

const sb = createClient(SB_URL, KEY, { auth: { persistSession: false } });
const { data: { user } } = await sb.auth.signInWithPassword({ email: 'organisator@demo.nl', password: 'darts123' });
const ids = [];
for (const f of ['cafe-de-roos.jpg', 'autobedrijf-snelweg.png', 'bakkerij-de-korrel.png', 'drukkerij-inkt.svg', 'fietsenmaker-trap.svg', 'installatiebedrijf-vonk.png', 'dc-de-pijl.png']) {
  const pad = `${user.id}/balk-${f}`;
  const type = f.endsWith('svg') ? 'image/svg+xml' : f.endsWith('jpg') ? 'image/jpeg' : 'image/png';
  await sb.storage.from('logos').upload(pad, readFileSync(new URL(f, LOGOS)), { contentType: type, upsert: true });
  const { data } = await sb.from('sponsoren').insert({ eigenaar_id: user.id, naam: f.split('.')[0], logo_pad: pad }).select('id').single();
  ids.push(data.id);
}
const { data: t } = await sb.from('toernooien').select('schermkort, scherm').eq('id', KERST).single();
await sb.from('toernooien').update({ scherm: { ...(t.scherm ?? {}), sponsorbalk: true, sponsorbalk_stijl: 'schuiven', sponsorscherm: false } }).eq('id', KERST);
const kies = (n) => sb.rpc('toernooi_sponsoren_zetten', { p_toernooi: KERST, p_sponsoren: ids.slice(0, n), p_hoofdsponsor: null });

const b = await chromium.launch();
const tv = await b.newPage({ viewport: { width: 1920, height: 1080 } });
const balk = () => tv.locator('[data-sponsorbalk]');
// zichtbare dekking van de balk: welk deel van de breedte wordt door logo-tegels bedekt (links en rechts)
const dekking = () => tv.evaluate(() => {
  const bk = document.querySelector('[data-sponsorbalk]').getBoundingClientRect();
  const tegels = [...document.querySelectorAll('[data-sponsorbalk] .ps-logo-tegel')].map((e) => e.getBoundingClientRect());
  const binnen = (x) => tegels.some((r) => r.left - 0.03 * innerWidth <= x && x <= r.right + 0.03 * innerWidth);
  // een punt telt als gevuld als er binnen een tussenruimte (2vw) een logo staat
  const punten = Array.from({ length: 50 }, (_, i) => bk.left + (bk.width * (i + 0.5)) / 50);
  return { gevuld: punten.filter(binnen).length / punten.length };
});

console.log('Weinig sponsoren (3)');
await kies(3);
await tv.goto(`${BASIS}/s/${t.schermkort}`);
await tv.locator('[data-toernooinaam]').waitFor();
await tv.waitForFunction(() => document.querySelector('[data-sponsorbalk]')?.getAttribute('data-beweegt'));
ok((await balk().getAttribute('data-beweegt')) === 'nee' && await tv.locator('.ps-band').count() === 0, 'balk staat stil');
ok(await tv.locator('[data-sponsorbalk] .ps-logo-tegel').count() === 3, 'elk logo één keer');
const midden = await tv.evaluate(() => {
  const bk = document.querySelector('[data-sponsorbalk]').getBoundingClientRect();
  const t = [...document.querySelectorAll('[data-sponsorbalk] .ps-logo-tegel')].map((e) => e.getBoundingClientRect());
  return Math.abs((t[0].left - bk.left) - (bk.right - t[t.length - 1].right));
});
ok(midden < 4, 'logo\'s staan in het midden');

console.log('Veel sponsoren (7)');
await kies(7);
ok(await tv.waitForFunction(() => document.querySelector('[data-sponsorbalk]')?.getAttribute('data-beweegt') === 'ja', null, { timeout: 8000 }).then(() => true, () => false), 'balk gaat live schuiven');
const x = async () => tv.locator('.ps-band').evaluate((e) => new DOMMatrix(getComputedStyle(e).transform).m41);
const x1 = await x(); await pauze(1000); const x2 = await x();
ok(x2 < x1, 'logo\'s schuiven naar links');
let minst = 1;
for (let i = 0; i < 12; i++) { minst = Math.min(minst, (await dekking()).gevuld); await pauze(700); }
ok(minst === 1, `de balk is steeds over de volle breedte gevuld, ook rechts (geen leeg stuk; minimaal ${Math.round(minst * 100)}%)`);
await tv.setViewportSize({ width: 1280, height: 720 });
await pauze(800);
ok((await balk().getAttribute('data-beweegt')) === 'ja' && (await dekking()).gevuld === 1, 'ook na het wijzigen van de schermgrootte');

console.log('Terug naar 3');
await kies(3);
ok(await tv.waitForFunction(() => document.querySelector('[data-sponsorbalk]')?.getAttribute('data-beweegt') === 'nee', null, { timeout: 8000 }).then(() => true, () => false), 'balk staat weer stil');

await b.close();
console.log(`\n${checks} controles, ${fouten} fouten`);
process.exit(fouten ? 1 : 0);
