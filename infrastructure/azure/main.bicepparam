// Parameters for main.bicep, read from the same shell variables provision.sh uses, so no
// password is ever written to a file. See "Reproduce the Azure setup" in the README.
using './main.bicep'

param classCode = readEnvironmentVariable('CLASS_CODE')
param groupNumber = int(readEnvironmentVariable('GROUP_NUMBER'))
param location = readEnvironmentVariable('AZURE_LOCATION', 'westeurope')
param sqlAdminUser = readEnvironmentVariable('SQL_ADMIN_USER', 'devolutionadmin')
param sqlAdminPassword = readEnvironmentVariable('SQL_ADMIN_PASSWORD')
param progressionDbPassword = readEnvironmentVariable('PROGRESSION_DB_PASSWORD')
param catalogDbPassword = readEnvironmentVariable('CATALOG_DB_PASSWORD')
param catalogAdminKey = readEnvironmentVariable('CATALOG_ADMIN_KEY')
param progressionImage = readEnvironmentVariable(
  'PROGRESSION_IMAGE',
  'mcr.microsoft.com/azuredocs/containerapps-helloworld:latest'
)
param catalogImage = readEnvironmentVariable(
  'CATALOG_IMAGE',
  'mcr.microsoft.com/azuredocs/containerapps-helloworld:latest'
)
param progressionBuild = readEnvironmentVariable('APP_BUILD', '')
param workbookSerializedData = readEnvironmentVariable('WORKBOOK_SERIALIZED_DATA', '')
