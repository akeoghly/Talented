# Email on talented.sg (ROADMAP B3, B0.6).
#
# Sending (sign-in codes) goes through Resend, from a "send" sub-domain for bounces,
# signed with DKIM for talented.sg itself. DMARC asks receivers to quarantine, then
# reject (gate G3), mail that fails. Receiving support@, dpo@, security@, hello@ and
# dmarc@ goes through Cloudflare Email Routing to your own inbox.

resource "cloudflare_dns_record" "resend_dkim" {
  count   = var.resend_dkim_public_key == null ? 0 : 1
  zone_id = var.cloudflare_zone_id
  name    = "resend._domainkey.${var.domain}"
  type    = "TXT"
  content = "\"${var.resend_dkim_public_key}\""
  ttl     = 3600
  comment = "Resend DKIM, managed by Terraform"
}

resource "cloudflare_dns_record" "resend_bounce_mx" {
  zone_id  = var.cloudflare_zone_id
  name     = "send.${var.domain}"
  type     = "MX"
  content  = "feedback-smtp.${var.resend_region}.amazonses.com"
  priority = 10
  ttl      = 3600
  comment  = "Resend bounces, managed by Terraform"
}

resource "cloudflare_dns_record" "resend_spf" {
  zone_id = var.cloudflare_zone_id
  name    = "send.${var.domain}"
  type    = "TXT"
  content = "\"v=spf1 include:amazonses.com -all\""
  ttl     = 3600
  comment = "Resend SPF, managed by Terraform"
}

resource "cloudflare_dns_record" "dmarc" {
  zone_id = var.cloudflare_zone_id
  name    = "_dmarc.${var.domain}"
  type    = "TXT"
  content = "\"v=DMARC1; p=${var.dmarc_policy}; sp=${var.dmarc_policy}; rua=mailto:dmarc@${var.domain}; fo=1\""
  ttl     = 3600
  comment = "DMARC, managed by Terraform"
}

# Receiving: Email Routing adds its own MX and SPF records to the apex.
resource "cloudflare_email_routing_dns" "inbound" {
  count   = local.no_inbox ? 0 : 1
  zone_id = var.cloudflare_zone_id
  name    = var.domain
}

# Cloudflare emails this address once to confirm it before forwarding starts.
resource "cloudflare_email_routing_address" "owner" {
  count      = local.no_inbox ? 0 : 1
  account_id = var.cloudflare_account_id
  email      = var.email_forward_to
}

resource "cloudflare_email_routing_rule" "mailboxes" {
  for_each = local.no_inbox ? toset([]) : toset(["support", "dpo", "security", "hello", "dmarc", "staging", "review-talent", "review-company", "review-agency"])
  zone_id  = var.cloudflare_zone_id
  name     = "${each.value}@ to the owner"
  enabled  = true
  matchers = [{ type = "literal", field = "to", value = "${each.value}@${var.domain}" }]
  actions  = [{ type = "forward", value = [var.email_forward_to] }]

  depends_on = [cloudflare_email_routing_address.owner, cloudflare_email_routing_dns.inbound]
}

locals {
  # Whether an inbox was given is not itself secret; the address is.
  no_inbox = nonsensitive(var.email_forward_to == null)
}
