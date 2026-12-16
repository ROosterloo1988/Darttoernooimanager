// Virtuele tablet voor de simulator (v2 fase 9). Doet na wat components/bord/scoren.tsx doet:
//  - lokale lijst (beurten, wie begint, startspelers) met `vuil` zolang iets niet verzonden is;
//  - na elke wijziging de hele lijst versturen (opnieuw versturen is veilig: beurten hebben een id);
//  - antwoord "versie": de stand van de server overnemen (zoals de tablet);
//  - bevestigen in een wachtrij als er geen verbinding is.
// Het netwerk kan wegvallen (een tijd offline), een antwoord kan verloren gaan nadat de server het verzoek al
// verwerkt heeft, en een verzoek kan dubbel aankomen. De speler gooit volgens een eenvoudig model.
import { randomUUID } from 'node:crypto';
import { x01Toestand, nieuweBeurt, laatsteOngedaan, beoordeel, minDarts } from '../../packages/dartlogica/src/x01.ts';

export const wacht = (ms) => new Promise((r) => setTimeout(r, ms));

/** Netwerk van één tablet: offline-periodes, verloren antwoorden, dubbele verzoeken. */
export class Netwerk {
  constructor(app, rnd, kans = {}) {
    this.app = app; this.rnd = rnd;
    this.kans = { uitval: 0.03, verloren: 0.03, dubbel: 0.03, ...kans };
    this.offlineTot = 0;            // aantal acties dat de tablet nog offline is
    this.tel = { verzoeken: 0, offline: 0, verloren: 0, dubbel: 0, uitvallen: 0 };
  }
  /** Eén actie verder: misschien valt de verbinding weg (3–12 acties). */
  tik() {
    if (this.offlineTot > 0) { this.offlineTot--; return; }
    if (this.rnd() < this.kans.uitval) { this.offlineTot = 3 + Math.floor(this.rnd() * 10); this.tel.uitvallen++; }
  }
  get online() { return this.offlineTot === 0; }
  /** POST naar /api/bord…; null = geen antwoord (offline of verloren). */
  async post(pad, token, body) {
    if (!this.online) { this.tel.offline++; return null; }
    const doe = async () => {
      this.tel.verzoeken++;
      const r = await fetch(this.app + '/api/bord' + pad, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, 'X-Forwarded-For': '10.99.' + Math.floor(this.rnd() * 250) + '.1' },
        body: JSON.stringify(body),
      });
      return { status: r.status, data: await r.json().catch(() => null) };
    };
    let r;
    if (pad !== '' && this.rnd() < this.kans.dubbel) {
      this.tel.dubbel++;
      const [x, y] = await Promise.all([doe(), doe()]);   // twee keer tegelijk (bijv. dubbel getikt of opnieuw verstuurd)
      r = this.rnd() < 0.5 ? x : y;
    } else r = await doe();
    if (pad !== '' && this.rnd() < this.kans.verloren) { this.tel.verloren++; return null; }   // verwerkt, antwoord kwijt
    return r;
  }
}

/** Speler: gemiddelde per beurt rond `niveau`, en een kans om uit te gooien. */
export function gooi(rnd, niveau, rest, format, uitMogelijk) {
  const geldig = (s) => beoordeel(rest, s, format).fout === null;
  if (uitMogelijk && rnd() < (rest <= 40 ? 0.45 : rest <= 100 ? 0.2 : 0.08)) {
    const min = minDarts(rest, format.uit) ?? 3;
    const darts = min + Math.floor(rnd() * (4 - min));
    if (geldig(rest)) return { score: rest, extra: { darts, dubbel: 1 + Math.floor(rnd() * (darts - min + 1)) } };
  }
  for (let i = 0; i < 20; i++) {
    let s = Math.round(niveau + (rnd() + rnd() + rnd() - 1.5) * 50);
    if (rnd() < 0.03) s = 180;
    s = Math.max(0, Math.min(180, s));
    if (s >= rest - 1 && rnd() < 0.7) s = Math.max(0, Math.min(s, rest - 2));   // meestal geen bust
    if (!geldig(s)) continue;
    const bust = beoordeel(rest, s, format).bust;
    return { score: s, extra: uitMogelijk ? { dubbel: bust || s === 0 ? Math.floor(rnd() * 2) : 0 } : {} };
  }
  return { score: 0, extra: uitMogelijk ? { dubbel: 0 } : {} };
}

const partij = (d) => ({ id: d.id, leden: d.leden.length ? d.leden : [d.id] });
const voortgang = (l) => l.beurten.length * 1000 + l.legStarts.length * 10 + (l.begint ? 1 : 0);
const uitServer = (r) => ({
  id: r.id, versie: r.versie, begint: r.begint,
  legStarts: (r.legs ?? []).filter((l) => l.startspelers && Object.keys(l.startspelers).length > 0),
  beurten: r.beurten ?? [], vuil: false,
});

