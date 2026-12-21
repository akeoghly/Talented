terraform {
  required_version = ">= 1.9"
  required_providers {
    google     = { source = "hashicorp/google", version = "~> 8.12" }
    random     = { source = "hashicorp/random", version = "~> 3.9" }
    cloudflare = { source = "cloudflare/cloudflare", version = "~> 5.30" }
    neon       = { source = "kislerdm/neon", version = "~> 0.18" }
  }
}
