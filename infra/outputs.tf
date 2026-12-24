output "github_environment_variables" {
  description = "Variables for the GitHub environments named staging and production (RUNBOOK step 5)."
  value = {
    staging    = module.staging.github_environment_variables
    production = module.production.github_environment_variables
  }
}

output "pages_deploy_token" {
  description = "Store as the CLOUDFLARE_PAGES_TOKEN secret on both GitHub environments: terraform output -raw pages_deploy_token"
  value       = cloudflare_account_token.pages_deploy.value
  sensitive   = true
}

output "domain_mappings" {
  description = "Turn edge_enabled on for an environment only once all of its mappings are Ready."
  value = {
    staging    = module.staging.domain_mappings
    production = module.production.domain_mappings
  }
}

output "backup_service_account" {
  description = "GCP_BACKUP_SA for the production-backup GitHub environment (RUNBOOK step 11)."
  value       = module.production.backup_service_account
}

output "backup_bucket" {
  value = module.production.backup_bucket
}

output "review_code" {
  description = "Production's sign-in code for app store reviewers, while review_until is set: terraform output -raw review_code"
  value       = module.production.review_code
  sensitive   = true
}