export class VirtueleTablet {
  constructor({ naam, token, net, rnd, niveau, log, ongedaanKans = 0.02, herstartKans = 0.002, nogGeldig = null }) {
    // nogGeldig(sleutel, a, b): staat de knock-outwedstrijd nog zo in de stand? (alleen voor de telling)
    Object.assign(this, { naam, token, net, rnd, niveau, log, ongedaanKans, herstartKans, nogGeldig });
    this.lok = null;               // zoals localStorage: overleeft een herstart
    this.bevestigen = null;        // wedstrijd-id in de wachtrij
    this.gespeeld = new Map();     // wedstrijd-id → laatst bekende lokale lijst (voor de controle achteraf)
    this.tel = { wedstrijden: 0, beurten: 0, ongedaan: 0, conflicten: 0, kwijt: 0, vervallen: 0, vervallenKo: 0, vervallenAfhankelijk: 0, herstarts: 0, bevestigd: 0, geweigerd: 0 };
    this.klaar = false;
    this.meldingen = [];
  }

  async ophalen() {
    const r = await this.net.post('', this.token, { status: { online: true, wachtrij: this.lok?.vuil ? 1 : 0 } });
    return r && r.status === 200 ? r.data : null;
  }

  /** Zoals `verzend` in scoren.tsx. true = alles binnen. */
  async verzend() {
    const l = this.lok;
    if (!l.vuil) return true;
    const r = await this.net.post('/beurten', this.token, { wedstrijd: l.id, versie: l.versie, begint: l.begint, legStarts: l.legStarts, beurten: l.beurten });
    if (!r) return false;
    if (r.status !== 200) { this.meldingen.push(`${this.naam}: beurten ${r.status} ${r.data?.fout ?? ''}`); return false; }
    const d = r.data;
    if (!d.ok) {
      this.tel.conflicten++;
      const op = new Set((d.wedstrijd?.beurten ?? []).map((b) => b.id));
      const weg = l.beurten.filter((b) => !op.has(b.id)).length;
      // "versie": de tablet neemt de server over en raakt invoer kwijt; dat mag alleen als de tafel iets wijzigde.
      // "vervallen"/"bevestigd": de tafel heeft de wedstrijd afgehandeld (verwacht na ingrijpen van de tafel).
      // bij "vervallen" telt de hele wedstrijd: alle beurten (ook die al op de server stonden) gelden niet meer
      const alles = l.beurten.filter((b) => !b.ongedaan).length;
      if (d.reden === 'versie') this.tel.kwijt += weg;
      else if (this.sleutel?.startsWith('P:')) this.tel.vervallen += alles;
      // knock-out: hangt de wedstrijd af van een ongedane uitslag, dan is vervallen terecht
      else if (this.nogGeldig && d.wedstrijd && !(await this.nogGeldig(d.wedstrijd.sleutel, d.wedstrijd.deelnemer_a, d.wedstrijd.deelnemer_b))) this.tel.vervallenAfhankelijk += alles;
      else this.tel.vervallenKo += alles;
      this.meldingen.push(`${this.naam}: ${d.reden} (lokaal ${l.beurten.length} beurten, server ${d.wedstrijd?.beurten?.length ?? '?'})`);
      this.lok = uitServer(d.wedstrijd);
      return d.reden === 'versie' ? false : null;     // null: wedstrijd is weg (bevestigd/vervallen)
    }
    // zoals de tablet: alleen overnemen als er intussen niets nieuws is (hier: altijd, we wachten op het antwoord)
    this.lok = { ...uitServer(d.wedstrijd), vuil: false };
    return true;
  }

  async bevestigNu() {
    const r = await this.net.post('/bevestigen', this.token, { wedstrijd: this.bevestigen });
    if (!r) return false;
    const id = this.bevestigen;
    this.bevestigen = null;
    if (r.status === 200) this.tel.bevestigd++;
    else { this.tel.geweigerd++; this.meldingen.push(`${this.naam}: bevestigen ${r.status} ${r.data?.fout ?? ''} (${id.slice(0, 8)})`); }
    return true;
  }

