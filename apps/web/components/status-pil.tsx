import { STATUS_LABEL, type ToernooiStatus } from "@/lib/toernooi";

const KLEUR: Record<ToernooiStatus, string> = {
  concept: "bg-white/[0.05] text-gedempt",
  inschrijving: "bg-info/10 text-[#93c5fd] ring-info/25",
  bezig: "bg-accent/10 text-[#6ee7b7] ring-accent/30",
  afgerond: "bg-white/[0.05] text-[#cbd5e1]",
};
const STIP: Record<ToernooiStatus, string> = {
  concept: "bg-gedempt", inschrijving: "bg-info", bezig: "bg-accent animate-pulse", afgerond: "bg-[#64748b]",
};

export function StatusPil({ status }: { status: ToernooiStatus }) {
  return (
    <span className={`pil ${KLEUR[status]}`}>
      <span aria-hidden className={`size-1.5 rounded-full ${STIP[status]}`} />
      {STATUS_LABEL[status]}
    </span>
  );
}
