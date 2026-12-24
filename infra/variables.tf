variable "region" {
  type    = string
  default = "asia-southeast1"
}

variable "domain" {
  type    = string
  default = "talented.sg"
}

variable "staging_project_id" {
  type = string
}

variable "production_project_id" {
  type = string
}

variable "cloudflare_account_id" {
  type = string
}

variable "cloudflare_zone_id" {
  type = string
}

variable "github_repository_id" {
  description = "gh api repos/akeoghly/Talented --jq .id"
  type        = string
}

variable "neon_org_id" {
  type    = string
  default = null
}

variable "admin_emails" {
  description = "Pass with TF_VAR_admin_emails='[\"you@example.com\"]', so your address isn't committed."
  type        = list(string)
}

variable "edge_enabled" {
  description = "Cloudflare in front of the Cloud Run hosts, per environment. Start with false (RUNBOOK step 6)."
  type        = object({ staging = bool, production = bool })
  default     = { staging = false, production = false }
}

variable "push_enabled" {
  description = "Send push notifications through Expo, per environment (RUNBOOK step 8)."
  type        = object({ staging = bool, production = bool })
  default     = { staging = false, production = false }
}

variable "sentry_dsn" {
  description = "Sentry DSNs for the API and website, per environment (RUNBOOK step 10). Not secret: a DSN only lets clients send events."
  type        = object({ staging = optional(string), production = optional(string) })
  default     = {}

  validation {
    condition     = alltrue([for d in values(var.sentry_dsn) : d == null || can(regex("^https://[a-f0-9]{32}@o[0-9]+\\.ingest\\.([a-z]{2}\\.)?sentry\\.io/[0-9]+$", d))])
    error_message = "Each Sentry DSN must look like https://<key>@o123.ingest.de.sentry.io/456."
  }
}

variable "review_until" {
  description = "Last day the app store reviewers' fixed sign-in code works, per environment, at most 60 days ahead (docs/STORE.md). Leave out when no app is in review."
  type        = object({ staging = optional(string), production = optional(string) })
  default     = {}

  validation {
    condition     = alltrue([for d in values(var.review_until) : d == null || (can(regex("^[0-9]{4}-[0-9]{2}-[0-9]{2}$", d)) && can(timeadd("${d}T00:00:00Z", "0h")))])
    error_message = "Each review_until must be a real date like 2027-02-10."
  }
  validation {
    # The API refuses to start with a later date; better to find out here.
    condition     = alltrue([for d in values(var.review_until) : d == null || try(timecmp("${d}T23:59:59+08:00", timeadd(plantimestamp(), "1440h")) <= 0, true)])
    error_message = "review_until can be at most 60 days ahead."
  }
}

variable "resend_api_key_staging" {
  type      = string
  sensitive = true
}

variable "resend_api_key_production" {
  type      = string
  sensitive = true
}

variable "resend_region" {
  description = "Where Resend sends from. Tokyo is the closest to Singapore."
  type        = string
  default     = "ap-northeast-1"
}

variable "resend_dkim_public_key" {
  description = "The p=... value Resend shows for resend._domainkey when you add talented.sg."
  type        = string
  default     = null
}

variable "dmarc_policy" {
  description = "quarantine while reports are checked; reject by launch (gate G3)."
  type        = string
  default     = "quarantine"
  validation {
    condition     = contains(["none", "quarantine", "reject"], var.dmarc_policy)
    error_message = "dmarc_policy must be none, quarantine or reject."
  }
}

variable "email_forward_to" {
  description = "Your own inbox, for support@, dpo@, security@, hello@ and dmarc@. Pass with TF_VAR_email_forward_to."
  type        = string
  sensitive   = true
  default     = null
}

variable "cloudflare_permission_group_ids" {
  description = "Optional: Cloudflare permission group ids, if looking them up by name ever fails. Null looks them up."
  type        = object({ r2_write = string, r2_read = string, pages_write = string })
  default     = null
}
