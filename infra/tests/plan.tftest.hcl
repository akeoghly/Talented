# Offline checks of the infrastructure's logic, with every provider mocked:
#   terraform init -backend=false && terraform test
# Nothing is created anywhere.

mock_provider "google" {
  mock_resource "google_service_account" {
    defaults = {
      name   = "projects/test/serviceAccounts/sa@test.iam.gserviceaccount.com"
      email  = "sa@test.iam.gserviceaccount.com"
      member = "serviceAccount:sa@test.iam.gserviceaccount.com"
    }
  }
  mock_resource "google_iam_workload_identity_pool" {
    defaults = { name = "projects/123/locations/global/workloadIdentityPools/github" }
  }
  mock_resource "google_artifact_registry_repository" {
    defaults = { name = "talented" }
  }
}
mock_provider "random" {}
mock_provider "neon" {
  mock_resource "neon_project" {
    defaults = {
      database_host        = "ep-test.ap-southeast-1.aws.neon.tech"
      database_host_pooler = "ep-test-pooler.ap-southeast-1.aws.neon.tech"
      database_name        = "talented"
      database_user        = "talented_owner"
      database_password    = "not-a-real-password" # gitleaks:allow (test mock)
      default_branch_id    = "br-test"
    }
  }
  mock_resource "neon_role" {
    defaults = { password = "not-a-real-password" } # gitleaks:allow (test mock)
  }
}
mock_provider "cloudflare" {
  mock_resource "cloudflare_account_token" {
    defaults = { id = "token-id", value = "token-value" }
  }
  mock_resource "cloudflare_pages_project" {
    defaults = { subdomain = "talented-app.pages.dev" }
  }
}

variables {
  staging_project_id        = "talented-staging-test"
  production_project_id     = "talented-prod-test"
  cloudflare_account_id     = "0123456789abcdef0123456789abcdef"
  cloudflare_zone_id        = "fedcba9876543210fedcba9876543210"
  github_repository_id      = "123456789"
  admin_emails              = ["owner@example.com"]
  resend_api_key_staging    = "re_staging"
  resend_api_key_production = "re_production"
  # Terraform's mocks can't fake Cloudflare's list-shaped lookup, so ids are given.
  cloudflare_permission_group_ids = { r2_write = "pg-r2-write", r2_read = "pg-r2-read", pages_write = "pg-pages" }
}

run "first_apply_points_dns_straight_at_google" {
  command = apply

  assert {
    condition     = length(cloudflare_ruleset.edge_secret) == 0
    error_message = "No edge secret rule until edge_enabled is turned on."
  }
  assert {
    condition     = !module.production.cloudflare_dns_record_proxied
    error_message = "Records must be DNS-only while Google issues certificates."
  }
  assert {
    condition     = module.production.api_env.TRUST_PROXY == "1"
    error_message = "Without Cloudflare, only Cloud Run's own hop is trusted."
  }
  assert {
    condition     = !strcontains(module.production.api_env_file_keys, "EDGE_SECRET")
    error_message = "The API mustn't demand an edge secret Cloudflare isn't sending yet."
  }
}

run "keyless_deploys_are_limited_to_repo_environment_and_main" {
  command = apply

  assert {
    condition     = module.production.wif_condition == "assertion.repository_id == '123456789' && assertion.environment in ['production', 'production-backup'] && assertion.ref == 'refs/heads/main'"
    error_message = "Production credentials must come only from this repository's production (or production-backup) environment on main."
  }
  assert {
    condition     = module.staging.wif_condition == "assertion.repository_id == '123456789' && assertion.environment == 'staging' && assertion.ref == 'refs/heads/main'"
    error_message = "Staging credentials must not be usable from the production environment, or the other way round."
  }
}

run "apex_website_uses_googles_addresses" {
  command = apply

  assert {
    condition     = length(module.production.apex_records) == 8
    error_message = "talented.sg needs Google's 4 A and 4 AAAA records."
  }
  assert {
    condition     = length(module.staging.apex_records) == 0
    error_message = "Staging lives on sub-domains only."
  }
  assert {
    condition     = contains(keys(module.production.mapped_hosts), "www.talented.sg") && !contains(keys(module.staging.mapped_hosts), "www.talented.sg")
    error_message = "Only production maps www."
  }
  assert {
    condition     = module.production.api_env.CORS_ORIGINS == "https://talented.sg,https://app.talented.sg,https://admin.talented.sg"
    error_message = "CORS origins must be exactly the three production web origins."
  }
}

