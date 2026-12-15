#!/usr/bin/env bash
#
# Darttoernooi installeren of bijwerken op een eigen Ubuntu-server (getest met 24.04; bedoeld voor 26.04).
#
#   curl -fsSL https://raw.githubusercontent.com/ROosterloo1988/Darttoernooimanager/HEAD/install.sh -o install.sh && sudo bash install.sh
#
# of zonder vragen:  curl -fsSL <zelfde adres> | sudo bash -s -- --adres https://darts.jouwclub.nl
# Hetzelfde commando werkt voor de eerste installatie én voor elke update. Na de installatie kan ook:
#   sudo darttoernooi                 bijwerken (zelfde als het commando hierboven)
#   sudo darttoernooi status          draaiende onderdelen
#   sudo darttoernooi logs [web]      logboek volgen
#   sudo darttoernooi backup          back-up maken (gebeurt ook elke nacht om 03:30)
#   sudo darttoernooi beheerder EMAIL account beheerder maken
#
# Wat er gebeurt:
#   1. Docker installeren (als dat er nog niet is) en zo nodig wisselgeheugen voor het bouwen
#   2. Deze repository naar /opt/darttoernooi/app halen (of bijwerken)
#   3. Supabase zelf gehost (vaste, geteste versie) in /opt/darttoernooi/supabase, met eigen geheime sleutels
#   4. Database-migraties uitvoeren (alleen nieuwe), web-app bouwen en alles starten
#   5. Eén HTTP-poort (standaard 8080) voor de reverse proxy met HTTPS (bijv. nginx op een andere server);
#      een ingevulde nginx-configuratie komt in /opt/darttoernooi/nginx-darttoernooi.conf
#
# Opties (bij de eerste keer wordt anders gevraagd; daarna onthouden in /opt/darttoernooi/darttoernooi.conf):
#   --adres https://darts.jouwclub.nl   openbaar adres (zoals de bezoeker het ziet)
#   --poort 8080                        HTTP-poort waar de reverse proxy naartoe stuurt
#   --resend-key re_xxx                 Resend API-sleutel voor e-mail (optioneel)
#   --afzender "Darttoernooi <noreply@jouwclub.nl>"
#   --beheerder jij@jouwclub.nl         dit (bestaande) account beheerder maken
#   --demo                              demo-accounts en -toernooien laden (alleen om te proberen)
#   -y                                  niets vragen
# Met sudo via een pijp: opties na "bash -s --", bijvoorbeeld:
#   curl -fsSL .../install.sh | sudo bash -s -- --adres https://darts.jouwclub.nl -y

main() {
set -Eeuo pipefail
# containers moeten de configuratiebestanden kunnen lezen; geheimen krijgen apart chmod 600
umask 022

DT_MAP="${DT_MAP:-/opt/darttoernooi}"
DT_REPO_STANDAARD="https://github.com/ROosterloo1988/Darttoernooimanager.git"
RAW_URL="https://raw.githubusercontent.com/ROosterloo1988/Darttoernooimanager/HEAD/install.sh"
SUPABASE_REF="self-hosted/v0.8.6"        # geteste versie van zelf gehoste Supabase
PROJECT="darttoernooi"

rood() { printf '\033[31m%s\033[0m\n' "$*" >&2; }
groen() { printf '\033[32m%s\033[0m\n' "$*"; }
stap() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
fout() { rood "Fout: $*"; exit 1; }
trap 'rood "Afgebroken (regel $LINENO). Draai het commando gerust opnieuw; het gaat verder waar het was."' ERR

[ "$(id -u)" = 0 ] || fout "voer dit uit als root (met sudo)."

# ---------- opties ----------
local actie="installeren" ja=0 demo=0 beheerder="" o_adres="" o_poort="" o_key="" o_afzender="" o_repo="" o_branch="" logdienst=""
case "${1:-}" in
  install|installeren|update|bijwerken) shift ;;
  status|logs|backup|beheerder|herstart|stop) actie="$1"; shift ;;
