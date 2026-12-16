import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { cookieNaam, serverUrl } from "@/lib/supabase/url";

// Pagina's die zonder login bereikbaar zijn
const OPENBAAR = ["/inloggen", "/registreren", "/wachtwoord-vergeten", "/auth", "/uitnodiging", "/geblokkeerd", "/inschrijven", "/afmelden", "/scherm", "/s", "/live", "/offline.html", "/bord", "/api/bord"];
// Pagina's met login; elk ander adres van één deel (bijv. /kersttoernooi-2026) is een korte inschrijflink
const BESCHERMD = ["/wachtwoord-herstellen", "/dashboard", "/historie", "/spelers", "/sponsoren", "/account", "/beheer", "/toernooien"];
const korteLink = (pad: string) => /^\/[a-z0-9-]{1,40}$/i.test(pad) && !BESCHERMD.includes(pad.toLowerCase());

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });
  const supabase = createServerClient(
    serverUrl(),
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookieOptions: { name: cookieNaam },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(lijst, headers) {
          lijst.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          lijst.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
          Object.entries(headers ?? {}).forEach(([k, v]) => response.headers.set(k, v));
        },
      },
    },
  );

  // Ververst de sessie indien nodig en controleert het token
  const { data } = await supabase.auth.getClaims();
  const ingelogd = !!data?.claims;
  const pad = request.nextUrl.pathname;
  const openbaar = pad === "/" || OPENBAAR.some((p) => pad === p || pad.startsWith(p + "/")) || korteLink(pad);

  if (!ingelogd && !openbaar) {
    const url = request.nextUrl.clone();
    url.pathname = "/inloggen";
    url.search = "";
    url.searchParams.set("volgende", pad + request.nextUrl.search);
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico|webmanifest|js)$).*)"],
};
