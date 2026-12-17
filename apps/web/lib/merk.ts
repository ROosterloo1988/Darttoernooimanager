/** Merk van het product. Eén plek, zodat titels, manifests, mails en schermen gelijk blijven. */
export const MERK = {
  naam: "Flightboard",
  tagline: "Elke pijl, elk bord, live.",
  omschrijving: "Darttoernooien organiseren: inschrijven, poules, knock-out, live scores.",
} as const;

/** Volledige omschrijving voor manifests, meta description en Open Graph. */
export const MERK_OMSCHRIJVING = `${MERK.naam} – ${MERK.tagline} ${MERK.omschrijving}`;
