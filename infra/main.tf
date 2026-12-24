# talented's infrastructure (ROADMAP B1): staging and production, each in its own
# Google Cloud project, Neon project and R2 bucket, sharing the talented.sg zone.
# How to apply it the first time: docs/RUNBOOK.md.

module "staging" {
  source = "./modules/environment"

  env                   = "staging"
  project_id            = var.staging_project_id
  region                = var.region
  domain                = var.domain
  cloudflare_account_id = var.cloudflare_account_id
  cloudflare_zone_id    = var.cloudflare_zone_id
  github_repository_id  = var.github_repository_id
  neon_org_id           = var.neon_org_id
  edge_enabled          = var.edge_enabled.staging
  push_enabled          = var.push_enabled.staging
  sentry_dsn            = var.sentry_dsn.staging
  review_until          = var.review_until.staging
  admin_emails          = var.admin_emails
  mail_from             = "talented staging <staging@${var.domain}>"
  resend_api_key        = var.resend_api_key_staging
  permission_group_ids  = var.cloudflare_permission_group_ids == null ? null : { r2_write = var.cloudflare_permission_group_ids.r2_write, r2_read = var.cloudflare_permission_group_ids.r2_read }
  max_instances         = 1

  hosts = {
    api   = "staging-api.${var.domain}"
    web   = "staging.${var.domain}"
    admin = "staging-admin.${var.domain}"
    app   = "staging-app.${var.domain}"
  }
}

module "production" {
  source = "./modules/environment"

  env                   = "production"
  project_id            = var.production_project_id
  region                = var.region
  domain                = var.domain
  cloudflare_account_id = var.cloudflare_account_id
  cloudflare_zone_id    = var.cloudflare_zone_id
  github_repository_id  = var.github_repository_id
  neon_org_id           = var.neon_org_id
  edge_enabled          = var.edge_enabled.production
  push_enabled          = var.push_enabled.production
  sentry_dsn            = var.sentry_dsn.production
  review_until          = var.review_until.production
  backups_enabled       = true
  admin_emails          = var.admin_emails
  mail_from             = "talented <hello@${var.domain}>"
  resend_api_key        = var.resend_api_key_production
  permission_group_ids  = var.cloudflare_permission_group_ids == null ? null : { r2_write = var.cloudflare_permission_group_ids.r2_write, r2_read = var.cloudflare_permission_group_ids.r2_read }
  max_instances         = 4

  hosts = {
    api   = "api.${var.domain}"
    web   = var.domain
    www   = "www.${var.domain}"
    admin = "admin.${var.domain}"
    app   = "app.${var.domain}"
  }
}

# Production deploys the exact images staging tested: its deployer may read (not
# write) staging's image repository, and copies them across by digest.
resource "google_artifact_registry_repository_iam_member" "production_reads_staging_images" {
  project    = module.staging.image_repository.project
  location   = module.staging.image_repository.location
  repository = module.staging.image_repository.name
  role       = "roles/artifactregistry.reader"
  member     = module.production.deployer_member
}

# ---- Deploying the mobile web app to Pages from GitHub Actions ----

data "cloudflare_account_api_token_permission_groups_list" "pages_write" {
  count      = var.cloudflare_permission_group_ids == null ? 1 : 0
  account_id = var.cloudflare_account_id
  name       = "Pages Write"
}

locals {
  pages_write_group = var.cloudflare_permission_group_ids == null ? data.cloudflare_account_api_token_permission_groups_list.pages_write[0].result[0].id : var.cloudflare_permission_group_ids.pages_write
}

# The only Cloudflare key GitHub holds: it can upload Pages deployments, nothing else.
resource "cloudflare_account_token" "pages_deploy" {
  account_id = var.cloudflare_account_id
  name       = "talented-github-pages-deploy"
  policies = [{
    effect            = "allow"
    permission_groups = [{ id = local.pages_write_group }]
    resources         = jsonencode({ "com.cloudflare.api.account.${var.cloudflare_account_id}" = "*" })
  }]
}
