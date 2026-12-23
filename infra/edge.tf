# Cloudflare in front of talented.sg (SECURITY.md §4.7): TLS to the origin always
# verified, HTTPS only, and visitor location headers for the sign-in email (B3).

resource "cloudflare_zone_setting" "ssl" {
  zone_id    = var.cloudflare_zone_id
  setting_id = "ssl"
  value      = "strict"
}

resource "cloudflare_zone_setting" "always_https" {
  zone_id    = var.cloudflare_zone_id
  setting_id = "always_use_https"
  value      = "on"
}

resource "cloudflare_zone_setting" "min_tls" {
  zone_id    = var.cloudflare_zone_id
  setting_id = "min_tls_version"
  value      = "1.2"
}

resource "cloudflare_managed_transforms" "location" {
  zone_id = var.cloudflare_zone_id
  managed_request_headers = [
    { id = "add_visitor_location_headers", enabled = true },
  ]
  managed_response_headers = []
}

# The edge secret: Cloudflare adds it to every request for the API and the website, and
# both refuse requests without it (apps/api/src/app.ts edgeOnly, apps/web/proxy.ts). A client's own value
# is overwritten, never passed on.
locals {
  edge_rules = concat(
    var.edge_enabled.staging ? [for h in concat([module.staging.api_host], module.staging.web_origin_hosts) : { host = h, secret = module.staging.edge_secret }] : [],
    var.edge_enabled.production ? [for h in concat([module.production.api_host], module.production.web_origin_hosts) : { host = h, secret = module.production.edge_secret }] : [],
  )
}

resource "cloudflare_ruleset" "edge_secret" {
  count       = length(local.edge_rules) > 0 ? 1 : 0
  zone_id     = var.cloudflare_zone_id
  name        = "talented API edge secret"
  description = "Proves to the API that a request came through Cloudflare"
  kind        = "zone"
  phase       = "http_request_late_transform"

  rules = [for r in local.edge_rules : {
    description = "Edge secret for ${r.host}"
    expression  = "(http.host eq \"${r.host}\")"
    action      = "rewrite"
    enabled     = true
    action_parameters = {
      headers = {
        "x-talented-edge" = { operation = "set", value = r.secret }
      }
    }
  }]
}
