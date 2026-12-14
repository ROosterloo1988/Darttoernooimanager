"use client";
import "./tafel.css";
import * as D from "@dart/logica";
import type { Stand } from "@dart/logica";
import { TafelContext, type Tafel } from "./context";
import { SchemaSectie } from "./knockout";

const niets = () => false;

/** Knock-outschema's van een gespeeld toernooi, alleen-lezen (voor de historie). */
export function HistorieSchema({ stand }: { stand: Stand }) {
  if (!stand.ko) return null;
  const res = D.koResolve(stand);
  const tafel: Tafel = {
    st: stand, info: { id: "", naam: stand.name, status: "afgerond", isEigenaar: false, inschrijvingenUrl: "", incheckenUrl: "" },
    ui: { view: "ko", koTab: "B", showAll: false, sel: null, modal: null, preview: null },
    zetUi: niets, ga: niets, doe: niets, melding: niets, vraag: async () => null, heropenen: niets, stappen: [], afronden: async () => {}, wachtend: [], offline: false, importKnop: null,
  };
  return (
    <TafelContext.Provider value={tafel}>
      <div className="tafel">
        {(["W", "L"] as const).filter((k) => stand.ko!.brackets[k]).map((k) => <SchemaSectie key={k} k={k} res={res} alleenLezen />)}
      </div>
    </TafelContext.Provider>
  );
}