esac
while [ $# -gt 0 ]; do
  case "$1" in
    --adres) o_adres="$2"; shift 2 ;;
    --domein) o_adres="https://$2"; shift 2 ;;
    --poort) o_poort="$2"; shift 2 ;;
    --resend-key) o_key="$2"; shift 2 ;;
    --afzender) o_afzender="$2"; shift 2 ;;
    --beheerder) beheerder="$2"; shift 2 ;;
    --repo) o_repo="$2"; shift 2 ;;
    --branch) o_branch="$2"; shift 2 ;;
    --map) DT_MAP="$2"; shift 2 ;;
    --demo) demo=1; shift ;;
    -y|--yes) ja=1; shift ;;
    -h|--help) sed -n '2,32p' "${BASH_SOURCE[0]}" 2>/dev/null || echo "Zie install.sh in de repository."; exit 0 ;;
    *) if [ "$actie" = beheerder ] && [ -z "$beheerder" ]; then beheerder="$1"; shift
       elif [ "$actie" = logs ] && [ -z "$logdienst" ]; then logdienst="$1"; shift
       else fout "onbekende optie: $1"; fi ;;
  esac
done

local APP="$DT_MAP/app" SB="$DT_MAP/supabase" CONF="$DT_MAP/darttoernooi.conf"
mkdir -p "$DT_MAP"; chmod 750 "$DT_MAP"

# instellingen van een vorige keer
local DT_URL="" DT_POORT="" DT_RESEND_API_KEY="" DT_MAIL_AFZENDER="" DT_REPO="" DT_BRANCH=""
# shellcheck disable=SC1090
[ -f "$CONF" ] && . "$CONF"
DT_URL="${o_adres:-$DT_URL}"; DT_POORT="${o_poort:-${DT_POORT:-8080}}"
DT_RESEND_API_KEY="${o_key:-$DT_RESEND_API_KEY}"; DT_MAIL_AFZENDER="${o_afzender:-$DT_MAIL_AFZENDER}"
DT_REPO="${o_repo:-${DT_REPO:-$DT_REPO_STANDAARD}}"; DT_BRANCH="${o_branch:-$DT_BRANCH}"

apt_get() { apt-get -o DPkg::Lock::Timeout=600 "$@"; }
dc() { docker compose -p "$PROJECT" --project-directory "$SB" -f "$SB/docker-compose.yml" -f "$APP/deploy/docker-compose.server.yml" --env-file "$SB/.env" "$@"; }
envwaarde() { grep -E "^$1=" "$SB/.env" | tail -1 | cut -d= -f2- | sed -e "s/^'//" -e "s/'$//" -e 's/^"//' -e 's/"$//'; }
# Starten en geduldig wachten tot de diensten gezond zijn. Een dienst mag onderweg tijdelijk
# "unhealthy" zijn (op een tragere server gebeurt dat bij het opstarten); pas na 15 minuten
# geldt het als mislukt. Supabase Studio (alleen voor beheer) telt niet mee.
starten() {
  local poging
  for poging in 1 2 3; do dc up -d "$@" && break; [ "$poging" = 3 ] && fout "starten mislukt. Bekijk: sudo darttoernooi logs"; sleep 20; done
  local eind=$((SECONDS + 900)) niet_klaar c
  while :; do
    # shellcheck disable=SC2046
    niet_klaar=$(docker inspect -f '{{.Name}} {{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' $(dc ps -aq "$@") \
      | sed 's#^/##' | grep -v -e ' healthy$' -e ' running$' -e '^supabase-studio ' || true)
    [ -z "$niet_klaar" ] && return 0
    if [ "$SECONDS" -ge "$eind" ]; then
      rood "Na 15 minuten nog niet gezond:"; echo "$niet_klaar"
      for c in $(awk '{print $1}' <<< "$niet_klaar"); do echo "----- laatste meldingen van $c:"; docker logs --tail 25 "$c" 2>&1; done
      fout "zie de meldingen hierboven."
    fi
    sleep 5
  done
}
psql_db() { docker exec -i -e PGPASSWORD="$(envwaarde POSTGRES_PASSWORD)" supabase-db psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U "${PSQL_USER:-postgres}" -d postgres "$@"; }

