# Contributing

Thanks for helping. Every entry here ends up blocking real traffic, so each
one needs evidence.

## Add a scanner IP

1. Add one line to `ips.txt`, in address order:

   ```text
   203.0.113.7                             # 2026-12-17 scanner: .env, .git/config, wp-config probes
   ```

   The comment starts with the date you saw it, then the reason.
2. In the pull request, show what it did: the paths it requested, how many,
   and over what time window. A trimmed log excerpt is ideal. Remove your own
   hostnames, IPs and anything else private first.
3. Single addresses only, unless a whole range is clearly run by the scanner
   (for example a provider's range that does nothing else). Explain a CIDR in
   the pull request.

Not accepted: private or reserved addresses, Cloudflare's own ranges, search
engine crawlers, and IPs that only made one or two odd requests.

## Add a probe path

Add a line to `paths.txt` under the matching heading:

- `= /path` matches that exact path. Prefer this.
- `^ /prefix/` matches paths that start with it.
- `$ .ext` and `* text` match anywhere in the path. Use them only when the
  text never appears in a real file name, because they can block a legitimate
  file deep inside an app such as a repo browser or a file share.

Write paths in lowercase; matching ignores case. The whole rule must stay
under Cloudflare's 4096-character limit, which `npm run validate` checks.

## Report a false positive

Open an issue with the "False positive" template: the entry, and how you know
the address or path is legitimate. Entries are removed quickly when in doubt.

## Before you open a pull request

```sh
npm install
npm run validate
npm run lint
npm test
```

CI runs the same checks on every pull request.
