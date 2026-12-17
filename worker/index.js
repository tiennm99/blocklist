// A Cloudflare Worker that syncs the lists into your own account on a Cron
// Trigger. It has no HTTP route; it only runs on schedule.

import { Cloudflare } from '../src/cloudflare.js';
import { fetchLists, sync } from '../src/sync.js';

/**
 * @typedef {object} Env
 * @property {string} CLOUDFLARE_API_TOKEN Token (a Worker secret).
 * @property {string} CLOUDFLARE_ACCOUNT_ID Account that holds the IP list.
 * @property {string} CLOUDFLARE_LIST_NAME IP list the sync owns.
 * @property {string} CLOUDFLARE_ZONE_ID Zone that holds the rule.
 * @property {string} CLOUDFLARE_RULE_ID Rule the sync owns.
 * @property {string} BLOCKLIST_SOURCE Base URL of ips.txt and paths.txt.
 */

export default {
  /**
   * Runs one sync.
   * @param {unknown} _controller Scheduled event.
   * @param {Env} env Bindings.
   * @returns {Promise<void>}
   */
  async scheduled(_controller, env) {
    const { ipsText, pathsText } = await fetchLists(env.BLOCKLIST_SOURCE);
    await sync({
      cf: new Cloudflare(env.CLOUDFLARE_API_TOKEN),
      settings: {
        accountId: env.CLOUDFLARE_ACCOUNT_ID,
        listName: env.CLOUDFLARE_LIST_NAME,
        zoneId: env.CLOUDFLARE_ZONE_ID,
        ruleId: env.CLOUDFLARE_RULE_ID,
      },
      ipsText,
      pathsText,
      log: (line) => console.log(line),
      backup: (state) => console.log(`Before: ${JSON.stringify(state)}`),
    });
  },
};
