import "server-only";

export type Mail = { aan: string; onderwerp: string; html: string; tekst: string; antwoordAan?: string | null };

/**
 * Verstuurt een mail. Productie: Resend (RESEND_API_KEY + MAIL_AFZENDER).
 * Lokaal: Mailpit van de Supabase-CLI (MAILPIT_URL), anders alleen loggen.
 * Een mislukte mail mag een inschrijving nooit tegenhouden: geeft true/false terug.
 */
export async function verstuurMail(m: Mail): Promise<boolean> {
  const afzender = process.env.MAIL_AFZENDER || "Darttoernooi <noreply@example.com>";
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
          ...(m.antwoordAan ? { reply_to: m.antwoordAan } : {}),
        }),
      });
      if (!res.ok) console.error("Resend:", res.status, await res.text());
      return res.ok;
    }
    if (process.env.MAILPIT_URL) {
      const [, naam, email] = /^(.*)<(.+)>$/.exec(afzender) ?? [null, "", afzender];
      const res = await fetch(process.env.MAILPIT_URL.replace(/\/$/, "") + "/api/v1/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          From: { Email: email.trim(), Name: naam.trim() },
          To: [{ Email: m.aan }],
          Subject: m.onderwerp,
          Text: m.tekst,
          HTML: m.html,
          ...(m.antwoordAan ? { ReplyTo: [{ Email: m.antwoordAan }] } : {}),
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