run "edge_on_adds_the_secret_everywhere_it_is_needed" {
  command = apply

  variables {
    edge_enabled = { staging = false, production = true }
  }

  assert {
    condition     = length(cloudflare_ruleset.edge_secret) == 1 && length(cloudflare_ruleset.edge_secret[0].rules) == 4
    error_message = "One edge secret rule for each production host: API, website, admin and www."
  }
  assert {
    condition     = toset([for r in cloudflare_ruleset.edge_secret[0].rules : r.expression]) == toset([for h in ["api.talented.sg", "talented.sg", "admin.talented.sg", "www.talented.sg"] : "(http.host eq \"${h}\")"])
    error_message = "Each rule must match one production host exactly."
  }
  assert {
    condition     = contains(module.production.web_env_names, "EDGE_SECRET") && !contains(module.staging.web_env_names, "EDGE_SECRET")
    error_message = "The website demands the edge secret only once Cloudflare sends it."
  }
  assert {
    condition     = strcontains(module.production.api_env_file_keys, "EDGE_SECRET") && module.production.api_env.TRUST_PROXY == "2"
    error_message = "With Cloudflare in front the API needs the secret and trusts two hops."
  }
  assert {
    condition     = module.production.cloudflare_dns_record_proxied && !module.staging.cloudflare_dns_record_proxied
    error_message = "Only production is proxied."
  }
}

run "website_and_api_share_a_secret_and_links_stay_out_of_logs" {
  command = apply

  assert {
    condition     = strcontains(module.production.api_env_file_keys, "WEB_SECRET") && contains(module.production.web_env_names, "WEB_SECRET") && contains(module.production.web_env_names, "TRUST_PROXY")
    error_message = "The API refuses to start without WEB_SECRET, and the website must send the same one."
  }
  assert {
    condition     = strcontains(module.production.log_exclusion_filter, "public/packages") && strcontains(module.production.log_exclusion_filter, "not-me") && strcontains(module.production.log_exclusion_filter, "media")
    error_message = "Google's request logs mustn't keep URLs that hold an access token."
  }
}

run "dmarc_policy_is_checked" {
  command = plan

  variables {
    dmarc_policy = "maybe"
  }

  expect_failures = [var.dmarc_policy]
}

run "error_reports_go_to_sentry_only_when_a_dsn_is_set" {
  command = apply

  variables {
    sentry_dsn = { production = "https://0123456789abcdef0123456789abcdef@o1.ingest.de.sentry.io/2" }
  }

  assert {
    condition     = module.production.api_env.SENTRY_DSN == "https://0123456789abcdef0123456789abcdef@o1.ingest.de.sentry.io/2"
    error_message = "Production's API and jobs must get the DSN."
  }
  assert {
    condition     = contains(module.production.web_env_names, "SENTRY_DSN") && !contains(module.staging.web_env_names, "SENTRY_DSN")
    error_message = "Only the website with a DSN reports errors."
  }
  assert {
    condition     = !contains(keys(module.staging.api_env), "SENTRY_DSN")
    error_message = "Staging has no DSN, so it must not report."
  }
}

run "refuses_a_dsn_that_is_not_sentry" {
  command = plan

  variables {
    sentry_dsn = { staging = "https://collector.example.com/1" }
  }

  expect_failures = [var.sentry_dsn]
}

run "production_backs_up_with_its_own_narrow_identity" {
  command = apply

  assert {
    condition     = module.production.backup_bucket == "talented-backups-production" && module.staging.backup_bucket == null
    error_message = "Only production has a backup bucket."
  }
  assert {
    condition     = module.production.backup_secret_keys == "BACKUP_DATABASE_URL,R2_ACCESS_KEY_ID,R2_ACCOUNT_ID,R2_BUCKET,R2_SECRET_ACCESS_KEY"
    error_message = "The backup secret must hold exactly the read-only database URL and the backup bucket's key."
  }
  assert {
    condition     = strcontains(module.production.wif_condition, "assertion.environment in ['production', 'production-backup']") && strcontains(module.staging.wif_condition, "assertion.environment == 'staging'")
    error_message = "Only production's backup environment is added to the trust condition."
  }
  assert {
    condition     = contains(module.production.migrate_env_names, "BACKUP_DB_ROLE") && !contains(module.staging.migrate_env_names, "BACKUP_DB_ROLE")
    error_message = "Migrations must grant the backup role read access where backups run."
  }
  assert {
    condition     = one(module.production.backup_wif_members) == "principalSet://iam.googleapis.com/${module.production.wif_pool_name}/attribute.environment/production-backup"
    error_message = "Only the production-backup environment may act as the backup identity."
  }
}

run "no_review_code_unless_a_date_is_set" {
  command = apply

  assert {
    condition     = !strcontains(module.production.api_env_file_keys, "REVIEW_") && module.production.review_code == null
    error_message = "Without review_until there must be no fixed sign-in code."
  }
}

run "review_code_is_only_where_the_date_is_set" {
  command = apply
  variables {
    review_until = { production = "2020-01-31" }
  }

  assert {
    condition     = strcontains(module.production.api_env_file_keys, "REVIEW_CODE") && strcontains(module.production.api_env_file_keys, "REVIEW_UNTIL")
    error_message = "Production needs the code and its end date together."
  }
  assert {
    condition     = !strcontains(module.staging.api_env_file_keys, "REVIEW_")
    error_message = "Staging wasn't asked for a review code."
  }
}

run "refuses_a_review_date_that_is_not_real" {
  command = plan
  variables {
    review_until = { production = "2027-02-31" }
  }
  expect_failures = [var.review_until]
}

run "refuses_a_review_date_too_far_ahead" {
  command = plan
  variables {
    review_until = { production = "2099-01-01" }
  }
  expect_failures = [var.review_until]
}
