# Cloud Run in Singapore: the API and the website scale to zero when idle, run as
# the unprivileged user baked into the images, and have no SSH (SECURITY.md §4.7).
# GitHub Actions rolls out new images; Terraform owns everything else.

locals {
  cors_origins = join(",", [for h in [var.hosts.web, var.hosts.app, var.hosts.admin] : "https://${h}"])

  api_env = merge({
    APP_ENV        = var.env
    CORS_ORIGINS   = local.cors_origins
    PUBLIC_WEB_URL = "https://${var.hosts.web}"
    # Cloud Run's front end adds one hop; Cloudflare in front adds another.
    TRUST_PROXY       = var.edge_enabled ? "2" : "1"
    ADMIN_EMAILS      = join(",", var.admin_emails)
    ACRA_RESOURCE_IDS = join(",", var.acra_resource_ids)
    MAIL_FROM         = var.mail_from
    SEED_DEMO         = var.seed_demo ? "1" : "0"
    PUSH_ENABLED      = var.push_enabled ? "1" : "0"
    R2_ACCOUNT_ID     = var.cloudflare_account_id
    R2_BUCKET         = cloudflare_r2_bucket.photos.name
    SECRETS_FILE      = "/secrets/api.env"
  }, var.sentry_dsn == null ? {} : { SENTRY_DSN = var.sentry_dsn })
}

