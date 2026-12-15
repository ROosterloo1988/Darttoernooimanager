// Korte links: <site>/<naam> voor inschrijven en <site>/s/<code> voor het publieksscherm.
// Vereist: lokale Supabase met seed (npx supabase db reset) en de app (productiebuild) op http://localhost:3000.
import { createRequire } from 'node:module';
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
await sb.auth.signInWithPassword({ email: 'organisator@demo.nl', password: 'darts123' });
const rij = async (id) => (await sb.from('toernooien').select('korte_naam, schermkort, schermcode').eq('id', id).single()).data;

const b = await chromium.launch();
const org = await b.newPage();
org.on('dialog', (d) => d.accept());
await org.goto(BASIS + '/inloggen');
await org.fill('#email', 'organisator@demo.nl'); await org.fill('#wachtwoord', 'darts123');
await org.click('button:has-text("Inloggen")'); await org.waitForURL('**/dashboard');

console.log('Automatisch aangemaakt');
const k = await rij(KERST);
ok(k.korte_naam === 'kersttoernooi-2026', `korte naam uit de toernooinaam en het jaar (${k.korte_naam})`);
ok(/^[A-HJKMNP-Z2-9]{6}$/.test(k.schermkort), `schermcode van 6 makkelijke tekens (${k.schermkort})`);
ok(await org.locator('[data-snelle-links]').count() > 0, 'dashboard: kopieerknoppen bij de toernooien');

console.log('Toernooipagina');
await org.goto(`${BASIS}/toernooien/${KERST}`);
ok((await org.locator('[data-korte-inschrijflink]').innerText()).trim() === BASIS.replace(/^https?:\/\//, '') + '/kersttoernooi-2026', 'korte inschrijflink bovenaan');
ok((await org.locator('[data-korte-schermlink]').innerText()).trim().endsWith('/s/' + k.schermkort), 'korte schermlink bovenaan');

console.log('Zonder login');
const anon = await (await b.newContext()).newPage();
await anon.goto(BASIS + '/kersttoernooi-2026');
ok(await zie(anon.locator('h1', { hasText: 'Kersttoernooi' })) && await zie(anon.locator('h2', { hasText: 'Inschrijven' })), 'korte link toont de inschrijfpagina');
await anon.goto(BASIS + '/KerstToernooi-2026');
ok(await zie(anon.locator('h1', { hasText: 'Kersttoernooi' })), 'hoofdletters maken niet uit');
const r404 = await anon.goto(BASIS + '/bestaat-niet-2026');
ok(r404.status() === 404, 'onbekende korte link: 404');
await anon.goto(BASIS + '/s/' + k.schermkort.toLowerCase() + '?pagina=wr');
ok(anon.url().endsWith(`/scherm/${k.schermcode}?pagina=wr`), 'schermcode (ook in kleine letters) stuurt door naar het scherm, met ?pagina');
ok(await zie(anon.locator('[data-toernooinaam]', { hasText: 'Kersttoernooi' })), 'scherm zichtbaar zonder login');
ok((await anon.goto(BASIS + '/s/AAAAAA')).status() === 404, 'onbekende schermcode: 404');
await anon.goto(BASIS + '/dashboard');
ok(anon.url().includes('/inloggen'), 'pagina\'s met login blijven beschermd');

console.log('Korte naam aanpassen');
await org.goto(`${BASIS}/toernooien/${KERST}/bewerken`);
await org.fill('#korte_naam', 'dashboard');
await org.click('button:has-text("Wijzigingen opslaan")');
ok(await zie(org.locator('.melding-fout', { hasText: 'al een pagina' })), 'naam van een bestaande pagina kan niet');
await org.fill('#korte_naam', 'clubkampioenschap-2026');
await org.click('button:has-text("Wijzigingen opslaan")');
ok(await zie(org.locator('.melding-fout', { hasText: 'al in gebruik' })), 'naam van een ander toernooi kan niet');
await org.fill('#korte_naam', 'Kerst 2026');
await org.click('button:has-text("Wijzigingen opslaan")');
ok(await zie(org.locator('.melding-ok', { hasText: 'Wijzigingen opgeslagen' })) && (await rij(KERST)).korte_naam === 'kerst-2026', 'eigen naam opgeslagen (spatie wordt streepje)');
await anon.goto(BASIS + '/kerst-2026');
ok(await zie(anon.locator('h1', { hasText: 'Kersttoernooi' })), 'nieuwe korte link werkt');
ok((await anon.goto(BASIS + '/kersttoernooi-2026')).status() === 404, 'oude korte link werkt niet meer');

console.log('Nieuwe schermlink');
await org.goto(`${BASIS}/toernooien/${KERST}/scherm`);
await org.click('button:has-text("Nieuwe link maken")');
await zie(org.locator('.melding-ok', { hasText: 'Nieuwe schermlink gemaakt' }));
const na = await rij(KERST);
ok(na.schermkort !== k.schermkort && (await anon.goto(BASIS + '/s/' + k.schermkort)).status() === 404, 'nieuwe korte schermcode; de oude werkt niet meer');

await b.close();
console.log(`\n${checks} controles, ${fouten} fouten`);
process.exit(fouten ? 1 : 0);
