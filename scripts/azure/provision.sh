#!/usr/bin/env bash
# Sets up Career Studio on Azure, and deploys the current code. Safe to run again: the second time it only
# builds new images and updates the apps. Needs: `az login`, Docker (OrbStack or Docker Desktop).
#
#   scripts/azure/provision.sh
#   OWNER_EMAIL=you@example.com scripts/azure/provision.sh   # that account may see app-wide AI cost figures
#
# 1. Resource group and core resources (registry, Key Vault, Azure SQL), infra/main.bicep.
# 2. Secrets into Key Vault: the SQL connection string (generated password), and the OpenAI, ZeptoMail and job search keys
#    read from this machine's user-secrets. Values are never printed or written to the repository.
# 3. Images built here (linux/amd64) and pushed to the registry, then the two container apps.
set -euo pipefail

RG="${RG:-careerstudio-rg}"
LOCATION="${LOCATION:-centralindia}"
# The subscription is a Free Trial, which allows one Container Apps environment, and another app has it. Career
# Studio's apps run in that environment (same region). With SHARED_ENV= (empty) the script creates its own.
SHARED_ENV="${SHARED_ENV-quest-env}"
SHARED_ENV_RG="${SHARED_ENV_RG:-quest-rg}"
PREFIX="${PREFIX:-careerstudio}"
OWNER_EMAIL="${OWNER_EMAIL:-}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
TMP="$(mktemp -d)"
chmod 700 "$TMP"
trap 'rm -rf "$TMP"' EXIT

step() { printf '\n==> %s\n' "$*"; }

az account show >/dev/null || { echo "Run: az login" >&2; exit 1; }
docker info >/dev/null 2>&1 || { echo "Start Docker (OrbStack) first" >&2; exit 1; }
ME="$(az ad signed-in-user show --query id -o tsv)"

step "Registering resource providers (first time only, can take a few minutes)"
for ns in Microsoft.App Microsoft.ContainerRegistry Microsoft.KeyVault Microsoft.Sql Microsoft.OperationalInsights Microsoft.ManagedIdentity; do
  az provider register --namespace "$ns" --wait >/dev/null
done

step "Resource group $RG in $LOCATION"
az group create --name "$RG" --location "$LOCATION" --output none

# Reuse the SQL admin password if a previous run stored it; otherwise generate one.
VAULT="$(az keyvault list -g "$RG" --query "[?starts_with(name, 'cstudio-kv-')].name | [0]" -o tsv 2>/dev/null || true)"
SQL_PASSWORD=""
if [[ -n "$VAULT" ]]; then
  SQL_PASSWORD="$(az keyvault secret show --vault-name "$VAULT" --name sql-admin-password --query value -o tsv 2>/dev/null || true)"
fi
if [[ -z "$SQL_PASSWORD" ]]; then
  SQL_PASSWORD="C$(openssl rand -base64 32 | tr -dc 'A-Za-z0-9' | head -c 28)!7s"
fi
printf '{"$schema":"https://schema.management.azure.com/schemas/2019-04-01/deploymentParameters.json#","contentVersion":"1.0.0.0","parameters":{"sqlAdminPassword":{"value":"%s"}}}' "$SQL_PASSWORD" > "$TMP/params.json"

step "Core resources (registry, Key Vault, SQL, Container Apps environment)"
az deployment group create -g "$RG" -n careerstudio-core --template-file "$ROOT/infra/main.bicep" \
  --parameters "@$TMP/params.json" prefix="$PREFIX" deployApps=false \
  sharedEnvironmentName="$SHARED_ENV" sharedEnvironmentResourceGroup="$SHARED_ENV_RG" --output none
out() { az deployment group show -g "$RG" -n careerstudio-core --query "properties.outputs.$1.value" -o tsv; }
REGISTRY="$(out registryName)"; VAULT="$(out vaultName)"; SQL_FQDN="$(out sqlServerFqdn)"; DB="$(out databaseName)"
LOGIN_SERVER="$(out registryLoginServer)"

step "Key Vault access for you (to store the secrets)"
VAULT_ID="$(az keyvault show -n "$VAULT" --query id -o tsv)"
az role assignment create --assignee-object-id "$ME" --assignee-principal-type User \
  --role "Key Vault Secrets Officer" --scope "$VAULT_ID" --output none 2>/dev/null || true

secret_from_user_secrets() {
  (cd "$ROOT/src/CareerStudio.Api" && "$ROOT/scripts/dotnet" user-secrets list 2>/dev/null) | sed -n "s/^$1 = //p" | head -1
}
put_secret() { # name, value (via a private temp file, so values never appear in process lists or logs)
  printf '%s' "$2" > "$TMP/secret"
  for _ in 1 2 3 4 5 6 7 8 9 10; do
    az keyvault secret set --vault-name "$VAULT" --name "$1" --file "$TMP/secret" --output none 2>/dev/null && { rm -f "$TMP/secret"; return 0; }
    sleep 15 # role assignments take a moment to apply
  done
  echo "Couldn't store secret $1" >&2; exit 1
}

