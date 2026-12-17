# Backlog

Ideas not started yet. Open an issue if you want one of them, or a pull
request if you want to build it.

## Other providers

Sync or export for firewalls and WAFs other than Cloudflare:

- **nginx:** generate a `deny` include file and a `location` block for the
  probe paths.
- **Traefik:** an IP allow/deny middleware and a path-matching router rule.
- **ipset / nftables:** a set file that a timer can reload.
- **AWS WAF:** an IP set and a regex pattern set.
- **fail2ban:** a filter that bans on requests for the probe paths.

## Lists

- Expire entries after a set age unless they are seen again, since cloud
  addresses get reassigned.
