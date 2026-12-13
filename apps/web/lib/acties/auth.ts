"use server";
import { redirect } from "next/navigation";
import { maakServerClient } from "@/lib/supabase/server";
import { metMelding, siteUrl, veiligPad } from "@/lib/veilig";

function vertaal(msg: string): string {
  const m = msg.toLowerCase();
  if (m.includes("invalid login credentials")) return "Onjuist e-mailadres of wachtwoord.";
  if (m.includes("already registered") || m.includes("already been registered")) return "Er bestaat al een account met dit e-mailadres.";
  if (m.includes("email not confirmed")) return "Bevestig eerst je e-mailadres via de link in je mail.";
  if (m.includes("password") && (m.includes("weak") || m.includes("at least"))) return "Kies een sterker wachtwoord (minimaal 8 tekens).";
  if (m.includes("rate limit") || m.includes("too many")) return "Te veel pogingen. Probeer het over een paar minuten opnieuw.";
  if (m.includes("banned")) return "Dit account is geblokkeerd.";
  if (m.includes("same") && m.includes("password")) return "Het nieuwe wachtwoord moet anders zijn dan het oude.";
  return "Er ging iets mis: " + msg;
}

export async function inloggen(fd: FormData) {
  const email = String(fd.get("email") ?? "").trim();
  const wachtwoord = String(fd.get("wachtwoord") ?? "");
  const volgende = veiligPad(fd.get("volgende"));
  const terug = `/inloggen?volgende=${encodeURIComponent(volgende)}`;
  if (!email || !wachtwoord) redirect(metMelding(terug, "fout", "Vul je e-mailadres en wachtwoord in."));
  const supabase = await maakServerClient();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password: wachtwoord });
  if (error) redirect(metMelding(terug, "fout", vertaal(error.message)));
  const { data: p } = await supabase.from("profielen").select("geblokkeerd_op").eq("id", data.user.id).single();
  if (p?.geblokkeerd_op) {
    await supabase.auth.signOut();
    redirect("/geblokkeerd");
  }
  redirect(volgende);
}

export async function registreren(fd: FormData) {
  const email = String(fd.get("email") ?? "").trim();
  const wachtwoord = String(fd.get("wachtwoord") ?? "");
  const naam = String(fd.get("naam") ?? "").trim().slice(0, 80);
  const organisatie_naam = String(fd.get("organisatie_naam") ?? "").trim().slice(0, 120);
  const volgende = veiligPad(fd.get("volgende"));
  const terug = `/registreren?volgende=${encodeURIComponent(volgende)}`;
  if (!naam) redirect(metMelding(terug, "fout", "Vul je naam in."));
  if (!email.includes("@")) redirect(metMelding(terug, "fout", "Vul een geldig e-mailadres in."));
  if (wachtwoord.length < 8) redirect(metMelding(terug, "fout", "Het wachtwoord moet minimaal 8 tekens hebben."));
  if (wachtwoord !== String(fd.get("wachtwoord2") ?? "")) redirect(metMelding(terug, "fout", "De wachtwoorden zijn niet gelijk."));
  const supabase = await maakServerClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password: wachtwoord,
    options: {
      data: { naam, organisatie_naam },
      emailRedirectTo: `${siteUrl()}/auth/bevestigen?volgende=${encodeURIComponent(volgende)}`,
    },
  });
  if (error) redirect(metMelding(terug, "fout", vertaal(error.message)));
  if (data.session) redirect(volgende);
  redirect(metMelding("/inloggen", "ok", "Account aangemaakt. Klik op de link in de bevestigingsmail en log daarna in."));
}

export async function wachtwoordVergeten(fd: FormData) {
  const email = String(fd.get("email") ?? "").trim();
  if (!email.includes("@")) redirect(metMelding("/wachtwoord-vergeten", "fout", "Vul een geldig e-mailadres in."));
  const supabase = await maakServerClient();
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: `${siteUrl()}/auth/bevestigen?volgende=/wachtwoord-herstellen`,
  });
  if (error && /rate|too many/i.test(error.message)) redirect(metMelding("/wachtwoord-vergeten", "fout", vertaal(error.message)));
  // Altijd dezelfde melding, zodat niet te achterhalen is welke adressen een account hebben
  redirect(metMelding("/wachtwoord-vergeten", "ok", "Als er een account bij dit adres hoort, is er een mail verstuurd met een link om een nieuw wachtwoord in te stellen."));
}

export async function wachtwoordInstellen(fd: FormData) {
  const wachtwoord = String(fd.get("wachtwoord") ?? "");
  const terug = String(fd.get("terug") ?? "/wachtwoord-herstellen") === "/account" ? "/account" : "/wachtwoord-herstellen";
  if (wachtwoord.length < 8) redirect(metMelding(terug, "fout", "Het wachtwoord moet minimaal 8 tekens hebben."));
  if (wachtwoord !== String(fd.get("wachtwoord2") ?? "")) redirect(metMelding(terug, "fout", "De wachtwoorden zijn niet gelijk."));
  const supabase = await maakServerClient();
  const { error } = await supabase.auth.updateUser({ password: wachtwoord });
  if (error) redirect(metMelding(terug, "fout", vertaal(error.message)));
  redirect(metMelding(terug === "/account" ? "/account" : "/dashboard", "ok", "Je wachtwoord is gewijzigd."));
}

export async function uitloggen() {
  const supabase = await maakServerClient();
  await supabase.auth.signOut();
  redirect("/inloggen");
}
