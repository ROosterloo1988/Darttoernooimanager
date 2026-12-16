import { Bordtablet } from "@/components/bord/bordtablet";

/** Tablet aan het bord: koppelen met een code (of QR), daarna toont hij vanzelf de wedstrijd op zijn bord. */
export default async function BordPagina({ searchParams }: PageProps<"/bord">) {
  const sp = await searchParams;
  const code = typeof sp.code === "string" && /^[0-9]{6}$/.test(sp.code) ? sp.code : null;
  return <Bordtablet code={code} />;
}
