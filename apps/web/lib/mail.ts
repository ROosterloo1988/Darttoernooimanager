import "server-only";

export type Mail = { aan: string; onderwerp: string; html: string; tekst: string; antwoordAan?: string | null; afzenderNaam?: string | null };

/** "Naam <adres>": het adres komt altijd uit MAIL_AFZENDER (geverifieerd domein); alleen de naam mag per mail anders. */
export function afzenderMet(afzender: string, naam?: string | null): string {
  const n = (naam ?? "").replace(/["<>\r\n]/g, "").trim();
  if (!n) return afzender;
  const adres = /<([^>]+)>\s*$/.exec(afzender)?.[1] ?? afzender.trim();
  return `"${n}" <${adres}>`;
}

/**
 * Verstuurt een mail. Productie: Resend (RESEND_API_KEY + MAIL_AFZENDER).
 * Lokaal: Mailpit van de Supabase-CLI (MAILPIT_URL), anders alleen loggen.
 * Een mislukte mail mag een inschrijving nooit tegenhouden: geeft true/false terug.
 */
export async function verstuurMail(m: Mail): Promise<boolean> {
  const afzender = afzenderMet(process.env.MAIL_AFZENDER || "Darttoernooi <noreply@example.com>", m.afzenderNaam);
  // Reply-To gelijk aan de ontvanger (de organisator schrijft zichzelf in) heeft geen zin en oogt verdacht voor spamfilters
  const antwoordAan = m.antwoordAan && m.antwoordAan.trim().toLowerCase() !== m.aan.trim().toLowerCase() ? m.antwoordAan.trim() : null;
  try {
    if (process.env.RESEND_API_KEY) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          from: afzender,
          to: [m.aan],
          subject: m.onderwerp,
          html: m.html,
          text: m.tekst,
          ...(antwoordAan ? { reply_to: antwoordAan } : {}),
        }),
      });
      if (!res.ok) console.error("Resend:", res.status, await res.text());
      return res.ok;
    }
    if (process.env.MAILPIT_URL) {
      const [, naam, email] = /^(.*)<(.+)>$/.exec(afzender) ?? [null, "", afzender];
      const naamZonderQuotes = naam.trim().replace(/^"|"$/g, "");
      const res = await fetch(process.env.MAILPIT_URL.replace(/\/$/, "") + "/api/v1/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          From: { Email: email.trim(), Name: naamZonderQuotes },
          To: [{ Email: m.aan }],
          Subject: m.onderwerp,
          Text: m.tekst,
          HTML: m.html,
          ...(antwoordAan ? { ReplyTo: [{ Email: antwoordAan }] } : {}),
        }),
      });
      return res.ok;
    }
    console.info(`[mail] aan ${m.aan}: ${m.onderwerp}\n${m.tekst}`);
    return true;
  } catch (e) {
    console.error("Mail versturen mislukt:", e);
    return false;
  }
}
