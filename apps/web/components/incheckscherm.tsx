"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { browserClient } from "@/lib/supabase/client";
import { aanwezigZetten, betaaldZetten, inschrijvingenOphalen, lidAanwezigZetten, terPlekkeToevoegen } from "@/lib/acties/inschrijvingen";
import { actieveLeden, METHODES, naamVan, sorteer, tellingen, zoekTekst, type Inschrijving, type Lid, type Methode } from "@/lib/inschrijving";
import { euro } from "@/lib/toernooi";

type Weergave = "binnen_niet" | "binnen" | "alle";
type Melding = { tekst: string; ongedaan?: () => void; fout?: boolean };

export function Incheckscherm({ toernooiId, begin, inschrijfgeld, koppels = false }: { toernooiId: string; begin: Inschrijving[]; inschrijfgeld: number; koppels?: boolean }) {
  const [lijst, setLijst] = useState(begin);
  const [zoek, setZoek] = useState("");
  const [toon, setToon] = useState<Weergave>("binnen_niet");
  const [methode, setMethode] = useState<Methode>("contant");
  const [melding, setMelding] = useState<Melding | null>(null);
  const [toevoegen, setToevoegen] = useState(false);
  const [bezig, setBezig] = useState<Set<string>>(new Set());
  const [live, setLive] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const herlaadTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const m = localStorage.getItem("betaalmethode");
    // na het hydrateren de opgeslagen voorkeur laden (localStorage bestaat niet op de server)
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (m && m in METHODES) setMethode(m as Methode);
  }, []);

  const toonMelding = (m: Melding) => {
    setMelding(m);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setMelding(null), m.fout ? 8000 : 8000);
  };

  const herlaad = useCallback(() => {
    if (herlaadTimer.current) clearTimeout(herlaadTimer.current);
    herlaadTimer.current = setTimeout(async () => setLijst(await inschrijvingenOphalen(toernooiId)), 250);
  }, [toernooiId]);

  // Realtime: wijzigingen van andere apparaten (en als vangnet elke 30 seconden / bij terugkeren naar de app)
  useEffect(() => {
    const sb = browserClient();
    let kanaal: ReturnType<typeof sb.channel> | null = null;
    let gestopt = false;
    (async () => {
      // eerst het inlogtoken aan realtime geven, anders filtert de beveiliging (RLS) alle wijzigingen weg
      const { data } = await sb.auth.getSession();
      if (gestopt) return;
      if (data.session) await sb.realtime.setAuth(data.session.access_token);
      kanaal = sb
        .channel(`inchecken-${toernooiId}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "inschrijvingen", filter: `toernooi_id=eq.${toernooiId}` }, herlaad)
        .on("postgres_changes", { event: "*", schema: "public", table: "inschrijving_leden", filter: `toernooi_id=eq.${toernooiId}` }, herlaad)
        .subscribe((status: string) => {
          setLive(status === "SUBSCRIBED");
          if (status === "SUBSCRIBED") herlaad(); // na (her)verbinden niets missen
        });
    })();
    const iv = setInterval(herlaad, 30000);
    const zicht = () => document.visibilityState === "visible" && herlaad();
    document.addEventListener("visibilitychange", zicht);
    return () => {
      gestopt = true;
      if (kanaal) sb.removeChannel(kanaal);
      clearInterval(iv);
      document.removeEventListener("visibilitychange", zicht);
    };
  }, [toernooiId, herlaad]);

  const pas = (id: string, wijz: Partial<Inschrijving>) => setLijst((l) => l.map((i) => (i.id === id ? { ...i, ...wijz } : i)));

  async function uitvoeren(id: string, optimistisch: Partial<Inschrijving>, actie: () => Promise<{ ok: boolean; fout?: string }>, tekst: string, terug: () => void) {
    const oud = lijst.find((i) => i.id === id);
    if (!oud || bezig.has(id)) return;
    setBezig((b) => new Set(b).add(id));
    pas(id, optimistisch);
    const r = await actie();
    setBezig((b) => {
      const n = new Set(b);
      n.delete(id);
      return n;
    });
    if (!r.ok) {
      pas(id, oud);
      toonMelding({ tekst: r.fout ?? "Er ging iets mis.", fout: true });
    } else toonMelding({ tekst, ongedaan: terug });
    herlaad();
  }

  /** Eén speler van een koppel in- of uitchecken. */
  function wisselLid(i: Inschrijving, l: Lid) {
    const nu = new Date().toISOString(), aan = !l.aanwezig_op;
    if (aan && i.status !== "aangemeld" && !confirm(`${naamVan(i)} staat ${i.status === "wachtlijst" ? "op de wachtlijst" : "als afgemeld"}. Toch inchecken en laten meedoen?`)) return;
    const leden = (i.inschrijving_leden ?? []).map((x) => (x.id === l.id ? { ...x, aanwezig_op: aan ? nu : null } : x));
    const allebei = actieveLeden({ inschrijving_leden: leden }).every((x) => x.aanwezig_op);
    const naam = l.personen?.naam ?? "";
    uitvoeren(i.id, { inschrijving_leden: leden, aanwezig_op: allebei ? nu : null, ...(aan ? { status: "aangemeld" as const } : {}) },
      () => lidAanwezigZetten(toernooiId, l.id, aan),
      aan ? `${naam} is ingecheckt ✓${allebei ? ` – ${naamVan(i)} is compleet` : " (wacht op de partner)"}` : `${naam}: inchecken ongedaan gemaakt`,
      () => wisselLid({ ...i, inschrijving_leden: leden }, { ...l, aanwezig_op: aan ? nu : null }));
  }

  function wisselAanwezig(i: Inschrijving) {
    const naam = naamVan(i);
    if (i.aanwezig_op) {
      uitvoeren(i.id, { aanwezig_op: null }, () => aanwezigZetten(toernooiId, i.id, false), `${naam}: inchecken ongedaan gemaakt`, () => wisselAanwezig({ ...i, aanwezig_op: null }));
    } else {
      if (i.status !== "aangemeld" && !confirm(`${naam} staat ${i.status === "wachtlijst" ? "op de wachtlijst" : "als afgemeld"}. Toch inchecken en laten meedoen?`)) return;
      const nu = new Date().toISOString();
      uitvoeren(i.id, { aanwezig_op: nu, status: "aangemeld", wachtlijst_positie: null }, () => aanwezigZetten(toernooiId, i.id, true), `${naam} is ingecheckt ✓`, () => wisselAanwezig({ ...i, aanwezig_op: nu, status: "aangemeld" }));
    }
  }

  function wisselBetaald(i: Inschrijving) {
    const naam = naamVan(i);
    if (i.betaald_op) {
      uitvoeren(i.id, { betaald_op: null }, () => betaaldZetten(toernooiId, i.id, null), `${naam}: betaling ongedaan gemaakt`, () => wisselBetaald({ ...i, betaald_op: null }));
    } else {
      const nu = new Date().toISOString();
      uitvoeren(i.id, { betaald_op: nu }, () => betaaldZetten(toernooiId, i.id, methode), `${naam} heeft betaald (${METHODES[methode].toLowerCase()})`, () => wisselBetaald({ ...i, betaald_op: nu }));
    }
  }

  const tel = tellingen(lijst);
  const zichtbaar = useMemo(() => {
    const z = zoek.trim().toLowerCase();
    return sorteer(lijst).filter((i) => {
      if (z && !zoekTekst(i).includes(z)) return false;
      if (toon === "alle") return true;
      if (i.status !== "aangemeld") return false;
      return toon === "binnen" ? !!i.aanwezig_op : !i.aanwezig_op;
    });
  }, [lijst, zoek, toon]);
  const pct = tel.aangemeld ? Math.round((100 * tel.aanwezig) / tel.aangemeld) : 0;

  return (
    <div className="pb-24">
      <div className="mb-3 flex flex-wrap items-end gap-x-6 gap-y-2">
        <p className="text-2xl" data-incheck-telling>
          <b className="text-4xl">{tel.aanwezig}</b> van {tel.aangemeld} aanwezig
          <span className="ml-3 text-lg text-gedempt">{tel.betaald} betaald{tel.wachtlijst ? ` · ${tel.wachtlijst} wachtlijst` : ""}</span>
        </p>
        <div className="flex-1" />
        <span className={`text-sm font-semibold ${live ? "text-accent" : "text-let-op"}`} data-live={live ? "ja" : "nee"} title={live ? "Wijzigingen van andere apparaten komen direct binnen" : "Geen live-verbinding: de lijst wordt elke 30 seconden ververst"}>
          ● {live ? "Live" : "Niet live"}
        </span>
        <button className="knop-primair text-lg" onClick={() => setToevoegen((v) => !v)} aria-expanded={toevoegen}>+ Ter plekke toevoegen</button>
      </div>
      <div className="mb-4 h-3 overflow-hidden rounded-full bg-vlak2" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full bg-accent transition-all" style={{ width: `${pct}%` }} />
      </div>

      {toevoegen && <TerPlekke koppels={koppels} toernooiId={toernooiId} methodeStandaard={methode} inschrijfgeld={inschrijfgeld} klaar={(m) => { setToevoegen(false); toonMelding({ tekst: m }); herlaad(); }} />}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input className="invoer max-w-sm text-lg" type="search" value={zoek} onChange={(e) => setZoek(e.target.value)} placeholder="Zoek op naam…" aria-label="Zoek op naam" />
        <div className="flex gap-1" role="group" aria-label="Weergave">
          {([["binnen_niet", `Nog niet binnen (${tel.nietAanwezig})`], ["binnen", `Binnen (${tel.aanwezig})`], ["alle", "Alle"]] as [Weergave, string][]).map(([k, l]) => (
            <button key={k} className={`knop-klein ${toon === k ? "border-accent bg-[#0f2f1e]" : ""}`} aria-pressed={toon === k} onClick={() => setToon(k)}>{l}</button>
          ))}
        </div>
        <div className="flex-1" />
        <label className="flex items-center gap-2 text-sm text-gedempt">
          Betaalwijze bij €
          <select className="invoer w-auto min-h-10 py-1" value={methode} onChange={(e) => { setMethode(e.target.value as Methode); localStorage.setItem("betaalmethode", e.target.value); }}>
            {Object.entries(METHODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
      </div>

      {zichtbaar.length === 0 ? (
        <p className="text-lg text-gedempt">{zoek ? "Niemand gevonden met deze naam. Voeg de speler ter plekke toe." : toon === "binnen_niet" ? "Iedereen is binnen! 🎯" : koppels ? "Geen koppels." : "Geen spelers."}</p>
      ) : (
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(170px,1fr))] gap-3">
          {zichtbaar.map((i) => {
            const binnen = !!i.aanwezig_op, uit = i.status !== "aangemeld", naam = naamVan(i), leden = actieveLeden(i);
            const euroKnop = (
                <button
                  onClick={() => wisselBetaald(i)}
                  disabled={bezig.has(i.id)}
                  aria-label={i.betaald_op ? `${naam}: betaald, tik om ongedaan te maken` : `${naam}: markeer als betaald`}
                  data-betaald={i.betaald_op ? "ja" : "nee"}
                  className={`absolute top-2 right-2 flex size-12 items-center justify-center rounded-xl border-2 text-xl font-black ${
                    i.betaald_op ? "border-[#8a6d1f] bg-[#2a2410] text-[#ffd58a]" : "border-rand bg-achtergrond text-gedempt"
                  }`}
                >
                  €
                </button>
            );
            if (leden.length) return (
              <li key={i.id} className={`relative col-span-1 rounded-2xl border-2 p-3 sm:col-span-2 ${binnen ? "border-accent bg-[#0f3a24]" : uit ? "border-dashed border-rand bg-vlak opacity-80" : "border-rand bg-vlak2"}`} data-koppel-tegel={naam}>
                <div className="min-h-12 pr-14">
                  <span className="text-lg leading-tight font-bold">{naam}</span>
                  <span className={`block text-sm ${binnen ? "text-[#8ff0b9]" : "text-gedempt"}`}>
                    {binnen ? "✓ Koppel aanwezig" : i.status === "wachtlijst" ? `Wachtlijst #${i.wachtlijst_positie}` : i.status === "afgemeld" ? "Afgemeld" : "Tik per speler om in te checken"}
                  </span>
                </div>
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {leden.map((l) => (
                    <button key={l.id} onClick={() => wisselLid(i, l)} disabled={bezig.has(i.id)} aria-pressed={!!l.aanwezig_op} data-tegel={l.personen?.naam}
                      className={`min-h-14 rounded-xl border-2 px-2 text-left font-semibold leading-tight active:scale-[.97] ${l.aanwezig_op ? "border-accent bg-[#0f3a24] text-[#8ff0b9]" : "border-rand bg-achtergrond"}`}>
                      {l.aanwezig_op ? "✓ " : ""}{l.personen?.naam}
                    </button>
                  ))}
                </div>
                {euroKnop}
              </li>
            );
            return (
              <li key={i.id} className="relative">
                <button
                  onClick={() => wisselAanwezig(i)}
                  disabled={bezig.has(i.id)}
                  data-tegel={naam}
                  aria-pressed={binnen}
                  className={`flex min-h-24 w-full flex-col items-start justify-between rounded-2xl border-2 p-3 pr-14 text-left transition active:scale-[.97] ${
                    binnen ? "border-accent bg-[#0f3a24]" : uit ? "border-dashed border-rand bg-vlak opacity-80" : "border-rand bg-vlak2 hover:border-gedempt"
                  }`}
                >
                  <span className="text-lg leading-tight font-bold">{naam}</span>
                  <span className={`text-sm ${binnen ? "text-[#8ff0b9]" : "text-gedempt"}`}>
                    {binnen ? "✓ Aanwezig" : i.status === "wachtlijst" ? `Wachtlijst #${i.wachtlijst_positie}` : i.status === "afgemeld" ? "Afgemeld" : "Tik om in te checken"}
                  </span>
                </button>
                {euroKnop}
              </li>
            );
          })}
        </ul>
      )}

      {melding && (
        <div className={`fixed inset-x-3 bottom-3 z-20 mx-auto flex max-w-xl items-center gap-3 rounded-2xl border-2 px-4 py-3 text-lg shadow-2xl ${melding.fout ? "border-gevaar bg-[#3a1416]" : "border-accent bg-[#0f2f1e]"}`} role="status">
          <span className="flex-1">{melding.tekst}</span>
          {melding.ongedaan && <button className="knop-klein" onClick={() => { const f = melding.ongedaan!; setMelding(null); f(); }}>Ongedaan maken</button>}
        </div>
      )}
    </div>
  );
}

