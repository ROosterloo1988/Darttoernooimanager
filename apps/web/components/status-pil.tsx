import { STATUS_LABEL, type ToernooiStatus } from "@/lib/toernooi";

const KLEUR: Record<ToernooiStatus, string> = {
  concept: "bg-vlak2 text-gedempt",
  inschrijving: "bg-[#13304f] text-[#9ccbff]",
  bezig: "bg-[#0f3a24] text-[#8ff0b9]",
  afgerond: "bg-[#2b2b2b] text-[#d0d0d0]",
};

export function StatusPil({ status }: { status: ToernooiStatus }) {
  return <span className={`pil ${KLEUR[status]}`}>{STATUS_LABEL[status]}</span>;
}
