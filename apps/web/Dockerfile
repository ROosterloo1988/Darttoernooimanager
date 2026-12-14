# Darttoernooi web-app. Bouwen vanaf de root van de repository:
#   docker compose build   (of: docker build -f apps/web/Dockerfile .)
# De NEXT_PUBLIC_-waarden worden tijdens het bouwen in de app gezet: na een wijziging opnieuw bouwen.

FROM node:22-slim AS bouw
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/web/package.json apps/web/
COPY packages/dartlogica/package.json packages/dartlogica/
# --ignore-scripts: de Supabase-CLI (alleen voor ontwikkeling) hoeft niet gedownload te worden
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY packages/dartlogica packages/dartlogica
COPY apps/web apps/web
ARG NEXT_PUBLIC_SUPABASE_URL
ARG NEXT_PUBLIC_SUPABASE_ANON_KEY
ARG NEXT_PUBLIC_SITE_URL
ENV NEXT_PUBLIC_SUPABASE_URL=$NEXT_PUBLIC_SUPABASE_URL \
    NEXT_PUBLIC_SUPABASE_ANON_KEY=$NEXT_PUBLIC_SUPABASE_ANON_KEY \
    NEXT_PUBLIC_SITE_URL=$NEXT_PUBLIC_SITE_URL \
    NEXT_TELEMETRY_DISABLED=1
RUN test -n "$NEXT_PUBLIC_SUPABASE_URL" && test -n "$NEXT_PUBLIC_SUPABASE_ANON_KEY" \
    || (echo "NEXT_PUBLIC_SUPABASE_URL en NEXT_PUBLIC_SUPABASE_ANON_KEY zijn verplicht (zie .env)" && exit 1)
RUN npm run build -w apps/web

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0
COPY --from=bouw --chown=node:node /app/apps/web/.next/standalone ./
COPY --from=bouw --chown=node:node /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=bouw --chown=node:node /app/apps/web/public ./apps/web/public
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||3000)+'/offline.html').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "apps/web/server.js"]
