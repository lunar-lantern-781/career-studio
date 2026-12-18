# The Career Studio web app (Next.js standalone server). Build from apps/web:
#   docker build apps/web
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci

FROM node:24-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# Where /api/* is forwarded. Next.js fixes its rewrites when it builds, so this is a build setting, not a
# run-time one. The default is the API's name inside the Azure Container Apps environment.
ARG CAREERSTUDIO_API_URL=http://careerstudio-api
# The privacy, terms and about pages and the footer are published on the live site (owner decision, 2026-12-17).
ARG NEXT_PUBLIC_LEGAL_PAGES=on
ENV NEXT_PUBLIC_LEGAL_PAGES=$NEXT_PUBLIC_LEGAL_PAGES \
    NEXT_TELEMETRY_DISABLED=1 \
    CAREERSTUDIO_STANDALONE=1 \
    CAREERSTUDIO_HOSTED=1 \
    CAREERSTUDIO_API_URL=$CAREERSTUDIO_API_URL
RUN mkdir -p public && npm run build

FROM node:24-alpine AS run
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=3000 \
    HOSTNAME=0.0.0.0
RUN addgroup -S app && adduser -S app -G app
COPY --from=build --chown=app:app /app/.next/standalone ./
COPY --from=build --chown=app:app /app/.next/static ./.next/static
COPY --from=build --chown=app:app /app/public ./public
USER app
EXPOSE 3000
CMD ["node", "server.js"]
