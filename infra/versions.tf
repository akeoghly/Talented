terraform {
  required_version = ">= 1.9"
  required_providers {
    google     = { source = "hashicorp/google", version = "~> 8.12" }
    random     = { source = "hashicorp/random", version = "~> 3.9" }
    cloudflare = { source = "cloudflare/cloudflare", version = "~> 5.30" }
    neon       = { source = "kislerdm/neon", version = "~> 0.18" }
  }

  # State lives in a private, versioned bucket you create once (RUNBOOK step 1):
  #   terraform init -backend-config="bucket=<your state bucket>"
  backend "gcs" {
    prefix = "talented"
  }
}

# Credentials come from your own sign-ins, never from files in the repository:
#   Google:     gcloud auth application-default login
#   Cloudflare: CLOUDFLARE_API_TOKEN (a token with the permissions in RUNBOOK step 2)
#   Neon:       NEON_API_KEY
provider "google" {
  region = var.region
}

provider "cloudflare" {}

provider "neon" {}
