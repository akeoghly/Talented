variable "env" {
  description = "staging or production."
  type        = string
  validation {
    condition     = contains(["staging", "production"], var.env)
    error_message = "env must be staging or production."
  }
}

variable "project_id" {
  description = "The Google Cloud project for this environment (one project each, so nothing is shared)."
  type        = string
}

variable "region" {
  description = "Everything runs in Singapore (SECURITY.md §4.4)."
  type        = string
  default     = "asia-southeast1"
}

variable "domain" {
  description = "The Cloudflare zone, talented.sg."
  type        = string
}

variable "hosts" {
  description = "Host names for this environment. web may be the zone apex; www is optional and redirects to web."
  type = object({
    api   = string
    web   = string
    admin = string
    app   = string
    www   = optional(string)
  })
}

variable "cloudflare_account_id" {
  type = string
}

variable "cloudflare_zone_id" {
  type = string
}

variable "github_repository_id" {
  description = "Numeric id of the GitHub repository (stays the same if the repository is renamed or someone takes its old name)."
  type        = string
  validation {
    condition     = can(regex("^[0-9]+$", var.github_repository_id))
    error_message = "Use the numeric repository id: gh api repos/OWNER/REPO --jq .id"
  }
}

variable "neon_org_id" {
  description = "Neon organisation id (Neon's console, Settings). Null for a personal account."
  type        = string
  default     = null
}

variable "neon_history_retention_seconds" {
  description = "Neon's point-in-time restore window. The free plan allows a few hours; check at setup (RUNBOOK)."
  type        = number
  default     = 21600
}

variable "edge_enabled" {
  description = <<-EOT
    Put Cloudflare in front of the Cloud Run hosts. Leave false for the first apply:
    Google can only issue the custom-domain certificates while the DNS records point
    straight at it. Turn on once every domain mapping shows Ready (RUNBOOK step 6).
  EOT
  type        = bool
  default     = false
}

variable "admin_emails" {
  description = "Emails allowed on the admin page (with an authenticator app too)."
  type        = list(string)
}

variable "review_until" {
  description = "Last day (Singapore) that app store reviewers' fixed sign-in code works; null means there is none."
  type        = string
  default     = null
}

variable "mail_from" {
  type = string
}

variable "resend_api_key" {
  description = "Resend sending key for this environment. Pass with TF_VAR_..., never in a file in the repo."
  type        = string
  sensitive   = true
}

variable "acra_resource_ids" {
  type    = list(string)
  default = []
}

variable "seed_demo" {
  description = "Demo data. Refused by the API in production."
  type        = bool
  default     = false
}

variable "backups_enabled" {
  description = "Nightly encrypted database backups to R2 (backup.tf)."
  type        = bool
  default     = false
}

variable "sentry_dsn" {
  description = "Where the API, jobs and website send error reports; null turns reporting off."
  type        = string
  default     = null
}

variable "push_enabled" {
  type    = bool
  default = false
}

variable "max_instances" {
  description = "Upper bound on Cloud Run instances, which also caps the cost of a traffic spike."
  type        = number
  default     = 2
}

variable "permission_group_ids" {
  description = "Cloudflare permission group ids for R2 object read and write. Null looks them up by name."
  type        = object({ r2_write = string, r2_read = string })
  default     = null
}
