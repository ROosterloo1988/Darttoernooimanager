// Afronden ongedaan maken en opnieuw afronden met de knoppen op de toernooipagina.
// Draai direct na fase3.e2e.mjs (dan is het clubkampioenschap via de wedstrijdtafel afgerond).
// Vereist: lokale Supabase en de app (productiebuild) op http://localhost:3000.
import { createRequire } from 'node:module';
import { createClient } from '@supabase/supabase-js';
const { chromium } = createRequire(import.meta.url)('playwright');

const BASIS = process.env.BASIS_URL || 'http://localhost:3000';
const SB_URL = process.env.SUPABASE_URL || 'http://127.0.0.1:54321';
const KEY = process.env.SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZS1kZW1vIiwicm9sZSI6ImFub24iLCJleHAiOjE5ODM4MTI5OTZ9.CRXP1A7WOeoJeXxjNni43kdQwgnWNReilDMblYTn_I0';
const CLUB = '10000000-0000-4000-a000-000000000003';
let fouten = 0, checks = 0;
const ok = (c, m) => { checks++; if (c) console.log('  ✓ ' + m); else { fouten++; console.log('  ✗ FOUT: ' + m); } };

const sb = createClient(SB_URL, KEY, { auth: { persistSession: false } });
await sb.auth.signInWithPassword({ email: 'organisator@demo.nl', password: 'darts123' });
const resultaten = async () => (await sb.from('toernooi_resultaten').select('persoon_id, ronde, eindplaats').eq('toernooi_id', CLUB)).data || [];
const status = async () => (await sb.from('toernooien').select('status').eq('id', CLUB).single()).data.status;

const b = await chromium.launch();
const page = await b.newPage();
page.on('dialog', (d) => d.accept());
await page.goto(BASIS + '/inloggen');
await page.fill('#email', 'organisator@demo.nl'); await page.fill('#wachtwoord', 'darts123');
await page.click('button:has-text("Inloggen")'); await page.waitForURL('**/dashboard');

const voor = await resultaten();
ok((await status()) === 'afgerond' && voor.length > 0, `clubkampioenschap is afgerond met ${voor.length} resultaten`);
const winnaar = voor.find((r) => r.ronde === 'WR' && r.eindplaats === 1)?.persoon_id;

console.log('Afronden ongedaan maken');
await page.goto(`${BASIS}/toernooien/${CLUB}`);
await page.click('button:has-text("Afronden ongedaan maken")');
await page.waitForSelector('text=Status bijgewerkt.');
ok((await status()) === 'bezig' && (await resultaten()).length === 0, 'status bezig, resultaten weg');

console.log('Opnieuw afronden met de knop');
await page.goto(`${BASIS}/toernooien/${CLUB}`);
await page.click('button:has-text("Toernooi afronden")');
await page.waitForSelector('text=Status bijgewerkt.');
const na = await resultaten();
ok((await status()) === 'afgerond' && na.length === voor.length, `resultaten opnieuw vastgelegd uit de wedstrijdtafel (${na.length})`);
ok(na.find((r) => r.ronde === 'WR' && r.eindplaats === 1)?.persoon_id === winnaar, 'dezelfde winnaar');

await b.close();
console.log(`\n${checks} controles, ${fouten} fouten`);
process.exit(fouten ? 1 : 0);
