// Career Studio on Azure.
//
//   Web (Next.js, public HTTPS) ──► API (.NET, internal only) ──► Azure SQL (serverless)
//
// Secrets live in Key Vault; the apps read them through a user-assigned managed identity, which also pulls
// images from the registry. Deployed by scripts/azure/provision.sh in two passes: first the core
// (deployApps = false), then, once the images and secrets exist, the container apps (deployApps = true).
// Nothing is kept on a container's disk: uploaded files, sessions' keys and everything else are in the database.

targetScope = 'resourceGroup'

@description('Short prefix for resource names.')
param prefix string = 'careerstudio'

param location string = resourceGroup().location

@description('Second pass: create the container apps (needs images in the registry and secrets in Key Vault).')
param deployApps bool = false

param apiImage string = ''
param webImage string = ''

@description('SQL administrator login (the password comes from the provisioning script and is stored only in Key Vault).')
param sqlAdminLogin string = 'csadmin'

@secure()
param sqlAdminPassword string

@description('Use the Azure SQL Database free offer (a monthly free allowance; pauses when used up).')
param useFreeOffer bool = true

@description('The account that may see app-wide AI cost figures. Empty: nobody.')
param ownerEmail string = ''

@description('An existing Container Apps environment to run in, instead of creating one. A Free Trial subscription allows only one environment, so the apps then share the one another app already has. Must be in the same region.')
param sharedEnvironmentName string = ''
param sharedEnvironmentResourceGroup string = resourceGroup().name

@description('Whether anyone may create an account.')
param registrationOpen bool = true

@description('Custom addresses already attached to the web app (name, bindingType, certificateId), as Azure reports them. The deploy script reads them from the running app and passes them back, so that a deploy keeps a domain someone attached and never removes it.')
param webCustomDomains array = []

@description('The domain forwarded mail is received on (ADR 0039), such as in.example.com. Empty: the hosted app does not receive mail.')
param mailInboundDomain string = ''

@description('When the morning run happens, as a cron expression in UTC ("30 12 * * *" is 12:30 UTC every day). Empty: there is no morning run. Each run wakes the database, which then stays awake for an hour.')
param mailRunCron string = ''

var suffix = uniqueString(resourceGroup().id)
var names = {
  logs: '${prefix}-logs'
  identity: '${prefix}-apps-id'
  registry: toLower('${prefix}acr${suffix}')
  vault: toLower('cstudio-kv-${take(suffix, 8)}')
  sqlServer: toLower('${prefix}-sql-${suffix}')
  database: '${prefix}db'
  environment: '${prefix}-env'
  api: '${prefix}-api'
  web: '${prefix}-web'
}

var ownEnvironment = empty(sharedEnvironmentName)

resource logs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = if (ownEnvironment) {
  name: names.logs
  location: location
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: 30
    // Stays inside the 5 GB a month that is free; a log storm stops at the cap instead of billing.
    workspaceCapping: { dailyQuotaGb: json('0.15') }
  }
}

resource identity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: names.identity
  location: location
}

resource registry 'Microsoft.ContainerRegistry/registries@2023-07-01' = {
  name: names.registry
  location: location
  sku: { name: 'Basic' }
  properties: { adminUserEnabled: false }
}

resource vault 'Microsoft.KeyVault/vaults@2023-07-01' = {
  name: names.vault
  location: location
  properties: {
    tenantId: subscription().tenantId
    sku: { family: 'A', name: 'standard' }
    enableRbacAuthorization: true
    enableSoftDelete: true
    softDeleteRetentionInDays: 7
  }
}

// Built-in role ids.
var acrPullRole = '7f951dda-4ed3-4680-a7ca-43fe172d538d'
var keyVaultSecretsUserRole = '4633458b-17de-408a-b874-0445c86b69e6'

resource identityCanPull 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(registry.id, identity.id, acrPullRole)
  scope: registry
  properties: {
    principalId: identity.properties.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', acrPullRole)
  }
}

resource identityCanReadSecrets 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  name: guid(vault.id, identity.id, keyVaultSecretsUserRole)
  scope: vault
  properties: {
    principalId: identity.properties.principalId
    principalType: 'ServicePrincipal'
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', keyVaultSecretsUserRole)
  }
}

resource sqlServer 'Microsoft.Sql/servers@2023-08-01-preview' = {
  name: names.sqlServer
  location: location
  properties: {
    administratorLogin: sqlAdminLogin
    administratorLoginPassword: sqlAdminPassword
    minimalTlsVersion: '1.2'
    publicNetworkAccess: 'Enabled'
  }
}

