// Alle datums en tijden worden getoond en ingevoerd in Nederlandse tijd, ook als de server in UTC draait.
export const TZ = "Europe/Amsterdam";

/** Datum van vandaag in Nederland als 'YYYY-MM-DD'. */
export function vandaag(nu = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).format(nu);
}

/** Verschil tussen Nederlandse tijd en UTC in minuten op een bepaald moment. */
function offsetMinuten(moment: Date): number {
  const d = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: TZ, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(moment)
      .map((p) => [p.type, p.value]),
  );
  const alsUtc = Date.UTC(+d.year, +d.month - 1, +d.day, +d.hour, +d.minute, +d.second);
  return Math.round((alsUtc - moment.getTime()) / 60000);
}

/** 'YYYY-MM-DDTHH:mm' (Nederlandse tijd, uit een datetime-local veld) → ISO-tijdstip. */
export function lokaalNaarISO(waarde: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(waarde);
  if (!m) return null;
  const alsUtc = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let t = alsUtc - offsetMinuten(new Date(alsUtc)) * 60000;
  t = alsUtc - offsetMinuten(new Date(t)) * 60000; // tweede ronde voor de zomertijdovergang
  return new Date(t).toISOString();
}

/** ISO-tijdstip → 'YYYY-MM-DDTHH:mm' in Nederlandse tijd (voor een datetime-local veld). */
export function isoNaarLokaal(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  const lokaal = new Date(d.getTime() + offsetMinuten(d) * 60000);
  return lokaal.toISOString().slice(0, 16);
}

export function datumLang(datum: string): string {
  const [j, m, d] = datum.split("-").map(Number);
  return new Intl.DateTimeFormat("nl-NL", { weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(j, m - 1, d)));
}

export function datumKort(datum: string): string {
  const [j, m, d] = datum.split("-").map(Number);
  return new Intl.DateTimeFormat("nl-NL", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(j, m - 1, d)));
}

export function tijdstipKort(iso: string): string {
  return new Intl.DateTimeFormat("nl-NL", { timeZone: TZ, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }).format(new Date(iso));
}
