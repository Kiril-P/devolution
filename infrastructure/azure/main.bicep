// The Azure resources that provision.sh creates, as Bicep (#69). Deploy it into the
// existing group resource group; see "Reproduce the Azure setup" in the README.
// Bicep can't reach inside SQL, so the contained users come from db-users.sh, and the
// OIDC federated credential stays in provision.sh (it lives in the identity's own group).

targetScope = 'resourceGroup'

@description('Class code, for example 3a.')
param classCode string

@description('Group number, for example 1.')
param groupNumber int

param location string = resourceGroup().location

param sqlAdminUser string = 'devolutionadmin'

@secure()
param sqlAdminPassword string

@secure()
param progressionDbPassword string

@secure()
param catalogDbPassword string

@secure()
param catalogAdminKey string

@description('Image per service. A new group starts on the placeholder and CD replaces it; for the live group pass the images CD last deployed.')
param progressionImage string = 'mcr.microsoft.com/azuredocs/containerapps-helloworld:latest'
param catalogImage string = 'mcr.microsoft.com/azuredocs/containerapps-helloworld:latest'

@description('APP_BUILD for progression (CD sets it to the short commit SHA). Empty leaves it out.')
param progressionBuild string = ''

@description('Workbook JSON from `python3 monitoring/build_workbook.py --serialized-data`. Empty skips the workbook.')
param workbookSerializedData string = ''

@description('Container Apps environment with the Consumption workload profile, as `az containerapp env create` makes it.')
param workloadProfiles bool = true

var prefix = 'sdd-${classCode}-g${groupNumber}'
var progressionDbUser = 'progression_app'
var catalogDbUser = 'catalog_app'
// Same fixed name as build_workbook.py, so this updates the workbook provision.sh made.
var workbookName = '5b0e2183-4940-5ab9-a5e5-496953614f48'

resource logs 'Microsoft.OperationalInsights/workspaces@2023-09-01' = {
  name: '${prefix}-logs'
  location: location
  properties: {
    sku: { name: 'PerGB2018' }
    retentionInDays: 30
  }
}

resource env 'Microsoft.App/managedEnvironments@2024-03-01' = {
  name: '${prefix}-aca'
  location: location
  properties: {
    appLogsConfiguration: {
      destination: 'log-analytics'
      logAnalyticsConfiguration: {
        customerId: logs.properties.customerId
        sharedKey: logs.listKeys().primarySharedKey
      }
    }
    workloadProfiles: workloadProfiles ? [{ name: 'Consumption', workloadProfileType: 'Consumption' }] : null
    peerAuthentication: { mtls: { enabled: false } }
    peerTrafficConfiguration: { encryption: { enabled: false } }
  }
}

var databases = [
  { service: 'progression', user: progressionDbUser }
  { service: 'catalog', user: catalogDbUser }
]

resource sqlServers 'Microsoft.Sql/servers@2023-08-01-preview' = [
  for db in databases: {
    name: '${prefix}-${db.service}-sql'
    location: location
    properties: {
      administratorLogin: sqlAdminUser
      administratorLoginPassword: sqlAdminPassword
      version: '12.0'
      minimalTlsVersion: '1.2'
      publicNetworkAccess: 'Enabled'
    }
  }
]

resource allowAzureServices 'Microsoft.Sql/servers/firewallRules@2023-08-01-preview' = [
  for (db, i) in databases: {
    parent: sqlServers[i]
    name: 'AllowAzureServices'
    properties: {
      startIpAddress: '0.0.0.0'
      endIpAddress: '0.0.0.0'
    }
  }
]

// Serverless General Purpose, 0.5-1 vCore, pauses after 15 min, 2 GB, local backups.
resource sqlDatabases 'Microsoft.Sql/servers/databases@2023-08-01-preview' = [
  for (db, i) in databases: {
    parent: sqlServers[i]
    name: '${prefix}-${db.service}-db'
    location: location
    sku: {
      name: 'GP_S_Gen5'
      tier: 'GeneralPurpose'
      family: 'Gen5'
      capacity: 1
    }
    properties: {
      minCapacity: json('0.5')
      autoPauseDelay: 15
      maxSizeBytes: 2147483648
      requestedBackupStorageRedundancy: 'Local'
    }
  }
]

resource ui 'Microsoft.Web/staticSites@2023-12-01' = {
  name: '${prefix}-ui'
  location: location
  sku: { name: 'Free', tier: 'Free' }
  properties: {}
}