maak_beheerder() {
  local n
  n=$(psql_db -tA -c "update public.profielen set rol = 'beheerder' where lower(email) = lower('${1//\'/}') returning id" | grep -c . || true)
  if [ "$n" = 1 ]; then groen "$1 is nu beheerder."; else rood "Geen account met e-mailadres $1 gevonden. Maak het eerst aan via de site."; return 1; fi
}

backup_maken() {
  local doel="$DT_MAP/backups" ts; ts=$(date +%Y%m%d-%H%M)
  mkdir -p "$doel"; chmod 700 "$doel"
  docker exec -e PGPASSWORD="$(envwaarde POSTGRES_PASSWORD)" supabase-db pg_dump -h 127.0.0.1 -U supabase_admin -Fc postgres > "$doel/database-$ts.dump"
  tar -C "$SB/volumes" -czf "$doel/opslag-$ts.tar.gz" storage 2>/dev/null || true
  find "$doel" -type f -mtime +14 -delete
  groen "Back-up gemaakt: $doel/database-$ts.dump (+ opslag). Back-ups ouder dan 14 dagen worden verwijderd."
}

[ "$actie" = installeren ] || trap - ERR
case "$actie" in
  status) dc ps; return 0 ;;
  logs) dc logs -f --tail 100 $logdienst; return 0 ;;
  backup) backup_maken; return 0 ;;
  beheerder) [ -n "$beheerder" ] || fout "gebruik: darttoernooi beheerder jij@jouwclub.nl"; maak_beheerder "$beheerder" || exit 1; return 0 ;;
  herstart) dc restart; return 0 ;;
  stop) dc stop; return 0 ;;
esac

# ---------- vragen (alleen de eerste keer) ----------
local tty=""
# Vragen alleen als het script niet via een pipe binnenkomt: met "curl | sudo bash" kan sudo-rs
# (standaard sinds Ubuntu 25.10) het toetsenbord niet doorgeven en blijft het script hangen.
if [ "$ja" = 0 ] && [ -t 0 ] && ( : < /dev/tty ) 2>/dev/null; then tty=/dev/tty; fi
if [ -z "$DT_URL" ] && [ -z "$tty" ]; then
  fout "geef het adres van de site mee, bijv.:
    curl -fsSL $RAW_URL | sudo bash -s -- --adres https://darts.jouwclub.nl
  of download het script eerst, dan stelt het zelf de vragen:
    curl -fsSL $RAW_URL -o install.sh && sudo bash install.sh"
