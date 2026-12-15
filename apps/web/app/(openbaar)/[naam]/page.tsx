import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { maakServerClient } from "@/lib/supabase/server";
import Inschrijven, { generateMetadata as inschrijfMetadata } from "../inschrijven/[slug]/page";

/** Korte inschrijflink: <site>/<korte naam van het toernooi>, toont de inschrijfpagina. */
async function slugVan(naam: string): Promise<string | null> {
  if (!/^[a-z0-9-]{1,40}$/i.test(naam)) return null;
  const supabase = await maakServerClient();
  const { data } = await supabase.rpc("korte_link", { p_naam: naam });
  return (data as string | null) ?? null;
}

export async function generateMetadata({ params }: PageProps<"/[naam]">): Promise<Metadata> {
  const slug = await slugVan((await params).naam);
  return slug ? inschrijfMetadata({ params: Promise.resolve({ slug }) } as PageProps<"/inschrijven/[slug]">) : { title: "Niet gevonden" };
}

export default async function KorteInschrijflink({ params, searchParams }: PageProps<"/[naam]">) {
  const slug = await slugVan((await params).naam);
  if (!slug) notFound();
  return Inschrijven({ params: Promise.resolve({ slug }), searchParams } as PageProps<"/inschrijven/[slug]">);
}
