import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/** Supabase-client voor servercomponenten en server actions (sessie uit cookies). */
export async function maakServerClient() {
  const cookieStore = await cookies();
  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(lijst) {
          try {
            lijst.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // In een servercomponent mogen geen cookies gezet worden; de proxy ververst de sessie.
          }
        },
      },
    },
  );
}
