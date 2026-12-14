/** Openbaar adres van een logo in de opslag (bucket "logos"). Werkt op de server en in de browser. */
export function logoUrl(pad: string | null | undefined): string | null {
  if (!pad) return null;
  const basis = (process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
  return `${basis}/storage/v1/object/public/logos/${pad.split("/").map(encodeURIComponent).join("/")}`;
}
