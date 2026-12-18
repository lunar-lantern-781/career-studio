#!/bin/bash
# Starts the UX test copy. Ports and database default to Sprint 04's (API 5296, web 4116, db CareerStudio_E2E_ux4); override with UX_API_PORT, UX_WEB_PORT, UX_DB. Secrets blanked.
API=${UX_API_PORT:-5296}; WEB=${UX_WEB_PORT:-4116}; DB=${UX_DB:-CareerStudio_E2E_ux4}
mkdir -p .squadwright/tmp/pids
cd "$(dirname "$0")/../../../.."
SQL="Server=localhost,14350;User Id=sa;Password=CareerStudio_dev_1!;TrustServerCertificate=True;Encrypt=True"
ASPNETCORE_ENVIRONMENT=Development ASPNETCORE_URLS=http://127.0.0.1:$API ConnectionStrings__CareerStudio="$SQL;Database=$DB" \
Storage__RootPath="$PWD/.data/e2e-artifacts-$DB" RateLimit__PermitsPerMinute=100000 OpenAI__ApiKey= JobSearch__ApiKey= JobInventory__Enabled=false \
CodeRunner__ApiKey= ZeptoMail__ApiKey= Gmail__ClientId= Gmail__ClientSecret= Mail__InboundSecret= Mail__RunSecret= Mail__TokenKey= \
RateLimit__ImportsPerMinute=100000 RateLimit__AuthPerMinute=100000 Auth__Mode=Accounts Guests__PerAddressPerDay=100000 \
nohup scripts/dotnet run --project src/CareerStudio.Api --no-launch-profile > .squadwright/tmp/ux-api.log 2>&1 &
echo $! > .squadwright/tmp/pids/ux-test-engineer-$API.pid
cd apps/web
CAREERSTUDIO_API_URL=http://127.0.0.1:$API CAREERSTUDIO_DIST_DIR=.next-ux nohup sh -c "npx next build && npx next start --hostname 127.0.0.1 --port $WEB" > ../../.squadwright/tmp/ux-web.log 2>&1 &
echo $! > ../../.squadwright/tmp/pids/ux-test-engineer-$WEB.pid
