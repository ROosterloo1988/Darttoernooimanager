import { siteUrl } from "@/lib/veilig";

/** Korte openbare links van een toernooi. */
export function inschrijfLink(t: { korte_naam: string }): string {
  return `${siteUrl()}/${t.korte_naam}`;
}
export function schermLink(t: { schermkort: string }): string {
  return `${siteUrl()}/s/${t.schermkort}`;
}
export function liveLink(t: { livecode: string }): string {
  return `${siteUrl()}/live/${t.livecode}`;
}
/** Zonder https:// (om te tonen of over te typen). */
export function zonderProtocol(url: string): string {
  return url.replace(/^https?:\/\//, "");
}