// Lets Azure services (the Container Apps) reach the server. Not open to the internet.
resource sqlAllowAzure 'Microsoft.Sql/servers/firewallRules@2023-08-01-preview' = {
  parent: sqlServer
  name: 'AllowAzureServices'
  properties: {
    startIpAddress: '0.0.0.0'
    endIpAddress: '0.0.0.0'
  }
}

resource database 'Microsoft.Sql/servers/databases@2023-08-01-preview' = {
  parent: sqlServer
  name: names.database
  location: location
  sku: {
    name: 'GP_S_Gen5'
    tier: 'GeneralPurpose'
    family: 'Gen5'
    capacity: 1
  }
  properties: {
    autoPauseDelay: 60 // minutes idle before it pauses; paused time is not billed
    minCapacity: json('0.5')
    maxSizeBytes: 34359738368 // 32 GB
    useFreeLimit: useFreeOffer
    freeLimitExhaustionBehavior: useFreeOffer ? 'AutoPause' : null
    requestedBackupStorageRedundancy: 'Local'
  }
}

resource appsEnvironment 'Microsoft.App/managedEnvironments@2024-03-01' = if (ownEnvironment) {
  name: names.environment
  location: location
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logs!.properties.customerId
        sharedKey: logs!.listKeys().primarySharedKey
      }
    }
  }
}

resource sharedEnvironment 'Microsoft.App/managedEnvironments@2024-03-01' existing = if (!ownEnvironment) {
  name: sharedEnvironmentName
  scope: resourceGroup(sharedEnvironmentResourceGroup)
}

var environmentId = ownEnvironment ? appsEnvironment!.id : sharedEnvironment!.id
var environmentDomain = ownEnvironment ? appsEnvironment!.properties.defaultDomain : sharedEnvironment!.properties.defaultDomain

// The address people open. Known before the web app exists, so the API can put it in emailed links.
// A custom address, once one is attached, is the one to give people: the first of them.
var publicUrl = empty(webCustomDomains) ? 'https://${names.web}.${environmentDomain}' : 'https://${webCustomDomains[0].name}'

// Key Vault secret references (the provisioning script stores the values).
var secretNames = ['sql-connection-string', 'openai-api-key', 'zeptomail-api-key', 'jobsearch-api-key', 'coderunner-api-key', 'coderunner-main-url', 'coderunner-extra-url', 'gmail-client-id', 'gmail-client-secret', 'mail-run-secret', 'mail-inbound-secret', 'mail-token-key']
var appSecrets = [
  for s in secretNames: {
    name: s
    keyVaultUrl: 'https://${names.vault}${environment().suffixes.keyvaultDns}/secrets/${s}'
    identity: identity.id
  }
]

resource api 'Microsoft.App/containerApps@2024-03-01' = if (deployApps) {
  name: names.api
  location: location
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: { '${identity.id}': {} }
  }
  properties: {
    managedEnvironmentId: environmentId
    configuration: {
      // Internal only: reachable from the web app (http://careerstudio-api), never from the internet.
      ingress: {
        external: false
        targetPort: 8080
        allowInsecure: true
      }
      registries: [{ server: registry.properties.loginServer, identity: identity.id }]
      secrets: appSecrets
    }
    template: {
      containers: [
        {
          name: 'api'
          image: apiImage
          resources: { cpu: json('0.5'), memory: '1Gi' }
          env: [
            { name: 'ConnectionStrings__CareerStudio', secretRef: 'sql-connection-string' }
            { name: 'OpenAI__ApiKey', secretRef: 'openai-api-key' }
            { name: 'ZeptoMail__ApiKey', secretRef: 'zeptomail-api-key' }
            // Job listings (JSearch through RapidAPI); "not-configured" until a key is given.
            { name: 'JobSearch__ApiKey', secretRef: 'jobsearch-api-key' }
            { name: 'CodeRunner__ApiKey', secretRef: 'coderunner-api-key' }
            { name: 'CodeRunner__MainUrl', secretRef: 'coderunner-main-url' }
            { name: 'CodeRunner__ExtraUrl', secretRef: 'coderunner-extra-url' }
            // Job requirements from email (ADR 0039). Each is "not-configured" until given, which the app reads as absent.
            { name: 'Gmail__ClientId', secretRef: 'gmail-client-id' }
            { name: 'Gmail__ClientSecret', secretRef: 'gmail-client-secret' }
            { name: 'Mail__RunSecret', secretRef: 'mail-run-secret' }
            { name: 'Mail__InboundSecret', secretRef: 'mail-inbound-secret' }
            // The key Gmail permissions are sealed with before they are stored. It is in the vault, not the database.
            { name: 'Mail__TokenKey', secretRef: 'mail-token-key' }
            { name: 'Mail__InboundDomain', value: mailInboundDomain }
            // The morning email is offered only when something runs it.
            { name: 'Mail__MorningRun', value: string(!empty(mailRunCron)) }
            // Links in account emails point here.
            { name: 'Email__PublicUrl', value: publicUrl }
            { name: 'Auth__OwnerEmail', value: ownerEmail }
            { name: 'Auth__RegistrationOpen', value: string(registrationOpen) }
            // Everything else (sign-in on, keys in the database, migrations on startup) is in appsettings.Production.json.
            { name: 'ASPNETCORE_ENVIRONMENT', value: 'Production' }
          ]
          probes: [
            {
              // The API applies database changes before it starts listening, and the database may be waking up.
              type: 'Startup'
              httpGet: { path: '/health/live', port: 8080 }
              periodSeconds: 10
              failureThreshold: 30
            }
            {
              type: 'Liveness'
              httpGet: { path: '/health/live', port: 8080 }
              periodSeconds: 30
            }
          ]
        }
      ]
      // One copy at most: rate limits are counted in memory. It sleeps when nobody is using the app.
      scale: { minReplicas: 0, maxReplicas: 1 }
    }
  }
  dependsOn: [identityCanPull, identityCanReadSecrets]
}

