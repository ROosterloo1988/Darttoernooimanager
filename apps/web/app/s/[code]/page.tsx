import { notFound, redirect } from "next/navigation";
import { maakServerClient } from "@/lib/supabase/server";

/** Korte schermlink: <site>/s/<code van 6 tekens> → het publieksscherm (hoofdletters maken niet uit; ?pagina= gaat mee). */
export default async function KorteSchermlink({ params, searchParams }: PageProps<"/s/[code]">) {
  const code = (await params).code;
  if (!/^[a-z0-9]{6}$/i.test(code)) notFound();
  const supabase = await maakServerClient();
  const { data } = await supabase.rpc("scherm_kort", { p_code: code });
  if (!data) notFound();
  const sp = await searchParams;
  const pagina = typeof sp.pagina === "string" && /^[a-z]{1,20}$/.test(sp.pagina) ? `?pagina=${sp.pagina}` : "";
  redirect(`/scherm/${data}${pagina}`);
}