resource "google_cloud_run_v2_service" "api" {
  project             = var.project_id
  name                = "api"
  location            = var.region
  ingress             = "INGRESS_TRAFFIC_ALL"
  deletion_protection = local.production

  template {
    service_account                  = google_service_account.api.email
    max_instance_request_concurrency = 80
    timeout                          = "30s"

    scaling {
      min_instance_count = 0
      max_instance_count = var.max_instances
    }

    containers {
      image = local.placeholder_image
      ports {
        container_port = 8080
      }
      resources {
        limits            = { cpu = "1", memory = "512Mi" }
        cpu_idle          = true
        startup_cpu_boost = true
      }
      dynamic "env" {
        for_each = local.api_env
        content {
          name  = env.key
          value = env.value
        }
      }
      volume_mounts {
        name       = "secrets"
        mount_path = "/secrets"
      }
      startup_probe {
        http_get {
          path = "/health"
        }
        period_seconds    = 2
        failure_threshold = 30
      }
    }

    volumes {
      name = "secrets"
      secret {
        secret = google_secret_manager_secret.api.secret_id
        items {
          version = "latest"
          path    = "api.env"
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [template[0].containers[0].image, client, client_version]
  }

  depends_on = [google_secret_manager_secret_iam_member.api_reads_env, google_secret_manager_secret_version.api]
}

resource "google_cloud_run_v2_service" "web" {
  project             = var.project_id
  name                = "web"
  location            = var.region
  ingress             = "INGRESS_TRAFFIC_ALL"
  deletion_protection = local.production

  template {
    service_account                  = google_service_account.web.email
    max_instance_request_concurrency = 80
    timeout                          = "30s"

    scaling {
      min_instance_count = 0
      max_instance_count = var.max_instances
    }

    containers {
      image = local.placeholder_image
      ports {
        container_port = 8080
      }
      resources {
        limits            = { cpu = "1", memory = "512Mi" }
        cpu_idle          = true
        startup_cpu_boost = true
      }
      env {
        name  = "API_URL"
        value = "https://${var.hosts.api}"
      }
      env {
        name  = "APP_URL"
        value = "https://${var.hosts.app}"
      }
      env {
        name  = "ADMIN_HOST"
        value = var.hosts.admin
      }
      env {
        name  = "MEDIA_ORIGIN"
        value = local.media_origin
      }
      env {
        name  = "APP_ENV"
        value = var.env
      }
      # Which entry of X-Forwarded-For is the visitor: the same count as the API's.
      env {
        name  = "TRUST_PROXY"
        value = local.api_env.TRUST_PROXY
      }
      # These two are plain variables, not Secret Manager entries: the free tier holds 6
      # versions and 5 are used. Only you and the deployer can read them, and the deployer
      # could read a mounted secret anyway by deploying code that prints it.
      env {
        name  = "WEB_SECRET"
        value = random_password.web.result
      }
      dynamic "env" {
        for_each = var.edge_enabled ? [random_password.edge.result] : []
        content {
          name  = "EDGE_SECRET"
          value = env.value
        }
      }
      dynamic "env" {
        for_each = var.sentry_dsn == null ? [] : [var.sentry_dsn]
        content {
          name  = "SENTRY_DSN"
          value = env.value
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [template[0].containers[0].image, client, client_version]
  }
}

# Both are public websites; who may do what is decided inside the API.
resource "google_cloud_run_v2_service_iam_member" "public" {
  for_each = { api = google_cloud_run_v2_service.api.name, web = google_cloud_run_v2_service.web.name }
  project  = var.project_id
  location = var.region
  name     = each.value
  role     = "roles/run.invoker"
  member   = "allUsers"
}

# ---- Jobs ----

# Runs before each deploy (B2), as the migration role; then grants the app role rows only.
resource "google_cloud_run_v2_job" "migrate" {
  project             = var.project_id
  name                = "migrate"
  location            = var.region
  deletion_protection = local.production

  template {
    task_count = 1
    template {
      service_account = google_service_account.migrate.email
      max_retries     = 0
      timeout         = "600s"
      containers {
        image   = local.placeholder_image
        command = ["node"]
        args    = ["--import", "tsx", "src/migrate.ts"]
        env {
          name  = "APP_ENV"
          value = var.env
        }
        env {
          name  = "APP_DB_ROLE"
          value = neon_role.app.name
        }
        dynamic "env" {
          for_each = var.backups_enabled ? [neon_role.backup[0].name] : []
          content {
            name  = "BACKUP_DB_ROLE"
            value = env.value
          }
        }
        env {
          name = "DATABASE_URL"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.migration_url.secret_id
              version = "latest"
            }
          }
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [template[0].template[0].containers[0].image, client, client_version]
  }

  depends_on = [google_secret_manager_secret_iam_member.migrate_reads_url, google_secret_manager_secret_version.migration_url]
}

# Retention jobs: account purges after the grace period, expired codes and sessions (B9).
resource "google_cloud_run_v2_job" "scheduled" {
  project             = var.project_id
  name                = "scheduled-jobs"
  location            = var.region
  deletion_protection = local.production

  template {
    task_count = 1
    template {
      service_account = google_service_account.api.email
      max_retries     = 1
      timeout         = "600s"
      containers {
        image   = local.placeholder_image
        command = ["node"]
        args    = ["--import", "tsx", "src/jobs.ts", "all"]
        dynamic "env" {
          for_each = local.api_env
          content {
            name  = env.key
            value = env.value
          }
        }
        volume_mounts {
          name       = "secrets"
          mount_path = "/secrets"
        }
      }
      volumes {
        name = "secrets"
        secret {
          secret = google_secret_manager_secret.api.secret_id
          items {
            version = "latest"
            path    = "api.env"
          }
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [template[0].template[0].containers[0].image, client, client_version]
  }

  depends_on = [google_secret_manager_secret_iam_member.api_reads_env, google_secret_manager_secret_version.api]
}

resource "google_cloud_run_v2_job_iam_member" "scheduler_runs_jobs" {
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_job.scheduled.name
  role     = "roles/run.invoker"
  member   = google_service_account.scheduler.member
}

resource "google_cloud_scheduler_job" "hourly" {
  project     = var.project_id
  region      = var.region
  name        = "scheduled-jobs-hourly"
  description = "Starts the scheduled-jobs Cloud Run job"
  schedule    = "17 * * * *"
  time_zone   = "Asia/Singapore"

  retry_config {
    retry_count = 1
  }

  http_target {
    http_method = "POST"
    uri         = "https://run.googleapis.com/v2/projects/${var.project_id}/locations/${var.region}/jobs/${google_cloud_run_v2_job.scheduled.name}:run"
    oauth_token {
      service_account_email = google_service_account.scheduler.email
    }
  }

  depends_on = [google_project_service.apis]
}

# ---- Custom domains (Google issues and renews the certificates) ----

locals {
  mapped_hosts = merge(
    { (var.hosts.api) = google_cloud_run_v2_service.api.name },
    { (var.hosts.web) = google_cloud_run_v2_service.web.name },
    { (var.hosts.admin) = google_cloud_run_v2_service.web.name },
    var.hosts.www == null ? {} : { (var.hosts.www) = google_cloud_run_v2_service.web.name },
  )
}

resource "google_cloud_run_domain_mapping" "hosts" {
  for_each = local.mapped_hosts
  project  = var.project_id
  location = var.region
  name     = each.key

  metadata {
    namespace = var.project_id
  }

  spec {
    route_name = each.value
  }
}

# ---- Request logs ----

# Cloud Run logs every full URL by itself, and three kinds of URL hold a key: client
# package links (/p/ and /public/packages/), "This wasn't me" links (/not-me) and signed
# photo links (/media/). The API's own log redacts them; this keeps Google's copy out too.
resource "google_logging_project_exclusion" "urls_with_keys" {
  project     = var.project_id
  name        = "urls-with-keys"
  description = "Cloud Run request logs for URLs that hold an access token"
  filter      = "resource.type=\"cloud_run_revision\" AND logName:\"run.googleapis.com%2Frequests\" AND httpRequest.requestUrl=~\"/(p|public/packages|not-me|media)([/?]|$)\""
  depends_on  = [google_project_service.apis]
}