var uiOrigin = 'https://${ui.properties.defaultHostname}'

// Settings both apps share: external ingress on 8000, scale to zero, one replica at most.
var ingress = {
  external: true
  targetPort: 8000
  transport: 'auto'
  allowInsecure: false
  traffic: [{ latestRevision: true, weight: 100 }]
}
var scale = { minReplicas: 0, maxReplicas: 1 }
var resources = { cpu: json('0.5'), memory: '1Gi' }

resource catalog 'Microsoft.App/containerApps@2024-03-01' = {
  name: '${prefix}-catalog'
  location: location
  properties: {
    environmentId: env.id
    workloadProfileName: workloadProfiles ? 'Consumption' : null
    configuration: {
      activeRevisionsMode: 'Single'
      maxInactiveRevisions: 100
      ingress: ingress
      // Azure keeps secrets sorted by name.
      secrets: [
        { name: 'admin-key', value: catalogAdminKey }
        { name: 'db-password', value: catalogDbPassword }
      ]
    }
    template: {
      containers: [
        {
          name: '${prefix}-catalog'
          image: catalogImage
          resources: resources
          // Same order as provision.sh, so what-if on the live group shows no reordering.
          env: [
            { name: 'DB_HOST', value: sqlServers[1].properties.fullyQualifiedDomainName }
            { name: 'DB_PORT', value: '1433' }
            { name: 'DB_NAME', value: sqlDatabases[1].name }
            { name: 'DB_USER', value: catalogDbUser }
            { name: 'DB_PASSWORD', secretRef: 'db-password' }
            { name: 'CORS_ORIGINS', value: uiOrigin }
            { name: 'CATALOG_ADMIN_KEY', secretRef: 'admin-key' }
            { name: 'LOG_LEVEL', value: 'INFO' }
          ]
        }
      ]
      scale: scale
    }
  }
}

resource progression 'Microsoft.App/containerApps@2024-03-01' = {
  name: '${prefix}-progression'
  location: location
  properties: {
    environmentId: env.id
    workloadProfileName: workloadProfiles ? 'Consumption' : null
    configuration: {
      activeRevisionsMode: 'Single'
      maxInactiveRevisions: 100
      ingress: ingress
      secrets: [
        { name: 'db-password', value: progressionDbPassword }
      ]
    }
    template: {
      containers: [
        {
          name: '${prefix}-progression'
          image: progressionImage
          resources: resources
          // Same order as provision.sh; CD adds APP_BUILD last.
          env: concat(
            [
              { name: 'DB_HOST', value: sqlServers[0].properties.fullyQualifiedDomainName }
              { name: 'DB_PORT', value: '1433' }
              { name: 'DB_NAME', value: sqlDatabases[0].name }
              { name: 'DB_USER', value: progressionDbUser }
              { name: 'DB_PASSWORD', secretRef: 'db-password' }
              { name: 'CORS_ORIGINS', value: uiOrigin }
              { name: 'CATALOG_URL', value: 'https://${catalog.properties.configuration.ingress.fqdn}' }
              { name: 'CATALOG_TIMEOUT_SECONDS', value: '2' }
              { name: 'LOG_LEVEL', value: 'INFO' }
            ],
            empty(progressionBuild) ? [] : [{ name: 'APP_BUILD', value: progressionBuild }]
          )
        }
      ]
      scale: scale
    }
  }
}

// Monitoring dashboard (GA §6, ADR-5): the same workbook provision.sh creates.
resource workbook 'Microsoft.Insights/workbooks@2023-06-01' = if (!empty(workbookSerializedData)) {
  name: workbookName
  location: location
  kind: 'shared'
  properties: {
    displayName: 'DEVOLUTION'
    category: 'workbook'
    sourceId: logs.id
    serializedData: replace(workbookSerializedData, '__WORKSPACE_ID__', logs.id)
  }
}

// The values CD needs as GitHub secrets (no secrets in here).
output AZURE_RESOURCE_GROUP string = resourceGroup().name
output AZURE_PROGRESSION_APP string = progression.name
output AZURE_CATALOG_APP string = catalog.name
output AZURE_PROGRESSION_URL string = 'https://${progression.properties.configuration.ingress.fqdn}'
output AZURE_CATALOG_URL string = 'https://${catalog.properties.configuration.ingress.fqdn}'
output UI_URL string = uiOrigin
