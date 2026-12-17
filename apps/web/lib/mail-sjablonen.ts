import { datumLang } from "@/lib/tijd";
import { inschrijfgeldTekst } from "@/lib/toernooi";
import { MERK } from "@/lib/merk";

export type MailToernooi = { naam: string; datum: string; starttijd: string | null; locatie: string; inschrijfgeld_centen: number; organisatie: string; type?: string; inschrijfgeld_per?: string };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** HTML-alinea naar platte tekst: <br> wordt een nieuwe regel, tags weg, entiteiten terug. */
export function naarTekst(h: string): string {
  return h.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, "\u00a0").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, "&");
}

function opmaak(titel: string, alineas: string[], knop?: { tekst: string; url: string }, voet?: string) {
  const html = `<!doctype html><html lang="nl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(titel)}</title></head><body style="margin:0;background:#f2f4f7;font-family:Arial,Helvetica,sans-serif;color:#111">
<div style="max-width:560px;margin:0 auto;padding:24px">
<div style="background:#fff;border-radius:12px;padding:24px">
<h1 style="font-size:22px;margin:0 0 16px">${esc(titel)}</h1>
${alineas.map((a) => `<p style="font-size:16px;line-height:1.5;margin:0 0 12px">${a}</p>`).join("\n")}
${knop ? `<p style="margin:20px 0"><a href="${esc(knop.url)}" style="background:#059669;color:#fff;text-decoration:none;padding:12px 18px;border-radius:8px;font-weight:bold;display:inline-block">${esc(knop.tekst)}</a></p>` : ""}
</div>
${voet ? `<p style="font-size:13px;color:#667;line-height:1.5;margin:16px 4px">${voet}</p>` : ""}
<p style="font-size:12px;color:#8a94a6;margin:20px 4px 0;text-align:center"><b style="color:#0f766e">${MERK.naam}</b> · ${esc(MERK.tagline)}</p>
</div></body></html>`;
  // platte tekst met witregels tussen de alinea's (een rommelige tekstversie telt mee bij spamfilters)
  const tekst = [titel, ...alineas.map(naarTekst), ...(knop ? [`${knop.tekst}:\n${knop.url}`] : []), ...(voet ? [naarTekst(voet)] : []), `--\n${MERK.naam} · ${MERK.tagline}`].join("\n\n") + "\n";
  return { html, tekst };
}

function details(t: MailToernooi) {
  const datum = datumLang(t.datum) + (t.starttijd ? `, aanvang ${t.starttijd.slice(0, 5)} uur` : "");
  return `<b>${esc(t.naam)}</b><br>${esc(datum)}${t.locatie ? `<br>${esc(t.locatie)}` : ""}${t.inschrijfgeld_centen ? `<br>Inschrijfgeld: ${esc(inschrijfgeldTekst(t))}` : ""}`;
}

const avg = (t: MailToernooi) => `Je ontvangt deze mail omdat je bent ingeschreven voor ${esc(t.naam)} van ${esc(t.organisatie)}. Je gegevens worden alleen gebruikt voor dit toernooi. Je kunt je afmelden via de link in deze mail.`;

export function bevestigingMail(o: { naam: string; t: MailToernooi; status: "aangemeld" | "wachtlijst"; positie: number | null; afmeldUrl: string }) {
  const wacht = o.status === "wachtlijst";
  return {
    onderwerp: wacht ? `Wachtlijst: ${o.t.naam}` : `Inschrijving bevestigd: ${o.t.naam}`,
    ...opmaak(
      wacht ? "Je staat op de wachtlijst" : "Je bent ingeschreven!",
      [
        `Hoi ${esc(o.naam)},`,
        wacht
          ? `Het toernooi is vol. Je staat op de wachtlijst op plek <b>${o.positie}</b>. Komt er een plek vrij, dan schuif je automatisch door en krijg je bericht.`
          : `Bedankt voor je inschrijving. Je bent aangemeld voor:`,
        details(o.t),
        ...(o.t.inschrijfgeld_centen && !wacht ? ["Het inschrijfgeld betaal je volgens de afspraken van de organisatie (bijvoorbeeld contant op de dag zelf of via een Tikkie)."] : []),
        `Groet,<br>${esc(o.t.organisatie)}`,
      ],
      { tekst: "Kan je toch niet? Afmelden", url: o.afmeldUrl },
      avg(o.t),
    ),
  };
}

export function doorgeschovenMail(o: { naam: string; t: MailToernooi; afmeldUrl: string }) {
  return {
    onderwerp: `Er is plek: je doet mee aan ${o.t.naam}`,
    ...opmaak(
      "Je bent doorgeschoven van de wachtlijst",
      [`Hoi ${esc(o.naam)},`, "Goed nieuws: er is een plek vrijgekomen en je bent nu ingeschreven voor:", details(o.t), `Groet,<br>${esc(o.t.organisatie)}`],
      { tekst: "Kan je toch niet? Afmelden", url: o.afmeldUrl },
      avg(o.t),
    ),
  };
}

export function uitnodigingMail(o: { organisatie: string; toernooi: string; url: string }) {
  return {
    onderwerp: `Uitnodiging: medewerker bij ${o.toernooi}`,
    ...opmaak(
      "Je bent uitgenodigd als medewerker",
      [`<b>${esc(o.organisatie)}</b> nodigt je uit om mee te helpen bij het toernooi <b>${esc(o.toernooi)}</b>.`, "Log in (of maak een account aan) met dit e-mailadres om de uitnodiging te accepteren. De link is 14 dagen geldig."],
      { tekst: "Uitnodiging bekijken", url: o.url },
    ),
  };
}
