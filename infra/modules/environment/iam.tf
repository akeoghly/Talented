# One service account per job, each with only what it needs (SECURITY.md §4.7).

resource "google_service_account" "api" {
  project      = var.project_id
  account_id   = "talented-api"
  display_name = "API (Cloud Run service and scheduled jobs)"
}

resource "google_service_account" "web" {
  project      = var.project_id
  account_id   = "talented-web"
  display_name = "Website (Cloud Run service): no secrets, no Google APIs"
}

resource "google_service_account" "migrate" {
  project      = var.project_id
  account_id   = "talented-migrate"
  display_name = "Migration job: only the migration role's database URL"
}

resource "google_service_account" "scheduler" {
  project      = var.project_id
  account_id   = "talented-scheduler"
  display_name = "Cloud Scheduler: may start the scheduled-jobs job, nothing else"
}

resource "google_service_account" "deployer" {
  project      = var.project_id
  account_id   = "talented-deployer"
  display_name = "GitHub Actions deploys (keyless, through Workload Identity Federation)"
}

# ---- Keyless deploys from GitHub Actions (no stored keys; SECURITY.md §4.14) ----

resource "google_iam_workload_identity_pool" "github" {
  project                   = var.project_id
  workload_identity_pool_id = "github"
  display_name              = "GitHub Actions"
  depends_on                = [google_project_service.apis]
}

resource "google_iam_workload_identity_pool_provider" "github" {
  project                            = var.project_id
  workload_identity_pool_id          = google_iam_workload_identity_pool.github.workload_identity_pool_id
  workload_identity_pool_provider_id = "github-actions"
  display_name                       = "talented repository"

  attribute_mapping = {
    "google.subject"          = "assertion.sub"
    "attribute.repository_id" = "assertion.repository_id"
    "attribute.environment"   = "assertion.environment"
    "attribute.ref"           = "assertion.ref"
    "attribute.workflow_ref"  = "assertion.job_workflow_ref"
  }

  # Only jobs of this repository that run in this GitHub environment (production
  # needs your approval there), or its backup environment, from the main branch.
  # Each environment can only act as its own service account (deployer_wif, backup_wif).
  attribute_condition = join(" && ", [
    "assertion.repository_id == '${var.github_repository_id}'",
    var.backups_enabled ? "assertion.environment in ['${var.env}', '${var.env}-backup']" : "assertion.environment == '${var.env}'",
    "assertion.ref == 'refs/heads/main'",
  ])

  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

resource "google_service_account_iam_member" "deployer_wif" {
  service_account_id = google_service_account.deployer.name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principalSet://iam.googleapis.com/${google_iam_workload_identity_pool.github.name}/attribute.environment/${var.env}"
}

# The deployer pushes images, rolls out new revisions and runs the migration job.
resource "google_artifact_registry_repository_iam_member" "deployer_push" {
  project    = var.project_id
  location   = var.region
  repository = google_artifact_registry_repository.images.name
  role       = "roles/artifactregistry.writer"
  member     = google_service_account.deployer.member
}

resource "google_project_iam_member" "deployer_run" {
  project = var.project_id
  role    = "roles/run.developer"
  member  = google_service_account.deployer.member
}

# Deploying a revision that runs as a service account needs "act as" on that account only.
resource "google_service_account_iam_member" "deployer_act_as" {
  for_each           = { api = google_service_account.api.name, web = google_service_account.web.name, migrate = google_service_account.migrate.name }
  service_account_id = each.value
  role               = "roles/iam.serviceAccountUser"
  member             = google_service_account.deployer.member
}
