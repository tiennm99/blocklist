// Plans and applies a sync to Cloudflare. Shared by the CLI and the Worker,
// so it uses only fetch-based code and takes logging and backup as arguments.

import {
  MAX_EXPRESSION_LENGTH, buildExpression, normaliseIp, parseIps, parsePaths,
} from './lists.js';

/** @typedef {import('./cloudflare.js').Cloudflare} Cloudflare */
/** @typedef {import('./cloudflare.js').Rule} Rule */

/**
 * @typedef {object} Settings
 * @property {string} accountId Account that holds the IP list.
 * @property {string} listName Name of the IP list the sync owns.
 * @property {string} zoneId Zone that holds the rule.
 * @property {string} ruleId Custom rule whose expression the sync owns.
 */

/**
 * @typedef {object} SyncOptions
 * @property {Cloudflare} cf API client.
 * @property {Settings} settings Target ids.
 * @property {string} ipsText Content of ips.txt.
 * @property {string} pathsText Content of paths.txt.
 * @property {boolean} [dryRun] Only report what would change.
 * @property {boolean} [force] Apply even when the safety check fails.
 * @property {(line: string) => void} [log] Progress output.
 * @property {(state: { items: object[], rule: Rule }) => void} [backup] Saves the state before a change.
 */

/** Share of the list a single sync may remove without `force`. */
export const MAX_REMOVED_SHARE = 0.5;

/**
 * Refuses a sync that looks like a broken source rather than a real edit:
 * an empty list, no paths, or more than half the current list removed.
 * @param {{ current: number, wanted: number, removed: number, paths: number }} counts Sizes.
 * @returns {string | null} Why the sync is unsafe, or null.
 */
export function safetyProblem({ current, wanted, removed, paths }) {
  if (wanted === 0) return 'ips.txt has no entries';
  if (paths === 0) return 'paths.txt has no entries';
  if (current >= 10 && removed / current > MAX_REMOVED_SHARE) {
    return `it would remove ${removed} of ${current} listed IPs`;
  }
  return null;
}

/**
 * Brings the IP list and the rule in line with the lists.
 * @param {SyncOptions} options Options.
 * @returns {Promise<{ added: string[], removed: string[], ruleChanged: boolean, applied: boolean }>} What changed.
 */
export async function sync({ cf, settings, ipsText, pathsText, dryRun = false, force = false, log = () => {}, backup }) {
  const ips = parseIps(ipsText);
  const paths = parsePaths(pathsText);
  const { accountId, listName, zoneId, ruleId } = settings;

  const list = await cf.findList(accountId, listName);
  const currentItems = await cf.listItems(accountId, list.id);
  const ruleset = await cf.firewallRuleset(zoneId);
  const rule = ruleset.rules.find((r) => r.id === ruleId);
  if (!rule) throw new Error(`rule ${ruleId} is not in the zone's custom firewall ruleset`);

  const wanted = new Set(ips.map((e) => normaliseIp(e.ip)));
  const current = new Set(currentItems.map((i) => normaliseIp(i.ip)));
  const added = [...wanted].filter((ip) => !current.has(ip));
  const removed = [...current].filter((ip) => !wanted.has(ip));
  const expression = buildExpression(paths);
  if (expression.length > MAX_EXPRESSION_LENGTH) {
    throw new Error(`the rule expression is ${expression.length} characters; Cloudflare allows ${MAX_EXPRESSION_LENGTH}`);
  }
  const ruleChanged = rule.expression !== expression;
  const result = { added, removed, ruleChanged, applied: false };

  log(`List "${listName}": ${current.size} now, ${wanted.size} wanted, +${added.length} -${removed.length}`);
  for (const ip of added) log(`  + ${ip}`);
  for (const ip of removed) log(`  - ${ip}`);
  log(`Rule "${rule.description}": ${ruleChanged ? `expression changes (${rule.expression.length} -> ${expression.length} chars)` : 'unchanged'}`);

  if (added.length === 0 && removed.length === 0 && !ruleChanged) {
    log('Nothing to do.');
    return result;
  }
  const problem = safetyProblem({ current: current.size, wanted: wanted.size, removed: removed.length, paths: paths.length });
  if (problem && !force) throw new Error(`refusing to sync: ${problem}. Check the source, or pass --force.`);
  if (dryRun) {
    log('Dry run: nothing changed.');
    return result;
  }

  backup?.({ items: currentItems, rule });
  if (added.length > 0 || removed.length > 0) {
    await cf.replaceItems(accountId, list.id, ips.map((e) => ({ ip: e.ip, comment: e.comment })));
    log(`List updated: ${(await cf.listItems(accountId, list.id)).length} items.`);
  }
  if (ruleChanged) {
    const updated = await cf.updateRuleExpression(zoneId, ruleset.id, rule, expression);
    if (updated.rules.find((r) => r.id === ruleId)?.expression !== expression) {
      throw new Error('the rule did not take the new expression');
    }
    log(`Rule updated (ruleset version ${updated.version}).`);
  }
  result.applied = true;
  return result;
}

/**
 * Fetches ips.txt and paths.txt from a base URL, such as the raw GitHub URL
 * of a branch.
 * @param {string} baseUrl URL of the folder that holds both files.
 * @returns {Promise<{ ipsText: string, pathsText: string }>} File contents.
 */
export async function fetchLists(baseUrl) {
  const base = baseUrl.replace(/\/+$/, '');
  const get = async (/** @type {string} */ name) => {
    const response = await fetch(`${base}/${name}`);
    if (!response.ok) throw new Error(`fetching ${base}/${name} failed: ${response.status}`);
    return response.text();
  };
  const [ipsText, pathsText] = await Promise.all([get('ips.txt'), get('paths.txt')]);
  return { ipsText, pathsText };
}
