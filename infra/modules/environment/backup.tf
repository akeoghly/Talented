# Nightly encrypted backups (ROADMAP B12), on top of Neon's own restore window.
#
# GitHub Actions (.github/workflows/backup.yml) runs pg_dump as a read-only role,
# encrypts the dump with age to your public key, and uploads it here. Only your
# private key, kept in your password manager, can open a backup. The job's R2
# token can write to this bucket and nothing else, and the bucket lock stops even
# that token deleting or overwriting a backup for 14 days.

locals {
  backup         = var.backups_enabled ? 1 : 0
  backup_env_tag = "${var.env}-backup"
}

resource "neon_role" "backup" {
  count      = local.backup
  project_id = neon_project.db.id
  branch_id  = neon_project.db.default_branch_id
  name       = "talented_backup"
}

resource "cloudflare_r2_bucket" "backups" {
  count      = local.backup
  account_id = var.cloudflare_account_id
  name       = "talented-backups-${var.env}"
  location   = "apac"
}

resource "cloudflare_r2_bucket_lifecycle" "backups" {
  count       = local.backup
  account_id  = var.cloudflare_account_id
  bucket_name = cloudflare_r2_bucket.backups[0].name
  rules = [{
    id         = "delete-after-30-days"
    enabled    = true
    conditions = { prefix = "" }
    delete_objects_transition = {
      condition = { type = "Age", max_age = 30 * 86400 }
    }
    abort_multipart_uploads_transition = {
      condition = { type = "Age", max_age = 86400 }
    }
  }]
}

resource "cloudflare_r2_bucket_lock" "backups" {
  count       = local.backup
  account_id  = var.cloudflare_account_id
  bucket_name = cloudflare_r2_bucket.backups[0].name
  rules = [{
    id        = "keep-14-days"
    enabled   = true
    prefix    = ""
    condition = { type = "Age", max_age_seconds = 14 * 86400 }
  }]
}

resource "cloudflare_account_token" "backup" {
  count      = local.backup
  account_id = var.cloudflare_account_id
  name       = "talented-backup-${var.env}-r2"
  policies = [{
    effect            = "allow"
    permission_groups = [{ id = local.r2_write_group }]
    resources = jsonencode({
      "com.cloudflare.edge.r2.bucket.${var.cloudflare_account_id}_default_${cloudflare_r2_bucket.backups[0].name}" = "*"
    })
  }]
}

locals {
  backup_secrets = var.backups_enabled ? {
    BACKUP_DATABASE_URL  = "postgresql://${neon_role.backup[0].name}:${urlencode(neon_role.backup[0].password)}@${neon_project.db.database_host}/${neon_project.db.database_name}?sslmode=verify-full&sslrootcert=system"
    R2_ACCOUNT_ID        = var.cloudflare_account_id
    R2_BUCKET            = cloudflare_r2_bucket.backups[0].name
    R2_ACCESS_KEY_ID     = cloudflare_account_token.backup[0].id
    R2_SECRET_ACCESS_KEY = sha256(cloudflare_account_token.backup[0].value)
  } : {}
}

resource "google_secret_manager_secret" "backup" {
  count     = local.backup
  project   = var.project_id
  secret_id = "backup-env"
  replication {
    user_managed {
      replicas {
        location = var.region
      }
    }
  }
  depends_on = [google_project_service.apis]
}

resource "google_secret_manager_secret_version" "backup" {
  count       = local.backup
  secret      = google_secret_manager_secret.backup[0].id
  secret_data = join("\n", [for k in sort(keys(local.backup_secrets)) : "${k}=\"${local.backup_secrets[k]}\""])
}

# The backup job's identity can read this one secret and do nothing else in the project.
resource "google_service_account" "backup" {
  count        = local.backup
  project      = var.project_id
  account_id   = "talented-backup"
  display_name = "Nightly database backup from GitHub Actions (reads backup-env only)"
}

resource "google_secret_manager_secret_iam_member" "backup_reads_env" {
  count     = local.backup
  project   = var.project_id
  secret_id = google_secret_manager_secret.backup[0].secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = google_service_account.backup[0].member
}

# Only jobs in the "<env>-backup" GitHub environment, which has no approval step so
# the schedule can run it, may act as the backup identity. They can't act as the deployer.
resource "google_service_account_iam_member" "backup_wif" {
  count              = local.backup
  service_account_id = google_service_account.backup[0].name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.environment/${local.backup_env_tag}"
}