resource web 'Microsoft.App/containerApps@2024-03-01' = if (deployApps) {
  name: names.web
  location: location
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: { '${identity.id}': {} }
  }
  properties: {
    managedEnvironmentId: environmentId
    configuration: {
      ingress: {
        external: true
        targetPort: 3000
        allowInsecure: false
        // Left out, Azure takes it to mean "none" and detaches whatever was attached.
        customDomains: empty(webCustomDomains) ? null : webCustomDomains
      }
      registries: [{ server: registry.properties.loginServer, identity: identity.id }]
    }
    template: {
      containers: [
        {
          name: 'web'
          image: webImage
          resources: { cpu: json('0.25'), memory: '0.5Gi' }
        }
      ]
      scale: { minReplicas: 0, maxReplicas: 2 }
    }
  }
  dependsOn: [api, identityCanPull]
}

// The morning run (ADR 0039): on a schedule, one small container asks the API, inside the hosting network, to do
// the run. It is the web image, used only for its Node: nothing new is downloaded. The API wakes for the request.
resource mailRun 'Microsoft.App/jobs@2024-03-01' = if (deployApps && !empty(mailRunCron)) {
  name: '${prefix}-mail-run'
  location: location
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: { '${identity.id}': {} }
  }
  properties: {
    environmentId: environmentId
    configuration: {
      triggerType: 'Schedule'
      scheduleTriggerConfig: { cronExpression: mailRunCron, parallelism: 1, replicaCompletionCount: 1 }
      // Long enough for the API and the database to wake up.
      replicaTimeout: 900
      replicaRetryLimit: 1
      registries: [{ server: registry.properties.loginServer, identity: identity.id }]
      secrets: [
        {
          name: 'mail-run-secret'
          keyVaultUrl: 'https://${names.vault}${environment().suffixes.keyvaultDns}/secrets/mail-run-secret'
          identity: identity.id
        }
      ]
    }
    template: {
      containers: [
        {
          name: 'run'
          image: webImage
          resources: { cpu: json('0.25'), memory: '0.5Gi' }
          command: ['node', '-e', 'fetch(process.env.RUN_URL,{method:"POST",headers:{"X-CareerStudio-Hook":process.env.RUN_SECRET}}).then(async r=>{console.log(r.status,await r.text());if(!r.ok)process.exit(1)}).catch(e=>{console.error(e.message);process.exit(1)})']
          env: [
            { name: 'RUN_URL', value: 'http://${names.api}/hooks/mail/run' }
            { name: 'RUN_SECRET', secretRef: 'mail-run-secret' }
          ]
        }
      ]
    }
  }
  dependsOn: [api, identityCanPull, identityCanReadSecrets]
}

output registryName string = registry.name
output registryLoginServer string = registry.properties.loginServer
output vaultName string = vault.name
output sqlServerFqdn string = sqlServer.properties.fullyQualifiedDomainName
output databaseName string = database.name
output apiName string = names.api
output webName string = names.web
output webUrl string = publicUrl
