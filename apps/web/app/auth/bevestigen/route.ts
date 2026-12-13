import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { maakServerClient } from "@/lib/supabase/server";
import { veiligPad } from "@/lib/veilig";

/** Landingsplek voor links uit e-mails (account bevestigen, wachtwoord herstellen). */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const volgende = veiligPad(sp.get("volgende"));
  const supabase = await maakServerClient();
  let fout: string | null = null;
  const code = sp.get("code");
  const tokenHash = sp.get("token_hash");
  const type = sp.get("type") as EmailOtpType | null;
  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) fout = error.message;
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (error) fout = error.message;
  } else fout = "Ongeldige link";
  const url = request.nextUrl.clone();
  url.search = "";
  if (fout) {
    url.pathname = "/inloggen";
    url.searchParams.set("fout", "Deze link is ongeldig of verlopen. Probeer het opnieuw.");
  } else {
    const [pad, q] = volgende.split("?");
    url.pathname = pad;
    if (q) url.search = q;
  }
  return NextResponse.redirect(url);
}
