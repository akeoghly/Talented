# ---- Photos: a private R2 bucket in Asia-Pacific (SECURITY.md §4.5) ----

resource "cloudflare_r2_bucket" "photos" {
  account_id = var.cloudflare_account_id
  name       = "talented-photos-${var.env}"
  location   = "apac"
}

# Cloudflare's permission groups are looked up by name unless their ids are given.
data "cloudflare_account_api_token_permission_groups_list" "r2_write" {
  count      = var.permission_group_ids == null ? 1 : 0
  account_id = var.cloudflare_account_id
  name       = "Workers R2 Storage Bucket Item Write"
}

data "cloudflare_account_api_token_permission_groups_list" "r2_read" {
  count      = var.permission_group_ids == null ? 1 : 0
  account_id = var.cloudflare_account_id
  name       = "Workers R2 Storage Bucket Item Read"
}

locals {
  r2_write_group = var.permission_group_ids == null ? data.cloudflare_account_api_token_permission_groups_list.r2_write[0].result[0].id : var.permission_group_ids.r2_write
  r2_read_group  = var.permission_group_ids == null ? data.cloudflare_account_api_token_permission_groups_list.r2_read[0].result[0].id : var.permission_group_ids.r2_read
}

# The API's R2 key: read and write objects in this one bucket, nothing else.
# R2's S3 access key id is the token id; the secret is the SHA-256 of its value.
resource "cloudflare_account_token" "r2" {
  account_id = var.cloudflare_account_id
  name       = "talented-api-${var.env}-r2"
  policies = [{
    effect = "allow"
    permission_groups = [
      { id = local.r2_write_group },
      { id = local.r2_read_group },
    ]
    resources = jsonencode({
      "com.cloudflare.edge.r2.bucket.${var.cloudflare_account_id}_default_${cloudflare_r2_bucket.photos.name}" = "*"
    })
  }]
}

# ---- Mobile web app on Cloudflare Pages (headers come from the build's _headers file) ----

resource "cloudflare_pages_project" "app" {
  account_id        = var.cloudflare_account_id
  name              = "talented-app-${var.env}"
  production_branch = "main"
}

resource "cloudflare_pages_domain" "app" {
  account_id   = var.cloudflare_account_id
  project_name = cloudflare_pages_project.app.name
  name         = var.hosts.app
}

# ---- DNS ----

locals {
  apex = var.hosts.web == var.domain
  # Cloud Run custom domains: a CNAME for sub-domains; Google's fixed addresses for the apex.
  cloud_run_cnames = { for h, _ in local.mapped_hosts : h => h if h != var.domain }
  google_apex_a    = ["216.239.32.21", "216.239.34.21", "216.239.36.21", "216.239.38.21"]
  google_apex_aaaa = ["2001:4860:4802:32::15", "2001:4860:4802:34::15", "2001:4860:4802:36::15", "2001:4860:4802:38::15"]
}

resource "cloudflare_dns_record" "cloud_run" {
  for_each = local.cloud_run_cnames
  zone_id  = var.cloudflare_zone_id
  name     = each.key
  type     = "CNAME"
  content  = "ghs.googlehosted.com"
  proxied  = var.edge_enabled
  ttl      = var.edge_enabled ? 1 : 300
  comment  = "Cloud Run (${var.env}), managed by Terraform"
}

resource "cloudflare_dns_record" "apex_a" {
  for_each = local.apex ? toset(local.google_apex_a) : toset([])
  zone_id  = var.cloudflare_zone_id
  name     = var.domain
  type     = "A"
  content  = each.value
  proxied  = var.edge_enabled
  ttl      = var.edge_enabled ? 1 : 300
  comment  = "Cloud Run website (${var.env}), managed by Terraform"
}

resource "cloudflare_dns_record" "apex_aaaa" {
  for_each = local.apex ? toset(local.google_apex_aaaa) : toset([])
  zone_id  = var.cloudflare_zone_id
  name     = var.domain
  type     = "AAAA"
  content  = each.value
  proxied  = var.edge_enabled
  ttl      = var.edge_enabled ? 1 : 300
  comment  = "Cloud Run website (${var.env}), managed by Terraform"
}

resource "cloudflare_dns_record" "app" {
  zone_id = var.cloudflare_zone_id
  name    = var.hosts.app
  type    = "CNAME"
  content = cloudflare_pages_project.app.subdomain
  proxied = true
  ttl     = 1
  comment = "Mobile web app on Pages (${var.env}), managed by Terraform"
}
