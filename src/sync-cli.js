import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { Cloudflare } from './cloudflare.js';
import { parseIps, parsePaths } from './lists.js';
import { fetchLists, sync } from './sync.js';
import { validateIps, validatePaths } from './validate.js';

const dryRun = process.argv.includes('--dry-run');
const force = process.argv.includes('--force');

/**
 * Reads a required setting from the environment.
 * @param {string} name Variable name.
 * @returns {string} Its value.
 */
function setting(name) {
  const value = process.env[name];
  if (!value) {
    console.error(`${name} is not set. Copy .env.example to .env and fill it in.`);
    process.exit(1);
  }
  return value;
}

const source = process.env.BLOCKLIST_SOURCE || '.';
const { ipsText, pathsText } = /^https?:\/\//.test(source)
  ? await fetchLists(source)
  : { ipsText: readFileSync(`${source}/ips.txt`, 'utf8'), pathsText: readFileSync(`${source}/paths.txt`, 'utf8') };

const errors = [...validateIps(parseIps(ipsText)), ...validatePaths(parsePaths(pathsText))];
if (errors.length > 0) {
  for (const error of errors) console.error(error);
  console.error(`The lists from ${source} are not valid; nothing synced.`);
  process.exit(1);
}

try {
  await sync({
    cf: new Cloudflare(setting('CLOUDFLARE_API_TOKEN')),
    settings: {
      accountId: setting('CLOUDFLARE_ACCOUNT_ID'),
      listName: setting('CLOUDFLARE_LIST_NAME'),
      zoneId: setting('CLOUDFLARE_ZONE_ID'),
      ruleId: setting('CLOUDFLARE_RULE_ID'),
    },
    ipsText,
    pathsText,
    dryRun,
    force,
    log: (line) => console.log(line),
    backup: (state) => {
      mkdirSync('backups', { recursive: true });
      const file = `backups/${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
      writeFileSync(file, JSON.stringify(state, null, 2));
      console.log(`Backed up the current list and rule to ${file}`);
    },
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
