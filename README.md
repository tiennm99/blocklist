# blocklist

A community blocklist of IPs caught running vulnerability scanners (bursts of
`.env`, `.git`, `wp-admin` and backup-file probes), and the probe paths
themselves, ready to drop into a Cloudflare WAF, nginx or a firewall.

- [`ips.txt`](ips.txt): one IP or CIDR per line, each with the date it was
  added and why.
- [`paths.txt`](paths.txt): secret-file and admin probe paths that a normal
  visitor never requests.

> [!WARNING]
> Most scanners run on rented cloud servers, and an address can be handed to
> someone innocent later. Check the date on an entry before you rely on it,
> and prefer blocking at a layer you can undo quickly.

## Quick start

Plain IP list, comments removed:

```sh
curl -s https://raw.githubusercontent.com/tiennm99/blocklist/main/ips.txt | sed 's/#.*//; /^\s*$/d; s/\s*$//'
```

- **Cloudflare:** import the IPs into an account IP list (Manage Account →
  Configurations → Lists) and add a custom WAF rule `ip.src in $<list>` with
  action Block. For the paths, `npm run sync` below builds the rule for you.
- **nginx:** turn each IP into `deny <ip>;` in an included file.
- **ipset:** `ipset create scanners hash:net`, then `ipset add scanners <ip>`
  for each line, and drop that set in iptables or nftables.

## Sync to your own Cloudflare

The repo is the source of truth: edit `ips.txt` or `paths.txt`, then push the
change to Cloudflare. The sync replaces the items of one account IP list and
the expression of one custom WAF rule; it keeps the rule's action, name and
state.

Needs Node 22.9 or later.

```sh
npm install
cp .env.example .env        # fill in the token, account, list, zone and rule ids
npm run validate
npm run sync -- --dry-run   # shows what would change
npm run sync                # backs up the current list and rule to backups/, then applies
```

The sync owns one dedicated IP list and one custom rule: create both once in
the dashboard, then it only updates them, and a change made to them by hand is
overwritten on the next run.

To apply updates automatically every day, with a Cloudflare Worker on a Cron
Trigger, GitHub Actions or cron on your own server, see
[docs/auto-sync.md](docs/auto-sync.md). Setup steps for the token, list and
rule are there too. Other providers are in [BACKLOG.md](BACKLOG.md).

## Contributing

New scanners and false-positive reports are welcome. See
[CONTRIBUTING.md](CONTRIBUTING.md).

## License

[Apache-2.0](LICENSE)
