"use client";
import { createContext, useContext } from "react";
import type { ReactNode } from "react";
import type { Stand, ActieUitkomst } from "@dart/logica";
import type { Stap } from "@/lib/wedstrijdtafel/gebruik-stand";

export type Weergave = "dash" | "reg" | "pools" | "rank" | "ko" | "slips" | "print" | "menu";
export type Ui = {
  view: Weergave; koTab: "W" | "L" | "B"; showAll: boolean; sel: string | null;
  modal: { t: "match" | "teller"; id: string } | null; preview: { doc: string; arg: string | null } | null;
};
export type Knop<T> = { label: string; value: T; cls?: string };
/** type: v2, enkel of koppels (ontbreekt = enkel). */
export type ToernooiInfo = { id: string; naam: string; status: string; isEigenaar: boolean; inschrijvingenUrl: string; incheckenUrl: string; type?: "enkel" | "koppels" };

export type Tafel = {
  st: Stand;
  info: ToernooiInfo;
  ui: Ui;
  zetUi: (p: Partial<Ui>) => void;
  ga: (v: Weergave) => void;
  doe: (label: string, fn: (s: Stand) => ActieUitkomst, opties?: { metOngedaan?: boolean; ok?: string }) => boolean;
  melding: (tekst: string, metOngedaan?: boolean) => void;
  vraag: <T>(titel: string, inhoud: ReactNode, knoppen: Knop<T>[]) => Promise<T | null>;
  heropenen: () => void;
  stappen: Stap[];
  afronden: () => Promise<void>;
  /** Labels van stappen die nog opgeslagen moeten worden (bijv. zonder verbinding). */
  wachtend: string[];
  offline: boolean;
  importKnop: ReactNode;
};

export const TafelContext = createContext<Tafel | null>(null);
export function useTafel(): Tafel {
  const t = useContext(TafelContext);
  if (!t) throw new Error("useTafel buiten de wedstrijdtafel");
  return t;
}