function TerPlekke({ toernooiId, methodeStandaard, inschrijfgeld, klaar, koppels }: { toernooiId: string; methodeStandaard: Methode; inschrijfgeld: number; klaar: (melding: string) => void; koppels: boolean }) {
  const [fout, setFout] = useState<string | null>(null);
  const [bezig, setBezig] = useState(false);
  const [betaald, setBetaald] = useState<string>(methodeStandaard);
  return (
    <form
      className="kaart mb-4 grid gap-3 md:grid-cols-2"
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        setBezig(true);
        setFout(null);
        const tekst = (k: string) => String(fd.get(k) ?? "");
        const namen = koppels ? { naam1: tekst("naam1"), naam2: tekst("naam2"), team: tekst("team") } : { naam: tekst("naam") };
        const r = await terPlekkeToevoegen(toernooiId, { ...namen, email: tekst("email"), telefoon: tekst("telefoon"), methode: betaald || null });
        setBezig(false);
        const wie = koppels ? (tekst("team").trim() || `${tekst("naam1").trim()} & ${tekst("naam2").trim()}`) : tekst("naam").trim();
        if (!r.ok) setFout(r.fout);
        else klaar(`${wie} toegevoegd en ingecheckt ✓`);
      }}
    >
      <h2 className="text-lg font-bold md:col-span-2">{koppels ? "Koppel ter plekke toevoegen" : "Speler ter plekke toevoegen"}</h2>
      {fout && <p className="melding-fout md:col-span-2">{fout}</p>}
      {koppels ? (
        <>
          <div>
            <label className="label" htmlFor="tp-naam1">Speler 1</label>
            <input className="invoer text-lg" id="tp-naam1" name="naam1" required maxLength={80} autoFocus autoComplete="off" />
          </div>
          <div>
            <label className="label" htmlFor="tp-naam2">Speler 2</label>
            <input className="invoer text-lg" id="tp-naam2" name="naam2" required maxLength={80} autoComplete="off" />
          </div>
          <div className="md:col-span-2">
            <label className="label" htmlFor="tp-team">Teamnaam (optioneel)</label>
            <input className="invoer" id="tp-team" name="team" maxLength={60} autoComplete="off" placeholder="Leeg: de namen, bijv. Jan & Piet" />
          </div>
        </>
      ) : (
        <div className="md:col-span-2">
          <label className="label" htmlFor="tp-naam">Naam</label>
          <input className="invoer text-lg" id="tp-naam" name="naam" required maxLength={80} autoFocus autoComplete="off" />
        </div>
      )}
      <div>
        <label className="label" htmlFor="tp-email">E-mail (optioneel)</label>
        <input className="invoer" id="tp-email" name="email" type="email" autoComplete="off" />
      </div>
      <div>
        <label className="label" htmlFor="tp-tel">Telefoon (optioneel)</label>
        <input className="invoer" id="tp-tel" name="telefoon" type="tel" autoComplete="off" />
      </div>
      <div>
        <label className="label" htmlFor="tp-betaald">Betaald{inschrijfgeld ? ` (${euro(inschrijfgeld)})` : ""}</label>
        <select className="invoer" id="tp-betaald" value={betaald} onChange={(e) => setBetaald(e.target.value)}>
          {Object.entries(METHODES).map(([k, v]) => <option key={k} value={k}>Ja, {v.toLowerCase()}</option>)}
          <option value="">Nog niet betaald</option>
        </select>
      </div>
      <div className="flex items-end gap-2">
        <button className="knop-primair text-lg" disabled={bezig}>{bezig ? "Bezig…" : "Toevoegen en inchecken"}</button>
      </div>
    </form>
  );
}
