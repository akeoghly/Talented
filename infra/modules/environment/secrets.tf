# Secrets live in Secret Manager in Singapore (SECURITY.md §4.13). The API's are kept
# together in one secret, mounted as a file the API loads at start (SECRETS_FILE), so
# the whole project stays inside Secret Manager's free tier of 6 secret versions.
#
# Terraform state holds these values: the state bucket is private, versioned and
# readable only by you (RUNBOOK step 1).

resource "random_password" "jwt" {
  length  = 48
  special = false
}

resource "random_password" "pepper" {
  length  = 48
  special = false
}

resource "random_password" "edge" {
  length  = 48
  special = false
}

# Lets the website prove itself to the API (apps/api/src/app.ts identifyCaller).
resource "random_password" "web" {
  length  = 48
  special = false
}

# The fixed sign-in code for app store reviewers (apps/api/src/review.ts). It exists only
# while review_until is set; clearing that and setting it again makes a new code.
resource "random_password" "review" {
  count   = var.review_until == null ? 0 : 1
  length  = 6
  special = false
  upper   = false
  lower   = false
}

locals {
  api_secrets = merge(
    {
      DATABASE_URL         = local.app_database_url
      JWT_SECRET           = random_password.jwt.result
      CODE_PEPPER          = random_password.pepper.result
      WEB_SECRET           = random_password.web.result
      RESEND_API_KEY       = var.resend_api_key
      R2_ACCESS_KEY_ID     = cloudflare_account_token.r2.id
      R2_SECRET_ACCESS_KEY = sha256(cloudflare_account_token.r2.value)
    },
    var.edge_enabled ? { EDGE_SECRET = random_password.edge.result } : {},
    var.review_until == null ? {} : { REVIEW_CODE = random_password.review[0].result, REVIEW_UNTIL = var.review_until },
  )
  # One KEY="value" per line, as Node's process.loadEnvFile reads it.
  api_env_file = join("\n", [for k in sort(keys(local.api_secrets)) : "${k}=\"${local.api_secrets[k]}\""])
}

resource "google_secret_manager_secret" "api" {
  project   = var.project_id
  secret_id = "api-env"
  replication {
    user_managed {
      replicas {
        location = var.region
      }
    }
  }
  depends_on = [google_project_service.apis]
}

resource "google_secret_manager_secret_version" "api" {
  secret      = google_secret_manager_secret.api.id
  secret_data = local.api_env_file

  lifecycle {
    precondition {
      condition     = alltrue([for v in values(local.api_secrets) : !can(regex("[\"\\n]", v))])
      error_message = "A secret value contains a quote or a line break, which the env file can't hold."
    }
  }
}

resource "google_secret_manager_secret" "migration_url" {
  project   = var.project_id
  secret_id = "migration-database-url"
  replication {
    user_managed {
      replicas {
        location = var.region
      }
    }
  }
  depends_on = [google_project_service.apis]
}

resource "google_secret_manager_secret_version" "migration_url" {
  secret      = google_secret_manager_secret.migration_url.id
  secret_data = local.migration_database_url
}

resource "google_secret_manager_secret_iam_member" "api_reads_env" {
  project   = var.project_id
  secret_id = google_secret_manager_secret.api.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = google_service_account.api.member
}

resource "google_secret_manager_secret_iam_member" "migrate_reads_url" {
  project   = var.project_id
  secret_id = google_secret_manager_secret.migration_url.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = google_service_account.migrate.member
}
