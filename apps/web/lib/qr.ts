import "server-only";
import QRCode from "qrcode";
import type { SupabaseClient } from "@supabase/supabase-js";

/** QR-code als SVG-tekst (zwart op wit, goed te printen en te scannen). Met logo in het midden: hoogste
 *  foutcorrectie (H, tot ±30% beschadiging), zodat het logo de code niet onleesbaar maakt. */
export async function qrSvg(tekst: string, metLogo = false): Promise<string> {
  return QRCode.toString(tekst, { type: "svg", margin: 1, errorCorrectionLevel: metLogo ? "H" : "M", color: { dark: "#000000", light: "#ffffff" } });
}

/** Logo voor in de QR-code van een toernooi: de hoofdsponsor, anders de eerste gekozen sponsor (null = geen sponsoren). */
export async function qrSponsorLogo(supabase: SupabaseClient, toernooiId: string): Promise<{ naam: string; logo_pad: string } | null> {
  const { data } = await supabase.from("toernooi_sponsoren").select("hoofdsponsor, sponsoren(naam, logo_pad)").eq("toernooi_id", toernooiId).order("volgorde");
  const lijst = (data ?? []) as unknown as { hoofdsponsor: boolean; sponsoren: { naam: string; logo_pad: string } | null }[];
  return (lijst.find((k) => k.hoofdsponsor && k.sponsoren) ?? lijst.find((k) => k.sponsoren))?.sponsoren ?? null;
}