  /** Eén wedstrijd spelen tot hij bevestigd is (of verdwijnt). */
  async speel(rij, w) {
    this.sleutel = rij.sleutel;
    if (!this.lok || this.lok.id !== rij.id) this.lok = uitServer(rij);
    else if (!this.lok.vuil && (rij.versie !== this.lok.versie || voortgang(uitServer(rij)) >= voortgang(this.lok))) this.lok = uitServer(rij);
    this.tel.wedstrijden++;
    const inv = () => ({ format: w.format, a: partij(w.a), b: partij(w.b), begint: this.lok.begint, legStarts: this.lok.legStarts, beurten: this.lok.beurten });
    for (let stap = 0; stap < 2000; stap++) {
      this.net.tik();
      if (this.rnd() < this.herstartKans) { this.tel.herstarts++; await wacht(5); }   // tablet herstart: lok blijft (localStorage)
      const t = x01Toestand(inv());
      if (t.klaar) break;
      if (t.nodig === 'begint') {
        this.lok = { ...this.lok, begint: this.rnd() < 0.5 ? w.a.id : w.b.id, vuil: true };
      } else if (t.nodig === 'startspelers') {
        const l = t.legs[t.legs.length - 1];
        const keuze = { [w.a.id]: w.a.leden[Math.floor(this.rnd() * w.a.leden.length)], [w.b.id]: w.b.leden[Math.floor(this.rnd() * w.b.leden.length)] };
        this.lok = { ...this.lok, legStarts: [...this.lok.legStarts, { set: l?.set ?? t.aan?.set ?? 1, leg: l?.leg ?? 1, startspelers: keuze }], vuil: true };
      } else if (!t.aan) {
        this.meldingen.push(`${this.naam}: niemand aan de beurt (${t.fouten.join('; ')})`); break;
      } else if (this.lok.beurten.some((x) => !x.ongedaan) && this.rnd() < this.ongedaanKans) {
        this.lok = { ...this.lok, beurten: laatsteOngedaan(this.lok.beurten), vuil: true };
        this.tel.ongedaan++;
      } else {
        const g = gooi(this.rnd, this.niveau, t.aan.rest[t.aan.deelnemer], w.format, t.aan.uitMogelijk);
        const nb = nieuweBeurt(t, g.score, g.extra);
        this.lok = { ...this.lok, beurten: [...this.lok.beurten, { id: randomUUID(), ...nb }], vuil: true };
        this.tel.beurten++;
      }
      const ok = await this.verzend();
      if (ok === null) { this.gespeeld.set(rij.id, this.lok); return 'weg'; }
      if (this.rnd() < 0.2) await wacht(1);
    }
    // alles binnen? (bij uitval: blijven proberen, zoals de tablet bij herstel)
    for (let i = 0; i < 400 && this.lok.vuil; i++) {
      this.net.tik();
      const ok = await this.verzend();
      if (ok === null) { this.gespeeld.set(rij.id, this.lok); return 'weg'; }
      if (!ok) await wacht(10);
    }
    if (this.lok.vuil) { this.meldingen.push(`${this.naam}: kon niet alles versturen`); return 'vast'; }
    this.gespeeld.set(rij.id, this.lok);
    const t = x01Toestand(inv());
    if (!t.klaar) return 'opnieuw';   // de server gaf een andere stand (conflict): gewoon verder spelen
    this.bevestigen = rij.id;
    for (let i = 0; i < 400 && this.bevestigen; i++) { this.net.tik(); if (!(await this.bevestigNu())) await wacht(10); }
    return 'bevestigd';
  }

  /** Hoofdlus: bord ophalen en wedstrijden spelen, tot de simulator stopt. */
  async draai(stop) {
    let leeg = 0;
    while (!stop.nu) {
      this.net.tik();
      if (this.bevestigen) { await this.bevestigNu(); continue; }
      const d = await this.ophalen();
      if (!d) { await wacht(20); continue; }
      const wg = d.weergave;
      // zoals de echte tablet: bij "klaar" blijven ophalen. Maakt de tafel de laatste uitslag ongedaan, dan komt
      // de wedstrijd terug en bevestigt de tablet opnieuw. De simulator stopt de tablets zelf (stop.nu).
      if (wg.soort === 'klaar') { this.klaar = true; await wacht(150); continue; }
      this.klaar = false;
      const w = wg.soort === 'wedstrijd' ? wg.wedstrijd : wg.soort === 'poules' ? wg.huidig : null;
      const rij = d.wedstrijd;
      if (!w || !rij || rij.sleutel !== w.sleutel) { if (++leeg % 50 === 0) this.log?.(`${this.naam}: wacht (${wg.soort})`); await wacht(60); continue; }
      leeg = 0;
      if (rij.status === 'uitgespeeld' && !(this.lok?.id === rij.id && this.lok.vuil)) {
        // al uitgespeeld (bijv. de tafel maakte de bevestiging ongedaan): opnieuw bevestigen
        this.lok = uitServer(rij); this.gespeeld.set(rij.id, this.lok);
        this.bevestigen = rij.id; continue;
      }
      await this.speel(rij, w);
    }
  }
}
