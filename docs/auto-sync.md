# Keep your Cloudflare WAF in sync automatically

Each method below runs the same sync on a schedule: it reads the latest
`ips.txt` and `paths.txt` from this repo and brings one IP list and one custom
rule in your account in line with them.

## Before you start

1. **Create a dedicated IP list:** Manage Account → Configurations → Lists →
   Create list, type IP. The sync owns this list and replaces its items, so
   keep your own IPs in another list.
2. **Create two custom rules** in the zone (Security → WAF → Custom rules),
   both with action Block:
   - `ip.src in $<your list name>`
   - any placeholder expression, such as `http.request.uri.path eq "/placeholder"`.
     The sync replaces it with the probe-path rule, so do not edit it by hand later.
3. **Note the ids:** the account id and zone id (zone Overview page), and the
   path rule's id. Read it with the API:

   ```sh
   curl -s -H "Authorization: Bearer $TOKEN" \
     https://api.cloudflare.com/client/v4/zones/<zone-id>/rulesets/phases/http_request_firewall_custom/entrypoint \
     | jq '.result.rules[] | {id, description}'
   ```

4. **Create an API token** (My Profile → API Tokens → Create Custom Token) with
   **Account → Account Filter Lists → Edit** and **Zone → Zone WAF → Edit**,
   limited to that account and zone.

The sync refuses to run when the source looks broken: an empty list, no
paths, or a change that would remove more than half of the listed IPs. Run it
by hand with `--force` if such a change is real.

## Option 1: Cloudflare Worker with a Cron Trigger

Runs inside Cloudflare, needs no server, and fits the free Workers plan (one
run a day, a few API calls each).

```sh
git clone https://github.com/tiennm99/blocklist && cd blocklist/worker
# Fill in CLOUDFLARE_ACCOUNT_ID, CLOUDFLARE_ZONE_ID and CLOUDFLARE_RULE_ID in wrangler.jsonc
npx wrangler login
npx wrangler secret put CLOUDFLARE_API_TOKEN
npx wrangler deploy
```

It runs daily at 00:00 UTC; change `triggers.crons` in `wrangler.jsonc` for
another time. See each run in the Worker's **Logs** tab. To try it before the
schedule fires, run `npx wrangler dev --test-scheduled` and open
`http://localhost:8787/__scheduled`.

To sync from your own fork instead, point `BLOCKLIST_SOURCE` at its raw URL.

## Option 2: GitHub Actions

Copy [`examples/github-actions-sync.yml`](../examples/github-actions-sync.yml)
into `.github/workflows/` of a repo of yours. Under Settings → Secrets and
variables → Actions, add the secret `CLOUDFLARE_API_TOKEN` and the variables
`CLOUDFLARE_ACCOUNT_ID`, `CLOUDFLARE_LIST_NAME`, `CLOUDFLARE_ZONE_ID` and
`CLOUDFLARE_RULE_ID`. Scheduled runs on a private repo use Actions minutes;
one short run a day stays well inside the free allowance.

## Option 3: cron or a systemd timer on your own server

Needs Node 22.9 or later.

```sh
git clone https://github.com/tiennm99/blocklist /opt/blocklist
cd /opt/blocklist && npm ci --omit=dev
cp .env.example .env && chmod 600 .env   # fill it in
npm run sync -- --dry-run                # check before scheduling
```

**cron** (`crontab -e`):

```cron
0 0 * * * cd /opt/blocklist && git pull -q && npm run -s sync >> /var/log/blocklist-sync.log 2>&1
```

**systemd timer**, as two files:

```ini
# /etc/systemd/system/blocklist-sync.service
[Unit]
Description=Sync the scanner blocklist to Cloudflare
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
WorkingDirectory=/opt/blocklist
ExecStartPre=/usr/bin/git pull -q
ExecStart=/usr/bin/npm run -s sync
```

```ini
# /etc/systemd/system/blocklist-sync.timer
[Unit]
Description=Daily scanner blocklist sync

[Timer]
OnCalendar=*-*-* 00:00:00 UTC
Persistent=true

[Install]
WantedBy=timers.target
```

```sh
systemctl daemon-reload && systemctl enable --now blocklist-sync.timer
journalctl -u blocklist-sync   # logs
```

Instead of `git pull`, you can set `BLOCKLIST_SOURCE` in `.env` to the raw URL
(`https://raw.githubusercontent.com/tiennm99/blocklist/main`) and keep the
clone only for the script.

Each run that changes something saves the previous list and rule to
`backups/`.
