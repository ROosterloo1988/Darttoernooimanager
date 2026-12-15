/*
 * Adres van Supabase voor de server. Op een eigen server bereikt de web-app Supabase rechtstreeks via het
 * interne Docker-netwerk (SUPABASE_INTERNE_URL) in plaats van via het openbare adres en de reverse proxy.
 * De naam van de sessiecookie blijft die van het openbare adres, zodat browser en server dezelfde sessie zien.
 */
export const OPENBARE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL!;
export const serverUrl = (): string => process.env.SUPABASE_INTERNE_URL || OPENBARE_URL;
export const cookieNaam = `sb-${new URL(OPENBARE_URL).hostname.split(".")[0]}-auth-token`;
