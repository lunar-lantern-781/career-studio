#!/bin/bash
# Starts the sprint-02 UX test copy: API 5287 (db CareerStudio_E2E_ux), web 4107. Secrets blanked.
cd "$(dirname "$0")/../../../.."
SQL="Server=localhost,14350;User Id=sa;Password=CareerStudio_dev_1!;TrustServerCertificate=True;Encrypt=True"
ASPNETCORE_ENVIRONMENT=Development ASPNETCORE_URLS=http://127.0.0.1:5287 ConnectionStrings__CareerStudio="$SQL;Database=CareerStudio_E2E_ux" \
Storage__RootPath="$PWD/.data/e2e-artifacts-ux" RateLimit__PermitsPerMinute=100000 OpenAI__ApiKey= JobSearch__ApiKey= JobInventory__Enabled=false \
CodeRunner__ApiKey= ZeptoMail__ApiKey= Gmail__ClientId= Gmail__ClientSecret= Mail__InboundSecret= Mail__RunSecret= Mail__TokenKey= \
RateLimit__ImportsPerMinute=100000 RateLimit__AuthPerMinute=100000 Auth__Mode=Accounts Guests__PerAddressPerDay=100000 \
nohup scripts/dotnet run --project src/CareerStudio.Api --no-launch-profile > .squadwright/tmp/ux-api.log 2>&1 &
echo $! > .squadwright/tmp/pids/ux-test-engineer-5287.pid
cd apps/web
CAREERSTUDIO_API_URL=http://127.0.0.1:5287 CAREERSTUDIO_DIST_DIR=.next-ux nohup sh -c "npx next build && npx next start --hostname 127.0.0.1 --port 4107" > ../../.squadwright/tmp/ux-web.log 2>&1 &
echo $! > ../../.squadwright/tmp/pids/ux-test-engineer-4107.pid
