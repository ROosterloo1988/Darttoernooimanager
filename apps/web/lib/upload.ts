import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

export const MAX_LOGO = 2 * 1024 * 1024;
type Soort = { type: string; ext: string };

/** Herkent het bestandstype aan de inhoud (niet aan de naam): PNG, JPG, WebP of SVG. */
function herken(b: Uint8Array, tekst: string): Soort | null {
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { type: "image/png", ext: "png" };
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { type: "image/jpeg", ext: "jpg" };
  if (tekst.startsWith("RIFF") && tekst.slice(8, 12) === "WEBP") return { type: "image/webp", ext: "webp" };
  const begin = tekst.replace(/^﻿/, "").trimStart();
  if ((begin.startsWith("<?xml") || begin.startsWith("<svg") || begin.startsWith("<!--") || begin.startsWith("<!DOCTYPE svg")) && /<svg[\s>]/i.test(tekst)) {
    return { type: "image/svg+xml", ext: "svg" };
  }
  return null;
}

/** SVG mag geen scripts, gebeurtenissen of verwijzingen naar buiten bevatten. */
function svgVeilig(t: string): boolean {
  return !/<script|<foreignObject|<iframe|<embed|<object|\son[a-z]+\s*=|javascript:|<!ENTITY|(?:xlink:)?href\s*=\s*["']\s*(?!#|data:image\/(?:png|jpeg|webp);)/i.test(t);
}

/** Controleert een geüpload logo. Geeft een foutmelding of de gegevens om op te slaan. */
export async function controleerLogo(v: FormDataEntryValue | null): Promise<{ fout: string } | { data: Uint8Array; soort: Soort }> {
  if (!v || typeof v === "string" || v.size === 0) return { fout: "Kies een logo (PNG, JPG, SVG of WebP)." };
  if (v.size > MAX_LOGO) return { fout: "Het logo is te groot (maximaal 2 MB)." };
  const data = new Uint8Array(await v.arrayBuffer());
  const tekst = new TextDecoder("utf-8", { fatal: false }).decode(data.slice(0, Math.min(data.length, 2 * 1024 * 1024)));
  const soort = herken(data, tekst);
  if (!soort) return { fout: "Dit bestand is geen PNG, JPG, SVG of WebP." };
  if (soort.ext === "svg" && !svgVeilig(tekst)) return { fout: "Deze SVG bevat scripts of externe verwijzingen en is daarom niet toegestaan. Sla het logo op als PNG." };
  return { data, soort };
}

/** Uploadt een gecontroleerd logo naar de eigen map van de gebruiker. Geeft het pad terug. */
export async function uploadLogo(supabase: SupabaseClient, eigenaar: string, voorvoegsel: string, l: { data: Uint8Array; soort: Soort }): Promise<{ pad: string } | { fout: string }> {
  const pad = `${eigenaar}/${voorvoegsel}-${crypto.randomUUID()}.${l.soort.ext}`;
  const { error } = await supabase.storage.from("logos").upload(pad, l.data, { contentType: l.soort.type, cacheControl: "31536000", upsert: false });
  if (error) return { fout: "Uploaden mislukt: " + error.message };
  return { pad };
}

export async function verwijderLogo(supabase: SupabaseClient, pad: string | null | undefined) {
  if (pad) await supabase.storage.from("logos").remove([pad]);
}
