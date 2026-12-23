# Neon Postgres in Singapore (SECURITY.md §4.7): one project per environment, a
# migration role that owns the schema, and an app role with row access only (the
# grants are made by src/migrate.ts on every deploy).

resource "neon_project" "db" {
  name                      = "talented-${var.env}"
  org_id                    = var.neon_org_id
  region_id                 = "aws-ap-southeast-1"
  pg_version                = 16
  history_retention_seconds = var.neon_history_retention_seconds

  # The smallest compute, and no automatic growth: the free plan's hours run four times
  # as long, and it carries ten times launch traffic (docs/LOAD.md). Without this, Neon
  # may grow under load and use up the month's hours, which suspends the database.
  autoscaling_limit_min_cu = 0.25
  autoscaling_limit_max_cu = 0.25

  branch {
    name          = "main"
    database_name = "talented"
    role_name     = "talented_owner"
  }

  lifecycle {
    prevent_destroy = true
  }
}

resource "neon_role" "app" {
  project_id = neon_project.db.id
  branch_id  = neon_project.db.default_branch_id
  name       = "talented_app"
}

locals {
  # The API goes through Neon's pooler; migrations connect directly. TLS is verified by the API and migrate.ts.
  app_database_url       = "postgresql://${neon_role.app.name}:${urlencode(neon_role.app.password)}@${neon_project.db.database_host_pooler}/${neon_project.db.database_name}?sslmode=require"
  migration_database_url = "postgresql://${neon_project.db.database_user}:${urlencode(neon_project.db.database_password)}@${neon_project.db.database_host}/${neon_project.db.database_name}?sslmode=require"
}
