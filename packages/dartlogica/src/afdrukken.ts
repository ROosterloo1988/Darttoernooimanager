/*
 * Afdrukken (A4): poule-indeling, poulebladen, wedstrijdbriefjes, knock-outschema's en lege formulieren.
 * Zelfde opmaak als de offline app (CSS-klassen pr-*). Alle functies geven een HTML-string terug.
 */
import * as L from "./index.ts";
import type { Stand, Wedstrijd, SchemaKey } from "./index.ts";

const esc = (s: unknown): string =>
  String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

export const BEST_OF = [1, 3, 5, 7, 9, 11, 13];
export const boTxt = (n: number): string => "best of " + n + " leg" + (n > 1 ? "s" : "");
const letterOf = (i: number): string => String.fromCharCode(65 + i);
const BL = '<span class="pr-line"></span>', BLS = '<span class="pr-line pr-line-s"></span>';
const lettersN = (n: number): string[] => L.range(n).map(letterOf);

type Briefje = {
  kop?: string | null; kopHTML?: string; sub?: string; bord?: number | null; bordHTML?: string; bestOf?: number; boHTML?: string;
  a?: string | null; b?: string | null; names?: string[]; tags?: string[]; teller?: string | null; tellerHTML?: string; noTop?: boolean;
};

export function maakAfdrukken(state: Stand) {
  const pname = (id: string | null | undefined) => L.spelerNaam(state, id);
  const tname = (id: string | null | undefined) => L.tellerNaam(state, id);
  const tag = (pid: string | null | undefined) => L.herkomst(state, pid);

  function slipHTML(o: Briefje): string {
    const st = state.settings.slipStats !== false;
    const row = (p: string | null | undefined, i: number) => '<tr><td class="pr-n">' + (i + 1) + '</td><td class="pr-name">' + (o.names ? o.names[i] : p ? esc(pname(p)) + (o.tags && o.tags[i] ? " <small>(" + esc(o.tags[i]) + ")</small>" : "") : "") + '</td><td class="pr-c"></td>' + (st ? '<td class="pr-c"></td><td class="pr-c"></td>' : "") + '<td class="pr-w"><span class="pr-box"></span></td></tr>';
    return '<div class="pr-slip"><div class="pr-sh"><b>' + (o.kopHTML || esc(o.kop || "______________________")) + '</b><span>Bord <b class="pr-big">' + (o.bordHTML || o.bord || "____") + "</b></span></div>" +
      '<div class="pr-sh2"><span>' + esc(o.sub || "") + "</span><span>" + (o.boHTML || (o.bestOf ? boTxt(o.bestOf) : "best of ____")) + '</span><span class="pr-small">' + (o.noTop ? "" : esc(state.name)) + "</span></div>" +
      '<table class="pr-tab"><thead><tr><th class="pr-n">#</th><th style="text-align:left">Naam</th><th class="pr-c">Legs</th>' + (st ? '<th class="pr-c">180</th><th class="pr-c">HF</th>' : "") + '<th class="pr-w">Winnaar</th></tr></thead><tbody>' + row(o.a, 0) + row(o.b, 1) + "</tbody></table>" +
      '<div class="pr-sf"><span>Teller / schrijver: <b>' + (o.tellerHTML || (o.teller ? esc(pname(o.teller)) : "____________________")) + "</b></span><span>Paraaf teller: __________</span></div></div>";
  }
  function slipPages(slips: string[]): string {
    if (!slips.length) return '<section class="pr-page"><div class="pr-note">Er zijn op dit moment geen briefjes om af te drukken.</div></section>';
    let h = ""; for (let i = 0; i < slips.length; i += 4) h += '<section class="pr-page">' + slips.slice(i, i + 4).join("") + "</section>";
    return h;
  }
  function poolSlipList(which: string): string[] {
    const out: string[] = [];
    state.pools.forEach((p, pi) => {
      if (which !== "all" && +which !== pi) return;
      const sch = L.poolSchedule(p.players);
      sch.forEach((m, k) => out.push(slipHTML({ kop: "Poule " + p.name, sub: "Wedstrijd " + (k + 1) + " van " + sch.length, bord: p.board, bestOf: state.settings.bestOfPool, a: m.a, b: m.b, teller: m.t })));
    });
    return out;
  }
  type Blad = { title: string; board: string; bestOf: string; ids: string[]; name: (pid: string) => string; top: string };
  function poolSheetCore(o: Blad): string {
    const ids = o.ids, n = ids.length, sch = L.poolSchedule(ids), st = state.settings.slipStats !== false;
    const Lt = (pid: string) => letterOf(ids.indexOf(pid));
    const nm = (pid: string) => { const x = o.name(pid); return x ? " " + x : ""; };
    let h = '<section class="pr-page"><div class="pr-head"><div><div class="pr-small">' + o.top + "</div><h1>" + o.title + '</h1></div><div class="pr-meta">Bord <b>' + o.board + "</b><br>" + o.bestOf + "<br>" + n + " spelers · " + sch.length + " wedstrijden</div></div>";
    h += '<div class="pr-h2">Uitslagentabel</div><table class="pr-tab"><thead><tr><th class="pr-n"></th><th style="text-align:left">Naam</th>' + ids.map((_, i) => '<th class="pr-c">' + letterOf(i) + "</th>").join("") + '<th class="pr-c">Gew.</th><th class="pr-c">Voor</th><th class="pr-c">Tegen</th><th class="pr-c">Saldo</th>' + (st ? '<th class="pr-c">180</th><th class="pr-c">HF</th>' : "") + '<th class="pr-c">Plaats</th></tr></thead><tbody>' +
      ids.map((pid, i) => '<tr><td class="pr-n">' + letterOf(i) + '</td><td class="pr-name">' + o.name(pid) + "</td>" + ids.map((_, j) => '<td class="pr-c' + (i === j ? " pr-x" : "") + '"></td>').join("") + '<td class="pr-c"></td><td class="pr-c"></td><td class="pr-c"></td><td class="pr-c"></td>' + (st ? '<td class="pr-c"></td><td class="pr-c"></td>' : "") + '<td class="pr-c"></td></tr>').join("") + "</tbody></table>";
    const tab = (list: { m: { a: string; b: string; t: string | null }; k: number }[]) => '<table class="pr-tab"><thead><tr><th class="pr-n">#</th><th style="text-align:left">Wedstrijd</th><th>Uitslag</th><th style="text-align:left">Teller</th><th class="pr-n">✓</th></tr></thead><tbody>' +
      list.map(({ m, k }) => '<tr><td class="pr-n">' + (k + 1) + "</td><td><b>" + Lt(m.a) + "</b>" + nm(m.a) + " – <b>" + Lt(m.b) + "</b>" + nm(m.b) + '</td><td class="pr-res">__ – __</td><td>' + (m.t ? "<b>" + Lt(m.t) + "</b>" + nm(m.t) : "") + '</td><td class="pr-n"><span class="pr-box"></span></td></tr>').join("") + "</tbody></table>";
    const rows = sch.map((m, k) => ({ m, k }));
    h += '<div class="pr-h2">Speelvolgorde en tellers</div>';
    if (rows.length > 15) { const half = Math.ceil(rows.length / 2); h += '<div class="pr-two">' + tab(rows.slice(0, half)) + tab(rows.slice(half)) + "</div>"; }
    else h += tab(rows);
    h += '<p class="pr-small" style="margin-top:4mm">De teller is een speler uit deze poule die de wedstrijd niet zelf speelt. Vul na afloop de plaatsen in en geef ze door aan de wedstrijdtafel.</p></section>';
    return h;
  }
  const poolSheet = (p: Stand["pools"][number]) => poolSheetCore({ title: "Poule " + esc(p.name), board: String(p.board), bestOf: boTxt(state.settings.bestOfPool), ids: p.players, name: (pid) => esc(pname(pid)), top: esc(state.name) });
  const blankPoolSheet = (n: number) => poolSheetCore({ title: "Poule " + BLS, board: BLS, bestOf: "best of " + BLS, ids: lettersN(n), name: () => "", top: "Toernooi: " + BL });
  function blankPoolSlips(n: number): string {
    const sch = L.poolSchedule(lettersN(n));
    return slipPages(sch.map((m, k) => slipHTML({ kop: null, kopHTML: "Poule " + BLS + ' <span class="pr-small">(' + n + " spelers)</span>", sub: "Wedstrijd " + (k + 1) + " van " + sch.length, bordHTML: BLS, boHTML: "best of " + BLS, names: ["<b>" + m.a + "</b> " + BL, "<b>" + m.b + "</b> " + BL], tellerHTML: "<b>" + m.t + "</b> " + BL, noTop: true })));
  }
  function blankOverview(): string {
    let h = '<section class="pr-page"><div class="pr-head"><div><div class="pr-small">Toernooi: ' + BL + '</div><h1>Poule-indeling</h1></div><div class="pr-meta">Aantal deelnemers: ' + BLS + "<br>best of " + BLS + '</div></div><div class="pr-pools pr-blank">';
    for (let i = 0; i < 9; i++) h += '<div class="pr-pool"><h3>Poule ' + BLS + " <span>Bord " + BLS + '</span></h3><ol type="A">' + lettersN(7).map(() => "<li>&nbsp;</li>").join("") + "</ol></div>";
    return h + "</div></section>";
  }
  function blankRegister(): string {
    let h = "";
    for (let pg = 0; pg < 2; pg++) {
      h += '<section class="pr-page"><div class="pr-head"><div><div class="pr-small">Toernooi: ' + BL + "</div><h1>Inschrijflijst" + (pg ? " (vervolg)" : "") + '</h1></div><div class="pr-meta">Datum: ' + BLS + '</div></div><table class="pr-tab pr-reg"><thead><tr><th class="pr-n">Nr</th><th style="text-align:left">Naam</th><th class="pr-c">Betaald</th><th class="pr-c">Poule</th><th class="pr-c">Plaats</th></tr></thead><tbody>';
      for (let i = 1; i <= 30; i++) h += '<tr><td class="pr-n">' + (pg * 30 + i) + '</td><td></td><td class="pr-c"><span class="pr-box"></span></td><td class="pr-c"></td><td class="pr-c"></td></tr>';
      h += "</tbody></table></section>";
    }
    return h;
  }
  function blankBracket(S: number): string {
    const R = L.log2(S);
    const box = (withLab: boolean) => "<div>" + (withLab ? '<div class="pr-lab">Bord ____ · Teller ______________</div>' : "") + '<div class="pr-m"><div class="r"><span class="nm"></span><span class="sc"></span></div><div class="r"><span class="nm"></span><span class="sc"></span></div></div></div>';
    let h = '<section class="pr-page pr-land pr-s' + S + ' pr-blankbr"><div class="pr-head"><div><div class="pr-small">Toernooi: ' + BL + "</div><h1>Knock-out " + S + ' spelers</h1></div><div class="pr-meta">Winnaarsronde ☐ &nbsp; Verliezersronde ☐<br>best of ' + BLS + " · finale best of " + BLS + '</div></div><div class="pr-br">';
    for (let r = 0; r < R; r++) h += '<div class="pr-col"><div class="pr-rh">' + L.roundName(S, r) + '</div><div class="pr-ms">' + L.range(S >> (r + 1)).map(() => box(S <= 16)).join("") + "</div></div>";
    h += '<div class="pr-col"><div class="pr-rh">Winnaar</div><div class="pr-ms"><div class="pr-champ">&nbsp;</div>' + (S >= 4 ? '<div><div class="pr-rh" style="height:auto;margin-bottom:1mm">3e/4e plaats</div>' + box(S <= 16) + "</div>" : "") + "</div></div>";
    return h + '</div><p class="pr-small" style="margin-top:2mm">Tip: zet spelers uit dezelfde poule in verschillende helften (de 1e boven, de 2e onder), dan treffen ze elkaar pas in de finale. Vrijlotingen bij voorkeur voor poulewinnaars.</p></section>';
  }
  function poolOverview(): string {
    let h = '<section class="pr-page"><div class="pr-head"><div><div class="pr-small">' + esc(state.name) + '</div><h1>Poule-indeling</h1></div><div class="pr-meta">' + state.players.length + " deelnemers<br>" + state.pools.length + " poules · " + boTxt(state.settings.bestOfPool) + '</div></div><div class="pr-pools pr-cols' + (state.pools.length <= 4 ? 2 : 3) + (state.pools.length > 9 ? " pr-many" : "") + '">';
    h += state.pools.map((p) => '<div class="pr-pool"><h3>Poule ' + esc(p.name) + " <span>Bord " + p.board + '</span></h3><ol type="A">' + p.players.map((pid) => "<li>" + esc(pname(pid)) + "</li>").join("") + "</ol></div>").join("");
    return h + "</div></section>";
  }
  function koSlipMatches(withQueue: boolean): Wedstrijd[] {
    if (!state.ko) return [];
    const res = L.koResolve(state);
    const on = state.ko.boards.filter((b) => b.matchId).map((b) => res.map[b.matchId as string]);
    const q = withQueue ? res.list.filter((d) => d.status === "gereed").sort(L.koPrio) : [];
    return on.concat(q);
  }
  const koBestOf = (d: Wedstrijd) => L.bestOfVoor(state.settings, d);
  const koSlipList = (withQueue: boolean) => koSlipMatches(withQueue).map((d) => slipHTML({ kop: L.wedstrijdLabel(d), sub: d.meta.board ? "" : "Bord en teller volgen", bord: d.meta.board, bestOf: koBestOf(d), a: d.players[0], b: d.players[1], tags: [tag(d.players[0]), tag(d.players[1])], teller: d.meta.board ? d.meta.teller : null }));
  function bracketPrint(k: SchemaKey): string {
    const br = state.ko && state.ko.brackets[k]; if (!br || br.size < 2) return "";
    const res = L.koResolve(state), R = L.log2(br.size);
    const box = (d: Wedstrijd) => {
      const m = d.meta || {};
      const lab = d.status === "bord" ? "Bord " + m.board + " · teller " + tname(m.teller) : (d.status === "gespeeld" && m.playedOn ? "Bord " + m.playedOn : "");
      const row = (i: number) => {
        const p = d.players[i];
        if (d.bye && p == null) return '<div class="r bye"><span class="nm">vrij</span><span class="sc"></span></div>';
        const cls = d.winner && !d.bye ? (d.winner === p ? " w" : " l") : "";
        return '<div class="r' + cls + '"><span class="nm">' + (p ? esc(pname(p)) + " <small>" + tag(p) + "</small>" : "") + '</span><span class="sc"></span></div>';
      };
      return "<div>" + (br.size <= 32 ? '<div class="pr-lab">' + esc(lab) + "&nbsp;</div>" : "") + '<div class="pr-m">' + row(0) + row(1) + "</div></div>";
    };
    let h = '<section class="pr-page pr-land pr-s' + br.size + '"><div class="pr-head"><div><div class="pr-small">' + esc(state.name) + "</div><h1>" + L.schemaTitel(k) + '</h1></div><div class="pr-meta">' + br.ent.length + " spelers · " + br.size + "-schema<br>" + boTxt(state.settings.bestOfKO) + " · finale " + boTxt(state.settings.bestOfFinal) + '</div></div><div class="pr-br">';
    for (let r = 0; r < R; r++) {
      const ms = res.list.filter((d) => d.br === k && d.r === r && !d.third);
      const perRonde = Object.keys(state.settings.bestOfRonden || {}).length > 0;
      h += '<div class="pr-col"><div class="pr-rh">' + L.roundName(br.size, r) + (perRonde ? " · bo" + L.bestOfVoor(state.settings, { r, R, third: false }) : "") + '</div><div class="pr-ms">' + ms.map(box).join("") + "</div></div>";
    }
    const bs = L.koBracketState(state, res, k), th = res.map[k + ":T"];
    h += '<div class="pr-col"><div class="pr-rh">Winnaar</div><div class="pr-ms"><div class="pr-champ">' + (bs && bs.champion ? "🏆 " + esc(pname(bs.champion)) : "&nbsp;") + "</div>" + (th ? '<div><div class="pr-rh" style="height:auto;margin-bottom:1mm">3e/4e plaats</div>' + box(th) + "</div>" : "") + "</div></div>";
    return h + "</div></section>";
  }

  type Doc = { title: string; land?: boolean; mark?: boolean; argTxt?: (a: string) => string; build: (a: string | null) => string };
  const DOCS: Record<string, Doc> = {
    poolOverview: { title: "Poule-indeling (om op te hangen)", build: () => poolOverview() },
    poolSheets: { title: "Poulebladen – 1 A4 per poule", build: (a) => state.pools.filter((_p, i) => a === "all" || a == null || +a === i).map(poolSheet).join("") },
    poolSlips: { title: "Wedstrijdbriefjes poules", build: (a) => slipPages(poolSlipList(a == null ? "all" : a)) },
    koSlips: { title: "Briefjes – wedstrijden op een bord", build: () => slipPages(koSlipList(false)), mark: true },
    koSlipsAll: { title: "Briefjes – op een bord + wachtrij", build: () => slipPages(koSlipList(true)), mark: true },
    bracketW: { title: "Schema winnaarsronde", land: true, build: () => bracketPrint("W") },
    bracketL: { title: "Schema verliezersronde", land: true, build: () => bracketPrint("L") },
    blank: { title: "Lege wedstrijdbriefjes", build: () => slipPages([1, 2, 3, 4].map(() => slipHTML({ noTop: true }))) },
    blankPoolSheet: { title: "Leeg pouleblad", build: (a) => blankPoolSheet(Number(a)), argTxt: (a) => a + " spelers" },
    blankPoolSlips: { title: "Lege poulebriefjes", build: (a) => blankPoolSlips(Number(a)), argTxt: (a) => a + " spelers" },
    blankBracket: { title: "Leeg knock-outschema", land: true, build: (a) => blankBracket(Number(a)), argTxt: (a) => a + " spelers" },
    blankOverview: { title: "Lege poule-indeling", build: () => blankOverview() },
    blankRegister: { title: "Lege inschrijflijst (60 namen)", build: () => blankRegister() },
  };
  function docTitle(doc: string, arg: string | null): string {
    const d = DOCS[doc]; const t = d.title;
    if (d.argTxt && arg != null) return t + " – " + d.argTxt(arg);
    if (arg != null && arg !== "all" && state.pools[+arg]) return t + " – poule " + state.pools[+arg].name;
    return t;
  }
  return { DOCS, docTitle, buildDoc: (doc: string, arg: string | null) => DOCS[doc].build(arg), koSlipMatches };
}
