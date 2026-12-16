"use client";
/*
 * Borden en tablets beheren: per bord tablet of handmatig, tablet koppelen (QR of 6 cijfers), ontkoppelen,
 * verhangen en hernoemen. Ververst vanzelf (realtime) als een tablet koppelt of zich meldt.
 * Per bord staat ook wat de tablet het laatst meldde (fase 6): de stand, wijzigingen die nog niet verzonden zijn,
 * een uitslag die wacht op verbinding, de laatste geslaagde synchronisatie en sinds wanneer hij offline is.
 */
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { browserClient } from "@/lib/supabase/client";
import {
  apparaatHernoemen, apparaatOntkoppelen, apparaatVerhangen, bordModusZetten, koppelcodeMaken, type Koppelcode,
} from "@/lib/acties/borden";

export type Apparaat = { id: string; bord: number | null; naam: string; gekoppeld_op: string; laatst_gezien: string | null; status: Record<string, unknown> | null };
export type BordRegel = { nummer: number; modus: "tablet" | "handmatig"; uitzondering: boolean; nu: string | null; apparaat: Apparaat | null };

const ONLINE_MS = 50_000; // een tablet meldt zich elke 20 s

export function BordenBeheer({ toernooi, modus, regels, zonderBord, aantal }: {
  toernooi: string; modus: "tablet" | "handmatig"; regels: BordRegel[]; zonderBord: Apparaat[]; aantal: number;
}) {
  const router = useRouter();
  const [fout, setFout] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [code, setCode] = useState<(Koppelcode & { bord: number; apparaat: string | null }) | null>(null);
  const [bezig, start] = useTransition();
  const [, setTik] = useState(0);

  // realtime: tablet koppelt, meldt zich of wordt verhangen; stand wijzigt → pagina verversen (hooguit elke 3 s)
  useEffect(() => {
    const sb = browserClient();
    let laatst = 0, wacht: ReturnType<typeof setTimeout> | null = null;
    const ververs = () => {
      if (wacht) return;
      const nog = Math.max(0, 3000 - (Date.now() - laatst));
      wacht = setTimeout(() => { wacht = null; laatst = Date.now(); router.refresh(); }, nog);
    };
    const filter = `toernooi_id=eq.${toernooi}`;
    let ch: ReturnType<typeof sb.channel> | null = null, gestopt = false;
    (async () => {
      // eerst het inlogtoken aan realtime geven, anders filtert de beveiliging (RLS) alle wijzigingen weg
      const { data } = await sb.auth.getSession();
      if (gestopt) return;
      if (data.session) await sb.realtime.setAuth(data.session.access_token);
      ch = sb.channel("borden-" + toernooi)
        .on("postgres_changes", { event: "*", schema: "public", table: "bord_apparaten", filter }, ververs)
        .on("postgres_changes", { event: "*", schema: "public", table: "toernooi_borden", filter }, ververs)
        .on("postgres_changes", { event: "*", schema: "public", table: "toernooi_stand", filter }, ververs)
        .subscribe((status: string) => { if (status === "SUBSCRIBED") ververs(); }); // na (her)verbinden niets missen
    })();
    // elke 5 s de online-status bijwerken, elke 30 s (terugval) verversen
    const t = setInterval(() => setTik((x) => x + 1), 5000);
    const iv = setInterval(ververs, 30000);
    return () => { gestopt = true; if (wacht) clearTimeout(wacht); clearInterval(t); clearInterval(iv); if (ch) void sb.removeChannel(ch); };
  }, [toernooi, router]);

  // zolang het koppelvenster open is: elke 3 s kijken (naast realtime), zodat het snel sluit
  const venster = !!code;
  useEffect(() => {
    if (!venster) return;
    const t = setInterval(() => router.refresh(), 3000);
    return () => clearInterval(t);
  }, [venster, router]);

  // koppelvenster sluiten zodra er een (andere) tablet aan dat bord hangt
  useEffect(() => {
    if (!code) return;
    const a = regels.find((r) => r.nummer === code.bord)?.apparaat;
    if (a && a.id !== code.apparaat) {
      setCode(null);
      setOk(`${a.naam} is gekoppeld aan bord ${code.bord} ✓`);
    }
  }, [regels, code]);

  const doe = (fn: () => Promise<{ fout?: string }>, gelukt?: string) => start(async () => {
    setFout(null); setOk(null);
    const r = await fn();
    if (r.fout) setFout(r.fout); else { if (gelukt) setOk(gelukt); router.refresh(); }
  });

  const koppel = (bord: number, apparaat: string | null) => start(async () => {
    setFout(null); setOk(null);
    const r = await koppelcodeMaken(toernooi, bord);
    if ("fout" in r && r.fout) setFout(r.fout);
    else setCode({ ...(r as Koppelcode), bord, apparaat });
  });

  return (
    <div data-borden-beheer>
      {modus === "handmatig" && (
        <p className="melding-ok mb-4">
          Dit toernooi staat op <b>Handmatig</b>: alle borden werken met briefjes. Kies bij <b>Bewerken</b> de modus
          <b> Tablet per bord</b> om tablets te gebruiken. Je kunt hier ook per bord kiezen.
        </p>
      )}
      <p className="mb-4 text-gedempt">
        Hang aan elk bord een tablet: kies <b>Tablet koppelen</b> en scan de QR-code met de tablet, of open op de tablet
        <b> /bord</b> en typ de code. De wedstrijd van het bord verschijnt daarna vanzelf op de tablet. Valt een tablet uit, zet het
        bord dan op <b>Handmatig</b>.
      </p>
      {fout && <p className="melding-fout mb-4" role="alert">{fout}</p>}
      {ok && <p className="melding-ok mb-4" role="status">{ok}</p>}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {regels.map((r) => (
          <BordKaart key={r.nummer} r={r} aantal={aantal} bezig={bezig}
            modusZetten={(m) => doe(() => bordModusZetten(toernooi, r.nummer, m), m === "handmatig" ? `Bord ${r.nummer} wordt handmatig afgehandeld.` : `Bord ${r.nummer} gebruikt de tablet.`)}
            koppelen={() => koppel(r.nummer, r.apparaat?.id ?? null)}
            ontkoppelen={(a) => { if (confirm(`${a.naam} ontkoppelen van bord ${r.nummer}?`)) doe(() => apparaatOntkoppelen(toernooi, a.id), `${a.naam} is ontkoppeld.`); }}
            verhangen={(a, n) => doe(() => apparaatVerhangen(toernooi, a.id, n), `${a.naam} hangt nu aan bord ${n}.`)}
            hernoemen={(a) => { const n = prompt("Naam van deze tablet", a.naam); if (n && n.trim() !== a.naam) doe(() => apparaatHernoemen(toernooi, a.id, n)); }}
          />
        ))}
      </div>

      {zonderBord.length > 0 && (
        <section className="kaart mt-5" data-zonder-bord>
          <h2 className="mb-2 text-lg font-bold">Tablets zonder bord</h2>
          <ul className="space-y-2">
            {zonderBord.map((a) => (
              <li key={a.id} className="flex flex-wrap items-center gap-3">
                <span className="font-semibold">{a.naam}</span>
                <Verhang aantal={aantal} huidig={null} kies={(n) => doe(() => apparaatVerhangen(toernooi, a.id, n), `${a.naam} hangt nu aan bord ${n}.`)} />
                <button className="knop-klein knop-gevaar" onClick={() => doe(() => apparaatOntkoppelen(toernooi, a.id))}>Ontkoppelen</button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {code && <KoppelVenster code={code} sluiten={() => setCode(null)} opnieuw={() => koppel(code.bord, code.apparaat)} />}
    </div>
  );
}

function BordKaart({ r, aantal, bezig, modusZetten, koppelen, ontkoppelen, verhangen, hernoemen }: {
  r: BordRegel; aantal: number; bezig: boolean;
  modusZetten: (m: "tablet" | "handmatig") => void; koppelen: () => void;
  ontkoppelen: (a: Apparaat) => void; verhangen: (a: Apparaat, n: number) => void; hernoemen: (a: Apparaat) => void;
}) {
  const a = r.apparaat;
  const online = !!a?.laatst_gezien && Date.now() - new Date(a.laatst_gezien).getTime() < ONLINE_MS;
  return (
    <section className="kaart" data-bordkaart={r.nummer} data-modus={r.modus}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-2xl font-black">Bord {r.nummer}</h2>
        <div className="flex overflow-hidden rounded-lg border border-rand" role="group" aria-label={`Modus bord ${r.nummer}`}>
          {(["tablet", "handmatig"] as const).map((m) => (
            <button key={m} disabled={bezig} aria-pressed={r.modus === m}
              className={`px-3 py-2 text-sm font-semibold ${r.modus === m ? "bg-accent text-black" : "bg-vlak2 text-gedempt hover:text-tekst"}`}
              onClick={() => r.modus !== m && modusZetten(m)} data-modus-knop={m}>
              {m === "tablet" ? "📱 Tablet" : "✍️ Handmatig"}
            </button>
          ))}
        </div>
      </div>
      <p className="mb-1 min-h-6 text-sm text-gedempt" data-nu>{r.nu ? <>Nu: <b className="text-tekst">{r.nu}</b></> : "Geen wedstrijd"}</p>
      {a ? (
        <div className="rounded-lg bg-vlak2 p-3" data-apparaat={a.naam}>
          <div className="flex items-center gap-2">
            <span className={`inline-block h-3 w-3 rounded-full ${online ? "bg-accent" : "bg-gevaar"}`} aria-hidden />
            <button className="font-semibold hover:underline" onClick={() => hernoemen(a)} title="Naam wijzigen">{a.naam}</button>
            <span className="ml-auto text-sm text-gedempt" data-online={online ? "ja" : "nee"}>{online ? "Online" : a.laatst_gezien ? `Offline sinds ${tijd(a.laatst_gezien)}` : "Nog niet gezien"}</span>
          </div>
          <TabletStatus a={a} online={online} />
          <div className="mt-3 flex flex-wrap gap-2">
            <Verhang aantal={aantal} huidig={r.nummer} kies={(n) => verhangen(a, n)} />
            <button className="knop-klein" onClick={koppelen} disabled={bezig}>Andere tablet</button>
            <button className="knop-klein knop-gevaar" onClick={() => ontkoppelen(a)} disabled={bezig} data-ontkoppel>Ontkoppelen</button>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3 rounded-lg border border-dashed border-rand p-3">
          <span className="text-gedempt">Geen tablet</span>
          <button className="knop-klein knop-primair ml-auto" onClick={koppelen} disabled={bezig} data-koppel-bord={r.nummer}>Tablet koppelen</button>
        </div>
      )}
    </section>
  );
}

/** Wat de tablet het laatst meldde over het scoren (zie scoorStatus in components/bord/scoren.tsx). */
function TabletStatus({ a, online }: { a: Apparaat; online: boolean }) {
  const s = a.status ?? {};
  const stand = typeof s.stand === "string" ? s.stand : null;
  const wachtrij = typeof s.wachtrij === "number" ? s.wachtrij : 0;
  const bevestigen = s.bevestigen === true;
  const sync = typeof s.sync === "string" ? s.sync : null;
  if (!stand && !wachtrij && !bevestigen && !sync) return null;
  return (
    <div className="mt-2 space-y-1 text-sm" data-tabletstatus>
      {stand && <p data-tablet-stand-tekst>{online ? "Stand" : "Laatst gemelde stand"}: <b>{stand}</b></p>}
      {wachtrij > 0 && (
        <p className="font-semibold text-let-op" data-wachtrij={wachtrij}>
          ⚠ {wachtrij === 1 ? "1 wijziging" : `${wachtrij} wijzigingen`} nog niet verzonden
        </p>
      )}
      {bevestigen && <p className="font-semibold text-let-op" data-bevestig-wacht>⚠ Uitslag wacht op verbinding</p>}
      {sync && <p className="text-gedempt" data-laatste-sync>Laatst gesynchroniseerd {geleden(sync)}</p>}
      {!online && a.laatst_gezien && (
        <p className="text-gedempt">Wat de tablet intussen scoort, komt binnen zodra hij weer verbinding heeft.</p>
      )}
    </div>
  );
}

function tijd(iso: string): string {
  const d = new Date(iso);
  const vandaag = d.toDateString() === new Date().toDateString();
  const t = d.toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });
  const recent = Date.now() - d.getTime() < 3_600_000;
  return vandaag ? (recent ? `${t} (${geleden(iso)})` : t) : `${d.toLocaleDateString("nl-NL")} ${t}`;
}

function Verhang({ aantal, huidig, kies }: { aantal: number; huidig: number | null; kies: (n: number) => void }) {
  return (
    <select className="invoer min-h-10 w-auto py-1 text-sm" value="" aria-label="Naar ander bord"
      onChange={(e) => { const n = Number(e.target.value); if (n) kies(n); }} data-verhang>
      <option value="">{huidig ? "Verhangen naar…" : "Aan bord hangen…"}</option>
      {Array.from({ length: aantal }, (_, i) => i + 1).filter((n) => n !== huidig).map((n) => <option key={n} value={n}>Bord {n}</option>)}
    </select>
  );
}

function KoppelVenster({ code, sluiten, opnieuw }: { code: Koppelcode & { bord: number }; sluiten: () => void; opnieuw: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [rest, setRest] = useState(0);
  useEffect(() => { ref.current?.showModal(); }, []);
  useEffect(() => {
    const tik = () => setRest(Math.max(0, Math.round((new Date(code.verloopt_op).getTime() - Date.now()) / 1000)));
    tik();
    const t = setInterval(tik, 1000);
    return () => clearInterval(t);
  }, [code.verloopt_op]);
  const pad = code.url.replace(/\?.*$/, "");
  return (
    <dialog ref={ref} onClose={sluiten} className="m-auto w-[min(92vw,34rem)] rounded-2xl border border-rand bg-vlak p-6 text-tekst backdrop:bg-black/70" data-koppelvenster>
      <h2 className="text-2xl font-bold">Tablet koppelen aan bord {code.bord}</h2>
      <p className="mt-1 text-gedempt">Scan de QR-code met de camera van de tablet, of open <b>{pad}</b> en typ de code.</p>
      {rest > 0 ? (
        <>
          <div className="mx-auto mt-4 w-64 rounded-xl bg-white p-2" dangerouslySetInnerHTML={{ __html: code.qr }} />
          <p className="mt-4 text-center font-mono text-6xl font-black tracking-[0.25em]" data-koppelcode>{code.code}</p>
          <p className="mt-2 text-center text-sm text-gedempt">Nog {Math.floor(rest / 60)}:{String(rest % 60).padStart(2, "0")} geldig · één keer te gebruiken</p>
        </>
      ) : (
        <div className="mt-4 text-center">
          <p className="text-lg">De code is verlopen.</p>
          <button className="knop-primair mt-3" onClick={opnieuw}>Nieuwe code</button>
        </div>
      )}
      <div className="mt-5 flex justify-end"><button className="knop" onClick={() => ref.current?.close()}>Sluiten</button></div>
    </dialog>
  );
}

function geleden(iso: string): string {
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 90) return `${s} s geleden`;
  if (s < 3600) return `${Math.round(s / 60)} min geleden`;
  return new Date(iso).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" });
}
