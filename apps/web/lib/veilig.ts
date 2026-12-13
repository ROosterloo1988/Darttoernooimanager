/** Alleen interne paden toestaan als doel na inloggen (geen open redirect). */
export function veiligPad(p: FormDataEntryValue | string | null | undefined, standaard = "/dashboard"): string {
  const s = typeof p === "string" ? p : "";
  return s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/\\") ? s : standaard;
}

export function metMelding(pad: string, soort: "fout" | "ok", tekst: string): string {
  const [basis, query = ""] = pad.split("?");
  const q = new URLSearchParams(query);
  q.delete("fout");
  q.delete("ok");
  q.set(soort, tekst);
  return `${basis}?${q.toString()}`;
}

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000").replace(/\/$/, "");
}