step "Secrets"
put_secret sql-admin-password "$SQL_PASSWORD"
# The database sleeps when idle: the connection waits and retries while it wakes up.
put_secret sql-connection-string "Server=tcp:${SQL_FQDN},1433;Database=${DB};User ID=csadmin;Password=${SQL_PASSWORD};Encrypt=True;TrustServerCertificate=False;Connection Timeout=60;ConnectRetryCount=4;ConnectRetryInterval=10;"
OPENAI="$(secret_from_user_secrets 'OpenAI:ApiKey')"
put_secret openai-api-key "${OPENAI:-}"
[[ -n "$OPENAI" ]] || echo "    No OpenAI:ApiKey in user-secrets: the hosted app will use the built-in rules only."
ZEPTO="$(secret_from_user_secrets 'ZeptoMail:ApiKey')"
put_secret zeptomail-api-key "${ZEPTO:-not-configured}"
[[ -n "$ZEPTO" ]] || echo "    No ZeptoMail:ApiKey in user-secrets: the hosted app will send no email."
JOBS="$(secret_from_user_secrets 'JobSearch:ApiKey')"
put_secret jobsearch-api-key "${JOBS:-not-configured}"
[[ -n "$JOBS" ]] || echo "    No JobSearch:ApiKey in user-secrets: the hosted app will have no job search."
RUNNER="$(secret_from_user_secrets 'CodeRunner:ApiKey')"
put_secret coderunner-api-key "${RUNNER:-not-configured}"
# Where the code-running service is. The hosted app must be able to reach it: an address on a home network will not do.
RUNNER_URL="$(secret_from_user_secrets 'CodeRunner:MainUrl')"
RUNNER_EXTRA="$(secret_from_user_secrets 'CodeRunner:ExtraUrl')"
put_secret coderunner-main-url "${RUNNER_URL:-not-configured}"
put_secret coderunner-extra-url "${RUNNER_EXTRA:-not-configured}"
[[ -n "$RUNNER" ]] || echo "    No CodeRunner:ApiKey in user-secrets: the hosted app will not run learners' code."
# Job requirements from email (ADR 0039). Google's registration comes from user-secrets, like the other keys.
GMAIL_ID="$(secret_from_user_secrets 'Gmail:ClientId')"
GMAIL_SECRET="$(secret_from_user_secrets 'Gmail:ClientSecret')"
put_secret gmail-client-id "${GMAIL_ID:-not-configured}"
put_secret gmail-client-secret "${GMAIL_SECRET:-not-configured}"
[[ -n "$GMAIL_ID" && -n "$GMAIL_SECRET" ]] || echo "    No Gmail:ClientId and Gmail:ClientSecret in user-secrets: Gmail cannot be connected on the hosted app."
# The two secrets for the doors that are not for people are made here once, and kept: nobody needs to know them
# except the scheduler (which reads its own from the vault) and the service that receives forwarded mail.
keep_or_make_secret() { # name
  if ! az keyvault secret show --vault-name "$VAULT" --name "$1" --query id -o tsv >/dev/null 2>&1; then
    put_secret "$1" "$(openssl rand -hex 24)"
  fi
}
keep_or_make_secret mail-run-secret
keep_or_make_secret mail-inbound-secret
# The key that seals each person's Gmail permission before it is stored. Made once and never replaced by this
# script: with a different key, what is already stored could not be opened and everyone would have to connect again.
keep_or_make_secret mail-token-key
unset SQL_PASSWORD OPENAI ZEPTO JOBS GMAIL_ID GMAIL_SECRET

step "Building the images here (linux/amd64) and pushing them to the registry"
# Built with local Docker rather than ACR Tasks (az acr build), which new and free-trial subscriptions don't allow.
TAG="$(git -C "$ROOT" rev-parse --short HEAD)-$(date +%Y%m%d%H%M%S)"
az acr login -n "$REGISTRY" --output none
docker buildx build --platform linux/amd64 -t "$LOGIN_SERVER/api:$TAG" -f "$ROOT/src/CareerStudio.Api/Dockerfile" --push "$ROOT"
docker buildx build --platform linux/amd64 -t "$LOGIN_SERVER/web:$TAG" --push "$ROOT/apps/web"

step "Container apps"
# A custom address attached to the web app (in the portal, with its certificate) is read from the running app and
# passed back in: the template would otherwise deploy the app with none, which detaches it. Nothing is created here.
DOMAINS="$(az containerapp show -n "$PREFIX-web" -g "$RG" --query "properties.configuration.ingress.customDomains" -o json 2>/dev/null || true)"
if [[ -z "$DOMAINS" || "$DOMAINS" == "null" ]]; then DOMAINS='[]'; fi
[[ "$DOMAINS" == "[]" ]] || echo "    Keeping the custom address: $(printf '%s' "$DOMAINS" | python3 -c 'import json,sys; print(", ".join(d["name"] for d in json.load(sys.stdin)))')"
az deployment group create -g "$RG" -n careerstudio-apps --template-file "$ROOT/infra/main.bicep" \
  --parameters "@$TMP/params.json" prefix="$PREFIX" deployApps=true ownerEmail="$OWNER_EMAIL" webCustomDomains="$DOMAINS" mailInboundDomain="${MAIL_INBOUND_DOMAIN:-}" mailRunCron="${MAIL_RUN_CRON:-}" \
  sharedEnvironmentName="$SHARED_ENV" sharedEnvironmentResourceGroup="$SHARED_ENV_RG" \
  apiImage="$LOGIN_SERVER/api:$TAG" webImage="$LOGIN_SERVER/web:$TAG" --output none
URL="$(az deployment group show -g "$RG" -n careerstudio-apps --query properties.outputs.webUrl.value -o tsv)"

step "Waiting for the app to answer (the first start applies database changes)"
for _ in $(seq 1 40); do
  if curl -fsS --max-time 20 "$URL/api/v1/auth/session" 2>/dev/null | grep -q '"mode":"accounts"'; then
    printf '\nCareer Studio is running at %s\n' "$URL"; exit 0
  fi
  sleep 10
done
echo "The app did not answer in time. Look at: az containerapp logs show -g $RG -n ${PREFIX}-api --tail 50" >&2
exit 1