fi
vraag() { local v; [ -n "$tty" ] || { echo ""; return; }; printf '%s' "$1" > /dev/tty; IFS= read -r v < /dev/tty; echo "$v"; }
if [ -z "$DT_URL" ]; then
  while :; do
    DT_URL=$(vraag "Openbaar adres van de site (bijv. https://darts.jouwclub.nl): ")
    DT_URL="${DT_URL// /}"; [ -z "$DT_URL" ] || [[ "$DT_URL" == http*://* ]] || DT_URL="https://$DT_URL"; DT_URL="${DT_URL%/}"
    [[ "$DT_URL" =~ ^https?://[A-Za-z0-9.-]+(:[0-9]+)?$ ]] && break
    rood "Dat is geen geldig adres; vul de domeinnaam in waarmee de site straks bereikbaar is (zonder pad)."
  done
  if [ -z "$DT_RESEND_API_KEY" ]; then
    DT_RESEND_API_KEY=$(vraag "Resend API-sleutel voor e-mail (leeg = zonder e-mail): ")
    if [ -n "$DT_RESEND_API_KEY" ] && [ -z "$DT_MAIL_AFZENDER" ]; then
      DT_MAIL_AFZENDER=$(vraag "Afzender (bijv. Darttoernooi <noreply@jouwclub.nl>): ")
    fi
  fi
fi
[ -z "$DT_URL" ] || [[ "$DT_URL" == http*://* ]] || DT_URL="https://$DT_URL"
DT_URL="${DT_URL%/}"
[[ "$DT_URL" =~ ^https?://[A-Za-z0-9.-]+(:[0-9]+)?$ ]] || fout "ongeldig adres '$DT_URL' (verwacht bijv. https://darts.jouwclub.nl, zonder pad)"
[[ "$DT_URL" == https://* ]] || rood "Let op: zonder https werken inloggen in de app, installeren als app en offline werken niet (behalve op localhost)."
[[ "$DT_POORT" =~ ^[0-9]+$ ]] || fout "ongeldige poort '$DT_POORT'"
if [ -n "$DT_RESEND_API_KEY" ] && ! [[ "$DT_MAIL_AFZENDER" =~ \<.+@.+\>$ ]]; then fout "geef een afzender op met --afzender \"Darttoernooi <noreply@jouwclub.nl>\""; fi
( umask 077; cat > "$CONF" <<EOF
# Instellingen van Darttoernooi (gebruikt door install.sh). Na een wijziging: sudo darttoernooi
DT_URL='$DT_URL'
DT_POORT='$DT_POORT'
DT_RESEND_API_KEY='$DT_RESEND_API_KEY'
DT_MAIL_AFZENDER='$DT_MAIL_AFZENDER'
DT_REPO='$DT_REPO'
DT_BRANCH='$DT_BRANCH'
EOF
)

# ---------- 1. systeem ----------
if [ "${DT_HERSTART:-}" != 1 ]; then
stap "Systeem voorbereiden"
export DEBIAN_FRONTEND=noninteractive
local nodig=()
for p in git curl ca-certificates openssl cron tar gzip; do dpkg -s "$p" >/dev/null 2>&1 || nodig+=("$p"); done
if [ ${#nodig[@]} -gt 0 ]; then echo "Pakketten installeren: ${nodig[*]}"; apt_get update -qq; apt_get install -y -qq "${nodig[@]}" >/dev/null; fi
systemctl enable --now cron >/dev/null 2>&1 || true

if ! docker compose version >/dev/null 2>&1; then
  stap "Docker installeren (een paar minuten)"
  local codenaam; codenaam=$(. /etc/os-release; echo "${UBUNTU_CODENAME:-${VERSION_CODENAME:-}}")
  install -m 0755 -d /etc/apt/keyrings
  if curl -fsSL --connect-timeout 15 --max-time 60 https://download.docker.com/linux/ubuntu/gpg -o /etc/apt/keyrings/docker.asc 2>/dev/null \
     && curl -fsI --connect-timeout 15 --max-time 30 "https://download.docker.com/linux/ubuntu/dists/$codenaam/Release" >/dev/null 2>&1; then
    chmod a+r /etc/apt/keyrings/docker.asc
    echo "deb [arch=$(dpkg --print-architecture) signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/ubuntu $codenaam stable" > /etc/apt/sources.list.d/docker.list
    apt_get update -qq
    apt_get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin >/dev/null
  else
    # nog geen pakketten van Docker voor deze Ubuntu-versie: die van Ubuntu zelf
    apt_get update -qq
    apt_get install -y -qq docker.io docker-compose-v2 >/dev/null
    apt_get install -y -qq docker-buildx >/dev/null 2>&1 || true
  fi
  systemctl enable --now docker >/dev/null 2>&1 || true
fi
docker info >/dev/null 2>&1 || fout "Docker draait niet (systemctl status docker)."
local cv; cv=$(docker compose version --short 2>/dev/null | sed 's/^v//')
if [ "$(printf '%s\n2.24.4\n' "$cv" | sort -V | head -1)" != "2.24.4" ]; then fout "Docker Compose $cv is te oud (minimaal 2.24.4 nodig)."; fi

# wisselgeheugen: het bouwen van de web-app heeft ruim 2 GB nodig
local mem_mb swap_mb
mem_mb=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo); swap_mb=$(awk '/SwapTotal/ {print int($2/1024)}' /proc/meminfo)
if [ $((mem_mb + swap_mb)) -lt 3500 ] && [ ! -f /swapfile ]; then
  stap "Wisselgeheugen van 2 GB aanmaken (weinig geheugen: ${mem_mb} MB)"
  fallocate -l 2G /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none
  chmod 600 /swapfile; mkswap /swapfile >/dev/null; swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

# ---------- 2. app ----------
stap "Darttoernooi ophalen"
if [ -d "$APP/.git" ]; then
  [ -n "$DT_BRANCH" ] || DT_BRANCH=$(git -C "$APP" rev-parse --abbrev-ref HEAD)
  git -C "$APP" remote set-url origin "$DT_REPO"
  git -C "$APP" fetch -q --depth 1 origin "$DT_BRANCH"
  git -C "$APP" reset -q --hard FETCH_HEAD
else
  rm -rf "$APP"
  if [ -n "$DT_BRANCH" ]; then git clone -q --depth 1 --branch "$DT_BRANCH" "$DT_REPO" "$APP"; else git clone -q --depth 1 "$DT_REPO" "$APP"; fi
fi
echo "Versie: $(git -C "$APP" log -1 --format='%h %s (%cd)' --date=short)"
ln -sf "$APP/install.sh" /usr/local/bin/darttoernooi; chmod 755 "$APP/install.sh"
# draai verder met de zojuist opgehaalde versie van dit script
{
  local args=(--map "$DT_MAP"); [ "$ja" = 1 ] && args+=(-y); [ "$demo" = 1 ] && args+=(--demo); [ -n "$beheerder" ] && args+=(--beheerder "$beheerder")
  trap - ERR
  DT_HERSTART=1 exec bash "$APP/install.sh" "${args[@]}"
}
fi

# ---------- 3. Supabase ----------
if [ "$(cat "$SB/.supabase-versie" 2>/dev/null)" != "$SUPABASE_REF" ]; then
  stap "Supabase $SUPABASE_REF ophalen"
  local tmp; tmp=$(mktemp -d)
  git -c advice.detachedHead=false clone -q --depth 1 --branch "$SUPABASE_REF" --filter=blob:none --sparse https://github.com/supabase/supabase.git "$tmp/sb"
  git -C "$tmp/sb" sparse-checkout set docker
  mkdir -p "$SB"
  # alles bijwerken behalve de instellingen en de gegevens (database, opgeslagen bestanden)
  tar -C "$tmp/sb/docker" --exclude=./.env --exclude=./volumes/db/data --exclude=./volumes/storage -cf - . | tar -C "$SB" -xf -
  rm -rf "$tmp"
  echo "$SUPABASE_REF" > "$SB/.supabase-versie"
fi
# configuratie leesbaar voor de containers (niet de gegevens en niet .env)
find "$SB" \( -path "$SB/volumes/db/data" -o -path "$SB/volumes/storage" -o -name .env \) -prune -o -exec chmod a+rX {} +
local nieuw=0
if [ ! -f "$SB/.env" ]; then
  stap "Geheime sleutels aanmaken"
  cp "$SB/.env.example" "$SB/.env"; chmod 600 "$SB/.env"
  (cd "$SB" && sh utils/generate-keys.sh --update-env >/dev/null)
  rm -f "$SB/.env.old"
  nieuw=1
fi
# instellingen die in een nieuwere Supabase-versie zijn bijgekomen
local regel k
while IFS= read -r regel; do
  k="${regel%%=*}"; grep -q "^$k=" "$SB/.env" || echo "$regel" >> "$SB/.env"
done < <(grep -E '^[A-Z_][A-Z0-9_]*=' "$SB/.env.example")
zet() {
  if grep -q "^$1=" "$SB/.env"; then K="$1" V="$2" awk 'index($0, ENVIRON["K"] "=") == 1 { print ENVIRON["K"] "=" ENVIRON["V"]; next } { print }' "$SB/.env" > "$SB/.env.tmp" && cat "$SB/.env.tmp" > "$SB/.env" && rm -f "$SB/.env.tmp"
  else printf '%s=%s\n' "$1" "$2" >> "$SB/.env"; fi
}
[ "$nieuw" = 1 ] && zet POOLER_TENANT_ID "darttoernooi"
zet SITE_URL "$DT_URL"
zet ADDITIONAL_REDIRECT_URLS "$DT_URL/**"
zet API_EXTERNAL_URL "$DT_URL/auth/v1"
zet SUPABASE_PUBLIC_URL "$DT_URL"
zet STUDIO_DEFAULT_ORGANIZATION "Darttoernooi"
zet STUDIO_DEFAULT_PROJECT "Darttoernooi"
if [ -n "$DT_RESEND_API_KEY" ]; then
  local afz_mail afz_naam
  afz_mail=$(sed -E 's/.*<(.+)>.*/\1/' <<< "$DT_MAIL_AFZENDER"); afz_naam=$(sed -E 's/ *<.*//' <<< "$DT_MAIL_AFZENDER")
  zet ENABLE_EMAIL_AUTOCONFIRM false
  zet SMTP_HOST smtp.resend.com; zet SMTP_PORT 465; zet SMTP_USER resend; zet SMTP_PASS "$DT_RESEND_API_KEY"
  zet SMTP_ADMIN_EMAIL "$afz_mail"; zet SMTP_SENDER_NAME "'${afz_naam:-Darttoernooi}'"
else
  # zonder e-mail: accounts direct actief (geen bevestigingsmail mogelijk)
  zet ENABLE_EMAIL_AUTOCONFIRM true
fi
zet DT_APP_MAP "$APP"
zet DT_URL "$DT_URL"
zet DT_POORT "$DT_POORT"
zet DT_RESEND_API_KEY "$DT_RESEND_API_KEY"
zet DT_MAIL_AFZENDER "'$DT_MAIL_AFZENDER'"
chmod 600 "$SB/.env"

# ---------- 4. starten ----------
stap "Supabase downloaden en starten (de eerste keer enkele GB; dat kan even duren)"
if [ "${DT_PULL:-1}" = 1 ]; then
  local poging
  for poging in 1 2 3 4 5; do
    dc pull --ignore-buildable && break
    [ "$poging" = 5 ] && fout "downloaden van de images lukt niet; probeer het later opnieuw."
    rood "Downloaden mislukt (poging $poging van 5), over 60 seconden opnieuw..."; sleep 60
  done
fi
local diensten; diensten=$(dc config --services | grep -vxE 'web|router' | tr '\n' ' ')
# shellcheck disable=SC2086
echo "Starten en wachten tot alle onderdelen gezond zijn (een paar minuten)..."
starten $diensten

stap "Database bijwerken"
psql_db -c "create schema if not exists supabase_migrations; create table if not exists supabase_migrations.schema_migrations (version text primary key, statements text[], name text);"
local f naam versie aantal=0
for f in "$APP"/supabase/migrations/*.sql; do
  naam=$(basename "$f" .sql); versie="${naam%%_*}"
  if [ -z "$(psql_db -tA -c "select 1 from supabase_migrations.schema_migrations where version = '$versie'")" ]; then
    echo "  $naam"
    { cat "$f"; printf "\ninsert into supabase_migrations.schema_migrations (version, name) values ('%s', '%s');\n" "$versie" "${naam#*_}"; } | psql_db -1 -f -
    aantal=$((aantal + 1))
  fi
done
[ "$aantal" = 0 ] && echo "  database is al bij"
if [ "$demo" = 1 ] && [ -z "$(psql_db -tA -c "select 1 from auth.users where email = 'organisator@demo.nl'")" ]; then
  echo "  demo-gegevens laden"; psql_db -1 -f - < "$APP/supabase/seed.sql"
fi
# PostgREST het nieuwe schema laten inlezen
psql_db -c "notify pgrst, 'reload schema';"

stap "Web-app bouwen en starten (5 tot 20 minuten, afhankelijk van de server)"
if [ "${DT_BOUW:-1}" = 1 ]; then dc build web; fi
starten web router
dc up -d >/dev/null 2>&1 || true
docker image prune -f >/dev/null 2>&1 || true

# ---------- 5. afronden ----------
if command -v ufw >/dev/null && ufw status 2>/dev/null | grep -q "Status: active"; then
  ufw allow "$DT_POORT/tcp" >/dev/null && echo "Firewall: poort $DT_POORT open (beperk die bij voorkeur tot je nginx-server: ufw allow from <ip> to any port $DT_POORT)."
fi
cat > /etc/cron.d/darttoernooi <<EOF
# Darttoernooi: elke nacht een back-up (database en opgeslagen logo's), 14 dagen bewaard
30 3 * * * root /usr/local/bin/darttoernooi backup >> /var/log/darttoernooi-backup.log 2>&1
EOF
local host; host=$(sed -E 's#^https?://##; s#:.*##' <<< "$DT_URL")
local ip; ip=$(hostname -I 2>/dev/null | awk '{print $1}')
sed -e "s/darts.jouwdomein.nl/$host/g" -e "s/IP-VAN-DARTTOERNOOI-SERVER:8080/${ip:-IP-VAN-DEZE-SERVER}:$DT_POORT/" "$APP/deploy/nginx-voorbeeld.conf" > "$DT_MAP/nginx-darttoernooi.conf"
chmod 644 "$DT_MAP/nginx-darttoernooi.conf"

local code; code=$(curl -s -o /dev/null -w '%{http_code}' "http://127.0.0.1:$DT_POORT/inloggen" || true)
[ "$code" = 200 ] || fout "de site antwoordt niet op poort $DT_POORT (HTTP $code). Bekijk: sudo darttoernooi logs web"
code=$(curl -s -o /dev/null -w '%{http_code}' -H "apikey: $(envwaarde ANON_KEY)" "http://127.0.0.1:$DT_POORT/auth/v1/health" || true)
[ "$code" = 200 ] || fout "Supabase antwoordt niet via poort $DT_POORT (HTTP $code). Bekijk: sudo darttoernooi logs"

[ -n "$beheerder" ] && { maak_beheerder "$beheerder" || true; }

groen "
Darttoernooi draait op http://${ip:-deze-server}:$DT_POORT  →  openbaar: $DT_URL"
cat <<EOF

Reverse proxy (nginx op je andere server):
  Voorbeeld met jouw gegevens: $DT_MAP/nginx-darttoernooi.conf
  Stuur alles voor $host door naar http://${ip:-<ip-van-deze-server>}:$DT_POORT, met websockets en "proxy_set_header Host \$http_host".

Daarna:
  1. Open $DT_URL, maak een account aan en maak het beheerder:  sudo darttoernooi beheerder jij@jouwclub.nl
  2. Bijwerken: hetzelfde installatiecommando, of  sudo darttoernooi
  3. Database bekijken (Supabase Studio): ssh -L 8000:localhost:8000 <deze-server>, dan http://localhost:8000
     gebruiker $(envwaarde DASHBOARD_USERNAME), wachtwoord: DASHBOARD_PASSWORD in $SB/.env
  4. Back-ups: elke nacht in $DT_MAP/backups (sudo darttoernooi backup om er nu een te maken)
EOF
[ -n "$DT_RESEND_API_KEY" ] || rood "
Zonder Resend-sleutel worden geen e-mails verstuurd (bevestigen, wachtwoord vergeten, inschrijvingen).
Later toevoegen: sudo darttoernooi --resend-key re_xxx --afzender \"Darttoernooi <noreply@jouwclub.nl>\""
}

main "$@"
exit $?
