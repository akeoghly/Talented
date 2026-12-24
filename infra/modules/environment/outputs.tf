output "api_host" {
  value = var.hosts.api
}

output "edge_secret" {
  description = "Added by Cloudflare to requests for the API host (root edge.tf)."
  value       = random_password.edge.result
  sensitive   = true
}

output "domain_mappings" {
  description = "Check each shows Ready before turning edge_enabled on."
  value       = { for h, m in google_cloud_run_domain_mapping.hosts : h => try(m.status[0].conditions, []) }
}

output "github_environment_variables" {
  description = "Set these as variables (not secrets) on the GitHub environment of the same name (RUNBOOK step 5)."
  value = {
    GCP_PROJECT           = var.project_id
    GCP_REGION            = var.region
    GCP_WIF_PROVIDER      = google_iam_workload_identity_pool_provider.github.name
    GCP_DEPLOYER_SA       = google_service_account.deployer.email
    IMAGE_REPO            = local.image_repo
    API_URL               = "https://${var.hosts.api}"
    WEB_URL               = "https://${var.hosts.web}"
    MEDIA_ORIGIN          = local.media_origin
    PAGES_PROJECT         = cloudflare_pages_project.app.name
    CLOUDFLARE_ACCOUNT_ID = var.cloudflare_account_id
  }
}

output "image_repository" {
  value = {
    project  = var.project_id
    location = var.region
    name     = google_artifact_registry_repository.images.name
  }
}

output "deployer_member" {
  value = google_service_account.deployer.member
}

# ---- Read by infra/tests only ----

output "api_env" {
  value = local.api_env
}

output "backup_service_account" {
  description = "Set as the GCP_BACKUP_SA variable of the production-backup GitHub environment."
  value       = var.backups_enabled ? google_service_account.backup[0].email : null
}

output "backup_bucket" {
  value = var.backups_enabled ? cloudflare_r2_bucket.backups[0].name : null
}

output "backup_secret_keys" {
  value = join(",", sort(keys(local.backup_secrets)))
}

output "migrate_env_names" {
  value = [for e in google_cloud_run_v2_job.migrate.template[0].template[0].containers[0].env : e.name]
}

output "backup_wif_members" {
  value = [for m in google_service_account_iam_member.backup_wif : m.member]
}

output "wif_pool_name" {
  value = google_iam_workload_identity_pool.github.name
}

output "web_env_names" {
  value = [for e in google_cloud_run_v2_service.web.template[0].containers[0].env : e.name]
}

output "api_env_file_keys" {
  value = join(",", sort(keys(local.api_secrets)))
}

output "wif_condition" {
  value = google_iam_workload_identity_pool_provider.github.attribute_condition
}

output "web_origin_hosts" {
  description = "Every host the website answers on (root edge.tf)."
  value       = [for h in [var.hosts.web, var.hosts.admin, var.hosts.www] : h if h != null]
}

output "log_exclusion_filter" {
  value = google_logging_project_exclusion.urls_with_keys.filter
}

output "cloudflare_dns_record_proxied" {
  value = alltrue([for r in values(cloudflare_dns_record.cloud_run) : r.proxied])
}

output "apex_records" {
  value = concat([for r in values(cloudflare_dns_record.apex_a) : r.content], [for r in values(cloudflare_dns_record.apex_aaaa) : r.content])
}

output "mapped_hosts" {
  value = local.mapped_hosts
}

output "review_code" {
  value     = one(random_password.review[*].result)
  sensitive = true
}
