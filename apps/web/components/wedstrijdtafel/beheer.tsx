"use client";
import { useEffect, useRef, useState } from "react";
import { useTafel } from "./context";
import { SetRij } from "./weergaven";

/** Tab Beheer: borden, instellingen, back-up (zelfde JSON als de offline app), geschiedenis, scherm aan houden. */
export function Beheer() {
  const { st, doe, stappen, info, wachtend, offline, importKnop } = useTafel();
  const s = st;
  const [wake, setWake] = useState(false);
  const lock = useRef<{ release: () => Promise<void> } | null>(null);

  useEffect(() => {
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    let gestopt = false;
    const aan = async () => { try { if (wake && nav.wakeLock && document.visibilityState === "visible") { const l = await nav.wakeLock.request("screen"); if (gestopt) l.release(); else lock.current = l; } } catch { /* niet ondersteund */ } };
    aan();
    document.addEventListener("visibilitychange", aan);
    return () => { gestopt = true; document.removeEventListener("visibilitychange", aan); lock.current?.release().catch(() => {}); lock.current = null; };
  }, [wake]);

  const exporteren = () => {
    const data = { app: "darttoernooi", v: 1, exported: new Date().toISOString(), state: s };
    const blob = new Blob([JSON.stringify(data, null, 1)], { type: "application/json" });
    const d = new Date(), pad = (n: number) => String(n).padStart(2, "0");
    const slug = (s.name || "toernooi").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "toernooi";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = slug + "-backup-" + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "-" + pad(d.getHours()) + pad(d.getMinutes()) + ".json";
    document.body.appendChild(a); a.click();
    setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  };

  return (
    <>
      {s.ko && s.phase === "knockout" ? (
        <div className="card"><h2>Borden (knock-out)</h2>
          <p className="hint">Zet een bord buiten gebruik als het (tijdelijk) niet beschikbaar is.</p>
          <div className="row">{s.ko.boards.map((b) => (
            <button key={b.n} className={b.off ? "danger" : ""} onClick={() => doe("Bord " + b.n + (b.off ? " weer in gebruik" : " buiten gebruik"), (x) => { const y = x.ko!.boards.find((z) => z.n === b.n)!; y.off = !y.off; })}>
              Bord {b.n}: {b.off ? "buiten gebruik" : b.matchId ? "bezet" : "vrij"}
            </button>
          ))}</div>
          <div className="row" style={{ marginTop: ".6rem" }}><SetRij k="boards" label="Aantal borden" val={s.settings.boards} min={1} max={40} /></div>
        </div>
      ) : (
        <div className="card"><h2>Instellingen</h2><div className="sets"><SetRij k="boards" label="Aantal borden" val={s.settings.boards} min={1} max={40} /><SetRij k="minutes" label="Minuten per wedstrijd" val={s.settings.minutes} min={3} max={60} /></div></div>
      )}
      <div className="card"><h2>Back-up</h2>
        <p>De stand wordt na elke stap automatisch online opgeslagen en is op elk apparaat van de organisatie en de medewerkers te zien. Valt het internet weg, dan kun je gewoon doorgaan: de wijzigingen worden op dit apparaat bewaard en opgeslagen zodra er weer verbinding is.</p>
        <p className="hint">Een back-upbestand is uitwisselbaar met de offline app: open het daar via Beheer → Back-up importeren, of importeer hier een back-up uit de offline app{info.isEigenaar ? "" : " (alleen de organisator)"}.</p>
        <div className="row"><button className="pri" onClick={exporteren}>⬇ Back-up exporteren (JSON)</button>{importKnop}</div>
      </div>
      <div className="card"><h2>Geschiedenis</h2>
        <p className="hint">Elke stap kan ongedaan gemaakt worden met de knop &quot;↶ Ongedaan&quot; bovenin, ook als hij op een ander apparaat is gedaan.</p>
        {wachtend.length > 0 && (
          <div data-wachtend-lijst>
            <p className="warn">{offline ? "Nog niet opgeslagen (geen verbinding):" : "Wordt opgeslagen:"}</p>
            <ul style={{ paddingLeft: "1.6rem", listStyle: "circle" }}>{[...wachtend].reverse().map((l, i) => <li key={i}>{l}</li>)}</ul>
          </div>
        )}
        {stappen.length ? (
          <ol style={{ paddingLeft: "1.6rem" }} data-geschiedenis>
            {stappen.map((x) => (
              <li key={x.id} style={x.ongedaan ? { textDecoration: "line-through", opacity: .6 } : undefined}>
                {x.label} <small>{new Date(x.op).toLocaleTimeString("nl-NL", { hour: "2-digit", minute: "2-digit" })}{x.ongedaan ? " · ongedaan gemaakt" : ""}</small>
              </li>
            ))}
          </ol>
        ) : <p className="muted">Nog geen stappen.</p>}
      </div>
      <div className="card"><h2>Scherm</h2><button className={wake ? "on" : ""} onClick={() => setWake(!wake)}>Scherm aan houden: {wake ? "aan" : "uit"}</button></div>
      <p className="muted">Toernooi: {info.naam}. Rechten: {info.isEigenaar ? "organisator" : "medewerker"}.</p>
    </>
  );
}
